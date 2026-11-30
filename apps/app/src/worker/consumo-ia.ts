// Resumo do consumo de IA para o Center (onboarding-ia, ticket 04). Só números por loja, dia e função: nenhum texto
// da conversa nem dossiê. Grava o TOTAL do dia (recalculado aqui), não um incremento: repetir a cópia, ou cair no
// meio dela, nunca duplica. Em produção a role do worker tem SELECT, INSERT e UPDATE só em "AiConsumoDia".
import type { Pool } from "pg";
import { prisma } from "@/lib/db";
import { liberarReservasVencidas } from "@/lib/ia/custo";
import { LIMITES } from "@/lib/ia/limites";
import { centro } from "./centro";

export type ResultadoConsumo = { dias: number; reservasLiberadas: number };

export async function levarConsumoAoCenter(pool: Pool = centro(), agora: Date = new Date()): Promise<ResultadoConsumo> {
  const reservasLiberadas = await liberarReservasVencidas(new Date(agora.getTime() - LIMITES.reservaVenceEmMs));
  const pendentes = await prisma.iaUso.findMany({ where: { pendenteParaCentro: true }, select: { id: true, tenantId: true, dia: true }, take: 500 });
  if (pendentes.length === 0) return { dias: 0, reservasLiberadas };

  const pares = new Map<string, { tenantId: string; dia: string }>();
  for (const p of pendentes) pares.set(`${p.tenantId}|${p.dia}`, { tenantId: p.tenantId, dia: p.dia });
  for (const { tenantId, dia } of pares.values()) {
    const grupos = await prisma.iaUso.groupBy({
      by: ["funcao"],
      where: { tenantId, dia, estado: "CONCLUIDO" },
      _sum: { custoMicro: true, tokensEntrada: true, tokensSaida: true },
      _count: { _all: true },
    });
    for (const g of grupos) {
      await pool.query(
        `INSERT INTO "AiConsumoDia" ("tenantId", dia, funcao, "custoMicro", chamadas, "tokensEntrada", "tokensSaida", "atualizadoEm")
         VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         ON CONFLICT ("tenantId", dia, funcao) DO UPDATE SET "custoMicro" = EXCLUDED."custoMicro", chamadas = EXCLUDED.chamadas,
           "tokensEntrada" = EXCLUDED."tokensEntrada", "tokensSaida" = EXCLUDED."tokensSaida", "atualizadoEm" = now()`,
        [tenantId, dia, g.funcao, (g._sum.custoMicro ?? 0n).toString(), g._count._all, String(g._sum.tokensEntrada ?? 0), String(g._sum.tokensSaida ?? 0)],
      );
    }
  }
  await prisma.iaUso.updateMany({ where: { id: { in: pendentes.map((p) => p.id) } }, data: { pendenteParaCentro: false } });
  return { dias: pares.size, reservasLiberadas };
}
