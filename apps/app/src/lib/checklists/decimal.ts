// Decimais como texto exato (nunca Float): "9,5" e "9.50" são o mesmo valor, sem erro de binário.
// A escala interna é de 6 casas, a mesma das colunas Decimal(18,6) do banco.
const ESCALA = 6;

// Aceita vírgula ou ponto, sinal opcional e nada além disso. Devolve o valor normalizado ("-18.5") ou null.
export function normalizarDecimal(bruto: string): string | null {
  const t = bruto.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  const neg = t.startsWith("-");
  const [inteira = "0", frac = ""] = t.replace(/^[+-]/, "").split(".");
  const i = inteira.replace(/^0+(?=\d)/, "") || "0";
  const f = frac.replace(/0+$/, "");
  if (f.length > ESCALA) return null;
  const zero = /^0*$/.test(i) && f === "";
  return `${neg && !zero ? "-" : ""}${i}${f ? `.${f}` : ""}`;
}

export function casasDe(normalizado: string): number {
  return normalizado.split(".")[1]?.length ?? 0;
}

function escalado(n: string): bigint {
  const norm = normalizarDecimal(n);
  if (norm === null) throw new Error(`Decimal inválido: ${n}`);
  const neg = norm.startsWith("-");
  const [i, f = ""] = norm.replace("-", "").split(".");
  const v = BigInt(i + f.padEnd(ESCALA, "0"));
  return neg ? -v : v;
}

export const compararDecimais = (a: string, b: string): -1 | 0 | 1 => {
  const x = escalado(a);
  const y = escalado(b);
  return x < y ? -1 : x > y ? 1 : 0;
};

// Como a pessoa lê: vírgula decimal, sem zeros sobrando e sem "-0".
export const formatarDecimal = (norm: string): string => norm.replace(".", ",");
