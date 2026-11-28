import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { transicionar } from "@/lib/checklists/execucao";
import type { VereditoDecidido as Veredito } from "@/lib/checklists/tipos";
import { ErroDeNegocio } from "./erros";
import { auditar, exigirSetor } from "./escopo";
import { carregarExecucao } from "./execucoes";

// Revisão humana (PRD 11). O revisor decide foto a foto; decidir contra o veredito das regras exige justificativa,
// e o resultado original nunca é apagado (fica em Review.vereditoOriginal).

async function carregarItem(ctx: ContextoLoja, itemId: string) {
  const item = await ctx.db.snapshotItem.findUnique({ where: { id: itemId }, include: { execution: true, evidencias: true } });
  if (!item) throw new ErroDeNegocio("Esse item não existe mais.");
  exigirSetor(ctx, item.execution.sectorId);
  if (!pode(ctx.ator, "revisao.conferir", { setorId: item.execution.sectorId })) throw new AcessoNegado();
  if (!["EM_REVISAO", "ENCERRADA", "ENVIADA"].includes(item.execution.estado)) throw new ErroDeNegocio("Essa rotina ainda não foi enviada.");
  return item;
}

async function reabrirSeEncerrada(ctx: ContextoLoja, execId: string, estado: string) {
  if (estado === "ENCERRADA") await ctx.db.execution.updateMany({ where: { id: execId, estado: "ENCERRADA" }, data: { estado: transicionar("ENCERRADA", "reabrir_revisao"), encerradoEm: null } });
}

export async function registrarParecerFoto(ctx: ContextoLoja, evidenceId: string, decisao: Veredito, motivo?: string) {
  const f = await ctx.db.evidence.findUnique({ where: { id: evidenceId } });
  if (!f) throw new ErroDeNegocio("Essa foto não existe mais.");
  const item = await carregarItem(ctx, f.snapshotItemId);
  if (f.substituidaPorId) throw new ErroDeNegocio("Essa foto foi substituída por uma nova.");
  if (decisao === "FAILED" && (motivo ?? "").trim().length < 5) throw new ErroDeNegocio("Conte por que a foto foi reprovada.");
  await ctx.db.review.create({ data: { snapshotItemId: item.id, tipo: "PARECER_FOTO", evidenceId, versaoResposta: item.versaoResposta, decisao, motivo: motivo?.trim().slice(0, 300) || null, revisorId: ctx.ator.identityId } });
  await reabrirSeEncerrada(ctx, item.executionId, item.execution.estado);
  await tentarEncerrarRevisao(ctx, item.executionId);
}

// "Pedir nova foto ao <nome>": a primeira fica no histórico, marcada como inconclusiva, e o pedido vai para quem fotografou.
export async function pedirNovaFoto(ctx: ContextoLoja, itemId: string, instrucao: string) {
  const item = await carregarItem(ctx, itemId);
  const texto = instrucao.trim();
  if (texto.length < 5) throw new ErroDeNegocio("Diga o que precisa aparecer na nova foto.");
  const ativas = item.evidencias.filter((f) => f.substituidaPorId === null).sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime());
  const alvo = ativas[0];
  if (!alvo) throw new ErroDeNegocio("Ainda não há foto neste item.");
  await ctx.db.$transaction([
    ctx.db.review.create({ data: { snapshotItemId: itemId, tipo: "PARECER_FOTO", evidenceId: alvo.id, versaoResposta: item.versaoResposta, decisao: "INCONCLUSIVE", motivo: texto.slice(0, 300), revisorId: ctx.ator.identityId } }),
    ctx.db.review.create({ data: { snapshotItemId: itemId, tipo: "PEDIDO_FOTO", evidenceId: alvo.id, versaoResposta: item.versaoResposta, instrucao: texto.slice(0, 300), destinatarioId: alvo.enviadoPor, revisorId: ctx.ator.identityId } }),
  ]);
  await reabrirSeEncerrada(ctx, item.executionId, item.execution.estado);
  await auditar(ctx, "revisao.nova_foto", "item", itemId);
  return { destinatarioId: alvo.enviadoPor };
}

// Decidir o item contra o que as regras dizem exige justificativa; o veredito original fica gravado ao lado.
export async function decidirItem(ctx: ContextoLoja, itemId: string, decisao: Veredito, motivo: string) {
  const item = await carregarItem(ctx, itemId);
  const ex = await carregarExecucao(ctx, item.executionId);
  const v = ex?.itens.find((i) => i.id === itemId);
  if (!v) throw new ErroDeNegocio("Esse item não existe mais.");
  const original = v.vereditoAuto.veredito === "MISSING" ? null : v.vereditoAuto.veredito;
  const contra = original !== decisao;
  if (contra && motivo.trim().length < 10) throw new ErroDeNegocio("Para decidir diferente do resultado automático, escreva a justificativa (pelo menos 10 letras).");
  await ctx.db.review.create({ data: { snapshotItemId: itemId, tipo: "DECISAO_ITEM", versaoResposta: item.versaoResposta, decisao, vereditoOriginal: original, motivo: motivo.trim().slice(0, 300) || null, revisorId: ctx.ator.identityId } });
  await reabrirSeEncerrada(ctx, item.executionId, item.execution.estado);
  await tentarEncerrarRevisao(ctx, item.executionId);
}

// Encerra a revisão quando o fechamento documental está atendido (PRD 11). Sem critério atendido, não faz nada.
export async function tentarEncerrarRevisao(ctx: ContextoLoja, executionId: string): Promise<boolean> {
  const e = await ctx.db.execution.findUnique({ where: { id: executionId } });
  if (!e || !["ENVIADA", "EM_REVISAO"].includes(e.estado)) return false;
  const v = await carregarExecucao(ctx, executionId);
  if (!v || !v.resumo.fechamentoDocumental) return false;
  if (v.itens.some((i) => i.pedidoAberto)) return false;
  const r = await ctx.db.execution.updateMany({ where: { id: executionId, estado: e.estado }, data: { estado: transicionar(e.estado, "encerrar"), encerradoEm: new Date(), resumo: v.resumo as never, versao: { increment: 1 } } });
  return r.count === 1;
}
