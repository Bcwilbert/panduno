"use server";

import { revalidatePath } from "next/cache";
import { exigirLoja } from "@/lib/loja";
import { agir, type Estado } from "@/lib/acao";
import { atualizarPessoa, convidar, reenviarConvite, removerPessoa } from "@/lib/loja/pessoas";
import type { PapelLoja } from "@/generated/identity/enums";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function convidarPessoa(_: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    const papel = texto(form, "papel");
    if (papel !== "GERENTE" && papel !== "COLABORADOR") throw new Error("papel");
    const r = await convidar(await exigirLoja(), {
      nome: texto(form, "nome"),
      email: texto(form, "email"),
      papel: papel as PapelLoja,
      revisor: form.get("revisor") === "on",
      setorIds: form.getAll("setores").map(String),
    });
    revalidatePath("/pessoas");
    return { link: r.link ?? undefined };
  });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function reenviar(inviteId: string, _: Estado): Promise<Estado> {
  return agir(async () => {
    const r = await reenviarConvite(await exigirLoja(), inviteId);
    revalidatePath("/pessoas");
    return { link: r.link ?? undefined };
  });
}

export async function atualizar(identityId: string, _: Estado, form: FormData): Promise<Estado> {
  return agir(async () => {
    await atualizarPessoa(await exigirLoja(), identityId, {
      setorIds: form.getAll("setores").map(String),
      revisor: form.has("revisor_presente") ? form.get("revisor") === "on" : undefined,
    });
    revalidatePath("/pessoas");
  });
}

export async function remover(identityId: string) {
  await agir(async () => {
    await removerPessoa(await exigirLoja(), identityId);
    revalidatePath("/pessoas");
  });
}
