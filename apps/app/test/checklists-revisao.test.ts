import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { AcessoNegado } from "../src/lib/contexto";
import { anexarFoto, assumirExecucao, carregarExecucao, enviarExecucao, salvarResposta } from "../src/lib/loja/execucoes";
import { decidirItem, pedirNovaFoto, registrarParecerFoto } from "../src/lib/loja/revisao";
import { abrirAcao, anexarProva, carregarAcao, devolverAcao, enviarCorrecao, iniciarAcao, listarAcoes, reatribuirAcao, verificarAcao } from "../src/lib/loja/acoes";
import { contextoDe, opt } from "./helpers";
import { abrirRotina, lojaDeChecklists, pngDeTeste } from "./helpers-checklists";
import { itemEditavelNovo, type ModeloEditavel } from "../src/lib/checklists/modelo";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

// CHK-024: geladeira (crítica, 9,5 °C contra limite 5), bancada, etiquetas (só foto) e estoque.
const chk024 = (): ModeloEditavel => ({
  nome: "Recebimento do dia",
  setorId: "",
  objetivo: "",
  itens: [
    itemEditavelNovo("NUMERO", { nome: "Temperatura da geladeira", titulo: "Qual a temperatura da geladeira?", exigencia: "CRITICO", unidade: "°C", casas: "1", maximo: "5" }),
    itemEditavelNovo("SIM_NAO", { nome: "Bancadas higienizadas", titulo: "As bancadas estão higienizadas?" }),
    itemEditavelNovo("FOTO", { nome: "Etiquetas legíveis", titulo: "Fotografe as etiquetas", fotoMin: "1", fotoMax: "2", fotoInstrucao: "Foto das etiquetas" }),
    itemEditavelNovo("SIM_NAO", { nome: "Armazenamento organizado", titulo: "O armazenamento está organizado?" }),
  ],
});

async function enviarChk024(l: Awaited<ReturnType<typeof lojaDeChecklists>>) {
  const { executionId } = await abrirRotina(l, { modelo: chk024() });
  const ctx = l.carlos.ctx;
  await assumirExecucao(ctx, executionId);
  const e = (await carregarExecucao(ctx, executionId))!;
  const por = (n: string) => e.itens.find((i) => i.nome.includes(n))!;
  await salvarResposta(ctx, executionId, por("geladeira").id, { numero: "9,5" }, 0);
  await salvarResposta(ctx, executionId, por("Bancadas").id, { booleano: true }, 0);
  await salvarResposta(ctx, executionId, por("Armazenamento").id, { booleano: true }, 0);
  await anexarFoto(ctx, executionId, por("Etiquetas").id, pngDeTeste("etiquetas-desfocadas"));
  const envio = await enviarExecucao(ctx, executionId, "chk024-envio-1");
  return { executionId, envio, e: por, bia: l.bia.ctx };
}

test("A09: CHK-024 mostra 4/4 respondidos, 2/4 aprovados, 50%, 1 inconclusivo, crítico sinalizado, revisão aberta e histórico íntegro", opt, async () => {
  const l = await lojaDeChecklists("A09");
  const { executionId, envio, e: por, bia } = await enviarChk024(l);
  assert.equal(envio.acoesAbertas.length, 1, "a geladeira abriu o plano crítico");
  const v = (await carregarExecucao(bia, executionId))!;
  assert.equal(v.estado, "EM_REVISAO");
  assert.deepEqual(
    [v.resumo.respondidos, v.resumo.obrigatorios, v.resumo.aprovados, v.resumo.aprovacaoBps, v.resumo.inconclusivos, v.resumo.pendenciasCriticas, v.resumo.fechamentoDocumental],
    [4, 4, 2, 5000, 1, 1, false],
  );
  assert.equal(v.itens.find((i) => i.nome.includes("geladeira"))!.avaliacao.veredito, "FAILED");
  assert.equal(v.itens.find((i) => i.nome.includes("Etiquetas"))!.avaliacao.veredito, "INCONCLUSIVE");

  // O revisor devolve a evidência das etiquetas: a primeira fica no histórico, marcada inconclusiva.
  const etiquetas = por("Etiquetas");
  const foto1 = (await carregarExecucao(bia, executionId))!.itens.find((i) => i.id === etiquetas.id)!.fotosAtivas[0];
  await pedirNovaFoto(bia, etiquetas.id, "Mostre as etiquetas de perto, sem reflexo.");
  let depois = (await carregarExecucao(bia, executionId))!;
  assert.equal(depois.estado, "EM_REVISAO", "a revisão continua aberta");
  assert.equal(depois.resumo.inconclusivos, 1);
  assert.equal(depois.resumo.pendenciasCriticas, 1);
  assert.equal(depois.itens.find((i) => i.id === etiquetas.id)!.pedidoAberto?.instrucao, "Mostre as etiquetas de perto, sem reflexo.");

  // Quem fotografou envia a nova foto MESMO depois do envio da rotina; a primeira continua guardada.
  await assert.rejects(() => anexarFoto(l.marina.ctx, executionId, etiquetas.id, pngDeTeste("intrusa")), AcessoNegado);
  await anexarFoto(l.carlos.ctx, executionId, etiquetas.id, pngDeTeste("etiquetas-nitidas"));
  depois = (await carregarExecucao(bia, executionId))!;
  const it = depois.itens.find((i) => i.id === etiquetas.id)!;
  assert.equal(it.fotos.length, 2, "as duas fotos existem");
  assert.equal(it.fotosAtivas.length, 1, "só a nova vale para o veredito");
  assert.equal(it.fotos.find((f) => f.id === foto1.id)!.substituida, true);
  assert.equal(it.fotos.find((f) => f.id === foto1.id)!.parecer, "INCONCLUSIVE", "o parecer original da foto 1 não foi apagado");
  assert.equal(it.pedidoAberto, null);
  assert.equal(depois.estado, "EM_REVISAO");

  // O revisor aprova a foto nova: não há mais inconclusivo, a falha tem plano e a revisão documental encerra.
  await registrarParecerFoto(bia, it.fotosAtivas[0].id, "PASSED");
  const final = (await carregarExecucao(bia, executionId))!;
  assert.equal(final.itens.find((i) => i.id === etiquetas.id)!.avaliacao.veredito, "PASSED");
  assert.deepEqual([final.resumo.aprovados, final.resumo.inconclusivos, final.resumo.pendenciasCriticas, final.resumo.fechamentoDocumental], [3, 0, 1, true]);
  assert.equal(final.estado, "ENCERRADA", "revisão documental encerrada, mas a pendência crítica segue visível");
});

test("revisão: reprovar exige motivo e decidir contra o resultado automático exige justificativa, preservando o original", opt, async () => {
  const l = await lojaDeChecklists("Rev");
  const { executionId, e: por, bia } = await enviarChk024(l);
  const etiq = por("Etiquetas");
  const foto = (await carregarExecucao(bia, executionId))!.itens.find((i) => i.id === etiq.id)!.fotosAtivas[0];
  await assert.rejects(() => registrarParecerFoto(bia, foto.id, "FAILED"), /por que a foto foi reprovada/);
  await assert.rejects(() => registrarParecerFoto(l.marina.ctx, foto.id, "PASSED"), AcessoNegado);
  await assert.rejects(() => registrarParecerFoto(l.carlos.ctx, foto.id, "PASSED"), AcessoNegado, "colaborador sem a permissão de revisão não decide");
  const gel = por("geladeira");
  await assert.rejects(() => decidirItem(bia, gel.id, "PASSED", "ok"), /justificativa/);
  await decidirItem(bia, gel.id, "PASSED", "Termômetro estava descalibrado, medi de novo com outro.");
  const v = (await carregarExecucao(bia, executionId))!.itens.find((i) => i.id === gel.id)!;
  assert.equal(v.avaliacao.veredito, "PASSED");
  assert.equal(v.vereditoAuto.veredito, "FAILED", "o resultado das regras continua calculável");
  assert.equal(v.decisaoHumana?.vereditoOriginal, "FAILED");
  const r = await bia.db.review.findFirstOrThrow({ where: { snapshotItemId: gel.id, tipo: "DECISAO_ITEM" } });
  assert.equal(r.vereditoOriginal, "FAILED");
  assert.equal(r.revisorId, l.bia.identityId);
});

test("A10: abrir o plano duas vezes devolve o mesmo; quem corrigiu não confere; outro revisor devolve e depois verifica prova nova", opt, async () => {
  const l = await lojaDeChecklists("A10");
  const { executionId, e: por, bia } = await enviarChk024(l);
  const carlos = l.carlos.ctx;
  const plano = (await listarAcoes(carlos))[0];
  assert.equal(plano.titulo, "Temperatura da geladeira acima do limite");
  assert.equal(plano.responsavelId, l.carlos.identityId);

  // Abrir (manual) o mesmo item duas vezes não duplica nem troca responsável/prazo.
  const prazo = new Date(Date.now() + 5 * 3_600_000);
  const mesmo = await abrirAcao(l.ctxTitular, { execucaoId: executionId, itemId: por("geladeira").id, responsavelId: l.bia.identityId, prazoEm: prazo, problema: "Outra descrição" });
  assert.equal(mesmo.id, plano.id);
  assert.equal(mesmo.jaExistia, true);
  assert.equal(await l.ctxTitular.db.action.count({ where: { executionId, snapshotItemId: por("geladeira").id } }), 1);
  assert.equal((await carregarAcao(carlos, plano.id))!.responsavelId, l.carlos.identityId);
  const bancada = por("Bancadas").id;
  const [a1, a2] = await Promise.all([
    abrirAcao(l.ctxTitular, { execucaoId: executionId, itemId: bancada, responsavelId: l.carlos.identityId, prazoEm: prazo, problema: "Bancada suja no fechamento" }),
    abrirAcao(l.ctxTitular, { execucaoId: executionId, itemId: bancada, responsavelId: l.carlos.identityId, prazoEm: prazo, problema: "Bancada suja no fechamento" }),
  ]);
  assert.equal(a1.id, a2.id, "duas aberturas simultâneas: um plano só");
  await assert.rejects(() => abrirAcao(carlos, { execucaoId: executionId, itemId: por("Armazenamento").id, responsavelId: l.carlos.identityId, prazoEm: prazo, problema: "Tentando abrir" }), AcessoNegado, "colaborador comum não abre plano");

  // Prova velha não vale: a foto do item (já guardada) não serve, nem com outro identificador.
  await iniciarAcao(carlos, plano.id, 1);
  let atual = (await carregarAcao(carlos, plano.id))!;
  const itemFoto = pngDeTeste("etiquetas-desfocadas");
  await assert.rejects(() => anexarProva(carlos, plano.id, itemFoto), /já foi usada antes/);
  const prova1 = await anexarProva(carlos, plano.id, pngDeTeste("visor-4-0"));
  await assert.rejects(() => enviarCorrecao(carlos, plano.id, { intervencao: "ok", provaId: prova1.id, chave: "k-1-aaaaaaaa", versao: atual.versao }), /Conte o que você fez/);
  const envio = await enviarCorrecao(carlos, plano.id, { intervencao: "Porta mal fechada. Ajustei a borracha.", provaId: prova1.id, chave: "k-1-aaaaaaaa", versao: atual.versao });
  assert.equal(envio.repetido, false);
  assert.equal((await enviarCorrecao(carlos, plano.id, { intervencao: "Porta mal fechada. Ajustei a borracha.", provaId: prova1.id, chave: "k-1-aaaaaaaa", versao: atual.versao })).repetido, true, "reenvio técnico devolve o mesmo resultado");
  atual = (await carregarAcao(carlos, plano.id))!;
  assert.equal(atual.estado, "AGUARDANDO_CONFERENCIA");
  assert.equal(atual.corretorId, l.carlos.identityId);

  // Quem corrigiu não confere, mesmo virando revisor; o responsável atual também não depois de reatribuir.
  await prisma.tenantMembership.updateMany({ where: { tenantId: l.tenantId, identityId: l.carlos.identityId }, data: { revisor: true } });
  const carlosRevisor = await contextoDe(l.carlos.identityId, l.tenantId);
  await assert.rejects(() => verificarAcao(carlosRevisor, plano.id, atual.versao), /Quem fez a correção não pode conferi-la/);
  await assert.rejects(() => verificarAcao(l.marina.ctx, plano.id, atual.versao), AcessoNegado, "outro setor");
  assert.equal(await carregarAcao(l.marina.ctx, plano.id), null, "quem não é do setor nem enxerga o plano");
  assert.equal((await listarAcoes(l.marina.ctx)).length, 0);
  await reatribuirAcao(l.ctxTitular, plano.id, l.bia.identityId, "Carlos sai de férias");
  atual = (await carregarAcao(bia, plano.id))!;
  await assert.rejects(() => verificarAcao(bia, plano.id, atual.versao), /responsável pelo plano não pode conferi-lo/);
  await reatribuirAcao(l.ctxTitular, plano.id, l.carlos.identityId, "Carlos voltou");
  atual = (await carregarAcao(bia, plano.id))!;

  // Versão desatualizada é conflito; outro revisor devolve com motivo e depois verifica a prova nova.
  await assert.rejects(() => devolverAcao(bia, plano.id, "A foto não deixa ler o visor.", atual.versao - 1), /mudou enquanto você olhava/);
  await assert.rejects(() => devolverAcao(bia, plano.id, "ruim", atual.versao), /motivo/);
  await devolverAcao(bia, plano.id, "A foto não deixa ler o visor.", atual.versao);
  atual = (await carregarAcao(carlos, plano.id))!;
  assert.equal(atual.estado, "EM_ANDAMENTO");
  assert.equal(atual.provas.length, 1, "a prova devolvida continua guardada");
  await assert.rejects(() => anexarProva(carlos, plano.id, pngDeTeste("visor-4-0")), /já foi usada antes/);
  const prova2 = await anexarProva(carlos, plano.id, pngDeTeste("visor-4-0-de-frente"));
  await enviarCorrecao(carlos, plano.id, { intervencao: "Nova medição, de frente: 4,0 °C.", provaId: prova2.id, chave: "k-2-bbbbbbbb", versao: atual.versao });
  atual = (await carregarAcao(bia, plano.id))!;
  await verificarAcao(bia, plano.id, atual.versao);
  const fim = (await carregarAcao(bia, plano.id))!;
  assert.equal(fim.estado, "VERIFICADA");
  assert.equal(fim.verificadaPor, l.bia.identityId);
  assert.equal(fim.provas.length, 2);
  assert.deepEqual(fim.historico.map((h) => h.titulo).filter((t) => ["Plano aberto sozinho", "Prova enviada", "Prova devolvida", "Correção verificada"].includes(t)), ["Plano aberto sozinho", "Prova enviada", "Prova devolvida", "Prova enviada", "Correção verificada"]);
  await assert.rejects(() => verificarAcao(bia, plano.id, fim.versao), /não vale para o plano/);

  // A verificação atualiza a pendência crítica e preserva o resultado original.
  const ex = (await carregarExecucao(bia, executionId))!;
  assert.equal(ex.resumo.pendenciasCriticas, 0);
  assert.equal(ex.resumo.criticoNaoAprovado, true);
  assert.equal(ex.itens.find((i) => i.nome.includes("geladeira"))!.avaliacao.veredito, "FAILED", "a nota original da rotina continua acessível");
  assert.equal(ex.resumo.aprovados, 2);
});

test("'Falta outro revisor': com um revisor só e ele tendo corrigido, o plano fica em conferência e a tela avisa", opt, async () => {
  const l = await lojaDeChecklists("Falta");
  const { executionId } = await enviarChk024(l);
  // Só a Bia tem a permissão de revisão (o titular perde a dele) e ela passa a ser a responsável e corretora.
  await prisma.tenantMembership.updateMany({ where: { tenantId: l.tenantId, identityId: l.base.identityId }, data: { revisor: false } });
  const titular = await contextoDe(l.base.identityId, l.tenantId);
  const plano = (await listarAcoes(titular))[0];
  await reatribuirAcao(titular, plano.id, l.bia.identityId, "A Bia cuida disso");
  let a = (await carregarAcao(titular, plano.id))!;
  const prova = await anexarProva(l.bia.ctx, plano.id, pngDeTeste("bia-prova"));
  await enviarCorrecao(l.bia.ctx, plano.id, { intervencao: "Regulei o termostato.", provaId: prova.id, chave: "k-bia-0001", versao: a.versao });
  a = (await carregarAcao(titular, plano.id))!;
  assert.equal(a.estado, "AGUARDANDO_CONFERENCIA");
  assert.equal(a.falhaOutroRevisor, true);
  assert.equal(a.quemConfere, "Falta outro revisor");
  await assert.rejects(() => verificarAcao(l.bia.ctx, plano.id, a.versao), /Quem fez a correção/);
  // Designar outra pessoa resolve: o titular volta a ser revisor e a tela deixa de avisar.
  await prisma.tenantMembership.updateMany({ where: { tenantId: l.tenantId, identityId: l.base.identityId }, data: { revisor: true } });
  const titular2 = await contextoDe(l.base.identityId, l.tenantId);
  assert.equal((await carregarAcao(titular2, plano.id))!.falhaOutroRevisor, false);
  await verificarAcao(titular2, plano.id, a.versao);
  assert.equal((await carregarAcao(titular2, plano.id))!.estado, "VERIFICADA");
  void executionId;
});
