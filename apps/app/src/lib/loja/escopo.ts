import { prisma } from "@/lib/db";
import type { ContextoLoja } from "@/lib/contexto";
import { AcessoNegado } from "@/lib/contexto";
import type { Ator } from "@/lib/permissoes";
import { fusoValido } from "@/lib/checklists/tempo";

export const FUSO_PADRAO = "America/Sao_Paulo";

// Quem tem vínculo com o setor (o titular vale para todos). É a barreira da A06: vale a cada requisição, porque
// o contexto relê o vínculo toda vez.
export const veSetor = (a: Ator, setorId: string) => a.papel === "TITULAR" || a.setorIds.includes(setorId);

export function exigirSetor(ctx: ContextoLoja, setorId: string) {
  if (!veSetor(ctx.ator, setorId)) throw new AcessoNegado();
}

export async function fusoDaLoja(ctx: Pick<ContextoLoja, "db">): Promise<string> {
  const s = await ctx.db.tenantSetting.findUnique({ where: { key: "fuso_horario" } });
  return s && fusoValido(s.value) ? s.value : FUSO_PADRAO;
}

// Nomes das pessoas (banco de identidade) só dos vínculos desta loja: autoria histórica continua legível
// mesmo se a pessoa foi desativada, mas nome de quem nunca esteve na loja não vaza.
export async function nomesDe(ctx: Pick<ContextoLoja, "tenantId">, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (unicos.length === 0) return new Map();
  const v = await prisma.tenantMembership.findMany({ where: { tenantId: ctx.tenantId, identityId: { in: unicos } }, include: { identity: { select: { name: true } } } });
  return new Map(v.map((x) => [x.identityId, x.identity.name]));
}

export async function auditar(ctx: Pick<ContextoLoja, "db" | "ator">, acao: string, entidade: string, entidadeId: string | null, detalhe?: Record<string, unknown>) {
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao, entidade, entidadeId, detalhe: (detalhe ?? undefined) as never } });
}

export const limparTexto = (t: unknown, max = 500) => String(t ?? "").trim().replace(/\s+/g, " ").slice(0, max);
