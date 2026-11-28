import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { armazenamento } from "@/lib/storage";
import { limparImagem } from "@/lib/storage/imagem";
import { faltaOutroRevisor, podeConferir, transicionarAcao, validarEnvioDeCorrecao } from "@/lib/checklists/acao";
import { ErroDeNegocio } from "./erros";
import { auditar, exigirSetor, nomesDe, veSetor } from "./escopo";
import { carregarExecucao } from "./execucoes";

// Plano de ação (PRD 12). Uma ação por (execução, item). Toda mudança confere a versão que a pessoa viu, e a
// conferência exige uma PESSOA diferente de quem corrigiu e do responsável atual.

export type EventoHistorico = { em: Date; titulo: string; detalhe: string; autorId: string | null };

export type AcaoView = {
  id: string;
  titulo: string;
  problema: string;
  causa: string | null;
  automatica: boolean;
  estado: "ABERTA" | "EM_ANDAMENTO" | "AGUARDANDO_CONFERENCIA" | "VERIFICADA";
  critica: boolean;
  responsavelId: string;
  responsavelNome: string;
  abertaPor: string | null;
  abertaPorNome: string;
  prazoEm: Date;
  criadaEm: Date;
  execucaoId: string;
  codigo: string | null;
  nomeModelo: string;
  setorId: string;
  setor: string;
  itemId: string;
  itemNome: string;
  corretorId: string | null;
  corretorNome: string | null;
  intervencao: string | null;
  verificadaPor: string | null;
  verificadaEm: Date | null;
  versao: number;
  provas: { id: string; chave: string; enviadoPor: string; enviadoEm: Date; usada: boolean; exemplo: boolean }[];
  historico: EventoHistorico[];
  fotosDoItem: { id: string; chave: string; enviadoEm: Date; exemplo: boolean }[];
  falhaOutroRevisor: boolean;
  quemConfere: string;
};

type Bruta = Awaited<ReturnType<typeof buscar>>[number];

const INCLUIR = {
  execution: { select: { id: true, codigo: true, nomeModelo: true, sectorId: true, sector: { select: { nome: true } } } },
  snapshotItem: { include: { evidencias: true, revisoes: true } },
  provas: true,
  eventos: true,
} as const;

async function buscar(ctx: ContextoLoja, onde: { id?: string }) {
  return ctx.db.action.findMany({ where: { ...onde, ...(ctx.ator.papel === "TITULAR" ? {} : { execution: { sectorId: { in: ctx.ator.setorIds } } }) }, include: INCLUIR, orderBy: { createdAt: "asc" } });
}

async function revisoresDoSetor(ctx: ContextoLoja, setorId: string): Promise<string[]> {
  const vs = await prisma.tenantMembership.findMany({ where: { tenantId: ctx.tenantId, estado: "ATIVO", revisor: true }, select: { identityId: true, papel: true } });
  const doSetor = await ctx.db.sectorMember.findMany({ where: { sectorId: setorId, identityId: { in: vs.map((v) => v.identityId) } }, select: { identityId: true } });
  const ids = new Set(doSetor.map((m) => m.identityId));
  return vs.filter((v) => v.papel === "TITULAR" || ids.has(v.identityId)).map((v) => v.identityId);
}

async function montar(ctx: ContextoLoja, lista: Bruta[]): Promise<AcaoView[]> {
  const nomes = await nomesDe(ctx, lista.flatMap((a) => [a.responsavelId, a.abertaPor, a.corretorId, a.verificadaPor, ...a.eventos.map((e) => e.atorId), ...a.snapshotItem.evidencias.map((f) => f.enviadoPor), ...a.snapshotItem.revisoes.map((r) => r.revisorId), ...a.provas.map((p) => p.enviadoPor)]));
  const n = (id: string | null) => (id ? (nomes.get(id) ?? "Pessoa que saiu da loja") : "Panduno");
  const saida: AcaoView[] = [];
  for (const a of lista) {
    const fotos = [...a.snapshotItem.evidencias].sort((x, y) => x.enviadoEm.getTime() - y.enviadoEm.getTime());
    const ordem = new Map(fotos.map((f, i) => [f.id, i + 1]));
    const hist: EventoHistorico[] = [];
    for (const e of a.eventos) {
      const ator = n(e.atorId);
      const t: Record<string, [string, string]> = {
        ABERTA: [a.automatica ? "Plano aberto sozinho" : "Plano aberto", a.problema],
        INICIADA: ["Plano iniciado", `${ator} começou a corrigir.`],
        REATRIBUIDA: ["Responsável trocado", `${ator}: ${e.texto ?? ""}`],
        PROVA_ENVIADA: ["Prova enviada", `${ator}: "${e.texto ?? ""}"`],
        DEVOLVIDA: ["Prova devolvida", `${ator} devolveu: "${e.texto ?? ""}"`],
        VERIFICADA: ["Correção verificada", `${ator} conferiu a prova${e.texto ? `: "${e.texto}"` : "."}`],
      };
      hist.push({ em: e.em, titulo: t[e.tipo][0], detalhe: t[e.tipo][1], autorId: e.atorId });
    }
    for (const f of fotos.filter((x) => x.enviadoEm >= a.createdAt)) {
      const anterior = fotos.filter((x) => x.substituidaPorId === f.id).map((x) => ordem.get(x.id));
      hist.push({ em: f.enviadoEm, titulo: `Foto ${ordem.get(f.id)} enviada`, detalhe: `${n(f.enviadoPor)}.${anterior.length ? ` A foto ${anterior.join(", ")} continua guardada.` : ""}`, autorId: f.enviadoPor });
    }
    for (const r of a.snapshotItem.revisoes.filter((x) => x.em >= a.createdAt)) {
      const quem = n(r.revisorId);
      const foto = r.evidenceId ? ordem.get(r.evidenceId) : null;
      if (r.tipo === "PARECER_FOTO") {
        const rot = r.decisao === "PASSED" ? "aprovada" : r.decisao === "FAILED" ? "reprovada" : "marcada como inconclusiva";
        hist.push({ em: r.em, titulo: `Foto ${foto} ${rot}`, detalhe: r.decisao === "PASSED" ? `${quem} confirmou a foto.` : `${quem}${r.motivo ? `: "${r.motivo}"` : ""}`, autorId: r.revisorId });
      } else if (r.tipo === "PEDIDO_FOTO") hist.push({ em: new Date(r.em.getTime() + 1), titulo: "Nova foto pedida", detalhe: `${quem} pediu nova foto: "${r.instrucao ?? ""}"`, autorId: r.revisorId });
      else hist.push({ em: r.em, titulo: "Resultado do item decidido", detalhe: `${quem}: "${r.motivo ?? ""}"`, autorId: r.revisorId });
    }
    hist.sort((x, y) => x.em.getTime() - y.em.getTime());
    const revisores = await revisoresDoSetor(ctx, a.execution.sectorId);
    const pessoas = { responsavelId: a.responsavelId, corretorId: a.corretorId };
    const outros = revisores.filter((id) => id !== a.responsavelId && id !== a.corretorId);
    saida.push({
      id: a.id, titulo: a.titulo, problema: a.problema, causa: a.causa, automatica: a.automatica, estado: a.estado,
      critica: a.snapshotItem.exigencia === "CRITICO",
      responsavelId: a.responsavelId, responsavelNome: n(a.responsavelId), abertaPor: a.abertaPor, abertaPorNome: a.abertaPor ? n(a.abertaPor) : "Panduno",
      prazoEm: a.prazoEm, criadaEm: a.createdAt, execucaoId: a.executionId, codigo: a.execution.codigo, nomeModelo: a.execution.nomeModelo ?? "Checklist",
      setorId: a.execution.sectorId, setor: a.execution.sector.nome, itemId: a.snapshotItemId, itemNome: a.snapshotItem.equipamentoNome ?? a.snapshotItem.nome,
      corretorId: a.corretorId, corretorNome: a.corretorId ? n(a.corretorId) : null, intervencao: a.intervencao, verificadaPor: a.verificadaPor, verificadaEm: a.verificadaEm, versao: a.versao,
      provas: a.provas.map((p) => ({ id: p.id, chave: p.chave, enviadoPor: p.enviadoPor, enviadoEm: p.enviadoEm, usada: p.usadaEm !== null, exemplo: p.exemplo })).sort((x, y) => x.enviadoEm.getTime() - y.enviadoEm.getTime()),
      historico: hist,
      fotosDoItem: fotos.map((f) => ({ id: f.id, chave: f.chave, enviadoEm: f.enviadoEm, exemplo: f.exemplo })),
      falhaOutroRevisor: a.estado === "AGUARDANDO_CONFERENCIA" && faltaOutroRevisor(revisores, pessoas),
      quemConfere: outros.length ? outros.map((id) => n(id)).slice(0, 2).join(" ou ") : "Falta outro revisor",
    });
  }
  return saida;
}

export async function listarAcoes(ctx: ContextoLoja): Promise<AcaoView[]> {
  if (!pode(ctx.ator, "planos.ver")) throw new AcessoNegado();
  return montar(ctx, await buscar(ctx, {}));
}

export async function carregarAcao(ctx: ContextoLoja, id: string): Promise<AcaoView | null> {
  if (!pode(ctx.ator, "planos.ver")) throw new AcessoNegado();
  return (await montar(ctx, await buscar(ctx, { id })))[0] ?? null;
}

async function exigirAcao(ctx: ContextoLoja, id: string) {
  const a = await ctx.db.action.findUnique({ where: { id }, include: { execution: { select: { sectorId: true } }, provas: true, snapshotItem: { include: { evidencias: true } } } });
  if (!a) throw new ErroDeNegocio("Esse plano não existe mais.");
  exigirSetor(ctx, a.execution.sectorId);
  return a;
}

const prazoValido = (d: Date) => Number.isFinite(d.getTime());

// Abrir duas vezes devolve o mesmo plano (A10): o responsável e o prazo do primeiro não mudam.
export async function abrirAcao(ctx: ContextoLoja, e: { execucaoId: string; itemId: string; responsavelId: string; prazoEm: Date; problema: string; causa?: string }) {
  const ex = await ctx.db.execution.findUnique({ where: { id: e.execucaoId } });
  if (!ex || ex.estado === "PREVISTA") throw new ErroDeNegocio("Escolha uma rotina que já foi enviada.");
  if (!pode(ctx.ator, "planos.abrir", { setorId: ex.sectorId })) throw new AcessoNegado();
  const item = await ctx.db.snapshotItem.findFirst({ where: { id: e.itemId, executionId: e.execucaoId } });
  if (!item) throw new ErroDeNegocio("Esse item não faz parte da rotina.");
  const existente = await ctx.db.action.findUnique({ where: { snapshotItemId: item.id } });
  if (existente) return { id: existente.id, jaExistia: true };
  const problema = e.problema.trim();
  if (problema.length < 5) throw new ErroDeNegocio("Descreva o problema em poucas palavras.");
  if (!prazoValido(e.prazoEm) || e.prazoEm.getTime() <= Date.now()) throw new ErroDeNegocio("Escolha um prazo que ainda não passou.");
  const membro = await ctx.db.sectorMember.findFirst({ where: { sectorId: ex.sectorId, identityId: e.responsavelId } });
  if (!membro) throw new ErroDeNegocio("O responsável precisa ser alguém do setor.");
  await ctx.db.action.createMany({
    data: [{ executionId: ex.id, snapshotItemId: item.id, titulo: `${item.equipamentoNome ?? item.nome}: ${problema.slice(0, 60)}`, problema, causa: e.causa?.trim() || null, responsavelId: e.responsavelId, prazoEm: e.prazoEm, abertaPor: ctx.ator.identityId }],
    skipDuplicates: true,
  });
  const a = await ctx.db.action.findUniqueOrThrow({ where: { snapshotItemId: item.id } });
  await ctx.db.actionEvent.createMany({ data: [{ actionId: a.id, tipo: "ABERTA", atorId: a.abertaPor, texto: problema, para: "ABERTA", versao: 1, chave: "abertura" }], skipDuplicates: true });
  await auditar(ctx, "acao.aberta", "acao", a.id);
  return { id: a.id, jaExistia: a.abertaPor !== ctx.ator.identityId || a.createdAt.getTime() < Date.now() - 2000 };
}

async function mover(ctx: ContextoLoja, id: string, versao: number, evento: Parameters<typeof transicionarAcao>[1], dados: Record<string, unknown>, tipo: "INICIADA" | "PROVA_ENVIADA" | "DEVOLVIDA" | "VERIFICADA", texto: string | null, chave?: string) {
  const a = await exigirAcao(ctx, id);
  const para = transicionarAcao(a.estado, evento);
  const r = await ctx.db.action.updateMany({ where: { id, versao, estado: a.estado }, data: { estado: para, versao: { increment: 1 }, ...dados } });
  if (r.count === 0) throw new ErroDeNegocio("Esse plano mudou enquanto você olhava. Atualize a tela e confira a versão mais recente.");
  await ctx.db.actionEvent.create({ data: { actionId: id, tipo, atorId: ctx.ator.identityId, texto, de: a.estado, para, versao: versao + 1, chave } });
  await auditar(ctx, `acao.${tipo.toLowerCase()}`, "acao", id);
  return a;
}

export async function iniciarAcao(ctx: ContextoLoja, id: string, versao: number) {
  const a = await exigirAcao(ctx, id);
  if (a.responsavelId !== ctx.ator.identityId) throw new ErroDeNegocio("Só o responsável pelo plano pode iniciá-lo.");
  await mover(ctx, id, versao, "iniciar", {}, "INICIADA", null);
}

export async function anexarProva(ctx: ContextoLoja, acaoId: string, bytes: Buffer, exemplo = false) {
  const a = await exigirAcao(ctx, acaoId);
  if (a.responsavelId !== ctx.ator.identityId) throw new ErroDeNegocio("Só o responsável pelo plano envia a prova.");
  if (a.estado !== "ABERTA" && a.estado !== "EM_ANDAMENTO") throw new ErroDeNegocio("Esse plano não está esperando prova.");
  const limpa = limparImagem(bytes);
  const hash = createHash("sha256").update(limpa.dados).digest("hex");
  // Nada que já exista na rotina serve de prova nova: nem a foto do item, nem a de outro item, nem prova anterior.
  const daRotina = await ctx.db.evidence.findMany({ where: { snapshotItem: { executionId: a.executionId } }, select: { hashSha256: true } });
  const antigos = [...daRotina.map((f) => f.hashSha256), ...a.provas.map((p) => p.hashSha256)];
  if (antigos.includes(hash)) throw new ErroDeNegocio("Essa foto já foi usada antes. Tire uma foto nova do equipamento.");
  const id = randomUUID().replaceAll("-", "").slice(0, 25);
  const chave = `acoes/${acaoId}/${id}.${limpa.extensao}`;
  await armazenamento().gravar(ctx.tenantId, chave, limpa.dados, limpa.mime);
  try {
    await ctx.db.actionEvidence.create({ data: { id, actionId: acaoId, chave, mime: limpa.mime, tamanho: limpa.dados.length, hashSha256: hash, enviadoPor: ctx.ator.identityId, exemplo } });
  } catch (e) {
    await armazenamento().apagar(ctx.tenantId, chave).catch(() => {});
    throw e;
  }
  return { id, chave };
}

// Prova nova: texto, foto enviada depois da abertura e conteúdo diferente de tudo o que já existe no item.
// A mesma chave repetida (reenvio técnico) devolve o resultado anterior.
export async function enviarCorrecao(ctx: ContextoLoja, id: string, e: { intervencao: string; provaId: string; chave: string; versao: number }) {
  const a = await exigirAcao(ctx, id);
  if (a.responsavelId !== ctx.ator.identityId) throw new ErroDeNegocio("Só o responsável pelo plano envia a correção.");
  const repetido = await ctx.db.actionEvent.findUnique({ where: { actionId_chave: { actionId: id, chave: `envio:${e.chave}` } } });
  if (repetido) return { repetido: true };
  const prova = a.provas.find((p) => p.id === e.provaId && p.enviadoPor === ctx.ator.identityId && !p.usadaEm);
  if (!prova) throw new ErroDeNegocio("Envie uma foto nova do equipamento antes de mandar a prova.");
  const v = validarEnvioDeCorrecao({
    intervencao: e.intervencao,
    hashNovo: prova.hashSha256,
    hashesAnteriores: [...(await ctx.db.evidence.findMany({ where: { snapshotItem: { executionId: a.executionId } }, select: { hashSha256: true } })).map((f) => f.hashSha256), ...a.provas.filter((p) => p.id !== prova.id && p.usadaEm).map((p) => p.hashSha256)],
    enviadaDepoisDeAbrir: prova.enviadoEm.getTime() >= a.createdAt.getTime(),
  });
  if (!v.ok) throw new ErroDeNegocio(v.motivo);
  await ctx.db.$transaction(async (tx) => {
    await tx.actionEvidence.update({ where: { id: prova.id }, data: { usadaEm: new Date() } });
  });
  await mover(ctx, id, e.versao, "enviar_correcao", { corretorId: ctx.ator.identityId, intervencao: e.intervencao.trim().slice(0, 500) }, "PROVA_ENVIADA", e.intervencao.trim().slice(0, 500), `envio:${e.chave}`);
  return { repetido: false };
}

async function conferir(ctx: ContextoLoja, id: string) {
  const a = await exigirAcao(ctx, id);
  if (!pode(ctx.ator, "revisao.conferir", { setorId: a.execution.sectorId })) throw new AcessoNegado();
  const c = podeConferir({ responsavelId: a.responsavelId, corretorId: a.corretorId }, { identityId: ctx.ator.identityId, revisor: ctx.ator.revisor });
  if (!c.ok) throw new ErroDeNegocio(c.motivo);
  return a;
}

export async function devolverAcao(ctx: ContextoLoja, id: string, motivo: string, versao: number) {
  await conferir(ctx, id);
  const m = motivo.trim();
  if (m.length < 5) throw new ErroDeNegocio("Conte o motivo e o que falta, para a pessoa saber o que refazer.");
  await mover(ctx, id, versao, "devolver", {}, "DEVOLVIDA", m.slice(0, 500));
}

export async function verificarAcao(ctx: ContextoLoja, id: string, versao: number, nota = "") {
  await conferir(ctx, id);
  await mover(ctx, id, versao, "verificar", { verificadaPor: ctx.ator.identityId, verificadaEm: new Date() }, "VERIFICADA", nota.trim().slice(0, 300) || null);
  // A correção verificada atualiza a pendência crítica e pode completar o fechamento documental da revisão.
  const a = await ctx.db.action.findUniqueOrThrow({ where: { id } });
  const { tentarEncerrarRevisao } = await import("./revisao");
  await tentarEncerrarRevisao(ctx, a.executionId);
}

export async function reatribuirAcao(ctx: ContextoLoja, id: string, novoResponsavelId: string, motivo: string) {
  const a = await exigirAcao(ctx, id);
  if (!pode(ctx.ator, "planos.abrir", { setorId: a.execution.sectorId })) throw new AcessoNegado();
  if (a.estado === "VERIFICADA") throw new ErroDeNegocio("Esse plano já foi verificado.");
  if (motivo.trim().length < 5) throw new ErroDeNegocio("Conte o motivo da troca de responsável.");
  const membro = await ctx.db.sectorMember.findFirst({ where: { sectorId: a.execution.sectorId, identityId: novoResponsavelId } });
  if (!membro) throw new ErroDeNegocio("O responsável precisa ser alguém do setor.");
  const r = await ctx.db.action.updateMany({ where: { id, versao: a.versao }, data: { responsavelId: novoResponsavelId, versao: { increment: 1 } } });
  if (r.count === 0) throw new ErroDeNegocio("Esse plano mudou enquanto você olhava. Atualize a tela.");
  await ctx.db.actionEvent.create({ data: { actionId: id, tipo: "REATRIBUIDA", atorId: ctx.ator.identityId, texto: motivo.trim().slice(0, 300), de: a.estado, para: a.estado, versao: a.versao + 1 } });
}

// Itens que ainda não têm plano, das rotinas enviadas nos últimos 14 dias, para o "Abrir um plano de ação".
export async function itensParaAbrirPlano(ctx: ContextoLoja) {
  const desde = new Date(Date.now() - 14 * 86_400_000);
  const es = await ctx.db.execution.findMany({
    where: { enviadoEm: { gte: desde }, ...(ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } }) },
    include: { itens: { where: { aplicavel: true, acao: null }, orderBy: { ordem: "asc" } }, sector: { select: { nome: true } } },
    orderBy: { enviadoEm: "desc" },
  });
  return es.filter((e) => pode(ctx.ator, "planos.abrir", { setorId: e.sectorId })).map((e) => ({ id: e.id, rotulo: `${e.nomeModelo} · ${e.sector.nome}`, setorId: e.sectorId, itens: e.itens.map((i) => ({ id: i.id, nome: i.equipamentoNome ?? i.nome })) })).filter((e) => e.itens.length > 0);
}

export async function pessoasDoSetor(ctx: ContextoLoja, setorId: string) {
  if (!veSetor(ctx.ator, setorId)) throw new AcessoNegado();
  const m = await ctx.db.sectorMember.findMany({ where: { sectorId: setorId } });
  const nomes = await nomesDe(ctx, m.map((x) => x.identityId));
  return m.filter((x) => nomes.has(x.identityId)).map((x) => ({ id: x.identityId, nome: nomes.get(x.identityId)! })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export { carregarExecucao };
