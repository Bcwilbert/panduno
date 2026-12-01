// Consumo de IA no Center (ticket 04): faixas dos selos, arredondamento e a leitura do resumo gravado pelo worker.
// A parte com banco só roda com DATABASE_URL e IA_TESTE_BANCO=sim.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { faixaDe, microParaCentavos, porcentagem } from "./ia/consumo";

test("faixas: dentro abaixo de 80%, perto de 80% a 99%, atingido em 100% ou mais, sem teto quando não há teto", () => {
  const teto = 100; // US$ 1,00 = 1.000.000 micro
  assert.equal(faixaDe(0n, teto), "dentro");
  assert.equal(faixaDe(799_999n, teto), "dentro");
  assert.equal(faixaDe(800_000n, teto), "perto");
  assert.equal(faixaDe(999_999n, teto), "perto");
  assert.equal(faixaDe(1_000_000n, teto), "atingido");
  assert.equal(faixaDe(5_000_000n, teto), "atingido");
  assert.equal(faixaDe(10n, null), "sem_teto");
  assert.equal(faixaDe(10n, 0), "sem_teto");
});

test("recusa por teto: atingido quando o que o app precisaria passa do teto de agora, mesmo com o consumo abaixo de 100%", () => {
  const teto = 5; // US$ 0,05 = 50.000 micro (caso medido pelo QA: a loja parou com 41.800 usados)
  assert.equal(faixaDe(41_800n, teto), "perto", "sem a anotação, a loja já barrada parecia só perto");
  assert.equal(faixaDe(41_800n, teto, 50_600n), "atingido");
  assert.equal(faixaDe(41_800n, 6, 50_600n), "dentro", "subir o teto acima do necessário desfaz o selo");
  assert.equal(faixaDe(10_000n, teto, 50_000n), "dentro", "o necessário igual ao teto ainda caberia: não é recusa por este teto");
  assert.equal(faixaDe(10n, null, 99_999n), "sem_teto");
});

test("micro-dólares viram centavos arredondando para cima; a porcentagem para em 100", () => {
  assert.equal(microParaCentavos(0n), 0);
  assert.equal(microParaCentavos(1n), 1);
  assert.equal(microParaCentavos(10_000n), 1);
  assert.equal(microParaCentavos(10_001n), 2);
  assert.equal(porcentagem(860_000n, 100), 86);
  assert.equal(porcentagem(9_000_000n, 100), 100);
  assert.equal(porcentagem(1n, null), 0);
});

const comBanco = !!process.env.DATABASE_URL && process.env.IA_TESTE_BANCO === "sim";
const opt = { skip: comBanco ? false : "sem DATABASE_URL de teste (exige IA_TESTE_BANCO=sim)" };
const dono = { role: "OWNER" as const };

after(async () => {
  if (!comBanco) return;
  const { prisma } = await import("@/lib/db");
  await prisma.$disconnect();
});

test("o resumo lê o total do mês e o do levantamento por loja, com a faixa de cada uma; só o Dono vê", opt, async () => {
  const { prisma } = await import("@/lib/db");
  const { resumoConsumo } = await import("./ia/consumo");
  const { SemPermissaoIa } = await import("./ia/config");
  const sufixo = randomBytes(4).toString("hex");
  const cliente = await prisma.client.create({ data: { nome: `Loja Consumo ${sufixo}`, contato: "Equipe", whatsapp: "11999990000", email: `consumo-${sufixo}@exemplo.test`, modelo: true } });
  const loja = `lj_${randomBytes(12).toString("hex")}`;
  await prisma.tenantRegistry.create({ data: { id: loja, clientId: cliente.id } });
  await prisma.aiConfig.upsert({ where: { id: "principal" }, create: { id: "principal", tetoLevantamentoCentavos: 100, tetoMensalCentavos: 3000 }, update: { tetoLevantamentoCentavos: 100, tetoMensalCentavos: 3000 } });
  await prisma.aiConsumoDia.createMany({
    data: [
      { tenantId: loja, dia: "2032-03-02", funcao: "onboarding", custoMicro: 500_000n, chamadas: 5 },
      { tenantId: loja, dia: "2032-04-10", funcao: "onboarding", custoMicro: 350_000n, chamadas: 3 },
    ],
  });
  try {
    const r = await resumoConsumo(dono, new Date("2032-04-20T15:00:00Z"));
    const l = r.lojas.find((x) => x.tenantId === loja)!;
    assert.equal(l.nome, `Loja Consumo ${sufixo}`);
    assert.equal(l.levantamentoMicro, 850_000n, "levantamento soma todos os dias");
    assert.equal(l.mesMicro, 350_000n, "neste mês, só abril");
    assert.equal(l.faixa, "perto");
    assert.equal(r.mes, "2032-04");
    assert.ok(r.geral.usadoMicro >= 350_000n);
    for (const role of ["ADMIN", "FINANCEIRO", "COMERCIAL"] as const) await assert.rejects(resumoConsumo({ role }), SemPermissaoIa);
  } finally {
    await prisma.aiConsumoDia.deleteMany({ where: { tenantId: loja } });
  }
});

test("recusa por teto trazida pelo worker: a loja e o geral ficam em 'atingido' abaixo de 100%; subir o teto desfaz", opt, async () => {
  const { prisma } = await import("@/lib/db");
  const { resumoConsumo } = await import("./ia/consumo");
  const sufixo = randomBytes(4).toString("hex");
  const cliente = await prisma.client.create({ data: { nome: `Loja Recusa ${sufixo}`, contato: "Equipe", whatsapp: "11999990000", email: `recusa-${sufixo}@exemplo.test`, modelo: true } });
  const loja = `lj_${randomBytes(12).toString("hex")}`;
  await prisma.tenantRegistry.create({ data: { id: loja, clientId: cliente.id } });
  const antes = await prisma.aiConfig.findUnique({ where: { id: "principal" } });
  // Mês próprio do teste, longe dos outros (o geral soma todas as lojas do mês).
  const mes = `${2200 + Math.floor(Math.random() * 6000)}-07`;
  const agora = new Date(`${mes}-20T15:00:00Z`);
  await prisma.aiConfig.upsert({ where: { id: "principal" }, create: { id: "principal", tetoLevantamentoCentavos: 5, tetoMensalCentavos: 6 }, update: { tetoLevantamentoCentavos: 5, tetoMensalCentavos: 6 } });
  await prisma.aiConsumoDia.create({ data: { tenantId: loja, dia: `${mes}-10`, funcao: "onboarding", custoMicro: 41_800n, chamadas: 38 } });
  await prisma.aiTetoRecusa.createMany({
    data: [
      { escopo: `loja:${loja}`, tenantId: loja, necessarioMicro: 50_800n, recusadoEm: agora },
      { escopo: `mes:${mes}`, mes, necessarioMicro: 63_600n, recusadoEm: agora },
    ],
  });
  try {
    const r = await resumoConsumo(dono, agora);
    assert.equal(r.lojas.find((x) => x.tenantId === loja)!.faixa, "atingido", "loja barrada com 83,6% do teto");
    assert.equal(r.geral.faixa, "atingido", "geral barrado abaixo de 100%");
    assert.ok(r.geral.porcentagem < 100, "a porcentagem continua sendo a do consumo real");
    await prisma.aiConfig.update({ where: { id: "principal" }, data: { tetoLevantamentoCentavos: 100, tetoMensalCentavos: 3000 } });
    const depois = await resumoConsumo(dono, agora);
    assert.equal(depois.lojas.find((x) => x.tenantId === loja)!.faixa, "dentro");
    assert.equal(depois.geral.faixa, "dentro");
  } finally {
    await prisma.aiTetoRecusa.deleteMany({ where: { escopo: { in: [`loja:${loja}`, `mes:${mes}`] } } });
    await prisma.aiConsumoDia.deleteMany({ where: { tenantId: loja } });
    if (antes) await prisma.aiConfig.update({ where: { id: "principal" }, data: { tetoLevantamentoCentavos: antes.tetoLevantamentoCentavos, tetoMensalCentavos: antes.tetoMensalCentavos } });
  }
});
