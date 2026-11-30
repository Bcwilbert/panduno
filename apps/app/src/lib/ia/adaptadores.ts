// Interface única de IA e um adaptador por fornecedor (onboarding-ia, ticket 04). Quem chama não sabe qual fornecedor
// está por trás: troca no Center = outro adaptador na chamada seguinte, com o mesmo comportamento.
// Erro do fornecedor vira ErroIa (só o tipo e o status HTTP): corpo, cabeçalhos e a chave nunca saem daqui.
import { readFileSync, writeFileSync } from "node:fs";
import { fornecedorPorId, type FornecedorId } from "./catalogo";
import { LIMITES } from "./limites";

export type Papel = "user" | "assistant";
export type Mensagem = { papel: Papel; texto: string };

export type PedidoIa = {
  chave: string;
  modelo: string;
  sistema: string;
  mensagens: Mensagem[];
  maxTokensSaida: number;
  // "json": o fornecedor é instruído a responder só um objeto JSON (quem chama valida com zod).
  formato: "texto" | "json";
  signal: AbortSignal;
};

export type RespostaIa = { texto: string; tokensEntrada: number; tokensSaida: number };

export interface AdaptadorIa {
  readonly fornecedor: FornecedorId | "simulado";
  gerar(p: PedidoIa): Promise<RespostaIa>;
}

export type TipoErroIa = "chave_recusada" | "limite" | "erro" | "demora" | "resposta_invalida";

export class ErroIa extends Error {
  readonly tipo: TipoErroIa;
  readonly status: number | null;
  constructor(tipo: TipoErroIa, status: number | null = null) {
    super(`fornecedor de IA: ${tipo}`);
    this.name = "ErroIa";
    this.tipo = tipo;
    this.status = status;
  }
}

export const erroDoStatus = (status: number): ErroIa =>
  new ErroIa(status === 401 || status === 403 ? "chave_recusada" : status === 429 ? "limite" : "erro", status);

// Seam de rede: em produção é o fetch; nos testes, respostas gravadas ou um transporte que grava o que recebeu.
export type RequisicaoHttp = { url: string; headers: Record<string, string>; corpo: string; signal: AbortSignal };
export type RespostaHttp = { status: number; corpo: string };
export type TransporteIa = (r: RequisicaoHttp) => Promise<RespostaHttp>;

export const transporteFetch: TransporteIa = async ({ url, headers, corpo, signal }) => {
  const r = await fetch(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: corpo, signal, redirect: "error", cache: "no-store" });
  if (!r.ok) {
    // O corpo do erro não é lido: só o status interessa (e o corpo pode ecoar o que foi enviado).
    await r.body?.cancel().catch(() => undefined);
    return { status: r.status, corpo: "" };
  }
  const leitor = r.body?.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  while (leitor) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITES.respostaMaxBytes) {
      await leitor.cancel().catch(() => undefined);
      throw new ErroIa("resposta_invalida", r.status);
    }
    partes.push(value);
  }
  return { status: r.status, corpo: Buffer.concat(partes).toString("utf8") };
};

function lerJson(corpo: string): Record<string, unknown> {
  if (corpo.length > LIMITES.respostaMaxBytes) throw new ErroIa("resposta_invalida");
  try {
    const v = JSON.parse(corpo);
    if (v && typeof v === "object") return v as Record<string, unknown>;
  } catch {
    // cai no erro abaixo, sem carregar o corpo
  }
  throw new ErroIa("resposta_invalida");
}

const inteiroOuZero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const INSTRUCAO_JSON = "\n\nResponda somente com um objeto JSON válido, sem texto antes ou depois.";

export function adaptadorAnthropic(transporte: TransporteIa = transporteFetch): AdaptadorIa {
  const api = fornecedorPorId("anthropic")!.api;
  return {
    fornecedor: "anthropic",
    async gerar(p) {
      const corpo = JSON.stringify({
        model: p.modelo,
        max_tokens: p.maxTokensSaida,
        // Esforço baixo: o raciocínio conta em max_tokens e, no padrão, cortaria ou esvaziaria a resposta (limites.ts).
        output_config: { effort: LIMITES.esforcoRaciocinio },
        system: p.formato === "json" ? p.sistema + INSTRUCAO_JSON : p.sistema,
        messages: p.mensagens.map((m) => ({ role: m.papel, content: m.texto })),
      });
      const r = await transporte({ url: `${api}/v1/messages`, headers: { "x-api-key": p.chave, "anthropic-version": "2026-10-21" }, corpo, signal: p.signal });
      if (r.status < 200 || r.status >= 300) throw erroDoStatus(r.status);
      const j = lerJson(r.corpo);
      const blocos = Array.isArray(j.content) ? (j.content as { type?: unknown; text?: unknown }[]) : [];
      const texto = blocos.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text as string).join("");
      const uso = (j.usage ?? {}) as Record<string, unknown>;
      if (!texto) throw new ErroIa("resposta_invalida", r.status);
      return { texto, tokensEntrada: inteiroOuZero(uso.input_tokens), tokensSaida: inteiroOuZero(uso.output_tokens) };
    },
  };
}

export function adaptadorOpenAi(transporte: TransporteIa = transporteFetch): AdaptadorIa {
  const api = fornecedorPorId("openai")!.api;
  return {
    fornecedor: "openai",
    async gerar(p) {
      const corpo = JSON.stringify({
        model: p.modelo,
        max_completion_tokens: p.maxTokensSaida,
        // Esforço baixo pelo mesmo motivo; o gpt-6.2-sol recusa "none" (limites.ts).
        reasoning_effort: LIMITES.esforcoRaciocinio,
        messages: [{ role: "system", content: p.formato === "json" ? p.sistema + INSTRUCAO_JSON : p.sistema }, ...p.mensagens.map((m) => ({ role: m.papel, content: m.texto }))],
        ...(p.formato === "json" ? { response_format: { type: "json_object" } } : {}),
      });
      const r = await transporte({ url: `${api}/v1/chat/completions`, headers: { authorization: `Bearer ${p.chave}` }, corpo, signal: p.signal });
      if (r.status < 200 || r.status >= 300) throw erroDoStatus(r.status);
      const j = lerJson(r.corpo);
      const escolha = Array.isArray(j.choices) ? (j.choices[0] as { message?: { content?: unknown } } | undefined) : undefined;
      const texto = typeof escolha?.message?.content === "string" ? escolha.message.content : "";
      const uso = (j.usage ?? {}) as Record<string, unknown>;
      if (!texto) throw new ErroIa("resposta_invalida", r.status);
      return { texto, tokensEntrada: inteiroOuZero(uso.prompt_tokens), tokensSaida: inteiroOuZero(uso.completion_tokens) };
    },
  };
}

// Fornecedor simulado: testes, ensaio local e QA (IA_FORNECEDOR_SIMULADO=ligado). Nunca chama a rede.
// Cada passo do roteiro diz o que a próxima chamada faz; sem roteiro, responde um JSON mínimo com consumo pequeno.
// "fala": resposta da conversa com fatos citados pelo trecho; o simulado acha a mensagem (M1, M2...) que contém o
// trecho, como faria o fornecedor. Serve ao ensaio de telas, em que quem dirige não sabe a numeração.
export type FatoSimulado = { item: string; valor: string; trecho: string };
export type PassoSimulado =
  | { tipo: "ok"; texto: string; tokensEntrada?: number; tokensSaida?: number; atrasoMs?: number }
  | { tipo: "fala"; resposta: string; fatos?: FatoSimulado[]; emAberto?: string[]; tokensEntrada?: number; tokensSaida?: number; atrasoMs?: number }
  | { tipo: "status"; status: number }
  | { tipo: "lento" }
  | { tipo: "invalida" }
  | { tipo: "rede" };

const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// A mensagem do titular mais recente que contém o trecho ("M3: ..." vira "M3"). Mensagens seguidas do titular chegam
// juntas, separadas por linha em branco. Sem achar, M0: o código recusa o fato.
function rotuloDoTrecho(mensagens: Mensagem[], trecho: string): string {
  const alvo = normalizar(trecho);
  const doTitular = mensagens.filter((m) => m.papel === "user").flatMap((m) => m.texto.split(/\n\n(?=M\d+: )/));
  for (let i = doTitular.length - 1; i >= 0; i--) {
    const m = /^(M\d+): ([\s\S]*)$/.exec(doTitular[i]);
    if (m && normalizar(m[2]).includes(alvo)) return m[1];
  }
  return "M0";
}

function textoDaFala(passo: Extract<PassoSimulado, { tipo: "fala" }>, mensagens: Mensagem[]): string {
  const fatos = (passo.fatos ?? []).map((f) => ({ item: f.item, valor: f.valor, mensagem: rotuloDoTrecho(mensagens, f.trecho), trecho: f.trecho }));
  return JSON.stringify({ resposta: passo.resposta, fatos, emAberto: passo.emAberto ?? [] });
}

// Ensaio de telas no CI (ci-capturas): com IA_FORNECEDOR_SIMULADO=ligado e IA_SIMULADO_ROTEIRO apontando para um
// arquivo, cada chamada tira a primeira linha dele (um passo em JSON). Quem dirige o ensaio escreve o passo antes de cada
// ação. Arquivo vazio ou ausente = resposta mínima padrão; linha que não é JSON é descartada.
export function passoDoArquivo(caminho: string): PassoSimulado | undefined {
  let linhas: string[];
  try {
    linhas = readFileSync(caminho, "utf8").split("\n").filter((l) => l.trim());
  } catch {
    return undefined;
  }
  if (linhas.length === 0) return undefined;
  writeFileSync(caminho, linhas.slice(1).map((l) => `${l}\n`).join(""));
  try {
    return JSON.parse(linhas[0]) as PassoSimulado;
  } catch {
    return undefined;
  }
}

// compartilhado: usa a própria lista do roteiro (o teste vai enchendo e o simulado vai consumindo).
// arquivo: tira os passos de um arquivo, um por chamada (ensaio de telas); a lista vale quando o arquivo está vazio.
export function adaptadorSimulado(roteiro: PassoSimulado[] = [], registro: PedidoIa[] = [], compartilhado = false, arquivo?: string): AdaptadorIa {
  const fila = compartilhado ? roteiro : [...roteiro];
  return {
    fornecedor: "simulado",
    async gerar(p) {
      registro.push(p);
      const doRoteiro = (arquivo ? passoDoArquivo(arquivo) : undefined) ?? fila.shift() ?? { tipo: "ok", texto: '{"resposta":"Entendi. Pode me contar mais?"}', tokensEntrada: 50, tokensSaida: 20 };
      const passo: PassoSimulado = doRoteiro.tipo === "fala" ? { tipo: "ok", texto: textoDaFala(doRoteiro, p.mensagens), tokensEntrada: doRoteiro.tokensEntrada, tokensSaida: doRoteiro.tokensSaida, atrasoMs: doRoteiro.atrasoMs } : doRoteiro;
      if (passo.tipo === "lento") {
        await new Promise((_, rejeitar) => p.signal.addEventListener("abort", () => rejeitar(new Error("abortado")), { once: true }));
      }
      if (passo.tipo === "status") throw erroDoStatus(passo.status);
      if (passo.tipo === "invalida") throw new ErroIa("resposta_invalida", 200);
      if (passo.tipo === "rede") throw new TypeError("fetch failed");
      if (passo.tipo === "ok") {
        if (passo.atrasoMs) {
          await new Promise<void>((resolver, rejeitar) => {
            const t = setTimeout(resolver, passo.atrasoMs);
            p.signal.addEventListener("abort", () => (clearTimeout(t), rejeitar(new Error("abortado"))), { once: true });
          });
        }
        return { texto: passo.texto, tokensEntrada: passo.tokensEntrada ?? 0, tokensSaida: passo.tokensSaida ?? 0 };
      }
      throw new ErroIa("erro");
    },
  };
}

// Com IA_FORNECEDOR_SIMULADO=ligado, o que o simulado recebe fica guardado aqui (só os últimos 50 pedidos), para o
// teste conferir o que iria ao fornecedor (minimização, isolamento entre lojas). Nunca ligado em produção.
export const recebidosPeloSimulado: PedidoIa[] = [];
// Respostas que o simulado dá, na ordem, quando ligado por IA_FORNECEDOR_SIMULADO (vazia = resposta mínima padrão).
export const filaDoSimulado: PassoSimulado[] = [];

export function adaptadorPara(fornecedor: FornecedorId, transporte?: TransporteIa): AdaptadorIa {
  if (process.env.IA_FORNECEDOR_SIMULADO === "ligado") {
    if (recebidosPeloSimulado.length > 50) recebidosPeloSimulado.splice(0, recebidosPeloSimulado.length - 50);
    return adaptadorSimulado(filaDoSimulado, recebidosPeloSimulado, true, process.env.IA_SIMULADO_ROTEIRO || undefined);
  }
  return fornecedor === "anthropic" ? adaptadorAnthropic(transporte) : adaptadorOpenAi(transporte);
}
