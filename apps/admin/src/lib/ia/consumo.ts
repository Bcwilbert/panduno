// Consumo de IA no Center (onboarding-ia, ticket 04, seção 4 do layout C1). Lê o resumo que o worker grava em
// AiConsumoDia (só números, por loja e por dia) e compara com os tetos de AiConfig. Fica certo depois de reiniciar:
// tudo vem do banco.
import { prisma } from "@/lib/db";
import { podeEditar } from "@/lib/permissoes";
import type { Sessao } from "@/lib/sessao";
import { chaveDia } from "@/lib/datas";
import { SemPermissaoIa } from "./config";

export type Faixa = "dentro" | "perto" | "atingido" | "sem_teto";

// recusaMicro: o que o app precisaria na última chamada recusada por teto (consumido + reservado + estimativa). O app
// para antes de 100%, então "atingido" vale também quando a recusa não caberia no teto de agora; subir o teto desfaz.
export const faixaDe = (usadoMicro: bigint, tetoCentavos: number | null, recusaMicro: bigint | null = null): Faixa => {
  if (!tetoCentavos) return "sem_teto";
  const teto = BigInt(tetoCentavos) * 10_000n;
  if (usadoMicro >= teto || (recusaMicro !== null && recusaMicro > teto)) return "atingido";
  return usadoMicro * 100n >= teto * 80n ? "perto" : "dentro";
};

// Micro-dólares para centavos, arredondando para cima (US$ 0,001 aparece como US$ 0,01: o Dono nunca vê menos do que gastou).
export const microParaCentavos = (micro: bigint): number => Number((micro + 9_999n) / 10_000n);

export const porcentagem = (usadoMicro: bigint, tetoCentavos: number | null): number =>
  !tetoCentavos ? 0 : Math.min(100, Number((usadoMicro * 100n) / (BigInt(tetoCentavos) * 10_000n)));

export type LinhaConsumo = { tenantId: string; nome: string; levantamentoMicro: bigint; mesMicro: bigint; faixa: Faixa };

export type ResumoConsumo = {
  mes: string; // "2026-11"
  geral: { usadoMicro: bigint; tetoCentavos: number | null; faixa: Faixa; porcentagem: number };
  tetoLevantamentoCentavos: number | null;
  lojas: LinhaConsumo[];
  atualizadoEm: Date | null;
};

export async function resumoConsumo(s: Pick<Sessao, "role">, agora: Date = new Date()): Promise<ResumoConsumo> {
  if (!podeEditar(s.role, "ia")) throw new SemPermissaoIa();
  const mes = chaveDia(agora).slice(0, 7);
  const cfg = await prisma.aiConfig.findUnique({ where: { id: "principal" }, select: { tetoLevantamentoCentavos: true, tetoMensalCentavos: true } });
  const [total, doMes, ultimo, recusas] = await Promise.all([
    prisma.aiConsumoDia.groupBy({ by: ["tenantId"], where: { funcao: "onboarding" }, _sum: { custoMicro: true } }),
    prisma.aiConsumoDia.groupBy({ by: ["tenantId"], where: { dia: { startsWith: `${mes}-` } }, _sum: { custoMicro: true } }),
    prisma.aiConsumoDia.aggregate({ _max: { atualizadoEm: true } }),
    prisma.aiTetoRecusa.findMany({ where: { OR: [{ tenantId: { not: null } }, { escopo: `mes:${mes}` }] }, select: { escopo: true, tenantId: true, necessarioMicro: true } }),
  ]);
  const recusaLoja = new Map(recusas.filter((r) => r.tenantId).map((r) => [r.tenantId!, r.necessarioMicro]));
  const recusaMes = recusas.find((r) => r.escopo === `mes:${mes}`)?.necessarioMicro ?? null;
  // Loja barrada sem nenhum consumo (teto menor que uma chamada) também aparece.
  const ids = [...new Set([...total, ...doMes].map((g) => g.tenantId).concat([...recusaLoja.keys()]))];
  const nomes = new Map(
    (await prisma.tenantRegistry.findMany({ where: { id: { in: ids } }, select: { id: true, client: { select: { nome: true } } } })).map((l) => [l.id, l.client.nome]),
  );
  const mesPor = new Map(doMes.map((g) => [g.tenantId, g._sum.custoMicro ?? 0n]));
  const tetoLev = cfg?.tetoLevantamentoCentavos ?? null;
  const lojas = ids
    .map((tenantId) => {
      const levantamentoMicro = total.find((g) => g.tenantId === tenantId)?._sum.custoMicro ?? 0n;
      return { tenantId, nome: nomes.get(tenantId) ?? tenantId, levantamentoMicro, mesMicro: mesPor.get(tenantId) ?? 0n, faixa: faixaDe(levantamentoMicro, tetoLev, recusaLoja.get(tenantId) ?? null) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const usadoMicro = [...mesPor.values()].reduce((a, b) => a + b, 0n);
  const tetoMes = cfg?.tetoMensalCentavos ?? null;
  return {
    mes,
    geral: { usadoMicro, tetoCentavos: tetoMes, faixa: faixaDe(usadoMicro, tetoMes, recusaMes), porcentagem: porcentagem(usadoMicro, tetoMes) },
    tetoLevantamentoCentavos: tetoLev,
    lojas,
    atualizadoEm: ultimo._max.atualizadoEm ?? null,
  };
}
