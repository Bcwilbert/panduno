import { Pool } from "pg";

// Acesso do worker ao banco do Center. O produto (app) NUNCA usa isto: só o worker tem CENTER_DATABASE_URL.
// SQL cru de propósito: o worker não carrega o cliente Prisma do Center, só lê e escreve as tabelas de loja
// (TenantRegistry, ProvisioningJob/Step, ModuleEntitlement) e lê Client/Subscription/Plan/política.
let pool: Pool | null = null;
export function centro(): Pool {
  if (!pool) {
    const url = process.env.CENTER_DATABASE_URL;
    if (!url) throw new Error("CENTER_DATABASE_URL não está definida.");
    pool = new Pool({ connectionString: url, max: 4 });
  }
  return pool;
}
export async function encerrarCentro() {
  await pool?.end();
  pool = null;
}

export type JobReservado = { id: string; tenantId: string; tentativas: number };

// Reserva um trabalho: SELECT ... FOR UPDATE SKIP LOCKED + marca de reserva (lease) na mesma instrução.
// Dois workers nunca recebem o mesmo trabalho; reserva vencida (worker morreu) volta a ser elegível.
export async function reservarJob(workerId: string, leaseSegundos = 300, apenasLoja?: string): Promise<JobReservado | null> {
  const r = await centro().query(
    `WITH alvo AS (
       SELECT id FROM "ProvisioningJob"
        WHERE status IN ('PENDING','RUNNING')
          AND "proximaTentativaEm" <= now()
          AND ("reservadoAte" IS NULL OR "reservadoAte" < now())
          AND ($3::text IS NULL OR "tenantId" = $3)
        ORDER BY "createdAt"
        FOR UPDATE SKIP LOCKED
        LIMIT 1)
     UPDATE "ProvisioningJob" j
        SET status = 'RUNNING', "reservadoPor" = $1, "reservadoAte" = now() + make_interval(secs => $2),
            tentativas = j.tentativas + 1, "updatedAt" = now()
       FROM alvo WHERE j.id = alvo.id
     RETURNING j.id, j."tenantId", j.tentativas`,
    [workerId, leaseSegundos, apenasLoja ?? null],
  );
  return r.rows[0] ?? null;
}

export async function renovarReserva(jobId: string, leaseSegundos = 300) {
  await centro().query(`UPDATE "ProvisioningJob" SET "reservadoAte" = now() + make_interval(secs => $2), "updatedAt" = now() WHERE id = $1`, [jobId, leaseSegundos]);
}

export type EstadoPasso = { passo: string; status: "PENDING" | "DONE" | "FAILED"; execucoes: number };

export async function garantirPassos(jobId: string, passos: string[]) {
  for (const [i, passo] of passos.entries()) {
    await centro().query(
      `INSERT INTO "ProvisioningStep" (id, "jobId", passo, ordem) VALUES (gen_random_uuid()::text, $1, $2, $3) ON CONFLICT ("jobId", passo) DO NOTHING`,
      [jobId, passo, i],
    );
  }
  const r = await centro().query<EstadoPasso>(`SELECT passo, status, execucoes FROM "ProvisioningStep" WHERE "jobId" = $1 ORDER BY ordem`, [jobId]);
  return r.rows;
}

export const iniciarPasso = (jobId: string, passo: string) =>
  centro().query(`UPDATE "ProvisioningStep" SET execucoes = execucoes + 1, "iniciadoEm" = now(), erro = NULL WHERE "jobId" = $1 AND passo = $2`, [jobId, passo]);
export const concluirPasso = (jobId: string, passo: string) =>
  centro().query(`UPDATE "ProvisioningStep" SET status = 'DONE', "concluidoEm" = now(), erro = NULL WHERE "jobId" = $1 AND passo = $2`, [jobId, passo]);
export const falharPasso = (jobId: string, passo: string, erro: string) =>
  centro().query(`UPDATE "ProvisioningStep" SET status = 'FAILED', erro = $3 WHERE "jobId" = $1 AND passo = $2`, [jobId, passo, erro.slice(0, 500)]);

export async function agendarNovaTentativa(jobId: string, erro: string, atrasoSegundos: number) {
  await centro().query(
    `UPDATE "ProvisioningJob" SET status = 'PENDING', "reservadoPor" = NULL, "reservadoAte" = NULL, erro = $2,
            "proximaTentativaEm" = now() + make_interval(secs => $3), "updatedAt" = now() WHERE id = $1`,
    [jobId, erro.slice(0, 500), atrasoSegundos],
  );
}

export async function falharJobDeVez(jobId: string, tenantId: string, erro: string) {
  await centro().query(`UPDATE "ProvisioningJob" SET status = 'FAILED', "reservadoPor" = NULL, "reservadoAte" = NULL, erro = $2, "updatedAt" = now() WHERE id = $1`, [jobId, erro.slice(0, 500)]);
  await centro().query(`UPDATE "TenantRegistry" SET status = 'ERROR', "updatedAt" = now() WHERE id = $1 AND status = 'PREPARING'`, [tenantId]);
}

export async function concluirJob(jobId: string) {
  await centro().query(`UPDATE "ProvisioningJob" SET status = 'DONE', "reservadoPor" = NULL, "reservadoAte" = NULL, erro = NULL, "updatedAt" = now() WHERE id = $1`, [jobId]);
}

export async function voltarParaPreparando(tenantId: string) {
  await centro().query(`UPDATE "TenantRegistry" SET status = 'PREPARING', "updatedAt" = now() WHERE id = $1 AND status = 'ERROR'`, [tenantId]);
}

export type LojaCenter = { tenantId: string; clientId: string; nomeLoja: string; contato: string; email: string | null; status: string; modelo: boolean };

export async function lerLoja(tenantId: string): Promise<LojaCenter> {
  const r = await centro().query<LojaCenter>(
    `SELECT t.id AS "tenantId", t."clientId", c.nome AS "nomeLoja", c.contato, c.email, t.status, c.modelo
       FROM "TenantRegistry" t JOIN "Client" c ON c.id = t."clientId" WHERE t.id = $1`,
    [tenantId],
  );
  if (!r.rows[0]) throw new Error(`Loja ${tenantId} não existe no registro do Center.`);
  return r.rows[0];
}

export const gravarDestino = (tenantId: string, dbName: string, dbHost: string) =>
  centro().query(`UPDATE "TenantRegistry" SET "dbName" = $2, "dbHost" = $3, "updatedAt" = now() WHERE id = $1`, [tenantId, dbName, dbHost]);
export const gravarVersaoSchema = (tenantId: string, versao: string) =>
  centro().query(`UPDATE "TenantRegistry" SET "schemaVersion" = $2, "updatedAt" = now() WHERE id = $1`, [tenantId, versao]);

// Situação comercial para abrir (ou não) a loja: a melhor assinatura do cliente.
export async function situacaoComercial(clientId: string) {
  const q = await centro().query<{
    status: string;
    planoNome: string;
    trialEndsAt: Date | null;
    fidelidadeAte: Date | null;
    subscriptionId: string;
  }>(
    `SELECT s.status::text AS status, p.nome AS "planoNome", s."trialEndsAt", s."fidelidadeAte", s.id AS "subscriptionId"
       FROM "Subscription" s JOIN "Plan" p ON p.id = s."planId"
      WHERE s."clientId" = $1
      ORDER BY CASE s.status::text WHEN 'ACTIVE' THEN 0 WHEN 'TRIALING' THEN 1 WHEN 'PAST_DUE' THEN 2 ELSE 3 END, s."createdAt" DESC
      LIMIT 1`,
    [clientId],
  );
  return q.rows[0] ?? null;
}

export async function direitosDaLoja(tenantId: string) {
  const r = await centro().query<{ chave: string; nome: string; origem: string; estado: string; inicio: Date; fim: Date | null }>(
    `SELECT m.chave, m.nome, e.origem::text AS origem, e.estado::text AS estado, e.inicio, e.fim
       FROM "ModuleEntitlement" e JOIN "Module" m ON m.id = e."moduleId" WHERE e."tenantId" = $1 ORDER BY m.chave, e.origem`,
    [tenantId],
  );
  return r.rows;
}

export async function politicaDaAssinatura(subscriptionId: string | null) {
  const r = await centro().query(
    `SELECT p.versao, p."multaModo", p."mensalidadeReferenciaCentavos", p."multaTetoPercentualRestante", p.reembolso, p."avisoPrevioDias",
            p."retencaoComAvisoDias", p."retencaoSemAvisoDias", p."retencaoFiscalAnos", a."aceitoEm"
       FROM "PolicyAcceptance" a JOIN "CommercialPolicy" p ON p.id = a."policyId"
      WHERE a."subscriptionId" = $1 ORDER BY p.versao DESC LIMIT 1`,
    [subscriptionId],
  );
  return r.rows[0] ?? null;
}
