"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import type { Estado } from "@/lib/acao";
import { normalizarEmail } from "@/lib/convites";
import { limitar } from "@/lib/ratelimit";
import { registrarErro } from "@/lib/log";

const emailSchema = z.string().email();

// A resposta é sempre a mesma, exista ou não conta com o e-mail: ninguém descobre quem é cliente por aqui.
const MENSAGEM_ENVIADO = "Se esse e-mail tiver uma conta, o link para criar uma senha nova está a caminho. Olhe também a caixa de spam.";

export async function pedirRedefinicao(_: Estado, form: FormData): Promise<Estado> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconhecido";
  if (!limitar(`esqueci:${ip}`)) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const email = normalizarEmail(String(form.get("email") ?? ""));
  if (!emailSchema.safeParse(email).success) return { erro: "Esse e-mail não parece certo." };

  // Limite por e-mail: segura quem usa o formulário para encher a caixa de outra pessoa. Passou do limite, a resposta é a mesma.
  if (limitar(`esqueci-email:${email}`)) {
    try {
      await auth.api.requestPasswordReset({ body: { email, redirectTo: "/redefinir-senha" }, headers: h });
    } catch (e) {
      registrarErro("[auth] pedido de redefinição falhou:", e);
    }
  }
  return { ok: true, aviso: MENSAGEM_ENVIADO };
}
