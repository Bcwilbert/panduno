"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { aceitarConvite as aceitar } from "@/lib/convites";
import { agir, type Estado } from "@/lib/acao";
import { limitar } from "@/lib/ratelimit";
import { getSessao } from "@/lib/sessao";
import { ErroConvite } from "@/lib/convites";

const schema = z.object({
  senha: z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(128),
  confirmar: z.string(),
});

export async function aceitarConvite(token: string, _: Estado, form: FormData): Promise<Estado> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconhecido";
  if (!limitar(`convite:${ip}`)) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  return agir(async () => {
    const logada = (await getSessao())?.identityId ?? null;
    // Quem já tem senha só confirma: a conta é a da sessão. Quem não tem cria a senha agora.
    if (form.get("senha") !== null) {
      const r = schema.safeParse(Object.fromEntries(form));
      if (!r.success) throw new ErroConvite(r.error.issues[0].message);
      if (r.data.senha !== r.data.confirmar) throw new ErroConvite("As duas senhas não são iguais.");
      await aceitar(token, { identityIdLogada: logada, senha: r.data.senha });
    } else {
      await aceitar(token, { identityIdLogada: logada });
    }
  });
}
