import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/identity/client";
import type { PapelLoja } from "@/generated/identity/enums";
import { prisma } from "@/lib/db";
import { SENHA_MINIMA } from "@/lib/auth-config";
import { bancoDaLoja } from "@/lib/tenant/pool";

export const VALIDADE_CONVITE_MS = 7 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const urlDoApp = () => (process.env.APP_URL ?? process.env.BETTER_AUTH_URL ?? "https://app.panduno.com.br").replace(/\/$/, "");
export const linkDoConvite = (token: string) => `${urlDoApp()}/convite/${token}`;
export const normalizarEmail = (e: string) => e.trim().toLowerCase();

export class ErroConvite extends Error {
  constructor(
    message: string,
    readonly codigo: "INVALIDO" | "ENTRAR_PRIMEIRO" | "SENHA" | "SETOR" = "INVALIDO",
  ) {
    super(message);
  }
}

export type EmissaoConvite = { inviteId: string; token: string | null; link: string | null; criado: boolean };

// Emite um convite novo e invalida os anteriores ainda abertos da mesma pessoa NA MESMA loja (reenvio
// invalida o link antigo). Com chaveIdempotencia (provisionamento) refazer o passo devolve o convite que
// já existe, sem token: o link só existe no e-mail da outbox.
export async function emitirConvite(input: {
  tenantId: string;
  nomeLoja: string;
  email: string;
  nome: string;
  papel: PapelLoja;
  revisor?: boolean;
  setorIds?: string[];
  criadoPorIdentityId?: string;
  chaveIdempotencia?: string;
}): Promise<EmissaoConvite> {
  const email = normalizarEmail(input.email);
  if (input.chaveIdempotencia) {
    const ja = await prisma.tenantInvite.findUnique({ where: { chaveIdempotencia: input.chaveIdempotencia } });
    if (ja) return { inviteId: ja.id, token: null, link: null, criado: false };
  }
  const token = randomBytes(32).toString("base64url");
  try {
    const invite = await prisma.$transaction(async (tx) => {
      await tx.tenantInvite.updateMany({
        where: { tenantId: input.tenantId, email, usadoEm: null, revogadoEm: null },
        data: { revogadoEm: new Date() },
      });
      const c = await tx.tenantInvite.create({
        data: {
          tenantId: input.tenantId,
          email,
          nome: input.nome.trim(),
          papel: input.papel,
          revisor: input.revisor ?? false,
          setorIds: input.setorIds ?? [],
          tokenHash: hashToken(token),
          expiraEm: new Date(Date.now() + VALIDADE_CONVITE_MS),
          criadoPorIdentityId: input.criadoPorIdentityId,
          chaveIdempotencia: input.chaveIdempotencia,
        },
      });
      const titular = input.papel === "TITULAR";
      await tx.emailOutbox.create({
        data: {
          tenantId: input.tenantId,
          tipo: titular ? "CONVITE_TITULAR" : "CONVITE_PESSOA",
          para: email,
          assunto: titular ? "Sua loja no Panduno está pronta" : `Você foi convidado para ${input.nomeLoja} no Panduno`,
          corpo: JSON.stringify({ nome: input.nome.trim(), loja: input.nomeLoja, link: linkDoConvite(token), titular }),
          chaveIdempotencia: `email:convite:${c.id}`,
        },
      });
      return c;
    });
    return { inviteId: invite.id, token, link: linkDoConvite(token), criado: true };
  } catch (e) {
    // Dois workers chegaram juntos ao mesmo passo: o outro criou primeiro.
    if (input.chaveIdempotencia && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const ja = await prisma.tenantInvite.findUniqueOrThrow({ where: { chaveIdempotencia: input.chaveIdempotencia } });
      return { inviteId: ja.id, token: null, link: null, criado: false };
    }
    throw e;
  }
}

// Convite que ainda vale: não usado, não revogado, não expirado.
export async function buscarConviteValido(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const c = await prisma.tenantInvite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!c || c.usadoEm || c.revogadoEm || c.expiraEm < new Date()) return null;
  return c;
}

export async function situacaoDoConvite(token: string) {
  const c = await buscarConviteValido(token);
  if (!c) return null;
  const identidade = await prisma.appIdentity.findUnique({
    where: { email: c.email },
    select: { id: true, accounts: { where: { providerId: "credential", password: { not: null } }, select: { id: true } } },
  });
  const projecao = await prisma.tenantProjection.findUnique({ where: { tenantId: c.tenantId }, select: { nomeLoja: true } });
  const quemConvidou = c.criadoPorIdentityId
    ? (await prisma.appIdentity.findUnique({ where: { id: c.criadoPorIdentityId }, select: { name: true } }))?.name ?? null
    : null;
  return {
    convite: c,
    nomeLoja: projecao?.nomeLoja ?? "sua loja",
    quemConvidou,
    identityId: identidade?.id ?? null,
    temSenha: (identidade?.accounts.length ?? 0) > 0,
  };
}

// Aceite: quem já tem senha precisa estar logado como o dono do e-mail do convite; quem não tem cria a
// senha agora. O convite é consumido com UPDATE condicional (uso único mesmo com dois cliques simultâneos).
export async function aceitarConvite(
  token: string,
  entrada: { identityIdLogada?: string | null; nome?: string; senha?: string },
): Promise<{ tenantId: string; identityId: string; email: string }> {
  const s = await situacaoDoConvite(token);
  if (!s) throw new ErroConvite("Este convite não vale mais. Peça um novo a quem convidou você.");
  const { convite } = s;
  // O nome é de quem aceita: pode corrigir o que o convite trouxe. Só vale para conta nova.
  const nome = (entrada.nome ?? convite.nome).trim().replace(/\s+/g, " ");
  if (!s.identityId && (nome.length < 2 || nome.length > 80)) throw new ErroConvite("Informe o seu nome (entre 2 e 80 letras).");

  let identityId = s.identityId ?? crypto.randomUUID();
  let senhaHash: string | null = null;
  if (s.temSenha) {
    if (entrada.identityIdLogada !== s.identityId) {
      throw new ErroConvite("Entre com a conta deste e-mail para aceitar o convite.", "ENTRAR_PRIMEIRO");
    }
  } else {
    if (!entrada.senha || entrada.senha.length < SENHA_MINIMA) throw new ErroConvite(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`, "SENHA");
    senhaHash = await hashPassword(entrada.senha);
  }

  // Os setores são do banco da loja: confere agora que ainda existem e estão ativos.
  if (convite.setorIds.length > 0) {
    const db = await bancoDaLoja(convite.tenantId);
    const validos = await db.sector.count({ where: { id: { in: convite.setorIds }, ativo: true } });
    if (validos !== convite.setorIds.length) throw new ErroConvite("Um dos setores do convite não existe mais. Peça um novo convite.", "SETOR");
    await db.sectorMember.createMany({ data: convite.setorIds.map((sectorId) => ({ sectorId, identityId })), skipDuplicates: true });
  }

  await prisma.$transaction(async (tx) => {
    const consumido = await tx.tenantInvite.updateMany({
      where: { id: convite.id, usadoEm: null, revogadoEm: null, expiraEm: { gt: new Date() } },
      data: { usadoEm: new Date() },
    });
    if (consumido.count !== 1) throw new ErroConvite("Este convite não vale mais. Peça um novo a quem convidou você.");

    const existente = await tx.appIdentity.findUnique({ where: { email: convite.email }, select: { id: true } });
    if (existente) identityId = existente.id;
    else await tx.appIdentity.create({ data: { id: identityId, email: convite.email, name: nome, emailVerified: true } });
    if (senhaHash) {
      await tx.appAccount.create({ data: { id: crypto.randomUUID(), userId: identityId, accountId: identityId, providerId: "credential", password: senhaHash } });
      await tx.appIdentity.update({ where: { id: identityId }, data: { emailVerified: true } });
    }
    await tx.tenantMembership.upsert({
      where: { tenantId_identityId: { tenantId: convite.tenantId, identityId } },
      create: { tenantId: convite.tenantId, identityId, papel: convite.papel, revisor: convite.revisor, estado: "ATIVO" },
      update: { papel: convite.papel, revisor: convite.revisor, estado: "ATIVO" },
    });
  });

  const db = await bancoDaLoja(convite.tenantId);
  await db.auditTrail.create({
    data: { atorId: identityId, acao: "convite.aceito", entidade: "pessoa", entidadeId: identityId, detalhe: { papel: convite.papel, setorIds: convite.setorIds } },
  });
  return { tenantId: convite.tenantId, identityId, email: convite.email };
}

// Nomes dos setores do convite, para mostrar a quem vai aceitar. Falha na loja não impede o aceite: só omite a lista.
export async function nomesDosSetoresDoConvite(tenantId: string, setorIds: string[]): Promise<string[]> {
  if (setorIds.length === 0) return [];
  try {
    const db = await bancoDaLoja(tenantId);
    const setores = await db.sector.findMany({ where: { id: { in: setorIds }, ativo: true }, orderBy: { nome: "asc" }, select: { nome: true } });
    return setores.map((x) => x.nome);
  } catch {
    return [];
  }
}
