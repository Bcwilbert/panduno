// Configuração de IA no banco do Center (tabela AiConfig, ADR 0001). Só o OWNER lê a página e muda algo: a checagem
// vale aqui também, não só na ação, para nenhum caminho gravar sem permissão.
import { prisma } from "@/lib/db";
import { podeEditar } from "@/lib/permissoes";
import type { Sessao } from "@/lib/sessao";
import { fornecedorPorId, type FornecedorId } from "./catalogo";
import { cifraIaDisponivel, cifrarChaveIa, decifrarChaveIa } from "./cripto";
import { mudancasDaConfig, validarConfig, type ConfigAtual, type EntradaConfig, type LojaHabilitada, type Validacao } from "./regras";
import { resultadoValido, testarFornecedor, type ResultadoTeste, type Transporte } from "./teste-conexao";

const ID = "principal";

export class SemPermissaoIa extends Error {
  constructor() {
    super("Seu perfil não tem permissão para isto.");
  }
}

function exigirOwner(s: Pick<Sessao, "role">) {
  if (!podeEditar(s.role, "ia")) throw new SemPermissaoIa();
}

const lerLojas = (v: unknown): LojaHabilitada[] =>
  Array.isArray(v) ? v.filter((l): l is LojaHabilitada => !!l && typeof l.tenantId === "string" && typeof l.desde === "string") : [];

async function linha() {
  return prisma.aiConfig.findUnique({ where: { id: ID } });
}

function atualDe(c: Awaited<ReturnType<typeof linha>>): ConfigAtual {
  return {
    ligada: c?.ligada ?? false,
    fornecedor: c?.fornecedor ?? null,
    modelo: c?.modelo ?? null,
    temChave: !!c?.chaveCifrada,
    tetoLevantamentoCentavos: c?.tetoLevantamentoCentavos ?? null,
    tetoMensalCentavos: c?.tetoMensalCentavos ?? null,
    lojas: lerLojas(c?.lojas),
  };
}

// Lojas de clientes marcados como modelo: as únicas que o piloto deixa habilitar.
export async function lojasModelo(): Promise<{ tenantId: string; nome: string }[]> {
  const ls = await prisma.tenantRegistry.findMany({ where: { client: { modelo: true } }, select: { id: true, client: { select: { nome: true } } }, orderBy: { createdAt: "asc" } });
  return ls.map((l) => ({ tenantId: l.id, nome: l.client.nome }));
}

export type SituacaoIa = ConfigAtual & {
  cifraOk: boolean;
  chaveFim: string | null;
  ultimoTeste: { em: Date; resultado: ResultadoTeste; por: string | null; fornecedor: string | null; modelo: string | null } | null;
  lojasModelo: { tenantId: string; nome: string; habilitadaDesde: string | null }[];
};

// Para a página. Nunca devolve a chave nem o texto cifrado: só os 4 últimos caracteres.
export async function situacaoIa(s: Pick<Sessao, "role">): Promise<SituacaoIa> {
  exigirOwner(s);
  const c = await linha();
  const atual = atualDe(c);
  const desde = new Map(atual.lojas.map((l) => [l.tenantId, l.desde]));
  return {
    ...atual,
    cifraOk: cifraIaDisponivel(),
    chaveFim: c?.chaveCifrada ? (c.chaveFim ?? null) : null,
    ultimoTeste:
      c?.ultimoTesteEm && resultadoValido(c.ultimoTesteResultado)
        ? { em: c.ultimoTesteEm, resultado: c.ultimoTesteResultado, por: c.ultimoTestePor, fornecedor: c.ultimoTesteFornecedor, modelo: c.ultimoTesteModelo }
        : null,
    lojasModelo: (await lojasModelo()).map((l) => ({ ...l, habilitadaDesde: desde.get(l.tenantId) ?? null })),
  };
}

export async function historicoIa(s: Pick<Sessao, "role">, limite: number | null) {
  exigirOwner(s);
  return prisma.aiConfigMudanca.findMany({ orderBy: [{ criadoEm: "desc" }, { id: "desc" }], ...(limite ? { take: limite } : {}) });
}

export type ResultadoSalvar = Validacao | { ok: false; erros: Record<string, never>; geral: "sem_cifra" };

export async function salvarConfigIa(s: Pick<Sessao, "id" | "name" | "role">, e: EntradaConfig, agora: Date = new Date()): Promise<ResultadoSalvar> {
  exigirOwner(s);
  if (!cifraIaDisponivel()) return { ok: false, erros: {}, geral: "sem_cifra" };
  const modelos = await lojasModelo();
  const nomes = new Map(modelos.map((l) => [l.tenantId, l.nome]));
  return prisma.$transaction(async (tx) => {
    const c = await tx.aiConfig.findUnique({ where: { id: ID } });
    const atual = atualDe(c);
    const v = validarConfig(atual, e, new Set(nomes.keys()), agora);
    if (!v.ok) return v;
    const n = v.nova;
    const mudancas = mudancasDaConfig(atual, n, (id) => nomes.get(id) ?? id);
    // Teste antigo não vale para outra chave, outro fornecedor ou outro modelo.
    const zeraTeste = !!n.chaveNova || n.fornecedor !== atual.fornecedor || n.modelo !== atual.modelo;
    const dados = {
      ligada: n.ligada,
      fornecedor: n.fornecedor,
      modelo: n.modelo,
      tetoLevantamentoCentavos: n.tetoLevantamentoCentavos,
      tetoMensalCentavos: n.tetoMensalCentavos,
      lojas: n.lojas,
      ...(n.chaveNova ? { chaveCifrada: cifrarChaveIa(n.chaveNova), chaveFim: n.chaveNova.slice(-4) } : {}),
      ...(zeraTeste ? { ultimoTesteEm: null, ultimoTesteResultado: null, ultimoTestePor: null, ultimoTesteFornecedor: null, ultimoTesteModelo: null } : {}),
    };
    await tx.aiConfig.upsert({ where: { id: ID }, create: { id: ID, ...dados }, update: dados });
    if (mudancas.length > 0) {
      await tx.aiConfigMudanca.createMany({
        data: mudancas.map((m, i) => ({ ...m, autorId: s.id, autorNome: s.name, criadoEm: new Date(agora.getTime() + i) })),
      });
    }
    return v;
  });
}

export type ResultadoTesteIa =
  | { ok: true; resultado: ResultadoTeste; em: Date; por: string; fornecedor: string; modelo: string }
  | { ok: false; motivo: "sem_config" | "sem_cifra" };

// Testa só a configuração SALVA: a chave que vai ao fornecedor é a dele mesmo (fornecedor e chave mudam juntos no salvar).
export async function testarConexaoIa(s: Pick<Sessao, "name" | "role">, opcoes: { transporte?: Transporte; tempoLimiteMs?: number } = {}): Promise<ResultadoTesteIa> {
  exigirOwner(s);
  if (!cifraIaDisponivel()) return { ok: false, motivo: "sem_cifra" };
  const c = await linha();
  const f = fornecedorPorId(c?.fornecedor);
  if (!c?.chaveCifrada || !f || !c.modelo) return { ok: false, motivo: "sem_config" };
  let chave: string;
  try {
    chave = decifrarChaveIa(c.chaveCifrada);
  } catch {
    return { ok: false, motivo: "sem_config" };
  }
  const resultado = await testarFornecedor({ fornecedor: f.id as FornecedorId, modelo: c.modelo, chave }, opcoes);
  const em = new Date();
  await prisma.aiConfig.update({
    where: { id: ID },
    data: { ultimoTesteEm: em, ultimoTesteResultado: resultado, ultimoTestePor: s.name, ultimoTesteFornecedor: f.id, ultimoTesteModelo: c.modelo },
  });
  return { ok: true, resultado, em, por: s.name, fornecedor: f.id, modelo: c.modelo };
}
