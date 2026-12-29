// Entrega do Kit Preço Certo com respostas simuladas da Stripe. Os testes do e-mail exigem DATABASE_URL (como lojas.test.ts)
// e usam um servidor SMTP de mentira aberto aqui mesmo.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:net";
import type { AddressInfo } from "node:net";
import { prisma } from "@/lib/db";
import { DICA_PLANILHA_CELULAR } from "@/lib/email";
import { estadoDaCompra, linkKit } from "@/lib/kit";
import { processarEventoStripe } from "@/lib/webhook-stripe";
import { eventoCompraAvulsa, stripeSintetico, type SessaoSintetica } from "@/lib/stripe-sintetico";

const opt = { skip: process.env.DATABASE_URL ? false : "sem DATABASE_URL" };
const KIT = "prod_kit_teste";

const compra = (dados: Partial<SessaoSintetica> = {}): SessaoSintetica => ({
  id: `cs_test_${randomBytes(24).toString("hex")}`,
  productId: KIT,
  pagamento: "paid",
  email: "comprador@exemplo.test",
  ...dados,
});

// Desfaz o quoted-printable do e-mail.
const decodificar = (s: string) => Buffer.from(s.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");

const mensagens: string[] = [];
let recusar = false;
let smtp: Server;

before(async () => {
  smtp = createServer((c) => {
    let corpo: string | null = null;
    c.on("error", () => {});
    c.write("220 teste\r\n");
    c.on("data", (d) => {
      if (corpo !== null) {
        corpo += d;
        if (!corpo.endsWith("\r\n.\r\n")) return;
        mensagens.push(corpo);
        corpo = null;
        c.write("250 ok\r\n");
        return;
      }
      const l = String(d);
      if (l.startsWith("EHLO")) c.write("250-teste\r\n250 AUTH PLAIN\r\n");
      else if (l.startsWith("AUTH")) c.write("235 ok\r\n");
      else if (l.startsWith("MAIL") && recusar) c.write("451 tente depois\r\n");
      else if (l.startsWith("DATA")) { corpo = ""; c.write("354 envie\r\n"); }
      else if (l.startsWith("QUIT")) c.end("221 tchau\r\n");
      else c.write("250 ok\r\n");
    });
  });
  await new Promise<void>((r) => smtp.listen(0, "127.0.0.1", r));
  Object.assign(process.env, {
    KIT_STRIPE_PRODUCT_ID: KIT,
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String((smtp.address() as AddressInfo).port),
    SMTP_USER: "teste",
    SMTP_PASS: "teste",
    SMTP_FROM: "Panduno <teste@exemplo.test>",
  });
});

after(async () => {
  smtp.close();
  await prisma.$disconnect();
});

test("compra do kit paga ou com cupom de 100% abre; não paga ou ainda aberta espera; vencida não abre", async () => {
  const [paga, pendente, cupom, cupomAberta, vencida] = [
    compra(),
    compra({ pagamento: "unpaid" }),
    compra({ pagamento: "no_payment_required" }),
    compra({ pagamento: "no_payment_required", status: "open" }),
    compra({ pagamento: "unpaid", status: "expired" }),
  ];
  const stripe = stripeSintetico([], [paga, pendente, cupom, cupomAberta, vencida]);
  assert.equal(await estadoDaCompra(stripe, paga.id), "paga");
  assert.equal(await estadoDaCompra(stripe, pendente.id), "aguardando");
  assert.equal(await estadoDaCompra(stripe, cupom.id), "paga");
  assert.equal(await estadoDaCompra(stripe, cupomAberta.id), "aguardando");
  assert.equal(await estadoDaCompra(stripe, vencida.id), "nao_encontrada");
});

test("compra paga de outro produto não abre, nem com o produto do kit sem configurar", async () => {
  const outra = compra({ productId: "prod_outro" });
  assert.equal(await estadoDaCompra(stripeSintetico([], [outra]), outra.id), "nao_encontrada");
  const paga = compra();
  delete process.env.KIT_STRIPE_PRODUCT_ID;
  try {
    assert.equal(await estadoDaCompra(stripeSintetico([], [paga]), paga.id), "nao_encontrada");
  } finally {
    process.env.KIT_STRIPE_PRODUCT_ID = KIT;
  }
});

test("endereço inventado não abre, e formato inválido nem chega à Stripe", async () => {
  assert.equal(await estadoDaCompra(stripeSintetico([]), compra().id), "nao_encontrada");
  const semStripe = { get checkout(): never { throw new Error("não deveria consultar a Stripe"); } };
  for (const id of ["", "cs_test_curto", "comprador@exemplo.test", `${compra().id}/../x`]) assert.equal(await estadoDaCompra(semStripe, id), "nao_encontrada");
});

test("falha da Stripe é lançada, não vira compra inexistente", async () => {
  const fora = { checkout: { sessions: { retrieve: async () => { throw new Error("rede"); } } } } as unknown as Parameters<typeof estadoDaCompra>[0];
  await assert.rejects(estadoDaCompra(fora, compra().id), /rede/);
});

test("avisos repetidos e simultâneos da mesma compra enviam um e-mail só, com o link", opt, async () => {
  mensagens.length = 0;
  const s = compra();
  const stripe = stripeSintetico([], [s]);
  const evento = eventoCompraAvulsa("checkout.session.completed", s);
  await Promise.all([processarEventoStripe(stripe, evento), processarEventoStripe(stripe, evento), processarEventoStripe(stripe, eventoCompraAvulsa("checkout.session.async_payment_succeeded", s))]);
  assert.deepEqual(await processarEventoStripe(stripe, evento), { repetido: true });
  assert.equal(mensagens.length, 1);
  const [texto, html] = mensagens[0].split(/text\/html/).map(decodificar);
  for (const parte of [texto, html]) {
    assert.ok(parte.includes(linkKit(s.id)), "o e-mail leva o link da compra");
    assert.ok(parte.includes(DICA_PLANILHA_CELULAR), "e ensina a preencher a planilha no celular");
  }
  assert.match(mensagens[0], /To: comprador@exemplo\.test/);
});

test("Pix que confirma depois: nada no primeiro aviso, um e-mail na confirmação", opt, async () => {
  mensagens.length = 0;
  const s = compra({ pagamento: "unpaid" });
  const stripe = stripeSintetico([], [s]);
  await processarEventoStripe(stripe, eventoCompraAvulsa("checkout.session.completed", s));
  assert.equal(mensagens.length, 0);
  s.pagamento = "paid";
  await processarEventoStripe(stripe, eventoCompraAvulsa("checkout.session.async_payment_succeeded", s));
  assert.equal(mensagens.length, 1);
});

test("cupom de 100%: e-mail sai com a compra concluída, não com a sessão ainda aberta", opt, async () => {
  mensagens.length = 0;
  const s = compra({ pagamento: "no_payment_required", status: "open" });
  const stripe = stripeSintetico([], [s]);
  await processarEventoStripe(stripe, eventoCompraAvulsa("checkout.session.completed", s));
  assert.equal(mensagens.length, 0);
  s.status = "complete";
  await processarEventoStripe(stripe, eventoCompraAvulsa("checkout.session.completed", s));
  assert.equal(mensagens.length, 1);
});

test("compra paga de outro produto não envia e-mail", opt, async () => {
  mensagens.length = 0;
  const s = compra({ productId: "prod_outro" });
  await processarEventoStripe(stripeSintetico([], [s]), eventoCompraAvulsa("checkout.session.completed", s));
  assert.equal(mensagens.length, 0);
});

test("e-mail recusado faz o aviso falhar e o reenvio da Stripe entrega", opt, async () => {
  mensagens.length = 0;
  const s = compra();
  const stripe = stripeSintetico([], [s]);
  const evento = eventoCompraAvulsa("checkout.session.completed", s);
  recusar = true;
  try {
    await assert.rejects(processarEventoStripe(stripe, evento), /não saiu/);
  } finally {
    recusar = false;
  }
  assert.equal(mensagens.length, 0);
  await processarEventoStripe(stripe, evento);
  assert.equal(mensagens.length, 1);
});
