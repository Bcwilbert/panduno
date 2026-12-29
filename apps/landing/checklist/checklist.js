/* Formulário do checklist. Mesma validação, máscara e envio do formulário da
   página inicial (main.js), que não serve aqui porque depende do GSAP. */
(() => {
  'use strict';
  const f = document.querySelector('[data-form]');
  const status = document.querySelector('[data-form-status]');
  const pronto = document.querySelector('[data-pronto]');
  const tel = f.elements.whatsapp;
  const inputs = [...f.querySelectorAll('.field input')];

  const marca = (inp, bad) => {
    inp.closest('.field').classList.toggle('is-bad', bad);
    inp.setAttribute('aria-invalid', String(bad));
  };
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
    let ok = false;
    try {
      const res = await fetch('https://panduno.center/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(f))),
      });
      ok = res.ok;
    } catch (err) { /* sem rede: cai na mensagem de erro abaixo */ }
    f.classList.remove('is-busy');
    if (!ok) { say('Não foi possível enviar agora. Tente de novo em instantes.'); return; }

    document.dispatchEvent(new CustomEvent('pnd:cadastro', { detail: f.elements.interesse.value })); // cookies.js
    try { localStorage.setItem('pnd-cadastro', 'sim'); } catch (err) { /* as ferramentas grátis pedem o contato de novo */ } // contato.js
    f.hidden = true;
    pronto.hidden = false;
    pronto.querySelector('[data-baixar]').focus();
  });
})();
