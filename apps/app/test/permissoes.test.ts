import { test } from "node:test";
import assert from "node:assert/strict";
import { menuPara, pode, podeConferirCorrecao, podeConvidar, podeVerAssinaturaComLojaPausada, ROTULO_PAPEL, type Ator } from "../src/lib/permissoes";
import { SENHA_MINIMA } from "../src/lib/auth-config";

const titular: Ator = { identityId: "t", papel: "TITULAR", revisor: false, setorIds: [] };
const gerente: Ator = { identityId: "g", papel: "GERENTE", revisor: false, setorIds: ["cozinha"] };
const gerenteRevisor: Ator = { ...gerente, revisor: true };
const colab: Ator = { identityId: "c", papel: "COLABORADOR", revisor: false, setorIds: ["cozinha"] };
const colabRevisor: Ator = { ...colab, revisor: true };

test("matriz: plano, cartão e adicional são do titular; gerente só consulta se delegado", () => {
  assert.equal(pode(titular, "assinatura.gerir"), true);
  assert.equal(pode(gerente, "assinatura.gerir"), false);
  assert.equal(pode(gerente, "assinatura.ver"), false);
  assert.equal(pode({ ...gerente, gerenteConsultaAssinatura: true }, "assinatura.ver"), true);
  assert.equal(pode(colab, "assinatura.ver"), false);
});

test("matriz: colaborador não acessa Pessoas, Setores nem Equipamentos", () => {
  for (const a of ["pessoas.ver", "pessoas.convidar", "setores.ver", "setores.configurar", "equipamentos.ver"] as const) {
    assert.equal(pode(colab, a, { setorId: "cozinha" }), false, a);
  }
  assert.deepEqual(menuPara(colab), ["hoje", "planos"], "o colaborador vê Hoje e os planos de ação do próprio setor, nada de gestão");
});

test("matriz: gerente configura só os setores delegados", () => {
  assert.equal(pode(gerente, "setores.configurar", { setorId: "cozinha" }), true);
  assert.equal(pode(gerente, "setores.configurar", { setorId: "salao" }), false);
  assert.equal(pode(gerente, "setores.configurar"), false);
  assert.equal(pode(gerente, "setores.criar"), false);
  assert.equal(pode(titular, "setores.configurar", { setorId: "qualquer" }), true);
});

test("matriz: revisão exige a permissão; colaborador revisor só no próprio setor", () => {
  assert.equal(pode(titular, "revisao.conferir", { setorId: "x" }), false);
  assert.equal(pode({ ...titular, revisor: true }, "revisao.conferir", { setorId: "x" }), true);
  assert.equal(pode(gerente, "revisao.conferir", { setorId: "cozinha" }), false);
  assert.equal(pode(gerenteRevisor, "revisao.conferir", { setorId: "cozinha" }), true);
  assert.equal(pode(colabRevisor, "revisao.conferir", { setorId: "cozinha" }), true);
  assert.equal(pode(colabRevisor, "revisao.conferir", { setorId: "salao" }), false);
});

test("matriz: todos podem executar checklist (a elegibilidade é checada na atribuição)", () => {
  for (const a of [titular, gerente, colab]) assert.equal(pode(a, "checklist.executar"), true);
});

test("convite: titular convida gerente ou colaborador, nunca outro titular", () => {
  assert.equal(podeConvidar(titular, { papel: "GERENTE", revisor: true, setorIds: ["a"] }).ok, true);
  assert.equal(podeConvidar(titular, { papel: "TITULAR", revisor: false, setorIds: [] }).ok, false);
});

test("convite: gerente só convida colaborador, nos seus setores, e não concede revisão que não tem", () => {
  assert.equal(podeConvidar(gerente, { papel: "COLABORADOR", revisor: false, setorIds: ["cozinha"] }).ok, true);
  assert.equal(podeConvidar(gerente, { papel: "GERENTE", revisor: false, setorIds: ["cozinha"] }).ok, false);
  assert.equal(podeConvidar(gerente, { papel: "COLABORADOR", revisor: false, setorIds: ["salao"] }).ok, false);
  assert.equal(podeConvidar(gerente, { papel: "COLABORADOR", revisor: false, setorIds: [] }).ok, false);
  assert.equal(podeConvidar(gerente, { papel: "COLABORADOR", revisor: true, setorIds: ["cozinha"] }).ok, false);
  assert.equal(podeConvidar(gerenteRevisor, { papel: "COLABORADOR", revisor: true, setorIds: ["cozinha"] }).ok, true);
  assert.equal(podeConvidar(colab, { papel: "COLABORADOR", revisor: false, setorIds: ["cozinha"] }).ok, false);
});

test("quem corrigiu não confere a própria correção, nem acumulando papéis", () => {
  const r = podeConferirCorrecao({ corrigidoPorIdentityId: "g", conferenteIdentityId: "g", conferenteRevisor: true });
  assert.equal(r.ok, false);
  assert.equal(podeConferirCorrecao({ corrigidoPorIdentityId: "c", conferenteIdentityId: "g", conferenteRevisor: true }).ok, true);
  assert.equal(podeConferirCorrecao({ corrigidoPorIdentityId: "c", conferenteIdentityId: "g", conferenteRevisor: false }).ok, false);
});

test("loja pausada: só o titular consulta a assinatura; o rótulo do titular é o da interface", () => {
  assert.equal(podeVerAssinaturaComLojaPausada("TITULAR"), true);
  assert.equal(podeVerAssinaturaComLojaPausada("GERENTE"), false);
  assert.equal(podeVerAssinaturaComLojaPausada("COLABORADOR"), false);
  assert.equal(ROTULO_PAPEL.TITULAR, "Responsável pela loja");
});

test("senha mínima do produto é 8 caracteres", () => {
  assert.equal(SENHA_MINIMA, 8);
});

test("matriz (checklists): modelos e agenda são de gerente e titular; revisão exige a permissão; planos seguem o setor", () => {
  for (const a of ["modelos.ver", "agenda.ver", "turno.supervisionar"] as const) {
    assert.equal(pode(titular, a), true, a);
    assert.equal(pode(gerente, a), true, a);
    assert.equal(pode(colab, a), false, a);
    assert.equal(pode(colabRevisor, a), false, a);
  }
  assert.equal(pode(colab, "revisao.ver"), false);
  assert.equal(pode(colabRevisor, "revisao.ver"), true);
  assert.equal(pode({ ...titular, revisor: true }, "revisao.ver"), true);
  assert.equal(pode(titular, "revisao.ver"), false, "titular sem a permissão de revisão não vê a fila");
  assert.equal(pode(colab, "planos.ver"), true);
  assert.equal(pode({ ...colab, setorIds: [] }, "planos.ver"), false);
  assert.equal(pode(colab, "planos.abrir", { setorId: "cozinha" }), false);
  assert.equal(pode(colabRevisor, "planos.abrir", { setorId: "cozinha" }), true);
  assert.equal(pode(colabRevisor, "planos.abrir", { setorId: "salao" }), false);
  assert.equal(pode(gerente, "planos.abrir", { setorId: "cozinha" }), true);
  assert.equal(pode(gerente, "planos.abrir", { setorId: "salao" }), false);
  assert.equal(pode(titular, "planos.abrir", { setorId: "qualquer" }), true);
  assert.deepEqual(menuPara(gerente), ["hoje", "planos", "modelos", "agenda", "pessoas", "setores", "equipamentos"]);
  assert.deepEqual(menuPara({ ...gerente, revisor: true }).slice(0, 3), ["hoje", "revisao", "planos"]);
});
