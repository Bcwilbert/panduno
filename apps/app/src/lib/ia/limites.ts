// Limites declarados da camada de IA (onboarding-ia, ticket 04, critério B8). Testados no limite e logo acima dele.
export const LIMITES = {
  // Uma mensagem do cliente (texto digitado ou transcrição).
  mensagemMaxCaracteres: 2_000,
  // Tudo o que vai numa chamada: roteiro do sistema + histórico.
  contextoMaxCaracteres: 40_000,
  // Quantas mensagens do histórico, no máximo, vão numa chamada.
  mensagensMax: 60,
  // Teto de tokens de saída pedido ao fornecedor.
  saidaMaxTokens: 800,
  // Tamanho máximo do corpo de resposta lido do fornecedor (o resto é descartado e a resposta é inválida).
  respostaMaxBytes: 64_000,
  // Espera máxima de cada tentativa.
  tempoLimiteMs: 30_000,
  // Tentativas por chamada: 1 nova tentativa só para erro do fornecedor (5xx) ou falha de rede, nunca para demora,
  // chave recusada, limite da conta ou resposta inválida.
  tentativas: 2,
  // Reserva que ficou presa (processo caiu no meio da chamada) é liberada pelo worker depois disto.
  reservaVenceEmMs: 10 * 60_000,
} as const;
