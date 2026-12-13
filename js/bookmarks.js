/* =========================================================
   MARQUE-PAGES EXACTS DANS LES LECTURES (100 % HORS CONNEXION)
   - Poser un marque-page à la position exacte en lecture OU en
     touchant directement n’importe quel verset / paragraphe / §
   - Ruban discret visible dans le texte sur les passages marqués
   - Retour instantané au passage exact depuis n’importe quelle
     lecture ou depuis la Bibliothèque catholique
   - 100 % DOM pur (zéro innerHTML) · 0 dépendance externe
   ========================================================= */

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
  bible: 'Sainte Bible',
  imitation: 'Imitation de Jésus-Christ',
  summa: 'Somme théologique',
  catechism: 'Catéchisme (CEC)',
  'la-priere': 'La prière',
  missal: 'Lectures du jour',
  breviary: 'Bréviaire',
  prayer: 'Carnet de prières'
};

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
    return Array.isArray(parsed) ? parsed : [];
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
    moduleLabel: entry.moduleLabel || MODULE_LABELS[entry.view] || 'Lecture',
    title: normSnippet(entry.title || 'Lecture', 120),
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
      positionLabel = `Verset ${vNum}`;
      extraTarget.verse = vNum;
    } else {
      positionLabel = `Passage ${idx + 1}`;
    }
  } else if (viewName === 'catechism') {
    const pNum = parseInt(node.dataset?.cecPara || (rawTxt.match(/^§?\s*(\d{1,4})\b/) || [])[1] || '', 10);
    if (Number.isFinite(pNum) && pNum > 0) {
      positionLabel = `§ ${pNum}`;
      extraTarget.paraNum = pNum;
    } else {
      positionLabel = `Paragraphe ${idx + 1}`;
    }
  } else if (viewName === 'imitation') {
    const m = rawTxt.match(/^(\d{1,2})\.\s/);
    positionLabel = m ? `n° ${m[1]}` : `Paragraphe ${idx + 1}`;
  } else if (viewName === 'summa') {
    const artEl = node.closest?.('[data-summa-art]') || (node.hasAttribute?.('data-summa-art') ? node : null);
    if (artEl) {
      const aIdx = parseInt(artEl.dataset.summaArt || '', 10);
      if (Number.isFinite(aIdx) && aIdx >= 0) {
        extraTarget.articleIdx = aIdx;
        positionLabel = `Article ${aIdx + 1}`;
      }
    }
    if (!positionLabel) {
      const heading = node.querySelector?.('h2, h3, .missal-section-title')?.textContent?.trim();
      positionLabel = heading ? normSnippet(heading, 48) : `Passage ${idx + 1}`;
    }
  } else if (viewName === 'missal' || viewName === 'breviary') {
    const sec = node.closest?.('.missal-section') || (node.classList?.contains('missal-section') ? node : null);
    const title = sec?.querySelector?.('.missal-section-title')?.textContent?.trim();
    positionLabel = title ? normSnippet(title, 48) : `Passage ${idx + 1}`;
  } else {
    const heading = node.closest?.('.lp-step-card')?.querySelector?.('h3, h4')?.textContent?.trim();
    positionLabel = heading ? normSnippet(heading, 48) : `Passage ${idx + 1}`;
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
    || 'Lecture';

  let scrollY = Math.max(0, Math.round(window.scrollY || 0));
  if (forcedNode) {
    const r = forcedNode.getBoundingClientRect();
    scrollY = Math.max(0, Math.round(window.scrollY + r.top - navH - 18));
  }

  return {
    view: viewName,
    moduleLabel: MODULE_LABELS[viewName] || 'Lecture',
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
  // 2. Par texte d'ancre normalisé
  if (bm.anchorText) {
    const needle = normKey(bm.anchorText).slice(0, 48);
    if (needle.length >= 8) {
      const hit = nodes.find((n) => normKey(n.textContent).includes(needle));
      if (hit) return hit;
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
      node.setAttribute('data-bm-badge', bm.note || bm.positionLabel || 'Marque-page');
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
  banner.appendChild(el('span', 'bookmark-pick-banner-txt', 'Touchez le passage à marquer dans le texte'));
  const cancelBtn = el('button', 'pill-btn bookmark-pick-cancel', 'Annuler');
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
    if (e.target.closest('.ios-nav-bar')) return;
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
    placeCard.appendChild(el('h3', '', 'Poser un marque-page'));

    const preview = el('div', 'bookmark-spot-preview');
    const meta = el('span', 'bookmark-spot-meta', `${spot.title}${spot.positionLabel ? ` · ${spot.positionLabel}` : ''}`);
    preview.appendChild(meta);
    if (spot.excerpt) {
      preview.appendChild(el('span', 'bookmark-spot-excerpt', `« ${spot.excerpt} »`));
    }
    placeCard.appendChild(preview);

    const noteInput = el('input', 'ios-input bookmark-note-input');
    noteInput.id = 'bookmark-note-input';
    noteInput.type = 'text';
    noteInput.maxLength = 120;
    noteInput.placeholder = 'Note facultative (ex. Passage à méditer…)';
    noteInput.setAttribute('aria-label', 'Note facultative pour ce marque-page');
    placeCard.appendChild(noteInput);

    const actions = el('div', 'bookmark-place-actions');
    const saveHereBtn = el('button', 'btn-primary-ios bookmark-save-here-btn');
    saveHereBtn.id = 'btn-bookmark-save-here';
    saveHereBtn.type = 'button';
    saveHereBtn.append(createBookmarkIconSvg(15, true), el('span', '', 'Poser à ma position actuelle'));
    saveHereBtn.addEventListener('click', () => {
      const saved = addBookmark({ ...spot, note: noteInput.value.trim() });
      decorateActiveViewBookmarks(activeView, context || {});
      showToast?.(`Marque-page posé${saved.positionLabel ? ` (${saved.positionLabel})` : ''} ✓`);
      onChanged?.();
      renderBookmarksSheet({ container, activeView, context, canPlaceHere, onOpenBookmark, onStartPickMode, onChanged, showToast });
    });

    const pickBtn = el('button', 'btn-outline-ios bookmark-pick-trigger-btn', 'Toucher un passage précis dans le texte');
    pickBtn.id = 'btn-bookmark-pick-passage';
    pickBtn.type = 'button';
    pickBtn.addEventListener('click', () => {
      onStartPickMode?.(activeView, context || {});
    });

    actions.append(saveHereBtn, pickBtn);
    placeCard.appendChild(actions);
    frag.appendChild(placeCard);
  }

  const inCurrent = canPlaceHere && activeView
    ? all.filter((b) => matchesCurrentContext(b, activeView, context || {}))
    : [];
  const others = all.filter((b) => !inCurrent.includes(b));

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

      const top = el('div', 'bookmark-item-top');
      top.appendChild(el('span', 'bookmark-item-module', bm.moduleLabel || 'Lecture'));
      if (bm.positionLabel) {
        top.appendChild(el('span', 'missal-badge-pill', bm.positionLabel));
      }
      mainBtn.appendChild(top);
      mainBtn.appendChild(el('strong', 'bookmark-item-title', bm.title));
      if (bm.note) {
        mainBtn.appendChild(el('span', 'bookmark-item-note', bm.note));
      }
      if (bm.excerpt) {
        mainBtn.appendChild(el('span', 'bookmark-item-excerpt', `« ${bm.excerpt} »`));
      }
      mainBtn.addEventListener('click', () => {
        onOpenBookmark?.(bm);
      });

      const delBtn = el('button', 'bookmark-item-del', '✕');
      delBtn.type = 'button';
      delBtn.setAttribute('aria-label', `Supprimer le marque-page ${bm.title}`);
      delBtn.title = 'Supprimer ce marque-page';
      delBtn.addEventListener('click', () => {
        removeBookmark(bm.id);
        if (activeView) decorateActiveViewBookmarks(activeView, context || {});
        showToast?.('Marque-page retiré');
        onChanged?.();
        renderBookmarksSheet({ container, activeView, context, canPlaceHere, onOpenBookmark, onStartPickMode, onChanged, showToast });
      });

      row.append(mainBtn, delBtn);
      listWrap.appendChild(row);
    }

    block.appendChild(listWrap);
    frag.appendChild(block);
  };

  renderGroup('Dans cette lecture', inCurrent);
  renderGroup(inCurrent.length ? 'Autres marque-pages' : 'Mes marque-pages', others);

  if (all.length === 0) {
    const empty = el('div', 'info-block');
    empty.appendChild(el('p', 'field-help', 'Aucun marque-page enregistré pour le moment. Ouvrez n’importe quelle lecture et touchez l’icône marque-page pour retenir un verset, un paragraphe ou un passage précis.'));
    frag.appendChild(empty);
  }

  container.replaceChildren(frag);
}
