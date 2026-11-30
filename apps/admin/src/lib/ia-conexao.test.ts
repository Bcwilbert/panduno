import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { AAD_IA, chaveLegivel, cifraIaDisponivel, cifrarChaveIa, decifrarChaveIa } from "./ia/cripto";
import { classificarStatus, montarRequisicao, testarFornecedor, transporteSimulado, type Requisicao, type Transporte } from "./ia/teste-conexao";
import { TEXTO_RESULTADO } from "./ia/resultado-teste";

const CANARIO = "CANARIO-chave-" + "k".repeat(30);

before(() => {
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

test("cifra da chave: volta igual, não contém a chave e não abre com outra chave de cifra", () => {
  assert.equal(cifraIaDisponivel(), true);
  const c = cifrarChaveIa(CANARIO, "anthropic");
  assert.match(c, /^ia1:/);
  assert.ok(!c.includes(CANARIO));
  assert.equal(decifrarChaveIa(c, "anthropic"), CANARIO);
  assert.notEqual(cifrarChaveIa(CANARIO, "anthropic"), c, "IV novo a cada vez");
  const original = process.env.IA_ENCRYPTION_KEY;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  assert.throws(() => decifrarChaveIa(c, "anthropic"));
  process.env.IA_ENCRYPTION_KEY = original;
  assert.equal(AAD_IA, "panduno:ia:v1");
});

test("texto cifrado adulterado não abre (GCM com dados associados)", () => {
  const [v, iv, tag, dados] = cifrarChaveIa(CANARIO, "anthropic").split(":");
  const outro = Buffer.from(dados, "base64");
  outro[0] ^= 1;
  assert.throws(() => decifrarChaveIa([v, iv, tag, outro.toString("base64")].join(":"), "anthropic"));
  assert.throws(() => decifrarChaveIa([v, iv, tag, dados, "a-mais"].join(":"), "anthropic"), "exatamente 4 partes");
});

test("a chave fica amarrada ao fornecedor: guardada como de outro, não abre", () => {
  const daOpenAi = cifrarChaveIa(CANARIO, "openai");
  assert.equal(decifrarChaveIa(daOpenAi, "openai"), CANARIO);
  assert.throws(() => decifrarChaveIa(daOpenAi, "anthropic"));
  assert.equal(chaveLegivel(daOpenAi, "anthropic"), false);
  assert.equal(chaveLegivel(daOpenAi, "openai"), true);
});

test("chave de cifra só zeros ou igual à da Stripe é recusada", () => {
  const original = process.env.IA_ENCRYPTION_KEY;
  process.env.IA_ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
  assert.equal(cifraIaDisponivel(), false);
  process.env.IA_ENCRYPTION_KEY = original;
  process.env.SETTINGS_ENCRYPTION_KEY = original;
  assert.equal(cifraIaDisponivel(), false);
  delete process.env.SETTINGS_ENCRYPTION_KEY;
  assert.equal(cifraIaDisponivel(), true);
});

test("sem IA_ENCRYPTION_KEY, a cifra se declara indisponível", () => {
  const original = process.env.IA_ENCRYPTION_KEY;
  delete process.env.IA_ENCRYPTION_KEY;
  assert.equal(cifraIaDisponivel(), false);
  process.env.IA_ENCRYPTION_KEY = original;
});

test("requisição de teste: endereço fixo do fornecedor, consulta só o modelo e leva a chave no cabeçalho certo", () => {
  const a = montarRequisicao("anthropic", "claude-sonnet-5-5", CANARIO);
  assert.equal(a.url, "https://api.anthropic.com/v1/models/claude-sonnet-5-5");
  assert.equal(a.headers["x-api-key"], CANARIO);
  const o = montarRequisicao("openai", "gpt-6-luna", CANARIO);
  assert.equal(o.url, "https://api.openai.com/v1/models/gpt-6-luna");
  assert.equal(o.headers.authorization, `Bearer ${CANARIO}`);
  assert.equal(montarRequisicao("openai", "../../x?y", CANARIO).url, "https://api.openai.com/v1/models/..%2F..%2Fx%3Fy");
});

test("status do fornecedor vira um dos cinco resultados", () => {
  assert.equal(classificarStatus(200), "ok");
  assert.equal(classificarStatus(401), "chave_recusada");
  assert.equal(classificarStatus(403), "chave_recusada");
  assert.equal(classificarStatus(429), "limite");
  assert.equal(classificarStatus(500), "erro");
  assert.equal(classificarStatus(404), "erro");
});

function gravador(resposta: (r: Requisicao) => Promise<{ status: number }>): { transporte: Transporte; recebidas: Requisicao[] } {
  const recebidas: Requisicao[] = [];
  return { recebidas, transporte: async (r) => (recebidas.push(r), resposta(r)) };
}

test("simulado: sucesso, chave recusada, limite, erro e demora", async () => {
  const casos: [number | "demora" | "rede", string][] = [[200, "ok"], [401, "chave_recusada"], [429, "limite"], [500, "erro"], ["demora", "demora"], ["rede", "erro"]];
  for (const [comportamento, esperado] of casos) {
    const g = gravador(async ({ signal }) => {
      if (comportamento === "demora") await new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error(`abortou ${CANARIO}`))));
      if (comportamento === "rede") throw Object.assign(new Error(`falha ${CANARIO}`), { headers: { "x-api-key": CANARIO } });
      return { status: comportamento as number };
    });
    const r = await testarFornecedor({ fornecedor: "anthropic", modelo: "claude-haiku-5-5", chave: CANARIO }, { transporte: g.transporte, tempoLimiteMs: 30 });
    assert.equal(r, esperado, String(comportamento));
    assert.equal(g.recebidas.length, 1, "uma única chamada");
    assert.ok(!JSON.stringify(r).includes(CANARIO));
  }
});

test("tempo limite vale mesmo com transporte que ignora o sinal ou responde depois do prazo", async () => {
  const ignora: Transporte = () => new Promise(() => undefined);
  const inicio = Date.now();
  assert.equal(await testarFornecedor({ fornecedor: "openai", modelo: "gpt-6-luna", chave: CANARIO }, { transporte: ignora, tempoLimiteMs: 40 }), "demora");
  assert.ok(Date.now() - inicio < 1000);
  const atrasado: Transporte = () => new Promise((r) => setTimeout(() => r({ status: 200 }), 120));
  assert.equal(await testarFornecedor({ fornecedor: "openai", modelo: "gpt-6-luna", chave: CANARIO }, { transporte: atrasado, tempoLimiteMs: 40 }), "demora");
});

test("os textos dos cinco resultados não trazem corpo nem cabeçalho do fornecedor", () => {
  assert.deepEqual(Object.keys(TEXTO_RESULTADO).sort(), ["chave_recusada", "demora", "erro", "limite", "ok"]);
  assert.match(TEXTO_RESULTADO.demora.texto, /15 segundos/);
});

test("fornecedor simulado do ensaio responde pelo começo da chave, sem rede", async () => {
  const t = transporteSimulado();
  for (const [chave, esperado] of [["sim-ok-123456789012345", "ok"], ["sim-401-12345678901234", "chave_recusada"], ["sim-429-12345678901234", "limite"], ["sim-500-12345678901234", "erro"], ["sim-demora-123456789012", "demora"]] as const) {
    assert.equal(await testarFornecedor({ fornecedor: "openai", modelo: "gpt-6-luna", chave }, { transporte: t, tempoLimiteMs: 30 }), esperado);
  }
});

test("tag de autenticação cortada não abre no Center (16 bytes exigidos)", () => {
  const [v, iv, tag, dados] = cifrarChaveIa(CANARIO, "anthropic").split(":");
  for (const n of [4, 8, 12, 15]) {
    const curta = Buffer.from(tag, "base64").subarray(0, n).toString("base64");
    assert.throws(() => decifrarChaveIa([v, iv, curta, dados].join(":"), "anthropic"), `tag de ${n} bytes`);
  }
});
