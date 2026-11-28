import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { AcessoNegado } from "../src/lib/contexto";
import { assumirExecucao, anexarFoto, carregarExecucao, enviarExecucao, salvarResposta, reatribuirExecucao, ConflitoDeResposta } from "../src/lib/loja/execucoes";
import { rotinasDeHoje } from "../src/lib/loja/hoje";
import { atualizarPessoa } from "../src/lib/loja/pessoas";
import { armazenamento } from "../src/lib/storage";
import { contextoDe, opt } from "./helpers";
import { abrirRotina, lojaDeChecklists, pngDeTeste } from "./helpers-checklists";

process.env.MEDIA_ROOT ??= "/tmp/panduno-dev-media";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

const itemPor = async (ctx: Awaited<ReturnType<typeof contextoDe>>, executionId: string, parte: string) => {
  const e = (await carregarExecucao(ctx, executionId))!;
  return e.itens.find((i) => i.nome.includes(parte))!;
};

test("A06: o operador só vê as tarefas do próprio setor e, trocado de setor no meio, perde o acesso mas a autoria fica", opt, async () => {
  const l = await lojaDeChecklists("A06");
  const { executionId } = await abrirRotina(l);
  const hoje = await rotinasDeHoje(l.carlos.ctx, { soMinhas: true, agora: new Date(Date.now() + 86_400_000) });
  assert.ok(hoje.rotinas.every((r) => r.setorId === l.cozinha.id), "o operador da Cozinha só vê rotinas da Cozinha");
  assert.equal((await rotinasDeHoje(l.marina.ctx, { soMinhas: true, agora: new Date(Date.now() + 86_400_000) })).rotinas.length, 0, "o Salão não tem tarefa da Cozinha");
  // Marina (Salão) não enxerga a execução da Cozinha, nem por ID direto.
  assert.equal(await carregarExecucao(l.marina.ctx, executionId), null);
  await assert.rejects(() => assumirExecucao(l.marina.ctx, executionId), AcessoNegado);
  assert.ok(await carregarExecucao(l.carlos.ctx, executionId));

  await assumirExecucao(l.carlos.ctx, executionId);
  const bancadas = await itemPor(l.carlos.ctx, executionId, "Bancadas");
  await salvarResposta(l.carlos.ctx, executionId, bancadas.id, { booleano: true }, 0);

  // O gerente tira o Carlos da Cozinha durante a execução: a próxima ação já usa os novos vínculos.
  await atualizarPessoa(l.ctxTitular, l.carlos.identityId, { setorIds: [l.salao.id] });
  const carlosDepois = await contextoDe(l.carlos.identityId, l.tenantId);
  await assert.rejects(() => salvarResposta(carlosDepois, executionId, bancadas.id, { booleano: false }, 1), AcessoNegado);
  assert.equal(await carregarExecucao(carlosDepois, executionId), null);

  // Reatribuir para outra pessoa do setor; a resposta do Carlos continua com a autoria dele.
  await atualizarPessoa(l.ctxTitular, l.carlos.identityId, { setorIds: [l.cozinha.id] });
  await assert.rejects(() => reatribuirExecucao(l.carlos.ctx, executionId, l.bia.identityId), AcessoNegado, "colaborador não reatribui");
  await reatribuirExecucao(l.ctxTitular, executionId, l.bia.identityId);
  const bia = await contextoDe(l.bia.identityId, l.tenantId);
  const depois = (await carregarExecucao(bia, executionId))!;
  assert.equal(depois.assumidaPor, l.bia.identityId);
  const resp = await carlosDepois.db.responseRevision.findFirstOrThrow({ where: { snapshotItemId: bancadas.id } });
  assert.equal(resp.respondidoPor, l.carlos.identityId, "a autoria da resposta antiga é preservada");
  await salvarResposta(bia, executionId, bancadas.id, { booleano: false }, 1);
});

test("assumir: dois tentando ao mesmo tempo, um só vence", opt, async () => {
  const l = await lojaDeChecklists("Assumir");
  const { executionId } = await abrirRotina(l);
  const [a, b] = await Promise.allSettled([assumirExecucao(l.carlos.ctx, executionId), assumirExecucao(l.bia.ctx, executionId)]);
  const vencedores = [a, b].filter((r) => r.status === "fulfilled");
  assert.equal(vencedores.length, 1);
  const perdedor = [a, b].find((r) => r.status === "rejected") as PromiseRejectedResult;
  assert.match(String(perdedor.reason.message), /já assumiu esta rotina/);
  const e = await l.ctxTitular.db.execution.findUniqueOrThrow({ where: { id: executionId } });
  assert.equal(e.estado, "EM_EXECUCAO");
  assert.ok([l.carlos.identityId, l.bia.identityId].includes(e.assumidaPor!));
  // Repetir o assumir de quem já venceu não é erro.
  const dono = e.assumidaPor === l.carlos.identityId ? l.carlos.ctx : l.bia.ctx;
  await assumirExecucao(dono, executionId);
});

test("A08: zero é válido, vírgula vira decimal com unidade, foto incompleta aparece e impede o envio", opt, async () => {
  const l = await lojaDeChecklists("A08");
  const { executionId } = await abrirRotina(l);
  const ctx = l.carlos.ctx;
  await assumirExecucao(ctx, executionId);
  const caixas = await itemPor(ctx, executionId, "Caixas");
  const temp = await itemPor(ctx, executionId, "Geladeira 1");
  const bancadas = await itemPor(ctx, executionId, "Bancadas");

  await salvarResposta(ctx, executionId, caixas.id, { inteiro: "0" }, 0);
  let rev = await ctx.db.responseRevision.findFirstOrThrow({ where: { snapshotItemId: caixas.id } });
  assert.equal(rev.inteiro, 0, "zero é zero, não ausência");
  assert.equal(rev.estado, "RESPONDIDA");
  await salvarResposta(ctx, executionId, caixas.id, { inteiro: "" }, 1);
  rev = await ctx.db.responseRevision.findFirstOrThrow({ where: { snapshotItemId: caixas.id, versao: 2 } });
  assert.equal(rev.estado, "EM_BRANCO");
  assert.equal(rev.inteiro, null, "em branco é diferente de zero");
  await assert.rejects(() => salvarResposta(ctx, executionId, caixas.id, { inteiro: "1,5" }, 2), /inteiro/);

  await salvarResposta(ctx, executionId, temp.id, { numero: "4,5" }, 0);
  const t = await ctx.db.responseRevision.findFirstOrThrow({ where: { snapshotItemId: temp.id } });
  assert.equal(t.numero?.toString(), "4.5");
  assert.equal(t.unidade, "°C");
  await assert.rejects(() => salvarResposta(ctx, executionId, temp.id, { numero: "4,55" }, 1), /1 casa/);
  await salvarResposta(ctx, executionId, bancadas.id, { booleano: true }, 0);
  await salvarResposta(ctx, executionId, caixas.id, { inteiro: "0" }, 2);

  // Foto obrigatória ainda não enviada: o envio é recusado e diz qual.
  await assert.rejects(() => enviarExecucao(ctx, executionId, "chave-aaaaaaaa"), /Geladeira 1.*Falta a foto/);
  await anexarFoto(ctx, executionId, temp.id, pngDeTeste("visor-1"));
  const ok = await enviarExecucao(ctx, executionId, "chave-aaaaaaaa");
  assert.equal(ok.repetido, false);
  assert.equal(ok.acoesAbertas.length, 0, "dentro do limite: nenhum plano");
  const e = (await carregarExecucao(ctx, executionId))!;
  assert.equal(e.estado, "EM_REVISAO", "tem foto: vai para a revisão");
});

test("resposta com versão esperada: conflito não sobrescreve e o reenvio idêntico é aceito", opt, async () => {
  const l = await lojaDeChecklists("Conflito");
  const { executionId } = await abrirRotina(l);
  const ctx = l.carlos.ctx;
  await assumirExecucao(ctx, executionId);
  const b = await itemPor(ctx, executionId, "Bancadas");
  assert.equal((await salvarResposta(ctx, executionId, b.id, { booleano: true }, 0)).versao, 1);
  // Outro aparelho ainda acha que a versão é 0 e quer gravar "Não".
  const erro = await salvarResposta(ctx, executionId, b.id, { booleano: false }, 0).catch((e) => e);
  assert.ok(erro instanceof ConflitoDeResposta);
  assert.equal(erro.message, "Essa resposta mudou em outro aparelho. Confira a versão mais recente");
  assert.equal(erro.versaoAtual, 1);
  assert.deepEqual(((await itemPor(ctx, executionId, "Bancadas")).resposta as { booleano: boolean }).booleano, true, "a resposta do outro aparelho não foi sobrescrita");
  // Queda de rede: a primeira resposta chegou, o aparelho repete o mesmo pedido.
  assert.equal((await salvarResposta(ctx, executionId, b.id, { booleano: true }, 0)).versao, 1);
  assert.equal(await ctx.db.responseRevision.count({ where: { snapshotItemId: b.id } }), 1, "nenhuma versão duplicada");
});

test("enviar duas vezes (toque duplo ou reenvio) devolve o mesmo envio e a falha crítica abre um plano só", opt, async () => {
  const l = await lojaDeChecklists("Envio");
  const { executionId } = await abrirRotina(l);
  const ctx = l.carlos.ctx;
  await assumirExecucao(ctx, executionId);
  const g = await itemPor(ctx, executionId, "Geladeira 1");
  await salvarResposta(ctx, executionId, g.id, { numero: "9,5", observacao: "Porta entreaberta." }, 0);
  for (const [n, parte] of [["Bancadas", { booleano: true }], ["Caixas", { inteiro: "6" }]] as const) {
    const it = await itemPor(ctx, executionId, n);
    await salvarResposta(ctx, executionId, it.id, parte, 0);
  }
  await anexarFoto(ctx, executionId, g.id, pngDeTeste("visor-9-5"));
  const [um, dois] = await Promise.all([enviarExecucao(ctx, executionId, "toque-duplo-1"), enviarExecucao(ctx, executionId, "toque-duplo-1")]);
  assert.equal([um, dois].filter((r) => !r.repetido).length, 1, "exatamente um envio de verdade");
  assert.equal(um.enviadoEm.getTime(), dois.enviadoEm.getTime());
  const de_novo = await enviarExecucao(ctx, executionId, "chave-outra-9999");
  assert.equal(de_novo.repetido, true, "outra chave, mesma rotina já enviada: o mesmo envio");
  assert.equal(de_novo.acoesAbertas.length, 1);
  assert.equal(await ctx.db.action.count({ where: { executionId } }), 1);
  const a = await ctx.db.action.findFirstOrThrow({ where: { executionId } });
  assert.equal(a.titulo, "Geladeira 1 acima do limite");
  assert.equal(a.responsavelId, l.carlos.identityId);
  assert.equal(a.automatica, true);
  assert.equal(await ctx.db.execution.count({ where: { id: executionId, enviadoEm: { not: null } } }), 1);
  await assert.rejects(() => salvarResposta(ctx, executionId, g.id, { numero: "3" }, 1), /já foi enviada/);
});

test("fotos: tipo real, tamanho, limite, EXIF/GPS removido, objeto privado por loja e leitura só com assinatura", opt, async () => {
  const l = await lojaDeChecklists("Fotos");
  const { executionId } = await abrirRotina(l);
  const ctx = l.carlos.ctx;
  const g = await itemPor(ctx, executionId, "Geladeira 1");
  await assert.rejects(() => anexarFoto(ctx, executionId, g.id, pngDeTeste("x")), /não aceita mais fotos|com outra pessoa/);
  await assumirExecucao(ctx, executionId);
  await assert.rejects(() => anexarFoto(ctx, executionId, g.id, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")), /não é uma foto aceita/);
  await assert.rejects(() => anexarFoto(ctx, executionId, g.id, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(9 * 1024 * 1024)])), /grande demais/);
  const exif = Buffer.from("Exif\0\0GPS-23.55,-46.63");
  const jpegGps = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0x4a, 0x46]), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, Buffer.from([0xff, 0xda, 0, 4, 1, 2, 0xff, 0xd9])]);
  const f1 = await anexarFoto(ctx, executionId, g.id, jpegGps);
  const guardado = await armazenamento().ler(l.tenantId, f1.chave);
  assert.ok(guardado && !guardado.dados.includes(Buffer.from("GPS-23.55")), "o GPS não chegou ao disco");
  assert.equal(guardado!.contentType, "image/jpeg");
  assert.match(f1.chave, new RegExp(`^evidencias/${executionId}/${g.id}/`));
  await assert.rejects(() => anexarFoto(ctx, executionId, g.id, jpegGps), /já foi enviada/);
  await anexarFoto(ctx, executionId, g.id, pngDeTeste("f2"));
  await assert.rejects(() => anexarFoto(ctx, executionId, g.id, pngDeTeste("f3")), /no máximo 2 fotos/);
  // Marina (outra pessoa, outro setor) não anexa nem enxerga; objeto de outra loja não existe nesta.
  await assert.rejects(() => anexarFoto(l.marina.ctx, executionId, g.id, pngDeTeste("m")), AcessoNegado);
  assert.equal(await armazenamento().ler("lj_" + "0".repeat(24), f1.chave), null);
  const url = await armazenamento().urlAssinada(l.tenantId, f1.chave, 60);
  assert.match(url, /exp=\d+&sig=/);
  assert.equal(await l.ctxTitular.db.evidence.count({ where: { snapshotItemId: g.id } }), 2);
});
