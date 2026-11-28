import { cache } from "react";
import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import { pode, type Ator } from "@/lib/permissoes";

export type ModuloProjetado = { chave: string; nome: string; origem: "TRIAL" | "PAGO" | "MODELO"; estado: string; inicio: string; fim: string | null };

// Minha assinatura: somente leitura, sobre a projeção que o Center alimenta. O produto nunca fala com o banco do Center.
// Só precisa de loja e ator (não do banco da loja): por isso funciona também com a loja suspensa.
export async function lerAssinatura(ctx: Pick<ContextoLoja, "tenantId"> & { ator: Ator }) {
  if (!pode(ctx.ator, "assinatura.ver")) throw new AcessoNegado();
  const p = await prisma.tenantProjection.findUnique({ where: { tenantId: ctx.tenantId } });
  if (!p) return null;
  return { ...p, modulos: p.modulos as unknown as ModuloProjetado[], politica: p.politica as Record<string, unknown> | null };
}

export async function modulosDaLoja(ctx: ContextoLoja) {
  const p = await prisma.tenantProjection.findUnique({ where: { tenantId: ctx.tenantId }, select: { modulos: true } });
  return ((p?.modulos ?? []) as unknown as ModuloProjetado[]).filter((m) => m.estado === "ATIVO");
}

// Chaves dos módulos ativos da loja, uma leitura por requisição (a casca, a tela inicial e as páginas perguntam).
export const modulosContratados = cache(async (tenantId: string): Promise<string[]> => {
  const p = await prisma.tenantProjection.findUnique({ where: { tenantId }, select: { modulos: true } });
  return ((p?.modulos ?? []) as unknown as ModuloProjetado[]).filter((m) => m.estado === "ATIVO").map((m) => m.chave);
});
