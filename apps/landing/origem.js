/* De qual anúncio a pessoa veio. O anúncio abre o site com códigos no endereço (utm_source=meta&...).
   Aqui eles passam para os links internos e para os formulários. Nada é gravado no aparelho. */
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
  document.querySelectorAll('[data-form]').forEach((f) => {
    codigos.forEach(([name, value]) => f.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
  });
})();
