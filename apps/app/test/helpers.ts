// Apoio dos testes de integração: cria uma loja "do Center" (linhas cruas, sem Stripe), roda o worker
// real e devolve o link do convite lido da outbox. Exige os bancos do ambiente local (infra/dev).
import { randomBytes } from "node:crypto";
import { centro } from "../src/worker/centro";
import { processarProximo, type Ganchos } from "../src/worker/processar";
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import { resolverContexto, type ContextoLoja } from "../src/lib/contexto";

export const temBanco = !!(process.env.IDENTITY_DATABASE_URL && process.env.CENTER_DATABASE_URL && process.env.ADMIN_DATABASE_URL);
export const opt = { skip: temBanco ? false : "sem bancos de teste (use npm run test:integracao)" };

export type LojaDeTeste = { tenantId: string; clientId: string; email: string; nomeLoja: string; jobId: string };

// semAssinatura: cliente sem nenhuma assinatura. modelo: cliente da loja modelo (sem assinatura, módulos de cortesia).
export async function criarLojaNoCenter(
  rotulo: string,
  statusAssinatura: "TRIALING" | "CANCELED" = "TRIALING",
  opcoes: { semAssinatura?: boolean; modelo?: boolean } = {},
): Promise<LojaDeTeste> {
  const semAssinatura = opcoes.semAssinatura || opcoes.modelo;
  const s = randomBytes(5).toString("hex");
  const c = centro();
  const planId = `plan_${s}`;
  const clientId = `cli_${s}`;
  const tenantId = `lj_${randomBytes(12).toString("hex")}`;
  const jobId = `job_${s}`;
  const email = `${rotulo.toLowerCase()}-${s}@exemplo.test`;
  const nomeLoja = `Loja ${rotulo} ${s}`;
  await c.query(`INSERT INTO "Client" (id, nome, contato, whatsapp, email, modelo) VALUES ($1, $2, $3, '11999990000', $4, $5)`, [clientId, nomeLoja, `Titular ${rotulo}`, email, !!opcoes.modelo]);
  if (!semAssinatura) {
    await c.query(`INSERT INTO "Plan" (id, nome, slug, "precoCentavos", intervalo, recursos) VALUES ($1, $2, $3, 5990, 'MONTH', '[]'::jsonb)`, [planId, `Plano ${s}`, `plano-${s}`]);
    await c.query(
      `INSERT INTO "Subscription" (id, "clientId", "planId", status, "trialEndsAt") VALUES ($1, $2, $3, $4::"SubscriptionStatus", now() + interval '7 days')`,
      [`sub_${s}`, clientId, planId, statusAssinatura],
    );
  }
  await c.query(`INSERT INTO "TenantRegistry" (id, "clientId") VALUES ($1, $2)`, [tenantId, clientId]);
  if (opcoes.modelo) {
    await c.query(
      `INSERT INTO "ModuleEntitlement" (id, "tenantId", "moduleId", origem, estado, inicio) SELECT gen_random_uuid()::text, $1, id, 'MODELO', 'ATIVO', now() FROM "Module" WHERE ativo`,
      [tenantId],
    );
  }
  // "proximaTentativaEm" é TIMESTAMP(3): o DEFAULT CURRENT_TIMESTAMP (microssegundos) é ARREDONDADO para milissegundos e
  // pode ficar até 0,5 ms no futuro. Se o provisionar() vier em menos tempo que isso (Postgres local e rápido, como no
  // runner), o "proximaTentativaEm <= now()" do worker ainda é falso e o teste via "Nenhum trabalho elegível". A loja de
  // teste já nasce elegível: o worker de verdade só a pegaria na rodada seguinte, então nada muda no que o teste prova.
  await c.query(`INSERT INTO "ProvisioningJob" (id, "tenantId", "idempotencyKey", "proximaTentativaEm") VALUES ($1, $2, $3, now() - interval '1 second')`, [
    jobId,
    tenantId,
    `provision:${tenantId}`,
  ]);
  return { tenantId, clientId, email, nomeLoja, jobId };
}

export async function provisionar(loja: LojaDeTeste, ganchos: Ganchos = {}) {
  const r = await processarProximo(ganchos, "teste", loja.tenantId);
  if (!r) throw new Error("Nenhum trabalho elegível para a loja de teste.");
  return r;
}

export async function tornarElegivelAgora(loja: LojaDeTeste) {
  await centro().query(`UPDATE "ProvisioningJob" SET "proximaTentativaEm" = now() - interval '1 second', "reservadoAte" = NULL WHERE id = $1`, [loja.jobId]);
}

// O link vem da outbox (o corpo carrega o token em claro até o envio).
export async function tokenDoConviteDaOutbox(tenantId: string, email: string): Promise<string> {
  const m = await prisma.emailOutbox.findFirstOrThrow({ where: { tenantId, para: email, status: "PENDENTE" }, orderBy: { createdAt: "desc" } });
  const { link } = JSON.parse(m.corpo) as { link: string };
  return link.split("/convite/")[1];
}

export async function provisionarEAceitar(rotulo: string, senha = "senha-de-teste-123") {
  const loja = await criarLojaNoCenter(rotulo);
  const r = await provisionar(loja);
  if (!r.ok) throw new Error(`Provisionamento falhou: ${r.erro}`);
  const token = await tokenDoConviteDaOutbox(loja.tenantId, loja.email);
  const { identityId } = await aceitarConvite(token, { senha });
  return { loja, identityId, senha };
}

export async function contextoDe(identityId: string, tenantId: string): Promise<ContextoLoja> {
  const ident = await prisma.appIdentity.findUniqueOrThrow({ where: { id: identityId } });
  const r = await resolverContexto({ identityId, nome: ident.name, email: ident.email }, tenantId, { estrito: true });
  if (r.tipo !== "ok") throw new Error(`Contexto não abriu: ${r.tipo}`);
  return r.ctx;
}
