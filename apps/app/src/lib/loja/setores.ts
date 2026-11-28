import { Prisma } from "@/generated/tenant/client";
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
