/* Página do Motion no Papo. Sem este arquivo nada some: os vídeos abrem pelo link, o pedido aparece inteiro
   e o vídeo da primeira tela toca sozinho, pelo próprio HTML. */
(() => {
  'use strict';
  const $ = (seletor, em = document) => em.querySelector(seletor);
  const cria = (tag, props) => Object.assign(document.createElement(tag), props);
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // pediu menos movimento ou economia de dados: nada toca sozinho
  const sozinho = !calmo && !matchMedia('(prefers-reduced-data: reduce)').matches && !(navigator.connection && navigator.connection.saveData);

  /* ---------- Aviso de cookies: vai para o pé da primeira tela ---------- */
  const aviso = $('body > .cookies');
  if (aviso) $('.capa').append(aviso);

  /* ---------- Vídeos: no máximo dois rodando, sempre mudos. O som só existe na janela grande ---------- */
  const TOCAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';
  const PAUSAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
  const SOM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9zM15 8.5v7a4 4 0 0 0 0-7zM15 4v2a6.5 6.5 0 0 1 0 12v2a8.5 8.5 0 0 0 0-16z"/></svg>';
  const FECHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.6 4.2 6.4 6.4 6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z"/></svg>';

  const janela = cria('dialog', { className: 'sala', innerHTML: `<button type="button">${FECHAR}Fechar</button><video controls playsinline></video><div class="sala__pedido"><h2></h2><p></p></div>` });
  const grande = $('video', janela);
  const bilhete = $('.sala__pedido', janela);
  document.body.append(janela);
  $('button', janela).addEventListener('click', () => janela.close());
  janela.addEventListener('click', (e) => { if (e.target === janela) janela.close(); });
  janela.addEventListener('close', () => { grande.pause(); grande.removeAttribute('src'); grande.load(); escolhe(); });

  const enderecoDe = (link) => new URL(link.href).pathname; // o origem.js põe os códigos do anúncio no link
  const nomeDe = (link) => {
    const capa = $('img', link);
    const video = $('video[aria-label]', link);
    return capa ? capa.alt : (video || link).getAttribute('aria-label') || link.textContent;
  };

  // tocar num vídeo abre ele grande, do começo e com som. No painel, o trecho do pedido vem junto
  document.querySelectorAll('.tv a, .painel a').forEach((link) => {
    const nome = nomeDe(link);
    link.addEventListener('click', (e) => {
      if (!janela.showModal || e.metaKey || e.ctrlKey || e.shiftKey) return; // o link abre o arquivo
      e.preventDefault();
      const trecho = $('blockquote', link.parentElement);
      bilhete.hidden = !trecho;
      if (trecho) { $('h2', bilhete).textContent = nome; $('p', bilhete).textContent = trecho.textContent; }
      janela.setAttribute('aria-label', nome);
      grande.setAttribute('aria-label', nome);
      grande.poster = enderecoDe(link).replace('.mp4', '.webp');
      grande.src = enderecoDe(link);
      janela.showModal();
      grande.play().catch(() => { /* ficam a capa e os controles do navegador */ });
      escolhe();
    });
  });

  let voltas = 0;
  const largo = matchMedia('(min-width: 600px)');
  const fitas = [...document.querySelectorAll('.tv, .painel')].map((tv) => {
    const painel = tv.matches('.painel');
    const link = $('a', tv);
    const capa = $('img', tv);
    const arquivo = () => (painel ? (largo.matches && tv.dataset.largo) || tv.dataset.video : enderecoDe(link));
    const v = $('video', tv) || cria('video', { muted: true, playsInline: true, preload: 'none', src: arquivo() });
    const nome = painel ? tv.getAttribute('aria-label') : nomeDe(link);
    // quer: null = o navegador decide; true ou false = a pessoa mandou tocar ou pausar
    const f = { tv, v, visto: 0, volta: 0, quer: null, espera: false };
    v.muted = true;
    if (capa) { v.setAttribute('aria-hidden', 'true'); (capa.closest('picture') || capa).after(v); } // o nome já é o do link
    if (painel) {
      tv.classList.add('vivo');
      // começa a baixar meia tela antes, para já aparecer se mexendo
      if (sozinho) new IntersectionObserver(([e], perto) => { if (e.isIntersecting) { v.preload = 'auto'; perto.disconnect(); } }, { rootMargin: '0px 0px 50%' }).observe(tv);
    } else link.append(cria('span', { className: 'tv__toca', innerHTML: TOCAR }));
    if (tv.dataset.largo) largo.onchange = () => { tv.classList.remove('rodou'); v.src = arquivo(); escolhe(); };
    const som = $('.tv__som', tv);
    if (som) som.insertAdjacentHTML('afterbegin', SOM);

    // pausar e continuar: no vídeo solto, só aparece em quem está rodando ou foi pausado pela pessoa
    const botao = cria('button', { type: 'button' });
    const mostra = () => {
      botao.innerHTML = v.paused ? TOCAR : PAUSAR;
      botao.setAttribute('aria-label', (v.paused ? 'Tocar: ' : 'Pausar: ') + nome);
      botao.hidden = !painel && v.paused && f.quer !== false && document.activeElement !== botao;
    };
    mostra();
    botao.addEventListener('click', () => { f.quer = v.paused; f.volta = f.quer ? -1 : f.volta; escolhe(); mostra(); });
    tv.append(botao);

    v.addEventListener('playing', () => { tv.classList.add('rodou'); tv.classList.remove('parado'); mostra(); });
    v.addEventListener('pause', mostra);
    v.addEventListener('ended', () => { f.volta = ++voltas; escolhe(); });
    if (!sozinho) { v.autoplay = false; v.pause(); tv.classList.add('parado'); }
    return f;
  });

  function escolhe() {
    const fila = janela.open || document.hidden ? [] : fitas.filter((f) => f.visto >= 0.4 && !f.espera && (f.quer ?? sozinho));
    // primeiro quem rodou há mais tempo, depois o que aparece mais
    fila.sort((a, b) => a.volta - b.volta || b.visto - a.visto);
    const vez = fila.slice(0, 2);
    fitas.forEach((f) => {
      f.v.loop = fila.length < 3; // com mais de dois na tela, quem termina dá a vez a outro
      if (!vez.includes(f)) f.v.pause();
      else if (f.v.paused) f.v.play().catch((erro) => { if (erro.name === 'NotAllowedError') f.tv.classList.add('parado'); });
    });
  }
  const olho = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => { fitas.find((f) => f.tv === e.target).visto = e.isIntersecting ? e.intersectionRatio : 0; });
    escolhe();
  }, { threshold: [0, 0.4, 0.6, 0.8, 1] });
  fitas.forEach((f) => olho.observe(f.tv));
  document.addEventListener('visibilitychange', escolhe);

  /* ---------- Cenas ----------
     Uma cena se arma pouco antes de entrar na tela e começa quando aparece.
     Quem chega de uma vez, com rolagem rápida, encontra tudo pronto: nada fica esperando para aparecer. */
  function cena(alvo, arma, comeca, quanto) {
    if (calmo) return;
    new IntersectionObserver(([e], perto) => {
      if (!e.isIntersecting) return;
      perto.disconnect();
      if (e.boundingClientRect.top < innerHeight) return;
      arma();
      // a margem enorme em cima faz contar também quem já passou da cena de uma vez
      new IntersectionObserver(([agora], aqui) => {
        if (agora.intersectionRatio < quanto) return;
        aqui.disconnect();
        comeca();
      }, { rootMargin: '99999px 0px 0px', threshold: quanto }).observe(alvo);
    }, { rootMargin: '0px 0px 10%' }).observe(alvo);
  }

  /* o pedido é escrito no balão e, no fim, os vídeos chegam */
  const balao = $('.balao');
  const fala = $('p', balao);
  const texto = fala.textContent;
  const prontos = fitas.filter((f) => f.tv.closest('.feitos'));
  const feito = cria('span', { className: 'balao__feito' });
  const falta = cria('span', { className: 'balao__falta', textContent: texto });
  cena(balao, () => {
    fala.replaceChildren(feito, falta);
    prontos.forEach((f) => { f.espera = true; f.tv.classList.add('espera'); });
  }, () => {
    let letras = 0;
    let antes = performance.now();
    let ritmo = 58; // letras por segundo
    const apressa = new IntersectionObserver(([e]) => { if (e.intersectionRatio < 0.5) ritmo = 400; }, { threshold: 0.5 });
    apressa.observe(balao); // já passou do balão: termina logo
    (function escreve(agora) {
      letras += Math.max(0, agora - antes) / 1000 * ritmo;
      antes = agora;
      feito.textContent = texto.slice(0, letras);
      falta.textContent = texto.slice(letras);
      if (letras < texto.length) { requestAnimationFrame(escreve); return; }
      apressa.disconnect();
      fala.textContent = texto;
      prontos.forEach((f) => { f.espera = false; f.tv.classList.replace('espera', 'chega'); });
      escolhe();
    })(antes);
  }, 0.5);

  /* o selo do preço e o tomate do fechamento balançam quando aparecem */
  [['.preco', 0.3], ['.fim', 0.4]].forEach(([qual, quanto]) => {
    const secao = $(qual);
    cena(secao, () => secao.classList.add('arma'), () => secao.classList.add('entra'), quanto);
  });

  /* ---------- Botão que acompanha a rolagem ----------
     Surge quando o botão da primeira tela sobe e sai. Com a oferta, o botão do fechamento ou o rodapé na tela, sai da frente. */
  const barra = $('.barra');
  const primeiro = $('.capa__btn');
  const ocupam = new Set();
  let passou = false;
  const vigia = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => {
      if (e.target === primeiro) passou = !e.isIntersecting && e.boundingClientRect.top < 0;
      else ocupam[e.isIntersecting ? 'add' : 'delete'](e.target);
    });
    barra.classList.toggle('sobe', passou && !ocupam.size);
  });
  barra.hidden = false;
  [primeiro, $('#oferta'), $('.fim .btn'), $('footer')].forEach((e) => vigia.observe(e));
})();
