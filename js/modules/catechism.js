/* =========================================================
   MODULE 4 : CATÉCHISME DE L'ÉGLISE CATHOLIQUE INTÉGRAL (CEC)
   - Numéros §§ 1–2865 complets (42 sections légères)
   - Saut direct par numéro (§ 1324) + filtrage par Partie
   - Chargement 100 % paresseux + mode avion à la carte
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

const INDEX_URL = './data/cec/index.json';
const LAST_READING_KEY = 'mpq_last_reading_v1';
import { createCollapsibleFilterBar } from '../collapsible-ui.js';

let indexCache = null;
const sectionCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  showToast: () => {}
};

let state = {
  screen: 'catalog', // 'catalog' | 'reader'
  partFilter: 'all', // 'all' | 'p1' | 'p2' | 'p3' | 'p4'
  searchQuery: '',
  sectionId: '',
  highlightPara: 0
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
    if (!r.ok) throw new Error('Index du Catéchisme indisponible hors connexion.');
    indexCache = await r.json();
  }
  return indexCache;
}

async function loadSection(secId) {
  if (sectionCache.has(secId)) return sectionCache.get(secId);
  const r = await fetch(`./data/cec/sections/${encodeURIComponent(secId)}.json`);
  if (!r.ok) throw new Error('Section du Catéchisme indisponible hors connexion.');
  const data = await r.json();
  sectionCache.set(secId, data);
  return data;
}

function saveLastCecReading(paraNum) {
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'catechism',
        id: Number(paraNum),
        title: `CEC § ${paraNum}`,
        ts: Date.now()
      })
    );
  } catch {
    // Ignoré
  }
}

function findSectionForPara(paraNum, sections) {
  const n = Number(paraNum);
  if (!Number.isFinite(n) || n < 1 || !sections?.length) return null;
  const exact = sections.find((s) => n >= s.from && n <= s.to);
  if (exact) return exact;
  // Plus proche si un numéro a été regroupé
  return sections.reduce((best, s) => {
    const dCur = Math.min(Math.abs(n - s.from), Math.abs(n - s.to));
    const dBest = Math.min(Math.abs(n - best.from), Math.abs(n - best.to));
    return dCur < dBest ? s : best;
  }, sections[0]);
}

function parseParaNumber(raw) {
  const cleaned = norm(raw);
  const m = cleaned.match(/^(?:(?:cec|catechisme)\s*(?:§|#|n°?)?|§|#|n°)?\s*(\d{1,4})(?:\s*[-–]\s*\d{1,4})?$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return n >= 1 && n <= 2865 ? n : 0;
}

async function downloadAllCecOffline(sections, statusEl, btn) {
  if (!sections?.length) return;
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  const urls = [INDEX_URL, ...sections.map((s) => `./data/cec/sections/${encodeURIComponent(s.id)}.json`)];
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
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${total} sections…`;
    }
    if (failCount === 0) {
      if (statusEl) statusEl.textContent = `Catéchisme complet prêt pour le mode avion ✓ (${sections.length} sections · ~1,5 Mo)`;
      hostCallbacks.showToast?.('Catéchisme complet prêt pour le mode avion ✓');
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

function renderCatalog(container, idx) {
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', 'Magistère · §§ 1–2865'));
  hero.appendChild(el('h1', 'prayer-cover-title', 'Catéchisme de l’Église Catholique'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Texte intégral français (Profession de foi, Sacrements, Vie dans le Christ, Prière chrétienne).'));
  frag.appendChild(hero);

  // Saut direct § N ou filtre titre
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = 'Ex. 1324, 2558 ou thème…';
  input.setAttribute('aria-label', 'Aller à un paragraphe du Catéchisme ou filtrer les sections');
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', 'Aller');
  goBtn.type = 'submit';
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    renderSectionsList(listWrap, idx);
  });
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur();
    const paraNum = parseParaNumber(input.value);
    if (paraNum > 0) {
      const sec = findSectionForPara(paraNum, idx.sections);
      if (sec) {
        state.sectionId = sec.id;
        state.highlightPara = paraNum;
        state.screen = 'reader';
        renderCatechism();
        return;
      }
    }
    renderSectionsList(listWrap, idx);
  });
  searchForm.append(input, goBtn);
  frag.appendChild(searchForm);

  // Filtres par grande Partie rétractables (fermés par défaut · 3.3)
  const partOpts = [
    { id: 'all', label: 'Toutes les parties', short: '' },
    { id: 'p1', label: '1re · Credo', short: 'Credo' },
    { id: 'p2', label: '2e · Sacrements', short: 'Sacrements' },
    { id: 'p3', label: '3e · Vie morale', short: 'Vie morale' },
    { id: 'p4', label: '4e · Prière', short: 'Prière' }
  ];
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Parties du Catéchisme');
  partOpts.forEach((f) => {
    const active = state.partFilter === f.id;
    const b = el('button', `pill-btn${active ? ' active' : ''}`, f.label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(active));
    b.dataset.cecPart = f.id;
    b.addEventListener('click', () => {
      state.partFilter = f.id;
      renderCatechism();
    });
    pills.appendChild(b);
  });
  const activePart = partOpts.find((f) => f.id === state.partFilter);
  const filterBar = createCollapsibleFilterBar({
    label: 'Filtrer par partie',
    activeSummary: activePart?.short || '',
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const listWrap = el('div', '');
  renderSectionsList(listWrap, idx);
  frag.appendChild(listWrap);

  // Mode avion complet (~1.5 Mo)
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger le CEC complet (~1,5 Mo)');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllCecOffline(idx.sections, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  frag.appendChild(el('p', 'missal-source-credit', idx.credit || 'Texte officiel français — Libreria Editrice Vaticana (vatican.va).'));
  container.replaceChildren(frag);
}

function renderSectionsList(wrap, idx) {
  const q = norm(state.searchQuery);
  const paraNum = parseParaNumber(state.searchQuery);
  const filtered = (idx.sections || []).filter((sec) => {
    if (paraNum > 0) return paraNum >= sec.from && paraNum <= sec.to;
    if (state.partFilter !== 'all') {
      if (state.partFilter === 'p1' && sec.partGroup !== 'p1' && sec.partGroup !== 'prologue') return false;
      if (state.partFilter !== 'p1' && sec.partGroup !== state.partFilter) return false;
    }
    if (!q) return true;
    const hay = norm(`${sec.part} ${sec.title} ${sec.from} ${sec.to}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucune section ne correspond à cette recherche.'));
    return;
  }

  const grid = el('div', 'module-grid');
  for (const sec of filtered) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.cecSec = sec.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', sec.part));
    head.appendChild(el('span', 'missal-badge-pill', `§§ ${sec.from}–${sec.to}`));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', sec.title));
    card.addEventListener('click', () => {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      state.sectionId = sec.id;
      state.highlightPara = paraNum > 0 ? paraNum : 0;
      state.screen = 'reader';
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderCatechism();
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

async function renderSectionReader(container, idx, seq) {
  const sections = idx.sections || [];
  const rawIdx = sections.findIndex((s) => s.id === state.sectionId);
  const sIdx = rawIdx >= 0 ? rawIdx : 0;
  const secMeta = sections[sIdx];
  if (!secMeta) return;
  state.sectionId = secMeta.id;
  saveLastCecReading(state.highlightPara || secMeta.from);

  container.replaceChildren(el('p', 'empty-sub', 'Chargement de la section…'));

  let secData;
  try {
    secData = await loadSection(secMeta.id);
  } catch (err) {
    if (seq !== renderSeq) return;
    const errBox = el('div', 'info-card');
    errBox.appendChild(el('strong', '', 'Section indisponible hors connexion'));
    errBox.appendChild(el('p', 'field-help', err?.message || 'Téléchargez le CEC complet depuis le catalogue pour le mode avion.'));
    const retryBtn = el('button', 'btn-primary-soft', 'Réessayer');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderCatechism());
    const backBtn = el('button', 'btn-outline-ios', '← Toutes les sections');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      state.screen = 'catalog';
      renderCatechism();
    });
    errBox.append(retryBtn, backBtn);
    container.replaceChildren(errBox);
    return;
  }
  if (seq !== renderSeq) return;

  const frag = document.createDocumentFragment();

  // Barre de navigation + saut rapide § N
  const ctrl = el('div', 'module-controls-bar');
  const backBtn = el('button', 'btn-outline-ios', '← Sommaire CEC');
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    state.screen = 'catalog';
    renderCatechism();
  });
  ctrl.appendChild(backBtn);
  if (sIdx > 0) {
    const prevS = sections[sIdx - 1];
    const pb = el('button', 'btn-outline-ios', `‹ §§ ${prevS.from}–${prevS.to}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.sectionId = prevS.id;
      state.highlightPara = 0;
      renderCatechism();
    });
    ctrl.appendChild(pb);
  }
  if (sIdx >= 0 && sIdx + 1 < sections.length) {
    const nextS = sections[sIdx + 1];
    const nb = el('button', 'btn-outline-ios', `§§ ${nextS.from}–${nextS.to} ›`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.sectionId = nextS.id;
      state.highlightPara = 0;
      renderCatechism();
    });
    ctrl.appendChild(nb);
  }
  frag.appendChild(ctrl);

  // Saut rapide direct à un autre §
  const jumpForm = el('form', 'module-search-row');
  const jumpInput = el('input', 'module-search-input');
  jumpInput.type = 'search';
  jumpInput.inputMode = 'numeric';
  jumpInput.placeholder = 'Aller directement au § (1–2865)…';
  jumpInput.setAttribute('aria-label', 'Aller directement à un numéro de paragraphe du CEC');
  const jumpBtn = el('button', 'btn-secondary-ios', '§ Aller');
  jumpBtn.type = 'submit';
  jumpForm.addEventListener('submit', (e) => {
    e.preventDefault();
    jumpInput.blur();
    const n = parseParaNumber(jumpInput.value);
    if (!n) {
      hostCallbacks.showToast?.('Entrez un numéro entre 1 et 2865.');
      return;
    }
    const targetSec = findSectionForPara(n, sections);
    if (targetSec) {
      state.sectionId = targetSec.id;
      state.highlightPara = n;
      renderCatechism();
    }
  });
  jumpForm.append(jumpInput, jumpBtn);
  frag.appendChild(jumpForm);

  // Corps de la section
  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${secData.part || secMeta.part} · §§ ${secData.from}–${secData.to}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', secData.title || secMeta.title));

  let highlightNode = null;
  for (const item of secData.items || []) {
    const card = el('div', 'cec-para-card');
    card.dataset.cecPara = String(item.n);
    if (state.highlightPara && Number(item.n) === Number(state.highlightPara)) {
      card.classList.add('is-highlighted');
      highlightNode = card;
    }

    const lines = String(item.t || '').split('\n').filter((l) => l.trim());
    lines.forEach((line, idxLine) => {
      const p = el('p', 'missal-para');
      if (idxLine === 0) {
        p.appendChild(el('span', 'cec-para-num', `§ ${item.n}`));
      }
      p.appendChild(document.createTextNode(line));
      card.appendChild(p);
    });
    sheet.appendChild(card);
  }

  // Navigation basse
  const bottomNav = el('div', 'module-controls-bar');
  if (sIdx > 0) {
    const prevS = sections[sIdx - 1];
    const pb = el('button', 'btn-outline-ios', `← §§ ${prevS.from}–${prevS.to}`);
    pb.type = 'button';
    pb.addEventListener('click', () => {
      state.sectionId = prevS.id;
      state.highlightPara = 0;
      renderCatechism();
    });
    bottomNav.appendChild(pb);
  }
  if (sIdx >= 0 && sIdx + 1 < sections.length) {
    const nextS = sections[sIdx + 1];
    const nb = el('button', 'btn-primary-soft', `§§ ${nextS.from}–${nextS.to} →`);
    nb.type = 'button';
    nb.addEventListener('click', () => {
      state.sectionId = nextS.id;
      state.highlightPara = 0;
      renderCatechism();
    });
    bottomNav.appendChild(nb);
  }
  sheet.appendChild(bottomNav);
  sheet.appendChild(el('p', 'missal-source-credit', idx.credit || 'Catéchisme de l’Église Catholique — Texte officiel français, Libreria Editrice Vaticana (vatican.va).'));

  frag.appendChild(sheet);
  container.replaceChildren(frag);
  if (highlightNode) {
    pendingRestoreScrollY = null;
    requestAnimationFrame(() => {
      if (!highlightNode.isConnected) return;
      const navH = document.querySelector('#view-catechism .ios-nav-bar')?.getBoundingClientRect().height || 68;
      const rect = highlightNode.getBoundingClientRect();
      const targetY = Math.max(0, window.scrollY + rect.top - navH - 18);
      window.scrollTo({ top: targetY, behavior: 'instant' });
    });
  } else {
    applyScrollRestore(0);
  }
}

let catalogScrollY = 0;
let pendingRestoreScrollY = null;

export function getCatechismHistoryState() {
  return { screen: state.screen, sectionId: state.sectionId || '' };
}

function applyScrollRestore(defaultTop = 0) {
  const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : defaultTop;
  pendingRestoreScrollY = null;
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  if (y > 0) {
    requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  }
}

async function renderCatechism() {
  const container = $('catechism-content');
  if (!container) return;
  const seq = ++renderSeq;
  try {
    const idx = await loadIndex();
    if (seq !== renderSeq) return;
    if (state.screen === 'reader' && state.sectionId) {
      await renderSectionReader(container, idx, seq);
    } else {
      state.screen = 'catalog';
      renderCatalog(container, idx);
      applyScrollRestore(0);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', 'Catéchisme indisponible'));
    box.appendChild(el('p', 'field-help', err?.message || 'Erreur de chargement.'));
    const retryBtn = el('button', 'btn-outline-ios', 'Réessayer');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderCatechism());
    box.appendChild(retryBtn);
    container.replaceChildren(box);
  }
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-catechism-back')?.addEventListener('click', () => {
    if (hostCallbacks.directReturn) {
      hostCallbacks.onExit?.();
      return;
    }
    if (state.screen === 'reader') {
      state.screen = 'catalog';
      pendingRestoreScrollY = catalogScrollY || 0;
      hostCallbacks.onReplaceHistory?.();
      renderCatechism();
    } else {
      hostCallbacks.onExit?.();
    }
  });
}

export async function openCatechism(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    showToast: opts.showToast || hostCallbacks.showToast,
    directReturn: Boolean(opts.returnLabel)
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;

  const targetPara = parseParaNumber(opts.initialPara);
  if (opts.historySubState) {
    state.screen = opts.historySubState.screen || 'catalog';
    state.sectionId = opts.historySubState.sectionId || '';
    state.highlightPara = 0;
  } else if (targetPara > 0) {
    try {
      const idx = await loadIndex();
      const sec = findSectionForPara(targetPara, idx.sections);
      if (sec) {
        state.sectionId = sec.id;
        state.highlightPara = targetPara;
        state.screen = 'reader';
      }
    } catch {
      // L'écran affichera le message hors connexion propre dans renderCatechism()
    }
  } else {
    state.screen = 'catalog';
    state.highlightPara = 0;
  }

  await renderCatechism();
}
