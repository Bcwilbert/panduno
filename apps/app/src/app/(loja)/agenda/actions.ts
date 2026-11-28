"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { adicionarExcecao, alternarAgenda, atualizarAgenda, criarAgenda, removerExcecao, type EntradaAgenda } from "@/lib/loja/agenda";

function entradaDe(form: FormData): Omit<EntradaAgenda, "templateId"> {
  const recorrencia = String(form.get("recorrencia") ?? "DIARIA");
  return {
    recorrencia: recorrencia === "PONTUAL" || recorrencia === "SEMANAL" ? recorrencia : "DIARIA",
    diasSemana: form.getAll("dia").map((d) => Number(d)),
    dataPontual: String(form.get("dataPontual") ?? ""),
    inicioHora: String(form.get("inicioHora") ?? ""),
    prazoHora: String(form.get("prazoHora") ?? ""),
    responsavelId: String(form.get("responsavelId") ?? ""),
    inicioVigencia: String(form.get("inicioVigencia") ?? ""),
    fimVigencia: String(form.get("fimVigencia") ?? ""),
  };
}

export async function criar(_: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await criarAgenda(await exigirLoja(), { templateId: String(form.get("templateId") ?? ""), ...entradaDe(form) });
    revalidatePath("/agenda");
  });
}

export async function atualizar(id: string, _: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await atualizarAgenda(await exigirLoja(), id, entradaDe(form));
    revalidatePath("/agenda");
  });
}

export async function alternar(id: string): Promise<void> {
  await alternarAgenda(await exigirLoja(), id);
  revalidatePath("/agenda");
}

export async function excecao(id: string, _: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await adicionarExcecao(await exigirLoja(), id, String(form.get("data") ?? ""), String(form.get("motivo") ?? ""));
    revalidatePath("/agenda");
  });
}

export async function tirarExcecao(id: string, excecaoId: string): Promise<void> {
  await removerExcecao(await exigirLoja(), id, excecaoId);
  revalidatePath("/agenda");
}
