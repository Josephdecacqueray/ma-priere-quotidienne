/* =========================================================
   COMPAGNON DE MÉDITATION INTÉGRÉ AUX PRIÈRES GUIDÉES
   - Accès direct au moment des méditations sans quitter le guide (FR / EN / ES) :
     • Lectures & Prières du jour (Missel 1962 / Temps ordinaire)
     • L’Imitation de Jésus-Christ (4 Livres + tirage méditatif)
     • Catéchisme de l’Église Catholique (CEC / CCC §§ 1–2865 + saut §)
     • Sainte Bible (Crampon / Douay-Rheims / Biblia Libre + Vulgate)
     • Recueil de prières (239 prières authentiques FR / EN / ES)
     • Bréviaire (Heure actuelle), Mes intentions, Somme & Chapelet
   - 100 % DOM pur (zéro innerHTML) · 100 % hors connexion
   ========================================================= */

import { getLiturgicalRite } from '../liturgy.js';
import { getCurrentCanonicalHourInfo } from '../modules.js';
import { t, L, getLanguage, getLocaleCode } from '../i18n.js';

const bibleIndexCache = new Map();
const bibleBookCache = new Map();
const bibleLatinBookCache = new Map();
const cecIndexCache = new Map();
const cecSectionCache = new Map();
const imitIndexCache = new Map();
const imitBookCache = new Map();
const recueilCache = new Map();
let missalModPromise = null;
let classicsModPromise = null;

const BIBLE_BOOK_ALIASES = {
  GEN: ['genese', 'genesis', 'gen', 'gn'],
  EXO: ['exode', 'exodus', 'exodo', 'exod', 'exo', 'ex'],
  LEV: ['levitique', 'leviticus', 'levitico', 'lev', 'lv'],
  NUM: ['nombres', 'numbers', 'numeros', 'num', 'nb', 'nm'],
  DEU: ['deuteronome', 'deuteronomy', 'deuteronomio', 'deut', 'deu', 'dt'],
  JOS: ['josue', 'joshua', 'josh', 'jos'],
  JDG: ['juges', 'judges', 'jueces', 'judg', 'jdg', 'jug', 'jue', 'jg'],
  RUT: ['ruth', 'rut', 'rt'],
  '1SA': ['1samuel', '1sam', '1sa', '1s'],
  '2SA': ['2samuel', '2sam', '2sa', '2s'],
  '1KI': ['1rois', '1kings', '1reyes', '1kgs', '1kg', '1ki', '1r'],
  '2KI': ['2rois', '2kings', '2reyes', '2kgs', '2kg', '2ki', '2r'],
  '1CH': ['1chroniques', '1chronicles', '1cronicas', '1chr', '1ch', '1cr'],
  '2CH': ['2chroniques', '2chronicles', '2cronicas', '2chr', '2ch', '2cr'],
  EZR: ['esdras', 'ezra', 'ezr', 'esd'],
  NEH: ['nehemie', 'nehemiah', 'nehemias', 'neh', 'ne'],
  TOB: ['tobie', 'tobit', 'tobias', 'tob', 'tb'],
  JDT: ['judith', 'judit', 'jdt'],
  EST: ['esther', 'ester', 'esth', 'est'],
  '1MA': ['1maccabees', '1macabeos', '1macc', '1mac', '1ma', '1m'],
  '2MA': ['2maccabees', '2macabeos', '2macc', '2mac', '2ma', '2m'],
  JOB: ['job', 'jb'],
  PSA: ['psaumes', 'psaume', 'psalms', 'psalm', 'salmos', 'salmo', 'psa', 'ps', 'sal'],
  PRO: ['proverbes', 'proverbs', 'proverbios', 'prov', 'pro', 'pr'],
  ECC: ['ecclesiaste', 'ecclesiastes', 'eclesiastes', 'qohelet', 'eccl', 'ecc', 'ecl', 'qo', 'qoh'],
  SNG: ['cantiquedescantiques', 'cantique', 'songofsongs', 'songofsolomon', 'song', 'cantardeloscantares', 'cantar', 'canticles', 'cant', 'ct', 'sos', 'sng'],
  WIS: ['sagesse', 'wisdom', 'sabiduria', 'wis', 'sab', 'sag', 'sg'],
  SIR: ['ecclesiastique', 'siracide', 'sirach', 'ecclesiasticus', 'ecclus', 'eclesiastico', 'siracida', 'sir', 'eclo', 'si'],
  ISA: ['isaie', 'esaie', 'isaiah', 'isaias', 'isa', 'is', 'es'],
  JER: ['jeremie', 'jeremiah', 'jeremias', 'jer', 'jr'],
  LAM: ['lamentations', 'lamentaciones', 'lam', 'lm'],
  BAR: ['baruch', 'baruc', 'bar', 'ba'],
  EZK: ['ezechiel', 'ezekiel', 'ezequiel', 'ezek', 'ezk', 'ez'],
  DAN: ['daniel', 'dan', 'dn'],
  HOS: ['osee', 'hosea', 'oseas', 'hos', 'os'],
  JOL: ['joel', 'jol', 'jl'],
  AMO: ['amos', 'amo', 'am'],
  OBA: ['abdias', 'obadiah', 'obad', 'oba', 'ob', 'abd', 'ab'],
  JON: ['jonas', 'jonah', 'jon'],
  MIC: ['michee', 'micah', 'miqueas', 'mic', 'miq', 'mi'],
  NAM: ['nahum', 'nah', 'nam', 'na'],
  HAB: ['habacuc', 'habakkuk', 'hab', 'ha'],
  ZEP: ['sophonie', 'zephaniah', 'sofonias', 'zeph', 'zep', 'soph', 'sof', 'so'],
  HAG: ['aggee', 'haggai', 'ageo', 'hag', 'ag'],
  ZEC: ['zacharie', 'zechariah', 'zacarias', 'zech', 'zec', 'zac', 'za'],
  MAL: ['malachie', 'malachi', 'malaquias', 'mal', 'ml'],
  MAT: ['matthieu', 'matthew', 'mateo', 'matt', 'mat', 'mt'],
  MRK: ['marc', 'mark', 'marcos', 'mrk', 'mk', 'mc'],
  LUK: ['luc', 'luke', 'lucas', 'luk', 'lk', 'lc'],
  JHN: ['jean', 'john', 'juan', 'jhn', 'jn'],
  ACT: ['actes', 'actesdesapotres', 'acts', 'actsoftheapostles', 'hechos', 'hechosdelosapostoles', 'act', 'ac', 'hch'],
  ROM: ['romains', 'romans', 'romanos', 'rom', 'rm'],
  '1CO': ['1corinthiens', '1corinthians', '1corintios', '1cor', '1co'],
  '2CO': ['2corinthiens', '2corinthians', '2corintios', '2cor', '2co'],
  GAL: ['galates', 'galatians', 'galatas', 'gal', 'ga'],
  EPH: ['ephesiens', 'ephesians', 'efesios', 'eph', 'ef', 'ep'],
  PHP: ['philippiens', 'philippians', 'filipenses', 'phil', 'php', 'flp', 'ph'],
  COL: ['colossiens', 'colossians', 'colosenses', 'col'],
  '1TH': ['1thessaloniciens', '1thessalonians', '1tesalonicenses', '1thess', '1th', '1tes', '1ts'],
  '2TH': ['2thessaloniciens', '2thessalonians', '2tesalonicenses', '2thess', '2th', '2tes', '2ts'],
  '1TI': ['1timothee', '1timothy', '1timoteo', '1tim', '1ti', '1tm'],
  '2TI': ['2timothee', '2timothy', '2timoteo', '2tim', '2ti', '2tm'],
  TIT: ['tite', 'titus', 'tito', 'tit', 'tt'],
  PHM: ['philemon', 'filemon', 'phlm', 'phm', 'flm'],
  HEB: ['hebreux', 'hebrews', 'hebreos', 'heb', 'he', 'hb'],
  JAS: ['jacques', 'james', 'santiago', 'jas', 'jc', 'sant', 'st'],
  '1PE': ['1pierre', '1peter', '1pedro', '1pet', '1pe', '1p'],
  '2PE': ['2pierre', '2peter', '2pedro', '2pet', '2pe', '2p'],
  '1JN': ['1jean', '1john', '1juan', '1jn'],
  '2JN': ['2jean', '2john', '2juan', '2jn'],
  '3JN': ['3jean', '3john', '3juan', '3jn'],
  JUD: ['jude', 'judas', 'jud', 'jds'],
  REV: ['apocalypse', 'revelation', 'apocalipsis', 'apoc', 'ap', 'rev']
};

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

function fmt(template, vars) {
  let out = String(template || '');
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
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

/* =========================================================
   PACK FRANÇAIS INTÉGRÉ (IDENTIQUE À LA STRUCTURE EN / ES)
   ========================================================= */
const FR_PACK = {
  GUIDE_DEFAULTS: {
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
    'guide-ardor': {
      imitation: { book: 3, chapter: 1 },
      cec: { para: 2628 },
      bible: { bookId: 'PSA', chapter: 103, label: 'Ps 103 (102)' },
      prayerKey: 'acte-contrition'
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
  },
  STEP_SUPPORTS: {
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
        { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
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
        { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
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
        { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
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
    'guide-ardor': [
      [
        { type: 'prayer', label: 'Actes théologaux', key: 'actes-theologaux' },
        { type: 'prayer', label: 'Veni Creator', key: 'veni-creator' }
      ],
      [
        { type: 'cec', label: 'CEC (§ 2628)', para: 2628 },
        { type: 'bible', label: 'Ps 103 (102)', bookId: 'PSA', chapter: 103 },
        { type: 'prayer', label: 'Gloire au Père', key: 'gloire-au-pere' }
      ],
      [
        { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
        { type: 'prayer', label: 'Miserere (Ps 50)', key: 'psaume-50-miserere' },
        { type: 'cec', label: 'CEC (§ 2838)', para: 2838 }
      ],
      [
        { type: 'missal', label: 'Lectures du jour' },
        { type: 'imitation', label: 'Imitation (L. I, 5)', book: 1, chapter: 5 },
        { type: 'cec', label: 'CEC (§ 2653)', para: 2653 }
      ],
      [
        { type: 'intentions', label: 'Mes intentions' },
        { type: 'cec', label: 'CEC (§ 2634)', para: 2634 },
        { type: 'summa', label: 'Somme (II-II q. 83)', ref: 'II-II q. 83' }
      ],
      [
        { type: 'prayer', label: 'Offrande du matin', key: 'offrande-matin-tradition' },
        { type: 'prayer', label: 'Suscipe (S. Ignace)', key: 'ignace-suscipe' }
      ],
      [
        { type: 'cec', label: 'CEC (§ 2637)', para: 2637 },
        { type: 'imitation', label: 'Imitation (L. II, 10)', book: 2, chapter: 10 },
        { type: 'bible', label: 'Ps 100 (99)', bookId: 'PSA', chapter: 100 }
      ],
      [
        { type: 'prayer', label: 'Notre Père', key: 'notre-pere' },
        { type: 'prayer', label: 'Je vous salue, Marie', key: 'je-vous-salue-marie' },
        { type: 'prayer', label: 'Salve Regina', key: 'salve-regina' }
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
        { type: 'prayer', label: 'Acte de contrition', key: 'acte-contrition' },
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
  },
  DEFAULT_STEP_SUPPORTS: [
    { type: 'missal', label: 'Lectures du jour' },
    { type: 'imitation', label: 'Imitation', book: 2, chapter: 1 },
    { type: 'cec', label: 'CEC (§ 2705)', para: 2705 }
  ],
  DOCK_TABS: [
    { id: 'missal', label: 'Lectures du jour', icon: 'missal' },
    { id: 'imitation', label: 'Imitation', icon: 'imitation' },
    { id: 'cec', label: 'CEC', icon: 'cec' },
    { id: 'bible', label: 'Bible', icon: 'bible' },
    { id: 'more', label: 'Prières & Heures', icon: 'breviary' }
  ],
  PRAYERS_HUB: {
    title: 'Prières du jour, Heures & Carnet',
    subtitle: 'Accès direct avec retour en un geste à votre guide',
    items: {
      breviary: {
        titleTemplate: 'Bréviaire · {hour}',
        subOrdinary: 'Office divin 1962 (Psautier & Heures)',
        subTraditional: 'Office divin 1962 · Heure actuelle'
      },
      prayer: {
        title: 'Recueil de prières (239)',
        sub: 'Lire sur place une prière de saint ou de la Tradition'
      },
      intentions: {
        title: 'Mes intentions',
        sub: 'Confier les personnes et intentions de votre carnet'
      },
      summa: {
        title: 'Somme théologique',
        sub: 'Saint Thomas d’Aquin · Traité de la prière (II-II q. 82–83)'
      },
      rosary: {
        title: 'Mystères du chapelet',
        sub: 'Contempler les mystères du jour avec Marie'
      }
    },
    canonicalHours: {
      matines: 'Matines',
      laudes: 'Laudes',
      prime: 'Prime',
      tierce: 'Tierce',
      sexte: 'Sexte',
      none: 'None',
      vepres: 'Vêpres',
      complies: 'Complies'
    }
  },
  UI: {
    common: {
      collapse: 'Replier ✕',
      collapseAria: 'Replier {title}',
      offline: 'Hors ligne',
      error: 'Erreur',
      go: 'Aller',
      prev: '‹ Préc.',
      next: 'Suiv. ›'
    },
    errors: {
      imitationIndexOffline: 'Index de L’Imitation indisponible hors connexion.',
      imitationBookOffline: 'Livre de L’Imitation indisponible hors connexion.',
      cecIndexOffline: 'Index du Catéchisme indisponible hors connexion.',
      cecSectionOffline: 'Section du Catéchisme indisponible hors connexion.',
      bibleIndexOffline: 'Index biblique indisponible hors connexion.',
      bibleBookOffline: 'Livre biblique indisponible hors connexion.'
    },
    dock: {
      ariaLabel: 'Supports de méditation accessibles directement',
      kicker: 'Supports de méditation',
      subDefault: 'Ouvrez sur place sans quitter votre plan de prière',
      subToday: 'Aujourd’hui : {title}'
    },
    stepBar: {
      label: 'Accès direct pour cette étape :'
    },
    missal: {
      titleOrdinary: 'Lectures & Prières du jour (Temps ordinaire)',
      titleTraditional: 'Lectures & Prières du jour (Missel 1962)',
      titleShort: 'Lectures & Prières du jour',
      loadingSub: 'Messe du jour · 100 % hors connexion',
      loading: 'Chargement des lectures du jour…',
      readySub: 'Collecte, Lectures, Évangile & Postcommunion',
      unavailable: 'Lectures indisponibles hors connexion.'
    },
    imitation: {
      title: 'L’Imitation de Jésus-Christ',
      loadingSub: 'Thomas a Kempis · Traduction Lamennais',
      loading: 'Ouverture du chapitre…',
      chapterNotFound: 'Chapitre introuvable.',
      bookFallback: 'Livre {book}',
      subtitleChapter: '{bookLabel} · Chapitre {n}',
      selectAria: 'Choisir un chapitre de L’Imitation de Jésus-Christ',
      optionLabel: 'Ch. {n} — {title}',
      flatLabel: '{bookLabel} · Ch. {n} — {title}',
      randomBtn: 'Au hasard',
      randomTitle: 'Ouvrir un chapitre au hasard pour la méditation',
      regionAria: 'Texte : Chapitre {n} — {title}',
      chapterHeading: 'Chapitre {n} — {title}',
      reflectionTitle: 'Réflexion',
      openFull: 'Ouvrir tout le livre ›',
      unavailable: 'Chapitre indisponible hors connexion.'
    },
    cec: {
      titleFull: 'Catéchisme de l’Église Catholique (CEC)',
      title: 'Catéchisme de l’Église Catholique',
      titleShort: 'Catéchisme (CEC)',
      loadingSub: '§ {para} · Texte intégral',
      loading: 'Ouverture du Catéchisme…',
      sectionSub: '{part} · §§ {from}–{to}',
      jumpPlaceholder: 'Aller au § (1 à 2865), ex. 1324…',
      jumpAria: 'Aller à un paragraphe du Catéchisme',
      regionAria: 'Catéchisme : {title}',
      prevSection: '‹ §§ {from}–{to}',
      nextSection: '§§ {from}–{to} ›',
      openFull: 'Ouvrir tout le CEC ›',
      unavailable: 'Section du Catéchisme indisponible hors connexion.'
    },
    bible: {
      title: 'Sainte Bible',
      loadingSub: 'Crampon 1923 & Vulgate',
      loading: 'Ouverture du passage biblique…',
      refChapter: '{book}, ch. {chapter}',
      refChapterVerses: '{book}, ch. {chapter}, {vStart}–{vEnd}',
      jumpPlaceholder: 'Ex. Jn 15, Ps 23, Lc 1 46-55…',
      jumpAria: 'Aller à une référence biblique',
      langOptions: [
        { k: 'fr', l: 'FR' },
        { k: 'bi', l: 'Bi' },
        { k: 'la', l: 'LA' }
      ],
      regionAria: 'Passage biblique : {ref}',
      prevChapter: '‹ Ch. {chapter}',
      nextChapter: 'Ch. {chapter} ›',
      openFull: 'Ouvrir toute la Bible ›',
      unavailable: 'Livre biblique indisponible hors connexion.'
    },
    prayer: {
      title: 'Recueil de prières',
      authorFallback: 'Tradition catholique',
      sectionFallback: 'Prières',
      selectAria: 'Choisir une prière du Recueil',
      regionAria: 'Prière : {title}',
      openFull: 'Ouvrir le Recueil ({count} prières) ›',
      unavailable: 'Prière indisponible.'
    }
  }
};

const companionPackCache = new Map([['fr', FR_PACK]]);
const companionPackPromises = new Map();
const mountedWidgets = new Set();
let langListenerBound = false;

function ensureLangListener() {
  if (langListenerBound || typeof window === 'undefined') return;
  langListenerBound = true;
  window.addEventListener('mpq:lang-changed', () => {
    bibleIndexCache.clear();
    cecIndexCache.clear();
    imitIndexCache.clear();
    for (const widget of [...mountedWidgets]) {
      if (!widget.node?.isConnected) {
        mountedWidgets.delete(widget);
      } else {
        widget.rerender();
      }
    }
  });
}

async function loadCompanionPack(lang = getLanguage()) {
  if (lang === 'fr') return FR_PACK;
  if (companionPackCache.has(lang)) return companionPackCache.get(lang);
  if (!companionPackPromises.has(lang)) {
    const p = fetch(`./data/i18n/${lang}/meditation-companion.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.UI && data.GUIDE_DEFAULTS) {
          companionPackCache.set(lang, data);
          return data;
        }
        return FR_PACK;
      })
      .catch(() => FR_PACK)
      .finally(() => {
        companionPackPromises.delete(lang);
      });
    companionPackPromises.set(lang, p);
  }
  return companionPackPromises.get(lang);
}

// Préchargement silencieux du pack EN/ES dès l'import du module
if (typeof window !== 'undefined' && getLanguage() !== 'fr') {
  loadCompanionPack(getLanguage()).catch(() => {});
}

function loadMissalMod() {
  if (!missalModPromise) missalModPromise = import('../missal.js');
  return missalModPromise;
}

function loadClassicsMod() {
  if (!classicsModPromise) classicsModPromise = import('../classic-prayers.js');
  return classicsModPromise;
}

async function loadImitIndex(lang = getLanguage(), ui = FR_PACK.UI) {
  if (imitIndexCache.has(lang)) return imitIndexCache.get(lang);
  const url = lang === 'fr' ? './data/imitation/index.json' : `./data/i18n/${lang}/imitation/index.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.imitationIndexOffline);
  const d = await r.json();
  imitIndexCache.set(lang, d);
  return d;
}

async function loadImitBook(bookNum, lang = getLanguage(), ui = FR_PACK.UI) {
  const n = Math.max(1, Math.min(4, Number(bookNum) || 1));
  const key = `${lang}:${n}`;
  if (imitBookCache.has(key)) return imitBookCache.get(key);
  const url = lang === 'fr' ? `./data/imitation/book-${n}.json` : `./data/i18n/${lang}/imitation/book-${n}.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.imitationBookOffline);
  const d = await r.json();
  imitBookCache.set(key, d);
  return d;
}

async function loadCecIndex(lang = getLanguage(), ui = FR_PACK.UI) {
  if (cecIndexCache.has(lang)) return cecIndexCache.get(lang);
  const url = lang === 'fr' ? './data/cec/index.json' : `./data/i18n/${lang}/cec/index.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.cecIndexOffline);
  const d = await r.json();
  cecIndexCache.set(lang, d);
  return d;
}

async function loadCecSection(secId, lang = getLanguage(), ui = FR_PACK.UI) {
  const key = `${lang}:${secId}`;
  if (cecSectionCache.has(key)) return cecSectionCache.get(key);
  const enc = encodeURIComponent(secId);
  const url = lang === 'fr' ? `./data/cec/sections/${enc}.json` : `./data/i18n/${lang}/cec/sections/${enc}.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.cecSectionOffline);
  const d = await r.json();
  cecSectionCache.set(key, d);
  return d;
}

async function loadBibleIndex(lang = getLanguage(), ui = FR_PACK.UI) {
  if (bibleIndexCache.has(lang)) return bibleIndexCache.get(lang);
  const url = lang === 'fr' ? './data/bible/index.json' : `./data/i18n/${lang}/bible/index.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.bibleIndexOffline);
  const d = await r.json();
  bibleIndexCache.set(lang, d);
  return d;
}

async function loadBibleLatinBook(bookId) {
  if (bibleLatinBookCache.has(bookId)) return bibleLatinBookCache.get(bookId);
  try {
    const r = await fetch(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
    if (!r.ok) return null;
    const d = await r.json();
    bibleLatinBookCache.set(bookId, d);
    return d;
  } catch {
    return null;
  }
}

async function loadBibleBook(bookId, lang = getLanguage(), ui = FR_PACK.UI) {
  const key = `${lang}:${bookId}`;
  if (bibleBookCache.has(key)) return bibleBookCache.get(key);
  const enc = encodeURIComponent(bookId);
  const url = lang === 'fr' ? `./data/bible/books/${enc}.json` : `./data/i18n/${lang}/bible/books/${enc}.json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(ui.errors.bibleBookOffline);
  const d = await r.json();
  bibleBookCache.set(key, d);
  if (lang === 'fr') bibleLatinBookCache.set(bookId, d);
  return d;
}

async function loadLocalizedPrayers(lang = getLanguage()) {
  if (lang !== 'fr') {
    if (recueilCache.has(lang)) return recueilCache.get(lang);
    try {
      const r = await fetch(`./data/i18n/${lang}/recueil.json`);
      if (r.ok) {
        const data = await r.json();
        const merged = [];
        const seen = new Set();
        if (data?.classicPrayers && typeof data.classicPrayers === 'object') {
          for (const [key, item] of Object.entries(data.classicPrayers)) {
            if (item && key && !seen.has(key)) {
              seen.add(key);
              merged.push({ key, ...item });
            }
          }
        }
        if (Array.isArray(data?.saintsPrayers)) {
          for (const item of data.saintsPrayers) {
            if (item && item.key && !seen.has(item.key)) {
              seen.add(item.key);
              merged.push(item);
            }
          }
        }
        if (merged.length > 0) {
          recueilCache.set(lang, merged);
          return merged;
        }
      }
    } catch {
      // Secours vers le module local
    }
  }
  const mod = await loadClassicsMod();
  return typeof mod.loadAllClassicPrayers === 'function'
    ? await mod.loadAllClassicPrayers()
    : (mod.CLASSIC_PRAYERS || []);
}

function getBookChaptersCount(bookMeta) {
  return Number(bookMeta?.chaptersCount ?? bookMeta?.chapters) || 1;
}

function parseBibleQuickRef(raw, books) {
  const cleaned = norm(raw).replace(/[,.:;]+/g, ' ').replace(/\s+/g, ' ');
  const m = cleaned.match(/^([1-3]?\s*[a-z]+(?:\s+[a-z]+){0,3})\s+(\d+)(?:\s+(\d+)(?:\s*[-–]\s*(\d+))?)?$/);
  if (!m || !books?.length) return null;
  const key = m[1].replace(/\s+/g, '');
  const chap = Math.max(1, Number(m[2]) || 1);
  const vStart = m[3] ? Number(m[3]) : 0;
  const vEnd = m[4] ? Number(m[4]) : vStart;

  const getCands = (b) => {
    const aliases = [...(b.aliases || []), ...(BIBLE_BOOK_ALIASES[b.id] || [])];
    return [b.id, b.short, b.name, ...aliases].map((x) => norm(x).replace(/[.\s]+/g, ''));
  };

  let found = books.find((b) => getCands(b).includes(key));
  if (!found) {
    found = books.find((b) => getCands(b).some((c) => c.startsWith(key)));
  }
  if (!found) return null;
  return {
    bookId: found.id,
    chapter: Math.min(getBookChaptersCount(found), chap),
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
   RENDUS INTÉGRÉS (LECTURE SUR PLACE DANS LE GUIDE)
   ========================================================= */

function createDrawerHeader(titleText, subtitleText, onClose, ui = FR_PACK.UI) {
  const head = el('div', 'lp-med-drawer-head');
  const left = el('div', 'lp-med-drawer-titles');
  left.appendChild(el('span', 'lp-med-drawer-title', titleText));
  if (subtitleText) left.appendChild(el('span', 'lp-med-drawer-sub', subtitleText));
  const closeBtn = el('button', 'lp-med-close-btn', ui.common.collapse);
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', fmt(ui.common.collapseAria, { title: titleText }));
  closeBtn.addEventListener('click', onClose);
  head.append(left, closeBtn);
  return head;
}

async function renderInlineMissalInto(bodyEl, hostNav, onClose, pack) {
  const ui = pack.UI;
  const seq = nextDrawerSeq(bodyEl);
  const titleText = getLiturgicalRite() === 'ordinary' ? ui.missal.titleOrdinary : ui.missal.titleTraditional;
  bodyEl.replaceChildren(
    createDrawerHeader(titleText, ui.missal.loadingSub, onClose, ui),
    el('p', 'empty-sub inline-missal-loading', ui.missal.loading)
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
        getLiturgicalRite() === 'ordinary' ? ui.missal.titleOrdinary : ui.missal.titleTraditional,
        ui.missal.readySub,
        onClose,
        ui
      ),
      panel
    );
  } catch (err) {
    if (!isDrawerCurrent(bodyEl, seq)) return;
    bodyEl.replaceChildren(
      createDrawerHeader(ui.missal.titleShort, ui.common.offline, onClose, ui),
      el('p', 'empty-sub', err?.message || ui.missal.unavailable)
    );
  }
}

async function renderInlineImitationInto(bodyEl, initialBook, initialChapter, hostNav, onClose, pack, appLang) {
  const ui = pack.UI;
  let curBook = Math.max(1, Math.min(4, Number(initialBook) || 1));
  let curChapter = Math.max(1, Number(initialChapter) || 1);

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader(ui.imitation.title, ui.imitation.loadingSub, onClose, ui),
      el('p', 'empty-sub inline-missal-loading', ui.imitation.loading)
    );
    try {
      const idx = await loadImitIndex(appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const bookData = await loadImitBook(curBook, appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const chaps = bookData.chapters || [];
      let cIdx = chaps.findIndex((c) => c.n === curChapter);
      if (cIdx < 0) cIdx = curChapter > chaps.length ? Math.max(0, chaps.length - 1) : 0;
      const chap = chaps[cIdx];
      if (!chap) throw new Error(ui.imitation.chapterNotFound);
      curChapter = chap.n;

      const allFlat = [];
      for (const b of idx.books || []) {
        for (const c of b.chapters || []) {
          allFlat.push({
            book: b.book,
            n: c.n,
            label: fmt(ui.imitation.flatLabel, { bookLabel: b.label, n: c.n, title: c.title })
          });
        }
      }
      const flatIdx = allFlat.findIndex((x) => x.book === curBook && x.n === curChapter);
      const bookLabel = bookData.label || fmt(ui.imitation.bookFallback, { book: curBook });

      const frag = document.createDocumentFragment();
      frag.appendChild(
        createDrawerHeader(
          ui.imitation.title,
          fmt(ui.imitation.subtitleChapter, { bookLabel, n: chap.n }),
          onClose,
          ui
        )
      );

      // Barre de navigation compacte : sélecteur dynamique de tous les chapitres + tirage au hasard
      const toolbar = el('div', 'lp-med-toolbar');
      const select = el('select', 'lp-med-select');
      select.setAttribute('aria-label', ui.imitation.selectAria);
      for (const b of idx.books || []) {
        const og = document.createElement('optgroup');
        og.label = `${b.label} — ${b.subtitle}`;
        for (const c of b.chapters || []) {
          const opt = document.createElement('option');
          opt.value = `${b.book}-${c.n}`;
          opt.textContent = fmt(ui.imitation.optionLabel, { n: c.n, title: c.title });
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

      const rndBtn = el('button', 'pill-btn lp-med-mini-btn', ui.imitation.randomBtn);
      rndBtn.type = 'button';
      rndBtn.title = ui.imitation.randomTitle;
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
      scroll.setAttribute('aria-label', fmt(ui.imitation.regionAria, { n: chap.n, title: chap.title }));
      scroll.appendChild(el('h4', 'lp-med-content-title', fmt(ui.imitation.chapterHeading, { n: chap.n, title: chap.title })));
      for (const para of chap.paragraphs || []) {
        scroll.appendChild(el('p', 'lp-med-para', para));
      }
      if (Array.isArray(chap.reflection) && chap.reflection.length > 0) {
        const refBox = el('div', 'lp-med-reflection-box');
        refBox.appendChild(el('strong', 'lp-med-reflection-title', ui.imitation.reflectionTitle));
        for (const rp of chap.reflection) {
          refBox.appendChild(el('p', 'lp-med-para', rp));
        }
        scroll.appendChild(refBox);
      }
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const navGroup = el('div', 'lp-med-foot-nav');
      if (flatIdx > 0) {
        const prevBtn = el('button', 'pill-btn lp-med-mini-btn', ui.common.prev);
        prevBtn.type = 'button';
        prevBtn.addEventListener('click', () => {
          curBook = allFlat[flatIdx - 1].book;
          curChapter = allFlat[flatIdx - 1].n;
          draw();
        });
        navGroup.appendChild(prevBtn);
      }
      if (flatIdx >= 0 && flatIdx + 1 < allFlat.length) {
        const nextBtn = el('button', 'pill-btn lp-med-mini-btn', ui.common.next);
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          curBook = allFlat[flatIdx + 1].book;
          curChapter = allFlat[flatIdx + 1].n;
          draw();
        });
        navGroup.appendChild(nextBtn);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', ui.imitation.openFull);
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
        createDrawerHeader(ui.imitation.title, ui.common.offline, onClose, ui),
        el('p', 'empty-sub', err?.message || ui.imitation.unavailable)
      );
    }
  }

  await draw();
}

async function renderInlineCecInto(bodyEl, initialPara, hostNav, onClose, pack, appLang) {
  const ui = pack.UI;
  let targetPara = Math.max(1, Math.min(2865, Number(initialPara) || 2558));
  let curSectionId = '';

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader(ui.cec.titleFull, fmt(ui.cec.loadingSub, { para: targetPara }), onClose, ui),
      el('p', 'empty-sub inline-missal-loading', ui.cec.loading)
    );
    try {
      const idx = await loadCecIndex(appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const sections = idx.sections || [];
      let secMeta = curSectionId
        ? sections.find((s) => s.id === curSectionId)
        : findCecSection(targetPara, sections);
      if (!secMeta) secMeta = sections[0];
      curSectionId = secMeta.id;
      const sIdx = sections.findIndex((s) => s.id === secMeta.id);
      const secData = await loadCecSection(secMeta.id, appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;

      const frag = document.createDocumentFragment();
      frag.appendChild(
        createDrawerHeader(
          ui.cec.title,
          fmt(ui.cec.sectionSub, { part: secMeta.part, from: secMeta.from, to: secMeta.to }),
          onClose,
          ui
        )
      );

      // Champ d'accès direct à n'importe quel numéro § 1–2865
      const form = el('form', 'lp-med-toolbar');
      const inp = el('input', 'lp-med-jump-input');
      inp.type = 'search';
      inp.inputMode = 'numeric';
      inp.placeholder = ui.cec.jumpPlaceholder;
      inp.setAttribute('aria-label', ui.cec.jumpAria);
      inp.value = targetPara ? String(targetPara) : '';
      const goBtn = el('button', 'pill-btn active lp-med-mini-btn', ui.common.go);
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

      // Fenêtre de lecture centrée sur le paragraphe demandé
      const scroll = el('div', 'lp-med-scroll-body');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', fmt(ui.cec.regionAria, { title: secMeta.title }));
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
        const prevS = sections[sIdx - 1];
        const pb = el('button', 'pill-btn lp-med-mini-btn', fmt(ui.cec.prevSection, { from: prevS.from, to: prevS.to }));
        pb.type = 'button';
        pb.addEventListener('click', () => {
          curSectionId = prevS.id;
          targetPara = prevS.from;
          draw();
        });
        navGroup.appendChild(pb);
      }
      if (sIdx >= 0 && sIdx + 1 < sections.length) {
        const nextS = sections[sIdx + 1];
        const nb = el('button', 'pill-btn lp-med-mini-btn', fmt(ui.cec.nextSection, { from: nextS.from, to: nextS.to }));
        nb.type = 'button';
        nb.addEventListener('click', () => {
          curSectionId = nextS.id;
          targetPara = nextS.from;
          draw();
        });
        navGroup.appendChild(nb);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', ui.cec.openFull);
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
        createDrawerHeader(ui.cec.titleShort, ui.common.offline, onClose, ui),
        el('p', 'empty-sub', err?.message || ui.cec.unavailable)
      );
    }
  }

  await draw();
}

async function renderInlineBibleInto(bodyEl, opts, hostNav, onClose, pack, appLang) {
  const ui = pack.UI;
  let bookId = opts.bookId || 'JHN';
  let chapter = Math.max(1, Number(opts.chapter) || 15);
  let vStart = Number(opts.vStart) || 0;
  let vEnd = Number(opts.vEnd) || 0;
  let langMode = 'fr'; // 'fr' (vernacular) | 'bi' | 'la'
  try {
    const saved = localStorage.getItem('mpq_bible_lang_mode');
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch { /* ignoré */ }

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    bodyEl.replaceChildren(
      createDrawerHeader(ui.bible.title, ui.bible.loadingSub, onClose, ui),
      el('p', 'empty-sub inline-missal-loading', ui.bible.loading)
    );
    try {
      const idx = await loadBibleIndex(appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const bookMeta = (idx.books || []).find((b) => b.id === bookId) || idx.books[0];
      bookId = bookMeta.id;
      const bData = await loadBibleBook(bookId, appLang, ui);
      if (!isDrawerCurrent(bodyEl, seq)) return;

      const needVulgate = appLang !== 'fr' && (langMode === 'bi' || langMode === 'la');
      const laBook = needVulgate ? await loadBibleLatinBook(bookId) : null;
      if (!isDrawerCurrent(bodyEl, seq)) return;

      const maxCh = getBookChaptersCount(bookMeta);
      const chapKey = String(Math.max(1, Math.min(maxCh, chapter)));
      chapter = Number(chapKey);

      const rawVerses = bData.chapters?.[chapKey] || [];
      const laRawVerses = laBook?.chapters?.[chapKey] || [];
      const laByVerse = new Map();
      for (const lv of laRawVerses) {
        if (lv && lv.la) laByVerse.set(Number(lv.v), lv.la);
      }

      let allVerses;
      if (appLang === 'fr') {
        allVerses = rawVerses.map((v) => ({ v: v.v, text: v.fr || '', la: v.la || '' }));
      } else if (langMode === 'la' && laRawVerses.length > 0) {
        allVerses = laRawVerses.map((v) => ({ v: v.v, text: '', la: v.la || '' }));
      } else {
        allVerses = rawVerses.map((v) => ({
          v: v.v,
          text: v.t ?? v.fr ?? '',
          la: v.la || laByVerse.get(Number(v.v)) || ''
        }));
      }

      const verses = (vStart > 0 && vEnd >= vStart)
        ? allVerses.filter((v) => v.v >= vStart && v.v <= vEnd)
        : allVerses;

      const frag = document.createDocumentFragment();
      const refLabel = (vStart > 0 && vEnd >= vStart)
        ? fmt(ui.bible.refChapterVerses, { book: bookMeta.name, chapter, vStart, vEnd })
        : fmt(ui.bible.refChapter, { book: bookMeta.name, chapter });
      frag.appendChild(createDrawerHeader(ui.bible.title, refLabel, onClose, ui));

      // Barre saut de référence + langue
      const bar = el('div', 'lp-med-toolbar');
      const form = el('form', 'lp-med-jump-form');
      const inp = el('input', 'lp-med-jump-input');
      inp.type = 'search';
      inp.placeholder = ui.bible.jumpPlaceholder;
      inp.setAttribute('aria-label', ui.bible.jumpAria);
      const goBtn = el('button', 'pill-btn active lp-med-mini-btn', ui.common.go);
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
      (ui.bible.langOptions || FR_PACK.UI.bible.langOptions).forEach((opt) => {
        const b = el('button', `pill-btn lp-med-mini-btn${langMode === opt.k ? ' active' : ''}`, opt.l);
        b.type = 'button';
        b.addEventListener('click', () => {
          langMode = opt.k;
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
      scroll.setAttribute('aria-label', fmt(ui.bible.regionAria, { ref: refLabel }));
      scroll.appendChild(el('h4', 'lp-med-content-title', refLabel));
      for (const v of verses) {
        const p = el('p', 'lp-med-para lp-med-bible-verse');
        p.appendChild(el('span', 'lp-med-verse-num', String(v.v)));
        if (langMode === 'la') {
          const laSpan = el('span', 'lp-med-latin', ` ${v.la || v.text || ''}`);
          p.appendChild(laSpan);
        } else if (langMode === 'bi' && v.la) {
          p.appendChild(document.createTextNode(` ${v.text || ''}`));
          p.appendChild(el('span', 'lp-med-latin-sub', v.la));
        } else {
          p.appendChild(document.createTextNode(` ${v.text || v.la || ''}`));
        }
        scroll.appendChild(p);
      }
      frag.appendChild(scroll);

      const foot = el('div', 'lp-med-foot');
      const navGroup = el('div', 'lp-med-foot-nav');
      if (chapter > 1) {
        const pb = el('button', 'pill-btn lp-med-mini-btn', fmt(ui.bible.prevChapter, { chapter: chapter - 1 }));
        pb.type = 'button';
        pb.addEventListener('click', () => { chapter -= 1; vStart = 0; vEnd = 0; draw(); });
        navGroup.appendChild(pb);
      }
      if (chapter < maxCh) {
        const nb = el('button', 'pill-btn lp-med-mini-btn', fmt(ui.bible.nextChapter, { chapter: chapter + 1 }));
        nb.type = 'button';
        nb.addEventListener('click', () => { chapter += 1; vStart = 0; vEnd = 0; draw(); });
        navGroup.appendChild(nb);
      }
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', ui.bible.openFull);
      fullBtn.type = 'button';
      fullBtn.addEventListener('click', () => {
        hostNav?.openResource?.({ type: 'bible', bookId: bookMeta.id, chapter, ref: `${bookMeta.short} ${chapter}` });
      });
      foot.append(navGroup, fullBtn);
      frag.appendChild(foot);

      bodyEl.replaceChildren(frag);
    } catch (err) {
      if (!isDrawerCurrent(bodyEl, seq)) return;
      bodyEl.replaceChildren(
        createDrawerHeader(ui.bible.title, ui.common.offline, onClose, ui),
        el('p', 'empty-sub', err?.message || ui.bible.unavailable)
      );
    }
  }

  await draw();
}

async function renderInlinePrayerInto(bodyEl, initialKey, hostNav, onClose, pack, appLang) {
  const ui = pack.UI;
  let curKey = initialKey || 'offrande-matin-tradition';

  async function draw() {
    const seq = nextDrawerSeq(bodyEl);
    try {
      const prayers = await loadLocalizedPrayers(appLang);
      if (!isDrawerCurrent(bodyEl, seq)) return;
      const pr = prayers.find((p) => p.key === curKey) || prayers[0];
      if (!pr) return;
      curKey = pr.key;

      const frag = document.createDocumentFragment();
      frag.appendChild(createDrawerHeader(
        pr.title,
        `${pr.author || ui.prayer.authorFallback} · ${pr.section || ''}`,
        onClose,
        ui
      ));

      // Sélecteur rapide parmi les prières du Recueil
      const toolbar = el('div', 'lp-med-toolbar');
      const select = el('select', 'lp-med-select');
      select.setAttribute('aria-label', ui.prayer.selectAria);
      const bySec = new Map();
      for (const item of prayers) {
        const s = item.section || ui.prayer.sectionFallback;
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
      scroll.setAttribute('aria-label', fmt(ui.prayer.regionAria, { title: pr.title }));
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
      const fullBtn = el('button', 'btn-secondary-ios lp-med-full-btn', fmt(ui.prayer.openFull, { count: prayers.length }));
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
        createDrawerHeader(ui.prayer.title, ui.common.error, onClose, ui),
        el('p', 'empty-sub', err?.message || ui.prayer.unavailable)
      );
    }
  }

  await draw();
}

function renderInlinePrayersHubInto(bodyEl, guideDefaults, hostNav, onClose, pack, appLang) {
  nextDrawerSeq(bodyEl);
  const ui = pack.UI;
  const hub = pack.PRAYERS_HUB;
  const hr = getCurrentCanonicalHourInfo();
  const hourLabel = hub.canonicalHours?.[hr.key] || hr.label;
  const isOrd = getLiturgicalRite() === 'ordinary';
  const frag = document.createDocumentFragment();
  frag.appendChild(
    createDrawerHeader(hub.title, hub.subtitle, onClose, ui)
  );

  const grid = el('div', 'lp-med-quick-grid');

  const items = [
    {
      icon: 'breviary',
      title: fmt(hub.items.breviary.titleTemplate, { hour: hourLabel }),
      sub: isOrd ? hub.items.breviary.subOrdinary : hub.items.breviary.subTraditional,
      action: () => hostNav?.openResource?.({ type: 'breviary', hour: hr.key })
    },
    {
      icon: 'prayer',
      title: hub.items.prayer.title,
      sub: hub.items.prayer.sub,
      action: () => renderInlinePrayerInto(bodyEl, guideDefaults.prayerKey, hostNav, onClose, pack, appLang)
    },
    {
      icon: 'intentions',
      title: hub.items.intentions.title,
      sub: hub.items.intentions.sub,
      action: () => hostNav?.openResource?.({ type: 'intentions' })
    },
    {
      icon: 'summa',
      title: hub.items.summa.title,
      sub: hub.items.summa.sub,
      action: () => hostNav?.openResource?.({ type: 'summa', ref: 'II-II q. 83' })
    },
    {
      icon: 'rosary',
      title: hub.items.rosary.title,
      sub: hub.items.rosary.sub,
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
  ensureLangListener();
  const wrap = el('section', 'lp-companion-dock');
  let activeTab = '';
  let dockSeq = 0;

  function renderDockWithPack(pack, appLang) {
    const ui = pack.UI;
    const defaults = pack.GUIDE_DEFAULTS?.[guideId] || pack.GUIDE_DEFAULTS?.['guide-20-min'] || FR_PACK.GUIDE_DEFAULTS['guide-20-min'];
    wrap.setAttribute('aria-label', ui.dock.ariaLabel);

    const topRow = el('div', 'lp-companion-top');
    const heading = el('div', 'lp-companion-heading');
    heading.appendChild(el('span', 'lp-companion-kicker', ui.dock.kicker));
    const subEl = el('span', 'lp-companion-sub', ui.dock.subDefault);
    heading.appendChild(subEl);
    topRow.appendChild(heading);

    // Afficher discrètement le saint / fête du jour en sous-titre
    const mySeq = dockSeq;
    loadMissalMod()
      .then((m) => m.getTodayMissalSummary?.())
      .then((sum) => {
        if (mySeq === dockSeq && sum?.title && subEl.isConnected) {
          subEl.textContent = fmt(ui.dock.subToday, { title: sum.title });
        }
      })
      .catch(() => {});

    const pillsRow = el('div', 'lp-companion-pills');
    const drawer = el('div', 'lp-med-drawer hidden');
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

    const openTab = (tabId) => {
      activeTab = tabId;
      btns.forEach((btn, key) => {
        const isOn = key === tabId;
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-expanded', String(isOn));
      });
      drawer.classList.remove('hidden');
      if (tabId === 'missal') {
        renderInlineMissalInto(drawer, hostNav, closeDrawer, pack);
      } else if (tabId === 'imitation') {
        renderInlineImitationInto(drawer, defaults.imitation.book, defaults.imitation.chapter, hostNav, closeDrawer, pack, appLang);
      } else if (tabId === 'cec') {
        renderInlineCecInto(drawer, defaults.cec.para, hostNav, closeDrawer, pack, appLang);
      } else if (tabId === 'bible') {
        renderInlineBibleInto(drawer, defaults.bible, hostNav, closeDrawer, pack, appLang);
      } else {
        renderInlinePrayersHubInto(drawer, defaults, hostNav, closeDrawer, pack, appLang);
      }
    };

    const tabs = pack.DOCK_TABS || FR_PACK.DOCK_TABS;
    for (const tab of tabs) {
      const b = el('button', 'lp-med-chip');
      b.type = 'button';
      b.dataset.companionTab = tab.id;
      b.setAttribute('aria-expanded', 'false');
      b.append(createSvgIcon(ICONS[tab.icon], 14), el('span', '', tab.label));
      b.addEventListener('click', () => {
        if (activeTab === tab.id) {
          closeDrawer();
          return;
        }
        openTab(tab.id);
      });
      btns.set(tab.id, b);
      pillsRow.appendChild(b);
    }

    wrap.replaceChildren(topRow, pillsRow, drawer);
    if (activeTab && btns.has(activeTab)) {
      openTab(activeTab);
    }
  }

  function refreshDock() {
    const appLang = getLanguage();
    const mySeq = ++dockSeq;
    if (companionPackCache.has(appLang)) {
      renderDockWithPack(companionPackCache.get(appLang), appLang);
      return;
    }
    const topRow = el('div', 'lp-companion-top');
    const heading = el('div', 'lp-companion-heading');
    heading.appendChild(el('span', 'lp-companion-kicker', L('Supports de méditation', 'Meditation Resources', 'Apoyos de meditación', appLang)));
    heading.appendChild(el('span', 'lp-companion-sub', t('common.loading', null, appLang)));
    topRow.appendChild(heading);
    wrap.replaceChildren(topRow);
    loadCompanionPack(appLang).then((pack) => {
      if (mySeq !== dockSeq) return;
      renderDockWithPack(pack, appLang);
    });
  }

  refreshDock();
  for (const w of mountedWidgets) {
    if (!w.node?.isConnected) mountedWidgets.delete(w);
  }
  mountedWidgets.add({ node: wrap, rerender: refreshDock });
  return wrap;
}

/* =========================================================
   2. ACCÈS DIRECT INTÉGRÉ À CHAQUE ÉTAPE DE MÉDITATION
   ========================================================= */
export function createStepMeditationBar(guideId, stepIdx, hostNav = {}) {
  ensureLangListener();
  const box = el('div', 'lp-step-supports-wrap');
  let activeIdx = -1;
  let barSeq = 0;

  function renderBarWithPack(pack, appLang) {
    const ui = pack.UI;
    const guideSteps = pack.STEP_SUPPORTS?.[guideId];
    const supports = Array.isArray(guideSteps) && Array.isArray(guideSteps[stepIdx])
      ? guideSteps[stepIdx]
      : (pack.DEFAULT_STEP_SUPPORTS || FR_PACK.DEFAULT_STEP_SUPPORTS);

    if (!supports.length) {
      box.replaceChildren();
      return;
    }

    const labelRow = el('div', 'lp-step-supports-head');
    labelRow.appendChild(el('span', 'lp-step-supports-label', ui.stepBar.label));

    const chipRow = el('div', 'lp-step-supports-row');
    const drawer = el('div', 'lp-med-drawer lp-step-med-drawer hidden');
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

    const openStepItem = (sup, idx) => {
      activeIdx = idx;
      chipBtns.forEach((cb, j) => {
        const on = j === idx;
        cb.classList.toggle('active', on);
        if (cb.hasAttribute('aria-expanded')) cb.setAttribute('aria-expanded', String(on));
      });
      drawer.classList.remove('hidden');
      if (sup.type === 'missal') {
        renderInlineMissalInto(drawer, hostNav, closeDrawer, pack);
      } else if (sup.type === 'imitation') {
        renderInlineImitationInto(drawer, sup.book, sup.chapter, hostNav, closeDrawer, pack, appLang);
      } else if (sup.type === 'cec') {
        renderInlineCecInto(drawer, sup.para, hostNav, closeDrawer, pack, appLang);
      } else if (sup.type === 'bible') {
        renderInlineBibleInto(drawer, sup, hostNav, closeDrawer, pack, appLang);
      } else if (sup.type === 'prayer') {
        renderInlinePrayerInto(drawer, sup.key, hostNav, closeDrawer, pack, appLang);
      }
    };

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
        openStepItem(sup, idx);
      });

      chipBtns.push(b);
      chipRow.appendChild(b);
    });

    box.replaceChildren(labelRow, chipRow, drawer);
    if (activeIdx >= 0 && activeIdx < supports.length) {
      const sup = supports[activeIdx];
      const isInline = sup.type === 'missal' || sup.type === 'imitation' || sup.type === 'cec' || sup.type === 'bible' || sup.type === 'prayer';
      if (isInline) openStepItem(sup, activeIdx);
      else activeIdx = -1;
    }
  }

  function refreshBar() {
    const appLang = getLanguage();
    const mySeq = ++barSeq;
    if (companionPackCache.has(appLang)) {
      renderBarWithPack(companionPackCache.get(appLang), appLang);
      return;
    }
    const labelRow = el('div', 'lp-step-supports-head');
    labelRow.appendChild(el('span', 'lp-step-supports-label', L('Accès direct pour cette étape :', 'Direct access for this step:', 'Acceso directo para esta etapa:', appLang)));
    box.replaceChildren(labelRow);
    loadCompanionPack(appLang).then((pack) => {
      if (mySeq !== barSeq) return;
      renderBarWithPack(pack, appLang);
    });
  }

  refreshBar();
  for (const w of mountedWidgets) {
    if (!w.node?.isConnected) mountedWidgets.delete(w);
  }
  mountedWidgets.add({ node: box, rerender: refreshBar });
  return box;
}
