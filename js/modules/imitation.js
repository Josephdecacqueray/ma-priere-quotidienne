/* =========================================================
   MODULE 6 : L'IMITATION DE JÉSUS-CHRIST (INTÉGRAL)
   - Thomas a Kempis · 4 Livres, 114 chapitres
   - Traduction classique de l'abbé Félicité de Lamennais (1824, domaine public)
   - Chargement paresseux (1 fichier par Livre, 380 Ko au total)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

const INDEX_URL = './data/imitation/index.json';
const LAST_READING_KEY = 'mpq_last_reading_v1';
import { createCollapsibleFilterBar } from '../collapsible-ui.js';

let indexCache = null;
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

async function loadIndex() {
  if (!indexCache) {
    const r = await fetch(INDEX_URL);
    if (!r.ok) throw new Error('Index de L’Imitation indisponible hors connexion.');
    indexCache = await r.json();
  }
  return indexCache;
}

async function loadBook(bookNum) {
  const n = Math.max(1, Math.min(4, Number(bookNum) || 1));
  if (bookCache.has(n)) return bookCache.get(n);
  const r = await fetch(`./data/imitation/book-${n}.json`);
  if (!r.ok) throw new Error('Livre indisponible hors connexion.');
  const data = await r.json();
  bookCache.set(n, data);
  return data;
}

function saveLastImitationReading(bookNum, chap) {
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'imitation',
        id: `${bookNum}-${chap.n}`,
        book: bookNum,
        chapter: chap.n,
        title: `Imitation L.${bookNum} ch.${chap.n}`,
        ts: Date.now()
      })
    );
  } catch {
    // Ignoré
  }
}

function parseImitationRef(raw) {
  const cleaned = norm(raw).replace(/^imitation\s+/, '');
  const m = cleaned.match(/^(?:l(?:ivre)?\.?\s*)?([1-4]|i{1,3}|iv)\s*[,:.\s/-]+(?:ch(?:ap(?:itre)?)?\.?\s*)?(\d{1,2})$/i);
  if (!m) return null;
  const rm = { i: 1, ii: 2, iii: 3, iv: 4 };
  const b = rm[m[1].toLowerCase()] || Number(m[1]);
  const c = Number(m[2]);
  if (b >= 1 && b <= 4 && c >= 1) return { book: b, chapter: c };
  return null;
}

async function downloadAllImitationOffline(statusEl, btn) {
  btn.disabled = true;
  const urls = [INDEX_URL, './data/imitation/book-1.json', './data/imitation/book-2.json', './data/imitation/book-3.json', './data/imitation/book-4.json'];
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
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${urls.length}…`;
    }
    if (failCount === 0) {
      if (statusEl) statusEl.textContent = 'L’Imitation de Jésus-Christ prête pour le mode avion ✓ (4 Livres · ~380 Ko)';
      hostCallbacks.showToast?.('Imitation de Jésus-Christ prête hors connexion ✓');
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = `Téléchargement partiel : ${okCount}/${urls.length} fichiers enregistrés.`;
      hostCallbacks.showToast?.('Téléchargement partiel (vérifiez votre connexion).');
    } else {
      if (statusEl) statusEl.textContent = 'Téléchargement impossible hors connexion.';
      hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
    }
  } finally {
    btn.disabled = false;
  }
}

function renderCatalog(container, idx) {
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', 'Spiritualité classique · 4 Livres · 114 chapitres'));
  hero.appendChild(el('h1', 'prayer-cover-title', 'L’Imitation de Jésus-Christ'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Thomas a Kempis — Traduction française de l’abbé Félicité de Lamennais (1824).'));
  frag.appendChild(hero);

  // Recherche ou saut direct (ex. "3, 5" ou "Eucharistie")
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = 'Ex. 1, 1 ou mot-clé…';
  input.setAttribute('aria-label', 'Rechercher un chapitre dans L’Imitation de Jésus-Christ');
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', 'Aller');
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

  // Onglets des 4 Livres rétractables (fermés par défaut · 3.3)
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Les quatre Livres de L’Imitation');
  let activeBookLabel = `Livre ${state.bookNum}`;
  for (const b of idx.books || []) {
    const act = state.bookNum === b.book;
    if (act) activeBookLabel = b.label;
    const btn = el('button', `pill-btn${act ? ' active' : ''}`, `${b.label} (${b.chapters.length})`);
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
    label: 'Choisir un Livre',
    activeSummary: activeBookLabel,
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const curBook = (idx.books || []).find((b) => b.book === state.bookNum);
  if (curBook && !state.searchQuery.trim()) {
    const desc = el('div', 'info-card');
    desc.appendChild(el('strong', '', `${curBook.label} — ${curBook.subtitle}`));
    desc.appendChild(el('p', 'field-help', `${curBook.chapters.length} chapitres · Lecture méditative et oraison.`));
    frag.appendChild(desc);
  }

  const listWrap = el('div', '');
  renderChaptersList(listWrap, idx);
  frag.appendChild(listWrap);

  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger les 4 Livres (~380 Ko)');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllImitationOffline(dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  frag.appendChild(el('p', 'missal-source-credit', idx.translation || 'Traduction française de l’abbé Félicité de Lamennais (domaine public).'));
  container.replaceChildren(frag);
}

function renderChaptersList(wrap, idx) {
  const q = norm(state.searchQuery);
  const items = [];
  for (const b of idx.books || []) {
    if (!q && b.book !== state.bookNum) continue;
    for (const c of b.chapters || []) {
      const hay = norm(`livre ${b.book} chapitre ${c.n} ${c.title} ${b.subtitle}`);
      if (!q || hay.includes(q)) {
        items.push({ book: b.book, bookLabel: b.label, ...c });
      }
    }
  }

  wrap.replaceChildren();
  if (items.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucun chapitre ne correspond à cette recherche.'));
    return;
  }

  const grid = el('div', 'module-grid');
  for (const it of items) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.imitChap = `${it.book}-${it.n}`;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', `${it.bookLabel} · Ch. ${it.n}`));
    head.appendChild(el('span', 'missal-badge-pill', `${it.parasCount} §`));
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
  container.replaceChildren(el('p', 'empty-sub', 'Ouverture du chapitre…'));
  let bookData;
  try {
    bookData = await loadBook(state.bookNum);
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', 'Livre indisponible hors connexion'));
    box.appendChild(el('p', 'field-help', err?.message || 'Téléchargez les 4 Livres depuis le sommaire pour le mode avion.'));
    const retryBtn = el('button', 'btn-primary-soft', 'Réessayer');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderImitation());
    const backBtn = el('button', 'btn-outline-ios', '← Retour au sommaire');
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

  // Compute flat prev/next across all 4 books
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

  const saveBtn = el('button', 'btn-outline-ios btn-compact-ios', '+ Carnet');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', async () => {
    if (saveBtn.disabled) return;
    saveBtn.disabled = true;
    try {
      const body = (chap.paragraphs || []).join('\n\n');
      await hostCallbacks.onSaveToCarnet?.({
        title: `Imitation ${bookData.label}, ch. ${chap.n} — ${chap.title}`,
        content: `${body}\n\n— Thomas a Kempis, L’Imitation de Jésus-Christ (trad. Lamennais)`,
        folder: 'Lectures'
      });
    } finally {
      saveBtn.disabled = false;
    }
  });
  topBar.appendChild(saveBtn);
  frag.appendChild(topBar);

  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${bookData.label} · Chapitre ${chap.n}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', chap.title));

  for (const p of chap.paragraphs || []) {
    const isSpeaker = /^(?:J[ÉE]SUS-CHRIST|LE\s+DISCIPLE|PRI[ÈE]RE|VOIX\s+DU\s+BIEN-AIM[ÉE])\s*[:.]?$/i.test(p.trim());
    if (isSpeaker) {
      sheet.appendChild(el('div', 'summa-section-tag', p));
    } else {
      sheet.appendChild(el('p', 'missal-body-text missal-para', p));
    }
  }

  if (Array.isArray(chap.reflection) && chap.reflection.length > 0) {
    const refSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', 'Réflexion (abbé de Lamennais)'));
    refSec.appendChild(h2);
    for (const r of chap.reflection) {
      refSec.appendChild(el('p', 'missal-body-text missal-para missal-col-latin', r));
    }
    sheet.appendChild(refSec);
  }

  const navBottom = el('div', 'module-controls-bar');
  if (prevRef) {
    const pb = el('button', 'btn-outline-ios btn-compact-ios', `‹ L.${prevRef.book} Ch.${prevRef.n}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.bookNum = prevRef.book;
      state.chapterNum = prevRef.n;
      renderImitation();
    });
    navBottom.appendChild(pb);
  }
  if (nextRef) {
    const nb = el('button', 'btn-primary-soft btn-compact-ios', `L.${nextRef.book} Ch.${nextRef.n} ›`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.bookNum = nextRef.book;
      state.chapterNum = nextRef.n;
      renderImitation();
    });
    navBottom.appendChild(nb);
  }
  sheet.appendChild(navBottom);
  sheet.appendChild(el('p', 'missal-source-credit', 'Thomas a Kempis, L’Imitation de Jésus-Christ — Traduction de l’abbé Félicité de Lamennais (1824, domaine public).'));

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
  const seq = ++renderSeq;
  try {
    const idx = await loadIndex();
    if (seq !== renderSeq) return;
    const backLbl = $('imitation-back-label');
    if (backLbl && !hostCallbacks.directReturn) {
      if (!backLbl.dataset.rootLabel) backLbl.dataset.rootLabel = backLbl.textContent || 'Bibliothèque';
      backLbl.textContent = state.screen === 'reader' ? 'Sommaire' : backLbl.dataset.rootLabel;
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
    box.appendChild(el('strong', '', 'L’Imitation de Jésus-Christ indisponible'));
    box.appendChild(el('p', 'field-help', err?.message || 'Erreur de chargement.'));
    const retryBtn = el('button', 'btn-outline-ios', 'Réessayer');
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
