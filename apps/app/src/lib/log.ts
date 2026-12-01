// Forma única de registrar erro no log. Grava só o tipo do erro, o código (quando houver) e uma mensagem curta e limpa.
// Nunca grava o objeto inteiro: corpo, cabeçalhos, `cause`, pilha e dados da requisição ficam de fora, porque um erro de
// serviço externo (fornecedor de IA, Stripe, SMTP) pode trazer a chave, o texto do cliente ou a resposta crua do serviço.
// Roda dentro de `catch`: nunca pode lançar. Qualquer surpresa no objeto de erro vira um texto de reserva.
// O mesmo arquivo existe em apps/admin/src/lib/log.ts: mudou um, mude o outro (um teste do app compara os dois).

const TAMANHO_MAXIMO = 200;
// A mensagem é cortada antes das expressões regulares: um texto enorme não segura o laço de eventos.
const ENTRADA_MAXIMA = 1000;

// Identificadores do próprio Panduno que não são segredo e ajudam a diagnosticar: ficam no log.
const IDENTIFICADOR_CONHECIDO = /^(panduno_(t|app)_[0-9a-f]{24}|lj_[0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

// Usuário e senha dentro de endereço (postgresql://usuario:senha@host, redis://:senha@host, senha com @ ou espaço):
// tudo entre "://" e o último "@" antes do host vira [oculto]. Endereço sem senha (ssh://git@host) fica como está.
const ENDERECO_COM_CREDENCIAL = /([a-z][a-z0-9+.-]*:\/\/)([^/]{0,200}?)(@[^\s/@:]+(?::\d+)?)(?=[\s/?#]|$)/gi;

// Trechos com cara de credencial ou de dado pessoal são trocados por um marcador, mesmo dentro da mensagem.
const SEGREDOS: [RegExp, string | ((trecho: string, ...grupos: string[]) => string)][] = [
  [ENDERECO_COM_CREDENCIAL, (todo, esquema, credencial, host) => (credencial.includes(":") ? `${esquema}[oculto]${host}` : todo)],
  [/\b(Bearer|Basic)\s+[^\s,;]+/gi, "$1 [oculto]"],
  // pares nome=valor ou nome: valor de credencial, inclusive com prefixo (DB_PASSWORD, SMTP_PASS, access_token) e valor entre aspas
  [
    /(?<![A-Za-z0-9])((?:[A-Za-z0-9]+[_-])*(?:password|passwd|pass|senha|secret|token|api[_-]?key|authorization|x-api-key))(["']?\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
    "$1$2[oculto]",
  ],
  [/\b(sk|pk|rk)[-_][A-Za-z0-9_-]{8,}/g, "[oculto]"],
  [/\bwhsec_[A-Za-z0-9]{8,}/g, "[oculto]"],
  // e-mail: só a forma usual, para não engolir o host de um endereço
  [/(?<![A-Za-z0-9._%+\-/])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, "[e-mail]"],
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[oculto]"],
  [/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, (t) => (IDENTIFICADOR_CONHECIDO.test(t) ? t : "[oculto]")],
];

export function limparMensagem(texto: string): string {
  // Caracteres de controle (cores ANSI, campainha, quebras forjadas) viram espaço antes de tudo.
  let t = String(texto).slice(0, ENTRADA_MAXIMA).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  for (const [r, troca] of SEGREDOS) t = typeof troca === "string" ? t.replace(r, troca) : t.replace(r, troca as (s: string, ...g: string[]) => string);
  return t.length > TAMANHO_MAXIMO ? `${t.slice(0, TAMANHO_MAXIMO)}…` : t;
}

// Lê uma propriedade sem confiar no objeto: getter que lança vira null.
function ler(o: object, chave: string): unknown {
  try {
    return (o as Record<string, unknown>)[chave];
  } catch {
    return null;
  }
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numeroOuTexto = (v: unknown): string | null => (typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? String(v) : null);

function codigoDe(e: Error): string | null {
  const partes: string[] = [];
  const code = numeroOuTexto(ler(e, "code"));
  if (code) partes.push(limparMensagem(code).slice(0, 40));
  const status = ler(e, "status") ?? ler(e, "statusCode");
  if (typeof status === "number" && Number.isFinite(status)) partes.push(`HTTP ${status}`);
  return partes.length > 0 ? partes.join(", ") : null;
}

function descrever(e: unknown): string {
  if (e instanceof Error) {
    const nome = limparMensagem(texto(ler(e, "name")) || "Error").slice(0, 60) || "Error";
    const codigo = codigoDe(e);
    const mensagem = limparMensagem(texto(ler(e, "message")) ?? "");
    return `${nome}${codigo ? ` (${codigo})` : ""}: ${mensagem || "sem mensagem"}`;
  }
  // Valor lançado que não é Error (texto, objeto, resposta crua): pode ser o próprio corpo do serviço, então só o tipo vai.
  return `valor lançado não é Error (${e === null ? "null" : typeof e})`;
}

// Linha que vai para o log. Separada de registrarErro para os testes conferirem o texto sem capturar o console.
export function descreverErro(e: unknown): string {
  try {
    return descrever(e);
  } catch {
    return "erro que não pôde ser descrito";
  }
}

export function registrarErro(contexto: string, e: unknown): void {
  try {
    console.error(`${contexto} ${descreverErro(e)}`);
  } catch {
    // Nem o log pode derrubar quem chamou.
  }
}
