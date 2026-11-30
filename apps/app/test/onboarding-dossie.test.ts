// Entrevista e dossiê (ticket 06), sem banco: conferência dos fatos em código (B4), próximo passo (B3), devolução do
// assunto só com fatos gravados, formato de saída e o roteiro (D4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirFatos, confirmaBloco, deixaEmAberto, horariosDe, LIMITE_TURNOS, progresso, proximoPasso, type Dossie } from "../src/lib/onboarding/dossie";
import { devolucaoDoAssunto, SAIDA, sistemaDaConversa } from "../src/lib/onboarding/roteiro";

const msgs = new Map([
  ["m1", "Somos uma doceria. Abrimos de terça a domingo, das 9h às 19h."],
  ["m2", "O salão abre às 18h e a cozinha chega às 16h."],
  ["m3", "A gerente abre o caixa às 17h45, no balcão."],
]);

test("B4: hora sem fonte, citação inexistente e citação do salão no lugar do caixa não viram fato do caixa", () => {
  const { aceitos, recusados } = conferirFatos(
    [
      { item: "horario_abertura_caixa", valor: "17h", mensagemId: "", trecho: "" },
      { item: "horario_abertura_caixa", valor: "17h", mensagemId: "m2", trecho: "o caixa abre às 17h" },
      { item: "horario_abertura_caixa", valor: "18h", mensagemId: "m2", trecho: "O salão abre às 18h" },
      { item: "horario_abertura_caixa", valor: "18h", mensagemId: "m3", trecho: "A gerente abre o caixa às 17h45" },
      { item: "horario_atendimento", valor: "das 9h às 19h", mensagemId: "m9", trecho: "das 9h às 19h" },
      { item: "item_inventado", valor: "x", mensagemId: "m1", trecho: "Somos" },
    ],
    msgs,
    {},
  );
  assert.deepEqual(aceitos, []);
  assert.deepEqual(recusados.map((r) => r.motivo), ["sem_fonte", "citacao_inexistente", "outro_assunto", "hora_sem_fonte", "citacao_inexistente", "item_desconhecido"]);
});

test("B3: uma resposta com dias, horários e tipo preenche os itens certos, com o trecho literal", () => {
  const { aceitos } = conferirFatos(
    [
      { item: "tipo_operacao", valor: "doceria", mensagemId: "m1", trecho: "Somos uma doceria" },
      { item: "dias_funcionamento", valor: "terça a domingo", mensagemId: "m1", trecho: "de terça a domingo" },
      { item: "horario_atendimento", valor: "9h às 19h", mensagemId: "m1", trecho: "Abrimos de terça a domingo, das 9h às 19h" },
      { item: "horario_abertura_caixa", valor: "17h45", mensagemId: "m3", trecho: "abre o caixa às 17h45" },
    ],
    msgs,
    {},
  );
  assert.deepEqual(aceitos.map((f) => [f.item, f.valor, f.mensagemId]), [
    ["tipo_operacao", "doceria", "m1"],
    ["dias_funcionamento", "terça a domingo", "m1"],
    ["horario_atendimento", "9h às 19h", "m1"],
    ["horario_abertura_caixa", "17h45", "m3"],
  ]);
  assert.ok(aceitos.every((f) => f.situacao === "INFORMADO" && msgs.get(f.mensagemId!)!.includes(f.trecho!)));
});

test("fato confirmado não é sobrescrito pela conversa: a nova versão vira mudança a confirmar", () => {
  const d: Dossie = { tipo_operacao: { item: "tipo_operacao", valor: "doceria", situacao: "CONFIRMADO", mensagemId: "m1", trecho: "Somos uma doceria" } };
  const { aceitos } = conferirFatos([{ item: "tipo_operacao", valor: "padaria", mensagemId: "m1", trecho: "Somos" }], msgs, d);
  assert.equal(aceitos.length, 1);
  assert.equal(aceitos[0].proposta, true);
});

test("horários: 18h, 18:00, 17h45, meio-dia", () => {
  assert.deepEqual(horariosDe("das 9h às 19h"), ["09:00", "19:00"]);
  assert.deepEqual(horariosDe("às 17h45 ou 18:00"), ["17:45", "18:00"]);
  assert.deepEqual(horariosDe("ao meio-dia"), ["12:00"]);
});

test("B3: o próximo passo segue a ordem, pula o que foi respondido ou deixado em aberto e devolve cada assunto", () => {
  assert.deepEqual(proximoPasso({}), { tipo: "perguntar", item: "tipo_operacao" });
  const d: Dossie = {
    tipo_operacao: { item: "tipo_operacao", valor: "doceria", situacao: "INFORMADO", mensagemId: "m1", trecho: "doceria" },
    tem_caixa: { item: "tem_caixa", valor: null, situacao: "NAO_INFORMADO", mensagemId: null, trecho: null },
  };
  assert.deepEqual(proximoPasso(d), { tipo: "conferir", assunto: "operacao" });
  d.tipo_operacao!.situacao = "CONFIRMADO";
  assert.deepEqual(proximoPasso(d), { tipo: "perguntar", item: "dias_funcionamento" }, "lacuna voluntária não volta");
  assert.deepEqual(progresso(d).map((a) => a.estado), ["feito", "atual", "pendente", "pendente", "pendente"]);
});

test("devolução do assunto só com o que está gravado; lacuna aparece como em aberto", () => {
  const d: Dossie = {
    dias_funcionamento: { item: "dias_funcionamento", valor: "terça a domingo", situacao: "INFORMADO", mensagemId: "m1", trecho: "terça a domingo" },
    horario_atendimento: { item: "horario_atendimento", valor: null, situacao: "NAO_INFORMADO", mensagemId: null, trecho: null },
  };
  assert.equal(devolucaoDoAssunto("atendimento", d), "Deixa eu conferir o que entendi sobre atendimento: dias de atendimento, terça a domingo; horário de atendimento, em aberto. É isso?");
});

test("respostas diretas: confirmar e deixar em aberto", () => {
  for (const t of ["Está certo", "sim", "Isso mesmo."]) assert.equal(confirmaBloco(t), true, t);
  for (const t of ["Não sei", "Prefiro não dizer", "Depois eu vejo"]) assert.equal(deixaEmAberto(t), true, t);
  assert.equal(confirmaBloco("Sim, mas abrimos às 10h"), false, "frase com informação nova não é só confirmação");
});

test("formato de saída: fatos e lacunas opcionais; resposta obrigatória", () => {
  assert.ok(SAIDA.safeParse({ resposta: "Entendi. Em quais dias vocês abrem?" }).success);
  assert.ok(!SAIDA.safeParse({ fatos: [] }).success);
  assert.ok(!SAIDA.safeParse({ resposta: "" }).success);
});

test("D4 e roteiro: não pede nome da equipe nem valor financeiro; leva só o estado do dossiê desta loja", () => {
  const s = sistemaDaConversa({ tipo_operacao: { item: "tipo_operacao", valor: "doceria", situacao: "INFORMADO", mensagemId: "m1", trecho: "Somos uma doceria" } }, { tipo: "perguntar", item: "tem_caixa" });
  assert.match(s, /Não peça nome de pessoas da equipe/);
  assert.match(s, /nem valores financeiros/);
  assert.match(s, /tipo_operacao: informado: doceria/);
  assert.ok(!s.includes("Somos uma doceria"), "o trecho de prova não vai no roteiro, só o valor");
  assert.equal(LIMITE_TURNOS, 30);
});
