// Resultado do onboarding no banco da loja (onboarding-ia, ticket 08). Só depois da confirmação explícita do retrato
// (B9). É calculado na hora a partir do dossiê confirmado: abrir de novo não grava nada e não cria nada na loja (C4).
import type { ContextoLoja } from "@/lib/contexto";
import { exigirTitularElegivel, lerDossie } from "./conversa";
import { resumoFiel } from "./retrato";
import { avaliarSugestao, pontosDeAtencao, type Ponto, type Sugestao } from "./sugestao";

export type Resultado = { resumo: string[]; pontos: Ponto[]; sugestao: Sugestao };

export async function obterResultado(ctx: ContextoLoja): Promise<Resultado | null> {
  await exigirTitularElegivel(ctx);
  const conversa = await ctx.db.onboardingConversa.findUnique({ where: { id: "principal" } });
  if (!conversa?.retratoConfirmadoEm) return null;
  const [d, fuso] = await Promise.all([lerDossie(ctx.db), ctx.db.tenantSetting.findUnique({ where: { key: "fuso_horario" } })]);
  const resumo = Array.isArray(conversa.resumo) ? (conversa.resumo as string[]) : resumoFiel(d);
  return { resumo, pontos: pontosDeAtencao(d), sugestao: avaliarSugestao(d, fuso?.value ?? null) };
}

// Atalho em Checklists: só o titular elegível com o resultado já confirmado.
export async function temResultado(ctx: ContextoLoja): Promise<boolean> {
  try {
    await exigirTitularElegivel(ctx);
    return !!(await ctx.db.onboardingConversa.findUnique({ where: { id: "principal" }, select: { retratoConfirmadoEm: true } }))?.retratoConfirmadoEm;
  } catch {
    return false;
  }
}
