import { test, after } from "node:test";
import assert from "node:assert/strict";
import { centro, encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { criarLojaNoCenter, opt, provisionar, tornarElegivelAgora } from "./helpers";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

const statusNoCenter = async (tenantId: string) => (await centro().query<{ status: string }>(`SELECT status::text FROM "TenantRegistry" WHERE id = $1`, [tenantId])).rows[0].status;

test("loja modelo sem assinatura abre READY, com plano 'Loja modelo' e todos os módulos; rodar o job de novo continua READY", opt, async () => {
  const loja = await criarLojaNoCenter("Modelo", "TRIALING", { modelo: true });
  const r = await provisionar(loja);
  assert.equal(r.ok, true, r.erro);
  assert.equal(await statusNoCenter(loja.tenantId), "READY");
  const proj = await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } });
  assert.equal(proj.statusLoja, "READY");
  assert.equal(proj.planoNome, "Loja modelo");
  const modulos = proj.modulos as { chave: string; origem: string; estado: string }[];
  const todos = (await centro().query<{ chave: string }>(`SELECT chave FROM "Module" WHERE ativo`)).rows.map((m) => m.chave).sort();
  assert.deepEqual(modulos.map((m) => m.chave).sort(), todos);
  assert.ok(modulos.every((m) => m.origem === "MODELO" && m.estado === "ATIVO"));

  // Segunda rodada: o trabalho concluído volta à fila e todos os passos são idempotentes.
  await centro().query(`UPDATE "ProvisioningStep" SET status = 'PENDING' WHERE "jobId" = $1 AND passo IN ('projetar_direitos','pronto')`, [loja.jobId]);
  await centro().query(`UPDATE "ProvisioningJob" SET status = 'PENDING' WHERE id = $1`, [loja.jobId]);
  await tornarElegivelAgora(loja);
  assert.equal((await provisionar(loja)).ok, true);
  assert.equal(await statusNoCenter(loja.tenantId), "READY");
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } })).statusLoja, "READY");
});

test("loja normal sem assinatura continua SUSPENDED", opt, async () => {
  const loja = await criarLojaNoCenter("SemAss", "TRIALING", { semAssinatura: true });
  const r = await provisionar(loja);
  assert.equal(r.ok, true, r.erro);
  assert.equal(await statusNoCenter(loja.tenantId), "SUSPENDED");
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } })).statusLoja, "SUSPENDED");
});
