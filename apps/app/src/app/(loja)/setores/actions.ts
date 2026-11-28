"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { criarSetor, renomearSetor } from "@/lib/loja/setores";

export async function criar(_: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await criarSetor(await exigirLoja(), String(form.get("nome") ?? ""));
    revalidatePath("/setores");
  });
}

export async function renomear(id: string, _: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await renomearSetor(await exigirLoja(), id, String(form.get("nome") ?? ""));
    revalidatePath("/setores");
  });
}

// Atalho "Crie com um clique": mesma regra e mesma permissão de criar setor.
export async function criarRapido(nome: string): Promise<Estado> {
  return agir(async () => {
    await criarSetor(await exigirLoja(), nome);
    revalidatePath("/setores");
  });
}
