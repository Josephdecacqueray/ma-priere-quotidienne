/* =========================================================
   MODULE 1 : SAINTE BIBLE COMPLÈTE (73 LIVRES · AT & NT)
   - Traduction Chanoine Augustin Crampon (1923, domaine public)
   - Option bilingue / latin avec la Vulgate clémentine
   - Chargement 100 % paresseux (1 fichier JSON par livre)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

const INDEX_URL = './data/bible/index.json';
const LANG_KEY = 'mpq_bible_lang_mode';
import { createCollapsibleFilterBar } from '../collapsible-ui.js';
const LAST_READING_KEY = 'mpq_last_reading_v1';

let indexCache = null;
const bookCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  onSaveToCarnet: async () => {},
  showToast: () => {}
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
    if (!r.ok) throw new Error('Index biblique indisponible hors connexion.');
    indexCache = await r.json();
  }
  return indexCache;
}

async function loadBook(bookId) {
  if (bookCache.has(bookId)) return bookCache.get(bookId);
  const r = await fetch(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
  if (!r.ok) throw new Error('Livre biblique indisponible hors connexion.');
  const data = await r.json();
  bookCache.set(bookId, data);
  return data;
}

function saveLastBibleReading(bookMeta, chapter) {
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'bible',
        id: bookMeta.id,
        chapter,
        title: `${bookMeta.name}, ch. ${chapter}`,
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
  const m = q.match(/^([1-3]?\s*[a-z]+(?:\s+[a-z]+){0,4})\s+(\d+)(?:[,:.\s]+(\d+)(?:\s*[-–]\s*\d+)?)?$/);
  if (!m) {
    const exactBook = books.find((b) => norm(b.name) === q || norm(b.short) === q || (b.aliases || []).some((a) => norm(a) === q));
    if (exactBook) return { book: exactBook, chapter: 1, verse: 0 };
    const found = books.find((b) => norm(b.name).includes(q));
    return found ? { book: found, chapter: 1, verse: 0 } : null;
  }
  const bq = m[1].replace(/\s+/g, '');
  const chap = Math.max(1, Number(m[2]) || 1);
  const verse = Number(m[3]) || 0;
  // Passe 1 : correspondance exacte (évite que « Es 53, 1 » matche « Esdras » avant « Isaïe »)
  let found = books.find((b) => {
    const candidates = [b.id, b.short, b.name, ...(b.aliases || [])].map((x) => norm(x).replace(/\s+/g, ''));
    return candidates.includes(bq);
  });
  // Passe 2 : préfixe uniquement si aucun match exact
  if (!found) {
    found = books.find((b) => {
      const candidates = [b.id, b.short, b.name, ...(b.aliases || [])].map((x) => norm(x).replace(/\s+/g, ''));
      return candidates.some((c) => c.startsWith(bq));
    });
  }
  if (!found) return null;
  return {
    book: found,
    chapter: Math.min(found.chaptersCount || 1, chap),
    verse
  };
}

async function downloadAllBibleOffline(books, statusEl, btn) {
  if (!books?.length) return;
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  const urls = [INDEX_URL, ...books.map((b) => `./data/bible/books/${encodeURIComponent(b.id)}.json`)];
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
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${total} livres…`;
    }
    if (failCount === 0) {
      if (statusEl) statusEl.textContent = `Sainte Bible complète prête pour le mode avion ✓ (${books.length} livres)`;
      hostCallbacks.showToast?.('Sainte Bible prête pour le mode avion ✓');
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = `Téléchargement partiel : ${okCount}/${total} fichiers enregistrés (${failCount} indisponibles).`;
      hostCallbacks.showToast?.('Téléchargement partiel (vérifiez votre connexion).');
    } else {
      if (statusEl) statusEl.textContent = 'Téléchargement impossible hors connexion.';
      hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
    }
  } finally {
    btn.disabled = false;
  }
}

function renderBooksCatalog(container, idx) {
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', 'Écriture Sainte · 73 livres canoniques'));
  hero.appendChild(el('h1', 'prayer-cover-title', 'Sainte Bible'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Ancien et Nouveau Testament — Traduction du chanoine Augustin Crampon (1923) & Vulgate clémentine.'));
  frag.appendChild(hero);

  // Barre de recherche / saut par référence
  const searchRow = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = 'Ex. Jn 3, 16 · Ps 51…';
  input.setAttribute('aria-label', 'Rechercher un livre ou une référence biblique');
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', 'Aller');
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
      hostCallbacks.showToast?.('Référence non reconnue (ex. Jn 3, 16 ou Ps 50).');
    }
  });
  searchRow.append(input, goBtn);
  frag.appendChild(searchRow);

  // Filtres rapides rétractables (fermés par défaut · 3.3)
  const filterOpts = [
    { id: 'all', label: `Tous (${idx.books.length})`, short: '' },
    { id: 'AT', label: 'Ancien Testament (46)', short: 'AT' },
    { id: 'NT', label: 'Nouveau Testament (27)', short: 'NT' },
    { id: 'gospels', label: 'Évangiles & Psaumes', short: 'Évangiles' }
  ];
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Filtrer par Testament');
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
    label: 'Filtrer les livres',
    activeSummary: activeOpt?.short || '',
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const listWrap = el('div', '');
  renderBooksListOnly(listWrap, idx);
  frag.appendChild(listWrap);

  // Téléchargement hors ligne à la carte
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger les 73 livres (~9,3 Mo)');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllBibleOffline(idx.books, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
}

function renderBooksListOnly(wrap, idx) {
  const q = norm(state.searchQuery);
  const filtered = (idx.books || []).filter((b) => {
    if (state.filter === 'AT' && b.testament !== 'AT') return false;
    if (state.filter === 'NT' && b.testament !== 'NT') return false;
    if (state.filter === 'gospels' && !['PSA', 'MAT', 'MRK', 'LUK', 'JHN'].includes(b.id)) return false;
    if (!q) return true;
    const hay = norm(`${b.name} ${b.short} ${b.group} ${(b.aliases || []).join(' ')}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucun livre ne correspond à cette recherche.'));
    return;
  }

  const grid = el('div', 'module-grid');
  for (const b of filtered) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.bibleBook = b.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', b.name));
    head.appendChild(el('span', 'missal-badge-pill', `${b.chaptersCount} ch.`));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${b.testament === 'AT' ? 'Ancien Testament' : 'Nouveau Testament'} · ${b.group}`));
    card.addEventListener('click', () => {
      navigateBibleForward(() => {
        state.bookId = b.id;
        state.chapter = 1;
        state.highlightVerse = 0;
        state.screen = b.chaptersCount > 1 ? 'chapters' : 'reader';
      });
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

function renderChaptersPicker(container, idx, bookMeta) {
  const frag = document.createDocumentFragment();
  const topBar = el('div', 'module-controls-bar');
  const allBtn = el('button', 'btn-outline-ios', '← Tous les livres');
  allBtn.type = 'button';
  allBtn.addEventListener('click', () => {
    state.screen = 'books';
    renderBible();
  });
  topBar.appendChild(allBtn);
  frag.appendChild(topBar);

  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', `${bookMeta.testament === 'AT' ? 'Ancien Testament' : 'Nouveau Testament'} · ${bookMeta.group}`));
  hero.appendChild(el('h1', 'prayer-cover-title', bookMeta.name));
  hero.appendChild(el('p', 'lp-intro-subtitle', `Choisissez un chapitre (1 à ${bookMeta.chaptersCount}).`));
  frag.appendChild(hero);

  const grid = el('div', 'module-chip-grid');
  for (let c = 1; c <= bookMeta.chaptersCount; c += 1) {
    const btn = el('button', `module-num-btn${c === state.chapter ? ' active' : ''}`, String(c));
    btn.type = 'button';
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
  container.replaceChildren(el('p', 'empty-sub', `Ouverture de ${bookMeta.name}, chapitre ${state.chapter}…`));
  const book = await loadBook(bookMeta.id);
  if (seq !== renderSeq) return;
  const verses = book.chapters?.[String(state.chapter)] || [];
  saveLastBibleReading(bookMeta, state.chapter);

  const frag = document.createDocumentFragment();

  // Navigation & langue
  const controls = el('div', 'module-controls-bar');
  const booksBtn = el('button', 'btn-outline-ios', 'Livres');
  booksBtn.type = 'button';
  booksBtn.addEventListener('click', () => { state.screen = 'books'; renderBible(); });
  controls.appendChild(booksBtn);
  if ((bookMeta.chaptersCount || 1) > 1) {
    const chapsBtn = el('button', 'btn-outline-ios', `Chapitres (${bookMeta.chaptersCount})`);
    chapsBtn.type = 'button';
    chapsBtn.addEventListener('click', () => { state.screen = 'chapters'; renderBible(); });
    controls.appendChild(chapsBtn);
  }

  if (book.hasLatin) {
    const langGroup = el('div', 'missal-lang-switch');
    langGroup.setAttribute('role', 'group');
    langGroup.setAttribute('aria-label', 'Langue du texte biblique');
    [
      { k: 'fr', label: 'Français' },
      { k: 'bi', label: 'Bilingue' },
      { k: 'la', label: 'Vulgate' }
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

  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${bookMeta.testament === 'AT' ? 'Ancien Testament' : 'Nouveau Testament'} · Traduction Crampon (1923)`));
  sheet.appendChild(el('h1', 'prayer-cover-title', `${bookMeta.name} — Chapitre ${state.chapter}`));

  const versesWrap = el('div', 'bible-verses-wrap');
  for (const item of verses) {
    if (state.lang === 'bi' && item.la) {
      const row = el('div', 'bible-bilingual-row');
      row.dataset.verse = String(item.v);
      const frP = el('p', 'bible-verse-line');
      frP.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.fr || ''));
      const laP = el('p', 'bible-verse-line bible-latin-verse');
      laP.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.la));
      row.append(frP, laP);
      versesWrap.appendChild(row);
    } else if (state.lang === 'la' && item.la) {
      const p = el('p', 'bible-verse-line bible-latin-verse');
      p.dataset.verse = String(item.v);
      p.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.la));
      versesWrap.appendChild(p);
    } else {
      const p = el('p', 'bible-verse-line');
      p.dataset.verse = String(item.v);
      p.append(el('span', 'bible-verse-num', String(item.v)), document.createTextNode(item.fr || item.la || ''));
      versesWrap.appendChild(p);
    }
  }
  sheet.appendChild(versesWrap);

  // Actions bas de chapitre (Précédent / Suivant / Ajouter au carnet)
  const navFoot = el('div', 'module-controls-bar');
  if (state.chapter > 1) {
    const prev = el('button', 'btn-outline-ios', `← Chapitre ${state.chapter - 1}`);
    prev.type = 'button';
    prev.addEventListener('click', () => { state.chapter -= 1; state.highlightVerse = 0; renderBible(); });
    navFoot.appendChild(prev);
  }
  if (state.chapter < bookMeta.chaptersCount) {
    const next = el('button', 'btn-primary-ios', `Chapitre ${state.chapter + 1} →`);
    next.type = 'button';
    next.addEventListener('click', () => { state.chapter += 1; state.highlightVerse = 0; renderBible(); });
    navFoot.appendChild(next);
  }
  const addCarnetBtn = el('button', 'btn-secondary-ios', '+ Ajouter ce chapitre au Carnet');
  addCarnetBtn.type = 'button';
  addCarnetBtn.addEventListener('click', async () => {
    if (addCarnetBtn.disabled) return;
    addCarnetBtn.disabled = true;
    try {
      const bodyText = verses.map((v) => {
        if (state.lang === 'la' && v.la) return `${v.v}. ${v.la}`;
        if (state.lang === 'bi' && v.la) return `${v.v}. ${v.fr || ''}\n${v.la}`;
        return `${v.v}. ${v.fr || v.la || ''}`;
      }).join('\n');
      const sourceNote = state.lang === 'la'
        ? 'Vulgate clémentine'
        : state.lang === 'bi'
          ? 'trad. Crampon 1923 & Vulgate'
          : 'trad. Chanoine Augustin Crampon, 1923';
      await hostCallbacks.onSaveToCarnet?.({
        title: `${bookMeta.name}, chapitre ${state.chapter}`,
        content: `${bodyText}\n\n— Sainte Bible (${sourceNote})`,
        folder: 'Écriture'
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
  const seq = ++renderSeq;
  try {
    const idx = await loadIndex();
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
    box.appendChild(el('h1', 'prayer-cover-title', 'Sainte Bible'));
    box.appendChild(el('p', 'empty-sub', err?.message || 'Contenu biblique indisponible hors connexion.'));
    const retry = el('button', 'btn-outline-ios', 'Réessayer');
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
      if (curBookMeta && (curBookMeta.chaptersCount || 1) <= 1) {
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
      const idx = await loadIndex();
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
