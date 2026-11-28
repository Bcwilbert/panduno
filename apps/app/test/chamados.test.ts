import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  codigoDoChamado,
  normalizarPagina,
  normalizarViewport,
  podeResponderChamado,
  podeVerChamado,
  statusAposRespostaDoCliente,
  temNaoLido,
  tituloDoChamado,
  validarNovoChamado,
  validarResposta,
  type Espectador,
} from "../src/lib/chamados/regras";
import { dimensoes, MAX_ANEXOS, prepararAnexo, prepararAnexos } from "../src/lib/chamados/anexos";
import { ErroDeNegocio } from "../src/lib/loja/erros";
import { ImagemInvalida } from "../src/lib/storage/imagem";

const foto = (nome: string) => readFileSync(path.join(import.meta.dirname, "..", "scripts", "demo-fotos", nome));

// JPEG mínimo montado à mão: o limpador só lê os segmentos, não decodifica. Leva um APP1 com "GPS" para provar a limpeza.
function jpegComExif(largura: number, altura: number): Buffer {
  const u16 = (n: number) => Buffer.from([n >> 8, n & 0xff]);
  const exif = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from("GPSLatitude=-23.55;aparelho=Pixel")]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), u16(exif.length + 2), exif]);
  const sof = Buffer.concat([Buffer.from([0xff, 0xc0]), u16(11), Buffer.from([8]), u16(altura), u16(largura), Buffer.from([1, 1, 0x11, 0])]);
  const sos = Buffer.concat([Buffer.from([0xff, 0xda]), u16(8), Buffer.from([1, 1, 0, 0, 63, 0]), Buffer.from([1, 2, 3, 4])]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof, sos, Buffer.from([0xff, 0xd9])]);
}

test("código legível: SUP- e quatro dígitos, crescendo além deles sem cortar", () => {
  assert.equal(codigoDoChamado(1), "SUP-0001");
  assert.equal(codigoDoChamado(42), "SUP-0042");
  assert.equal(codigoDoChamado(12345), "SUP-12345");
});

test("novo chamado: descrição é obrigatória, tipo desconhecido vira Problema, assunto vazio vira nulo", () => {
  assert.throws(() => validarNovoChamado({ descricao: "   " }), ErroDeNegocio);
  assert.throws(() => validarNovoChamado({ descricao: "x".repeat(5001) }), ErroDeNegocio);
  assert.throws(() => validarNovoChamado({ descricao: "ok", assunto: "a".repeat(121) }), ErroDeNegocio);
  const v = validarNovoChamado({ tipo: "HACK", assunto: "  ", descricao: " Não abre a agenda \r\nde manhã ", pagina: "/agenda?dia=1", viewport: "390x844@3x" });
  assert.deepEqual(v, { tipo: "PROBLEMA", assunto: null, descricao: "Não abre a agenda \nde manhã", pagina: "/agenda?dia=1", viewport: "390x844@3x" });
  assert.equal(validarNovoChamado({ tipo: "SUGESTAO", descricao: "x" }).tipo, "SUGESTAO");
});

test("página gravada é sempre caminho do próprio app; viewport só no formato esperado", () => {
  assert.equal(normalizarPagina("/pessoas"), "/pessoas");
  for (const ruim of ["https://evil.test/x", "//evil.test", "javascript:alert(1)", "pessoas", "/a b", "/a\\b", "", null, 42]) assert.equal(normalizarPagina(ruim), "/", String(ruim));
  assert.equal(normalizarPagina(`/${"a".repeat(500)}`).length, 300);
  assert.equal(normalizarViewport("1440x900"), "1440x900");
  assert.equal(normalizarViewport("1440x900@1.5x"), "1440x900@1.5x");
  assert.equal(normalizarViewport("<script>"), null);
});

test("resposta vazia ou longa demais é recusada; título usa assunto ou o começo da descrição", () => {
  assert.throws(() => validarResposta("  "), ErroDeNegocio);
  assert.throws(() => validarResposta("y".repeat(5001)), ErroDeNegocio);
  assert.equal(validarResposta("  oi  "), "oi");
  assert.equal(tituloDoChamado("Agenda", "texto"), "Agenda");
  assert.equal(tituloDoChamado(null, "Primeira linha\nsegunda"), "Primeira linha");
  assert.equal(tituloDoChamado(null, "z".repeat(200)).length, 80);
});

test("permissão: o titular vê todos os chamados da loja; os demais só os que abriram; outra loja nunca", () => {
  const titular: Espectador = { identityId: "t", papel: "TITULAR", tenantId: "lj_a" };
  const gerente: Espectador = { identityId: "g", papel: "GERENTE", tenantId: "lj_a" };
  const colab: Espectador = { identityId: "c", papel: "COLABORADOR", tenantId: "lj_a" };
  const doColab = { identityId: "c", tenantId: "lj_a" };
  const doGerente = { identityId: "g", tenantId: "lj_a" };
  assert.equal(podeVerChamado(colab, doColab), true);
  assert.equal(podeVerChamado(colab, doGerente), false, "colaborador não vê o chamado de outro");
  assert.equal(podeVerChamado(gerente, doColab), false, "gerente também não");
  assert.equal(podeVerChamado(titular, doColab), true);
  assert.equal(podeVerChamado(titular, doGerente), true);
  const deOutraLoja = { identityId: "c", tenantId: "lj_b" };
  assert.equal(podeVerChamado(titular, deOutraLoja), false, "loja A não vê da loja B, nem o titular");
  assert.equal(podeVerChamado(colab, deOutraLoja), false, "nem o próprio autor fora da loja do contexto");
  assert.equal(podeResponderChamado(titular, doColab), false, "titular acompanha, mas não responde pelo outro");
  assert.equal(podeResponderChamado(colab, doColab), true);
  assert.equal(podeResponderChamado(colab, deOutraLoja), false);
});

test("status: resposta do cliente reabre respondido/resolvido e deixa em andamento como está", () => {
  assert.equal(statusAposRespostaDoCliente("RESPONDIDO"), "ABERTO");
  assert.equal(statusAposRespostaDoCliente("RESOLVIDO"), "ABERTO");
  assert.equal(statusAposRespostaDoCliente("EM_ANDAMENTO"), "EM_ANDAMENTO");
  assert.equal(statusAposRespostaDoCliente("ABERTO"), "ABERTO");
});

test("não lido: só quando a equipe escreveu depois da última leitura", () => {
  const t0 = new Date("2026-11-30T10:00:00Z");
  const t1 = new Date("2026-11-30T11:00:00Z");
  assert.equal(temNaoLido(null, null), false);
  assert.equal(temNaoLido(t1, null), true);
  assert.equal(temNaoLido(t1, t0), true);
  assert.equal(temNaoLido(t0, t1), false);
});

test("print: aceita PNG de verdade, lê as dimensões e a quantidade tem teto", () => {
  const png = foto("salao.png");
  const a = prepararAnexo(png);
  assert.equal(a.mime, "image/png");
  assert.equal(a.largura, png.readUInt32BE(16));
  assert.equal(a.altura, png.readUInt32BE(20));
  assert.ok(a.tamanho > 0);
  assert.equal(prepararAnexos([png, png, png]).length, MAX_ANEXOS);
  assert.throws(() => prepararAnexos([png, png, png, png]), ImagemInvalida);
});

test("print: JPEG perde o EXIF/GPS e o tipo vem dos bytes, não do nome", () => {
  const original = jpegComExif(30, 20);
  assert.ok(original.includes(Buffer.from("GPSLatitude")));
  const a = prepararAnexo(original);
  assert.equal(a.mime, "image/jpeg");
  assert.equal(a.bytes.includes(Buffer.from("GPSLatitude")), false, "a localização saiu");
  assert.equal(a.bytes.includes(Buffer.from("Pixel")), false, "o aparelho saiu");
  assert.deepEqual([a.largura, a.altura], [30, 20]);
});

test("print: SVG, HTML, texto disfarçado, vazio e acima de 5 MB são recusados", () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  for (const ruim of [svg, Buffer.from("<html><script>1</script></html>"), Buffer.from("GIF89a....."), Buffer.alloc(0), Buffer.from("MZ executavel")]) {
    assert.throws(() => prepararAnexo(ruim), ImagemInvalida);
  }
  const grande = Buffer.concat([foto("salao.png"), Buffer.alloc(5 * 1024 * 1024)]);
  assert.throws(() => prepararAnexo(grande), ImagemInvalida);
});

test("print: dimensões absurdas são recusadas e o leitor de dimensões não explode com lixo", () => {
  assert.throws(() => prepararAnexo(jpegComExif(20000, 100)), ImagemInvalida);
  assert.equal(dimensoes(Buffer.from([0x89, 0x50]), "image/png"), null);
});
