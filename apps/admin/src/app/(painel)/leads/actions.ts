"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { exigirPermissao } from "@/lib/sessao";
import { STATUS_VALORES } from "@/lib/leads";
import { deInputLocal } from "@/lib/datas";
import type { LeadStatus } from "@/generated/prisma/enums";

export async function alterarStatus(id: string, status: string) {
  await exigirPermissao("leads");
  if (!(STATUS_VALORES as string[]).includes(status)) throw new Error("Status inválido.");
  const atual = await prisma.lead.findUnique({ where: { id }, select: { status: true } });
  if (!atual) throw new Error("Lead não encontrado.");
  if (atual.status !== status) {
    await prisma.lead.update({ where: { id }, data: { status: status as LeadStatus, statusAtualizadoEm: new Date() } });
  }
  revalidatePath("/leads");
  revalidatePath("/");
}

export async function salvarDemo(id: string, valor: string) {
  await exigirPermissao("leads");
  const data = valor ? deInputLocal(valor) : null;
  if (valor && !data) throw new Error("Data da demonstração inválida.");
  await prisma.lead.update({ where: { id }, data: { demoEm: data } });
  revalidatePath("/leads");
  revalidatePath("/");
}

export async function salvarNotas(id: string, notas: string) {
  await exigirPermissao("leads");
  const limpo = notas.trim().slice(0, 5000);
  await prisma.lead.update({ where: { id }, data: { notas: limpo || null } });
  revalidatePath("/leads");
}
