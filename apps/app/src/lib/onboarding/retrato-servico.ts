// Retrato da loja no banco da loja (onboarding-ia, ticket 07). Toda função reconfere o titular elegível.
import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { chamarIa } from "@/lib/ia/chamar";
import { registrarErro } from "@/lib/log";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { exigirTitularElegivel, lerDossie } from "./conversa";
import { itemPorId, LIMITE_TURNOS, proximoPasso, type ItemId } from "./dossie";
import { minimizarTexto } from "./minimizar";
import { VERSAO_ROTEIRO } from "./regras";
import { DEPENDENCIAS, montarRetrato, RESUMO_DA_IA, resumoDaIaEhFiel, resumoFiel, retratoParcial, sistemaDoResumo, temMudancaPendente, type BlocoRetrato } from "./retrato";

const ID = "principal";

export type Retrato = { blocos: BlocoRetrato[]; parcial: boolean; mudancaPendente: boolean; confirmadoEm: Date | null; pronto: boolean };

// O retrato abre ao fim do levantamento, no limite de turnos ou quando o titular pede (o parcial mostra as lacunas).
export async function obterRetrato(ctx: ContextoLoja): Promise<Retrato> {
  await exigirTitularElegivel(ctx);
  const [d, conversa, turnos] = await Promise.all([lerDossie(ctx.db), ctx.db.onboardingConversa.findUnique({ where: { id: ID } }), ctx.db.onboardingMensagem.count({ where: { autor: "TITULAR" } })]);
  const blocos = montarRetrato(d);
  return {
    blocos,
    parcial: retratoParcial(blocos),
    mudancaPendente: temMudancaPendente(blocos),
    confirmadoEm: conversa?.retratoConfirmadoEm ?? null,
    pronto: proximoPasso(d).tipo === "fim" || turnos >= LIMITE_TURNOS,
  };
}

async function nomesDaEquipe(tenantId: string): Promise<string[]> {
  const vs = await prisma.tenantMembership.findMany({ where: { tenantId }, select: { identity: { select: { name: true } } } });
  return vs.map((v) => v.identity.name).filter(Boolean);
}

// Resumo "Como a sua loja funciona": uma chamada; só vale se for fiel ao dossiê confirmado (C1). Senão, o do código.
async function gerarResumo(ctx: ContextoLoja, chave: string): Promise<{ linhas: string[]; fonte: "ia" | "codigo" }> {
  const d = await lerDossie(ctx.db);
  const conversa = await ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
  const r = await chamarIa({
    tenantId: ctx.tenantId,
    identityId: ctx.ator.identityId,
    funcao: "onboarding",
    versaoRoteiro: VERSAO_ROTEIRO,
    chaveIdempotencia: `${ctx.tenantId}:resumo:${chave}`,
    cienciaFornecedor: conversa.cienciaFornecedor,
    sistema: sistemaDoResumo(d),
    mensagens: [{ papel: "user", texto: "Escreva o resumo da minha loja." }],
    esquema: RESUMO_DA_IA,
  });
  if (r.ok && resumoDaIaEhFiel(r.dados.linhas, d)) return { linhas: r.dados.linhas, fonte: "ia" };
  return { linhas: resumoFiel(d), fonte: "codigo" };
}

// "Está certo": confirmação explícita. Os fatos informados passam a confirmados, as lacunas seguem como lacunas, o resumo
// fiel é gravado e o excedente da conversa é descartado (fica o dossiê com os trechos mínimos e o estado de retomada).
export async function confirmarRetrato(ctx: ContextoLoja) {
  await exigirTitularElegivel(ctx);
  const r = await obterRetrato(ctx);
  // "Está certo" repetido (outra aba, toque duplo): idempotente, sem nova chamada à IA nem resumo regravado.
  if (r.confirmadoEm) return;
  // Só no fim do levantamento ou no limite de turnos (a ação direta fora disso é recusada).
  if (!r.pronto) throw new ErroDeNegocio("Ainda faltam perguntas na conversa antes de confirmar o retrato.");
  if (r.mudancaPendente) throw new ErroDeNegocio("Confirme ou descarte a mudança marcada antes de seguir.");
  const agora = new Date();
  // Numa transação só: fatos confirmados, conversa CONCLUIDA e o excedente apagado. Não há janela em que a conversa
  // conste como concluída e as mensagens continuem lá (o resumo, que depende da IA, vem depois e tem o do código de
  // reserva). A condição em retratoConfirmadoEm garante uma confirmação só, mesmo com duas chegando juntas.
  const confirmou = await ctx.db.$transaction(async (tx) => {
    const n = await tx.onboardingConversa.updateMany({ where: { id: ID, retratoConfirmadoEm: null }, data: { retratoConfirmadoEm: agora, estado: "CONCLUIDO", blocoEmConferencia: null, itemEmPergunta: null } });
    if (n.count === 0) return false;
    await tx.onboardingFato.updateMany({ where: { situacao: "INFORMADO" }, data: { situacao: "CONFIRMADO" } });
    await tx.onboardingMensagem.deleteMany({});
    return true;
  });
  if (!confirmou) return;
  let resumo: { linhas: string[]; fonte: "ia" | "codigo" };
  try {
    resumo = await gerarResumo(ctx, agora.toISOString());
  } catch (e) {
    registrarErro(`[onboarding] resumo da loja ${ctx.tenantId} falhou:`, e);
    resumo = { linhas: resumoFiel(await lerDossie(ctx.db)), fonte: "codigo" };
  }
  await ctx.db.onboardingConversa.update({ where: { id: ID }, data: { resumo: resumo.linhas, resumoFonte: resumo.fonte } });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "onboarding.retrato_confirmado", entidade: "onboarding", detalhe: { parcial: r.parcial, resumo: resumo.fonte } } });
}

// Correção escrita pelo titular: o texto dele é a fonte do novo valor. Antes, a tela mostra a prévia (antigo → novo) e
// o valor antigo vale até ele confirmar; esta função é a confirmação. Devolve o que precisa ser refeito.
export async function corrigirFato(ctx: ContextoLoja, item: string, textoBruto: string) {
  await exigirTitularElegivel(ctx);
  const i = itemPorId(item);
  if (!i) throw new ErroDeNegocio("Esse item não existe no retrato.");
  // Sem byte nulo nem caracteres de controle, como em enviarMensagem; uma linha só.
  const limpo = String(textoBruto ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  const texto = minimizarTexto(limpo, await nomesDaEquipe(ctx.tenantId)).slice(0, 200);
  if (texto.length < 1) throw new ErroDeNegocio("Escreva como é de verdade.");
  const conversa = await ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
  const confirmado = !!conversa.retratoConfirmadoEm;
  // "Confirmar mudança" é a confirmação explícita deste fato. Gravar como só informado antes do "Está certo" desfazia a
  // conferência do assunto, e o retrato voltava para a conversa (achado do ensaio da ci-capturas).
  await ctx.db.onboardingFato.upsert({
    where: { item: i.id },
    create: { item: i.id, valor: texto, situacao: "CONFIRMADO", mensagemId: "correcao", trecho: texto },
    update: { valor: texto, situacao: "CONFIRMADO", mensagemId: "correcao", trecho: texto, valorProposto: null, trechoProposto: null, mensagemIdProposto: null },
  });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "onboarding.fato_corrigido", entidade: "onboarding", entidadeId: i.id } });
  const afetados = confirmado ? DEPENDENCIAS[i.id] : [];
  if (afetados.includes("resumo")) {
    const resumo = await gerarResumo(ctx, `${i.id}:${Date.now()}`).catch(async () => ({ linhas: resumoFiel(await lerDossie(ctx.db)), fonte: "codigo" as const }));
    await ctx.db.onboardingConversa.update({ where: { id: ID }, data: { resumo: resumo.linhas, resumoFonte: resumo.fonte } });
  }
  return { afetados };
}

// Mudança a confirmar (vinda da conversa): confirmar aplica o valor proposto com a prova dele; descartar mantém o atual.
export async function confirmarMudanca(ctx: ContextoLoja, item: ItemId) {
  await exigirTitularElegivel(ctx);
  const f = await ctx.db.onboardingFato.findUnique({ where: { item } });
  if (!f?.valorProposto) throw new ErroDeNegocio("Não há mudança para confirmar.");
  const conversa = await ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
  await ctx.db.onboardingFato.update({
    where: { item },
    // Aceitar a mudança no retrato confirma o fato (mesmo motivo de corrigirFato).
    data: { valor: f.valorProposto, trecho: f.trechoProposto, mensagemId: f.mensagemIdProposto, situacao: "CONFIRMADO", valorProposto: null, trechoProposto: null, mensagemIdProposto: null },
  });
  const afetados = conversa.retratoConfirmadoEm ? DEPENDENCIAS[item] : [];
  // Depois da confirmação, refaz o que depende do item, como na correção do titular (B5).
  if (afetados.includes("resumo")) {
    const resumo = await gerarResumo(ctx, `${item}:${Date.now()}`).catch(async () => ({ linhas: resumoFiel(await lerDossie(ctx.db)), fonte: "codigo" as const }));
    await ctx.db.onboardingConversa.update({ where: { id: ID }, data: { resumo: resumo.linhas, resumoFonte: resumo.fonte } });
  }
  return { afetados };
}

export async function descartarMudanca(ctx: ContextoLoja, item: ItemId) {
  await exigirTitularElegivel(ctx);
  await ctx.db.onboardingFato.updateMany({ where: { item }, data: { valorProposto: null, trechoProposto: null, mensagemIdProposto: null } });
}

// "Quero corrigir" (antes de confirmar): volta à conversa com a pergunta do layout.
export async function voltarParaCorrigir(ctx: ContextoLoja) {
  await exigirTitularElegivel(ctx);
  const conversa = await ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
  if (conversa.retratoConfirmadoEm) return;
  await ctx.db.onboardingMensagem.create({ data: { autor: "PANDUNO", texto: "O que está diferente?" } });
  await ctx.db.onboardingConversa.update({ where: { id: ID }, data: { estado: "EM_ANDAMENTO", blocoEmConferencia: null } });
}
