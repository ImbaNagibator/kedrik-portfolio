/* =====================================================================
   КЕДРИК — «ЯРКО О ГЛУБОКОМ»
   Движок спирали, галерей, меню, курсора и спокойной версии.
   Без внешних зависимостей.
   ===================================================================== */
(() => {
  'use strict';

  const DATA = window.KEDRIK;
  if (!DATA) return;

  const SECTIONS = DATA.sections;
  const N = SECTIONS.length;
  const BRAND = DATA.brand;

  const ASPECT = 0.61803398875;          // 1 / φ
  const AXIS = 0.7237;                   // положение центра спирали
  const STEP = 90;                       // градусов на секцию
  const COVER_EYE = 'assets/img/cover-eye.svg';

  const html = document.documentElement;
  const body = document.body;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const pad2 = (n) => String(n).padStart(2, '0');
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const esc = (str = '') => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const STORE_KEY = 'kedrik-calm';
  const safeStorage = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* noop */ } }
  };
  function sessionGet(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
  function sessionSet(key, value) { try { sessionStorage.setItem(key, value); } catch (e) { /* noop */ } }

  const MQ_MOBILE = window.matchMedia('(max-width: 900px)');
  const MQ_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  const MQ_FINE = window.matchMedia('(hover: hover) and (pointer: fine)');

  /* ───────────────────────────── DOM-ссылки ───────────────────────────── */
  const els = {
    loader: $('#loader'),
    loaderBar: $('#loaderBar'),
    loaderPct: $('#loaderPct'),
    spiralView: $('#spiralView'),
    stageWrap: $('#stageWrap'),
    stage: $('#stage'),
    spiral: $('#spiral'),
    topbar: $('#topbar'),
    rail: $('#rail'),
    railDots: $('#railDots'),
    counterCurrent: $('#counterCurrent'),
    counterTotal: $('#counterTotal'),
    stageLabel: $('#stageLabel'),
    menu: $('#menu'),
    menuBtn: $('#menuBtn'),
    menuNav: $('#menuNav'),
    menuClose: $('.menu__close'),
    calmView: $('#calmView'),
    gallery: $('#gallery'),
    cursor: $('#cursor'),
    cursorDot: $('.cursor__dot', $('#cursor')),
    cursorRing: $('.cursor__ring', $('#cursor')),
    cursorLabel: $('.cursor__label', $('#cursor')),
    mobileCur: $('#mobileCur'),
    mobileTotal: $('#mobileTotal'),
    mobileFill: $('#mobileFill'),
    mobileLabel: $('#mobileLabel')
  };

  /* ───────────────────────────── Состояние ───────────────────────────── */
  const state = {
    index: 0,
    isMobile: MQ_MOBILE.matches,
    isCalm: false,
    loaderDone: false,
    menuOpen: false,
    galleryOpen: false,
    galleryIndex: -1,
    galleryTrigger: null,
    pendingGallery: null,
    wheelTimer: null,
    galleryAnim: null,
    menuTimer: null,
    closeTimer: null,
    galleryObservers: [],
    calmScroll: null,
    suppressHash: false
  };

  let panels = [];
  let calmBuilt = false;
  let railButtons = [];
  let menuLinks = [];
  let projectIndexes = [];

  /* ───────────────────────────── Спираль: физика ───────────────────────────── */
  let rotation = 0;
  let rotationTarget = 0;
  let dragging = false;
  let dragStart = { x: 0, y: 0, target: 0 };
  let dragMoved = false;
  let dragPointerId = null;

  /* ───────────────────────────── Курсор ───────────────────────────── */
  let mouseX = window.innerWidth / 2;
  let mouseY = window.innerHeight / 2;
  let ringX = mouseX;
  let ringY = mouseY;
  let cursorRaf = 0;
  let cursorOn = false;

  /* =====================================================================
     ТЕМЫ И ПАЛИТРЫ
     ===================================================================== */
  function setThemeVars(el, theme) {
    if (!el || !theme) return;
    el.style.setProperty('--bg', theme.bg);
    el.style.setProperty('--ink', theme.ink);
    el.style.setProperty('--accent', theme.accent);
    el.style.setProperty('--accent-ink', theme.accentInk);
    el.style.setProperty('--accent2', theme.accent2);
    el.style.setProperty('--accent2-ink', theme.accent2Ink);
    el.style.setProperty('--italic', theme.italic || theme.accent);
    el.dataset.tone = theme.tone || 'dark';
  }

  function clearThemeVars(el) {
    ['--bg', '--ink', '--accent', '--accent-ink', '--accent2', '--accent2-ink', '--italic'].forEach((p) => el.style.removeProperty(p));
    delete el.dataset.tone;
  }

  /* =====================================================================
     ШАБЛОНЫ ПАНЕЛЕЙ
     ===================================================================== */
  const ICON_ARROW_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  const ICON_ARROW_UP_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>`;
  const ICON_ARROW_DOWN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>`;
  const STAR_SVG = `<svg class="about__star" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M50 0l8.6 34.4L90 20 65.6 42 100 50l-34.4 8.6L80 90 58 65.6 50 100l-8.6-34.4L20 80l20.4-24.4L0 50l38.4-8.6L20 20l22 22z"/></svg>`;

  function coverTemplate(s) {
    const items = s.ticker.map((t) => `${esc(t)} <b>✳</b>`).join(' ');
    const tickerGroup = `<span class="ticker__group">${items}</span>`;
    return `
      <div class="panel__inner cover">
        <div class="cover__meta">
          <span class="tag">${esc(s.kicker)}</span>
          <span class="cover__edition">экз. 01 / 06</span>
        </div>
        <div class="cover__art">
          <span class="cover__art-disc" aria-hidden="true"></span>
          <img src="${esc(s.art)}" alt="${esc(s.artAlt)}" draggable="false" fetchpriority="high">
          <span class="cover__art-sticker" aria-hidden="true">6 историй<br>внутри</span>
        </div>
        <div class="cover__copy">
          <h1 class="cover__title">
            <span class="cover__title-loud">${esc(s.titleTop)}</span>
            <span class="cover__title-soft">${esc(s.titleItalic)}</span>
          </h1>
          <p class="cover__lead">${esc(s.lead)}</p>
        </div>
        <button class="cover__scroll" type="button" data-next data-cursor="link">
          <span>${esc(s.hint)}</span>
          <span class="cover__scroll-icon" aria-hidden="true">${ICON_ARROW_DOWN}</span>
        </button>
        <div class="cover__ticker" aria-hidden="true">
          <div class="ticker__track">${tickerGroup}${tickerGroup}</div>
        </div>
      </div>`;
  }

  function aboutTemplate(s) {
    return `
      <div class="panel__inner about">
        <div class="about__top">
          <span class="tag">02 — ${esc(s.kicker)}</span>
          <span class="about__status"><i aria-hidden="true"></i>${esc(s.note)}</span>
        </div>
        <div class="about__pattern" aria-hidden="true"></div>
        ${STAR_SVG}
        <h2 class="about__title">
          <span>${esc(s.titleTop)}</span>
          <em>${esc(s.titleItalic)}</em>
        </h2>
        <div class="about__body">
          ${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
        </div>
        <ul class="about__services">
          ${s.services.map((item, i) => `
            <li>
              <span class="about__s-num">${pad2(i + 1)}</span>
              <span><span class="about__s-name">${esc(item.name)}</span><span class="about__s-note">${esc(item.note)}</span></span>
            </li>`).join('')}
        </ul>
        <div class="about__actions">
          <a class="btn" href="${esc(BRAND.instagram)}" target="_blank" rel="noopener" data-cursor="link">
            <span>${esc(s.cta)}</span><span class="btn__arrow" aria-hidden="true">↗</span>
          </a>
          <div class="barcode" aria-hidden="true"><i></i><span>KRK · 2026 · 02</span></div>
        </div>
      </div>`;
  }

  function projectTemplate(s, projectOrdinal) {
    const tiltRight = projectOrdinal % 2 === 1;
    const plainTitle = `${s.titleTop} ${s.titleItalic}`.replace(/\s+/g, ' ').trim();
    const sticker = (s.tags[0] || 'работа').toUpperCase();
    const numLabel = `${s.num} / 06`;
    return `
      <div class="panel__inner project ${esc(s.titleClass || '')} ${tiltRight ? 'project--tilt-r' : ''}">
        <div class="proj__top">
          <span class="proj__num">${esc(s.num)}<i>/ 06</i></span>
          <span class="proj__cat">${esc(s.category)}</span>
          <span class="proj__year">${esc(s.year)}</span>
        </div>
        <div class="proj__copy">
          <p class="proj__desc">${esc(s.short)}</p>
          <ul class="proj__tags">
            ${s.tags.map((t) => `<li>${esc(t)}</li>`).join('')}
          </ul>
        </div>
        <div class="proj__art" data-open="${esc(s.id)}" data-cursor="view" data-cursor-label="смотреть">
          <span class="proj__art-back" aria-hidden="true"></span>
          <figure class="proj__poster" style="--pos:${esc(s.objectPos || '50% 50%')}">
            <img src="${esc(s.image)}" alt="${esc(s.imageAlt)}" draggable="false" decoding="async" ${s.type_ === 'svg' ? '' : 'loading="lazy"'}>
            <figcaption class="proj__stamp" aria-hidden="true"><span>КЕДРИК</span><span>${numLabel}</span></figcaption>
          </figure>
          <span class="proj__sticker" aria-hidden="true">${esc(sticker)}</span>
          <span class="proj__hint" aria-hidden="true">открыть <span>↗</span></span>
        </div>
        <h2 class="proj__title">
          <span class="proj__title-top">${esc(s.titleTop)}</span>
          <em>${esc(s.titleItalic)}</em>
        </h2>
        <button class="proj__open" type="button" data-open="${esc(s.id)}" data-cursor="link" aria-label="Открыть проект «${esc(plainTitle)}»">
          <span class="proj__open-swap" aria-hidden="true">
            <span>${esc(s.hoverWord || 'Смотреть')}</span>
            <span>${esc(s.openWord || 'Открыть')}</span>
          </span>
          <span class="proj__open-icon" aria-hidden="true">${ICON_ARROW_RIGHT}</span>
        </button>
      </div>`;
  }

  function contactTemplate(s) {
    const insta = BRAND.instagram;
    const sealText = esc((s.sealText || 'НАПИСАТЬ • ОБСУДИТЬ • СОЗДАТЬ • ') + 'КЕДРИК • ');
    return `
      <div class="panel__inner contact">
        <div class="contact__top">
          <span class="tag">09 — ${esc(s.kicker)}</span>
          <span class="contact__thanks">${esc(s.thanks)}</span>
        </div>
        <a class="seal" href="${esc(insta)}" target="_blank" rel="noopener" data-cursor="link" data-cursor-label="написать" aria-label="Написать Кедрик в Instagram">
          <svg class="seal__ring" viewBox="0 0 200 200" aria-hidden="true">
            <defs><path id="sealCircle" d="M100,100 m-70,0 a70,70 0 1,1 140,0 a70,70 0 1,1 -140,0"/></defs>
            <text><textPath href="#sealCircle" startOffset="0">${sealText}</textPath></text>
          </svg>
          <span class="seal__center" aria-hidden="true">${ICON_ARROW_UP_RIGHT}</span>
        </a>
        <div class="contact__copy">
          <p class="contact__lead">${esc(s.lead)}</p>
          <div class="contact__links">
            <a class="contact__link contact__link--main" href="${esc(insta)}" target="_blank" rel="noopener" data-cursor="link">
              <span>Instagram</span><span>${esc(BRAND.instagramHandle)} <i aria-hidden="true">↗</i></span>
            </a>
            <a class="contact__link" href="mailto:${esc(BRAND.email)}" data-cursor="link">
              <span>Email</span><span>${esc(BRAND.email)} <i aria-hidden="true">↗</i></span>
            </a>
            <a class="contact__link" href="${esc(BRAND.telegram)}" target="_blank" rel="noopener" data-cursor="link">
              <span>Telegram</span><span>${esc(BRAND.telegramHandle)} <i aria-hidden="true">↗</i></span>
            </a>
          </div>
        </div>
        <h2 class="contact__title">
          <span>${esc(s.titleLines[0])}</span>
          <span>${esc(s.titleLines[1])}</span>
          <em>${esc(s.titleLines[2])}</em>
        </h2>
        <div class="contact__foot">
          <span>© ${esc(BRAND.year)} ${esc(BRAND.name)}</span>
          <span>${esc(s.note)}</span>
          <button class="contact__up" type="button" data-home data-cursor="link">Наверх ↑</button>
        </div>
      </div>`;
  }

  function buildSpiral() {
    let projectOrdinal = 0;
    els.spiral.innerHTML = '';
    panels = SECTIONS.map((s, i) => {
      const panel = document.createElement('section');
      panel.className = `panel panel--${s.type}`;
      panel.dataset.id = s.id;
      panel.dataset.type = s.type;
      panel.dataset.index = String(i);
      panel.setAttribute('aria-label', `${pad2(i + 1)} — ${s.nav}`);

      if (s.type === 'cover') panel.innerHTML = coverTemplate(s);
      else if (s.type === 'about') panel.innerHTML = aboutTemplate(s);
      else if (s.type === 'project') {
        panel.innerHTML = projectTemplate(s, projectOrdinal);
        panel.style.setProperty('--tilt', projectOrdinal % 2 === 1 ? '1.7deg' : '-1.8deg');
        projectOrdinal += 1;
      } else if (s.type === 'contact') panel.innerHTML = contactTemplate(s);

      els.spiral.appendChild(panel);
      return panel;
    });

    projectIndexes = SECTIONS.map((s, i) => (s.type === 'project' ? i : -1)).filter((i) => i >= 0);

    // hover-связка «арт ↔ кнопка» на проектах
    panels.forEach((panel) => {
      if (panel.dataset.type !== 'project') return;
      const art = $('.proj__art', panel);
      const btn = $('.proj__open', panel);
      const on = () => { if (isHoverMode()) panel.classList.add('is-hot'); };
      const off = () => panel.classList.remove('is-hot');
      if (art) {
        art.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') on(); });
        art.addEventListener('pointerleave', off);
      }
      if (btn) {
        btn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') on(); });
        btn.addEventListener('pointerleave', off);
        btn.addEventListener('focus', on);
        btn.addEventListener('blur', off);
      }
    });
  }

  function isHoverMode() {
    return MQ_FINE.matches && !state.isMobile && !state.isCalm && !MQ_REDUCED.matches;
  }

  /* =====================================================================
     НАВИГАЦИЯ, ТОЧКИ, МЕНЮ, ХЭШ
     ===================================================================== */
  function buildChrome() {
    els.railDots.innerHTML = SECTIONS.map((s, i) => `
      <li>
        <button class="rail__dot" type="button" data-step="${i}" data-label="${esc(s.nav)}" aria-label="Раздел ${pad2(i + 1)}: ${esc(s.nav)}"></button>
      </li>`).join('');
    railButtons = $$('.rail__dot', els.railDots);

    els.menuNav.innerHTML = SECTIONS.map((s, i) => {
      let meta = '';
      if (s.type === 'cover') meta = 'Портфолио 2026';
      else if (s.type === 'about') meta = 'О себе и услугах';
      else if (s.type === 'project') meta = s.category;
      else if (s.type === 'contact') meta = 'Написать';
      return `<a href="#${esc(s.id)}" data-menu-step="${i}">
        <span class="mnum">${pad2(i + 1)}</span>
        <span class="mtitle">${esc(s.nav)}</span>
        <span class="mmeta">${esc(meta)}</span>
      </a>`;
    }).join('');
    menuLinks = $$('a', els.menuNav);

    els.counterTotal.textContent = pad2(N);
    if (els.mobileTotal) els.mobileTotal.textContent = '/ ' + pad2(N);
  }

  function updateChrome() {
    const s = SECTIONS[state.index];
    railButtons.forEach((b, i) => {
      const active = i === state.index;
      b.classList.toggle('is-active', active);
      if (active) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    menuLinks.forEach((a, i) => a.classList.toggle('is-current', i === state.index));
    els.counterCurrent.textContent = pad2(state.index + 1);
    els.stageLabel.textContent = s.nav;
    if (els.mobileCur) els.mobileCur.textContent = pad2(state.index + 1);
    if (els.mobileLabel) els.mobileLabel.textContent = s.nav;
    if (els.mobileFill) els.mobileFill.style.width = `${((state.index + 1) / N) * 100}%`;
    const baseTitle = `${BRAND.name.charAt(0)}${BRAND.name.slice(1).toLowerCase()} — иллюстратор и графический дизайнер | Ярко о глубоком`;
    document.title = state.index === 0 ? baseTitle : `${s.nav} — ${BRAND.name.charAt(0)}${BRAND.name.slice(1).toLowerCase()} | Ярко о глубоком`;
  }

  function sectionIndexByHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return { index: 0, open: false, known: true };
    if (raw === 'calm') return { index: 0, open: false, known: true, calm: true };
    const parts = raw.split('/');
    const idx = SECTIONS.findIndex((s) => s.id === parts[0]);
    if (idx < 0) return { index: 0, open: false, known: false };
    return { index: idx, open: parts[1] === 'open' && SECTIONS[idx].type === 'project', known: true };
  }

  function setHash(hash, push = false) {
    if (state.suppressHash) return;
    try {
      if (location.hash === hash) return;
      if (push) history.pushState({ gallery: true }, '', hash);
      else history.replaceState(null, '', hash);
    } catch (e) {
      try { if (location.hash !== hash) location.hash = hash; } catch (err) { /* file:// */ }
    }
  }

  /* =====================================================================
     РЕЖИМЫ: СПИРАЛЬ / МОБИЛЬНАЯ КОЛОДА / СПОКОЙНАЯ ВЕРСИЯ
     ===================================================================== */
  function parseModeFromHash() {
    return sectionIndexByHash();
  }

  function clearSpiralInline() {
    ['--stage-w', '--stage-h', '--panel-size', '--origin-x', '--origin-y', '--u'].forEach((p) => els.spiralView.style.removeProperty(p));
  }

  function clearDrag() {
    dragging = false;
    dragPointerId = null;
    document.body.classList.remove('is-dragging');
  }

  function applyMode(options = {}) {
    const { initial = false, keepScroll = false } = options;
    state.isMobile = MQ_MOBILE.matches;
    clearDrag();

    if (state.isCalm) {
      els.spiralView.hidden = true;
      els.calmView.hidden = false;
      html.classList.remove('is-mobile');
      html.classList.add('is-calm');
      body.classList.add('is-calm');
      state.isMobile = MQ_MOBILE.matches;
      updateCalmChrome();
      return;
    }

    html.classList.remove('is-calm');
    body.classList.remove('is-calm');
    els.calmView.hidden = true;
    els.spiralView.hidden = false;

    const changedMode = html.classList.contains('is-mobile') !== state.isMobile;
    html.classList.toggle('is-mobile', state.isMobile);

    if (state.isMobile) {
      clearSpiralInline();
      panels.forEach((panel, i) => {
        setThemeVars(panel, SECTIONS[i].theme);
        panel.classList.remove('is-hidden');
      });
      state.index = clamp(state.index, 0, N - 1);
      applyStepState({ immediate: true, silent: initial });
      if (!keepScroll) {
        requestAnimationFrame(() => {
          const p = panels[state.index];
          if (p) p.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      }
    } else {
      panels.forEach((panel) => clearThemeVars(panel));
      state.index = clamp(state.index, 0, N - 1);
      layoutSpiral(true);
      applyStepState({ immediate: true, silent: initial });
    }

    if (changedMode) {
      // при смене режима закрываем оверлеи, чтобы не осталось инертных слоёв
      if (state.menuOpen) closeMenu(false);
    }
  }

  /* =====================================================================
     СПИРАЛЬ: РАЗМЕТКА И ШАГИ
     ===================================================================== */
  function layoutSpiral(resetPosition = false) {
    if (state.isMobile || state.isCalm) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const stageW = Math.min(vw, vh / ASPECT);
    const stageH = stageW * ASPECT;
    const u = stageW / 100;
    const originX = Math.round(stageW * AXIS);
    const originY = Math.round(stageH * AXIS);
    const panelSize = stageW * ASPECT;

    els.spiralView.style.setProperty('--stage-w', `${stageW}px`);
    els.spiralView.style.setProperty('--stage-h', `${stageH}px`);
    els.spiralView.style.setProperty('--panel-size', `${panelSize}px`);
    els.spiralView.style.setProperty('--origin-x', `${originX}px`);
    els.spiralView.style.setProperty('--origin-y', `${originY}px`);
    els.spiralView.style.setProperty('--u', `${u}px`);

    els.spiral.style.transformOrigin = `${originX}px ${originY}px`;
    panels.forEach((panel, i) => {
      const scale = Math.pow(ASPECT, i);
      panel.style.transformOrigin = `${originX}px ${originY}px`;
      panel.style.transform = `rotate(${i * STEP}deg) scale(${scale})`;
    });

    if (resetPosition) {
      rotation = -STEP * state.index;
      rotationTarget = rotation;
      applySpiralTransform();
    } else {
      rotationTarget = -STEP * state.index;
    }
  }

  function applySpiralTransform() {
    const scale = Math.pow(ASPECT, rotation / STEP);
    els.spiral.style.transform = `rotate(${rotation}deg) scale(${scale})`;
  }

  function applyStepState({ immediate = false, silent = false, updateHash = true } = {}) {
    const s = SECTIONS[state.index];

    // палитра всей сцены
    setThemeVars(els.spiralView, s.theme);
    els.spiralView.dataset.section = s.id;

    // активная панель и видимые соседи
    panels.forEach((panel, i) => {
      panel.classList.toggle('is-active', i === state.index);
      if (state.isMobile) {
        panel.classList.remove('is-hidden');
        panel.inert = false;
        panel.removeAttribute('aria-hidden');
        panel.classList.remove('is-hot');
      } else {
        const hidden = i < state.index - 1;
        panel.classList.toggle('is-hidden', hidden);
        const active = i === state.index;
        panel.inert = !active;
        if (active) panel.removeAttribute('aria-hidden');
        else panel.setAttribute('aria-hidden', 'true');
      }
    });

    if (!state.isMobile) {
      rotationTarget = -STEP * state.index;
      if (immediate) {
        rotation = rotationTarget;
        applySpiralTransform();
      }
    }

    updateChrome();
    if (updateHash) setHash(`#${s.id}`);
    if (!silent) {
      // лёгкий «толчок» для панели: перезапуск анимации появления
      const active = panels[state.index];
      if (active) {
        active.classList.remove('step-bump');
        // reflow только для активной панели
        void active.offsetWidth;
        active.classList.add('step-bump');
      }
    }
  }

  function goTo(index, options = {}) {
    const target = clamp(index, 0, N - 1);
    const { immediate = false, fromScroll = false, updateHash = true } = options;
    if (state.galleryOpen) return;
    const changed = target !== state.index;
    state.index = target;

    if (state.isMobile) {
      if (!fromScroll) applyStepState({ immediate: true, updateHash });
      else applyStepState({ immediate: true, updateHash });
      if (!fromScroll && !immediate) {
        const panel = panels[target];
        if (panel) panel.scrollIntoView({ behavior: MQ_REDUCED.matches ? 'auto' : 'smooth', block: 'start' });
      }
      return;
    }

    applyStepState({ immediate, updateHash });
    if (changed && state.isMobile) {
      // на всякий случай
      requestAnimationFrame(() => panels[state.index]?.scrollIntoView({ behavior: 'auto', block: 'start' }));
    }
  }

  /* =====================================================================
     КОЛЕСО, КЛАВИАТУРА, СВАЙП
     ===================================================================== */
  function normalizeWheel(e) {
    let x = e.deltaX || 0;
    let y = e.deltaY || 0;
    if (e.deltaMode === 1) { x *= 16; y *= 16; }
    else if (e.deltaMode === 2) { x *= window.innerHeight; y *= window.innerHeight; }
    return { x, y };
  }

  function onWheel(e) {
    if (state.isMobile || state.isCalm || state.galleryOpen || state.menuOpen || !state.loaderDone) return;
    if (e.ctrlKey) return; // масштабирование браузера
    e.preventDefault();

    const { x, y } = normalizeWheel(e);
    let primary = Math.abs(y) >= Math.abs(x) ? y : x * 0.8;
    if (Math.abs(y) > 0 && Math.abs(x) > 0 && Math.abs(y) >= Math.abs(x) * 0.7) primary = y + x * 0.35;

    const deg = clamp(primary * 0.09, -15, 15);
    const minT = -STEP * (N - 1) - 16;
    const maxT = 16;
    rotationTarget = clamp(rotationTarget + deg, minT, maxT);

    clearTimeout(state.wheelTimer);
    state.wheelTimer = setTimeout(commitWheel, 130);
  }

  function commitWheel() {
    if (state.isMobile || state.isCalm || state.galleryOpen || state.menuOpen) return;
    const anchor = -STEP * state.index;
    const diff = rotationTarget - anchor;
    if (Math.abs(diff) < 9) {
      rotationTarget = anchor;
      return;
    }
    const dir = Math.sign(diff);
    let steps = Math.round(Math.abs(diff) / STEP);
    if (steps === 0) steps = 1;
    steps *= dir;
    const next = clamp(state.index + steps, 0, N - 1);
    if (next === state.index) {
      rotationTarget = anchor;
      return;
    }
    goTo(next);
  }

  function onKeyDown(e) {
    // оверлеи обрабатываются отдельно
    if (state.galleryOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeGallery(false); }
      else if (e.key === 'Tab') trapFocus($('.gallery__scroll', els.gallery) ? els.gallery : els.gallery, e);
      return;
    }
    if (state.menuOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
      else if (e.key === 'Tab') trapFocus($('.menu__panel', els.menu), e);
      return;
    }
    if (state.isCalm || !state.loaderDone) return;
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;

    const key = e.key;
    const nextKeys = ['ArrowDown', 'ArrowRight', 'PageDown'];
    const prevKeys = ['ArrowUp', 'ArrowLeft', 'PageUp'];
    if (nextKeys.includes(key)) {
      e.preventDefault();
      goTo(state.index + 1);
    } else if (prevKeys.includes(key)) {
      e.preventDefault();
      goTo(state.index - 1);
    } else if (key === 'Home') {
      e.preventDefault(); goTo(0);
    } else if (key === 'End') {
      e.preventDefault(); goTo(N - 1);
    } else if (key === ' ' || key === 'Spacebar') {
      if (t && t.closest && t.closest('button, a, [role="button"], summary')) return;
      e.preventDefault();
      goTo(state.index + (e.shiftKey ? -1 : 1));
    }
  }

  function onPointerDown(e) {
    if (state.isMobile || state.isCalm || state.galleryOpen || state.menuOpen || !state.loaderDone) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('[data-open], a, button, input, textarea, select')) return;
    const panel = e.target.closest('.panel.is-active');
    if (!panel) return;
    dragging = true;
    dragMoved = false;
    dragPointerId = e.pointerId;
    dragStart = { x: e.clientX, y: e.clientY, target: rotationTarget };
    body.classList.add('is-dragging');
    try { els.stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    clearTimeout(state.wheelTimer);
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) dragMoved = true;
    const delta = (dy + dx * 0.5) * 0.42;
    rotationTarget = clamp(dragStart.target + delta, -STEP * (N - 1) - 26, 26);
  }

  function onPointerUp(e) {
    if (!dragging || (e.pointerId !== dragPointerId && e.type !== 'pointercancel')) return;
    dragging = false;
    body.classList.remove('is-dragging');
    if (dragPointerId !== null) {
      try { els.stage.releasePointerCapture(dragPointerId); } catch (err) { /* noop */ }
    }
    dragPointerId = null;
    const anchor = -STEP * state.index;
    const diff = rotationTarget - anchor;
    if (Math.abs(diff) >= 24) {
      const dir = Math.sign(diff);
      let steps = Math.round(Math.abs(diff) / STEP);
      if (steps === 0) steps = 1;
      const next = clamp(state.index + steps * dir, 0, N - 1);
      if (next !== state.index) { goTo(next); return; }
    }
    rotationTarget = anchor;
  }

  function startSpiralLoop() {
    const tick = () => {
      if (!state.isMobile && !state.isCalm) {
        const diff = rotationTarget - rotation;
        if (Math.abs(diff) > 0.015) {
          rotation += diff * 0.135;
          applySpiralTransform();
        } else if (rotation !== rotationTarget) {
          rotation = rotationTarget;
          applySpiralTransform();
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // мобильная колода: определяем активную секцию по скроллу
  let mobileScrollRaf = 0;
  function onMobileScroll() {
    if (!state.isMobile || state.isCalm || state.galleryOpen || state.menuOpen || mobileScrollRaf) return;
    mobileScrollRaf = requestAnimationFrame(() => {
      mobileScrollRaf = 0;
      const probe = window.innerHeight * 0.42;
      let found = state.index;
      for (let i = 0; i < panels.length; i++) {
        const r = panels[i].getBoundingClientRect();
        if (r.top <= probe && r.bottom > probe) { found = i; break; }
      }
      if (found !== state.index) {
        state.index = found;
        applyStepState({ immediate: true, updateHash: true });
      }
    });
  }

  /* =====================================================================
     ГАЛЕРЕЯ ПРОЕКТА
     ===================================================================== */
  function hasGallery(i) {
    return SECTIONS[i] && SECTIONS[i].type === 'project' && SECTIONS[i].gallery;
  }

  function nextProjectIndex(index) {
    const pos = projectIndexes.indexOf(index);
    if (pos < 0) return projectIndexes[0];
    return projectIndexes[(pos + 1) % projectIndexes.length];
  }

  function pieceTemplate(piece) {
    const ratio = piece.ratio || '4/5';
    const baseStyle = [
      `--ratio:${ratio}`,
      `--tile-bg:${piece.bg || '#0B0B0C'}`,
      `--fit:${piece.fit || 'cover'}`,
      `--pos:${piece.pos || '50% 50%'}`,
      `--zoom:${piece.zoom || 1}`,
      `--origin:${piece.origin || '50% 50%'}`
    ].join(';');

    let inner;
    if (piece.mock) {
      const m = piece.mock;
      inner = `<div class="mock mock--${esc(m.theme || 'ink')}">
          <div class="mock__top"><span>КЕДРИК</span><span>${esc(SECTIONS.find((x) => x.gallery === piece._gallery)?.year || '2026')}</span></div>
          <div class="mock__art"><img src="${esc(piece.src)}" alt="" loading="lazy" decoding="async" draggable="false"></div>
          <div class="mock__bottom">
            <span class="mock__title"><span>${esc(m.titleTop)}</span><em>${esc(m.titleItalic)}</em></span>
            <span class="mock__tag">${esc(m.tag)}</span>
          </div>
        </div>`;
      return `<figure class="gpiece" data-gpiece>
        <div class="gpiece__frame gpiece__frame--mock" style="${baseStyle}">${inner}</div>
        <figcaption><b>${esc(piece.number)}</b><span>${esc(piece.caption)}</span></figcaption>
      </figure>`;
    }

    inner = `<img src="${esc(piece.src)}" alt="${esc(piece.alt || piece.caption || '')}" loading="lazy" decoding="async" draggable="false">`;
    return `<figure class="gpiece" data-gpiece>
      <div class="gpiece__frame" style="${baseStyle}">${inner}</div>
      <figcaption><b>${esc(piece.number)}</b><span>${esc(piece.caption)}</span></figcaption>
    </figure>`;
  }

  function galleryTemplate(index) {
    const p = SECTIONS[index];
    const g = p.gallery;
    const nextIdx = nextProjectIndex(index);
    const next = SECTIONS[nextIdx];
    const insta = BRAND.instagram;

    const piecesHTML = g.pieces.map((pc) => {
      pc._gallery = g; // используется только для года в макете
      return pieceTemplate(pc);
    }).join('');

    const metaHTML = g.meta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

    return `
      <div class="gallery__bar">
        <div class="gallery__bar-left"><span>КЕДРИК</span><span>${esc(p.num)} / 06</span></div>
        <div class="gallery__bar-mid" aria-hidden="true">разворот проекта · листай вниз</div>
        <button class="gallery__close" type="button" data-gallery-close data-cursor="link" aria-label="Закрыть проект">
          <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M1 1l12 12M13 1L1 13"/></svg>
          <span>Закрыть</span>
        </button>
      </div>
      <div class="gallery__scroll" id="galleryScroll" tabindex="-1">
        <article class="gallery__article">
          <section class="gallery__hero">
            <div class="gallery__hero-copy">
              <span class="gallery__kicker">${esc(g.kicker)}</span>
              <h2 class="gallery__title" id="galleryTitle">
                <span>${esc(g.titleTop)}</span>
                <em>${esc(g.titleItalic)}</em>
              </h2>
              <p class="gallery__lead">${esc(g.lead)}</p>
              <div class="gallery__tocue" aria-hidden="true"><i>${ICON_ARROW_DOWN}</i> листай — это разворот проекта</div>
            </div>
            <figure class="gallery__hero-art">
              <div class="gallery__hero-frame" style="--hero-ratio:${esc(g.heroRatio || '4/5')};--hero-pos:${esc(g.heroPos || '50% 50%')}">
                <img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" draggable="false">
              </div>
              <div class="gallery__hero-sticker" aria-hidden="true"><span><b>${esc(p.num)}</b>проект</span></div>
            </figure>
          </section>

          <section class="gallery__body">
            <aside class="gallery__rail">
              <div class="gallery__rail-sticky">
                <div class="gallery__rail-top">
                  <span class="gallery__rail-num" aria-hidden="true">${esc(p.num)}</span>
                  <svg class="gallery__rail-star" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M50 0l8.6 34.4L90 20 65.6 42 100 50l-34.4 8.6L80 90 58 65.6 50 100l-8.6-34.4L20 80l20.4-24.4L0 50l38.4-8.6L20 20l22 22z"/></svg>
                </div>
                <p class="gallery__rail-idea">${esc(g.idea)}</p>
                <dl class="gallery__rail-meta">${metaHTML}</dl>
                <div class="gallery__rail-cta">
                  <a class="btn btn--ink" href="${esc(insta)}" target="_blank" rel="noopener" data-cursor="link">
                    <span>Хочу так же</span><span class="btn__arrow" aria-hidden="true">↗</span>
                  </a>
                </div>
              </div>
            </aside>
            <div class="gallery__pieces">
              ${piecesHTML}
            </div>
          </section>

          <section class="gallery__outro">
            <div class="gallery__outro-inner">
              <div class="gallery__outro-kicker">послесловие</div>
              <p class="gallery__quote">${esc(g.quote)}</p>
              <div class="gallery__outro-actions">
                <button class="gallery__next" type="button" data-next-gallery="${nextIdx}" data-cursor="link">
                  <span class="gallery__next-label">Следующий проект</span>
                  <span class="gallery__next-title"><b>${esc(next.num)}</b>${esc(next.titleTop)} ${esc(next.titleItalic)}<i aria-hidden="true">→</i></span>
                </button>
                <a class="btn gallery__ask" href="${esc(insta)}" target="_blank" rel="noopener" data-cursor="link">
                  <span>Хочу так же</span><span class="btn__arrow" aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </section>
        </article>
      </div>`;
  }

  function cleanupGalleryObservers() {
    state.galleryObservers.forEach((o) => { try { o.disconnect(); } catch (e) { /* noop */ } });
    state.galleryObservers = [];
  }

  function wireGallery(index) {
    const g = SECTIONS[index].gallery;
    const scrollEl = $('#galleryScroll', els.gallery);
    if (!scrollEl) return;

    cleanupGalleryObservers();
    const pieces = $$('.gpiece', scrollEl);
    const captions = $$('.gpiece figcaption', scrollEl);

    // появление карточек
    if ('IntersectionObserver' in window && !MQ_REDUCED.matches) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('is-in');
            io.unobserve(en.target);
          }
        });
      }, { root: scrollEl, threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
      pieces.forEach((p) => io.observe(p));
      state.galleryObservers.push(io);

      // подписи гаснут, когда картинка проходит центр экрана
      const capIO = new IntersectionObserver((entries) => {
        entries.forEach((en) => en.target.classList.toggle('is-center', en.isIntersecting));
      }, { root: scrollEl, rootMargin: '-44% 0px -44% 0px', threshold: 0 });
      captions.forEach((c) => capIO.observe(c));
      state.galleryObservers.push(capIO);
    } else {
      pieces.forEach((p) => p.classList.add('is-in'));
    }

    // лёгкий параллакс (только desktop, не при reduced-motion)
    let raf = 0;
    const parallax = () => {
      raf = 0;
      if (std.matches || state.isMobile) {
        pieces.forEach((p) => { p.style.transform = ''; });
        return;
      }
      const vh = window.innerHeight;
      pieces.forEach((p) => {
        if (!p.classList.contains('is-in')) return;
        const r = p.getBoundingClientRect();
        if (r.bottom < -80 || r.top > vh + 80) return;
        const center = (r.top + r.height / 2 - vh / 2) / vh;
        const offset = clamp(-center * 26, -18, 18);
        p.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
      });
    };
    const std = { matches: MQ_REDUCED.matches };
    const onScroll = () => {
      els.gallery.classList.toggle('is-scrolled', scrollEl.scrollTop > window.innerHeight * 0.5);
      if (!raf) raf = requestAnimationFrame(parallax);
    };
    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    state.galleryObservers.push({ disconnect: () => scrollEl.removeEventListener('scroll', onScroll) });
    requestAnimationFrame(parallax);

    // фокус на прокручиваемой области: Tab поведёт к кнопке «Закрыть», а скринридер услышит диалог
    scrollEl.focus({ preventScroll: true });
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

  function openGallery(index, options = {}) {
    const { trigger = null, fromHistory = false, instant = false, fromNext = false } = options;
    if (!hasGallery(index)) return;
    const p = SECTIONS[index];
    const g = p.gallery;

    if (!fromNext && state.galleryTrigger == null) {
      state.galleryTrigger = trigger || document.activeElement;
    }
    if (!fromNext) setGalleryOrigin(trigger || document.activeElement);

    if (state.isCalm) {
      if (!fromNext) state.calmScroll = window.scrollY;
      state.index = index;
    }

    state.galleryIndex = index;
    state.galleryOpen = true;

    cleanupGalleryObservers();
    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } }

    els.gallery.hidden = false;
    setThemeVars(els.gallery, p.theme);
    els.gallery.dataset.project = p.id;
    els.gallery.style.removeProperty('clip-path');
    els.gallery.innerHTML = galleryTemplate(index);

    // блокируем фон
    els.spiralView.inert = true;
    els.calmView.inert = true;
    html.classList.add('is-gallery-open');
    body.classList.add('is-gallery-open');

    if (!fromNext) state.galleryTrigger = trigger || state.galleryTrigger;

    wireGallery(index);

    const scrollEl = $('#galleryScroll', els.gallery);
    if (scrollEl) scrollEl.scrollTop = 0;

    const title = `${p.nav} — ${BRAND.name.charAt(0)}${BRAND.name.slice(1).toLowerCase()} | Ярко о глубоком`;
    document.title = title;

    if (!fromHistory) setHash(`#${p.id}/open`, true);

    // раскрытие из точки клика
    const origin = state.galleryOrigin || setGalleryOrigin(trigger);
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 48;
    if (!instant && !MQ_REDUCED.matches && typeof els.gallery.animate === 'function') {
      els.gallery.classList.add('is-opening');
      try {
        state.galleryAnim = els.gallery.animate(
          [{ clipPath: clipCircle(0, origin) }, { clipPath: clipCircle(radius, origin) }],
          { duration: fromNext ? 480 : 720, easing: 'cubic-bezier(.76, 0, .24, 1)' }
        );
        state.galleryAnim.finished.catch(() => {}).finally(() => {
          els.gallery.classList.remove('is-opening');
          els.gallery.style.clipPath = 'none';
        });
      } catch (e) {
        els.gallery.classList.remove('is-opening');
      }
    } else {
      els.gallery.style.clipPath = 'none';
    }

    // фокус уже на scrollEl из wireGallery — его не нужно перебивать кнопкой закрытия
  }

  function finishCloseGallery({ restoreFocus = true } = {}) {
    cleanupGalleryObservers();
    els.gallery.hidden = true;
    els.gallery.innerHTML = '';
    els.gallery.style.clipPath = '';
    els.gallery.classList.remove('is-opening');
    els.spiralView.inert = false;
    els.calmView.inert = false;
    html.classList.remove('is-gallery-open');
    body.classList.remove('is-gallery-open');
    state.galleryOpen = false;
    state.galleryIndex = -1;
    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } state.galleryAnim = null; }

    // возвращаем спокойную страницу на то же место
    if (state.isCalm && state.calmScroll != null) {
      const y = state.calmScroll;
      state.calmScroll = null;
      window.scrollTo(0, y);
    }

    if (restoreFocus) {
      const trigger = state.galleryTrigger;
      state.galleryTrigger = null;
      if (trigger && document.contains(trigger) && typeof trigger.focus === 'function' && !trigger.closest('[inert]')) {
        trigger.focus({ preventScroll: true });
      } else if (!state.isCalm && !state.isMobile) {
        const btn = $('.panel.is-active .proj__open', els.stage);
        if (btn && typeof btn.focus === 'function') btn.focus({ preventScroll: true });
      }
    }
  }

  function closeGallery(immediate = false, options = {}) {
    const { restoreFocus = true, fromPop = false } = options;
    if (!state.galleryOpen) return;
    if (!fromPop) {
      setHash(state.isCalm ? '#calm' : `#${SECTIONS[state.index].id}`);
    }

    const done = () => { finishCloseGallery({ restoreFocus }); };

    if (immediate || MQ_REDUCED.matches || typeof els.gallery.animate !== 'function' || !state.galleryOrigin) {
      done();
      return;
    }

    if (state.galleryAnim) { try { state.galleryAnim.cancel(); } catch (e) { /* noop */ } state.galleryAnim = null; }
    const origin = state.galleryOrigin;
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y)) + 48;
    els.gallery.classList.add('is-opening');
    let finished = false;
    try {
      state.galleryAnim = els.gallery.animate(
        [{ clipPath: clipCircle(radius, origin) }, { clipPath: clipCircle(0, origin) }],
        { duration: 520, easing: 'cubic-bezier(.76, 0, .24, 1)', fill: 'forwards' }
      );
      state.galleryAnim.finished.catch(() => {}).finally(() => {
        if (finished) return;
        finished = true;
        els.gallery.style.clipPath = '';
        els.gallery.classList.remove('is-opening');
        done();
      });
      // страховка на случай, если анимация не завершится
      setTimeout(() => {
        if (finished || !state.galleryOpen) return;
        finished = true;
        els.gallery.style.clipPath = '';
        els.gallery.classList.remove('is-opening');
        done();
      }, 700);
    } catch (e) {
      done();
    }
  }

  function switchGallery(index) {
    if (!state.galleryOpen || !hasGallery(index)) return;
    openGallery(index, { fromNext: true, fromHistory: false });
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
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !container.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  /* =====================================================================
     МЕНЮ
     ===================================================================== */
  function openMenu() {
    if (state.menuOpen || state.galleryOpen) return;
    state.menuOpen = true;
    clearTimeout(state.menuTimer);
    els.menu.hidden = false;
    requestAnimationFrame(() => els.menu.classList.add('is-open'));
    els.menuBtn.setAttribute('aria-expanded', 'true');
    const lbl = $('.pill-btn__label', els.menuBtn);
    if (lbl) lbl.textContent = 'Закрыть';
    els.spiralView.inert = true;
    els.calmView.inert = true;
    html.classList.add('is-menu-open');
    menuLinks.forEach((a, i) => a.classList.toggle('is-current', i === state.index));
    setTimeout(() => {
      if (!state.menuOpen) return;
      const current = menuLinks[state.index] || menuLinks[0];
      if (current) current.focus({ preventScroll: true });
    }, 80);
  }

  function closeMenu(restoreFocus = true) {
    if (!state.menuOpen) return;
    state.menuOpen = false;
    els.menu.classList.remove('is-open');
    els.menuBtn.setAttribute('aria-expanded', 'false');
    const lbl = $('.pill-btn__label', els.menuBtn);
    if (lbl) lbl.textContent = 'Меню';
    els.spiralView.inert = false;
    els.calmView.inert = false;
    html.classList.remove('is-menu-open');
    clearTimeout(state.menuTimer);
    state.menuTimer = setTimeout(() => {
      if (!state.menuOpen) els.menu.hidden = true;
    }, 680);
    if (restoreFocus) els.menuBtn.focus({ preventScroll: true });
  }

  /* =====================================================================
     СПОКОЙНАЯ ВЕРСИЯ
     ===================================================================== */
  function calmTemplate() {
    const cover = SECTIONS[0];
    const about = SECTIONS[1];
    const contact = SECTIONS[SECTIONS.length - 1];
    const projects = SECTIONS.filter((s) => s.type === 'project');
    const insta = BRAND.instagram;

    const services = about.services.map((it, i) => `<li><b>${esc(it.name)}</b><span>${esc(it.note)}</span></li>`).join('');

    const works = projects.map((p) => {
      const plainTitle = `${p.titleTop} ${p.titleItalic}`;
      return `
      <article class="calm-work" id="calm-${esc(p.id)}">
        <div class="calm-work__art" style="--wb:${p.theme.accent2};--wf:${p.theme.bg}">
          <div class="calm-work__frame" style="--pos:${esc(p.objectPos || '50% 50%')}">
            <img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy" decoding="async" draggable="false">
          </div>
        </div>
        <div class="calm-work__copy">
          <div class="calm-work__meta"><i aria-hidden="true"></i><span>${esc(p.num)} / 06</span><span>·</span><span>${esc(p.category)}</span><span>·</span><span>${esc(p.year)}</span></div>
          <h3 class="calm-work__title"><span>${esc(p.titleTop)}</span><em>${esc(p.titleItalic)}</em></h3>
          <p class="calm-work__desc">${esc(p.short)}</p>
          <ul class="calm-work__tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
          <div class="calm-work__actions">
            <button class="btn btn--ink" type="button" data-open="${esc(p.id)}" data-cursor="link" aria-label="Открыть проект «${esc(plainTitle)}»">
              <span>Смотреть проект</span><span class="btn__arrow" aria-hidden="true">↗</span>
            </button>
            <a class="calm-work__source" href="${esc(insta)}" target="_blank" rel="noopener">${p.source === 'instagram' ? 'Работа из Instagram ↗' : 'Демо-концепт · вектор ↗'}</a>
          </div>
        </div>
      </article>`;
    }).join('');

    return `
      <header class="calm-head">
        <a class="brand" href="#calm-top" data-calm-top aria-label="Наверх"><span class="brand__name">КЕДРИК</span><span class="brand__reg">®</span></a>
        <span class="calm-head__mode">Спокойная версия</span>
        <div class="calm-head__actions">
          <button class="pill-btn" type="button" data-calm-toggle aria-label="Вернуться к интерактивной спирали"><span class="pill-btn__label">← К спирали</span></button>
        </div>
      </header>
      <main id="calm-top">
        <section class="calm-hero">
          <div class="calm-hero__copy">
            <span class="tag">${esc(cover.kicker)}</span>
            <h1 class="calm-hero__title"><span>${esc(cover.titleTop)}</span><em>${esc(cover.titleItalic)}</em></h1>
            <p class="calm-hero__lead">${esc(cover.lead)}</p>
            <div class="calm-hero__actions">
              <a class="btn btn--ink" href="#calm-works">Смотреть работы <span class="btn__arrow" aria-hidden="true">↓</span></a>
              <a class="calm-link" href="${esc(insta)}" target="_blank" rel="noopener">Написать в Instagram <span aria-hidden="true">↗</span></a>
            </div>
          </div>
          <div class="calm-hero__art">
            <img src="${esc(cover.art)}" alt="${esc(cover.artAlt)}" draggable="false">
            <span class="calm-hero__art-note" aria-hidden="true">6 историй<br>внутри</span>
          </div>
        </section>

        <section class="calm-section calm-about" id="calm-about" aria-labelledby="calmAboutTitle">
          <h2 class="calm-about__title" id="calmAboutTitle"><span>${esc(about.titleTop)}</span><em>${esc(about.titleItalic)}</em></h2>
          <div class="calm-about__copy">${about.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
          <ul class="calm-about__services">${services}</ul>
        </section>

        <section class="calm-works" id="calm-works" aria-label="Проекты">
          <div class="calm-works__head">
            <h2 class="calm-works__title">Работы</h2>
            <span class="calm-works__count">01 — 06</span>
          </div>
          ${works}
        </section>

        <section class="calm-contact" id="calm-contact" aria-labelledby="calmContactTitle">
          <div class="calm-contact__inner">
            <h2 class="calm-contact__title" id="calmContactTitle"><span>${esc(contact.titleLines[0])}</span><span>${esc(contact.titleLines[1])}</span><em>${esc(contact.titleLines[2])}</em></h2>
            <div class="calm-contact__copy">
              <p>${esc(contact.lead)}</p>
              <div class="calm-contact__links">
                <a href="${esc(insta)}" target="_blank" rel="noopener"><span>Instagram</span><span>${esc(BRAND.instagramHandle)} ↗</span></a>
                <a href="mailto:${esc(BRAND.email)}"><span>Email</span><span>${esc(BRAND.email)} ↗</span></a>
                <a href="${esc(BRAND.telegram)}" target="_blank" rel="noopener"><span>Telegram</span><span>${esc(BRAND.telegramHandle)} ↗</span></a>
              </div>
            </div>
          </div>
        </section>

        <footer class="calm-foot">
          <span>© ${esc(BRAND.year)} ${esc(BRAND.name)} · ${esc(BRAND.role)}</span>
          <span>${esc(contact.note)}</span>
          <a class="calm-link" href="#calm-top">Наверх ↑</a>
        </footer>
      </main>`;
  }

  function buildCalmView() {
    if (calmBuilt) return;
    els.calmView.innerHTML = calmTemplate();
    calmBuilt = true;
  }

  function updateCalmChrome() {
    const btn = $('.calm-head [data-calm-toggle]', els.calmView);
    const mode = $('.calm-head__mode', els.calmView);
    if (!btn) return;
    if (MQ_REDUCED.matches) {
      btn.hidden = true;
      if (mode) mode.textContent = 'Спокойная версия · reduced motion';
    } else {
      btn.hidden = false;
      if (mode) mode.textContent = 'Спокойная версия';
    }
  }

  function setCalm(on, options = {}) {
    const { focus = true, save = true } = options;
    if (on === state.isCalm) return;
    if (!on && MQ_REDUCED.matches) return; // при reduced-motion не уводим в спираль

    if (state.galleryOpen) closeGallery(true, { restoreFocus: false });
    if (state.menuOpen) closeMenu(false);

    state.isCalm = on;
    if (save) safeStorage.set(STORE_KEY, on ? '1' : '0');

    if (on) {
      html.classList.add('is-calm');
      body.classList.add('is-calm');
      els.calmView.hidden = false;
      els.spiralView.hidden = true;
      html.classList.remove('is-mobile', 'is-menu-open', 'is-gallery-open');
      updateCalmChrome();
      if (focus) {
        const h = $('.calm-hero__title', els.calmView);
        if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); window.scrollTo(0, 0); }
      }
      // в спокойной версии курсор остаётся, но метки обновятся автоматически
    } else {
      els.calmView.hidden = true;
      els.spiralView.hidden = false;
      html.classList.remove('is-calm');
      body.classList.remove('is-calm');
      state.index = clamp(state.index, 0, N - 1);
      html.classList.remove('is-mobile');
      applyMode({ initial: false, keepScroll: false });
      // на мобильном сразу встаём на нужную секцию
      if (state.isMobile) {
        requestAnimationFrame(() => panels[state.index]?.scrollIntoView({ behavior: 'auto', block: 'start' }));
      }
      if (focus) {
        if (state.isMobile) els.spiralView.focus?.({ preventScroll: true });
        else {
          const btn = $('.panel.is-active .proj__open', els.stage) || $('.cover__scroll', els.stage);
          if (btn) btn.focus({ preventScroll: true });
        }
      }
    }
    setHash(state.isCalm ? '#calm' : `#${SECTIONS[state.index].id}`);
  }

  /* =====================================================================
     КУРСОР
     ===================================================================== */
  function initCursor() {
    if (!MQ_FINE.matches || MQ_REDUCED.matches) return;
    cursorOn = true;
    html.classList.add('has-cursor');
    els.cursor.style.opacity = '0';
    els.cursorDot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
    els.cursorRing.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;

    const setPos = () => {
      els.cursorDot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
      ringX += (mouseX - ringX) * 0.2;
      ringY += (mouseY - ringY) * 0.2;
      els.cursorRing.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;
      if (Math.abs(mouseX - ringX) > 0.1 || Math.abs(mouseY - ringY) > 0.1) {
        cursorRaf = requestAnimationFrame(setPos);
      } else {
        cursorRaf = 0;
      }
    };

    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      mouseX = e.clientX;
      mouseY = e.clientY;
      els.cursor.style.opacity = '1';
      if (!cursorRaf) cursorRaf = requestAnimationFrame(setPos);
    }, { passive: true });

    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') els.cursorRing.style.scale = '0.86';
    }, { passive: true });
    document.addEventListener('pointerup', () => { els.cursorRing.style.scale = ''; }, { passive: true });

    const labels = { view: 'смотреть', open: 'открыть', close: 'закрыть', link: '', next: 'следующий', drag: 'тяни' };

    const update = (target) => {
      if (!target) {
        els.cursor.classList.remove('is-active', 'is-hover');
        els.cursorLabel.textContent = '';
        return;
      }
      const marked = target.closest('[data-cursor]');
      if (marked) {
        const type = marked.getAttribute('data-cursor');
        const label = marked.getAttribute('data-cursor-label') || labels[type] || '';
        if (label) {
          els.cursorLabel.textContent = label;
          els.cursor.classList.add('is-active');
          els.cursor.classList.remove('is-hover');
        } else {
          els.cursor.classList.remove('is-active');
          els.cursor.classList.add('is-hover');
        }
        return;
      }
      const interactive = target.closest('a, button, [role="button"]');
      if (interactive) {
        els.cursor.classList.remove('is-active');
        els.cursor.classList.add('is-hover');
        els.cursorLabel.textContent = '';
      } else {
        els.cursor.classList.remove('is-active', 'is-hover');
        els.cursorLabel.textContent = '';
      }
    };

    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      if (state.galleryOpen || state.menuOpen) update(e.target);
      else update(e.target);
    }, { passive: true });

    document.addEventListener('pointerleave', () => { els.cursor.style.opacity = '0'; }, { passive: true });
    document.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') els.cursor.style.opacity = '1'; }, { passive: true });
  }

  /* =====================================================================
     ГЛОБАЛЬНЫЕ СОБЫТИЯ
     ===================================================================== */
  function bindEvents() {
    // колесо
    window.addEventListener('wheel', onWheel, { passive: false });

    // клавиатура
    document.addEventListener('keydown', onKeyDown);

    // указатель для свайпа по спирали
    els.stage.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });

    // мобильный скролл
    els.spiralView.addEventListener('scroll', onMobileScroll, { passive: true });

    // клики по делегированию
    document.addEventListener('click', (e) => {
      const target = e.target;

      // skip-link: переводим фокус в активный раздел, не меняя hash
      if (target.closest('.skip-link')) {
        e.preventDefault();
        if (state.isCalm) {
          const h = $('.calm-hero__title', els.calmView);
          if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
        } else if (state.menuOpen) {
          const first = $('a', $('.menu__panel', els.menu));
          if (first) first.focus({ preventScroll: true });
        } else if (state.galleryOpen) {
          const sc = $('#galleryScroll', els.gallery);
          if (sc) sc.focus({ preventScroll: true });
        } else {
          const f = $('.panel.is-active .cover__scroll, .panel.is-active .proj__open, .panel.is-active .btn, .panel.is-active a, .panel.is-active button', els.stage);
          if (f) f.focus({ preventScroll: true });
          else els.stage.focus({ preventScroll: true });
        }
        return;
      }

      // открыть проект
      const openEl = target.closest('[data-open]');
      if (openEl) {
        e.preventDefault();
        if (state.menuOpen) return;
        if (!state.isCalm && !state.isMobile) {
          const panel = openEl.closest('.panel');
          if (panel && !panel.classList.contains('is-active')) return;
        }
        const idx = SECTIONS.findIndex((s) => s.id === openEl.dataset.open);
        if (idx < 0 || !hasGallery(idx)) return;
        const trigger = openEl.matches('button') ? openEl : (openEl.closest('.panel')?.querySelector('.proj__open') || openEl);
        openGallery(idx, { trigger });
        return;
      }

      // закрыть галерею
      if (target.closest('[data-gallery-close]')) {
        e.preventDefault();
        closeGallery(false);
        return;
      }

      // следующий проект в галерее
      const nextGallery = target.closest('[data-next-gallery]');
      if (nextGallery) {
        e.preventDefault();
        switchGallery(Number(nextGallery.dataset.nextGallery));
        return;
      }

      // следующий экран (обложка)
      const nextEl = target.closest('[data-next]');
      if (nextEl) {
        e.preventDefault();
        if (nextEl.closest('.panel') && !state.isCalm && !nextEl.closest('.panel').classList.contains('is-active')) return;
        goTo(state.index + 1);
        return;
      }

      // точки навигации
      const stepEl = target.closest('[data-step]');
      if (stepEl) {
        e.preventDefault();
        goTo(Number(stepEl.dataset.step));
        return;
      }

      // домой / наверх
      const homeEl = target.closest('[data-home]');
      if (homeEl) {
        e.preventDefault();
        goTo(0);
        return;
      }

      // спокойная версия
      const calmEl = target.closest('[data-calm-toggle]');
      if (calmEl) {
        e.preventDefault();
        if (state.galleryOpen) return;
        if (state.menuOpen) closeMenu(false);
        setCalm(!state.isCalm);
        return;
      }

      // меню
      if (target.closest('#menuBtn')) {
        e.preventDefault();
        if (state.menuOpen) closeMenu(true); else openMenu();
        return;
      }
      const closeMenuEl = target.closest('[data-menu-close]');
      if (closeMenuEl) {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      const menuStep = target.closest('[data-menu-step]');
      if (menuStep) {
        e.preventDefault();
        const idx = Number(menuStep.dataset.menuStep);
        closeMenu(false);
        if (state.isCalm) {
          setCalm(false, { focus: false });
        }
        goTo(idx);
        if (state.isMobile) {
          requestAnimationFrame(() => panels[idx]?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
        return;
      }

      // якоря спокойной версии
      const calmTop = target.closest('[data-calm-top]');
      if (calmTop) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: MQ_REDUCED.matches ? 'auto' : 'smooth' });
        return;
      }
      const anchor = target.closest('.calm-view a[href^="#calm-"]');
      if (anchor) {
        e.preventDefault();
        const el = $(anchor.getAttribute('href'));
        if (el) el.scrollIntoView({ behavior: MQ_REDUCED.matches ? 'auto' : 'smooth', block: 'start' });
      }
    });

    // история / хэш
    window.addEventListener('popstate', () => {
      const route = parseModeFromHash();
      if (!route.known) return;
      if (route.open && hasGallery(route.index)) {
        if (state.galleryOpen) {
          if (state.galleryIndex !== route.index) openGallery(route.index, { fromNext: true, fromHistory: true });
        } else if (state.loaderDone) {
          state.index = route.index;
          if (state.isCalm) {
            setCalm(false, { focus: false, save: false });
          }
          openGallery(route.index, { fromHistory: true, instant: true, trigger: null });
        }
        return;
      }
      if (state.galleryOpen) {
        closeGallery(false, { restoreFocus: false, fromPop: true });
      }
      if (!state.isCalm && route.index !== state.index) {
        goTo(route.index, { immediate: true, updateHash: false });
      } else if (state.isCalm && location.hash !== '#calm') {
        // если пользователь вернулся назад из галереи в спокойной версии — просто остаёмся
      }
    });

    window.addEventListener('hashchange', () => {
      if (state.galleryOpen) return;
      const route = parseModeFromHash();
      if (!route.known) return;
      if (!route.open && !state.isCalm && route.index !== state.index) {
        goTo(route.index, { immediate: state.isMobile, updateHash: false });
      }
    });

    // смена медиа-условий
    const onMobileChange = () => {
      if (state.isCalm) return;
      state.isMobile = MQ_MOBILE.matches;
      applyMode({ initial: false, keepScroll: false });
    };
    if (typeof MQ_MOBILE.addEventListener === 'function') MQ_MOBILE.addEventListener('change', onMobileChange);
    else if (typeof MQ_MOBILE.addListener === 'function') MQ_MOBILE.addListener(onMobileChange);

    const onReducedChange = () => {
      if (MQ_REDUCED.matches) setCalm(true, { save: false });
      updateCalmChrome();
    };
    if (typeof MQ_REDUCED.addEventListener === 'function') MQ_REDUCED.addEventListener('change', onReducedChange);

    // ресайз
    let resizeRaf = 0;
    window.addEventListener('resize', () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (state.isCalm) return;
        if (state.isMobile) {
          onMobileScroll();
          return;
        }
        // при ресайзе сохраняем позицию и пересчитываем геометрию
        const anchor = -STEP * state.index;
        const diff = rotationTarget - anchor;
        layoutSpiral(false);
        rotationTarget = anchor + clamp(diff, -16, 16);
      });
    }, { passive: true });

    // принудительный скролл-сброс на мобильном при смене ориентации
    window.addEventListener('orientationchange', () => {
      if (state.isMobile && !state.isCalm) {
        setTimeout(() => panels[state.index]?.scrollIntoView({ behavior: 'auto', block: 'start' }), 250);
      }
    });
  }

  /* =====================================================================
     ПРЕЛОАДЕР
     ===================================================================== */
  function finishLoader(instant = false) {
    if (state.loaderDone) return;
    state.loaderDone = true;

    if (instant) {
      els.loader.style.display = 'none';
      html.classList.add('is-loaded');
      html.classList.remove('is-loading');
    } else {
      if (els.loaderBar) els.loaderBar.style.width = '100%';
      if (els.loaderPct) els.loaderPct.textContent = '100';
      html.classList.add('is-loaded');
      html.classList.remove('is-loading');
      setTimeout(() => { els.loader.style.display = 'none'; }, 1000);
    }
    sessionSet('kedrik-loader', '1');

    const openIdx = state.pendingGallery;
    state.pendingGallery = null;
    if (openIdx != null && hasGallery(openIdx)) {
      state.index = openIdx;
      if (state.isCalm) {
        // глубокий линк вида #p01/open в спокойной версии: открываем галерею поверх неё
        state.isCalm = false;
        html.classList.remove('is-calm');
        body.classList.remove('is-calm');
        els.calmView.hidden = true;
        els.spiralView.hidden = false;
        applyMode({ initial: true, keepScroll: true });
      }
      setTimeout(() => {
        const trigger = state.isMobile ? null : $('.panel.is-active .proj__open', els.stage);
        openGallery(openIdx, { instant: true, trigger });
      }, instant ? 0 : 80);
    }
  }

  function runLoader() {
    const skip = MQ_REDUCED.matches
      || sessionGet('kedrik-loader') === '1'
      || (location.search || '').includes('skip-loader')
      || state.pendingGallery != null && false;

    if (skip) {
      finishLoader(true);
      return;
    }

    html.classList.add('is-loading');
    const start = performance.now();
    const duration = 1600;
    let safety = 0;

    const step = (now) => {
      if (state.loaderDone) return;
      const t = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const pct = Math.round(eased * 100);
      if (els.loaderBar) els.loaderBar.style.width = `${pct}%`;
      if (els.loaderPct) els.loaderPct.textContent = pad2(pct);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        finishLoader(false);
      }
    };
    requestAnimationFrame(step);

    els.loader.addEventListener('click', () => finishLoader(false), { once: true });
    clearTimeout(safety);
    safety = setTimeout(() => finishLoader(false), 2600);
  }

  /* =====================================================================
     СТАРТ
     ===================================================================== */
  function init() {
    buildSpiral();
    buildChrome();
    buildCalmView();

    const route = parseModeFromHash();
    state.index = route.index;
    state.pendingGallery = route.open ? route.index : null;
    state.isMobile = MQ_MOBILE.matches;

    const stored = safeStorage.get(STORE_KEY);
    const initialCalm = MQ_REDUCED.matches || stored === '1' || location.hash === '#calm';
    state.isCalm = initialCalm;

    bindEvents();
    initCursor();
    startSpiralLoop();

    if (state.isCalm) {
      // спокойная версия запускается без прелоадера
      html.classList.add('is-calm', 'is-loaded');
      body.classList.add('is-calm');
      els.calmView.hidden = false;
      els.spiralView.hidden = true;
      updateCalmChrome();
      els.loader.style.display = 'none';
      state.loaderDone = true;
      if (state.pendingGallery != null && hasGallery(state.pendingGallery)) {
        const idx = state.pendingGallery;
        state.pendingGallery = null;
        // показываем галерею напрямую, фон — спокойная страница
        setTimeout(() => openGallery(idx, { instant: true, fromHistory: true, trigger: null }), 30);
      }
    } else {
      applyMode({ initial: true, keepScroll: true });
      // если это глубокий линк на раздел — прокрутим к нему после раскладки
      if (route.index > 0) {
        if (state.isMobile) {
          requestAnimationFrame(() => panels[route.index]?.scrollIntoView({ behavior: 'auto', block: 'start' }));
        } else {
          rotation = rotationTarget = -STEP * route.index;
          applySpiralTransform();
        }
      }
      runLoader();
    }

    // после загрузки шрифтов пересчитываем сцену (на случай смены метрик)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!state.isCalm && !state.isMobile) layoutSpiral(false);
      }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
