import { test } from "node:test";
import assert from "node:assert/strict";
import { documentoValido, emailValido, mascaraDocumento, mascaraTelefone, telefoneValido } from "./documentos";

test("máscara do telefone: celular e fixo", () => {
  assert.equal(mascaraTelefone("68999991234"), "(68) 99999-1234");
  assert.equal(mascaraTelefone("6832231234"), "(68) 3223-1234");
  assert.equal(mascaraTelefone("68abc9"), "(68) 9");
  assert.ok(telefoneValido("(68) 99999-1234"));
  assert.ok(!telefoneValido("(68) 89999-1234"));
  assert.ok(!telefoneValido("(68) 9999"));
});

test("documento: CPF até 11 dígitos, CNPJ a partir do 12º", () => {
  assert.equal(mascaraDocumento("52998224725"), "529.982.247-25");
  assert.equal(mascaraDocumento("529982247251"), "52.998.224/7251");
  assert.equal(mascaraDocumento("11222333000181"), "11.222.333/0001-81");
  assert.ok(documentoValido("529.982.247-25"));
  assert.ok(documentoValido("11.222.333/0001-81"));
  assert.ok(documentoValido(""));
  assert.ok(!documentoValido("111.111.111-11"));
  assert.ok(!documentoValido("11.222.333/0001-82"));
  assert.ok(!documentoValido("1234"));
});

test("e-mail", () => {
  assert.ok(emailValido("dono@restaurante.com.br"));
  assert.ok(!emailValido("dono@restaurante"));
  assert.ok(!emailValido("dono.restaurante.com"));
});
