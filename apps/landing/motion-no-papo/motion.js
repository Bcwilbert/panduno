/* Vídeos da página do Motion no Papo. Sem JavaScript, o <noscript> de cada vídeo mostra a capa e os controles do navegador.
   Tocam sem som quando aparecem na tela e param quando saem. preload="none": só baixam ao tocar. */
(() => {
  'use strict';
  const calmo = matchMedia('(prefers-reduced-motion: reduce)');
  const poupa = matchMedia('(prefers-reduced-data: reduce)');
  // pediu menos movimento ou economia de dados: nada toca sozinho
  const sozinho = () => !calmo.matches && !poupa.matches && !(navigator.connection && navigator.connection.saveData);
  const TOCAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';
  const PAUSAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
  const SOM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9zM15 8.5v7a4 4 0 0 0 0-7zM15 4v2a6.5 6.5 0 0 1 0 12v2a8.5 8.5 0 0 0 0-16z"/></svg>';
  const cria = (classe) => Object.assign(document.createElement('button'), { type: 'button', className: 'v-btn ' + classe });
  const mudos = []; // desliga o som de cada vídeo

  document.querySelectorAll('[data-video]').forEach((caixa) => {
    const v = caixa.querySelector('video');
    const nome = v.getAttribute('aria-label') || 'Vídeo da foto';
    const toca = cria('v-toca');
    let pausou = false; // a pessoa pausou: não volta a tocar sozinho
    v.muted = true;
    caixa.append(toca);

    const tocar = () => { v.play().catch(() => { /* o navegador não deixou, ou o vídeo não carregou: ficam a capa e o botão */ }); };
    const mostra = () => {
      caixa.classList.toggle('is-parado', v.paused);
      toca.innerHTML = v.paused ? TOCAR : PAUSAR;
      toca.setAttribute('aria-label', (v.paused ? 'Tocar: ' : 'Pausar: ') + nome);
    };
    v.addEventListener('play', mostra);
    v.addEventListener('pause', mostra);
    mostra();
    toca.addEventListener('click', () => {
      pausou = !v.paused;
      if (pausou) v.pause(); else tocar();
    });

    let mudo = () => {};
    if (caixa.dataset.video !== 'mudo') {
      const som = cria('v-som');
      const escreve = () => {
        som.innerHTML = SOM + (v.muted ? 'Ligar o som' : 'Desligar o som');
        som.setAttribute('aria-label', `${v.muted ? 'Ligar o som' : 'Desligar o som'}: ${nome}`);
      };
      mudo = () => { v.muted = true; escreve(); };
      mudos.push(mudo);
      escreve();
      caixa.append(som);
      som.addEventListener('click', () => {
        const liga = v.muted;
        mudos.forEach((m) => m());
        if (!liga) return;
        v.muted = false;
        v.currentTime = 0;
        pausou = false;
        escreve();
        tocar();
      });
    }

    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) { v.pause(); mudo(); } else if (!pausou && sozinho()) tocar();
    }, { threshold: 0.35 }).observe(v);
  });
})();
