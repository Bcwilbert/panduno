// Integração do ticket 03: o worker copia a configuração de IA do Center para a identidade, byte a byte, usando uma
// role restrita com o MESMO GRANT de produção (lido de infra/kvm/init-producao.sql), e não com a role dona do banco.
// Exige os bancos do ambiente local (infra/dev) com as migrações do Center aplicadas. Uso: npm run test:integracao
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { centro, encerrarCentro } from "../src/worker/centro";
import { sincronizarIa } from "../src/worker/ia";
import { prisma } from "../src/lib/db";
import { configuracaoIaDaLoja } from "../src/lib/ia/config";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { cifrarChaveIa } from "../../admin/src/lib/ia/cripto";
import { opt as optBanco, temBanco } from "./helpers";

const opt = { ...optBanco, concurrency: false };
const CANARIO = "CANARIO-worker-" + randomBytes(10).toString("hex");
const ROLE = `panduno_worker_center_teste_${randomBytes(4).toString("hex")}`;
const SENHA = randomBytes(18).toString("hex");
let restrito: Pool | null = null;
let anterior: Record<string, unknown> | null = null;
const lojaHabilitada = `lj_${randomBytes(12).toString("hex")}`;
const lojaFora = `lj_${randomBytes(12).toString("hex")}`;

function urlComo(urlBase: string, usuario: string, senha: string) {
  const u = new URL(urlBase);
  u.username = usuario;
  u.password = senha;
  return u.toString();
}

before(async () => {
  if (!temBanco) return;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const prov = new Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 1 });
  await prov.query(`CREATE ROLE ${ROLE} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${SENHA}'`);
  await prov.end();
  // O dono do Center concede o mesmo que produção: CONNECT, USAGE e as linhas de AiConfig do init-producao.sql.
  const sql = await readFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/kvm/init-producao.sql"), "utf8");
  const grantsIa = sql.split("\n").filter((l) => /^GRANT .*"AiConfig/.test(l));
  assert.ok(grantsIa.length > 0, "o GRANT de AiConfig está no init-producao.sql");
  const c = centro();
  await c.query(`GRANT CONNECT ON DATABASE panduno TO ${ROLE}`);
  await c.query(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
  for (const g of grantsIa) await c.query(g.replace(/panduno_worker_center/g, ROLE));
  // O worker já tem SELECT em Client e TenantRegistry em produção (linhas anteriores do init-producao.sql).
  await c.query(`GRANT SELECT ON "Client", "TenantRegistry" TO ${ROLE}`);
  restrito = new Pool({ connectionString: urlComo(process.env.CENTER_DATABASE_URL!, ROLE, SENHA), max: 1 });

  anterior = (await c.query(`SELECT * FROM "AiConfig" WHERE id = 'principal'`)).rows[0] ?? null;
  // As duas lojas existem no Center como lojas de cliente modelo (o worker só habilita loja de cliente modelo).
  for (const [i, tenantId] of [lojaHabilitada, lojaFora].entries()) {
    const clientId = `cli_ia_${randomBytes(5).toString("hex")}`;
    await c.query(`INSERT INTO "Client" (id, nome, contato, whatsapp, email, modelo) VALUES ($1, $2, 'Equipe', '11999990000', $3, true)`, [clientId, `Loja IA ${i}`, `${clientId}@exemplo.test`]);
    await c.query(`INSERT INTO "TenantRegistry" (id, "clientId") VALUES ($1, $2)`, [tenantId, clientId]);
  }
  await prisma.tenantProjection.createMany({
    data: [lojaHabilitada, lojaFora].map((tenantId) => ({ tenantId, nomeLoja: "Loja de teste IA", statusLoja: "READY" })),
  });
});

after(async () => {
  if (!temBanco) return;
  const c = centro();
  await c.query(`DELETE FROM "AiConfig" WHERE id = 'principal'`);
  if (anterior) {
    const cols = Object.keys(anterior);
    await c.query(`INSERT INTO "AiConfig" (${cols.map((k) => `"${k}"`).join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})`, cols.map((k) => { const v = anterior![k]; return v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v; }));
  }
  await prisma.tenantProjection.deleteMany({ where: { tenantId: { in: [lojaHabilitada, lojaFora] } } });
  const clientes = (await c.query(`SELECT "clientId" FROM "TenantRegistry" WHERE id = ANY($1)`, [[lojaHabilitada, lojaFora]])).rows.map((x: { clientId: string }) => x.clientId);
  await c.query(`DELETE FROM "TenantRegistry" WHERE id = ANY($1)`, [[lojaHabilitada, lojaFora]]);
  await c.query(`DELETE FROM "Client" WHERE id = ANY($1)`, [clientes]);
  await restrito?.end();
  await c.query(`REVOKE ALL ON "AiConfig", "Client", "TenantRegistry" FROM ${ROLE}`).catch(() => undefined);
  await c.query(`REVOKE USAGE ON SCHEMA public FROM ${ROLE}`).catch(() => undefined);
  await c.query(`REVOKE CONNECT ON DATABASE panduno FROM ${ROLE}`).catch(() => undefined);
  const prov = new Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 1 });
  await prov.query(`DROP ROLE IF EXISTS ${ROLE}`).catch(() => undefined);
  await prov.end();
  await encerrarCentro();
  await encerrarTodosOsPools();
  await prisma.$disconnect();
});

async function gravarNoCenter(p: { ligada: boolean; chaveCifrada: string; lojas: { tenantId: string; desde: string }[] }) {
  await centro().query(
    `INSERT INTO "AiConfig" (id, ligada, fornecedor, modelo, "chaveCifrada", "chaveFim", "tetoLevantamentoCentavos", "tetoMensalCentavos", lojas, "atualizadoEm")
     VALUES ('principal', $1, 'anthropic', 'claude-haiku-5-5', $2, 'xxxx', 100, 3000, $3::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET ligada = EXCLUDED.ligada, fornecedor = EXCLUDED.fornecedor, modelo = EXCLUDED.modelo, "chaveCifrada" = EXCLUDED."chaveCifrada",
       "tetoLevantamentoCentavos" = EXCLUDED."tetoLevantamentoCentavos", "tetoMensalCentavos" = EXCLUDED."tetoMensalCentavos", lojas = EXCLUDED.lojas, "atualizadoEm" = now()`,
    [p.ligada, p.chaveCifrada, JSON.stringify(p.lojas)],
  );
}

test("A9: a role restrita lê AiConfig e é recusada ao escrever nela e ao ler Setting e o histórico", opt, async () => {
  await gravarNoCenter({ ligada: true, chaveCifrada: cifrarChaveIa(CANARIO, "anthropic"), lojas: [] });
  const r = restrito!;
  assert.equal((await r.query(`SELECT count(*)::int AS n FROM "AiConfig"`)).rows[0].n, 1);
  await assert.rejects(r.query(`UPDATE "AiConfig" SET ligada = false`), /permission denied/);
  await assert.rejects(r.query(`INSERT INTO "AiConfig" (id, "atualizadoEm") VALUES ('outra', now())`), /permission denied/);
  await assert.rejects(r.query(`DELETE FROM "AiConfig"`), /permission denied/);
  await assert.rejects(r.query(`SELECT * FROM "Setting"`), /permission denied/);
  await assert.rejects(r.query(`SELECT * FROM "AiConfigMudanca"`), /permission denied/);
});

test("A8: depois de uma rodada, o texto cifrado na identidade é idêntico ao do Center, com o worker sem IA_ENCRYPTION_KEY", opt, async () => {
  const cifrada = cifrarChaveIa(CANARIO, "anthropic");
  await gravarNoCenter({ ligada: true, chaveCifrada: cifrada, lojas: [{ tenantId: lojaHabilitada, desde: "2026-11-30T12:00:00.000Z" }] });
  const chave = process.env.IA_ENCRYPTION_KEY;
  delete process.env.IA_ENCRYPTION_KEY;
  const r = await sincronizarIa(restrito!);
  process.env.IA_ENCRYPTION_KEY = chave;
  assert.ok(r.configurado && r.copiou);
  const copia = await prisma.iaConfigProjecao.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(copia.chaveCifrada, cifrada, "cópia byte a byte");
  assert.ok(!JSON.stringify(copia).includes(CANARIO), "a identidade não guarda a chave aberta");
  const proj = await prisma.tenantProjection.findMany({ where: { tenantId: { in: [lojaHabilitada, lojaFora] } }, orderBy: { tenantId: "asc" } });
  assert.equal(proj.find((p) => p.tenantId === lojaHabilitada)?.iaHabilitada, true);
  assert.equal(proj.find((p) => p.tenantId === lojaFora)?.iaHabilitada, false);
});

test("A7: o app só libera a loja habilitada; cópia adulterada ou desligada no Center fica indisponível na próxima rodada", opt, async () => {
  const ok = await configuracaoIaDaLoja(lojaHabilitada);
  assert.ok(ok.disponivel && ok.chave === CANARIO, JSON.stringify(ok));
  assert.deepEqual(await configuracaoIaDaLoja(lojaFora), { disponivel: false, motivo: "loja_nao_habilitada" });

  const copia = await prisma.iaConfigProjecao.findUniqueOrThrow({ where: { id: "principal" } });
  const [v, iv, tag, dados] = copia.chaveCifrada!.split(":");
  const b = Buffer.from(dados, "base64");
  b[0] ^= 1;
  await prisma.iaConfigProjecao.update({ where: { id: "principal" }, data: { chaveCifrada: [v, iv, tag, b.toString("base64")].join(":") } });
  assert.deepEqual(await configuracaoIaDaLoja(lojaHabilitada), { disponivel: false, motivo: "chave_ilegivel" });

  await gravarNoCenter({ ligada: false, chaveCifrada: copia.chaveCifrada!, lojas: [{ tenantId: lojaHabilitada, desde: "2026-11-30T12:00:00.000Z" }] });
  await sincronizarIa(restrito!);
  assert.deepEqual(await configuracaoIaDaLoja(lojaHabilitada), { disponivel: false, motivo: "desligada" });
});

test("sem configuração no Center, a cópia some e nenhuma loja fica habilitada", opt, async () => {
  await centro().query(`DELETE FROM "AiConfig" WHERE id = 'principal'`);
  const r = await sincronizarIa(restrito!);
  assert.equal(r.configurado, false);
  assert.equal(await prisma.iaConfigProjecao.count(), 0);
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: lojaHabilitada } })).iaHabilitada, false);
});

test("loja cujo cliente deixou de ser modelo perde a IA na próxima rodada, mesmo com a lista igual", opt, async () => {
  await gravarNoCenter({ ligada: true, chaveCifrada: cifrarChaveIa(CANARIO, "anthropic"), lojas: [{ tenantId: lojaHabilitada, desde: "2026-11-30T12:00:00.000Z" }] });
  await sincronizarIa(restrito!);
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: lojaHabilitada } })).iaHabilitada, true);
  await centro().query(`UPDATE "Client" SET modelo = false WHERE id = (SELECT "clientId" FROM "TenantRegistry" WHERE id = $1)`, [lojaHabilitada]);
  await sincronizarIa(restrito!);
  assert.equal((await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: lojaHabilitada } })).iaHabilitada, false);
});

test("linha vazia no Center conta como sem configuração, e cada rodada marca a conferência da cópia", opt, async () => {
  await centro().query(`DELETE FROM "AiConfig" WHERE id = 'principal'`);
  await centro().query(`INSERT INTO "AiConfig" (id, "atualizadoEm") VALUES ('principal', now())`);
  const r = await sincronizarIa(restrito!);
  assert.equal(r.configurado, false);
  assert.equal(await prisma.iaConfigProjecao.count(), 0);
  await gravarNoCenter({ ligada: true, chaveCifrada: cifrarChaveIa(CANARIO, "anthropic"), lojas: [] });
  await sincronizarIa(restrito!);
  const antes = (await prisma.iaConfigProjecao.findUniqueOrThrow({ where: { id: "principal" } })).verificadoEm;
  await new Promise((r) => setTimeout(r, 20));
  await sincronizarIa(restrito!);
  const depois = (await prisma.iaConfigProjecao.findUniqueOrThrow({ where: { id: "principal" } })).verificadoEm;
  assert.ok(depois.getTime() > antes.getTime());
});
