import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";

// Cadastro público desligado: usuários só nascem pelo script create-owner ou pelo convite em Configurações > Usuários.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 10,
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "COMERCIAL", input: false },
      ativo: { type: "boolean", defaultValue: true, input: false },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Usuário desativado não abre sessão nova.
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { ativo: true } });
          if (!user?.ativo) return false;
        },
      },
    },
  },
  plugins: [nextCookies()],
});
