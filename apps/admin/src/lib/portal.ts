import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { apagarConfig, gravarConfig, lerConfig } from "@/lib/configuracoes";
import { getStripe, urlBase } from "@/lib/stripe";

const CHAVE_CONFIG_PORTAL = "stripe.portalConfigId";

async function criarConfiguracao(stripe: Stripe) {
  const c = await stripe.billingPortal.configurations.create({
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "name", "phone", "address"] },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
    },
    metadata: { origem: "panduno-central" },
  });
  await gravarConfig(CHAVE_CONFIG_PORTAL, c.id);
  return c.id;
}

// Cria uma sessão do Customer Portal. A configuração do portal é criada na primeira vez e
// guardada; se a guardada não existir mais (troca de teste para produção), recria uma vez.
export async function criarSessaoPortal(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!client.stripeCustomerId) throw new Error("Este cliente ainda não tem cadastro na Stripe (nunca iniciou um checkout).");
  const stripe = await getStripe();
  const return_url = `${urlBase()}/assinar`;

  let configuracao = (await lerConfig(CHAVE_CONFIG_PORTAL)) ?? (await criarConfiguracao(stripe));
  try {
    const s = await stripe.billingPortal.sessions.create({ customer: client.stripeCustomerId, return_url, configuration: configuracao });
    return s.url;
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    await apagarConfig(CHAVE_CONFIG_PORTAL);
    configuracao = await criarConfiguracao(stripe);
    const s = await stripe.billingPortal.sessions.create({ customer: client.stripeCustomerId, return_url, configuration: configuracao });
    return s.url;
  }
}
