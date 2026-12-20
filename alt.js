/* =====================================================================
   КЕДРИК — «ЖИВАЯ КРАСКА» (alt-living-paint)
   Нативный скролл + sticky-главы, чернильные приливы, мазки-раскрытия,
   холст для рисования, лупа реставратора, режимы «Цвет / Контур / Тираж»
   и финальный миксер пигментов. Без зависимостей.
   ===================================================================== */
(() => {
  'use strict';

  const WET = window.WET;
  if (!WET) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const esc = (str = '') => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const MQ_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = MQ_REDUCED.matches;

  const html = document.documentElement;
  const body = document.body;

  const els = {
    page: $('#page'),
    main: $('#main'),
    topbar: $('#topbar'),
    atmo: $('#atmosphere'),
    atmoCanvas: $('#atmoCanvas'),
    splashCanvas: $('#splashCanvas'),
    menu: $('#menu'),
    menuBtn: $('#menuBtn'),
    menuNav: $('#menuNav'),
    gallery: $('#gallery')
  };

  const state = {
    lastScrollY: 0,
    currentSectionId: 'hero',
    activeIdx: -1,
    activePalette: null,
    palettes: null,
    auraColors: ['#2B46E0', '#F04A2A'],
    scrollPulse: 0,
    acts: [],
    chapters: [],
    locks: 0,
    lockedY: 0,
    menuOpen: false,
    menuTimer: null,
    galleryOpen: false,
    galleryIndex: -1,
    galleryTrigger: null,
    galleryOrigin: null,
    galleryAnim: null,
    galleryObservers: [],
    pageObservers: [],
    waveTimers: new WeakMap(),
    touchStage: null,
    touchHideTimer: null,
    mixDrops: []
  };

  /* ───────────────────────────── УТИЛИТЫ ───────────────────────────── */
  function hexToRgb(hex) {
    const h = String(hex || '').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 16, g: 16, b: 20 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }
  function rgbToHex({ r, g, b }) {
    return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function relLum({ r, g, b }) {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function readableInk(hex) {
    return relLum(hexToRgb(hex)) > 0.36 ? '#101014' : '#F5F0E6';
  }
  function isLight(hex) { return relLum(hexToRgb(hex)) > 0.36; }

  /* ───────────────────────────── SVG-МАЗКИ ───────────────────────────── */
  function brushStrokes(square) {
    const h = square ? 800 : 1000;
    const n = square ? 5 : 6;
    const step = h / n;
    const strokes = [];
    for (let i = 0; i < n; i++) {
      const y = step * (i + 0.5) + (i % 2 ? 10 : -8);
      const amp = 24 + (i % 3) * 8;
      const dir = i % 2 ? -1 : 1;
      const d = `M -46 ${(y + dir * amp * 0.4).toFixed(1)} C 170 ${(y - dir * amp).toFixed(1)}, 300 ${(y + dir * amp).toFixed(1)}, 432 ${(y + dir * amp * 0.2).toFixed(1)} S 676 ${(y - dir * amp).toFixed(1)}, 846 ${(y - dir * amp * 0.4).toFixed(1)}`;
      strokes.push({ d, w: square ? 224 : 232 });
    }
    return strokes;
  }

  function artSvg(src, id, opts = {}) {
    const { prefix = 'm', square = false, alt = '', extraClass = '' } = opts;
    const w = 800;
    const h = square ? 800 : 1000;
    const maskId = `${prefix}-${id}`;
    const strokes = brushStrokes(square);
    return `<svg class="art-svg ${extraClass}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(alt)}">
      <defs>
        <mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">
          <rect width="${w}" height="${h}" fill="#000"/>
          <g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
            ${strokes.map((s, i) => `<path class="brush-stroke" pathLength="1" d="${s.d}" stroke-width="${s.w}" style="--d:${(i * 0.1).toFixed(2)}s"/>`).join('')}
          </g>
        </mask>
      </defs>
      <image href="${esc(src)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" mask="url(#${maskId})"/>
    </svg>`;
  }

  /* ───────────────────────────── ШАБЛОНЫ ───────────────────────────── */
  const ARROW_CURVE = `<svg viewBox="0 0 64 34" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 22 C 16 4, 36 4, 54 22"/><path d="M44 12 L55 23 L59 8"/></svg>`;
  const ARROW_CURVE_2 = `<svg viewBox="0 0 64 34" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10 C 20 2, 36 8, 52 24"/><path d="M40 23 L53 25 L50 12"/></svg>`;

  // Волна-«обрез» — верхний край листа, которым следующая глава накрывает предыдущую.
  function ripSvg() {
    return `<svg class="sheet-rip" viewBox="0 0 1440 96" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path class="sheet-rip__body" d="M0 96 L0 62 C 110 24 230 80 370 54 C 510 28 640 86 790 52 C 940 18 1070 78 1210 50 C 1320 28 1390 50 1440 40 L1440 96 Z"/>
      <path class="sheet-rip__lip" d="M0 62 C 110 24 230 80 370 54 C 510 28 640 86 790 52 C 940 18 1070 78 1210 50 C 1320 28 1390 50 1440 40" fill="none" vector-effect="non-scaling-stroke"/>
      <g class="sheet-rip__drips">
        <path d="M352 54 c 9 2 13 8 12 16 c -1 9 -9 13 -17 8 c -7 -5 -7 -14 -3 -19 c 2 -4 5 -5 8 -5 z"/>
        <path d="M772 53 c 11 2 15 9 13 20 c -2 11 -12 16 -22 10 c -9 -6 -9 -17 -4 -24 c 3 -5 8 -6 13 -6 z"/>
        <path d="M1196 51 c 8 2 11 6 10 13 c -1 7 -8 11 -15 7 c -6 -4 -6 -12 -3 -16 c 2 -3 5 -4 8 -4 z"/>
      </g>
    </svg>`;
  }
  // Аура пигмента теперь живёт внутри каждого листа (чтобы быть видимой на непрозрачных главах).
  const GLOW_HTML = `<span class="sheet-glow" aria-hidden="true"><i></i><i></i></span>`;

  function artUnitHtml(p, opts = {}) {
    const { prefix = 'm', gallery = false } = opts;
    const id = p.id + (gallery ? '-g' : '');
    const title = `${p.titleTop} ${p.titleItalic}`;
    return `<div class="art-unit ${gallery ? 'art-unit--gallery' : ''}" data-art-unit>
      <div class="art-stage ${gallery ? 'art-stage--gallery' : ''}" data-loupe-stage data-mode="color" data-art-src="${esc(p.image)}">
        <div class="art-sheet ${gallery ? 'art-sheet--gallery' : ''}" data-art-sheet>
          <span class="tape tape--tl" aria-hidden="true"></span>
          <span class="tape tape--tr" aria-hidden="true"></span>
          <div class="art-paper">${artSvg(p.image, id, { prefix, alt: p.imageAlt })}</div>
          <div class="art-caption" aria-hidden="true"><span>${esc(p.num)} · ${esc(title)}</span><span>КЕДРИК / 2026</span></div>
        </div>
        <div class="loupe" data-loupe aria-hidden="true">
          <span class="loupe__glass" data-loupe-glass></span>
          <span class="loupe__label">лупа</span>
        </div>
      </div>
      <div class="art-modes" role="group" aria-label="Режим просмотра работы">
        <button type="button" class="mode-btn is-active" data-art-mode="color" aria-pressed="true">Цвет</button>
        <button type="button" class="mode-btn" data-art-mode="contour" aria-pressed="false">Контур</button>
        <button type="button" class="mode-btn" data-art-mode="print" aria-pressed="false">Тираж</button>
      </div>
      <p class="art-hint" data-loupe-hint aria-hidden="true">${gallery ? 'наведи или проведи по работе — лупа' : 'наведи или проведи по постеру — лупа'}</p>
    </div>`;
  }

  function heroTemplate() {
    const h = WET.hero;
    return `
    <section class="hero act" id="hero" data-atmo-bg="#EFE8DA" data-atmo-fg="#101014" data-atmo-accent="#2B46E0" aria-labelledby="heroTitle" style="--bg:#EFE8DA;--fg:#101014;--accent:#2B46E0;">
      ${GLOW_HTML}
      <div class="hero__inner">
        <div class="hero__copy">
          <p class="kicker"><i aria-hidden="true"></i>${esc(h.kicker)}</p>
          <h1 class="hero__title" id="heroTitle" data-wave>
            <span class="hero__title-top">${esc(h.titleTop)}</span>
            <span class="hero__title-italic">${esc(h.titleItalic)}</span>
          </h1>
          <p class="hero__lead">${esc(h.lead)}</p>
          <div class="hero__actions">
            <a class="btn btn--dark" href="#p01" data-scroll="p01"><span>${esc(h.cta)}</span><span class="btn__ico" aria-hidden="true">↓</span></a>
            <span class="hero__hand">${esc(h.handwritten)} ${ARROW_CURVE}</span>
          </div>
        </div>
        <div class="hero__visual">
          <div class="hero__art" data-hero-art>
            ${artSvg(h.art, 'hero', { prefix: 'hero', square: true, alt: h.artAlt })}
          </div>
          <div class="paint-zone" data-paint-zone>
            <div class="paint-zone__head">
              <div>
                <strong>${esc(h.paintTitle)}</strong>
                <span>${esc(h.paintNote)}</span>
              </div>
              <button class="paint-zone__clear" type="button" data-paint-clear>${esc(h.paintClear)}</button>
            </div>
            <div class="paint-zone__canvas-wrap">
              <canvas class="paint-zone__canvas" data-paint-canvas aria-label="Холст для рисования: выберите пигмент и проведите мышью или пальцем"></canvas>
              <div class="paint-zone__palette" role="group" aria-label="Выберите пигмент">
                ${WET.pigments.map((pg, i) => `<button class="well ${i === 0 ? 'is-active' : ''}" type="button" data-pigment="${pg.color}" data-pigment-name="${esc(pg.name)}" style="--well:${pg.color}" aria-label="Пигмент: ${esc(pg.name)}" aria-pressed="${i === 0}"><span class="well__dot"></span></button>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="hero__foot" aria-hidden="true"><span>${esc(h.scrollNote)}</span><span>01 — 06</span></div>
    </section>`;
  }

  function manifestTemplate() {
    const m = WET.manifest;
    const title = m.titleLines.map((line) => {
      if (line.startsWith('*') && line.endsWith('*')) return `<em>${esc(line.slice(1, -1))}</em>`;
      return `<span>${esc(line)}</span>`;
    }).join('');
    const notes = m.notes || [];
    return `
    <section class="manifest act" id="manifest" data-atmo-bg="#EFE8DA" data-atmo-fg="#101014" data-atmo-accent="#2B46E0" aria-labelledby="manifestTitle" style="--bg:#EFE8DA;--fg:#101014;--accent:#2B46E0;">
      ${ripSvg()}${GLOW_HTML}
      <div class="manifest__inner">
        <div class="manifest__head">
          <p class="kicker"><i aria-hidden="true"></i>${esc(m.kicker)}</p>
          <h2 class="manifest__title" id="manifestTitle" data-wave>${title}</h2>
          ${notes[0] ? `<p class="manifest__note manifest__note--a">${esc(notes[0].text)} ${ARROW_CURVE_2}</p>` : ''}
        </div>
        <div class="manifest__body">
          <div class="manifest__text reveal">
            ${m.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
          </div>
          <ul class="manifest__services reveal">
            ${m.services.map((it) => `
              <li>
                <span class="manifest__swatch" style="--p:${it.pigment}" aria-hidden="true"></span>
                <div><b>${esc(it.name)}</b><span>${esc(it.note)}</span></div>
                <span class="manifest__arrow" aria-hidden="true">↗</span>
              </li>`).join('')}
          </ul>
          ${notes[1] ? `<p class="manifest__note manifest__note--b">${esc(notes[1].text)}</p>` : ''}
          <div class="manifest__foot reveal">
            <a class="btn btn--dark" href="${esc(WET.brand.instagram)}" target="_blank" rel="noopener"><span>${esc(m.cta)}</span><span class="btn__ico" aria-hidden="true">↗</span></a>
            <span class="manifest__status">${esc(m.note)}</span>
          </div>
        </div>
      </div>
    </section>`;
  }

  function chapterTemplate(p) {
    const t = p.theme;
    const title = `${p.titleTop} ${p.titleItalic}`;
    return `
    <section class="chapter act ${p.long ? 'chapter--long' : ''}" id="${esc(p.id)}" data-num="${esc(p.num)}"
      data-atmo-bg="${esc(t.bg)}" data-atmo-fg="${esc(t.fg)}" data-atmo-accent="${esc(t.accent)}"
      aria-labelledby="${esc(p.id)}Title"
      style="--bg:${esc(t.bg)};--fg:${esc(t.fg)};--accent:${esc(t.accent)};--accent-ink:${esc(t.accentInk)};">
      <div class="chapter__stage">
        ${ripSvg()}${GLOW_HTML}
        <span class="chapter__ghost" aria-hidden="true">${esc(p.num)}</span>
        <div class="chapter__inner">
          <div class="chapter__copy">
            <div class="chapter__meta">
              <span class="chapter__num" aria-hidden="true">${esc(p.num)}</span>
              <span class="chapter__cat">${esc(p.category)}</span>
              <span class="chapter__year">${esc(p.year)}</span>
            </div>
            <h2 class="chapter__title" id="${esc(p.id)}Title" data-wave>
              <span>${esc(p.titleTop)}</span>
              <em>${esc(p.titleItalic)}</em>
            </h2>
            <p class="chapter__desc">${esc(p.short)}</p>
            <ul class="chapter__tags" aria-label="Теги">
              ${p.tags.map((tag) => `<li>${esc(tag)}</li>`).join('')}
            </ul>
          </div>
          <div class="chapter__visual">
            ${artUnitHtml(p, { prefix: 'm' })}
          </div>
          <div class="chapter__bottom">
            <button class="btn btn--chapter" type="button" data-open="${esc(p.id)}">
              <span>${esc(p.cta)}</span><span class="btn__ico" aria-hidden="true">↗</span>
            </button>
            <span class="chapter__hand" aria-hidden="true">${esc(p.handwritten)}</span>
          </div>
        </div>
      </div>
    </section>`;
  }

  function finalTemplate() {
    const f = WET.final;
    const b = WET.brand;
    const title = f.titleLines.map((line) => {
      if (line.startsWith('*') && line.endsWith('*')) return `<em>${esc(line.slice(1, -1))}</em>`;
      return `<span>${esc(line)}</span>`;
    }).join('');
    return `
    <section class="final act" id="final" data-atmo-bg="#EFE8DA" data-atmo-fg="#101014" data-atmo-accent="#F04A2A" aria-labelledby="finalTitle" style="--bg:#EFE8DA;--fg:#101014;--accent:#F04A2A;">
      ${ripSvg()}${GLOW_HTML}
      <div class="final__inner">
        <div class="final__head">
          <div>
            <p class="kicker"><i aria-hidden="true"></i>${esc(f.kicker)}</p>
            <h2 class="final__title" id="finalTitle" data-wave>${title}</h2>
          </div>
          <p class="final__lead">${esc(f.lead)}</p>
        </div>

        <div class="final__mixer" data-mixer>
          <div class="mixer__head">
            <h3>${esc(f.mixerTitle)}</h3>
            <p>${esc(f.mixerNote)}</p>
          </div>
          <div class="mixer__stage">
            <div class="mixer__blob-wrap">
              <div class="mixer__blob" data-mix-blob aria-hidden="true"></div>
              <span class="mixer__hex" data-mix-hex>${esc(f.mixerDefault)}</span>
            </div>
            <div class="mixer__wells" role="group" aria-label="Добавить пигмент в смесь">
              ${WET.pigments.map((pg) => `<button type="button" class="mix-well" data-mix-pigment="${pg.color}" data-mix-name="${esc(pg.name)}" style="--well:${pg.color}" aria-label="Добавить пигмент: ${esc(pg.name)}"><span aria-hidden="true"></span>${esc(pg.name)}</button>`).join('')}
            </div>
            <div class="mixer__cta-row">
              <a class="btn mixer__cta" data-mix-cta href="${esc(b.instagram)}" target="_blank" rel="noopener"><span>${esc(f.cta)}</span><span class="btn__ico" aria-hidden="true">↗</span></a>
              <button type="button" class="mixer__reset" data-mix-reset>${esc(f.mixerReset)}</button>
            </div>
            <p class="mixer__live" data-mix-live role="status" aria-live="polite"></p>
          </div>
        </div>

        <div class="final__contacts reveal">
          <a class="contact-link" href="${esc(b.instagram)}" target="_blank" rel="noopener"><span>Instagram</span><b>${esc(b.instagramHandle)} <i aria-hidden="true">↗</i></b></a>
          <a class="contact-link" href="mailto:${esc(b.email)}"><span>Email</span><b>${esc(b.email)} <i aria-hidden="true">↗</i></b></a>
          <a class="contact-link" href="${esc(b.telegram)}" target="_blank" rel="noopener"><span>Telegram</span><b>${esc(b.telegramHandle)} <i aria-hidden="true">↗</i></b></a>
        </div>

        <div class="final__foot">
          <span>© ${esc(b.year)} ${esc(b.name)} · ${esc(b.role)}</span>
          <span>${esc(f.thanks)}</span>
          <button class="up-btn" type="button" data-scroll="hero">Наверх ↑</button>
        </div>
      </div>
    </section>`;
  }

  function menuTemplate() {
    const items = [
      { id: 'hero', num: '00', title: 'Первый мазок', meta: 'Обложка' },
      { id: 'manifest', num: 'М', title: 'Манифест', meta: 'О себе и услугах' },
      ...WET.projects.map((p) => ({ id: p.id, num: p.num, title: p.nav, meta: p.category, dot: p.theme.bg })),
      { id: 'final', num: '07', title: 'Финал', meta: 'Смешать цвет и написать' }
    ];
    return items.map((it) => `
      <a href="#${esc(it.id)}" data-menu-link="${esc(it.id)}">
        <span class="mnum">${esc(it.num)}</span>
        ${it.dot ? `<i class="mdot" style="--dot:${it.dot}" aria-hidden="true"></i>` : ''}
        <span class="mtitle">${esc(it.title)}</span>
        <span class="mmeta">${esc(it.meta)}</span>
      </a>`).join('');
  }

  function fragmentTemplate(pc, i) {
    const rot = i % 2 ? 1.5 : -1.5;
    return `<figure class="fragment" data-fragment>
      <div class="fragment__sheet" style="--ratio:${esc(pc.ratio || '4/5')};--tile:${esc(pc.bg || '#101014')};--rot:${rot}deg">
        <span class="tape tape--mini ${i % 2 ? 'tape--r' : 'tape--l'}" aria-hidden="true"></span>
        <div class="fragment__art">
          <img src="${esc(pc.src)}" alt="${esc(pc.alt || pc.caption || '')}" loading="lazy" decoding="async" draggable="false" style="--pos:${esc(pc.pos || '50% 50%')};--zoom:${pc.zoom || 1};--origin:${esc(pc.origin || '50% 50%')}">
        </div>
        <div class="fragment__cap"><b>${esc(pc.number)}</b><span>${esc(pc.caption)}</span></div>
      </div>
      <figcaption><span class="fragment__note">${esc(pc.note || '')}</span></figcaption>
    </figure>`;
  }

  function galleryTemplate(index) {
    const p = WET.projects[index];
    const g = p.gallery;
    const t = p.theme;
    const nextIndex = (index + 1) % WET.projects.length;
    const next = WET.projects[nextIndex];
    const nextTitle = `${next.titleTop} ${next.titleItalic}`;
    const insta = WET.brand.instagram;
    const themeStyle = `--bg:${esc(t.bg)};--fg:${esc(t.fg)};--accent:${esc(t.accent)};--accent-ink:${esc(t.accentInk)};--g-bg:${esc(t.bg)};--g-fg:${esc(t.fg)};--g-accent:${esc(t.accent)};--g-accent-ink:${esc(t.accentInk)};`;
    const metaHTML = g.meta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

    return `
      <div class="gallery__bar">
        <button class="gallery__bar-btn gallery__bar-btn--back" type="button" data-gallery-close>
          <span aria-hidden="true">←</span><span>К холсту</span>
        </button>
        <span class="gallery__bar-mid" aria-hidden="true">КЕДРИК · разглядеть · ${esc(p.num)} / 06</span>
        <button class="gallery__bar-btn gallery__bar-btn--close" type="button" data-gallery-close aria-label="Закрыть проект">
          <span>Закрыть</span>
          <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M1 1l12 12M13 1L1 13"/></svg>
        </button>
      </div>

      <div class="gallery__scroll" id="galleryScroll" tabindex="-1">
        <article class="gallery__article">
          <header class="gallery__hero" style="${themeStyle}">
            <div class="gallery__hero-copy">
              <p class="kicker"><i aria-hidden="true"></i>${esc(g.kicker)}</p>
              <h2 class="gallery__title" id="galleryTitle">
                <span>${esc(p.titleTop)}</span>
                <em>${esc(p.titleItalic)}</em>
              </h2>
              <p class="gallery__lead">${esc(g.lead)}</p>
              <dl class="gallery__meta">${metaHTML}</dl>
              <p class="gallery__cue" aria-hidden="true">листай — внутри ещё фрагменты ↓</p>
            </div>
            <div class="gallery__hero-art">
              ${artUnitHtml(p, { prefix: 'g', gallery: true })}
            </div>
          </header>

          <section class="gallery__story" aria-label="Идея работы">
            <div class="gallery__story-left reveal">
              <span class="gallery__margin-note">из чего сделана работа</span>
              <p class="gallery__idea">${esc(g.idea)}</p>
            </div>
            <blockquote class="gallery__quote reveal">${esc(g.quote)}</blockquote>
          </section>

          <section class="gallery__pieces-wrap" aria-labelledby="fragmentsTitle">
            <div class="gallery__pieces-head reveal">
              <h3 id="fragmentsTitle">Фрагменты</h3>
              <span class="gallery__hand">смотри медленнее</span>
            </div>
            <div class="gallery__pieces">
              ${g.pieces.map((pc, i) => fragmentTemplate(pc, i)).join('')}
            </div>
          </section>

          <footer class="gallery__outro" style="${themeStyle}">
            <div class="gallery__outro-inner">
              <span class="gallery__outro-hand" aria-hidden="true">продолжение следует…</span>
              <h3 class="gallery__outro-title">Хочешь такой же <em>смелый проект?</em></h3>
              <div class="gallery__outro-actions">
                <button class="btn btn--chapter" type="button" data-next-gallery="${nextIndex}">
                  <span>Следующий: ${esc(next.num)} ${esc(nextTitle)}</span><span class="btn__ico" aria-hidden="true">→</span>
                </button>
                <a class="btn btn--chapter" href="${esc(insta)}" target="_blank" rel="noopener">
                  <span>Хочу так же</span><span class="btn__ico" aria-hidden="true">↗</span>
                </a>
                <button class="gallery__to-canvas" type="button" data-gallery-close>← вернуться к холсту</button>
              </div>
            </div>
          </footer>
        </article>
      </div>`;
  }

  /* ───────────────────────────── РЕНДЕР СТРАНИЦЫ ───────────────────────────── */
  function renderPage() {
    els.page.innerHTML =
      '<div class="hero-wrap">' + heroTemplate() + '</div>' +
      '<div class="manifest-wrap">' + manifestTemplate() + '</div>' +
      WET.projects.map(chapterTemplate).join('') +
      finalTemplate();
    els.acts = $$('.act', els.page);
    els.chapters = $$('.chapter', els.page);
    els.menuNav.innerHTML = menuTemplate();
    applyGlowColors();
  }

  function applyGlowColors() {
    els.acts.forEach((act) => {
      const bg = act.dataset.atmoBg || '#EFE8DA';
      const fg = act.dataset.atmoFg || '#101014';
      const accent = act.dataset.atmoAccent || '#2B46E0';
      const pal = { bg, fg, accent, bgRgb: hexToRgb(bg), fgRgb: hexToRgb(fg), accRgb: hexToRgb(accent) };
      const cols = auraColorsFor(pal) || [accent, '#F04A2A'];
      act.style.setProperty('--glow2', cols[1] || '#F04A2A');
    });
  }

  /* ───────────────────────────── АТМОСФЕРА: ЖИДКИЙ МРАМОР ───────────────────────────── */
  const NOISE_N = 64;
  const NOISE_MASK = NOISE_N - 1;
  const noiseTable = new Float32Array(NOISE_N * NOISE_N);
  (() => {
    let seed = 0x9e3779b9;
    for (let i = 0; i < noiseTable.length; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      noiseTable[i] = (seed >>> 0) / 4294967295;
    }
  })();

  function noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & NOISE_MASK, x1 = (x0 + 1) & NOISE_MASK;
    const yi0 = yi & NOISE_MASK, yi1 = (yi0 + 1) & NOISE_MASK;
    const y0 = yi0 * NOISE_N, y1 = yi1 * NOISE_N;
    const a = noiseTable[y0 + x0], b = noiseTable[y0 + x1], c = noiseTable[y1 + x0], d = noiseTable[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const bg = {
    W: 0, H: 0, ctx: null, img: null,
    pair: 0, t: 0, flow: 0, raf: 0, lastTick: 0, lastDraw: 0, flatKey: '', pulse: 0
  };

  function sizeAtmoCanvas() {
    const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
    let W = finePointer ? 230 : 130;
    let H = Math.max(60, Math.round(W * vh / vw));
    const maxPx = finePointer ? 24000 : 10500;
    if (W * H > maxPx) {
      const k = Math.sqrt(maxPx / (W * H));
      W = Math.max(80, Math.round(W * k));
      H = Math.max(60, Math.round(H * k));
    }
    bg.W = W; bg.H = H;
    els.atmoCanvas.width = W; els.atmoCanvas.height = H;
    bg.ctx = els.atmoCanvas.getContext('2d');
    bg.img = bg.ctx.createImageData(W, H);
    bg.flatKey = '';
  }

  function paintFlat(palette) {
    if (!bg.ctx || !palette) return;
    if (bg.flatKey === palette.bg) return;
    bg.flatKey = palette.bg;
    bg.ctx.fillStyle = palette.bg;
    bg.ctx.fillRect(0, 0, bg.W, bg.H);
  }

  // Жидкий мрамор: два пигмента и прожилки акцента, смешанные domain-warped шумом.
  // Прогресс t приходит из скролла (0 — предыдущая глава, 1 — следующая), поэтому цвет
  // никогда не «прыгает»: он непрерывно перетекает вместе с прокруткой.
  function renderMarbling(pair, t, flow) {
    const A = state.palettes[pair], B = state.palettes[pair + 1];
    if (!A || !B) return;
    const W = bg.W, H = bg.H, data = bg.img.data;
    const a0 = A.bgRgb, b0 = B.bgRgb, c0 = B.accRgb;
    const K = 0.44;
    const tt = clamp(t, 0, 1);
    const shift = tt * (1 + 2 * K) - K;
    const span = 2 * K;
    const veinAmp = 4 * tt * (1 - tt);
    const aspect = W / H;
    let idx = 0;
    for (let y = 0; y < H; y++) {
      const py = (y + 0.5) / H;
      for (let x = 0; x < W; x++) {
        const px = ((x + 0.5) / W) * aspect;
        const w1 = noise2(px * 2.5 + flow * 0.11, py * 2.5 * aspect - flow * 0.07);
        const w2 = noise2(px * 2.5 - flow * 0.08 + 17.3, py * 2.5 * aspect + flow * 0.09 + 5.1);
        const n1 = noise2(px * 3.6 + w1 * 2.1 + flow * 0.14, py * 3.6 * aspect + w2 * 2.1 - flow * 0.12);
        const n2 = noise2(px * 6.8 - w2 * 1.7 - flow * 0.17 + 3.7, py * 6.8 * aspect + w1 * 1.7 + flow * 0.15 + 8.2);
        const n = n1 * 0.68 + n2 * 0.32;
        let a = shift + (n - 0.5) * span;
        a = a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
        const ridge = 1 - Math.abs(2 * n - 1);
        let vein = (Math.pow(ridge, 7) * 1.15 + Math.pow(1 - Math.abs(2 * n2 - 1), 5) * 0.28) * veinAmp;
        let r = a0.r + (b0.r - a0.r) * a;
        let g = a0.g + (b0.g - a0.g) * a;
        let b = a0.b + (b0.b - a0.b) * a;
        if (vein > 0.004) {
          vein = vein > 1 ? 1 : vein;
          r += (c0.r - r) * vein; g += (c0.g - g) * vein; b += (c0.b - b) * vein;
        }
        data[idx++] = r; data[idx++] = g; data[idx++] = b; data[idx++] = 255;
      }
    }
    bg.ctx.putImageData(bg.img, 0, 0);
    bg.flatKey = '';
  }

  function atmoTick(now) {
    bg.raf = 0;
    const A = state.palettes[bg.pair], B = state.palettes[bg.pair + 1];
    if (!A || !B) return;
    const active = bg.t > 0.003 && bg.t < 0.997 && A.bg !== B.bg;
    if (!active) { paintFlat(bg.t >= 0.5 ? B : A); return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - (bg.lastTick || now)) / 1000));
    bg.lastTick = now;
    bg.flow += dt * (0.62 + bg.pulse * 1.1);
    bg.pulse *= Math.pow(0.04, dt);
    if (now - bg.lastDraw >= (finePointer ? 31 : 46)) {
      bg.lastDraw = now;
      renderMarbling(bg.pair, bg.t, bg.flow);
    }
    bg.raf = requestAnimationFrame(atmoTick);
  }

  function startAtmo() {
    if (bg.raf) return;
    bg.lastTick = performance.now();
    bg.lastDraw = 0;
    bg.raf = requestAnimationFrame(atmoTick);
  }

  function stopAtmo() {
    if (bg.raf) cancelAnimationFrame(bg.raf);
    bg.raf = 0;
  }

  function buildPalettes() {
    state.palettes = els.acts.map((act) => ({
      id: act.id,
      bg: act.dataset.atmoBg,
      fg: act.dataset.atmoFg,
      accent: act.dataset.atmoAccent || '#2B46E0',
      bgRgb: hexToRgb(act.dataset.atmoBg),
      fgRgb: hexToRgb(act.dataset.atmoFg),
      accRgb: hexToRgb(act.dataset.atmoAccent || '#2B46E0')
    }));
  }

  function auraColorsFor(palette) {
    const second = ['#F04A2A', '#2B46E0', '#F2C14E'].find((c) => {
      const x = hexToRgb(c), b = palette.bgRgb, f = palette.fgRgb;
      return Math.hypot(x.r - b.r, x.g - b.g, x.b - b.b) > 120 &&
             Math.hypot(x.r - f.r, x.g - f.g, x.b - f.b) > 120;
    }) || palette.accent;
    return [palette.accent, second];
  }

  function setActivePalette(index) {
    if (index === state.activeIdx) return;
    const p = state.palettes[clamp(index, 0, state.palettes.length - 1)];
    if (!p) return;
    state.activeIdx = index;
    state.activePalette = p;
    state.auraColors = auraColorsFor(p);
    html.style.setProperty('--bg-now', p.bg);
    html.style.setProperty('--fg-now', p.fg);
    html.style.setProperty('--acc-now', p.accent);
    els.atmo.dataset.tone = isLight(p.bg) ? 'light' : 'dark';
    state.currentSectionId = p.id;
    if (!state.galleryOpen && !state.menuOpen) {
      const target = '#' + p.id;
      if (location.hash !== target) {
        try { history.replaceState(null, '', target); } catch (e) { /* noop */ }
      }
    }
  }

  // Прогресс перехода = то, насколько следующая глава уже въехала в экран.
  // 0 — фон предыдущей главы, 1 — фон следующей. Между ними — жидкий мрамор.
  function computeMix() {
    const vh = Math.max(1, window.innerHeight);
    const start = vh * 0.52;
    const end = vh * 0.06;
    const count = els.acts.length;
    let pair = 0, t = 0, found = false;
    for (let i = 0; i < count - 1; i++) {
      const top = els.acts[i + 1].getBoundingClientRect().top;
      if (top > start) { pair = i; t = 0; found = true; break; }
      if (top > end) { pair = i; t = clamp((start - top) / (start - end), 0, 1); found = true; break; }
    }
    if (!found) { pair = count - 2; t = 1; }
    return { pair, t };
  }

  function updateBackground(immediate = false) {
    if (!state.palettes) return;
    const mix = computeMix();
    bg.pair = clamp(mix.pair, 0, state.palettes.length - 2);
    bg.t = mix.t;
    const A = state.palettes[bg.pair], B = state.palettes[bg.pair + 1];
    setActivePalette(bg.t >= 0.5 ? bg.pair + 1 : bg.pair);
    if (immediate || reduced || !A || !B || A.bg === B.bg || bg.t <= 0.003 || bg.t >= 0.997) {
      stopAtmo();
      els.atmo.classList.remove('is-marbling');
      paintFlat(bg.t >= 0.5 ? B : A);
      return;
    }
    bg.flatKey = '';
    els.atmo.classList.add('is-marbling');
    startAtmo();
  }

  /* ───────────────────────────── СКРОЛЛ ───────────────────────────── */
  let scrollRaf = 0;
  function onScroll() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const y = window.scrollY;
      state.scrollPulse = clamp(Math.abs(y - state.lastScrollY) / 70, 0, 1);
      bg.pulse = Math.max(bg.pulse, state.scrollPulse);
      updateDeck();
      updateBackground();
      updateChapterProgress();
      // лёгкий параллакс обложки
      const heroArt = $('.hero__art', els.page);
      if (heroArt) {
        const p = clamp(y / window.innerHeight, 0, 1.2);
        heroArt.style.setProperty('--hp', p.toFixed(3));
      }
      state.lastScrollY = y;
      snapshotDeck();
    });
  }

  function updateChapterProgress() {
    const vh = window.innerHeight;
    const items = [];
    for (const ch of els.chapters) {
      const r = ch.getBoundingClientRect();
      if (r.bottom < -120 || r.top > vh + 120) continue;
      const total = Math.max(1, r.height - vh);
      items.push({ ch, p: clamp(-r.top / total, 0, 1) });
    }
    for (const it of items) it.ch.style.setProperty('--p', it.p.toFixed(3));
  }

  /* ───────────────────────────── REVEAL / МАЗКИ ───────────────────────────── */
  function observePage() {
    if ('IntersectionObserver' in window && !reduced) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('is-in');
            io.unobserve(en.target);
          }
        });
      }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
      $$('.reveal', els.page).forEach((el) => io.observe(el));
      state.pageObservers.push(io);

      const artIO = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            const stage = en.target;
            stage.classList.add('is-painted');
            artIO.unobserve(stage);
          }
        });
      }, { threshold: 0.34 });
      els.chapters.forEach((ch) => {
        const stage = $('.art-stage', ch);
        if (stage) artIO.observe(stage);
      });
      state.pageObservers.push(artIO);
    } else {
      $$('.reveal', els.page).forEach((el) => el.classList.add('is-in'));
      $$('.art-stage', els.page).forEach((el) => el.classList.add('is-painted'));
    }
    // hero-арт проявляется сразу после загрузки
    const heroArt = $('.art-stage, .hero__art', els.page);
    const heroSvg = $('.hero__art .art-svg', els.page);
    if (heroSvg) {
      if (reduced) heroSvg.classList.add('is-painted');
      else requestAnimationFrame(() => requestAnimationFrame(() => heroSvg.classList.add('is-painted')));
    }
  }

  /* ───────────────────────────── ЖИВАЯ ТИПОГРАФИКА ───────────────────────────── */
  function splitWave(el) {
    if (el.dataset.waveReady || reduced) return;
    const original = el.textContent.replace(/\s+/g, ' ').trim();
    let idx = 0;
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const ch of Array.from(node.textContent)) {
          if (/\s/.test(ch)) {
            frag.appendChild(document.createTextNode(' '));
          } else {
            const span = document.createElement('span');
            span.className = 'wv';
            span.style.setProperty('--wi', String(idx % 26));
            span.textContent = ch;
            frag.appendChild(span);
            idx++;
          }
        }
        node.parentNode.replaceChild(frag, node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        Array.from(node.childNodes).forEach(walk);
      }
    };
    Array.from(el.childNodes).forEach(walk);
    el.dataset.waveReady = '1';
    el.setAttribute('aria-label', original);
  }

  function triggerWave(el) {
    if (reduced || !el || !el.dataset.waveReady) return;
    if (el.classList.contains('is-waving')) return;
    el.classList.add('is-waving');
    const t = setTimeout(() => {
      el.classList.remove('is-waving');
      state.waveTimers.delete(el);
    }, 1150);
    state.waveTimers.set(el, t);
  }

  function initWaveType() {
    if (reduced) return;
    $$('[data-wave]', els.page).forEach(splitWave);
    document.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-wave]');
      if (el && !el.contains(e.relatedTarget)) triggerWave(el);
    }, { passive: true });
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-wave]');
      if (el) triggerWave(el);
    }, { passive: true });
    // заголовок «оживает» сам, как только въехал в экран — одинаково на телефоне и ноутбуке
    if ('IntersectionObserver' in window) {
      const waveIO = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            triggerWave(en.target);
            waveIO.unobserve(en.target);
          }
        });
      }, { threshold: 0.4 });
      $$('[data-wave]', els.page).forEach((el) => waveIO.observe(el));
      state.pageObservers.push(waveIO);
    }
  }

  /* ───────────────────────────── ЖИВОЙ ХОЛСТ (HERO) ───────────────────────────── */
  function initPaintZone() {
    const zone = $('[data-paint-zone]', els.page);
    if (!zone) return;
    const wrap = $('.paint-zone__canvas-wrap', zone);
    const canvas = $('[data-paint-canvas]', zone);
    const clearBtn = $('[data-paint-clear]', zone);
    const wells = $$('.well', zone);
    const ctx = canvas.getContext('2d');
    let activePigment = WET.pigments[0].color;
    let drawing = false;
    let activePointer = null;
    let last = null;
    let dpr = 1;
    let ro = null;

    function resize(clear = true) {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (clear) {
        ctx.clearRect(0, 0, rect.width, rect.height);
        zone.classList.remove('is-drawn');
      }
    }

    function pos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 };
    }

    function widthFor(p, e) {
      const base = e.pointerType === 'touch' ? 17 : 13;
      return base + (p.p || 0.5) * 9;
    }

    function drawDot(pt, e) {
      const w = widthFor(pt, e);
      ctx.fillStyle = activePigment;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, w * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function drawStroke(a, b, e) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const w = widthFor(b, e);
      const offs = [-0.3, 0.04, 0.32];
      const widths = [0.36, 0.62, 0.3];
      const alphas = [0.5, 0.9, 0.42];
      for (let k = 0; k < offs.length; k++) {
        const off = offs[k] * w;
        ctx.strokeStyle = activePigment;
        ctx.globalAlpha = alphas[k];
        ctx.lineWidth = w * widths[k];
        ctx.beginPath();
        ctx.moveTo(a.x + nx * off, a.y + ny * off);
        ctx.lineTo(b.x + nx * off, b.y + ny * off);
        ctx.stroke();
      }
      // основная масса мазка
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = w * 0.52;
      ctx.strokeStyle = activePigment;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      zone.classList.add('is-drawn');
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      drawing = true;
      activePointer = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      last = pos(e);
      drawDot(last, e);
      zone.classList.add('is-drawn');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || e.pointerId !== activePointer) return;
      e.preventDefault();
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const list = events.length ? events : [e];
      for (const ev of list) {
        const pt = pos(ev);
        pt.p = e.pressure || pt.p;
        if (last) drawStroke(last, pt, e);
        last = pt;
      }
    });
    const end = (e) => {
      if (e.pointerId !== activePointer && e.type !== 'pointercancel') return;
      drawing = false;
      activePointer = null;
      last = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', () => { drawing = false; activePointer = null; last = null; });

    wells.forEach((btn) => {
      btn.addEventListener('click', () => {
        activePigment = btn.dataset.pigment;
        wells.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });

    clearBtn.addEventListener('click', () => {
      const r = wrap.getBoundingClientRect();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      zone.classList.remove('is-drawn');
      void r;
    });

    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => resize(true));
      ro.observe(wrap);
    } else {
      window.addEventListener('resize', () => resize(true));
    }
    requestAnimationFrame(() => resize(true));
  }

  /* ───────────────────────────── ФИНАЛЬНЫЙ МИКСЕР ───────────────────────────── */
  function initMixer() {
    const root = $('[data-mixer]', els.page);
    if (!root) return;
    const blob = $('[data-mix-blob]', root);
    const hexEl = $('[data-mix-hex]', root);
    const cta = $('[data-mix-cta]', root);
    const reset = $('[data-mix-reset]', root);
    const live = $('[data-mix-live]', root);
    const wells = $$('[data-mix-pigment]', root);

    function update(announce) {
      const drops = state.mixDrops;
      let hex;
      let fg;
      if (!drops.length) {
        hex = '#101014';
        fg = '#F5F0E6';
        hexEl.textContent = WET.final.mixerDefault;
      } else {
        let r = 0, g = 0, b = 0;
        drops.forEach((c) => {
          const rgb = hexToRgb(c);
          r += rgb.r; g += rgb.g; b += rgb.b;
        });
        const n = drops.length;
        hex = rgbToHex({ r: r / n, g: g / n, b: b / n });
        fg = readableInk(hex);
        hexEl.textContent = hex;
      }
      const tone = readableInk(hex);
      root.style.setProperty('--mix', hex);
      root.style.setProperty('--mix-fg', drops.length ? fg : '#F5F0E6');
      blob.style.backgroundColor = hex;
      blob.style.setProperty('--mix-ink', drops.length ? tone : '#F5F0E6');
      cta.style.backgroundColor = hex;
      cta.style.color = drops.length ? fg : '#F5F0E6';
      wells.forEach((b) => b.classList.toggle('is-used', drops.includes(b.dataset.mixPigment)));
      if (announce) {
        live.textContent = drops.length
          ? `Получился оттенок ${hex}. В смеси ${drops.length} ${drops.length === 1 ? 'капля' : drops.length < 5 ? 'капли' : 'капель'}.`
          : 'Смесь сброшена. Чистый холст.';
      }
    }

    wells.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mixDrops.push(btn.dataset.mixPigment);
        if (state.mixDrops.length > 5) state.mixDrops.shift();
        update(true);
        blob.classList.remove('is-pulse');
        void blob.offsetWidth;
        blob.classList.add('is-pulse');
      });
    });
    reset.addEventListener('click', () => {
      state.mixDrops = [];
      update(true);
    });
    update(false);
  }

  /* ───────────────────────────── ЛУПА И РЕЖИМЫ ───────────────────────────── */
  function hideLoupe(stage) {
    if (!stage) return;
    const loupe = $('.loupe', stage);
    if (loupe) loupe.classList.remove('is-on');
    stage.classList.remove('is-loupe-on');
    const sheet = $('.art-sheet', stage);
    if (sheet) { sheet.style.removeProperty('--rx'); sheet.style.removeProperty('--ry'); }
  }

  function updateLoupe(stage, clientX, clientY, pointerType) {
    if (!stage) return;
    const paper = $('.art-paper', stage);
    const loupe = $('.loupe', stage);
    const glass = $('.loupe__glass', stage);
    const src = stage.dataset.artSrc;
    if (!paper || !loupe || !glass || !src) return;
    const r = paper.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const lx = clamp(clientX - r.left, 0, r.width);
    const ly = clamp(clientY - r.top, 0, r.height);
    if (clientX < r.left - 8 || clientX > r.right + 8 || clientY < r.top - 8 || clientY > r.bottom + 8) {
      hideLoupe(stage);
      return;
    }
    const size = loupe.offsetWidth || 140;
    const zoom = 2.15;
    glass.style.backgroundImage = `url("${src}")`;
    glass.style.backgroundSize = `${(r.width * zoom).toFixed(1)}px ${(r.height * zoom).toFixed(1)}px`;
    glass.style.backgroundPosition = `${(-(lx * zoom - size / 2)).toFixed(1)}px ${(-(ly * zoom - size / 2)).toFixed(1)}px`;
    let cx = clientX - sr.left;
    let cy = clientY - sr.top;
    if (pointerType === 'touch') cy -= 58;
    cx = clamp(cx, size / 2, Math.max(size / 2, sr.width - size / 2));
    cy = clamp(cy, size / 2, Math.max(size / 2, sr.height - size / 2));
    loupe.style.transform = `translate3d(${(cx - size / 2).toFixed(1)}px, ${(cy - size / 2).toFixed(1)}px, 0)`;
    loupe.classList.add('is-on');
    stage.classList.add('is-loupe-on');
    // лёгкий 3D-наклон листа к курсору (только мышь; на касании лист не наклоняем)
    const sheet = $('.art-sheet', stage);
    if (sheet) {
      if (pointerType === 'touch') {
        sheet.style.removeProperty('--rx'); sheet.style.removeProperty('--ry');
      } else {
        const nx = clamp(lx / r.width, 0, 1) - 0.5;
        const ny = clamp(ly / r.height, 0, 1) - 0.5;
        sheet.style.setProperty('--rx', (-ny * 7).toFixed(2) + 'deg');
        sheet.style.setProperty('--ry', (nx * 9).toFixed(2) + 'deg');
      }
    }
    const unit = stage.closest('[data-art-unit]');
    const hint = unit ? $('.art-hint', unit) : null;
    if (hint) hint.classList.add('is-hidden');
    const label = $('.loupe__label', loupe);
    if (label) label.textContent = stage.dataset.mode === 'contour' ? 'контур' : stage.dataset.mode === 'print' ? 'тираж' : 'лупа';
  }

  function setArtMode(stage, mode) {
    if (!stage) return;
    stage.dataset.mode = mode;
    const unit = stage.closest('[data-art-unit]');
    if (unit) {
      $$('[data-art-mode]', unit).forEach((b) => {
        const on = b.dataset.artMode === mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    const loupe = $('.loupe', stage);
    const label = loupe ? $('.loupe__label', loupe) : null;
    if (label) label.textContent = mode === 'contour' ? 'контур' : mode === 'print' ? 'тираж' : 'лупа';
  }

  function initArtInteractions() {
    document.addEventListener('pointerdown', (e) => {
      const stage = e.target.closest('[data-loupe-stage]');
      if (!stage) return;
      if (e.pointerType === 'touch') {
        clearTimeout(state.touchHideTimer);
        state.touchStage = stage;
        updateLoupe(stage, e.clientX, e.clientY, 'touch');
      }
    }, { passive: true });

    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (state.touchStage) updateLoupe(state.touchStage, e.clientX, e.clientY, 'touch');
        return;
      }
      const stage = e.target.closest ? e.target.closest('[data-loupe-stage]') : null;
      if (stage) updateLoupe(stage, e.clientX, e.clientY, 'mouse');
      $$('[data-loupe-stage].is-loupe-on').forEach((s) => { if (s !== stage) hideLoupe(s); });
    }, { passive: true });

    const endTouch = () => {
      if (!state.touchStage) return;
      const stage = state.touchStage;
      state.touchStage = null;
      clearTimeout(state.touchHideTimer);
      state.touchHideTimer = setTimeout(() => {
        if (state.touchStage !== stage) hideLoupe(stage);
      }, 520);
    };
    document.addEventListener('pointerup', endTouch, { passive: true });
    document.addEventListener('pointercancel', endTouch, { passive: true });

    document.addEventListener('pointerout', (e) => {
      if (e.pointerType === 'touch') return;
      const stage = e.target.closest ? e.target.closest('[data-loupe-stage]') : null;
      if (!stage) return;
      const to = e.relatedTarget;
      if (!to || !stage.contains(to)) hideLoupe(stage);
    }, { passive: true });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-art-mode]');
      if (!btn) return;
      const unit = btn.closest('[data-art-unit]');
      const stage = unit ? $('[data-loupe-stage]', unit) : null;
      if (stage) setArtMode(stage, btn.dataset.artMode);
    });
  }

  /* ───────────────────────────── БЛОКИРОВКА СКРОЛЛА ───────────────────────────── */
  function lockScroll() {
    if (state.locks === 0) {
      state.lockedY = window.scrollY;
      body.style.top = `-${state.lockedY}px`;
    }
    state.locks++;
    html.classList.add('is-locked');
  }
  function unlockScroll() {
    if (state.locks === 0) return;
    state.locks--;
    if (state.locks === 0) {
      html.classList.remove('is-locked');
      body.style.top = '';
      window.scrollTo(0, state.lockedY);
    }
  }

  /* ───────────────────────────── НАВИГАЦИЯ ───────────────────────────── */
  function scrollToSection(id, smooth = true) {
    const el = document.getElementById(id);
    if (!el) return;
    const top = sectionTop(id);
    window.scrollTo({ top, behavior: smooth && !reduced ? 'smooth' : 'auto' });
    if (!state.galleryOpen) {
      try { history.replaceState(null, '', '#' + id); } catch (e) { /* noop */ }
    }
  }

  function trapFocus(container, e) {
    if (!container) return;
    const focusables = $$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea', container)
      .filter((el) => !el.hasAttribute('hidden') && el.offsetParent !== null && !el.closest('[inert]'));
    if (!focusables.length) { e.preventDefault(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !container.contains(active))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (active === last || !container.contains(active))) {
      e.preventDefault(); first.focus();
    }
  }

  /* ───────────────────────────── МЕНЮ ───────────────────────────── */
  function openMenu() {
    if (state.menuOpen || state.galleryOpen) return;
    state.menuOpen = true;
    clearTimeout(state.menuTimer);
    els.menu.hidden = false;
    lockScroll();
    $$('#menuNav a').forEach((a) => a.classList.toggle('is-current', a.dataset.menuLink === state.currentSectionId));
    requestAnimationFrame(() => els.menu.classList.add('is-open'));
    els.menuBtn.setAttribute('aria-expanded', 'true');
    const txt = $('.menu-btn__text', els.menuBtn);
    if (txt) txt.textContent = 'Закрыть';
    els.page.inert = true;
    els.topbar.inert = true;
    setTimeout(() => {
      if (!state.menuOpen) return;
      const first = $('.menu__close', els.menu);
      if (first) first.focus({ preventScroll: true });
    }, 60);
  }

  function closeMenu(restoreFocus = true, after) {
    if (!state.menuOpen) {
      if (typeof after === 'function') after();
      return;
    }
    state.menuOpen = false;
    els.menu.classList.remove('is-open');
    els.menuBtn.setAttribute('aria-expanded', 'false');
    const txt = $('.menu-btn__text', els.menuBtn);
    if (txt) txt.textContent = 'Меню';
    els.page.inert = false;
    els.topbar.inert = false;
    unlockScroll();
    clearTimeout(state.menuTimer);
    state.menuTimer = setTimeout(() => {
      if (!state.menuOpen) els.menu.hidden = true;
    }, 640);
    if (restoreFocus) els.menuBtn.focus({ preventScroll: true });
    if (typeof after === 'function') after();
  }

  /* ───────────────────────────── ГАЛЕРЕЯ ───────────────────────────── */
  function cleanupGallery() {
    state.galleryObservers.forEach((o) => { try { o.disconnect(); } catch (e) { /* noop */ } });
    state.galleryObservers = [];
  }

  function setGalleryOrigin(trigger) {
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    if (trigger && trigger.getBoundingClientRect) {
      const r = trigger.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        x = clamp(r.left + r.width / 2, 0, window.innerWidth);
        y = clamp(r.top + r.height / 2, 0, window.innerHeight);
      }
    }
    state.galleryOrigin = { x, y };
    return state.galleryOrigin;
  }

  function clipCircle(radius, origin) {
    return `circle(${Math.max(0, radius)}px at ${origin.x}px ${origin.y}px)`;
  }

  function wireGallery(index) {
    const scrollEl = $('#galleryScroll', els.gallery);
    if (!scrollEl) return;
    const stage = $('.art-stage', els.gallery);
    const heroSvg = $('.art-stage .art-svg', els.gallery);
    if (stage) {
      // мазок-раскрытие запускаем после отрисовки
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (heroSvg) stage.classList.add('is-painted');
      }));
    }

    if ('IntersectionObserver' in window && !reduced) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('is-in');
            io.unobserve(en.target);
          }
        });
      }, { root: scrollEl, threshold: 0.12, rootMargin: '0px 0px -4% 0px' });
      $$('.fragment, .reveal', scrollEl).forEach((el) => io.observe(el));
      state.galleryObservers.push(io);
    } else {
      $$('.fragment, .reveal', scrollEl).forEach((el) => el.classList.add('is-in'));
    }
    scrollEl.scrollTop = 0;
    scrollEl.focus({ preventScroll: true });
  }

  function openGallery(index, options = {}) {
    const { trigger = null, fromHistory = false, instant = false, fromNext = false } = options;
    const p = WET.projects[index];
    if (!p) return;

    if (!fromNext) {
      setGalleryOrigin(trigger || document.activeElement);
    }
    if (!fromNext && !state.galleryOpen) {
      state.galleryTrigger = trigger || document.activeElement;
      lockScroll();
    }

    state.galleryIndex = index;
    state.galleryOpen = true;
    cleanupGallery();
    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } state.galleryAnim = null; }

    els.gallery.hidden = false;
    els.gallery.innerHTML = galleryTemplate(index);
    els.gallery.style.removeProperty('clip-path');
    els.page.inert = true;
    els.topbar.inert = true;
    document.title = `${p.nav} — Кедрик · живая краска`;

    wireGallery(index);

    if (!fromHistory) {
      try { history.pushState({ gallery: true }, '', `#${p.id}/open`); } catch (e) { /* noop */ }
    }

    const origin = state.galleryOrigin || setGalleryOrigin(trigger);
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 52;
    if (!instant && !reduced && typeof els.gallery.animate === 'function') {
      try {
        state.galleryAnim = els.gallery.animate(
          [{ clipPath: clipCircle(0, origin) }, { clipPath: clipCircle(radius, origin) }],
          { duration: fromNext ? 480 : 720, easing: 'cubic-bezier(.76, 0, .24, 1)' }
        );
        state.galleryAnim.finished.catch(() => {}).finally(() => {
          if (state.galleryOpen && state.galleryIndex === index) els.gallery.style.clipPath = 'none';
        });
      } catch (e) { /* noop */ }
    }
  }

  function finishCloseGallery(restoreFocus = true) {
    cleanupGallery();
    els.gallery.hidden = true;
    els.gallery.innerHTML = '';
    els.gallery.style.clipPath = '';
    els.page.inert = false;
    els.topbar.inert = false;
    state.galleryOpen = false;
    state.galleryIndex = -1;
    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } state.galleryAnim = null; }
    if (state.locks > 0) unlockScroll();
    document.title = 'Кедрик — живая краска | Портфолио иллюстратора и графического дизайнера';

    if (restoreFocus) {
      const trigger = state.galleryTrigger;
      state.galleryTrigger = null;
      if (trigger && document.contains(trigger) && typeof trigger.focus === 'function' && trigger.offsetParent !== null) {
        trigger.focus({ preventScroll: true });
      } else {
        const btn = $(`[data-open="${state.currentSectionId}"]`, els.page);
        if (btn) btn.focus({ preventScroll: true });
      }
    }
  }

  function closeGallery(immediate = false, options = {}) {
    const { restoreFocus = true, fromPop = false } = options;
    if (!state.galleryOpen) return;
    if (!fromPop) {
      try { history.replaceState(null, '', '#' + state.currentSectionId); } catch (e) { /* noop */ }
    }
    const done = () => finishCloseGallery(restoreFocus);
    if (immediate || reduced || typeof els.gallery.animate !== 'function' || !state.galleryOrigin) {
      done();
      return;
    }
    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } state.galleryAnim = null; }
    const origin = state.galleryOrigin;
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 52;
    let finished = false;
    try {
      state.galleryAnim = els.gallery.animate(
        [{ clipPath: clipCircle(radius, origin) }, { clipPath: clipCircle(0, origin) }],
        { duration: 500, easing: 'cubic-bezier(.76, 0, .24, 1)', fill: 'forwards' }
      );
      state.galleryAnim.finished.catch(() => {}).finally(() => {
        if (finished) return;
        finished = true;
        done();
      });
      setTimeout(() => {
        if (finished || !state.galleryOpen) return;
        finished = true;
        done();
      }, 680);
    } catch (e) {
      done();
    }
  }

  function switchGallery(index) {
    if (!state.galleryOpen) return;
    openGallery(index, { fromNext: true });
  }

  /* ───────────────────────────── ХЭШ И BACK ───────────────────────────── */
  function parseHash() {
    const raw = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (!raw) return { type: 'none' };
    const parts = raw.split('/');
    const idx = WET.projects.findIndex((p) => p.id === parts[0]);
    if (idx >= 0) {
      if (parts[1] === 'open') return { type: 'gallery', index: idx };
      return { type: 'section', id: parts[0] };
    }
    if (WET.projects.some((p) => p.id === raw) || ['hero', 'manifest', 'final'].includes(raw)) return { type: 'section', id: raw };
    return { type: 'none' };
  }

  /* ───────────────────────────── СОБЫТИЯ ───────────────────────────── */
  function bindEvents() {
    window.addEventListener('scroll', onScroll, { passive: true });

    document.addEventListener('click', (e) => {
      const t = e.target;

      if (t.closest('.skip-link')) {
        e.preventDefault();
        const f = $('.hero .btn, .chapter .btn', els.page);
        if (f) f.focus({ preventScroll: true });
        else els.main.focus({ preventScroll: true });
        return;
      }

      // открыть галерею
      const openBtn = t.closest('[data-open]');
      if (openBtn) {
        e.preventDefault();
        if (state.menuOpen) return;
        const idx = WET.projects.findIndex((p) => p.id === openBtn.dataset.open);
        if (idx >= 0) openGallery(idx, { trigger: openBtn });
        return;
      }

      // закрыть галерею
      if (t.closest('[data-gallery-close]')) {
        e.preventDefault();
        closeGallery(false);
        return;
      }

      // следующий проект в галерее
      const nextBtn = t.closest('[data-next-gallery]');
      if (nextBtn) {
        e.preventDefault();
        switchGallery(Number(nextBtn.dataset.nextGallery));
        return;
      }

      // меню
      if (t.closest('#menuBtn')) {
        e.preventDefault();
        if (state.menuOpen) closeMenu(true); else openMenu();
        return;
      }
      if (t.closest('[data-menu-close]')) {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      const menuLink = t.closest('[data-menu-link]');
      if (menuLink) {
        e.preventDefault();
        const id = menuLink.dataset.menuLink;
        closeMenu(false, () => {
          if (id === 'hero') window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
          else scrollToSection(id, true);
          try { history.replaceState(null, '', '#' + id); } catch (err) { /* noop */ }
        });
        return;
      }

      // плавный переход по якорям
      const scrollEl = t.closest('[data-scroll]');
      if (scrollEl) {
        e.preventDefault();
        const id = scrollEl.dataset.scroll;
        if (id === 'hero') {
          window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
          try { history.replaceState(null, '', '#hero'); } catch (err) { /* noop */ }
        } else {
          scrollToSection(id, true);
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      if (state.galleryOpen) {
        if (e.key === 'Escape') { e.preventDefault(); closeGallery(false); }
        else if (e.key === 'Tab') trapFocus(els.gallery, e);
        return;
      }
      if (state.menuOpen) {
        if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
        else if (e.key === 'Tab') trapFocus($('.menu__panel', els.menu), e);
      }
    });

    window.addEventListener('popstate', () => {
      const route = parseHash();
      if (route.type === 'gallery') {
        if (state.galleryOpen) {
          if (state.galleryIndex !== route.index) openGallery(route.index, { fromNext: true, fromHistory: true });
        } else if (!state.menuOpen) {
          openGallery(route.index, { fromHistory: true, trigger: null });
        }
      } else if (state.galleryOpen) {
        closeGallery(false, { fromPop: true, restoreFocus: true });
      }
    });

    const onReducedChange = () => {
      reduced = MQ_REDUCED.matches;
    };
    if (typeof MQ_REDUCED.addEventListener === 'function') MQ_REDUCED.addEventListener('change', onReducedChange);

    let lastVW = window.innerWidth, lastVH = window.innerHeight;
    window.addEventListener('resize', () => {
      const vw = window.innerWidth, vh = window.innerHeight;
      // На телефоне адресная строка прячется/появляется без смены ширины — это не повод
      // пересобирать колоду и дёргать скролл: высоты листов заданы в svh и не меняются.
      const chromeOnly = !finePointer && vw === lastVW && Math.abs(vh - lastVH) < 140;
      lastVW = vw; lastVH = vh;
      if (!chromeOnly) fitDeck(false); else updateDeck();
      sizeAtmoCanvas();
      updateBackground(true);
      if (!reduced) sizeSplash(true);
      updateChapterProgress();
      updateDeck();
    }, { passive: true });
  }

  /* ───────────────────────────── БРЫЗГИ ПИГМЕНТА (КЛИК / КАСАНИЕ) ───────────────────────────── */
  const SPLASH_COLORS = ['#2B46E0', '#F04A2A', '#F2C14E', '#0B6B50', '#8F1D3B', '#101014', '#EFE8DA'];
  const splash = { ctx: null, W: 0, H: 0, canvasW: 0, canvasH: 0, parts: [], splats: [], raf: 0, last: 0 };

  function pickSplashColors() {
    const p = state.activePalette;
    const bgc = p ? p.bgRgb : { r: 239, g: 232, b: 218 };
    const cands = SPLASH_COLORS.filter((c) => {
      const x = hexToRgb(c);
      return Math.hypot(x.r - bgc.r, x.g - bgc.g, x.b - bgc.b) > 150;
    });
    for (let i = cands.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = cands[i]; cands[i] = cands[j]; cands[j] = tmp;
    }
    return cands.length ? cands.slice(0, 3) : ['#F04A2A', '#F2C14E', '#2B46E0'];
  }

  function sizeSplash(forceClear = false) {
    if (!els.splashCanvas) return;
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (pw !== splash.canvasW || ph !== splash.canvasH || forceClear) {
      els.splashCanvas.width = pw;
      els.splashCanvas.height = ph;
      splash.canvasW = pw; splash.canvasH = ph;
      splash.ctx = els.splashCanvas.getContext('2d');
      if (splash.ctx) splash.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      splash.parts = []; splash.splats = [];
      if (splash.ctx) splash.ctx.clearRect(0, 0, w, h);
    }
    if (!splash.ctx) splash.ctx = els.splashCanvas.getContext('2d');
    splash.W = w; splash.H = h;
  }

  function drawBlob(ctx, x, y, r, seed, angle, squash = 1) {
    const lobes = 9;
    ctx.beginPath();
    for (let i = 0; i <= lobes; i++) {
      const a = (i / lobes) * Math.PI * 2;
      const wob = 0.82 + 0.19 * Math.sin(a * 3 + seed * 5.1) + 0.09 * Math.cos(a * 5 + seed * 2.7);
      const lx = Math.cos(a) * r * wob * squash;
      const ly = Math.sin(a) * r * wob;
      const px = x + lx * Math.cos(angle) - ly * Math.sin(angle);
      const py = y + lx * Math.sin(angle) + ly * Math.cos(angle);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function spawnSplash(x, y, touch = false) {
    if (reduced || !els.splashCanvas) return;
    if (!splash.ctx) sizeSplash();
    if (!splash.ctx) return;
    const colors = pickSplashColors();
    splash.splats.push({
      x, y, r: (touch ? 22 : 30) + Math.random() * 10,
      color: colors[colors.length - 1], seed: Math.random() * 10, angle: Math.random() * 6.28,
      age: 0, life: 0.56
    });
    const n = touch ? 11 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const speed = (touch ? 115 : 150) + Math.random() * (touch ? 350 : 460);
      splash.parts.push({
        x: x + Math.cos(a) * 7, y: y + Math.sin(a) * 7,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - (55 + Math.random() * 95),
        r: 3 + Math.random() * Math.random() * 15,
        color: colors[i % colors.length],
        seed: Math.random() * 20, angle: Math.random() * 6.28, spin: (Math.random() - 0.5) * 7,
        age: 0, life: 0.72 + Math.random() * 0.6
      });
    }
    splash.last = performance.now();
    if (!splash.raf) splash.raf = requestAnimationFrame(splashTick);
  }

  function splashTick(now) {
    splash.raf = 0;
    if (!splash.ctx) return;
    const dt = Math.min(0.036, Math.max(0.001, (now - (splash.last || now)) / 1000));
    splash.last = now;
    const ctx = splash.ctx;
    ctx.clearRect(0, 0, splash.W, splash.H);
    const drag = Math.pow(0.05, dt);
    let alive = 0;
    for (const s of splash.splats) {
      s.age += dt;
      const f = s.age / s.life;
      if (f >= 1) continue;
      alive++;
      const ease = 1 - Math.pow(1 - f, 3);
      ctx.globalAlpha = Math.pow(1 - f, 1.5) * 0.92;
      ctx.fillStyle = s.color;
      drawBlob(ctx, s.x, s.y, s.r * (0.45 + 0.95 * ease), s.seed, s.angle, 1);
    }
    const next = [];
    for (const pt of splash.parts) {
      pt.age += dt;
      const f = pt.age / pt.life;
      if (f >= 1) continue;
      alive++;
      pt.vx *= drag;
      pt.vy = pt.vy * drag + 1080 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.angle += pt.spin * dt;
      ctx.globalAlpha = Math.min(1, (1 - f) * 2.4) * 0.96;
      ctx.fillStyle = pt.color;
      drawBlob(ctx, pt.x, pt.y, pt.r, pt.seed, pt.angle, 1 + Math.min(0.85, Math.abs(pt.vx) / 700));
      next.push(pt);
    }
    splash.parts = next;
    splash.splats = splash.splats.filter((s) => s.age < s.life);
    ctx.globalAlpha = 1;
    if (alive > 0) {
      splash.raf = requestAnimationFrame(splashTick);
    } else {
      ctx.clearRect(0, 0, splash.W, splash.H);
    }
  }

  function initSplash() {
    if (!els.splashCanvas) return;
    sizeSplash();
    if (reduced) { els.splashCanvas.style.display = 'none'; return; }
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (state.galleryOpen || state.menuOpen) return;
      const t = e.target;
      if (t && t.closest && t.closest('[data-paint-canvas]')) return;
      spawnSplash(e.clientX, e.clientY, e.pointerType === 'touch');
    }, { capture: true, passive: true });
  }

  /* ───────────────────────────── АУРА ПИГМЕНТА (ВНУТРИ ЛИСТОВ) ───────────────────────────── */
  function initGlow() {
    const root = document.documentElement;
    const set = (x, y) => {
      root.style.setProperty('--gx', x.toFixed(1) + 'px');
      root.style.setProperty('--gy', y.toFixed(1) + 'px');
    };
    const on = () => { if (!reduced) root.classList.add('is-glowing'); };
    const off = () => root.classList.remove('is-glowing');
    set(window.innerWidth / 2, window.innerHeight * 0.45);
    if (reduced) return;
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && !e.isPrimary) return;
      set(e.clientX, e.clientY); on();
    }, { passive: true });
    window.addEventListener('pointerdown', (e) => { set(e.clientX, e.clientY); on(); }, { passive: true });
    window.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') off(); }, { passive: true });
    window.addEventListener('pointercancel', off, { passive: true });
    document.addEventListener('pointerleave', off, { passive: true });
  }

  /* ───────────────────────────── СЦЕНА-КОЛОДА: ЛИСТЫ НАКРЫВАЮТ ДРУГ ДРУГА ───────────────────────────── */
  // Низкие телефоны (ширина ≤ 900 и высота < 700): главы не залипают, а идут потоком
  // с той же волной-обрезом. Решение принимает JS (data-deck), чтобы прячущаяся
  // адресная строка не переключала режим туда-сюда прямо во время скролла.
  function deckShort() { return !!(els.page && els.page.dataset.deck === 'off'); }

  function sectionTop(id) {
    if (id === 'hero') return 0;
    const el = document.getElementById(id);
    if (!el) return 0;
    if (el.classList.contains('manifest') && el.parentElement && el.parentElement.classList.contains('manifest-wrap')) {
      return el.parentElement.getBoundingClientRect().top + window.scrollY;
    }
    return el.getBoundingClientRect().top + window.scrollY;
  }

  function deckBox(el) {
    if (el.classList.contains('chapter')) {
      return {
        top: () => el.getBoundingClientRect().top + window.scrollY,
        height: () => el.getBoundingClientRect().height,
        pinned: () => !deckShort()
      };
    }
    if (el.classList.contains('hero') || el.classList.contains('manifest')) {
      const w = el.parentElement;
      const isHero = el.classList.contains('hero');
      return {
        top: () => w.getBoundingClientRect().top + window.scrollY,
        height: () => w.getBoundingClientRect().height,
        pinned: () => isHero ? els.page.dataset.heroPin === 'on' : els.page.dataset.manifestPin === 'on'
      };
    }
    return {
      top: () => el.getBoundingClientRect().top + window.scrollY,
      height: () => el.getBoundingClientRect().height,
      pinned: () => false
    };
  }

  function captureDeckPosition() {
    if (!els.page || !state.currentSectionId) return null;
    const el = document.getElementById(state.currentSectionId);
    if (!el) return null;
    const vh = window.innerHeight || 1;
    const box = deckBox(el);
    const pinned = box.pinned();
    const span = Math.max(1, box.height() - (pinned ? vh : 0));
    const prog = clamp((window.scrollY - box.top()) / span, -0.5, 1.6);
    return { id: state.currentSectionId, prog };
  }

  function restoreDeckPosition(pos) {
    const el = document.getElementById(pos.id);
    if (!el) return;
    const vh = window.innerHeight || 1;
    const box = deckBox(el);
    const span = Math.max(1, box.height() - (box.pinned() ? vh : 0));
    window.scrollTo(0, Math.max(0, box.top() + pos.prog * span));
  }

  // Решаем, влезают ли hero и манифест в экран целиком: если да — они становятся
  // залипающими листами колоды (следующий лист накрывает их волной); если нет —
  // остаются в обычном потоке, чтобы ничего не обрезалось на низких телефонах.
  function snapshotDeck() {
    const pos = captureDeckPosition();
    if (pos) state.deckPos = pos;
    return pos;
  }

  function fitDeck(initial) {
    if (!els.page) return;
    const pos = initial ? null : (state.deckPos || snapshotDeck());
    els.page.dataset.heroPin = 'off';
    els.page.dataset.manifestPin = 'off';
    const vh = window.innerHeight || 1;
    els.page.dataset.deck = (window.innerWidth <= 900 && vh < 700) ? 'off' : 'on';
    const hero = $('.hero', els.page);
    const manifest = $('.manifest', els.page);
    if (hero && manifest) {
      const heroFits = hero.offsetHeight <= vh + 2;
      const manifestFits = manifest.offsetHeight <= vh + 2;
      els.page.dataset.heroPin = heroFits ? 'on' : 'off';
      els.page.dataset.manifestPin = (heroFits && manifestFits) ? 'on' : 'off';
    }
    if (pos) restoreDeckPosition(pos);
    updateDeck();
    snapshotDeck();
  }

  // --in — насколько лист уже въехал в экран (0..1), --out — насколько его накрыл следующий.
  // Отсюда все переходы: волна следующего листа, усадка и затемнение предыдущего,
  // сборка контента въезжающей главы.
  function updateDeck() {
    if (!els.acts || !els.acts.length) return;
    const vh = window.innerHeight || 1;
    const short = deckShort();
    const ins = [];
    for (const act of els.acts) {
      const stage = act.classList.contains('chapter') ? $('.chapter__stage', act) : act;
      const r = stage.getBoundingClientRect();
      const inP = short ? 1 : clamp((vh - r.top) / vh, 0, 1);
      ins.push(inP);
      act.style.setProperty('--in', inP.toFixed(3));
    }
    for (let i = 0; i < els.acts.length; i++) {
      const act = els.acts[i];
      const next = els.acts[i + 1];
      let out = 0;
      if (!short && next && next.id !== 'final') {
        if (next.classList.contains('chapter')) out = ins[i + 1];
        else if (next.classList.contains('manifest')) out = els.page.dataset.manifestPin === 'on' ? ins[i + 1] : 0;
      }
      act.style.setProperty('--out', out.toFixed(3));
      act.classList.toggle('is-out', out > 0.002);
      act.classList.toggle('is-entering', !short && ins[i] < 0.999 && ins[i] > 0.0005);
    }
  }

  /* ───────────────────────────── СТАРТ ───────────────────────────── */
  function init() {
    // ВАЖНО: route читаем до любых replaceState — иначе глубокие ссылки потеряются
    const route = parseHash();

    renderPage();
    fitDeck(true);
    buildPalettes();
    sizeAtmoCanvas();

    observePage();
    initWaveType();
    initPaintZone();
    initMixer();
    initArtInteractions();
    initGlow();
    initSplash();
    bindEvents();

    const goToSectionInstantly = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      window.scrollTo(0, sectionTop(id));
      updateDeck();
      updateBackground(true);
      updateChapterProgress();
      snapshotDeck();
    };

    if (route.type === 'section' && route.id !== 'hero') {
      updateBackground(true);
      requestAnimationFrame(() => goToSectionInstantly(route.id));
    } else if (route.type === 'gallery') {
      const p = WET.projects[route.index];
      updateBackground(true);
      requestAnimationFrame(() => {
        goToSectionInstantly(p.id);
        openGallery(route.index, { fromHistory: true, trigger: null, instant: true });
      });
    } else {
      updateBackground(true);
      updateChapterProgress();
    }

    // если шрифты загрузятся позже — пересчитаем раскладку колоды и прогресс
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        fitDeck(false);
        updateBackground(true);
        updateChapterProgress();
      }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
