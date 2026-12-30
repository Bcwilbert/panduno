import { prisma } from "@/lib/db";
import { anotarParada, NOTA_PAROU, situacaoDoNumero, type Situacao } from "@/lib/contato";
import { inicioDoDia } from "@/lib/datas";

// Situação de cada número, olhando todos os cadastros dele, e não só os que estão na página.
export async function situacoes(numeros: string[]): Promise<Map<string, Situacao>> {
  const cadastros = await prisma.lead.findMany({
    where: { whatsapp: { in: numeros } },
    select: { whatsapp: true, status: true, notas: true },
  });
  return new Map(numeros.map((n) => [n, situacaoDoNumero(cadastros.filter((c) => c.whatsapp === n))]));
}

// "marcado" quando esta foi a primeira vez. Senão, devolve a situação que a página aberta ainda não mostrava.
export async function marcarChamado(whatsapp: string): Promise<"marcado" | "chamado" | "parou"> {
  const situacao = (await situacoes([whatsapp])).get(whatsapp)!;
  if (situacao !== "por-chamar") return situacao;
  const { count } = await prisma.lead.updateMany({
    where: { whatsapp, status: "NOVO" },
    data: { status: "EM_CONTATO", statusAtualizadoEm: new Date() },
  });
  return count ? "marcado" : "chamado";
}

export async function pararContato(whatsapp: string) {
  const cadastros = await prisma.lead.findMany({ where: { whatsapp }, select: { id: true, status: true, notas: true } });
  await prisma.$transaction(
    cadastros.map((c) =>
      prisma.lead.update({
        where: { id: c.id },
        data: {
          notas: anotarParada(c.notas),
          ...(c.status !== "PERDIDO" && { status: "PERDIDO" as const, statusAtualizadoEm: new Date() }),
        },
      }),
    ),
  );
}

// Pessoas diferentes que hoje passaram para "Em contato" ou pediram para parar (quem responde "pare" no mesmo dia
// continua contando). Não há campo com a hora da mensagem: quem avança para outro estado no mesmo dia sai da conta.
export async function chamadosHoje(agora = new Date()) {
  const pessoas = await prisma.lead.findMany({
    where: {
      statusAtualizadoEm: { gte: inicioDoDia(agora) },
      OR: [{ status: "EM_CONTATO" }, { status: "PERDIDO", notas: { contains: NOTA_PAROU } }],
    },
    distinct: ["whatsapp"],
    select: { whatsapp: true },
  });
  return pessoas.length;
}
