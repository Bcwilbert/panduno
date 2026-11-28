import { formatarDecimal } from "./decimal";
import type { Resposta, RegraItem } from "./tipos";

type Legivel = Pick<RegraItem, "tipo" | "unidade" | "minimo" | "maximo"> & { casas?: number };

// "até 5 °C", "de -20 a -18 °C", "a partir de 1" — o limite como a pessoa lê, com vírgula.
export function limiteLegivel(i: Legivel): string | null {
  const un = i.unidade ? ` ${i.unidade}` : "";
  const mn = i.minimo ? formatarDecimal(i.minimo) : null;
  const mx = i.maximo ? formatarDecimal(i.maximo) : null;
  if (mn && mx) return `de ${mn} a ${mx}${un}`;
  if (mx) return `até ${mx}${un}`;
  if (mn) return `a partir de ${mn}${un}`;
  return null;
}

// O valor respondido, curto: "Sim", "9,5 °C", "6", "Bom", "Nenhuma" (texto vazio).
export function valorLegivel(i: Legivel, r: Resposta | null, fotos = 0): string {
  if (!r || r.estado === "EM_BRANCO") return i.tipo === "FOTO" && fotos > 0 ? `${fotos} ${fotos === 1 ? "foto" : "fotos"}` : i.tipo === "TEXTO" ? "Nenhuma" : "Sem resposta";
  switch (i.tipo) {
    case "SIM_NAO":
      return r.booleano ? "Sim" : "Não";
    case "ESCOLHA":
      return r.escolha ?? "";
    case "NUMERO":
      return `${formatarDecimal(r.numero ?? "0")}${i.unidade ? ` ${i.unidade}` : ""}`;
    case "CONTAGEM":
      return String(r.inteiro ?? 0);
    case "TEXTO":
      return r.texto ?? "Nenhuma";
    case "FOTO":
      return `${fotos} ${fotos === 1 ? "foto" : "fotos"}`;
  }
}

const hhmm = (d: Date, fuso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
export const horaCurta = hhmm;
