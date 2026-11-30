// Configuração de IA no app (onboarding-ia, ticket 03): abertura da chave, regra de "indisponível", reserva e as
// garantias estáticas (nada de src/lib/ia em componente de cliente; o worker nunca abre a chave).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abrirChaveIa, AAD_IA } from "../src/lib/ia/cripto";
import { resolverConfigIa, reservaDoAmbiente, type LinhaProjecao } from "../src/lib/ia/config";
import { cifrarChaveIa } from "../../admin/src/lib/ia/cripto";

const RAIZ_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANARIO = "CANARIO-ia-app-" + "q".repeat(24);

before(() => {
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

const linha = (p: Partial<LinhaProjecao> = {}): LinhaProjecao => ({
  ligada: true,
  fornecedor: "anthropic",
  modelo: "claude-haiku-5-5",
  chaveCifrada: cifrarChaveIa(CANARIO, "anthropic"),
  tetoLevantamentoCentavos: 100,
  tetoMensalCentavos: 3000,
  ...p,
});

test("o app abre o que o Center cifrou (mesmo formato e mesmo AAD com o fornecedor)", () => {
  assert.equal(abrirChaveIa(cifrarChaveIa(CANARIO, "anthropic"), "anthropic"), CANARIO);
  assert.equal(AAD_IA, "panduno:ia:v1");
});

test("chave guardada ao lado de outro fornecedor não abre no app", () => {
  assert.equal(abrirChaveIa(cifrarChaveIa(CANARIO, "openai"), "anthropic"), null);
  assert.deepEqual(resolverConfigIa(linha({ chaveCifrada: cifrarChaveIa(CANARIO, "openai") }), {}), { disponivel: false, motivo: "chave_ilegivel" });
});

test("cópia com um byte alterado, de outro contexto ou com outra chave de cifra é recusada antes do uso", () => {
  const c = cifrarChaveIa(CANARIO, "anthropic");
  const [v, iv, tag, dados] = c.split(":");
  const b = Buffer.from(dados, "base64");
  b[b.length - 1] ^= 1;
  assert.equal(abrirChaveIa([v, iv, tag, b.toString("base64")].join(":"), "anthropic"), null, "byte alterado");
  assert.equal(abrirChaveIa(c, "outro-contexto"), null, "outro contexto (AAD)");
  assert.equal(abrirChaveIa("v1:" + c.slice(4), "anthropic"), null, "outro formato");
  assert.equal(abrirChaveIa(`${c}:a-mais`, "anthropic"), null, "parte a mais");
  const original = process.env.IA_ENCRYPTION_KEY;
  process.env.IA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  assert.equal(abrirChaveIa(c, "anthropic"), null, "outra chave de cifra");
  delete process.env.IA_ENCRYPTION_KEY;
  assert.equal(abrirChaveIa(c, "anthropic"), null, "sem chave de cifra");
  process.env.IA_ENCRYPTION_KEY = original;
});

test("configuração válida e ligada: disponível, com a chave aberta só no retorno", () => {
  const r = resolverConfigIa(linha(), {});
  assert.ok(r.disponivel);
  assert.equal(r.origem, "center");
  assert.equal(r.chave, CANARIO);
});

test("desligada, incompleta, fora da lista ou com chave que não abre: indisponível, sem lançar", () => {
  assert.deepEqual(resolverConfigIa(linha({ ligada: false }), {}), { disponivel: false, motivo: "desligada" });
  assert.deepEqual(resolverConfigIa(linha({ chaveCifrada: null }), {}), { disponivel: false, motivo: "incompleta" });
  assert.deepEqual(resolverConfigIa(linha({ modelo: "gpt-6-luna" }), {}), { disponivel: false, motivo: "incompleta" });
  assert.deepEqual(resolverConfigIa(linha({ chaveCifrada: "ia1:lixo:lixo:lixo" }), {}), { disponivel: false, motivo: "chave_ilegivel" });
});

test("reserva por variável de ambiente: só quando o Center não tem configuração", () => {
  const env = { IA_RESERVA_FORNECEDOR: "openai", IA_RESERVA_MODELO: "gpt-6-luna", IA_RESERVA_CHAVE: CANARIO, IA_RESERVA_TETO_LEVANTAMENTO_CENTAVOS: "100" };
  const semCenter = resolverConfigIa(null, env);
  assert.ok(semCenter.disponivel && semCenter.origem === "reserva" && semCenter.tetoLevantamentoCentavos === 100);
  assert.deepEqual(resolverConfigIa(linha({ ligada: false }), env), { disponivel: false, motivo: "desligada" }, "Center desligado vence a reserva");
  const comCenter = resolverConfigIa(linha(), env);
  assert.ok(comCenter.disponivel && comCenter.origem === "center");
  assert.deepEqual(resolverConfigIa(null, {}), { disponivel: false, motivo: "sem_config" });
  assert.deepEqual(reservaDoAmbiente({ IA_RESERVA_FORNECEDOR: "openai", IA_RESERVA_MODELO: "claude-haiku-5-5", IA_RESERVA_CHAVE: CANARIO }), { disponivel: false, motivo: "incompleta" });
});

async function arquivos(dir: string): Promise<string[]> {
  const saida: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "generated" && e.name !== "node_modules") saida.push(...(await arquivos(p)));
    } else if (/\.(ts|tsx)$/.test(e.name)) saida.push(p);
  }
  return saida;
}

test("estático: nenhum componente de cliente importa src/lib/ia e nenhuma NEXT_PUBLIC_* carrega segredo", async () => {
  for (const f of await arquivos(path.join(RAIZ_APP, "src"))) {
    const t = await readFile(f, "utf8");
    if (/^\s*["']use client["']/m.test(t)) assert.ok(!/from\s+["'](@\/lib\/ia|[./]+lib\/ia|[./]+ia)\//.test(t) && !/from\s+["']@\/lib\/ia["']/.test(t), `${path.relative(RAIZ_APP, f)} é de cliente e importa src/lib/ia`);
    for (const m of t.matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) assert.ok(!/IA|KEY|CHAVE|SECRET|TOKEN|SENHA/.test(m[0].slice(12)), `${path.relative(RAIZ_APP, f)} usa ${m[0]}`);
  }
});

test("estático: o worker não abre a chave nem lê IA_ENCRYPTION_KEY", async () => {
  for (const f of [...(await arquivos(path.join(RAIZ_APP, "src", "worker"))), path.join(RAIZ_APP, "scripts", "worker.ts")]) {
    const t = await readFile(f, "utf8");
    assert.ok(!/IA_ENCRYPTION_KEY|abrirChaveIa|lib\/ia\/(cripto|config)/.test(t.replace(/^\s*\/\/.*$/gm, "")), path.relative(RAIZ_APP, f));
  }
});

test("o catálogo de fornecedores do app e o do Center são iguais", async () => {
  const app = await readFile(path.join(RAIZ_APP, "src", "lib", "ia", "catalogo.ts"), "utf8");
  const center = await readFile(path.join(RAIZ_APP, "..", "admin", "src", "lib", "ia", "catalogo.ts"), "utf8");
  assert.equal(app, center);
});

test("tag de autenticação cortada não abre (16 bytes exigidos)", () => {
  const [v, iv, tag, dados] = cifrarChaveIa(CANARIO, "anthropic").split(":");
  for (const n of [4, 8, 12, 15]) {
    const curta = Buffer.from(tag, "base64").subarray(0, n).toString("base64");
    assert.equal(abrirChaveIa([v, iv, curta, dados].join(":"), "anthropic"), null, `tag de ${n} bytes`);
  }
});

test("a chave aberta não aparece em JSON.stringify nem em inspeção do objeto", async () => {
  const { inspect } = await import("node:util");
  const r = resolverConfigIa(linha(), {});
  assert.ok(r.disponivel && r.chave === CANARIO);
  assert.ok(!JSON.stringify(r).includes(CANARIO));
  assert.ok(!inspect(r).includes(CANARIO));
  const reserva = resolverConfigIa(null, { IA_RESERVA_FORNECEDOR: "openai", IA_RESERVA_MODELO: "gpt-6-luna", IA_RESERVA_CHAVE: CANARIO });
  assert.ok(reserva.disponivel && !JSON.stringify(reserva).includes(CANARIO));
});

test("cópia sem conferência recente do worker fica indisponível", () => {
  const agora = new Date("2026-12-01T12:00:00Z");
  assert.ok(resolverConfigIa(linha({ verificadoEm: new Date(agora.getTime() - 60_000) }), {}, agora).disponivel);
  assert.deepEqual(resolverConfigIa(linha({ verificadoEm: new Date(agora.getTime() - 11 * 60_000) }), {}, agora), { disponivel: false, motivo: "copia_vencida" });
});
