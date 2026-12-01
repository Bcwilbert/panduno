// Sugestão de abertura de caixa e pontos de atenção (ticket 08), sem banco: cenário das 17h45 (C5), sete ligações do
// roteiro (C3), conflitos de pico e presença, catálogo fechado de pontos (C2) e templates aprovados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { semAcento, type Dossie, type ItemId } from "../src/lib/onboarding/dossie";
import { avaliarSugestao, pontosDeAtencao, PROIBIDAS, TEMPLATES, type Template } from "../src/lib/onboarding/sugestao";

const fato = (item: ItemId, valor: string, origem = "m1") => ({ item, valor, situacao: "CONFIRMADO" as const, mensagemId: origem, trecho: valor });
const lacuna = (item: ItemId) => ({ item, valor: null, situacao: "NAO_INFORMADO" as const, mensagemId: null, trecho: null });
const base = (extra: Partial<Dossie> = {}): Dossie => ({
  tipo_operacao: fato("tipo_operacao", "uma doceria"),
  tem_caixa: fato("tem_caixa", "sim"),
  dias_funcionamento: fato("dias_funcionamento", "terça a sábado"),
  horario_atendimento: fato("horario_atendimento", "das 17h às 23h"),
  chegada_equipe: fato("chegada_equipe", "às 16h"),
  funcao_caixa: fato("funcao_caixa", "gerente"),
  praca_caixa: fato("praca_caixa", "Caixa"),
  horario_abertura_caixa: fato("horario_abertura_caixa", "às 17h45", "correcao"),
  pico: fato("pico", "das 19h às 21h"),
  ...extra,
});
const FUSO = "America/Sao_Paulo";

test("C5: cenário das 17h45 (terça a sábado, gerente, praça Caixa, motivo da correção)", () => {
  const s = avaliarSugestao(base(), FUSO);
  assert.equal(s.tipo, "completa");
  if (s.tipo !== "completa") return;
  assert.equal(s.template.nome, "Abertura de caixa");
  assert.equal(s.template.versao, 1);
  assert.equal(s.praca, "Caixa");
  assert.equal(s.dias, "terça a sábado");
  assert.equal(s.hora, "17:45");
  assert.equal(s.funcao, "gerente");
  assert.equal(s.motivo.daCorrecao, true);
  assert.match(s.motivo.texto, /corrigiu o horário: o caixa abre às 17h45/);
});

test("C5: abertura dentro do pico segura o cartão e pede esclarecimento", () => {
  const s = avaliarSugestao(base({ pico: fato("pico", "das 17h30 às 20h") }), FUSO);
  assert.equal(s.tipo, "conflito");
  if (s.tipo !== "conflito") return;
  assert.equal(s.causa, "pico");
  assert.equal(s.pergunta, "Você contou que o pico começa às 17h30 e que o caixa abre às 17h45, já no meio do movimento. Em que horário dá para abrir o caixa com calma?");
});

test("C3: 'Caixa aberto pelo gerente às 10h' gera a sugestão às 10h", () => {
  const s = avaliarSugestao(
    base({ horario_atendimento: fato("horario_atendimento", "das 11h às 22h"), chegada_equipe: fato("chegada_equipe", "às 9h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 10h"), pico: fato("pico", "das 12h às 14h") }),
    FUSO,
  );
  assert.ok(s.tipo === "completa" && s.hora === "10:00" && !s.motivo.daCorrecao);
});

test("C3: chegada, produção, frio, marketplace e estoque sozinhos não geram sugestão de caixa", () => {
  const relatos: Dossie[] = [
    { chegada_equipe: fato("chegada_equipe", "às 8h") },
    { primeira_atividade: fato("primeira_atividade", "a produção dos bolos") },
    { tipo_operacao: fato("tipo_operacao", "doceria com vitrine refrigerada") },
    { tipo_operacao: fato("tipo_operacao", "entrega por aplicativo de marketplace") },
    { primeira_atividade: fato("primeira_atividade", "conferir o estoque central") },
  ];
  for (const d of relatos) assert.equal(avaliarSugestao(d, FUSO).tipo, "nao_aplica", JSON.stringify(d));
  // A hora da chegada nunca vira hora do caixa, mesmo com caixa confirmado.
  const s = avaliarSugestao(base({ horario_abertura_caixa: undefined }), FUSO);
  assert.ok(s.tipo === "lacuna" && s.faltando.includes("horario_abertura_caixa"));
});

test("C3: meia-noite e dia seguinte, fuso, responsável ausente e template indisponível", () => {
  const madrugada = avaliarSugestao(
    base({ horario_atendimento: fato("horario_atendimento", "das 18h às 2h"), chegada_equipe: fato("chegada_equipe", "às 17h"), horario_abertura_caixa: fato("horario_abertura_caixa", "à meia-noite"), pico: fato("pico", "das 20h às 23h") }),
    FUSO,
  );
  assert.ok(madrugada.tipo === "completa" && madrugada.hora === "00:00", JSON.stringify(madrugada));
  const depois = avaliarSugestao(base({ horario_atendimento: fato("horario_atendimento", "das 18h às 2h"), chegada_equipe: fato("chegada_equipe", "às 17h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 0h30"), pico: fato("pico", "das 20h às 23h") }), FUSO);
  assert.ok(depois.tipo === "completa" && depois.hora === "00:30", "depois da meia-noite, ainda dentro da presença da equipe");
  assert.equal(avaliarSugestao(base(), null).tipo, "lacuna", "sem fuso conhecido, não sugere hora");
  const semQuem = avaliarSugestao(base({ funcao_caixa: lacuna("funcao_caixa") }), FUSO);
  assert.ok(semQuem.tipo === "lacuna" && semQuem.faltando.includes("funcao_caixa"));
  assert.equal(avaliarSugestao(base(), FUSO, []).tipo, "sem_modelo");
  const naoAprovado: Template[] = TEMPLATES.map((t) => ({ ...t, aprovado: null }));
  assert.equal(avaliarSugestao(base(), FUSO, naoAprovado).tipo, "sem_modelo", "template sem a marca de aprovação não entra");
});

test("C5: abertura fora da presença da equipe segura o cartão", () => {
  const s = avaliarSugestao(base({ horario_abertura_caixa: fato("horario_abertura_caixa", "às 14h") }), FUSO);
  assert.ok(s.tipo === "conflito" && s.causa === "presenca");
});

test("loja sem abertura de caixa: nada a sugerir", () => {
  assert.equal(avaliarSugestao(base({ tem_caixa: fato("tem_caixa", "não, não tem caixa") }), FUSO).tipo, "nao_aplica");
});

test("C2: pontos só do catálogo, cada um com trecho; sem evidência, zero", () => {
  assert.deepEqual(pontosDeAtencao({}), []);
  assert.deepEqual(pontosDeAtencao(base({ chegada_equipe: undefined })), [], "sem regra disparada, nenhum ponto");
  const p = pontosDeAtencao(base({ pico: fato("pico", "das 17h30 às 20h"), chegada_equipe: fato("chegada_equipe", "às 14h") }));
  assert.deepEqual(p.map((x) => x.regra), ["caixa_no_pico", "chegada_cedo"]);
  for (const x of p) {
    assert.ok(x.trecho.length > 0);
    assert.ok(!PROIBIDAS.test(semAcento(x.texto)), x.texto);
    assert.ok(x.texto.split(/[.!?]\s/).length <= 3, "até três frases");
  }
  const semDono = pontosDeAtencao(base({ funcao_caixa: lacuna("funcao_caixa") }));
  assert.ok(semDono.some((x) => x.regra === "caixa_sem_responsavel"));
  assert.ok(pontosDeAtencao(base()).length <= 5);
});

test("templates: todos com versão e marca de aprovação do dono do Panduno", () => {
  for (const t of TEMPLATES) {
    assert.ok(t.versao >= 1);
    assert.ok(t.aprovado?.por === "dono do Panduno" && /^\d{4}-\d{2}-\d{2}$/.test(t.aprovado.em));
    assert.ok(t.itens.length > 0);
  }
});

test("A4, lacuna: o cartão traz o que já está pronto e só o dado que falta como não informado", () => {
  const s = avaliarSugestao(base({ horario_abertura_caixa: lacuna("horario_abertura_caixa") }), FUSO);
  assert.equal(s.tipo, "lacuna");
  if (s.tipo !== "lacuna") return;
  assert.deepEqual(s.faltando, ["horario_abertura_caixa"]);
  assert.deepEqual(s.campos, { praca: "Caixa", dias: "terça a sábado", hora: null, funcao: "gerente" });
});

test("C3 e C5: pico com uma hora só segura o cartão quando o caixa abre dentro dele", () => {
  for (const pico of ["depois das 18h", "a partir das 18h", "começa às 18h", "das 18h em diante", "18h"]) {
    const s = avaliarSugestao(base({ pico: fato("pico", pico), horario_abertura_caixa: fato("horario_abertura_caixa", "às 19h") }), FUSO);
    assert.equal(s.tipo, "conflito", pico);
  }
  // Cenário de referência: pico "depois das 18h", caixa às 17h45, fora do pico.
  assert.equal(avaliarSugestao(base({ pico: fato("pico", "depois das 18h") }), FUSO).tipo, "completa");
  // "até": do começo do atendimento até a hora.
  assert.equal(avaliarSugestao(base({ pico: fato("pico", "até as 18h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 17h30") }), FUSO).tipo, "conflito");
  assert.equal(avaliarSugestao(base({ pico: fato("pico", "na hora do almoço") }), FUSO).tipo, "completa", "pico sem hora não compara");
  // "antes das 12h": do começo do atendimento até as 12h (atendimento das 10h às 22h, caixa às 11h).
  const manha = { horario_atendimento: fato("horario_atendimento", "das 10h às 22h"), chegada_equipe: fato("chegada_equipe", "às 9h") };
  assert.equal(avaliarSugestao(base({ ...manha, pico: fato("pico", "antes das 12h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 11h") }), FUSO).tipo, "conflito");
  assert.equal(avaliarSugestao(base({ ...manha, pico: fato("pico", "antes das 12h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 13h") }), FUSO).tipo, "completa");
  // "das 18h até fechar": abre às 18h (o "até" vem depois da hora).
  assert.equal(avaliarSugestao(base({ pico: fato("pico", "das 18h até fechar"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 19h") }), FUSO).tipo, "conflito");
  assert.equal(avaliarSugestao(base({ pico: fato("pico", "das 18h até fechar") }), FUSO).tipo, "completa", "caixa às 17h45, antes do pico");
});

test("C3: madrugada (atendimento das 18h às 2h, equipe às 17h, caixa às 0h30): cartão completo e nenhum ponto que o contradiga", () => {
  const d = base({ horario_atendimento: fato("horario_atendimento", "das 18h às 2h"), chegada_equipe: fato("chegada_equipe", "às 17h"), horario_abertura_caixa: fato("horario_abertura_caixa", "às 0h30"), pico: fato("pico", "das 20h às 22h") });
  assert.equal(avaliarSugestao(d, FUSO).tipo, "completa");
  assert.deepEqual(pontosDeAtencao(d).map((p) => p.regra).filter((r) => r === "caixa_antes_da_equipe"), []);
});

test("template só vale com quem aprovou e data válida", () => {
  const t = TEMPLATES[0];
  for (const aprovado of [{ por: "", em: "" }, { por: "dev", em: "ontem" }, null]) {
    assert.equal(avaliarSugestao(base(), FUSO, [{ ...t, aprovado } as Template]).tipo, "sem_modelo", JSON.stringify(aprovado));
  }
});

test("09 (A4): o cartão do checklist mostra Praça, Dias e Quem faz sem artigo nem preposição no começo", () => {
  const s = avaliarSugestao(base({ praca_caixa: fato("praca_caixa", "no balcão da frente"), dias_funcionamento: fato("dias_funcionamento", "de terça a sábado"), funcao_caixa: fato("funcao_caixa", "o gerente") }), FUSO);
  assert.equal(s.tipo, "completa");
  if (s.tipo !== "completa") return;
  assert.deepEqual([s.praca, s.dias, s.funcao], ["balcão da frente", "terça a sábado", "gerente"]);
});

test("09 (A4, regra por campo): no cartão, \"em frente ao balcão\" fica inteiro, \"aos sábados\" vira \"sábados\"; \"não sei\" sobre o caixa não vira \"Não se aplica\"", () => {
  const s = avaliarSugestao(base({ praca_caixa: fato("praca_caixa", "em frente ao balcão"), dias_funcionamento: fato("dias_funcionamento", "aos sábados"), funcao_caixa: fato("funcao_caixa", "a gerente") }), FUSO);
  assert.equal(s.tipo, "completa");
  if (s.tipo !== "completa") return;
  assert.deepEqual([s.praca, s.dias, s.funcao], ["em frente ao balcão", "sábados", "gerente"]);
  assert.notEqual(avaliarSugestao(base({ tem_caixa: fato("tem_caixa", "não sei") }), FUSO).tipo, "nao_aplica");
  assert.notEqual(avaliarSugestao(base({ tem_caixa: fato("tem_caixa", "não tenho certeza") }), FUSO).tipo, "nao_aplica");
  assert.equal(avaliarSugestao(base({ tem_caixa: fato("tem_caixa", "não, só maquininha") }), FUSO).tipo, "nao_aplica");
});
