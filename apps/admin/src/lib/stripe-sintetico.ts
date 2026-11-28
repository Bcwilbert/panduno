import type Stripe from "stripe";
import type { StripeLeitura } from "@/lib/webhook-stripe";

// Payloads sintéticos para testes e demonstração: o handler real roda, a Stripe nunca é chamada.
export type AssinaturaSintetica = {
  id: string;
  customerId: string;
  clientId: string;
  planId: string;
  priceId: string;
  productId: string;
  status: Stripe.Subscription.Status;
  trialEnd: number | null;
  start: number;
};

export function stripeSintetico(assinaturas: AssinaturaSintetica[]): StripeLeitura {
  return {
    subscriptions: {
      retrieve: async (id: string) => {
        const a = assinaturas.find((x) => x.id === id);
        if (!a) throw Object.assign(new Error("resource_missing"), { code: "resource_missing" });
        return {
          id: a.id,
          customer: a.customerId,
          status: a.status,
          trial_end: a.trialEnd,
          start_date: a.start,
          cancel_at_period_end: false,
          metadata: { clientId: a.clientId, planId: a.planId },
          items: { data: [{ price: { id: a.priceId, product: a.productId }, current_period_end: (a.trialEnd ?? a.start) + 30 * 86400 }] },
        };
      },
    } as unknown as Stripe["subscriptions"],
  };
}

let seq = 0;
export const idEvento = () => `evt_sint_${Date.now().toString(36)}_${(seq++).toString(36)}`;

export function eventoCheckoutConcluido(a: AssinaturaSintetica, id = idEvento()): Stripe.Event {
  return {
    id,
    type: "checkout.session.completed",
    data: { object: { mode: "subscription", customer: a.customerId, client_reference_id: a.clientId, subscription: a.id } },
  } as unknown as Stripe.Event;
}

export function eventoAssinatura(
  tipo: "customer.subscription.created" | "customer.subscription.updated" | "customer.subscription.deleted",
  a: AssinaturaSintetica,
  id = idEvento(),
): Stripe.Event {
  return { id, type: tipo, data: { object: { id: a.id } } } as unknown as Stripe.Event;
}
