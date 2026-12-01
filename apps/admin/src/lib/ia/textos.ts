// Datas da página de IA no horário de São Paulo (como o resto do Center).
import { diasEntre, formatarDataCurta, formatarHora } from "@/lib/datas";

// "hoje às 14:32" / "ontem às 09:10" / "em 28/11/2026 às 17:40": vai no meio da frase do resultado do teste.
export function momentoDoTeste(d: Date, agora: Date = new Date()): string {
  const n = diasEntre(agora, d);
  if (n <= 0) return `hoje às ${formatarHora(d)}`;
  if (n === 1) return `ontem às ${formatarHora(d)}`;
  return `em ${formatarDataCurta(d)} às ${formatarHora(d)}`;
}

// Mesma informação, começando com maiúscula, para a legenda solta da Situação.
export const legendaDoTeste = (d: Date, agora: Date = new Date()): string => {
  const t = momentoDoTeste(d, agora);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// "30/11 14:31", para o histórico.
export function diaEHora(d: Date): string {
  return `${formatarDataCurta(d).slice(0, 5)} ${formatarHora(d)}`;
}
