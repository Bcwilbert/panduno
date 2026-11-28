import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularMulta, calcularRetencao, mesesCompletos, somarMeses, teveAvisoPrevio, type PoliticaParametros } from "./politica-comercial";

const politica: PoliticaParametros = {
  multaModo: "DESCONTO_MESES_RESTANTES",
  mensalidadeReferenciaCentavos: 11990,
  multaTetoPercentualRestante: 50,
  avisoPrevioDias: 30,
  retencaoComAvisoDias: 30,
  retencaoSemAvisoDias: 0,
  retencaoFiscalAnos: 5,
};
const anual = { precoCentavos: 5990, fidelidadeMeses: 12 };
const semestral = { precoCentavos: 8990, fidelidadeMeses: 6 };
const mensal = { precoCentavos: 11990, fidelidadeMeses: 0 };
const d = (s: string) => new Date(`${s}T12:00:00Z`);

test("meses completos respeitam o dia do mês", () => {
  assert.equal(mesesCompletos(d("2027-01-10"), d("2027-04-09")), 2);
  assert.equal(mesesCompletos(d("2027-01-10"), d("2027-04-10")), 3);
  assert.equal(mesesCompletos(d("2027-01-31"), d("2027-02-28")), 1);
  assert.equal(mesesCompletos(d("2027-01-10"), d("2027-01-10")), 0);
});

test("somar meses não estoura o fim do mês", () => {
  assert.equal(somarMeses(d("2027-01-31"), 1).toISOString().slice(0, 10), "2027-02-28");
});

test("exemplo do PRD: Anual que sai no mês 4 tem 8 meses restantes e fórmula de R$ 480,00", () => {
  const r = calcularMulta(politica, anual, d("2027-01-10"), d("2027-04-20"));
  assert.equal(r.mesesRestantes, 8);
  assert.equal(r.brutoCentavos, 48000);
});

test("o teto de 50% das mensalidades restantes vale quando é menor: R$ 480,00 vira R$ 239,60", () => {
  const r = calcularMulta(politica, anual, d("2027-01-10"), d("2027-04-20"));
  assert.equal(r.tetoCentavos, 23960);
  assert.equal(r.valorCentavos, 23960);
  assert.equal(r.tetoAplicado, true);
});

test("teto de 100% ainda limita em R$ 479,20, porque 5990 x 8 é menor que a fórmula", () => {
  const r = calcularMulta({ ...politica, multaTetoPercentualRestante: 100 }, anual, d("2027-01-10"), d("2027-04-20"));
  assert.equal(r.valorCentavos, 47920);
  assert.equal(r.tetoAplicado, true);
});

test("fórmula menor que o teto: Semestral no mês 2", () => {
  const r = calcularMulta(politica, semestral, d("2027-01-10"), d("2027-02-15"));
  assert.equal(r.mesesRestantes, 4);
  assert.equal(r.brutoCentavos, 12000);
  assert.equal(r.tetoCentavos, 17980);
  assert.equal(r.valorCentavos, 12000);
  assert.equal(r.tetoAplicado, false);
});

test("plano Mensal não tem multa; depois do fim da fidelidade também não", () => {
  assert.equal(calcularMulta(politica, mensal, d("2027-01-10"), d("2027-02-15")).valorCentavos, 0);
  assert.equal(calcularMulta(politica, anual, d("2027-01-10"), d("2028-01-10")).valorCentavos, 0);
  assert.equal(calcularMulta(politica, anual, d("2027-01-10"), d("2027-12-20")).valorCentavos, 0);
});

test("saída no 1º mês (mês corrente já pago, sem devolução) deixa 11 mensalidades", () => {
  const r = calcularMulta(politica, anual, d("2027-01-10"), d("2027-01-12"));
  assert.equal(r.mesesRestantes, 11);
});

test("modo de multa desconhecido é erro, não zero silencioso", () => {
  assert.throws(() => calcularMulta({ ...politica, multaModo: "OUTRO" }, anual, d("2027-01-10"), d("2027-04-20")));
});

test("aviso prévio de 30 dias", () => {
  assert.equal(teveAvisoPrevio(politica, d("2027-01-01"), d("2027-01-31")), true);
  assert.equal(teveAvisoPrevio(politica, d("2027-01-01"), d("2027-01-30")), false);
});

test("retenção com aviso: 30 dias de leitura e exportação, depois a exclusão", () => {
  const r = calcularRetencao(politica, true, d("2027-06-01"));
  assert.equal(r.exportacaoAte?.toISOString().slice(0, 10), "2027-07-01");
  assert.equal(r.exclusaoEm.toISOString().slice(0, 10), "2027-07-01");
  assert.equal(r.retencaoFiscalAte.toISOString().slice(0, 10), "2032-06-01");
});

test("retenção sem aviso: sem janela de exportação e exclusão programada na hora", () => {
  const r = calcularRetencao(politica, false, d("2027-06-01"));
  assert.equal(r.exportacaoAte, null);
  assert.equal(r.exclusaoEm.toISOString().slice(0, 10), "2027-06-01");
});
