import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getStripe, getWebhookSecret } from "@/lib/stripe";
import { sincronizarAssinatura } from "@/lib/assinaturas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const idDe = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

async function tratar(stripe: Stripe, event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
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

export async function POST(req: NextRequest) {
  const assinatura = req.headers.get("stripe-signature");
  const segredo = await getWebhookSecret();
  if (!assinatura || !segredo) {
    return NextResponse.json({ erro: "webhook não configurado ou sem assinatura" }, { status: 400 });
  }

  // Corpo cru: a assinatura é calculada sobre os bytes exatos.
  const corpo = await req.text();
  const stripe = await getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(corpo, assinatura, segredo);
  } catch (e) {
    console.warn("[stripe] assinatura de webhook inválida:", e instanceof Error ? e.message : e);
    return NextResponse.json({ erro: "assinatura inválida" }, { status: 400 });
  }

  if (await prisma.stripeEvent.findUnique({ where: { id: event.id } })) {
    return NextResponse.json({ recebido: true, repetido: true });
  }

  try {
    await tratar(stripe, event);
  } catch (e) {
    // 500 faz a Stripe reenviar; os tratadores são idempotentes, então reenvio é seguro.
    console.error(`[stripe] erro ao processar ${event.type} (${event.id}):`, e);
    return NextResponse.json({ erro: "falha ao processar" }, { status: 500 });
  }

  try {
    await prisma.stripeEvent.create({ data: { id: event.id, tipo: event.type } });
  } catch (e) {
    // Entrega duplicada simultânea: o outro pedido já registrou o evento.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
  return NextResponse.json({ recebido: true });
}
