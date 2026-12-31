// node infra/landing/test_conta.mjs
// Confere a conta de "Agora faça a do seu prato", da página do Kit Preço Certo, e se ela continua igual à Calculadora do Prato.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const le = (arquivo) => readFileSync(new URL(`../../apps/landing/${arquivo}`, import.meta.url), 'utf8');
const conta = le('preco-certo/conta.js');
const { contaCurta, exemplo, PADRAO } = vm.runInNewContext(`${conta}; ({ contaCurta, exemplo, PADRAO })`);

// os três exemplos, linha por linha, como na planilha à venda
const ESPERADO = { //    comida  taxas  antes contas resultado
  'xbacon ifood': [8.87, 6.92, 5.31, 9.76, -4.45],
  'xbacon balcao': [8.87, 1.49, 12.24, 9.76, 2.48],
  'pizza ifood': [17.34, 18.09, 21.47, 19.07, 2.4],
  'pizza balcao': [17.34, 3.24, 28.82, 19.07, 9.75],
  'marmita ifood': [5.78, 5.71, 5.61, 6.36, -0.75],
  'marmita balcao': [5.78, 1.03, 7.89, 6.36, 1.53],
};
for (const [caso, esperado] of Object.entries(ESPERADO)) {
  const [prato, canal] = caso.split(' ');
  const { comida, taxas, antes, contas, resultado } = contaCurta(canal, exemplo(prato, canal));
  assert.deepEqual([comida, taxas, antes, contas, resultado], esperado, caso);
}

// o que a pessoa pode digitar
const xbacon = (mudou) => contaCurta('ifood', { ...exemplo('xbacon', 'ifood'), ...mudou });
for (const preco of ['22,90', '22.90', 'R$ 22,90']) assert.equal(xbacon({ preco }).resultado, -4.45, preco);
for (const contas of ['15400', '15.400', '15.400,00']) assert.equal(xbacon({ contas }).resultado, -4.45, contas);
for (const campo of ['preco', 'ingredientes', 'embalagem', 'contas', 'compras']) {
  assert.equal(xbacon({ [campo]: '' }).falta, campo);
  for (const ruim of ['abc', '-5', '22,90 reais', '1e3']) assert.equal(xbacon({ [campo]: ruim }).erro, campo, `${campo}: ${ruim}`);
}
for (const campo of ['preco', 'ingredientes', 'compras']) assert.equal(xbacon({ [campo]: '0' }).falta, campo);
assert.equal(xbacon({ embalagem: '0' }).resultado, -2.65);
assert.equal(xbacon({ contas: '0' }).resultado, 5.31);
assert.equal(xbacon({ compras: '13.000' }).contas, 10.51); // 8,87 × 15.400 ÷ 13.000: a divisão não é arredondada no meio do caminho

// a mesma conta e as mesmas taxas da Calculadora do Prato
const calculadora = le('calculadora-do-prato/calculadora.js');
for (const nome of ['quantoSobra', 'numero']) {
  const trecho = (js) => js.match(new RegExp(`^function ${nome}\\(.*?^}$`, 'ms'))[0];
  assert.equal(trecho(conta), trecho(calculadora), `${nome} ficou diferente da calculadora`);
}
const pagina = le('calculadora-do-prato/index.html');
for (const taxa of ['imposto', 'cartao', 'pagamento', 'cupons', 'perda']) {
  assert.equal(pagina.match(new RegExp(`id="${taxa}"[^>]* value="([^"]*)"`))[1].replace(',', '.'), String(PADRAO[taxa]), taxa);
}
assert.equal(pagina.match(/<select id="plano"><option value="(\d+)"/)[1], String(PADRAO.comissao), 'comissão');

console.log('conta do Kit Preço Certo: tudo certo');
