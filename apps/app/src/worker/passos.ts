import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { prisma } from "@/lib/db";
import { cifrar, decifrar } from "@/lib/cripto";
import { emitirConvite } from "@/lib/convites";
import { migrarBanco } from "@/lib/tenant/migrar";
import { configPg } from "@/lib/tenant/pool";
import { comProvisionador } from "./admin-pg";
import * as C from "./centro";

// Os passos da abertura de uma loja (PRD seção 06). Cada passo é idempotente: rodar de novo depois de
// uma queda no meio não duplica banco, role, vínculo, convite nem e-mail. O diário (ProvisioningStep)
// diz de onde retomar; a idempotência garante que repetir é seguro mesmo se a queda foi antes de anotar.
export const PASSOS = [
  "criar_banco",
  "criar_role",
  "migrar",
  "configuracoes_minimas",
  "vinculo_titular",
  "convite",
  "marcador_saude",
  "projetar_direitos",
  "pronto",
] as const;
export type Passo = (typeof PASSOS)[number];

export const ID_LOJA = /^lj_[0-9a-f]{24}$/;

export function nomesDaLoja(tenantId: string) {
  if (!ID_LOJA.test(tenantId)) throw new Error("Identificador de loja inválido.");
  const hex = tenantId.slice(3);
  return { dbName: `panduno_t_${hex}`, roleName: `panduno_app_${hex}` };
}

const aspas = (ident: string) => {
  if (!/^[a-z0-9_]+$/.test(ident)) throw new Error("Identificador SQL inesperado.");
  return `"${ident}"`;
};

const hostDoCluster = () => process.env.TENANT_DB_HOST ?? "127.0.0.1";
const portaDoCluster = () => Number(process.env.TENANT_DB_PORT ?? 5432);

async function conexaoRegistrada(tenantId: string) {
  const c = await prisma.tenantConnection.findUnique({ where: { tenantId } });
  if (!c) throw new Error("Conexão da loja ainda não registrada (passo criar_role).");
  return { ...c, senha: decifrar(c.passwordEnc) };
}

// ---- 1. banco ----
async function criarBanco(tenantId: string) {
  const { dbName } = nomesDaLoja(tenantId);
  await comProvisionador(undefined, async (c) => {
    const existe = await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (existe.rowCount === 0) await c.query(`CREATE DATABASE ${aspas(dbName)}`);
    // Ninguém conecta por herança: só o dono e as roles que receberem CONNECT explicitamente.
    await c.query(`REVOKE CONNECT ON DATABASE ${aspas(dbName)} FROM PUBLIC`);
  });
  await C.gravarDestino(tenantId, dbName, hostDoCluster());
}

// ---- 2. role de execução ----
async function criarRole(tenantId: string) {
  const { dbName, roleName } = nomesDaLoja(tenantId);
  // A senha nasce uma vez e é gravada (cifrada) ANTES de a role existir: refazer o passo reaproveita a mesma.
  let reg = await prisma.tenantConnection.findUnique({ where: { tenantId } });
  if (!reg) {
    await prisma.tenantConnection.createMany({
      data: [{ tenantId, host: hostDoCluster(), port: portaDoCluster(), dbName, roleName, passwordEnc: cifrar(randomBytes(24).toString("base64url")) }],
      skipDuplicates: true,
    });
    reg = await prisma.tenantConnection.findUniqueOrThrow({ where: { tenantId } });
  }
  const senha = decifrar(reg.passwordEnc);
  if (!/^[A-Za-z0-9_-]+$/.test(senha)) throw new Error("Senha de loja com caracteres inesperados.");
  const limite = Number(process.env.TENANT_ROLE_CONN_LIMIT ?? 20);
  await comProvisionador(undefined, async (c) => {
    const existe = await c.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [roleName]);
    const opcoes = `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT ${Math.trunc(limite)} PASSWORD '${senha}'`;
    await c.query(`${existe.rowCount === 0 ? "CREATE" : "ALTER"} ROLE ${aspas(roleName)} ${opcoes}`);
    await c.query(`GRANT CONNECT ON DATABASE ${aspas(dbName)} TO ${aspas(roleName)}`);
  });
}

// Privilégios mínimos da role de execução: só dados do schema da loja, nada de DDL, nada do controle de migração.
export async function aplicarPrivilegios(c: Client, roleName: string) {
  const r = aspas(roleName);
  await c.query(`REVOKE ALL ON SCHEMA public FROM PUBLIC`);
  await c.query(`GRANT USAGE ON SCHEMA public TO ${r}`);
  await c.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r}`);
  await c.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${r}`);
  await c.query(`REVOKE ALL ON TABLE _panduno_migracoes FROM ${r}`);
}

// ---- 3. migrações ----
async function migrar(tenantId: string) {
  const { dbName, roleName } = nomesDaLoja(tenantId);
  const { versao } = await comProvisionador(dbName, async (c) => {
    const r = await migrarBanco(c);
    await aplicarPrivilegios(c, roleName);
    return r;
  });
  await C.gravarVersaoSchema(tenantId, versao);
  await prisma.tenantConnection.update({ where: { tenantId }, data: { schemaVersion: versao } });
}

// ---- 4. configurações mínimas ----
async function configuracoesMinimas(tenantId: string) {
  const { dbName } = nomesDaLoja(tenantId);
  const loja = await C.lerLoja(tenantId);
  await comProvisionador(dbName, async (c) => {
    const padroes: [string, string][] = [
      ["loja_id", tenantId],
      ["nome_loja", loja.nomeLoja],
      ["fuso_horario", "America/Sao_Paulo"],
      ["idioma", "pt-BR"],
      ["gerente_consulta_assinatura", "false"],
    ];
    for (const [k, v] of padroes) {
      await c.query(`INSERT INTO "TenantSetting" (key, value, "updatedAt") VALUES ($1, $2, now()) ON CONFLICT (key) DO NOTHING`, [k, v]);
    }
    await c.query(
      `INSERT INTO "AuditTrail" (id, acao, entidade, "entidadeId", detalhe)
       SELECT gen_random_uuid()::text, 'loja.criada', 'loja', $1, '{}'::jsonb WHERE NOT EXISTS (SELECT 1 FROM "AuditTrail" WHERE acao = 'loja.criada')`,
      [tenantId],
    );
  });
}

// ---- 5. vínculo do titular ----
// A identidade nasce "casca" (sem senha) e o vínculo como CONVIDADO; a senha e o ATIVO vêm no aceite do convite.
// Um e-mail que já existe reaproveita a identidade, mas o vínculo é por loja: nenhum dado se mistura.
async function vinculoTitular(tenantId: string) {
  const loja = await C.lerLoja(tenantId);
  if (!loja.email) throw new Error("O cliente não tem e-mail: não há para quem convidar o titular.");
  const email = loja.email.trim().toLowerCase();
  const identidade = await prisma.appIdentity.upsert({
    where: { email },
    create: { id: crypto.randomUUID(), email, name: loja.contato.trim() || loja.nomeLoja, emailVerified: false },
    update: {},
  });
  await prisma.tenantMembership.upsert({
    where: { tenantId_identityId: { tenantId, identityId: identidade.id } },
    create: { tenantId, identityId: identidade.id, papel: "TITULAR", estado: "CONVIDADO" },
    update: {},
  });
}

// ---- 6. convite do titular (+ e-mail na outbox, na mesma transação) ----
async function convite(tenantId: string) {
  const loja = await C.lerLoja(tenantId);
  await emitirConvite({
    tenantId,
    nomeLoja: loja.nomeLoja,
    email: loja.email!,
    nome: loja.contato.trim() || loja.nomeLoja,
    papel: "TITULAR",
    chaveIdempotencia: `convite:titular:${tenantId}`,
  });
}

// ---- 7. marcador de saúde: escreve e lê pela role de EXECUÇÃO, a mesma que o app usa ----
async function marcadorDeSaude(tenantId: string) {
  const reg = await conexaoRegistrada(tenantId);
  const c = new Client(configPg({ host: reg.host, port: reg.port, dbName: reg.dbName, roleName: reg.roleName, senha: reg.senha }, 1, 1000));
  await c.connect();
  try {
    const marca = new Date().toISOString();
    await c.query(
      `INSERT INTO "TenantSetting" (key, value, "updatedAt") VALUES ('_saude', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()`,
      [marca],
    );
    const lido = await c.query<{ value: string }>(`SELECT value FROM "TenantSetting" WHERE key = '_saude'`);
    if (lido.rows[0]?.value !== marca) throw new Error("O marcador de saúde da loja não voltou igual ao gravado.");
    const loja = await c.query<{ value: string }>(`SELECT value FROM "TenantSetting" WHERE key = 'loja_id'`);
    if (loja.rows[0]?.value !== tenantId) throw new Error("O banco não é o desta loja (loja_id diferente).");
  } finally {
    await c.end();
  }
}

// ---- 8. projeção para o produto ----
// Copia para o banco de identidade o que o Center decidiu: plano, teste, direitos por módulo e a política aceita.
export async function projetarLoja(tenantId: string, statusLoja: string) {
  const loja = await C.lerLoja(tenantId);
  // Loja modelo não tem assinatura: o plano é um rótulo fixo e os módulos vêm da cortesia (origem MODELO).
  const sit = loja.modelo ? null : await C.situacaoComercial(loja.clientId);
  const direitos = await C.direitosDaLoja(tenantId);
  const pol = await C.politicaDaAssinatura(sit?.subscriptionId ?? null);
  const dados = {
    nomeLoja: loja.nomeLoja,
    statusLoja,
    planoNome: loja.modelo ? "Loja modelo" : (sit?.planoNome ?? null),
    assinaturaStatus: sit?.status ?? null,
    trialFim: sit?.trialEndsAt ?? null,
    fidelidadeAte: sit?.fidelidadeAte ?? null,
    modulos: direitos.map((d) => ({ chave: d.chave, nome: d.nome, origem: d.origem, estado: d.estado, inicio: d.inicio.toISOString(), fim: d.fim?.toISOString() ?? null })),
    politica: pol ? { ...pol, aceitoEm: undefined } : undefined,
    politicaAceitaEm: pol?.aceitoEm ?? null,
  };
  await prisma.tenantProjection.upsert({ where: { tenantId }, create: { tenantId, ...dados }, update: dados });
}

async function projetarDireitosPasso(tenantId: string) {
  await projetarLoja(tenantId, "PREPARING");
}

// ---- 9. pronta ----
// Reavalia o direito ANTES de abrir: se a assinatura caiu durante a preparação, a loja fica suspensa
// (dados e estado preservados) em vez de pronta. A loja modelo não depende de assinatura: sempre abre.
async function pronto(tenantId: string) {
  const loja = await C.lerLoja(tenantId);
  const sit = loja.modelo ? null : await C.situacaoComercial(loja.clientId);
  const comAcesso = loja.modelo || (!!sit && ["TRIALING", "ACTIVE", "PAST_DUE"].includes(sit.status));
  const status = comAcesso ? "READY" : "SUSPENDED";
  await C.centro().query(
    `UPDATE "TenantRegistry" SET status = $2::"TenantStatus", "readyAt" = CASE WHEN $2 = 'READY' THEN COALESCE("readyAt", now()) ELSE "readyAt" END, "updatedAt" = now() WHERE id = $1`,
    [tenantId, status],
  );
  await projetarLoja(tenantId, status);
}

export const EXECUTORES: Record<Passo, (tenantId: string) => Promise<void>> = {
  criar_banco: criarBanco,
  criar_role: criarRole,
  migrar,
  configuracoes_minimas: configuracoesMinimas,
  vinculo_titular: vinculoTitular,
  convite,
  marcador_saude: marcadorDeSaude,
  projetar_direitos: projetarDireitosPasso,
  pronto,
};
