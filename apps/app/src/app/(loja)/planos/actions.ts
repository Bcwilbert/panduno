"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { abrirAcao, devolverAcao, enviarCorrecao, iniciarAcao, reatribuirAcao, verificarAcao } from "@/lib/loja/acoes";

const atualizar = () => {
  revalidatePath("/planos");
  revalidatePath("/revisao");
  revalidatePath("/checklists");
};

export async function abrir(_: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    const [execucaoId, itemId] = String(form.get("alvo") ?? "").split("|");
    const prazo = new Date(`${String(form.get("prazoData") ?? "")}T${String(form.get("prazoHora") ?? "")}:00${String(form.get("fuso") ?? "-03:00")}`);
    const r = await abrirAcao(await exigirLoja(), { execucaoId, itemId, responsavelId: String(form.get("responsavelId") ?? ""), prazoEm: prazo, problema: String(form.get("problema") ?? ""), causa: String(form.get("causa") ?? "") });
    atualizar();
    return r.jaExistia ? { aviso: "Esse item já tinha um plano de ação: abri o que já existe.", id: r.id } : { id: r.id };
  });
}

export async function iniciar(id: string, versao: number): Promise<Estado> {
  return agir(async () => {
    await iniciarAcao(await exigirLoja(), id, versao);
    atualizar();
  });
}

export async function enviarProva(id: string, provaId: string, intervencao: string, chave: string, versao: number): Promise<Estado> {
  return agir(async () => {
    await enviarCorrecao(await exigirLoja(), id, { provaId, intervencao, chave, versao });
    atualizar();
  });
}

export async function devolver(id: string, motivo: string, versao: number): Promise<Estado> {
  return agir(async () => {
    await devolverAcao(await exigirLoja(), id, motivo, versao);
    atualizar();
  });
}

export async function verificar(id: string, versao: number): Promise<Estado> {
  return agir(async () => {
    await verificarAcao(await exigirLoja(), id, versao);
    atualizar();
  });
}

export async function reatribuir(id: string, _: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await reatribuirAcao(await exigirLoja(), id, String(form.get("responsavelId") ?? ""), String(form.get("motivo") ?? ""));
    atualizar();
  });
}
