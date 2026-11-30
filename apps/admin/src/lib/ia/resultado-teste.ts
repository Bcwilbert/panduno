// Resultado do "Testar conexão" e os textos de cada caso. Sem nada de rede: a tela (cliente) importa daqui.
export type ResultadoTeste = "ok" | "chave_recusada" | "limite" | "erro" | "demora";

// Tempo limite da chamada de teste (declarado no PR e mostrado na mensagem de demora).
export const TEMPO_LIMITE_TESTE_MS = 15_000;

export const TEXTO_RESULTADO: Record<ResultadoTeste, { titulo: string; texto: string; tom: "feito" | "atencao" | "erro" }> = {
  ok: { titulo: "Conexão funcionando.", texto: "", tom: "feito" },
  chave_recusada: { titulo: "A chave foi recusada pelo fornecedor.", texto: "Confira se copiou a chave inteira e se ela está ativa na conta.", tom: "erro" },
  limite: { titulo: "O fornecedor recusou por limite de uso da conta.", texto: "Tente de novo em alguns minutos ou confira o saldo na conta do fornecedor.", tom: "atencao" },
  erro: { titulo: "O fornecedor não respondeu como esperado.", texto: "Tente de novo daqui a pouco.", tom: "erro" },
  demora: {
    titulo: "O fornecedor demorou demais para responder.",
    texto: `Parei de esperar depois de ${TEMPO_LIMITE_TESTE_MS / 1000} segundos. Tente de novo.`,
    tom: "atencao",
  },
};

export const resultadoValido = (r: string | null | undefined): r is ResultadoTeste => !!r && r in TEXTO_RESULTADO;
