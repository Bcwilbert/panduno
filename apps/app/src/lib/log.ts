// Forma única de registrar erro no log. Grava só o tipo do erro, o código (quando houver) e uma mensagem curta e limpa.
// Nunca grava o objeto inteiro: corpo, cabeçalhos, `cause`, pilha e dados da requisição ficam de fora, porque um erro de
// serviço externo (fornecedor de IA, Stripe, SMTP) pode trazer a chave, o texto do cliente ou a resposta crua do serviço.
// O mesmo arquivo existe em apps/admin/src/lib/log.ts: mudou um, mude o outro.

const TAMANHO_MAXIMO = 200;

// Trechos com cara de credencial são trocados por um marcador, mesmo quando aparecem dentro da mensagem.
const SEGREDOS: RegExp[] = [
  /\b(Bearer|Basic)\s+[^\s,;]+/gi,
  /\b(sk|pk|rk)[-_][A-Za-z0-9_-]{8,}/g,
  /\bwhsec_[A-Za-z0-9]{8,}/g,
  /\b[A-Za-z0-9+/_-]{32,}={0,2}/g,
];

export function limparMensagem(texto: string): string {
  let t = texto.replace(/\s+/g, " ").trim();
  for (const r of SEGREDOS) t = t.replace(r, "[oculto]");
  return t.length > TAMANHO_MAXIMO ? `${t.slice(0, TAMANHO_MAXIMO)}…` : t;
}

function codigoDe(e: Error): string | null {
  const x = e as Error & { code?: unknown; status?: unknown; statusCode?: unknown };
  const partes: string[] = [];
  if (typeof x.code === "string" || typeof x.code === "number") partes.push(limparMensagem(String(x.code)).slice(0, 40));
  const status = typeof x.status === "number" ? x.status : typeof x.statusCode === "number" ? x.statusCode : null;
  if (status !== null) partes.push(`HTTP ${status}`);
  return partes.length > 0 ? partes.join(", ") : null;
}

// Linha que vai para o log. Separada de registrarErro para os testes conferirem o texto sem capturar o console.
export function descreverErro(e: unknown): string {
  if (e instanceof Error) {
    const nome = limparMensagem(e.name || "Error").slice(0, 60);
    const codigo = codigoDe(e);
    const mensagem = limparMensagem(e.message ?? "");
    return `${nome}${codigo ? ` (${codigo})` : ""}: ${mensagem || "sem mensagem"}`;
  }
  // Valor lançado que não é Error (texto, objeto, resposta crua): pode ser o próprio corpo do serviço, então só o tipo vai.
  return `valor lançado não é Error (${e === null ? "null" : typeof e})`;
}

export function registrarErro(contexto: string, e: unknown): void {
  console.error(`${contexto} ${descreverErro(e)}`);
}
