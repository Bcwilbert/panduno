// Integração do ticket 08: o resultado só existe depois da confirmação do retrato (B9) e consultar ou reabrir não cria
// nada na loja (C4). Uso: npm run test:integracao
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/db";
import { encerrarCentro } from "../src/worker/centro";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { aceitarConvite } from "../src/lib/convites";
import { filaDoSimulado } from "../src/lib/ia/adaptadores";
import { registrarCiencia } from "../src/lib/onboarding/conversa";
import { confirmarRetrato } from "../src/lib/onboarding/retrato-servico";
import { obterResultado, temResultado } from "../src/lib/onboarding/resultado";
import { cifrarChaveIa } from "../../admin/src/lib/ia/cripto";
import { contextoDe, criarLojaNoCenter, opt as optBanco, provisionar, temBanco, tokenDoConviteDaOutbox } from "./helpers";

const opt = { ...optBanco, concurrency: false };
let projecaoAnterior: Awaited<ReturnType<typeof prisma.iaConfigProjecao.findUnique>> = null;

before(async () => {
  if (!temBanco) return;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.IA_FORNECEDOR_SIMULADO = "ligado";
  projecaoAnterior = await prisma.iaConfigProjecao.findUnique({ where: { id: "principal" } });
  const dados = { ligada: true, fornecedor: "anthropic", modelo: "claude-haiku-5-5", chaveCifrada: cifrarChaveIa("chave-de-teste-" + "w".repeat(20), "anthropic"), tetoLevantamentoCentavos: 100, tetoMensalCentavos: 100_000, versaoCenter: new Date(), verificadoEm: new Date() };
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

test("B9 e C4: sem confirmação não há resultado; depois, consultar e reabrir duas vezes não muda nada na loja", opt, async () => {
  const l = await criarLojaNoCenter("Resultado", "TRIALING", { modelo: true });
  assert.ok((await provisionar(l)).ok);
  const { identityId } = await aceitarConvite(await tokenDoConviteDaOutbox(l.tenantId, l.email), { senha: "senha-de-teste-123" });
  await prisma.tenantProjection.update({ where: { tenantId: l.tenantId }, data: { iaHabilitada: true, iaHabilitadaDesde: new Date() } });
  const ctx = await contextoDe(identityId, l.tenantId);
  await registrarCiencia(ctx);
  const fatos: [string, string][] = [
    ["tipo_operacao", "uma doceria"], ["tem_caixa", "sim"], ["dias_funcionamento", "terça a sábado"], ["horario_atendimento", "das 17h às 23h"],
    ["chegada_equipe", "às 16h"], ["primeira_atividade", "a produção"], ["funcao_caixa", "gerente"], ["praca_caixa", "Caixa"],
    ["horario_abertura_caixa", "às 17h45"], ["pico", "das 19h às 21h"],
  ];
  for (const [item, valor] of fatos) await ctx.db.onboardingFato.create({ data: { item, valor, situacao: "CONFIRMADO", mensagemId: "m1", trecho: valor } });

  assert.equal(await obterResultado(ctx), null, "antes da confirmação explícita, nada de pontos nem sugestão");
  assert.equal(await temResultado(ctx), false);

  filaDoSimulado.push({ tipo: "invalida" });
  await confirmarRetrato(ctx);

  const contar = async () => ({
    modelos: await ctx.db.checklistTemplate.count(),
    versoes: await ctx.db.templateVersion.count(),
    setores: await ctx.db.sector.count(),
    pessoasNosSetores: await ctx.db.sectorMember.count(),
    agendas: await ctx.db.schedule.count(),
    tarefas: await ctx.db.execution.count(),
    vinculos: await prisma.tenantMembership.count({ where: { tenantId: l.tenantId } }),
    convites: await prisma.tenantInvite.count({ where: { tenantId: l.tenantId } }),
  });
  const antes = await contar();
  const r1 = await obterResultado(ctx);
  const r2 = await obterResultado(ctx);
  assert.ok(r1 && r2);
  assert.equal(r1.sugestao.tipo, "completa");
  assert.deepEqual(r1, r2, "reabrir mostra o mesmo resultado");
  assert.deepEqual(await contar(), antes, "nenhum modelo, rascunho, setor, pessoa, agenda nem tarefa criados");
  assert.equal(await temResultado(ctx), true);
});
