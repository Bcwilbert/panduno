// Quem comprou o quê: downloads e página de comandos pelas rotas de verdade, com arquivos inventados numa pasta temporária.
// Exige DATABASE_URL, como lojas.test.ts. O SDK real fala com uma Stripe de mentira: nenhuma chamada sai da máquina.
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import http, { type RequestOptions } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { compraNaPagina, itensDe, PRODUTOS, produtosPagos, tituloDe } from "@/lib/produtos";

const temBanco = !!process.env.DATABASE_URL;
const opt = { skip: temBanco ? false : "sem DATABASE_URL" };
const pasta = mkdtempSync(path.join(tmpdir(), "kit-teste-"));
const sessao = (nome: string) => `cs_test_${nome.padEnd(30, "0")}`;
const COMPRAS: Record<string, string[]> = {
  [sessao("kit")]: ["prod_k"],
  [sessao("kitfichas")]: ["prod_k", "prod_f"],
  [sessao("texto")]: ["prod_t"],
  [sessao("outro")]: ["prod_desconhecido"],
};

const servidor = http.createServer((req, res) => {
  const id = req.url!.match(/sessions\/([^?]+)/)?.[1] ?? "";
  const produtos = COMPRAS[id];
  res.writeHead(produtos ? 200 : 404, { "Content-Type": "application/json" });
  res.end(JSON.stringify(produtos
    ? { id, mode: "payment", status: "complete", payment_status: "paid", line_items: { data: produtos.map((product) => ({ price: { product } })) } }
    : { error: { type: "invalid_request_error", code: "resource_missing", message: "No such session" } }));
});

const registro: string[] = [];

before(async () => {
  Object.assign(process.env, { KIT_DIR: pasta, KIT_STRIPE_PRODUCT_ID: "prod_k", FICHAS_STRIPE_PRODUCT_ID: "prod_f", TEXTO_STRIPE_PRODUCT_ID: "prod_t", STRIPE_SECRET_KEY: "sk_test_x" });
  mkdirSync(path.join(pasta, "fichas"));
  for (const n of ["planilha.xlsx", "guia.pdf", "texto-certo.pdf", "texto-certo.html", "fichas/Fichas.xlsx", "fichas/Molhos 10.pdf", "fichas/Molhos 2.pdf", "fichas/.DS_Store"]) writeFileSync(path.join(pasta, n), `inventado ${n}`);
  mock.method(console, "error", (l: string) => void registro.push(l));
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  const { port } = servidor.address() as AddressInfo;
  mock.method(https, "request", (o: RequestOptions) => http.request({ ...o, host: "127.0.0.1", port, agent: undefined }));
});

after(async () => {
  mock.restoreAll();
  servidor.close();
  rmSync(pasta, { recursive: true });
  if (temBanco) await (await import("@/lib/db")).prisma.$disconnect();
});

const baixar = async (compra: string, arquivo: string, nome?: string) => {
  const { GET } = await import("@/app/api/kit/[arquivo]/route");
  const q = new URLSearchParams({ session_id: sessao(compra), ...(nome ? { nome } : {}) });
  return GET(new NextRequest(`http://localhost/api/kit/${arquivo}?${q}`), { params: Promise.resolve({ arquivo }) });
};
const abrirPagina = async (compra: string) => {
  const { GET } = await import("@/app/kit/texto-certo/route");
  return GET(new NextRequest(`http://localhost/kit/texto-certo?session_id=${sessao(compra)}`));
};

test("fichas: planilha primeiro, PDFs em ordem natural, arquivo oculto de fora", async () => {
  const fichas = (await itensDe(PRODUTOS[1])).map((i) => i.nome);
  assert.deepEqual(fichas, ["Fichas.xlsx", "Molhos 2.pdf", "Molhos 10.pdf"]);
});

test("kit com fichas mostra uma planilha só, a das fichas; só kit continua com a dele", async () => {
  const mostrados = async (n: number) => (await compraNaPagina(PRODUTOS.slice(0, n))).map((p) => p.itens.map((i) => i.titulo));
  assert.deepEqual(await mostrados(1), [["Planilha Preço Certo", "Guia Preço Certo"]]);
  assert.deepEqual(await mostrados(2), [["Guia Preço Certo"], ["Fichas", "Molhos 2", "Molhos 10"]]);
  assert.match((await compraNaPagina(PRODUTOS.slice(0, 2)))[0].orientacao, /já vem com as fichas/);
});

test("título com um, dois e três produtos; produto sem código fica desligado", () => {
  assert.equal(tituloDe(PRODUTOS.slice(0, 2)), "Seu Kit Preço Certo e suas Fichas de montagem estão prontos");
  assert.equal(tituloDe(PRODUTOS), "Seu Kit Preço Certo, suas Fichas de montagem e seu Kit Texto Certo estão prontos");
  process.env.FICHAS_STRIPE_PRODUCT_ID = "";
  try {
    assert.deepEqual(produtosPagos(["prod_k", "prod_f", ""]).map((p) => p.nome), ["Kit Preço Certo"]);
  } finally {
    process.env.FICHAS_STRIPE_PRODUCT_ID = "prod_f";
  }
});

test("cada compra baixa o que pagou e nada além", opt, async () => {
  const casos: [string, string, string | undefined, number][] = [
    ["kit", "planilha", undefined, 200],
    ["kit", "guia", undefined, 200],
    ["kit", "fichas", "Fichas.xlsx", 404],
    ["kit", "texto-pdf", undefined, 404],
    ["kitfichas", "planilha", undefined, 200],
    ["kitfichas", "fichas", "Molhos 2.pdf", 200],
    ["kitfichas", "fichas", "../texto-certo.pdf", 404],
    ["kitfichas", "fichas", undefined, 404],
    ["texto", "texto-pdf", undefined, 200],
    ["texto", "planilha", undefined, 404],
    ["texto", "texto-pagina", undefined, 404],
    ["outro", "planilha", undefined, 404],
    ["inexistente", "planilha", undefined, 404],
  ];
  for (const [compra, arquivo, nome, status] of casos) assert.equal((await baixar(compra, arquivo, nome)).status, status, `${compra} ${arquivo} ${nome ?? ""}`);
  const r = await baixar("kitfichas", "fichas", "Molhos 2.pdf");
  assert.equal(await r.text(), "inventado fichas/Molhos 2.pdf");
  assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("content-disposition")!, /^attachment; .*Molhos%202\.pdf$/);
});

test("página de comandos: só para quem comprou, sem rede e sem vazar o endereço", opt, async () => {
  for (const compra of ["kit", "outro", "inexistente"]) assert.equal((await abrirPagina(compra)).status, 404);
  const r = await abrirPagina("texto");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-disposition"), null);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.match(r.headers.get("content-security-policy")!, /default-src 'none'.*connect-src 'none'/);
});

test("arquivo faltando: o outro produto continua, a mensagem é clara e o erro vai para o registro", opt, async () => {
  rmSync(path.join(pasta, "fichas"), { recursive: true });
  registro.length = 0;
  assert.equal((await baixar("kitfichas", "planilha")).status, 200);
  assert.deepEqual((await itensDe(PRODUTOS[1])).map((i) => i.disponivel), [false, false]);
  assert.equal((await compraNaPagina(PRODUTOS.slice(0, 2)))[0].itens.length, 2, "sem a planilha das fichas, a do kit volta a aparecer");
  assert.ok(registro.some((l) => l.includes("Fichas de montagem")));
  rmSync(path.join(pasta, "guia.pdf"));
  const r = await baixar("kitfichas", "guia");
  assert.equal(r.status, 503);
  assert.match(await r.text(), /não está disponível agora/);
  assert.equal((await baixar("kitfichas", "planilha")).status, 200);
});
