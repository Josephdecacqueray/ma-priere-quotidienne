/* =========================================================
   SECTION « LA PRIÈRE » (CEC, SAINT THOMAS D'AQUIN & GUIDES)
   Module chargé dynamiquement à la demande (zéro surcharge accueil)
   ========================================================= */

const INDEX_URL = './data/la-priere/index.json';
const GUIDES_URL = './data/la-priere/guides.json';
import { createCollapsibleFilterBar, createCollapsibleToc } from './collapsible-ui.js';
import { L, getLanguage, getLocaleCode } from './i18n.js';
import {
  DEFAULT_GUIDE_MINUTES,
  SELECTABLE_DURATIONS,
  formatDurationLabel,
  buildTimedGuidePlan
} from './modules/prayer-timing.js';

let indexCache = null;
let guidesCache = null;
const textCache = new Map();
const bundleCache = new Map();

async function loadLangBundle(lang) {
  if (bundleCache.has(lang)) return bundleCache.get(lang);
  const b = await fetchJson(`./data/i18n/${lang}/la-priere/bundle.json`);
  bundleCache.set(lang, b);
  return b;
}

let initialized = false;
let lpRenderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  adjustFontSize: (_delta) => {},
  enableWakeLock: () => {},
  releaseWakeLock: () => {},
  showToast: (_msg) => {},
  onPushHistory: (_depth = 1) => {},
  onReplaceHistory: (_depth = 1) => {},
  onSaveToCarnet: async (_payload) => {},
  openTimer: null,
  openExternalResource: null,
  rootBackLabel: 'Accueil'
};
let missalModPromise = null;
function loadMissalMod() {
  if (!missalModPromise) {
    missalModPromise = import('./missal.js').catch((err) => {
      missalModPromise = null;
      throw err;
    });
  }
  return missalModPromise;
}
let companionModPromise = null;
function loadMeditationCompanionMod() {
  if (!companionModPromise) {
    companionModPromise = import('./modules/meditation-companion.js').catch((err) => {
      companionModPromise = null;
      throw err;
    });
  }
  return companionModPromise;
}

// Pile de navigation interne pour retours fluides (y compris Guide -> Référence -> Guide)
let navStack = [{ screen: 'home' }];

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function buildSvg(size, strokeWidth, shapes, ariaHidden = false) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (ariaHidden) svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, String(v));
    svg.appendChild(child);
  }
  return svg;
}

function createChevronSvg() {
  const span = el('span', 'chevron');
  span.setAttribute('aria-hidden', 'true');
  span.appendChild(buildSvg(16, 2.2, [['polyline', { points: '9 18 15 12 9 6' }]]));
  return span;
}

function createThemeIconSvg(themeId) {
  const icons = {
    'nature-et-necessite': [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 7v5l3 2' }]
    ],
    'formes-et-methodes': [
      ['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }],
      ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }]
    ],
    'dispositions-et-attention': [
      ['path', { d: 'M12 2L14.8 8.6L22 9.3L16.5 14L18.2 21L12 17.3L5.8 21L7.5 14L2 9.3L9.2 8.6L12 2Z' }]
    ],
    'demande-et-intercession': [
      ['path', { d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z' }]
    ],
    'combats-et-perseverance': [
      ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }]
    ],
    'notre-pere': [
      ['path', { d: 'M12 3v18' }],
      ['path', { d: 'M7 8h10' }]
    ]
  };
  const shapes = icons[themeId] || icons['formes-et-methodes'];
  const wrap = el('span', 'lp-theme-icon');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.appendChild(buildSvg(18, 1.85, shapes));
  return wrap;
}

async function fetchJson(url) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(L(
      `Impossible de charger ${url} (${resp.status})`,
      `Unable to load ${url} (${resp.status})`,
      `No se pudo cargar ${url} (${resp.status})`
    ));
  }
  return resp.json();
}

async function loadIndex() {
  const lang = getLanguage();
  if (lang !== 'fr') {
    const b = await loadLangBundle(lang);
    return b.index;
  }
  if (!indexCache) {
    indexCache = await fetchJson(INDEX_URL);
  }
  return indexCache;
}

async function loadGuides() {
  const lang = getLanguage();
  if (lang !== 'fr') {
    const b = await loadLangBundle(lang);
    return b.guides?.guides || [];
  }
  if (!guidesCache) {
    const payload = await fetchJson(GUIDES_URL);
    guidesCache = payload.guides || [];
  }
  return guidesCache;
}

async function loadTextDoc(textId) {
  const lang = getLanguage();
  if (lang !== 'fr') {
    const b = await loadLangBundle(lang);
    const doc = b.texts?.[textId];
    if (doc) return doc;
  }
  if (textCache.has(textId)) {
    return textCache.get(textId);
  }
  const doc = await fetchJson(`./data/la-priere/texts/${encodeURIComponent(textId)}.json`);
  textCache.set(textId, doc);
  return doc;
}

function currentEntry() {
  return navStack[navStack.length - 1] || { screen: 'home' };
}

function pushScreen(entry) {
  // Sauvegarde la position de défilement de l'écran courant pour un retour fluide
  const cur = currentEntry();
  cur.scrollY = window.scrollY || 0;
  navStack.push(entry);
  hostCallbacks.onPushHistory?.(navStack.length);
  renderCurrentScreen();
}

function popScreen() {
  if (navStack.length <= 1) {
    hostCallbacks.releaseWakeLock?.();
    hostCallbacks.onExit();
    return;
  }
  navStack.pop();
  hostCallbacks.onReplaceHistory?.(navStack.length);
  renderCurrentScreen({ restoreScroll: true });
}

export function getLaPriereDepth() {
  return navStack.length;
}

export function getLaPriereBookmarkTarget() {
  const c = currentEntry();
  return {
    screen: c.screen || 'home',
    textId: c.textId || '',
    guideId: c.guideId || '',
    themeId: c.themeId || ''
  };
}

export function syncLaPriereDepthFromHistory(targetDepth) {
  const depth = Math.max(1, Math.floor(Number(targetDepth) || 1));
  if (navStack.length <= depth) return;
  navStack = navStack.slice(0, depth);
  renderCurrentScreen({ restoreScroll: true });
}

function jumpToStackIndex(targetIdx) {
  if (targetIdx < 0) {
    hostCallbacks.onExit();
    return;
  }
  if (targetIdx >= navStack.length - 1) return;
  navStack = navStack.slice(0, targetIdx + 1);
  hostCallbacks.onReplaceHistory?.(navStack.length);
  renderCurrentScreen({ restoreScroll: true });
}

function updateNavChrome(entry, idxData) {
  const backLabel = $('lp-back-label');
  const guidesShortcut = $('btn-lp-guides-shortcut');
  const fontControls = $('lp-font-controls');

  if (navStack.length <= 1) {
    const rootLbl = hostCallbacks.rootBackLabel;
    if (backLabel) {
      backLabel.textContent = (!rootLbl || rootLbl === 'Accueil' || rootLbl === 'Home' || rootLbl === 'Inicio')
        ? L('Accueil', 'Home', 'Inicio')
        : ((rootLbl === 'Bibliothèque' || rootLbl === 'Library' || rootLbl === 'Biblioteca')
          ? L('Bibliothèque', 'Library', 'Biblioteca')
          : rootLbl);
    }
  } else {
    const prev = navStack[navStack.length - 2];
    if (backLabel) {
      if (prev.screen === 'home') {
        backLabel.textContent = L('La prière', 'Prayer', 'La oración');
      } else if (prev.screen === 'theme') {
        const th = idxData?.themes?.find((t) => t.id === prev.themeId);
        backLabel.textContent = th ? th.shortTitle : L('Thème', 'Topic', 'Tema');
      } else if (prev.screen === 'guides') {
        backLabel.textContent = L('Méthodes', 'Guides', 'Guías');
      } else if (prev.screen === 'guide') {
        backLabel.textContent = L('Retour au guide', 'Back to guide', 'Volver a la guía');
      } else {
        backLabel.textContent = L('Retour', 'Back', 'Volver');
      }
    }
  }

  const isReading = entry.screen === 'text' || entry.screen === 'guide';
  const showGuidesShortcut = entry.screen !== 'guides' && entry.screen !== 'guide' && !entry.fromGuideTitle;
  const wakeBtn = $('btn-lp-wake-lock');
  if (wakeBtn) wakeBtn.classList.remove('hidden');
  if (fontControls) fontControls.classList.toggle('hidden', !isReading);
  if (guidesShortcut) guidesShortcut.classList.toggle('hidden', !showGuidesShortcut);
  const rightGroup = $('lp-nav-right-group');
  if (rightGroup) rightGroup.classList.remove('hidden');
}

function renderBreadcrumbs(entry, idxData, extraTitle) {
  const bar = $('lp-breadcrumbs');
  bar.replaceChildren();

  if (entry.screen === 'home' || (hostCallbacks.directReturn && navStack.length <= 1)) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');

  const crumbs = [];
  navStack.forEach((step, i) => {
    const isLast = i === navStack.length - 1;
    let label = L('La prière', 'Prayer', 'La oración');
    if (step.screen === 'theme') {
      const th = idxData?.themes?.find((t) => t.id === step.themeId);
      label = th ? th.shortTitle : L('Thème', 'Topic', 'Tema');
    } else if (step.screen === 'guides') {
      label = L('Méthodes & Plans', 'Methods & Plans', 'Métodos y Planes');
    } else if (step.screen === 'guide') {
      const g = idxData?.guides?.find((x) => x.id === step.guideId);
      label = g ? g.title : L('Guide', 'Guide', 'Guía');
    } else if (step.screen === 'text') {
      const meta = idxData?.texts?.find((x) => x.id === step.textId);
      label = extraTitle || (meta ? meta.ref : L('Texte', 'Text', 'Texto'));
    }
    crumbs.push({ label, index: i, isLast });
  });

  crumbs.forEach((c, idx) => {
    if (idx > 0) {
      const sep = el('span', 'lp-crumb-sep', '›');
      sep.setAttribute('aria-hidden', 'true');
      bar.appendChild(sep);
    }
    if (c.isLast) {
      bar.appendChild(el('span', 'lp-crumb-current', c.label));
    } else {
      const btn = el('button', 'lp-crumb-btn', c.label);
      btn.type = 'button';
      btn.addEventListener('click', () => jumpToStackIndex(c.index));
      bar.appendChild(btn);
    }
  });
}

function renderLoading(container, message = L('Chargement…', 'Loading…', 'Cargando…')) {
  container.replaceChildren();
  const box = el('div', 'ios-card lp-loading-card');
  box.appendChild(el('p', 'empty-sub', message));
  container.appendChild(box);
}

function renderError(container, err) {
  container.replaceChildren();
  const box = el('div', 'ios-card lp-loading-card');
  box.appendChild(el('p', 'empty-title', L('Texte indisponible', 'Text unavailable', 'Texto no disponible')));
  box.appendChild(el('p', 'empty-sub', err?.message || L('Vérifiez votre connexion puis réessayez.', 'Check your connection and try again.', 'Comprueba tu conexión e inténtalo de nuevo.')));
  const retry = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar'));
  retry.type = 'button';
  retry.addEventListener('click', () => renderCurrentScreen());
  box.appendChild(retry);
  container.appendChild(box);
}

/* =========================================================
   NIVEAU 1 : ACCUEIL DE « LA PRIÈRE » (MÉTHODES + 6 THÈMES)
   ========================================================= */
function renderLevel1(container, idxData) {
  container.replaceChildren();
  const cecAbbr = L('CEC', 'CCC', 'CIC');
  const thomasShort = L('St Thomas', 'St. Thomas', 'Sto. Tomás');

  // En-tête calligraphique
  const heroHeader = el('div', 'lp-header-block');
  heroHeader.appendChild(el('h1', 'prayer-cover-title', L('La prière', 'Prayer', 'La oración')));
  heroHeader.appendChild(
    el(
      'p',
      'lp-intro-subtitle',
      L(
        'Catéchisme de l’Église Catholique (§§ 2558–2865), saint Thomas d’Aquin et guides pratiques pour nourrir votre vie d’oraison.',
        'Catechism of the Catholic Church (§§ 2558–2865), St. Thomas Aquinas, and practical guides to nourish your life of prayer.',
        'Catecismo de la Iglesia Católica (§§ 2558–2865), Santo Tomás de Aquino y guías prácticas para nutrir tu vida de oración.'
      )
    )
  );
  container.appendChild(heroHeader);

  // Bouton mis en avant : « Méthodes & Plans de prière »
  const methodsBtn = el('button', 'lp-methods-hero-btn');
  methodsBtn.type = 'button';
  methodsBtn.id = 'btn-lp-open-methods';

  const methodsLeft = el('div', 'lp-methods-hero-left');
  const methodsIcon = el('span', 'lp-methods-hero-icon');
  methodsIcon.setAttribute('aria-hidden', 'true');
  methodsIcon.appendChild(buildSvg(20, 1.85, [
    ['circle', { cx: 12, cy: 12, r: 10 }],
    ['polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' }]
  ]));

  const methodsText = el('div', 'lp-methods-hero-text');
  const kickerRow = el('div', 'lp-methods-kicker-row');
  kickerRow.appendChild(el('span', 'lp-methods-kicker', L('Accompagnement pratique', 'Practical guidance', 'Acompañamiento práctico')));
  kickerRow.appendChild(el('span', 'lp-methods-count', L(`${idxData.stats.totalGuides} guides`, `${idxData.stats.totalGuides} guides`, `${idxData.stats.totalGuides} guías`)));
  methodsText.appendChild(kickerRow);
  methodsText.appendChild(el('span', 'lp-methods-title', L('Méthodes & Plans de prière', 'Methods & Prayer Plans', 'Métodos y Planes de oración')));
  methodsText.appendChild(
    el(
      'span',
      'lp-methods-sub',
      L(
        'Repères souples par durée (10 min, 20 min, 1 h) et par méthode (Lectio Divina, Adoration, Oraison, Notre Père…)',
        'Flexible plans by duration (10 min, 20 min, 1 hr) and method (Lectio Divina, Adoration, Mental Prayer, Our Father…)',
        'Guías flexibles por duración (10 min, 20 min, 1 h) y por método (Lectio Divina, Adoración, Oración mental, Padre Nuestro…)'
      )
    )
  );

  methodsLeft.appendChild(methodsIcon);
  methodsLeft.appendChild(methodsText);
  methodsBtn.appendChild(methodsLeft);
  methodsBtn.appendChild(createChevronSvg());
  methodsBtn.addEventListener('click', () => pushScreen({ screen: 'guides' }));
  container.appendChild(methodsBtn);

  // Titre de section Thématiques
  const secHead = el('div', 'lp-section-head');
  secHead.appendChild(el('h2', 'section-heading-script lp-section-title', L('Textes par thématique', 'Texts by Theme', 'Textos por tema')));
  secHead.appendChild(
    el('span', 'lp-section-meta', `${idxData.stats.cecTexts} ${cecAbbr} · ${idxData.stats.thomasTexts} ${thomasShort}`)
  );
  container.appendChild(secHead);

  // Grille des 6 thèmes (boutons Liquid Glass)
  const grid = el('div', 'lp-themes-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', L('Thématiques de la prière', 'Prayer themes', 'Temas de oración'));

  idxData.themes.forEach((theme) => {
    const btn = el('button', 'lp-theme-btn');
    btn.type = 'button';
    btn.dataset.themeId = theme.id;

    const topRow = el('div', 'lp-theme-btn-top');
    topRow.appendChild(createThemeIconSvg(theme.id));
    topRow.appendChild(el('span', 'lp-theme-count-pill', L(`${theme.count} textes`, `${theme.count} texts`, `${theme.count} textos`)));

    const titleEl = el('span', 'lp-theme-btn-title', theme.title);
    const subEl = el('span', 'lp-theme-btn-sub', theme.subtitle);

    const footRow = el('div', 'lp-theme-btn-foot');
    const sourcesRow = el('div', 'lp-theme-sources');
    if (theme.cecCount > 0) {
      sourcesRow.appendChild(el('span', 'lp-src-badge lp-src-cec', `${cecAbbr} (${theme.cecCount})`));
    }
    if (theme.thomasCount > 0) {
      sourcesRow.appendChild(el('span', 'lp-src-badge lp-src-thomas', `${thomasShort} (${theme.thomasCount})`));
    }
    footRow.appendChild(sourcesRow);
    footRow.appendChild(createChevronSvg());

    btn.appendChild(topRow);
    btn.appendChild(titleEl);
    btn.appendChild(subEl);
    btn.appendChild(footRow);

    btn.addEventListener('click', () => pushScreen({ screen: 'theme', themeId: theme.id, sourceFilter: 'all' }));
    grid.appendChild(btn);
  });

  container.appendChild(grid);
}

/* =========================================================
   NIVEAU 2 : TEXTES D'UN THÈME (BOUTONS AVEC SOURCE DISCRÈTE)
   ========================================================= */
function renderLevel2Theme(container, idxData, entry) {
  const theme = idxData.themes.find((t) => t.id === entry.themeId);
  if (!theme) {
    renderError(container, new Error(L('Thématique introuvable.', 'Topic not found.', 'Tema no encontrado.')));
    return;
  }

  const allThemeTexts = idxData.texts.filter((t) => t.themeId === theme.id);
  const filter = entry.sourceFilter || 'all';
  const filtered = filter === 'all' ? allThemeTexts : allThemeTexts.filter((t) => t.source === filter);
  const cecAbbr = L('CEC', 'CCC', 'CIC');
  const thomasFull = L('Saint Thomas', 'St. Thomas', 'Santo Tomás');

  container.replaceChildren();

  const head = el('div', 'lp-header-block');
  head.appendChild(el('h1', 'prayer-cover-title', theme.title));
  head.appendChild(el('p', 'lp-intro-subtitle', theme.subtitle));
  container.appendChild(head);

  // Filtre discret rétractable par source (fermé par défaut · 3.3)
  if (theme.cecCount > 0 && theme.thomasCount > 0) {
    const opts = [
      { key: 'all', label: L(`Tous (${allThemeTexts.length})`, `All (${allThemeTexts.length})`, `Todos (${allThemeTexts.length})`), short: '' },
      { key: 'cec', label: `${cecAbbr} (${theme.cecCount})`, short: cecAbbr },
      { key: 'thomas', label: `${thomasFull} (${theme.thomasCount})`, short: thomasFull }
    ];
    const pills = el('div', 'filter-pills-scroll lp-filter-row');
    pills.setAttribute('role', 'tablist');
    pills.setAttribute('aria-label', L('Filtrer par source', 'Filter by source', 'Filtrar por fuente'));
    opts.forEach((opt) => {
      const isSelected = filter === opt.key;
      const pBtn = el('button', `pill-btn${isSelected ? ' active' : ''}`, opt.label);
      pBtn.type = 'button';
      pBtn.setAttribute('role', 'tab');
      pBtn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      pBtn.dataset.sourceFilter = opt.key;
      pBtn.addEventListener('click', () => {
        entry.sourceFilter = opt.key;
        renderLevel2Theme(container, idxData, entry);
      });
      pills.appendChild(pBtn);
    });
    const activeOpt = opts.find((o) => o.key === filter);
    const fb = createCollapsibleFilterBar({
      label: L('Filtrer par source', 'Filter by source', 'Filtrar por fuente'),
      activeSummary: activeOpt?.short || '',
      contentEl: pills
    });
    container.appendChild(fb.wrap);
  }

  const listWrap = el('div', 'lp-texts-list');
  filtered.forEach((item) => {
    const btn = el('button', 'lp-text-btn');
    btn.type = 'button';
    btn.dataset.textId = item.id;

    const mainCol = el('div', 'lp-text-btn-main');
    const metaRow = el('div', 'lp-text-meta-row');
    metaRow.appendChild(
      el('span', `lp-src-badge ${item.source === 'cec' ? 'lp-src-cec' : 'lp-src-thomas'}`, item.sourceLabel)
    );
    metaRow.appendChild(el('span', 'lp-text-ref', item.ref));

    mainCol.appendChild(metaRow);
    mainCol.appendChild(el('span', 'lp-text-btn-title', item.title));
    mainCol.appendChild(el('span', 'lp-text-btn-summary', item.summary));

    btn.appendChild(mainCol);
    btn.appendChild(createChevronSvg());
    btn.addEventListener('click', () => pushScreen({ screen: 'text', textId: item.id }));
    listWrap.appendChild(btn);
  });

  container.appendChild(listWrap);
}

/* =========================================================
   VUE LECTURE D'UN TEXTE INTÉGRAL (CEC OU SAINT THOMAS)
   ========================================================= */
async function renderTextReader(container, idxData, entry, seq) {
  renderLoading(container, L('Ouverture du texte…', 'Opening text…', 'Abriendo el texto…'));
  try {
    const doc = await loadTextDoc(entry.textId);
    if (seq !== lpRenderSeq) return;
    renderBreadcrumbs(entry, idxData, doc.ref);
    container.replaceChildren();

    // Bannière contextuelle si ouvert depuis un guide de prière
    if (entry.fromGuideTitle) {
      const retBar = el('button', 'lp-return-guide-bar');
      retBar.type = 'button';
      retBar.id = 'btn-lp-return-guide-top';
      retBar.appendChild(buildSvg(16, 2.2, [['polyline', { points: '15 18 9 12 15 6' }]], true));
      retBar.appendChild(el('span', '', L(`Revenir au guide : ${entry.fromGuideTitle}`, `Return to guide: ${entry.fromGuideTitle}`, `Volver a la guía: ${entry.fromGuideTitle}`)));
      retBar.addEventListener('click', popScreen);
      container.appendChild(retBar);
    }

    const sheet = el('article', 'prayer-sheet lp-reader-sheet');

    // Métadonnées en tête
    const topMeta = el('div', 'lp-reader-meta-row');
    topMeta.appendChild(
      el('span', `lp-src-badge ${doc.source === 'cec' ? 'lp-src-cec' : 'lp-src-thomas'}`, doc.sourceLabel)
    );
    topMeta.appendChild(el('span', 'lp-reader-ref-pill', doc.ref));
    sheet.appendChild(topMeta);

    sheet.appendChild(el('p', 'lp-reader-work', doc.work));
    if (doc.latinRef) {
      sheet.appendChild(el('p', 'lp-reader-latin-ref', doc.latinRef));
    }

    sheet.appendChild(el('h1', 'prayer-cover-title lp-reader-title', doc.title));

    // Corps du texte (blocs structurés sécurisés)
    const body = el('div', 'prayer-body lp-reader-body');
    const normTitle = (s) => String(s || '')
      .replace(/^(?:I|II|III|IV|V|VI|VII)\.\s*/i, '')
      .replace(/[«»"“”']/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const docNormTitle = normTitle(doc.title);

    (doc.blocks || []).forEach((blk, blkIdx) => {
      if (blkIdx === 0 && blk.type === 'heading' && normTitle(blk.text) === docNormTitle) {
        return;
      }
      if (blk.type === 'heading') {
        const h = el('h2', 'lp-doc-heading');
        h.appendChild(el('span', '', blk.text));
        body.appendChild(h);
      } else if (blk.type === 'section') {
        body.appendChild(el('div', 'lp-scholastic-section', blk.label));
      } else if (blk.type === 'conclusion') {
        const box = el('div', 'lp-conclusion-box');
        box.appendChild(el('span', 'lp-conclusion-label', L('Conclusion', 'Conclusion', 'Conclusión')));
        box.appendChild(el('p', '', blk.text));
        body.appendChild(box);
      } else if (blk.type === 'item') {
        const wrap = el('div', 'lp-scholastic-item');
        wrap.appendChild(el('strong', 'lp-scholastic-item-label', `${blk.label} — `));
        wrap.appendChild(document.createTextNode(blk.text));
        body.appendChild(wrap);
      } else if (blk.num) {
        const p = el('p', 'lp-cec-paragraph');
        p.appendChild(el('span', 'lp-cec-num', `§ ${blk.num}`));
        p.appendChild(document.createTextNode(` ${blk.text}`));
        body.appendChild(p);
      } else {
        body.appendChild(el('p', '', blk.text));
      }
    });
    sheet.appendChild(body);

    // Note de source & traduction en pied d'article
    const foot = el('footer', 'lp-reader-provenance');
    foot.appendChild(el('p', 'lp-provenance-note', doc.translationNote));
    if (doc.sourceUrl) {
      try {
        const parsedUrl = new URL(doc.sourceUrl);
        if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
          const link = el('a', 'lp-provenance-link', L(
            `Consulter la source de référence (${parsedUrl.hostname})`,
            `View reference source (${parsedUrl.hostname})`,
            `Consultar la fuente de referencia (${parsedUrl.hostname})`
          ));
          link.href = parsedUrl.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          foot.appendChild(link);
        }
      } catch {
        // URL de source invalide ignorée
      }
    }
    sheet.appendChild(foot);

    container.appendChild(sheet);

    // Bouton retour fluide en bas de lecture
    const bottomBack = el('button', 'btn-outline-ios lp-bottom-back-btn');
    bottomBack.type = 'button';
    bottomBack.id = 'btn-lp-reader-bottom-back';
    bottomBack.textContent = entry.fromGuideTitle
      ? L(`← Retour au guide : ${entry.fromGuideTitle}`, `← Back to guide: ${entry.fromGuideTitle}`, `← Volver a la guía: ${entry.fromGuideTitle}`)
      : L('← Retour à la liste', '← Back to list', '← Volver a la lista');
    bottomBack.addEventListener('click', popScreen);
    container.appendChild(bottomBack);
  } catch (err) {
    if (seq !== lpRenderSeq) return;
    renderError(container, err);
  }
}

/* =========================================================
   CATALOGUE « MÉTHODES & PLANS DE PRIÈRE »
   ========================================================= */
async function renderGuidesCatalog(container, idxData) {
  container.replaceChildren();

  const head = el('div', 'lp-header-block');
  head.appendChild(el('h1', 'prayer-cover-title', L('Méthodes & Plans de prière', 'Methods & Prayer Plans', 'Métodos y Planes de oración')));
  head.appendChild(
    el(
      'p',
      'lp-intro-subtitle',
      L(
        'Des méthodes éprouvées, fondées sur le Catéchisme et saint Thomas d’Aquin, pour ordonner la vie d’oraison avec fidélité.',
        'Time-tested methods grounded in the Catechism and St. Thomas Aquinas to order your daily life of prayer with fidelity.',
        'Métodos probados, fundados en el Catecismo y Santo Tomás de Aquino, para ordenar la vida de oración con fidelidad.'
      )
    )
  );
  container.appendChild(head);

  const guides = idxData.guides || [];
  const byMethod = [
    ...guides.filter((g) => g.id === 'guide-ardor'),
    ...guides.filter((g) => g.category === 'methode' && g.id !== 'guide-ardor')
  ];
  const byMoment = guides.filter((g) => g.category === 'moment');
  const bySacrament = guides.filter((g) => g.category === 'sacrement');
  const bySituation = guides.filter((g) => g.category === 'situation');
  const byDuration = guides.filter((g) => g.category === 'duree');

  const renderGroup = (heading, subtitle, items, accentClass) => {
    if (!items.length) return;
    const secHead = el('div', 'lp-section-head');
    secHead.appendChild(el('h2', 'section-heading-script lp-section-title', heading));
    secHead.appendChild(el('span', 'lp-section-meta', subtitle));
    container.appendChild(secHead);

    const wrap = el('div', 'lp-guides-grid');
    items.forEach((g) => {
      const btn = el('button', `lp-guide-card-btn ${accentClass}`);
      btn.type = 'button';
      btn.dataset.guideId = g.id;

      const top = el('div', 'lp-guide-card-top');
      top.appendChild(el('span', 'lp-duration-pill', g.durationBadge));
      top.appendChild(el('span', 'lp-ref-count-pill', L(`${g.refCount} sources`, `${g.refCount} sources`, `${g.refCount} fuentes`)));

      btn.appendChild(top);
      btn.appendChild(el('span', 'lp-guide-card-title', g.title));
      btn.appendChild(el('span', 'lp-guide-card-sub', g.subtitle));

      const foot = el('div', 'lp-guide-card-foot');
      foot.appendChild(el('span', 'lp-guide-open-hint', L('Ouvrir le guide', 'Open guide', 'Abrir la guía')));
      foot.appendChild(createChevronSvg());
      btn.appendChild(foot);

      btn.addEventListener('click', () => pushScreen({ screen: 'guide', guideId: g.id }));
      wrap.appendChild(btn);
    });
    container.appendChild(wrap);
  };

  renderGroup(
    L('Méthode ARDOR & Grandes méthodes', 'ARDOR & Classic Methods', 'Método ARDOR y Grandes métodos'),
    L('Inclut la méthode complète ARDOR et la tradition spirituelle', 'Includes full ARDOR method and spiritual tradition', 'Incluye el método ARDOR y la tradición espiritual'),
    byMethod,
    'lp-guide-method'
  );
  renderGroup(
    L('Moments de la journée', 'Times of the Day', 'Momentos del día'),
    L('Matin, milieu de journée et soir', 'Morning, midday, and evening', 'Mañana, mediodía y noche'),
    byMoment,
    'lp-guide-duration'
  );
  renderGroup(
    L('Sacrements & Liturgie', 'Sacraments & Liturgy', 'Sacramentos y Liturgia'),
    L('Avant et après la Messe, la Communion et la Confession', 'Before & after Mass, Communion, and Confession', 'Antes y después de Misa, Comunión y Confesión'),
    bySacrament,
    'lp-guide-method'
  );
  renderGroup(
    L('Situations de la vie chrétienne', 'Christian Life Situations', 'Situaciones de la vida cristiana'),
    L('Épreuve, maladie, discernement, famille et défunts', 'Trial, sickness, discernment, family, and the departed', 'Prueba, enfermedad, discernimiento, familia y difuntos'),
    bySituation,
    'lp-guide-duration'
  );
  renderGroup(
    L('Plans par durée fixe', 'Fixed-Duration Plans', 'Planes por duración fija'),
    L('10 min, 20 min ou 1 heure', '10 min, 20 min, or 1 hour', '10 min, 20 min o 1 hora'),
    byDuration,
    'lp-guide-duration'
  );
}

/* =========================================================
   VUE DÉTAILLÉE D'UN GUIDE DE PRIÈRE + SOURCES CLIQUABLES
   ========================================================= */
async function renderGuideDetail(container, idxData, entry, seq) {
  renderLoading(container, L('Ouverture du guide de prière…', 'Opening prayer guide…', 'Abriendo la guía de oración…'));
  try {
    const guides = await loadGuides();
    if (seq !== lpRenderSeq) return;
    const guide = guides.find((g) => g.id === entry.guideId);
    if (!guide) {
      renderError(container, new Error(L('Guide introuvable.', 'Guide not found.', 'Guía no encontrada.')));
      return;
    }

    container.replaceChildren();

    const sheet = el('article', 'prayer-sheet lp-guide-sheet');
    const isVariableTiming = guide.variableTiming !== false;
    let selectedMinutes = Number(entry.durationMinutes) || Number(guide.defaultMinutes) || DEFAULT_GUIDE_MINUTES;
    if (!SELECTABLE_DURATIONS.includes(selectedMinutes)) selectedMinutes = DEFAULT_GUIDE_MINUTES;

    // En-tête du guide avec sélecteur de durée adaptative en haut à droite (défaut 15 min)
    const pillsRow = el('div', 'lp-reader-meta-row lp-guide-meta-header');
    const leftPills = el('div', 'lp-guide-meta-left');
    const durationBadgeEl = el('span', 'lp-duration-pill', isVariableTiming ? formatDurationLabel(selectedMinutes) : guide.durationBadge);
    leftPills.appendChild(durationBadgeEl);
    leftPills.appendChild(el('span', 'lp-reader-ref-pill', guide.categoryLabel));
    pillsRow.appendChild(leftPills);

    let durationMenuWrap = null;
    if (isVariableTiming) {
      durationMenuWrap = el('div', 'lp-duration-picker-wrap');
      const durBtn = document.createElement('button');
      durBtn.id = 'btn-guide-duration';
      durBtn.type = 'button';
      durBtn.className = 'lp-duration-trigger-btn';
      durBtn.setAttribute('aria-expanded', 'false');
      durBtn.setAttribute('aria-haspopup', 'menu');
      durBtn.textContent = `${formatDurationLabel(selectedMinutes)} ▾`;

      const popover = el('div', 'lp-duration-popover hidden');
      popover.id = 'guide-duration-popover';
      popover.setAttribute('role', 'menu');

      const syncPopover = () => {
        durBtn.textContent = `${formatDurationLabel(selectedMinutes)} ▾`;
        durationBadgeEl.textContent = formatDurationLabel(selectedMinutes);
        popover.querySelectorAll('.lp-dur-opt-btn').forEach((b) => {
          const act = Number(/** @type {HTMLElement} */ (b).dataset.durMin) === selectedMinutes;
          b.classList.toggle('active', act);
          b.setAttribute('aria-checked', String(act));
        });
      };

      SELECTABLE_DURATIONS.forEach((m) => {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = `lp-dur-opt-btn${m === selectedMinutes ? ' active' : ''}`;
        opt.dataset.durMin = String(m);
        opt.setAttribute('role', 'menuitemradio');
        opt.setAttribute('aria-checked', String(m === selectedMinutes));
        opt.textContent = formatDurationLabel(m);
        opt.addEventListener('click', () => {
          selectedMinutes = m;
          entry.durationMinutes = m;
          popover.classList.add('hidden');
          durBtn.setAttribute('aria-expanded', 'false');
          syncPopover();
          renderAdaptiveSteps();
        });
        popover.appendChild(opt);
      });

      durBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const willOpen = popover.classList.contains('hidden');
        popover.classList.toggle('hidden', !willOpen);
        durBtn.setAttribute('aria-expanded', String(willOpen));
      });

      durationMenuWrap.append(durBtn, popover);
      pillsRow.appendChild(durationMenuWrap);
    }
    sheet.appendChild(pillsRow);

    sheet.appendChild(el('h1', 'prayer-cover-title lp-reader-title', guide.title));
    sheet.appendChild(el('p', 'lp-guide-lead', guide.subtitle));

    // Sommaire rétractable des étapes du guide (fermé par défaut · 3.3)
    if (Array.isArray(guide.steps) && guide.steps.length >= 2) {
      const toc = createCollapsibleToc({
        label: L('Sommaire du guide', 'Guide outline', 'Índice de la guía'),
        items: guide.steps.map((st, idx) => ({ idx, label: `${idx + 1}. ${st.title}` })),
        onSelect: (item) => {
          sheet.querySelector(`[data-lp-step="${item.idx}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      sheet.appendChild(toc.wrap);
    }

    // Compagnon de méditation (Lectures du jour, Imitation, CEC, Bible, Prières & Heures) sans quitter le guide
    const hostNav = {
      openResource: (res) => {
        if (typeof hostCallbacks.openExternalResource === 'function') {
          hostCallbacks.openExternalResource(res);
        }
      }
    };
    const companionSlot = el('div', 'lp-inline-missal-slot');
    sheet.appendChild(companionSlot);
    const stepSlots = [];

    // But et esprit
    const purposeSec = el('section', 'lp-guide-section');
    purposeSec.appendChild(el('h2', 'lp-guide-h2', L('Esprit et finalité', 'Spirit and Purpose', 'Espíritu y finalidad')));
    const purposeBody = el('div', 'prayer-body');
    purposeBody.appendChild(el('p', '', guide.purpose));
    purposeSec.appendChild(purposeBody);
    sheet.appendChild(purposeSec);

    // Dispositions de départ
    const dispSec = el('section', 'lp-guide-section lp-dispositions-box');
    dispSec.appendChild(el('h2', 'lp-guide-h2', L('Dispositions de départ', 'Initial Dispositions', 'Disposiciones iniciales')));
    const ul = el('ul', 'lp-dispositions-list');
    (guide.dispositions || []).forEach((d) => {
      ul.appendChild(el('li', '', d));
    });
    dispSec.appendChild(ul);
    sheet.appendChild(dispSec);

function parseStepMinutes(timeCue) {
  const s = String(timeCue || '').toLowerCase();
  const mMin = s.match(/(\d+)\s*(?:min|mn|m\b)/);
  if (mMin) return Math.max(1, Math.min(120, Number(mMin[1])));
  const mHr = s.match(/(\d+)\s*h/);
  if (mHr) return Math.max(5, Math.min(120, Number(mHr[1]) * 60));
  return 0;
}

    // Progression par étapes (adaptée dynamiquement au timing choisi sur base ARDOR)
    const stepsSec = el('section', 'lp-guide-section');
    stepsSec.appendChild(el('h2', 'lp-guide-h2', L('Progression proposée (repères indicatifs)', 'Suggested Progression (Flexible Guide)', 'Progresión propuesta (referencias indicativas)')));
    const bandNoteEl = el('p', 'lp-duration-band-note hidden');
    stepsSec.appendChild(bandNoteEl);
    const stepsWrap = el('div', 'lp-steps-list');
    stepsSec.appendChild(stepsWrap);
    sheet.appendChild(stepsSec);

    function renderAdaptiveSteps() {
      stepSlots.length = 0;
      stepsWrap.replaceChildren();
      const timed = isVariableTiming ? buildTimedGuidePlan(guide, selectedMinutes, getLanguage()) : null;
      const stepsToRender = timed ? timed.steps : (guide.steps || []);
      if (timed) {
        bandNoteEl.textContent = timed.summaryNote;
        bandNoteEl.classList.remove('hidden');
      } else {
        bandNoteEl.classList.add('hidden');
      }
      stepsToRender.forEach((st, idx) => {
        const card = el('div', 'lp-step-card');
        card.dataset.lpStep = String(idx);
        const head = el('div', 'lp-step-head');
        const numBadge = el('span', 'lp-step-num', String(idx + 1));
        const titleBox = el('div', 'lp-step-title-wrap');
        titleBox.appendChild(el('h3', 'lp-step-title', st.title));
        head.appendChild(numBadge);
        head.appendChild(titleBox);
        if (st.timeCue) {
          const mins = st.minutes || parseStepMinutes(st.timeCue);
          if (mins > 0 && typeof hostCallbacks.openTimer === 'function') {
            const tBtn = el('button', 'lp-step-time lp-step-timer-btn', `⏱ ${st.timeCue}`);
            tBtn.type = 'button';
            tBtn.title = L(`Lancer le minuteur pour ${mins} min`, `Start ${mins}-minute timer`, `Iniciar temporizador de ${mins} min`);
            tBtn.addEventListener('click', () => hostCallbacks.openTimer(mins));
            head.appendChild(tBtn);
          } else {
            head.appendChild(el('span', 'lp-step-time', st.timeCue));
          }
        }
        card.appendChild(head);

        const gBody = el('div', 'prayer-body lp-step-body');
        gBody.appendChild(el('p', '', st.guidance));
        if (st.bandNote) {
          gBody.appendChild(el('p', 'lp-step-band-extra', st.bandNote));
        }
        card.appendChild(gBody);

        if (st.tip) {
          const tip = el('p', 'lp-step-tip', L(`Remarque pratique : ${st.tip}`, `Practical note: ${st.tip}`, `Nota práctica: ${st.tip}`));
          card.appendChild(tip);
        }

        const stepSlot = el('div', 'lp-step-supports-slot');
        card.appendChild(stepSlot);
        stepSlots.push({ idx, slot: stepSlot });

        stepsWrap.appendChild(card);
      });
    }
    renderAdaptiveSteps();

    // Montage paresseux du Compagnon de méditation (en-tête + accès directs à chaque étape)
    loadMeditationCompanionMod()
      .then((cMod) => {
        if (companionSlot.isConnected && typeof cMod.createGuideCompanionDock === 'function') {
          companionSlot.replaceChildren(cMod.createGuideCompanionDock(guide.id, hostNav));
        }
        if (typeof cMod.createStepMeditationBar === 'function') {
          for (const { idx, slot } of stepSlots) {
            if (!slot.isConnected) continue;
            const bar = cMod.createStepMeditationBar(guide.id, idx, hostNav);
            if (bar) slot.replaceChildren(bar);
          }
        }
      })
      .catch(() => {
        loadMissalMod()
          .then((mod) => {
            if (companionSlot.isConnected && typeof mod.createInlineMissalPanel === 'function') {
              companionSlot.replaceChildren(mod.createInlineMissalPanel());
            }
          })
          .catch(() => {});
      });

    // Distractions & sécheresse
    const distSec = el('section', 'lp-guide-section lp-distractions-box');
    distSec.appendChild(el('h2', 'lp-guide-h2', L('En cas de distractions ou de sécheresse', 'In Case of Distractions or Dryness', 'En caso de distracciones o sequedad')));
    const distBody = el('div', 'prayer-body');
    distBody.appendChild(el('p', '', guide.distractionsAdvice));
    distSec.appendChild(distBody);
    sheet.appendChild(distSec);

    // Transition vers la fin
    const closeSec = el('section', 'lp-guide-section');
    closeSec.appendChild(el('h2', 'lp-guide-h2', L('Clôture et passage à la vie quotidienne', 'Closing and Transition to Daily Life', 'Conclusión y paso a la vida cotidiana')));
    const closeBody = el('div', 'prayer-body');
    closeBody.appendChild(el('p', '', guide.closing));
    closeSec.appendChild(closeBody);
    sheet.appendChild(closeSec);

    // Résolution & lumière reçue -> enregistrement direct dans le Carnet
    if (typeof hostCallbacks.onSaveToCarnet === 'function') {
      const resSec = el('section', 'lp-guide-section lp-resolution-card');
      resSec.appendChild(el('h2', 'lp-guide-h2', L('Noter ma résolution / lumière reçue', 'Note my resolution / grace received', 'Anotar mi propósito / luz recibida')));
      const resArea = el('textarea', 'ios-input lp-resolution-input');
      resArea.rows = 3;
      resArea.placeholder = L(
        'Une parole qui m’a touché, une résolution concrète pour aujourd’hui…',
        'A word that touched my heart, a concrete resolution for today…',
        'Una palabra que me tocó el corazón, un propósito concreto para hoy…'
      );
      resArea.setAttribute('aria-label', L('Ma résolution d’oraison', 'My prayer resolution', 'Mi propósito de oración'));
      const resSaveBtn = el('button', 'btn-secondary-ios', L('+ Enregistrer dans mon Carnet', '+ Save to my Notebook', '+ Guardar en mi Cuaderno'));
      resSaveBtn.type = 'button';
      resSaveBtn.addEventListener('click', async () => {
        const txt = resArea.value.trim();
        if (!txt) {
          hostCallbacks.showToast?.(L('Écrivez quelques mots avant d’enregistrer.', 'Write a few words before saving.', 'Escribe unas palabras antes de guardar.'));
          return;
        }
        resSaveBtn.disabled = true;
        try {
          const todayLabel = new Date().toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'long', year: 'numeric' });
          await hostCallbacks.onSaveToCarnet({
            title: `${L('Oraison', 'Prayer Note', 'Oración')} — ${guide.title} (${todayLabel})`,
            content: `${txt}\n\n— ${guide.title} (${todayLabel})`,
            folder: L('Oraison', 'Mental Prayer', 'Oración')
          });
          resArea.value = '';
        } finally {
          resSaveBtn.disabled = false;
        }
      });
      resSec.append(resArea, resSaveBtn);
      sheet.appendChild(resSec);
    }

    // OBLIGATOIRE : Sources et références cliquables vers les textes du site
    const refsSec = el('section', 'lp-guide-section lp-references-section');
    refsSec.id = 'lp-guide-references';
    refsSec.appendChild(el('h2', 'lp-guide-h2', L('Sources et références', 'Sources and References', 'Fuentes y referencias')));
    refsSec.appendChild(
      el(
        'p',
        'lp-references-intro',
        L(
          'Touchez une référence pour lire directement le texte intégral correspondant sur le site, puis revenir ici en un geste.',
          'Tap any reference to read the complete source text directly in the app, then return here in one tap.',
          'Toca cualquier referencia para leer directamente el texto completo correspondiente en la aplicación y volver aquí en un toque.'
        )
      )
    );

    const refsList = el('div', 'lp-references-list');
    (guide.references || []).forEach((ref) => {
      const targetMeta = idxData.texts.find((t) => t.id === ref.id);
      const isCec = targetMeta ? targetMeta.source === 'cec' : ref.id.startsWith('cec-');

      const refBtn = el('button', 'lp-reference-btn');
      refBtn.type = 'button';
      refBtn.dataset.refTextId = ref.id;

      const left = el('div', 'lp-reference-left');
      left.appendChild(el('span', `lp-src-badge ${isCec ? 'lp-src-cec' : 'lp-src-thomas'}`, isCec ? L('CEC', 'CCC', 'CIC') : L('Saint Thomas', 'St. Thomas', 'Santo Tomás')));
      left.appendChild(el('span', 'lp-reference-label', ref.label));
      if (ref.detail) {
        left.appendChild(el('span', 'lp-reference-detail', ref.detail));
      }

      refBtn.appendChild(left);
      refBtn.appendChild(createChevronSvg());
      refBtn.addEventListener('click', () => {
        pushScreen({
          screen: 'text',
          textId: ref.id,
          fromGuideId: guide.id,
          fromGuideTitle: guide.title
        });
      });
      refsList.appendChild(refBtn);
    });
    refsSec.appendChild(refsList);
    sheet.appendChild(refsSec);

    container.appendChild(sheet);
  } catch (err) {
    if (seq !== lpRenderSeq) return;
    renderError(container, err);
  }
}

/* =========================================================
   DISPATCHER & POINT D'ENTRÉE PUBLIC
   ========================================================= */
const LAST_READING_KEY = 'mpq_last_reading_v1';

function saveLastReading(item) {
  try {
    if (item && item.type && item.id && item.title) {
      localStorage.setItem(LAST_READING_KEY, JSON.stringify({ ...item, ts: Date.now() }));
    }
  } catch {
    // Ignoré
  }
}

async function renderCurrentScreen({ restoreScroll = false } = {}) {
  const container = $('lp-content');
  const entry = currentEntry();
  const seq = ++lpRenderSeq;

  try {
    const idxData = await loadIndex();
    if (seq !== lpRenderSeq) return;
    updateNavChrome(entry, idxData);
    renderBreadcrumbs(entry, idxData);

    if (entry.screen === 'guide') {
      let autoWake = true;
      try { autoWake = localStorage.getItem('mpq_auto_wake_lock') !== '0'; } catch { /* ignoré */ }
      if (autoWake) hostCallbacks.enableWakeLock?.();
    }

    if (entry.screen === 'home') {
      renderLevel1(container, idxData);
    } else if (entry.screen === 'theme') {
      renderLevel2Theme(container, idxData, entry);
    } else if (entry.screen === 'text') {
      const meta = idxData?.texts?.find((x) => x.id === entry.textId);
      if (meta) saveLastReading({ type: 'text', id: meta.id, title: meta.ref || meta.title, subtitle: meta.title });
      await renderTextReader(container, idxData, entry, seq);
    } else if (entry.screen === 'guides') {
      await renderGuidesCatalog(container, idxData);
    } else if (entry.screen === 'guide') {
      const g = idxData?.guides?.find((x) => x.id === entry.guideId);
      if (g) saveLastReading({ type: 'guide', id: g.id, title: g.title, subtitle: g.durationBadge || 'Guide' });
      await renderGuideDetail(container, idxData, entry, seq);
    }
    if (seq !== lpRenderSeq) return;

    if (restoreScroll && typeof entry.scrollY === 'number') {
      requestAnimationFrame(() => window.scrollTo({ top: entry.scrollY, behavior: 'instant' }));
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } catch (err) {
    if (seq !== lpRenderSeq) return;
    updateNavChrome(entry, null);
    renderError(container, err);
  }
}

function bindEventsOnce() {
  if (initialized) return;
  initialized = true;

  $('btn-lp-back')?.addEventListener('click', popScreen);
  $('btn-lp-guides-shortcut')?.addEventListener('click', () => {
    const cur = currentEntry();
    if (cur.screen !== 'guides') {
      pushScreen({ screen: 'guides' });
    }
  });
  $('btn-lp-font-smaller')?.addEventListener('click', () => hostCallbacks.adjustFontSize?.(-1));
  $('btn-lp-font-larger')?.addEventListener('click', () => hostCallbacks.adjustFontSize?.(1));
  document.addEventListener('click', (ev) => {
    const popover = $('guide-duration-popover');
    if (!popover || popover.classList.contains('hidden')) return;
    const target = /** @type {Node | null} */ (ev.target);
    if (popover.contains(target) || $('btn-guide-duration')?.contains(target)) return;
    popover.classList.add('hidden');
    $('btn-guide-duration')?.setAttribute('aria-expanded', 'false');
  });
  window.addEventListener('mpq:lang-changed', () => {
    const viewEl = $('view-la-priere');
    if (viewEl && !viewEl.classList.contains('hidden')) {
      renderCurrentScreen({ restoreScroll: true });
    }
  });
}

export async function openLaPriere(callbacks = {}) {
  const { initialTextId, initialGuideId, directReturn, ...rest } = callbacks;
  const isDirect = Boolean(directReturn && (initialTextId || initialGuideId));
  hostCallbacks = { ...hostCallbacks, ...rest, directReturn: isDirect };
  bindEventsOnce();
  if (initialTextId) {
    navStack = isDirect
      ? [{ screen: 'text', textId: initialTextId }]
      : [{ screen: 'home' }, { screen: 'text', textId: initialTextId }];
  } else if (initialGuideId) {
    navStack = isDirect
      ? [{ screen: 'guide', guideId: initialGuideId }]
      : [{ screen: 'home' }, { screen: 'guides' }, { screen: 'guide', guideId: initialGuideId }];
  } else {
    navStack = [{ screen: 'home' }];
  }
  await renderCurrentScreen();
}
