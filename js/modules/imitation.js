/* =========================================================
   MODULE 6 : L'IMITATION DE JÉSUS-CHRIST (INTÉGRAL)
   - Thomas a Kempis · 4 Livres (FR: 114 ch., EN: 114 ch., ES: 119 ch.)
   - FR : abbé Félicité de Lamennais (1824) · EN : William Benham · ES : Fray Luis de Granada
   - Chargement paresseux (1 fichier par Livre)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { createCollapsibleFilterBar } from '../collapsible-ui.js';
import {
  applyPaperThemeToView,
  createPaperComfortBar,
  getMissalPaperTheme,
  isLongReaderPaperEnabled
} from './missal-paper-mode.js';
import { t, L, getLanguage, getLocaleCode } from '../i18n.js';

const LAST_READING_KEY = 'mpq_last_reading_v1';

let indexCache = null;
let indexLang = '';
const bookCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  onSaveToCarnet: async () => {},
  showToast: () => {}
};

const state = {
  screen: 'catalog', // 'catalog' | 'reader'
  bookNum: 1,
  chapterNum: 1,
  searchQuery: ''
};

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

function getImitIndexUrl(lang = getLanguage()) {
  return lang === 'fr' ? './data/imitation/index.json' : `./data/i18n/${lang}/imitation/index.json`;
}

function getImitBookUrl(bookNum, lang = getLanguage()) {
  const n = Math.max(1, Math.min(4, Number(bookNum) || 1));
  return lang === 'fr' ? `./data/imitation/book-${n}.json` : `./data/i18n/${lang}/imitation/book-${n}.json`;
}

async function loadIndex(lang = getLanguage()) {
  if (indexCache && indexLang === lang) return indexCache;
  const r = await fetch(getImitIndexUrl(lang));
  if (!r.ok) {
    throw new Error(L(
      'Index de L’Imitation indisponible hors connexion.',
      'Imitation of Christ index unavailable offline.',
      'Índice de La Imitación no disponible sin conexión.',
      lang
    ));
  }
  indexCache = await r.json();
  indexLang = lang;
  return indexCache;
}

async function loadBook(bookNum, lang = getLanguage()) {
  const n = Math.max(1, Math.min(4, Number(bookNum) || 1));
  const cacheKey = `${lang}:${n}`;
  if (bookCache.has(cacheKey)) return bookCache.get(cacheKey);
  const r = await fetch(getImitBookUrl(n, lang));
  if (!r.ok) {
    throw new Error(L(
      'Livre indisponible hors connexion.',
      'Book unavailable offline.',
      'Libro no disponible sin conexión.',
      lang
    ));
  }
  const data = await r.json();
  bookCache.set(cacheKey, data);
  return data;
}

function saveLastImitationReading(bookNum, chap) {
  const lang = getLanguage();
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'imitation',
        id: `${bookNum}-${chap.n}`,
        book: bookNum,
        chapter: chap.n,
        title: L(
          `Imitation L.${bookNum} ch.${chap.n}`,
          `Imitation Bk.${bookNum} ch.${chap.n}`,
          `Imitación L.${bookNum} cap.${chap.n}`,
          lang
        ),
        ts: Date.now()
      })
    );
  } catch {
    // Ignoré
  }
}

function parseImitationRef(raw) {
  const cleaned = norm(raw).replace(/^(?:l['’]|la\s+|the\s+)?imita(?:tion|cion)(?:\s+de\s+(?:jesus[- ]christ|cristo)|\s+of\s+christ)?\s*/i, '');
  const m = cleaned.match(/^(?:(?:l(?:ivre|ibro)?|b(?:ook|k))\.?\s*)?([1-4]|i{1,3}|iv)\s*[,:.\s/-]+(?:(?:ch(?:ap(?:itre|ter)?)?|cap(?:itulo)?)\.?\s*)?(\d{1,2})$/i);
  if (!m) return null;
  const rm = { i: 1, ii: 2, iii: 3, iv: 4 };
  const b = rm[m[1].toLowerCase()] || Number(m[1]);
  const c = Number(m[2]);
  if (b >= 1 && b <= 4 && c >= 1) return { book: b, chapter: c };
  return null;
}

async function downloadAllImitationOffline(booksCount, statusEl, btn) {
  const lang = getLanguage();
  const count = Math.max(1, Number(booksCount) || 4);
  btn.disabled = true;
  const urls = [getImitIndexUrl(lang)];
  for (let i = 1; i <= count; i += 1) {
    urls.push(getImitBookUrl(i, lang));
  }
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  try {
    for (const u of urls) {
      try {
        const resp = await fetch(u);
        if (resp && resp.ok) okCount += 1;
        else failCount += 1;
      } catch {
        failCount += 1;
      }
      done += 1;
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement hors ligne : ${done} / ${urls.length}…`,
          `Offline download: ${done} / ${urls.length}…`,
          `Descarga sin conexión: ${done} / ${urls.length}…`,
          lang
        );
      }
    }
    if (failCount === 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `L’Imitation de Jésus-Christ prête pour le mode avion ✓ (${count} Livres · ~380 Ko)`,
          `The Imitation of Christ ready for offline mode ✓ (${count} Books · ~340 KB)`,
          `La Imitación de Cristo lista para el modo sin conexión ✓ (${count} Libros · ~310 KB)`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Imitation de Jésus-Christ prête hors connexion ✓',
        'Imitation of Christ ready offline ✓',
        'Imitación de Cristo lista sin conexión ✓',
        lang
      ));
    } else if (okCount > 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `Téléchargement partiel : ${okCount}/${urls.length} fichiers enregistrés.`,
          `Partial download: ${okCount}/${urls.length} files saved.`,
          `Descarga parcial: ${okCount}/${urls.length} archivos guardados.`,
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

function renderCatalog(container, idx) {
  const lang = getLanguage();
  const books = idx.books || [];
  const booksCount = books.length || 4;
  const totalChapters = Number(idx.chaptersCount) || books.reduce((sum, b) => sum + (b.chapters?.length || 0), 0);

  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', L(
    `Spiritualité classique · ${booksCount} Livres · ${totalChapters} chapitres`,
    `Classic Spirituality · ${booksCount} Books · ${totalChapters} chapters`,
    `Espiritualidad clásica · ${booksCount} Libros · ${totalChapters} capítulos`,
    lang
  )));
  hero.appendChild(el('h1', 'prayer-cover-title', idx.title || L(
    'L’Imitation de Jésus-Christ',
    'The Imitation of Christ',
    'La Imitación de Cristo',
    lang
  )));
  hero.appendChild(el('p', 'lp-intro-subtitle', L(
    'Thomas a Kempis — Traduction française de l’abbé Félicité de Lamennais (1824).',
    'Thomas à Kempis — English translation by William Benham (public domain).',
    'Tomás de Kempis — Traducción clásica de Fray Luis de Granada (dominio público).',
    lang
  )));
  frag.appendChild(hero);

  // Recherche ou saut direct (ex. "3, 5" ou "Eucharistie")
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = L('Ex. 1, 1 ou mot-clé…', 'E.g. 1, 1 or keyword…', 'P. ej. 1, 1 o palabra clave…', lang);
  input.setAttribute('aria-label', L(
    'Rechercher un chapitre dans L’Imitation de Jésus-Christ',
    'Search a chapter in The Imitation of Christ',
    'Buscar un capítulo en La Imitación de Cristo',
    lang
  ));
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', L('Aller', 'Go', 'Ir', lang));
  goBtn.type = 'submit';
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    renderChaptersList(listWrap, idx);
  });
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const ref = parseImitationRef(input.value);
    if (ref) {
      state.bookNum = ref.book;
      state.chapterNum = ref.chapter;
      state.screen = 'reader';
      renderImitation();
      return;
    }
    renderChaptersList(listWrap, idx);
  });
  searchForm.append(input, goBtn);
  frag.appendChild(searchForm);

  // Accès méditatif : ouvrir un chapitre au hasard (tradition de lecture spirituelle de L'Imitation)
  const randomRow = el('div', 'module-controls-bar');
  const randomBtn = el('button', 'btn-secondary-ios', L(
    '✦ Ouvrir un chapitre au hasard',
    '✦ Open a random chapter',
    '✦ Abrir un capítulo al azar',
    lang
  ));
  randomBtn.type = 'button';
  randomBtn.dataset.imitRandom = '1';
  randomBtn.addEventListener('click', () => {
    const allC = [];
    for (const b of books) {
      for (const c of b.chapters || []) allC.push({ book: b.book, n: c.n });
    }
    if (!allC.length) return;
    const pick = allC[Math.floor(Math.random() * allC.length)];
    catalogScrollY = Math.round(window.scrollY || 0);
    hostCallbacks.onBeforeNav?.();
    state.bookNum = pick.book;
    state.chapterNum = pick.n;
    state.screen = 'reader';
    hostCallbacks.onPushHistory?.();
    pendingRestoreScrollY = 0;
    renderImitation();
  });
  randomRow.appendChild(randomBtn);
  frag.appendChild(randomRow);

  // Onglets des 4 Livres rétractables (fermés par défaut · 3.3)
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', L(
    'Les quatre Livres de L’Imitation',
    'The four Books of The Imitation',
    'Los cuatro Libros de La Imitación',
    lang
  ));
  let activeBookLabel = L(`Livre ${state.bookNum}`, `Book ${state.bookNum}`, `Libro ${state.bookNum}`, lang);
  for (const b of books) {
    const act = state.bookNum === b.book;
    if (act) activeBookLabel = b.label;
    const btn = el('button', `pill-btn${act ? ' active' : ''}`, `${b.label} (${(b.chapters || []).length})`);
    btn.type = 'button';
    btn.dataset.imitBook = String(b.book);
    btn.setAttribute('aria-pressed', String(act));
    btn.addEventListener('click', () => {
      state.bookNum = b.book;
      renderImitation();
    });
    pills.appendChild(btn);
  }
  const filterBar = createCollapsibleFilterBar({
    label: L('Choisir un Livre', 'Choose a Book', 'Elegir un Libro', lang),
    activeSummary: activeBookLabel,
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const curBook = books.find((b) => b.book === state.bookNum);
  if (curBook && !state.searchQuery.trim()) {
    const desc = el('div', 'info-card');
    desc.appendChild(el('strong', '', `${curBook.label} — ${curBook.subtitle}`));
    desc.appendChild(el('p', 'field-help', L(
      `${(curBook.chapters || []).length} chapitres · Lecture méditative et oraison.`,
      `${(curBook.chapters || []).length} chapters · Meditative reading and prayer.`,
      `${(curBook.chapters || []).length} capítulos · Lectura meditativa y oración.`,
      lang
    )));
    frag.appendChild(desc);
  }

  const listWrap = el('div', '');
  renderChaptersList(listWrap, idx);
  frag.appendChild(listWrap);

  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L(
    `Mode avion : télécharger les ${booksCount} Livres (~380 Ko)`,
    `Offline mode: download all ${booksCount} Books (~340 KB)`,
    `Modo sin conexión: descargar los ${booksCount} Libros (~310 KB)`,
    lang
  ));
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllImitationOffline(booksCount, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  frag.appendChild(el('p', 'missal-source-credit', idx.translation || L(
    'Traduction française de l’abbé Félicité de Lamennais (domaine public).',
    'English translation by William Benham (public domain).',
    'Traducción clásica de Fray Luis de Granada (dominio público).',
    lang
  )));
  container.replaceChildren(frag);
}

function renderChaptersList(wrap, idx) {
  const lang = getLanguage();
  const q = norm(state.searchQuery);
  const items = [];
  for (const b of idx.books || []) {
    if (!q && b.book !== state.bookNum) continue;
    for (const c of b.chapters || []) {
      const hay = norm(`livre book libro ${b.book} ${b.label} chapitre chapter capitulo ${c.n} ${c.title} ${b.subtitle}`);
      if (!q || hay.includes(q)) {
        items.push({ book: b.book, bookLabel: b.label, ...c });
      }
    }
  }

  wrap.replaceChildren();
  if (items.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', L(
      'Aucun chapitre ne correspond à cette recherche.',
      'No chapter matches this search.',
      'Ningún capítulo coincide con esta búsqueda.',
      lang
    )));
    return;
  }

  const chAbbr = L('Ch.', 'Ch.', 'Cap.', lang);
  const grid = el('div', 'module-grid');
  for (const it of items) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.imitChap = `${it.book}-${it.n}`;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', `${it.bookLabel} · ${chAbbr} ${it.n}`));
    if (Number.isFinite(it.parasCount) && it.parasCount > 0) {
      head.appendChild(el('span', 'missal-badge-pill', `${it.parasCount} §`));
    }
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', it.title));
    card.addEventListener('click', () => {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      state.bookNum = it.book;
      state.chapterNum = it.n;
      state.screen = 'reader';
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderImitation();
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

async function renderChapterReader(container, idx, seq) {
  const lang = getLanguage();
  container.replaceChildren(el('p', 'empty-sub', L(
    'Ouverture du chapitre…',
    'Opening chapter…',
    'Abriendo el capítulo…',
    lang
  )));
  let bookData;
  try {
    bookData = await loadBook(state.bookNum, lang);
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', L(
      'Livre indisponible hors connexion',
      'Book unavailable offline',
      'Libro no disponible sin conexión',
      lang
    )));
    box.appendChild(el('p', 'field-help', err?.message || L(
      'Téléchargez les 4 Livres depuis le sommaire pour le mode avion.',
      'Download all 4 Books from the contents screen for offline mode.',
      'Descarga los 4 Libros desde el índice para el modo sin conexión.',
      lang
    )));
    const retryBtn = el('button', 'btn-primary-soft', L('Réessayer', 'Retry', 'Reintentar', lang));
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderImitation());
    const backBtn = el('button', 'btn-outline-ios', L('← Retour au sommaire', '← Back to contents', '← Volver al índice', lang));
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      state.screen = 'catalog';
      renderImitation();
    });
    box.append(retryBtn, backBtn);
    container.replaceChildren(box);
    return;
  }
  if (seq !== renderSeq) return;

  const chaps = bookData.chapters || [];
  let cIdx = chaps.findIndex((c) => c.n === state.chapterNum);
  if (cIdx < 0) cIdx = state.chapterNum > chaps.length ? Math.max(0, chaps.length - 1) : 0;
  const chap = chaps[cIdx];
  if (!chap) return;
  state.chapterNum = chap.n;
  saveLastImitationReading(state.bookNum, chap);

  // Compute flat prev/next dynamically across all books
  const allFlat = [];
  for (const b of idx.books || []) {
    for (const c of b.chapters || []) allFlat.push({ book: b.book, n: c.n });
  }
  const flatIdx = allFlat.findIndex((x) => x.book === state.bookNum && x.n === chap.n);
  const prevRef = flatIdx > 0 ? allFlat[flatIdx - 1] : null;
  const nextRef = flatIdx >= 0 && flatIdx + 1 < allFlat.length ? allFlat[flatIdx + 1] : null;

  const frag = document.createDocumentFragment();
  const topBar = el('div', 'module-controls-bar');
  const sumBtn = el('button', 'btn-outline-ios btn-compact-ios', `← ${bookData.label}`);
  sumBtn.type = 'button';
  sumBtn.addEventListener('click', () => {
    state.screen = 'catalog';
    renderImitation();
  });
  topBar.appendChild(sumBtn);

  const saveBtn = el('button', 'btn-outline-ios btn-compact-ios', L('+ Carnet', '+ Notebook', '+ Cuaderno', lang));
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', async () => {
    if (saveBtn.disabled) return;
    saveBtn.disabled = true;
    try {
      const body = (chap.paragraphs || []).join('\n\n');
      const attribution = L(
        '— Thomas a Kempis, L’Imitation de Jésus-Christ (trad. Lamennais)',
        '— Thomas à Kempis, The Imitation of Christ (trans. William Benham)',
        '— Tomás de Kempis, La Imitación de Cristo (trad. Fray Luis de Granada)',
        lang
      );
      await hostCallbacks.onSaveToCarnet?.({
        title: L(
          `Imitation ${bookData.label}, ch. ${chap.n} — ${chap.title}`,
          `Imitation ${bookData.label}, ch. ${chap.n} — ${chap.title}`,
          `Imitación ${bookData.label}, cap. ${chap.n} — ${chap.title}`,
          lang
        ),
        content: `${body}\n\n${attribution}`,
        folder: L('Lectures', 'Readings', 'Lecturas', lang)
      });
    } finally {
      saveBtn.disabled = false;
    }
  });
  topBar.appendChild(saveBtn);
  frag.appendChild(topBar);

  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${bookData.label} · ${L('Chapitre', 'Chapter', 'Capítulo', lang)} ${chap.n}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', chap.title));
  sheet.appendChild(createPaperComfortBar({ isOptionalReader: true, lang }));

  for (const p of chap.paragraphs || []) {
    const trimmed = String(p || '').trim();
    const isSpeaker =
      /^(?:J[ÉE]SUS-CHRIST|LE\s+DISCIPLE|PRI[ÈE]RE|VOIX\s+DU\s+BIEN-AIM[ÉE]|JESUS\s+CHRIST|THE\s+DISCIPLE|THE\s+VOICE\s+OF\s+CHRIST|PRAYER|CRISTO|EL\s+DISC[ÍI]PULO|ORACI[ÓO]N)\s*[:.]?$/i.test(trimmed) ||
      (trimmed.length <= 80 && /^A\s+PRAYER\b/.test(trimmed) && trimmed === trimmed.toUpperCase());
    if (isSpeaker) {
      sheet.appendChild(el('div', 'summa-section-tag', p));
    } else {
      sheet.appendChild(el('p', 'missal-body-text missal-para', p));
    }
  }

  if (Array.isArray(chap.reflection) && chap.reflection.length > 0) {
    const refSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', L('Réflexion (abbé de Lamennais)', 'Reflection', 'Reflexión', lang)));
    refSec.appendChild(h2);
    for (const r of chap.reflection) {
      refSec.appendChild(el('p', 'missal-body-text missal-para missal-col-latin', r));
    }
    sheet.appendChild(refSec);
  }

  const bkAbbr = L('L.', 'Bk.', 'L.', lang);
  const chAbbr = L('Ch.', 'Ch.', 'Cap.', lang);
  const navBottom = el('div', 'module-controls-bar');
  if (prevRef) {
    const pb = el('button', 'btn-outline-ios btn-compact-ios', `‹ ${bkAbbr}${prevRef.book} ${chAbbr}${prevRef.n}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.bookNum = prevRef.book;
      state.chapterNum = prevRef.n;
      renderImitation();
    });
    navBottom.appendChild(pb);
  }
  if (nextRef) {
    const nb = el('button', 'btn-primary-soft btn-compact-ios', `${bkAbbr}${nextRef.book} ${chAbbr}${nextRef.n} ›`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.bookNum = nextRef.book;
      state.chapterNum = nextRef.n;
      renderImitation();
    });
    navBottom.appendChild(nb);
  }
  sheet.appendChild(navBottom);
  sheet.appendChild(el('p', 'missal-source-credit', L(
    'Thomas a Kempis, L’Imitation de Jésus-Christ — Traduction de l’abbé Félicité de Lamennais (1824, domaine public).',
    'Thomas à Kempis, The Imitation of Christ — English translation by William Benham (public domain).',
    'Tomás de Kempis, La Imitación de Cristo — Traducción clásica de Fray Luis de Granada (dominio público).',
    lang
  )));

  frag.appendChild(sheet);
  container.replaceChildren(frag);
  applyScrollRestore(0);
}

let catalogScrollY = 0;
let pendingRestoreScrollY = null;

export function getImitationHistoryState() {
  return { screen: state.screen, bookNum: state.bookNum, chapterNum: state.chapterNum };
}

function applyScrollRestore(defaultTop = 0) {
  const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : defaultTop;
  pendingRestoreScrollY = null;
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  if (y > 0) {
    requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  }
}

async function renderImitation() {
  const container = $('imitation-content');
  if (!container) return;
  const viewEl = $('view-imitation');
  if (viewEl) applyPaperThemeToView(viewEl, isLongReaderPaperEnabled() ? getMissalPaperTheme() : '');
  const seq = ++renderSeq;
  const lang = getLanguage();
  try {
    const idx = await loadIndex(lang);
    if (seq !== renderSeq) return;
    const backLbl = $('imitation-back-label');
    if (backLbl && !hostCallbacks.directReturn) {
      if (!backLbl.dataset.rootLabel) backLbl.dataset.rootLabel = backLbl.textContent || t('nav.library', null, lang);
      const rawRoot = backLbl.dataset.rootLabel;
      const localizedRoot = /^(?:Bibliothèque|Library|Biblioteca)$/i.test(rawRoot)
        ? t('nav.library', null, lang)
        : /^(?:Accueil|Home|Inicio)$/i.test(rawRoot)
          ? t('nav.home', null, lang)
          : rawRoot;
      backLbl.textContent = state.screen === 'reader'
        ? L('Sommaire', 'Contents', 'Índice', lang)
        : localizedRoot;
    }
    if (state.screen === 'reader') {
      await renderChapterReader(container, idx, seq);
    } else {
      renderCatalog(container, idx);
      applyScrollRestore(0);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', L(
      'L’Imitation de Jésus-Christ indisponible',
      'The Imitation of Christ unavailable',
      'La Imitación de Cristo no disponible',
      lang
    )));
    box.appendChild(el('p', 'field-help', err?.message || L('Erreur de chargement.', 'Loading error.', 'Error de carga.', lang)));
    const retryBtn = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', lang));
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderImitation());
    box.appendChild(retryBtn);
    container.replaceChildren(box);
  }
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-imitation-back')?.addEventListener('click', () => {
    if (hostCallbacks.directReturn) {
      hostCallbacks.onExit?.();
      return;
    }
    if (state.screen === 'reader') {
      state.screen = 'catalog';
      pendingRestoreScrollY = catalogScrollY || 0;
      hostCallbacks.onReplaceHistory?.();
      renderImitation();
    } else {
      hostCallbacks.onExit?.();
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    indexCache = null;
    indexLang = '';
    const view = $('view-imitation');
    if (view && !view.classList.contains('hidden')) {
      renderImitation();
    }
  });
}

export async function openImitation(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onSaveToCarnet: opts.onSaveToCarnet || hostCallbacks.onSaveToCarnet,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    showToast: opts.showToast || hostCallbacks.showToast,
    directReturn: Boolean(opts.returnLabel)
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;

  if (opts.historySubState) {
    state.screen = opts.historySubState.screen || 'catalog';
    state.bookNum = Math.max(1, Math.min(4, Number(opts.historySubState.bookNum) || state.bookNum || 1));
    state.chapterNum = Math.max(1, Number(opts.historySubState.chapterNum) || state.chapterNum || 1);
  } else if (opts.initialBook) {
    state.bookNum = Math.max(1, Math.min(4, Number(opts.initialBook) || 1));
    state.chapterNum = Math.max(1, Number(opts.initialChapter) || 1);
    state.screen = 'reader';
  } else if (opts.initialRef) {
    const ref = parseImitationRef(opts.initialRef);
    if (ref) {
      state.bookNum = ref.book;
      state.chapterNum = ref.chapter;
      state.screen = 'reader';
    } else {
      state.searchQuery = String(opts.initialRef);
      state.screen = 'catalog';
    }
  } else {
    state.screen = 'catalog';
  }

  await renderImitation();
}
