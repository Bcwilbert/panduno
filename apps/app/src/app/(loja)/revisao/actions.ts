"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { decidirItem, pedirNovaFoto, registrarParecerFoto, tentarEncerrarRevisao } from "@/lib/loja/revisao";

const atualizar = () => {
  revalidatePath("/revisao");
  revalidatePath("/planos");
  revalidatePath("/checklists");
};

export async function parecer(evidenceId: string, decisao: "PASSED" | "FAILED" | "INCONCLUSIVE", motivo?: string): Promise<Estado> {
  return agir(async () => {
    await registrarParecerFoto(await exigirLoja(), evidenceId, decisao, motivo);
    atualizar();
  });
}

export async function novaFoto(itemId: string, instrucao: string): Promise<Estado> {
  return agir(async () => {
    await pedirNovaFoto(await exigirLoja(), itemId, instrucao);
    atualizar();
  });
}

export async function decidir(itemId: string, decisao: "PASSED" | "FAILED" | "INCONCLUSIVE", motivo: string): Promise<Estado> {
  return agir(async () => {
    await decidirItem(await exigirLoja(), itemId, decisao, motivo);
    atualizar();
  });
}

export async function concluir(executionId: string): Promise<Estado> {
  return agir(async () => {
    const ok = await tentarEncerrarRevisao(await exigirLoja(), executionId);
    atualizar();
    return ok ? { aviso: "Revisão encerrada." } : { aviso: "Revisão salva. Ela continua aberta: ainda há fotos sem decisão, resultados inconclusivos ou falhas sem plano de ação." };
  });
}
