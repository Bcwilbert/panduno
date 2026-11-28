// Cores estáveis por nome (setor, loja, pessoa): sempre da paleta da marca, sem hex solto nas telas.
export function indice(nome: string, n: number): number {
  let h = 0;
  for (const ch of nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % n;
}

// Fundo do ícone/avatar, etiqueta de setor, nessa ordem de paleta.
export const FUNDOS = ["bg-iniciais", "bg-salvia-borda", "bg-rosa-iniciais", "bg-linha"] as const;
export const ETIQUETAS_SETOR = ["bg-mel-claro text-mel-escuro", "bg-salvia-claro text-salvia-escuro", "bg-rosa text-rosa-escuro"] as const;
export const FUNDOS_SETOR = ["bg-iniciais", "bg-salvia-borda", "bg-rosa-iniciais"] as const;

export function iniciaisDaLoja(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p));
  const base = palavras.length > 0 ? palavras : [nome.trim() || "?"];
  return base.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

const DIA = 86_400_000;
export function haQuantoTempo(d: Date, agora = new Date()): string {
  const dias = Math.max(0, Math.floor((agora.getTime() - d.getTime()) / DIA));
  if (dias === 0) return "hoje";
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}

// "Bom dia/Boa tarde/Boa noite" pela hora de Brasília, onde a loja está.
export function saudacao(agora = new Date()): string {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(agora));
  if (hora < 12) return "Bom dia";
  return hora < 18 ? "Boa tarde" : "Boa noite";
}

export function dataPorExtenso(agora = new Date()): string {
  const t = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(agora);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
