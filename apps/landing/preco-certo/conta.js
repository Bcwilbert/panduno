/* A conta de "Agora faça a do seu prato". É toda local: os números do prato não saem do aparelho.
   quantoSobra e numero são cópias exatas das de /calculadora-do-prato/calculadora.js, para as duas páginas nunca darem
   resultados diferentes. Mudou uma taxa ou a conta lá? Mude aqui também. Quem confere: node infra/landing/test_conta.mjs */
function quantoSobra(d) {
  // Arredonda em centavos como a planilha: 0,5 centavo sobe, sem o erro de conta do computador.
  const centavos = x => Math.sign(x) * Math.round(Number((Math.abs(x) * 100).toFixed(6))) / 100;
  const v = k => Number(d[k]) || 0;                                    // vazio conta como zero, como na planilha
  if (!(v('balcao') > 0) && !(v('app') > 0)) return { erro: 'preco' };
  const taxa = { balcao: (v('imposto') + v('cartao')) / 100, app: (v('imposto') + v('comissao') + v('pagamento') + v('cupons')) / 100 };
  if (taxa.balcao >= 1 || taxa.app >= 1) return { erro: 'taxas' };

  const semCusto = !(v('ingredientes') > 0), mesmoPreco = !(v('app') > 0);
  const comida = semCusto ? 0 : centavos(v('ingredientes') * (1 + v('perda') / 100));
  const venda = (preco, embalagem, t) => { const taxas = centavos(preco * t); return { preco, embalagem, comida, taxas, sobra: centavos(preco - embalagem - comida - taxas) }; };
  const app = venda(mesmoPreco ? v('balcao') : v('app'), v('embApp'), taxa.app);
  if (!(v('balcao') > 0)) return { balcao: null, app, semCusto, mesmoPreco: false };
  const balcao = venda(v('balcao'), v('embBalcao'), taxa.balcao);

  return { balcao, app, semCusto, mesmoPreco, diferenca: centavos(balcao.sobra - app.sobra) };
}
function numero(t) {
  let s = String(t ?? '').replace(/[R$%\s]/gi, '');
  if (!s) return null;
  s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/\.(?=\d{3}(\D|$))/g, '');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : NaN;
}

// as mesmas taxas que a calculadora já traz preenchidas, em %
const PADRAO = { imposto: 4, cartao: 2.5, comissao: 23, pagamento: 3.2, cupons: 0, perda: 5 };
const CAMPOS = ['preco', 'ingredientes', 'embalagem', 'contas', 'compras'];
// a lanchonete inventada que já vem na planilha: [preço, embalagem] em cada canal
const MES = { contas: '15.400', compras: '14.000' };
const EXEMPLOS = {
  xbacon: { ingredientes: '8,45', ifood: ['22,90', '1,80'], balcao: ['22,90', '0,30'] },
  pizza: { ingredientes: '16,51', ifood: ['59,90', '3,00'], balcao: ['49,90', '0,50'] },
  marmita: { ingredientes: '5,50', ifood: ['18,90', '1,80'], balcao: ['15,90', '1,20'] },
};
function exemplo(prato, canal) {
  const { ingredientes, [canal]: [preco, embalagem] } = EXEMPLOS[prato];
  return { preco, ingredientes, embalagem, ...MES };
}

// canal: 'ifood' ou 'balcao'. campos: o que a pessoa digitou. Devolve a conta, { erro: campo } ou { falta: campo }
function contaCurta(canal, campos) {
  const n = Object.fromEntries(CAMPOS.map((k) => [k, numero(campos[k])]));
  const erro = CAMPOS.find((k) => Number.isNaN(n[k]));
  if (erro) return { erro };
  // zero vale na embalagem e nas contas do mês; nos outros é o mesmo que vazio
  const falta = CAMPOS.find((k) => n[k] === null || (n[k] === 0 && k !== 'embalagem' && k !== 'contas'));
  if (falta) return { falta };
  const centavos = (x) => Math.sign(x) * Math.round(Number((Math.abs(x) * 100).toFixed(6))) / 100;
  const { app, balcao } = quantoSobra({ ...PADRAO, ingredientes: n.ingredientes,
    ...(canal === 'ifood' ? { app: n.preco, embApp: n.embalagem } : { balcao: n.preco, embBalcao: n.embalagem }) });
  const { comida, taxas, sobra } = canal === 'ifood' ? app : balcao;
  const contas = centavos(comida * n.contas / n.compras);
  return { comida, taxas, antes: sobra, contas, resultado: centavos(sobra - contas) };
}
