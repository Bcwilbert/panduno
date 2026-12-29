/* Resposta Certa. Monta o comando no aparelho: o que a pessoa escreve sobre o cliente não é enviado. */
(() => {
const comando = {"texto":"Um cliente escreveu: \"{escreveu}\" O que aconteceu: {aconteceu}. Escreva uma resposta curta e educada, dizendo o que vamos fazer.\nO que vamos fazer: {solucao}. Não prometa nada além disso.\nDiga o que deu errado, para o cliente ver que eu li. Peça desculpa uma vez, sem culpar o cliente nem o entregador. Não use \"ocorrido\", \"transtorno\" nem \"lamentamos\". Use no máximo 45 palavras, porque o iFood aceita até 300 caracteres.","campos":[{"id":"escreveu","rotulo":"O que o cliente escreveu, sem o nome","colchete":"cole aqui"},{"id":"aconteceu","rotulo":"O que aconteceu","colchete":"explique"},{"id":"solucao","rotulo":"O que você vai fazer","colchete":"sua solução"}]}, umExemplo = {"escreveu":"Pedi refrigerante zero e veio o normal. Não posso tomar açúcar.","aconteceu":"as latas ficam na mesma prateleira e quem separou pegou a errada","solucao":"guardar as latas zero em outra prateleira e conferir a bebida antes de fechar a sacola"};
function montar(valores) {
  return comando.texto.replace(/\{(\w+)\}/g, (_, k) => valores[k].trim() || `[${comando.campos.find(x => x.id === k).colchete}]`)
    .replace(/([.!?])\.(?=\s|$)/g, '$1');
}
const $ = id => document.getElementById(id);
let liberado = false;
const valores = () => Object.fromEntries(comando.campos.map(c => [c.id, $(c.id).value]));
// O que falta aparece em amarelo, entre colchetes. O que a pessoa escreveu aparece em verde.
function pintar() {
  const v = valores(), alvo = $('comando'); alvo.textContent = ''; $('aviso').hidden = true;
  comando.texto.split(/(\{\w+\})/).forEach(p => {
    const c = p[0] === '{' && comando.campos.find(x => x.id === p.slice(1, -1));
    if (!c) return alvo.append(p);
    const m = document.createElement('mark'), t = v[c.id].trim(); m.textContent = t || `[${c.colchete}]`; if (t) m.className = 'ok'; alvo.append(m);
  });
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch {}
  const t = document.createElement('textarea'); t.value = texto; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(t); t.focus({ preventScroll: true }); t.select(); t.setSelectionRange(0, texto.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch {} t.remove(); return ok;
}
$('copiar').addEventListener('click', async e => {
  const v = valores(), falta = comando.campos.filter(c => !v[c.id].trim()), ok = await copiar(montar(v)), b = $('copiar'), aviso = $('aviso');
  aviso.hidden = false; aviso.classList.toggle('falta', !ok || falta.length > 0);
  if (!ok) { getSelection().selectAllChildren($('comando')); aviso.firstElementChild.textContent = 'Este navegador não deixou copiar sozinho. O comando ficou marcado: segure o dedo nele e toque em Copiar.'; return; }
  b.firstElementChild.textContent = 'Copiado'; b.classList.add('feito'); clearTimeout(b.t); b.t = setTimeout(() => { b.firstElementChild.textContent = 'Copiar comando'; b.classList.remove('feito'); }, 5000);
  aviso.firstElementChild.textContent = falta.length ? `Copiado, mas ainda falta: ${falta.map(c => c.rotulo.toLowerCase()).join('; ')}. Preencha acima e copie de novo, ou troque os colchetes depois de colar.`
    : 'Copiado. Abra a sua IA, segure o dedo na caixa de mensagem, toque em Colar e envie.';
});
$('exemplo').addEventListener('click', () => { for (const k in umExemplo) $(k).value = umExemplo[k]; if (liberado) pintar(); $(comando.campos[0].id).focus({ preventScroll: true }); });
$('formulario').addEventListener('input', () => { if (liberado) pintar(); });
$('formulario').addEventListener('submit', e => {
  e.preventDefault();
  if (!liberado) {
    const ruim = pndContato.falta(); if (ruim) return ruim.focus();
    pndContato.enviar();
    liberado = true;
  }
  pintar(); $('saida').hidden = false; $('resultado').focus({ preventScroll: true }); $('resultado').scrollIntoView();
});
})();
