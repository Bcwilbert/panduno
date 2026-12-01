// Camada de IA (onboarding-ia, ticket 04), sem banco: contrato da interface para os três adaptadores, limites (B8),
// contas de custo e garantias estáticas. A parte com banco (tetos, idempotência, consumo no Center) está em
// ia-camada-integracao.test.ts.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  adaptadorAnthropic,
  adaptadorOpenAi,
  adaptadorSimulado,
  ErroIa,
  type AdaptadorIa,
  type PassoSimulado,
  type PedidoIa,
  type RequisicaoHttp,
  type RespostaHttp,
} from "../src/lib/ia/adaptadores";
import { conferirLimites } from "../src/lib/ia/chamar";
import { custoMicro, diaEmSaoPaulo, estimarCustoMicro, mesEmSaoPaulo } from "../src/lib/ia/custo";
import { LIMITES } from "../src/lib/ia/limites";
import { FORNECEDORES, PRECOS_FONTE } from "../src/lib/ia/catalogo";
import { registrarErro } from "../src/lib/log";
import { avisoDoSimulado } from "../src/lib/ia/aviso-simulado";

const RAIZ_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANARIO = "CANARIO-camada-" + "w".repeat(24);

// Comportamentos do contrato, descritos uma vez e traduzidos para cada fornecedor.
type Caso = { tipo: "ok"; texto: string; entrada: number; saida: number } | { tipo: "status"; status: number } | { tipo: "corpo_invalido" } | { tipo: "sem_texto" };

// Respostas gravadas no formato de cada API (sem chamada paga).
function corpoAnthropic(c: Caso): RespostaHttp {
  if (c.tipo === "status") return { status: c.status, corpo: JSON.stringify({ type: "error", error: { message: `chave ${CANARIO} recusada` } }) };
  if (c.tipo === "corpo_invalido") return { status: 200, corpo: "<html>gateway</html>" };
  if (c.tipo === "sem_texto") return { status: 200, corpo: JSON.stringify({ content: [], usage: { input_tokens: 5, output_tokens: 0 } }) };
  return { status: 200, corpo: JSON.stringify({ id: "msg_1", type: "message", role: "assistant", content: [{ type: "text", text: c.texto }], stop_reason: "end_turn", usage: { input_tokens: c.entrada, output_tokens: c.saida } }) };
}
function corpoOpenAi(c: Caso): RespostaHttp {
  if (c.tipo === "status") return { status: c.status, corpo: JSON.stringify({ error: { message: `Incorrect API key provided: ${CANARIO}` } }) };
  if (c.tipo === "corpo_invalido") return { status: 200, corpo: "not json" };
  if (c.tipo === "sem_texto") return { status: 200, corpo: JSON.stringify({ choices: [{ message: { content: null } }], usage: { prompt_tokens: 5, completion_tokens: 0 } }) };
  return { status: 200, corpo: JSON.stringify({ id: "chatcmpl_1", choices: [{ index: 0, message: { role: "assistant", content: c.texto }, finish_reason: "stop" }], usage: { prompt_tokens: c.entrada, completion_tokens: c.saida } }) };
}
function passoSimulado(c: Caso): PassoSimulado {
  if (c.tipo === "status") return { tipo: "status", status: c.status };
  if (c.tipo === "corpo_invalido" || c.tipo === "sem_texto") return { tipo: "invalida" };
  return { tipo: "ok", texto: c.texto, tokensEntrada: c.entrada, tokensSaida: c.saida };
}

type Fabrica = { nome: string; criar: (c: Caso) => { adaptador: AdaptadorIa; requisicoes: RequisicaoHttp[]; pedidos: PedidoIa[] } };
const FABRICAS: Fabrica[] = [
  {
    nome: "Anthropic",
    criar: (c) => {
      const requisicoes: RequisicaoHttp[] = [];
      return { requisicoes, pedidos: [], adaptador: adaptadorAnthropic(async (r) => (requisicoes.push(r), corpoAnthropic(c))) };
    },
  },
  {
    nome: "OpenAI",
    criar: (c) => {
      const requisicoes: RequisicaoHttp[] = [];
      return { requisicoes, pedidos: [], adaptador: adaptadorOpenAi(async (r) => (requisicoes.push(r), corpoOpenAi(c))) };
    },
  },
  {
    nome: "simulado",
    criar: (c) => {
      const pedidos: PedidoIa[] = [];
      return { requisicoes: [], pedidos, adaptador: adaptadorSimulado([passoSimulado(c)], pedidos) };
    },
  },
];

const pedido = (formato: "texto" | "json" = "texto"): PedidoIa => ({
  chave: CANARIO,
  modelo: "modelo-x",
  sistema: "Você é o Panduno.",
  mensagens: [{ papel: "user", texto: "Oi, somos uma padaria." }],
  maxTokensSaida: LIMITES.saidaMaxTokens,
  formato,
  signal: new AbortController().signal,
});

for (const f of FABRICAS) {
  test(`contrato (${f.nome}): resposta boa traz o texto e os tokens informados`, async () => {
    const { adaptador } = f.criar({ tipo: "ok", texto: '{"resposta":"Que bom!"}', entrada: 120, saida: 30 });
    assert.deepEqual(await adaptador.gerar(pedido("json")), { texto: '{"resposta":"Que bom!"}', tokensEntrada: 120, tokensSaida: 30 });
  });

  for (const [status, tipo] of [[401, "chave_recusada"], [403, "chave_recusada"], [429, "limite"], [500, "erro"], [503, "erro"]] as const) {
    test(`contrato (${f.nome}): HTTP ${status} vira ${tipo}, sem corpo nem chave no erro`, async () => {
      const { adaptador } = f.criar({ tipo: "status", status });
      const erro = await adaptador.gerar(pedido()).catch((e) => e);
      assert.ok(erro instanceof ErroIa);
      assert.equal(erro.tipo, tipo);
      assert.ok(!JSON.stringify({ m: erro.message, s: String(erro), ...erro }).includes(CANARIO));
    });
  }

  test(`contrato (${f.nome}): corpo que não é JSON ou sem texto vira resposta_invalida`, async () => {
    for (const c of [{ tipo: "corpo_invalido" }, { tipo: "sem_texto" }] as Caso[]) {
      const erro = await f.criar(c).adaptador.gerar(pedido()).catch((e) => e);
      assert.ok(erro instanceof ErroIa && erro.tipo === "resposta_invalida", `${f.nome} ${c.tipo}`);
    }
  });
}

test("Anthropic: endereço fixo, chave no cabeçalho, roteiro em system e pedido de JSON quando há esquema", async () => {
  const { adaptador, requisicoes } = FABRICAS[0].criar({ tipo: "ok", texto: "{}", entrada: 1, saida: 1 });
  await adaptador.gerar(pedido("json"));
  const r = requisicoes[0];
  assert.equal(r.url, "https://api.anthropic.com/v1/messages");
  assert.equal(r.headers["x-api-key"], CANARIO);
  const corpo = JSON.parse(r.corpo);
  assert.equal(corpo.max_tokens, LIMITES.saidaMaxTokens);
  assert.deepEqual(corpo.output_config, { effort: "low" }, "esforço baixo: o raciocínio conta em max_tokens");
  assert.equal(r.headers["anthropic-version"], "2026-10-21");
  assert.match(corpo.system, /JSON/);
  assert.deepEqual(corpo.messages, [{ role: "user", content: "Oi, somos uma padaria." }]);
});

test("OpenAI: endereço fixo, chave no cabeçalho, roteiro como mensagem de sistema e response_format json", async () => {
  const { adaptador, requisicoes } = FABRICAS[1].criar({ tipo: "ok", texto: "{}", entrada: 1, saida: 1 });
  await adaptador.gerar(pedido("json"));
  const r = requisicoes[0];
  assert.equal(r.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(r.headers.authorization, `Bearer ${CANARIO}`);
  const corpo = JSON.parse(r.corpo);
  assert.equal(corpo.max_completion_tokens, LIMITES.saidaMaxTokens);
  assert.equal(corpo.reasoning_effort, "low", "esforço baixo, nunca \"none\" (o gpt-6.2-sol recusa)");
  assert.equal(corpo.messages[0].role, "system");
  assert.deepEqual(corpo.response_format, { type: "json_object" });
});

test("erro do fornecedor no log: só tipo e status, nunca a chave", () => {
  const espiao = mock.method(console, "error", () => {});
  try {
    registrarErro("[ia] chamada falhou:", new ErroIa("chave_recusada", 401));
    const log = espiao.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
    assert.equal(log, "[ia] chamada falhou: ErroIa (HTTP 401): fornecedor de IA: chave_recusada");
  } finally {
    espiao.mock.restore();
  }
});

test("B8: limites de entrada no ponto exato passam e logo acima são recusados", () => {
  const um = (n: number) => [{ papel: "user" as const, texto: "a".repeat(n) }];
  assert.equal(conferirLimites("", um(LIMITES.mensagemMaxCaracteres)), true);
  assert.equal(conferirLimites("", um(LIMITES.mensagemMaxCaracteres + 1)), false);
  const muitas = (n: number) => Array.from({ length: n }, (_, i) => ({ papel: (i % 2 ? "assistant" : "user") as "user" | "assistant", texto: "ok" }));
  assert.equal(conferirLimites("", muitas(LIMITES.mensagensMax)), true);
  assert.equal(conferirLimites("", muitas(LIMITES.mensagensMax + 1)), false);
  const sistema = "s".repeat(LIMITES.contextoMaxCaracteres - 10);
  assert.equal(conferirLimites(sistema, [{ papel: "user", texto: "a".repeat(10) }]), true);
  assert.equal(conferirLimites(sistema, [{ papel: "user", texto: "a".repeat(11) }]), false);
  assert.equal(conferirLimites("", []), false, "sem mensagem não sai");
});

test("B8: resposta maior que o limite é inválida", async () => {
  const grande = { status: 200, corpo: JSON.stringify({ content: [{ type: "text", text: "x".repeat(LIMITES.respostaMaxBytes) }], usage: {} }) };
  const erro = await adaptadorAnthropic(async () => grande).gerar(pedido()).catch((e) => e);
  assert.ok(erro instanceof ErroIa && erro.tipo === "resposta_invalida");
});

test("custo: preço por milhão × tokens, estimativa conservadora, preços com data da fonte", () => {
  assert.equal(custoMicro({ entrada: 2, saida: 10 }, 1000, 100), 3000n);
  assert.equal(custoMicro({ entrada: 0.1, saida: 0.5 }, 3, 1), 1n, "arredonda para cima");
  assert.equal(estimarCustoMicro("anthropic", "claude-sonnet-5-5", 1000, 800), BigInt(500 * 2 + 800 * 10));
  assert.equal(estimarCustoMicro("anthropic", "gpt-6-luna", 1000, 800), null);
  assert.match(PRECOS_FONTE, /^\d{4}-\d{2}-\d{2}$/);
  for (const f of FORNECEDORES) for (const m of f.modelos) assert.ok(m.preco.entrada > 0 && m.preco.saida > 0, m.id);
});

test("mês e dia no fuso de São Paulo: o teto geral vira no dia 1º às 00:00 de lá", () => {
  assert.equal(mesEmSaoPaulo(new Date("2026-12-01T02:59:00Z")), "2026-11");
  assert.equal(mesEmSaoPaulo(new Date("2026-12-01T03:00:00Z")), "2026-12");
  assert.equal(diaEmSaoPaulo(new Date("2026-12-01T03:00:00Z")), "2026-12-01");
});

async function arquivos(dir: string): Promise<string[]> {
  const saida: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) saida.push(...(await arquivos(p)));
    else if (/\.tsx?$/.test(e.name)) saida.push(p);
  }
  return saida;
}

test("A7 (estático): o worker nunca chama a IA, então resposta lenta não atrasa os turnos das lojas", async () => {
  for (const f of [...(await arquivos(path.join(RAIZ_APP, "src", "worker"))), path.join(RAIZ_APP, "scripts", "worker.ts")]) {
    const t = await readFile(f, "utf8");
    assert.ok(!/lib\/ia\/(chamar|adaptadores)/.test(t), `${path.relative(RAIZ_APP, f)} importa a chamada de IA`);
  }
});

test("simulado do ensaio de telas: um passo por chamada, tirado do arquivo; a fala acha a mensagem pelo trecho", async () => {
  const pasta = await mkdtemp(path.join(tmpdir(), "simulado-"));
  const arquivo = path.join(pasta, "roteiro.jsonl");
  try {
    await writeFile(arquivo, [
      JSON.stringify({ tipo: "fala", resposta: "Anotado.", fatos: [{ item: "dias_funcionamento", valor: "terça a sábado", trecho: "de terça a sábado" }, { item: "pico", valor: "18h", trecho: "não está em mensagem nenhuma" }] }),
      "isto não é JSON",
      JSON.stringify({ tipo: "ok", texto: "segunda" }),
    ].join("\n") + "\n");
    const ad = adaptadorSimulado([{ tipo: "ok", texto: "da lista" }], [], false, arquivo);
    const base = { chave: "x", modelo: "m", sistema: "s", maxTokensSaida: 10, formato: "json" as const, signal: new AbortController().signal };
    const mensagens = [
      { papel: "user" as const, texto: "M1: Somos uma lanchonete.\n\nM2: Abrimos de Terça a Sábado, no jantar." },
      { papel: "assistant" as const, texto: "Entendi." },
      { papel: "user" as const, texto: "M3: A equipe chega às 16h." },
    ];
    const r1 = JSON.parse((await ad.gerar({ ...base, mensagens })).texto);
    assert.deepEqual(r1.fatos, [
      { item: "dias_funcionamento", valor: "terça a sábado", mensagem: "M2", trecho: "de terça a sábado" },
      { item: "pico", valor: "18h", mensagem: "M0", trecho: "não está em mensagem nenhuma" },
    ]);
    assert.equal(r1.resposta, "Anotado.");
    assert.equal((await ad.gerar({ ...base, mensagens })).texto, "da lista", "linha que não é JSON é descartada e vale a lista");
    assert.equal((await ad.gerar({ ...base, mensagens })).texto, "segunda");
    assert.match((await ad.gerar({ ...base, mensagens })).texto, /Pode me contar mais/, "arquivo vazio: resposta padrão");
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test("09: com o simulado ligado, app e worker avisam no log ao subir; desligado, nada", () => {
  assert.equal(avisoDoSimulado({}), null);
  assert.equal(avisoDoSimulado({ IA_FORNECEDOR_SIMULADO: "desligado" }), null);
  assert.match(avisoDoSimulado({ IA_FORNECEDOR_SIMULADO: "ligado" })!, /SIMULADO ligado.*Nunca ligue em produção/);
  assert.match(avisoDoSimulado({ IA_FORNECEDOR_SIMULADO: "ligado", IA_SIMULADO_ROTEIRO: "/tmp/x" })!, /IA_SIMULADO_ROTEIRO/);
});
