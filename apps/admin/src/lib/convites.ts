import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { urlBase } from "@/lib/stripe";
import type { Role } from "@/generated/prisma/enums";

const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const linkDoConvite = (token: string) => `${urlBase()}/convite/${token}`;

// Gera um token novo e invalida os convites anteriores ainda abertos do mesmo e-mail.
export async function emitirConvite(input: { email: string; nome: string; role: Role; criadoPor: string }) {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.convite.deleteMany({ where: { email: input.email, usadoEm: null } }),
    prisma.convite.create({
      data: {
        email: input.email,
        nome: input.nome,
        role: input.role,
        tokenHash: hashToken(token),
        expiraEm: new Date(Date.now() + VALIDADE_MS),
        criadoPor: input.criadoPor,
      },
    }),
  ]);
  return { token, link: linkDoConvite(token) };
}

// Convite que ainda vale: não usado, não expirado, e o usuário existe, está ativo e ainda sem senha.
export async function buscarConviteValido(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const c = await prisma.convite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!c || c.usadoEm || c.expiraEm < new Date()) return null;
  const user = await prisma.user.findUnique({ where: { email: c.email }, select: { id: true, ativo: true } });
  if (!user?.ativo) return null;
  return { convite: c, userId: user.id };
}
