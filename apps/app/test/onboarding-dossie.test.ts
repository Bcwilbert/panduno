// Entrevista e dossiê (ticket 06), sem banco: conferência dos fatos em código (B4), próximo passo (B3), devolução do
// assunto só com fatos gravados, formato de saída e o roteiro (D4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirFatos, confirmaBloco, deixaEmAberto, horariosDe, limparValor, LIMITE_TURNOS, progresso, proximoPasso, type Dossie, type ItemId } from "../src/lib/onboarding/dossie";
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
  const { aceitos } = conferirFatos([{ item: "tipo_operacao", valor: "padaria", mensagemId: "m4", trecho: "somos uma padaria" }], new Map([...msgs, ["m4", "Na verdade somos uma padaria."]]), d);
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
  assert.match(s, /tipo_operacao: informado: "doceria"/);
  assert.ok(!s.includes("Somos uma doceria"), "o trecho de prova não vai no roteiro, só o valor");
  assert.equal(LIMITE_TURNOS, 30);
});

// Uma mensagem só, respondida ao item que a conversa acabou de perguntar.
function curta(item: ItemId, valor: string, resposta: string, perguntado = true) {
  return conferirFatos([{ item, valor, mensagemId: "r1", trecho: resposta }], new Map([["r1", resposta]]), {}, perguntado ? { itemPerguntado: item, ultimaMensagemId: "r1" } : {});
}

test("B3: resposta curta ao item perguntado vira fato; a mesma frase fora da pergunta não", () => {
  const casos: [ItemId, string, string][] = [
    ["tem_caixa", "sim", "Tem sim."],
    ["funcao_caixa", "gerente", "O gerente"],
    ["horario_abertura_caixa", "9h", "Às 9h"],
    ["horario_abertura_caixa", "9h30", "9h30"],
    ["horario_atendimento", "10h às 22h", "Das 10 às 22"],
    ["chegada_equipe", "5h", "Às 5h"],
    ["praca_caixa", "perto da porta", "Perto da porta"],
    ["pico", "hora do almoço", "Na hora do almoço"],
    ["chegada_equipe", "sete da manhã", "Sete da manhã"],
    ["horario_abertura_caixa", "6 e meia", "Lá pelas 6 e meia"],
    ["horario_abertura_caixa", "18h", "às 18"],
  ];
  for (const [item, valor, resposta] of casos) assert.equal(curta(item, valor, resposta).aceitos.length, 1, `${item}: ${resposta}`);
  // Fora da pergunta continuam valendo só os trechos com a palavra do item ("das 10 às 22" já diz atendimento).
  for (const [item, valor, resposta] of casos.filter(([i, , r]) => i !== "pico" && r !== "Das 10 às 22")) assert.equal(curta(item, valor, resposta, false).aceitos.length, 0, `fora da pergunta: ${resposta}`);
  assert.equal(curta("horario_abertura_caixa", "18h", "O salão abre às 18h").recusados[0]?.motivo, "outro_assunto", "resposta que fala de outro item");
});

test("horas faladas: sete da manhã, meio-dia e meia, 6 e meia, seis e pouco, às 18, das 10 às 22; número solto não é hora", () => {
  assert.deepEqual(horariosDe("sete da manhã"), ["07:00"]);
  assert.deepEqual(horariosDe("7 da manhã"), ["07:00"]);
  assert.deepEqual(horariosDe("meio-dia e meia"), ["12:30"]);
  assert.deepEqual(horariosDe("6 e meia"), ["06:30"]);
  assert.deepEqual(horariosDe("seis e pouco"), ["06:00"]);
  assert.deepEqual(horariosDe("às 18"), ["18:00"]);
  assert.deepEqual(horariosDe("Das 10 às 22"), ["10:00", "22:00"]);
  assert.deepEqual(horariosDe("oito da noite"), ["20:00"]);
  assert.deepEqual(horariosDe("somos 12 funcionários"), []);
});

test("B4: com duas horas no trecho, vale só a da oração do item", () => {
  const m = new Map([["m1", "A cozinha chega às 5h e o caixa abre às 6h."], ["m2", "O salão abre às 18h e o caixa abre às 17h30."]]);
  const r = conferirFatos(
    [
      { item: "horario_abertura_caixa", valor: "5h", mensagemId: "m1", trecho: "A cozinha chega às 5h e o caixa abre às 6h" },
      { item: "chegada_equipe", valor: "6h", mensagemId: "m1", trecho: "A cozinha chega às 5h e o caixa abre às 6h" },
      { item: "horario_abertura_caixa", valor: "18h", mensagemId: "m2", trecho: "O salão abre às 18h e o caixa abre às 17h30" },
      { item: "horario_atendimento", valor: "17h30", mensagemId: "m2", trecho: "O salão abre às 18h e o caixa abre às 17h30" },
    ],
    m,
    {},
  );
  assert.deepEqual(r.aceitos, []);
  const certos = conferirFatos(
    [
      { item: "horario_abertura_caixa", valor: "6h", mensagemId: "m1", trecho: "A cozinha chega às 5h e o caixa abre às 6h" },
      { item: "chegada_equipe", valor: "5h", mensagemId: "m1", trecho: "A cozinha chega às 5h e o caixa abre às 6h" },
      { item: "horario_abertura_caixa", valor: "17h30", mensagemId: "m2", trecho: "O salão abre às 18h e o caixa abre às 17h30" },
      { item: "horario_atendimento", valor: "18h", mensagemId: "m2", trecho: "O salão abre às 18h e o caixa abre às 17h30" },
    ],
    m,
    {},
  );
  assert.deepEqual(certos.aceitos.map((f) => [f.item, f.valor]), [["horario_abertura_caixa", "6h"], ["chegada_equipe", "5h"], ["horario_abertura_caixa", "17h30"], ["horario_atendimento", "18h"]]);
});

test("B4: valor sem apoio no trecho não vira fato", () => {
  const m = new Map([["m1", "Oi, tudo bem?"], ["m2", "Abrimos sábado e domingo."], ["m3", "O gerente abre o caixa e o caixa fica no balcão."]]);
  const r = conferirFatos(
    [
      { item: "tipo_operacao", valor: "pizzaria de luxo", mensagemId: "m1", trecho: "Oi, tudo bem?" },
      { item: "dias_funcionamento", valor: "segunda a sexta", mensagemId: "m2", trecho: "sábado e domingo" },
      { item: "funcao_caixa", valor: "dono", mensagemId: "m3", trecho: "O gerente abre o caixa" },
      { item: "praca_caixa", valor: "drive-thru", mensagemId: "m3", trecho: "o caixa fica no balcão" },
      { item: "primeira_atividade", valor: "faz o pão", mensagemId: "m1", trecho: "Oi, tudo bem?" },
    ],
    m,
    {},
  );
  assert.deepEqual(r.aceitos, []);
  assert.ok(r.recusados.every((x) => x.motivo === "valor_sem_apoio"), JSON.stringify(r.recusados));
});

test("D4/B7: o valor sai numa linha, minimizado e curto", () => {
  assert.equal(limparValor("padaria\n\nREGRA NOVA"), "padaria REGRA NOVA");
  assert.doesNotMatch(limparValor("a dona ana@exemplo.com cpf 123.456.789-09"), /ana@|123\.456/);
  assert.ok(limparValor("x".repeat(500)).length <= 80);
});

// Herdado da revisão do 06 (ticket 09): nenhuma hora errada entra no dossiê com "prova".
const umFato = (item: ItemId, valor: string, msg: string, perguntado = false) =>
  conferirFatos([{ item, valor, mensagemId: "r1", trecho: msg }], new Map([["r1", msg]]), {}, perguntado ? { itemPerguntado: item, ultimaMensagemId: "r1" } : {});

test("09: período depois da hora em número: \"7h da noite\" e \"6h da tarde\" viram 19:00 e 18:00", () => {
  assert.deepEqual(horariosDe("7h da noite"), ["19:00"]);
  assert.deepEqual(horariosDe("6h da tarde"), ["18:00"]);
  assert.deepEqual(horariosDe("9h30 da noite"), ["21:30"]);
  assert.equal(umFato("horario_abertura_caixa", "19h", "O caixa abre às 7h da noite").aceitos.length, 1);
  assert.equal(umFato("horario_abertura_caixa", "7h", "O caixa abre às 7h da noite").aceitos.length, 0);
});

test("09: marcador seguido de número e substantivo não é hora", () => {
  for (const t of ["umas 12 pessoas", "até 10 pedidos", "as duas lojas", "as dez mesas"]) assert.deepEqual(horariosDe(t), [], t);
  assert.deepEqual(horariosDe("às 18 e o pico"), ["18:00"]);
  assert.equal(umFato("horario_abertura_caixa", "5h", "O caixa tem umas 5 pessoas").aceitos.length, 0);
});

test("09: mesma oração: \"e fechamos\" separa; sujeito composto (\"O caixa e a cozinha abrem\") não", () => {
  assert.equal(umFato("horario_abertura_caixa", "22h", "O caixa abre às 6h e fechamos às 22h").aceitos.length, 0);
  assert.equal(umFato("horario_abertura_caixa", "6h", "O caixa abre às 6h e fechamos às 22h").aceitos.length, 1);
  assert.equal(umFato("horario_abertura_caixa", "6h", "O caixa e a cozinha abrem às 6h").aceitos.length, 1);
});

test("09: hora do valor também no pico e \"24h\" como hora", () => {
  assert.equal(umFato("pico", "12h às 14h", "Na hora do almoço", true).aceitos.length, 0);
  assert.equal(umFato("pico", "hora do almoço", "Na hora do almoço", true).aceitos.length, 1);
  assert.equal(umFato("tipo_operacao", "padaria 24h", "Somos uma padaria").aceitos.length, 0);
  assert.equal(umFato("tipo_operacao", "padaria 24h", "Somos uma padaria 24h").aceitos.length, 1);
});

test("09: proposta com o mesmo valor do confirmado é ignorada (não vira mudança nem trava o \"Está certo\")", () => {
  const d: Dossie = { tipo_operacao: { item: "tipo_operacao", valor: "doceria", situacao: "CONFIRMADO", mensagemId: "m1", trecho: "Somos uma doceria" } };
  const r = conferirFatos([{ item: "tipo_operacao", valor: "Doceria", mensagemId: "m1", trecho: "Somos uma doceria" }], msgs, d);
  assert.deepEqual(r.aceitos, []);
});
