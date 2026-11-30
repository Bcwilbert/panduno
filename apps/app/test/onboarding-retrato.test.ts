// Retrato da loja (ticket 07), sem banco: linhas e lacunas, resumo fiel (C1) e o que depende de cada item (B5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPENDENCIAS, montarRetrato, resumoDaIaEhFiel, resumoFiel, retratoParcial, temMudancaPendente } from "../src/lib/onboarding/retrato";
import type { Dossie } from "../src/lib/onboarding/dossie";

const c = (item: keyof Dossie & string, valor: string) => ({ item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor }) as NonNullable<Dossie[keyof Dossie]>;
const d: Dossie = {
  tipo_operacao: c("tipo_operacao", "uma doceria"),
  dias_funcionamento: c("dias_funcionamento", "de terça a domingo"),
  horario_atendimento: c("horario_atendimento", "das 9h às 19h"),
  funcao_caixa: c("funcao_caixa", "a gerente"),
  horario_abertura_caixa: c("horario_abertura_caixa", "às 17h30"),
  pico: { item: "pico", valor: null, situacao: "NAO_INFORMADO", mensagemId: null, trecho: null },
};

test("retrato: valor, não informado e mudança a confirmar; parcial quando há lacuna", () => {
  const blocos = montarRetrato({ ...d, tem_caixa: { ...c("tem_caixa", "sim"), valorProposto: "não" } });
  const linhas = blocos.flatMap((b) => b.linhas);
  assert.equal(linhas.find((l) => l.item === "tipo_operacao")?.situacao, "informado");
  assert.equal(linhas.find((l) => l.item === "pico")?.situacao, "nao_informado");
  assert.equal(linhas.find((l) => l.item === "chegada_equipe")?.situacao, "nao_informado", "item nunca falado também é lacuna");
  const t = linhas.find((l) => l.item === "tem_caixa")!;
  assert.equal(t.situacao, "mudanca");
  assert.equal(t.valor, "sim", "o valor antigo vale até confirmar");
  assert.equal(t.proposto, "não");
  assert.equal(retratoParcial(blocos), true);
  assert.equal(temMudancaPendente(blocos), true);
});

test("C1: o resumo do código afirma só fatos confirmados e escreve as lacunas", () => {
  const linhas = resumoFiel({ ...d, chegada_equipe: { item: "chegada_equipe", valor: "às 16h", situacao: "INFORMADO", mensagemId: "m2", trecho: "às 16h" } });
  const texto = linhas.join(" ");
  assert.ok(linhas.length >= 3 && linhas.length <= 6);
  assert.match(texto, /uma doceria/);
  assert.match(texto, /de terça a domingo, das 9h às 19h/);
  assert.match(texto, /A chegada da equipe não foi informada/, "fato só informado (não confirmado) não entra");
  assert.ok(!texto.includes("16h"));
});

test("C1: resumo da IA com dia, pessoa ou número inventado não vale; fiel vale", () => {
  assert.equal(resumoDaIaEhFiel(["A loja é uma doceria.", "Atende de terça a domingo, das 9h às 19h.", "A gerente abre o caixa às 17h30."], d), true);
  assert.equal(resumoDaIaEhFiel(["A loja é uma doceria.", "Atende de terça a sábado.", "A gerente abre o caixa às 17h30."], d), false, "dia inventado");
  assert.equal(resumoDaIaEhFiel(["A loja é uma doceria.", "A gerente Joana abre o caixa.", "Atende das 9h às 19h."], d), false, "pessoa inventada");
  assert.equal(resumoDaIaEhFiel(["A loja é uma doceria com 15 funcionários.", "Atende das 9h às 19h.", "O caixa abre às 17h30."], d), false, "número inventado");
  assert.equal(resumoDaIaEhFiel(["A loja é uma doceria.", "Atende das 9h às 20h.", "O caixa abre às 17h30."], d), false, "horário inventado");
});

test("B5: mudar o horário do caixa refaz só o que depende dele", () => {
  assert.deepEqual([...DEPENDENCIAS.horario_abertura_caixa].sort(), ["pontos", "resumo", "sugestao_abertura_caixa"]);
  assert.deepEqual([...DEPENDENCIAS.primeira_atividade], ["resumo"], "a primeira atividade não mexe na sugestão nem nos pontos");
});
