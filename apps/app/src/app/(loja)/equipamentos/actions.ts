"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { alternarEquipamento, criarEquipamento } from "@/lib/loja/equipamentos";

export async function criar(_: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    const setor = String(form.get("setor") ?? "");
    await criarEquipamento(await exigirLoja(), { nome: String(form.get("nome") ?? ""), categoria: String(form.get("categoria") ?? ""), sectorId: setor || null });
    revalidatePath("/equipamentos");
  });
}

export async function alternar(id: string) {
  await agir(async () => {
    await alternarEquipamento(await exigirLoja(), id);
    revalidatePath("/equipamentos");
  });
}

// Mesma ação de alternar, no formato dos formulários de diálogo (devolve o estado e fecha o diálogo ao concluir).
export async function alternarNoDialogo(id: string): Promise<Estado> {
  return agir(async () => {
    await alternarEquipamento(await exigirLoja(), id);
    revalidatePath("/equipamentos");
  });
}
