import type Stripe from "stripe";
import { chaveDia } from "@/lib/datas";
import { prisma } from "@/lib/db";
import { registrarErro } from "@/lib/log";
import { GRATIS, PRODUTOS } from "@/lib/produtos";
import { getStripe, lerChaveStripe, modoDaChave } from "@/lib/stripe";

// Números de cada produto desde o começo, para o topo do Painel. Regra da casa: zero é zero. O que não deu para saber
// vem como null, com o motivo em texto, e a tela mostra um traço.

export type Venda = { vendidos: number; totalCentavos: number };
type LidoDaStripe = { em: Date; vendas: Map<string, Venda>; precos: Map<string, number | null> };
type Vendas = LidoDaStripe | { motivo: string };

const TELEFONE_DE_TESTE = "11900000000";
const idDe = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id);

function reembolsado(s: Stripe.Checkout.Session): number {
  const cobranca = typeof s.payment_intent === "object" ? s.payment_intent?.latest_charge : null;
  return typeof cobranca === "object" ? (cobranca?.amount_refunded ?? 0) : 0;
}

// Quanto cada produto vendeu. Só conta compra concluída, paga e acima de R$ 0: cupom de 100% chega como
// "no_payment_required" e Pix ainda não pago como "unpaid".
export function somarVendas(sessoes: Stripe.Checkout.Session[]): Map<string, Venda> {
  const vendas = new Map<string, Venda>();
  for (const s of sessoes) {
    if (s.mode !== "payment" || s.status !== "complete" || s.payment_status !== "paid" || !s.amount_total) continue;
    let linhas = (s.line_items?.data ?? []).filter((l) => l.amount_total > 0);
    let devolvido = reembolsado(s);
    if (devolvido >= s.amount_total) continue;
    // A Stripe não diz de qual produto foi o reembolso parcial. Se o valor é o de um item só, foi ele que saiu;
    // senão, a venda continua contando e o valor devolvido é dividido entre os itens, na proporção do preço.
    const iguais = linhas.filter((l) => l.amount_total === devolvido);
    if (iguais.length === 1) {
      linhas = linhas.filter((l) => l !== iguais[0]);
      devolvido = 0;
    }
    let base = linhas.reduce((t, l) => t + l.amount_total, 0);
    for (const l of linhas) {
      const parte = Math.round((devolvido * l.amount_total) / base);
      devolvido -= parte;
      base -= l.amount_total;
      const id = idDe(l.price?.product);
      if (!id) continue;
      const v = vendas.get(id) ?? { vendidos: 0, totalCentavos: 0 };
      vendas.set(id, { vendidos: v.vendidos + (l.quantity ?? 1), totalCentavos: v.totalCentavos + l.amount_total - parte });
    }
  }
  return vendas;
}

// A tela inicial não pode ficar presa numa Stripe lenta.
const PRESSA = { timeout: 8000, maxNetworkRetries: 1 };

async function precoDe(stripe: Stripe, id: string): Promise<number | null> {
  try {
    const p = await stripe.products.retrieve(id, { expand: ["default_price"] }, PRESSA);
    if (p.default_price && typeof p.default_price === "object") return p.default_price.unit_amount;
    return (await stripe.prices.list({ product: id, active: true, limit: 1 }, PRESSA)).data[0]?.unit_amount ?? null;
  } catch (e) {
    // Código que não existe nesta conta: só este produto fica sem número.
    if ((e as { code?: string }).code === "resource_missing") return null;
    throw e;
  }
}

// ponytail: relê todas as compras a cada 5 minutos, 100 por pedido. Com milhares de vendas, trocar por leitura só das novas.
async function lerDaStripe(codigos: string[]): Promise<Vendas> {
  try {
    const stripe = await getStripe();
    const sessoes: Stripe.Checkout.Session[] = [];
    const [precos] = await Promise.all([
      Promise.all(codigos.map(async (c) => [c, await precoDe(stripe, c)] as const)),
      (async () => {
        const lista = stripe.checkout.sessions.list({ status: "complete", limit: 100, expand: ["data.line_items", "data.payment_intent.latest_charge"] }, PRESSA);
        for await (const s of lista) sessoes.push(s);
      })(),
    ]);
    return { em: new Date(), vendas: somarVendas(sessoes), precos: new Map(precos) };
  } catch (e) {
    registrarErro("[resumo] não foi possível ler as vendas na Stripe:", e);
    const tipo = (e as { type?: string }).type;
    if (tipo === "StripeAuthenticationError") return { motivo: "A Stripe recusou a chave cadastrada na central." };
    if (tipo === "StripePermissionError") return { motivo: "A chave da Stripe não tem permissão para ler as vendas." };
    return { motivo: "A Stripe não respondeu agora. Abra de novo em alguns minutos." };
  }
}

const VALE_MS = 5 * 60 * 1000;
const FALHA_VALE_MS = 30 * 1000;
let guardado: { chave: string; ate: number; vendas: Promise<Vendas> } | null = null;

async function lerVendas(): Promise<Vendas> {
  const secreta = await lerChaveStripe("secreta");
  if (!secreta) return { motivo: "Falta cadastrar a chave da Stripe." };
  if (modoDaChave(secreta.valor) === "teste") return { motivo: "A chave da Stripe é de teste: não há vendas de verdade para contar." };
  const codigos = PRODUTOS.map((p) => process.env[p.env]?.trim()).filter((c) => c !== undefined && c !== "") as string[];
  const chave = [secreta.valor, ...codigos].join("|");
  if (guardado?.chave === chave && Date.now() < guardado.ate) return guardado.vendas;
  // Guarda a promessa: duas telas abertas juntas fazem uma leitura só.
  const novo = { chave, ate: Date.now() + VALE_MS, vendas: lerDaStripe(codigos) };
  guardado = novo;
  const lido = await novo.vendas;
  if ("motivo" in lido) novo.ate = Date.now() + FALHA_VALE_MS;
  return lido;
}

type Gravado = { gastoCentavos: number | null; conteudos: number | null };
export type ProdutoAVenda = Gravado & { chave: string; nome: string; precoCentavos: number | null; vendidos: number | null; totalCentavos: number | null; aviso: string | null };
export type ProdutoGratis = Gravado & { chave: string; nome: string; pessoas: number };
export type Resumo = {
  aVenda: ProdutoAVenda[];
  gratis: ProdutoGratis[];
  soma: { vendidos: number | null; totalCentavos: number | null; gastoCentavos: number | null };
  avisoStripe: string | null;
  vendasLidasEm: Date | null;
  // O mais antigo entre os produtos: um produto esquecido não se esconde atrás dos que estão em dia.
  gravados: { ateODia: string; em: Date; velho: boolean } | null;
  semRegistro: string[];
};

export async function resumoProdutos(agora = new Date()): Promise<Resumo> {
  const [vendas, porProduto, cadastros] = await Promise.all([
    lerVendas(),
    prisma.produtoDia.groupBy({ by: ["produto"], _sum: { gastoCentavos: true, conteudos: true }, _max: { dia: true, atualizadoEm: true } }),
    // "Pergunta: ..." e os outros textos do site ficam de fora porque a comparação é com o texto inteiro.
    prisma.lead.findMany({
      where: { interesse: { in: GRATIS.map((g) => g.interesse) }, whatsapp: { not: TELEFONE_DE_TESTE } },
      distinct: ["interesse", "whatsapp"],
      select: { interesse: true },
    }),
  ]);
  const linha = (chave: string) => porProduto.find((g) => g.produto === chave);
  const gravado = (chave: string): Gravado => ({ gastoCentavos: linha(chave)?._sum.gastoCentavos ?? null, conteudos: linha(chave)?._sum.conteudos ?? null });

  const aVenda = PRODUTOS.filter((p) => !p.preparando || process.env[p.env]?.trim()).map((p): ProdutoAVenda => {
    const base = { chave: p.chave, nome: p.nome, ...gravado(p.chave) };
    const vazio = { precoCentavos: null, vendidos: null, totalCentavos: null };
    if ("motivo" in vendas) return { ...base, ...vazio, aviso: null };
    const codigo = process.env[p.env]?.trim();
    if (!codigo) return { ...base, ...vazio, aviso: "Falta o código deste produto na central." };
    const preco = vendas.precos.get(codigo) ?? null;
    const v = vendas.vendas.get(codigo);
    if (preco === null && !v) return { ...base, ...vazio, aviso: "A Stripe não encontrou este produto ou o preço dele." };
    return { ...base, precoCentavos: preco, vendidos: v?.vendidos ?? 0, totalCentavos: v?.totalCentavos ?? 0, aviso: null };
  });
  const gratis = GRATIS.map((g) => ({ chave: g.chave, nome: g.nome, pessoas: cadastros.filter((c) => c.interesse === g.interesse).length, ...gravado(g.chave) }));

  const todos = [...aVenda, ...gratis];
  const comRegistro = todos.map((p) => linha(p.chave)).filter((g) => g !== undefined);
  // Soma com pedaço faltando enganaria: sem um dos produtos, vira traço.
  const somar = (ns: (number | null)[]) => (ns.includes(null) ? null : ns.reduce<number>((t, n) => t + (n ?? 0), 0));
  const ontem = chaveDia(new Date(agora.getTime() - 24 * 60 * 60 * 1000));
  const ateODia = comRegistro.map((g) => g._max.dia!).sort()[0];
  const em = comRegistro.map((g) => g._max.atualizadoEm!).sort((a, b) => a.getTime() - b.getTime())[0];
  return {
    aVenda,
    gratis,
    soma: {
      vendidos: somar(aVenda.map((p) => p.vendidos)),
      totalCentavos: somar(aVenda.map((p) => p.totalCentavos)),
      // Aqui a parte conhecida serve: a tela diz quais produtos ainda não têm registro.
      gastoCentavos: comRegistro.length ? comRegistro.reduce((t, g) => t + (g._sum.gastoCentavos ?? 0), 0) : null,
    },
    avisoStripe: "motivo" in vendas ? vendas.motivo : null,
    vendasLidasEm: "motivo" in vendas ? null : vendas.em,
    gravados: comRegistro.length ? { ateODia, em, velho: ateODia < ontem || chaveDia(em) < ontem } : null,
    semRegistro: todos.filter((p) => !linha(p.chave)).map((p) => p.nome),
  };
}

export type RegistroDoDia = { produto: string; dia: string; gastoCentavos: number; conteudos: number };

// Lê "produto dia gasto-em-centavos conteúdos". Recusa o que não entende, em vez de gravar um número errado.
export function lerRegistro(texto: string, agora = new Date()): RegistroDoDia {
  const partes = texto.trim().split(/\s+/);
  const [produto, dia, gasto, conteudos] = partes;
  const erro = (m: string) => new Error(`"${texto}": ${m}`);
  if (partes.length !== 4) throw erro("são 4 partes: produto, dia, gasto em centavos e conteúdos.");
  const chaves = [...PRODUTOS, ...GRATIS].map((p) => p.chave);
  if (!chaves.includes(produto)) throw erro(`produto desconhecido. Use: ${chaves.join(", ")}.`);
  const data = new Date(`${dia}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== dia) throw erro("o dia é assim: 2026-12-29.");
  if (dia > chaveDia(agora)) throw erro("o dia ainda não chegou.");
  if (!/^\d{1,9}$/.test(gasto)) throw erro("o gasto vai em centavos, só números: R$ 18,50 é 1850.");
  if (!/^\d{1,6}$/.test(conteudos)) throw erro("os conteúdos são um número inteiro.");
  return { produto, dia, gastoCentavos: Number(gasto), conteudos: Number(conteudos) };
}

// Um registro por produto e dia: repetir o dia substitui. Ou grava todos, ou nenhum.
export async function gravarRegistros(registros: RegistroDoDia[]) {
  const atualizadoEm = new Date();
  await prisma.$transaction(
    registros.map(({ produto, dia, gastoCentavos, conteudos }) => {
      const valores = { gastoCentavos, conteudos, atualizadoEm };
      return prisma.produtoDia.upsert({ where: { produto_dia: { produto, dia } }, create: { produto, dia, ...valores }, update: valores });
    }),
  );
}
