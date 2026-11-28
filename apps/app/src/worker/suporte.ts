// Ponte dos chamados de suporte entre o banco de identidade (onde o app grava) e o Center (onde a equipe responde).
// Idempotente de ponta a ponta: os ids são os mesmos nos dois lados e toda cópia é INSERT ... ON CONFLICT DO NOTHING,
// então rodar o ciclo duas vezes, ou cair no meio dele, nunca duplica nada.
//   1. identidade -> Center: chamado novo, mensagens e prints do cliente (e o status, se o do cliente for mais recente).
//   2. Center -> identidade: mensagens da equipe e o status (se o da equipe for mais recente).
// Quem mudou o status por último vence, comparando `statusAtualizadoEm`.
import { prisma } from "@/lib/db";
import type { StatusChamado } from "@/generated/identity/enums";
import { centro } from "./centro";

const LOTE = 25;

// Datas vão como texto ISO e voltam como timestamptz UTC: não dependem do fuso do processo (as colunas são timestamp sem fuso).
const NO_BANCO = (n: number) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;

export type ResultadoSuporte = { enviados: number; mensagensEnviadas: number; recebidas: number; erros: string[] };

export async function sincronizarSuporte(): Promise<ResultadoSuporte> {
  const r: ResultadoSuporte = { enviados: 0, mensagensEnviadas: 0, recebidas: 0, erros: [] };
  await levarParaCentro(r);
  await trazerDoCentro(r);
  return r;
}

async function levarParaCentro(r: ResultadoSuporte) {
  const pendentes = await prisma.supportTicket.findMany({ where: { pendenteParaCentro: true }, orderBy: { atualizadoEm: "asc" }, take: LOTE });
  for (const t of pendentes) {
    try {
      const mensagens = await prisma.supportMessage.findMany({
        where: { ticketId: t.id, autor: "CLIENTE", sincronizadoEm: null },
        orderBy: { criadoEm: "asc" },
        include: { anexos: { orderBy: { criadoEm: "asc" } } },
      });
      const c = await centro().connect();
      try {
        await c.query("BEGIN");
        const cab = await c.query(
          `INSERT INTO "SupportTicket" (id, numero, "tenantId", "identityId", "nomeAutor", "emailAutor", "papelAutor", "nomeLoja", tipo, assunto, pagina,
                                        "userAgent", viewport, status, "statusAtualizadoEm", "criadoEm", "atualizadoEm")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::"TipoChamado", $10, $11, $12, $13, $14::"StatusChamado", ${NO_BANCO(15)}, ${NO_BANCO(16)}, ${NO_BANCO(17)})
           ON CONFLICT (id) DO UPDATE SET
             status = CASE WHEN EXCLUDED."statusAtualizadoEm" > "SupportTicket"."statusAtualizadoEm" THEN EXCLUDED.status ELSE "SupportTicket".status END,
             "statusAtualizadoEm" = GREATEST(EXCLUDED."statusAtualizadoEm", "SupportTicket"."statusAtualizadoEm"),
             "atualizadoEm" = GREATEST(EXCLUDED."atualizadoEm", "SupportTicket"."atualizadoEm")
           RETURNING (xmax = 0) AS novo`,
          [
            t.id, t.numero, t.tenantId, t.identityId, t.nomeAutor, t.emailAutor, t.papelAutor, t.nomeLoja, t.tipo, t.assunto, t.pagina, t.userAgent, t.viewport, t.status,
            t.statusAtualizadoEm.toISOString(), t.criadoEm.toISOString(), t.atualizadoEm.toISOString(),
          ],
        );
        let novidade = cab.rows[0]?.novo === true;
        for (const m of mensagens) {
          const ins = await c.query(
            `INSERT INTO "SupportMessage" (id, "ticketId", autor, "nomeAutor", texto, "criadoEm", "sincronizadoEm")
             VALUES ($1, $2, 'CLIENTE', $3, $4, ${NO_BANCO(5)}, now() AT TIME ZONE 'UTC') ON CONFLICT (id) DO NOTHING`,
            [m.id, t.id, m.nomeAutor, m.texto, m.criadoEm.toISOString()],
          );
          if (ins.rowCount) novidade = true;
          for (const a of m.anexos) {
            await c.query(
              `INSERT INTO "SupportAttachment" (id, "messageId", mime, tamanho, largura, altura, bytes, "criadoEm")
               VALUES ($1, $2, $3, $4, $5, $6, $7, ${NO_BANCO(8)}) ON CONFLICT (id) DO NOTHING`,
              [a.id, m.id, a.mime, a.tamanho, a.largura, a.altura, Buffer.from(a.bytes), a.criadoEm.toISOString()],
            );
          }
        }
        // Chamado novo ou mensagem nova do cliente: a equipe ainda não viu.
        if (novidade) await c.query(`UPDATE "SupportTicket" SET "lidoPelaEquipeEm" = NULL WHERE id = $1`, [t.id]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK").catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
      const agora = new Date();
      if (mensagens.length) await prisma.supportMessage.updateMany({ where: { id: { in: mensagens.map((m) => m.id) } }, data: { sincronizadoEm: agora } });
      // Só baixa a bandeira se ninguém mexeu no chamado enquanto a cópia rodava; senão o próximo ciclo copia o resto.
      await prisma.supportTicket.updateMany({ where: { id: t.id, atualizadoEm: t.atualizadoEm }, data: { pendenteParaCentro: false } });
      r.enviados += 1;
      r.mensagensEnviadas += mensagens.length;
    } catch (e) {
      r.erros.push(`levar ${t.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

type LinhaCentro = { id: string; status: string; statusAtualizadoEm: Date; atualizadoEm: Date };
type MensagemCentro = { id: string; nomeAutor: string; texto: string; criadoEm: Date };

async function trazerDoCentro(r: ResultadoSuporte) {
  const q = await centro().query<LinhaCentro>(
    `SELECT id, status::text AS status, "statusAtualizadoEm" AT TIME ZONE 'UTC' AS "statusAtualizadoEm", "atualizadoEm" AT TIME ZONE 'UTC' AS "atualizadoEm"
       FROM "SupportTicket" WHERE "pendenteParaApp" ORDER BY "atualizadoEm" LIMIT ${LOTE}`,
  );
  for (const t of q.rows) {
    try {
      const msgs = await centro().query<MensagemCentro>(
        `SELECT id, "nomeAutor", texto, "criadoEm" AT TIME ZONE 'UTC' AS "criadoEm" FROM "SupportMessage"
          WHERE "ticketId" = $1 AND autor = 'EQUIPE' AND "sincronizadoEm" IS NULL ORDER BY "criadoEm"`,
        [t.id],
      );
      const agora = new Date();
      const existe = await prisma.$transaction(async (tx) => {
        const local = await tx.supportTicket.findUnique({ where: { id: t.id }, select: { statusAtualizadoEm: true, atualizadoEm: true } });
        if (!local) return false;
        if (msgs.rows.length) {
          await tx.supportMessage.createMany({
            data: msgs.rows.map((m) => ({ id: m.id, ticketId: t.id, autor: "EQUIPE" as const, nomeAutor: m.nomeAutor, texto: m.texto, criadoEm: m.criadoEm, sincronizadoEm: agora })),
            skipDuplicates: true,
          });
        }
        const statusDaEquipeVence = t.statusAtualizadoEm > local.statusAtualizadoEm;
        await tx.supportTicket.update({
          where: { id: t.id },
          data: {
            ...(statusDaEquipeVence ? { status: t.status as StatusChamado, statusAtualizadoEm: t.statusAtualizadoEm } : {}),
            ...(t.atualizadoEm > local.atualizadoEm ? { atualizadoEm: t.atualizadoEm } : {}),
          },
        });
        return true;
      });
      if (!existe) throw new Error("chamado não existe no banco de identidade");
      if (msgs.rows.length) await centro().query(`UPDATE "SupportMessage" SET "sincronizadoEm" = now() AT TIME ZONE 'UTC' WHERE id = ANY($1::text[])`, [msgs.rows.map((m) => m.id)]);
      await centro().query(`UPDATE "SupportTicket" SET "pendenteParaApp" = false WHERE id = $1 AND "atualizadoEm" = ${NO_BANCO(2)}`, [t.id, t.atualizadoEm.toISOString()]);
      r.recebidas += msgs.rows.length;
    } catch (e) {
      r.erros.push(`trazer ${t.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
