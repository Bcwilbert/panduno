import { Prisma } from "@/generated/tenant/client";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { dataNoFuso, deData, fusoValido, HORA, proximasOcorrencias, type RegraAgenda } from "@/lib/checklists/tempo";
import { ErroDeNegocio } from "./erros";
import { auditar, fusoDaLoja, limparTexto } from "./escopo";

// Agenda (PRD 10): regra de recorrência com fuso, início, prazo, setor, responsável ou equipe e exceções por data.
// O fuso fica gravado na agenda quando ela nasce: trocar o fuso da loja depois só afeta agendas novas.

export type EntradaAgenda = {
  templateId: string;
  recorrencia: "PONTUAL" | "DIARIA" | "SEMANAL";
  diasSemana: number[];
  dataPontual: string;
  inicioHora: string;
  prazoHora: string;
  responsavelId: string;
  inicioVigencia: string;
  fimVigencia: string;
};

const dataOk = (d: string) => {
  try {
    deData(d);
    return /^\d{4}-\d{2}-\d{2}$/.test(d);
  } catch {
    return false;
  }
};

async function modeloGerenciavel(ctx: ContextoLoja, templateId: string) {
  const t = await ctx.db.checklistTemplate.findUnique({ where: { id: templateId }, include: { versoes: { where: { publicadaEm: { not: null } }, select: { id: true }, take: 1 } } });
  if (!t) throw new ErroDeNegocio("Modelo não encontrado.");
  if (!pode(ctx.ator, "checklist.publicar", { setorId: t.sectorId })) throw new AcessoNegado();
  return t;
}

function validar(e: EntradaAgenda): string | null {
  if (!HORA.test(e.inicioHora)) return "Informe a hora de início, como 07:00.";
  if (!HORA.test(e.prazoHora)) return "Informe o prazo, como 07:30.";
  if (e.inicioHora === e.prazoHora) return "O prazo precisa ser diferente do início.";
  if (e.recorrencia === "SEMANAL" && (e.diasSemana.length === 0 || e.diasSemana.some((d) => !Number.isInteger(d) || d < 0 || d > 6))) return "Escolha pelo menos um dia da semana.";
  if (e.recorrencia === "PONTUAL" && !dataOk(e.dataPontual)) return "Escolha a data da execução.";
  if (!dataOk(e.inicioVigencia)) return "Escolha a data em que a agenda começa.";
  if (e.fimVigencia && (!dataOk(e.fimVigencia) || e.fimVigencia < e.inicioVigencia)) return "A data final não pode ser antes da inicial.";
  return null;
}

async function conferirResponsavel(ctx: ContextoLoja, setorId: string, responsavelId: string) {
  if (!responsavelId) return null;
  const vinculado = await ctx.db.sectorMember.findFirst({ where: { sectorId: setorId, identityId: responsavelId } });
  if (!vinculado) throw new ErroDeNegocio("Essa pessoa não faz parte do setor. Escolha alguém do setor ou deixe a equipe toda.");
  return responsavelId;
}

export async function criarAgenda(ctx: ContextoLoja, e: EntradaAgenda) {
  const t = await modeloGerenciavel(ctx, e.templateId);
  if (t.estado === "ARQUIVADO") throw new ErroDeNegocio("Este modelo está arquivado.");
  if (t.versoes.length === 0) throw new ErroDeNegocio("Publique o modelo antes de criar a agenda: rascunho não gera tarefa.");
  const erro = validar(e);
  if (erro) throw new ErroDeNegocio(erro);
  const responsavelId = await conferirResponsavel(ctx, t.sectorId, e.responsavelId);
  const fuso = await fusoDaLoja(ctx);
  const a = await ctx.db.schedule.create({
    data: {
      templateId: t.id,
      sectorId: t.sectorId,
      recorrencia: e.recorrencia,
      diasSemana: e.recorrencia === "SEMANAL" ? [...new Set(e.diasSemana)].sort() : [],
      dataPontual: e.recorrencia === "PONTUAL" ? e.dataPontual : null,
      inicioHora: e.inicioHora,
      prazoHora: e.prazoHora,
      fuso,
      responsavelId,
      inicioVigencia: e.recorrencia === "PONTUAL" ? e.dataPontual : e.inicioVigencia,
      fimVigencia: e.fimVigencia || null,
      criadoPor: ctx.ator.identityId,
    },
  });
  await auditar(ctx, "agenda.criada", "agenda", a.id, { modelo: t.id, recorrencia: e.recorrencia });
  return a;
}

async function agendaGerenciavel(ctx: ContextoLoja, id: string) {
  const a = await ctx.db.schedule.findUnique({ where: { id }, include: { excecoes: true } });
  if (!a) throw new ErroDeNegocio("Agenda não encontrada.");
  if (!pode(ctx.ator, "checklist.publicar", { setorId: a.sectorId })) throw new AcessoNegado();
  return a;
}

// Mudança de regra vale para as próximas aberturas: as ocorrências previstas e ainda fechadas são refeitas pelo worker.
export async function atualizarAgenda(ctx: ContextoLoja, id: string, e: Omit<EntradaAgenda, "templateId">) {
  const a = await agendaGerenciavel(ctx, id);
  const erro = validar({ ...e, templateId: a.templateId });
  if (erro) throw new ErroDeNegocio(erro);
  const responsavelId = await conferirResponsavel(ctx, a.sectorId, e.responsavelId);
  await ctx.db.$transaction([
    ctx.db.schedule.update({
      where: { id },
      data: {
        recorrencia: e.recorrencia,
        diasSemana: e.recorrencia === "SEMANAL" ? [...new Set(e.diasSemana)].sort() : [],
        dataPontual: e.recorrencia === "PONTUAL" ? e.dataPontual : null,
        inicioHora: e.inicioHora,
        prazoHora: e.prazoHora,
        responsavelId,
        inicioVigencia: e.recorrencia === "PONTUAL" ? e.dataPontual : e.inicioVigencia,
        fimVigencia: e.fimVigencia || null,
      },
    }),
    ctx.db.execution.deleteMany({ where: { scheduleId: id, estado: "PREVISTA" } }),
  ]);
  await auditar(ctx, "agenda.atualizada", "agenda", id);
}

export async function alternarAgenda(ctx: ContextoLoja, id: string) {
  const a = await agendaGerenciavel(ctx, id);
  await ctx.db.$transaction([
    ctx.db.schedule.update({ where: { id }, data: { ativa: !a.ativa } }),
    ...(a.ativa ? [ctx.db.execution.deleteMany({ where: { scheduleId: id, estado: "PREVISTA" } })] : []),
  ]);
  await auditar(ctx, a.ativa ? "agenda.pausada" : "agenda.retomada", "agenda", id);
}

export async function adicionarExcecao(ctx: ContextoLoja, id: string, data: string, motivo: string) {
  const a = await agendaGerenciavel(ctx, id);
  if (!dataOk(data)) throw new ErroDeNegocio("Escolha a data da exceção.");
  try {
    await ctx.db.scheduleException.create({ data: { scheduleId: id, data, motivo: limparTexto(motivo, 120) || null, criadoPor: ctx.ator.identityId } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroDeNegocio("Essa data já é uma exceção.");
    throw e;
  }
  // A ocorrência ainda fechada daquela data some. Quem já foi aberta continua no histórico.
  await ctx.db.execution.deleteMany({ where: { scheduleId: a.id, diaOperacional: data, estado: "PREVISTA" } });
  await auditar(ctx, "agenda.excecao", "agenda", id, { data });
}

export async function removerExcecao(ctx: ContextoLoja, id: string, excecaoId: string) {
  await agendaGerenciavel(ctx, id);
  await ctx.db.scheduleException.deleteMany({ where: { id: excecaoId, scheduleId: id } });
}

export type LinhaAgenda = {
  id: string;
  templateId: string;
  modelo: string;
  setorId: string;
  setor: string;
  ativa: boolean;
  recorrencia: "PONTUAL" | "DIARIA" | "SEMANAL";
  diasSemana: number[];
  dataPontual: string | null;
  inicioHora: string;
  prazoHora: string;
  fuso: string;
  responsavelId: string | null;
  inicioVigencia: string;
  fimVigencia: string | null;
  excecoes: { id: string; data: string; motivo: string | null }[];
  arquivada: boolean;
};

export function regraDe(a: Pick<LinhaAgenda, "recorrencia" | "diasSemana" | "dataPontual" | "inicioHora" | "prazoHora" | "fuso" | "inicioVigencia" | "fimVigencia" | "excecoes">): RegraAgenda {
  return {
    recorrencia: a.recorrencia,
    diasSemana: a.diasSemana,
    dataPontual: a.dataPontual,
    inicioHora: a.inicioHora,
    prazoHora: a.prazoHora,
    fuso: a.fuso,
    inicioVigencia: a.inicioVigencia,
    fimVigencia: a.fimVigencia,
    excecoes: a.excecoes.map((x) => x.data),
  };
}

export async function listarAgendas(ctx: ContextoLoja): Promise<LinhaAgenda[]> {
  if (!pode(ctx.ator, "agenda.ver")) throw new AcessoNegado();
  const onde = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  const as = await ctx.db.schedule.findMany({
    where: onde,
    include: { template: { select: { nome: true, estado: true } }, sector: { select: { nome: true } }, excecoes: { orderBy: { data: "asc" } } },
    orderBy: [{ sector: { nome: "asc" } }, { inicioHora: "asc" }],
  });
  return as.map((a) => ({
    id: a.id,
    templateId: a.templateId,
    modelo: a.template.nome,
    setorId: a.sectorId,
    setor: a.sector.nome,
    ativa: a.ativa,
    recorrencia: a.recorrencia,
    diasSemana: a.diasSemana,
    dataPontual: a.dataPontual,
    inicioHora: a.inicioHora,
    prazoHora: a.prazoHora,
    fuso: a.fuso,
    responsavelId: a.responsavelId,
    inicioVigencia: a.inicioVigencia,
    fimVigencia: a.fimVigencia,
    excecoes: a.excecoes.map((x) => ({ id: x.id, data: x.data, motivo: x.motivo })),
    arquivada: a.template.estado === "ARQUIVADO",
  }));
}

// Prévia usada pela tela de agenda e pelo servidor (mesma conta).
export function previaDaAgenda(regra: RegraAgenda, agora = new Date(), n = 6) {
  if (!fusoValido(regra.fuso)) return [];
  return proximasOcorrencias(regra, agora, n);
}

export const hojeNaLoja = (fuso: string, agora = new Date()) => dataNoFuso(agora, fuso);
