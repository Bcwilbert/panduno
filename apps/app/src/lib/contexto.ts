import type { PapelLoja } from "@/generated/identity/enums";
import { prisma } from "@/lib/db";
import { bancoDaLoja, type BancoLoja } from "@/lib/tenant/pool";
import type { Ator } from "@/lib/permissoes";

// Contexto de uma requisição já autenticada: SEMPRE derivado de sessão + vínculo ativo.
// Nada que venha do navegador (cookie de loja escolhida, parâmetro, corpo) vira tenantId sem passar por aqui.
export type ContextoLoja = {
  tenantId: string;
  nomeLoja: string;
  nomeUsuario: string;
  email: string;
  papel: PapelLoja;
  ator: Ator;
  db: BancoLoja;
};

export type LojaDaPessoa = { tenantId: string; nome: string; papel: PapelLoja; status: string };

export class AcessoNegado extends Error {
  constructor() {
    // Mensagem única: não diz se a loja existe, o que tem nela nem quem é o dono.
    super("Você não tem acesso a esta loja.");
  }
}

export type Resolucao =
  | { tipo: "ok"; ctx: ContextoLoja }
  | { tipo: "seletor"; lojas: LojaDaPessoa[] }
  | { tipo: "sem_loja" }
  | { tipo: "preparando"; nomeLoja: string; tenantId: string }
  // A suspensa carrega só o que o aviso e a tela "Minha assinatura" precisam: nunca abre o banco da loja.
  | { tipo: "suspensa"; nomeLoja: string; tenantId: string; papel: PapelLoja };

export async function lojasDaPessoa(identityId: string): Promise<LojaDaPessoa[]> {
  const vinculos = await prisma.tenantMembership.findMany({ where: { identityId, estado: "ATIVO" }, orderBy: { createdAt: "asc" } });
  if (vinculos.length === 0) return [];
  const proj = await prisma.tenantProjection.findMany({ where: { tenantId: { in: vinculos.map((v) => v.tenantId) } } });
  const porLoja = new Map(proj.map((p) => [p.tenantId, p]));
  return vinculos.map((v) => ({
    tenantId: v.tenantId,
    nome: porLoja.get(v.tenantId)?.nomeLoja ?? "Sua loja",
    papel: v.papel,
    status: porLoja.get(v.tenantId)?.statusLoja ?? "PREPARING",
  }));
}

// `escolhida` é o tenantId que o navegador diz ter escolhido (cookie ou parâmetro). É só um palpite:
// se a pessoa não tem vínculo ativo com ela, `estrito` decide entre ignorar (cookie velho) e negar (parâmetro).
export async function resolverContexto(
  pessoa: { identityId: string; nome: string; email: string },
  escolhida: string | null,
  opcoes: { estrito?: boolean } = {},
): Promise<Resolucao> {
  const lojas = await lojasDaPessoa(pessoa.identityId);
  let alvo = escolhida ? lojas.find((l) => l.tenantId === escolhida) : undefined;
  if (escolhida && !alvo && opcoes.estrito) throw new AcessoNegado();
  if (!alvo) {
    if (lojas.length === 0) return { tipo: "sem_loja" };
    if (lojas.length > 1) return { tipo: "seletor", lojas };
    alvo = lojas[0];
  }
  if (alvo.status === "PREPARING") return { tipo: "preparando", nomeLoja: alvo.nome, tenantId: alvo.tenantId };
  if (alvo.status !== "READY") return { tipo: "suspensa", nomeLoja: alvo.nome, tenantId: alvo.tenantId, papel: alvo.papel };

  const db = await bancoDaLoja(alvo.tenantId);
  const [vinculo, setores, delegacao] = await Promise.all([
    prisma.tenantMembership.findUniqueOrThrow({ where: { tenantId_identityId: { tenantId: alvo.tenantId, identityId: pessoa.identityId } } }),
    db.sectorMember.findMany({ where: { identityId: pessoa.identityId, sector: { ativo: true } }, select: { sectorId: true } }),
    db.tenantSetting.findUnique({ where: { key: "gerente_consulta_assinatura" } }),
  ]);
  const ator: Ator = {
    identityId: pessoa.identityId,
    papel: vinculo.papel,
    revisor: vinculo.revisor,
    setorIds: setores.map((s) => s.sectorId),
    gerenteConsultaAssinatura: delegacao?.value === "true",
  };
  return {
    tipo: "ok",
    ctx: { tenantId: alvo.tenantId, nomeLoja: alvo.nome, nomeUsuario: pessoa.nome, email: pessoa.email, papel: vinculo.papel, ator, db },
  };
}

// Setores onde a pessoa trabalha numa loja pronta, para o seletor de lojas. Falha na loja só omite a lista.
export async function setoresDaPessoa(tenantId: string, identityId: string): Promise<string[]> {
  try {
    const db = await bancoDaLoja(tenantId);
    const m = await db.sectorMember.findMany({ where: { identityId, sector: { ativo: true } }, select: { sector: { select: { nome: true } } } });
    return m.map((x) => x.sector.nome).sort((a, b) => a.localeCompare(b, "pt-BR"));
  } catch {
    return [];
  }
}
