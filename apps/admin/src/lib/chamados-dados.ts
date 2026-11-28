import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { CHAMADOS_POR_PAGINA, termoDeBusca, validarTextoDaEquipe, type StatusDoChamado } from "@/lib/chamados";

// Fila da central: não lidos primeiro, depois o que mexeu mais recentemente. A ordenação por "lido ou não" não existe
// no Prisma, por isso os ids saem de SQL e o resto é carregado em seguida.
export async function listarChamados(f: { status?: StatusDoChamado; q?: string; pagina: number }) {
  const filtroStatus = f.status ? Prisma.sql`AND t.status = ${f.status}::"StatusChamado"` : Prisma.empty;
  const termo = f.q?.trim() ? termoDeBusca(f.q) : null;
  const filtroBusca = termo
    ? Prisma.sql`AND (t."nomeLoja" ILIKE ${termo} ESCAPE '\\' OR t."nomeAutor" ILIKE ${termo} ESCAPE '\\' OR t."emailAutor" ILIKE ${termo} ESCAPE '\\'
                   OR t.assunto ILIKE ${termo} ESCAPE '\\' OR ('SUP-' || lpad(t.numero::text, 4, '0')) ILIKE ${termo} ESCAPE '\\')`
    : Prisma.empty;
  const linhas = await prisma.$queryRaw<{ id: string; total: bigint }[]>(Prisma.sql`
    SELECT t.id, count(*) OVER() AS total FROM "SupportTicket" t
     WHERE true ${filtroStatus} ${filtroBusca}
     ORDER BY (t."lidoPelaEquipeEm" IS NULL) DESC, t."atualizadoEm" DESC
     LIMIT ${CHAMADOS_POR_PAGINA} OFFSET ${(f.pagina - 1) * CHAMADOS_POR_PAGINA}`);
  const ids = linhas.map((l) => l.id);
  const tickets = await prisma.supportTicket.findMany({
    where: { id: { in: ids } },
    include: { mensagens: { orderBy: { criadoEm: "asc" }, take: 1, select: { texto: true } }, _count: { select: { mensagens: true } } },
  });
  const porId = new Map(tickets.map((t) => [t.id, t]));
  return { total: Number(linhas[0]?.total ?? 0), itens: ids.flatMap((id) => porId.get(id) ?? []) };
}

export async function contagemPorStatus(): Promise<Record<string, number>> {
  const g = await prisma.supportTicket.groupBy({ by: ["status"], _count: { _all: true } });
  return Object.fromEntries(g.map((x) => [x.status, x._count._all]));
}

export function obterChamado(id: string) {
  return prisma.supportTicket.findUnique({
    where: { id },
    include: {
      tenant: { select: { clientId: true } },
      mensagens: {
        orderBy: { criadoEm: "asc" },
        include: { anexos: { select: { id: true, mime: true, largura: true, altura: true, tamanho: true }, orderBy: { criadoEm: "asc" } } },
      },
    },
  });
}

export const marcarLidoPelaEquipe = (id: string) => prisma.supportTicket.updateMany({ where: { id, lidoPelaEquipeEm: null }, data: { lidoPelaEquipeEm: new Date() } });

// Resposta da equipe: grava a mensagem e já acende a bandeira para o worker levar ao app da loja.
// `statusDepois` é o status em que o chamado fica (Respondido, normalmente).
export async function responderChamado(id: string, autor: string, texto: unknown, statusDepois: StatusDoChamado) {
  const corpo = validarTextoDaEquipe(texto);
  const agora = new Date();
  const t = await prisma.supportTicket.findUnique({ where: { id }, select: { status: true } });
  if (!t) throw new Error("Chamado não encontrado.");
  await prisma.$transaction([
    prisma.supportMessage.create({ data: { ticketId: id, autor: "EQUIPE", nomeAutor: autor, texto: corpo, criadoEm: agora } }),
    prisma.supportTicket.update({
      where: { id },
      data: { status: statusDepois, ...(statusDepois !== t.status ? { statusAtualizadoEm: agora } : {}), atualizadoEm: agora, lidoPelaEquipeEm: agora, pendenteParaApp: true },
    }),
  ]);
}

export async function mudarStatus(id: string, status: StatusDoChamado) {
  const t = await prisma.supportTicket.findUnique({ where: { id }, select: { status: true } });
  if (!t) throw new Error("Chamado não encontrado.");
  if (t.status === status) return;
  const agora = new Date();
  await prisma.supportTicket.update({ where: { id }, data: { status, statusAtualizadoEm: agora, atualizadoEm: agora, pendenteParaApp: true } });
}

export function lerAnexo(id: string) {
  return prisma.supportAttachment.findUnique({ where: { id }, select: { mime: true, bytes: true } });
}
