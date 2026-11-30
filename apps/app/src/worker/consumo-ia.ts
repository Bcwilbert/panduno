// Resumo do consumo de IA para o Center (onboarding-ia, ticket 04). Só números por loja, dia e função: nenhum texto
// da conversa nem dossiê. Grava o TOTAL do dia (recalculado aqui), não um incremento: repetir a cópia, ou cair no
// meio dela, nunca duplica. Em produção a role do worker tem SELECT, INSERT e UPDATE só em "AiConsumoDia".
import type { Pool } from "pg";
import { prisma } from "@/lib/db";
import { liberarReservasVencidas } from "@/lib/ia/custo";
import { LIMITES } from "@/lib/ia/limites";
import { centro } from "./centro";

export type ResultadoConsumo = { dias: number; reservasLiberadas: number; recusas: number };

export async function levarConsumoAoCenter(pool: Pool = centro()): Promise<ResultadoConsumo> {
  const reservasLiberadas = await liberarReservasVencidas(LIMITES.reservaVenceEmMs);
  const recusas = await levarRecusas(pool);
  const pendentes = await prisma.iaUso.findMany({ where: { pendenteParaCentro: true }, select: { id: true, tenantId: true, dia: true }, take: 500 });
  if (pendentes.length === 0) return { dias: 0, reservasLiberadas, recusas };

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
  return { dias: pares.size, reservasLiberadas, recusas };
}

// Recusas por teto anotadas pelo app (loja e mês). Grava a última anotação; só baixa a marca se ela não mudou no meio.
async function levarRecusas(pool: Pool): Promise<number> {
  const [lojas, meses] = await Promise.all([
    prisma.iaSaldoLoja.findMany({ where: { recusaPendente: true }, select: { tenantId: true, recusaNecessarioMicro: true, recusadoEm: true }, take: 500 }),
    prisma.iaSaldoMes.findMany({ where: { recusaPendente: true }, select: { mes: true, recusaNecessarioMicro: true, recusadoEm: true }, take: 50 }),
  ]);
  const grava = (escopo: string, tenantId: string | null, mes: string | null, necessario: bigint, em: Date) =>
    pool.query(
      `INSERT INTO "AiTetoRecusa" (escopo, "tenantId", mes, "necessarioMicro", "recusadoEm", "atualizadoEm") VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (escopo) DO UPDATE SET "necessarioMicro" = EXCLUDED."necessarioMicro", "recusadoEm" = EXCLUDED."recusadoEm", "atualizadoEm" = now()`,
      [escopo, tenantId, mes, necessario.toString(), em],
    );
  let n = 0;
  for (const l of lojas) {
    if (l.recusaNecessarioMicro === null || !l.recusadoEm) continue;
    await grava(`loja:${l.tenantId}`, l.tenantId, null, l.recusaNecessarioMicro, l.recusadoEm);
    await prisma.iaSaldoLoja.updateMany({ where: { tenantId: l.tenantId, recusadoEm: l.recusadoEm }, data: { recusaPendente: false } });
    n++;
  }
  for (const m of meses) {
    if (m.recusaNecessarioMicro === null || !m.recusadoEm) continue;
    await grava(`mes:${m.mes}`, null, m.mes, m.recusaNecessarioMicro, m.recusadoEm);
    await prisma.iaSaldoMes.updateMany({ where: { mes: m.mes, recusadoEm: m.recusadoEm }, data: { recusaPendente: false } });
    n++;
  }
  return n;
}
