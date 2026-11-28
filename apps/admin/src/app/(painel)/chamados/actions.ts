"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/sessao";
import { statusValido } from "@/lib/chamados";
import { marcarLidoPelaEquipe, mudarStatus, responderChamado } from "@/lib/chamados-dados";

// Cada ação confere o perfil de novo: o menu só esconde o link.
export async function responder(id: string, texto: string, statusDepois: string) {
  const eu = await exigirPermissao("chamados");
  if (!statusValido(statusDepois)) throw new Error("Status inválido.");
  await responderChamado(id, eu.name, texto, statusDepois);
  revalidatePath("/chamados", "layout");
}

export async function alterarStatusDoChamado(id: string, status: string) {
  await exigirPermissao("chamados");
  if (!statusValido(status)) throw new Error("Status inválido.");
  await mudarStatus(id, status);
  revalidatePath("/chamados", "layout");
}

export async function marcarLido(id: string) {
  await exigirPermissao("chamados");
  const r = await marcarLidoPelaEquipe(id);
  // O contador do menu mora no layout do painel: só refaz quando algo mudou de fato.
  if (r.count > 0) revalidatePath("/", "layout");
}
