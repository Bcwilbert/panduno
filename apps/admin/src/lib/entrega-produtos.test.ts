// Quem comprou o quê: downloads e página de comandos pelas rotas de verdade, com arquivos inventados numa pasta temporária.
// Exige DATABASE_URL, como lojas.test.ts. O SDK real fala com uma Stripe de mentira: nenhuma chamada sai da máquina.
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http, { type RequestOptions } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { NextApiRequest, NextApiResponse } from "next";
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
  [sessao("motion")]: ["prod_m"],
  [sessao("motionkit")]: ["prod_k", "prod_m"],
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
  Object.assign(process.env, { KIT_DIR: pasta, KIT_STRIPE_PRODUCT_ID: "prod_k", FICHAS_STRIPE_PRODUCT_ID: "prod_f", TEXTO_STRIPE_PRODUCT_ID: "prod_t", MOTION_STRIPE_PRODUCT_ID: "prod_m", STRIPE_SECRET_KEY: "sk_test_x" });
  mkdirSync(path.join(pasta, "fichas"));
  mkdirSync(path.join(pasta, "motion"));
  for (const n of ["planilha.xlsx", "guia.pdf", "comando-da-nota.html", "texto-certo.pdf", "texto-certo.html", "fichas/Fichas.xlsx", "fichas/Molhos 10.pdf", "fichas/Molhos 2.pdf", "fichas/.DS_Store", "motion/guia.pdf", "motion/motion-no-papo.zip", "motion/comandos.html"]) writeFileSync(path.join(pasta, n), `inventado ${n}`);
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
  const { baixarItem } = await import("@/lib/kit-resposta");
  const q = new URLSearchParams({ session_id: sessao(compra), ...(nome ? { nome } : {}) });
  return baixarItem(new NextRequest(`http://localhost/api/kit/${arquivo}?${q}`), arquivo);
};
const PAGINAS = {
  "comando-da-nota": () => import("@/app/kit/comando-da-nota/route"),
  "texto-certo": () => import("@/app/kit/texto-certo/route"),
  "motion-no-papo": () => import("@/app/kit/motion-no-papo/route"),
};
const abrirPagina = async (compra: string, pagina: keyof typeof PAGINAS = "texto-certo") => {
  const { GET } = await PAGINAS[pagina]();
  return GET(new NextRequest(`http://localhost/kit/${pagina}?session_id=${sessao(compra)}`));
};

test("fichas: planilha primeiro, PDFs em ordem natural, arquivo oculto de fora", async () => {
  const fichas = (await itensDe(PRODUTOS[1])).map((i) => i.nome);
  assert.deepEqual(fichas, ["Fichas.xlsx", "Molhos 2.pdf", "Molhos 10.pdf"]);
});

test("kit com fichas mostra uma planilha só, a das fichas; só kit continua com a dele", async () => {
  const mostrados = async (n: number) => (await compraNaPagina(PRODUTOS.slice(0, n))).map((p) => p.itens.map((i) => i.titulo));
  assert.deepEqual(await mostrados(1), [["Planilha Preço Certo", "Guia Preço Certo", "Comando que lê a nota"]]);
  assert.deepEqual(await mostrados(2), [["Guia Preço Certo", "Comando que lê a nota"], ["Fichas", "Molhos 2", "Molhos 10"]]);
  assert.match((await compraNaPagina(PRODUTOS.slice(0, 2)))[0].orientacao, /já vem com as fichas/);
});

test("título com um, dois e três produtos; produto sem código fica desligado", () => {
  assert.equal(tituloDe(PRODUTOS.slice(0, 2)), "Seu Kit Preço Certo e suas Fichas de montagem estão prontos");
  assert.equal(tituloDe(PRODUTOS.slice(0, 3)), "Seu Kit Preço Certo, suas Fichas de montagem e seu Kit Texto Certo estão prontos");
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
    ["kit", "nota-pagina", undefined, 404],
    ["kit", "fichas", "Fichas.xlsx", 404],
    ["kit", "texto-pdf", undefined, 404],
    ["kitfichas", "planilha", undefined, 200],
    ["kitfichas", "fichas", "Molhos 2.pdf", 200],
    ["kitfichas", "fichas", "../texto-certo.pdf", 404],
    ["kitfichas", "fichas", undefined, 404],
    ["texto", "texto-pdf", undefined, 200],
    ["texto", "planilha", undefined, 404],
    ["texto", "texto-pagina", undefined, 404],
    ["motion", "motion-guia", undefined, 200],
    ["motion", "motion-arquivo", undefined, 200],
    ["motion", "motion-pagina", undefined, 404],
    ["motion", "planilha", undefined, 404],
    ["motionkit", "motion-arquivo", undefined, 200],
    ["motionkit", "planilha", undefined, 200],
    ["kit", "motion-arquivo", undefined, 404],
    ["texto", "motion-completo", undefined, 404],
    ["outro", "motion-arquivo", undefined, 404],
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

test("comando da nota: abre para quem tem o kit, com ou sem as fichas; se o arquivo faltar, só ele fica indisponível", opt, async () => {
  for (const compra of ["kit", "kitfichas", "motionkit"]) {
    const r = await abrirPagina(compra, "comando-da-nota");
    assert.equal(await r.text(), "inventado comando-da-nota.html");
    assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(r.headers.get("content-security-policy"), (await abrirPagina("texto")).headers.get("content-security-policy"));
  }
  for (const compra of ["texto", "motion", "outro", "inexistente"]) assert.equal((await abrirPagina(compra, "comando-da-nota")).status, 404, compra);
  const arquivo = path.join(pasta, "comando-da-nota.html");
  rmSync(arquivo);
  try {
    assert.equal((await abrirPagina("kit", "comando-da-nota")).status, 503);
    assert.deepEqual((await compraNaPagina(PRODUTOS.slice(0, 1)))[0].itens.map((i) => i.disponivel), [true, true, false]);
    assert.equal((await baixar("kit", "planilha")).status, 200);
  } finally {
    writeFileSync(arquivo, "inventado comando-da-nota.html");
  }
});

test("Motion: quatro itens na ordem, página própria e nome exato do arquivo que vai para a IA", opt, async () => {
  assert.equal(tituloDe([PRODUTOS[3]]), "Seu Motion no Papo está pronto");
  assert.deepEqual((await itensDe(PRODUTOS[3])).map((i) => i.titulo), ["Comece aqui", "Arquivo para a sua IA", "Página dos comandos", "Pacote completo"]);
  const r = await baixar("motion", "motion-arquivo");
  assert.equal(r.headers.get("content-type"), "application/zip");
  assert.equal(r.headers.get("content-disposition"), "attachment; filename*=UTF-8''motion-no-papo.zip");
  assert.equal(await r.text(), "inventado motion/motion-no-papo.zip");
  assert.match((await baixar("motion", "motion-guia")).headers.get("content-disposition")!, /Motion%20no%20Papo%20-%20Comece%20aqui\.pdf$/);

  const pagina = await abrirPagina("motion", "motion-no-papo");
  assert.equal(await pagina.text(), "inventado motion/comandos.html");
  assert.equal(pagina.headers.get("content-security-policy"), (await abrirPagina("texto")).headers.get("content-security-policy"));
  assert.equal((await abrirPagina("texto", "motion-no-papo")).status, 404);
  assert.equal((await abrirPagina("motion")).status, 404);
});

test("arquivo grande vai em fluxo, com o tamanho certo, e desistir no meio fecha o arquivo", opt, async () => {
  assert.equal((await baixar("motion", "motion-completo")).status, 503, "faltando, continua 503");
  const tamanho = 45 * 1024 * 1024;
  writeFileSync(path.join(pasta, "motion/completo.zip"), Buffer.alloc(tamanho, 7));
  const r = await baixar("motion", "motion-completo");
  assert.equal(r.headers.get("content-length"), String(tamanho));
  assert.match(r.headers.get("content-disposition")!, /Motion%20no%20Papo%20completo\.zip$/);
  let lido = 0;
  let maior = 0;
  for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) {
    lido += parte.length;
    maior = Math.max(maior, parte.length);
  }
  assert.equal(lido, tamanho);
  assert.ok(maior < 1024 * 1024, "chega em pedaços, não inteiro");
  const abertos = () => readdirSync("/dev/fd").length;
  const antes = abertos();
  for (let i = 0; i < 20; i++) await (await baixar("motion", "motion-completo")).body!.cancel();
  await new Promise((s) => setTimeout(s, 200));
  assert.ok(abertos() < antes + 10, "download cancelado não deixa arquivo aberto");
});

test("pela rede, o download leva Content-Length; HEAD e outros métodos não levam o arquivo", opt, async () => {
  const { default: rota } = await import("@/pages/api/kit/[arquivo]");
  const s = http.createServer((req, res) => {
    const arquivo = new URL(req.url!, "http://localhost").pathname.split("/").pop();
    void rota(Object.assign(req, { query: { arquivo } }) as unknown as NextApiRequest, res as unknown as NextApiResponse);
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const endereco = (arquivo: string, compra = "motion") => `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/kit/${arquivo}?session_id=${sessao(compra)}`;
  try {
    const r = await fetch(endereco("motion-arquivo"));
    assert.equal(r.headers.get("content-length"), String("inventado motion/motion-no-papo.zip".length));
    assert.equal(r.headers.get("transfer-encoding"), null);
    assert.equal(r.headers.get("content-type"), "application/zip");
    assert.match(r.headers.get("content-disposition")!, /''motion-no-papo\.zip$/);
    assert.equal(await r.text(), "inventado motion/motion-no-papo.zip");
    const cabeca = await fetch(endereco("motion-arquivo"), { method: "HEAD" });
    assert.equal(cabeca.headers.get("content-length"), r.headers.get("content-length"));
    assert.equal((await fetch(endereco("motion-arquivo"), { method: "POST" })).status, 405);
    assert.equal((await fetch(endereco("motion-arquivo", "kit"))).status, 404, "quem não comprou não baixa");
  } finally {
    s.closeAllConnections();
    s.close();
  }
});

test("arquivo faltando: o outro produto continua, a mensagem é clara e o erro vai para o registro", opt, async () => {
  rmSync(path.join(pasta, "fichas"), { recursive: true });
  registro.length = 0;
  assert.equal((await baixar("kitfichas", "planilha")).status, 200);
  assert.deepEqual((await itensDe(PRODUTOS[1])).map((i) => i.disponivel), [false, false]);
  assert.equal((await compraNaPagina(PRODUTOS.slice(0, 2)))[0].itens.length, 3, "sem a planilha das fichas, a do kit volta a aparecer");
  assert.ok(registro.some((l) => l.includes("Fichas de montagem")));
  rmSync(path.join(pasta, "guia.pdf"));
  const r = await baixar("kitfichas", "guia");
  assert.equal(r.status, 503);
  assert.match(await r.text(), /não está disponível agora/);
  assert.equal((await baixar("kitfichas", "planilha")).status, 200);
});
