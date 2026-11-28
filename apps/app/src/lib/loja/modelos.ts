import { Prisma } from "@/generated/tenant/client";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { normalizarDecimal } from "@/lib/checklists/decimal";
import { validarModelo, type ItemEditavel, type ModeloEditavel } from "@/lib/checklists/modelo";
import { CATEGORIAS_EQUIPAMENTO } from "./equipamentos";
import { ErroDeNegocio, ErrosDeValidacao } from "./erros";
import { auditar, limparTexto } from "./escopo";

// Modelos de checklist (PRD 09). Versão publicada é imutável: editar um modelo publicado abre um rascunho (cópia da
// última versão) e publicar o rascunho gera a versão seguinte. Rascunho não gera tarefa: a agenda só lê versões publicadas.

type ItemBanco = Prisma.TemplateItemGetPayload<object>;

const dec = (d: Prisma.Decimal | null) => (d === null ? "" : d.toString().replace(".", ","));

export function itemParaEditavel(i: ItemBanco): ItemEditavel {
  return {
    nome: i.nome,
    titulo: i.titulo,
    tipo: i.tipo,
    exigencia: i.exigencia,
    unidade: i.unidade ?? "",
    casas: String(i.casas),
    minimo: dec(i.minimo),
    maximo: dec(i.maximo),
    esperada: i.esperada,
    opcoes: i.opcoes,
    opcoesAceitas: i.opcoesAceitas,
    revisaoHumana: i.revisaoHumana,
    fotoMin: String(i.fotoMin),
    fotoMax: String(i.fotoMax),
    fotoInstrucao: i.fotoInstrucao ?? "",
    aplicabilidade: i.aplicabilidade,
    categoriaEquip: i.categoriaEquip ?? "",
  };
}

const decimalOuNulo = (t: string) => {
  const n = t.trim() ? normalizarDecimal(t) : null;
  return n === null ? null : new Prisma.Decimal(n);
};
const inteiroOuZero = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : 0);

function itemParaBanco(i: ItemEditavel, ordem: number, versionId: string): Prisma.TemplateItemUncheckedCreateInput {
  const numerico = i.tipo === "NUMERO" || i.tipo === "CONTAGEM";
  const opcoes = i.tipo === "ESCOLHA" ? i.opcoes.map((o) => o.trim()).filter(Boolean) : [];
  return {
    versionId,
    ordem,
    nome: limparTexto(i.nome, 80),
    titulo: limparTexto(i.titulo, 200),
    tipo: i.tipo,
    exigencia: i.exigencia,
    unidade: i.tipo === "NUMERO" ? limparTexto(i.unidade, 12) || null : null,
    casas: i.tipo === "NUMERO" ? Math.min(6, inteiroOuZero(i.casas)) : 0,
    minimo: numerico ? decimalOuNulo(i.minimo) : null,
    maximo: numerico ? decimalOuNulo(i.maximo) : null,
    esperada: i.tipo === "SIM_NAO" ? (i.esperada ?? true) : null,
    opcoes,
    opcoesAceitas: i.tipo === "ESCOLHA" ? i.opcoesAceitas.filter((o) => opcoes.includes(o)) : [],
    revisaoHumana: i.tipo === "TEXTO" || numerico ? i.revisaoHumana : false,
    fotoMin: i.tipo === "FOTO" ? Math.max(1, inteiroOuZero(i.fotoMin)) : inteiroOuZero(i.fotoMin),
    fotoMax: Math.min(10, inteiroOuZero(i.fotoMax)),
    fotoInstrucao: limparTexto(i.fotoInstrucao, 120) || null,
    aplicabilidade: i.aplicabilidade,
    categoriaEquip: i.aplicabilidade === "EQUIPAMENTO" ? limparTexto(i.categoriaEquip, 40) || null : null,
    excluiEquipamento: [],
  };
}

const assinaturaDoModelo = (m: { nome: string; objetivo: string; itens: ItemEditavel[] }) =>
  JSON.stringify([limparTexto(m.nome, 80), limparTexto(m.objetivo, 300), m.itens.map((i, n) => itemParaBanco(i, n + 1, ""))]);

async function categoriasConhecidas(ctx: ContextoLoja): Promise<string[]> {
  const usadas = await ctx.db.equipment.findMany({ where: { ativo: true }, distinct: ["categoria"], select: { categoria: true } });
  return [...new Set([...CATEGORIAS_EQUIPAMENTO, ...usadas.map((u) => u.categoria)])];
}

// Carrega o modelo exigindo escopo: titular vê todos, gerente só os setores dele; qualquer outro, nada.
async function carregar(ctx: ContextoLoja, id: string) {
  if (!pode(ctx.ator, "modelos.ver")) throw new AcessoNegado();
  const t = await ctx.db.checklistTemplate.findUnique({
    where: { id },
    include: { sector: { select: { id: true, nome: true } }, versoes: { orderBy: { numero: "desc" }, include: { itens: { orderBy: { ordem: "asc" } } } } },
  });
  if (!t) return null;
  if (ctx.ator.papel !== "TITULAR" && !ctx.ator.setorIds.includes(t.sectorId)) return null;
  return t;
}

function exigirGestao(ctx: ContextoLoja, setorId: string) {
  if (!pode(ctx.ator, "checklist.publicar", { setorId })) throw new AcessoNegado();
}

export type LinhaModelo = {
  id: string;
  nome: string;
  setorId: string;
  setor: string;
  estado: "ATIVO" | "ARQUIVADO";
  versaoPublicada: number | null;
  temRascunho: boolean;
  itens: number;
  agendas: number;
  atualizadoEm: Date;
};

export async function listarModelos(ctx: ContextoLoja): Promise<LinhaModelo[]> {
  if (!pode(ctx.ator, "modelos.ver")) throw new AcessoNegado();
  const onde = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  const ts = await ctx.db.checklistTemplate.findMany({
    where: onde,
    include: {
      sector: { select: { nome: true } },
      versoes: { orderBy: { numero: "desc" }, select: { numero: true, publicadaEm: true, _count: { select: { itens: true } } } },
      _count: { select: { agendas: { where: { ativa: true } } } },
    },
    orderBy: { nome: "asc" },
  });
  return ts.map((t) => {
    const pub = t.versoes.find((v) => v.publicadaEm);
    const rasc = t.versoes.find((v) => !v.publicadaEm);
    return {
      id: t.id,
      nome: t.nome,
      setorId: t.sectorId,
      setor: t.sector.nome,
      estado: t.estado,
      versaoPublicada: pub?.numero ?? null,
      temRascunho: !!rasc,
      itens: (rasc ?? pub)?._count.itens ?? 0,
      agendas: t._count.agendas,
      atualizadoEm: t.updatedAt,
    };
  });
}

export type ModeloParaEditar = {
  id: string;
  estado: "ATIVO" | "ARQUIVADO";
  setorId: string;
  setor: string;
  versaoPublicada: number | null;
  proximaVersao: number;
  temRascunho: boolean;
  agendas: number;
  podeEditar: boolean;
  modelo: ModeloEditavel;
};

export async function obterModelo(ctx: ContextoLoja, id: string): Promise<ModeloParaEditar | null> {
  const t = await carregar(ctx, id);
  if (!t) return null;
  const rasc = t.versoes.find((v) => !v.publicadaEm);
  const pub = t.versoes.find((v) => v.publicadaEm);
  const fonte = rasc ?? pub;
  const agendas = await ctx.db.schedule.count({ where: { templateId: id, ativa: true } });
  return {
    id: t.id,
    estado: t.estado,
    setorId: t.sectorId,
    setor: t.sector.nome,
    versaoPublicada: pub?.numero ?? null,
    proximaVersao: (t.versoes[0]?.numero ?? 0) + (rasc ? 0 : 1),
    temRascunho: !!rasc,
    agendas,
    podeEditar: t.estado === "ATIVO" && pode(ctx.ator, "checklist.publicar", { setorId: t.sectorId }),
    modelo: { nome: fonte?.nome ?? t.nome, setorId: t.sectorId, objetivo: fonte?.objetivo ?? "", itens: (fonte?.itens ?? []).map(itemParaEditavel) },
  };
}

export async function criarModelo(ctx: ContextoLoja, entrada: { nome: string; setorId: string }) {
  exigirGestao(ctx, entrada.setorId);
  const nome = limparTexto(entrada.nome, 80);
  if (nome.length < 3) throw new ErroDeNegocio("Dê um nome com pelo menos 3 letras.");
  const setor = await ctx.db.sector.findFirst({ where: { id: entrada.setorId, ativo: true } });
  if (!setor) throw new ErroDeNegocio("Setor não encontrado.");
  const t = await ctx.db.checklistTemplate.create({
    data: { nome, sectorId: setor.id, criadoPor: ctx.ator.identityId, versoes: { create: { numero: 1, nome } } },
  });
  await auditar(ctx, "modelo.criado", "modelo", t.id, { nome });
  return t;
}

// Abre o rascunho de um modelo publicado (cópia da última versão). Idempotente: devolve o rascunho que já existe.
async function garantirRascunho(ctx: ContextoLoja, templateId: string) {
  const t = await carregar(ctx, templateId);
  if (!t) throw new AcessoNegado();
  exigirGestao(ctx, t.sectorId);
  if (t.estado === "ARQUIVADO") throw new ErroDeNegocio("Este modelo está arquivado.");
  const existente = t.versoes.find((v) => !v.publicadaEm);
  if (existente) return existente;
  const ultima = t.versoes[0];
  try {
    return await ctx.db.templateVersion.create({
      data: {
        templateId,
        numero: (ultima?.numero ?? 0) + 1,
        nome: ultima?.nome ?? t.nome,
        objetivo: ultima?.objetivo ?? "",
        itens: { create: (ultima?.itens ?? []).map((i) => ({ ...itemParaBancoDeItem(i) })) },
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const de_novo = await ctx.db.templateVersion.findFirst({ where: { templateId, publicadaEm: null } });
      if (de_novo) return de_novo;
    }
    throw e;
  }
}

function itemParaBancoDeItem(i: ItemBanco): Omit<Prisma.TemplateItemUncheckedCreateInput, "versionId"> {
  const { id: _id, versionId: _v, ...resto } = i;
  void _id;
  void _v;
  return resto;
}

async function gravarRascunho(ctx: ContextoLoja, versionId: string, templateId: string, m: ModeloEditavel) {
  const nome = limparTexto(m.nome, 80) || "Sem nome";
  await ctx.db.$transaction([
    ctx.db.templateItem.deleteMany({ where: { versionId } }),
    ctx.db.templateVersion.update({ where: { id: versionId }, data: { nome, objetivo: limparTexto(m.objetivo, 300), itens: { create: m.itens.map((i, n) => itemParaBanco(i, n + 1, versionId)).map(({ versionId: _v, ...r }) => (void _v, r)) } } }),
    ctx.db.checklistTemplate.update({ where: { id: templateId }, data: { nome } }),
  ]);
}

export async function salvarRascunho(ctx: ContextoLoja, templateId: string, m: ModeloEditavel) {
  const rascunho = await garantirRascunho(ctx, templateId);
  await gravarRascunho(ctx, rascunho.id, templateId, m);
  return { versao: rascunho.numero };
}

export async function publicarModelo(ctx: ContextoLoja, templateId: string, m: ModeloEditavel) {
  const t = await carregar(ctx, templateId);
  if (!t) throw new AcessoNegado();
  exigirGestao(ctx, t.sectorId);
  const erros = validarModelo({ ...m, setorId: t.sectorId }, await categoriasConhecidas(ctx));
  if (erros.length > 0) throw new ErrosDeValidacao(erros);
  // Publicação repetida do mesmo conteúdo conserva a versão (o identificador lógico), em vez de gerar uma nova.
  const publicada = t.versoes.find((v) => v.publicadaEm);
  if (publicada && !t.versoes.some((v) => !v.publicadaEm) && assinaturaDoModelo({ nome: publicada.nome, objetivo: publicada.objetivo, itens: publicada.itens.map(itemParaEditavel) }) === assinaturaDoModelo(m)) {
    return { versao: publicada.numero, jaPublicada: true };
  }
  const rascunho = await garantirRascunho(ctx, templateId);
  await gravarRascunho(ctx, rascunho.id, templateId, m);
  const agora = new Date();
  // O updateMany com publicadaEm nulo garante que duas publicações simultâneas não gerem duas versões.
  const r = await ctx.db.templateVersion.updateMany({ where: { id: rascunho.id, publicadaEm: null }, data: { publicadaEm: agora, publicadaPor: ctx.ator.identityId } });
  if (r.count === 0) return { versao: rascunho.numero, jaPublicada: true };
  await auditar(ctx, "modelo.publicado", "modelo", templateId, { versao: rascunho.numero });
  return { versao: rascunho.numero, jaPublicada: false };
}

export async function duplicarModelo(ctx: ContextoLoja, templateId: string) {
  const t = await carregar(ctx, templateId);
  if (!t) throw new AcessoNegado();
  exigirGestao(ctx, t.sectorId);
  const fonte = t.versoes.find((v) => !v.publicadaEm) ?? t.versoes[0];
  const nome = limparTexto(`${fonte?.nome ?? t.nome} (cópia)`, 80);
  const copia = await ctx.db.checklistTemplate.create({
    data: {
      nome,
      sectorId: t.sectorId,
      criadoPor: ctx.ator.identityId,
      versoes: { create: { numero: 1, nome, objetivo: fonte?.objetivo ?? "", itens: { create: (fonte?.itens ?? []).map(itemParaBancoDeItem) } } },
    },
  });
  await auditar(ctx, "modelo.duplicado", "modelo", copia.id, { de: templateId });
  return copia;
}

// Arquivar interrompe novas ocorrências (as previstas e ainda fechadas somem) e preserva as execuções já abertas.
export async function arquivarModelo(ctx: ContextoLoja, templateId: string) {
  const t = await carregar(ctx, templateId);
  if (!t) throw new AcessoNegado();
  exigirGestao(ctx, t.sectorId);
  if (t.estado === "ARQUIVADO") return;
  await ctx.db.$transaction([
    ctx.db.checklistTemplate.update({ where: { id: templateId }, data: { estado: "ARQUIVADO", arquivadoEm: new Date() } }),
    ctx.db.execution.deleteMany({ where: { estado: "PREVISTA", schedule: { templateId } } }),
  ]);
  await auditar(ctx, "modelo.arquivado", "modelo", templateId);
}

export const categoriasDeEquipamento = categoriasConhecidas;
