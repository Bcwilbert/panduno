"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/sessao";
import { fornecedorPorId, modeloDe } from "@/lib/ia/catalogo";
import { salvarConfigIa, testarConexaoIa } from "@/lib/ia/config";
import { momentoDoTeste } from "@/lib/ia/textos";
import type { CampoConfig } from "@/lib/ia/regras";
import type { ResultadoTeste } from "@/lib/ia/teste-conexao";

export type ValoresForm = { fornecedor: string; modelo: string; ligada: boolean; lojas: string[]; tetoLevantamento: string; tetoMensal: string };

// A chave digitada nunca volta para a tela: nem em sucesso, nem em erro de validação.
export type EstadoSalvar = {
  ok?: boolean;
  geral?: "loja_recusada" | "endereco_livre" | "sem_cifra" | "sem_permissao" | "falhou";
  erros?: Partial<Record<CampoConfig, string>>;
  // Conta os envios, para a tela saber que chegou um resultado novo.
  envio: number;
};

export async function salvarIa(anterior: EstadoSalvar, form: FormData): Promise<EstadoSalvar> {
  const envio = anterior.envio + 1;
  let sessao;
  try {
    sessao = await exigirPermissao("ia");
  } catch {
    return { geral: "sem_permissao", envio };
  }
  const texto = (k: string) => String(form.get(k) ?? "");
  try {
    const r = await salvarConfigIa(sessao, {
      fornecedor: texto("fornecedor"),
      modelo: texto("modelo"),
      chave: texto("chave"),
      ligada: form.get("ligada") === "on",
      lojas: form.getAll("loja").map(String),
      tetoLevantamento: texto("tetoLevantamento"),
      tetoMensal: texto("tetoMensal"),
      camposRecebidos: [...new Set(form.keys())].filter((k) => !k.startsWith("$ACTION")),
    });
    if (!r.ok) return { geral: r.geral, erros: r.erros, envio };
    revalidatePath("/configuracoes/ia");
    return { ok: true, envio };
  } catch {
    // Só um texto fixo: o objeto de erro pode trazer a chave digitada (a forma única de log chega com o ticket 01).
    console.error("[ia] falha ao salvar a configuração.");
    return { geral: "falhou", envio };
  }
}

export type RespostaTeste =
  | { ok: true; resultado: ResultadoTeste; fornecedor: string; modelo: string; quando: string; por: string }
  | { ok: false; motivo: "sem_config" | "sem_cifra" | "chave_ilegivel" | "sem_permissao" | "falhou" };

export async function testarIa(): Promise<RespostaTeste> {
  let sessao;
  try {
    sessao = await exigirPermissao("ia");
  } catch {
    return { ok: false, motivo: "sem_permissao" };
  }
  try {
    const r = await testarConexaoIa(sessao);
    if (!r.ok) return r;
    revalidatePath("/configuracoes/ia");
    return {
      ok: true,
      resultado: r.resultado,
      fornecedor: fornecedorPorId(r.fornecedor)?.nome ?? r.fornecedor,
      modelo: modeloDe(r.fornecedor, r.modelo)?.nome ?? r.modelo,
      quando: momentoDoTeste(r.em),
      por: r.por,
    };
  } catch {
    console.error("[ia] falha ao testar a conexão.");
    return { ok: false, motivo: "falhou" };
  }
}
