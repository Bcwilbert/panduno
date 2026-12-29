/* Calculadora do Prato. A conta é toda local: os números do prato não saem do aparelho.
   quantoSobra e numero foram comparadas com a planilha do Kit Preço Certo. Se as taxas do iFood mudarem, mude aqui, na página e na planilha. */
(() => {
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
const $ = id => document.getElementById(id);
const reais = v => (v < 0 ? '– ' : '') + 'R$\u00a0' + Math.abs(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
let liberado = false;

function ler() {
  const d = {}, ruins = [];
  document.querySelectorAll('[data-n]').forEach(e => { d[e.id] = numero(e.value); const ruim = Number.isNaN(d[e.id]); e.removeAttribute('aria-invalid'); if (ruim) { e.setAttribute('aria-invalid', 'true'); ruins.push(e); } });
  if ($('plano').value) d.comissao = Number($('plano').value);
  return { d, ruins };
}
// Mostra o resultado, ou o que falta. Devolve o primeiro campo com problema.
function calcular() {
  const { d, ruins } = ler(), falta = (id, texto, campo) => { $(id).textContent = texto; $(id).hidden = false; $(campo).setAttribute('aria-invalid', 'true'); $('saida').hidden = true; return $(campo); };
  ['erro-preco', 'erro-comissao', 'erro-numero'].forEach(id => { $(id).hidden = true; });
  if (ruins.length) return falta('erro-numero', 'Use só números. Exemplo: 22,90.', ruins[0].id);
  if (!$('plano').value && d.comissao === null) return falta('erro-comissao', 'Digite a comissão do aplicativo. Se não tiver, digite 0.', 'comissao');
  const r = quantoSobra(d);
  if (r.erro === 'preco') return falta('erro-preco', 'Digite o preço do prato. Exemplo: 22,90.', 'balcao');
  if (r.erro === 'taxas') return falta('erro-numero', 'As taxas somadas passam de 100%. Confira os números.', 'imposto');
  if (liberado) mostrar(d, r);
  return null;
}
function mostrar(d, r) {
  const prato = $('prato').value.trim() || 'prato', canal = $('plano').value ? 'iFood' : 'aplicativo', no = 'No ' + canal;
  const lados = [r.balcao && ['Balcão', r.balcao], [canal === 'iFood' ? 'iFood' : 'Aplicativo', r.app]].filter(Boolean);
  $('titulo').textContent = r.semCusto ? 'Fica depois das taxas' : $('prato').value.trim() ? `O que sobra de cada ${prato}` : 'O que sobra de cada venda';
  const placar = $('placar'); placar.replaceChildren(...lados.map(([nome, v], i) => {
    const c = document.createElement('div'), a = document.createElement('span'), b = document.createElement('strong'); a.textContent = nome; b.textContent = reais(v.sobra);
    if (v.sobra < 0) c.className = 'falta'; else if (lados.length > 1 && v.sobra < lados[1 - i][1].sobra) c.className = 'menor'; c.append(a, b); return c; }));
  const frases = [], perde = lados.some(l => l[1].sobra < 0);
  if (r.balcao && r.balcao.sobra < 0) frases.push(`No balcão, cada ${prato} tira ${reais(-r.balcao.sobra)} do seu bolso.`);
  if (r.app.sobra < 0) frases.push(`${no}, cada ${prato} tira ${reais(-r.app.sobra)} do seu bolso.`);
  if (!frases.length && r.balcao) frases.push(r.diferenca > 0 ? `${no}, cada ${prato} deixa ${reais(r.diferenca)} a menos que no balcão. Em 10 vendas, são ${reais(r.diferenca * 10)}.`
    : r.diferenca < 0 ? `${no}, cada ${prato} deixa ${reais(-r.diferenca)} a mais que no balcão.` : 'Os dois deixam o mesmo valor.');
  if (!frases.length) frases.push(`${no}, cada ${prato} deixa ${reais(r.app.sobra)}.`);
  $('frase').textContent = frases.join(' ');
  $('depois').textContent = r.semCusto ? 'Ainda falta descontar os ingredientes. Quando souber o custo, digite acima.' : perde ? 'Isso antes de pagar aluguel, salários e luz.' : 'Aluguel, salários, luz e o seu lucro ainda saem daí.';
  const t = $('resultado').querySelector('table'), linhas = [['Preço', 'preco', 1], ['Embalagem', 'embalagem', -1], ...(r.semCusto ? [] : [[`Ingredientes${d.perda ? `, com ${String(d.perda).replace('.', ',')}% de perda` : ''}`, 'comida', -1]]), ['Imposto e taxas', 'taxas', -1], [r.semCusto ? 'Fica' : 'Sobra', 'sobra', 1]];
  const cel = (tag, texto, escopo) => { const c = document.createElement(tag); c.textContent = texto; if (escopo) c.scope = escopo; return c; };
  t.tHead.rows[0].replaceChildren(cel('th', 'A conta, em reais', 'col'), ...lados.map(l => cel('th', l[0], 'col')));
  t.tBodies[0].replaceChildren(...linhas.map(([nome, k, sinal]) => { const tr = document.createElement('tr'); tr.append(cel('th', nome, 'row'), ...lados.map(([, v]) => cel('td', reais(v[k] ? sinal * v[k] : 0).replace('R$\u00a0', '')))); return tr; }));
  $('usado').textContent = r.mesmoPreco ? `Usei o mesmo preço nos dois. Se o do ${canal} é outro, preencha acima.` : ''; $('usado').hidden = !r.mesmoPreco;
  $('kit-titulo').textContent = r.semCusto ? 'Não sabe quanto custa o prato?' : perde ? 'Quanto cobrar para não perder?' : 'E isso paga as contas do mês?';
  $('kit-texto').textContent = r.semCusto ? 'No Kit Preço Certo, você digita o preço da compra e quanto vai de cada ingrediente. A planilha soma o custo e mostra quanto cobrar, no balcão e no iFood.'
    : 'O Kit Preço Certo junta aluguel, salários e o lucro que você quer. Ele mostra o preço mínimo e o preço sugerido de até 30 pratos, no balcão e no iFood.';
  $('saida').hidden = false;
}
$('plano').addEventListener('change', () => { $('outro').hidden = !!$('plano').value; if (!$('plano').value) document.querySelector('details.taxas').open = true; });
$('calculadora').addEventListener('input', () => { if (liberado) calcular(); });
$('calculadora').addEventListener('submit', e => {
  e.preventDefault();
  let ruim = calcular();
  if (ruim && ruim.closest('details')) ruim.closest('details').open = true;
  if (!liberado) {
    const semContato = pndContato.falta(); ruim ??= semContato;
    if (ruim) return ruim.focus();
    pndContato.enviar();
    liberado = true; calcular();
  }
  if (ruim) return ruim.focus();
  $('resultado').focus({ preventScroll: true }); $('resultado').scrollIntoView();
});
$('outra').addEventListener('click', () => {
  ['prato', 'balcao', 'app', 'ingredientes', 'embBalcao', 'embApp'].forEach(k => { $(k).value = ''; }); $('saida').hidden = true; $('prato').focus({ preventScroll: true }); $('calculadora').scrollIntoView();
});
})();
