import { prisma } from "@/lib/db";
import { getWebhookSecret, lerChaveStripe, modoDaChave, type Modo } from "@/lib/stripe";

export type ResumoStripe = {
  conectada: boolean;
  modo: Modo | null;
  webhookConfigurado: boolean;
  ultimoAviso: Date | null;
  planosLigados: number;
  planosTotal: number;
};

export async function resumoStripe(): Promise<ResumoStripe> {
  const [secreta, webhook, ultimo, planosLigados, planosTotal] = await Promise.all([
    lerChaveStripe("secreta"),
    getWebhookSecret(),
    prisma.stripeEvent.findFirst({ orderBy: { processadoEm: "desc" }, select: { processadoEm: true } }),
    prisma.plan.count({ where: { stripePriceId: { not: null } } }),
    prisma.plan.count(),
  ]);
  return {
    conectada: !!secreta,
    modo: secreta ? modoDaChave(secreta.valor) : null,
    webhookConfigurado: !!webhook,
    ultimoAviso: ultimo?.processadoEm ?? null,
    planosLigados,
    planosTotal,
  };
}
