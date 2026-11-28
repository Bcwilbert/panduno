"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { SENHA_MAXIMA, SENHA_MINIMA } from "@/lib/auth-config";
import type { Estado } from "@/lib/acao";
import { limitar } from "@/lib/ratelimit";

const schema = z.object({
  senha: z.string().min(SENHA_MINIMA, `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`).max(SENHA_MAXIMA, "A senha é longa demais."),
  token: z.string().min(10).max(200),
});

export async function redefinirSenha(_: Estado, form: FormData): Promise<Estado> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconhecido";
  if (!limitar(`redefinir:${ip}`)) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const r = schema.safeParse({ senha: form.get("senha"), token: form.get("token") });
  if (!r.success) return { erro: r.error.issues[0].message };
  try {
    await auth.api.resetPassword({ body: { newPassword: r.data.senha, token: r.data.token }, headers: h });
    return { ok: true };
  } catch {
    return { erro: "Esse link não vale mais. Peça um novo em “Esqueci minha senha”." };
  }
}
