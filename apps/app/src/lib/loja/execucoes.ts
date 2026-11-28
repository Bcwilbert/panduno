import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/tenant/client";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { armazenamento } from "@/lib/storage";
import { limparImagem } from "@/lib/storage/imagem";
import { avaliarItem, pendenciaDeEnvio, validarEntrada, type Avaliacao, type EntradaBruta } from "@/lib/checklists/avaliar";
import { prazoPadraoDeCorrecao, transicionar } from "@/lib/checklists/execucao";
import { formatarDecimal } from "@/lib/checklists/decimal";
import { resumirExecucao, type ItemResumo, type Resumo } from "@/lib/checklists/resumo";
import type { ParecerFoto, RegraItem, Resposta, Veredito } from "@/lib/checklists/tipos";
import { ErroDeNegocio } from "./erros";
import { auditar, exigirSetor, nomesDe, veSetor } from "./escopo";

// Execução do turno (PRD 10 e 11): carregar com veredito calculado, assumir, responder, anexar foto e enviar.
// Toda função confere o vínculo com o setor da execução na hora (A06): o contexto relê o vínculo a cada requisição.

export type FotoView = { id: string; chave: string; mime: string; enviadoPor: string; enviadoEm: Date; parecer: ParecerFoto; substituida: boolean; exemplo: boolean; versaoResposta: number };
export type PedidoFoto = { id: string; instrucao: string; revisorId: string; em: Date; destinatarioId: string | null; atendidoEm: Date | null };
export type ItemView = {
  id: string;
  ordem: number;
  nome: string;
  titulo: string;
  instrucao: string | null;
  tipo: RegraItem["tipo"];
  exigencia: RegraItem["exigencia"];
  critico: boolean;
  obrigatorio: boolean;
  unidade: string | null;
  casas: number;
  minimo: string | null;
  maximo: string | null;
  esperada: boolean | null;
  opcoes: string[];
  opcoesAceitas: string[];
  revisaoHumana: boolean;
  fotoMin: number;
  fotoMax: number;
  fotoInstrucao: string | null;
  aplicavel: boolean;
  motivoInaplicavel: string | null;
  equipmentId: string | null;
  equipamentoNome: string | null;
  versaoResposta: number;
  resposta: Resposta | null;
  observacao: string | null;
  respondidoPor: string | null;
  respondidoEm: Date | null;
  fotos: FotoView[];
  fotosAtivas: FotoView[];
  pedidoAberto: PedidoFoto | null;
  historicoRevisao: { id: string; tipo: string; decisao: Veredito | null; motivo: string | null; instrucao: string | null; revisorId: string; em: Date; evidenceId: string | null; versaoResposta: number }[];
  decisaoHumana: { decisao: Veredito; motivo: string | null; revisorId: string; em: Date; vereditoOriginal: Veredito | null } | null;
  vereditoAuto: Avaliacao;
  avaliacao: Avaliacao;
  acao: { id: string; estado: string } | null;
};

export type ExecucaoView = {
  id: string;
  codigo: string | null;
  nomeModelo: string | null;
  versaoModelo: number | null;
  sectorId: string;
  setor: string;
  estado: Prisma.ExecutionGetPayload<object>["estado"];
  diaOperacional: string;
  fuso: string;
  previstoEm: Date;
  prazoEm: Date;
  abertaEm: Date | null;
  responsavelId: string | null;
  assumidaPor: string | null;
  assumidaEm: Date | null;
  enviadoEm: Date | null;
  enviadoPor: string | null;
  encerradoEm: Date | null;
  atrasadaEm: Date | null;
  canceladaMotivo: string | null;
  versao: number;
  itens: ItemView[];
  resumo: Resumo;
};

const regraDe = (i: Pick<ItemView, "tipo" | "exigencia" | "unidade" | "casas" | "minimo" | "maximo" | "esperada" | "opcoes" | "opcoesAceitas" | "revisaoHumana" | "fotoMin" | "fotoMax">): RegraItem => i;

const dec = (d: Prisma.Decimal | null) => (d === null ? null : d.toString());

type Bruto = Prisma.ExecutionGetPayload<{
  include: { sector: { select: { nome: true } }; itens: { include: { respostas: true; evidencias: true; revisoes: true; acao: { select: { id: true; estado: true } } } } };
}>;

function montar(e: Bruto): ExecucaoView {
  const itens: ItemView[] = [...e.itens]
    .sort((a, b) => a.ordem - b.ordem)
    .map((i) => {
      const atual = i.respostas.find((r) => r.versao === i.versaoResposta) ?? null;
      const resposta: Resposta | null = !atual
        ? null
        : atual.estado === "EM_BRANCO"
          ? { estado: "EM_BRANCO" }
          : { estado: "RESPONDIDA", booleano: atual.booleano, texto: atual.texto, escolha: atual.escolha, numero: dec(atual.numero), inteiro: atual.inteiro };
      const pareceres = i.revisoes.filter((r) => r.tipo === "PARECER_FOTO" && r.versaoResposta === i.versaoResposta).sort((a, b) => a.em.getTime() - b.em.getTime());
      const fotos: FotoView[] = [...i.evidencias]
        .sort((a, b) => a.enviadoEm.getTime() - b.enviadoEm.getTime())
        .map((f) => ({
          id: f.id,
          chave: f.chave,
          mime: f.mime,
          enviadoPor: f.enviadoPor,
          enviadoEm: f.enviadoEm,
          substituida: f.substituidaPorId !== null,
          exemplo: f.exemplo,
          versaoResposta: f.versaoResposta,
          parecer: (pareceres.filter((p) => p.evidenceId === f.id).at(-1)?.decisao as ParecerFoto | undefined) ?? null,
        }));
      const fotosAtivas = fotos.filter((f) => !f.substituida);
      const base: ItemView = {
        id: i.id,
        ordem: i.ordem,
        nome: i.nome,
        titulo: i.titulo,
        instrucao: i.instrucao,
        tipo: i.tipo,
        exigencia: i.exigencia,
        critico: i.exigencia === "CRITICO",
        obrigatorio: i.exigencia !== "OPCIONAL",
        unidade: i.unidade,
        casas: i.casas,
        minimo: dec(i.minimo),
        maximo: dec(i.maximo),
        esperada: i.esperada,
        opcoes: i.opcoes,
        opcoesAceitas: i.opcoesAceitas,
        revisaoHumana: i.revisaoHumana,
        fotoMin: i.fotoMin,
        fotoMax: i.fotoMax,
        fotoInstrucao: i.fotoInstrucao,
        aplicavel: i.aplicavel,
        motivoInaplicavel: i.motivoInaplicavel,
        equipmentId: i.equipmentId,
        equipamentoNome: i.equipamentoNome,
        versaoResposta: i.versaoResposta,
        resposta,
        observacao: atual?.observacao ?? null,
        respondidoPor: atual?.respondidoPor ?? null,
        respondidoEm: atual?.respondidoEm ?? null,
        fotos,
        fotosAtivas,
        pedidoAberto: null,
        historicoRevisao: [...i.revisoes].sort((a, b) => a.em.getTime() - b.em.getTime()).map((r) => ({ id: r.id, tipo: r.tipo, decisao: r.decisao, motivo: r.motivo, instrucao: r.instrucao, revisorId: r.revisorId, em: r.em, evidenceId: r.evidenceId, versaoResposta: r.versaoResposta })),
        decisaoHumana: null,
        vereditoAuto: { veredito: "MISSING", motivo: "SEM_RESPOSTA" },
        avaliacao: { veredito: "MISSING", motivo: "SEM_RESPOSTA" },
        acao: i.acao,
      };
      const pedido = i.revisoes.filter((r) => r.tipo === "PEDIDO_FOTO" && !r.atendidoEm).sort((a, b) => b.em.getTime() - a.em.getTime())[0];
      base.pedidoAberto = pedido ? { id: pedido.id, instrucao: pedido.instrucao ?? "", revisorId: pedido.revisorId, em: pedido.em, destinatarioId: pedido.destinatarioId, atendidoEm: pedido.atendidoEm } : null;
      const decisao = i.revisoes.filter((r) => r.tipo === "DECISAO_ITEM" && r.versaoResposta === i.versaoResposta).sort((a, b) => a.em.getTime() - b.em.getTime()).at(-1);
      base.decisaoHumana = decisao?.decisao ? { decisao: decisao.decisao, motivo: decisao.motivo, revisorId: decisao.revisorId, em: decisao.em, vereditoOriginal: decisao.vereditoOriginal } : null;
      base.vereditoAuto = avaliarItem(regraDe(base), resposta, fotosAtivas.map((f) => ({ parecer: f.parecer })));
      base.avaliacao = base.decisaoHumana ? { veredito: base.decisaoHumana.decisao, motivo: "OK" } : base.vereditoAuto;
      return base;
    });
  const resumo = resumirExecucao(
    itens.map<ItemResumo>((i) => ({
      id: i.id,
      obrigatorio: i.obrigatorio,
      aplicavel: i.aplicavel,
      critico: i.critico,
      veredito: i.avaliacao.veredito,
      encaminhado: !!i.acao,
      correcaoVerificada: i.acao?.estado === "VERIFICADA",
    })),
  );
  return {
    id: e.id,
    codigo: e.codigo,
    nomeModelo: e.nomeModelo,
    versaoModelo: e.versaoModelo,
    sectorId: e.sectorId,
    setor: e.sector.nome,
    estado: e.estado,
    diaOperacional: e.diaOperacional,
    fuso: e.fuso,
    previstoEm: e.previstoEm,
    prazoEm: e.prazoEm,
    abertaEm: e.abertaEm,
    responsavelId: e.responsavelId,
    assumidaPor: e.assumidaPor,
    assumidaEm: e.assumidaEm,
    enviadoEm: e.enviadoEm,
    enviadoPor: e.enviadoPor,
    encerradoEm: e.encerradoEm,
    atrasadaEm: e.atrasadaEm,
    canceladaMotivo: e.canceladaMotivo,
    versao: e.versao,
    itens,
    resumo,
  };
}

const INCLUIR = {
  sector: { select: { nome: true } },
  itens: { include: { respostas: true, evidencias: true, revisoes: true, acao: { select: { id: true, estado: true } } } },
} as const;

// Quem não tem vínculo com o setor recebe null: a tela responde como se a execução não existisse.
export async function carregarExecucao(ctx: ContextoLoja, id: string): Promise<ExecucaoView | null> {
  const e = await ctx.db.execution.findUnique({ where: { id }, include: INCLUIR });
  if (!e || e.estado === "PREVISTA" || !veSetor(ctx.ator, e.sectorId)) return null;
  return montar(e);
}

export async function carregarExecucoes(ctx: ContextoLoja, onde: Prisma.ExecutionWhereInput): Promise<ExecucaoView[]> {
  const setores = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  const es = await ctx.db.execution.findMany({ where: { AND: [onde, setores, { estado: { not: "PREVISTA" } }] }, include: INCLUIR, orderBy: { previstoEm: "asc" } });
  return es.map(montar);
}

async function exigir(ctx: ContextoLoja, id: string) {
  const e = await ctx.db.execution.findUnique({ where: { id } });
  if (!e || e.estado === "PREVISTA") throw new ErroDeNegocio("Essa rotina não existe mais.");
  exigirSetor(ctx, e.sectorId);
  return e;
}

export async function assumirExecucao(ctx: ContextoLoja, id: string) {
  const e = await exigir(ctx, id);
  if (e.responsavelId && e.responsavelId !== ctx.ator.identityId && ctx.ator.papel === "COLABORADOR") throw new ErroDeNegocio("Essa rotina está no nome de outra pessoa. Peça ao gerente para passar para você.");
  const agora = new Date();
  const r = await ctx.db.execution.updateMany({ where: { id, estado: "ABERTA", assumidaPor: null }, data: { estado: "EM_EXECUCAO", assumidaPor: ctx.ator.identityId, assumidaEm: agora, versao: { increment: 1 } } });
  if (r.count === 1) {
    await auditar(ctx, "execucao.assumida", "execucao", id);
    return { assumiu: true };
  }
  const atual = await ctx.db.execution.findUniqueOrThrow({ where: { id } });
  if (atual.assumidaPor === ctx.ator.identityId) return { assumiu: false };
  if (atual.assumidaPor) {
    const nomes = await nomesDe(ctx, [atual.assumidaPor]);
    throw new ErroDeNegocio(`${nomes.get(atual.assumidaPor) ?? "Outra pessoa"} já assumiu esta rotina.`);
  }
  throw new ErroDeNegocio("Essa rotina não pode mais ser assumida.");
}

async function exigirParaResponder(ctx: ContextoLoja, executionId: string, itemId: string) {
  const e = await exigir(ctx, executionId);
  if (e.estado !== "EM_EXECUCAO") throw new ErroDeNegocio(e.estado === "ABERTA" ? "Assuma a rotina para responder." : "Essa rotina já foi enviada.");
  if (e.assumidaPor !== ctx.ator.identityId) throw new ErroDeNegocio("Essa rotina está com outra pessoa.");
  const item = await ctx.db.snapshotItem.findFirst({ where: { id: itemId, executionId } });
  if (!item || !item.aplicavel) throw new ErroDeNegocio("Esse item não faz parte da rotina.");
  return { e, item };
}

export type EntradaResposta = EntradaBruta & { observacao?: string | null };

export class ConflitoDeResposta extends ErroDeNegocio {
  constructor(public readonly versaoAtual: number) {
    super("Essa resposta mudou em outro aparelho. Confira a versão mais recente");
  }
}

// Salva UMA resposta com a versão que a pessoa viu. Versão diferente = conflito (nada é sobrescrito). Repetir o
// mesmo conteúdo depois de uma resposta já gravada (queda de rede) devolve o sucesso sem criar versão nova.
export async function salvarResposta(ctx: ContextoLoja, executionId: string, itemId: string, entrada: EntradaResposta, versaoEsperada: number) {
  const { item } = await exigirParaResponder(ctx, executionId, itemId);
  const regra = regraDe({ ...item, minimo: dec(item.minimo), maximo: dec(item.maximo) });
  const v = validarEntrada(regra, entrada);
  if (!v.ok) throw new ErroDeNegocio(v.erro);
  const resp = v.resposta;
  const obs = entrada.observacao?.trim().slice(0, 500) || null;
  const dados = resp.estado === "EM_BRANCO"
    ? { estado: "EM_BRANCO" as const }
    : { estado: "RESPONDIDA" as const, booleano: resp.booleano ?? null, texto: resp.texto ?? null, escolha: resp.escolha ?? null, numero: resp.numero ? new Prisma.Decimal(resp.numero) : null, inteiro: resp.inteiro ?? null, unidade: item.tipo === "NUMERO" ? item.unidade : null };
  const igual = (a: Prisma.ResponseRevisionGetPayload<object>) =>
    a.estado === dados.estado && a.booleano === (dados.booleano ?? null) && a.texto === (dados.texto ?? null) && a.escolha === (dados.escolha ?? null) && (a.numero?.toString() ?? null) === (dados.numero?.toString() ?? null) && a.inteiro === (dados.inteiro ?? null) && (a.observacao ?? null) === obs;
  return ctx.db.$transaction(async (tx) => {
    const r = await tx.snapshotItem.updateMany({ where: { id: itemId, versaoResposta: versaoEsperada }, data: { versaoResposta: { increment: 1 } } });
    if (r.count === 0) {
      const atual = await tx.snapshotItem.findUniqueOrThrow({ where: { id: itemId }, include: { respostas: { where: { respondidoPor: ctx.ator.identityId }, orderBy: { versao: "desc" }, take: 1 } } });
      const ultima = atual.respostas[0];
      if (ultima && ultima.versao === atual.versaoResposta && igual(ultima)) return { versao: atual.versaoResposta };
      throw new ConflitoDeResposta(atual.versaoResposta);
    }
    const nova = versaoEsperada + 1;
    await tx.responseRevision.create({ data: { snapshotItemId: itemId, versao: nova, ...dados, observacao: obs, respondidoPor: ctx.ator.identityId } });
    return { versao: nova };
  });
}

export const MAX_FOTO_BYTES = 8 * 1024 * 1024;

async function exigirParaFoto(ctx: ContextoLoja, executionId: string, itemId: string) {
  const e = await exigir(ctx, executionId);
  const item = await ctx.db.snapshotItem.findFirst({ where: { id: itemId, executionId }, include: { evidencias: true, revisoes: true } });
  if (!item || !item.aplicavel) throw new ErroDeNegocio("Esse item não faz parte da rotina.");
  const pedido = item.revisoes.filter((r) => r.tipo === "PEDIDO_FOTO" && !r.atendidoEm).sort((a, b) => b.em.getTime() - a.em.getTime())[0] ?? null;
  const emExecucao = e.estado === "EM_EXECUCAO" && e.assumidaPor === ctx.ator.identityId;
  const atendendoPedido = !!pedido && ["ENVIADA", "EM_REVISAO", "ENCERRADA"].includes(e.estado);
  if (!emExecucao && !atendendoPedido) throw new ErroDeNegocio(e.estado === "EM_EXECUCAO" ? "Essa rotina está com outra pessoa." : "Essa rotina não aceita mais fotos.");
  return { e, item, pedido: atendendoPedido ? pedido : null };
}

// Recebe a foto: tipo pelos bytes, EXIF/GPS fora, objeto privado da loja ligado ao item e à versão da resposta.
export async function anexarFoto(ctx: ContextoLoja, executionId: string, itemId: string, bytes: Buffer, exemplo = false) {
  const { item, pedido } = await exigirParaFoto(ctx, executionId, itemId);
  const limpa = limparImagem(bytes);
  const ativas = item.evidencias.filter((f) => f.substituidaPorId === null).length;
  const teto = Math.max(item.fotoMax, item.fotoMin, 1);
  if (!pedido && ativas >= teto) throw new ErroDeNegocio(`Este item aceita no máximo ${teto} ${teto === 1 ? "foto" : "fotos"}. Apague uma para enviar outra.`);
  const hash = createHash("sha256").update(limpa.dados).digest("hex");
  if (item.evidencias.some((f) => f.hashSha256 === hash && f.substituidaPorId === null)) throw new ErroDeNegocio("Essa foto já foi enviada neste item.");
  // Item só de foto precisa de uma resposta para a foto se ligar a uma versão.
  let versao = item.versaoResposta;
  if (versao === 0 && item.tipo === "FOTO") {
    const r = await ctx.db.snapshotItem.updateMany({ where: { id: itemId, versaoResposta: 0 }, data: { versaoResposta: 1 } });
    if (r.count === 1) await ctx.db.responseRevision.create({ data: { snapshotItemId: itemId, versao: 1, estado: "RESPONDIDA", respondidoPor: ctx.ator.identityId } });
    versao = 1;
  }
  const id = randomUUID().replaceAll("-", "").slice(0, 25);
  const chave = `evidencias/${executionId}/${itemId}/${id}.${limpa.extensao}`;
  await armazenamento().gravar(ctx.tenantId, chave, limpa.dados, limpa.mime);
  try {
    await ctx.db.$transaction(async (tx) => {
      const f = await tx.evidence.create({ data: { id, snapshotItemId: itemId, versaoResposta: versao, chave, mime: limpa.mime, tamanho: limpa.dados.length, hashSha256: hash, enviadoPor: ctx.ator.identityId, exemplo } });
      if (pedido) {
        // A foto antiga fica guardada, mas deixa de valer no veredito.
        await tx.evidence.updateMany({ where: { snapshotItemId: itemId, id: { not: f.id }, substituidaPorId: null }, data: { substituidaPorId: f.id } });
        await tx.review.update({ where: { id: pedido.id }, data: { atendidoEm: new Date() } });
      }
    });
  } catch (e) {
    await armazenamento().apagar(ctx.tenantId, chave).catch(() => {});
    throw e;
  }
  return { id, chave };
}

// Antes do envio a pessoa pode apagar uma foto errada. Depois de enviada, nada é apagado.
export async function removerFoto(ctx: ContextoLoja, executionId: string, itemId: string, fotoId: string) {
  const e = await exigir(ctx, executionId);
  if (e.estado !== "EM_EXECUCAO" || e.assumidaPor !== ctx.ator.identityId) throw new ErroDeNegocio("Depois de enviada, a foto fica guardada.");
  const f = await ctx.db.evidence.findFirst({ where: { id: fotoId, snapshotItemId: itemId, snapshotItem: { executionId } } });
  if (!f) return;
  await ctx.db.evidence.delete({ where: { id: f.id } });
  await armazenamento().apagar(ctx.tenantId, f.chave).catch(() => {});
}

export type ResultadoEnvio = { repetido: boolean; execucaoId: string; enviadoEm: Date; acoesAbertas: { id: string; titulo: string; prazoEm: Date }[]; encerrada: boolean };

const textoValor = (i: ItemView) => {
  const r = i.resposta;
  if (!r || r.estado !== "RESPONDIDA") return "";
  if (r.numero) return `${formatarDecimal(r.numero)}${i.unidade ? ` ${i.unidade}` : ""}`;
  if (r.inteiro !== null && r.inteiro !== undefined) return String(r.inteiro);
  return "";
};

// Envia (PRD 10): valida obrigatórios e fotos, grava UM envio com o instante do servidor, decide se vai à revisão e
// abre o plano de ação das falhas críticas. Toque duplo ou reenvio com a mesma chave devolve o mesmo envio.
export async function enviarExecucao(ctx: ContextoLoja, executionId: string, chave: string): Promise<ResultadoEnvio> {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(chave)) throw new ErroDeNegocio("Pedido de envio inválido. Atualize a tela e tente de novo.");
  const e = await exigir(ctx, executionId);
  const jaEnviada = async (): Promise<ResultadoEnvio> => {
    const x = await ctx.db.execution.findUniqueOrThrow({ where: { id: executionId }, include: { itens: { include: { acao: true } } } });
    const acoes = x.itens.filter((i) => i.acao).map((i) => ({ id: i.acao!.id, titulo: i.acao!.titulo, prazoEm: i.acao!.prazoEm }));
    return { repetido: true, execucaoId: x.id, enviadoEm: x.enviadoEm!, acoesAbertas: acoes, encerrada: x.estado === "ENCERRADA" };
  };
  if (e.estado !== "EM_EXECUCAO") {
    if (e.envioChave === chave || (e.enviadoPor === ctx.ator.identityId && e.enviadoEm)) return jaEnviada();
    throw new ErroDeNegocio(e.enviadoEm ? "Essa rotina já foi enviada." : "Essa rotina não está em execução.");
  }
  if (e.assumidaPor !== ctx.ator.identityId) throw new ErroDeNegocio("Essa rotina está com outra pessoa.");
  const view = (await carregarExecucao(ctx, executionId))!;
  const faltas = view.itens.filter((i) => i.aplicavel).flatMap((i) => {
    const p = pendenciaDeEnvio(regraDe(i), i.resposta, i.fotosAtivas.length);
    return p ? [`${i.nome}: ${p}`] : [];
  });
  if (faltas.length > 0) throw new ErroDeNegocio(`Ainda falta para enviar. ${faltas.slice(0, 3).join(" ")}${faltas.length > 3 ? ` E mais ${faltas.length - 3}.` : ""}`);

  const agora = new Date();
  const precisaRevisar = view.itens.some((i) => i.aplicavel && (i.fotosAtivas.length > 0 || (i.obrigatorio && i.avaliacao.veredito !== "PASSED")));
  const novoEstado = transicionar("EM_EXECUCAO", "enviar");
  const r = await ctx.db.execution.updateMany({
    where: { id: executionId, estado: "EM_EXECUCAO", assumidaPor: ctx.ator.identityId, versao: e.versao },
    data: { estado: novoEstado, enviadoEm: agora, enviadoPor: ctx.ator.identityId, envioChave: chave, versao: { increment: 1 } },
  });
  if (r.count === 0) return jaEnviada();
  const prazo = prazoPadraoDeCorrecao(agora);
  const abertas: ResultadoEnvio["acoesAbertas"] = [];
  for (const i of view.itens.filter((x) => x.aplicavel && x.critico && x.avaliacao.veredito === "FAILED")) {
    const nome = i.equipamentoNome ?? i.nome;
    const titulo = i.avaliacao.motivo === "ACIMA_DO_LIMITE" ? `${nome} acima do limite` : i.avaliacao.motivo === "ABAIXO_DO_LIMITE" ? `${nome} abaixo do limite` : `${i.nome}: falha crítica`;
    const valor = textoValor(i);
    const problema = `Falha crítica na ${view.nomeModelo}: ${nome}${valor ? ` a ${valor}` : ""}.`;
    await ctx.db.action.createMany({
      data: [{ executionId, snapshotItemId: i.id, titulo, problema, automatica: true, responsavelId: ctx.ator.identityId, prazoEm: prazo, abertaPor: null }],
      skipDuplicates: true,
    });
    const a = await ctx.db.action.findUniqueOrThrow({ where: { snapshotItemId: i.id } });
    await ctx.db.actionEvent.createMany({ data: [{ actionId: a.id, tipo: "ABERTA", atorId: null, texto: problema, para: "ABERTA", versao: 1, chave: "abertura", em: agora }], skipDuplicates: true });
    abertas.push({ id: a.id, titulo: a.titulo, prazoEm: a.prazoEm });
  }
  const depois = await carregarExecucao(ctx, executionId);
  const encerra = !precisaRevisar;
  await ctx.db.execution.update({
    where: { id: executionId },
    data: encerra ? { estado: transicionar("ENVIADA", "encerrar"), encerradoEm: agora, resumo: depois!.resumo as never } : { estado: transicionar("ENVIADA", "encaminhar_revisao"), resumo: depois!.resumo as never },
  });
  await auditar(ctx, "execucao.enviada", "execucao", executionId, { acoes: abertas.length });
  return { repetido: false, execucaoId: executionId, enviadoEm: agora, acoesAbertas: abertas, encerrada: encerra };
}

export async function cancelarExecucao(ctx: ContextoLoja, id: string, motivo: string) {
  const e = await exigir(ctx, id);
  if (!pode(ctx.ator, "turno.supervisionar") || !(ctx.ator.papel === "TITULAR" || ctx.ator.setorIds.includes(e.sectorId))) throw new AcessoNegado();
  const m = motivo.trim();
  if (m.length < 5) throw new ErroDeNegocio("Conte o motivo para dispensar a rotina.");
  const novo = transicionar(e.estado, "cancelar");
  const r = await ctx.db.execution.updateMany({ where: { id, estado: e.estado }, data: { estado: novo, canceladaEm: new Date(), canceladaPor: ctx.ator.identityId, canceladaMotivo: m.slice(0, 300), versao: { increment: 1 } } });
  if (r.count === 0) throw new ErroDeNegocio("A rotina mudou. Atualize a tela.");
  await auditar(ctx, "execucao.cancelada", "execucao", id, { motivo: m });
}

// A06: depois de mudar alguém de setor, o gerente passa a rotina para outra pessoa do setor. As respostas já salvas
// continuam com a autoria de quem respondeu.
export async function reatribuirExecucao(ctx: ContextoLoja, id: string, novoResponsavelId: string) {
  const e = await exigir(ctx, id);
  if (!pode(ctx.ator, "turno.supervisionar") || !(ctx.ator.papel === "TITULAR" || ctx.ator.setorIds.includes(e.sectorId))) throw new AcessoNegado();
  if (!["ABERTA", "EM_EXECUCAO"].includes(e.estado)) throw new ErroDeNegocio("Só dá para passar uma rotina que ainda não foi enviada.");
  const membro = await ctx.db.sectorMember.findFirst({ where: { sectorId: e.sectorId, identityId: novoResponsavelId } });
  if (!membro) throw new ErroDeNegocio("Essa pessoa não faz parte do setor.");
  await ctx.db.execution.update({ where: { id }, data: { responsavelId: novoResponsavelId, assumidaPor: e.estado === "EM_EXECUCAO" ? novoResponsavelId : null, estado: e.estado, versao: { increment: 1 } } });
  await auditar(ctx, "execucao.reatribuida", "execucao", id, { para: novoResponsavelId, de: e.assumidaPor ?? e.responsavelId });
}
