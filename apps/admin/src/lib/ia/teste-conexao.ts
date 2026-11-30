// "Testar conexão" da página de IA: uma única chamada técnica mínima ao fornecedor, sem nenhum dado de loja.
// Consulta o próprio modelo escolhido (GET /v1/models/<id>), que confere a chave e o modelo sem gerar texto nem gastar.
// Erro do fornecedor vira só um tipo (chave recusada, limite, erro, demora): nem corpo nem cabeçalhos sobem daqui.
import { fornecedorPorId, type FornecedorId } from "./catalogo";

import { TEMPO_LIMITE_TESTE_MS, type ResultadoTeste } from "./resultado-teste";

export { TEMPO_LIMITE_TESTE_MS, resultadoValido, type ResultadoTeste } from "./resultado-teste";

export type Requisicao = { url: string; headers: Record<string, string>; signal: AbortSignal };
// Seam de rede: em produção é o fetch; nos testes, um fornecedor simulado que grava o que recebeu.
export type Transporte = (r: Requisicao) => Promise<{ status: number }>;

const transporteFetch: Transporte = async ({ url, headers, signal }) => {
  const r = await fetch(url, { method: "GET", headers, signal, redirect: "error", cache: "no-store" });
  // O corpo não é lido nem guardado: só o status interessa.
  await r.body?.cancel().catch(() => undefined);
  return { status: r.status };
};

export function montarRequisicao(fornecedor: FornecedorId, modelo: string, chave: string): Omit<Requisicao, "signal"> {
  const f = fornecedorPorId(fornecedor);
  if (!f) throw new Error("Fornecedor fora da lista.");
  const url = `${f.api}/v1/models/${encodeURIComponent(modelo)}`;
  if (fornecedor === "anthropic") return { url, headers: { "x-api-key": chave, "anthropic-version": "2023-06-01" } };
  return { url, headers: { authorization: `Bearer ${chave}` } };
}

export function classificarStatus(status: number): ResultadoTeste {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401 || status === 403) return "chave_recusada";
  if (status === 429) return "limite";
  return "erro";
}

export async function testarFornecedor(
  p: { fornecedor: FornecedorId; modelo: string; chave: string },
  opcoes: { transporte?: Transporte; tempoLimiteMs?: number } = {},
): Promise<ResultadoTeste> {
  const req = montarRequisicao(p.fornecedor, p.modelo, p.chave);
  const controle = new AbortController();
  const limite = opcoes.tempoLimiteMs ?? TEMPO_LIMITE_TESTE_MS;
  let estourou = false;
  const relogio = setTimeout(() => {
    estourou = true;
    controle.abort();
  }, limite);
  // O relógio também corre por fora: um transporte que ignora o sinal, ou responde depois do limite, vira "demora".
  const prazo = new Promise<never>((_, rejeitar) => controle.signal.addEventListener("abort", () => rejeitar(new Error("demora")), { once: true }));
  try {
    const { status } = await Promise.race([(opcoes.transporte ?? transporteSimuladoOuFetch())({ ...req, signal: controle.signal }), prazo]);
    if (estourou) return "demora";
    return classificarStatus(status);
  } catch {
    // Qualquer falha de rede vira só o tipo; o objeto de erro (que pode trazer a requisição) não sai daqui.
    return estourou ? "demora" : "erro";
  } finally {
    clearTimeout(relogio);
  }
}

// Fornecedor simulado para ensaio local e para o QA, ligado por IA_FORNECEDOR_SIMULADO=ligado. Nunca ligue em produção.
// Não chama a rede: o resultado sai do começo da chave colada (sim-401, sim-429, sim-500, sim-demora; o resto é ok).
export function transporteSimulado(): Transporte {
  return async ({ headers, signal }) => {
    const chave = headers["x-api-key"] ?? headers.authorization?.replace(/^Bearer /, "") ?? "";
    if (chave.startsWith("sim-demora")) {
      await new Promise((_, rejeitar) => signal.addEventListener("abort", () => rejeitar(new Error("abortado")), { once: true }));
    }
    const m = /^sim-(\d{3})/.exec(chave);
    return { status: m ? Number(m[1]) : 200 };
  };
}

export const simuladoLigado = () => process.env.IA_FORNECEDOR_SIMULADO === "ligado";

function transporteSimuladoOuFetch(): Transporte {
  return simuladoLigado() ? transporteSimulado() : transporteFetch;
}
