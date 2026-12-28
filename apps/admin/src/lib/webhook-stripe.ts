import type Stripe from "stripe";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { sincronizarAssinatura } from "@/lib/assinaturas";
import { entregarKit } from "@/lib/kit";

// O tratamento do evento mora aqui (e não na rota) para poder rodar com um payload sintético e um
// "Stripe" de mentira nos testes e na demonstração, sem chamar a Stripe.
export type StripeLeitura = Pick<Stripe, "subscriptions" | "checkout">;

const idDe = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

async function tratar(stripe: StripeLeitura, event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      if (s.mode === "payment") return entregarKit(stripe, s.id);
      if (s.mode !== "subscription") return;
      const customerId = idDe(s.customer);
      if (s.client_reference_id && customerId) {
        // Garante o vínculo Client <-> Customer mesmo se o checkout nasceu fora do nosso fluxo.
        await prisma.client.updateMany({
          where: { id: s.client_reference_id, stripeCustomerId: null },
          data: { stripeCustomerId: customerId },
        });
        const client = await prisma.client.findUnique({ where: { id: s.client_reference_id }, select: { leadId: true } });
        if (client?.leadId) await prisma.lead.updateMany({ where: { id: client.leadId, status: { not: "CONVERTIDO" } }, data: { status: "CONVERTIDO", statusAtualizadoEm: new Date() } });
      }
      const subId = idDe(s.subscription);
      if (subId) await sincronizarAssinatura(stripe, subId);
      return;
    }
    // Pagamento confirmado depois do fim do checkout. A assinatura não passa por aqui: segue pelos eventos dela.
    case "checkout.session.async_payment_succeeded":
      if (event.data.object.mode === "payment") await entregarKit(stripe, event.data.object.id);
      return;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await sincronizarAssinatura(stripe, event.data.object.id);
      return;
    case "invoice.paid":
    case "invoice.payment_failed": {
      const subId = idDe(event.data.object.parent?.subscription_details?.subscription);
      if (subId) await sincronizarAssinatura(stripe, subId);
      return;
    }
    default:
      return;
  }
}

// Depois da verificação da assinatura: deduplica pelo id do evento, trata e registra.
// Lança em caso de falha (a rota devolve 500 e a Stripe reenvia; os tratadores são idempotentes).
export async function processarEventoStripe(stripe: StripeLeitura, event: Stripe.Event): Promise<{ repetido: boolean }> {
  if (await prisma.stripeEvent.findUnique({ where: { id: event.id } })) return { repetido: true };
  await tratar(stripe, event);
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, tipo: event.type } });
  } catch (e) {
    // Entrega duplicada simultânea: o outro pedido já registrou o evento.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
  return { repetido: false };
}
