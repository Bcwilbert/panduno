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

// Compra avulsa (pagamento único), como a do Kit Preço Certo.
export type SessaoSintetica = {
  id: string;
  productId: string;
  outros?: string[]; // demais produtos pagos na mesma compra
  pagamento: Stripe.Checkout.Session.PaymentStatus;
  status?: Stripe.Checkout.Session.Status;
  email: string;
};

export function stripeSintetico(assinaturas: AssinaturaSintetica[], sessoes: SessaoSintetica[] = []): StripeLeitura {
  return {
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          const s = sessoes.find((x) => x.id === id);
          if (!s) throw Object.assign(new Error("resource_missing"), { code: "resource_missing" });
          return {
            id: s.id,
            mode: "payment",
            status: s.status ?? "complete",
            payment_status: s.pagamento,
            customer_details: { email: s.email },
            line_items: { data: [s.productId, ...(s.outros ?? [])].map((product) => ({ price: { product } })) },
          };
        },
      },
    } as unknown as Stripe["checkout"],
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

export function eventoCompraAvulsa(
  tipo: "checkout.session.completed" | "checkout.session.async_payment_succeeded",
  s: SessaoSintetica,
  id = idEvento(),
): Stripe.Event {
  return { id, type: tipo, data: { object: { id: s.id, mode: "payment", payment_status: s.pagamento } } } as unknown as Stripe.Event;
}
