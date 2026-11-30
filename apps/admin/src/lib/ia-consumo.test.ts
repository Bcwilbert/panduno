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
