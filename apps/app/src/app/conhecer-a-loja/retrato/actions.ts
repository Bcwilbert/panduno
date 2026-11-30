"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { itemPorId, type ItemId } from "@/lib/onboarding/dossie";
import { confirmarMudanca, confirmarRetrato, corrigirFato, descartarMudanca, voltarParaCorrigir } from "@/lib/onboarding/retrato-servico";

export async function estaCerto(): Promise<Estado> {
  const r = await agir(async () => {
    await confirmarRetrato(await exigirLoja());
  });
  // Confirmado: o resultado (pontos e sugestão) só existe a partir daqui (B9).
  if (r.ok) redirect("/conhecer-a-loja/resultado");
  return r;
}

export async function queroCorrigir() {
  await voltarParaCorrigir(await exigirLoja());
  redirect("/conhecer-a-loja");
}

// "Confirmar mudança" na folha de correção: o texto do titular vira o novo valor.
export async function confirmarCorrecao(item: string, texto: string): Promise<Estado> {
  return agir(async () => {
    await corrigirFato(await exigirLoja(), item, texto);
    revalidatePath("/conhecer-a-loja/retrato");
  });
}

export async function aceitarMudanca(item: string): Promise<Estado> {
  return agir(async () => {
    if (!itemPorId(item)) throw new Error("item");
    await confirmarMudanca(await exigirLoja(), item as ItemId);
    revalidatePath("/conhecer-a-loja/retrato");
  });
}

export async function recusarMudanca(item: string): Promise<Estado> {
  return agir(async () => {
    if (!itemPorId(item)) throw new Error("item");
    await descartarMudanca(await exigirLoja(), item as ItemId);
    revalidatePath("/conhecer-a-loja/retrato");
  });
}
