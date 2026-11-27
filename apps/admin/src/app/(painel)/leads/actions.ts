"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { exigirSessao } from "@/lib/sessao";
import { STATUS_VALORES } from "@/lib/leads";
import type { LeadStatus } from "@/generated/prisma/enums";

export async function alterarStatus(id: string, status: string) {
  await exigirSessao();
  if (!(STATUS_VALORES as string[]).includes(status)) throw new Error("Status inválido.");
  await prisma.lead.update({ where: { id }, data: { status: status as LeadStatus } });
  revalidatePath("/leads");
  revalidatePath("/");
}

export async function salvarNotas(id: string, notas: string) {
  await exigirSessao();
  const limpo = notas.trim().slice(0, 5000);
  await prisma.lead.update({ where: { id }, data: { notas: limpo || null } });
  revalidatePath("/leads");
}
