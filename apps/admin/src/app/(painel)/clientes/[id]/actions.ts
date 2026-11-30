"use server";

import { exigirPermissao } from "@/lib/sessao";
import { criarSessaoPortal } from "@/lib/portal";
import { registrarErro } from "@/lib/log";

export type ResultadoPortal = { ok: true; url: string } | { ok: false; erro: string };

export async function gerarLinkPortal(clientId: string): Promise<ResultadoPortal> {
  await exigirPermissao("clientes");
  try {
    return { ok: true, url: await criarSessaoPortal(clientId) };
  } catch (e) {
    registrarErro("[portal] falha ao criar sessão:", e);
    return { ok: false, erro: e instanceof Error ? e.message : "Não foi possível criar o link." };
  }
}
