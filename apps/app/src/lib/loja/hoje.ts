import type { ContextoLoja } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { congelarItens } from "@/lib/checklists/aplicabilidade";
import { situacaoVisivel, type SituacaoVisivel } from "@/lib/checklists/execucao";
import { cumprimentoNoPrazo } from "@/lib/checklists/resumo";
import { dataNoFuso, partesNoFuso, somarDias } from "@/lib/checklists/tempo";
import { carregarExecucoes, type ExecucaoView } from "./execucoes";
import { fusoDaLoja, nomesDe } from "./escopo";

export type Turno = "manha" | "tarde" | "noite";
export const ROTULO_TURNO: Record<Turno, string> = { manha: "Turno da manhã", tarde: "Turno da tarde", noite: "Turno da noite" };
export const turnoDe = (inicio: Date, fuso: string): Turno => {
  const h = partesNoFuso(inicio, fuso).hora;
  return h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
};

export type Rotina = {
  id: string;
  aberta: boolean;
  nome: string;
  setorId: string;
  setor: string;
  situacao: SituacaoVisivel;
  previstoEm: Date;
  prazoEm: Date;
  enviadoEm: Date | null;
  fuso: string;
  turno: Turno;
  responsavelId: string | null;
  responsavelNome: string | null;
  itens: number;
  respondidos: number;
  falhasCriticas: number;
  viraNoite: boolean;
  diaOperacional: string;
};

export type Hoje = {
  fuso: string;
  agora: Date;
  hoje: string;
  rotinas: Rotina[];
  proxima: Rotina | null;
  pedidosDeFoto: { execucaoId: string; itemId: string; rotina: string; item: string; instrucao: string }[];
};

function deExecucao(e: ExecucaoView, nomes: Map<string, string>, agora: Date): Rotina {
  const aplic = e.itens.filter((i) => i.aplicavel);
  const dono = e.assumidaPor ?? e.responsavelId;
  return {
    id: e.id,
    aberta: true,
    nome: e.nomeModelo ?? "Checklist",
    setorId: e.sectorId,
    setor: e.setor,
    situacao: situacaoVisivel(e, agora),
    previstoEm: e.previstoEm,
    prazoEm: e.prazoEm,
    enviadoEm: e.enviadoEm,
    fuso: e.fuso,
    turno: turnoDe(e.previstoEm, e.fuso),
    responsavelId: dono,
    responsavelNome: dono ? (nomes.get(dono) ?? null) : null,
    itens: aplic.length,
    respondidos: aplic.filter((i) => i.avaliacao.veredito !== "MISSING" || (i.resposta?.estado === "RESPONDIDA") || i.fotosAtivas.length > 0).length,
    falhasCriticas: aplic.filter((i) => i.critico && i.avaliacao.veredito === "FAILED").length,
    viraNoite: dataNoFuso(e.prazoEm, e.fuso) !== e.diaOperacional,
    diaOperacional: e.diaOperacional,
  };
}

// Reservas que ainda não abriram (PREVISTA): "Abre às 10:00". A quantidade de itens vem da versão publicada de agora.
async function previstas(ctx: ContextoLoja, dia: string[], nomes: Map<string, string>, agora: Date): Promise<Rotina[]> {
  const setores = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  const ps = await ctx.db.execution.findMany({
    where: { estado: "PREVISTA", diaOperacional: { in: dia }, ...setores },
    include: { sector: { select: { nome: true } }, schedule: { include: { template: { include: { versoes: { where: { publicadaEm: { not: null } }, orderBy: { numero: "desc" }, take: 1, include: { itens: true } } } } } } },
    orderBy: { previstoEm: "asc" },
  });
  const equips = await ctx.db.equipment.findMany({ where: { ativo: true }, select: { id: true, nome: true, categoria: true, ativo: true, sectorId: true } });
  return ps.flatMap((p) => {
    const v = p.schedule?.template.versoes[0];
    if (!v) return [];
    const itens = congelarItens(v.itens.map((i) => ({ ...i, minimo: i.minimo?.toString() ?? null, maximo: i.maximo?.toString() ?? null })), equips.filter((q) => q.sectorId === p.sectorId));
    return [{
      id: p.id,
      aberta: false,
      nome: v.nome,
      setorId: p.sectorId,
      setor: p.sector.nome,
      situacao: "PREVISTA" as const,
      previstoEm: p.previstoEm,
      prazoEm: p.prazoEm,
      enviadoEm: null,
      fuso: p.fuso,
      turno: turnoDe(p.previstoEm, p.fuso),
      responsavelId: p.responsavelId,
      responsavelNome: p.responsavelId ? (nomes.get(p.responsavelId) ?? null) : null,
      itens: itens.filter((i) => i.aplicavel).length,
      respondidos: 0,
      falhasCriticas: 0,
      viraNoite: dataNoFuso(p.prazoEm, p.fuso) !== p.diaOperacional,
      diaOperacional: p.diaOperacional,
    }];
  }).filter((r) => r.prazoEm.getTime() > agora.getTime() - 86_400_000);
}

// Rotinas do dia operacional de hoje (e a de ontem que vira a noite e ainda vale). `soMinhas`: o colaborador só vê o
// que é da equipe do setor ou está no nome dele.
export async function rotinasDeHoje(ctx: ContextoLoja, opcoes: { soMinhas: boolean; agora?: Date }): Promise<Hoje> {
  const agora = opcoes.agora ?? new Date();
  const fuso = await fusoDaLoja(ctx);
  const hoje = dataNoFuso(agora, fuso);
  const ontem = somarDias(hoje, -1);
  const execs = await carregarExecucoes(ctx, { OR: [{ diaOperacional: hoje }, { diaOperacional: ontem, prazoEm: { gt: agora } }] });
  const nomes = await nomesDe(ctx, execs.flatMap((e) => [e.assumidaPor, e.responsavelId]));
  const abertas = execs.map((e) => deExecucao(e, nomes, agora));
  const futuras = await previstas(ctx, [hoje, ontem], nomes, agora);
  const minha = (r: Rotina) => !opcoes.soMinhas || !r.responsavelId || r.responsavelId === ctx.ator.identityId;
  const rotinas = [...abertas, ...futuras].filter(minha).sort((a, b) => a.previstoEm.getTime() - b.previstoEm.getTime());
  const aFazer = rotinas.filter((r) => ["PENDENTE", "EM_EXECUCAO", "ATRASADA", "PREVISTA"].includes(r.situacao));
  const proxima = aFazer.find((r) => r.aberta && r.situacao !== "PREVISTA") ?? null;

  // Pedidos de nova foto feitos ao colaborador (a execução já foi enviada, a pessoa ainda precisa atender).
  const pedidos = await ctx.db.review.findMany({
    where: { tipo: "PEDIDO_FOTO", atendidoEm: null, destinatarioId: ctx.ator.identityId },
    include: { snapshotItem: { include: { execution: { select: { id: true, nomeModelo: true, sectorId: true } } } } },
  });
  return {
    fuso,
    agora,
    hoje,
    rotinas,
    proxima,
    pedidosDeFoto: pedidos.filter((p) => ctx.ator.papel === "TITULAR" || ctx.ator.setorIds.includes(p.snapshotItem.execution.sectorId)).map((p) => ({ execucaoId: p.snapshotItem.execution.id, itemId: p.snapshotItemId, rotina: p.snapshotItem.execution.nomeModelo ?? "Checklist", item: p.snapshotItem.nome, instrucao: p.instrucao ?? "" })),
  };
}

export type IndicadoresDaLoja = { respondidos: number; obrigatorios: number; aprovados: number; aprovacaoBps: number | null; noPrazo: number; vencidas: number; pendenciasCriticas: number };

// Últimos 7 dias (incluindo hoje), todos os setores que a pessoa vê. Mostra sempre o denominador.
export async function indicadoresDaLoja(ctx: ContextoLoja, agora = new Date()): Promise<IndicadoresDaLoja> {
  const fuso = await fusoDaLoja(ctx);
  const desde = somarDias(dataNoFuso(agora, fuso), -6);
  const execs = await carregarExecucoes(ctx, { diaOperacional: { gte: desde }, estado: { not: "CANCELADA" } });
  const comEnvio = (e: ExecucaoView) => e.enviadoEm !== null;
  let obrig = 0, resp = 0, aprov = 0, pend = 0;
  for (const e of execs.filter((x) => comEnvio(x) || x.estado === "EM_EXECUCAO")) {
    obrig += e.resumo.obrigatorios;
    resp += e.resumo.respondidos;
    aprov += e.resumo.aprovados;
  }
  for (const e of execs.filter(comEnvio)) pend += e.resumo.pendenciasCriticas;
  const todas = await ctx.db.execution.findMany({ where: { diaOperacional: { gte: desde }, estado: { not: "PREVISTA" }, ...(ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } }) }, select: { prazoEm: true, enviadoEm: true, estado: true } });
  const prazo = cumprimentoNoPrazo(todas.map((t) => ({ prazoEm: t.prazoEm, enviadoEm: t.enviadoEm, cancelada: t.estado === "CANCELADA" })), agora);
  return { respondidos: resp, obrigatorios: obrig, aprovados: aprov, aprovacaoBps: obrig ? Math.round((aprov / obrig) * 10000) : null, noPrazo: prazo.noPrazo, vencidas: prazo.vencidas, pendenciasCriticas: pend };
}

export type PrecisaDeVoce = { criticas: { id: string; titulo: string; detalhe: string }[]; paraRevisar: { nomes: string[]; total: number }; atrasadas: { id: string; titulo: string; detalhe: string }[] };

export async function precisaDeVoce(ctx: ContextoLoja, hoje: Hoje): Promise<PrecisaDeVoce> {
  const setores = ctx.ator.papel === "TITULAR" ? {} : { execution: { sectorId: { in: ctx.ator.setorIds } } };
  const acoes = await ctx.db.action.findMany({ where: { estado: { not: "VERIFICADA" }, snapshotItem: { exigencia: "CRITICO" }, ...setores }, include: { execution: { select: { nomeModelo: true } } }, orderBy: { createdAt: "asc" } });
  const fila = pode(ctx.ator, "revisao.ver") ? await ctx.db.execution.findMany({ where: { estado: "EM_REVISAO", ...(ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } }) }, select: { nomeModelo: true } }) : [];
  return {
    criticas: acoes.map((a) => ({ id: a.id, titulo: a.titulo, detalhe: `${a.execution.nomeModelo ?? "Checklist"}` })),
    paraRevisar: { nomes: fila.map((f) => f.nomeModelo ?? "Checklist"), total: fila.length },
    atrasadas: hoje.rotinas.filter((r) => r.situacao === "ATRASADA").map((r) => ({ id: r.id, titulo: r.nome, detalhe: r.setor })),
  };
}

// Contadores do menu: o que espera a pessoa em Revisão e em Planos de ação (críticos ou vencidos).
export async function contagensMenu(ctx: ContextoLoja): Promise<{ revisao: number; planos: number }> {
  const setores = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  const [revisao, planos] = await Promise.all([
    pode(ctx.ator, "revisao.ver") ? ctx.db.execution.count({ where: { estado: "EM_REVISAO", ...setores } }) : 0,
    pode(ctx.ator, "planos.ver")
      ? ctx.db.action.count({ where: { estado: { not: "VERIFICADA" }, execution: setores, OR: [{ snapshotItem: { exigencia: "CRITICO" } }, { prazoEm: { lt: new Date() } }] } })
      : 0,
  ]);
  return { revisao, planos };
}
