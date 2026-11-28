"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { aceitarConvite as aceitar, ErroConvite } from "@/lib/convites";
import { agir, type Estado } from "@/lib/acao";
import { limitar } from "@/lib/ratelimit";
import { getSessao } from "@/lib/sessao";
import { SENHA_MAXIMA, SENHA_MINIMA } from "@/lib/auth-config";

const schema = z.object({
  nome: z.string().trim().min(2, "Informe o seu nome (entre 2 e 80 letras).").max(80, "Informe o seu nome (entre 2 e 80 letras)."),
  senha: z.string().min(SENHA_MINIMA, `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`).max(SENHA_MAXIMA, "A senha é longa demais."),
});

export async function aceitarConvite(token: string, _: Estado, form: FormData): Promise<Estado> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconhecido";
  if (!limitar(`convite:${ip}`)) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  return agir(async () => {
    const logada = (await getSessao())?.identityId ?? null;
    // Quem já tem senha só confirma: a conta é a da sessão. Quem não tem informa o nome e cria a senha agora.
    if (form.get("senha") !== null) {
      const r = schema.safeParse({ nome: form.get("nome"), senha: form.get("senha") });
      if (!r.success) throw new ErroConvite(r.error.issues[0].message);
      await aceitar(token, { identityIdLogada: logada, nome: r.data.nome, senha: r.data.senha });
    } else {
      await aceitar(token, { identityIdLogada: logada });
    }
  });
}
