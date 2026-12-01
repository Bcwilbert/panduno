import { test, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { centro, encerrarCentro, reservarJob } from "../src/worker/centro";
import { nomesDaLoja } from "../src/worker/passos";
import { comProvisionador } from "../src/worker/admin-pg";
import { migrarBanco, listarMigracoes } from "../src/lib/tenant/migrar";
import { prisma } from "../src/lib/db";
import { decifrar } from "../src/lib/cripto";
import { criarLojaNoCenter, opt, provisionar, tornarElegivelAgora } from "./helpers";

after(async () => {
  await encerrarCentro();
  await prisma.$disconnect();
});

const contar = async (sql: string, params: unknown[] = []) => Number((await centro().query(sql, params)).rows[0].n);
const bancosDaLoja = (tenantId: string) =>
  comProvisionador(undefined, async (c) => Number((await c.query("SELECT count(*) AS n FROM pg_database WHERE datname = $1", [nomesDaLoja(tenantId).dbName])).rows[0].n));
const rolesDaLoja = (tenantId: string) =>
  comProvisionador(undefined, async (c) => Number((await c.query("SELECT count(*) AS n FROM pg_roles WHERE rolname = $1", [nomesDaLoja(tenantId).roleName])).rows[0].n));

test("helper: a loja de teste nasce elegível para o worker (TIMESTAMP(3) arredonda o DEFAULT para o futuro)", opt, async () => {
  // A causa da intermitência, sem depender do relógio: 0,0006 s guardado em TIMESTAMP(3) vira 0,001 s, à frente de 0,0009 s.
  const r = await centro().query(`SELECT '2026-01-01 00:00:00.000600'::timestamp(3) > '2026-01-01 00:00:00.000900'::timestamp AS futuro`);
  assert.equal(r.rows[0].futuro, true);
  for (let i = 0; i < 20; i++) {
    const loja = await criarLojaNoCenter(`Elegivel${i}`);
    const e = await centro().query(`SELECT "proximaTentativaEm" <= now() AS ok FROM "ProvisioningJob" WHERE id = $1`, [loja.jobId]);
    assert.equal(e.rows[0].ok, true, "elegível na hora, sem esperar o relógio passar do arredondamento");
    const job = await reservarJob("teste", 300, loja.tenantId);
    assert.equal(job?.id, loja.jobId);
    await centro().query(`UPDATE "ProvisioningJob" SET status = 'DONE' WHERE id = $1`, [loja.jobId]);
  }
});

test("o worker abre a loja do zero: banco, role, schema, titular, convite na outbox e READY", opt, async () => {
  const loja = await criarLojaNoCenter("Zero");
  const r = await provisionar(loja);
  assert.equal(r.ok, true, r.erro);

  assert.equal(await bancosDaLoja(loja.tenantId), 1);
  assert.equal(await rolesDaLoja(loja.tenantId), 1);
  const reg = (await centro().query(`SELECT status::text, "dbName", "schemaVersion", "readyAt" FROM "TenantRegistry" WHERE id = $1`, [loja.tenantId])).rows[0];
  assert.equal(reg.status, "READY");
  assert.equal(reg.dbName, nomesDaLoja(loja.tenantId).dbName);
  assert.equal(reg.schemaVersion, listarMigracoes().at(-1)!.nome);
  assert.ok(reg.readyAt);
  assert.equal((await centro().query(`SELECT status::text FROM "ProvisioningJob" WHERE id = $1`, [loja.jobId])).rows[0].status, "DONE");
  assert.equal(await contar(`SELECT count(*) AS n FROM "ProvisioningStep" WHERE "jobId" = $1 AND status = 'DONE'`, [loja.jobId]), 9);

  assert.equal(await prisma.tenantInvite.count({ where: { tenantId: loja.tenantId, papel: "TITULAR" } }), 1);
  assert.equal(await prisma.emailOutbox.count({ where: { tenantId: loja.tenantId, status: "PENDENTE" } }), 1);
  const vinculo = await prisma.tenantMembership.findMany({ where: { tenantId: loja.tenantId } });
  assert.deepEqual(vinculo.map((v) => `${v.papel}:${v.estado}`), ["TITULAR:CONVIDADO"]);
  const proj = await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } });
  assert.equal(proj.statusLoja, "READY");
  assert.equal(proj.assinaturaStatus, "TRIALING");
  // O Center guarda só o destino. A credencial mora cifrada no registro do produto.
  const con = await prisma.tenantConnection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } });
  assert.ok(!con.passwordEnc.includes(decifrar(con.passwordEnc)));
});

test("T02: queda depois de criar o banco e antes do convite retoma sem duplicar nada", opt, async () => {
  const loja = await criarLojaNoCenter("T02");
  const queda = await provisionar(loja, {
    antesDoPasso: (p) => {
      if (p === "convite") throw new Error("queda simulada antes do convite");
    },
  });
  assert.equal(queda.ok, false);
  assert.match(queda.erro!, /convite/);
  assert.equal(await bancosDaLoja(loja.tenantId), 1, "o banco já existe");
  assert.equal(await prisma.tenantInvite.count({ where: { tenantId: loja.tenantId } }), 0);
  assert.equal((await centro().query(`SELECT status::text FROM "TenantRegistry" WHERE id = $1`, [loja.tenantId])).rows[0].status, "PREPARING");

  await tornarElegivelAgora(loja);
  const retomada = await provisionar(loja);
  assert.equal(retomada.ok, true, retomada.erro);

  const passo = (nome: string) => centro().query(`SELECT execucoes, status::text FROM "ProvisioningStep" WHERE "jobId" = $1 AND passo = $2`, [loja.jobId, nome]).then((r) => r.rows[0]);
  assert.equal((await passo("criar_banco")).execucoes, 1, "retomou do último passo confirmado: não refez o banco");
  assert.equal((await passo("convite")).execucoes, 2);
  assert.equal(await bancosDaLoja(loja.tenantId), 1);
  assert.equal(await rolesDaLoja(loja.tenantId), 1);
  assert.equal(await prisma.tenantInvite.count({ where: { tenantId: loja.tenantId } }), 1);
  assert.equal(await prisma.emailOutbox.count({ where: { tenantId: loja.tenantId } }), 1);
  assert.equal(await prisma.tenantMembership.count({ where: { tenantId: loja.tenantId } }), 1);
  assert.equal(await prisma.appIdentity.count({ where: { email: loja.email } }), 1);
});

test("queda DEPOIS do efeito e antes de anotar o passo: refazer não duplica convite nem e-mail", opt, async () => {
  const loja = await criarLojaNoCenter("Efeito");
  const queda = await provisionar(loja, {
    depoisDoEfeito: (p) => {
      if (p === "convite") throw new Error("queda depois de criar o convite");
    },
  });
  assert.equal(queda.ok, false);
  assert.equal(await prisma.tenantInvite.count({ where: { tenantId: loja.tenantId } }), 1);
  await tornarElegivelAgora(loja);
  assert.equal((await provisionar(loja)).ok, true);
  assert.equal(await prisma.tenantInvite.count({ where: { tenantId: loja.tenantId } }), 1);
  assert.equal(await prisma.emailOutbox.count({ where: { tenantId: loja.tenantId } }), 1);
});

test("reserva com SKIP LOCKED: quatro workers disputando um trabalho, só um leva", opt, async () => {
  const loja = await criarLojaNoCenter("Reserva");
  const reservas = await Promise.all([1, 2, 3, 4].map((i) => reservarJob(`w${i}`, 300, loja.tenantId)));
  assert.equal(reservas.filter(Boolean).length, 1);
  assert.equal(await reservarJob("w5", 300, loja.tenantId), null, "reserva viva não é entregue de novo");
  await centro().query(`UPDATE "ProvisioningJob" SET "reservadoAte" = now() - interval '1 minute' WHERE id = $1`, [loja.jobId]);
  assert.ok(await reservarJob("w6", 300, loja.tenantId), "reserva vencida volta para a fila");
});

test("falhas repetidas esgotam as tentativas: job FAILED e loja em ERROR; novo evento recoloca na fila", opt, async () => {
  const loja = await criarLojaNoCenter("Falha");
  await centro().query(`UPDATE "ProvisioningJob" SET tentativas = 5 WHERE id = $1`, [loja.jobId]);
  const r = await provisionar(loja, { antesDoPasso: () => { throw new Error("sempre falha"); } });
  assert.equal(r.ok, false);
  assert.equal((await centro().query(`SELECT status::text FROM "ProvisioningJob" WHERE id = $1`, [loja.jobId])).rows[0].status, "FAILED");
  assert.equal((await centro().query(`SELECT status::text FROM "TenantRegistry" WHERE id = $1`, [loja.tenantId])).rows[0].status, "ERROR");
});

test("assinatura cancelada durante a preparação: a loja termina SUSPENDED, não READY", opt, async () => {
  const loja = await criarLojaNoCenter("Cancelada", "CANCELED");
  assert.equal((await provisionar(loja)).ok, true);
  assert.equal((await centro().query(`SELECT status::text FROM "TenantRegistry" WHERE id = $1`, [loja.tenantId])).rows[0].status, "SUSPENDED");
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } })).statusLoja, "SUSPENDED");
});

test("a role de execução de uma loja só entra no banco dela e só mexe nos dados", opt, async () => {
  const a = await criarLojaNoCenter("RoleA");
  const b = await criarLojaNoCenter("RoleB");
  assert.equal((await provisionar(a)).ok, true);
  assert.equal((await provisionar(b)).ok, true);
  const conA = await prisma.tenantConnection.findUniqueOrThrow({ where: { tenantId: a.tenantId } });
  const cfg = (banco: string) => ({ host: conA.host, port: conA.port, user: conA.roleName, password: decifrar(conA.passwordEnc), database: banco });

  const noPropria = new Client(cfg(conA.dbName));
  await noPropria.connect();
  try {
    assert.equal((await noPropria.query(`SELECT count(*)::int AS n FROM "Sector"`)).rows[0].n, 0);
    await assert.rejects(() => noPropria.query(`SELECT * FROM _panduno_migracoes`), /permission denied/);
    await assert.rejects(() => noPropria.query(`CREATE TABLE intruso (id int)`), /permission denied/);
    await assert.rejects(() => noPropria.query(`DROP TABLE "Sector"`), /must be owner|permission denied/);
    await assert.rejects(() => noPropria.query(`CREATE ROLE outra LOGIN`), /permission denied/);
  } finally {
    await noPropria.end();
  }
  for (const alheio of [nomesDaLoja(b.tenantId).dbName, "panduno", "panduno_identity", "postgres"]) {
    const c = new Client(cfg(alheio));
    await assert.rejects(() => c.connect(), /permission denied|not permitted|no pg_hba/i, `role da loja A não pode conectar em ${alheio}`);
    await c.end().catch(() => {});
  }
});

test("o migrador é idempotente e recusa migração alterada depois de aplicada", opt, async () => {
  const loja = await criarLojaNoCenter("Migra");
  assert.equal((await provisionar(loja)).ok, true);
  const { dbName } = nomesDaLoja(loja.tenantId);
  await comProvisionador(dbName, async (c) => {
    assert.deepEqual((await migrarBanco(c)).aplicadas, []);
    const adulterada = listarMigracoes().map((m, i) => (i === 0 ? { ...m, checksum: "outro" } : m));
    await assert.rejects(() => migrarBanco(c, adulterada), /foi alterada/);
  });
});
