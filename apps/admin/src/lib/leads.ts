import type { Prisma } from "@/generated/prisma/client";
import type { LeadStatus } from "@/generated/prisma/enums";
import type { Tom } from "@/components/pill";

export const STATUS_LEAD: { valor: LeadStatus; rotulo: string; tom: Tom }[] = [
  { valor: "NOVO", rotulo: "Novo", tom: "mel" },
  { valor: "EM_CONTATO", rotulo: "Em contato", tom: "neutro" },
  { valor: "DEMO_MARCADA", rotulo: "Demonstração marcada", tom: "verde" },
  { valor: "DEMO_FEITA", rotulo: "Demonstração feita", tom: "verde" },
  { valor: "CONVERTIDO", rotulo: "Convertido", tom: "verde" },
  { valor: "PERDIDO", rotulo: "Perdido", tom: "bege" },
];

// Status em que o lead ainda está andando (os dois últimos encerram a conversa).
export const STATUS_ABERTOS: LeadStatus[] = ["NOVO", "EM_CONTATO", "DEMO_MARCADA", "DEMO_FEITA"];

export const STATUS_VALORES = STATUS_LEAD.map((s) => s.valor);

export function formatarWhatsapp(d: string) {
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

export function formatarData(d: Date) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(d);
}

export function filtroLeads(q: string, status: string): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = {};
  if ((STATUS_VALORES as string[]).includes(status)) where.status = status as LeadStatus;
  const termo = q.trim();
  if (termo) {
    const digitos = termo.replace(/\D/g, "");
    where.OR = [
      { nome: { contains: termo, mode: "insensitive" } },
      { restaurante: { contains: termo, mode: "insensitive" } },
      ...(digitos.length >= 3 ? [{ whatsapp: { contains: digitos } }] : []),
    ];
  }
  return where;
}
