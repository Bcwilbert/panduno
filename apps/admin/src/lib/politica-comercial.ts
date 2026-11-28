// Funções puras da política comercial (sem banco, sem relógio). Os valores vêm de CommercialPolicy.
// Decisões de negócio ainda abertas são parâmetros da política, não constantes aqui.

export type PoliticaParametros = {
  multaModo: string;
  // Mensalidade do plano Mensal (centavos): referência de "quanto o cliente deixou de pagar a mais".
  mensalidadeReferenciaCentavos: number;
  multaTetoPercentualRestante: number;
  avisoPrevioDias: number;
  retencaoComAvisoDias: number;
  retencaoSemAvisoDias: number;
  retencaoFiscalAnos: number;
};

export type PlanoParaMulta = { precoCentavos: number; fidelidadeMeses: number; intervalo?: "MONTH" | "YEAR" };

export type ResultadoMulta = {
  mesesRestantes: number;
  // Multa pela fórmula, antes do teto.
  brutoCentavos: number;
  // 50% (parâmetro) das mensalidades que ainda faltariam.
  tetoCentavos: number;
  // O menor dos dois: é o que se cobra.
  valorCentavos: number;
  tetoAplicado: boolean;
};

const ZERO: ResultadoMulta = { mesesRestantes: 0, brutoCentavos: 0, tetoCentavos: 0, valorCentavos: 0, tetoAplicado: false };

// Soma meses no calendário UTC; dia 31 em mês curto cai no último dia do mês.
export function somarMeses(base: Date, meses: number): Date {
  const total = base.getUTCFullYear() * 12 + base.getUTCMonth() + meses;
  const ano = Math.floor(total / 12);
  const mes = total % 12;
  const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const d = new Date(base);
  d.setUTCFullYear(ano, mes, Math.min(base.getUTCDate(), ultimoDia));
  return d;
}

// Meses cheios entre duas datas (ex.: 10/jan a 09/abr = 2; a 10/abr = 3).
export function mesesCompletos(inicio: Date, fim: Date): number {
  if (fim <= inicio) return 0;
  let m = (fim.getUTCFullYear() - inicio.getUTCFullYear()) * 12 + (fim.getUTCMonth() - inicio.getUTCMonth());
  if (somarMeses(inicio, m) > fim) m -= 1;
  return Math.max(0, m);
}

// Multa de saída antecipada. O mês em que a pessoa sai já está pago e não volta, então não conta como
// "restante": sair durante o 4º mês de um compromisso de 12 deixa 8 mensalidades restantes.
// multa = (mensalidade do Mensal - mensalidade do plano) x meses restantes, limitada ao teto.
export function calcularMulta(
  policy: PoliticaParametros,
  plano: PlanoParaMulta,
  inicioFidelidade: Date,
  dataSaida: Date,
): ResultadoMulta {
  if (policy.multaModo !== "DESCONTO_MESES_RESTANTES") throw new Error(`Modo de multa desconhecido: ${policy.multaModo}`);
  if (plano.fidelidadeMeses <= 0) return ZERO;
  const mensalidade = plano.intervalo === "YEAR" ? Math.round(plano.precoCentavos / 12) : plano.precoCentavos;
  const mesAtual = mesesCompletos(inicioFidelidade, dataSaida) + 1;
  const mesesRestantes = Math.max(0, plano.fidelidadeMeses - mesAtual);
  if (mesesRestantes === 0) return ZERO;
  const desconto = Math.max(0, policy.mensalidadeReferenciaCentavos - mensalidade);
  const brutoCentavos = desconto * mesesRestantes;
  const tetoCentavos = Math.round((mensalidade * mesesRestantes * policy.multaTetoPercentualRestante) / 100);
  const valorCentavos = Math.min(brutoCentavos, tetoCentavos);
  return { mesesRestantes, brutoCentavos, tetoCentavos, valorCentavos, tetoAplicado: tetoCentavos < brutoCentavos };
}

// Cancelamento com aviso prévio: o pedido precisa ter antecedência mínima sobre a data de encerramento.
export function teveAvisoPrevio(policy: PoliticaParametros, avisoEm: Date, encerramentoEm: Date): boolean {
  return encerramentoEm.getTime() - avisoEm.getTime() >= policy.avisoPrevioDias * 86_400_000;
}

export type Retencao = {
  // Até quando a loja opera normalmente.
  acessoOperacionalAte: Date;
  // Fim da janela só leitura + exportação. null = não há janela.
  exportacaoAte: Date | null;
  // Quando a exclusão dos dados operacionais fica programada (só agendamento: nada é apagado sozinho).
  exclusaoEm: Date;
  // Dados de cobrança e fatura do Center ficam até aqui, por obrigação legal.
  retencaoFiscalAte: Date;
};

export function calcularRetencao(policy: PoliticaParametros, comAviso: boolean, encerramentoEm: Date): Retencao {
  const dia = (n: number) => new Date(encerramentoEm.getTime() + n * 86_400_000);
  const retencaoFiscalAte = somarMeses(encerramentoEm, policy.retencaoFiscalAnos * 12);
  if (comAviso) {
    const fim = dia(policy.retencaoComAvisoDias);
    return { acessoOperacionalAte: encerramentoEm, exportacaoAte: fim, exclusaoEm: fim, retencaoFiscalAte };
  }
  return { acessoOperacionalAte: encerramentoEm, exportacaoAte: null, exclusaoEm: dia(policy.retencaoSemAvisoDias), retencaoFiscalAte };
}
