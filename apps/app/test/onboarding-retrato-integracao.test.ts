// Integração do ticket 07: retrato, confirmação explícita, correção com prévia, resumo fiel e descarte do excedente,
// numa Loja Modelo provisionada pelo worker. Uso: npm run test:integracao
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../src/lib/db";
import { encerrarCentro } from "../src/worker/centro";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { aceitarConvite } from "../src/lib/convites";
import { filaDoSimulado } from "../src/lib/ia/adaptadores";
import { enviarMensagem, lerDossie, registrarCiencia } from "../src/lib/onboarding/conversa";
import { LIMITE_TURNOS } from "../src/lib/onboarding/dossie";
import { resumoFiel } from "../src/lib/onboarding/retrato";
import { confirmarMudanca, confirmarRetrato, corrigirFato, obterRetrato } from "../src/lib/onboarding/retrato-servico";
import { cifrarChaveIa } from "../../admin/src/lib/ia/cripto";
import { contextoDe, criarLojaNoCenter, opt as optBanco, provisionar, temBanco, tokenDoConviteDaOutbox } from "./helpers";

const opt = { ...optBanco, concurrency: false };
let projecaoAnterior: Awaited<ReturnType<typeof prisma.iaConfigProjecao.findUnique>> = null;

async function loja(rotulo: string) {
  const l = await criarLojaNoCenter(rotulo, "TRIALING", { modelo: true });
  assert.ok((await provisionar(l)).ok);
  const { identityId } = await aceitarConvite(await tokenDoConviteDaOutbox(l.tenantId, l.email), { senha: "senha-de-teste-123" });
  await prisma.tenantProjection.update({ where: { tenantId: l.tenantId }, data: { iaHabilitada: true, iaHabilitadaDesde: new Date() } });
  const ctx = await contextoDe(identityId, l.tenantId);
  await registrarCiencia(ctx);
  return { ...l, ctx };
}

// Dossiê completo (todos os itens), como no fim do levantamento.
async function dossieCompleto(db: Awaited<ReturnType<typeof loja>>["ctx"]["db"], situacao = "INFORMADO") {
  const fatos: [string, string][] = [
    ["tipo_operacao", "uma doceria"], ["tem_caixa", "sim"], ["dias_funcionamento", "de terça a domingo"], ["horario_atendimento", "das 9h às 19h"],
    ["chegada_equipe", "às 8h"], ["primeira_atividade", "a produção"], ["funcao_caixa", "a gerente"], ["praca_caixa", "balcão"],
    ["horario_abertura_caixa", "às 17h30"], ["pico", "das 12h às 14h"],
  ];
  for (const [item, valor] of fatos) await db.onboardingFato.create({ data: { item, valor, situacao, mensagemId: "m1", trecho: valor } });
}

before(async () => {
  if (!temBanco) return;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.IA_FORNECEDOR_SIMULADO = "ligado";
  projecaoAnterior = await prisma.iaConfigProjecao.findUnique({ where: { id: "principal" } });
  const dados = { ligada: true, fornecedor: "anthropic", modelo: "claude-haiku-5-5", chaveCifrada: cifrarChaveIa("chave-de-teste-" + "z".repeat(20), "anthropic"), tetoLevantamentoCentavos: 100, tetoMensalCentavos: 100_000, versaoCenter: new Date(), verificadoEm: new Date() };
  await prisma.iaConfigProjecao.upsert({ where: { id: "principal" }, create: { id: "principal", ...dados }, update: dados });
});

after(async () => {
  if (!temBanco) return;
  filaDoSimulado.length = 0;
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

// O resumo deixou de chamar a IA (09): passo de simulado que um teste empilhou e não usou não pode vazar para o próximo.
beforeEach(() => {
  filaDoSimulado.length = 0;
});

test("B9 e C1: reabrir o retrato não confirma; 'Está certo' confirma e o resumo inventado pela IA dá lugar ao fiel", opt, async () => {
  const l = await loja("Retrato");
  // Os assuntos já conferidos na conversa ("Está certo" por bloco): o retrato está pronto para a confirmação.
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  await l.ctx.db.onboardingMensagem.create({ data: { autor: "TITULAR", texto: "Somos uma doceria.", chaveTurno: `t-${randomBytes(6).toString("hex")}` } });
  assert.equal((await obterRetrato(l.ctx)).confirmadoEm, null);
  assert.equal((await obterRetrato(l.ctx)).confirmadoEm, null, "abrir de novo não equivale a confirmar");
  filaDoSimulado.push({ tipo: "ok", texto: JSON.stringify({ linhas: ["A loja é uma doceria.", "Atende de terça a sábado com a Joana.", "São 15 funcionários."] }), tokensEntrada: 50, tokensSaida: 30 });
  await confirmarRetrato(l.ctx);
  const conversa = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  assert.ok(conversa.retratoConfirmadoEm);
  assert.equal(conversa.estado, "CONCLUIDO");
  assert.equal(conversa.resumoFonte, "codigo");
  assert.deepEqual(conversa.resumo, resumoFiel(await lerDossie(l.ctx.db)));
  // Descarte do excedente: a conversa sai; ficam o estado, a ciência e o dossiê com os trechos.
  assert.equal(await l.ctx.db.onboardingMensagem.count(), 0);
  assert.equal(await l.ctx.db.onboardingFato.count(), 10);
  assert.ok((await l.ctx.db.onboardingFato.findMany()).every((f) => f.situacao === "CONFIRMADO" && f.trecho));
  assert.equal(await l.ctx.db.onboardingCiencia.count(), 1);
});

test("B5: trocar 17h30 por 17h45 só vale na confirmação; depois, só o que depende do horário é refeito", opt, async () => {
  const l = await loja("Correcao");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(l.ctx);
  const antes = await l.ctx.db.onboardingFato.findMany({ orderBy: { item: "asc" } });
  // Até confirmar (a prévia é só na tela), continua valendo 17h30.
  assert.equal((await lerDossie(l.ctx.db)).horario_abertura_caixa?.valor, "às 17h30");
  filaDoSimulado.push({ tipo: "invalida" });
  const { afetados } = await corrigirFato(l.ctx, "horario_abertura_caixa", "às 17h45");
  assert.deepEqual([...afetados].sort(), ["pontos", "resumo", "sugestao_abertura_caixa"]);
  const depois = await l.ctx.db.onboardingFato.findMany({ orderBy: { item: "asc" } });
  const caixa = depois.find((f) => f.item === "horario_abertura_caixa")!;
  assert.equal(caixa.valor, "às 17h45");
  assert.equal(caixa.trecho, "às 17h45", "a correção do titular é a fonte");
  assert.equal(caixa.situacao, "CONFIRMADO");
  for (const f of depois.filter((x) => x.item !== "horario_abertura_caixa")) {
    const a = antes.find((x) => x.item === f.item)!;
    assert.equal(f.atualizadoEm.getTime(), a.atualizadoEm.getTime(), `${f.item} não foi mexido`);
  }
  assert.match(JSON.stringify((await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).resumo), /17h45/);
});

test("corrigir no retrato antes do \"Está certo\": o fato fica confirmado e o retrato continua pronto (não volta à conversa)", opt, async () => {
  const l = await loja("CorrigeAntes");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  assert.equal((await obterRetrato(l.ctx)).pronto, true);
  const { afetados } = await corrigirFato(l.ctx, "horario_abertura_caixa", "às 17h45");
  assert.deepEqual(afetados, [], "antes da confirmação do retrato, nada a refazer");
  const f = (await lerDossie(l.ctx.db)).horario_abertura_caixa!;
  assert.equal(f.valor, "às 17h45");
  assert.equal(f.situacao, "CONFIRMADO");
  const r = await obterRetrato(l.ctx);
  assert.equal(r.pronto, true, "o retrato segue aberto para o \"Está certo\"");
  assert.equal(r.confirmadoEm, null);
  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(l.ctx);
  assert.equal((await lerDossie(l.ctx.db)).horario_abertura_caixa?.valor, "às 17h45");
});

test("mudança a confirmar trava a confirmação até o titular decidir", opt, async () => {
  const l = await loja("Mudanca");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  await l.ctx.db.onboardingFato.update({ where: { item: "horario_abertura_caixa" }, data: { valorProposto: "às 17h45", trechoProposto: "o caixa abre às 17h45", mensagemIdProposto: "m9" } });
  assert.equal((await obterRetrato(l.ctx)).mudancaPendente, true);
  await assert.rejects(confirmarRetrato(l.ctx), /Confirme ou descarte a mudança/);
  await confirmarMudanca(l.ctx, "horario_abertura_caixa");
  const f = (await lerDossie(l.ctx.db)).horario_abertura_caixa!;
  assert.equal(f.valor, "às 17h45");
  assert.equal(f.valorProposto, null);
  assert.equal(f.situacao, "CONFIRMADO");
  assert.equal((await obterRetrato(l.ctx)).pronto, true, "aceitar a mudança não devolve à conversa");
});

test("B8: no limite de turnos, o retrato parcial abre com as lacunas e segue a mesma conferência", opt, async () => {
  const l = await loja("Parcial");
  await l.ctx.db.onboardingFato.create({ data: { item: "tipo_operacao", valor: "um bar", situacao: "INFORMADO", mensagemId: "m1", trecho: "um bar" } });
  for (let i = 0; i < LIMITE_TURNOS; i++) await l.ctx.db.onboardingMensagem.create({ data: { autor: "TITULAR", texto: `m${i}`, chaveTurno: `p-${i}-${randomBytes(4).toString("hex")}` } });
  const r = await obterRetrato(l.ctx);
  assert.equal(r.pronto, true);
  assert.equal(r.parcial, true);
  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(l.ctx);
  const d = await lerDossie(l.ctx.db);
  assert.equal(d.tipo_operacao?.situacao, "CONFIRMADO");
  assert.equal(d.pico, undefined, "lacuna segue lacuna");
  assert.ok((await obterRetrato(l.ctx)).blocos.flatMap((b) => b.linhas).some((x) => x.situacao === "nao_informado"));
});

test("B5: depois de confirmar o retrato, aceitar a mudança vinda da conversa refaz o resumo (como a correção do titular)", opt, async () => {
  const l = await loja("MudancaDepois");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(l.ctx);
  assert.match(JSON.stringify((await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).resumo), /17h30/);
  await l.ctx.db.onboardingFato.update({ where: { item: "horario_abertura_caixa" }, data: { valorProposto: "às 17h45", trechoProposto: "o caixa abre às 17h45", mensagemIdProposto: "m9" } });
  filaDoSimulado.push({ tipo: "invalida" });
  const { afetados } = await confirmarMudanca(l.ctx, "horario_abertura_caixa");
  assert.ok(afetados.includes("resumo"));
  const resumo = JSON.stringify((await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } })).resumo);
  assert.match(resumo, /17h45/);
  assert.doesNotMatch(resumo, /17h30/);
});

// Herdado da revisão do 07 (ticket 09): a conclusão fecha a conversa e cumpre o aviso.
test("09: depois de CONCLUIDO, enviarMensagem recusa e não recria a conversa (nem turno repetido nem aba antiga)", opt, async () => {
  const l = await loja("Fechada");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  const chaveAntiga = randomUUID();
  await l.ctx.db.onboardingMensagem.create({ data: { autor: "TITULAR", texto: "Somos uma doceria.", chaveTurno: chaveAntiga } });
  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(l.ctx);
  assert.equal(await l.ctx.db.onboardingMensagem.count(), 0);
  const usos = await prisma.iaUso.count({ where: { tenantId: l.tenantId } });
  assert.deepEqual(await enviarMensagem(l.ctx, "Mais uma coisa.", randomUUID()), { ok: false, motivo: "concluida" });
  assert.deepEqual(await enviarMensagem(l.ctx, "Somos uma doceria.", chaveAntiga), { ok: false, motivo: "concluida" }, "turno repetido de uma aba antiga");
  assert.equal(await l.ctx.db.onboardingMensagem.count(), 0, "a conversa apagada não volta");
  assert.equal(await prisma.iaUso.count({ where: { tenantId: l.tenantId } }), usos, "nenhuma chamada à IA");
});

test("09: descarte garantido: CONCLUIDO e mensagens apagadas na mesma transação; se o resumo falhar depois, nada sobra", opt, async () => {
  const l = await loja("Descarte");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  for (let i = 0; i < 3; i++) await l.ctx.db.onboardingMensagem.create({ data: { autor: "TITULAR", texto: `m${i}`, chaveTurno: `d-${i}-${randomBytes(4).toString("hex")}` } });
  // O resumo que depende da IA é o passo que pode cair: falha de rede duas vezes (a nova tentativa também).
  filaDoSimulado.push({ tipo: "rede" }, { tipo: "rede" });
  await confirmarRetrato(l.ctx);
  const conversa = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(conversa.estado, "CONCLUIDO");
  assert.equal(await l.ctx.db.onboardingMensagem.count(), 0);
  assert.equal(conversa.resumoFonte, "codigo");
});

test("09: \"Está certo\" repetido é idempotente: a segunda confirmação (e cinco juntas) não chama a IA nem regrava o resumo", opt, async () => {
  const l = await loja("Idempotente");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  filaDoSimulado.length = 0;
  const antes = await prisma.iaUso.count({ where: { tenantId: l.tenantId } });
  await Promise.all(Array.from({ length: 5 }, () => confirmarRetrato(l.ctx)));
  const depois1 = await prisma.iaUso.count({ where: { tenantId: l.tenantId } });
  assert.equal(depois1 - antes, 0, "o resumo é sempre o do código (especificação A4): nenhuma chamada à IA");
  assert.equal(await l.ctx.db.auditTrail.count({ where: { acao: "onboarding.retrato_confirmado" } }), 1, "uma confirmação só");
  const c1 = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  await confirmarRetrato(l.ctx);
  const c2 = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(c2.retratoConfirmadoEm?.getTime(), c1.retratoConfirmadoEm?.getTime());
  assert.deepEqual(c2.resumo, c1.resumo);
  assert.equal(await prisma.iaUso.count({ where: { tenantId: l.tenantId } }), depois1);
});

test("09: confirmarRetrato confere pronto: fora do fim do levantamento ou do limite, a ação direta é recusada", opt, async () => {
  const l = await loja("NaoPronto");
  await l.ctx.db.onboardingFato.create({ data: { item: "tipo_operacao", valor: "um bar", situacao: "INFORMADO", mensagemId: "m1", trecho: "um bar" } });
  await assert.rejects(confirmarRetrato(l.ctx), /faltam perguntas/);
  const c = await l.ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(c.retratoConfirmadoEm, null);
  assert.notEqual(c.estado, "CONCLUIDO");
});

test("09: corrigirFato tira byte nulo e caracteres de controle", opt, async () => {
  const l = await loja("Controle");
  await dossieCompleto(l.ctx.db, "CONFIRMADO");
  await corrigirFato(l.ctx, "horario_abertura_caixa", "às\u0000 17h45\u0007\n");
  assert.equal((await lerDossie(l.ctx.db)).horario_abertura_caixa?.valor, "às 17h45");
});

