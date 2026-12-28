import { readFile } from "node:fs/promises";
import path from "node:path";
import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { enviarLinkKit } from "@/lib/email";
import { registrarErro } from "@/lib/log";
import { limitar } from "@/lib/ratelimit";
import { getStripe, urlBase } from "@/lib/stripe";

// Entrega do Kit Preço Certo. A compra nasce num Payment Link da Stripe e quem sabe se ela foi paga é a Stripe:
// a central pergunta a cada visita e não guarda comprador nenhum. O id da sessão (longo e aleatório) é a chave do endereço.

export const ARQUIVOS_KIT = {
  planilha: { arquivo: "planilha.xlsx", nome: "Planilha Preço Certo.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  guia: { arquivo: "guia.pdf", nome: "Guia Preço Certo.pdf", mime: "application/pdf" },
} as const;

export type ArquivoKit = keyof typeof ARQUIVOS_KIT;
export type EstadoKit = "paga" | "aguardando" | "nao_encontrada" | "indisponivel";

type StripeCheckout = Pick<Stripe, "checkout">;

export const linkKit = (sessaoId: string) => `${urlBase()}/kit?session_id=${encodeURIComponent(sessaoId)}`;

// A sessão, se ela existe e é uma compra do kit; senão null. Falha da Stripe (rede, chave) é lançada.
async function lerCompra(stripe: StripeCheckout, sessaoId: string): Promise<Stripe.Checkout.Session | null> {
  const produto = process.env.KIT_STRIPE_PRODUCT_ID?.trim();
  if (!produto || !/^cs_(test|live)_[A-Za-z0-9]{20,200}$/.test(sessaoId)) return null;
  let s: Stripe.Checkout.Session;
  try {
    s = await stripe.checkout.sessions.retrieve(sessaoId, { expand: ["line_items"] });
  } catch (e) {
    if ((e as { code?: string }).code === "resource_missing") return null;
    throw e;
  }
  const doKit = s.mode === "payment" && s.line_items?.data.some((i) => {
    const p = i.price?.product;
    return (typeof p === "string" ? p : p?.id) === produto;
  });
  return doKit ? s : null;
}

// Regra única de liberação (página, downloads e e-mail): checkout concluído e nada a pagar. Cupom de 100% chega como
// "no_payment_required", valor que uma sessão ainda aberta também pode ter; por isso o status precisa ser "complete".
const liberada = (s: Stripe.Checkout.Session) => s.status === "complete" && s.payment_status !== "unpaid";

export async function estadoDaCompra(stripe: StripeCheckout, sessaoId: string): Promise<EstadoKit> {
  const s = await lerCompra(stripe, sessaoId);
  if (!s || s.status === "expired") return "nao_encontrada";
  return liberada(s) ? "paga" : "aguardando";
}

// Porta única da página e dos downloads. O limite por IP segura quem tenta adivinhar endereços sem gastar a cota da
// Stripe; é folgado porque a página de espera se atualiza sozinha e celulares da mesma operadora dividem o IP.
export async function consultarKit(sessaoId: string, cabecalhos: Headers): Promise<EstadoKit> {
  const ip = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
  if (!limitar(`kit:${ip}`, Date.now(), 200)) return "indisponivel";
  try {
    return await estadoDaCompra(await getStripe(), sessaoId);
  } catch (e) {
    registrarErro("[kit] não foi possível consultar a compra:", e);
    return "indisponivel";
  }
}

export function lerArquivoKit(qual: ArquivoKit): Promise<Buffer> {
  return readFile(path.join(/* turbopackIgnore: true */ process.env.KIT_DIR || "/data/kit", ARQUIVOS_KIT[qual].arquivo));
}

// Chamada pelo webhook: manda o link por e-mail uma única vez por compra liberada.
// A linha em StripeEvent é a trava, gravada na mesma transação do envio: um aviso simultâneo espera o primeiro terminar e
// desiste; se o envio falha, a trava é desfeita, o webhook devolve 500 e a Stripe avisa de novo.
export async function entregarKit(stripe: StripeCheckout, sessaoId: string): Promise<void> {
  const s = await lerCompra(stripe, sessaoId);
  if (!s || !liberada(s)) return;
  const para = s.customer_details?.email;
  if (!para) throw new Error("compra do kit liberada, mas sem e-mail do comprador");
  await prisma.$transaction(
    async (tx) => {
      const { count } = await tx.stripeEvent.createMany({ data: [{ id: `kit_email:${s.id}`, tipo: "kit.email" }], skipDuplicates: true });
      if (count === 0) return;
      const r = await enviarLinkKit({ para, link: linkKit(s.id) });
      if (r !== "enviado") throw new Error(`o e-mail do kit não saiu (${r})`);
    },
    { maxWait: 5000, timeout: 30000 },
  );
}
