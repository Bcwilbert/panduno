import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, getWebhookSecret } from "@/lib/stripe";
import { processarEventoStripe } from "@/lib/webhook-stripe";
import { registrarErro } from "@/lib/log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
    registrarErro("[stripe] assinatura de webhook inválida:", e);
    return NextResponse.json({ erro: "assinatura inválida" }, { status: 400 });
  }

  try {
    const { repetido } = await processarEventoStripe(stripe, event);
    return NextResponse.json(repetido ? { recebido: true, repetido: true } : { recebido: true });
  } catch (e) {
    // 500 faz a Stripe reenviar; os tratadores são idempotentes, então reenvio é seguro.
    registrarErro(`[stripe] erro ao processar ${event.type} (${event.id}):`, e);
    return NextResponse.json({ erro: "falha ao processar" }, { status: 500 });
  }
}
