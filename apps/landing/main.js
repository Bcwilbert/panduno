/* Panduno · landing — motion
   Regras (skills do Emil Kowalski):
   - entrada/saída = ease-out forte; movimento na tela = ease-in-out forte
   - nada nasce de scale(0); stagger não-uniforme; 1 entrada por container
   - hover/cursor só com mouse; prefers-reduced-motion = só opacidade
*/
(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const root = document.documentElement;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (!window.gsap) { root.classList.remove('js'); return; }
  gsap.registerPlugin(ScrollTrigger, SplitText);

  // Curvas equivalentes às do Emil
  const OUT = 'expo.out';        // ~ cubic-bezier(0.23, 1, 0.32, 1)
  const INOUT = 'power4.inOut';  // ~ cubic-bezier(0.77, 0, 0.175, 1)

  /* ---------------- Rolagem suave ---------------- */
  let lenis = null;
  if (!reduce && window.Lenis) {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true, anchors: { offset: 0 } });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  const scrollTo = (target, opts = {}) => {
    if (lenis) lenis.scrollTo(target, { duration: 1.2, ...opts });
    else {
      const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY;
      scrollTo.native(y);
    }
  };
  scrollTo.native = (y) => window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });

  /* ---------------- Nav: some ao descer, volta ao subir ---------------- */
  const nav = $('[data-nav]');
  let lastY = 0;
  const onScrollNav = (y) => {
    nav.classList.toggle('is-scrolled', y > 40);
    if (!reduce) nav.classList.toggle('is-hidden', y > 160 && y > lastY + 2);
    if (y < lastY - 2 || y < 160) nav.classList.remove('is-hidden');
    lastY = y;
  };
  if (lenis) lenis.on('scroll', (l) => onScrollNav(l.scroll));
  else addEventListener('scroll', () => onScrollNav(scrollY), { passive: true });

  /* ---------------- Cursor ---------------- */
  if (finePointer) {
    root.classList.add('has-cursor');
    const cur = $('.cursor');
    const dot = $('.cursor__dot');
    const ring = $('.cursor__ring');
    const label = $('.cursor__label');
    gsap.set([dot, ring], { x: -100, y: -100 });
    const ringX = gsap.quickTo(ring, 'x', { duration: reduce ? 0.01 : 0.45, ease: 'power3.out' });
    const ringY = gsap.quickTo(ring, 'y', { duration: reduce ? 0.01 : 0.45, ease: 'power3.out' });

    addEventListener('pointermove', (e) => {
      gsap.set(dot, { x: e.clientX, y: e.clientY });   // o ponto acompanha 1:1
      ringX(e.clientX); ringY(e.clientY);               // o anel vem com mola
      cur.classList.remove('is-hidden');
    }, { passive: true });

    document.addEventListener('pointerover', (e) => {
      const t = e.target;
      const theme = t.closest('[data-theme]');
      cur.classList.toggle('is-dark', !!theme && theme.dataset.theme === 'dark');
      const field = t.closest('input, textarea');
      cur.classList.toggle('is-text', !!field);
      const lab = t.closest('[data-cursor]');
      const hov = t.closest('a, button');
      if (lab) { label.textContent = lab.dataset.cursor; cur.classList.add('is-label'); cur.classList.remove('is-hover'); }
      else { cur.classList.remove('is-label'); cur.classList.toggle('is-hover', !!hov); }
    });
    document.addEventListener('pointerdown', () => cur.classList.add('is-down'));
    document.addEventListener('pointerup', () => cur.classList.remove('is-down'));
    document.addEventListener('pointerleave', () => cur.classList.add('is-hidden'));
  }

  /* ---------------- Botões magnéticos ---------------- */
  if (finePointer && !reduce) {
    $$('.magnetic').forEach((el) => {
      const inner = $('.btn__in', el);
      const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
      const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
      const ixTo = inner && gsap.quickTo(inner, 'x', { duration: 0.5, ease: 'power3.out' });
      const iyTo = inner && gsap.quickTo(inner, 'y', { duration: 0.5, ease: 'power3.out' });
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
        const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
        xTo(dx * 16); yTo(dy * 12);
        if (inner) { ixTo(dx * 8); iyTo(dy * 6); }
      });
      el.addEventListener('pointerleave', () => { xTo(0); yTo(0); if (inner) { ixTo(0); iyTo(0); } });
      // o GSAP é dono do transform aqui, então o "afundar" do clique também é dele
      el.addEventListener('pointerdown', () => gsap.to(el, { scale: 0.97, duration: 0.12, ease: 'power2.out' }));
      const up = () => gsap.to(el, { scale: 1, duration: 0.2, ease: OUT });
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    });
  }

  /* ---------------- Helpers de split ---------------- */
  const splitLines = (el) => SplitText.create(el, { type: 'lines,words', mask: 'lines', linesClass: 'split-line', autoSplit: false });

  /* ---------------- Entrada do hero ---------------- */
  const heroTitle = $('[data-split-hero]');
  let heroSplit = null;

  function heroIntro() {
    const tl = gsap.timeline({ defaults: { ease: OUT } });
    const panda = $('.hero__panda');
    const sun = $('.hero__sun');
    const chips = $$('.chip');
    const ems = $$('.hero__title em');

    if (reduce) {
      gsap.set([heroTitle, '.hero__pill', '.hero__lead', '.hero__ctas', panda, sun, chips], { opacity: 0 });
      tl.to([heroTitle, '.hero__pill', '.hero__lead', '.hero__ctas', sun, panda, chips], { opacity: 1, duration: 0.5, ease: 'power1.out' });
      return tl;
    }

    heroSplit = splitLines(heroTitle);
    ems.forEach((em) => em.style.setProperty('--hl', 0));

    // Lead: o título. Sobe palavra por palavra de dentro da máscara, com intervalos que encurtam.
    tl.from(heroSplit.words, { yPercent: 115, duration: 1.0, stagger: { amount: 0.42, ease: 'power2.out' } }, 0)
      // Decoração: a pílula só aparece (sem deslocar)
      .from('.hero__pill', { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0.05)
      // Marca-texto passa por baixo de "papel" e "WhatsApp" depois que as palavras chegam
      .to(ems, { '--hl': 1, duration: 0.7, ease: INOUT, stagger: 0.12 }, 0.75)
      // Apoio: texto e botões sobem menos que o título
      .from('.hero__lead', { opacity: 0, y: 14, duration: 0.8 }, 0.32)
      .from('.hero__ctas', { opacity: 0, y: 10, duration: 0.8 }, 0.42)
      // A arte: o sol cresce de 0.9 (nunca de zero), o panda assenta
      .from(sun, { opacity: 0, scale: 0.9, duration: 1.2 }, 0.1)
      .from(panda, { opacity: 0, y: 40, scale: 0.96, duration: 1.2 }, 0.18)
      // Os cards chegam por último, em tempos diferentes
      .from(chips, { opacity: 0, yPercent: 30, scale: 0.95, duration: 0.9, stagger: { each: 0.1, ease: 'power1.in' } }, 0.6);
    return tl;
  }

  /* ---------------- Parallax do hero (mouse e rolagem) ---------------- */
  function heroParallax() {
    $('.hero__sun').style.translate = 'none';
    gsap.set('.hero__sun', { xPercent: -50, yPercent: -50 });
    if (reduce) return;
    const art = $('[data-hero-art]');
    const layers = $$('[data-depth]', art).map((el) => ({
      d: parseFloat(el.dataset.depth),
      x: gsap.quickTo(el, 'x', { duration: 1, ease: 'power3.out' }),
      y: gsap.quickTo(el, 'y', { duration: 1, ease: 'power3.out' }),
      r: el.classList.contains('chip') ? gsap.quickTo(el, 'rotation', { duration: 1, ease: 'power3.out' }) : null,
    }));
    const sun = $('.hero__sun');
    const sx = gsap.quickTo(sun, 'x', { duration: 1.2, ease: 'power3.out' });
    const sy = gsap.quickTo(sun, 'y', { duration: 1.2, ease: 'power3.out' });

    if (finePointer) {
      $('.hero').addEventListener('pointermove', (e) => {
        const nx = e.clientX / innerWidth - 0.5;
        const ny = e.clientY / innerHeight - 0.5;
        layers.forEach((l) => { l.x(nx * l.d * 22); l.y(ny * l.d * 16); if (l.r) l.r(nx * l.d * 3); });
        sx(nx * -14); sy(ny * -10);
      });
    }

    // Rolagem: a arte sobe mais devagar que o texto
    // v3: cada camada anda no seu ritmo (sol devagar, panda no meio, cards na
    // frente mais rápidos). Usa a propriedade translate, que soma com o x/y do mouse.
    const rated = $$('[data-scroll-rate]', art).map((el) => ({ el, r: parseFloat(el.dataset.scrollRate) }));
    ScrollTrigger.create({
      trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true,
      onUpdate: (st) => rated.forEach(({ el, r }) => { el.style.translate = '0 ' + (-st.progress * r * 110).toFixed(1) + 'px'; }),
    });
    gsap.to('.hero__copy', { y: -60, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  }

  /* ---------------- Faixa: velocidade segue a rolagem ---------------- */
  function marquee() {
    const track = $('[data-marquee]');
    if (reduce) return;
    const loop = gsap.to(track, { xPercent: -50, duration: 30, ease: 'none', repeat: -1 });
    let ts = 1, dir = 1;
    gsap.ticker.add(() => {
      const v = lenis ? lenis.velocity : 0;
      if (v > 0.1) dir = 1; else if (v < -0.1) dir = -1;
      const target = dir * (1 + Math.min(Math.abs(v) * 0.22, 5));
      ts += (target - ts) * 0.08;
      loop.timeScale(ts);
    });
  }

  /* ---------------- Dores ---------------- */
  function dores() {
    const title = $('[data-scrub-words]');
    if (reduce) {
      gsap.from(title, { opacity: 0, duration: 0.6, scrollTrigger: { trigger: title, start: 'top 85%', once: true } });
    } else {
      const s = SplitText.create(title, { type: 'words', wordsClass: 'scrub-word' });
      gsap.to(s.words, {
        opacity: 1, ease: 'none', stagger: 0.1,
        scrollTrigger: { trigger: title, start: 'top 82%', end: 'bottom 42%', scrub: true },
      });
    }

    const notes = $$('.note');
    const delays = [0, 0.1, 0.17, 0.22]; // intervalos que encurtam
    notes.forEach((n, i) => {
      const r = parseFloat(getComputedStyle(n).getPropertyValue('--r')) || 0;
      const pin = $('.note__pin', n);
      if (reduce) {
        gsap.from(n, { opacity: 0, duration: 0.5, delay: i * 0.05, scrollTrigger: { trigger: '.board', start: 'top 85%', once: true } });
        return;
      }
      const tl = gsap.timeline({ scrollTrigger: { trigger: '.board', start: 'top 82%', once: true }, delay: delays[i] || 0 });
      tl.fromTo(n, { y: 160, rotation: r + (i % 2 ? 12 : -12), opacity: 0 },
        { y: 0, rotation: r, opacity: 1, duration: 1.1, ease: OUT, clearProps: 'transform,opacity' })
        // o alfinete crava quando o papel assenta
        .from(pin, { y: -26, opacity: 0, scale: 1.3, duration: 0.45, ease: 'back.out(2.2)' }, 0.55);
    });
  }

  /* ---------------- Títulos de seção e revelações ---------------- */
  function reveals() {
    $$('[data-split-reveal]').forEach((h) => {
      if (reduce) {
        gsap.from(h, { opacity: 0, duration: 0.6, scrollTrigger: { trigger: h, start: 'top 88%', once: true } });
        return;
      }
      const s = splitLines(h);
      gsap.from(s.lines, {
        yPercent: 110, duration: 1, ease: OUT,
        stagger: { amount: 0.25, ease: 'power2.out' },
        scrollTrigger: { trigger: h, start: 'top 86%', once: true },
      });
    });

    ScrollTrigger.batch('.reveal', {
      start: 'top 88%',
      once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: reduce ? 0.5 : 0.9, ease: OUT, stagger: { each: 0.08, ease: 'power1.in' } }),
    });
  }

  /* ---------------- Ecossistema ---------------- */
  function eco() {
    const mods = $$('.mod');
    const panes = $$('.pane');
    const num = $('[data-panel-num]');
    const bar = $('[data-panel-bar]');
    const prog = $('.orbit__progress');
    const C = 2 * Math.PI * 104;
    let current = 0;
    let pinST = null;

    const setActive = (i) => {
      if (i === current) return;
      current = i;
      mods.forEach((m, k) => { m.classList.toggle('is-on', k === i); m.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
      panes.forEach((p, k) => p.classList.toggle('is-on', k === i));
      num.textContent = String(i + 1).padStart(2, '0');
      bar.style.transform = `scaleX(${(i + 1) / 5})`;
    };
    current = -1; setActive(0);
    // o GSAP passa a ser dono do transform: centraliza por xPercent/yPercent (a propriedade CSS translate se perderia)
    [...mods, $('.orbit__core')].forEach((el) => { el.style.translate = 'none'; });
    gsap.set([...mods, $('.orbit__core')], { xPercent: -50, yPercent: -50 });

    mods.forEach((m, i) => m.addEventListener('click', () => {
      if (pinST) {
        const y = pinST.start + ((i + 0.5) / 5) * (pinST.end - pinST.start);
        scrollTo(y, { duration: 1 });
      } else setActive(i);
    }));

    // Entrada da órbita (uma vez): anel, raios se desenhando, centro e módulos de dentro pra fora
    const spokes = $$('.orbit__spokes line');
    spokes.forEach((l) => { const L = l.getTotalLength(); l.style.strokeDasharray = L; l.style.strokeDashoffset = reduce ? 0 : L; });
    const ringEl = $('.orbit__ring');
    const core = $('.orbit__core');
    const tl = gsap.timeline({ scrollTrigger: { trigger: '[data-orbit]', start: 'top 80%', once: true } });
    if (reduce) {
      tl.from(['[data-orbit]', '.panel'], { opacity: 0, duration: 0.5 });
    } else {
      tl.from(ringEl, { opacity: 0, scale: 0.92, rotation: -60, svgOrigin: '260 260', duration: 1.3, ease: OUT }, 0)
        .from(core, { opacity: 0, scale: 0.9, duration: 0.9, ease: OUT }, 0.1)
        .to(spokes, { strokeDashoffset: 0, duration: 0.7, ease: INOUT, stagger: 0.06 }, 0.2)
        .from(mods, { opacity: 0, scale: 0.9, duration: 0.8, ease: OUT, stagger: { amount: 0.3, ease: 'power1.out' } }, 0.45)
        .from('.orbit__comet', { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0.9)
        .from('.panel', { opacity: 0, y: 30, duration: 1, ease: OUT }, 0.3);
    }

    // Desktop: a seção fica fixa e a rolagem passa pelos 5 módulos
    const mm = gsap.matchMedia();
    mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      pinST = ScrollTrigger.create({
        trigger: '.eco__pin',
        start: 'top top',
        end: () => '+=' + innerHeight * 3.2,
        pin: true,
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const i = Math.min(4, Math.floor(self.progress * 5));
          setActive(i);
          prog.style.strokeDashoffset = C * (1 - self.progress);
        },
      });
      return () => { pinST = null; prog.style.strokeDashoffset = C; };
    });
  }

  /* ---------------- Por que: rolagem horizontal ---------------- */
  function why() {
    const track = $('[data-why-track]');
    const cards = $$('.why__card');
    const mm = gsap.matchMedia();
    mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      const dist = () => track.scrollWidth - innerWidth;
      const tween = gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: { trigger: '.why__pin', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: 0.8, invalidateOnRefresh: true, anticipatePin: 1 },
      });
      cards.forEach((c) => {
        gsap.from(c, { rotation: 5, yPercent: 8, ease: 'none', scrollTrigger: { containerAnimation: tween, trigger: c, start: 'left right', end: 'left 55%', scrub: true } });
        gsap.fromTo($('.why__num', c), { xPercent: 40 }, { xPercent: -10, ease: 'none', scrollTrigger: { containerAnimation: tween, trigger: c, start: 'left right', end: 'right left', scrub: true } });
      });
    });
    mm.add('(max-width: 899px), (prefers-reduced-motion: reduce)', () => {
      cards.forEach((c) => gsap.from(c, { opacity: 0, y: reduce ? 0 : 30, duration: 0.8, ease: OUT, scrollTrigger: { trigger: c, start: 'top 88%', once: true } }));
    });
  }

  /* ---------------- Passos da demo ---------------- */
  function steps() {
    const line = $('.steps__line i');
    if (reduce) return;
    gsap.fromTo(line, { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '[data-steps]', start: 'top 80%', end: 'bottom 55%', scrub: true } });
    gsap.from('.steps li', { opacity: 0, x: -14, duration: 0.8, ease: OUT, stagger: { each: 0.12, ease: 'power1.in' }, scrollTrigger: { trigger: '[data-steps]', start: 'top 82%', once: true } });
  }

  /* ---------------- Formulário ---------------- */
  function form() {
    const f = $('[data-form]');
    const label = $('[data-submit-label]');
    const status = $('[data-form-status]');
    const tel = $('#f-whats');
    const interestInput = $('[data-interest-input]');
    const chip = $('[data-interest-chip]');
    const chipName = $('[data-interest-name]');

    // interesse por módulo: o clique no card do mapa vem junto pro cadastro
    const setInterest = (name) => {
      interestInput.value = name || '';
      chipName.textContent = name || '';
      chip.hidden = !name;
    };
    $$('[data-interest]').forEach((a) => a.addEventListener('click', () => setInterest(a.dataset.interest)));
    // interesse pelo endereço: /?interesse=Nome#aviso (a API aceita até 120 caracteres)
    setInterest((new URLSearchParams(location.search).get('interesse') || '').trim().slice(0, 120));
    $('[data-interest-clear]').addEventListener('click', () => setInterest(''));

    tel.addEventListener('input', () => {
      // o preenchimento automático traz o código do Brasil (+55, 0055 ou 55): fica só DDD + número.
      // Com 10 ou 11 dígitos, o 55 do começo é o DDD e não sai.
      const d = tel.value.replace(/^\s*\+55/, '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10})/, '').slice(0, 11);
      let out = d;
      if (d.length > 2) out = `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length > 7) out = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
      tel.value = out;
    });
    const swap = (text) => {
      label.classList.add('is-swapping');
      setTimeout(() => { label.textContent = text; label.classList.remove('is-swapping'); }, 200);
    };
    const say = (text, kind) => { status.textContent = text; status.className = 'form__status' + (kind ? ' is-' + kind : ''); };

    const send = async (data) => {
      const res = await fetch('https://panduno.center/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      return res.ok;
    };

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (f.classList.contains('is-sent') || f.classList.contains('is-busy')) return;
      let ok = true;
      $$('.field', f).forEach((fd) => {
        const inp = $('input', fd);
        const digits = inp.value.replace(/\D/g, '');
        // a API recusa nome e restaurante com menos de 2 letras
        const bad = inp === tel ? digits.length < 10 || digits.length > 11 : inp.value.trim().length < 2;
        fd.classList.toggle('is-bad', bad);
        inp.setAttribute('aria-invalid', bad ? 'true' : 'false');
        if (bad) {
          ok = false;
          if (!reduce) gsap.fromTo(fd, { x: 0 }, { keyframes: { x: [0, -7, 6, -4, 2, 0] }, duration: 0.36, ease: 'power1.out' });
        }
      });
      if (!ok) { $('.is-bad input', f).focus(); return; }
      say('', '');
      f.classList.add('is-busy');
      let sent = false;
      try { sent = await send(Object.fromEntries(new FormData(f))); } catch (err) { sent = false; }
      f.classList.remove('is-busy');
      if (!sent) { say('Não foi possível registrar seu interesse agora. Tente novamente em instantes.', 'err'); return; }
      document.dispatchEvent(new CustomEvent('pnd:cadastro', { detail: interestInput.value })); // cookies.js
      f.classList.add('is-sent');
      swap('Interesse registrado ✓');
      say('Interesse registrado. Você receberá novidades sobre o lançamento da Panduno pelo WhatsApp informado.', 'ok');
    });
    $$('input', f).forEach((i) => i.addEventListener('input', () => {
      const fd = i.closest('.field');
      if (fd) { fd.classList.remove('is-bad'); i.setAttribute('aria-invalid', 'false'); }
    }));
  }

  /* ---------------- Situações: carrossel manual ---------------- */
  function cases() {
    const track = $('[data-cases]');
    if (!track) return;
    const items = $$('.case', track);
    const prev = $('[data-cases-prev]');
    const next = $('[data-cases-next]');
    const num = $('[data-cases-num]');
    const step = () => items[1].offsetLeft - items[0].offsetLeft;
    const update = () => {
      const atEnd = track.scrollLeft > track.scrollWidth - track.clientWidth - 4;
      const i = atEnd ? items.length - 1 : Math.min(items.length - 1, Math.round(track.scrollLeft / step()));
      num.textContent = String(i + 1).padStart(2, '0');
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft > track.scrollWidth - track.clientWidth - 4;
    };
    let pinST = null;
    const maxLeft = () => track.scrollWidth - track.clientWidth;
    const go = (dir) => {
      if (pinST) {
        // fixado: quem manda nos cards é a rolagem da página, então os botões rolam a página
        const target = Math.max(0, Math.min(maxLeft(), (Math.round(track.scrollLeft / step()) + dir) * step()));
        scrollTo(pinST.start + (target / maxLeft()) * (pinST.end - pinST.start), { duration: 0.8 });
      } else track.scrollBy({ left: dir * step(), behavior: reduce ? 'auto' : 'smooth' });
    };

    // Desktop: a seção trava e a rolagem vertical passa os cards pro lado; no último, a página segue
    gsap.matchMedia().add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      track.classList.add('is-pinned');
      const tw = gsap.to(track, {
        scrollLeft: () => maxLeft(),
        ease: 'none',
        scrollTrigger: {
          trigger: '.cases',
          start: 'top top',
          end: () => '+=' + maxLeft(),
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });
      pinST = tw.scrollTrigger;
      return () => { pinST = null; track.classList.remove('is-pinned'); track.scrollLeft = 0; };
    });
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    track.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
    if (!reduce) {
      gsap.from(items.slice(0, 4), {
        opacity: 0, y: 40, duration: 0.9, ease: OUT,
        stagger: { amount: 0.3, ease: 'power1.out' },
        scrollTrigger: { trigger: track, start: 'top 85%', once: true },
        clearProps: 'transform,opacity',
      });
    }
  }

  /* ---------------- v3: o pico, a abertura sendo feita ----------------
     Checklist de verdade (dados de exemplo, marcado como Demonstração):
     a rolagem marca as etapas em ordem; tocar numa etapa também marca. */
  function run() {
    const card = $('[data-run]');
    if (!card) return;
    const STEPS = [
      { t: 'Equipamentos ligados e conferidos', who: 'Carla', note: 'forno, chapa e coifa ok', time: '06:40' },
      { t: 'Temperatura das geladeiras', who: 'Carla', note: '3 °C, dentro do limite', time: '06:44' },
      { t: 'Gás e fogões conferidos', who: 'Rafael', note: 'registros e mangueiras ok', time: '06:48' },
      { t: 'Bancadas higienizadas', who: 'Rafael', note: 'foto anexada', time: '06:53' },
    ];
    const list = $('[data-run-list]');
    const bar = $('[data-run-bar]');
    const doneEl = $('[data-run-done]');
    const stampTime = $('[data-run-stamp-time]');
    const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const done = STEPS.map(() => false);

    STEPS.forEach((st, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'step';
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<span class="step__box">' + tick + '</span>' +
        '<span class="step__txt"><b></b><small></small></span>' +
        '<span class="step__time"></span>';
      $('b', b).textContent = st.t;
      $('small', b).textContent = st.who + ' · ' + st.note;
      $('.step__time', b).textContent = st.time;
      b.addEventListener('click', () => { done[i] = !done[i]; paint(); });
      li.appendChild(b);
      list.appendChild(li);
    });
    const btns = $$('.step', list);

    function paint() {
      const n = done.filter(Boolean).length;
      btns.forEach((b, i) => { b.classList.toggle('is-done', done[i]); b.setAttribute('aria-pressed', String(done[i])); });
      bar.style.transform = 'scaleX(' + (n / STEPS.length) + ')';
      doneEl.textContent = n;
      const all = n === STEPS.length;
      card.classList.toggle('is-complete', all);
      if (all) stampTime.textContent = STEPS.length + ' de ' + STEPS.length + ' · concluída às ' + STEPS[STEPS.length - 1].time;
    }
    paint();

    if (reduce) return; // sem travar a tela: a pessoa marca tocando

    // A rolagem dirige: trava a seção e marca uma etapa a cada trecho.
    // O último trecho é só o selo de concluída, com espaço pra respirar.
    let last = -1;
    ScrollTrigger.create({
      trigger: '.run',
      start: 'top top',
      end: '+=260%',
      pin: true,
      anticipatePin: 1,
      onUpdate: (st) => {
        const n = Math.min(STEPS.length, Math.floor(st.progress * (STEPS.length + 1.4)));
        if (n === last) return;
        last = n;
        done.forEach((_, i) => { done[i] = i < n; });
        paint();
      },
    });
  }

  /* ---------------- Rodapé ---------------- */
  function footer() {
    const word = $('[data-foot-word]');
    const peek = $('.foot__peek');
    if (reduce) return;
    gsap.set(peek, { yPercent: 100 });
    const s = SplitText.create(word, { type: 'chars' });
    gsap.from(s.chars, {
      yPercent: 100, opacity: 0, ease: OUT, duration: 1.1,
      stagger: { amount: 0.35, from: 'center', ease: 'power1.out' },
      scrollTrigger: { trigger: '.foot', start: 'top 85%', once: true },
    });
    // o panda espia por trás do nome quando o nome termina de subir
    gsap.to(peek, { yPercent: 0, duration: 0.9, ease: 'back.out(1.6)', delay: 0.9, scrollTrigger: { trigger: '.foot', start: 'top 85%', once: true } });
    if (finePointer) {
      const rot = gsap.quickTo(peek, 'rotation', { duration: 0.8, ease: 'power3.out' });
      const px = gsap.quickTo(peek, 'x', { duration: 0.8, ease: 'power3.out' });
      $('.foot').addEventListener('pointermove', (e) => {
        const nx = e.clientX / innerWidth - 0.5;
        rot(nx * 18); px(nx * 40);
      });
    }
  }

  /* ---------------- Abertura ---------------- */
  function loader() {
    return new Promise((resolve) => {
      if (root.classList.contains('no-loader') || reduce) { root.classList.add('no-loader'); resolve(); return; }
      try { sessionStorage.setItem('pnd-intro', '1'); } catch (e) {}
      if (lenis) lenis.stop();
      const el = $('.loader');
      const count = $('[data-count]');
      const n = { v: 0 };
      gsap.timeline({ onComplete: () => { el.remove(); if (lenis) lenis.start(); } })
        .from('.loader__panda', { opacity: 0, scale: 0.92, duration: 0.6, ease: OUT }, 0)
        .to(n, { v: 100, duration: 1.0, ease: 'power2.inOut', onUpdate: () => { count.textContent = Math.round(n.v); } }, 0.1)
        .to('.loader__inner', { opacity: 0, y: -20, duration: 0.4, ease: 'power2.in' }, 1.2)
        .fromTo(el, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.9, ease: INOUT }, 1.3)
        .add(resolve, 1.55); // o hero começa enquanto a cortina ainda sobe
    });
  }

  /* ---------------- Início ---------------- */
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  // esconde o hero até o split ficar pronto (evita piscar o texto inteiro)
  gsap.set('.hero__copy, .hero__art', { autoAlpha: 0 });

  Promise.all([fontsReady]).then(() => {
    marquee();
    dores();
    run();
    reveals();
    eco();
    why();
    steps();
    form();
    cases();
    footer();
    heroParallax();
    return loader();
  }).then(() => {
    gsap.set('.hero__copy, .hero__art', { autoAlpha: 1 });
    heroIntro();
    ScrollTrigger.refresh();
  });

  addEventListener('load', () => ScrollTrigger.refresh());
})();
