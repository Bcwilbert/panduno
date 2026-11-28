import { prisma } from "@/lib/db";
import { enviarEmail, montarConvite, type CorpoConvite } from "@/lib/email";

// Esvazia a outbox de e-mails. Só envia se EMAIL_ENVIO_ATIVO=true (padrão: desligado, a mensagem fica na fila).
// O corpo traz o link com o token em claro: depois do envio ele é apagado.
export async function enviarPendentes(limite = 20): Promise<{ enviados: number; falhas: number; retidos: number }> {
  if (process.env.EMAIL_ENVIO_ATIVO !== "true") return { enviados: 0, falhas: 0, retidos: await prisma.emailOutbox.count({ where: { status: "PENDENTE" } }) };
  let enviados = 0;
  let falhas = 0;
  const lote = await prisma.$transaction(async (tx) => {
    const ids = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "EmailOutbox" WHERE status = 'PENDENTE' ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT ${limite}`;
    return tx.emailOutbox.findMany({ where: { id: { in: ids.map((i) => i.id) } } });
  });
  for (const m of lote) {
    const conteudo = montarConvite(JSON.parse(m.corpo) as CorpoConvite);
    const r = await enviarEmail({ para: m.para, assunto: m.assunto, ...conteudo });
    if (r === "enviado") {
      await prisma.emailOutbox.update({ where: { id: m.id }, data: { status: "ENVIADO", enviadoEm: new Date(), corpo: "{}", tentativas: { increment: 1 } } });
      enviados++;
    } else {
      const tentativas = m.tentativas + 1;
      await prisma.emailOutbox.update({
        where: { id: m.id },
        data: { tentativas, status: tentativas >= 5 ? "FALHOU" : "PENDENTE", ultimoErro: r === "nao_configurado" ? "SMTP não configurado" : "falha no envio" },
      });
      falhas++;
    }
  }
  return { enviados, falhas, retidos: 0 };
}
