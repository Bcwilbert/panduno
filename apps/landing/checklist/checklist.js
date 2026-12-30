/* Formulário do checklist e dos avisos em vídeo (avisos/), que não tem a pergunta. Mesma validação, máscara e envio do formulário da
   página inicial (main.js), que não serve aqui porque depende do GSAP. */
(() => {
  'use strict';
  const f = document.querySelector('[data-form]');
  const status = document.querySelector('[data-form-status]');
  const pronto = document.querySelector('[data-pronto]');
  const tel = f.elements.whatsapp;
  const inputs = [...f.querySelectorAll('.field input')];
  const pergunta = document.querySelector('[data-pergunta]');
  const obrigado = document.querySelector('[data-obrigado]');
  let dados = null; // o cadastro aceito, só na memória desta página

  // quem já se cadastrou neste aparelho não vê a pergunta
  if (pergunta) try { pergunta.hidden = localStorage.getItem('pnd-cadastro') === 'sim'; } catch (err) { /* sem armazenamento: mostra */ }
  // ordem sorteada a cada visita: a primeira opção de uma lista costuma receber mais toques
  if (pergunta) pergunta.append(...[...pergunta.querySelectorAll('[data-resposta]')].map((b) => [Math.random(), b]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));

  const marca = (inp, bad) => {
    inp.closest('.field').classList.toggle('is-bad', bad);
    inp.setAttribute('aria-invalid', String(bad));
  };
  const manda = (corpo, opcoes) => fetch('https://panduno.center/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
    ...opcoes,
  });
  const say = (text) => { status.textContent = text; status.className = 'form__status' + (text ? ' is-err' : ''); };

  tel.addEventListener('input', () => {
    // o preenchimento automático traz o código do Brasil (+55, 0055 ou 55): fica só DDD + número.
    // Com 10 ou 11 dígitos, o 55 do começo é o DDD e não sai.
    const d = tel.value.replace(/^\s*\+55/, '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10})/, '').slice(0, 11);
    let out = d;
    if (d.length > 2) out = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 7) out = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    tel.value = out;
  });
  inputs.forEach((i) => i.addEventListener('input', () => marca(i, false)));

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (f.classList.contains('is-busy')) return;
    const digitos = tel.value.replace(/\D/g, '').length;
    // a API recusa nome e restaurante com menos de 2 letras
    inputs.forEach((i) => marca(i, i === tel ? digitos < 10 || digitos > 11 : i.value.trim().length < 2));
    const ruim = f.querySelector('.is-bad input');
    if (ruim) { ruim.focus(); return; }

    say('');
    f.classList.add('is-busy');
    dados = Object.fromEntries(new FormData(f));
    let ok = false;
    try { ok = (await manda(dados)).ok; } catch (err) { /* sem rede: cai na mensagem de erro abaixo */ }
    f.classList.remove('is-busy');
    if (!ok) { say('Não foi possível enviar agora. Tente de novo em instantes.'); return; }

    document.dispatchEvent(new CustomEvent('pnd:cadastro', { detail: f.elements.interesse.value })); // cookies.js
    try { localStorage.setItem('pnd-cadastro', 'sim'); } catch (err) { /* as ferramentas grátis pedem o contato de novo */ } // contato.js
    f.hidden = true;
    document.querySelectorAll('[data-ir]').forEach((a) => { a.hidden = true; }); // o que só serve antes do cadastro
    pronto.hidden = false;
    pronto.querySelector('[data-foco], [data-baixar]').focus();
  });

  // A resposta entra na central como outro cadastro da mesma pessoa. Não dispara pnd:cadastro:
  // o anúncio contaria a pessoa duas vezes. Se o envio falhar, agradece do mesmo jeito.
  if (pergunta) pergunta.addEventListener('click', (e) => {
    const botao = e.target.closest('[data-resposta]');
    if (!botao || pergunta.hidden) return;
    pergunta.hidden = true;
    obrigado.hidden = false;
    obrigado.focus({ preventScroll: true });
    // keepalive: o envio termina mesmo se a pessoa sair da página
    manda({ ...dados, interesse: botao.dataset.resposta }, { keepalive: true }).catch(() => {});
  });
})();
