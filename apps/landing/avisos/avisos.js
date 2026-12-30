/* Botões "Baixar o vídeo". No celular, abrem o menu de compartilhar do aparelho já com o vídeo, para salvar na galeria.
   O navegador só abre esse menu logo depois do toque: por isso cada vídeo é carregado antes, assim que o cadastro é aceito.
   Sem menu, sem vídeo carregado ou se o navegador recusar, vale o link comum de baixar, que já está na página. */
(() => {
  'use strict';
  const TIPO = 'video/mp4';
  const aceita = (arquivo) => { try { return navigator.canShare({ files: [arquivo] }); } catch (e) { return false; } };
  // No computador, o menu de compartilhar não tem a opção de salvar o arquivo: ali o botão sempre baixa.
  if (!matchMedia('(pointer: coarse)').matches || !aceita(new File(['x'], 'teste.mp4', { type: TIPO }))) return;

  const botoes = [...document.querySelectorAll('[data-video]')];
  const cargas = new Map(); // botão: carga começada
  const arquivos = new Map(); // botão: vídeo pronto para o menu

  const carregando = (a, sim) => {
    a.querySelector('.btn__in').textContent = sim ? 'Carregando o vídeo…' : 'Baixar o vídeo';
    if (sim) a.setAttribute('aria-disabled', 'true'); else a.removeAttribute('aria-disabled');
  };
  async function buscar(a) {
    try {
      const res = await fetch(a.href, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(res.status);
      const arquivo = new File([await res.blob()], a.pathname.split('/').pop(), { type: TIPO });
      if (aceita(arquivo)) arquivos.set(a, arquivo);
    } catch (e) { /* não carregou: sobra o link comum */ }
    carregando(a, false);
  }
  const carregar = (a) => {
    if (!cargas.has(a)) cargas.set(a, buscar(a));
    return cargas.get(a);
  };

  // um de cada vez, na ordem da página: o primeiro fica pronto antes
  document.addEventListener('pnd:cadastro', async () => {
    botoes.forEach((a) => carregando(a, true));
    for (const a of botoes) await carregar(a);
  }, { once: true });

  botoes.forEach((a) => a.addEventListener('click', async (e) => {
    if (a.hasAttribute('aria-disabled')) { e.preventDefault(); carregar(a); return; } // tocou antes da hora: este passa na frente
    const arquivo = arquivos.get(a);
    if (!arquivo) return; // link comum
    e.preventDefault();
    try {
      await navigator.share({ files: [arquivo] }); // só o arquivo: com texto junto, o iPhone pode esconder "Salvar Vídeo"
    } catch (err) {
      // AbortError: a pessoa fechou o menu. InvalidStateError: o menu já está aberto (toque duplo).
      if (err.name === 'AbortError' || err.name === 'InvalidStateError') return;
      arquivos.delete(a); // o navegador recusou: este botão passa a baixar
      a.click();
    }
  }));
})();
