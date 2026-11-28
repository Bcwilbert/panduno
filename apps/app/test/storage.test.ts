import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ArmazenamentoLocal, verificarAssinatura } from "../src/lib/storage/local";
import { ChaveInvalida } from "../src/lib/storage/tipos";

let raiz: string;
let s: ArmazenamentoLocal;
before(async () => {
  process.env.MEDIA_SIGNING_KEY = Buffer.alloc(32, 7).toString("base64");
  raiz = await mkdtemp(path.join(tmpdir(), "panduno-media-"));
  s = new ArmazenamentoLocal(raiz);
});
after(() => rm(raiz, { recursive: true, force: true }));

test("grava, lê e lista por loja; uma loja não enxerga o objeto da outra", async () => {
  await s.gravar("lj_aaaa", "fotos/a.jpg", Buffer.from("foto-a"), "image/jpeg");
  await s.gravar("lj_bbbb", "fotos/b.jpg", Buffer.from("foto-b"), "image/jpeg");
  assert.equal((await s.ler("lj_aaaa", "fotos/a.jpg"))?.dados.toString(), "foto-a");
  assert.equal((await s.ler("lj_aaaa", "fotos/a.jpg"))?.contentType, "image/jpeg");
  assert.equal(await s.ler("lj_bbbb", "fotos/a.jpg"), null);
  assert.deepEqual(await s.listar("lj_aaaa"), ["fotos/a.jpg"]);
  assert.deepEqual(await s.listar("lj_bbbb"), ["fotos/b.jpg"]);
});

test("chaves que tentam sair da pasta da loja são recusadas", async () => {
  for (const chave of ["../lj_bbbb/fotos/b.jpg", "a/../../x", "/etc/passwd", "a//b", ".", "x.meta", "a/..%2f"]) {
    await assert.rejects(() => s.ler("lj_aaaa", chave), ChaveInvalida, chave);
  }
  await assert.rejects(() => s.ler("../lj_bbbb", "fotos/b.jpg"), ChaveInvalida);
});

test("URL assinada vale para aquela loja, aquela chave e aquele prazo", async () => {
  const url = new URL(await s.urlAssinada("lj_aaaa", "fotos/a.jpg", 60), "http://x");
  assert.equal(url.pathname, "/api/media/lj_aaaa/fotos/a.jpg");
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig")!;
  assert.equal(verificarAssinatura("lj_aaaa", "fotos/a.jpg", exp, sig), true);
  assert.equal(verificarAssinatura("lj_bbbb", "fotos/a.jpg", exp, sig), false, "assinatura de outra loja");
  assert.equal(verificarAssinatura("lj_aaaa", "fotos/b.jpg", exp, sig), false, "outro objeto");
  assert.equal(verificarAssinatura("lj_aaaa", "fotos/a.jpg", exp + 600, sig), false, "prazo adulterado");
  assert.equal(verificarAssinatura("lj_aaaa", "fotos/a.jpg", exp, sig, (exp + 1) * 1000), false, "expirada");
});

test("apagar remove o objeto e o metadado", async () => {
  await s.apagar("lj_aaaa", "fotos/a.jpg");
  assert.equal(await s.ler("lj_aaaa", "fotos/a.jpg"), null);
  assert.deepEqual(await s.listar("lj_aaaa"), []);
});
