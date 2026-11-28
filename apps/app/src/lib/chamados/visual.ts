import type { Status } from "./regras";

// Cores dos selos de status, sempre da paleta da marca.
export const CLASSE_STATUS: Record<Status, string> = {
  ABERTO: "pill-mel",
  EM_ANDAMENTO: "pill-rosa",
  RESPONDIDO: "pill-verde",
  RESOLVIDO: "pill-bege",
};

export const dataHora = (d: Date | string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(d));
