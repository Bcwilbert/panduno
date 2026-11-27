"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { exigirGestor } from "@/lib/sessao";
import { criarUsuario } from "@/lib/usuarios";
import type { Role } from "@/generated/prisma/enums";

export type Estado = { ok?: boolean; erro?: string };

const schema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  email: z.email("E-mail inválido."),
  password: z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(128),
  role: z.enum(["OWNER", "ADMIN", "SUPPORT"]),
});

export async function criar(_: Estado, form: FormData): Promise<Estado> {
  const eu = await exigirGestor();
  const r = schema.safeParse(Object.fromEntries(form));
  if (!r.success) return { erro: r.error.issues[0].message };
  // Só o OWNER cria outro OWNER ou um ADMIN.
  if (eu.role !== "OWNER" && r.data.role !== "SUPPORT") return { erro: "Só o proprietário cria administradores." };
  try {
    await criarUsuario({ ...r.data, role: r.data.role as Role });
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não foi possível criar o usuário." };
  }
  revalidatePath("/usuarios");
  return { ok: true };
}

export async function definirAtivo(id: string, ativo: boolean) {
  const eu = await exigirGestor();
  if (id === eu.id) throw new Error("Você não pode desativar a si mesmo.");
  const alvo = await prisma.user.findUnique({ where: { id } });
  if (!alvo) throw new Error("Usuário não encontrado.");
  if (eu.role !== "OWNER" && alvo.role !== "SUPPORT") throw new Error("Sem permissão para este usuário.");
  await prisma.user.update({ where: { id }, data: { ativo } });
  if (!ativo) await prisma.session.deleteMany({ where: { userId: id } });
  revalidatePath("/usuarios");
}
