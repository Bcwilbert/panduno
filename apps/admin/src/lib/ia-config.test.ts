// Integração da configuração de IA com o banco do Center: exige DATABASE_URL de um Postgres com as migrações
// aplicadas. Sem a variável, os testes são pulados. Uso: DATABASE_URL=... npm test
// Os testes apagam a linha única de AiConfig: só rodam com IA_TESTE_BANCO=sim, para nunca tocar um banco de verdade.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { EntradaConfig } from "./ia/regras";
import type { Requisicao } from "./ia/teste-conexao";

const temBanco = !!process.env.DATABASE_URL && process.env.IA_TESTE_BANCO === "sim";
const opt = { skip: temBanco ? false : "sem DATABASE_URL de teste (exige IA_TESTE_BANCO=sim)", concurrency: false };
const CANARIO_A = "CANARIO-anthropic-" + randomBytes(12).toString("hex");
const CANARIO_B = "CANARIO-openai-" + randomBytes(12).toString("hex");
const dono = { id: "u-dono-teste", name: "Ana Dona", role: "OWNER" as const };

async function carregar() {
  const { prisma } = await import("@/lib/db");
  const ia = await import("./ia/config");
  return { prisma, ...ia };
}

let lojaModelo = "";
let lojaCliente = "";

before(async () => {
  if (!temBanco) return;
  process.env.IA_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
  const { prisma } = await carregar();
  const sufixo = randomBytes(5).toString("hex");
  const modelo = await prisma.client.create({ data: { nome: `Loja Modelo ${sufixo}`, contato: "Equipe", whatsapp: "11999990000", email: `modelo-${sufixo}@exemplo.test`, modelo: true } });
  const cliente = await prisma.client.create({ data: { nome: `Cliente ${sufixo}`, contato: "Fulano", whatsapp: "11999990001", email: `cliente-${sufixo}@exemplo.test` } });
  lojaModelo = `lj_${randomBytes(12).toString("hex")}`;
  lojaCliente = `lj_${randomBytes(12).toString("hex")}`;
  await prisma.tenantRegistry.create({ data: { id: lojaModelo, clientId: modelo.id } });
  await prisma.tenantRegistry.create({ data: { id: lojaCliente, clientId: cliente.id } });
  await prisma.aiConfig.deleteMany();
  await prisma.aiConfigMudanca.deleteMany();
});

after(async () => {
  if (!temBanco) return;
  const { prisma } = await carregar();
  await prisma.$disconnect();
});

const entrada = (p: Partial<EntradaConfig> = {}): EntradaConfig => ({
  fornecedor: "anthropic",
  modelo: "claude-sonnet-5-5",
  chave: "",
  ligada: true,
  lojas: [lojaModelo],
  tetoLevantamento: "1,00",
  tetoMensal: "30,00",
  camposRecebidos: ["fornecedor", "modelo", "chave", "ligada", "loja", "tetoLevantamento", "tetoMensal"],
  ...p,
});

test("ADMIN, FINANCEIRO e COMERCIAL são recusados ao salvar, testar e ler, e nada muda", opt, async () => {
  const { prisma, salvarConfigIa, testarConexaoIa, situacaoIa, SemPermissaoIa } = await carregar();
  for (const role of ["ADMIN", "FINANCEIRO", "COMERCIAL"] as const) {
    const s = { id: "u-outro", name: "Outro", role };
    await assert.rejects(salvarConfigIa(s, entrada({ chave: CANARIO_A })), SemPermissaoIa);
    await assert.rejects(testarConexaoIa(s), SemPermissaoIa);
    await assert.rejects(situacaoIa(s), SemPermissaoIa);
  }
  assert.equal(await prisma.aiConfig.count(), 0);
  assert.equal(await prisma.aiConfigMudanca.count(), 0);
});

test("o Dono salva: a chave fica cifrada em repouso e a tela só vê os 4 últimos caracteres", opt, async () => {
  const { prisma, salvarConfigIa, situacaoIa } = await carregar();
  const r = await salvarConfigIa(dono, entrada({ chave: CANARIO_A }));
  assert.ok(r.ok);
  const linha = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
  assert.ok(linha.chaveCifrada && !linha.chaveCifrada.includes(CANARIO_A));
  assert.equal(linha.chaveFim, CANARIO_A.slice(-4));
  const s = await situacaoIa(dono);
  assert.equal(s.chaveFim, CANARIO_A.slice(-4));
  assert.ok(!JSON.stringify(s).includes(CANARIO_A), "a situação da página não traz a chave nem o texto cifrado");
  assert.ok(!JSON.stringify(s).includes(linha.chaveCifrada!));
  const hist = await prisma.aiConfigMudanca.findMany();
  assert.ok(hist.some((m) => m.campo === "Chave da API" && m.antes === null && m.depois === null));
  assert.ok(!JSON.stringify(hist).includes(CANARIO_A), "o histórico não traz a chave");
});

test("salvar com o campo vazio preserva a chave", opt, async () => {
  const { prisma, salvarConfigIa } = await carregar();
  const antes = (await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } })).chaveCifrada;
  const r = await salvarConfigIa(dono, entrada({ tetoMensal: "40,00" }));
  assert.ok(r.ok);
  assert.equal((await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } })).chaveCifrada, antes);
});

test("habilitar loja de cliente é recusado mesmo para o Dono, e nada muda", opt, async () => {
  const { prisma, salvarConfigIa } = await carregar();
  const antes = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
  const nHist = await prisma.aiConfigMudanca.count();
  const r = await salvarConfigIa(dono, entrada({ lojas: [lojaModelo, lojaCliente], tetoMensal: "99,00" }));
  assert.ok(!r.ok && r.geral === "loja_recusada");
  const depois = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
  assert.deepEqual({ ...depois, atualizadoEm: null }, { ...antes, atualizadoEm: null });
  assert.equal(await prisma.aiConfigMudanca.count(), nHist);
});

test("trocar de fornecedor exige chave nova, e o novo fornecedor nunca recebe a chave do anterior", opt, async () => {
  const { prisma, salvarConfigIa, testarConexaoIa } = await carregar();
  const semChave = await salvarConfigIa(dono, entrada({ fornecedor: "openai", modelo: "gpt-6-luna" }));
  assert.ok(!semChave.ok && semChave.erros.chave);
  assert.equal((await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } })).fornecedor, "anthropic");

  const recebidas: Requisicao[] = [];
  const ok = await salvarConfigIa(dono, entrada({ fornecedor: "openai", modelo: "gpt-6-luna", chave: CANARIO_B }));
  assert.ok(ok.ok);
  const t = await testarConexaoIa(dono, { transporte: async (r) => (recebidas.push(r), { status: 200 }) });
  assert.ok(t.ok, "o teste abre a chave nova com o fornecedor novo");
  assert.ok(t.ok && t.resultado === "ok");
  assert.equal(recebidas.length, 1);
  assert.match(recebidas[0].url, /^https:\/\/api\.openai\.com\//);
  assert.ok(!JSON.stringify(recebidas[0].headers).includes(CANARIO_A), "a chave da Anthropic não vai para a OpenAI");
  assert.equal(recebidas[0].headers.authorization, `Bearer ${CANARIO_B}`);
});

test("teste com chave recusada grava o resultado sem corpo nem chave", opt, async () => {
  const { prisma, testarConexaoIa } = await carregar();
  const t = await testarConexaoIa(dono, { transporte: async () => ({ status: 401 }) });
  assert.ok(t.ok && t.resultado === "chave_recusada");
  const linha = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(linha.ultimoTesteResultado, "chave_recusada");
  assert.equal(linha.ultimoTestePor, dono.name);
  assert.ok(!JSON.stringify(t).includes(CANARIO_B));
});

test("corrida: duas gravações ao mesmo tempo nunca deixam fornecedor e chave trocados", opt, async () => {
  const { prisma, salvarConfigIa } = await carregar();
  const { decifrarChaveIa } = await import("./ia/cripto");
  for (let i = 0; i < 25; i++) {
    await prisma.aiConfig.deleteMany();
    await salvarConfigIa(dono, entrada({ chave: CANARIO_A }));
    await Promise.allSettled([
      salvarConfigIa(dono, entrada({ fornecedor: "openai", modelo: "gpt-6-luna", chave: CANARIO_B })),
      // aba antiga: ainda mostra Anthropic e só muda o teto
      salvarConfigIa(dono, entrada({ tetoMensal: String(10 + i) })),
    ]);
    const l = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
    const esperada = l.fornecedor === "anthropic" ? CANARIO_A : CANARIO_B;
    assert.equal(decifrarChaveIa(l.chaveCifrada!, l.fornecedor!), esperada, `rodada ${i}: fornecedor ${l.fornecedor} com a chave do outro`);
  }
});

test("chave que não abre (IA_ENCRYPTION_KEY trocada) conta como ausente: a tela avisa e o teste tem motivo próprio", opt, async () => {
  const { prisma, salvarConfigIa, situacaoIa, testarConexaoIa } = await carregar();
  await prisma.aiConfig.deleteMany();
  assert.ok((await salvarConfigIa(dono, entrada({ chave: CANARIO_A }))).ok);
  const original = process.env.IA_ENCRYPTION_KEY;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    const s = await situacaoIa(dono);
    assert.equal(s.chaveIlegivel, true);
    assert.equal(s.chaveFim, null);
    const t = await testarConexaoIa(dono, { transporte: async () => ({ status: 200 }) });
    assert.deepEqual(t, { ok: false, motivo: "chave_ilegivel" });
    const r = await salvarConfigIa(dono, entrada({ tetoMensal: "31,00" }));
    assert.ok(!r.ok && r.erros.chave, "salvar com o campo vazio não mantém uma chave que não abre");
  } finally {
    process.env.IA_ENCRYPTION_KEY = original;
  }
});

test("o resultado de um teste em andamento não vale para a configuração trocada no meio dele", opt, async () => {
  const { prisma, salvarConfigIa, testarConexaoIa } = await carregar();
  await prisma.aiConfig.deleteMany();
  assert.ok((await salvarConfigIa(dono, entrada({ chave: CANARIO_A }))).ok);
  const t = await testarConexaoIa(dono, {
    transporte: async () => {
      // o Dono troca de fornecedor enquanto o teste espera a resposta da Anthropic
      assert.ok((await salvarConfigIa(dono, entrada({ fornecedor: "openai", modelo: "gpt-6-luna", chave: CANARIO_B }))).ok);
      return { status: 200 };
    },
  });
  assert.ok(t.ok && t.fornecedor === "anthropic");
  const l = await prisma.aiConfig.findUniqueOrThrow({ where: { id: "principal" } });
  assert.equal(l.fornecedor, "openai");
  assert.equal(l.ultimoTesteResultado, null, "o teste da Anthropic não aparece como teste da OpenAI");
});
