import { randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { SubscriptionStatus, TenantStatus } from "@/generated/prisma/enums";
import type { Tom } from "@/components/pill";
import { calcularRetencao, type PoliticaParametros } from "@/lib/politica-comercial";

type Tx = Prisma.TransactionClient;

// Id opaco da loja: é o que o produto, os bancos e os eventos usam. Não revela o cliente.
export const novoIdLoja = () => `lj_${randomBytes(12).toString("hex")}`;
export const chaveProvisionamento = (tenantId: string) => `provision:${tenantId}`;

const ELEGIVEIS: SubscriptionStatus[] = ["TRIALING", "ACTIVE"];

// Situação da loja como a equipe lê na central.
export const STATUS_LOJA: Record<TenantStatus, { rotulo: string; tom: Tom }> = {
  PREPARING: { rotulo: "Preparando", tom: "mel" },
  READY: { rotulo: "Pronta", tom: "verde" },
  SUSPENDED: { rotulo: "Suspensa", tom: "bege" },
  ERROR: { rotulo: "Erro", tom: "vermelho" },
  CLOSED: { rotulo: "Encerrada", tom: "bege" },
};

// Resume as assinaturas do cliente num estado só: a melhor situação vence.
export function estadoEfetivo(statuses: SubscriptionStatus[]): SubscriptionStatus | null {
  for (const s of ["ACTIVE", "TRIALING", "PAST_DUE", "INCOMPLETE", "CANCELED"] as const) if (statuses.includes(s)) return s;
  return null;
}

async function idsDosModulos(tx: Tx) {
  const mods = await tx.module.findMany({ select: { id: true, chave: true } });
  return Object.fromEntries(mods.map((m) => [m.chave, m.id])) as Record<string, string>;
}

// Projeção de direitos por loja e módulo. O Stripe confirma a cobrança; quem decide o que a loja pode usar é isto.
// Teste: Checklists e WhatsApp com validade própria. Ativa: Checklists pago e o teste expira.
// O WhatsApp pago (adicional de R$ 19,90) depende de aceite expresso e fica para a Entrega 3.
export async function projetarDireitos(
  tx: Tx,
  tenantId: string,
  efetivo: SubscriptionStatus | null,
  ref: { subscriptionId: string | null; trialEndsAt: Date | null; inicio: Date },
) {
  if (efetivo === "PAST_DUE" || efetivo === "INCOMPLETE" || efetivo === null) return;
  const agora = new Date();
  const mods = await idsDosModulos(tx);
  const chaveDe = (moduleId: string, origem: "TRIAL" | "PAGO") => ({ tenantId_moduleId_origem: { tenantId, moduleId, origem } });

  if (efetivo === "TRIALING") {
    for (const chave of ["CHECKLISTS", "WHATSAPP"]) {
      await tx.moduleEntitlement.upsert({
        where: chaveDe(mods[chave], "TRIAL"),
        create: { tenantId, moduleId: mods[chave], origem: "TRIAL", inicio: ref.inicio, fim: ref.trialEndsAt, subscriptionId: ref.subscriptionId },
        update: { estado: "ATIVO", fim: ref.trialEndsAt, subscriptionId: ref.subscriptionId },
      });
    }
    return;
  }
  if (efetivo === "ACTIVE") {
    await tx.moduleEntitlement.upsert({
      where: chaveDe(mods.CHECKLISTS, "PAGO"),
      create: { tenantId, moduleId: mods.CHECKLISTS, origem: "PAGO", inicio: agora, fim: null, subscriptionId: ref.subscriptionId },
      update: { estado: "ATIVO", fim: null, subscriptionId: ref.subscriptionId },
    });
    await tx.moduleEntitlement.updateMany({ where: { tenantId, origem: "TRIAL", estado: "ATIVO" }, data: { estado: "EXPIRADO" } });
    return;
  }
  // CANCELED: revoga tudo.
  await tx.moduleEntitlement.updateMany({ where: { tenantId, estado: "ATIVO" }, data: { estado: "REVOGADO", fim: agora } });
}

// Garante a loja do cliente e o trabalho de provisionamento (chave provision:<tenantId>). Caminho único do webhook
// e do script da loja modelo; repetir não duplica nada.
export async function garantirLojaEProvisionamento(tx: Tx, clientId: string) {
  // skipDuplicates = ON CONFLICT DO NOTHING: dois eventos simultâneos não geram duas lojas.
  await tx.tenantRegistry.createMany({ data: [{ id: novoIdLoja(), clientId }], skipDuplicates: true });
  const tenant = await tx.tenantRegistry.findUniqueOrThrow({ where: { clientId } });
  await tx.provisioningJob.createMany({
    data: [{ tenantId: tenant.id, idempotencyKey: chaveProvisionamento(tenant.id) }],
    skipDuplicates: true,
  });
  // Evento repetido depois de uma falha definitiva recoloca o trabalho na fila.
  await tx.provisioningJob.updateMany({
    where: { tenantId: tenant.id, status: "FAILED" },
    data: { status: "PENDING", tentativas: 0, proximaTentativaEm: new Date(), erro: null },
  });
  return tenant;
}

// Chamado depois de cada sincronização de assinatura (webhook). Idempotente: repetir o evento
// reencontra a mesma loja, o mesmo trabalho e os mesmos direitos.
export async function aplicarEstadoComercial(clientId: string): Promise<{ tenantId: string | null }> {
  return prisma.$transaction(async (tx) => {
    // Loja modelo não tem assinatura: o estado comercial nunca a suspende nem mexe nos direitos dela.
    const cliente = await tx.client.findUnique({ where: { id: clientId }, select: { modelo: true } });
    if (cliente?.modelo) {
      const t = await tx.tenantRegistry.findUnique({ where: { clientId }, select: { id: true } });
      return { tenantId: t?.id ?? null };
    }
    const subs = await tx.subscription.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
    const efetivo = estadoEfetivo(subs.map((s) => s.status));
    const principal = subs.find((s) => s.status === efetivo) ?? subs[0] ?? null;
    let tenant = await tx.tenantRegistry.findUnique({ where: { clientId } });

    if (efetivo && ELEGIVEIS.includes(efetivo)) {
      tenant = await garantirLojaEProvisionamento(tx, clientId);
      if (tenant.status === "SUSPENDED" && tenant.schemaVersion) {
        tenant = await tx.tenantRegistry.update({ where: { id: tenant.id }, data: { status: "READY" } });
      }
      const politica = await tx.commercialPolicy.findFirst({ where: { ativa: true }, orderBy: { versao: "desc" } });
      if (politica) {
        await tx.policyAcceptance.createMany({
          data: subs.filter((s) => ELEGIVEIS.includes(s.status)).map((s) => ({ subscriptionId: s.id, policyId: politica.id, origem: "CHECKOUT_STRIPE" })),
          skipDuplicates: true,
        });
      }
    }

    if (tenant) {
      await projetarDireitos(tx, tenant.id, efetivo, {
        subscriptionId: principal?.id ?? null,
        trialEndsAt: principal?.trialEndsAt ?? null,
        inicio: principal?.createdAt ?? new Date(),
      });
      if (efetivo === "CANCELED" && tenant.status === "READY") {
        await tx.tenantRegistry.update({ where: { id: tenant.id }, data: { status: "SUSPENDED" } });
      }
    }
    return { tenantId: tenant?.id ?? null };
  });
}

// Agenda a exclusão dos dados operacionais de uma loja encerrada. Só registra: apagar é uma operação
// separada, manual e auditada, que não existe nesta entrega.
export async function agendarExclusao(input: {
  tenantId: string;
  motivo: string;
  comAviso: boolean;
  encerramentoEm: Date;
  criadoPor: string;
}) {
  const dono = await prisma.tenantRegistry.findUniqueOrThrow({ where: { id: input.tenantId }, select: { client: { select: { modelo: true } } } });
  if (dono.client.modelo) throw new Error("A loja modelo não tem contrato: não pode ter exclusão programada.");
  const politica = await prisma.commercialPolicy.findFirstOrThrow({ where: { ativa: true }, orderBy: { versao: "desc" } });
  const r = calcularRetencao(politica as PoliticaParametros, input.comAviso, input.encerramentoEm);
  return prisma.exclusaoProgramada.create({
    data: {
      tenantId: input.tenantId,
      motivo: input.motivo,
      comAviso: input.comAviso,
      encerramentoEm: input.encerramentoEm,
      acessoOperacionalAte: r.acessoOperacionalAte,
      exportacaoAte: r.exportacaoAte,
      exclusaoEm: r.exclusaoEm,
      policyId: politica.id,
      criadoPor: input.criadoPor,
    },
  });
}
