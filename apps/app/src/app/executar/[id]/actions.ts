"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { assumirExecucao, ConflitoDeResposta, enviarExecucao, removerFoto, salvarResposta, type EntradaResposta } from "@/lib/loja/execucoes";

export async function assumir(id: string): Promise<Estado> {
  return agir(async () => {
    await assumirExecucao(await exigirLoja(), id);
    revalidatePath(`/executar/${id}`);
  });
}

// Um conflito não é erro de rede: devolve a versão atual para a tela mostrar "mudou em outro aparelho".
export async function salvar(id: string, itemId: string, entrada: EntradaResposta, versaoEsperada: number): Promise<Estado> {
  try {
    const r = await salvarResposta(await exigirLoja(), id, itemId, entrada, versaoEsperada);
    return { ok: true, versao: r.versao };
  } catch (e) {
    if (e instanceof ConflitoDeResposta) return { erro: e.message, conflito: true, versao: e.versaoAtual };
    return agir(async () => {
      throw e;
    });
  }
}

export async function enviar(id: string, chave: string): Promise<Estado> {
  return agir(async () => {
    await enviarExecucao(await exigirLoja(), id, chave);
    revalidatePath("/checklists");
    revalidatePath(`/executar/${id}`);
  });
}

export async function apagarFoto(id: string, itemId: string, fotoId: string): Promise<Estado> {
  return agir(async () => {
    await removerFoto(await exigirLoja(), id, itemId, fotoId);
  });
}
