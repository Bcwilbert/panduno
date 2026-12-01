// Cópia da configuração de IA do Center para o banco de identidade (onboarding-ia, ADR 0001).
// Só banco: lê a linha única de AiConfig no Center e grava IaConfigProjecao e a habilitação de cada loja na
// TenantProjection. A chave da API vem e vai como texto cifrado, byte a byte: o worker não tem IA_ENCRYPTION_KEY
// e nunca abre a chave. Nenhuma chamada de IA acontece aqui (o laço do worker é um só e atrasaria os turnos).
// Em produção a role panduno_worker_center só tem SELECT em "AiConfig" (infra/kvm/init-producao.sql).
import type { Pool } from "pg";
import { prisma } from "@/lib/db";
import { centro } from "./centro";

type LinhaCenter = {
  ligada: boolean;
  fornecedor: string | null;
  modelo: string | null;
  chaveCifrada: string | null;
  tetoLevantamentoCentavos: number | null;
  tetoMensalCentavos: number | null;
  lojas: unknown;
  versao_ms: string;
};

export type ResultadoIa = { configurado: boolean; copiou: boolean; lojasHabilitadas: number };

function lojasDe(v: unknown): Map<string, Date> {
  const m = new Map<string, Date>();
  if (!Array.isArray(v)) return m;
  for (const l of v) {
    if (l && typeof l.tenantId === "string") {
      const d = new Date(typeof l.desde === "string" ? l.desde : NaN);
      m.set(l.tenantId, Number.isNaN(d.getTime()) ? new Date(0) : d);
    }
  }
  return m;
}

// `pool` existe para o teste rodar com uma role restrita igual à de produção; no worker, é o pool do Center.
export async function sincronizarIa(pool: Pool = centro()): Promise<ResultadoIa> {
  const r = await pool.query<LinhaCenter>(
    `SELECT ligada, fornecedor, modelo, "chaveCifrada", "tetoLevantamentoCentavos", "tetoMensalCentavos", lojas,
            (EXTRACT(EPOCH FROM "atualizadoEm") * 1000)::bigint::text AS versao_ms
       FROM "AiConfig" WHERE id = 'principal'`,
  );
  const linha = r.rows[0];
  // Linha vazia (uma primeira gravação recusada no Center cria a linha sem nada): conta como "sem configuração", para
  // valer a reserva do app (sugestão do QA no 03).
  const vazia = !!linha && !linha.ligada && !linha.fornecedor && !linha.modelo && !linha.chaveCifrada && (!Array.isArray(linha.lojas) || linha.lojas.length === 0);
  const c = vazia ? undefined : linha;
  if (!c) {
    // Sem configuração no Center: nada fica habilitado (o app pode cair na reserva por variável de ambiente).
    const apagou = await prisma.iaConfigProjecao.deleteMany();
    await prisma.tenantProjection.updateMany({ where: { iaHabilitada: true }, data: { iaHabilitada: false, iaHabilitadaDesde: null } });
    return { configurado: false, copiou: apagou.count > 0, lojasHabilitadas: 0 };
  }

  const versaoCenter = new Date(Number(c.versao_ms));
  const atual = await prisma.iaConfigProjecao.findUnique({ where: { id: "principal" }, select: { versaoCenter: true } });
  const copiou = atual?.versaoCenter.getTime() !== versaoCenter.getTime();
  if (copiou) {
    const dados = {
      ligada: c.ligada,
      fornecedor: c.fornecedor,
      modelo: c.modelo,
      chaveCifrada: c.chaveCifrada,
      tetoLevantamentoCentavos: c.tetoLevantamentoCentavos,
      tetoMensalCentavos: c.tetoMensalCentavos,
      versaoCenter,
    };
    await prisma.iaConfigProjecao.upsert({ where: { id: "principal" }, create: { id: "principal", ...dados, verificadoEm: new Date() }, update: { ...dados, verificadoEm: new Date() } });
  } else {
    // Nada mudou: só marca que a cópia foi conferida nesta rodada (o app recusa cópia sem conferência recente).
    await prisma.iaConfigProjecao.update({ where: { id: "principal" }, data: { verificadoEm: new Date() } });
  }

  // Habilitação por loja: reflete a lista do Center em toda rodada (barato e corrige qualquer desvio), cruzada com os
  // clientes que são modelo AGORA. Cliente que deixou de ser modelo perde a IA aqui, mesmo que a lista não tenha mudado.
  const lista = lojasDe(c.lojas);
  const modelos = lista.size
    ? new Set(
        (await pool.query<{ id: string }>(`SELECT t.id FROM "TenantRegistry" t JOIN "Client" k ON k.id = t."clientId" WHERE k.modelo AND t.id = ANY($1)`, [[...lista.keys()]])).rows.map(
          (l) => l.id,
        ),
      )
    : new Set<string>();
  const lojas = new Map([...lista].filter(([id]) => modelos.has(id)));
  const ids = [...lojas.keys()];
  await prisma.tenantProjection.updateMany({ where: { iaHabilitada: true, tenantId: { notIn: ids } }, data: { iaHabilitada: false, iaHabilitadaDesde: null } });
  for (const [tenantId, desde] of lojas) {
    await prisma.tenantProjection.updateMany({ where: { tenantId, OR: [{ iaHabilitada: false }, { iaHabilitadaDesde: { not: desde } }] }, data: { iaHabilitada: true, iaHabilitadaDesde: desde } });
  }
  return { configurado: true, copiou, lojasHabilitadas: ids.length };
}
