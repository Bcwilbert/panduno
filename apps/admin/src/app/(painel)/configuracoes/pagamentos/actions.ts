"use server";

import { revalidatePath } from "next/cache";
import { apagarConfig, gravarConfig } from "@/lib/configuracoes";
import { cifraDisponivel } from "@/lib/cripto";
import { exigirPermissao } from "@/lib/sessao";
import { CHAVES_STRIPE, getStripe, lerChaveStripe, modoDaChave, type CampoStripe } from "@/lib/stripe";

export type Estado = { ok?: boolean; erro?: string };

const REGRAS: Record<CampoStripe, { prefixo: RegExp; dica: string; rotulo: string }> = {
  publicavel: { prefixo: /^pk_(test|live)_/, dica: "começa com pk_test_ ou pk_live_", rotulo: "Chave publicável" },
  secreta: { prefixo: /^(sk|rk[a-z]*)_(test|live)_/, dica: "começa com sk_/rk_ e test_/live_", rotulo: "Chave secreta" },
  webhook: { prefixo: /^whsec_/, dica: "começa com whsec_", rotulo: "Segredo do webhook" },
};

// Campo em branco = mantém o que já está salvo. Nunca devolvemos segredo para a tela.
export async function salvarChaves(_: Estado, form: FormData): Promise<Estado> {
  await exigirPermissao("pagamentos");
  if (!cifraDisponivel()) return { erro: "SETTINGS_ENCRYPTION_KEY não está configurada no servidor." };

  const novos: Partial<Record<CampoStripe, string>> = {};
  for (const campo of Object.keys(CHAVES_STRIPE) as CampoStripe[]) {
    const v = String(form.get(campo) ?? "").trim();
    if (!v) continue;
    if (!REGRAS[campo].prefixo.test(v)) return { erro: `${REGRAS[campo].rotulo} inválida: ${REGRAS[campo].dica}.` };
    novos[campo] = v;
  }
  if (Object.keys(novos).length === 0) return { erro: "Preencha pelo menos um campo." };

  const secreta = novos.secreta ?? (await lerChaveStripe("secreta"))?.valor;
  const publicavel = novos.publicavel ?? (await lerChaveStripe("publicavel"))?.valor;
  if (secreta && publicavel && modoDaChave(secreta) !== modoDaChave(publicavel)) {
    return { erro: "A chave secreta e a publicável são de modos diferentes (teste x produção)." };
  }

  for (const [campo, valor] of Object.entries(novos) as [CampoStripe, string][]) {
    await gravarConfig(CHAVES_STRIPE[campo].setting, valor);
  }
  revalidatePath("/configuracoes/pagamentos");
  return { ok: true };
}

export async function removerChave(campo: CampoStripe) {
  await exigirPermissao("pagamentos");
  if (!(campo in CHAVES_STRIPE)) throw new Error("Campo inválido.");
  await apagarConfig(CHAVES_STRIPE[campo].setting);
  revalidatePath("/configuracoes/pagamentos");
}

export type ResultadoTeste = { ok: boolean; mensagem: string };

export async function testarConexao(): Promise<ResultadoTeste> {
  await exigirPermissao("pagamentos");
  try {
    const stripe = await getStripe();
    // Leitura barata que uma chave restrita de cobrança costuma poder fazer.
    await stripe.products.list({ limit: 1 });
    const modo = modoDaChave((await lerChaveStripe("secreta"))!.valor);
    return { ok: true, mensagem: `Conexão ok com a Stripe (modo ${modo === "producao" ? "produção" : "teste"}).` };
  } catch (e) {
    return { ok: false, mensagem: e instanceof Error ? e.message : "Falha ao conectar com a Stripe." };
  }
}
