// Limites declarados da camada de IA (onboarding-ia, ticket 04, critério B8). Testados no limite e logo acima dele.
export const LIMITES = {
  // Uma mensagem do cliente (texto digitado ou transcrição).
  mensagemMaxCaracteres: 2_000,
  // Tudo o que vai numa chamada: roteiro do sistema + histórico.
  contextoMaxCaracteres: 40_000,
  // Quantas mensagens do histórico, no máximo, vão numa chamada.
  mensagensMax: 60,
  // Teto de tokens de saída pedido ao fornecedor. O raciocínio dos quatro modelos conta nesta mesma cota (Anthropic:
  // "Thinking counts toward max_tokens"), por isso o esforço vai baixo (abaixo). Se a resposta vier cortada no ensaio
  // com a conexão real, esta cota sobe, e a estimativa de custo (custo.ts) e os testes do B8 acompanham.
  saidaMaxTokens: 800,
  // Esforço de raciocínio pedido aos quatro modelos do catálogo. "low" é aceito por todos:
  //  - Anthropic, output_config.effort (Sonnet 5.5 e Haiku 5.5 aceitam max, xhigh, high, medium e low; padrão high e
  //    medium): https://platform.claude.com/docs/en/build-with-claude/effort
  //  - OpenAI, reasoning_effort no Chat Completions (gpt-6.2-sol recusa "none"; gpt-6-luna aceita none, low, medium,
  //    high, xhigh e max): https://developers.openai.com/api/docs/guides/reasoning,
  //    https://developers.openai.com/api/docs/models/gpt-6.2-sol e https://developers.openai.com/api/docs/models/gpt-6-luna
  esforcoRaciocinio: "low",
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
