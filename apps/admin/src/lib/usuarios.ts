import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";

async function gravarCredencial(userId: string, password: string) {
  return prisma.account.create({
    data: { id: crypto.randomUUID(), userId, accountId: userId, providerId: "credential", password: await hashPassword(password) },
  });
}

// Cria usuário + credencial direto no banco (o cadastro público do Better Auth está desligado).
export async function criarUsuario(input: { email: string; name: string; password: string; role: Role }) {
  const email = input.email.trim().toLowerCase();
  const existente = await prisma.user.findUnique({ where: { email } });
  if (existente) throw new Error("Já existe um usuário com este e-mail.");
  const id = crypto.randomUUID();
  const password = await hashPassword(input.password);
  return prisma.user.create({
    data: {
      id,
      email,
      name: input.name.trim(),
      role: input.role,
      emailVerified: true,
      accounts: { create: { id: crypto.randomUUID(), accountId: id, providerId: "credential", password } },
    },
  });
}

// Usuário convidado: nasce sem credencial; a senha vem quando ele aceita o convite.
export async function criarUsuarioConvidado(input: { email: string; name: string; role: Role }) {
  const email = input.email.trim().toLowerCase();
  const existente = await prisma.user.findUnique({ where: { email } });
  if (existente) throw new Error("Já existe um usuário com este e-mail.");
  return prisma.user.create({
    data: { id: crypto.randomUUID(), email, name: input.name.trim(), role: input.role, emailVerified: true },
  });
}

export async function definirSenhaInicial(userId: string, password: string) {
  await gravarCredencial(userId, password);
}

export async function temCredencial(userId: string) {
  return (await prisma.account.count({ where: { userId, providerId: "credential", password: { not: null } } })) > 0;
}
