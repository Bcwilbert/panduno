import { test } from "node:test";
import assert from "node:assert/strict";
import { dataPorExtenso, haQuantoTempo, iniciaisDaLoja, primeiroNome, saudacao } from "../src/lib/visual";
import { hrefSuporte } from "../src/lib/suporte";

test("saudação pela hora de Brasília", () => {
  assert.equal(saudacao(new Date("2026-11-28T11:00:00Z")), "Bom dia"); // 08h
  assert.equal(saudacao(new Date("2026-11-28T17:00:00Z")), "Boa tarde"); // 14h
  assert.equal(saudacao(new Date("2026-11-28T23:30:00Z")), "Boa noite"); // 20h30
  assert.equal(saudacao(new Date("2026-11-28T02:00:00Z")), "Boa noite"); // 23h do dia anterior em Brasília
});

test("data por extenso em português", () => {
  assert.equal(dataPorExtenso(new Date("2026-11-28T15:00:00Z")), "Sábado, 28 de novembro");
});

test("iniciais da loja pulam as ligações (de, da, e)", () => {
  assert.equal(iniciaisDaLoja("Cantina da Praça"), "CP");
  assert.equal(iniciaisDaLoja("Boteco do Porto"), "BP");
  assert.equal(iniciaisDaLoja("Sabor"), "S");
  assert.equal(primeiroNome("Ana Souza"), "Ana");
});

test("convite enviado há N dias", () => {
  const agora = new Date("2026-11-28T12:00:00Z");
  assert.equal(haQuantoTempo(new Date("2026-11-28T08:00:00Z"), agora), "hoje");
  assert.equal(haQuantoTempo(new Date("2026-11-27T08:00:00Z"), agora), "há 1 dia");
  assert.equal(haQuantoTempo(new Date("2026-11-26T08:00:00Z"), agora), "há 2 dias");
});

test("suporte: e-mail com assunto da loja, codificado", () => {
  const h = hrefSuporte("Cantina da Praça & Cia");
  assert.ok(h.startsWith("mailto:contato@panduno.com.br?subject="));
  assert.equal(decodeURIComponent(h.split("subject=")[1]), "Suporte Panduno — Cantina da Praça & Cia");
  assert.equal(decodeURIComponent(hrefSuporte().split("subject=")[1]), "Suporte Panduno");
});
