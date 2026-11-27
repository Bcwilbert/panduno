import Stripe from "stripe";
import { lerConfig } from "@/lib/configuracoes";

// Chaves em Setting (cifradas); se o banco estiver vazio, cai nas variáveis de ambiente.
export const CHAVES_STRIPE = {
  publicavel: { setting: "stripe.publishableKey", env: "STRIPE_PUBLISHABLE_KEY" },
  secreta: { setting: "stripe.secretKey", env: "STRIPE_SECRET_KEY" },
  webhook: { setting: "stripe.webhookSecret", env: "STRIPE_WEBHOOK_SECRET" },
} as const;

export type CampoStripe = keyof typeof CHAVES_STRIPE;
export type OrigemChave = "banco" | "ambiente";
export type Modo = "teste" | "producao";

export type ValorChave = { valor: string; origem: OrigemChave };

export async function lerChaveStripe(campo: CampoStripe): Promise<ValorChave | null> {
  const { setting, env } = CHAVES_STRIPE[campo];
  const doBanco = await lerConfig(setting);
  if (doBanco) return { valor: doBanco, origem: "banco" };
  const doEnv = process.env[env]?.trim();
  return doEnv ? { valor: doEnv, origem: "ambiente" } : null;
}

export function modoDaChave(chave: string): Modo | null {
  if (/^(sk|rk[a-z]*|pk)_test_/.test(chave)) return "teste";
  if (/^(sk|rk[a-z]*|pk)_live_/.test(chave)) return "producao";
  return null;
}

export class StripeNaoConfigurada extends Error {
  constructor() {
    super("A Stripe ainda não foi configurada. Cadastre as chaves em Configurações > Pagamentos.");
  }
}

// Sem apiVersion de propósito: vale a versão padrão do SDK instalado.
export async function getStripe(): Promise<Stripe> {
  const secreta = await lerChaveStripe("secreta");
  if (!secreta) throw new StripeNaoConfigurada();
  return new Stripe(secreta.valor, { appInfo: { name: "Panduno Central" } });
}

export async function getWebhookSecret(): Promise<string | null> {
  return (await lerChaveStripe("webhook"))?.valor ?? null;
}

export async function getModo(): Promise<Modo | null> {
  const secreta = await lerChaveStripe("secreta");
  return secreta ? modoDaChave(secreta.valor) : null;
}

export async function linkDashboard(caminho: string): Promise<string> {
  const modo = await getModo();
  return `https://dashboard.stripe.com/${modo === "producao" ? "" : "test/"}${caminho}`;
}

export function urlBase(): string {
  return (process.env.BETTER_AUTH_URL ?? "https://panduno.center").replace(/\/$/, "");
}
