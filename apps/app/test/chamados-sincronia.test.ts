import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { centro, encerrarCentro } from "../src/worker/centro";
import { sincronizarSuporte } from "../src/worker/suporte";
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import { convidar } from "../src/lib/loja/pessoas";
import { criarSetor } from "../src/lib/loja/setores";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { AcessoNegado } from "../src/lib/contexto";
import { ErroDeNegocio } from "../src/lib/loja/erros";
import { prepararAnexos } from "../src/lib/chamados/anexos";
import { codigoDoChamado, validarNovoChamado } from "../src/lib/chamados/regras";
import { abrirChamado, contarNaoLidos, lerAnexo, listarChamados, marcarComoLido, obterChamado, responderChamado, type Autor } from "../src/lib/chamados/servico";
import { contextoDe, opt, provisionarEAceitar } from "./helpers";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

const png = readFileSync(path.join(import.meta.dirname, "..", "scripts", "demo-fotos", "salao.png"));
const novo = (descricao: string, extra: Record<string, string> = {}) => validarNovoChamado({ descricao, pagina: "/agenda?dia=hoje", viewport: "390x844@3x", ...extra });

async function autorDe(identityId: string, tenantId: string, nomeLoja: string, papel: Autor["papel"]): Promise<Autor> {
  const p = await prisma.appIdentity.findUniqueOrThrow({ where: { id: identityId } });
  return { identityId, tenantId, nomeLoja, papel, nome: p.name, email: p.email };
}

// Loja pronta com titular e um colaborador.
async function lojaComGente(rotulo: string) {
  const { loja, identityId } = await provisionarEAceitar(rotulo);
  const ctx = await contextoDe(identityId, loja.tenantId);
  const setor = await criarSetor(ctx, "Cozinha");
  const c = await convidar(ctx, { nome: "Caio Colab", email: `colab-${loja.tenantId.slice(3, 11)}@exemplo.test`, papel: "COLABORADOR", revisor: false, setorIds: [setor.id] });
  const colabId = (await aceitarConvite(c.token!, { senha: "senha-segura-123" })).identityId;
  return {
    loja,
    titular: await autorDe(identityId, loja.tenantId, loja.nomeLoja, "TITULAR"),
    colab: await autorDe(colabId, loja.tenantId, loja.nomeLoja, "COLABORADOR"),
  };
}

const contar = async (sql: string, args: unknown[]) => Number((await centro().query(sql, args)).rows[0].n);

// O que a central faz ao responder (mesma escrita da tela da central): mensagem da equipe + status + bandeira para o app.
async function equipeResponde(ticketId: string, texto: string, status = "RESPONDIDO", quando = new Date()) {
  const id = randomUUID();
  await centro().query(
    `INSERT INTO "SupportMessage" (id, "ticketId", autor, "nomeAutor", texto, "criadoEm") VALUES ($1, $2, 'EQUIPE', 'Equipe Panduno', $3, $4::timestamptz AT TIME ZONE 'UTC')`,
    [id, ticketId, texto, quando.toISOString()],
  );
  await centro().query(
    `UPDATE "SupportTicket" SET status = $2::"StatusChamado", "statusAtualizadoEm" = $3::timestamptz AT TIME ZONE 'UTC', "atualizadoEm" = $3::timestamptz AT TIME ZONE 'UTC', "pendenteParaApp" = true WHERE id = $1`,
    [ticketId, status, quando.toISOString()],
  );
  return id;
}

test("chamado com print: o worker copia para o Center com os mesmos ids; rodar duas vezes não duplica", opt, async () => {
  const { titular } = await lojaComGente("Sup1");
  const t = await abrirChamado(titular, novo("A agenda não carrega", { assunto: "Agenda", tipo: "PROBLEMA" }), prepararAnexos([png, png]), "Mozilla/5.0 (Teste)");
  assert.equal(codigoDoChamado(t.numero).startsWith("SUP-"), true);

  const a = await sincronizarSuporte();
  assert.deepEqual(a.erros, []);
  const b = await sincronizarSuporte();
  assert.deepEqual(b.erros, []);
  assert.equal(b.enviados, 0, "segunda rodada não tem o que levar");

  const c = (await centro().query(`SELECT * FROM "SupportTicket" WHERE id = $1`, [t.id])).rows[0];
  assert.equal(c.numero, t.numero);
  assert.equal(c.tenantId, titular.tenantId);
  assert.equal(c.nomeAutor, titular.nome);
  assert.equal(c.emailAutor, titular.email);
  assert.equal(c.papelAutor, "TITULAR");
  assert.equal(c.nomeLoja, titular.nomeLoja);
  assert.equal(c.pagina, "/agenda?dia=hoje");
  assert.equal(c.userAgent, "Mozilla/5.0 (Teste)");
  assert.equal(c.viewport, "390x844@3x");
  assert.equal(c.status, "ABERTO");
  assert.equal(c.lidoPelaEquipeEm, null, "chamado novo aparece como não lido para a equipe");
  assert.equal(await contar(`SELECT count(*) n FROM "SupportMessage" WHERE "ticketId" = $1`, [t.id]), 1);
  assert.equal(await contar(`SELECT count(*) n FROM "SupportAttachment" a JOIN "SupportMessage" m ON m.id = a."messageId" WHERE m."ticketId" = $1`, [t.id]), 2);
  const bytes = (await centro().query(`SELECT a.bytes FROM "SupportAttachment" a JOIN "SupportMessage" m ON m.id = a."messageId" WHERE m."ticketId" = $1 LIMIT 1`, [t.id])).rows[0].bytes as Buffer;
  const origem = (await prisma.supportAttachment.findFirstOrThrow({ where: { message: { ticketId: t.id } } })).bytes;
  assert.equal(Buffer.compare(bytes, Buffer.from(origem)), 0, "o print chegou byte a byte igual");
  const local = await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } });
  assert.equal(local.pendenteParaCentro, false);
});

test("resposta da equipe volta ao app (uma vez só), vira não lida e some do contador ao abrir", opt, async () => {
  const { titular } = await lojaComGente("Sup2");
  const t = await abrirChamado(titular, novo("Preciso trocar o horário do turno"), [], null);
  await sincronizarSuporte();
  assert.equal(await contarNaoLidos(titular.identityId, titular.tenantId), 0);

  const idMsg = await equipeResponde(t.id, "Já ajustamos aqui, confira por favor.");
  const r1 = await sincronizarSuporte();
  const r2 = await sincronizarSuporte();
  assert.deepEqual([r1.erros, r2.erros], [[], []]);
  assert.equal(r1.recebidas, 1);
  assert.equal(r2.recebidas, 0, "segunda rodada não traz de novo");

  const vista = await obterChamado(titular, t.id);
  assert.equal(vista?.status, "RESPONDIDO");
  assert.deepEqual(vista?.mensagens.map((m) => m.autor), ["CLIENTE", "EQUIPE"]);
  assert.equal(vista?.mensagens[1].id, idMsg, "a mensagem manteve o id que nasceu na central");
  assert.equal(vista?.naoLido, true);
  assert.equal(await contarNaoLidos(titular.identityId, titular.tenantId), 1);
  assert.equal((await listarChamados(titular)).find((x) => x.id === t.id)?.naoLido, true);

  await marcarComoLido(titular, t.id);
  assert.equal(await contarNaoLidos(titular.identityId, titular.tenantId), 0);
  assert.equal((await obterChamado(titular, t.id))?.naoLido, false);
  assert.equal(await contar(`SELECT count(*) n FROM "SupportTicket" WHERE id = $1 AND "pendenteParaApp"`, [t.id]), 0);
});

test("o cliente responde de volta: reabre o chamado, a equipe volta a ver como não lido e nada duplica", opt, async () => {
  const { titular } = await lojaComGente("Sup3");
  const t = await abrirChamado(titular, novo("Dúvida sobre o plano", { tipo: "DUVIDA" }), [], null);
  await sincronizarSuporte();
  await equipeResponde(t.id, "Pode me dizer qual plano?");
  await sincronizarSuporte();
  await centro().query(`UPDATE "SupportTicket" SET "lidoPelaEquipeEm" = now() WHERE id = $1`, [t.id]);

  await responderChamado(titular, t.id, "O anual.", prepararAnexos([png]));
  assert.equal((await obterChamado(titular, t.id))?.status, "ABERTO", "responder reabre");
  await sincronizarSuporte();
  await sincronizarSuporte();

  const c = (await centro().query(`SELECT status, "lidoPelaEquipeEm" FROM "SupportTicket" WHERE id = $1`, [t.id])).rows[0];
  assert.equal(c.status, "ABERTO");
  assert.equal(c.lidoPelaEquipeEm, null);
  assert.equal(await contar(`SELECT count(*) n FROM "SupportMessage" WHERE "ticketId" = $1`, [t.id]), 3);
  assert.equal(await contar(`SELECT count(*) n FROM "SupportAttachment" a JOIN "SupportMessage" m ON m.id = a."messageId" WHERE m."ticketId" = $1`, [t.id]), 1);
  assert.equal(await prisma.supportMessage.count({ where: { ticketId: t.id } }), 3);
});

test("status: quem mudou por último vence, nos dois sentidos", opt, async () => {
  const { titular } = await lojaComGente("Sup4");
  const t = await abrirChamado(titular, novo("Teste de conflito"), [], null);
  await sincronizarSuporte();
  const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // A equipe responde e o app recebe (RESPONDIDO). Depois a equipe marca "Resolvido" e, antes de o worker passar, o cliente
  // responde: a resposta do cliente é mais nova, então o chamado reabre nas duas pontas.
  await dorme(20);
  await equipeResponde(t.id, "Veja se resolveu.");
  await sincronizarSuporte();
  assert.equal((await obterChamado(titular, t.id))?.status, "RESPONDIDO");
  await dorme(20);
  await equipeResponde(t.id, "Marcando como resolvido.", "RESOLVIDO");
  await dorme(20);
  await responderChamado(titular, t.id, "Na verdade ainda não resolveu.", []);
  await sincronizarSuporte();
  await sincronizarSuporte();
  assert.equal((await centro().query(`SELECT status FROM "SupportTicket" WHERE id = $1`, [t.id])).rows[0].status, "ABERTO", "no Center");
  assert.equal((await obterChamado(titular, t.id))?.status, "ABERTO", "no app");

  // A equipe assume (mais novo): chega ao app, e responder depois não tira de "Em andamento".
  await equipeResponde(t.id, "Estamos olhando.", "EM_ANDAMENTO", new Date(Date.now() + 5_000));
  await sincronizarSuporte();
  assert.equal((await obterChamado(titular, t.id))?.status, "EM_ANDAMENTO");
  await responderChamado(titular, t.id, "Obrigado.", []);
  await sincronizarSuporte();
  assert.equal((await centro().query(`SELECT status FROM "SupportTicket" WHERE id = $1`, [t.id])).rows[0].status, "EM_ANDAMENTO");
  assert.equal(await prisma.supportMessage.count({ where: { ticketId: t.id } }), 6);
  assert.equal(await contar(`SELECT count(*) n FROM "SupportMessage" WHERE "ticketId" = $1`, [t.id]), 6);
});

test("permissões: colaborador só vê o que abriu; titular vê tudo da loja; outra loja não vê nada", opt, async () => {
  const A = await lojaComGente("SupA");
  const B = await lojaComGente("SupB");
  const doColab = await abrirChamado(A.colab, novo("Chamado do colaborador"), prepararAnexos([png]), null);
  const doTitular = await abrirChamado(A.titular, novo("Chamado do titular"), prepararAnexos([png]), null);
  const deB = await abrirChamado(B.titular, novo("Chamado da loja B"), [], null);

  assert.deepEqual((await listarChamados(A.colab)).map((x) => x.id), [doColab.id]);
  assert.deepEqual((await listarChamados(A.titular)).map((x) => x.id).sort(), [doColab.id, doTitular.id].sort());
  assert.deepEqual((await listarChamados(B.titular)).map((x) => x.id), [deB.id]);

  assert.equal(await obterChamado(A.colab, doTitular.id), null, "colaborador não abre chamado de outro");
  assert.notEqual(await obterChamado(A.titular, doColab.id), null);
  assert.equal(await obterChamado(B.titular, doColab.id), null, "loja B não vê chamado da loja A");
  assert.equal(await obterChamado(A.titular, deB.id), null, "nem o titular da A vê o da B");

  const anexoDoColab = (await prisma.supportAttachment.findFirstOrThrow({ where: { message: { ticketId: doColab.id } } })).id;
  const anexoDoTitular = (await prisma.supportAttachment.findFirstOrThrow({ where: { message: { ticketId: doTitular.id } } })).id;
  assert.notEqual(await lerAnexo(A.colab, anexoDoColab), null);
  assert.equal(await lerAnexo(A.colab, anexoDoTitular), null, "print de outro também não");
  assert.equal(await lerAnexo(B.titular, anexoDoColab), null, "print de outra loja não");
  assert.notEqual(await lerAnexo(A.titular, anexoDoColab), null);

  await assert.rejects(() => responderChamado(A.colab, doTitular.id, "me intrometendo", []), AcessoNegado);
  await assert.rejects(() => responderChamado(A.titular, doColab.id, "falando pelo colaborador", []), ErroDeNegocio, "titular acompanha, não responde pelo outro");
  await assert.rejects(() => responderChamado(B.titular, doColab.id, "outra loja", []), AcessoNegado);
  // Quem não abriu também não zera o "não lido" de quem abriu.
  await marcarComoLido(A.titular, doColab.id);
  assert.equal((await prisma.supportTicket.findUniqueOrThrow({ where: { id: doColab.id } })).lidoPeloClienteEm !== null, true, "o autor já tinha lido ao abrir");
});

test("limite: no máximo 5 chamados por hora por pessoa (a mesma pessoa em outra loja não conta para a colega)", opt, async () => {
  const { titular, colab } = await lojaComGente("SupLim");
  for (let i = 0; i < 5; i++) await abrirChamado(colab, novo(`Chamado ${i}`), [], null);
  await assert.rejects(() => abrirChamado(colab, novo("Chamado 6"), [], null), ErroDeNegocio);
  await abrirChamado(titular, novo("O titular não foi afetado"), [], null);
  await sincronizarSuporte();
});
