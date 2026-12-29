/* Nome e WhatsApp das ferramentas grátis (Calculadora do Prato e Resposta Certa).
   Só saem do aparelho os campos com name: nome, WhatsApp, interesse e códigos do anúncio (origem.js).
   A ferramenta funciona mesmo se o envio falhar; o próximo clique tenta de novo. */
const pndContato = (() => {
  'use strict';
  const CHAVE = 'pnd-cadastro'; // guarda só "sim", nunca o nome ou o número; checklist.js também grava
  const $ = (id) => document.getElementById(id);
  const f = document.querySelector('[data-form]');
  let feito = false, indo = false, pendente = null;
  try { feito = localStorage.getItem(CHAVE) === 'sim'; } catch (e) { /* sem armazenamento: pede de novo na próxima visita */ }

  const esconder = () => document.querySelectorAll('[data-contato]').forEach((e) => { e.hidden = true; });
  if (feito) esconder();

  // mesma regra do checklist: tira o +55 e exige DDD e número
  const zap = () => $('whatsapp').value.replace(/^\s*\+55/, '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10})/, '');
  ['nome', 'whatsapp'].forEach((id) => $(id).addEventListener('input', () => { $('erro-' + id).hidden = true; $(id).removeAttribute('aria-invalid'); }));

  // devolve o primeiro campo com problema, ou null
  function falta() {
    if (feito) return null;
    const ruins = [['nome', $('nome').value.trim().length < 2], ['whatsapp', zap().length < 10 || zap().length > 11]]
      .filter(([id, ruim]) => { $('erro-' + id).hidden = !ruim; $(id).setAttribute('aria-invalid', String(ruim)); return ruim; });
    return ruins.length ? $(ruins[0][0]) : null;
  }

  async function tentar() {
    if (!pendente || indo) return;
    indo = true;
    try {
      const res = await fetch('https://panduno.center/api/leads', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: pendente, keepalive: true,
      });
      if (res.ok) {
        pendente = null;
        try { localStorage.setItem(CHAVE, 'sim'); } catch (e) { /* pede de novo na próxima visita */ }
        document.dispatchEvent(new CustomEvent('pnd:cadastro', { detail: f.elements.interesse.value })); // cookies.js
      }
    } catch (e) { /* sem rede: o próximo clique tenta de novo */ }
    indo = false;
  }
  document.addEventListener('click', (e) => { if (e.target.closest('button, a')) tentar(); });

  function enviar() {
    if (feito) return;
    pendente = JSON.stringify({ ...Object.fromEntries(new FormData(f)), whatsapp: zap() });
    feito = true; // vale para esta visita; a próxima só pula o cadastro se o envio tiver dado certo
    esconder();
    tentar();
  }
  return { falta, enviar };
})();
