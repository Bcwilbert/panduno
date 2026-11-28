import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { aplicarEstadoComercial } from "@/lib/lojas";
import type { SubscriptionStatus } from "@/generated/prisma/enums";
import type { Tom } from "@/components/pill";

export const STATUS_ASSINATURA: { valor: SubscriptionStatus; rotulo: string; tom: Tom }[] = [
  { valor: "ACTIVE", rotulo: "Ativa", tom: "verde" },
  { valor: "TRIALING", rotulo: "Em teste", tom: "mel" },
  { valor: "PAST_DUE", rotulo: "Em atraso", tom: "vermelho" },
  { valor: "INCOMPLETE", rotulo: "Incompleta", tom: "bege" },
  { valor: "CANCELED", rotulo: "Cancelada", tom: "bege" },
];

export function rotuloStatus(s: SubscriptionStatus) {
  return STATUS_ASSINATURA.find((x) => x.valor === s)!;
}

export function formatarReais(centavos: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);
}

// "R$ 2.200" quando redondo, "R$ 197,50" quando não.
export function formatarReaisCompacto(centavos: number) {
  const cheio = centavos % 100 === 0;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: cheio ? 0 : 2, maximumFractionDigits: 2 }).format(centavos / 100);
}

export function formatarDia(d: Date | null) {
  return d ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(d) : "—";
}

export function sufixoIntervalo(i: "MONTH" | "YEAR") {
  return i === "MONTH" ? "/mês" : "/ano";
}

// "R$ 197 por mês"
export function precoPorExtenso(centavos: number, i: "MONTH" | "YEAR") {
  return `${formatarReaisCompacto(centavos)} por ${i === "MONTH" ? "mês" : "ano"}`;
}

// Valor mensal equivalente (plano anual dividido por 12), em centavos.
export function valorMensal(centavos: number, i: "MONTH" | "YEAR") {
  return i === "YEAR" ? centavos / 12 : centavos;
}

// Status da Stripe -> status interno. "unpaid" e "incomplete_expired" encerram o acesso;
// "paused" (fim do teste sem cartão) também, porque ninguém está pagando.
export function mapearStatus(s: Stripe.Subscription.Status): SubscriptionStatus {
  switch (s) {
    case "trialing":
      return "TRIALING";
    case "active":
      return "ACTIVE";
    case "past_due":
      return "PAST_DUE";
    case "incomplete":
      return "INCOMPLETE";
    default:
      return "CANCELED";
  }
}

// REGRA DE ACESSO. Libera em TRIALING e ACTIVE. PAST_DUE continua liberado: é o período em que
// a Stripe ainda tenta cobrar de novo (Smart Retries) e cortar o cliente na primeira falha de
// cartão custaria mais caro do que o risco. Quando as tentativas acabam, a Stripe move a
// assinatura para cancelada/unpaid e o acesso cai sozinho. INCOMPLETE e CANCELED bloqueiam.
export const STATUS_COM_ACESSO: SubscriptionStatus[] = ["TRIALING", "ACTIVE", "PAST_DUE"];

export async function recalcularAcesso(clientId: string) {
  const liberado = (await prisma.subscription.count({ where: { clientId, status: { in: STATUS_COM_ACESSO } } })) > 0;
  await prisma.client.update({ where: { id: clientId }, data: { acessoLiberado: liberado } });
  return liberado;
}

const paraData = (ts: number | null | undefined) => (ts ? new Date(ts * 1000) : null);

// Sincroniza uma assinatura da Stripe com o banco. Lê o estado atual direto da Stripe
// (em vez de confiar no corpo do evento), então eventos fora de ordem não regridem o status.
export async function sincronizarAssinatura(stripe: Pick<Stripe, "subscriptions">, subscriptionId: string) {
  let sub: Stripe.Subscription;
  try {
    sub = await stripe.subscriptions.retrieve(subscriptionId);
  } catch (e) {
    if ((e as { code?: string }).code === "resource_missing") {
      console.warn(`[stripe] assinatura ${subscriptionId} não existe na Stripe; ignorada.`);
      return;
    }
    throw e;
  }

  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const item = sub.items.data[0];
  const priceId = item?.price.id;
  const productId = item ? (typeof item.price.product === "string" ? item.price.product : item.price.product.id) : undefined;

  let client = await prisma.client.findUnique({ where: { stripeCustomerId: customerId } });
  if (!client && sub.metadata?.clientId) {
    client = await prisma.client.findUnique({ where: { id: sub.metadata.clientId } });
    if (client && !client.stripeCustomerId) {
      client = await prisma.client.update({ where: { id: client.id }, data: { stripeCustomerId: customerId } });
    }
  }
  if (!client) {
    console.warn(`[stripe] assinatura ${sub.id}: nenhum cliente com o customer ${customerId}; ignorada.`);
    return;
  }

  // Preço antigo (arquivado depois de uma troca de valor) ainda pertence ao mesmo produto/plano.
  const plan =
    (priceId ? await prisma.plan.findFirst({ where: { stripePriceId: priceId } }) : null) ??
    (productId ? await prisma.plan.findFirst({ where: { stripeProductId: productId } }) : null) ??
    (sub.metadata?.planId ? await prisma.plan.findUnique({ where: { id: sub.metadata.planId } }) : null);
  const existente = await prisma.subscription.findUnique({ where: { stripeSubscriptionId: sub.id } });
  const planId = plan?.id ?? existente?.planId;
  if (!planId) {
    console.warn(`[stripe] assinatura ${sub.id}: preço ${priceId} não corresponde a nenhum plano; ignorada.`);
    return;
  }

  const dados = {
    clientId: client.id,
    planId,
    status: mapearStatus(sub.status),
    stripeCustomerId: customerId,
    trialEndsAt: paraData(sub.trial_end),
    currentPeriodEnd: paraData(item?.current_period_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  };
  // Fidelidade: gravada só na criação, a partir do fim do teste (ou do início, se não houve teste).
  // Mudar a fidelidade do plano depois não mexe em quem já assinou.
  let fidelidadeAte: Date | null = null;
  const mesesFidelidade = plan?.fidelidadeMeses ?? 0;
  if (!existente && mesesFidelidade > 0) {
    fidelidadeAte = paraData(sub.trial_end ?? sub.start_date)!;
    fidelidadeAte.setMonth(fidelidadeAte.getMonth() + mesesFidelidade);
  }
  await prisma.subscription.upsert({
    where: { stripeSubscriptionId: sub.id },
    create: { stripeSubscriptionId: sub.id, ...dados, fidelidadeAte },
    update: dados,
  });
  await recalcularAcesso(client.id);
  // Estado elegível enfileira o provisionamento da loja (idempotente) e projeta os direitos por módulo.
  await aplicarEstadoComercial(client.id);
}
