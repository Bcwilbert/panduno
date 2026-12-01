// Integração do ticket 05: lojas provisionadas pelo worker de verdade (banco por loja, role restrita), titular que
// aceitou o convite, fornecedor simulado que grava o que recebe. Uso: npm run test:integracao
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../src/lib/db";
import { encerrarCentro } from "../src/worker/centro";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { aceitarConvite } from "../src/lib/convites";
import { AcessoNegado, type ContextoLoja } from "../src/lib/contexto";
import { recebidosPeloSimulado } from "../src/lib/ia/adaptadores";
import { ENTRADA_BRUTA_MAX, ESGOTADO_LIBERA_MS, MAX_TENTATIVAS_POR_TURNO, enviarMensagem, listarMensagens, marcarApresentada, registrarCiencia, situacaoOnboarding } from "../src/lib/onboarding/conversa";
import { VERSAO_AVISO } from "../src/lib/onboarding/regras";
import { cifrarChaveIa } from "../../admin/src/lib/ia/cripto";
import { contextoDe, criarLojaNoCenter, opt as optBanco, provisionar, temBanco, tokenDoConviteDaOutbox } from "./helpers";

const opt = { ...optBanco, concurrency: false };
let projecaoAnterior: Awaited<ReturnType<typeof prisma.iaConfigProjecao.findUnique>> = null;

async function configurar(p: { fornecedor?: string; modelo?: string; tetoLevantamentoCentavos?: number; tetoMensalCentavos?: number; ligada?: boolean } = {}) {
  const fornecedor = p.fornecedor ?? "anthropic";
  const dados = {
    ligada: p.ligada ?? true,
    fornecedor,
    modelo: p.modelo ?? "claude-haiku-5-5",
    chaveCifrada: cifrarChaveIa("chave-de-teste-" + "x".repeat(20), fornecedor),
    tetoLevantamentoCentavos: p.tetoLevantamentoCentavos ?? 100,
    tetoMensalCentavos: p.tetoMensalCentavos ?? 100_000,
    versaoCenter: new Date(),
    // Cópia recém-verificada pelo worker: um banco com a linha antiga (mais de 10 min) daria copia_vencida.
    verificadoEm: new Date(),
  };
  await prisma.iaConfigProjecao.upsert({ where: { id: "principal" }, create: { id: "principal", ...dados }, update: dados });
}

// Loja provisionada pelo worker, com o titular que aceitou o convite. modelo = cliente da Loja Modelo.
async function lojaComTitular(rotulo: string, opcoes: { modelo: boolean; habilitada: boolean }) {
  const loja = await criarLojaNoCenter(rotulo, "TRIALING", { modelo: opcoes.modelo });
  const r = await provisionar(loja);
  assert.ok(r.ok, r.erro);
  const { identityId } = await aceitarConvite(await tokenDoConviteDaOutbox(loja.tenantId, loja.email), { senha: "senha-de-teste-123" });
  await prisma.tenantProjection.update({ where: { tenantId: loja.tenantId }, data: { iaHabilitada: opcoes.habilitada, iaHabilitadaDesde: opcoes.habilitada ? new Date() : null } });
  return { ...loja, identityId, ctx: await contextoDe(identityId, loja.tenantId) };
}

const usos = (tenantId: string) => prisma.iaUso.count({ where: { tenantId } });

before(async () => {
  if (!temBanco) return;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.IA_FORNECEDOR_SIMULADO = "ligado";
  projecaoAnterior = await prisma.iaConfigProjecao.findUnique({ where: { id: "principal" } });
  await configurar();
});

after(async () => {
  if (!temBanco) return;
  if (projecaoAnterior) {
    const { id, copiadoEm: _c, ...resto } = projecaoAnterior;
    void _c;
    await prisma.iaConfigProjecao.upsert({ where: { id }, create: { id, ...resto }, update: resto });
  } else await prisma.iaConfigProjecao.deleteMany();
  delete process.env.IA_FORNECEDOR_SIMULADO;
  await encerrarCentro();
  await encerrarTodosOsPools();
  await prisma.$disconnect();
});

test("B1 e D2: titular da Loja Modelo habilitada é elegível; gerente, loja de cliente habilitada por engano e loja sem habilitação não", opt, async () => {
  const modelo = await lojaComTitular("ModeloA", { modelo: true, habilitada: true });
  const s = await situacaoOnboarding(modelo.ctx);
  assert.equal(s.elegivel, true);
  assert.equal(s.estado, "PENDENTE");
  assert.equal(s.desviar, true);

  const comoGerente: ContextoLoja = { ...modelo.ctx, papel: "GERENTE", ator: { ...modelo.ctx.ator, papel: "GERENTE" } };
  assert.equal((await situacaoOnboarding(comoGerente)).elegivel, false);
  await assert.rejects(enviarMensagem(comoGerente, "oi", randomUUID()), AcessoNegado);
  await assert.rejects(registrarCiencia(comoGerente), AcessoNegado);

  const cliente = await lojaComTitular("ClienteHabilitado", { modelo: false, habilitada: true });
  assert.equal((await situacaoOnboarding(cliente.ctx)).elegivel, false, "a loja de cliente não abre a conversa, mesmo habilitada");
  await assert.rejects(enviarMensagem(cliente.ctx, "oi", randomUUID()), AcessoNegado);

  const antiga = await lojaComTitular("SemHabilitacao", { modelo: true, habilitada: false });
  const sa = await situacaoOnboarding(antiga.ctx);
  assert.equal(sa.estado, "DISPENSADO");
  assert.equal(sa.desviar, false);
  assert.equal((await usos(cliente.tenantId)) + (await usos(antiga.tenantId)), 0, "zero chamadas fora do piloto");
});

test("B2 e D3: o Início desvia uma vez; sem ciência nenhuma chamada sai; a ciência registra pessoa, versão e fornecedor", opt, async () => {
  const l = await lojaComTitular("Ciencia", { modelo: true, habilitada: true });
  await marcarApresentada(l.ctx);
  const depois = await situacaoOnboarding(l.ctx);
  assert.equal(depois.desviar, false, "não desvia de novo");
  assert.equal(depois.cartaoNoInicio, true);

  assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma padaria", randomUUID()), { ok: false, motivo: "ciencia" });
  assert.equal(await usos(l.tenantId), 0);

  await registrarCiencia(l.ctx);
  const ciencia = await l.ctx.db.onboardingCiencia.findFirstOrThrow();
  assert.equal(ciencia.identityId, l.identityId);
  assert.equal(ciencia.versaoAviso, VERSAO_AVISO);
  assert.equal(ciencia.fornecedor, "anthropic");
  const ms = await listarMensagens(l.ctx);
  assert.equal(ms.length, 2, "abertura em dois balões, sem chamada");
  assert.equal(await usos(l.tenantId), 0);
  assert.equal((await situacaoOnboarding(l.ctx)).estado, "EM_ANDAMENTO");
});

test("B6: o mesmo turno enviado duas vezes ao mesmo tempo grava uma mensagem, uma resposta e um uso", opt, async () => {
  const l = await lojaComTitular("Turno", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  const chave = randomUUID();
  const rs = await Promise.all([enviarMensagem(l.ctx, "Somos uma doceria.", chave), enviarMensagem(l.ctx, "Somos uma doceria.", chave)]);
  assert.ok(rs.some((r) => r.ok));
  await enviarMensagem(l.ctx, "Somos uma doceria.", chave); // reenvio depois de pronto
  const ms = await listarMensagens(l.ctx);
  assert.equal(ms.filter((m) => m.autor === "TITULAR").length, 1);
  assert.equal(ms.filter((m) => m.autor === "PANDUNO").length, 3, "abertura (2) + uma resposta");
  assert.equal(await usos(l.tenantId), 1, "o consumo não duplica");
});

test("D4: a primeira mensagem chega mascarada ao banco e ao fornecedor (simulado)", opt, async () => {
  const l = await lojaComTitular("Minimiza", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  const nome = (await prisma.appIdentity.findUniqueOrThrow({ where: { id: l.identityId } })).name.split(" ")[0];
  const bruto = `Sou ${nome}, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, cartão 4111 1111 1111 1111, ana@exemplo.com, (11) 98765-4321.`;
  recebidosPeloSimulado.length = 0;
  assert.ok((await enviarMensagem(l.ctx, bruto, randomUUID())).ok);
  const gravada = (await listarMensagens(l.ctx)).find((m) => m.autor === "TITULAR")!.texto;
  const enviada = JSON.stringify(recebidosPeloSimulado.map((p) => p.mensagens));
  for (const dado of ["123.456.789-09", "12.345.678/0001-90", "4111 1111 1111 1111", "ana@exemplo.com", "98765-4321", nome]) {
    assert.ok(!gravada.includes(dado), `gravou ${dado}`);
    assert.ok(!enviada.includes(dado), `enviou ${dado}`);
  }
});

test("troca de fornecedor com a conversa aberta: progresso mantido e nada sai antes de nova ciência", opt, async () => {
  const l = await lojaComTitular("Troca", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  assert.ok((await enviarMensagem(l.ctx, "Abrimos às 7h.", randomUUID())).ok);
  const antes = await usos(l.tenantId);
  await configurar({ fornecedor: "openai", modelo: "gpt-6-luna" });
  try {
    const s = await situacaoOnboarding(l.ctx);
    assert.equal(s.cienciaOk, false);
    assert.equal(s.mudancaDoAviso, "fornecedor");
    assert.deepEqual(await enviarMensagem(l.ctx, "Fechamos às 19h.", randomUUID()), { ok: false, motivo: "ciencia" });
    assert.equal(await usos(l.tenantId), antes, "nenhum envio ao novo fornecedor");
    assert.equal((await listarMensagens(l.ctx)).filter((m) => m.autor === "TITULAR").length, 2, "a mensagem fica guardada para depois");
    await registrarCiencia(l.ctx);
    assert.equal((await l.ctx.db.onboardingCiencia.findMany({ orderBy: { em: "asc" } })).map((c) => c.fornecedor).join(","), "anthropic,openai");
  } finally {
    await configurar();
  }
});

test("A7: com teto zero ou IA desligada, o turno pausa, a mensagem fica guardada e nada é gasto", opt, async () => {
  const l = await lojaComTitular("Pausa", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  await configurar({ tetoLevantamentoCentavos: 0 });
  try {
    assert.deepEqual(await enviarMensagem(l.ctx, "Somos um bar.", randomUUID()), { ok: false, motivo: "pausada" });
    await configurar({ ligada: false });
    assert.deepEqual(await enviarMensagem(l.ctx, "Abrimos às 18h.", randomUUID()), { ok: false, motivo: "pausada" });
    assert.equal(await usos(l.tenantId), 0);
    assert.equal((await listarMensagens(l.ctx)).filter((m) => m.autor === "TITULAR").length, 2);
  } finally {
    await configurar();
  }
});

test("D1: duas lojas do mesmo titular nunca misturam texto, nem na tela nem no que vai ao fornecedor", opt, async () => {
  const a = await lojaComTitular("LojaA", { modelo: true, habilitada: true });
  const b = await lojaComTitular("LojaB", { modelo: true, habilitada: true });
  // o titular de A também é titular de B
  await prisma.tenantMembership.create({ data: { tenantId: b.tenantId, identityId: a.identityId, papel: "TITULAR", estado: "ATIVO" } });
  const ctxB = await contextoDe(a.identityId, b.tenantId);
  await registrarCiencia(a.ctx);
  await registrarCiencia(ctxB);
  const canarioA = "CANARIO-LOJA-A-" + randomBytes(4).toString("hex");
  const canarioB = "CANARIO-LOJA-B-" + randomBytes(4).toString("hex");
  assert.ok((await enviarMensagem(a.ctx, `Somos a padaria ${canarioA}`, randomUUID())).ok);
  recebidosPeloSimulado.length = 0;
  assert.ok((await enviarMensagem(ctxB, `Somos a doceria ${canarioB}`, randomUUID())).ok);
  assert.ok(!JSON.stringify(recebidosPeloSimulado.map((p) => p.mensagens)).includes(canarioA), "o fornecedor não recebe o texto de A na conversa de B");
  assert.ok(!JSON.stringify(await listarMensagens(ctxB)).includes(canarioA));
  assert.ok(!JSON.stringify(await listarMensagens(a.ctx)).includes(canarioB));
});

test("A7/B6: turno que ficou pausado várias vezes ainda sai quando a IA volta (pausa não gasta tentativa)", opt, async () => {
  const l = await lojaComTitular("PausaRepetida", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  await configurar({ ligada: false });
  const chave = randomUUID();
  try {
    for (let i = 0; i < MAX_TENTATIVAS_POR_TURNO + 1; i++) assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma padaria.", chave), { ok: false, motivo: "pausada" });
  } finally {
    await configurar();
  }
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma padaria.", chave), { ok: true }, "a IA voltou: o turno guardado sai");
  assert.equal(await usos(l.tenantId), 1);
  const ms = await listarMensagens(l.ctx);
  assert.equal(ms.filter((m) => m.autor === "TITULAR").length, 1);
  assert.ok(ms.find((m) => m.autor === "TITULAR")!.respondida);
});

test("turno esgotado (3 tentativas que chegaram ao fornecedor) volta a poder sair depois de um tempo, com chave nova na IA", opt, async () => {
  const l = await lojaComTitular("Esgotado", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  const chave = randomUUID();
  // A mensagem guardada e três tentativas gastas, a última agora há pouco (o fornecedor falhou três vezes).
  await configurar({ ligada: false });
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos um bar.", chave), { ok: false, motivo: "pausada" });
  await configurar();
  await l.ctx.db.$executeRaw`UPDATE "OnboardingMensagem" SET tentativas = ${MAX_TENTATIVAS_POR_TURNO}, "processandoAte" = now() WHERE "chaveTurno" = ${chave}`;
  const r = await enviarMensagem(l.ctx, "Somos um bar.", chave);
  assert.ok(!r.ok && r.motivo === "tentativas_esgotadas" && r.liberaEmSegundos > 590 && r.liberaEmSegundos <= 600, JSON.stringify(r));
  assert.equal(await usos(l.tenantId), 0);
  // A tela que abre já nesse estado sabe quanto falta (hora do banco).
  const ultima = (await listarMensagens(l.ctx)).at(-1)!;
  assert.ok(ultima.liberaEmSegundos !== null && ultima.liberaEmSegundos > 590, String(ultima.liberaEmSegundos));
  // Passou o tempo sem nenhuma tentativa: o turno sai, como a 4ª tentativa (a chave de idempotência não se repete).
  await l.ctx.db.$executeRaw`UPDATE "OnboardingMensagem" SET "processandoAte" = now() - make_interval(secs => ${ESGOTADO_LIBERA_MS / 1000 + 60}) WHERE "chaveTurno" = ${chave}`;
  assert.equal((await listarMensagens(l.ctx)).at(-1)!.liberaEmSegundos, 0, "liberado: a tela mostra \"Tentar de novo\"");
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos um bar.", chave), { ok: true });
  assert.equal((await listarMensagens(l.ctx)).find((m) => m.chave === chave)!.liberaEmSegundos, null);
  const uso = await prisma.iaUso.findFirstOrThrow({ where: { tenantId: l.tenantId } });
  assert.match(uso.chaveIdempotencia, new RegExp(`:${MAX_TENTATIVAS_POR_TURNO + 1}$`));
});

test("texto bruto grande é recusado antes de minimizar; caracteres de controle saem antes de gravar", opt, async () => {
  const l = await lojaComTitular("Bruto", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  const inicio = Date.now();
  assert.deepEqual(await enviarMensagem(l.ctx, "a".repeat(1_000_000), randomUUID()), { ok: false, motivo: "grande" });
  assert.deepEqual(await enviarMensagem(l.ctx, "b".repeat(ENTRADA_BRUTA_MAX + 1), randomUUID()), { ok: false, motivo: "grande" });
  assert.ok(Date.now() - inicio < 2000, "a recusa não passa pelas expressões regulares");
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos\u0000 uma pizzaria.", randomUUID()), { ok: true });
  const t = (await listarMensagens(l.ctx)).filter((m) => m.autor === "TITULAR").map((m) => m.texto);
  assert.deepEqual(t, ["Somos uma pizzaria."]);
});

// Herdado da revisão do 05 (ticket 09).
test("09: login com o Início pedido duas vezes: o Início não marca a apresentação; o desvio só acaba quando o aviso aparece", opt, async () => {
  const l = await lojaComTitular("LoginDuplo", { modelo: true, habilitada: true });
  // replace("/") e refresh() do login: duas passagens pelo Início antes de o aviso aparecer.
  for (let i = 0; i < 2; i++) assert.equal((await situacaoOnboarding(l.ctx)).desviar, true, `passagem ${i + 1} pelo Início`);
  assert.equal((await l.ctx.db.onboardingConversa.findUnique({ where: { id: "principal" } }))?.apresentadaEm ?? null, null, "o Início não grava nada");
  await marcarApresentada(l.ctx); // a tela do aviso apareceu no navegador
  const primeira = (await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).apresentadaEm;
  assert.ok(primeira);
  assert.equal((await situacaoOnboarding(l.ctx)).desviar, false);
  assert.equal((await situacaoOnboarding(l.ctx)).cartaoNoInicio, true);
  await marcarApresentada(l.ctx);
  assert.equal((await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).apresentadaEm?.getTime(), primeira!.getTime(), "a primeira vez fica");
});

test("09: sem a configuração do Center, nada de desvio nem de aviso sem fornecedor; a ciência é recusada", opt, async () => {
  const l = await lojaComTitular("SemConfig", { modelo: true, habilitada: true });
  await prisma.iaConfigProjecao.deleteMany();
  try {
    const s = await situacaoOnboarding(l.ctx);
    assert.equal(s.elegivel, true);
    assert.equal(s.fornecedorAtual, null);
    assert.equal(s.desviar, false, "sem desvio para uma conversa que estaria pausada");
    await assert.rejects(registrarCiencia(l.ctx), AcessoNegado);
    assert.equal(await usos(l.tenantId), 0);
  } finally {
    await configurar();
  }
});

test("09 (D3): ciência da versão anterior do aviso: \"aviso mudou\" e nenhum envio ao fornecedor até a nova ciência", opt, async () => {
  const l = await lojaComTitular("AvisoNovo", { modelo: true, habilitada: true });
  await registrarCiencia(l.ctx);
  await l.ctx.db.onboardingConversa.update({ where: { id: "principal" }, data: { versaoAviso: "fatia-a-2026-11-30" } });
  const s = await situacaoOnboarding(l.ctx);
  assert.equal(s.cienciaOk, false);
  assert.equal(s.mudancaDoAviso, "texto");
  const chave = randomUUID();
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma padaria.", chave), { ok: false, motivo: "ciencia" });
  assert.equal(await usos(l.tenantId), 0);
  await registrarCiencia(l.ctx);
  assert.equal((await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).versaoAviso, VERSAO_AVISO);
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma padaria.", chave), { ok: true });
  assert.equal(await usos(l.tenantId), 1);
});

test("09: duplo toque: dez \"Agora não\" e aberturas do aviso juntos numa loja sem linha de estado não colidem", opt, async () => {
  const l = await lojaComTitular("DuploToque", { modelo: true, habilitada: true });
  await Promise.all(Array.from({ length: 10 }, () => marcarApresentada(l.ctx)));
  const c = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  assert.ok(c.apresentadaEm);
  assert.equal(c.estado, "PENDENTE");
});
