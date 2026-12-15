/* =========================================================
   COMPAGNON DE MÉDITATION INTÉGRÉ AUX PRIÈRES GUIDÉES
   - Accès direct au moment des méditations sans quitter le guide :
     • Lectures & Prières du jour (Missel 1962 / Temps ordinaire)
     • L’Imitation de Jésus-Christ (114 chapitres + tirage méditatif)
     • Catéchisme de l’Église Catholique (CEC §§ 1–2865 + saut §)
     • Sainte Bible (Crampon 1923 + Vulgate, Fr / Bilingue / Latin)
     • Recueil de prières (235 prières authentiques)
     • Bréviaire (Heure actuelle), Mes intentions, Somme & Chapelet
   - 100 % DOM pur (zéro innerHTML) · 100 % hors connexion
   ========================================================= */

import { getLiturgicalRite } from '../liturgy.js';
import { getCurrentCanonicalHourInfo } from '../modules.js';

const BIBLE_INDEX_URL = './data/bible/index.json';
const CEC_INDEX_URL = './data/cec/index.json';
const IMIT_INDEX_URL = './data/imitation/index.json';

let bibleIndexCache = null;
const bibleBookCache = new Map();
let cecIndexCache = null;
const cecSectionCache = new Map();
let imitIndexCache = null;
const imitBookCache = new Map();
let missalModPromise = null;
let classicsModPromise = null;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function norm(s) {
  return String(s || '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const drawerSeqMap = new WeakMap();
function nextDrawerSeq(bodyEl) {
  const next = (drawerSeqMap.get(bodyEl) || 0) + 1;
  drawerSeqMap.set(bodyEl, next);
  return next;
}
function isDrawerCurrent(bodyEl, seq) {
  return bodyEl?.isConnected && drawerSeqMap.get(bodyEl) === seq;
}

function createSvgIcon(paths, size = 14) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of paths) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    svg.appendChild(node);
  }
  return svg;
}

const ICONS = {
  missal: [
    ['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }],
    ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }],
    ['path', { d: 'M12 6v7' }],
    ['path', { d: 'M9.5 8.5h5' }]
  ],
  imitation: [
    ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
    ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }]
  ],
  cec: [
    ['path', { d: 'M12 2L3 7l9 5 9-5-9-5z' }],
    ['path', { d: 'M3 12l9 5 9-5' }],
    ['path', { d: 'M3 17l9 5 9-5' }]
  ],
  bible: [
    ['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }],
    ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }]
  ],
  prayer: [
    ['path', { d: 'M12 3v18' }],
    ['path', { d: 'M7 8h10' }]
  ],
  breviary: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['polyline', { points: '12 7 12 12 15.5 14' }]
  ],
  intentions: [
    ['path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]
  ],
  summa: [
    ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '2' }],
    ['line', { x1: '8', y1: '8', x2: '16', y2: '8' }],
    ['line', { x1: '8', y1: '12', x2: '16', y2: '12' }],
    ['line', { x1: '8', y1: '16', x2: '13', y2: '16' }]
  ],
  rosary: [
    ['circle', { cx: '12', cy: '9', r: '6' }],
    ['line', { x1: '12', y1: '15', x2: '12', y2: '22' }],
    ['line', { x1: '9.5', y1: '18.5', x2: '14.5', y2: '18.5' }]
  ]
};

function loadMissalMod() {
  if (!missalModPromise) missalModPromise = import('../missal.js');
  return missalModPromise;
}

function loadClassicsMod() {
  if (!classicsModPromise) classicsModPromise = import('../classic-prayers.js');
  return classicsModPromise;
}

async function loadImitIndex() {
  if (!imitIndexCache) {
    const r = await fetch(IMIT_INDEX_URL);
    if (!r.ok) throw new Error('Index de L’Imitation indisponible hors connexion.');
    imitIndexCache = await r.json();
  }
  return imitIndexCache;
}

async function loadImitBook(bookNum) {
  const n = Math.max(1, Math.min(4, Number(bookNum) || 1));
  if (imitBookCache.has(n)) return imitBookCache.get(n);
  const r = await fetch(`./data/imitation/book-${n}.json`);
  if (!r.ok) throw new Error('Livre de L’Imitation indisponible hors connexion.');
  const d = await r.json();
  imitBookCache.set(n, d);
  return d;
}

async function loadCecIndex() {
  if (!cecIndexCache) {
    const r = await fetch(CEC_INDEX_URL);
    if (!r.ok) throw new Error('Index du Catéchisme indisponible hors connexion.');
    cecIndexCache = await r.json();
  }
  return cecIndexCache;
}

async function loadCecSection(secId) {
  if (cecSectionCache.has(secId)) return cecSectionCache.get(secId);
  const r = await fetch(`./data/cec/sections/${encodeURIComponent(secId)}.json`);
  if (!r.ok) throw new Error('Section du Catéchisme indisponible hors connexion.');
  const d = await r.json();
  cecSectionCache.set(secId, d);
  return d;
}

async function loadBibleIndex() {
  if (!bibleIndexCache) {
    const r = await fetch(BIBLE_INDEX_URL);
    if (!r.ok) throw new Error('Index biblique indisponible hors connexion.');
    bibleIndexCache = await r.json();
  }
  return bibleIndexCache;
}

async function loadBibleBook(bookId) {
  if (bibleBookCache.has(bookId)) return bibleBookCache.get(bookId);
  const r = await fetch(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
  if (!r.ok) throw new Error('Livre biblique indisponible hors connexion.');
  const d = await r.json();
  bibleBookCache.set(bookId, d);
  return d;
}

function parseBibleQuickRef(raw, books) {
  const cleaned = norm(raw).replace(/[,.:;]+/g, ' ').replace(/\s+/g, ' ');
  const m = cleaned.match(/^([1-3]?\s*[a-z]+)\s+(\d+)(?:\s+(\d+)(?:\s*-\s*(\d+))?)?$/);
  if (!m || !books?.length) return null;
  const key = m[1].replace(/\s+/g, '');
  const chap = Math.max(1, Number(m[2]) || 1);
  const vStart = m[3] ? Number(m[3]) : 0;
  const vEnd = m[4] ? Number(m[4]) : vStart;
  const found = books.find((b) => {
    const aliases = (b.aliases || []).map((a) => norm(a).replace(/\s+/g, ''));
    return (
      norm(b.id) === key ||
      norm(b.short).replace(/\s+/g, '') === key ||
      norm(b.name).replace(/\s+/g, '').startsWith(key) ||
      aliases.includes(key)
    );
  });
  if (!found) return null;
  return {
    bookId: found.id,
    chapter: Math.min(found.chaptersCount || chap, chap),
    vStart,
    vEnd
  };
}

function findCecSection(paraNum, sections) {
  const n = Math.max(1, Math.min(2865, Number(paraNum) || 2558));
  const exact = sections.find((s) => n >= s.from && n <= s.to);
  if (exact) return exact;
  return sections.reduce((best, s) => {
    const dCur = Math.min(Math.abs(n - s.from), Math.abs(n - s.to));
    const dBest = Math.min(Math.abs(n - best.from), Math.abs(n - best.to));
    return dCur < dBest ? s : best;
  }, sections[0]);
}

/* =========================================================
   CORRESPONDANCES SPIRITUELLES PAR GUIDE ET PAR ÉTAPE
   (Textes authentiques : Missel, Imitation, CEC, Bible, Recueil)
   ========================================================= */
const GUIDE_DEFAULTS = {
  'guide-10-min': {
    imitation: { book: 1, chapter: 1 },
    cec: { para: 2558 },
    bible: { bookId: 'PSA', chapter: 23, label: 'Ps 23 (22)' },
    prayerKey: 'offrande-matin-tradition'
  },
  'guide-20-min': {
    imitation: { book: 2, chapter: 1 },
    cec: { para: 2705 },
    bible: { bookId: 'JHN', chapter: 15, label: 'Jn 15' },
    prayerKey: 'veni-creator'
  },
  'guide-1-heure': {
    imitation: { book: 1, chapter: 20 },
    cec: { para: 2709 },
    bible: { bookId: 'PSA', chapter: 103, label: 'Ps 103 (102)' },
    prayerKey: 'adoro-te-devote'
  },
  'guide-lectio-divina': {
    imitation: { book: 1, chapter: 5 },
    cec: { para: 2653 },
    bible: { bookId: 'LUK', chapter: 10, label: 'Lc 10' },
    prayerKey: 'veni-creator'
  },
  'guide-adoration': {
    imitation: { book: 4, chapter: 1 },
    cec: { para: 1373 },
    bible: { bookId: 'JHN', chapter: 6, label: 'Jn 6' },
    prayerKey: 'adoro-te-devote'
  },
  'guide-oraison': {
    imitation: { book: 2, chapter: 1 },
    cec: { para: 2709 },
    bible: { bookId: 'JHN', chapter: 14, label: 'Jn 14' },
    prayerKey: 'cure-ars-amour'
  },
  'guide-priere-vocale': {
    imitation: { book: 3, chapter: 21 },
    cec: { para: 2759 },
    bible: { bookId: 'MAT', chapter: 6, label: 'Mt 6' },
    prayerKey: 'actes-theologaux'
  },
  'guide-examen': {
    imitation: { book: 3, chapter: 22 },
    cec: { para: 2838 },
    bible: { bookId: 'PSA', chapter: 51, label: 'Ps 51 (50)' },
    prayerKey: 'priere-du-soir-tradition'
  },
  'guide-demande-intercession': {
    imitation: { book: 3, chapter: 30 },
    cec: { para: 2629 },
    bible: { bookId: 'LUK', chapter: 11, label: 'Lc 11' },
    prayerKey: 'sub-tuum'
  },
  'guide-louange-grace': {
    imitation: { book: 2, chapter: 10 },
    cec: { para: 2639 },
    bible: { bookId: 'PSA', chapter: 103, label: 'Ps 103 (102)' },
    prayerKey: 'ignace-suscipe'
  }
};

const STEP_SUPPORTS = {
  'guide-10-min': [
    [
      { type: 'prayer', label: 'Offrande du matin', key: 'offrande-matin-tradition' },
      { type: 'imitation', label: 'Imitation (L. III, 4)', book: 3, chapter: 4 }
    ],
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. I, 1)', book: 1, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 2558)', para: 2558 },
      { type: 'bible', label: 'Ps 23 (22)', bookId: 'PSA', chapter: 23 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. III, 1)', book: 3, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 2709)', para: 2709 },
      { type: 'intentions', label: 'Mes intentions' }
    ],
    [
      { type: 'prayer', label: 'Suscipe (S. Ignace)', key: 'ignace-suscipe' },
      { type: 'breviary', label: 'Prières du jour (Bréviaire)' }
    ]
  ],
  'guide-20-min': [
    [
      { type: 'prayer', label: 'Veni Creator', key: 'veni-creator' },
      { type: 'imitation', label: 'Imitation (L. III, 2)', book: 3, chapter: 2 }
    ],
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. II, 1)', book: 2, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 2705)', para: 2705 },
      { type: 'bible', label: 'Bible (Jn 15)', bookId: 'JHN', chapter: 15 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. II, 8)', book: 2, chapter: 8 },
      { type: 'cec', label: 'CEC (§ 2709)', para: 2709 }
    ],
    [
      { type: 'intentions', label: 'Mes intentions' },
      { type: 'prayer', label: 'Salve Regina', key: 'salve-regina' },
      { type: 'breviary', label: 'Bréviaire' }
    ]
  ],
  'guide-1-heure': [
    [
      { type: 'bible', label: 'Ps 103 (102)', bookId: 'PSA', chapter: 103 },
      { type: 'cec', label: 'CEC (§ 2628)', para: 2628 },
      { type: 'breviary', label: 'Bréviaire' }
    ],
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. I, 20)', book: 1, chapter: 20 },
      { type: 'cec', label: 'CEC (§ 2705)', para: 2705 },
      { type: 'bible', label: 'Bible (Jn 15)', bookId: 'JHN', chapter: 15 },
      { type: 'summa', label: 'Somme (II-II q. 82)', ref: 'II-II q. 82' }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. III, 1)', book: 3, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 2709)', para: 2709 },
      { type: 'rosary', label: 'Chapelet' }
    ],
    [
      { type: 'intentions', label: 'Mes intentions' },
      { type: 'cec', label: 'CEC (§ 2634)', para: 2634 }
    ],
    [
      { type: 'prayer', label: 'Souvenez-vous', key: 'memorare' },
      { type: 'prayer', label: 'Salve Regina', key: 'salve-regina' },
      { type: 'breviary', label: 'Bréviaire' }
    ]
  ],
  'guide-lectio-divina': [
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'bible', label: 'Bible (Lc 10)', bookId: 'LUK', chapter: 10 },
      { type: 'imitation', label: 'Imitation (L. I, 5)', book: 1, chapter: 5 }
    ],
    [
      { type: 'cec', label: 'CEC (§ 2653)', para: 2653 },
      { type: 'imitation', label: 'Imitation (L. III, 3)', book: 3, chapter: 3 },
      { type: 'missal', label: 'Lectures du jour' }
    ],
    [
      { type: 'cec', label: 'CEC (§ 2700)', para: 2700 },
      { type: 'bible', label: 'Ps 119 (118)', bookId: 'PSA', chapter: 119 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. III, 2)', book: 3, chapter: 2 },
      { type: 'cec', label: 'CEC (§ 2715)', para: 2715 }
    ]
  ],
  'guide-adoration': [
    [
      { type: 'imitation', label: 'Imitation (L. IV, 1)', book: 4, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 1373)', para: 1373 },
      { type: 'cec', label: 'CEC (§ 2628)', para: 2628 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. IV, 2)', book: 4, chapter: 2 },
      { type: 'cec', label: 'CEC (§ 2715)', para: 2715 }
    ],
    [
      { type: 'prayer', label: 'Adoro te devote', key: 'adoro-te-devote' },
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. IV, 11)', book: 4, chapter: 11 },
      { type: 'cec', label: 'CEC (§ 1380)', para: 1380 },
      { type: 'rosary', label: 'Chapelet' }
    ],
    [
      { type: 'prayer', label: 'Anima Christi', key: 'anima-christi' },
      { type: 'imitation', label: 'Imitation (L. IV, 17)', book: 4, chapter: 17 }
    ]
  ],
  'guide-oraison': [
    [
      { type: 'imitation', label: 'Imitation (L. II, 1)', book: 2, chapter: 1 },
      { type: 'cec', label: 'CEC (§ 2563)', para: 2563 }
    ],
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. II, 7)', book: 2, chapter: 7 },
      { type: 'cec', label: 'CEC (§ 2709)', para: 2709 },
      { type: 'bible', label: 'Bible (Jn 14)', bookId: 'JHN', chapter: 14 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. III, 2)', book: 3, chapter: 2 },
      { type: 'cec', label: 'CEC (§ 2715)', para: 2715 },
      { type: 'summa', label: 'Somme (II-II q. 82)', ref: 'II-II q. 82' }
    ],
    [
      { type: 'prayer', label: 'Acte d’amour (Curé d’Ars)', key: 'cure-ars-amour' },
      { type: 'intentions', label: 'Mes intentions' }
    ]
  ],
  'guide-priere-vocale': [
    [
      { type: 'cec', label: 'CEC (§ 2777)', para: 2777 },
      { type: 'imitation', label: 'Imitation (L. III, 21)', book: 3, chapter: 21 }
    ],
    [
      { type: 'cec', label: 'CEC (§ 2807)', para: 2807 },
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'imitation', label: 'Imitation (L. III, 15)', book: 3, chapter: 15 }
    ],
    [
      { type: 'cec', label: 'CEC (§ 2828)', para: 2828 },
      { type: 'bible', label: 'Bible (Mt 6)', bookId: 'MAT', chapter: 6 },
      { type: 'imitation', label: 'Imitation (L. III, 50)', book: 3, chapter: 50 }
    ],
    [
      { type: 'prayer', label: 'Actes théologaux', key: 'actes-theologaux' },
      { type: 'breviary', label: 'Prières du jour (Bréviaire)' }
    ]
  ],
  'guide-examen': [
    [
      { type: 'imitation', label: 'Imitation (L. III, 22)', book: 3, chapter: 22 },
      { type: 'cec', label: 'CEC (§ 2637)', para: 2637 }
    ],
    [
      { type: 'prayer', label: 'Veni Creator', key: 'veni-creator' },
      { type: 'cec', label: 'CEC (§ 2670)', para: 2670 }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. I, 21)', book: 1, chapter: 21 },
      { type: 'cec', label: 'CEC (§ 1776)', para: 1776 },
      { type: 'missal', label: 'Lectures du jour' }
    ],
    [
      { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
      { type: 'prayer', label: 'Miserere (Ps 50)', key: 'psaume-50-miserere' },
      { type: 'cec', label: 'CEC (§ 2838)', para: 2838 }
    ],
    [
      { type: 'prayer', label: 'Prière du soir', key: 'priere-du-soir-tradition' },
      { type: 'prayer', label: 'Nunc dimittis', key: 'nunc-dimittis' },
      { type: 'breviary', label: 'Complies (Bréviaire)', hour: 'complies' }
    ]
  ],
  'guide-demande-intercession': [
    [
      { type: 'imitation', label: 'Imitation (L. III, 30)', book: 3, chapter: 30 },
      { type: 'cec', label: 'CEC (§ 2629)', para: 2629 }
    ],
    [
      { type: 'missal', label: 'Lectures du jour' },
      { type: 'cec', label: 'CEC (§ 2631)', para: 2631 },
      { type: 'imitation', label: 'Imitation (L. III, 59)', book: 3, chapter: 59 }
    ],
    [
      { type: 'intentions', label: 'Mes intentions' },
      { type: 'cec', label: 'CEC (§ 2634)', para: 2634 },
      { type: 'prayer', label: 'Sub tuum praesidium', key: 'sub-tuum' }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. III, 17)', book: 3, chapter: 17 },
      { type: 'bible', label: 'Bible (Lc 22)', bookId: 'LUK', chapter: 22 }
    ]
  ],
  'guide-louange-grace': [
    [
      { type: 'cec', label: 'CEC (§ 2626)', para: 2626 },
      { type: 'missal', label: 'Lectures du jour' }
    ],
    [
      { type: 'imitation', label: 'Imitation (L. II, 10)', book: 2, chapter: 10 },
      { type: 'cec', label: 'CEC (§ 2637)', para: 2637 }
    ],
    [
      { type: 'bible', label: 'Ps 103 (102)', bookId: 'PSA', chapter: 103 },
      { type: 'bible', label: 'Magnificat (Lc 1)', bookId: 'LUK', chapter: 1, vStart: 46, vEnd: 55 },
      { type: 'cec', label: 'CEC (§ 2639)', para: 2639 },
      { type: 'imitation', label: 'Imitation (L. III, 5)', book: 3, chapter: 5 }
    ],
    [
      { type: 'breviary', label: 'Prières du jour (Bréviaire)' },
      { type: 'prayer', label: 'Suscipe (S. Ignace)', key: 'ignace-suscipe' }
    ]
  ]
};

/* =========================================================
   RENDUS INTÉGRÉS (LECTURE SUR PLACE DANS LE GUIDE)
   ========================================================= */

function createDrawerHeader(titleText, subtitleText, onClose) {
  const head = el('div', 'lp-med-drawer-head');
  const left = el('div', 'lp-med-drawer-titles');
  left.appendChild(el('span', 'lp-med-drawer-title', titleText));
  if (subtitleText) left.appendChild(el('span', 'lp-med-drawer-sub', subtitleText));
  const closeBtn = el('button', 'lp-med-close-btn', 'Replier ✕');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', `Replier ${titleText}`);
  closeBtn.addEventListener('click', onClose);
  head.append(left, closeBtn);
  return head;
}

async function renderInlineMissalInto(bodyEl, hostNav, onClose) {
  const seq = nextDrawerSeq(bodyEl);
  bodyEl.replaceChildren(
    createDrawerHeader(
      getLiturgicalRite() === 'ordinary' ? 'Lectures & Prières du jour (Temps ordinaire)' : 'Lectures & Prières du jour (Missel 1962)',
      'Messe du jour · 100 % hors connexion',
      onClose
    ),
    el('p', 'empty-sub inline-missal-loading', 'Chargement des lectures du jour…')
  );
  try {
    const mod = await loadMissalMod();
    if (!isDrawerCurrent(bodyEl, seq)) return;
    const panel = mod.createInlineMissalPanel({
      startOpen: true,
      hideToggle: true,
      onOpenFull: (iso) => hostNav?.openResource?.({ type: 'missal', dateIso: iso })
    });
    bodyEl.replaceChildren(
      createDrawerHeader(
        getLiturgicalRite() === 'ordinary' ? 'Lectures & Prières du jour (Temps ordinaire)' : 'Lectures & Prières du jour (Missel 1962)',
        'Collecte, Lectures, Évangile & Postcommunion',
        onClose
      ),
      panel
    );
  } catch (err) {
    if (!isDrawerCurrent(bodyEl, seq)) return;
    bodyEl.replaceChildren(
      createDrawerHeader('Lectures & Prières du jour', 'Hors ligne', onClose),
      el('p', 'empty-sub', err?.message || 'Lectures indisponibles hors connexion.')
    );
  }
}

async function renderInlineImitationInto(bodyEl, initialBook, initialChapter, hostNav, onClose) {
  let curBook = Math.max(1, Math.min(4, Number(initialBook) || 1));
  let curChapter = Math.max(1, Number(initialChapter) || 1);

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader('L’Imitation de Jésus-Christ', 'Thomas a Kempis · Traduction Lamennais', onClose),
      el('p', 'empty-sub inline-missal-loading', 'Ouverture du chapitre…')
    );
    try {
      const idx = await loadImitIndex();
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const bookData = await loadImitBook(curBook);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const chaps = bookData.chapters || [];
      let cIdx = chaps.findIndex((c) => c.n === curChapter);
      if (cIdx < 0) cIdx = 0;
      const chap = chaps[cIdx];
      if (!chap) throw new Error('Chapitre introuvable.');
      curChapter = chap.n;

      const allFlat = [];
      for (const b of idx.books || []) {
        for (const c of b.chapters || []) allFlat.push({ book: b.book, n: c.n, label: `${b.label} · Ch. ${c.n} — ${c.title}` });
      }
      const flatIdx = allFlat.findIndex((x) => x.book === curBook && x.n === curChapter);

      const frag = document.createDocumentFragment();
      frag.appendChild(
        createDrawerHeader(
          'L’Imitation de Jésus-Christ',
          `${bookData.label || `Livre ${curBook}`} · Chapitre ${chap.n}`,
          onClose
        )
      );

      // Barre de navigation compacte : sélecteur des 114 chapitres + tirage au hasard
      const toolbar = el('div', 'lp-med-toolbar');
      const select = el('select', 'lp-med-select');
      select.setAttribute('aria-label', 'Choisir un chapitre de L’Imitation de Jésus-Christ');
      for (const b of idx.books || []) {
        const og = document.createElement('optgroup');
        og.label = `${b.label} — ${b.subtitle}`;
        for (const c of b.chapters || []) {
          const opt = document.createElement('option');
          opt.value = `${b.book}-${c.n}`;
          opt.textContent = `Ch. ${c.n} — ${c.title}`;
          if (b.book === curBook && c.n === curChapter) opt.selected = true;
          og.appendChild(opt);
        }
        select.appendChild(og);
      }
      select.addEventListener('change', () => {
        const [bStr, cStr] = select.value.split('-');
        curBook = Number(bStr) || 1;
        curChapter = Number(cStr) || 1;
        draw();
      });

      const rndBtn = el('button', 'pill-btn lp-med-mini-btn', 'Au hasard');
      rndBtn.type = 'button';
      rndBtn.title = 'Ouvrir un chapitre au hasard pour la méditation';
      rndBtn.addEventListener('click', () => {
        const pick = allFlat[Math.floor(Math.random() * allFlat.length)];
        if (pick) {
          curBook = pick.book;
          curChapter = pick.n;
          draw();
        }
      });
      toolbar.append(select, rndBtn);
      frag.appendChild(toolbar);

      const scroll = el('div', 'lp-med-scroll-body');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', `Texte : Chapitre ${chap.n} — ${chap.title}`);
      scroll.appendChild(el('h4', 'lp-med-content-title', `Chapitre ${chap.n} — ${chap.title}`));
      for (const para of chap.paragraphs || []) {
        scroll.appendChild(el('p', 'lp-med-para', para));
      }
      if (Array.isArray(chap.reflection) && chap.reflection.length > 0) {
        const refBox = el('div', 'lp-med-reflection-box');
        refBox.appendChild(el('strong', 'lp-med-reflection-title', 'Réflexion'));
        for (const rp of chap.reflection) {
          refBox.appendChild(el('p', 'lp-med-para', rp));
        }
        scroll.appendChild(refBox);
      }
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const navGroup = el('div', 'lp-med-foot-nav');
      if (flatIdx > 0) {
        const prevBtn = el('button', 'pill-btn lp-med-mini-btn', '‹ Préc.');
        prevBtn.type = 'button';
        prevBtn.addEventListener('click', () => {
          curBook = allFlat[flatIdx - 1].book;
          curChapter = allFlat[flatIdx - 1].n;
          draw();
        });
        navGroup.appendChild(prevBtn);
      }
      if (flatIdx >= 0 && flatIdx + 1 < allFlat.length) {
        const nextBtn = el('button', 'pill-btn lp-med-mini-btn', 'Suiv. ›');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          curBook = allFlat[flatIdx + 1].book;
          curChapter = allFlat[flatIdx + 1].n;
          draw();
        });
        navGroup.appendChild(nextBtn);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', 'Ouvrir tout le livre ›');
      fullBtn.type = 'button';
      fullBtn.addEventListener('click', () => {
        hostNav?.openResource?.({ type: 'imitation', book: curBook, chapter: curChapter });
      });
      foot.append(navGroup, fullBtn);
      frag.appendChild(foot);

      bodyEl.replaceChildren(frag);
    } catch (err) {
      if (!isDrawerCurrent(bodyEl, seq)) return;
      bodyEl.replaceChildren(
        createDrawerHeader('L’Imitation de Jésus-Christ', 'Hors ligne', onClose),
        el('p', 'empty-sub', err?.message || 'Chapitre indisponible hors connexion.')
      );
    }
  }

  await draw();
}

async function renderInlineCecInto(bodyEl, initialPara, hostNav, onClose) {
  let targetPara = Math.max(1, Math.min(2865, Number(initialPara) || 2558));
  let curSectionId = '';

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader('Catéchisme de l’Église Catholique (CEC)', `§ ${targetPara} · Texte intégral`, onClose),
      el('p', 'empty-sub inline-missal-loading', 'Ouverture du Catéchisme…')
    );
    try {
      const idx = await loadCecIndex();
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const sections = idx.sections || [];
      let secMeta = curSectionId
        ? sections.find((s) => s.id === curSectionId)
        : findCecSection(targetPara, sections);
      if (!secMeta) secMeta = sections[0];
      curSectionId = secMeta.id;
      const sIdx = sections.findIndex((s) => s.id === secMeta.id);
      const secData = await loadCecSection(secMeta.id);
      if (!isDrawerCurrent(bodyEl, seq)) return;

      const frag = document.createDocumentFragment();
      frag.appendChild(
        createDrawerHeader(
          'Catéchisme de l’Église Catholique',
          `${secMeta.part} · §§ ${secMeta.from}–${secMeta.to}`,
          onClose
        )
      );

      // Champ d'accès direct à n'importe quel numéro § 1–2865
      const form = el('form', 'lp-med-toolbar');
      const inp = el('input', 'lp-med-jump-input');
      inp.type = 'search';
      inp.inputMode = 'numeric';
      inp.placeholder = 'Aller au § (1 à 2865), ex. 1324…';
      inp.setAttribute('aria-label', 'Aller à un paragraphe du Catéchisme');
      inp.value = targetPara ? String(targetPara) : '';
      const goBtn = el('button', 'pill-btn active lp-med-mini-btn', 'Aller');
      goBtn.type = 'submit';
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const m = String(inp.value || '').match(/(\d{1,4})/);
        if (m) {
          const n = Math.max(1, Math.min(2865, Number(m[1])));
          targetPara = n;
          curSectionId = '';
          draw();
        }
      });
      form.append(inp, goBtn);
      frag.appendChild(form);

      // Fenêtre de lecture centrée sur le paragraphe demandé (avec bouton tout afficher si besoin)
      const scroll = el('div', 'lp-med-scroll-body');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', `Catéchisme : ${secMeta.title}`);
      scroll.appendChild(el('h4', 'lp-med-content-title', secMeta.title));

      let highlightEl = null;
      for (const it of secData.items || []) {
        const isHit = targetPara > 0 && it.n === targetPara;
        const p = el('p', `lp-med-para lp-med-cec-para${isHit ? ' is-highlighted' : ''}`);
        p.appendChild(el('span', 'lp-cec-num', `§ ${it.n}`));
        p.appendChild(document.createTextNode(` ${it.t}`));
        if (isHit) highlightEl = p;
        scroll.appendChild(p);
      }
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const navGroup = el('div', 'lp-med-foot-nav');
      if (sIdx > 0) {
        const pb = el('button', 'pill-btn lp-med-mini-btn', `‹ §§ ${sections[sIdx - 1].from}–${sections[sIdx - 1].to}`);
        pb.type = 'button';
        pb.addEventListener('click', () => {
          curSectionId = sections[sIdx - 1].id;
          targetPara = sections[sIdx - 1].from;
          draw();
        });
        navGroup.appendChild(pb);
      }
      if (sIdx >= 0 && sIdx + 1 < sections.length) {
        const nb = el('button', 'pill-btn lp-med-mini-btn', `§§ ${sections[sIdx + 1].from}–${sections[sIdx + 1].to} ›`);
        nb.type = 'button';
        nb.addEventListener('click', () => {
          curSectionId = sections[sIdx + 1].id;
          targetPara = sections[sIdx + 1].from;
          draw();
        });
        navGroup.appendChild(nb);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', 'Ouvrir tout le CEC ›');
      fullBtn.type = 'button';
      fullBtn.addEventListener('click', () => {
        hostNav?.openResource?.({ type: 'cec', para: targetPara || secMeta.from });
      });
      foot.append(navGroup, fullBtn);
      frag.appendChild(foot);

      bodyEl.replaceChildren(frag);
      if (highlightEl) {
        requestAnimationFrame(() => {
          scroll.scrollTop = Math.max(0, highlightEl.offsetTop - scroll.offsetTop - 28);
        });
      }
    } catch (err) {
      if (!isDrawerCurrent(bodyEl, seq)) return;
      bodyEl.replaceChildren(
        createDrawerHeader('Catéchisme (CEC)', 'Hors ligne', onClose),
        el('p', 'empty-sub', err?.message || 'Section du Catéchisme indisponible hors connexion.')
      );
    }
  }

  await draw();
}

async function renderInlineBibleInto(bodyEl, opts, hostNav, onClose) {
  let bookId = opts.bookId || 'JHN';
  let chapter = Math.max(1, Number(opts.chapter) || 15);
  let vStart = Number(opts.vStart) || 0;
  let vEnd = Number(opts.vEnd) || 0;
  let lang = 'fr';
  try {
    const saved = localStorage.getItem('mpq_bible_lang_mode');
    if (saved === 'fr' || saved === 'bi' || saved === 'la') lang = saved;
  } catch { /* ignoré */ }

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader('Sainte Bible', 'Crampon 1923 & Vulgate', onClose),
      el('p', 'empty-sub inline-missal-loading', 'Ouverture du passage biblique…')
    );
    try {
      const idx = await loadBibleIndex();
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const bookMeta = (idx.books || []).find((b) => b.id === bookId) || idx.books[0];
      bookId = bookMeta.id;
      const bData = await loadBibleBook(bookId);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const chapKey = String(Math.max(1, Math.min(bookMeta.chaptersCount || chapter, chapter)));
      chapter = Number(chapKey);
      const allVerses = bData.chapters?.[chapKey] || [];
      const verses = (vStart > 0 && vEnd >= vStart)
        ? allVerses.filter((v) => v.v >= vStart && v.v <= vEnd)
        : allVerses;

      const frag = document.createDocumentFragment();
      const refLabel = `${bookMeta.name}, ch. ${chapter}${vStart > 0 && vEnd >= vStart ? `, ${vStart}–${vEnd}` : ''}`;
      frag.appendChild(createDrawerHeader('Sainte Bible', refLabel, onClose));

      // Barre saut de référence + langue
      const bar = el('div', 'lp-med-toolbar');
      const form = el('form', 'lp-med-jump-form');
      const inp = el('input', 'lp-med-jump-input');
      inp.type = 'search';
      inp.placeholder = 'Ex. Jn 15, Ps 23, Lc 1 46-55…';
      inp.setAttribute('aria-label', 'Aller à une référence biblique');
      const goBtn = el('button', 'pill-btn active lp-med-mini-btn', 'Aller');
      goBtn.type = 'submit';
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const parsed = parseBibleQuickRef(inp.value, idx.books);
        if (parsed) {
          bookId = parsed.bookId;
          chapter = parsed.chapter;
          vStart = parsed.vStart;
          vEnd = parsed.vEnd;
          draw();
        }
      });
      form.append(inp, goBtn);

      const langSwitch = el('div', 'lp-med-lang-row');
      [
        { k: 'fr', l: 'FR' },
        { k: 'bi', l: 'Bi' },
        { k: 'la', l: 'LA' }
      ].forEach((opt) => {
        const b = el('button', `pill-btn lp-med-mini-btn${lang === opt.k ? ' active' : ''}`, opt.l);
        b.type = 'button';
        b.addEventListener('click', () => {
          lang = opt.k;
          try { localStorage.setItem('mpq_bible_lang_mode', opt.k); } catch { /* ignoré */ }
          draw();
        });
        langSwitch.appendChild(b);
      });
      bar.append(form, langSwitch);
      frag.appendChild(bar);

      const scroll = el('div', 'lp-med-scroll-body');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', `Passage biblique : ${refLabel}`);
      scroll.appendChild(el('h4', 'lp-med-content-title', refLabel));
      for (const v of verses) {
        const p = el('p', 'lp-med-para lp-med-bible-verse');
        p.appendChild(el('span', 'lp-med-verse-num', String(v.v)));
        if (lang === 'la') {
          const laSpan = el('span', 'lp-med-latin', ` ${v.la || v.fr || ''}`);
          p.appendChild(laSpan);
        } else if (lang === 'bi' && v.la) {
          p.appendChild(document.createTextNode(` ${v.fr || ''}`));
          p.appendChild(el('span', 'lp-med-latin-sub', v.la));
        } else {
          p.appendChild(document.createTextNode(` ${v.fr || v.la || ''}`));
        }
        scroll.appendChild(p);
      }
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const navGroup = el('div', 'lp-med-foot-nav');
      if (chapter > 1) {
        const pb = el('button', 'pill-btn lp-med-mini-btn', `‹ Ch. ${chapter - 1}`);
        pb.type = 'button';
        pb.addEventListener('click', () => { chapter -= 1; vStart = 0; vEnd = 0; draw(); });
        navGroup.appendChild(pb);
      }
      if (chapter < (bookMeta.chaptersCount || chapter)) {
        const nb = el('button', 'pill-btn lp-med-mini-btn', `Ch. ${chapter + 1} ›`);
        nb.type = 'button';
        nb.addEventListener('click', () => { chapter += 1; vStart = 0; vEnd = 0; draw(); });
        navGroup.appendChild(nb);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', 'Ouvrir toute la Bible ›');
      fullBtn.type = 'button';
      fullBtn.addEventListener('click', () => {
        hostNav?.openResource?.({ type: 'bible', ref: `${bookMeta.short} ${chapter}` });
      });
      foot.append(navGroup, fullBtn);
      frag.appendChild(foot);

      bodyEl.replaceChildren(frag);
    } catch (err) {
      if (!isDrawerCurrent(bodyEl, seq)) return;
      bodyEl.replaceChildren(
        createDrawerHeader('Sainte Bible', 'Hors ligne', onClose),
        el('p', 'empty-sub', err?.message || 'Livre biblique indisponible hors connexion.')
      );
    }
  }

  await draw();
}

async function renderInlinePrayerInto(bodyEl, initialKey, hostNav, onClose) {
  let curKey = initialKey || 'offrande-matin-tradition';

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    try {
      const mod = await loadClassicsMod();
      const prayers = typeof mod.loadAllClassicPrayers === 'function'
        ? await mod.loadAllClassicPrayers()
        : (mod.CLASSIC_PRAYERS || []);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const pr = prayers.find((p) => p.key === curKey) || prayers[0];
      if (!pr) return;
      curKey = pr.key;

      const frag = document.createDocumentFragment();
      frag.appendChild(createDrawerHeader(pr.title, `${pr.author || 'Tradition catholique'} · ${pr.section || ''}`, onClose));

      // Sélecteur rapide parmi les 235 prières du Recueil
      const toolbar = el('div', 'lp-med-toolbar');
      const select = el('select', 'lp-med-select');
      select.setAttribute('aria-label', 'Choisir une prière du Recueil');
      const bySec = new Map();
      for (const item of prayers) {
        const s = item.section || 'Prières';
        if (!bySec.has(s)) bySec.set(s, []);
        bySec.get(s).push(item);
      }
      for (const [secName, list] of bySec.entries()) {
        const og = document.createElement('optgroup');
        og.label = secName;
        for (const item of list) {
          const opt = document.createElement('option');
          opt.value = item.key;
          opt.textContent = item.title;
          if (item.key === curKey) opt.selected = true;
          og.appendChild(opt);
        }
        select.appendChild(og);
      }
      select.addEventListener('change', () => {
        curKey = select.value;
        draw();
      });
      toolbar.appendChild(select);
      frag.appendChild(toolbar);

      const scroll = el('div', 'lp-med-scroll-body');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', `Prière : ${pr.title}`);
      if (pr.source) scroll.appendChild(el('p', 'lp-med-source-line', pr.source));
      const lines = String(pr.content || '').split('\n');
      let paraBuf = [];
      const flush = () => {
        if (!paraBuf.length) return;
        const p = el('p', 'lp-med-para');
        paraBuf.forEach((ln, idx) => {
          if (idx > 0) p.appendChild(document.createElement('br'));
          p.appendChild(document.createTextNode(ln));
        });
        scroll.appendChild(p);
        paraBuf = [];
      };
      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          flush();
        } else if (trimmed.startsWith('# ')) {
          flush();
          scroll.appendChild(el('h4', 'lp-med-content-title', trimmed.slice(2).trim()));
        } else if (trimmed.startsWith('## ')) {
          flush();
          scroll.appendChild(el('h5', 'lp-med-sub-title', trimmed.slice(3).trim()));
        } else {
          paraBuf.push(rawLine);
        }
      }
      flush();
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', `Ouvrir le Recueil (${prayers.length} prières) ›`);
      fullBtn.type = 'button';
      fullBtn.addEventListener('click', () => {
        hostNav?.openResource?.({ type: 'recueil', key: curKey });
      });
      foot.appendChild(fullBtn);
      frag.appendChild(foot);

      bodyEl.replaceChildren(frag);
    } catch (err) {
      if (!isDrawerCurrent(bodyEl, seq)) return;
      bodyEl.replaceChildren(
        createDrawerHeader('Recueil de prières', 'Erreur', onClose),
        el('p', 'empty-sub', err?.message || 'Prière indisponible.')
      );
    }
  }

  await draw();
}

function renderInlinePrayersHubInto(bodyEl, guideDefaults, hostNav, onClose) {
  const hr = getCurrentCanonicalHourInfo();
  const isOrd = getLiturgicalRite() === 'ordinary';
  const frag = document.createDocumentFragment();
  frag.appendChild(
    createDrawerHeader(
      'Prières du jour, Heures & Carnet',
      'Accès direct avec retour en un geste à votre guide',
      onClose
    )
  );

  const grid = el('div', 'lp-med-quick-grid');

  const items = [
    {
      icon: 'breviary',
      title: `Bréviaire · ${hr.label}`,
      sub: isOrd ? 'Liturgie des Heures (Forme ordinaire)' : 'Office divin 1962 · Heure actuelle',
      action: () => hostNav?.openResource?.({ type: 'breviary', hour: hr.key })
    },
    {
      icon: 'prayer',
      title: 'Recueil de prières (235)',
      sub: 'Lire sur place une prière de saint ou de la Tradition',
      action: () => renderInlinePrayerInto(bodyEl, guideDefaults.prayerKey, hostNav, onClose)
    },
    {
      icon: 'intentions',
      title: 'Mes intentions',
      sub: 'Confier les personnes et intentions de votre carnet',
      action: () => hostNav?.openResource?.({ type: 'intentions' })
    },
    {
      icon: 'summa',
      title: 'Somme théologique',
      sub: 'Saint Thomas d’Aquin · Traité de la prière (II-II q. 82–83)',
      action: () => hostNav?.openResource?.({ type: 'summa', ref: 'II-II q. 83' })
    },
    {
      icon: 'rosary',
      title: 'Mystères du chapelet',
      sub: 'Contempler les mystères du jour avec Marie',
      action: () => hostNav?.openResource?.({ type: 'rosary' })
    }
  ];

  for (const it of items) {
    const btn = el('button', 'lp-med-quick-card');
    btn.type = 'button';
    const ic = el('span', 'lp-med-quick-ic');
    ic.appendChild(createSvgIcon(ICONS[it.icon] || ICONS.prayer, 16));
    const tx = el('div', 'lp-med-quick-tx');
    tx.append(el('span', 'lp-med-quick-title', it.title), el('span', 'lp-med-quick-sub', it.sub));
    btn.append(ic, tx);
    btn.addEventListener('click', it.action);
    grid.appendChild(btn);
  }

  frag.appendChild(grid);
  bodyEl.replaceChildren(frag);
}

/* =========================================================
   1. DOCK « SUPPORTS DE MÉDITATION » EN HAUT DU GUIDE
   ========================================================= */
export function createGuideCompanionDock(guideId, hostNav = {}) {
  const defaults = GUIDE_DEFAULTS[guideId] || GUIDE_DEFAULTS['guide-20-min'];
  const wrap = el('section', 'lp-companion-dock');
  wrap.setAttribute('aria-label', 'Supports de méditation accessibles directement');

  const topRow = el('div', 'lp-companion-top');
  const heading = el('div', 'lp-companion-heading');
  heading.appendChild(el('span', 'lp-companion-kicker', 'Supports de méditation'));
  const subEl = el('span', 'lp-companion-sub', 'Ouvrez sur place sans quitter votre plan de prière');
  heading.appendChild(subEl);
  topRow.appendChild(heading);
  wrap.appendChild(topRow);

  // Afficher discrètement le saint / fête du jour en sous-titre
  loadMissalMod()
    .then((m) => m.getTodayMissalSummary?.())
    .then((sum) => {
      if (sum?.title && subEl.isConnected) {
        subEl.textContent = `Aujourd’hui : ${sum.title}`;
      }
    })
    .catch(() => {});

  const pillsRow = el('div', 'lp-companion-pills');
  const drawer = el('div', 'lp-med-drawer hidden');
  let activeTab = '';
  const btns = new Map();

  const closeDrawer = () => {
    const prevTab = activeTab;
    nextDrawerSeq(drawer);
    activeTab = '';
    drawer.classList.add('hidden');
    drawer.replaceChildren();
    btns.forEach((b) => {
      b.classList.remove('active');
      b.setAttribute('aria-expanded', 'false');
    });
    if (prevTab && btns.get(prevTab)?.isConnected) {
      try { btns.get(prevTab).focus({ preventScroll: true }); } catch { /* ignoré */ }
    }
  };
  drawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDrawer();
    }
  });

  const tabs = [
    { id: 'missal', label: 'Lectures du jour', icon: 'missal' },
    { id: 'imitation', label: 'Imitation', icon: 'imitation' },
    { id: 'cec', label: 'CEC', icon: 'cec' },
    { id: 'bible', label: 'Bible', icon: 'bible' },
    { id: 'more', label: 'Prières & Heures', icon: 'breviary' }
  ];

  for (const t of tabs) {
    const b = el('button', 'lp-med-chip');
    b.type = 'button';
    b.dataset.companionTab = t.id;
    b.setAttribute('aria-expanded', 'false');
    b.append(createSvgIcon(ICONS[t.icon], 14), el('span', '', t.label));
    b.addEventListener('click', () => {
      if (activeTab === t.id) {
        closeDrawer();
        return;
      }
      activeTab = t.id;
      btns.forEach((btn, key) => {
        const isOn = key === t.id;
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-expanded', String(isOn));
      });
      drawer.classList.remove('hidden');
      if (t.id === 'missal') {
        renderInlineMissalInto(drawer, hostNav, closeDrawer);
      } else if (t.id === 'imitation') {
        renderInlineImitationInto(drawer, defaults.imitation.book, defaults.imitation.chapter, hostNav, closeDrawer);
      } else if (t.id === 'cec') {
        renderInlineCecInto(drawer, defaults.cec.para, hostNav, closeDrawer);
      } else if (t.id === 'bible') {
        renderInlineBibleInto(drawer, defaults.bible, hostNav, closeDrawer);
      } else {
        renderInlinePrayersHubInto(drawer, defaults, hostNav, closeDrawer);
      }
    });
    btns.set(t.id, b);
    pillsRow.appendChild(b);
  }

  wrap.append(pillsRow, drawer);
  return wrap;
}

/* =========================================================
   2. ACCÈS DIRECT INTÉGRÉ À CHAQUE ÉTAPE DE MÉDITATION
   ========================================================= */
export function createStepMeditationBar(guideId, stepIdx, hostNav = {}) {
  const guideSteps = STEP_SUPPORTS[guideId];
  const supports = Array.isArray(guideSteps) && Array.isArray(guideSteps[stepIdx])
    ? guideSteps[stepIdx]
    : [
        { type: 'missal', label: 'Lectures du jour' },
        { type: 'imitation', label: 'Imitation', book: 2, chapter: 1 },
        { type: 'cec', label: 'CEC (§ 2705)', para: 2705 }
      ];

  if (!supports.length) return null;

  const box = el('div', 'lp-step-supports-wrap');
  const labelRow = el('div', 'lp-step-supports-head');
  labelRow.appendChild(el('span', 'lp-step-supports-label', 'Accès direct pour cette étape :'));
  box.appendChild(labelRow);

  const chipRow = el('div', 'lp-step-supports-row');
  const drawer = el('div', 'lp-med-drawer lp-step-med-drawer hidden');
  let activeIdx = -1;
  const chipBtns = [];

  const closeDrawer = () => {
    const prevIdx = activeIdx;
    nextDrawerSeq(drawer);
    activeIdx = -1;
    drawer.classList.add('hidden');
    drawer.replaceChildren();
    chipBtns.forEach((b) => {
      b.classList.remove('active');
      if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
    });
    if (prevIdx >= 0 && chipBtns[prevIdx]?.isConnected) {
      try { chipBtns[prevIdx].focus({ preventScroll: true }); } catch { /* ignoré */ }
    }
  };
  drawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDrawer();
    }
  });

  supports.forEach((sup, idx) => {
    const isInline = sup.type === 'missal' || sup.type === 'imitation' || sup.type === 'cec' || sup.type === 'bible' || sup.type === 'prayer';
    const b = el('button', `lp-med-chip lp-step-med-chip lp-med-chip-${sup.type}`);
    b.type = 'button';
    b.dataset.stepSupport = sup.type;
    if (isInline) b.setAttribute('aria-expanded', 'false');
    b.append(createSvgIcon(ICONS[sup.type] || ICONS.prayer, 13), el('span', '', sup.label));

    b.addEventListener('click', () => {
      if (!isInline) {
        hostNav?.openResource?.(sup);
        return;
      }
      if (activeIdx === idx) {
        closeDrawer();
        return;
      }
      activeIdx = idx;
      chipBtns.forEach((cb, j) => {
        const on = j === idx;
        cb.classList.toggle('active', on);
        if (cb.hasAttribute('aria-expanded')) cb.setAttribute('aria-expanded', String(on));
      });
      drawer.classList.remove('hidden');
      if (sup.type === 'missal') {
        renderInlineMissalInto(drawer, hostNav, closeDrawer);
      } else if (sup.type === 'imitation') {
        renderInlineImitationInto(drawer, sup.book, sup.chapter, hostNav, closeDrawer);
      } else if (sup.type === 'cec') {
        renderInlineCecInto(drawer, sup.para, hostNav, closeDrawer);
      } else if (sup.type === 'bible') {
        renderInlineBibleInto(drawer, sup, hostNav, closeDrawer);
      } else if (sup.type === 'prayer') {
        renderInlinePrayerInto(drawer, sup.key, hostNav, closeDrawer);
      }
    });

    chipBtns.push(b);
    chipRow.appendChild(b);
  });

  box.append(chipRow, drawer);
  return box;
}
