import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { enviarLinkKit } from "@/lib/email";
import { registrarErro } from "@/lib/log";
import { nomesDe, produtosPagos, type Produto } from "@/lib/produtos";
import { limitar } from "@/lib/ratelimit";
import { getStripe, urlBase } from "@/lib/stripe";

// Entrega dos produtos avulsos (src/lib/produtos.ts). A compra nasce num Payment Link da Stripe e quem sabe se ela foi paga é a Stripe:
// a central pergunta a cada visita e não guarda comprador nenhum. O id da sessão (longo e aleatório) é a chave do endereço.

export type EstadoKit = "paga" | "aguardando" | "nao_encontrada" | "indisponivel";
// Os produtos só vêm preenchidos quando a compra está paga.
export type CompraKit = { estado: EstadoKit; produtos: Produto[] };

type StripeCheckout = Pick<Stripe, "checkout">;

export const linkKit = (sessaoId: string) => `${urlBase()}/kit?session_id=${encodeURIComponent(sessaoId)}`;

// A sessão e os produtos que ela traz, se ela existe e tem algum produto ligado; senão null. Falha da Stripe (rede, chave) é lançada.
async function lerCompra(stripe: StripeCheckout, sessaoId: string): Promise<{ sessao: Stripe.Checkout.Session; produtos: Produto[]; itens: number } | null> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{20,200}$/.test(sessaoId)) return null;
  let s: Stripe.Checkout.Session;
  try {
    s = await stripe.checkout.sessions.retrieve(sessaoId, { expand: ["line_items"] });
  } catch (e) {
    if ((e as { code?: string }).code === "resource_missing") return null;
    throw e;
  }
  if (s.mode !== "payment") return null;
  const linhas = s.line_items?.data ?? [];
  const produtos = produtosPagos(linhas.flatMap((i) => {
    const p = i.price?.product;
    return (typeof p === "string" ? p : p?.id) ?? [];
  }));
  if (!produtos.length) return null;
  return { sessao: s, produtos, itens: linhas.length };
}

// Regra única de liberação (página, downloads e e-mail): checkout concluído e nada a pagar. Cupom de 100% chega como
// "no_payment_required", valor que uma sessão ainda aberta também pode ter; por isso o status precisa ser "complete".
const liberada = (s: Stripe.Checkout.Session) => s.status === "complete" && s.payment_status !== "unpaid";

export async function estadoDaCompra(stripe: StripeCheckout, sessaoId: string): Promise<CompraKit> {
  const c = await lerCompra(stripe, sessaoId);
  if (!c || c.sessao.status === "expired") return { estado: "nao_encontrada", produtos: [] };
  return liberada(c.sessao) ? { estado: "paga", produtos: c.produtos } : { estado: "aguardando", produtos: [] };
}

// Porta única da página e dos downloads. O limite por IP segura quem tenta adivinhar endereços sem gastar a cota da
// Stripe; é folgado porque a página de espera se atualiza sozinha e celulares da mesma operadora dividem o IP.
export async function consultarKit(sessaoId: string, cabecalhos: Headers): Promise<CompraKit> {
  const ip = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
  if (!limitar(`kit:${ip}`, Date.now(), 200)) return { estado: "indisponivel", produtos: [] };
  try {
    return await estadoDaCompra(await getStripe(), sessaoId);
  } catch (e) {
    registrarErro("[kit] não foi possível consultar a compra:", e);
    return { estado: "indisponivel", produtos: [] };
  }
}

// Chamada pelo webhook: manda o link por e-mail uma única vez por compra liberada.
// A linha em StripeEvent é a trava, gravada na mesma transação do envio: um aviso simultâneo espera o primeiro terminar e
// desiste; se o envio falha, a trava é desfeita, o webhook devolve 500 e a Stripe avisa de novo.
export async function entregarKit(stripe: StripeCheckout, sessaoId: string): Promise<void> {
  const compra = await lerCompra(stripe, sessaoId);
  if (!compra || !liberada(compra.sessao)) return;
  const { sessao: s, produtos, itens } = compra;
  // Produto pago que a central não conhece (falta a variável dele): entrega o resto e deixa o aviso para a equipe.
  if (produtos.length < itens) registrarErro(`[kit] compra terminada em ${s.id.slice(-8)}:`, new Error(`${itens} itens pagos, reconhecidos só: ${nomesDe(produtos)}`));
  const para = s.customer_details?.email;
  if (!para) throw new Error("compra do kit liberada, mas sem e-mail do comprador");
  await prisma.$transaction(
    async (tx) => {
      const { count } = await tx.stripeEvent.createMany({ data: [{ id: `kit_email:${s.id}`, tipo: "kit.email" }], skipDuplicates: true });
      if (count === 0) return;
      const r = await enviarLinkKit({ para, link: linkKit(s.id), produtos });
      if (r !== "enviado") throw new Error(`o e-mail do kit não saiu (${r})`);
    },
    { maxWait: 5000, timeout: 30000 },
  );
}
