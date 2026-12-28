/* =========================================================
   MODULE 1 : SAINTE BIBLE COMPLÈTE (73 LIVRES · AT & NT)
   - FR : Traduction Chanoine Augustin Crampon (1923, domaine public)
   - EN : Douay-Rheims Bible (Challoner 1899, public domain)
   - ES : Biblia Libre Latinoamericano (dominio público, 73 libros)
   - Option bilingue / latin avec la Vulgate clémentine
   - Chargement 100 % paresseux (1 fichier JSON par livre)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { createCollapsibleFilterBar } from '../collapsible-ui.js';
import {
  applyPaperThemeToView,
  createPaperComfortBar,
  getMissalPaperTheme,
  isLongReaderPaperEnabled
} from './missal-paper-mode.js';
import { L, getLanguage } from '../i18n.js';

const LANG_KEY = 'mpq_bible_lang_mode';
const LAST_READING_KEY = 'mpq_last_reading_v1';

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

let indexCache = null;
let indexLang = '';
const bookCache = new Map();
const latinBookCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  onSaveToCarnet: async (_payload) => {},
  showToast: (_msg) => {}
};

let state = {
  screen: 'books', // 'books' | 'chapters' | 'reader'
  filter: 'all', // 'all' | 'AT' | 'NT' | 'gospels'
  searchQuery: '',
  bookId: '',
  chapter: 1,
  highlightVerse: 0,
  lang: 'fr' // 'fr' | 'bi' | 'la'
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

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

function getBibleIndexUrl(lang = getLanguage()) {
  return lang === 'fr' ? './data/bible/index.json' : `./data/i18n/${lang}/bible/index.json`;
}

function getBibleBookUrl(bookId, lang = getLanguage()) {
  const enc = encodeURIComponent(bookId);
  return lang === 'fr' ? `./data/bible/books/${enc}.json` : `./data/i18n/${lang}/bible/books/${enc}.json`;
}

function getChaptersCount(bookMeta) {
  return Number(bookMeta?.chaptersCount ?? bookMeta?.chapters) || 1;
}

function formatTestamentLabel(testament, lang = getLanguage()) {
  if (testament === 'AT') return L('Ancien Testament', 'Old Testament', 'Antiguo Testamento', lang);
  return L('Nouveau Testament', 'New Testament', 'Nuevo Testamento', lang);
}

function formatBookGroup(group, lang = getLanguage()) {
  if (group === 'Livres prophétiques') {
    if (lang === 'en') return 'Prophetic Books';
    if (lang === 'es') return 'Libros proféticos';
  }
  return group || '';
}

function getBookAliases(book) {
  return [...(book?.aliases || []), ...(BIBLE_BOOK_ALIASES[book?.id] || [])];
}

async function loadIndex(lang = getLanguage()) {
  if (indexCache && indexLang === lang) return indexCache;
  const r = await fetch(getBibleIndexUrl(lang));
  if (!r.ok) {
    throw new Error(L(
      'Index biblique indisponible hors connexion.',
      'Bible index unavailable offline.',
      'Índice bíblico no disponible sin conexión.',
      lang
    ));
  }
  indexCache = await r.json();
  indexLang = lang;
  return indexCache;
}

async function loadLatinBook(bookId) {
  if (latinBookCache.has(bookId)) return latinBookCache.get(bookId);
  try {
    const r = await fetch(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
    if (!r.ok) return null;
    const data = await r.json();
    latinBookCache.set(bookId, data);
    return data;
  } catch {
    return null;
  }
}

async function loadBook(bookId, lang = getLanguage()) {
  const cacheKey = `${lang}:${bookId}`;
  if (bookCache.has(cacheKey)) return bookCache.get(cacheKey);
  const r = await fetch(getBibleBookUrl(bookId, lang));
  if (!r.ok) {
    throw new Error(L(
      'Livre biblique indisponible hors connexion.',
      'Bible book unavailable offline.',
      'Libro bíblico no disponible sin conexión.',
      lang
    ));
  }
  const data = await r.json();
  bookCache.set(cacheKey, data);
  if (lang === 'fr') latinBookCache.set(bookId, data);
  return data;
}

function saveLastBibleReading(bookMeta, chapter) {
  const lang = getLanguage();
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'bible',
        id: bookMeta.id,
        chapter,
        title: L(`${bookMeta.name}, ch. ${chapter}`, `${bookMeta.name}, ch. ${chapter}`, `${bookMeta.name}, cap. ${chapter}`, lang),
        ts: Date.now()
      })
    );
  } catch {
    // Ignoré
  }
}

function parseReference(raw, books) {
  // Si plusieurs citations sont séparées par « ; » (ex. « Ap 12, 1 ; Lc 1, 48 »), on ouvre la première
  const firstSegment = String(raw || '').split(';')[0].trim();
  const q = norm(firstSegment);
  if (!q || !books?.length) return null;
  const m = q.match(/^([1-3]?\s*[a-z]+(?:\.?\s+[a-z]+){0,4})\.?\s+(\d+)(?:[,:.\s]+(\d+)(?:\s*[-–]\s*\d+)?)?$/);
  if (!m) {
    const qCompact = q.replace(/[.\s]+/g, '');
    const exactBook = books.find((b) => {
      const cands = [b.id, b.name, b.short, ...getBookAliases(b)].map((x) => norm(x).replace(/[.\s]+/g, ''));
      return cands.includes(qCompact);
    });
    if (exactBook) return { book: exactBook, chapter: 1, verse: 0 };
    const found = books.find((b) => norm(b.name).includes(q) || getBookAliases(b).some((a) => norm(a).includes(q)));
    return found ? { book: found, chapter: 1, verse: 0 } : null;
  }
  const bq = m[1].replace(/[.\s]+/g, '');
  const chap = Math.max(1, Number(m[2]) || 1);
  const verse = Number(m[3]) || 0;
  // Passe 1 : correspondance exacte (évite que « Es 53, 1 » matche « Esdras » avant « Isaïe »)
  let found = books.find((b) => {
    const candidates = [b.id, b.short, b.name, ...getBookAliases(b)].map((x) => norm(x).replace(/[.\s]+/g, ''));
    return candidates.includes(bq);
  });
  // Passe 2 : préfixe uniquement si aucun match exact
  if (!found) {
    found = books.find((b) => {
      const candidates = [b.id, b.short, b.name, ...getBookAliases(b)].map((x) => norm(x).replace(/[.\s]+/g, ''));
      return candidates.some((c) => c.startsWith(bq));
    });
  }
  if (!found) return null;
  return {
    book: found,
    chapter: Math.min(getChaptersCount(found), chap),
    verse
  };
}

async function downloadAllBibleOffline(books, statusEl, btn) {
  if (!books?.length) return;
  const lang = getLanguage();
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  const urls = [getBibleIndexUrl(lang), ...books.map((b) => getBibleBookUrl(b.id, lang))];
  const total = urls.length;
  try {
    for (let i = 0; i < urls.length; i += 5) {
      const batch = urls.slice(i, i + 5);
      await Promise.all(
        batch.map(async (u) => {
          try {
            const resp = await fetch(u);
            if (resp && resp.ok) okCount += 1;
            else failCount += 1;
          } catch {
            failCount += 1;
          } finally {
            done += 1;
          }
        })
      );
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement hors ligne : ${done} / ${total} livres…`,
          `Offline download: ${done} / ${total} files…`,
          `Descarga sin conexión: ${done} / ${total} archivos…`,
          lang
        );
      }
    }
    if (failCount === 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `Sainte Bible complète prête pour le mode avion ✓ (${books.length} livres)`,
          `Complete Holy Bible ready for offline mode ✓ (${books.length} books)`,
          `Sagrada Biblia completa lista para el modo sin conexión ✓ (${books.length} libros)`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Sainte Bible prête pour le mode avion ✓',
        'Holy Bible ready for offline mode ✓',
        'Sagrada Biblia lista sin conexión ✓',
        lang
      ));
    } else if (okCount > 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement partiel : ${okCount}/${total} fichiers enregistrés (${failCount} indisponibles).`,
          `Partial download: ${okCount}/${total} files saved (${failCount} unavailable).`,
          `Descarga parcial: ${okCount}/${total} archivos guardados (${failCount} no disponibles).`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Téléchargement partiel (vérifiez votre connexion).',
        'Partial download (check your connection).',
        'Descarga parcial (comprueba tu conexión).',
        lang
      ));
    } else {
      if (statusEl) {
        statusEl.textContent = L(
          'Téléchargement impossible hors connexion.',
          'Unable to download while offline.',
          'No es posible descargar sin conexión.',
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Connexion Internet requise pour le téléchargement.',
        'Internet connection required for download.',
        'Se requiere conexión a Internet para descargar.',
        lang
      ));
    }
  } finally {
    btn.disabled = false;
  }
}

function renderBooksCatalog(container, idx) {
  const lang = getLanguage();
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', L(
    'Écriture Sainte · 73 livres canoniques',
    'Sacred Scripture · 73 Canonical Books',
    'Sagrada Escritura · 73 libros canónicos',
    lang
  )));
  hero.appendChild(el('h1', 'prayer-cover-title', L('Sainte Bible', 'Holy Bible', 'Sagrada Biblia', lang)));
  hero.appendChild(el('p', 'lp-intro-subtitle', L(
    'Ancien et Nouveau Testament — Traduction du chanoine Augustin Crampon (1923) & Vulgate clémentine.',
    'Old and New Testament — Douay-Rheims Bible (Challoner 1899) & Clementine Vulgate.',
    'Antiguo y Nuevo Testamento — Biblia Libre Latinoamericano (73 libros) y Vulgata Clementina.',
    lang
  )));
  frag.appendChild(hero);

  // Barre de recherche / saut par référence
  const searchRow = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = L('Ex. Jn 3, 16 · Ps 51…', 'E.g. John 3:16 · Ps 23…', 'P. ej. Juan 3, 16 · Sal 23…', lang);
  input.setAttribute('aria-label', L(
    'Rechercher un livre ou une référence biblique',
    'Search for a Bible book or reference',
    'Buscar un libro o una referencia bíblica',
    lang
  ));
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', L('Aller', 'Go', 'Ir', lang));
  goBtn.type = 'submit';
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    renderBooksListOnly(listWrap, idx);
  });
  searchRow.addEventListener('submit', (e) => {
    e.preventDefault();
    const ref = parseReference(input.value, idx.books);
    if (ref) {
      state.bookId = ref.book.id;
      state.chapter = ref.chapter;
      state.highlightVerse = ref.verse;
      state.screen = 'reader';
      renderBible();
    } else {
      hostCallbacks.showToast?.(L(
        'Référence non reconnue (ex. Jn 3, 16 ou Ps 50).',
        'Reference not recognized (e.g. John 3:16 or Ps 23).',
        'Referencia no reconocida (p. ej. Juan 3, 16 o Sal 23).',
        lang
      ));
    }
  });
  searchRow.append(input, goBtn);
  frag.appendChild(searchRow);

  // Filtres rapides rétractables (fermés par défaut · 3.3)
  const filterOpts = [
    { id: 'all', label: L(`Tous (${idx.books.length})`, `All (${idx.books.length})`, `Todos (${idx.books.length})`, lang), short: '' },
    { id: 'AT', label: L('Ancien Testament (46)', 'Old Testament (46)', 'Antiguo Testamento (46)', lang), short: L('AT', 'OT', 'AT', lang) },
    { id: 'NT', label: L('Nouveau Testament (27)', 'New Testament (27)', 'Nuevo Testamento (27)', lang), short: 'NT' },
    { id: 'gospels', label: L('Évangiles & Psaumes', 'Gospels & Psalms', 'Evangelios y Salmos', lang), short: L('Évangiles', 'Gospels', 'Evangelios', lang) }
  ];
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', L('Filtrer par Testament', 'Filter by Testament', 'Filtrar por Testamento', lang));
  filterOpts.forEach((f) => {
    const active = state.filter === f.id;
    const b = el('button', `pill-btn${active ? ' active' : ''}`, f.label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(active));
    b.addEventListener('click', () => {
      state.filter = f.id;
      renderBible();
    });
    pills.appendChild(b);
  });
  const activeOpt = filterOpts.find((f) => f.id === state.filter);
  const filterBar = createCollapsibleFilterBar({
    label: L('Filtrer les livres', 'Filter books', 'Filtrar libros', lang),
    activeSummary: activeOpt?.short || '',
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const listWrap = el('div', '');
  renderBooksListOnly(listWrap, idx);
  frag.appendChild(listWrap);

  // Téléchargement hors ligne à la carte
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L(
    'Mode avion : télécharger les 73 livres (~9,3 Mo)',
    'Offline mode: download all 73 books (~4.8 MB)',
    'Modo sin conexión: descargar los 73 libros (~4,9 MB)',
    lang
  ));
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllBibleOffline(idx.books, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
}

function renderBooksListOnly(wrap, idx) {
  const lang = getLanguage();
  const q = norm(state.searchQuery);
  const filtered = (idx.books || []).filter((b) => {
    if (state.filter === 'AT' && b.testament !== 'AT') return false;
    if (state.filter === 'NT' && b.testament !== 'NT') return false;
    if (state.filter === 'gospels' && !['PSA', 'MAT', 'MRK', 'LUK', 'JHN'].includes(b.id)) return false;
    if (!q) return true;
    const grp = formatBookGroup(b.group, lang);
    const hay = norm(`${b.name} ${b.short} ${grp} ${b.group} ${getBookAliases(b).join(' ')}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', L(
      'Aucun livre ne correspond à cette recherche.',
      'No book matches this search.',
      'Ningún libro coincide con esta búsqueda.',
      lang
    )));
    return;
  }

  const grid = el('div', 'module-grid');
  for (const b of filtered) {
    const chCount = getChaptersCount(b);
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.bibleBook = b.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', b.name));
    head.appendChild(el('span', 'missal-badge-pill', L(`${chCount} ch.`, `${chCount} ch.`, `${chCount} cap.`, lang)));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${formatTestamentLabel(b.testament, lang)} · ${formatBookGroup(b.group, lang)}`));
    card.addEventListener('click', () => {
      navigateBibleForward(() => {
        state.bookId = b.id;
        state.chapter = 1;
        state.highlightVerse = 0;
        state.screen = chCount > 1 ? 'chapters' : 'reader';
      });
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

function formatHebrewToVulgatePsalm(hebrewNum, appLang = getLanguage()) {
  const n = Number(hebrewNum);
  if (!Number.isFinite(n) || n < 10 || n > 147) return '';
  const tag = L('Vulg.', 'Vulg.', 'Vulg.', appLang);
  if (n === 10) return `${tag} 9`;
  if (n >= 11 && n <= 113) return `${tag} ${n - 1}`;
  if (n === 114 || n === 115) return `${tag} 113`;
  if (n === 116) return `${tag} 114–115`;
  if (n >= 117 && n <= 146) return `${tag} ${n - 1}`;
  if (n === 147) return `${tag} 146–147`;
  return '';
}

function renderChaptersPicker(container, idx, bookMeta) {
  const lang = getLanguage();
  const chCount = getChaptersCount(bookMeta);
  const isPsalms = bookMeta.id === 'PSA';
  const frag = document.createDocumentFragment();
  const topBar = el('div', 'module-controls-bar');
  const allBtn = el('button', 'btn-outline-ios', L('← Tous les livres', '← All books', '← Todos los libros', lang));
  allBtn.type = 'button';
  allBtn.addEventListener('click', () => {
    state.screen = 'books';
    renderBible();
  });
  topBar.appendChild(allBtn);
  frag.appendChild(topBar);

  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', `${formatTestamentLabel(bookMeta.testament, lang)} · ${formatBookGroup(bookMeta.group, lang)}`));
  hero.appendChild(el('h1', 'prayer-cover-title', bookMeta.name));
  hero.appendChild(el('p', 'lp-intro-subtitle', isPsalms
    ? L(
        `Choisissez un psaume (1 à ${chCount}) — double numérotation hébraïque / Vulgate (entre parenthèses).`,
        `Choose a Psalm (1 to ${chCount}) — dual Hebrew / Vulgate numbering (in parentheses).`,
        `Elige un Salmo (1 a ${chCount}) — doble numeración hebrea / Vulgata (entre paréntesis).`,
        lang
      )
    : L(
        `Choisissez un chapitre (1 à ${chCount}).`,
        `Choose a chapter (1 to ${chCount}).`,
        `Elige un capítulo (1 a ${chCount}).`,
        lang
      )));
  frag.appendChild(hero);

  const grid = el('div', isPsalms ? 'module-chip-grid psalm-dual-grid' : 'module-chip-grid');
  for (let c = 1; c <= chCount; c += 1) {
    const vulgTag = isPsalms ? formatHebrewToVulgatePsalm(c, lang) : '';
    const btn = el('button', `module-num-btn${c === state.chapter ? ' active' : ''}${vulgTag ? ' psalm-dual-btn' : ''}`);
    btn.type = 'button';
    if (vulgTag) {
      btn.append(el('span', 'psalm-dual-main', String(c)), el('span', 'psalm-dual-sub', vulgTag));
      btn.title = `${L('Psaume', 'Psalm', 'Salmo', lang)} ${c} (${vulgTag})`;
    } else {
      btn.textContent = String(c);
    }
    btn.addEventListener('click', () => {
      navigateBibleForward(() => {
        state.chapter = c;
        state.highlightVerse = 0;
        state.screen = 'reader';
      });
    });
    grid.appendChild(btn);
  }
  frag.appendChild(grid);
  container.replaceChildren(frag);
}

async function renderChapterReader(container, idx, bookMeta, seq) {
  const appLang = getLanguage();
  const chCount = getChaptersCount(bookMeta);
  state.chapter = Math.max(1, Math.min(chCount, state.chapter || 1));

  container.replaceChildren(el('p', 'empty-sub', L(
    `Ouverture de ${bookMeta.name}, chapitre ${state.chapter}…`,
    `Opening ${bookMeta.name}, chapter ${state.chapter}…`,
    `Abriendo ${bookMeta.name}, capítulo ${state.chapter}…`,
    appLang
  )));
  const book = await loadBook(bookMeta.id, appLang);
  if (seq !== renderSeq) return;

  const needVulgate = appLang !== 'fr' && (state.lang === 'bi' || state.lang === 'la');
  const laBook = needVulgate ? await loadLatinBook(bookMeta.id) : null;
  if (seq !== renderSeq) return;

  const chapKey = String(state.chapter);
  const rawVerses = book.chapters?.[chapKey] || [];
  const laRawVerses = laBook?.chapters?.[chapKey] || [];
  const laByVerse = new Map();
  for (const lv of laRawVerses) {
    if (lv && lv.la) laByVerse.set(Number(lv.v), lv.la);
  }

  let verses;
  if (appLang === 'fr') {
    verses = rawVerses.map((item) => ({
      v: item.v,
      text: item.fr || '',
      la: item.la || ''
    }));
  } else if (state.lang === 'la' && laRawVerses.length > 0) {
    verses = laRawVerses.map((item) => ({
      v: item.v,
      text: '',
      la: item.la || ''
    }));
  } else {
    verses = rawVerses.map((item) => ({
      v: item.v,
      text: item.t ?? item.fr ?? '',
      la: item.la || laByVerse.get(Number(item.v)) || ''
    }));
  }

  saveLastBibleReading(bookMeta, state.chapter);

  const frag = document.createDocumentFragment();

  // Navigation & langue
  const controls = el('div', 'module-controls-bar');
  const booksBtn = el('button', 'btn-outline-ios', L('Livres', 'Books', 'Libros', appLang));
  booksBtn.type = 'button';
  booksBtn.addEventListener('click', () => { state.screen = 'books'; renderBible(); });
  controls.appendChild(booksBtn);
  if (chCount > 1) {
    const chapsBtn = el('button', 'btn-outline-ios', L(
      `Chapitres (${chCount})`,
      `Chapters (${chCount})`,
      `Capítulos (${chCount})`,
      appLang
    ));
    chapsBtn.type = 'button';
    chapsBtn.addEventListener('click', () => { state.screen = 'chapters'; renderBible(); });
    controls.appendChild(chapsBtn);
  }

  if (book.hasLatin || bookMeta.hasLatin) {
    const langGroup = el('div', 'missal-lang-switch');
    langGroup.setAttribute('role', 'group');
    langGroup.setAttribute('aria-label', L('Langue du texte biblique', 'Scripture text language', 'Idioma del texto bíblico', appLang));
    [
      { k: 'fr', label: L('Français', 'English', 'Español', appLang) },
      { k: 'bi', label: L('Bilingue', 'Bilingual', 'Bilingüe', appLang) },
      { k: 'la', label: L('Vulgate', 'Latin', 'Latín', appLang) }
    ].forEach((opt) => {
      const active = state.lang === opt.k;
      const lb = el('button', `pill-btn${active ? ' active' : ''}`, opt.label);
      lb.type = 'button';
      lb.setAttribute('aria-pressed', String(active));
      lb.addEventListener('click', () => {
        state.lang = opt.k;
        try { localStorage.setItem(LANG_KEY, opt.k); } catch { /* ignoré */ }
        renderBible();
      });
      langGroup.appendChild(lb);
    });
    controls.appendChild(langGroup);
  }
  frag.appendChild(controls);

  const translationShort = state.lang === 'la'
    ? L('Vulgate clémentine', 'Clementine Vulgate', 'Vulgata Clementina', appLang)
    : L('Traduction Crampon (1923)', 'Douay-Rheims (1899)', 'Biblia Libre Latinoamericano', appLang);
  const psalmVulg = bookMeta.id === 'PSA' ? formatHebrewToVulgatePsalm(state.chapter, appLang) : '';
  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${formatTestamentLabel(bookMeta.testament, appLang)} · ${translationShort}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', L(
    `${bookMeta.name} — ${bookMeta.id === 'PSA' ? 'Psaume' : 'Chapitre'} ${state.chapter}${psalmVulg ? ` (${psalmVulg})` : ''}`,
    `${bookMeta.name} — ${bookMeta.id === 'PSA' ? 'Psalm' : 'Chapter'} ${state.chapter}${psalmVulg ? ` (${psalmVulg})` : ''}`,
    `${bookMeta.name} — ${bookMeta.id === 'PSA' ? 'Salmo' : 'Capítulo'} ${state.chapter}${psalmVulg ? ` (${psalmVulg})` : ''}`,
    appLang
  )));
  sheet.appendChild(createPaperComfortBar({ isOptionalReader: true, lang: appLang }));

  if (needVulgate && !laBook) {
    sheet.appendChild(el('p', 'field-help', L(
      'Texte latin de la Vulgate indisponible hors connexion pour ce livre.',
      'Clementine Vulgate Latin text unavailable offline for this book.',
      'Texto latino de la Vulgata no disponible sin conexión para este libro.',
      appLang
    )));
  }

  let activeVerseBar = null;
  let activeVerseNode = null;
  const openVerseActionBar = (node, item) => {
    if (activeVerseNode === node && activeVerseBar) {
      activeVerseBar.remove();
      activeVerseBar = null;
      activeVerseNode.classList.remove('is-verse-selected');
      activeVerseNode = null;
      return;
    }
    if (activeVerseBar) activeVerseBar.remove();
    if (activeVerseNode) activeVerseNode.classList.remove('is-verse-selected');
    activeVerseNode = node;
    node.classList.add('is-verse-selected');

    const refLabel = `${bookMeta.name} ${state.chapter}, ${item.v}${psalmVulg ? ` (${psalmVulg})` : ''}`;
    const vText = state.lang === 'la' && item.la
      ? item.la
      : (state.lang === 'bi' && item.la ? `${item.text || ''}\n${item.la}` : (item.text || item.la || ''));
    const fullCitation = `« ${vText} » — ${refLabel}`;

    const bar = el('div', 'bible-verse-action-bar');
    const copyBtn = el('button', 'missal-jump-chip', L('Copier', 'Copy', 'Copiar', appLang));
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      try {
        await navigator.clipboard?.writeText(fullCitation);
        hostCallbacks.showToast?.(L('Verset copié ✓', 'Verse copied ✓', 'Versículo copiado ✓', appLang));
      } catch {
        hostCallbacks.showToast?.(refLabel);
      }
    });
    const saveVBtn = el('button', 'missal-jump-chip', L('+ Carnet', '+ Notebook', '+ Cuaderno', appLang));
    saveVBtn.type = 'button';
    saveVBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (saveVBtn.disabled) return;
      saveVBtn.disabled = true;
      try {
        await hostCallbacks.onSaveToCarnet?.({
          title: refLabel,
          content: `${vText}\n\n— ${refLabel}`,
          folder: L('Écriture', 'Scripture', 'Escritura', appLang)
        });
      } finally {
        saveVBtn.disabled = false;
      }
    });
    const shareVBtn = el('button', 'missal-jump-chip', L('Partager', 'Share', 'Compartir', appLang));
    shareVBtn.type = 'button';
    shareVBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: refLabel, text: fullCitation });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard?.writeText(fullCitation);
        hostCallbacks.showToast?.(L('Verset copié pour partage ✓', 'Verse copied to share ✓', 'Versículo copiado para compartir ✓', appLang));
      } catch { /* ignoré */ }
    });
    bar.append(el('span', 'bible-verse-bar-ref', refLabel), copyBtn, saveVBtn, shareVBtn);
    node.insertAdjacentElement('afterend', bar);
    activeVerseBar = bar;
  };

  const versesWrap = el('div', 'bible-verses-wrap');
  for (const item of verses) {
    let rowNode;
    if (state.lang === 'bi' && item.la) {
      const row = el('div', 'bible-bilingual-row bible-verse-interactive');
      row.dataset.verse = String(item.v);
      const vernP = el('p', 'bible-verse-line');
      vernP.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.text || ''));
      const laP = el('p', 'bible-verse-line bible-latin-verse');
      laP.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.la));
      row.append(vernP, laP);
      rowNode = row;
    } else if (state.lang === 'la' && item.la) {
      const p = el('p', 'bible-verse-line bible-latin-verse bible-verse-interactive');
      p.dataset.verse = String(item.v);
      p.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.la));
      rowNode = p;
    } else {
      const p = el('p', 'bible-verse-line bible-verse-interactive');
      p.dataset.verse = String(item.v);
      p.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.text || item.la || ''));
      rowNode = p;
    }
    rowNode.addEventListener('click', () => openVerseActionBar(rowNode, item));
    versesWrap.appendChild(rowNode);
  }
  sheet.appendChild(versesWrap);

  // Actions bas de chapitre (Précédent / Suivant / Ajouter au carnet)
  const navFoot = el('div', 'module-controls-bar');
  if (state.chapter > 1) {
    const prev = el('button', 'btn-outline-ios', L(
      `← Chapitre ${state.chapter - 1}`,
      `← Chapter ${state.chapter - 1}`,
      `← Capítulo ${state.chapter - 1}`,
      appLang
    ));
    prev.type = 'button';
    prev.addEventListener('click', () => { state.chapter -= 1; state.highlightVerse = 0; renderBible(); });
    navFoot.appendChild(prev);
  }
  if (state.chapter < chCount) {
    const next = el('button', 'btn-primary-ios', L(
      `Chapitre ${state.chapter + 1} →`,
      `Chapter ${state.chapter + 1} →`,
      `Capítulo ${state.chapter + 1} →`,
      appLang
    ));
    next.type = 'button';
    next.addEventListener('click', () => { state.chapter += 1; state.highlightVerse = 0; renderBible(); });
    navFoot.appendChild(next);
  }
  const addCarnetBtn = el('button', 'btn-secondary-ios', L(
    '+ Ajouter ce chapitre au Carnet',
    '+ Save chapter to Notebook',
    '+ Guardar capítulo en el Cuaderno',
    appLang
  ));
  addCarnetBtn.type = 'button';
  addCarnetBtn.addEventListener('click', async () => {
    if (addCarnetBtn.disabled) return;
    addCarnetBtn.disabled = true;
    try {
      const bodyText = verses.map((v) => {
        if (state.lang === 'la' && v.la) return `${v.v}. ${v.la}`;
        if (state.lang === 'bi' && v.la) return `${v.v}. ${v.text || ''}\n${v.la}`;
        return `${v.v}. ${v.text || v.la || ''}`;
      }).join('\n');
      const sourceNote = state.lang === 'la'
        ? L('Vulgate clémentine', 'Clementine Vulgate', 'Vulgata Clementina', appLang)
        : state.lang === 'bi'
          ? L('trad. Crampon 1923 & Vulgate', 'Douay-Rheims 1899 & Vulgate', 'Biblia Libre y Vulgata', appLang)
          : L('trad. Chanoine Augustin Crampon, 1923', 'Douay-Rheims Bible, 1899', 'Biblia Libre Latinoamericano', appLang);
      const bibleCredit = L('Sainte Bible', 'Holy Bible', 'Sagrada Biblia', appLang);
      await hostCallbacks.onSaveToCarnet?.({
        title: L(
          `${bookMeta.name}, chapitre ${state.chapter}`,
          `${bookMeta.name}, chapter ${state.chapter}`,
          `${bookMeta.name}, capítulo ${state.chapter}`,
          appLang
        ),
        content: `${bodyText}\n\n— ${bibleCredit} (${sourceNote})`,
        folder: L('Écriture', 'Scripture', 'Escritura', appLang)
      });
    } finally {
      addCarnetBtn.disabled = false;
    }
  });
  navFoot.appendChild(addCarnetBtn);
  sheet.appendChild(navFoot);

  frag.appendChild(sheet);
  container.replaceChildren(frag);
  if (pendingRestoreScrollY !== null) {
    applyScrollRestore(0);
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  if (state.highlightVerse > 0) {
    const target = container.querySelector(`[data-verse="${state.highlightVerse}"]`);
    if (target) {
      target.classList.add('is-highlighted');
      requestAnimationFrame(() => {
        if (!target.isConnected) return;
        const navH = document.querySelector('#view-bible .ios-nav-bar')?.getBoundingClientRect().height || 68;
        const rect = target.getBoundingClientRect();
        const targetY = Math.max(0, window.scrollY + rect.top - navH - 18);
        window.scrollTo({ top: targetY, behavior: 'instant' });
      });
    }
  }
}

const screenScrolls = { books: 0, chapters: 0 };
let pendingRestoreScrollY = null;

export function getBibleHistoryState() {
  return { screen: state.screen, bookId: state.bookId || '', chapter: state.chapter || 1 };
}

function applyScrollRestore(defaultTop = 0) {
  const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : defaultTop;
  pendingRestoreScrollY = null;
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  if (y > 0) {
    requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  }
}

function navigateBibleForward(nextFn) {
  screenScrolls[state.screen] = Math.round(window.scrollY || 0);
  hostCallbacks.onBeforeNav?.();
  nextFn();
  hostCallbacks.onPushHistory?.();
  pendingRestoreScrollY = 0;
  renderBible();
}

async function renderBible() {
  const container = $('bible-content');
  if (!container) return;
  const viewEl = $('view-bible');
  if (viewEl) applyPaperThemeToView(viewEl, isLongReaderPaperEnabled() ? getMissalPaperTheme() : '');
  const seq = ++renderSeq;
  const lang = getLanguage();
  try {
    const idx = await loadIndex(lang);
    if (seq !== renderSeq) return;
    if (state.screen === 'books') {
      renderBooksCatalog(container, idx);
      applyScrollRestore(0);
      return;
    }
    const bookMeta = idx.books.find((b) => b.id === state.bookId) || idx.books[0];
    if (!bookMeta) {
      renderBooksCatalog(container, idx);
      applyScrollRestore(0);
      return;
    }
    if (state.screen === 'chapters') {
      renderChaptersPicker(container, idx, bookMeta);
      applyScrollRestore(0);
    } else {
      await renderChapterReader(container, idx, bookMeta, seq);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('h1', 'prayer-cover-title', L('Sainte Bible', 'Holy Bible', 'Sagrada Biblia', lang)));
    box.appendChild(el('p', 'empty-sub', err?.message || L(
      'Contenu biblique indisponible hors connexion.',
      'Bible content unavailable offline.',
      'Contenido bíblico no disponible sin conexión.',
      lang
    )));
    const retry = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', lang));
    retry.type = 'button';
    retry.addEventListener('click', renderBible);
    box.appendChild(retry);
    container.replaceChildren(box);
  }
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') state.lang = saved;
  } catch {
    // Ignoré
  }
  $('btn-bible-back')?.addEventListener('click', () => {
    if (hostCallbacks.directReturn) {
      hostCallbacks.onExit?.();
      return;
    }
    if (state.screen === 'reader') {
      const curBookMeta = indexCache?.books?.find((b) => b.id === state.bookId);
      if (curBookMeta && getChaptersCount(curBookMeta) <= 1) {
        state.screen = 'books';
        pendingRestoreScrollY = screenScrolls.books || 0;
      } else {
        state.screen = 'chapters';
        pendingRestoreScrollY = screenScrolls.chapters || 0;
      }
      hostCallbacks.onReplaceHistory?.();
      renderBible();
    } else if (state.screen === 'chapters') {
      state.screen = 'books';
      pendingRestoreScrollY = screenScrolls.books || 0;
      hostCallbacks.onReplaceHistory?.();
      renderBible();
    } else {
      hostCallbacks.onExit?.();
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    indexCache = null;
    indexLang = '';
    const view = $('view-bible');
    if (view && !view.classList.contains('hidden')) {
      renderBible();
    }
  });
}

export async function openBible(opts = {}) {
  hostCallbacks = { ...hostCallbacks, ...opts, directReturn: Boolean(opts.returnLabel) };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  if (opts.historySubState) {
    state.screen = opts.historySubState.screen || 'books';
    state.bookId = opts.historySubState.bookId || state.bookId;
    state.chapter = Number(opts.historySubState.chapter) || state.chapter || 1;
    state.highlightVerse = 0;
  } else if (opts.initialBookId) {
    state.bookId = opts.initialBookId;
    state.chapter = Number(opts.initialChapter) || 1;
    state.highlightVerse = Number(opts.initialVerse) || 0;
    state.screen = 'reader';
  } else if (opts.initialRef) {
    try {
      const idx = await loadIndex(getLanguage());
      const ref = parseReference(opts.initialRef, idx.books);
      if (ref) {
        state.bookId = ref.book.id;
        state.chapter = ref.chapter;
        state.highlightVerse = ref.verse;
        state.screen = 'reader';
      } else {
        state.searchQuery = opts.initialRef;
        state.screen = 'books';
      }
    } catch {
      state.screen = 'books';
    }
  } else {
    state.screen = 'books';
  }
  await renderBible();
}
