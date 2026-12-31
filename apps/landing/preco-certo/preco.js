/* Página do Kit Preço Certo. Sem este arquivo nada some: as duas notas ficam inteiras, com o resultado, e os botões
   "No iFood" e "No balcão" trocam uma pela outra pelo CSS. A conta da pessoa vem do conta.js e não sai do aparelho. */
(() => {
  'use strict';
  const $ = (seletor, em = document) => em.querySelector(seletor);
  const $$ = (seletor, em = document) => [...em.querySelectorAll(seletor)];
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const entre = (a, b, quanto) => a + (b - a) * Math.min(1, Math.max(0, quanto));

  /* ---------- Aviso de cookies: vai para o pé da primeira tela ---------- */
  const aviso = $('body > .cookies');
  if (aviso) $('.capa').append(aviso);

  /* ---------- O dinheiro que sobra, em letras enormes ----------
     Cada algarismo fica numa caixa da mesma largura: assim o número não treme enquanto muda. */
  const reais = (v) => Math.abs(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
  const nomeDe = (v) => (v < 0 ? 'Faltam' : 'Sobram');
  function pinta(total, v) {
    const [nome, numero] = $('.saldo', total).children;
    const texto = reais(v);
    total.classList.toggle('vira', v < 0 && (total.classList.contains('sobra') || total.classList.contains('vira'))); // passou de zero agora
    total.classList.toggle('falta', v < 0);
    total.classList.toggle('sobra', v >= 0);
    nome.textContent = nomeDe(v);
    numero.innerHTML = '<small>R$</small>' + texto.replace(/\d/g, '<i>$&</i>');
    numero.style.setProperty('--em', 0.62 + texto.replace(/\D/g, '').length * 0.494 + texto.replace(/\d/g, '').length * 0.2);
  }

  /* ---------- A impressora desce a nota, linha por linha ----------
     --sobe é quanto o resultado e a impressora ainda têm para descer. Zero é a nota inteira, como está no HTML. */
  const recibo = $('.caminho .recibo');
  const valorDe = (linha) => Number($('dd', linha).textContent.replace(/[^\d,]/g, '').replace(',', '.'));
  function nota(via) {
    const total = $('.total', via);
    const [preco, ...descontos] = $$(':scope > div:not(.total)', via);
    const saldos = [valorDe(preco)];
    descontos.forEach((linha) => saldos.push(saldos.at(-1) - valorDe(linha)));
    return { total, saldos, sobe: [...descontos.map((linha) => total.offsetTop - linha.offsetTop), 0] };
  }
  const poe = (px) => recibo.style.setProperty('--sobe', `${px}px`);

  let vez = 0;
  function imprime({ total, saldos, sobe }, inicio, ritmo) { // inicio: -1 recolhe o papel antes; -0.5 só espera um pouco
    const minha = ++vez;
    const fim = sobe.length - 1;
    let p = inicio; // em linhas
    let antes = performance.now();
    pinta(total, saldos[0]);
    requestAnimationFrame(function quadro(agora) {
      if (minha !== vez) return;
      const pressa = total.getBoundingClientRect().bottom < 0 ? 8 : 1; // a pessoa já passou: termina logo
      p = Math.min(fim, p + Math.max(0, agora - antes) / ritmo * pressa);
      antes = agora;
      const i = Math.min(fim - 1, Math.max(0, Math.floor(p)));
      const f = p - i;
      if (f < 0) poe(inicio === -1 ? entre(0, sobe[0], (p + 1) / 0.5) : sobe[0]);
      else {
        poe(entre(sobe[i], sobe[i + 1], Math.ceil(f * 12) / 4)); // o papel sai em quatro trancos
        pinta(total, entre(saldos[i], saldos[i + 1], 1 - (1 - Math.min(1, Math.max(0, (f - 0.12) / 0.7))) ** 2)); // e o dinheiro cai atrás
      }
      if (p < fim) requestAnimationFrame(quadro);
    });
  }

  /* Uma cena se arma pouco antes de entrar na tela e começa quando aparece.
     Quem chega de uma vez, com rolagem rápida, encontra tudo pronto: nada fica esperando para aparecer. */
  function cena(alvo, arma, comeca, quanto) { // arma pode devolver quantos pixels, no pé da tela, têm de estar livres para começar
    if (calmo) return;
    new IntersectionObserver(([e], perto) => {
      if (!e.isIntersecting) return;
      perto.disconnect();
      if (e.boundingClientRect.top < innerHeight) return;
      const folga = arma() || 0;
      // a margem enorme em cima faz contar também quem já passou da cena de uma vez
      new IntersectionObserver(([agora], aqui) => {
        if (agora.intersectionRatio < quanto) return;
        aqui.disconnect();
        comeca();
      }, { rootMargin: `99999px 0px -${folga}px`, threshold: quanto }).observe(alvo);
    }, { rootMargin: '0px 0px 40%' }).observe(alvo);
  }

  const vias = { 'nota-ifood': $('.via--ifood'), 'nota-balcao': $('.via--balcao') };
  let trocou = false;
  cena($('.total', vias['nota-ifood']), () => {
    if (trocou) return;
    const { total, saldos, sobe } = nota(vias['nota-ifood']);
    pinta(total, saldos[0]);
    poe(sobe[0]);
    return Math.min(sobe[0] + barra.offsetHeight, innerHeight * 0.4); // o resultado desce isso tudo, e tem de terminar à vista
  }, () => { if (!trocou) imprime(nota(vias['nota-ifood']), -0.6, 600); }, 0.95);

  $$('input[name="nota"]').forEach((botao) => botao.addEventListener('change', () => {
    trocou = true;
    if (calmo) return;
    Object.values(vias).forEach((via) => { const { total, saldos } = nota(via); pinta(total, saldos.at(-1)); });
    imprime(nota(vias[botao.id]), -1, 420);
  }));

  /* ---------- A lista que a IA devolve: enche as células uma por uma ---------- */
  const lista = $('.lista tbody');
  $$('td', lista).forEach((celula, i) => { celula.style.animationDelay = `${i * 45}ms`; });
  cena(lista, () => lista.classList.add('espera'), () => lista.classList.replace('espera', 'digita'), 0.6);

  /* ---------- A conta da pessoa ---------- */
  const campos = CAMPOS.map((k) => document.getElementById(k));
  const ajudas = campos.map((campo) => { const nota = $(`#${campo.id}-ajuda`); return { nota, texto: nota.textContent }; });
  const SO_NUMEROS = 'Use só números. Exemplo: 22,90.';
  const saida = $('#resultado');
  const exemplos = $$('[data-exemplo]');
  const canal = () => ($('#conta-ifood').checked ? 'ifood' : 'balcao');
  let pronto = null; // o exemplo que está nos campos, enquanto ninguém mexe nele
  let naTela = null; // o último resultado, de onde o número começa a rolar

  const pede = (texto) => {
    naTela = null;
    vezDaConta++;
    saida.className = 'total';
    saida.innerHTML = '<span class="total__pede"></span>';
    saida.firstChild.textContent = texto;
  };
  let vezDaConta = 0;
  function mostra(conta) {
    const minha = ++vezDaConta;
    const de = naTela;
    naTela = conta.resultado;
    if (de === null) saida.innerHTML = '<span class="so-leitor"></span><span class="saldo" aria-hidden="true"><span></span><b></b></span><span class="total__onde"></span><span class="total__antes"></span>';
    $('.so-leitor', saida).textContent = `${nomeDe(conta.resultado)} R$ ${reais(conta.resultado)}`;
    $('.total__onde', saida).textContent = canal() === 'ifood' ? 'em cada venda no iFood' : 'em cada venda no balcão';
    $('.total__antes', saida).textContent = `Antes das contas do mês, ${nomeDe(conta.antes).toLowerCase()} R$\u00a0${reais(conta.antes)}.`;
    if (calmo) { pinta(saida, conta.resultado); return; }
    const inicio = performance.now();
    requestAnimationFrame(function quadro(agora) {
      if (minha !== vezDaConta) return;
      const f = Math.min(1, Math.max(0, (agora - inicio) / 700));
      pinta(saida, entre(de ?? 0, conta.resultado, 1 - (1 - f) ** 3));
      if (f < 1) requestAnimationFrame(quadro);
    });
  }
  let pausa;
  function calcula(espera = 0) {
    clearTimeout(pausa);
    const conta = contaCurta(canal(), Object.fromEntries(CAMPOS.map((k, i) => [k, campos[i].value])));
    campos.forEach((campo, i) => {
      const errado = campo.id === conta.erro;
      campo.setAttribute('aria-invalid', errado);
      ajudas[i].nota.textContent = errado ? SO_NUMEROS : ajudas[i].texto; // o teclado aberto cobre a mensagem de baixo
    });
    exemplos.forEach((botao) => botao.setAttribute('aria-pressed', botao.dataset.exemplo === pronto));
    if (conta.erro) pede(SO_NUMEROS);
    else if (conta.falta) pede('Preencha os cinco campos para ver quanto sobra.');
    else if (espera) pausa = setTimeout(mostra, espera, conta);
    else mostra(conta);
  }
  function preenche(prato) {
    pronto = prato;
    const valores = exemplo(prato, canal());
    campos.forEach((campo) => { campo.value = valores[campo.id]; });
    calcula();
  }

  exemplos.forEach((botao) => botao.addEventListener('click', () => {
    preenche(botao.dataset.exemplo);
    saida.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' });
  }));
  $$('input[name="conta"]').forEach((botao) => botao.addEventListener('change', () => (pronto ? preenche(pronto) : calcula())));
  campos.forEach((campo, i) => {
    campo.addEventListener('input', () => { pronto = null; calcula(500); });
    campo.addEventListener('focus', () => { if (pronto) campo.select(); }); // o que a pessoa digitar entra no lugar do exemplo
    campo.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (campos[i + 1]) campos[i + 1].focus(); else campo.blur();
    });
  });
  calcula(); // o navegador pode devolver o que estava digitado antes de recarregar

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
