// Onboarding com o Panduno (ticket 05), sem banco: minimização (D4), matriz de elegibilidade (B1), estado efetivo e
// desvio do Início (B2, D2), ciência do aviso (D3), histórico enviado à IA e garantias estáticas (B7).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { minimizarTexto } from "../src/lib/onboarding/minimizar";
import { cienciaValida, desviarNoInicio, elegivel, estadoEfetivo, mostrarCartaoNoInicio, mudancaDoAviso, VERSAO_AVISO, type DadosLoja } from "../src/lib/onboarding/regras";
import { historicoQueCabe, historicoParaIa } from "../src/lib/onboarding/conversa";
import { ABERTURA, sistemaDaConversa } from "../src/lib/onboarding/roteiro";

const RAIZ_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("D4: CPF, CNPJ, cartão, e-mail, telefone, senha, matrícula e nome da equipe saem antes de gravar ou enviar", () => {
  const t = minimizarTexto(
    "Sou a Ana, CPF 123.456.789-09, loja CNPJ 12.345.678/0001-90. Cartão 4111 1111 1111 1111. Mail ana@padaria.com.br, " +
      "fone (11) 98765-4321 ou +55 11 912345678. Senha: abc123. Matrícula 4521. O Carlos abre o caixa e a Márcia fecha.",
    ["Carlos Pereira", "Marcia Souza", "Ana Lima"],
  );
  for (const vazou of ["123.456.789-09", "12.345.678/0001-90", "4111 1111 1111 1111", "ana@padaria", "98765-4321", "912345678", "abc123", "4521", "Carlos", "Márcia", "Ana"]) {
    assert.ok(!t.includes(vazou), `"${vazou}" passou: ${t}`);
  }
  for (const fica of ["[CPF]", "[CNPJ]", "[cartão]", "[e-mail]", "[telefone]", "[oculto]", "[número]", "[pessoa da equipe] abre o caixa"]) assert.ok(t.includes(fica), `faltou ${fica}: ${t}`);
});

test("D4: o que é da operação fica (horários, quantidades, nomes que não são da equipe)", () => {
  const t = minimizarTexto("Abrimos às 18h, a equipe chega 16h30. Fazemos uns 120 pedidos por dia e o pico é das 12h às 14h. Doceria Anacleta.", ["Ana Lima"]);
  assert.equal(t, "Abrimos às 18h, a equipe chega 16h30. Fazemos uns 120 pedidos por dia e o pico é das 12h às 14h. Doceria Anacleta.");
});

const base: DadosLoja = { papel: "TITULAR", statusLoja: "READY", iaHabilitada: true, modulos: [{ chave: "CHECKLISTS", origem: "MODELO", estado: "ATIVO" }] };

test("B1: só o titular da Loja Modelo pronta, habilitada e com direito vigente é elegível", () => {
  assert.equal(elegivel(base), true);
  assert.equal(elegivel({ ...base, papel: "GERENTE" }), false);
  assert.equal(elegivel({ ...base, papel: "COLABORADOR" }), false);
  assert.equal(elegivel({ ...base, iaHabilitada: false }), false, "sem habilitação no Center");
  for (const status of ["SUSPENDED", "PREPARING", "ERROR", "CANCELED"]) assert.equal(elegivel({ ...base, statusLoja: status }), false, status);
  assert.equal(elegivel({ ...base, modulos: [{ chave: "CHECKLISTS", origem: "TRIAL", estado: "ATIVO" }] }), false, "loja de cliente em teste, habilitada por engano");
  assert.equal(elegivel({ ...base, modulos: [{ chave: "CHECKLISTS", origem: "PAGO", estado: "ATIVO" }] }), false, "loja de cliente ativa");
  assert.equal(elegivel({ ...base, modulos: [{ chave: "CHECKLISTS", origem: "MODELO", estado: "REVOGADO" }] }), false, "direito revogado");
});

test("D2 e B2: sem estado gravado, só a loja habilitada conta como pendente; o desvio do Início acontece uma vez", () => {
  assert.equal(estadoEfetivo(null, false), "DISPENSADO");
  assert.equal(estadoEfetivo(null, true), "PENDENTE");
  assert.equal(estadoEfetivo("CONCLUIDO", true), "CONCLUIDO");
  assert.equal(desviarNoInicio(true, "PENDENTE", null), true);
  assert.equal(desviarNoInicio(true, "PENDENTE", new Date()), false, "já apresentada: não desvia de novo");
  for (const e of ["EM_ANDAMENTO", "CONCLUIDO", "DISPENSADO"] as const) assert.equal(desviarNoInicio(true, e, null), false, e);
  assert.equal(desviarNoInicio(false, "PENDENTE", null), false);
  assert.equal(mostrarCartaoNoInicio(true, "EM_ANDAMENTO", new Date()), true);
  assert.equal(mostrarCartaoNoInicio(true, "PENDENTE", new Date()), true, "adiou: o cartão fica no Início");
  assert.equal(mostrarCartaoNoInicio(true, "CONCLUIDO", new Date()), false);
  assert.equal(mostrarCartaoNoInicio(false, "EM_ANDAMENTO", new Date()), false);
});

test("D3: a ciência vale para a versão do aviso e para o fornecedor configurado agora", () => {
  const c = { versaoAviso: VERSAO_AVISO, cienciaFornecedor: "anthropic" };
  assert.equal(cienciaValida(c, "anthropic"), true);
  assert.equal(cienciaValida(c, "openai"), false);
  assert.equal(cienciaValida({ ...c, versaoAviso: "versao-antiga" }, "anthropic"), false);
  assert.equal(cienciaValida(c, null), false, "sem fornecedor configurado, nada sai");
  assert.equal(mudancaDoAviso(c, "openai"), "fornecedor");
  assert.equal(mudancaDoAviso({ ...c, versaoAviso: "versao-antiga" }, "anthropic"), "texto");
  assert.equal(mudancaDoAviso({ versaoAviso: null, cienciaFornecedor: null }, "anthropic"), null, "primeira vez não é mudança");
});

test("histórico para a IA: começa no titular e junta mensagens seguidas do mesmo autor", () => {
  const h = historicoParaIa([
    { autor: "PANDUNO", texto: ABERTURA[0] },
    { autor: "PANDUNO", texto: ABERTURA[1] },
    { autor: "TITULAR", texto: "Somos uma padaria." },
    { autor: "TITULAR", texto: "Abrimos às 6h." },
    { autor: "PANDUNO", texto: "Entendi." },
  ]);
  assert.deepEqual(h, [
    { papel: "user", texto: "Somos uma padaria.\n\nAbrimos às 6h." },
    { papel: "assistant", texto: "Entendi." },
  ]);
});

test("B7 (estático): o roteiro trata o texto do titular como relato e a tela nunca interpreta marcação", async () => {
  const s = sistemaDaConversa();
  assert.match(s, /relato sobre a loja/);
  assert.match(s, /trocar de loja/);
  assert.match(s, /nunca diz que é/);
  for (const f of ["src/app/conhecer-a-loja/conversa.tsx", "src/app/conhecer-a-loja/page.tsx"]) {
    const t = await readFile(path.join(RAIZ_APP, f), "utf8");
    assert.ok(!t.includes("dangerouslySetInnerHTML"), f);
  }
  assert.ok(ABERTURA.join(" ").includes("assistente automático"));
});

test("D4: matrícula, crachá e registro com dois-pontos e espaço também saem; nome com acento decomposto (NFD) também", () => {
  for (const t of ["Matrícula: 12345", "RE: 123456", "registro: 99887 do turno", "crachá: 4455"]) assert.match(minimizarTexto(t), /\[número\]/, t);
  const nfd = "quem abre é o Carlos Pereira e a Ana".normalize("NFD");
  const r = minimizarTexto(nfd, ["Carlos Pereira", "Ana Lúcia"]);
  assert.doesNotMatch(r, /Carlos|Pereira|\bAna\b/, r);
});

test("minimizador em tempo linear: um texto enorme sem @ não trava o processo", () => {
  const inicio = Date.now();
  minimizarTexto("a".repeat(1_000_000));
  minimizarTexto("9".repeat(200_000));
  assert.ok(Date.now() - inicio < 3000, `levou ${Date.now() - inicio} ms`);
  assert.equal(minimizarTexto("fale com ana.souza@exemplo.com.br"), "fale com [e-mail]");
});

test("histórico que cabe: corta as trocas mais antigas até caber nos 40.000 caracteres e sempre começa no titular", () => {
  const sistema = sistemaDaConversa();
  const longo = (i: number) => `${i} ` + "x".repeat(1_900);
  const ms = Array.from({ length: 40 }, (_, i) => ({ papel: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", texto: longo(i) }));
  const h = historicoQueCabe(sistema, ms);
  assert.equal(h[0].papel, "user");
  assert.ok(sistema.length + h.reduce((n, m) => n + m.texto.length, 0) <= 40_000);
  assert.equal(h[h.length - 1], ms[ms.length - 1], "a última troca sempre vai");
  const curtos = Array.from({ length: 45 }, (_, i) => ({ papel: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", texto: `m${i}` }));
  const h2 = historicoQueCabe(sistema, curtos);
  assert.equal(h2[0].papel, "user", "o corte por quantidade não começa no assistente");
  assert.ok(h2.length <= 40);
});

test("09: depois do corte, o histórico enviado começa sempre pelo titular, do 21º turno em diante", () => {
  const sistema = sistemaDaConversa();
  for (let turnos = 21; turnos <= 35; turnos++) {
    const ms = Array.from({ length: turnos * 2 }, (_, i) => ({ papel: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", texto: `m${i}` }));
    assert.equal(historicoQueCabe(sistema, ms)[0].papel, "user", `${turnos} turnos`);
  }
});
