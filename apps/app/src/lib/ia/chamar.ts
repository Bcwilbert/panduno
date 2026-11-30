// Ponto único para o servidor do app falar com a IA (onboarding-ia, ticket 04). Só servidor: rota ou ação, nunca o
// worker nem o navegador. Ordem de cada chamada:
//   1. configuração do Center para a loja (03): desligada, sem chave, loja não habilitada = indisponível;
//   2. ciência: a loja precisa ter aceitado o aviso para ESTE fornecedor (trocou no Center = pede de novo, no 05);
//   3. limites de tamanho (B8);
//   4. reserva do custo estimado no teto da loja e no teto geral do mês, no banco e atômica (D5);
//   5. chamada com tempo limite e uma nova tentativa só para erro 5xx do fornecedor ou de rede;
//   6. validação da saída (zod) antes de qualquer uso;
//   7. acerto com o consumo que o fornecedor informou (sem consumo informado, vale a estimativa; sem resposta, liberação).
// A chave de idempotência é única no banco inteiro: a mesma chave depois de uma falha devolve "duplicado". Quem chama
// monta uma chave por tentativa (o 05 usa loja:mensagem:tentativa).
// Nunca lança: devolve { ok: false, motivo }. O erro do fornecedor vai ao log só pela forma única (01), sem corpo,
// cabeçalhos nem a chave.
import type { z } from "zod";
import { registrarErro } from "@/lib/log";
import { modeloDe, type Preco } from "./catalogo";
import { configuracaoIaDaLoja, type MotivoIndisponivel } from "./config";
import { adaptadorPara, ErroIa, type AdaptadorIa, type Mensagem, type TipoErroIa, type TransporteIa } from "./adaptadores";
import { centavosParaMicro, custoMicro, estimarCustoMicro, fecharReserva, reservar } from "./custo";
import { LIMITES } from "./limites";

export type PedidoChamada<T> = {
  tenantId: string;
  identityId: string;
  funcao: "onboarding";
  versaoRoteiro: string;
  // Mesmo turno reenviado = mesma chave: não conta duas vezes.
  chaveIdempotencia: string;
  // Fornecedor para o qual a loja tem ciência válida do aviso. null = nenhuma ciência ainda.
  cienciaFornecedor: string | null;
  sistema: string;
  mensagens: Mensagem[];
  // Com esquema, a resposta precisa ser um JSON que passe nele; sem esquema, volta o texto.
  esquema?: z.ZodType<T>;
};

export type MotivoRecusa =
  | { tipo: "indisponivel"; detalhe: MotivoIndisponivel }
  | { tipo: "ciencia_pendente"; fornecedor: string }
  | { tipo: "pedido_invalido" }
  | { tipo: "entrada_grande" }
  | { tipo: "sem_orcamento" }
  | { tipo: "teto_loja" }
  | { tipo: "teto_geral" }
  | { tipo: "duplicado" }
  | { tipo: TipoErroIa };

export type ResultadoChamada<T> =
  | { ok: true; dados: T; texto: string; fornecedor: string; modelo: string; versaoRoteiro: string; tokensEntrada: number; tokensSaida: number; custoMicro: bigint }
  | { ok: false; motivo: MotivoRecusa };

// adaptador: troca o fornecedor inteiro (simulado nos testes). transporte: mantém o adaptador do fornecedor
// configurado e troca só a rede (respostas gravadas), para provar que a troca no Center muda o destino.
export type OpcoesChamada = { adaptador?: AdaptadorIa; transporte?: TransporteIa; agora?: Date; tempoLimiteMs?: number };

// O pedido vem de código do servidor, mas a camada promete nunca lançar: forma errada vira recusa, e papel fora de
// user/assistant (como "system") não chega ao fornecedor.
export function pedidoValido(p: unknown): p is PedidoChamada<unknown> {
  if (!p || typeof p !== "object") return false;
  const q = p as Record<string, unknown>;
  const textos = ["tenantId", "identityId", "funcao", "versaoRoteiro", "chaveIdempotencia", "sistema"].every((k) => typeof q[k] === "string" && (q[k] as string).length > 0);
  const ciencia = q.cienciaFornecedor === null || typeof q.cienciaFornecedor === "string";
  const mensagens = Array.isArray(q.mensagens) && q.mensagens.every((m) => !!m && typeof m === "object" && ((m as Mensagem).papel === "user" || (m as Mensagem).papel === "assistant") && typeof (m as Mensagem).texto === "string");
  return textos && ciencia && mensagens;
}

export function conferirLimites(sistema: string, mensagens: Mensagem[]): boolean {
  if (mensagens.length === 0 || mensagens.length > LIMITES.mensagensMax) return false;
  if (mensagens.some((m) => m.papel === "user" && m.texto.length > LIMITES.mensagemMaxCaracteres)) return false;
  return sistema.length + mensagens.reduce((n, m) => n + m.texto.length, 0) <= LIMITES.contextoMaxCaracteres;
}

function lerSaida<T>(texto: string, esquema?: z.ZodType<T>): T {
  if (!esquema) return texto as T;
  let bruto: unknown;
  try {
    // Alguns modelos embrulham o JSON em ```json ... ```: tira só esse embrulho.
    bruto = JSON.parse(texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch {
    throw new ErroIa("resposta_invalida");
  }
  const r = esquema.safeParse(bruto);
  if (!r.success) throw new ErroIa("resposta_invalida");
  return r.data;
}

// Resposta sem consumo informado (sem "usage", ou em formato estranho) lança a estimativa: com zero, o teto nunca fecharia.
function custoDaResposta(preco: Preco, tokens: { entrada: number; saida: number }, estimado: bigint): bigint {
  return tokens.entrada > 0 || tokens.saida > 0 ? custoMicro(preco, tokens.entrada, tokens.saida) : estimado;
}

async function comTempoLimite<R>(ms: number, fn: (signal: AbortSignal) => Promise<R>): Promise<R> {
  const controle = new AbortController();
  let estourou = false;
  const relogio = setTimeout(() => {
    estourou = true;
    controle.abort();
  }, ms);
  try {
    return await fn(controle.signal);
  } catch (e) {
    if (estourou) throw new ErroIa("demora");
    throw e instanceof ErroIa ? e : new ErroIa("erro");
  } finally {
    clearTimeout(relogio);
  }
}

// Uma nova tentativa só para o que pode passar sozinho: rede (sem status) e 5xx. 400, 404 e 413 se repetiriam iguais.
const valeRepetir = (e: unknown) => e instanceof ErroIa && e.tipo === "erro" && (e.status === null || e.status >= 500);

export async function chamarIa<T = string>(p: PedidoChamada<T>, opcoes: OpcoesChamada = {}): Promise<ResultadoChamada<T>> {
  if (!pedidoValido(p)) return { ok: false, motivo: { tipo: "pedido_invalido" } };
  const agora = opcoes.agora ?? new Date();
  let cfg: Awaited<ReturnType<typeof configuracaoIaDaLoja>>;
  try {
    cfg = await configuracaoIaDaLoja(p.tenantId);
  } catch (e) {
    registrarErro("[ia] não consegui ler a configuração da loja:", e);
    return { ok: false, motivo: { tipo: "erro" } };
  }
  if (!cfg.disponivel) return { ok: false, motivo: { tipo: "indisponivel", detalhe: cfg.motivo } };
  if (p.cienciaFornecedor !== cfg.fornecedor) return { ok: false, motivo: { tipo: "ciencia_pendente", fornecedor: cfg.fornecedor } };
  if (!conferirLimites(p.sistema, p.mensagens)) return { ok: false, motivo: { tipo: "entrada_grande" } };
  if (!cfg.tetoLevantamentoCentavos || !cfg.tetoMensalCentavos) return { ok: false, motivo: { tipo: "sem_orcamento" } };

  const preco = modeloDe(cfg.fornecedor, cfg.modelo)!.preco;
  const caracteres = p.sistema.length + p.mensagens.reduce((n, m) => n + m.texto.length, 0);
  const estimado = estimarCustoMicro(cfg.fornecedor, cfg.modelo, caracteres, LIMITES.saidaMaxTokens)!;
  let reserva: Awaited<ReturnType<typeof reservar>>;
  try {
    reserva = await reservar({
      chaveIdempotencia: p.chaveIdempotencia,
      tenantId: p.tenantId,
      identityId: p.identityId,
      funcao: p.funcao,
      fornecedor: cfg.fornecedor,
      modelo: cfg.modelo,
      versaoRoteiro: p.versaoRoteiro,
      estimadoMicro: estimado,
      tetoLojaMicro: centavosParaMicro(cfg.tetoLevantamentoCentavos),
      tetoMesMicro: centavosParaMicro(cfg.tetoMensalCentavos),
      agora,
    });
  } catch (e) {
    // Banco fora do ar: sem reserva, nada sai.
    registrarErro("[ia] não consegui reservar o custo:", e);
    return { ok: false, motivo: { tipo: "erro" } };
  }
  if (!reserva.ok) return { ok: false, motivo: { tipo: reserva.motivo } };

  const adaptador = opcoes.adaptador ?? adaptadorPara(cfg.fornecedor, opcoes.transporte);
  let tokens: { entrada: number; saida: number } | null = null;
  try {
    let resposta = null as Awaited<ReturnType<AdaptadorIa["gerar"]>> | null;
    for (let tentativa = 1; tentativa <= LIMITES.tentativas && !resposta; tentativa++) {
      try {
        resposta = await comTempoLimite(opcoes.tempoLimiteMs ?? LIMITES.tempoLimiteMs, (signal) =>
          adaptador.gerar({ chave: cfg.chave, modelo: cfg.modelo, sistema: p.sistema, mensagens: p.mensagens, maxTokensSaida: LIMITES.saidaMaxTokens, formato: p.esquema ? "json" : "texto", signal }),
        );
      } catch (e) {
        const repetir = valeRepetir(e) && tentativa < LIMITES.tentativas;
        if (!repetir) throw e;
      }
    }
    tokens = { entrada: resposta!.tokensEntrada, saida: resposta!.tokensSaida };
    const dados = lerSaida(resposta!.texto, p.esquema);
    const custo = custoDaResposta(preco, tokens, estimado);
    await fecharReserva(reserva.usoId, { custoMicro: custo, tokensEntrada: tokens.entrada, tokensSaida: tokens.saida });
    return { ok: true, dados, texto: resposta!.texto, fornecedor: cfg.fornecedor, modelo: cfg.modelo, versaoRoteiro: p.versaoRoteiro, tokensEntrada: tokens.entrada, tokensSaida: tokens.saida, custoMicro: custo };
  } catch (e) {
    const erro = e instanceof ErroIa ? e : new ErroIa("erro");
    registrarErro(`[ia] chamada da loja ${p.tenantId} falhou:`, erro);
    // Resposta que chegou (mesmo inválida) tem custo: lança o consumo informado. Sem resposta, devolve a reserva.
    await fecharReserva(reserva.usoId, tokens ? { custoMicro: custoDaResposta(preco, tokens, estimado), tokensEntrada: tokens.entrada, tokensSaida: tokens.saida } : null).catch(() => undefined);
    return { ok: false, motivo: { tipo: erro.tipo } };
  }
}
