import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";

// Identidade do PRODUTO: banco, tabelas e cookie próprios, sem nenhuma relação com o login do Center
// (panduno.center). Cookie sem domínio = só vale no host do app. Cadastro público desligado: a conta nasce
// quando a pessoa aceita um convite (src/lib/convites.ts).
import { PREFIXO_COOKIE } from "@/lib/auth-config";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  appName: "Panduno",
  user: { modelName: "appIdentity" },
  session: { modelName: "appSession", expiresIn: 60 * 60 * 24 * 14 },
  account: { modelName: "appAccount" },
  verification: { modelName: "appVerification" },
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  advanced: { cookiePrefix: PREFIXO_COOKIE },
  plugins: [nextCookies()],
});
