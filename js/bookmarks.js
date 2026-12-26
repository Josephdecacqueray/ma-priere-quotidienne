/* =========================================================
   MARQUE-PAGES EXACTS DANS LES LECTURES (100 % HORS CONNEXION)
   - Poser un marque-page à la position exacte en lecture OU en
     touchant directement n’importe quel verset / paragraphe / §
   - Ruban discret visible dans le texte sur les passages marqués
   - Retour instantané au passage exact depuis n’importe quelle
     lecture ou depuis la Bibliothèque catholique
   - 100 % DOM pur (zéro innerHTML) · 0 dépendance externe
   ========================================================= */

import { L, t, getLocaleCode } from './i18n.js';

export const BOOKMARKS_STORAGE_KEY = 'mpq_bookmarks_v1';

const PASSAGE_SELECTORS = {
  bible: '.bible-verse-line, .prayer-body p, .missal-para',
  catechism: '[data-cec-para], .cec-para-card, .missal-para, .prayer-body p',
  imitation: '.prayer-body p, .missal-para',
  summa: '[data-summa-art], .summa-article-card, .missal-section, .missal-para, .prayer-body p',
  'la-priere': '.lp-step-card, .prayer-body p, .missal-para, .missal-section',
  missal: '.missal-section, .missal-para',
  breviary: '.missal-section, .missal-para',
  prayer: '#prayer-rendered-body p, #prayer-rendered-body h2, #prayer-rendered-body h3, #prayer-rendered-body blockquote'
};

export const MODULE_LABELS = {
  get bible() { return L('Sainte Bible', 'Holy Bible', 'Santa Biblia'); },
  get imitation() { return L('Imitation de Jésus-Christ', 'The Imitation of Christ', 'Imitación de Cristo'); },
  get summa() { return L('Somme théologique', 'Summa Theologiae', 'Suma Teológica'); },
  get catechism() { return L('Catéchisme (CEC)', 'Catechism (CCC)', 'Catecismo (CEC)'); },
  get 'la-priere'() { return L('La prière', 'Prayer', 'La oración'); },
  get missal() { return L('Lectures du jour', 'Daily Readings', 'Lecturas del día'); },
  get breviary() { return L('Bréviaire', 'Breviary', 'Breviario'); },
  get prayer() { return L('Carnet de prières', 'Prayer Notebook', 'Cuaderno de oraciones'); }
};

function defaultReadingLabel() {
  return L('Lecture', 'Reading', 'Lectura');
}

function formatBookmarkQuote(txt) {
  return L(`« ${txt} »`, `“${txt}”`, `«${txt}»`);
}

function localizePositionLabel(rawLabel) {
  const s = String(rawLabel || '').trim();
  if (!s) return '';
  let m = s.match(/^(?:Verset|Verse|Versículo)\s+(\d+)$/i);
  if (m) return L(`Verset ${m[1]}`, `Verse ${m[1]}`, `Versículo ${m[1]}`);
  m = s.match(/^(?:Paragraphe|Paragraph|Párrafo)\s+(\d+)$/i);
  if (m) return L(`Paragraphe ${m[1]}`, `Paragraph ${m[1]}`, `Párrafo ${m[1]}`);
  m = s.match(/^(?:Passage|Pasaje)\s+(\d+)$/i);
  if (m) return L(`Passage ${m[1]}`, `Passage ${m[1]}`, `Pasaje ${m[1]}`);
  m = s.match(/^(?:Article|Artículo)\s+(\d+)$/i);
  if (m) return L(`Article ${m[1]}`, `Article ${m[1]}`, `Artículo ${m[1]}`);
  m = s.match(/^(?:n°|No\.|n\.º)\s*(\d+)$/i);
  if (m) return L(`n° ${m[1]}`, `No. ${m[1]}`, `n.º ${m[1]}`);
  return s;
}

function formatBookmarkDate(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  try {
    return new Date(n).toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function normSnippet(str, maxLen = 90) {
  return String(str || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function normKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getBookmarks() {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((b) => b && typeof b === 'object' && typeof b.id === 'string' && typeof b.module === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(list) {
  const clean = Array.isArray(list) ? list.slice(0, 250) : [];
  try {
    localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Stockage indisponible
  }
  try {
    window.dispatchEvent(new CustomEvent('mpq:bookmarks-changed', { detail: { count: clean.length } }));
  } catch {
    // Ignoré
  }
  return clean;
}

export function addBookmark(entry) {
  const list = getBookmarks();
  const id = entry.id || `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const item = {
    id,
    view: entry.view || 'bible',
    moduleLabel: entry.moduleLabel || MODULE_LABELS[entry.view] || defaultReadingLabel(),
    title: normSnippet(entry.title || defaultReadingLabel(), 120),
    positionLabel: normSnippet(entry.positionLabel || '', 70),
    note: normSnippet(entry.note || '', 140),
    excerpt: normSnippet(entry.excerpt || '', 130),
    target: entry.target || {},
    passageIdx: Number.isInteger(entry.passageIdx) ? entry.passageIdx : -1,
    anchorText: normSnippet(entry.anchorText || '', 80),
    scrollY: Math.max(0, Math.round(Number(entry.scrollY) || 0)),
    createdAt: Number(entry.createdAt) || Date.now()
  };

  // Remplacer si exactement le même emplacement (même vue, même cible et même ancre)
  const targetSig = JSON.stringify(item.target || {});
  const next = list.filter((b) => !(
    b.view === item.view &&
    JSON.stringify(b.target || {}) === targetSig &&
    (b.anchorText === item.anchorText || (b.passageIdx >= 0 && b.passageIdx === item.passageIdx))
  ));
  next.unshift(item);
  saveBookmarks(next);
  return item;
}

export function removeBookmark(id) {
  const next = getBookmarks().filter((b) => b.id !== id);
  saveBookmarks(next);
  return next;
}

export function getPassageNodesForView(viewName) {
  const viewEl = document.getElementById(`view-${viewName}`);
  if (!viewEl) return [];
  const sel = PASSAGE_SELECTORS[viewName] || '.prayer-body p, .missal-para';
  return Array.from(viewEl.querySelectorAll(sel)).filter((node) => {
    const txt = (node.textContent || '').trim();
    return txt.length >= 4 && node.offsetParent !== null;
  });
}

function extractNodePositionInfo(viewName, node, idx) {
  if (!node) return { positionLabel: '', excerpt: '', anchorText: '', extraTarget: {} };
  let rawTxt = (node.textContent || '').replace(/\s+/g, ' ').trim();
  if (viewName === 'bible') {
    const vEl = node.querySelector('.bible-verse-num, .bible-v-num');
    const vText = vEl?.textContent?.trim() || '';
    if (vText && rawTxt.startsWith(vText)) {
      rawTxt = rawTxt.slice(vText.length).trim();
    } else {
      rawTxt = rawTxt.replace(/^\d+\s*/, '');
    }
  }
  const extraTarget = {};
  let positionLabel = '';

  if (viewName === 'bible') {
    const vNumEl = node.querySelector('.bible-verse-num, .bible-v-num, sup, strong');
    const vNum = parseInt(node.dataset?.verse || node.closest?.('[data-verse]')?.dataset?.verse || vNumEl?.textContent || '', 10);
    if (Number.isFinite(vNum) && vNum > 0) {
      positionLabel = L(`Verset ${vNum}`, `Verse ${vNum}`, `Versículo ${vNum}`);
      extraTarget.verse = vNum;
    } else {
      positionLabel = L(`Passage ${idx + 1}`, `Passage ${idx + 1}`, `Pasaje ${idx + 1}`);
    }
  } else if (viewName === 'catechism') {
    const pNum = parseInt(node.dataset?.cecPara || (rawTxt.match(/^§?\s*(\d{1,4})\b/) || [])[1] || '', 10);
    if (Number.isFinite(pNum) && pNum > 0) {
      positionLabel = `§ ${pNum}`;
      extraTarget.paraNum = pNum;
    } else {
      positionLabel = L(`Paragraphe ${idx + 1}`, `Paragraph ${idx + 1}`, `Párrafo ${idx + 1}`);
    }
  } else if (viewName === 'imitation') {
    const m = rawTxt.match(/^(\d{1,2})\.\s/);
    positionLabel = m
      ? L(`n° ${m[1]}`, `No. ${m[1]}`, `n.º ${m[1]}`)
      : L(`Paragraphe ${idx + 1}`, `Paragraph ${idx + 1}`, `Párrafo ${idx + 1}`);
  } else if (viewName === 'summa') {
    const artEl = node.closest?.('[data-summa-art]') || (node.hasAttribute?.('data-summa-art') ? node : null);
    if (artEl) {
      const aIdx = parseInt(artEl.dataset.summaArt || '', 10);
      if (Number.isFinite(aIdx) && aIdx >= 0) {
        extraTarget.articleIdx = aIdx;
        positionLabel = L(`Article ${aIdx + 1}`, `Article ${aIdx + 1}`, `Artículo ${aIdx + 1}`);
      }
    }
    if (!positionLabel) {
      const heading = node.querySelector?.('h2, h3, .missal-section-title')?.textContent?.trim();
      positionLabel = heading ? normSnippet(heading, 48) : L(`Passage ${idx + 1}`, `Passage ${idx + 1}`, `Pasaje ${idx + 1}`);
    }
  } else if (viewName === 'missal' || viewName === 'breviary') {
    const sec = node.closest?.('.missal-section') || (node.classList?.contains('missal-section') ? node : null);
    const title = sec?.querySelector?.('.missal-section-title')?.textContent?.trim();
    positionLabel = title ? normSnippet(title, 48) : L(`Passage ${idx + 1}`, `Passage ${idx + 1}`, `Pasaje ${idx + 1}`);
  } else {
    const heading = node.closest?.('.lp-step-card')?.querySelector?.('h3, h4')?.textContent?.trim();
    positionLabel = heading ? normSnippet(heading, 48) : L(`Passage ${idx + 1}`, `Passage ${idx + 1}`, `Pasaje ${idx + 1}`);
  }

  return {
    positionLabel,
    excerpt: normSnippet(rawTxt, 125),
    anchorText: normSnippet(rawTxt, 80),
    extraTarget
  };
}

export function captureCurrentReadingSpot(viewName, context = {}, forcedNode = null) {
  const viewEl = document.getElementById(`view-${viewName}`);
  const nodes = getPassageNodesForView(viewName);
  const navH = viewEl?.querySelector('.ios-nav-bar')?.getBoundingClientRect().height || 64;
  let chosen = forcedNode;
  let chosenIdx = chosen ? nodes.indexOf(chosen) : -1;

  if (!chosen && nodes.length > 0) {
    // Premier passage réellement visible juste sous la barre supérieure
    for (let i = 0; i < nodes.length; i += 1) {
      const r = nodes[i].getBoundingClientRect();
      if (r.bottom > navH + 12 && r.top >= navH - 48) {
        chosen = nodes[i];
        chosenIdx = i;
        break;
      }
    }
    if (!chosen) {
      for (let i = 0; i < nodes.length; i += 1) {
        const r = nodes[i].getBoundingClientRect();
        if (r.bottom > navH + 12) {
          chosen = nodes[i];
          chosenIdx = i;
          break;
        }
      }
    }
    if (!chosen) {
      chosen = nodes[0];
      chosenIdx = 0;
    }
  }

  const info = extractNodePositionInfo(viewName, chosen, Math.max(0, chosenIdx));
  const coverTitle = viewEl?.querySelector('.prayer-cover-title')?.textContent?.trim()
    || context.title
    || MODULE_LABELS[viewName]
    || defaultReadingLabel();

  let scrollY = Math.max(0, Math.round(window.scrollY || 0));
  if (forcedNode) {
    const r = forcedNode.getBoundingClientRect();
    scrollY = Math.max(0, Math.round(window.scrollY + r.top - navH - 18));
  }

  return {
    view: viewName,
    moduleLabel: MODULE_LABELS[viewName] || defaultReadingLabel(),
    title: context.title || coverTitle,
    positionLabel: info.positionLabel,
    excerpt: info.excerpt,
    anchorText: info.anchorText,
    passageIdx: chosenIdx,
    target: { ...(context.target || {}), ...(info.extraTarget || {}) },
    scrollY
  };
}

export function matchesCurrentContext(bm, viewName, context = {}) {
  if (!bm || bm.view !== viewName) return false;
  const bt = bm.target || {};
  const ct = context.target || {};
  if (viewName === 'bible') {
    return (!ct.bookId || bt.bookId === ct.bookId) && (!ct.chapter || Number(bt.chapter) === Number(ct.chapter));
  }
  if (viewName === 'imitation') {
    return (!ct.bookNum || Number(bt.bookNum) === Number(ct.bookNum))
      && (!ct.chapterNum || Number(bt.chapterNum) === Number(ct.chapterNum));
  }
  if (viewName === 'summa') {
    return !ct.questionId || bt.questionId === ct.questionId;
  }
  if (viewName === 'catechism') {
    return !ct.sectionId || bt.sectionId === ct.sectionId;
  }
  if (viewName === 'missal') {
    return !ct.dateIso || bt.dateIso === ct.dateIso;
  }
  if (viewName === 'breviary') {
    return (!ct.dateIso || bt.dateIso === ct.dateIso) && (!ct.hour || bt.hour === ct.hour);
  }
  if (viewName === 'prayer') {
    return !ct.prayerId || bt.prayerId === ct.prayerId;
  }
  if (viewName === 'la-priere') {
    if (ct.guideId) return bt.guideId === ct.guideId;
    if (ct.textId) return bt.textId === ct.textId;
    return !bt.guideId && !bt.textId;
  }
  return true;
}

export function findBookmarkNodeInView(viewName, bm) {
  const nodes = getPassageNodesForView(viewName);
  if (!nodes.length) return null;

  // 1. Par verset biblique ou § CEC exact
  if (viewName === 'bible' && bm.target?.verse) {
    const vStr = String(bm.target.verse);
    const hit = nodes.find((n) => (
      n.dataset?.verse === vStr
      || n.closest?.('[data-verse]')?.dataset?.verse === vStr
      || (n.querySelector('.bible-verse-num, .bible-v-num')?.textContent?.trim() === vStr)
    ));
    if (hit) return hit;
  }
  if (viewName === 'catechism' && bm.target?.paraNum) {
    const pStr = String(bm.target.paraNum);
    const escaped = pStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^§?\\s*${escaped}\\b`);
    const hit = nodes.find((n) => n.dataset?.cecPara === pStr || rx.test((n.textContent || '').trim()));
    if (hit) return hit;
  }
  // 2. Par texte d'ancre normalisé (préfère le nœud feuille le plus spécifique plutôt qu'un conteneur parent)
  if (bm.anchorText) {
    const needle = normKey(bm.anchorText).slice(0, 48);
    if (needle.length >= 8) {
      const hits = nodes.filter((n) => normKey(n.textContent).includes(needle));
      if (hits.length > 0) {
        const innermost = hits.find((cand) => !hits.some((other) => other !== cand && cand.contains(other)));
        return innermost || hits[hits.length - 1];
      }
    }
  }
  // 3. Par indice de passage
  if (Number.isInteger(bm.passageIdx) && bm.passageIdx >= 0 && bm.passageIdx < nodes.length) {
    return nodes[bm.passageIdx];
  }
  return null;
}

export function decorateActiveViewBookmarks(viewName, context = {}) {
  const viewEl = document.getElementById(`view-${viewName}`);
  if (!viewEl) return 0;
  viewEl.querySelectorAll('.is-bookmarked-passage').forEach((n) => {
    n.classList.remove('is-bookmarked-passage');
    n.removeAttribute('data-bm-badge');
  });
  const matching = getBookmarks().filter((b) => matchesCurrentContext(b, viewName, context));
  let marked = 0;
  for (const bm of matching) {
    const node = findBookmarkNodeInView(viewName, bm);
    if (node) {
      node.classList.add('is-bookmarked-passage');
      node.setAttribute(
        'data-bm-badge',
        bm.note || localizePositionLabel(bm.positionLabel) || L('Marque-page', 'Bookmark', 'Marcador')
      );
      marked += 1;
    }
  }
  // Mettre à jour l'état visuel du bouton marque-page de cette vue
  viewEl.querySelectorAll('.nav-bookmark-btn, .prayer-bookmark-btn').forEach((btn) => {
    btn.classList.toggle('is-has-bookmarks', matching.length > 0);
  });
  return marked;
}

export function scrollToBookmarkInView(viewName, bm) {
  const viewEl = document.getElementById(`view-${viewName}`);
  const navH = viewEl?.querySelector('.ios-nav-bar')?.getBoundingClientRect().height || 68;

  const tryScroll = (attempt = 0) => {
    if (!viewEl || viewEl.classList.contains('hidden')) return;
    const node = findBookmarkNodeInView(viewName, bm);
    if (node) {
      const r = node.getBoundingClientRect();
      const targetY = Math.max(0, Math.round(window.scrollY + r.top - navH - 20));
      window.scrollTo({ top: targetY, behavior: 'instant' });
      node.classList.remove('bookmark-jump-pulse');
      void node.offsetWidth;
      node.classList.add('bookmark-jump-pulse');
      setTimeout(() => node.classList.remove('bookmark-jump-pulse'), 2200);
      return;
    }
    if (attempt < 4) {
      setTimeout(() => tryScroll(attempt + 1), 90);
      return;
    }
    if (Number.isFinite(bm.scrollY) && bm.scrollY > 0) {
      window.scrollTo({ top: bm.scrollY, behavior: 'instant' });
    }
  };

  requestAnimationFrame(() => tryScroll(0));
}

/* =========================================================
   MODE SÉLECTION DIRECTE D'UN PASSAGE DANS LE TEXTE
   ========================================================= */
let activePickCleanup = null;

export function cancelPassagePickMode() {
  if (typeof activePickCleanup === 'function') {
    const fn = activePickCleanup;
    activePickCleanup = null;
    fn();
  }
}

export function startPassagePickMode({ viewName, context = {}, onPicked, onCancel }) {
  cancelPassagePickMode();
  const viewEl = document.getElementById(`view-${viewName}`);
  if (!viewEl) return;

  viewEl.classList.add('is-bookmark-pick-mode');

  const banner = el('div', 'bookmark-pick-banner');
  banner.id = 'bookmark-pick-banner';
  banner.setAttribute('role', 'status');
  banner.appendChild(el('span', 'bookmark-pick-banner-txt', L(
    'Touchez le passage à marquer dans le texte',
    'Tap the passage to bookmark in the text',
    'Toca el pasaje que deseas marcar en el texto'
  )));
  const cancelBtn = el('button', 'pill-btn bookmark-pick-cancel', t('common.cancel'));
  cancelBtn.type = 'button';
  banner.appendChild(cancelBtn);
  document.body.appendChild(banner);

  const sel = PASSAGE_SELECTORS[viewName] || '.prayer-body p, .missal-para';

  const cleanup = () => {
    viewEl.classList.remove('is-bookmark-pick-mode');
    viewEl.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('keydown', onKeyDown);
    banner.remove();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelPassagePickMode();
      onCancel?.();
    }
  };

  const onClickCapture = (e) => {
    if (e.target.closest('.ios-nav-bar')) {
      cancelPassagePickMode();
      onCancel?.();
      return;
    }
    const hit = e.target.closest(sel);
    if (!hit || !viewEl.contains(hit)) return;
    e.preventDefault();
    e.stopPropagation();
    const spot = captureCurrentReadingSpot(viewName, context, hit);
    cancelPassagePickMode();
    const saved = addBookmark(spot);
    decorateActiveViewBookmarks(viewName, context);
    onPicked?.(saved);
  };

  cancelBtn.addEventListener('click', () => {
    cancelPassagePickMode();
    onCancel?.();
  });
  viewEl.addEventListener('click', onClickCapture, true);
  document.addEventListener('keydown', onKeyDown);
  activePickCleanup = cleanup;
}

/* =========================================================
   RENDU DE LA FEUILLE LIQUID GLASS « MARQUE-PAGES »
   ========================================================= */
function createBookmarkIconSvg(size = 15, filled = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', filled ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z');
  svg.appendChild(p);
  return svg;
}

export function renderBookmarksSheet({
  container,
  activeView = '',
  context = null,
  canPlaceHere = false,
  onOpenBookmark,
  onStartPickMode,
  onChanged,
  showToast
}) {
  if (!container) return;
  const frag = document.createDocumentFragment();
  const all = getBookmarks();

  if (canPlaceHere && activeView) {
    const spot = captureCurrentReadingSpot(activeView, context || {});
    const placeCard = el('div', 'info-block bookmark-place-card');
    placeCard.appendChild(el('h3', '', L('Poser un marque-page', 'Add a bookmark', 'Añadir un marcador')));

    const preview = el('div', 'bookmark-spot-preview');
    const spotPos = localizePositionLabel(spot.positionLabel);
    const meta = el('span', 'bookmark-spot-meta', `${spot.title}${spotPos ? ` · ${spotPos}` : ''}`);
    preview.appendChild(meta);
    if (spot.excerpt) {
      preview.appendChild(el('span', 'bookmark-spot-excerpt', formatBookmarkQuote(spot.excerpt)));
    }
    placeCard.appendChild(preview);

    const noteInput = el('input', 'ios-input bookmark-note-input');
    noteInput.id = 'bookmark-note-input';
    noteInput.type = 'text';
    noteInput.maxLength = 120;
    noteInput.placeholder = L(
      'Note facultative (ex. Passage à méditer…)',
      'Optional note (e.g. Passage to meditate on…)',
      'Nota opcional (ej. Pasaje para meditar…)'
    );
    noteInput.setAttribute('aria-label', L(
      'Note facultative pour ce marque-page',
      'Optional note for this bookmark',
      'Nota opcional para este marcador'
    ));
    placeCard.appendChild(noteInput);

    const actions = el('div', 'bookmark-place-actions');
    const saveHereBtn = el('button', 'btn-primary-ios bookmark-save-here-btn');
    saveHereBtn.id = 'btn-bookmark-save-here';
    saveHereBtn.type = 'button';
    saveHereBtn.append(
      createBookmarkIconSvg(15, true),
      el('span', '', L('Poser à ma position actuelle', 'Bookmark current position', 'Marcar mi posición actual'))
    );
    saveHereBtn.addEventListener('click', () => {
      const saved = addBookmark({ ...spot, note: noteInput.value.trim() });
      decorateActiveViewBookmarks(activeView, context || {});
      const posSuffix = saved.positionLabel ? ` (${localizePositionLabel(saved.positionLabel)})` : '';
      showToast?.(L(
        `Marque-page posé${posSuffix} ✓`,
        `Bookmark added${posSuffix} ✓`,
        `Marcador guardado${posSuffix} ✓`
      ));
      onChanged?.();
      renderBookmarksSheet({ container, activeView, context, canPlaceHere, onOpenBookmark, onStartPickMode, onChanged, showToast });
    });

    const pickBtn = el('button', 'btn-outline-ios bookmark-pick-trigger-btn', L(
      'Toucher un passage précis dans le texte',
      'Tap a specific passage in the text',
      'Tocar un pasaje concreto en el texto'
    ));
    pickBtn.id = 'btn-bookmark-pick-passage';
    pickBtn.type = 'button';
    pickBtn.addEventListener('click', () => {
      onStartPickMode?.(activeView, context || {});
    });

    actions.append(saveHereBtn, pickBtn);
    placeCard.appendChild(actions);
    frag.appendChild(placeCard);
  }

  const listHost = el('div', 'bookmarks-filtered-host');
  let filterText = '';
  let filterView = 'all';

  const renderFilteredLists = () => {
    listHost.replaceChildren();
    const qNorm = normKey(filterText);
    const matching = all.filter((bm) => {
      if (filterView !== 'all' && bm.view !== filterView) return false;
      if (!qNorm) return true;
      const hay = normKey(`${bm.title || ''} ${bm.note || ''} ${bm.excerpt || ''} ${bm.positionLabel || ''} ${MODULE_LABELS[bm.view] || bm.moduleLabel || ''}`);
      return hay.includes(qNorm);
    });

    const inCurrent = canPlaceHere && activeView
      ? matching.filter((b) => matchesCurrentContext(b, activeView, context || {}))
      : [];
    const others = matching.filter((b) => !inCurrent.includes(b));

    const renderGroup = (heading, items) => {
      if (!items.length) return;
      const block = el('div', 'info-block bookmark-list-block');
      block.appendChild(el('h3', '', `${heading} (${items.length})`));
      const listWrap = el('div', 'bookmark-items-list');

      for (const bm of items) {
        const row = el('div', 'bookmark-item-row');
        const mainBtn = el('button', 'bookmark-item-main');
        mainBtn.type = 'button';
        mainBtn.dataset.bookmarkId = bm.id;

        const modLabel = MODULE_LABELS[bm.view] || bm.moduleLabel || defaultReadingLabel();
        const dateStr = formatBookmarkDate(bm.createdAt);
        const posLabel = localizePositionLabel(bm.positionLabel);
        mainBtn.title = dateStr
          ? L(`Ouvrir ${bm.title} (${dateStr})`, `Open ${bm.title} (${dateStr})`, `Abrir ${bm.title} (${dateStr})`)
          : L(`Ouvrir ${bm.title}`, `Open ${bm.title}`, `Abrir ${bm.title}`);

        const top = el('div', 'bookmark-item-top');
        top.appendChild(el('span', 'bookmark-item-module', dateStr ? `${modLabel} · ${dateStr}` : modLabel));
        if (posLabel) {
          top.appendChild(el('span', 'missal-badge-pill', posLabel));
        }
        mainBtn.appendChild(top);
        mainBtn.appendChild(el('strong', 'bookmark-item-title', bm.title || defaultReadingLabel()));
        if (bm.note) {
          mainBtn.appendChild(el('span', 'bookmark-item-note', bm.note));
        }
        if (bm.excerpt) {
          mainBtn.appendChild(el('span', 'bookmark-item-excerpt', formatBookmarkQuote(bm.excerpt)));
        }
        mainBtn.addEventListener('click', () => {
          onOpenBookmark?.(bm);
        });

        const delBtn = el('button', 'bookmark-item-del', '✕');
        delBtn.type = 'button';
        delBtn.setAttribute('aria-label', L(
          `Supprimer le marque-page ${bm.title}`,
          `Delete bookmark ${bm.title}`,
          `Eliminar marcador ${bm.title}`
        ));
        delBtn.title = L('Supprimer ce marque-page', 'Delete this bookmark', 'Eliminar este marcador');
        delBtn.addEventListener('click', () => {
          removeBookmark(bm.id);
          if (activeView) decorateActiveViewBookmarks(activeView, context || {});
          showToast?.(L('Marque-page retiré', 'Bookmark removed', 'Marcador eliminado'));
          onChanged?.();
          renderBookmarksSheet({ container, activeView, context, canPlaceHere, onOpenBookmark, onStartPickMode, onChanged, showToast });
        });

        row.append(mainBtn, delBtn);
        listWrap.appendChild(row);
      }

      block.appendChild(listWrap);
      listHost.appendChild(block);
    };

    renderGroup(L('Dans cette lecture', 'In this reading', 'En esta lectura'), inCurrent);
    renderGroup(
      inCurrent.length
        ? L('Autres marque-pages', 'Other bookmarks', 'Otros marcadores')
        : L('Mes marque-pages', 'My bookmarks', 'Mis marcadores'),
      others
    );

    if (all.length > 0 && matching.length === 0) {
      const noMatch = el('div', 'info-block');
      noMatch.appendChild(el('p', 'field-help', L('Aucun marque-page ne correspond à ce filtre.', 'No bookmark matches this filter.', 'Ningún marcador coincide con este filtro.')));
      listHost.appendChild(noMatch);
    }
  };

  if (all.length >= 2) {
    const filterBlock = el('div', 'bookmarks-filter-bar');
    const searchInp = el('input', 'ios-input bookmarks-search-input');
    searchInp.type = 'search';
    searchInp.placeholder = L('Filtrer mes marque-pages…', 'Filter my bookmarks…', 'Filtrar mis marcadores…');
    searchInp.setAttribute('aria-label', L('Rechercher dans mes marque-pages', 'Search my bookmarks', 'Buscar en mis marcadores'));
    searchInp.addEventListener('input', () => {
      filterText = searchInp.value;
      renderFilteredLists();
    });
    filterBlock.appendChild(searchInp);

    const presentViews = [...new Set(all.map((b) => b.view).filter(Boolean))];
    if (presentViews.length >= 2) {
      const pillsRow = el('div', 'module-pills-scroll bookmarks-mod-pills');
      const allPill = el('button', 'pill-btn active', L(`Tous (${all.length})`, `All (${all.length})`, `Todos (${all.length})`));
      allPill.type = 'button';
      allPill.dataset.bmView = 'all';
      pillsRow.appendChild(allPill);
      for (const v of presentViews) {
        const cnt = all.filter((b) => b.view === v).length;
        const p = el('button', 'pill-btn', `${MODULE_LABELS[v] || v} (${cnt})`);
        p.type = 'button';
        p.dataset.bmView = v;
        pillsRow.appendChild(p);
      }
      pillsRow.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-bm-view]');
        if (!btn) return;
        filterView = btn.dataset.bmView;
        pillsRow.querySelectorAll('button[data-bm-view]').forEach((b) => {
          b.classList.toggle('active', b.dataset.bmView === filterView);
        });
        renderFilteredLists();
      });
      filterBlock.appendChild(pillsRow);
    }
    frag.appendChild(filterBlock);
  }

  renderFilteredLists();
  frag.appendChild(listHost);

  if (all.length === 0) {
    const empty = el('div', 'info-block');
    empty.appendChild(el('p', 'field-help', L(
      'Aucun marque-page enregistré pour le moment. Ouvrez n’importe quelle lecture et touchez l’icône marque-page pour retenir un verset, un paragraphe ou un passage précis.',
      'No bookmarks saved yet. Open any reading and tap the bookmark icon to save a verse, paragraph, or specific passage.',
      'Ningún marcador guardado por ahora. Abre cualquier lectura y toca el icono de marcador para guardar un versículo, un párrafo o un pasaje concreto.'
    )));
    frag.appendChild(empty);
  }

  container.replaceChildren(frag);
}
