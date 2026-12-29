/* De qual anúncio a pessoa veio. O anúncio abre o site com códigos no endereço (utm_source=meta&...).
   Aqui eles passam para os links internos, os formulários e o botão de compra. Nada é gravado no aparelho. */
(() => {
  'use strict';
  const busca = new URLSearchParams(location.search);
  // mesma regra da central (apps/admin/src/lib/origem.ts): o que foge dela é descartado
  const codigos = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']
    .map((nome) => [nome, busca.get(nome)])
    .filter(([, valor]) => /^[a-z0-9_-]{1,80}$/.test(valor || ''));
  if (!codigos.length) return;

  document.querySelectorAll('a[href^="/"]:not([download])').forEach((a) => {
    const url = new URL(a.href);
    codigos.forEach(([nome, valor]) => url.searchParams.set(nome, valor));
    a.href = url.pathname + url.search + url.hash;
  });
  // Venda aberta: a Stripe mostra na compra a campanha e a peça, como f1-checklist_a1-abertura. Ela aceita letra,
  // número, hífen e sublinhado, até 200 caracteres: dois códigos de 80 cabem.
  const anuncio = ['utm_campaign', 'utm_content'].map((nome) => new Map(codigos).get(nome)).filter(Boolean).join('_');
  if (anuncio) document.querySelectorAll('a[href^="https://buy.stripe.com/"]').forEach((a) => {
    const url = new URL(a.href);
    url.searchParams.set('client_reference_id', anuncio);
    a.href = url.href;
  });
  document.querySelectorAll('[data-form]').forEach((f) => {
    codigos.forEach(([name, value]) => f.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
  });
})();
