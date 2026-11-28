// Demonstração (lado do produto). Roda DENTRO do container do app, depois que o worker abriu as duas lojas.
// Entrega 1: titulares aceitam o convite, criam setores e convidam colaborador.
// Entrega 2: a Cantina da Praça (loja A) ganha o turno do dia (Carlos, Marina, Ana), sete dias de histórico e um plano
// de ação; a loja B recebe o cenário CHK-024. Fotos são desenhos sintéticos nossos (nada de foto real).
// A senha das contas de demonstração vem de DEMO_SENHA (gerada em infra/dev/.env) e só vale no ambiente local.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import type { ContextoLoja } from "../src/lib/contexto";
import { criarSetor } from "../src/lib/loja/setores";
import { criarEquipamento } from "../src/lib/loja/equipamentos";
import { criarModelo, publicarModelo } from "../src/lib/loja/modelos";
import { criarAgenda } from "../src/lib/loja/agenda";
import { materializarLoja } from "../src/lib/loja/materializar";
import { anexarFoto, assumirExecucao, carregarExecucao, enviarExecucao, salvarResposta } from "../src/lib/loja/execucoes";
import { registrarParecerFoto } from "../src/lib/loja/revisao";
import { abrirAcao, anexarProva, enviarCorrecao, listarAcoes, verificarAcao } from "../src/lib/loja/acoes";
import { itemEditavelNovo, type ModeloEditavel } from "../src/lib/checklists/modelo";
import { ctxDe, garantirModelo, garantirPessoa as garantirPessoaComum, sn } from "./comum/cenario";
import { dataNoFuso, horaLocal, somarDias, diaDaSemana } from "../src/lib/checklists/tempo";

const senha = process.env.DEMO_SENHA;
if (!senha || senha.length < 8) throw new Error("Defina DEMO_SENHA (8+ caracteres). O infra/dev/demo.sh faz isso.");
process.env.MEDIA_ROOT ??= "/data/media";
const FUSO = "America/Sao_Paulo";

type Cantina = { email: string; nome: string; loja: string; carlos: string; marina: string };
const PADRAO: Cantina = { email: "ana@demo-panduno.test", nome: "Ana Souza", loja: "Cantina da Praça", carlos: "carlos@demo-panduno.test", marina: "marina@demo-panduno.test" };
// Ambiente que já rodou ensaios na loja A pode ganhar uma segunda Cantina limpa (DEMO_CANTINA_EXTRA, JSON com o mesmo formato).
const EXTRA: Cantina | null = process.env.DEMO_CANTINA_EXTRA ? (JSON.parse(process.env.DEMO_CANTINA_EXTRA) as Cantina) : null;
const TITULARES: { rotulo: string; email: string; nome: string; loja: string; cantina?: Cantina }[] = [
  { rotulo: "A", ...(EXTRA ? { email: PADRAO.email, nome: PADRAO.nome, loja: "Cantina da Praça (ensaio)" } : PADRAO), cantina: PADRAO },
  { rotulo: "B", email: "beto@demo-panduno.test", nome: "Beto Nunes", loja: "Sabor da Vila" },
  ...(EXTRA ? [{ rotulo: "C", email: EXTRA.email, nome: EXTRA.nome, loja: EXTRA.loja, cantina: EXTRA }] : []),
];

const foto = (nome: string, variante = ""): Buffer => {
  const png = readFileSync(path.join(process.cwd(), "scripts", "demo-fotos", `${nome}.png`));
  if (!variante) return png;
  // Chunk privado antes do IEND: muda o hash (cada dia tem a sua foto) sem mexer na imagem.
  const dados = Buffer.from(variante);
  const tipo = Buffer.from("pANd", "latin1");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipo, dados])));
  return Buffer.concat([png.subarray(0, png.length - 12), len, tipo, dados, crc, png.subarray(png.length - 12)]);
};

const garantirPessoa = (titular: ContextoLoja, p: { nome: string; email: string; setorIds: string[]; revisor?: boolean }) => garantirPessoaComum(titular, p, senha);

const arred5 = (d: Date) => new Date(Math.floor(d.getTime() / 300_000) * 300_000);
const hhmm = (d: Date) => horaLocal(d, FUSO);

async function agendar(ctx: ContextoLoja, templateId: string, o: { inicio: string; prazo: string; responsavelId?: string; pontual?: string; criadaHa?: number }) {
  const a = await criarAgenda(ctx, { templateId, recorrencia: o.pontual ? "PONTUAL" : "DIARIA", diasSemana: [], dataPontual: o.pontual ?? "", inicioHora: o.inicio, prazoHora: o.prazo, responsavelId: o.responsavelId ?? "", inicioVigencia: dataNoFuso(new Date(Date.now() - 9 * 86_400_000), FUSO), fimVigencia: "" });
  if (o.criadaHa !== undefined) await ctx.db.schedule.update({ where: { id: a.id }, data: { createdAt: new Date(Date.now() - o.criadaHa * 86_400_000) } });
  return a;
}

// Responde tudo como quem tem a rotina e envia. `falha` troca a resposta de itens pelo nome.
async function executarCompleta(ctx: ContextoLoja, executionId: string, opcoes: { valores?: Record<string, string>; foto?: (nome: string, i: number) => Buffer } = {}) {
  await assumirExecucao(ctx, executionId);
  const e = (await carregarExecucao(ctx, executionId))!;
  for (const i of e.itens.filter((x) => x.aplicavel)) {
    const v = opcoes.valores?.[i.equipamentoNome ?? i.nome];
    if (i.tipo === "SIM_NAO") await salvarResposta(ctx, executionId, i.id, { booleano: v ? v === "sim" : true }, 0);
    else if (i.tipo === "NUMERO") await salvarResposta(ctx, executionId, i.id, { numero: v ?? (i.maximo && Number(i.maximo) < 0 ? "-19" : "3,5") }, 0);
    else if (i.tipo === "CONTAGEM") await salvarResposta(ctx, executionId, i.id, { inteiro: v ?? "6" }, 0);
    else if (i.tipo === "ESCOLHA") await salvarResposta(ctx, executionId, i.id, { escolha: v ?? i.opcoesAceitas[0] }, 0);
    else if (i.tipo === "TEXTO" && v) await salvarResposta(ctx, executionId, i.id, { texto: v }, 0);
    if (i.fotoMin > 0 || i.tipo === "FOTO") await anexarFoto(ctx, executionId, i.id, opcoes.foto ? opcoes.foto(i.nome, i.ordem) : foto("salao"), true);
  }
  return enviarExecucao(ctx, executionId, `demo-${executionId}`.slice(0, 60));
}

async function montarCantina(ana: ContextoLoja, ids: { carlos: string; marina: string }, c: Cantina) {
  const db = ana.db;
  const agora = new Date();
  const cozinha = await db.sector.findFirstOrThrow({ where: { nome: "Cozinha" } });
  const salao = await db.sector.findFirstOrThrow({ where: { nome: "Salão" } });
  const caixa = (await db.sector.findFirst({ where: { nome: "Caixa" } })) ?? (await criarSetor(ana, "Caixa"));
  await db.sectorMember.createMany({ data: [{ sectorId: salao.id, identityId: ids.marina }, { sectorId: caixa.id, identityId: ids.marina }], skipDuplicates: true });
  await db.equipment.updateMany({ where: { nome: "Freezer 1" }, data: { nome: "Freezer horizontal" } });
  if (!(await db.equipment.findFirst({ where: { nome: "Freezer horizontal" } }))) await criarEquipamento(ana, { nome: "Freezer horizontal", categoria: "Freezer", sectorId: cozinha.id });
  if (await db.tenantSetting.findUnique({ where: { key: "demo_etapa2" } })) {
    console.log("Cantina da Praça já tem o turno montado: nada a refazer.");
    return;
  }
  await db.tenantSetting.upsert({ where: { key: "demo_etapa2" }, create: { key: "demo_etapa2", value: "1" }, update: { value: "1" } });
  const t: Record<string, { id: string }> = {};
  for (const [nome, setor] of [["Abertura da cozinha", cozinha], ["Limpeza da chapa e da fritadeira", cozinha], ["Fechamento da cozinha", cozinha], ["Abertura do salão", salao], ["Fechamento do salão", salao]] as const) t[nome] = await garantirModelo(ana, nome, setor.id);

  // Histórico: Abertura da cozinha e do salão nos 6 dias anteriores (as duas agendas "nasceram" há 8 dias).
  const aCoz = await agendar(ana, t["Abertura da cozinha"].id, { inicio: hhmm(arred5(new Date(agora.getTime() - 5 * 60_000))), prazo: hhmm(arred5(new Date(agora.getTime() + 25 * 60_000))), responsavelId: ids.carlos, criadaHa: 8 });
  const aSal = await agendar(ana, t["Abertura do salão"].id, { inicio: hhmm(arred5(new Date(agora.getTime() - 20 * 60_000))), prazo: hhmm(arred5(new Date(agora.getTime() + 45 * 60_000))), responsavelId: ids.marina, criadaHa: 8 });
  const carlos = await ctxDe(c.carlos, ana.tenantId);
  const marina = await ctxDe(c.marina, ana.tenantId);
  for (let k = 6; k >= 1; k--) {
    const quando = new Date(agora.getTime() - k * 86_400_000 + 10 * 60_000);
    await materializarLoja(db, quando);
    const abertas = await db.execution.findMany({ where: { estado: "ABERTA", prazoEm: { lt: new Date(agora.getTime() - (k - 1) * 86_400_000 - 3_600_000) } }, orderBy: { previstoEm: "asc" } });
    for (const e of abertas) {
      const cozinhaDia = e.scheduleId === aCoz.id;
      const falha = cozinhaDia && k === 3;
      await executarCompleta(cozinhaDia ? carlos : marina, e.id, { valores: falha ? { "Geladeira 1": "7,5" } : {}, foto: (nome) => foto(nome.includes("Freezer") ? "freezer-18-5" : "visor-4-0", `${e.id}${nome}`) });
      // Dois envios fora do prazo, para o indicador "No prazo" ter uma história.
      const atraso = k === 5 || (k === 2 && !cozinhaDia);
      await db.execution.update({ where: { id: e.id }, data: { enviadoEm: new Date(e.prazoEm.getTime() + (atraso ? 12 : -6) * 60_000), assumidaEm: new Date(e.previstoEm.getTime() + 60_000), atrasadaEm: atraso ? e.prazoEm : null } });
      const v = (await carregarExecucao(ana, e.id))!;
      for (const i of v.itens) for (const f of i.fotosAtivas) await registrarParecerFoto(ana, f.id, "PASSED");
    }
  }
  const velha = (await listarAcoes(ana)).find((a) => a.estado === "AGUARDANDO_CONFERENCIA" || a.estado === "ABERTA");
  if (velha) {
    const pr = await anexarProva(carlos, velha.id, foto("visor-4-0", "prova-historica"), true);
    await enviarCorrecao(carlos, velha.id, { intervencao: "Regulei o termostato e conferi a porta.", provaId: pr.id, chave: "demo-historico-1", versao: velha.versao });
    const v2 = (await listarAcoes(ana)).find((a) => a.id === velha.id)!;
    await verificarAcao(ana, velha.id, v2.versao);
  }

  // Fechamento do salão de ontem, enviado com atraso, e o plano do expositor aberto pela Ana.
  const ontem = somarDias(dataNoFuso(agora, FUSO), -1);
  const aFech = await agendar(ana, t["Fechamento do salão"].id, { inicio: "22:00", prazo: "23:00", responsavelId: ids.marina, pontual: ontem, criadaHa: 3 });
  await materializarLoja(db, new Date(agora.getTime() - 86_400_000 + 3_600_000 * 0));
  const fech = await db.execution.findFirst({ where: { scheduleId: aFech.id } });
  if (fech && fech.estado === "PREVISTA") {
    await materializarLoja(db, new Date(fech.previstoEm.getTime() + 10 * 60_000));
  }
  const fechAberta = await db.execution.findFirstOrThrow({ where: { scheduleId: aFech.id } });
  await executarCompleta(marina, fechAberta.id, { valores: { "Porta do expositor fecha": "nao" }, foto: () => foto("salao", "fechamento-ontem") });
  await db.execution.update({ where: { id: fechAberta.id }, data: { enviadoEm: new Date(fechAberta.prazoEm.getTime() + 20 * 60_000), atrasadaEm: fechAberta.prazoEm } });
  const exF = (await carregarExecucao(ana, fechAberta.id))!;
  const exp = exF.itens.find((i) => i.nome.includes("expositor"))!;
  const segunda = (() => { let d = dataNoFuso(agora, FUSO); do d = somarDias(d, 1); while (diaDaSemana(d) !== 1); return d; })();
  const plano = await abrirAcao(ana, { execucaoId: fechAberta.id, itemId: exp.id, responsavelId: ids.marina, prazoEm: new Date(`${segunda}T18:00:00-03:00`), problema: "Porta do expositor de bebidas não fecha" });
  await db.action.update({ where: { id: plano.id }, data: { titulo: "Porta do expositor de bebidas não fecha", createdAt: new Date(agora.getTime() - 20 * 3_600_000) } });
  await db.actionEvent.updateMany({ where: { actionId: plano.id }, data: { em: new Date(agora.getTime() - 20 * 3_600_000) } });

  // Hoje: as demais rotinas do dia (a Abertura da cozinha fica pendente para o Carlos fazer, ao vivo).
  await agendar(ana, t["Limpeza da chapa e da fritadeira"].id, { inicio: hhmm(arred5(new Date(agora.getTime() + 90 * 60_000))), prazo: hhmm(arred5(new Date(agora.getTime() + 150 * 60_000))), responsavelId: ids.carlos });
  await agendar(ana, t["Fechamento da cozinha"].id, { inicio: "22:00", prazo: "01:00", responsavelId: ids.carlos });
  await materializarLoja(db, new Date());
  // Marina já começou a abertura do salão: 3 de 8 itens.
  const salaoHoje = await db.execution.findFirst({ where: { scheduleId: aSal.id, estado: "ABERTA" } });
  if (salaoHoje) {
    await assumirExecucao(marina, salaoHoje.id);
    const v = (await carregarExecucao(marina, salaoHoje.id))!;
    for (const i of v.itens.slice(0, 3)) await salvarResposta(marina, salaoHoje.id, i.id, i.tipo === "CONTAGEM" ? { inteiro: "8" } : { booleano: true }, 0);
  }
  console.log("Cantina da Praça: turno do dia, histórico de 6 dias e plano do expositor prontos.");
}

// A rotina atrasada do Caixa: a agenda "nasceu" há 3 horas, então só a de hoje existe (e já passou do prazo).
async function garantirTroco(ana: ContextoLoja, marina: string) {
  const db = ana.db;
  if (await db.checklistTemplate.findFirst({ where: { nome: "Conferência do troco", estado: "ATIVO" } })) return;
  const caixa = await db.sector.findFirstOrThrow({ where: { nome: "Caixa" } });
  const t = await garantirModelo(ana, "Conferência do troco", caixa.id);
  const agora = new Date();
  await agendar(ana, t.id, { inicio: hhmm(arred5(new Date(agora.getTime() - 70 * 60_000))), prazo: hhmm(arred5(new Date(agora.getTime() - 20 * 60_000))), responsavelId: marina, criadaHa: 0.125 });
  await materializarLoja(db, new Date());
}

// CHK-024 na loja B: geladeira em falha crítica, bancada e estoque aprovados, foto das etiquetas inconclusiva.
async function montarChk024(beto: ContextoLoja, ids: { ana: string; bia: string }) {
  const db = beto.db;
  const cozinha = await db.sector.findFirstOrThrow({ where: { nome: "Cozinha" } });
  if (await db.checklistTemplate.findFirst({ where: { nome: "Recebimento do dia" } })) return console.log("Loja B já tem o CHK-024.");
  const modelo: ModeloEditavel = {
    nome: "Recebimento do dia",
    setorId: cozinha.id,
    objetivo: "Cenário CHK-024.",
    itens: [
      itemEditavelNovo("NUMERO", { nome: "Temperatura da geladeira", titulo: "Qual a temperatura da geladeira?", exigencia: "CRITICO", unidade: "°C", casas: "1", maximo: "5", fotoMin: "0" }),
      sn("Bancadas higienizadas", "As bancadas estão higienizadas?"),
      itemEditavelNovo("FOTO", { nome: "Etiquetas legíveis", titulo: "Fotografe as etiquetas", fotoMin: "1", fotoMax: "2", fotoInstrucao: "Foto das etiquetas" }),
      sn("Armazenamento organizado", "O armazenamento está organizado?"),
    ],
  };
  const t = await criarModelo(beto, { nome: modelo.nome, setorId: cozinha.id });
  await publicarModelo(beto, t.id, modelo);
  const agora = new Date();
  const a = await agendar(beto, t.id, { inicio: hhmm(arred5(new Date(agora.getTime() - 90 * 60_000))), prazo: hhmm(arred5(new Date(agora.getTime() - 30 * 60_000))), responsavelId: ids.ana, pontual: dataNoFuso(agora, FUSO), criadaHa: 1 });
  await db.tenantSetting.upsert({ where: { key: "seq_execucao" }, create: { key: "seq_execucao", value: "23" }, update: { value: "23" } });
  await materializarLoja(db, new Date());
  const e = await db.execution.findFirstOrThrow({ where: { scheduleId: a.id, estado: "ABERTA" } });
  const ana = await ctxDe("ana.pires@demo-panduno.test", beto.tenantId);
  await assumirExecucao(ana, e.id);
  const v = (await carregarExecucao(ana, e.id))!;
  const por = (n: string) => v.itens.find((i) => i.nome.includes(n))!;
  await salvarResposta(ana, e.id, por("geladeira").id, { numero: "9,5" }, 0);
  await salvarResposta(ana, e.id, por("Bancadas").id, { booleano: true }, 0);
  await salvarResposta(ana, e.id, por("Armazenamento").id, { booleano: true }, 0);
  await anexarFoto(ana, e.id, por("Etiquetas").id, foto("etiquetas-desfocadas"), true);
  await enviarExecucao(ana, e.id, "demo-chk024");
  console.log(`Loja B: ${(await db.execution.findUniqueOrThrow({ where: { id: e.id } })).codigo} carregado (4/4 respondidos, 2/4 aprovados, 50%, 1 inconclusivo, 1 pendência crítica).`);
}

async function main() {
  const lojas: unknown[] = [];
  for (const t of TITULARES) {
    const conv = await prisma.tenantInvite.findFirst({ where: { email: t.email, papel: "TITULAR" }, orderBy: { createdAt: "desc" } });
    if (!conv) throw new Error(`Convite do titular ${t.rotulo} não encontrado: o worker já abriu a loja?`);
    let identityId: string;
    if (!conv.usadoEm) {
      const msg = await prisma.emailOutbox.findFirstOrThrow({ where: { tenantId: conv.tenantId, para: t.email, status: "PENDENTE" }, orderBy: { createdAt: "desc" } });
      const link = (JSON.parse(msg.corpo) as { link: string }).link;
      identityId = (await aceitarConvite(link.split("/convite/")[1], { senha })).identityId;
      console.log(`Titular ${t.rotulo} aceitou o convite (${t.email}).`);
    } else {
      identityId = (await prisma.appIdentity.findUniqueOrThrow({ where: { email: t.email } })).id;
    }
    await prisma.appIdentity.update({ where: { id: identityId }, data: { name: t.nome } });
    await prisma.tenantMembership.updateMany({ where: { tenantId: conv.tenantId, identityId }, data: { revisor: true } });
    await prisma.tenantProjection.update({ where: { tenantId: conv.tenantId }, data: { nomeLoja: t.loja } });
    const ctx = await ctxDe(t.email, conv.tenantId);
    const cozinha = (await ctx.db.sector.findUnique({ where: { nome: "Cozinha" } })) ?? (await criarSetor(ctx, "Cozinha"));
    if (!(await ctx.db.sector.findUnique({ where: { nome: "Salão" } }))) await criarSetor(ctx, "Salão");
    if ((await ctx.db.equipment.count()) === 0) {
      await criarEquipamento(ctx, { nome: "Geladeira 1", categoria: "Geladeira", sectorId: cozinha.id });
      await criarEquipamento(ctx, { nome: "Freezer horizontal", categoria: "Freezer", sectorId: cozinha.id });
    }
    if (t.cantina) {
      const carlos = await garantirPessoa(ctx, { nome: "Carlos Lima", email: t.cantina.carlos, setorIds: [cozinha.id] });
      const salao = await ctx.db.sector.findUniqueOrThrow({ where: { nome: "Salão" } });
      const marina = await garantirPessoa(ctx, { nome: "Marina Reis", email: t.cantina.marina, setorIds: [salao.id] });
      await montarCantina(await ctxDe(t.email, conv.tenantId), { carlos, marina }, t.cantina);
      await garantirTroco(await ctxDe(t.email, conv.tenantId), marina);
    } else {
      await garantirPessoa(ctx, { nome: "Bia Santos", email: "bia@demo-panduno.test", setorIds: [cozinha.id], revisor: true });
      const bia = (await prisma.appIdentity.findUniqueOrThrow({ where: { email: "bia@demo-panduno.test" } })).id;
      const ana = await garantirPessoa(ctx, { nome: "Ana Pires", email: "ana.pires@demo-panduno.test", setorIds: [cozinha.id] });
      await montarChk024(await ctxDe(t.email, conv.tenantId), { ana, bia });
    }
    lojas.push({ rotulo: t.rotulo, tenantId: conv.tenantId, nomeLoja: t.loja, titular: t.email });
  }
  writeFileSync("/tmp/demo-estado.json", JSON.stringify({ lojas }, null, 2));
  console.log(JSON.stringify({ lojas }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
