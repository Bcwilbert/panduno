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
