"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { exigirPermissao } from "@/lib/sessao";
import { STATUS_VALORES } from "@/lib/leads";
import { anotarParada, pediuParaParar } from "@/lib/contato";
import { marcarChamado, pararContato } from "@/lib/contato-dados";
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

async function numeroDoLead(id: string) {
  const lead = await prisma.lead.findUnique({ where: { id }, select: { whatsapp: true } });
  if (!lead) throw new Error("Lead não encontrado.");
  return lead.whatsapp;
}

export async function chamarNoWhatsapp(id: string) {
  await exigirPermissao("leads");
  const resultado = await marcarChamado(await numeroDoLead(id));
  if (resultado === "marcado") {
    revalidatePath("/leads");
    revalidatePath("/");
  }
  return resultado;
}

export async function pediuParar(id: string) {
  await exigirPermissao("leads");
  await pararContato(await numeroDoLead(id));
  revalidatePath("/leads");
  revalidatePath("/");
}

// `anterior` é a nota que estava na tela. Uma aba aberta antes do "Pediu para parar" não pode apagar essa marca.
export async function salvarNotas(id: string, notas: string, anterior: string) {
  await exigirPermissao("leads");
  const atual = await prisma.lead.findUnique({ where: { id }, select: { notas: true } });
  const manterParada = pediuParaParar(atual?.notas ?? null) && !pediuParaParar(anterior);
  const limpo = (manterParada ? anotarParada(notas.trim()) : notas.trim()).slice(0, 5000);
  await prisma.lead.update({ where: { id }, data: { notas: limpo || null } });
  revalidatePath("/leads");
}
