import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMPO_CHAVE, dolaresParaCampo, formatarDolares, lerDolares, mudancasDaConfig, validarConfig, type ConfigAtual, type EntradaConfig } from "./ia/regras";
import { FORNECEDORES, combinacaoValida } from "./ia/catalogo";
import { MATRIZ, ROLES, podeEditar, podeVer } from "./permissoes";

const CANARIO = "CANARIO-ia-" + "z".repeat(30);
const vazio: ConfigAtual = { ligada: false, fornecedor: null, modelo: null, temChave: false, tetoLevantamentoCentavos: null, tetoMensalCentavos: null, lojas: [] };
const salvo: ConfigAtual = { ...vazio, ligada: true, fornecedor: "anthropic", modelo: "claude-sonnet-5-5", temChave: true, tetoLevantamentoCentavos: 100, tetoMensalCentavos: 3000, lojas: [{ tenantId: "lj_modelo", desde: "2026-11-30T10:00:00.000Z" }] };
const MODELOS = new Set(["lj_modelo"]);

function entrada(p: Partial<EntradaConfig> = {}): EntradaConfig {
  return { fornecedor: "anthropic", modelo: "claude-sonnet-5-5", chave: "", ligada: true, lojas: ["lj_modelo"], tetoLevantamento: "1,00", tetoMensal: "30,00", camposRecebidos: ["fornecedor", "modelo", "chave", "ligada", "loja", "tetoLevantamento", "tetoMensal"], ...p };
}

test("lista fixa: Anthropic e OpenAI, cada uma com os seus modelos e endereço https fixo", () => {
  assert.deepEqual(FORNECEDORES.map((f) => f.id), ["anthropic", "openai"]);
  for (const f of FORNECEDORES) {
    assert.match(f.api, /^https:\/\/api\.(anthropic|openai)\.com$/);
    assert.ok(f.modelos.length > 0);
  }
  assert.equal(combinacaoValida("anthropic", "claude-sonnet-5-5"), true);
  assert.equal(combinacaoValida("anthropic", "gpt-6-luna"), false, "modelo de outro fornecedor");
  assert.equal(combinacaoValida("google", "gemini"), false);
});

test("dólares: vírgula ou ponto, vazio é sem teto, negativo e texto são recusados", () => {
  assert.equal(lerDolares("1,00"), 100);
  assert.equal(lerDolares("US$ 1,5"), 150);
  assert.equal(lerDolares("30.25"), 3025);
  assert.equal(lerDolares("0"), 0);
  assert.equal(lerDolares(""), null);
  assert.equal(lerDolares("-1"), "negativo");
  assert.equal(lerDolares("um real"), "invalido");
  assert.equal(lerDolares("1,234"), "invalido");
  assert.equal(formatarDolares(3000), "US$ 30,00");
  assert.equal(formatarDolares(123456), "US$ 1.234,56");
  assert.equal(dolaresParaCampo(150), "1,50");
});

test("campo da chave vazio mantém a chave salva quando o fornecedor não muda", () => {
  const v = validarConfig(salvo, entrada(), MODELOS);
  assert.ok(v.ok);
  assert.equal(v.nova.chaveNova, null);
});

test("trocar de fornecedor com a chave em branco é recusado", () => {
  const v = validarConfig(salvo, entrada({ fornecedor: "openai", modelo: "gpt-6-luna" }), MODELOS);
  assert.ok(!v.ok);
  assert.equal(v.erros.chave, "Ao trocar de fornecedor, cole a chave nova.");
});

test("combinação inválida e teto negativo são recusados sem ecoar a chave", () => {
  const v = validarConfig(salvo, entrada({ modelo: "gpt-6-luna", tetoMensal: "-5", chave: CANARIO }), MODELOS);
  assert.ok(!v.ok);
  assert.equal(v.erros.modelo, "Escolha um modelo da lista.");
  assert.equal(v.erros.tetoMensal, "Use um valor igual ou maior que zero.");
  assert.ok(!JSON.stringify(v).includes(CANARIO), "a chave não volta no resultado da validação");
});

test("qualquer campo de endereço é recusado", () => {
  for (const campo of ["url", "baseUrl", "endpoint", "host", "endereco"]) {
    const v = validarConfig(salvo, entrada({ camposRecebidos: ["fornecedor", campo], chave: CANARIO }), MODELOS);
    assert.ok(!v.ok);
    assert.equal(v.geral, "endereco_livre");
    assert.ok(!JSON.stringify(v).includes(CANARIO));
  }
});

test("piloto: só loja de cliente marcado como modelo pode ser habilitada", () => {
  const v = validarConfig(salvo, entrada({ lojas: ["lj_modelo", "lj_cliente"] }), MODELOS);
  assert.ok(!v.ok);
  assert.equal(v.geral, "loja_recusada");
});

test("ligar sem nenhuma chave salva pede a chave", () => {
  const v = validarConfig(vazio, entrada(), MODELOS);
  assert.ok(!v.ok);
  assert.equal(v.erros.chave, "Cole a chave da API para ligar a inteligência artificial.");
});

test("chave curta ou com espaço é recusada sem ecoar", () => {
  for (const chave of ["curta", "sk-ant com espaço no meio da chave"]) {
    const v = validarConfig(vazio, entrada({ chave }), MODELOS);
    assert.ok(!v.ok);
    assert.ok(v.erros.chave);
    assert.ok(!v.erros.chave!.includes(chave));
  }
});

test("histórico: quem habilita, troca modelo, tetos e chave; a chave aparece sem valor", () => {
  const v = validarConfig(salvo, entrada({ modelo: "claude-haiku-5-5", chave: CANARIO, tetoLevantamento: "0,50", lojas: [] }), MODELOS);
  assert.ok(v.ok);
  const m = mudancasDaConfig(salvo, v.nova, () => "Loja Modelo");
  assert.deepEqual(m, [
    { campo: "Modelo", antes: "Claude Sonnet 5.5", depois: "Claude Haiku 5.5" },
    { campo: CAMPO_CHAVE, antes: null, depois: null },
    { campo: "Teto por levantamento", antes: "US$ 1,00", depois: "US$ 0,50" },
    { campo: "Loja Modelo", antes: "Habilitada", depois: "Não habilitada" },
  ]);
  assert.ok(!JSON.stringify(m).includes(CANARIO));
});

test("loja que continua habilitada mantém a data em que foi habilitada", () => {
  const v = validarConfig(salvo, entrada(), MODELOS, new Date("2026-12-05T00:00:00Z"));
  assert.ok(v.ok);
  assert.equal(v.nova.lojas[0].desde, "2026-11-30T10:00:00.000Z");
});

test("permissão: só o Dono vê e edita a área ia", () => {
  for (const r of ROLES) {
    assert.equal(podeVer(r, "ia"), r === "OWNER", r);
    assert.equal(podeEditar(r, "ia"), r === "OWNER", r);
  }
  assert.equal(MATRIZ.OWNER.ia, "tudo");
});
