import type { Prisma } from "@/generated/prisma/client";
import type { LeadStatus } from "@/generated/prisma/enums";

export const STATUS_LEAD: { valor: LeadStatus; rotulo: string }[] = [
  { valor: "NOVO", rotulo: "Novo" },
  { valor: "CONTATADO", rotulo: "Contatado" },
  { valor: "QUALIFICADO", rotulo: "Qualificado" },
  { valor: "CONVERTIDO", rotulo: "Convertido" },
  { valor: "DESCARTADO", rotulo: "Descartado" },
];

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
