import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { centro, encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { atualizarLojasDefasadas } from "../src/worker/atualizar-lojas";
import { listarMigracoes } from "../src/lib/tenant/migrar";
import { materializarLoja } from "../src/lib/loja/materializar";
import { salvarRascunho, publicarModelo, obterModelo } from "../src/lib/loja/modelos";
import { ErrosDeValidacao } from "../src/lib/loja/erros";
import { criarAgenda, adicionarExcecao, alternarAgenda } from "../src/lib/loja/agenda";
import { criarLojaNoCenter, opt, provisionar, tokenDoConviteDaOutbox, contextoDe } from "./helpers";
import { aceitarConvite } from "../src/lib/convites";
import { criarSetor } from "../src/lib/loja/setores";
import { agendaDiaria, criarAgendaDiaria, lojaDeChecklists, modeloAbertura, publicarAbertura } from "./helpers-checklists";
import { bancoDaLoja } from "../src/lib/tenant/pool";
import { itemEditavelNovo } from "../src/lib/checklists/modelo";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

test("loja aberta antes da migração de checklists recebe a migração pelo worker, com privilégios da role de execução", opt, async () => {
  const todas = listarMigracoes();
  assert.ok(todas.length >= 2);
  // Simula o passado: provisiona só com a migração inicial.
  const dir = mkdtempSync(path.join(tmpdir(), "mig-antiga-"));
  const original = process.env.TENANT_MIGRATIONS_DIR;
  cpSync(path.join(process.cwd(), "prisma-tenant", "migrations", todas[0].nome), path.join(dir, todas[0].nome), { recursive: true });
  process.env.TENANT_MIGRATIONS_DIR = dir;
  const loja = await criarLojaNoCenter("Antiga");
  try {
    const r = await provisionar(loja);
    assert.equal(r.ok, true, r.erro);
  } finally {
    if (original === undefined) delete process.env.TENANT_MIGRATIONS_DIR;
    else process.env.TENANT_MIGRATIONS_DIR = original;
  }
  assert.deepEqual(readdirSync(dir), [todas[0].nome]);
  const antes = await prisma.tenantConnection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } });
  assert.equal(antes.schemaVersion, todas[0].nome);
  const db = await bancoDaLoja(loja.tenantId);
  await assert.rejects(() => db.checklistTemplate.count(), "a loja antiga ainda não tem a tabela");

  const feitas = await atualizarLojasDefasadas({ apenasLoja: loja.tenantId });
  assert.deepEqual(feitas.map((f) => [f.ok, f.para]), [[true, todas.at(-1)!.nome]]);
  assert.equal(await db.checklistTemplate.count(), 0, "a role de execução enxerga (e tem permissão sobre) a tabela nova");
  assert.equal((await db.tenantSetting.findUniqueOrThrow({ where: { key: "fuso_horario" } })).value, "America/Sao_Paulo");
  assert.equal((await prisma.tenantConnection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } })).schemaVersion, todas.at(-1)!.nome);
  assert.equal((await centro().query(`SELECT "schemaVersion" FROM "TenantRegistry" WHERE id = $1`, [loja.tenantId])).rows[0].schemaVersion, todas.at(-1)!.nome);
  assert.deepEqual(await atualizarLojasDefasadas({ apenasLoja: loja.tenantId }), [], "segunda rodada não tem o que fazer");
  // O app continua usando a loja normalmente depois da migração.
  const token = await tokenDoConviteDaOutbox(loja.tenantId, loja.email);
  const { identityId } = await aceitarConvite(token, { senha: "senha-de-teste-123" });
  const ctx = await contextoDe(identityId, loja.tenantId);
  assert.equal((await criarSetor(ctx, "Cozinha")).nome, "Cozinha");
});

test("A07: duas gerações da agenda dão uma ocorrência por horário; v2 vale só nas próximas aberturas", opt, async () => {
  const l = await lojaDeChecklists("A07");
  const t = await publicarAbertura(l.ctxTitular, l.cozinha.id);
  const ag = await criarAgendaDiaria(l.ctxTitular, t.id);
  const db = l.ctxTitular.db;
  // Datas fixas em relação a "amanhã": nada depende da hora em que o teste roda.
  const amanha = new Date(Date.now() + 86_400_000);
  const base = new Date(Date.UTC(amanha.getUTCFullYear(), amanha.getUTCMonth(), amanha.getUTCDate(), 9, 0));
  await db.schedule.update({ where: { id: ag.id }, data: { createdAt: new Date(base.getTime() - 3 * 3_600_000) } });
  const r1 = await materializarLoja(db, base);
  const r2 = await materializarLoja(db, base);
  assert.ok(r1.criadas >= 1);
  assert.equal(r2.criadas, 0, "rodar de novo não duplica");
  const horarios = await db.execution.groupBy({ by: ["previstoEm"], _count: true });
  assert.ok(horarios.every((h) => h._count === 1), "uma ocorrência por (agenda, instante previsto)");

  // Abre a janela (07:00 de São Paulo = 10:00Z do dia seguinte) com a v1.
  const depoisDas7 = new Date(Date.UTC(amanha.getUTCFullYear(), amanha.getUTCMonth(), amanha.getUTCDate(), 10, 5));
  const a1 = await materializarLoja(db, depoisDas7);
  assert.equal(a1.abertas, 1);
  const aberta = await db.execution.findFirstOrThrow({ where: { estado: "ABERTA" }, include: { itens: true } });
  assert.equal(aberta.versaoModelo, 1);
  assert.match(aberta.codigo!, /^CHK-\d{3}$/);
  assert.equal(aberta.itens.length, 4, "1 sim/não + 1 geladeira (a única da categoria) + contagem + texto");
  assert.equal((await materializarLoja(db, depoisDas7)).abertas, 0, "abrir duas vezes não cria itens em dobro");
  assert.equal(await db.snapshotItem.count({ where: { executionId: aberta.id } }), 4);

  // Publica v2 (com um item a mais) DEPOIS de a v1 abrir: a aberta continua v1 e a próxima abre v2.
  const edit = await obterModelo(l.ctxTitular, t.id);
  const v2 = { ...edit!.modelo, itens: [...edit!.modelo.itens, itemEditavelNovo("SIM_NAO", { nome: "Lixeiras vazias", titulo: "As lixeiras estão vazias?" })] };
  await salvarRascunho(l.ctxTitular, t.id, v2);
  assert.equal(await db.execution.count({ where: { estado: "ABERTA", versaoModelo: 2 } }), 0, "rascunho não gera tarefa");
  const pub = await publicarModelo(l.ctxTitular, t.id, v2);
  assert.equal(pub.versao, 2);
  assert.equal((await publicarModelo(l.ctxTitular, t.id, v2)).jaPublicada, true, "publicar duas vezes não cria v3");
  assert.equal((await db.templateVersion.count({ where: { templateId: t.id } })), 2);
  assert.equal((await db.snapshotItem.count({ where: { executionId: aberta.id } })), 4, "a v1 aberta ficou preservada");
  const diaSeguinte = new Date(depoisDas7.getTime() + 86_400_000);
  await materializarLoja(db, diaSeguinte);
  const nova = await db.execution.findFirstOrThrow({ where: { versaoModelo: 2 }, include: { itens: true } });
  assert.equal(nova.itens.length, 5);
  assert.notEqual(nova.id, aberta.id);
});

test("worker volta de uma interrupção: cria as faltantes, abre pela janela efetiva e marca atrasada", opt, async () => {
  const l = await lojaDeChecklists("Queda");
  const t = await publicarAbertura(l.ctxTitular, l.cozinha.id);
  const ag = await criarAgendaDiaria(l.ctxTitular, t.id);
  const db = l.ctxTitular.db;
  // A agenda "nasceu" há 5 dias, e o worker ficou parado esse tempo todo.
  await db.schedule.update({ where: { id: ag.id }, data: { createdAt: new Date(Date.now() - 5 * 86_400_000) } });
  const r = await materializarLoja(db, new Date());
  assert.ok(r.criadas >= 5, `criadas: ${r.criadas}`);
  const passadas = await db.execution.findMany({ where: { prazoEm: { lt: new Date() } } });
  assert.ok(passadas.length >= 5);
  assert.ok(passadas.every((e) => e.estado === "ABERTA" && e.atrasadaEm?.getTime() === e.prazoEm.getTime()), "janela vencida: aberta e atrasada desde o prazo");
  assert.equal((await materializarLoja(db, new Date())).criadas, 0);
});

test("agenda: exceção suprime a data, pausa e arquivamento interrompem, rascunho e modelo sem versão não geram tarefa", opt, async () => {
  const l = await lojaDeChecklists("Agenda");
  const db = l.ctxTitular.db;
  const rascunho = await (await import("../src/lib/loja/modelos")).criarModelo(l.ctxTitular, { nome: "Só rascunho", setorId: l.cozinha.id });
  await assert.rejects(() => criarAgenda(l.ctxTitular, agendaDiaria(rascunho.id)), /rascunho não gera tarefa/);
  const t = await publicarAbertura(l.ctxTitular, l.cozinha.id);
  const ag = await criarAgendaDiaria(l.ctxTitular, t.id, { responsavelId: l.carlos.identityId });
  await assert.rejects(() => criarAgendaDiaria(l.ctxTitular, t.id, { responsavelId: l.marina.identityId }), /não faz parte do setor/);
  await assert.rejects(() => criarAgendaDiaria(l.ctxTitular, t.id, { inicioHora: "25:00" }), /hora de início/);
  const hoje = new Date();
  const agora1 = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate(), 12, 0));
  await db.schedule.update({ where: { id: ag.id }, data: { createdAt: new Date(agora1.getTime() - 3_600_000) } });
  const iso = (x: Date) => `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
  const dia1 = iso(new Date(agora1.getTime() + 86_400_000));
  const dia2 = iso(new Date(agora1.getTime() + 2 * 86_400_000));
  await adicionarExcecao(l.ctxTitular, ag.id, dia1, "Feriado");
  await materializarLoja(db, agora1);
  assert.equal(await db.execution.count({ where: { diaOperacional: dia1 } }), 0, "a data da exceção não gera ocorrência");
  const agora2 = new Date(agora1.getTime() + 24 * 3_600_000);
  assert.equal((await materializarLoja(db, agora2)).criadas, 1, "o dia seguinte à exceção gera normalmente");
  assert.equal(await db.execution.count({ where: { diaOperacional: dia2 } }), 1);
  await alternarAgenda(l.ctxTitular, ag.id);
  assert.equal(await db.execution.count({ where: { estado: "PREVISTA" } }), 0, "pausar remove as reservas");
  assert.equal((await materializarLoja(db, agora2)).criadas, 0);
  await alternarAgenda(l.ctxTitular, ag.id);
  assert.equal((await materializarLoja(db, agora2)).criadas, 1, "retomar refaz as reservas");
  await (await import("../src/lib/loja/modelos")).arquivarModelo(l.ctxTitular, t.id);
  assert.equal(await db.execution.count({ where: { estado: "PREVISTA" } }), 0);
  assert.equal((await materializarLoja(db, new Date(agora2.getTime() + 5 * 86_400_000))).criadas, 0, "modelo arquivado não gera novas ocorrências");
});

test("publicar valida no próprio campo: número sem unidade, mínimo > máximo, foto, opções repetidas e modelo vazio", opt, async () => {
  const l = await lojaDeChecklists("Valida");
  const t = await (await import("../src/lib/loja/modelos")).criarModelo(l.ctxTitular, { nome: "Teste de campos", setorId: l.cozinha.id });
  const ruim = {
    ...modeloAbertura(),
    nome: "Teste de campos",
    itens: [
      itemEditavelNovo("NUMERO", { nome: "Temp", titulo: "Qual a temperatura?", unidade: "", minimo: "10", maximo: "5" }),
      itemEditavelNovo("ESCOLHA", { nome: "Emb", titulo: "Como está a embalagem?", opcoes: ["A", "a"], opcoesAceitas: [] }),
      itemEditavelNovo("FOTO", { nome: "Foto", titulo: "Fotografe a praça", fotoMin: "3", fotoMax: "1" }),
    ],
  };
  const erro = await publicarModelo(l.ctxTitular, t.id, ruim).catch((e) => e);
  assert.ok(erro instanceof ErrosDeValidacao);
  const campos = erro.erros.map((e: { campo: string }) => e.campo);
  for (const c of ["itens.0.unidade", "itens.0.minimo", "itens.1.opcoes", "itens.1.opcoesAceitas", "itens.2.fotoMin"]) assert.ok(campos.includes(c), `esperava erro em ${c}`);
  const vazio = await publicarModelo(l.ctxTitular, t.id, { ...ruim, itens: [] }).catch((e) => e);
  assert.ok(vazio instanceof ErrosDeValidacao && vazio.erros.some((e: { campo: string }) => e.campo === "itens"));
  assert.equal(await l.ctxTitular.db.templateVersion.count({ where: { templateId: t.id, publicadaEm: { not: null } } }), 0, "nada foi publicado");
});
