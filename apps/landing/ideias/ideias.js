/* Páginas de ideias em teste: o toque em "Quero ser avisado" mostra os campos, e o cadastro vai para a central.
   Quem já se cadastrou em outra página vê o formulário do mesmo jeito: só conta quem envia. */
(() => {
  'use strict';
  const abrir = document.querySelector('[data-abrir]');
  const f = document.querySelector('[data-form]');
  const status = document.querySelector('[data-form-status]');
  const pronto = document.querySelector('[data-pronto]');
  const { nome, whatsapp, interesse } = f.elements;

  // mesma regra do checklist: tira o +55 e exige DDD e número
  const zap = () => whatsapp.value.replace(/^\s*\+55/, '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10})/, '');
  const marca = (campo, ruim) => {
    campo.closest('.field').classList.toggle('is-bad', ruim);
    campo.setAttribute('aria-invalid', String(ruim));
  };
  const diz = (texto) => { status.textContent = texto; status.className = 'form__status' + (texto ? ' is-err' : ''); };

  abrir.addEventListener('click', () => {
    if (abrir.hidden) return;
    abrir.hidden = true;
    f.hidden = false;
    nome.focus();
    // arquivo vazio: o registro do servidor conta os toques. Sem cookie e fora do pixel.
    fetch('toque.txt', { cache: 'no-store', credentials: 'omit', keepalive: true }).catch(() => {});
  });

  [nome, whatsapp].forEach((campo) => campo.addEventListener('input', () => marca(campo, false)));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (f.classList.contains('is-busy')) return;
    marca(nome, nome.value.trim().length < 2);
    marca(whatsapp, zap().length < 10 || zap().length > 11);
    const ruim = f.querySelector('.is-bad input');
    if (ruim) { ruim.focus(); return; }

    diz('');
    f.classList.add('is-busy');
    let ok = false;
    try {
      const res = await fetch('https://panduno.center/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), whatsapp: zap() }),
      });
      ok = res.ok;
    } catch (err) { /* sem rede: cai na mensagem de erro abaixo */ }
    f.classList.remove('is-busy');
    if (!ok) { diz('Não foi possível enviar agora. Tente de novo em instantes.'); return; }

    // cookies.js: um Lead por envio, com o nome da ideia
    document.dispatchEvent(new CustomEvent('pnd:cadastro', { detail: interesse.value.replace('Ideia: ', '') }));
    try { localStorage.setItem('pnd-cadastro', 'sim'); } catch (err) { /* a calculadora pede o contato de novo */ } // contato.js
    f.closest('.ideia__caixa').hidden = true;
    pronto.hidden = false;
    pronto.focus();
  });
})();
