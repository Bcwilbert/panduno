import type { Veredito } from "./tipos";

// Entrada do resumo: um item do snapshot já avaliado. Só entram na conta os obrigatórios aplicáveis.
export type ItemResumo = {
  id: string;
  obrigatorio: boolean;
  aplicavel: boolean;
  critico: boolean;
  veredito: Veredito;
  // Falha com plano de ação aberto (ou verificado): é o "encaminhamento registrado" do fechamento documental.
  encaminhado?: boolean;
  // Plano de ação já conferido por um revisor independente.
  correcaoVerificada?: boolean;
};

export type Resumo = {
  obrigatorios: number;
  respondidos: number;
  aprovados: number;
  inconclusivos: number;
  falhas: number;
  // Pontos-base (5000 = 50%). null = sem denominador: a tela mostra "N/A", nunca um 100% inventado.
  aprovacaoBps: number | null;
  // Resultado original: algum crítico não foi aprovado.
  criticoNaoAprovado: boolean;
  // Condição atual: crítico não aprovado cuja correção ainda não foi verificada.
  pendenciasCriticas: number;
  fechamentoDocumental: boolean;
};

export function resumirExecucao(itens: ItemResumo[]): Resumo {
  const ids = new Set<string>();
  for (const i of itens) {
    if (!i.id || ids.has(i.id)) throw new Error("Item duplicado");
    ids.add(i.id);
  }
  const base = itens.filter((i) => i.obrigatorio && i.aplicavel);
  const aprovados = base.filter((i) => i.veredito === "PASSED").length;
  const inconclusivos = base.filter((i) => i.veredito === "INCONCLUSIVE").length;
  const faltando = base.filter((i) => i.veredito === "MISSING").length;
  const falhas = base.filter((i) => i.veredito === "FAILED");
  const criticosAbertos = base.filter((i) => i.critico && i.veredito !== "PASSED" && !i.correcaoVerificada);
  return {
    obrigatorios: base.length,
    respondidos: base.length - faltando,
    aprovados,
    inconclusivos,
    falhas: falhas.length,
    aprovacaoBps: base.length ? Math.round((aprovados / base.length) * 10000) : null,
    criticoNaoAprovado: base.some((i) => i.critico && i.veredito !== "PASSED"),
    pendenciasCriticas: criticosAbertos.length,
    fechamentoDocumental: base.length > 0 && faltando === 0 && inconclusivos === 0 && falhas.every((f) => !!f.encaminhado),
  };
}

export const porcentagem = (bps: number | null) => (bps === null ? "N/A" : `${Math.round(bps / 100)}%`);

// Cumprimento no prazo: previstas já vencidas com envio até o prazo ÷ previstas já vencidas,
// sem as dispensadas/canceladas. Devolve o denominador junto, como o PRD pede.
export type OcorrenciaPrazo = { prazoEm: Date; enviadoEm: Date | null; cancelada: boolean };
export function cumprimentoNoPrazo(ocorrencias: OcorrenciaPrazo[], agora: Date): { noPrazo: number; vencidas: number } {
  const vencidas = ocorrencias.filter((o) => !o.cancelada && o.prazoEm.getTime() <= agora.getTime());
  return { vencidas: vencidas.length, noPrazo: vencidas.filter((o) => o.enviadoEm !== null && o.enviadoEm.getTime() <= o.prazoEm.getTime()).length };
}
