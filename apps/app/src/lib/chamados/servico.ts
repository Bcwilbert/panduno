// Chamados de suporte no banco de identidade. Toda função recebe o Espectador já resolvido por sessão + vínculo
// (contexto.ts): nada que venha do navegador vira tenantId ou identityId aqui.
import { prisma } from "@/lib/db";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { AcessoNegado } from "@/lib/contexto";
import type { AnexoPronto } from "./anexos";
import {
  LIMITE_CHAMADOS_POR_HORA,
  LIMITE_MENSAGENS_POR_HORA,
  podeResponderChamado,
  podeVerChamado,
  statusAposRespostaDoCliente,
  validarResposta,
  type Espectador,
  type NovoChamado,
  type Status,
} from "./regras";
import { pode } from "@/lib/permissoes";

const HORA_MS = 3_600_000;

export type Autor = Espectador & { nome: string; email: string; nomeLoja: string };

const anexosParaGravar = (anexos: AnexoPronto[]) =>
  anexos.map((a) => ({ mime: a.mime, tamanho: a.tamanho, largura: a.largura, altura: a.altura, bytes: new Uint8Array(a.bytes) }));

// Gancho para avisar a equipe (e-mail ou WhatsApp) quando ligarem o SMTP: hoje a equipe vê o chamado novo pelo contador na central.
async function avisarEquipe(_evento: { tipo: "novo" | "resposta"; ticketId: string }) {
  void _evento;
}

export async function abrirChamado(autor: Autor, dados: NovoChamado, anexos: AnexoPronto[], userAgent: string | null) {
  const recentes = await prisma.supportTicket.count({ where: { identityId: autor.identityId, criadoEm: { gt: new Date(Date.now() - HORA_MS) } } });
  if (recentes >= LIMITE_CHAMADOS_POR_HORA) throw new ErroDeNegocio("Você já abriu vários chamados na última hora. Aguarde um pouco ou responda a um chamado que já está aberto.");
  const ticket = await prisma.supportTicket.create({
    data: {
      tenantId: autor.tenantId,
      identityId: autor.identityId,
      nomeAutor: autor.nome,
      emailAutor: autor.email,
      papelAutor: autor.papel,
      nomeLoja: autor.nomeLoja,
      tipo: dados.tipo,
      assunto: dados.assunto,
      pagina: dados.pagina,
      userAgent: userAgent?.slice(0, 400) ?? null,
      viewport: dados.viewport,
      // Quem abre já leu o que escreveu.
      lidoPeloClienteEm: new Date(),
      mensagens: { create: { autor: "CLIENTE", nomeAutor: autor.nome, texto: dados.descricao, anexos: { create: anexosParaGravar(anexos) } } },
    },
    select: { id: true, numero: true },
  });
  await avisarEquipe({ tipo: "novo", ticketId: ticket.id });
  return ticket;
}

export async function responderChamado(esp: Espectador & { nome: string }, ticketId: string, texto: unknown, anexos: AnexoPronto[]) {
  const t = await prisma.supportTicket.findUnique({ where: { id: ticketId }, select: { id: true, tenantId: true, identityId: true, status: true } });
  if (!t || !podeVerChamado(esp, t)) throw new AcessoNegado();
  if (!podeResponderChamado(esp, t)) throw new ErroDeNegocio("Só quem abriu o chamado pode responder por ele.");
  const corpo = validarResposta(texto);
  const recentes = await prisma.supportMessage.count({ where: { autor: "CLIENTE", ticket: { identityId: esp.identityId }, criadoEm: { gt: new Date(Date.now() - HORA_MS) } } });
  if (recentes >= LIMITE_MENSAGENS_POR_HORA) throw new ErroDeNegocio("Muitas mensagens em pouco tempo. Aguarde alguns minutos e tente de novo.");
  const agora = new Date();
  const novoStatus = statusAposRespostaDoCliente(t.status);
  await prisma.$transaction([
    prisma.supportMessage.create({ data: { ticketId: t.id, autor: "CLIENTE", nomeAutor: esp.nome, texto: corpo, anexos: { create: anexosParaGravar(anexos) } } }),
    prisma.supportTicket.update({
      where: { id: t.id },
      data: { atualizadoEm: agora, pendenteParaCentro: true, lidoPeloClienteEm: agora, status: novoStatus, ...(novoStatus !== t.status ? { statusAtualizadoEm: agora } : {}) },
    }),
  ]);
  await avisarEquipe({ tipo: "resposta", ticketId: t.id });
}

export type ResumoChamado = {
  id: string;
  numero: number;
  tipo: string;
  assunto: string | null;
  primeiraMensagem: string;
  status: Status;
  criadoEm: Date;
  atualizadoEm: Date;
  nomeAutor: string;
  meu: boolean;
  naoLido: boolean;
};

export async function listarChamados(esp: Espectador, limite = 100): Promise<ResumoChamado[]> {
  const todos = pode({ identityId: esp.identityId, papel: esp.papel, revisor: false, setorIds: [] }, "chamados.ver_todos");
  const tickets = await prisma.supportTicket.findMany({
    where: { tenantId: esp.tenantId, ...(todos ? {} : { identityId: esp.identityId }) },
    orderBy: { atualizadoEm: "desc" },
    take: limite,
  });
  if (tickets.length === 0) return [];
  const ids = tickets.map((t) => t.id);
  const [ultimasEquipe, primeiras] = await Promise.all([
    prisma.supportMessage.groupBy({ by: ["ticketId"], where: { ticketId: { in: ids }, autor: "EQUIPE" }, _max: { criadoEm: true } }),
    prisma.supportMessage.findMany({ where: { ticketId: { in: ids }, autor: "CLIENTE" }, orderBy: { criadoEm: "asc" }, distinct: ["ticketId"], select: { ticketId: true, texto: true } }),
  ]);
  const equipe = new Map(ultimasEquipe.map((u) => [u.ticketId, u._max.criadoEm]));
  const primeira = new Map(primeiras.map((p) => [p.ticketId, p.texto]));
  return tickets.map((t) => {
    const ultima = equipe.get(t.id) ?? null;
    const meu = t.identityId === esp.identityId;
    return {
      id: t.id,
      numero: t.numero,
      tipo: t.tipo,
      assunto: t.assunto,
      primeiraMensagem: primeira.get(t.id) ?? "",
      status: t.status,
      criadoEm: t.criadoEm,
      atualizadoEm: t.atualizadoEm,
      nomeAutor: t.nomeAutor,
      meu,
      // O indicador é de quem abriu: o titular que só acompanha o chamado de outra pessoa não "gasta" o não lido dela.
      naoLido: meu && !!ultima && (!t.lidoPeloClienteEm || ultima > t.lidoPeloClienteEm),
    };
  });
}

export async function obterChamado(esp: Espectador, id: string) {
  const t = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      mensagens: {
        orderBy: { criadoEm: "asc" },
        select: { id: true, autor: true, nomeAutor: true, texto: true, criadoEm: true, anexos: { select: { id: true, mime: true, largura: true, altura: true, tamanho: true }, orderBy: { criadoEm: "asc" } } },
      },
    },
  });
  if (!t || !podeVerChamado(esp, t)) return null;
  const ultimaEquipe = [...t.mensagens].reverse().find((m) => m.autor === "EQUIPE")?.criadoEm ?? null;
  return {
    ...t,
    podeResponder: podeResponderChamado(esp, t),
    meu: t.identityId === esp.identityId,
    naoLido: t.identityId === esp.identityId && !!ultimaEquipe && (!t.lidoPeloClienteEm || ultimaEquipe > t.lidoPeloClienteEm),
  };
}

export async function marcarComoLido(esp: Espectador, id: string) {
  const t = await prisma.supportTicket.findUnique({ where: { id }, select: { tenantId: true, identityId: true } });
  if (!t || !podeVerChamado(esp, t) || t.identityId !== esp.identityId) return;
  await prisma.supportTicket.update({ where: { id }, data: { lidoPeloClienteEm: new Date() } });
}

export async function contarNaoLidos(identityId: string, tenantId: string): Promise<number> {
  const r = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "SupportTicket" t
     WHERE t."identityId" = ${identityId} AND t."tenantId" = ${tenantId}
       AND EXISTS (SELECT 1 FROM "SupportMessage" m WHERE m."ticketId" = t.id AND m.autor = 'EQUIPE'
                    AND (t."lidoPeloClienteEm" IS NULL OR m."criadoEm" > t."lidoPeloClienteEm"))`;
  return r[0]?.n ?? 0;
}

export async function lerAnexo(esp: Espectador, anexoId: string) {
  const a = await prisma.supportAttachment.findUnique({
    where: { id: anexoId },
    select: { mime: true, bytes: true, message: { select: { ticket: { select: { tenantId: true, identityId: true } } } } },
  });
  if (!a || !podeVerChamado(esp, a.message.ticket)) return null;
  return { mime: a.mime, bytes: a.bytes };
}
