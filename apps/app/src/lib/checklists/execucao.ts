import type { Estado } from "./tipos";

// Transições da execução (PRD 10). "Atrasada" não é estado gravado: é a leitura de ABERTA/EM_EXECUCAO depois do prazo.
export type Evento = "abrir" | "assumir" | "enviar" | "encaminhar_revisao" | "encerrar" | "reabrir_revisao" | "cancelar";

const TABELA: Record<Evento, Partial<Record<Estado, Estado>>> = {
  abrir: { PREVISTA: "ABERTA" },
  assumir: { ABERTA: "EM_EXECUCAO" },
  enviar: { EM_EXECUCAO: "ENVIADA" },
  encaminhar_revisao: { ENVIADA: "EM_REVISAO" },
  encerrar: { ENVIADA: "ENCERRADA", EM_REVISAO: "ENCERRADA" },
  // Pedir nova foto depois de a revisão ter terminado reabre a conferência.
  reabrir_revisao: { ENCERRADA: "EM_REVISAO" },
  cancelar: { PREVISTA: "CANCELADA", ABERTA: "CANCELADA", EM_EXECUCAO: "CANCELADA" },
};

export class TransicaoInvalida extends Error {}

export function transicionar(estado: Estado, evento: Evento): Estado {
  const novo = TABELA[evento][estado];
  if (!novo) throw new TransicaoInvalida(`Evento "${evento}" não vale para uma execução ${estado}.`);
  return novo;
}

export const podeTransicionar = (estado: Estado, evento: Evento) => TABELA[evento][estado] !== undefined;

export const estaAtrasada = (estado: Estado, prazoEm: Date, agora: Date) => (estado === "ABERTA" || estado === "EM_EXECUCAO") && agora.getTime() > prazoEm.getTime();
export const enviadaComAtraso = (enviadoEm: Date | null, prazoEm: Date) => enviadoEm !== null && enviadoEm.getTime() > prazoEm.getTime();

export type SituacaoVisivel = "PREVISTA" | "PENDENTE" | "EM_EXECUCAO" | "ATRASADA" | "ENVIADA" | "ENVIADA_COM_ATRASO" | "EM_REVISAO" | "ENCERRADA" | "CANCELADA";

// Rótulo da rotina em Hoje. Revisão pendente não deixa atrasado um envio feito a tempo.
export function situacaoVisivel(e: { estado: Estado; prazoEm: Date; enviadoEm: Date | null }, agora: Date): SituacaoVisivel {
  switch (e.estado) {
    case "PREVISTA":
      return "PREVISTA";
    case "ABERTA":
    case "EM_EXECUCAO":
      return estaAtrasada(e.estado, e.prazoEm, agora) ? "ATRASADA" : e.estado === "ABERTA" ? "PENDENTE" : "EM_EXECUCAO";
    case "ENVIADA":
    case "EM_REVISAO":
    case "ENCERRADA":
      return enviadaComAtraso(e.enviadoEm, e.prazoEm) ? "ENVIADA_COM_ATRASO" : "ENVIADA";
    case "CANCELADA":
      return "CANCELADA";
  }
}

// Prazo padrão para corrigir uma falha crítica aberta no envio: três horas depois, na hora cheia anterior
// (envio às 07:24 vira "hoje, até 10:00").
export function prazoPadraoDeCorrecao(enviadoEm: Date): Date {
  const t = enviadoEm.getTime() + 3 * 3_600_000;
  return new Date(t - (t % 3_600_000));
}
