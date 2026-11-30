// Controle de custo da IA no banco de identidade (onboarding-ia, ticket 04). Nada em memória: o limitador antigo
// (src/lib/ratelimit.ts) zera ao reiniciar e vale por réplica, então serve contra spam, não contra custo.
//
// reservar: numa transação, grava o uso (a chave de idempotência barra o turno repetido) e prende o custo estimado no
//   saldo da loja E no do mês com UPDATE condicional ("só se couber"). Se um dos dois não couber, nada fica gravado.
// acertar: troca o estimado pelo custo real que o fornecedor informou.
// liberar: devolve o estimado quando a chamada não teve custo (erro antes de responder).
import { prisma } from "@/lib/db";
import { modeloDe, type Preco } from "./catalogo";

const FUSO = "America/Sao_Paulo";
const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
export const diaEmSaoPaulo = (d: Date) => fmtDia.format(d);
export const mesEmSaoPaulo = (d: Date) => fmtDia.format(d).slice(0, 7);

// US$ por 1 milhão de tokens × tokens = micro-dólares. Arredonda para cima (a estimativa erra para o lado seguro).
export const custoMicro = (preco: Preco, tokensEntrada: number, tokensSaida: number): bigint =>
  BigInt(Math.ceil(tokensEntrada * preco.entrada + tokensSaida * preco.saida));

// Estimativa conservadora antes da chamada: ~2 caracteres por token na entrada (o real costuma ser 3 a 4 em português)
// e a saída inteira pedida.
export function estimarCustoMicro(fornecedor: string, modelo: string, caracteresEntrada: number, maxTokensSaida: number): bigint | null {
  const m = modeloDe(fornecedor, modelo);
  if (!m) return null;
  return custoMicro(m.preco, Math.ceil(caracteresEntrada / 2), maxTokensSaida);
}

export const centavosParaMicro = (centavos: number) => BigInt(centavos) * 10_000n;

export type Reserva = {
  chaveIdempotencia: string;
  tenantId: string;
  identityId: string;
  funcao: string;
  fornecedor: string;
  modelo: string;
  versaoRoteiro: string;
  estimadoMicro: bigint;
  tetoLojaMicro: bigint;
  tetoMesMicro: bigint;
  agora: Date;
};

export type ResultadoReserva = { ok: true; usoId: string } | { ok: false; motivo: "duplicado" | "teto_loja" | "teto_geral" };

class Recusa extends Error {
  constructor(readonly motivo: "duplicado" | "teto_loja" | "teto_geral") {
    super(motivo);
  }
}

export async function reservar(r: Reserva): Promise<ResultadoReserva> {
  const mes = mesEmSaoPaulo(r.agora);
  const dia = diaEmSaoPaulo(r.agora);
  await prisma.$executeRaw`INSERT INTO "IaSaldoLoja" ("tenantId") VALUES (${r.tenantId}) ON CONFLICT DO NOTHING`;
  await prisma.$executeRaw`INSERT INTO "IaSaldoMes" (mes) VALUES (${mes}) ON CONFLICT DO NOTHING`;
  try {
    const usoId = await prisma.$transaction(async (tx) => {
      const novo = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "IaUso" (id, "chaveIdempotencia", "tenantId", "identityId", funcao, fornecedor, modelo, "versaoRoteiro", mes, dia, estado, "custoReservadoMicro")
        VALUES (gen_random_uuid()::text, ${r.chaveIdempotencia}, ${r.tenantId}, ${r.identityId}, ${r.funcao}, ${r.fornecedor}, ${r.modelo}, ${r.versaoRoteiro}, ${mes}, ${dia}, 'RESERVADO', ${r.estimadoMicro})
        ON CONFLICT ("chaveIdempotencia") DO NOTHING RETURNING id`;
      if (novo.length === 0) throw new Recusa("duplicado");
      const loja = await tx.$executeRaw`
        UPDATE "IaSaldoLoja" SET "reservadoMicro" = "reservadoMicro" + ${r.estimadoMicro}, "atualizadoEm" = now()
         WHERE "tenantId" = ${r.tenantId} AND "consumidoMicro" + "reservadoMicro" + ${r.estimadoMicro} <= ${r.tetoLojaMicro}`;
      if (loja === 0) throw new Recusa("teto_loja");
      const geral = await tx.$executeRaw`
        UPDATE "IaSaldoMes" SET "reservadoMicro" = "reservadoMicro" + ${r.estimadoMicro}, "atualizadoEm" = now()
         WHERE mes = ${mes} AND "consumidoMicro" + "reservadoMicro" + ${r.estimadoMicro} <= ${r.tetoMesMicro}`;
      if (geral === 0) throw new Recusa("teto_geral");
      return novo[0].id;
    });
    return { ok: true, usoId };
  } catch (e) {
    if (e instanceof Recusa) return { ok: false, motivo: e.motivo };
    throw e;
  }
}

// Fecha a reserva. custoRealMicro null = não houve custo (libera). Só age sobre reserva ainda aberta: repetir não conta
// duas vezes. O mês e a loja vêm da própria linha de uso, então a virada do mês no meio da chamada não bagunça a conta.
export async function fecharReserva(usoId: string, real: { custoMicro: bigint; tokensEntrada: number; tokensSaida: number } | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const fechado = await tx.$queryRaw<{ tenantId: string; mes: string; custoReservadoMicro: bigint }[]>`
      UPDATE "IaUso" SET estado = ${real ? "CONCLUIDO" : "LIBERADO"},
             "custoMicro" = ${real?.custoMicro ?? 0n}, "tokensEntrada" = ${real?.tokensEntrada ?? 0}, "tokensSaida" = ${real?.tokensSaida ?? 0},
             "pendenteParaCentro" = ${!!real}, "atualizadoEm" = now()
       WHERE id = ${usoId} AND estado = 'RESERVADO'
       RETURNING "tenantId", mes, "custoReservadoMicro"`;
    if (fechado.length === 0) return false;
    const { tenantId, mes, custoReservadoMicro } = fechado[0];
    const consumido = real?.custoMicro ?? 0n;
    await tx.$executeRaw`UPDATE "IaSaldoLoja" SET "reservadoMicro" = GREATEST("reservadoMicro" - ${custoReservadoMicro}, 0), "consumidoMicro" = "consumidoMicro" + ${consumido}, "atualizadoEm" = now() WHERE "tenantId" = ${tenantId}`;
    await tx.$executeRaw`UPDATE "IaSaldoMes" SET "reservadoMicro" = GREATEST("reservadoMicro" - ${custoReservadoMicro}, 0), "consumidoMicro" = "consumidoMicro" + ${consumido}, "atualizadoEm" = now() WHERE mes = ${mes}`;
    return true;
  });
}

// Reservas presas (o processo caiu no meio da chamada) voltam ao saldo. O worker chama a cada rodada.
export async function liberarReservasVencidas(antesDe: Date): Promise<number> {
  const presas = await prisma.iaUso.findMany({ where: { estado: "RESERVADO", criadoEm: { lt: antesDe } }, select: { id: true }, take: 200 });
  let n = 0;
  for (const p of presas) if (await fecharReserva(p.id, null)) n++;
  return n;
}

export async function saldos(tenantId: string, agora: Date) {
  const [loja, mes] = await Promise.all([
    prisma.iaSaldoLoja.findUnique({ where: { tenantId } }),
    prisma.iaSaldoMes.findUnique({ where: { mes: mesEmSaoPaulo(agora) } }),
  ]);
  return {
    loja: { consumidoMicro: loja?.consumidoMicro ?? 0n, reservadoMicro: loja?.reservadoMicro ?? 0n },
    mes: { consumidoMicro: mes?.consumidoMicro ?? 0n, reservadoMicro: mes?.reservadoMicro ?? 0n },
  };
}
