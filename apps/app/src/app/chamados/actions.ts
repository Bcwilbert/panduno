"use server";

import { revalidatePath } from "next/cache";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { marcarComoLido } from "@/lib/chamados/servico";

// Abrir a conversa zera o "resposta nova" de quem abriu o chamado (o titular que só acompanha não zera o do outro).
export async function marcarLidoAction(id: string) {
  const autor = await autorDoSuporte();
  if (!autor) return;
  await marcarComoLido(autor, id);
  revalidatePath("/", "layout");
}
