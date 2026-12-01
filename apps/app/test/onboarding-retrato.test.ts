// Retrato da loja (ticket 07), sem banco: linhas e lacunas, resumo fiel (C1) e o que depende de cada item (B5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { semArtigoInicial, negaCaixa, type ItemId } from "../src/lib/onboarding/dossie";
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
  assert.equal(linhas.length, 5);
  assert.equal(linhas[0], "Tipo de loja: uma doceria");
  assert.equal(linhas[1], "Atendimento: terça a domingo, 9h às 19h");
  assert.equal(linhas[2], "Chegada da equipe: não informada", "fato só informado (não confirmado) não entra");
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

test("C1 (estrito): resumo da IA só com palavras dos fatos confirmados ou de ligação; os 11 inventados do QA não passam", () => {
  const c = (item: string, valor: string) => ({ item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor });
  const d = {
    tipo_operacao: c("tipo_operacao", "doceria"), tem_caixa: c("tem_caixa", "sim"), dias_funcionamento: c("dias_funcionamento", "terça a domingo"),
    horario_atendimento: c("horario_atendimento", "9h às 19h"), chegada_equipe: c("chegada_equipe", "7h"), primeira_atividade: c("primeira_atividade", "acender o forno"),
    funcao_caixa: c("funcao_caixa", "gerente"), praca_caixa: c("praca_caixa", "balcão"), horario_abertura_caixa: c("horario_abertura_caixa", "9h30"), pico: c("pico", "12h às 14h"),
  } as Parameters<typeof resumoDaIaEhFiel>[1];
  const honesta = ["A loja é uma doceria e abre de terça a domingo, das 9h às 19h.", "A equipe chega às 7h e começa por acender o forno.", "O caixa é aberto pela gerente no balcão às 9h30.", "O movimento aperta das 12h às 14h."];
  assert.equal(resumoDaIaEhFiel(honesta, d), true);
  const inventadas = [
    "Joana abre o caixa.", "a joana abre o caixa.", "A loja tem duas pessoas no caixa.", "A loja tem 2 pessoas no caixa.", "São 3 turnos por dia.",
    "O dono abre a loja.", "A equipe limpa o balcão antes de abrir.", "A loja abre todos os dias.", "A loja também funciona nos fins de semana.",
    "O caixa abre às 21h.", "O caixa começa com R$ 200.",
  ];
  for (const l of inventadas) assert.equal(resumoDaIaEhFiel([...honesta.slice(0, 2), l], d), false, l);
});

test("C1 (estrito): outro alfabeto, dígito de largura total, linha vazia de palavras e negação de fato não passam; lacuna escrita passa", () => {
  const c = (item: string, valor: string) => ({ item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor });
  const d = { tipo_operacao: c("tipo_operacao", "doceria"), dias_funcionamento: c("dias_funcionamento", "terça a domingo") } as Parameters<typeof resumoDaIaEhFiel>[1];
  const ok = "A loja é uma doceria.";
  for (const l of ["Магазин открыт.", "商店开门", "🙂🙂", "A loja tem ３.", "A loja tem ٣.", "A loja não é uma doceria.", "A loja não atende de terça a domingo."]) {
    assert.equal(resumoDaIaEhFiel([ok, l], d), false, l);
  }
  assert.equal(resumoDaIaEhFiel([ok, "O horário de atendimento não foi informado."], d), true);
});

test("09: resumo do código no formato \"rótulo: valor\" com valores curtos e faltas escritas (especificação A4)", () => {
  const c = (item: string, valor: string) => ({ item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor });
  const cheio = {
    tipo_operacao: c("tipo_operacao", "doceria"), dias_funcionamento: c("dias_funcionamento", "terça a domingo"), horario_atendimento: c("horario_atendimento", "9h às 19h"),
    chegada_equipe: c("chegada_equipe", "7h"), primeira_atividade: c("primeira_atividade", "acender o forno"), horario_abertura_caixa: c("horario_abertura_caixa", "9h30"),
    funcao_caixa: c("funcao_caixa", "gerente"), praca_caixa: c("praca_caixa", "balcão"), pico: c("pico", "12h às 14h"),
  } as Parameters<typeof resumoFiel>[0];
  assert.deepEqual(resumoFiel(cheio), [
    "Tipo de loja: doceria",
    "Atendimento: terça a domingo, 9h às 19h",
    "Chegada da equipe: 7h; primeira tarefa: acender o forno",
    "Abertura do caixa: 9h30; quem abre: gerente; praça: balcão",
    "Movimento forte: 12h às 14h",
  ]);
  assert.deepEqual(resumoFiel({ dias_funcionamento: c("dias_funcionamento", "terça a domingo"), primeira_atividade: c("primeira_atividade", "acender o forno"), funcao_caixa: c("funcao_caixa", "gerente") } as Parameters<typeof resumoFiel>[0]), [
    "Tipo de loja: não informado",
    "Atendimento: terça a domingo; horário não informado",
    "Chegada da equipe: horário não informado; primeira tarefa: acender o forno",
    "Abertura do caixa: horário não informado; quem abre: gerente; praça: não informada",
    "Movimento forte: não informado",
  ]);
  assert.deepEqual(resumoFiel({}), ["Tipo de loja: não informado", "Atendimento: não informado", "Chegada da equipe: não informada", "Abertura do caixa: não informada", "Movimento forte: não informado"]);
});

test("09 (A4): valores na tela perdem no máximo uma palavra inicial, pela regra de cada campo; \"a loja não tem caixa\" vale antes da falta", () => {
  // [campo, valor guardado, valor na tela] (especificação A4, regra por campo; casos da sonda do QA na 32d19f6)
  const CASOS: [ItemId, string, string][] = [
    ["pico", "a partir das 18h", "a partir das 18h"], ["pico", "em torno das 12h", "em torno das 12h"], ["pico", "por volta das 19h", "por volta das 19h"],
    ["pico", "lá pelas 18h", "lá pelas 18h"], ["pico", "depois das 18h", "depois das 18h"], ["pico", "antes do almoço", "antes do almoço"],
    ["pico", "à noite", "à noite"], ["pico", "das 19h às 21h", "19h às 21h"],
    ["horario_atendimento", "a partir das 11h", "a partir das 11h"], ["horario_atendimento", "das 18h às 23h", "18h às 23h"], ["horario_atendimento", "de 11h às 23h", "11h às 23h"],
    ["chegada_equipe", "a partir das 7h", "a partir das 7h"], ["chegada_equipe", "por volta das 7h", "por volta das 7h"], ["chegada_equipe", "às 16h", "16h"],
    ["horario_abertura_caixa", "às 17h45", "17h45"],
    ["dias_funcionamento", "de terça a sábado", "terça a sábado"], ["dias_funcionamento", "de segunda a sexta-feira", "segunda a sexta-feira"],
    ["dias_funcionamento", "aos sábados", "sábados"], ["dias_funcionamento", "às segundas-feiras", "segundas-feiras"], ["dias_funcionamento", "todos os dias", "todos os dias"],
    ["dias_funcionamento", "em dias úteis", "em dias úteis"], ["dias_funcionamento", "de segunda", "segunda"],
    ["praca_caixa", "no balcão da frente", "balcão da frente"], ["praca_caixa", "em frente ao balcão", "em frente ao balcão"], ["praca_caixa", "de frente", "de frente"],
    ["praca_caixa", "Na frente", "frente"], ["praca_caixa", "a", "a"],
    ["funcao_caixa", "o gerente", "gerente"], ["funcao_caixa", "a gerente", "gerente"],
    ["tipo_operacao", "uma lanchonete", "uma lanchonete"], ["tipo_operacao", "a pizzaria", "a pizzaria"],
    ["primeira_atividade", "a produção", "a produção"], ["primeira_atividade", "o forno", "o forno"],
  ];
  const erros = CASOS.filter(([item, valor, tela]) => semArtigoInicial(item, valor) !== tela).map(([item, valor, tela]) => `${item} "${valor}" → "${semArtigoInicial(item, valor)}" (esperado "${tela}")`);
  assert.deepEqual(erros, []);
  const c = (item: string, valor: string) => ({ item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor });
  const linhas = resumoFiel({
    tipo_operacao: c("tipo_operacao", "uma lanchonete"), dias_funcionamento: c("dias_funcionamento", "de terça a sábado"), horario_atendimento: c("horario_atendimento", "das 18h às 23h"),
    funcao_caixa: c("funcao_caixa", "o gerente"), praca_caixa: c("praca_caixa", "no balcão da frente"), horario_abertura_caixa: c("horario_abertura_caixa", "às 17h45"),
    pico: c("pico", "a partir das 18h"),
  } as Parameters<typeof resumoFiel>[0]);
  assert.equal(linhas[0], "Tipo de loja: uma lanchonete");
  assert.equal(linhas[1], "Atendimento: terça a sábado, 18h às 23h");
  assert.equal(linhas[3], "Abertura do caixa: 17h45; quem abre: gerente; praça: balcão da frente");
  assert.equal(linhas[4], "Movimento forte: a partir das 18h");
  const semCaixa = resumoFiel({ tem_caixa: c("tem_caixa", "não tem caixa") } as Parameters<typeof resumoFiel>[0]);
  assert.equal(semCaixa[3], "Abertura do caixa: a loja não tem caixa");
});

test("09 (A4): \"não sei\" e \"não tenho certeza\" sobre o caixa não viram \"a loja não tem caixa\" nem \"Não se aplica\"", () => {
  for (const v of ["não", "Não", "nao", "não tem caixa", "não temos caixa", "sem caixa", "não, só maquininha"]) assert.equal(negaCaixa(v), true, v);
  for (const v of ["sim", "Temos caixa sim", "sim, não é fixo", "tem sim, mas não abrimos todo dia", "não sei", "Não sei", "não tenho certeza"]) assert.equal(negaCaixa(v), false, v);
});
