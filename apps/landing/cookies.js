/* Aviso de cookies e código da Meta (pixel), para saber quais anúncios funcionam.
   DESLIGADO enquanto PIXEL ou DESDE estiver vazio: sem aviso, sem link "Cookies" e sem pedido à Meta.
   Para ligar, preencha os dois. A Política de Privacidade troca de texto junto (data-com-cookies e data-sem-cookies).
   Como ligar e desligar: infra/landing/PUBLICAR.md */
(() => {
  'use strict';
  const PIXEL = '3531629160477165'; // número do pixel, só dígitos
  const DESDE = '29 de dezembro de 2026'; // dia em que ligou, como aparece na política: '5 de janeiro de 2027'
  if (!/^\d{10,20}$/.test(PIXEL) || !DESDE) return;

  const CHAVE = 'pnd-cookies';
  let escolha = null;
  try { escolha = localStorage.getItem(CHAVE); } catch (e) { /* navegador sem armazenamento: pergunta de novo na próxima página */ }

  const kit = {
    '/preco-certo/': { content_name: 'Kit Preço Certo', value: 37.00, currency: 'BRL' },
    '/texto-certo/': { content_name: 'Kit Texto Certo', value: 27.00, currency: 'BRL' },
    '/motion-no-papo/': { content_name: 'Motion no Papo', value: 47.00, currency: 'BRL' },
  }[location.pathname.replace(/index\.html$/, '')];

  /* ---------- Meta: nada aqui roda antes do "Aceitar" ---------- */
  function ligar() {
    if (window.fbq) { window.fbq('consent', 'grant'); return; }
    const fbq = window.fbq = window._fbq = function (...args) { fbq.callMethod ? fbq.callMethod(...args) : fbq.queue.push(args); };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    fbq.disablePushState = true;
    document.head.append(Object.assign(document.createElement('script'), { async: true, src: 'https://connect.facebook.net/en_US/fbevents.js' }));

    fbq('set', 'autoConfig', false, PIXEL); // sem coleta automática de botões e campos; precisa vir antes do init
    fbq('init', PIXEL);
    fbq('track', 'PageView');
    if (kit) fbq('track', 'ViewContent', kit);
  }
  function desligar() {
    if (window.fbq) window.fbq('consent', 'revoke');
    const partes = location.hostname.split('.');
    ['_fbp', '_fbc'].forEach((nome) => {
      const apaga = `${nome}=; Max-Age=0; path=/`;
      document.cookie = apaga;
      partes.forEach((_, i) => { document.cookie = `${apaga}; domain=${partes.slice(i).join('.')}`; });
    });
  }
  // os formulários avisam quando a central confirma o cadastro; daqui só sai o nome do interesse
  const enviarLead = (interesse) => {
    const eventID = Date.now().toString(36) + Math.random().toString(36).slice(2);
    window.fbq('track', 'Lead', { content_name: interesse || 'Aviso de lançamento' }, { eventID });
  };
  document.addEventListener('pnd:cadastro', (e) => {
    if (escolha === 'sim') enviarLead(e.detail);
    else if (pergunta) {
      pendente = { interesse: e.detail };
      if (!escolha) perguntar();
    }
  });
  // clique em comprar. Em lista de espera nenhum link vai para a Stripe, então o evento não sai
  document.addEventListener('click', (e) => {
    if (escolha === 'sim' && kit && e.target.closest('a[href^="https://buy.stripe.com/"]')) window.fbq('track', 'InitiateCheckout', kit);
  });

  /* ---------- Aviso ---------- */
  const aviso = document.createElement('section');
  aviso.className = 'cookies';
  aviso.tabIndex = -1;
  aviso.setAttribute('aria-label', 'Aviso de cookies');
  aviso.innerHTML = `<div class="cookies__in">
    <p>Usamos cookies da Meta para saber quais anúncios funcionam. Eles só são ligados se você aceitar. <a>Política de Privacidade</a></p>
    <div class="cookies__acoes">
      <button type="button" class="btn btn--sm" value="sim"><span class="btn__in">Aceitar</span></button>
      <button type="button" class="btn btn--sm" value="nao"><span class="btn__in">Recusar</span></button>
    </div>
  </div>`;
  const rodape = document.querySelector('footer');
  const politica = rodape.querySelector('a[href*="/privacidade/"]');
  aviso.querySelector('a').href = politica.href;

  const link = document.createElement('button');
  link.type = 'button';
  link.textContent = 'Cookies';
  politica.after(link);

  // no celular o aviso ocupa lugar na página, em vez de flutuar: assim nunca cobre o formulário
  const mudouAltura = () => { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); };
  link.addEventListener('click', () => {
    rodape.after(aviso);
    mudouAltura();
    aviso.focus();
  });
  aviso.addEventListener('click', (e) => {
    const botao = e.target.closest('button');
    if (!botao) return;
    const reaberto = aviso.previousElementSibling === rodape;
    responder(botao.value);
    if (reaberto) link.focus();
  });
  function responder(valor) {
    escolha = valor;
    try { localStorage.setItem(CHAVE, escolha); } catch (err) { /* vale só nesta página */ }
    aviso.remove();
    if (pergunta && !pergunta.hidden) {
      resposta.textContent = escolha === 'sim' ? 'Obrigado pela ajuda.' : 'Tudo bem. Os cookies da Meta ficam desligados.';
      pergunta.replaceWith(resposta);
    }
    mudouAltura();
    if (escolha !== 'sim') { desligar(); return; }
    ligar();
    if (pendente) enviarLead(pendente.interesse);
    pendente = null; // um cadastro, um Lead
  }

  /* ---------- Pergunta depois do cadastro ----------
     Só nas páginas com data-cookies-cadastro, que traz o título e o texto. Quem já respondeu ao aviso não vê. */
  const pergunta = document.querySelector('[data-cookies-cadastro]');
  let pendente = null; // cadastro que a Meta ainda não recebeu, só na memória desta página
  const resposta = Object.assign(document.createElement('p'), { className: 'pergunta', tabIndex: -1 });
  function perguntar() {
    aviso.remove();
    pergunta.insertAdjacentHTML('beforeend', `<p>Vale para todo o site, e você pode mudar em “Cookies”, no fim da página. <a class="link-txt">Política de Privacidade</a></p>
      <div class="cookies__acoes">
        <button type="button" class="btn btn--sm btn--linha" value="sim"><span class="btn__in">Sim, quero ajudar</span></button>
        <button type="button" class="btn btn--sm btn--linha" value="nao"><span class="btn__in">Não, obrigado</span></button>
      </div>`);
    pergunta.querySelector('a').href = politica.href;
    pergunta.hidden = false;
    pergunta.addEventListener('click', (e) => {
      const botao = e.target.closest('button');
      if (!botao) return;
      responder(botao.value);
      resposta.focus({ preventScroll: true });
    });
  }

  /* ---------- Política de Privacidade ---------- */
  document.querySelectorAll('[data-com-cookies]').forEach((e) => { e.hidden = false; });
  document.querySelectorAll('[data-sem-cookies]').forEach((e) => { e.hidden = true; });
  document.querySelectorAll('[data-atualizada]').forEach((e) => { e.textContent = DESDE; });

  if (escolha === 'sim') ligar();
  else if (escolha !== 'nao') document.querySelector('main').before(aviso);
})();
