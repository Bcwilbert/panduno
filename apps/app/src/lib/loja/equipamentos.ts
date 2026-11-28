import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { ErroDeNegocio } from "./erros";

export const CATEGORIAS_EQUIPAMENTO = ["Geladeira", "Freezer", "Câmara fria", "Forno", "Fogão", "Chapa", "Fritadeira", "Balança", "Outro"] as const;

export async function listarEquipamentos(ctx: ContextoLoja) {
  if (!pode(ctx.ator, "equipamentos.ver")) throw new AcessoNegado();
  const onde = ctx.ator.papel === "TITULAR" ? {} : { sectorId: { in: ctx.ator.setorIds } };
  return ctx.db.equipment.findMany({ where: onde, orderBy: [{ ativo: "desc" }, { nome: "asc" }], include: { sector: { select: { nome: true } } } });
}

export async function criarEquipamento(ctx: ContextoLoja, input: { nome: string; categoria: string; sectorId: string | null }) {
  if (!pode(ctx.ator, "equipamentos.gerir", input.sectorId ? { setorId: input.sectorId } : undefined)) throw new AcessoNegado();
  const nome = input.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 2 || nome.length > 60) throw new ErroDeNegocio("O nome do equipamento precisa ter entre 2 e 60 letras.");
  if (!(CATEGORIAS_EQUIPAMENTO as readonly string[]).includes(input.categoria)) throw new ErroDeNegocio("Escolha uma categoria da lista.");
  if (input.sectorId && !(await ctx.db.sector.findFirst({ where: { id: input.sectorId, ativo: true } }))) throw new ErroDeNegocio("Setor não encontrado.");
  const e = await ctx.db.equipment.create({ data: { nome, categoria: input.categoria, sectorId: input.sectorId } });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "equipamento.criado", entidade: "equipamento", entidadeId: e.id, detalhe: { nome, categoria: input.categoria } } });
  return e;
}

// Desativar não apaga: execuções antigas continuam apontando para o equipamento.
export async function alternarEquipamento(ctx: ContextoLoja, id: string) {
  const e = await ctx.db.equipment.findUnique({ where: { id } });
  if (!e || !pode(ctx.ator, "equipamentos.gerir", e.sectorId ? { setorId: e.sectorId } : undefined)) throw new AcessoNegado();
  await ctx.db.equipment.update({ where: { id }, data: { ativo: !e.ativo } });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: e.ativo ? "equipamento.desativado" : "equipamento.reativado", entidade: "equipamento", entidadeId: id } });
}
