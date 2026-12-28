import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { getStripe, StripeNaoConfigurada } from "@/lib/stripe";
import { registrarErro } from "@/lib/log";

export function recursosDoPlano(json: unknown): string[] {
  return Array.isArray(json) ? json.filter((x): x is string => typeof x === "string") : [];
}

export function slugificar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Aceita "97", "97,00", "1.297,50" e "R$ 197".
export function reaisParaCentavos(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, "");
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function centavosParaTexto(c: number) {
  return (c / 100).toFixed(2).replace(".", ",");
}

export type ResultadoSync = { ok: true } | { ok: false; erro: string; semConfig?: boolean };

// Espelha o plano na Stripe. Preço na Stripe é imutável: se valor ou intervalo mudou, cria um
// Price novo, torna ele o padrão do Product e arquiva o antigo (assinaturas existentes seguem
// no preço antigo, que continua resolvendo para o mesmo plano pelo Product).
export async function sincronizarPlano(planId: string): Promise<ResultadoSync> {
  let stripe: Stripe;
  try {
    stripe = await getStripe();
  } catch (e) {
    if (e instanceof StripeNaoConfigurada) return { ok: false, erro: e.message, semConfig: true };
    throw e;
  }
  try {
    const plano = await prisma.plan.findUniqueOrThrow({ where: { id: planId } });
    const intervaloStripe = plano.intervalo === "MONTH" ? "month" : "year";
    const metadata = { planId: plano.id, slug: plano.slug };

    let productId = plano.stripeProductId;
    if (productId) {
      try {
        await stripe.products.update(productId, { name: plano.nome, description: plano.descricao || "", active: plano.ativo, metadata });
      } catch (e) {
        // O código salvo é de outro ambiente (troca de teste para produção): cria de novo neste.
        if ((e as { code?: string }).code !== "resource_missing") throw e;
        productId = null;
      }
    }
    if (!productId) {
      const p = await stripe.products.create(
        { name: plano.nome, description: plano.descricao || undefined, active: plano.ativo, metadata },
        { idempotencyKey: `produto-${plano.id}-${plano.stripeProductId ?? "novo"}` },
      );
      productId = p.id;
      await prisma.plan.update({ where: { id: plano.id }, data: { stripeProductId: productId } });
    }

    let precoAtual: Stripe.Price | null = null;
    if (plano.stripePriceId) {
      try {
        precoAtual = await stripe.prices.retrieve(plano.stripePriceId);
      } catch (e) {
        if ((e as { code?: string }).code !== "resource_missing") throw e;
      }
    }
    const igual =
      precoAtual &&
      precoAtual.unit_amount === plano.precoCentavos &&
      precoAtual.recurring?.interval === intervaloStripe &&
      precoAtual.currency === "brl";

    if (igual && precoAtual) {
      if (!precoAtual.active) await stripe.prices.update(precoAtual.id, { active: true });
    } else {
      const novo = await stripe.prices.create(
        {
          product: productId,
          currency: "brl",
          unit_amount: plano.precoCentavos,
          recurring: { interval: intervaloStripe },
          metadata: { planId: plano.id },
        },
        { idempotencyKey: `preco-${plano.id}-${plano.precoCentavos}-${intervaloStripe}-${plano.stripePriceId ?? "novo"}` },
      );
      await stripe.products.update(productId, { default_price: novo.id });
      if (precoAtual?.active) await stripe.prices.update(precoAtual.id, { active: false });
      await prisma.plan.update({ where: { id: plano.id }, data: { stripePriceId: novo.id } });
    }
    return { ok: true };
  } catch (e) {
    registrarErro(`[stripe] falha ao sincronizar plano ${planId}:`, e);
    return { ok: false, erro: e instanceof Error ? e.message : "Erro ao falar com a Stripe." };
  }
}
