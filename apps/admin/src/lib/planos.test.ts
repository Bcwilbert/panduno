// Troca das chaves da Stripe (teste -> produção): os códigos salvos nos planos não existem no ambiente novo.
// Exige DATABASE_URL, como lojas.test.ts. O SDK real fala com uma Stripe de mentira: nenhuma chamada sai da máquina.
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http, { type RequestOptions } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";

const temBanco = !!process.env.DATABASE_URL;
const opt = { skip: temBanco ? false : "sem DATABASE_URL" };

async function carregar() {
  const { prisma } = await import("@/lib/db");
  const { sincronizarPlano } = await import("@/lib/planos");
  return { prisma, sincronizarPlano };
}

// Criar produto ou preço funciona; só os códigos "_novo_" existem neste ambiente.
let recusarTudo = false;
let produtoDoPreco: string | null = null;
const servidor = http.createServer(async (req, res) => {
  let corpo = "";
  for await (const parte of req) corpo += parte;
  const responder = (status: number, dados: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(dados));
  if (recusarTudo) return responder(403, { error: { type: "invalid_request_error", message: "sem permissão" } });
  if (req.url === "/v1/products") return responder(200, { id: `prod_novo_${randomBytes(6).toString("hex")}` });
  if (req.url === "/v1/prices") {
    produtoDoPreco = new URLSearchParams(corpo).get("product");
    return responder(200, { id: `price_novo_${randomBytes(6).toString("hex")}` });
  }
  if (req.url!.includes("_novo_")) return responder(200, {});
  responder(404, { error: { type: "invalid_request_error", code: "resource_missing", param: "id", message: "No such object" } });
});

const novoPlano = async () => {
  const { prisma } = await carregar();
  const sufixo = randomBytes(5).toString("hex");
  return prisma.plan.create({
    data: { nome: `Teste ${sufixo}`, slug: `teste-${sufixo}`, precoCentavos: 5990, intervalo: "MONTH", recursos: [], stripeProductId: `prod_antigo_${sufixo}`, stripePriceId: `price_antigo_${sufixo}` },
  });
};

before(async () => {
  if (!temBanco) return;
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  const { port } = servidor.address() as AddressInfo;
  mock.method(https, "request", (o: RequestOptions) => http.request({ ...o, host: "127.0.0.1", port, agent: undefined }));
});

after(async () => {
  if (!temBanco) return;
  mock.restoreAll();
  servidor.close();
  const { prisma } = await carregar();
  await prisma.$disconnect();
});

test("sincronizar plano com códigos de outro ambiente cria produto e preço e grava os novos", opt, async () => {
  const { prisma, sincronizarPlano } = await carregar();
  const plano = await novoPlano();
  assert.deepEqual(await sincronizarPlano(plano.id), { ok: true });
  const depois = await prisma.plan.findUniqueOrThrow({ where: { id: plano.id } });
  assert.match(depois.stripeProductId!, /^prod_novo_/);
  assert.match(depois.stripePriceId!, /^price_novo_/);
  assert.equal(produtoDoPreco, depois.stripeProductId);
});

test("outro erro da Stripe continua parando a sincronização, sem trocar os códigos", opt, async () => {
  const { prisma, sincronizarPlano } = await carregar();
  const plano = await novoPlano();
  recusarTudo = true;
  try {
    assert.equal((await sincronizarPlano(plano.id)).ok, false);
  } finally {
    recusarTudo = false;
  }
  const depois = await prisma.plan.findUniqueOrThrow({ where: { id: plano.id } });
  assert.deepEqual([depois.stripeProductId, depois.stripePriceId], [plano.stripeProductId, plano.stripePriceId]);
});
