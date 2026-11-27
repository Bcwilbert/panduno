import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";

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
