import { Prisma } from "@/generated/tenant/client";
import type { BancoLoja } from "@/lib/tenant/pool";
import { congelarItens } from "@/lib/checklists/aplicabilidade";
import { gerarOcorrencias, type RegraAgenda } from "@/lib/checklists/tempo";

// O coração do turno (PRD 10): transforma agenda em ocorrências, abre as janelas e marca atrasos.
// Tudo idempotente: pode rodar duas vezes seguidas, em dois workers ao mesmo tempo ou depois de uma queda,
// e o resultado é o mesmo. A chave única (agenda, instante previsto) é quem garante "uma ocorrência por horário".

const HORIZONTE_MS = 36 * 3_600_000;
const RETROATIVO_MS = 7 * 86_400_000;

export type ResultadoMaterializacao = { criadas: number; abertas: number; atrasadas: number };

async function proximoCodigo(db: Prisma.TransactionClient): Promise<string> {
  const r = await db.$queryRaw<{ value: string }[]>`
    INSERT INTO "TenantSetting" ("key", "value", "updatedAt") VALUES ('seq_execucao', '1', now())
    ON CONFLICT ("key") DO UPDATE SET "value" = (("TenantSetting"."value")::int + 1)::text, "updatedAt" = now()
    RETURNING "value"`;
  return `CHK-${String(r[0].value).padStart(3, "0")}`;
}

export async function materializarLoja(db: BancoLoja, agora: Date = new Date()): Promise<ResultadoMaterializacao> {
  const resultado: ResultadoMaterializacao = { criadas: 0, abertas: 0, atrasadas: 0 };

  // 1. Ocorrências previstas. Só agendas ativas, de modelo ativo e com versão publicada geram tarefa.
  const agendas = await db.schedule.findMany({
    where: { ativa: true, template: { estado: "ATIVO", versoes: { some: { publicadaEm: { not: null } } } } },
    include: { excecoes: { select: { data: true } } },
  });
  for (const a of agendas) {
    const regra: RegraAgenda = {
      recorrencia: a.recorrencia,
      diasSemana: a.diasSemana,
      dataPontual: a.dataPontual,
      inicioHora: a.inicioHora,
      prazoHora: a.prazoHora,
      fuso: a.fuso,
      inicioVigencia: a.inicioVigencia,
      fimVigencia: a.fimVigencia,
      excecoes: a.excecoes.map((e) => e.data),
    };
    // Depois de uma interrupção, as faltantes são criadas (até 7 dias para trás), mas nunca as que já tinham
    // vencido quando a agenda nasceu.
    const de = new Date(agora.getTime() - RETROATIVO_MS);
    const ocorrencias = gerarOcorrencias(regra, de, new Date(agora.getTime() + HORIZONTE_MS)).filter((o) => o.prazo.getTime() > a.createdAt.getTime());
    if (ocorrencias.length === 0) continue;
    const r = await db.execution.createMany({
      data: ocorrencias.map((o) => ({
        scheduleId: a.id,
        sectorId: a.sectorId,
        diaOperacional: o.diaOperacional,
        fuso: a.fuso,
        previstoEm: o.inicio,
        prazoEm: o.prazo,
        responsavelId: a.responsavelId,
        estado: "PREVISTA" as const,
      })),
      skipDuplicates: true,
    });
    resultado.criadas += r.count;
  }

  // 2. Abre as janelas: congela a versão publicada MAIS RECENTE neste instante, com equipamentos e aplicabilidade.
  const devidas = await db.execution.findMany({
    where: { estado: "PREVISTA", previstoEm: { lte: agora } },
    include: { schedule: { include: { template: { include: { versoes: { where: { publicadaEm: { not: null } }, orderBy: { numero: "desc" }, take: 1, include: { itens: true } } } } } } },
    orderBy: { previstoEm: "asc" },
  });
  for (const e of devidas) {
    const sched = e.schedule;
    // Agenda pausada, modelo arquivado ou sem versão publicada: a reserva some, sem abrir nada.
    if (!sched || !sched.ativa || sched.template.estado !== "ATIVO" || sched.template.versoes.length === 0) {
      await db.execution.deleteMany({ where: { id: e.id, estado: "PREVISTA" } });
      continue;
    }
    const versao = sched.template.versoes[0];
    const equipamentos = await db.equipment.findMany({ where: { sectorId: e.sectorId, ativo: true }, select: { id: true, nome: true, categoria: true, ativo: true } });
    const itens = congelarItens(
      versao.itens.map((i) => ({ ...i, minimo: i.minimo?.toString() ?? null, maximo: i.maximo?.toString() ?? null })),
      equipamentos,
    );
    const abriu = await db.$transaction(async (tx) => {
      const codigo = await proximoCodigo(tx);
      const r = await tx.execution.updateMany({
        where: { id: e.id, estado: "PREVISTA" },
        data: { estado: "ABERTA", abertaEm: agora, templateVersionId: versao.id, nomeModelo: versao.nome, versaoModelo: versao.numero, codigo },
      });
      if (r.count === 0) throw new CorridaPerdida();
      await tx.snapshotItem.createMany({
        data: itens.map((i) => ({
          executionId: e.id,
          sourceItemId: i.sourceItemId,
          ordem: i.ordem,
          nome: i.nome,
          equipmentId: i.equipmentId,
          equipamentoNome: i.equipamentoNome,
          titulo: i.titulo,
          instrucao: i.instrucao,
          tipo: i.tipo,
          exigencia: i.exigencia,
          unidade: i.unidade,
          casas: i.casas,
          minimo: i.minimo == null ? null : new Prisma.Decimal(i.minimo),
          maximo: i.maximo == null ? null : new Prisma.Decimal(i.maximo),
          esperada: i.esperada,
          opcoes: i.opcoes,
          opcoesAceitas: i.opcoesAceitas,
          revisaoHumana: i.revisaoHumana,
          fotoMin: i.fotoMin,
          fotoMax: i.fotoMax,
          fotoInstrucao: i.fotoInstrucao,
          aplicavel: i.aplicavel,
          motivoInaplicavel: i.motivoInaplicavel,
        })),
      });
      return true;
    }).catch((err) => {
      if (err instanceof CorridaPerdida) return false;
      throw err;
    });
    if (abriu) resultado.abertas++;
  }

  // 3. Atraso: aberta ou em execução depois do prazo. O instante registrado é o do próprio prazo (a janela efetiva),
  // mesmo que o worker só tenha voltado horas depois.
  const atrasadas = await db.$executeRaw`
    UPDATE "Execution" SET "atrasadaEm" = "prazoEm", "updatedAt" = now()
     WHERE "estado" IN ('ABERTA', 'EM_EXECUCAO') AND "prazoEm" <= ${agora} AND "atrasadaEm" IS NULL`;
  resultado.atrasadas = Number(atrasadas);
  return resultado;
}

class CorridaPerdida extends Error {}
