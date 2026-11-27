"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { buscarConviteValido } from "@/lib/convites";
import { definirSenhaInicial, temCredencial } from "@/lib/usuarios";
import { limitar } from "@/lib/ratelimit";

export type EstadoAceite = { ok?: boolean; erro?: string };

const schema = z.object({
  senha: z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(128),
  confirmar: z.string(),
});

export async function aceitarConvite(token: string, _: EstadoAceite, form: FormData): Promise<EstadoAceite> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconhecido";
  if (!limitar(`convite:${ip}`)) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const r = schema.safeParse(Object.fromEntries(form));
  if (!r.success) return { erro: r.error.issues[0].message };
  if (r.data.senha !== r.data.confirmar) return { erro: "As duas senhas não são iguais." };

  const achado = await buscarConviteValido(token);
  if (!achado) return { erro: "Este convite não vale mais. Peça um novo a quem convidou você." };
  if (await temCredencial(achado.userId)) return { erro: "Este convite já foi usado." };

  await definirSenhaInicial(achado.userId, r.data.senha);
  await prisma.convite.update({ where: { id: achado.convite.id }, data: { usadoEm: new Date() } });
  return { ok: true };
}
