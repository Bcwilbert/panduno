import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { descreverErro, limparMensagem, registrarErro } from "../src/lib/log";

// Erro com cara de resposta de fornecedor: o canário vai no corpo, nos cabeçalhos, na causa, na requisição e na pilha.
const CANARIO = "CANARIO-7f3a9c";
function erroDoFornecedor() {
  const e = new Error("O fornecedor recusou a chamada", { cause: new Error(`causa com ${CANARIO}`) }) as Error & Record<string, unknown>;
  e.name = "ErroDoFornecedor";
  e.code = "rate_limit";
  e.status = 429;
  e.body = { erro: `texto do cliente ${CANARIO}` };
  e.headers = { authorization: `Bearer ${CANARIO}`, "x-api-key": CANARIO };
  e.request = { corpo: `mensagem do titular ${CANARIO}` };
  e.stack = `ErroDoFornecedor: ${CANARIO}\n    at chamar (fornecedor.ts:1:1)`;
  return e;
}

function capturar(fn: () => void): string {
  const espiao = mock.method(console, "error", () => {});
  try {
    fn();
    return espiao.mock.calls.map((c) => c.arguments.map(String).join(" ")).join("\n");
  } finally {
    espiao.mock.restore();
  }
}

test("o log traz a mensagem útil e nenhuma ocorrência do canário", () => {
  const log = capturar(() => registrarErro("[ia] chamada falhou:", erroDoFornecedor()));
  assert.ok(!log.includes(CANARIO), `o canário vazou: ${log}`);
  assert.equal(log, "[ia] chamada falhou: ErroDoFornecedor (rate_limit, HTTP 429): O fornecedor recusou a chamada");
});

test("registrarErro passa um único texto ao console, nunca o objeto", () => {
  const espiao = mock.method(console, "error", () => {});
  try {
    registrarErro("[app] erro inesperado:", erroDoFornecedor());
    assert.equal(espiao.mock.callCount(), 1);
    const args = espiao.mock.calls[0].arguments;
    assert.equal(args.length, 1);
    assert.equal(typeof args[0], "string");
  } finally {
    espiao.mock.restore();
  }
});

test("valor lançado que não é Error não vai para o log", () => {
  assert.equal(descreverErro(`corpo cru ${CANARIO}`), "valor lançado não é Error (string)");
  assert.equal(descreverErro({ corpo: CANARIO }), "valor lançado não é Error (object)");
  assert.equal(descreverErro(null), "valor lançado não é Error (null)");
});

test("credencial dentro da própria mensagem é ocultada", () => {
  const chave = "sk-ant-api03-" + "x".repeat(40);
  const texto = descreverErro(new Error(`Chave inválida: ${chave}; Authorization: Bearer abc.def.ghi; whsec_${"a".repeat(20)}`));
  assert.ok(!texto.includes(chave) && !texto.includes("abc.def.ghi") && !texto.includes("whsec_a"), texto);
  assert.match(texto, /Chave inválida: \[oculto\]/);
});

test("mensagem longa é cortada e fica numa linha só", () => {
  const texto = limparMensagem(`linha 1\nlinha 2 ${"palavra ".repeat(100)}`);
  assert.ok(!texto.includes("\n"));
  assert.ok(texto.length <= 201);
  assert.ok(texto.startsWith("linha 1 linha 2"));
});

test("nunca lança, mesmo com message ou name que não são texto, ou com getter que lança", () => {
  const casos: unknown[] = [
    Object.assign(new Error("x"), { message: 42 }),
    Object.assign(new Error("x"), { name: 5 }),
    Object.assign(new Error("x"), { message: { texto: CANARIO } }),
    Object.assign(new Error("x"), { name: { CANARIO } }),
    Object.defineProperty(new Error("x"), "message", { get() { throw new Error(CANARIO); } }),
    Object.defineProperty(new Error("x"), "code", { get() { throw new Error(CANARIO); } }),
    Object.assign(new Error("x"), { code: { CANARIO }, status: "429" }),
  ];
  for (const e of casos) {
    const log = capturar(() => registrarErro("[ctx]", e));
    assert.match(log, /^\[ctx\] /);
    assert.ok(!log.includes(CANARIO), log);
  }
  assert.equal(descreverErro(Object.assign(new Error("x"), { message: 42 })), "Error: sem mensagem");
  assert.equal(descreverErro(Object.assign(new Error("falhou"), { name: 5 })), "Error: falhou");
});

test("mensagem enorme é cortada antes das expressões regulares", () => {
  const inicio = Date.now();
  const texto = limparMensagem(" ".repeat(4_000_000) + "fim");
  assert.ok(Date.now() - inicio < 500, "não pode segurar o laço de eventos");
  assert.ok(texto.length <= 201);
});

test("oculta senha em endereço, pares de credencial, e-mail e CPF; poupa identificadores do Panduno", () => {
  const t = limparMensagem(
    "conexão postgresql://panduno_app:s3nh4@db:5432/x falhou; password=abc123 api_key: xyz token=t0k " +
      "contato fulano@exemplo.com.br cpf 123.456.789-09 banco panduno_t_0123456789abcdef01234567 role panduno_app_0123456789abcdef01234567 " +
      "loja lj_0123456789abcdef01234567 id 123e4567-e89b-12d3-a456-426614174000",
  );
  for (const vazado of ["s3nh4", "abc123", "xyz", "t0k", "fulano@", "123.456.789-09"]) assert.ok(!t.includes(vazado), `${vazado} vazou: ${t}`);
  for (const fica of ["panduno_t_0123456789abcdef01234567", "panduno_app_0123456789abcdef01234567", "lj_0123456789abcdef01234567", "123e4567-e89b-12d3-a456-426614174000"]) {
    assert.ok(limparMensagem(`id ${fica}`).includes(fica), fica);
  }
});

test("o log.ts do app e o do Center são iguais (fora a linha que aponta um para o outro)", async () => {
  const { readFile } = await import("node:fs/promises");
  const semAponte = (t: string) => t.split("\n").filter((l) => !l.startsWith("// O mesmo arquivo existe em")).join("\n");
  const app = await readFile(new URL("../src/lib/log.ts", import.meta.url), "utf8");
  const center = await readFile(new URL("../../admin/src/lib/log.ts", import.meta.url), "utf8");
  assert.equal(semAponte(app), semAponte(center));
});

test("revisão do 01: prefixo com sublinhado, pass, valor entre aspas, endereço com senha difícil, controle e host preservado", () => {
  const casos: [string, string[], string[]][] = [
    ["DB_PASSWORD=abc SMTP_PASS=xyz access_token=t1 client_secret=s2 pass=p3", ["abc", "xyz", "t1", "s2", "p3"], ["DB_PASSWORD=[oculto]", "SMTP_PASS=[oculto]"]],
    ['password: "duas palavras" e senha=\'tres palavras aqui\'', ["duas palavras", "tres palavras"], []],
    ["redis://:segredo1@cache:6379/0", ["segredo1"], ["redis://[oculto]@cache:6379/0"]],
    ["postgresql://u:p@ss@db:5432/x", ["p@ss", "ss@db"], ["postgresql://[oculto]@db:5432/x"]],
    ["postgresql://u:duas palavras@db/x", ["duas palavras"], ["postgresql://[oculto]@db/x"]],
    ["https://ana:segredo@api.exemplo.com/v1", ["segredo", "ana:"], ["https://[oculto]@api.exemplo.com/v1"]],
    ["ssh://git@github.com/repo", [], ["ssh://git@github.com/repo"]],
    ["cor \u001b[31mvermelha\u001b[0m e campainha\u0007 e\rlinha", ["\u001b", "\u0007", "\r"], ["vermelha"]],
  ];
  for (const [entrada, somem, ficam] of casos) {
    const t = limparMensagem(entrada);
    for (const s of somem) assert.ok(!t.includes(s), `"${s}" vazou: ${t}`);
    for (const f of ficam) assert.ok(t.includes(f), `"${f}" sumiu: ${t}`);
  }
  assert.equal(limparMensagem("bypass=ok compass: norte"), "bypass=ok compass: norte", "palavras que só terminam em pass ficam");
});
