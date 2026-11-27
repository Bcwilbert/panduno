const TZ = "America/Sao_Paulo";
const DIA_MS = 24 * 60 * 60 * 1000;

const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtData = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });

// "2026-11-27" no fuso de São Paulo.
export const chaveDia = (d: Date) => fmtDia.format(d);
export const formatarHora = (d: Date) => fmtHora.format(d);
export const formatarDataCurta = (d: Date) => fmtData.format(d);

// São Paulo está em UTC-3 o ano todo (sem horário de verão desde 2019).
export function inicioDoDia(d = new Date()) {
  return new Date(`${chaveDia(d)}T00:00:00-03:00`);
}

export function diasEntre(depois: Date, antes: Date) {
  return Math.floor((inicioDoDia(depois).getTime() - inicioDoDia(antes).getTime()) / DIA_MS);
}

export function haQuantosDias(d: Date, agora = new Date()) {
  const n = diasEntre(agora, d);
  if (n <= 0) return "hoje";
  return n === 1 ? "há 1 dia" : `há ${n} dias`;
}

// "Hoje, 09:12" / "Ontem, 17:40" / "Há 5 dias" / data para o que for mais antigo.
export function quando(d: Date, agora = new Date()) {
  const n = diasEntre(agora, d);
  if (n <= 0) return `Hoje, ${formatarHora(d)}`;
  if (n === 1) return `Ontem, ${formatarHora(d)}`;
  if (n < 30) return `Há ${n} dias`;
  return formatarDataCurta(d);
}

// Valor de <input type="datetime-local"> no horário de São Paulo, e o caminho de volta.
export function paraInputLocal(d: Date) {
  return `${chaveDia(d)}T${formatarHora(d)}`;
}
export function deInputLocal(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
export const PERIODOS = [7, 30, 90] as const;
