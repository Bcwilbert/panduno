import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { apagarConfig, gravarConfig, lerConfig } from "@/lib/configuracoes";
import { getStripe, urlBase } from "@/lib/stripe";
import { STATUS_COM_ACESSO } from "@/lib/assinaturas";

// Duas configurações do portal: a normal (cliente cancela sozinho) e a de quem está dentro da
// fidelidade (troca cartão e vê faturas, mas não cancela; para sair antes fala com a gente).
const CHAVES = { livre: "stripe.portalConfigId", fidelidade: "stripe.portalConfigFidelidadeId" } as const;
type Tipo = keyof typeof CHAVES;

async function criarConfiguracao(stripe: Stripe, tipo: Tipo) {
  const c = await stripe.billingPortal.configurations.create({
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "name", "phone", "address"] },
      subscription_cancel: tipo === "livre" ? { enabled: true, mode: "at_period_end" } : { enabled: false },
    },
    metadata: { origem: "panduno-central", tipo },
  });
  await gravarConfig(CHAVES[tipo], c.id);
  return c.id;
}

// Cria uma sessão do Customer Portal. A configuração do portal é criada na primeira vez e
// guardada; se a guardada não existir mais (troca de teste para produção), recria uma vez.
export async function criarSessaoPortal(clientId: string): Promise<string> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!client.stripeCustomerId) throw new Error("Este cliente ainda não tem cadastro na Stripe (nunca iniciou um checkout).");
  // No teste grátis ainda pode cancelar (nada foi cobrado); a trava vale a partir da 1ª cobrança.
  const emFidelidade = await prisma.subscription.count({
    where: { clientId, status: { in: STATUS_COM_ACESSO.filter((s) => s !== "TRIALING") }, fidelidadeAte: { gt: new Date() } },
  });
  const tipo: Tipo = emFidelidade > 0 ? "fidelidade" : "livre";
  const stripe = await getStripe();
  const return_url = `${urlBase()}/assinar`;

  let configuracao = (await lerConfig(CHAVES[tipo])) ?? (await criarConfiguracao(stripe, tipo));
  try {
    const s = await stripe.billingPortal.sessions.create({ customer: client.stripeCustomerId, return_url, configuration: configuracao });
    return s.url;
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    await apagarConfig(CHAVES[tipo]);
    configuracao = await criarConfiguracao(stripe, tipo);
    const s = await stripe.billingPortal.sessions.create({ customer: client.stripeCustomerId, return_url, configuration: configuracao });
    return s.url;
  }
}
