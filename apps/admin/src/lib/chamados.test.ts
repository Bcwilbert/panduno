import { test } from "node:test";
import assert from "node:assert/strict";
import { codigoDoChamado, infoStatus, resumirAparelho, statusValido, termoDeBusca, tituloDoChamado, validarTextoDaEquipe } from "./chamados";
import { MATRIZ, podeEditar, podeVer, ROLES } from "./permissoes";

test("código legível do chamado", () => {
  assert.equal(codigoDoChamado(7), "SUP-0007");
  assert.equal(codigoDoChamado(1234), "SUP-1234");
  assert.equal(codigoDoChamado(10001), "SUP-10001");
});

test("status: só os quatro conhecidos; desconhecido cai em Aberto na tela", () => {
  for (const s of ["ABERTO", "EM_ANDAMENTO", "RESPONDIDO", "RESOLVIDO"]) assert.equal(statusValido(s), true);
  for (const s of ["", "aberto", "FECHADO", null, 3]) assert.equal(statusValido(s), false);
  assert.equal(infoStatus("RESOLVIDO").rotulo, "Resolvido");
  assert.equal(infoStatus("XYZ").rotulo, "Aberto");
});

test("resposta da equipe: vazia ou longa demais é recusada", () => {
  assert.throws(() => validarTextoDaEquipe("   "));
  assert.throws(() => validarTextoDaEquipe(undefined));
  assert.throws(() => validarTextoDaEquipe("a".repeat(5001)));
  assert.equal(validarTextoDaEquipe("  Oi\r\ntudo bem?  "), "Oi\ntudo bem?");
});

test("busca: curingas do LIKE são tratados como texto", () => {
  assert.equal(termoDeBusca("  loja "), "%loja%");
  assert.equal(termoDeBusca("100%_x\\y"), "%100\\%\\_x\\\\y%");
});

test("título e aparelho", () => {
  assert.equal(tituloDoChamado("Agenda", "x"), "Agenda");
  assert.equal(tituloDoChamado(null, "Linha um\nlinha dois"), "Linha um");
  assert.equal(tituloDoChamado(null, ""), "(sem texto)");
  assert.equal(resumirAparelho(null), "—");
  assert.equal(resumirAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"), "iPhone/iPad · Safari");
  assert.equal(resumirAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0"), "Windows · Edge");
  assert.equal(resumirAparelho("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"), "Android · Chrome");
});

test("permissão: todo perfil da central vê e responde chamados", () => {
  for (const r of ROLES) {
    assert.equal(podeVer(r, "chamados"), true, r);
    assert.equal(podeEditar(r, "chamados"), true, r);
    assert.equal(MATRIZ[r].chamados, "tudo");
  }
});
