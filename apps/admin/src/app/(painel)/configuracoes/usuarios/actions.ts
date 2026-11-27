"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { exigirPermissao } from "@/lib/sessao";
import { podeGerirPerfil, ROLES } from "@/lib/permissoes";
import { criarUsuarioConvidado, temCredencial } from "@/lib/usuarios";
import { emitirConvite } from "@/lib/convites";
import { enviarConvite, type ResultadoEmail } from "@/lib/email";
import type { Role } from "@/generated/prisma/enums";

export type EstadoConvite = { ok?: boolean; erro?: string; link?: string; email?: ResultadoEmail; para?: string };

const schema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  email: z.email("E-mail inválido."),
  role: z.enum(ROLES as [Role, ...Role[]]),
});

async function emitirEEnviar(eu: { id: string }, user: { email: string; name: string; role: Role }): Promise<EstadoConvite> {
  const { link } = await emitirConvite({ email: user.email, nome: user.name, role: user.role, criadoPor: eu.id });
  const email = await enviarConvite({ para: user.email, nome: user.name, link });
  revalidatePath("/configuracoes/usuarios");
  return { ok: true, link, email, para: user.email };
}

export async function convidar(_: EstadoConvite, form: FormData): Promise<EstadoConvite> {
  let eu;
  try {
    eu = await exigirPermissao("usuarios");
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Sem permissão." };
  }
  const r = schema.safeParse(Object.fromEntries(form));
  if (!r.success) return { erro: r.error.issues[0].message };
  if (!podeGerirPerfil(eu.role, r.data.role)) return { erro: "Só o Dono convida outro Dono." };
  try {
    const user = await criarUsuarioConvidado(r.data);
    return await emitirEEnviar(eu, user);
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não foi possível criar o convite." };
  }
}

export async function reenviarConvite(id: string): Promise<EstadoConvite> {
  const eu = await exigirPermissao("usuarios");
  const alvo = await prisma.user.findUnique({ where: { id } });
  if (!alvo) return { erro: "Usuário não encontrado." };
  if (!podeGerirPerfil(eu.role, alvo.role)) return { erro: "Sem permissão para este usuário." };
  if (!alvo.ativo) return { erro: "Este usuário está inativo. Reative antes de reenviar o convite." };
  if (await temCredencial(alvo.id)) return { erro: "Este usuário já criou a senha; não precisa de convite." };
  return emitirEEnviar(eu, alvo);
}

export async function editarUsuario(id: string, role: string, ativo: boolean): Promise<{ ok?: boolean; erro?: string }> {
  const eu = await exigirPermissao("usuarios");
  if (!(ROLES as string[]).includes(role)) return { erro: "Perfil inválido." };
  const novoRole = role as Role;
  if (id === eu.id) return { erro: "Você não pode mudar o próprio perfil nem se desativar." };
  const alvo = await prisma.user.findUnique({ where: { id } });
  if (!alvo) return { erro: "Usuário não encontrado." };
  if (!podeGerirPerfil(eu.role, alvo.role) || !podeGerirPerfil(eu.role, novoRole)) return { erro: "Só o Dono altera outro Dono." };
  if (alvo.role === "OWNER" && (novoRole !== "OWNER" || !ativo)) {
    const outros = await prisma.user.count({ where: { role: "OWNER", ativo: true, NOT: { id } } });
    if (outros === 0) return { erro: "Este é o único Dono ativo; o painel não pode ficar sem um." };
  }
  await prisma.user.update({ where: { id }, data: { role: novoRole, ativo } });
  if (!ativo) await prisma.session.deleteMany({ where: { userId: id } });
  revalidatePath("/configuracoes/usuarios");
  return { ok: true };
}
