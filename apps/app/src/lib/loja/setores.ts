import { Prisma } from "@/generated/tenant/client";
import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { ErroDeNegocio } from "./erros";

// Titular vê todos os setores; os demais só os setores onde têm vínculo.
export async function listarSetores(ctx: ContextoLoja) {
  if (!pode(ctx.ator, "setores.ver")) throw new AcessoNegado();
  const onde = ctx.ator.papel === "TITULAR" ? {} : { id: { in: ctx.ator.setorIds } };
  return ctx.db.sector.findMany({ where: onde, orderBy: { nome: "asc" }, include: { _count: { select: { membros: true, equipamentos: true } } } });
}

// Quem está em cada setor (só vínculos ativos na loja), para os cartões de Setores. Mesmo escopo de listarSetores:
// só setores que a pessoa pode ver, então ninguém aparece onde não deveria.
export async function membrosDosSetores(ctx: ContextoLoja, setorIds: string[]) {
  if (!pode(ctx.ator, "setores.ver")) throw new AcessoNegado();
  const visiveis = ctx.ator.papel === "TITULAR" ? setorIds : setorIds.filter((id) => ctx.ator.setorIds.includes(id));
  const porSetor = new Map<string, { identityId: string; nome: string }[]>(setorIds.map((id) => [id, []]));
  if (visiveis.length === 0) return porSetor;
  const membros = await ctx.db.sectorMember.findMany({ where: { sectorId: { in: visiveis } } });
  const ativos = await prisma.tenantMembership.findMany({
    where: { tenantId: ctx.tenantId, estado: "ATIVO", identityId: { in: [...new Set(membros.map((m) => m.identityId))] } },
    include: { identity: { select: { name: true } } },
  });
  const nomes = new Map(ativos.map((v) => [v.identityId, v.identity.name]));
  for (const m of membros) {
    const nome = nomes.get(m.identityId);
    if (nome) porSetor.get(m.sectorId)?.push({ identityId: m.identityId, nome });
  }
  for (const l of porSetor.values()) l.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return porSetor;
}

// Busca por id respeitando o escopo: id de setor fora do alcance da pessoa responde como se não existisse.
export async function obterSetor(ctx: ContextoLoja, id: string) {
  if (!pode(ctx.ator, "setores.ver")) throw new AcessoNegado();
  if (ctx.ator.papel !== "TITULAR" && !ctx.ator.setorIds.includes(id)) return null;
  return ctx.db.sector.findUnique({ where: { id } });
}

export async function criarSetor(ctx: ContextoLoja, nomeBruto: string) {
  if (!pode(ctx.ator, "setores.criar")) throw new AcessoNegado();
  const nome = nomeBruto.trim().replace(/\s+/g, " ");
  if (nome.length < 2 || nome.length > 40) throw new ErroDeNegocio("O nome do setor precisa ter entre 2 e 40 letras.");
  try {
    const setor = await ctx.db.sector.create({ data: { nome } });
    await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "setor.criado", entidade: "setor", entidadeId: setor.id, detalhe: { nome } } });
    return setor;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroDeNegocio("Já existe um setor com esse nome.");
    throw e;
  }
}

export async function renomearSetor(ctx: ContextoLoja, id: string, nomeBruto: string) {
  if (!pode(ctx.ator, "setores.configurar", { setorId: id })) throw new AcessoNegado();
  const nome = nomeBruto.trim().replace(/\s+/g, " ");
  if (nome.length < 2 || nome.length > 40) throw new ErroDeNegocio("O nome do setor precisa ter entre 2 e 40 letras.");
  try {
    await ctx.db.sector.update({ where: { id }, data: { nome } });
    await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "setor.renomeado", entidade: "setor", entidadeId: id, detalhe: { nome } } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroDeNegocio("Já existe um setor com esse nome.");
    throw e;
  }
}
