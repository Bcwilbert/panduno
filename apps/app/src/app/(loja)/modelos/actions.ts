"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import type { ModeloEditavel } from "@/lib/checklists/modelo";
import { arquivarModelo, criarModelo, duplicarModelo, publicarModelo, salvarRascunho } from "@/lib/loja/modelos";

export async function criar(_: Estado, form: FormData): Promise<Estado> {
  let id = "";
  const r = await agir(async () => {
    const t = await criarModelo(await exigirLoja(), { nome: String(form.get("nome") ?? ""), setorId: String(form.get("setor") ?? "") });
    id = t.id;
  });
  if (r.ok) redirect(`/modelos/${id}`);
  return r;
}

export async function salvar(id: string, modelo: ModeloEditavel): Promise<Estado> {
  return agir(async () => {
    const { versao } = await salvarRascunho(await exigirLoja(), id, modelo);
    revalidatePath("/modelos");
    return { versao };
  });
}

export async function publicar(id: string, modelo: ModeloEditavel): Promise<Estado> {
  return agir(async () => {
    const { versao } = await publicarModelo(await exigirLoja(), id, modelo);
    revalidatePath("/modelos");
    revalidatePath(`/modelos/${id}`);
    return { versao };
  });
}

export async function duplicar(id: string): Promise<void> {
  const ctx = await exigirLoja();
  const copia = await duplicarModelo(ctx, id);
  revalidatePath("/modelos");
  redirect(`/modelos/${copia.id}`);
}

export async function arquivar(id: string): Promise<Estado> {
  return agir(async () => {
    await arquivarModelo(await exigirLoja(), id);
    revalidatePath("/modelos");
    revalidatePath("/agenda");
  });
}
