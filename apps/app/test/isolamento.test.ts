import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { AcessoNegado, lojasDaPessoa, resolverContexto } from "../src/lib/contexto";
import { aceitarConvite, ErroConvite, buscarConviteValido } from "../src/lib/convites";
import { criarSetor, listarSetores, obterSetor, renomearSetor } from "../src/lib/loja/setores";
import { convidar, listarPessoas, reenviarConvite, removerPessoa, atualizarPessoa } from "../src/lib/loja/pessoas";
import { criarEquipamento, listarEquipamentos } from "../src/lib/loja/equipamentos";
import { lerAssinatura } from "../src/lib/loja/assinatura";
import { bancoDaLoja, configurarPools, encerrarOciosos, encerrarTodosOsPools, estatisticasPools } from "../src/lib/tenant/pool";
import { contextoDe, opt, provisionarEAceitar } from "./helpers";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

// Duas lojas, dois titulares, cada uma com Cozinha e Salão e um colaborador da Cozinha.
async function montarDuasLojas() {
  const a = await provisionarEAceitar("A");
  const b = await provisionarEAceitar("B");
  const ctxA = await contextoDe(a.identityId, a.loja.tenantId);
  const ctxB = await contextoDe(b.identityId, b.loja.tenantId);
  const cozinhaA = await criarSetor(ctxA, "Cozinha");
  const salaoA = await criarSetor(ctxA, "Salão");
  const cozinhaB = await criarSetor(ctxB, "Cozinha");
  await criarSetor(ctxB, "Salão");
  const emailColab = `colab-${a.loja.tenantId.slice(3, 9)}@exemplo.test`;
  const conv = await convidar(ctxA, { nome: "Maria Cozinha", email: emailColab, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  const { identityId: colabId } = await aceitarConvite(conv.token!, { senha: "senha-colab-123" });
  const ctxColab = await contextoDe(colabId, a.loja.tenantId);
  return { a, b, ctxA, ctxB, cozinhaA, salaoA, cozinhaB, colabId, ctxColab, emailColab };
}

test("titular A não lê nada de B: nem listas, nem por ID direto, nem trocando o tenant", opt, async () => {
  const { a, b, ctxA, ctxB, cozinhaB } = await montarDuasLojas();
  await criarEquipamento(ctxB, { nome: "Geladeira B", categoria: "Geladeira", sectorId: cozinhaB.id });

  assert.deepEqual((await listarSetores(ctxA)).map((s) => s.nome).sort(), ["Cozinha", "Salão"]);
  assert.ok(!(await listarSetores(ctxA)).some((s) => s.id === cozinhaB.id));
  assert.equal(await obterSetor(ctxA, cozinhaB.id), null, "ID de setor de B não existe para A");
  assert.equal(await ctxA.db.sector.findUnique({ where: { id: cozinhaB.id } }), null, "o banco de A não tem a linha de B");
  await assert.rejects(() => renomearSetor(ctxA, cozinhaB.id, "Invadido"));
  assert.equal((await ctxB.db.sector.findUniqueOrThrow({ where: { id: cozinhaB.id } })).nome, "Cozinha");
  assert.equal((await listarEquipamentos(ctxA)).length, 0);
  assert.ok(!(await listarPessoas(ctxA)).some((p) => p.identityId === b.identityId));

  await assert.rejects(() => resolverContexto({ identityId: a.identityId, nome: "A", email: "a" }, b.loja.tenantId, { estrito: true }), AcessoNegado);
  const fallback = await resolverContexto({ identityId: a.identityId, nome: "A", email: "a" }, b.loja.tenantId);
  assert.ok(fallback.tipo === "ok" && fallback.ctx.tenantId === a.loja.tenantId, "cookie com loja alheia é ignorado");
  assert.equal(await prisma.tenantMembership.count({ where: { tenantId: b.loja.tenantId, identityId: a.identityId } }), 0);
  assert.notEqual((await bancoDaLoja(a.loja.tenantId)), await bancoDaLoja(b.loja.tenantId));
  assert.equal(await lerAssinatura(ctxA).then((x) => x?.nomeLoja), a.loja.nomeLoja);
});

test("colaborador restrito à Cozinha não acessa Pessoas, Setores, Equipamentos nem Assinatura", opt, async () => {
  const { ctxColab, cozinhaA, salaoA } = await montarDuasLojas();
  await assert.rejects(() => listarPessoas(ctxColab), AcessoNegado);
  await assert.rejects(() => convidar(ctxColab, { nome: "X Y", email: "x@exemplo.test", papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] }), AcessoNegado);
  await assert.rejects(() => listarSetores(ctxColab), AcessoNegado);
  await assert.rejects(() => criarSetor(ctxColab, "Novo"), AcessoNegado);
  await assert.rejects(() => listarEquipamentos(ctxColab), AcessoNegado);
  await assert.rejects(() => criarEquipamento(ctxColab, { nome: "Forno", categoria: "Forno", sectorId: cozinhaA.id }), AcessoNegado);
  await assert.rejects(() => lerAssinatura(ctxColab), AcessoNegado);
  assert.deepEqual(ctxColab.ator.setorIds, [cozinhaA.id]);
  assert.ok(!ctxColab.ator.setorIds.includes(salaoA.id));
});

test("convite é de uso único, o reenvio invalida o anterior e a expiração vale", opt, async () => {
  const { a, ctxA, cozinhaA } = await montarDuasLojas();
  const email = `novo-${a.loja.tenantId.slice(3, 9)}@exemplo.test`;
  const um = await convidar(ctxA, { nome: "Ana Nova", email, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  const dois = await reenviarConvite(ctxA, um.inviteId);
  assert.equal(await buscarConviteValido(um.token!), null, "o link antigo morreu");
  assert.ok(await buscarConviteValido(dois.token!));
  await assert.rejects(() => aceitarConvite(um.token!, { senha: "senha-qualquer-123" }), ErroConvite);

  await assert.rejects(() => aceitarConvite(dois.token!, { senha: "curta" }), /10 caracteres/);
  await aceitarConvite(dois.token!, { senha: "senha-da-ana-123" });
  await assert.rejects(() => aceitarConvite(dois.token!, { senha: "senha-da-ana-123" }), ErroConvite, "uso único");

  const expira = await convidar(ctxA, { nome: "Beto Tarde", email: `beto-${email}`, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  await prisma.tenantInvite.update({ where: { id: expira.inviteId }, data: { expiraEm: new Date(Date.now() - 1000) } });
  await assert.rejects(() => aceitarConvite(expira.token!, { senha: "senha-do-beto-123" }), ErroConvite);

  const simultaneo = await convidar(ctxA, { nome: "Caio Duplo", email: `caio-${email}`, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  const rs = await Promise.allSettled([aceitarConvite(simultaneo.token!, { senha: "senha-do-caio-123" }), aceitarConvite(simultaneo.token!, { senha: "senha-do-caio-123" })]);
  assert.equal(rs.filter((r) => r.status === "fulfilled").length, 1, "dois cliques simultâneos, um aceite");
});

test("gerente convida só colaboradores para os próprios setores; remover corta o acesso na hora", opt, async () => {
  const { a, ctxA, cozinhaA, salaoA } = await montarDuasLojas();
  const email = `ger-${a.loja.tenantId.slice(3, 9)}@exemplo.test`;
  const c = await convidar(ctxA, { nome: "Gil Gerente", email, papel: "GERENTE", revisor: true, setorIds: [cozinhaA.id] });
  const { identityId } = await aceitarConvite(c.token!, { senha: "senha-gil-12345" });
  const ctxG = await contextoDe(identityId, a.loja.tenantId);
  assert.equal(ctxG.papel, "GERENTE");

  await assert.rejects(() => convidar(ctxG, { nome: "Zé Salão", email: `z-${email}`, papel: "COLABORADOR", revisor: false, setorIds: [salaoA.id] }), /seus setores/);
  await assert.rejects(() => convidar(ctxG, { nome: "Zé Gerente", email: `zg-${email}`, papel: "GERENTE", revisor: false, setorIds: [cozinhaA.id] }), /colaboradores/);
  const ok = await convidar(ctxG, { nome: "Zé Cozinha", email: `zc-${email}`, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  const { identityId: zeId } = await aceitarConvite(ok.token!, { senha: "senha-ze-123456" });
  await assert.rejects(() => listarSetores(ctxG).then((s) => assert.deepEqual(s.map((x) => x.nome), ["Cozinha"])).then(() => criarSetor(ctxG, "Outro")), AcessoNegado);
  await assert.rejects(() => atualizarPessoa(ctxG, zeId, { setorIds: [cozinhaA.id, salaoA.id] }).then(async () => {
    const m = await ctxG.db.sectorMember.findMany({ where: { identityId: zeId } });
    assert.deepEqual(m.map((x) => x.sectorId), [cozinhaA.id], "gerente não ampliou para o Salão");
    throw new AcessoNegado();
  }), AcessoNegado);

  await removerPessoa(ctxA, zeId);
  const r = await resolverContexto({ identityId: zeId, nome: "Zé", email: "z" }, a.loja.tenantId);
  assert.equal(r.tipo, "sem_loja");
});

test("mesmo e-mail em duas lojas: uma identidade, dois vínculos, dados sem mistura e seletor de loja", opt, async () => {
  const { a, b, ctxA, ctxB, cozinhaA } = await montarDuasLojas();
  const email = `dois-${a.loja.tenantId.slice(3, 9)}@exemplo.test`;
  const ca = await convidar(ctxA, { nome: "Duo", email, papel: "COLABORADOR", revisor: false, setorIds: [cozinhaA.id] });
  const { identityId } = await aceitarConvite(ca.token!, { senha: "senha-duo-12345" });
  const cb = await convidar(ctxB, { nome: "Duo", email, papel: "COLABORADOR", revisor: false, setorIds: [] });
  await assert.rejects(() => aceitarConvite(cb.token!, {}), /Entre com a conta/);
  await assert.rejects(() => aceitarConvite(cb.token!, { identityIdLogada: "outra-pessoa" }), /Entre com a conta/);
  const r = await aceitarConvite(cb.token!, { identityIdLogada: identityId });
  assert.equal(r.identityId, identityId);
  assert.equal((await lojasDaPessoa(identityId)).length, 2);
  assert.equal((await resolverContexto({ identityId, nome: "Duo", email }, null)).tipo, "seletor");
  const ctxDuoA = await contextoDe(identityId, a.loja.tenantId);
  const ctxDuoB = await contextoDe(identityId, b.loja.tenantId);
  assert.deepEqual(ctxDuoA.ator.setorIds, [cozinhaA.id]);
  assert.deepEqual(ctxDuoB.ator.setorIds, []);
});

test("pool por banco: respeita o limite e encerra o ocioso", opt, async () => {
  const { a, b } = await montarDuasLojas();
  await encerrarTodosOsPools();
  configurarPools({ maxPools: 1, ociosoMs: 50 });
  try {
    const cA = await bancoDaLoja(a.loja.tenantId);
    await cA.tenantSetting.findMany();
    await bancoDaLoja(b.loja.tenantId);
    assert.equal(estatisticasPools().abertos, 1, "o segundo pool expulsou o primeiro");
    assert.deepEqual(estatisticasPools().lojas, [b.loja.tenantId]);
    await encerrarOciosos(Date.now() + 1000);
    assert.equal(estatisticasPools().abertos, 0, "ocioso encerrado");
  } finally {
    configurarPools({ maxPools: 20, ociosoMs: 60_000 });
  }
});

test("depois do aceite o titular fica com vínculo ATIVO", opt, async () => {
  const { a } = await montarDuasLojas();
  const titular = await prisma.tenantMembership.findFirstOrThrow({ where: { tenantId: a.loja.tenantId, papel: "TITULAR" } });
  assert.equal(titular.estado, "ATIVO");
});
