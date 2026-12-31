/* Página do Kit Texto Certo. Sem este arquivo nada some: as cinco respostas ficam abertas, uma embaixo da outra. */
(() => {
  'use strict';
  const $ = (seletor, em = document) => em.querySelector(seletor);
  const $$ = (seletor, em = document) => [...em.querySelectorAll(seletor)];
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const largo = matchMedia('(min-width: 900px)');

  /* ---------- Aviso de cookies: vai para o pé da primeira tela ---------- */
  const cookies = $('body > .cookies');
  if (cookies) $('.capa').append(cookies);

  /* ---------- A resposta escrita na hora ----------
     O texto fica inteiro na página o tempo todo. O que ainda não foi escrito só fica transparente (Custom Highlight API):
     nada muda de lugar e o leitor de tela lê a resposta toda. Navegador sem esse recurso mostra a resposta pronta. */
  const falta = !calmo && window.Highlight && CSS.highlights ? new Highlight() : null;
  if (falta) CSS.highlights.set('por-escrever', falta);
  const escrevendo = new Map(); // balão: como terminar de uma vez

  function escreve(balao, espera = 0) {
    if (!falta) return;
    termina(balao);
    const nos = [];
    for (let no, anda = document.createTreeWalker(balao, NodeFilter.SHOW_TEXT); (no = anda.nextNode());) nos.push(no);
    const total = nos.reduce((soma, no) => soma + no.length, 0);
    const onde = (n) => { let i = 0; while (i < nos.length - 1 && n > nos[i].length) n -= nos[i++].length; return [nos[i], n]; };
    const resto = document.createRange();
    resto.selectNodeContents(balao);
    falta.add(resto);
    const ponta = document.createElement('i');
    ponta.className = 'ponta';
    balao.append(ponta);
    const letra = document.createRange();
    const dura = Math.min(1300, 260 + total * 5.4); // quem tocou quer ler: nunca passa de um segundo e pouco
    const comeco = performance.now() + espera;
    let quadro;
    const fim = () => { cancelAnimationFrame(quadro); falta.delete(resto); ponta.remove(); escrevendo.delete(balao); };
    escrevendo.set(balao, fim);
    quadro = requestAnimationFrame(function passo(agora) {
      const n = Math.round(total * Math.min(1, Math.max(0, (agora - comeco) / dura)));
      if (n >= total) return fim();
      resto.setStart(...onde(n));
      letra.setStart(...onde(n));
      letra.setEnd(...onde(n + 1));
      const caixa = balao.getBoundingClientRect();
      const aqui = letra.getClientRects()[0];
      if (aqui) { ponta.style.transform = `translate(${aqui.left - caixa.left}px, ${aqui.top - caixa.top}px)`; ponta.style.height = `${aqui.height}px`; }
      quadro = requestAnimationFrame(passo);
    });
  }
  function termina(balao) { const fim = escrevendo.get(balao); if (fim) fim(); return !!fim; }
  $$('.balao').forEach((balao) => balao.addEventListener('click', () => termina(balao)));

  /* Uma cena se arma pouco antes de entrar na tela e começa quando aparece.
     Quem chega de uma vez, com rolagem rápida, encontra tudo pronto: nada fica esperando para aparecer. */
  function cena(alvo, arma, comeca, quanto) {
    if (calmo) return;
    new IntersectionObserver(([e], perto) => {
      if (!e.isIntersecting) return;
      perto.disconnect();
      if (e.boundingClientRect.top + e.boundingClientRect.height * quanto < innerHeight) return;
      arma();
      // a margem enorme em cima faz contar também quem já passou da cena de uma vez
      new IntersectionObserver(([agora], aqui) => {
        if (agora.intersectionRatio < quanto) return;
        aqui.disconnect();
        comeca();
      }, { rootMargin: '99999px 0px 0px', threshold: quanto }).observe(alvo);
    }, { rootMargin: '0px 0px 40%' }).observe(alvo);
  }

  /* ---------- Primeira tela: o que não coube na tela espera a pessoa rolar ---------- */
  const resposta = $('.capa .balao');
  resposta.addEventListener('animationstart', () => escreve(resposta, 160));
  [$('.capa .linhas'), resposta].forEach((parte) => cena(parte,
    () => parte.classList.add('espera'),
    () => { parte.style.setProperty('--ja', '120ms'); parte.classList.remove('espera'); }, 0.55));

  /* ---------- Os avisos ---------- */
  const lista = $('.avisos__lista');
  const avisos = $$('.aviso', lista);
  const soEste = (este) => avisos.forEach((aviso) => { if (aviso !== este) { termina($('.balao', aviso)); aviso.open = false; } });
  lista.classList.add('palco');
  soEste(avisos[0]);
  avisos.forEach((aviso) => $('summary', aviso).addEventListener('click', (e) => {
    const balao = $('.balao', aviso);
    if (!aviso.open) {
      if (largo.matches) soEste(aviso); // no computador as respostas dividem o mesmo lugar
      escreve(balao, 140);
      requestAnimationFrame(() => aviso.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' })); // o de baixo abriria fora da tela
    } else if (termina(balao) || largo.matches) e.preventDefault(); // tocou de novo enquanto escrevia: mostra tudo
  }));
  cena(lista, () => lista.classList.add('espera'), () => {
    lista.classList.replace('espera', 'chegam');
    if (avisos[0].open) escreve($('.balao', avisos[0]), 760);
  }, 0.3);
  largo.addEventListener('change', () => { if (largo.matches) { const aberto = avisos.find((aviso) => aviso.open) || avisos[0]; aberto.open = true; soEste(aberto); } });

  /* ---------- Na correria: a pessoa troca o amarelo e copia a mensagem ----------
     Nada sai do aparelho: o texto vai só para a área de copiar. */
  async function copia(p) {
    try { await navigator.clipboard.writeText(p.textContent.replace(/\s+/g, ' ').trim()); return true; } catch { /* navegador de dentro do Instagram: tenta pela seleção */ }
    const selecao = getSelection();
    selecao.selectAllChildren(p);
    const foi = document.execCommand('copy');
    if (foi) selecao.removeAllRanges(); // se não foi, o texto fica marcado para a pessoa copiar com o dedo
    return foi;
  }
  $$('.manda').forEach((manda) => {
    const [texto, campo, botao] = ['p', 'mark', 'button'].map((s) => $(s, manda));
    const [era, rotulo] = [campo.textContent, botao.textContent];
    let volta;
    botao.hidden = false;
    if (!campo.isContentEditable) campo.contentEditable = 'true'; // navegador antigo, sem o plaintext-only
    campo.addEventListener('focus', () => setTimeout(() => getSelection().selectAllChildren(campo))); // digitar já troca tudo
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); } });
    campo.addEventListener('blur', () => { if (!campo.textContent.trim()) campo.textContent = era; });
    botao.addEventListener('click', async () => {
      const foi = await copia(texto);
      botao.textContent = !foi ? 'Segure o texto e copie' : (campo.textContent === era && campo.dataset.falta) || 'Copiada';
      $('.mande [role=status]').textContent = botao.textContent;
      botao.classList.toggle('foi', foi);
      clearTimeout(volta);
      volta = setTimeout(() => { botao.textContent = rotulo; botao.classList.remove('foi'); }, 2600);
    });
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
