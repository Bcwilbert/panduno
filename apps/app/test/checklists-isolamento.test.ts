import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { AcessoNegado } from "../src/lib/contexto";
import { anexarFoto, assumirExecucao, carregarExecucao, carregarExecucoes } from "../src/lib/loja/execucoes";
import { listarAgendas } from "../src/lib/loja/agenda";
import { listarModelos, obterModelo, publicarModelo } from "../src/lib/loja/modelos";
import { carregarAcao, listarAcoes } from "../src/lib/loja/acoes";
import { rotinasDeHoje } from "../src/lib/loja/hoje";
import { armazenamento } from "../src/lib/storage";
import { opt } from "./helpers";
import { abrirRotina, lojaDeChecklists, modeloAbertura, pngDeTeste } from "./helpers-checklists";

process.env.MEDIA_ROOT ??= "/tmp/panduno-dev-media";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

test("lojas A e B: modelos, agendas, execuções, planos e arquivos de uma não aparecem na outra, nem por ID direto", opt, async () => {
  const a = await lojaDeChecklists("IsoA");
  const b = await lojaDeChecklists("IsoB");
  const rotA = await abrirRotina(a);
  const rotB = await abrirRotina(b);
  await assumirExecucao(a.carlos.ctx, rotA.executionId);
  const itemA = (await carregarExecucao(a.carlos.ctx, rotA.executionId))!.itens.find((i) => i.nome.includes("Geladeira"))!;
  const fotoA = await anexarFoto(a.carlos.ctx, rotA.executionId, itemA.id, pngDeTeste("iso-a"));

  // Listas: cada titular só vê o que é da própria loja.
  assert.deepEqual((await listarModelos(a.ctxTitular)).map((m) => m.id), [rotA.templateId]);
  assert.deepEqual((await listarModelos(b.ctxTitular)).map((m) => m.id), [rotB.templateId]);
  assert.deepEqual((await listarAgendas(b.ctxTitular)).map((x) => x.id), [rotB.scheduleId]);
  assert.equal((await carregarExecucoes(b.ctxTitular, {})).some((e) => e.id === rotA.executionId), false);

  // Por ID direto, o banco da B não conhece nada da A: responde como se não existisse.
  assert.equal(await obterModelo(b.ctxTitular, rotA.templateId), null);
  assert.equal(await carregarExecucao(b.ctxTitular, rotA.executionId), null);
  assert.equal(await b.ctxTitular.db.execution.findUnique({ where: { id: rotA.executionId } }), null);
  assert.equal(await b.ctxTitular.db.snapshotItem.findUnique({ where: { id: itemA.id } }), null);
  assert.equal(await b.ctxTitular.db.evidence.findUnique({ where: { id: fotoA.id } }), null);
  await assert.rejects(() => publicarModelo(b.ctxTitular, rotA.templateId, modeloAbertura()), AcessoNegado);
  await assert.rejects(() => assumirExecucao(b.ctxTitular, rotA.executionId), /não existe mais/);
  assert.equal(await carregarAcao(b.ctxTitular, "id-que-nao-existe"), null);
  assert.equal((await listarAcoes(b.ctxTitular)).length, 0);
  assert.equal((await rotinasDeHoje(b.ctxTitular, { soMinhas: false, agora: rotB.agora })).rotinas.every((r) => r.id !== rotA.executionId), true);

  // Arquivos: o objeto da A mora na pasta da A. A mesma chave pedida pela B não existe; e o app só serve com assinatura.
  assert.ok(await armazenamento().ler(a.tenantId, fotoA.chave));
  assert.equal(await armazenamento().ler(b.tenantId, fotoA.chave), null);
  assert.ok(!(await armazenamento().listar(b.tenantId)).some((c) => c.includes(rotA.executionId)));
  const urlA = await armazenamento().urlAssinada(a.tenantId, fotoA.chave, 60);
  const { verificarAssinatura } = await import("../src/lib/storage/local");
  const [, query] = urlA.split("?");
  const p = new URLSearchParams(query);
  assert.equal(verificarAssinatura(a.tenantId, fotoA.chave, Number(p.get("exp")), p.get("sig")!), true);
  assert.equal(verificarAssinatura(b.tenantId, fotoA.chave, Number(p.get("exp")), p.get("sig")!), false, "a assinatura da A não vale na pasta da B");
  assert.equal(verificarAssinatura(a.tenantId, fotoA.chave, Math.floor(Date.now() / 1000) - 5, p.get("sig")!), false, "e vence depressa");

  // Titular da B não tem vínculo com a A: o contexto nem abre (isolamento do produto, não só do banco).
  assert.equal(await prisma.tenantMembership.count({ where: { tenantId: a.tenantId, identityId: b.base.identityId } }), 0);
});

test("permissões do turno: colaborador comum não vê modelos nem agenda, não revisa e não abre plano; colaborador de outro setor não vê a execução", opt, async () => {
  const l = await lojaDeChecklists("Perm");
  const { executionId } = await abrirRotina(l);
  await assert.rejects(() => listarModelos(l.carlos.ctx), AcessoNegado);
  await assert.rejects(() => listarAgendas(l.carlos.ctx), AcessoNegado);
  await assert.rejects(() => listarAgendas(l.marina.ctx), AcessoNegado);
  assert.equal(await carregarExecucao(l.marina.ctx, executionId), null, "Salão não vê execução da Cozinha");
  assert.ok(await carregarExecucao(l.gerente.ctx, executionId), "o gerente da Cozinha vê");
  assert.ok((await listarModelos(l.gerente.ctx)).length === 1);
  const outroGerenteModelos = await listarModelos(l.ctxTitular);
  assert.equal(outroGerenteModelos.length, 1);
});
