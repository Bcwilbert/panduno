// Resumo dos produtos no Painel. Os testes com banco exigem DATABASE_URL, como lojas.test.ts. O SDK real fala com uma
// Stripe de mentira: nenhuma chamada sai da máquina. Números, códigos e telefones são inventados.
import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import http, { type RequestOptions } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import type Stripe from "stripe";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { gravarRegistros, lerRegistro, resumoProdutos, somarVendas } from "@/lib/resumo-produtos";

const temBanco = !!process.env.DATABASE_URL;
const opt = { skip: temBanco ? false : "sem DATABASE_URL" };

const compra = (itens: [string, number][], mais: { devolvido?: number; pagamento?: string; situacao?: string; modo?: string } = {}) =>
  ({
    id: "cs_x",
    object: "checkout.session",
    mode: mais.modo ?? "payment",
    status: mais.situacao ?? "complete",
    payment_status: mais.pagamento ?? "paid",
    amount_total: itens.reduce((t, [, v]) => t + v, 0),
    payment_intent: { id: "pi_x", latest_charge: { id: "ch_x", amount_refunded: mais.devolvido ?? 0 } },
    line_items: { data: itens.map(([product, amount_total]) => ({ amount_total, quantity: 1, price: { product } })) },
  }) as unknown as Stripe.Checkout.Session;
const somar = (...s: Stripe.Checkout.Session[]) => Object.fromEntries([...somarVendas(s)].map(([k, v]) => [k, [v.vendidos, v.totalCentavos]]));

test("compra de R$ 0, Pix pendente, compra aberta e assinatura não contam", () => {
  assert.deepEqual(
    somar(
      compra([["kit", 0]], { pagamento: "no_payment_required" }),
      compra([["kit", 0]]),
      compra([["kit", 1000]], { pagamento: "unpaid" }),
      compra([["kit", 1000]], { situacao: "open", pagamento: "unpaid" }),
      compra([["kit", 1000]], { modo: "subscription" }),
    ),
    {},
  );
});

test("compra com dois produtos conta um em cada; item que saiu de graça não conta", () => {
  assert.deepEqual(somar(compra([["kit", 1000], ["fichas", 700]]), compra([["kit", 1000], ["fichas", 0]])), { kit: [2, 2000], fichas: [1, 700] });
});

test("reembolso sai: inteiro, de um item só e parcial dividido sem perder centavo", () => {
  assert.deepEqual(somar(compra([["kit", 1000], ["fichas", 700]], { devolvido: 1700 })), {});
  assert.deepEqual(somar(compra([["kit", 1000], ["fichas", 700]], { devolvido: 700 })), { kit: [1, 1000] });
  assert.deepEqual(somar(compra([["kit", 1000]], { devolvido: 300 })), { kit: [1, 700] });
  const v = somar(compra([["kit", 1000], ["fichas", 700]], { devolvido: 101 }));
  assert.deepEqual([v.kit[0], v.fichas[0], v.kit[1] + v.fichas[1]], [1, 1, 1599]);
});

test("registro do dia: aceita o formato certo e recusa o resto", () => {
  const agora = new Date("2026-12-29T15:00:00Z");
  assert.deepEqual(lerRegistro("checklist 2026-12-29 1850 2", agora), { produto: "checklist", dia: "2026-12-29", gastoCentavos: 1850, conteudos: 2 });
  for (const ruim of ["outro 2026-12-29 1 1", "checklist 29/12/2026 1 1", "checklist 2026-02-30 1 1", "checklist 2026-12-30 1 1", "checklist 2026-12-29 18,50 1", "checklist 2026-12-29 -5 1", "checklist 2026-12-29 1"])
    assert.throws(() => lerRegistro(ruim, agora), Error, ruim);
});

test("sem login não abre: o Painel manda para a entrada", () => {
  const r = proxy(new NextRequest("http://localhost/"));
  assert.equal(r.status, 307);
  assert.equal(new URL(r.headers.get("location")!).pathname, "/login");
});

let foraDoAr = false;
let paginas: Stripe.Checkout.Session[][] = [];
let pedidos: string[] = [];
const servidor = http.createServer((req, res) => {
  const u = new URL(req.url!, "http://x");
  pedidos.push(u.pathname);
  const responder = (status: number, dados: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(dados));
  if (foraDoAr) return responder(503, { error: { type: "api_error", message: "fora do ar" } });
  if (u.pathname === "/v1/checkout/sessions") {
    const n = Number(u.searchParams.get("starting_after")?.replace("pag", "") ?? -1) + 1;
    return responder(200, { object: "list", url: "/v1/checkout/sessions", has_more: n < paginas.length - 1, data: paginas[n].map((s, i, l) => (i === l.length - 1 ? { ...s, id: `pag${n}` } : s)) });
  }
  if (u.pathname === "/v1/products/prod_t") return responder(404, { error: { type: "invalid_request_error", code: "resource_missing", message: "No such product" } });
  if (u.pathname === "/v1/products/prod_f") return responder(200, { id: "prod_f", default_price: null });
  if (u.pathname === "/v1/prices") return responder(200, { object: "list", has_more: false, data: [{ unit_amount: 700 }] });
  responder(200, { id: "prod_k", default_price: { unit_amount: 1000 } });
});

let rodada = 0;
before(async () => {
  Object.assign(process.env, { KIT_STRIPE_PRODUCT_ID: "prod_k", FICHAS_STRIPE_PRODUCT_ID: "prod_f", TEXTO_STRIPE_PRODUCT_ID: "prod_t" });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  const { port } = servidor.address() as AddressInfo;
  mock.method(https, "request", (o: RequestOptions) => http.request({ ...o, host: "127.0.0.1", port, agent: undefined }));
  mock.method(console, "error", () => {});
});
beforeEach(() => {
  // Chave diferente a cada teste: a leitura guardada do anterior não vale.
  process.env.STRIPE_SECRET_KEY = `sk_live_x${rodada++}`;
  foraDoAr = false;
  paginas = [[]];
  pedidos = [];
});
after(async () => {
  mock.restoreAll();
  servidor.close();
  if (temBanco) await (await import("@/lib/db")).prisma.$disconnect();
});

test("lê todas as páginas da Stripe uma vez só; sem venda é zero, produto que a Stripe não acha é traço", opt, async () => {
  paginas = [[compra([["prod_k", 1000]])], [compra([["prod_k", 1000], ["prod_f", 700]])]];
  const [r] = await Promise.all([resumoProdutos(), resumoProdutos()]);
  await resumoProdutos();
  assert.equal(pedidos.filter((p) => p === "/v1/checkout/sessions").length, 2);
  const de = (chave: string) => r.aVenda.find((p) => p.chave === chave)!;
  assert.deepEqual([de("kit-preco-certo").precoCentavos, de("kit-preco-certo").vendidos, de("kit-preco-certo").totalCentavos], [1000, 2, 2000]);
  assert.deepEqual([de("fichas-de-montagem").precoCentavos, de("fichas-de-montagem").vendidos], [700, 1]);
  assert.equal(de("kit-texto-certo").vendidos, null);
  assert.ok(de("kit-texto-certo").aviso);
  assert.equal(r.soma.vendidos, null, "soma com um produto sem número enganaria");

  process.env.STRIPE_SECRET_KEY = `sk_live_x${rodada++}`;
  process.env.TEXTO_STRIPE_PRODUCT_ID = "prod_novo";
  paginas = [[compra([["prod_k", 1000]])]];
  const zero = await resumoProdutos();
  assert.equal(zero.aVenda.find((p) => p.chave === "kit-texto-certo")!.vendidos, 0);
  assert.deepEqual([zero.soma.vendidos, zero.soma.totalCentavos], [1, 1000]);
});

test("produto em preparo só aparece com o código; os outros, sem código, continuam avisando", opt, async () => {
  Object.assign(process.env, { TEXTO_STRIPE_PRODUCT_ID: "prod_novo", MOTION_STRIPE_PRODUCT_ID: "" });
  try {
    const sem = await resumoProdutos();
    assert.deepEqual(sem.aVenda.map((p) => p.chave), ["kit-preco-certo", "fichas-de-montagem", "kit-texto-certo"]);
    assert.ok(!sem.semRegistro.includes("Motion no Papo"));
    assert.equal(sem.soma.vendidos, 0, "não estraga a soma");

    process.env.MOTION_STRIPE_PRODUCT_ID = "prod_motion";
    paginas = [[compra([["prod_motion", 5000]])]];
    const com = await resumoProdutos();
    assert.equal(com.aVenda[3].vendidos, 1);
    assert.ok(com.semRegistro.includes("Motion no Papo"));
    assert.equal(com.soma.totalCentavos, 5000);

    process.env.KIT_STRIPE_PRODUCT_ID = "";
    const falta = await resumoProdutos();
    assert.match(falta.aVenda[0].aviso!, /Falta o código/);
    assert.equal(falta.soma.vendidos, null);
  } finally {
    Object.assign(process.env, { KIT_STRIPE_PRODUCT_ID: "prod_k", MOTION_STRIPE_PRODUCT_ID: "" });
  }
});

test("Stripe fora do ar, sem chave ou com chave de teste: traço e motivo, nunca zero", opt, async () => {
  const conferir = async (motivo: RegExp) => {
    const r = await resumoProdutos();
    assert.match(r.avisoStripe!, motivo);
    for (const p of r.aVenda) assert.deepEqual([p.precoCentavos, p.vendidos, p.totalCentavos], [null, null, null]);
    assert.deepEqual([r.soma.vendidos, r.soma.totalCentavos, r.vendasLidasEm], [null, null, null]);
  };
  foraDoAr = true;
  await conferir(/não respondeu/);
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  await conferir(/de teste/);
  process.env.STRIPE_SECRET_KEY = "";
  await conferir(/Falta cadastrar/);
});

test("cadastro repetido conta uma pessoa; telefone de teste e perguntas ficam fora", opt, async () => {
  const { prisma } = await import("@/lib/db");
  const antes = (await resumoProdutos()).gratis.map((g) => g.pessoas);
  const lead = (whatsapp: string, interesse: string | null) => ({ nome: "Pessoa Inventada", restaurante: "", whatsapp, interesse, userAgent: "teste-resumo" });
  try {
    await prisma.lead.createMany({
      data: [
        lead("11911110001", "Checklist grátis"),
        lead("11911110001", "Checklist grátis"),
        lead("11911110002", "Checklist grátis"),
        lead("11911110001", "Calculadora do Prato"),
        lead("11900000000", "Resposta Certa"),
        lead("11911110002", "Avisos em vídeo"),
        lead("11911110003", "Pergunta: subir o preço"),
        lead("11911110004", null),
      ],
    });
    const depois = (await resumoProdutos()).gratis.map((g) => g.pessoas);
    assert.deepEqual(depois.map((n, i) => n - antes[i]), [2, 1, 0, 1]);
  } finally {
    await prisma.lead.deleteMany({ where: { userAgent: "teste-resumo" } });
  }
});

test("gravar o mesmo dia duas vezes não dobra; dias diferentes somam; sem registro é traço e número velho avisa", opt, async () => {
  const { prisma } = await import("@/lib/db");
  // Nunca apaga registro que não é do teste.
  assert.equal(await prisma.produtoDia.count(), 0, "este teste precisa de ProdutoDia vazia");
  try {
    const vazio = await resumoProdutos();
    assert.deepEqual([vazio.gravados, vazio.soma.gastoCentavos, vazio.gratis[0].gastoCentavos], [null, null, null]);
    const agora = new Date();
    const dia = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(agora.getTime() - n * 864e5));
    const reg = (n: number, gastoCentavos: number, conteudos: number, produto = "checklist") => ({ produto, dia: dia(n), gastoCentavos, conteudos });
    await gravarRegistros([reg(1, 500, 1)]);
    await gravarRegistros([reg(0, 900, 3)]);
    await gravarRegistros([reg(0, 1850, 2)]);
    const r = await resumoProdutos();
    assert.deepEqual([r.gratis[0].gastoCentavos, r.gratis[0].conteudos, r.soma.gastoCentavos], [2350, 3, 2350]);
    assert.equal(r.gravados!.velho, false);
    assert.equal(r.semRegistro.length, 6);
    await gravarRegistros([reg(4, 0, 0, "resposta-certa")]);
    const velho = await resumoProdutos();
    assert.equal(velho.gravados!.velho, true, "um produto atrasado não se esconde atrás dos que estão em dia");
    assert.equal(velho.gratis[2].gastoCentavos, 0, "zero gravado é zero");
  } finally {
    await prisma.produtoDia.deleteMany();
  }
});
