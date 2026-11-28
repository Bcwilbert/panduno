import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";

// Identidade do PRODUTO: banco, tabelas e cookie próprios, sem nenhuma relação com o login do Center
// (panduno.center). Cookie sem domínio = só vale no host do app. Cadastro público desligado: a conta nasce
// quando a pessoa aceita um convite (src/lib/convites.ts).
import { PREFIXO_COOKIE, SENHA_MINIMA } from "@/lib/auth-config";
import { enviarEmail, montarRedefinicao } from "@/lib/email";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  appName: "Panduno",
  user: { modelName: "appIdentity" },
  session: { modelName: "appSession", expiresIn: 60 * 60 * 24 * 14 },
  account: { modelName: "appAccount" },
  verification: { modelName: "appVerification" },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: SENHA_MINIMA,
    resetPasswordTokenExpiresIn: 60 * 60,
    // Trocar a senha encerra as sessões abertas: quem perdeu a senha pode ter perdido o aparelho junto.
    revokeSessionsOnPasswordReset: true,
    // Sem await de propósito: o tempo de resposta não pode denunciar se o e-mail existe.
    sendResetPassword: async ({ user, url }) => {
      void enviarRedefinicao(user.email, user.name, url);
    },
  },
  advanced: { cookiePrefix: PREFIXO_COOKIE },
  plugins: [nextCookies()],
});

async function enviarRedefinicao(para: string, nome: string, link: string) {
  const conteudo = montarRedefinicao({ nome, link });
  const r = await enviarEmail({ para, assunto: "Redefinir sua senha no Panduno", ...conteudo });
  // Sem SMTP o link não vai para o log: ele dá acesso à conta. O e-mail só é ligado quando o dono configurar SMTP_*.
  if (r === "nao_configurado") console.warn(`[auth] redefinição de senha pedida para ${para}, mas o SMTP não está configurado: nada foi enviado.`);
  if (r === "falhou") console.error(`[auth] redefinição de senha: falha ao enviar para ${para}.`);
}
