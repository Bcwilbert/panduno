// Tempo da agenda. Instantes são UTC; as regras (hora de início, prazo, dia da semana, exceções) valem no fuso IANA
// da loja. Tudo resolvido com Intl, sem biblioteca, e sem nunca usar o fuso do servidor.

export type Civil = { ano: number; mes: number; dia: number; hora: number; minuto: number };

const cacheFmt = new Map<string, Intl.DateTimeFormat>();
function fmt(fuso: string) {
  let f = cacheFmt.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
    cacheFmt.set(fuso, f);
  }
  return f;
}

export function fusoValido(fuso: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

const SEMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function partesNoFuso(instante: Date, fuso: string): Civil & { diaSemana: number; segundo: number } {
  const p: Record<string, string> = {};
  for (const x of fmt(fuso).formatToParts(instante)) p[x.type] = x.value;
  return {
    ano: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour),
    minuto: Number(p.minute),
    segundo: Number(p.second),
    diaSemana: SEMANA[p.weekday],
  };
}

const MIN = 60_000;
const offsetEm = (instante: number, fuso: string) => {
  const p = partesNoFuso(new Date(instante), fuso);
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante / 1000) * 1000;
};

export type Resolucao = { instante: Date; situacao: "normal" | "inexistente" | "repetido" };

// Horário civil -> instante. Em transição de horário de verão: horário que não existe avança para depois do salto;
// horário que acontece duas vezes usa a primeira ocorrência. A prévia da agenda mostra o aviso.
export function civilParaInstante(c: Civil, fuso: string): Resolucao {
  const relogio = Date.UTC(c.ano, c.mes - 1, c.dia, c.hora, c.minuto);
  const candidatos = new Set<number>();
  for (const sonda of [relogio - 36 * 3_600_000, relogio, relogio + 36 * 3_600_000]) candidatos.add(relogio - offsetEm(sonda, fuso));
  const validos = [...candidatos].filter((t) => {
    const p = partesNoFuso(new Date(t), fuso);
    return p.ano === c.ano && p.mes === c.mes && p.dia === c.dia && p.hora === c.hora && p.minuto === c.minuto;
  });
  if (validos.length === 1) return { instante: new Date(validos[0]), situacao: "normal" };
  if (validos.length > 1) return { instante: new Date(Math.min(...validos)), situacao: "repetido" };
  // Não existe: usa o deslocamento de antes do salto, que cai logo depois dele.
  return { instante: new Date(relogio - offsetEm(relogio - 36 * 3_600_000, fuso)), situacao: "inexistente" };
}

// ---- datas civis em texto AAAA-MM-DD ----
export const paraData = (c: { ano: number; mes: number; dia: number }) => `${c.ano}-${String(c.mes).padStart(2, "0")}-${String(c.dia).padStart(2, "0")}`;
export function deData(d: string): { ano: number; mes: number; dia: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`Data inválida: ${d}`);
  return { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
}
export function somarDias(d: string, n: number): string {
  const c = deData(d);
  const t = new Date(Date.UTC(c.ano, c.mes - 1, c.dia + n));
  return paraData({ ano: t.getUTCFullYear(), mes: t.getUTCMonth() + 1, dia: t.getUTCDate() });
}
export const diaDaSemana = (d: string) => {
  const c = deData(d);
  return new Date(Date.UTC(c.ano, c.mes - 1, c.dia)).getUTCDay();
};
export const dataNoFuso = (instante: Date, fuso: string) => paraData(partesNoFuso(instante, fuso));

export const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
export function deHora(h: string): { hora: number; minuto: number } {
  const m = HORA.exec(h);
  if (!m) throw new Error(`Hora inválida: ${h}`);
  return { hora: Number(m[1]), minuto: Number(m[2]) };
}

// ---- regra de agenda ----
export type RegraAgenda = {
  recorrencia: "PONTUAL" | "DIARIA" | "SEMANAL";
  diasSemana: number[];
  dataPontual?: string | null;
  inicioHora: string;
  prazoHora: string;
  fuso: string;
  inicioVigencia: string;
  fimVigencia?: string | null;
  excecoes?: string[];
};

export type Ocorrencia = {
  // O dia operacional é sempre o do início, mesmo quando o prazo cai na madrugada seguinte.
  diaOperacional: string;
  inicio: Date;
  prazo: Date;
  avisos: string[];
};

const AVISO: Record<Resolucao["situacao"], string | null> = {
  normal: null,
  inexistente: "esse horário não existe nesse dia (mudança de horário de verão): vale logo depois do salto",
  repetido: "esse horário acontece duas vezes nesse dia: vale a primeira vez",
};

function ocorrenciaDoDia(regra: RegraAgenda, dia: string): Ocorrencia | null {
  const ini = deHora(regra.inicioHora);
  const fim = deHora(regra.prazoHora);
  const virada = fim.hora * 60 + fim.minuto <= ini.hora * 60 + ini.minuto;
  const dIni = deData(dia);
  const dFim = deData(virada ? somarDias(dia, 1) : dia);
  const a = civilParaInstante({ ...dIni, ...ini }, regra.fuso);
  const b = civilParaInstante({ ...dFim, ...fim }, regra.fuso);
  if (b.instante.getTime() <= a.instante.getTime()) return null;
  const avisos = [AVISO[a.situacao], AVISO[b.situacao]].filter((x): x is string => !!x);
  return { diaOperacional: dia, inicio: a.instante, prazo: b.instante, avisos };
}

function vale(regra: RegraAgenda, dia: string): boolean {
  if (dia < regra.inicioVigencia) return false;
  if (regra.fimVigencia && dia > regra.fimVigencia) return false;
  if (regra.excecoes?.includes(dia)) return false;
  switch (regra.recorrencia) {
    case "PONTUAL":
      return regra.dataPontual === dia;
    case "DIARIA":
      return true;
    case "SEMANAL":
      return regra.diasSemana.includes(diaDaSemana(dia));
  }
}

// Ocorrências cujo INÍCIO cai em [de, ate]. Determinístico: rodar duas vezes dá exatamente a mesma lista, e é o
// instante de início (UTC) que forma a chave única (agenda, instante previsto).
export function gerarOcorrencias(regra: RegraAgenda, de: Date, ate: Date): Ocorrencia[] {
  if (ate.getTime() < de.getTime()) return [];
  const primeiro = somarDias(dataNoFuso(de, regra.fuso), -1);
  const ultimo = somarDias(dataNoFuso(ate, regra.fuso), 1);
  const saida: Ocorrencia[] = [];
  for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
    if (!vale(regra, dia)) continue;
    const o = ocorrenciaDoDia(regra, dia);
    if (o && o.inicio.getTime() >= de.getTime() && o.inicio.getTime() <= ate.getTime()) saida.push(o);
  }
  return saida.sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
}

// As próximas `n` ocorrências a partir de `desde` (prévia da agenda).
export function proximasOcorrencias(regra: RegraAgenda, desde: Date, n: number, horizonteDias = 400): Ocorrencia[] {
  const saida: Ocorrencia[] = [];
  for (let passo = 0; passo < horizonteDias && saida.length < n; passo += 14) {
    const de = new Date(desde.getTime() + passo * 86_400_000);
    const ate = new Date(de.getTime() + 14 * 86_400_000 - 1);
    for (const o of gerarOcorrencias(regra, de, ate)) if (saida.length < n) saida.push(o);
  }
  return saida;
}

// ---- texto em horário local ----
export const horaLocal = (d: Date, fuso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const diaPorExtenso = (d: Date, fuso: string) => capitalizar(new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, weekday: "long", day: "numeric", month: "long" }).format(d));
export const diaCurto = (d: Date, fuso: string) => capitalizar(new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, weekday: "short", day: "numeric", month: "numeric" }).format(d).replace(".,", ","));

// "hoje", "ontem", "amanhã" ou o dia da semana + data, sempre no fuso da loja.
export function diaRelativo(d: Date, agora: Date, fuso: string): string {
  const alvo = dataNoFuso(d, fuso);
  const hoje = dataNoFuso(agora, fuso);
  if (alvo === hoje) return "hoje";
  if (alvo === somarDias(hoje, -1)) return "ontem";
  if (alvo === somarDias(hoje, 1)) return "amanhã";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, weekday: "long", day: "numeric", month: "numeric" }).format(d);
}

// "Faltam 25 min" / "Faltam 2 h" / "Venceu há 10 min".
export function restante(prazo: Date, agora: Date): { texto: string; vencido: boolean; minutos: number } {
  const min = Math.round((prazo.getTime() - agora.getTime()) / MIN);
  const abs = Math.abs(min);
  const t = abs < 60 ? `${abs} min` : abs < 1440 ? `${Math.floor(abs / 60)} h${abs % 60 ? ` ${abs % 60} min` : ""}` : `${Math.floor(abs / 1440)} d`;
  return min >= 0 ? { texto: `Faltam ${t}`, vencido: false, minutos: min } : { texto: `Venceu há ${t}`, vencido: true, minutos: min };
}
