// Teste de integração do Center: exige DATABASE_URL de um Postgres com as migrações aplicadas.
// Sem a variável, os testes são pulados. Uso: DATABASE_URL=... npm test
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const temBanco = !!process.env.DATABASE_URL;
const opt = { skip: temBanco ? false : "sem DATABASE_URL" };

async function carregar() {
  const { prisma } = await import("@/lib/db");
  const { processarEventoStripe } = await import("@/lib/webhook-stripe");
  const sint = await import("@/lib/stripe-sintetico");
  return { prisma, processarEventoStripe, ...sint };
}

async function novoCenario(prisma: Awaited<ReturnType<typeof carregar>>["prisma"], status: "trialing" | "active" = "trialing") {
  const sufixo = randomBytes(5).toString("hex");
  const plan = await prisma.plan.create({
    data: { nome: `Teste ${sufixo}`, slug: `teste-${sufixo}`, precoCentavos: 5990, intervalo: "MONTH", trialDias: 7, fidelidadeMeses: 12, recursos: [], stripeProductId: `prod_${sufixo}`, stripePriceId: `price_${sufixo}` },
  });
  const client = await prisma.client.create({
    data: { nome: `Loja ${sufixo}`, contato: "Fulano", whatsapp: "11999990000", email: `titular-${sufixo}@exemplo.test`, stripeCustomerId: `cus_${sufixo}` },
  });
  const agora = Math.floor(Date.now() / 1000);
  const sub = {
    id: `sub_${sufixo}`, customerId: `cus_${sufixo}`, clientId: client.id, planId: plan.id, priceId: `price_${sufixo}`, productId: `prod_${sufixo}`,
    status: status as "trialing" | "active", trialEnd: status === "trialing" ? agora + 7 * 86400 : null, start: agora,
  };
  return { plan, client, sub };
}

after(async () => {
  if (!temBanco) return;
  const { prisma } = await carregar();
  await prisma.$disconnect();
});

test("estado TRIALING cria uma loja, um trabalho, direitos de teste e o aceite da política", opt, async () => {
  const { prisma, processarEventoStripe, stripeSintetico, eventoCheckoutConcluido, eventoAssinatura } = await carregar();
  const { client, sub } = await novoCenario(prisma);
  const stripe = stripeSintetico([sub]);
  // Dois eventos equivalentes (ids diferentes) para a mesma assinatura.
  await processarEventoStripe(stripe, eventoCheckoutConcluido(sub));
  await processarEventoStripe(stripe, eventoAssinatura("customer.subscription.created", sub));

  const lojas = await prisma.tenantRegistry.findMany({ where: { clientId: client.id } });
  assert.equal(lojas.length, 1);
  assert.match(lojas[0].id, /^lj_[0-9a-f]{24}$/);
  assert.equal(lojas[0].status, "PREPARING");
  assert.equal(await prisma.provisioningJob.count({ where: { tenantId: lojas[0].id } }), 1);
  const direitos = await prisma.moduleEntitlement.findMany({ where: { tenantId: lojas[0].id }, include: { module: true } });
  assert.deepEqual(direitos.map((d) => `${d.module.chave}:${d.origem}:${d.estado}`).sort(), ["CHECKLISTS:TRIAL:ATIVO", "WHATSAPP:TRIAL:ATIVO"]);
  assert.ok(direitos.every((d) => d.fim && d.fim.getTime() > Date.now()));
  assert.equal(await prisma.policyAcceptance.count({ where: { subscription: { clientId: client.id } } }), 1);
  assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: client.id } })).acessoLiberado, true, "o fluxo antigo continua valendo");
});

test("o mesmo evento repetido é recusado como repetido e nada duplica", opt, async () => {
  const { prisma, processarEventoStripe, stripeSintetico, eventoCheckoutConcluido } = await carregar();
  const { client, sub } = await novoCenario(prisma);
  const stripe = stripeSintetico([sub]);
  const ev = eventoCheckoutConcluido(sub);
  assert.equal((await processarEventoStripe(stripe, ev)).repetido, false);
  assert.equal((await processarEventoStripe(stripe, ev)).repetido, true);
  const loja = await prisma.tenantRegistry.findUniqueOrThrow({ where: { clientId: client.id } });
  assert.equal(await prisma.provisioningJob.count({ where: { tenantId: loja.id } }), 1);
});

test("cinco eventos simultâneos de um cliente novo geram uma loja só", opt, async () => {
  const { prisma, processarEventoStripe, stripeSintetico, eventoAssinatura } = await carregar();
  const { client, sub } = await novoCenario(prisma);
  const stripe = stripeSintetico([sub]);
  await Promise.all(Array.from({ length: 5 }, () => processarEventoStripe(stripe, eventoAssinatura("customer.subscription.updated", sub))));
  assert.equal(await prisma.tenantRegistry.count({ where: { clientId: client.id } }), 1);
  const loja = await prisma.tenantRegistry.findUniqueOrThrow({ where: { clientId: client.id } });
  assert.equal(await prisma.provisioningJob.count({ where: { tenantId: loja.id } }), 1);
  assert.equal(await prisma.moduleEntitlement.count({ where: { tenantId: loja.id } }), 2);
});

test("assinatura ativa vira direito pago e expira o teste; cancelada revoga e suspende a loja", opt, async () => {
  const { prisma, processarEventoStripe, stripeSintetico, eventoAssinatura } = await carregar();
  const { client, sub } = await novoCenario(prisma);
  await processarEventoStripe(stripeSintetico([sub]), eventoAssinatura("customer.subscription.created", sub));
  const loja = await prisma.tenantRegistry.findUniqueOrThrow({ where: { clientId: client.id } });
  await prisma.tenantRegistry.update({ where: { id: loja.id }, data: { status: "READY", schemaVersion: "x" } });

  const ativa = { ...sub, status: "active" as const, trialEnd: null };
  await processarEventoStripe(stripeSintetico([ativa]), eventoAssinatura("customer.subscription.updated", ativa));
  const d = await prisma.moduleEntitlement.findMany({ where: { tenantId: loja.id }, include: { module: true } });
  assert.deepEqual(d.filter((x) => x.estado === "ATIVO").map((x) => `${x.module.chave}:${x.origem}`), ["CHECKLISTS:PAGO"]);

  const cancelada = { ...sub, status: "canceled" as const };
  await processarEventoStripe(stripeSintetico([cancelada]), eventoAssinatura("customer.subscription.deleted", cancelada));
  const depois = await prisma.moduleEntitlement.findMany({ where: { tenantId: loja.id } });
  assert.equal(depois.filter((x) => x.estado === "ATIVO").length, 0);
  assert.equal((await prisma.tenantRegistry.findUniqueOrThrow({ where: { id: loja.id } })).status, "SUSPENDED");
  assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: client.id } })).acessoLiberado, false);
});

test("exclusão programada só agenda: grava datas da política e não apaga nada", opt, async () => {
  const { prisma, processarEventoStripe, stripeSintetico, eventoAssinatura } = await carregar();
  const { agendarExclusao } = await import("@/lib/lojas");
  const { client, sub } = await novoCenario(prisma);
  await processarEventoStripe(stripeSintetico([sub]), eventoAssinatura("customer.subscription.created", sub));
  const loja = await prisma.tenantRegistry.findUniqueOrThrow({ where: { clientId: client.id } });
  const fim = new Date("2027-06-01T12:00:00Z");
  const com = await agendarExclusao({ tenantId: loja.id, motivo: "cancelamento com aviso", comAviso: true, encerramentoEm: fim, criadoPor: "teste" });
  assert.equal(com.exportacaoAte?.toISOString().slice(0, 10), "2027-07-01");
  const sem = await agendarExclusao({ tenantId: loja.id, motivo: "inadimplência", comAviso: false, encerramentoEm: fim, criadoPor: "teste" });
  assert.equal(sem.exportacaoAte, null);
  assert.equal(sem.exclusaoEm.toISOString().slice(0, 10), "2027-06-01");
  assert.equal((await prisma.tenantRegistry.findUniqueOrThrow({ where: { id: loja.id } })).status, "PREPARING");
});
