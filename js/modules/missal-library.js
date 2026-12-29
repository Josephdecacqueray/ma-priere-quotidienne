/* =========================================================
   TOUT LE MISSEL — BIBLIOTHÈQUE COMPLÈTE (INSPIRÉE DU BARROUX)
   - Ordinaire de la Messe (1962), 18 Préfaces, Prières léonines
   - Avant & Après la Messe / Communion (5 Psaumes, S. Thomas, Anima Christi…)
   - Confession complète (Examen détaillé, Contrition, Rite & Absolution)
   - Messes spéciales, Défunts (Requiem + Absoute), Pro Sponsis, Votives & Communs
   - Toutes les Litanies traditionnelles (7)
   - Les 7 Sacrements & Rites majeurs (Rituel & Pontifical romains)
   - Dévotions, Chemin de Croix (14 stations), Psaumes, Bénédicité & Bénédictions
   - 100 % DOM pur (zéro innerHTML) · Chargement paresseux · Hors connexion
   ========================================================= */

import { createCollapsibleToc } from '../collapsible-ui.js';
import { L, t, getLanguage } from '../i18n.js';
import { getEasterDate } from '../liturgy.js';
import { BoundedMap, fetchJsonDeduped } from './cache-utils.js';
import { createPaperComfortBar } from './missal-paper-mode.js';

const LANG_MODE_KEY = 'mpq_missal_lang_mode';
const INDEX_CACHE = new BoundedMap(4);
const PACK_CACHE = new BoundedMap(10);

let initialized = false;
let state = {
  screen: 'home', // 'home' | 'cat' | 'reader'
  catId: '',
  itemId: '',
  searchQuery: '',
  langMode: 'fr' // 'fr' | 'bi' | 'la'
};
let renderSeq = 0;
let hostCallbacks = {
  containerEl: null,
  showToast: (_msg) => {},
  onSaveToCarnet: null,
  onReplaceHistory: () => {},
  onOpenDailyDate: null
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

function createIconSvg(catId, size = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const map = {
    ordo: [['path', { d: 'M12 3v18' }], ['path', { d: 'M7 8h10' }]],
    communion: [['path', { d: 'M8 21h8' }], ['path', { d: 'M12 15v6' }], ['path', { d: 'M7 4h10l-1 6a4 4 0 0 1-8 0L7 4z' }]],
    confession: [['path', { d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z' }]],
    'messes-speciales': [['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }], ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }]],
    litanies: [['line', { x1: 8, y1: 6, x2: 21, y2: 6 }], ['line', { x1: 8, y1: 12, x2: 21, y2: 12 }], ['line', { x1: 8, y1: 18, x2: 21, y2: 18 }], ['circle', { cx: 4, cy: 6, r: 1 }], ['circle', { cx: 4, cy: 12, r: 1 }], ['circle', { cx: 4, cy: 18, r: 1 }]],
    sacrements: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v10' }], ['path', { d: 'M8 11h8' }]],
    devotions: [['polygon', { points: '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2' }]],
    exorcismes: [['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }], ['path', { d: 'M12 8v8' }], ['path', { d: 'M9 11h6' }]]
  };
  for (const [tag, attrs] of (map[catId] || map.ordo)) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    svg.appendChild(node);
  }
  return svg;
}

function getBasePath(lang = getLanguage()) {
  return lang === 'en' || lang === 'es'
    ? `./data/i18n/${lang}/missel-complet`
    : './data/missel-complet';
}

async function fetchJson(url) {
  return fetchJsonDeduped(url);
}

export async function loadMissalLibraryIndex(lang = getLanguage()) {
  if (INDEX_CACHE.has(lang)) return INDEX_CACHE.get(lang);
  const idx = await fetchJson(`${getBasePath(lang)}/index.json`);
  INDEX_CACHE.set(lang, idx);
  return idx;
}

async function loadCategoryPack(catId, lang = getLanguage()) {
  const key = `${lang}:${catId}`;
  if (PACK_CACHE.has(key)) return PACK_CACHE.get(key);
  const pack = await fetchJson(`${getBasePath(lang)}/items/${encodeURIComponent(catId)}.json`);
  PACK_CACHE.set(key, pack);
  return pack;
}

function appendInlineCrosses(node, text) {
  const parts = String(text || '').split(/(✠|†)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part === '✠' || part === '†') {
      node.appendChild(el('span', 'missal-cross-mark', '✠'));
    } else {
      node.appendChild(document.createTextNode(part));
    }
  }
}

function renderLiturgicalBlock(parent, text) {
  const lines = String(text || '').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const isRubric = /^\[(?:Rubrique|Rubric|Rúbrica|Rubrica)\]/i.test(line);
    const p = el('p', isRubric ? 'missal-rubric-line' : 'missal-text-line');
    if (isRubric) {
      appendInlineCrosses(p, line.replace(/^\[(?:Rubrique|Rubric|Rúbrica|Rubrica)\]\s*/i, ''));
    } else if (/^([℣℟SMOP]\.)/.test(line)) {
      const mark = line.slice(0, 2);
      const rest = line.slice(2).trim();
      p.appendChild(el('span', 'liturgical-vr-mark', `${mark} `));
      appendInlineCrosses(p, rest);
    } else {
      appendInlineCrosses(p, line);
    }
    parent.appendChild(p);
  }
}

async function downloadAllOffline(btn, statusEl) {
  const lang = getLanguage();
  btn.disabled = true;
  try {
    const idx = await loadMissalLibraryIndex(lang);
    const base = getBasePath(lang);
    const urls = [`${base}/index.json`, ...(idx.categories || []).map((c) => `${base}/items/${c.id}.json`)];
    let done = 0;
    const cache = typeof caches !== 'undefined' ? await caches.open('ma-priere-missal-offline-v1') : null;
    for (const url of urls) {
      const r = await fetch(url);
      if (r.ok && cache) await cache.put(url, r.clone());
      done += 1;
      statusEl.textContent = L(`Téléchargement : ${done}/${urls.length}…`, `Downloading: ${done}/${urls.length}…`, `Descargando: ${done}/${urls.length}…`, lang);
    }
    statusEl.textContent = L(
      `Tout le Missel prêt hors connexion ✓ (${urls.length} fichiers)`,
      `Complete Missal ready offline ✓ (${urls.length} files)`,
      `Misal completo listo sin conexión ✓ (${urls.length} archivos)`,
      lang
    );
    hostCallbacks.showToast?.(L('Tout le Missel est disponible hors connexion ✓', 'Complete Missal saved for offline use ✓', 'Misal completo guardado sin conexión ✓', lang));
  } catch {
    statusEl.textContent = L('Téléchargement impossible hors ligne.', 'Unable to download offline.', 'No se pudo descargar sin conexión.', lang);
  } finally {
    btn.disabled = false;
  }
}

function buildLangToggleBar(lang) {
  const bar = el('div', 'segmented-control mlib-lang-tabs');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', L('Langue liturgique', 'Liturgical language', 'Idioma litúrgico', lang));
  const opts = [
    ['fr', L('Français', 'English', 'Español', lang)],
    ['bi', L('Bilingue', 'Bilingual', 'Bilingüe', lang)],
    ['la', L('Latin', 'Latin', 'Latín', lang)]
  ];
  for (const [val, lbl] of opts) {
    const b = el('button', `segment-btn${state.langMode === val ? ' active' : ''}`, lbl);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(state.langMode === val));
    b.addEventListener('click', () => {
      state.langMode = val;
      try { localStorage.setItem(LANG_MODE_KEY, val); } catch { /* ignoré */ }
      window.dispatchEvent(new CustomEvent('mpq:missal-lang-changed', { detail: val }));
      renderLibrary();
    });
    bar.appendChild(b);
  }
  return bar;
}

function buildItemRowButton(item, _lang) {
  const btn = el('button', 'mlib-item-card');
  btn.type = 'button';
  const main = el('div', 'mlib-item-main');
  main.appendChild(el('strong', 'mlib-item-title', item.title));
  if (item.latinTitle) main.appendChild(el('span', 'mlib-item-latin', item.latinTitle));
  if (item.subtitle) main.appendChild(el('span', 'mlib-item-sub', item.subtitle));
  const chev = el('span', 'mlib-item-chev', '›');
  chev.setAttribute('aria-hidden', 'true');
  btn.append(main, chev);
  btn.addEventListener('click', () => {
    state.screen = 'reader';
    state.catId = item.cat;
    state.itemId = item.id;
    hostCallbacks.onReplaceHistory?.();
    renderLibrary();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  return btn;
}

export async function renderLibrary() {
  const container = hostCallbacks.containerEl;
  if (!container) return;
  const seq = (renderSeq += 1);
  const lang = getLanguage();

  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') state.langMode = saved;
  } catch { /* ignoré */ }

  container.replaceChildren(el('p', 'empty-sub mlib-loading', L('Chargement du Missel complet…', 'Loading Complete Missal…', 'Cargando Misal completo…', lang)));

  let idx;
  try {
    idx = await loadMissalLibraryIndex(lang);
  } catch {
    if (seq !== renderSeq) return;
    const errBox = el('div', 'ios-card mlib-error-card');
    errBox.appendChild(el('p', 'empty-title', L('Missel complet indisponible hors connexion', 'Complete Missal unavailable offline', 'Misal completo no disponible sin conexión', lang)));
    const retry = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', lang));
    retry.type = 'button';
    retry.addEventListener('click', () => renderLibrary());
    errBox.appendChild(retry);
    container.replaceChildren(errBox);
    return;
  }
  if (seq !== renderSeq) return;

  const frag = document.createDocumentFragment();

  if (state.screen === 'reader' && state.itemId) {
    const entry = idx.items.find((x) => x.id === state.itemId);
    if (!entry) {
      state.screen = 'home';
      state.itemId = '';
      return renderLibrary();
    }
    const catMeta = idx.categories.find((c) => c.id === entry.cat);
    let pack;
    try {
      pack = await loadCategoryPack(entry.cat, lang);
    } catch {
      if (seq !== renderSeq) return;
      const errBox = el('article', 'prayer-sheet');
      errBox.appendChild(
        el(
          'p',
          'empty-sub',
          L(
            'Ce texte n’est pas disponible hors connexion. Reconnectez-vous pour l’ouvrir.',
            'This text is not available offline. Reconnect to open it.',
            'Este texto no está disponible sin conexión. Vuelve a conectarte para abrirlo.',
            lang
          )
        )
      );
      const retry = el('button', 'btn-outline-ios', t('common.retry', null, lang));
      retry.type = 'button';
      retry.addEventListener('click', () => renderLibrary());
      errBox.appendChild(retry);
      container.replaceChildren(errBox);
      return;
    }
    if (seq !== renderSeq) return;
    const item = pack.items.find((x) => x.id === entry.id);
    if (!item) {
      state.screen = 'cat';
      return renderLibrary();
    }

    const backBar = el('div', 'mlib-back-row');
    const isDirect = Boolean(hostCallbacks.directReturn);
    const backBtn = el(
      'button',
      'btn-outline-ios mlib-back-btn',
      isDirect
        ? `‹ ${hostCallbacks.returnLabel || L('Retour', 'Back', 'Volver', lang)}`
        : `‹ ${catMeta?.label || L('Tout le Missel', 'Full Missal', 'Misal completo', lang)}`
    );
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      if (isDirect && typeof hostCallbacks.onExit === 'function') {
        hostCallbacks.onExit();
        return;
      }
      state.screen = state.catId ? 'cat' : 'home';
      state.itemId = '';
      hostCallbacks.onReplaceHistory?.();
      renderLibrary();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    backBar.appendChild(backBtn);
    backBar.appendChild(buildLangToggleBar(lang));
    frag.appendChild(backBar);

    const headCard = el('article', 'prayer-sheet missal-header-sheet mlib-reader-head');
    if (item.group || catMeta?.label) {
      headCard.appendChild(el('span', 'missal-rank-pill', item.group || catMeta.label));
    }
    const isLatinOnly = state.langMode === 'la';
    const primaryTitle = isLatinOnly && item.latinTitle ? item.latinTitle : item.title;
    const secondaryTitle = isLatinOnly && item.latinTitle ? item.title : item.latinTitle;
    headCard.appendChild(el('h1', 'prayer-cover-title missal-feast-title', primaryTitle));
    if (secondaryTitle && secondaryTitle !== primaryTitle) headCard.appendChild(el('p', 'missal-latin-title', secondaryTitle));
    if (item.subtitle && !isLatinOnly) headCard.appendChild(el('p', 'mlib-reader-sub', item.subtitle));
    headCard.appendChild(createPaperComfortBar({ includeNotesToggle: true, includeImmersiveToggle: true, lang }));

    const actions = el('div', 'mlib-reader-actions');
    if (item.sections?.length > 1) {
      const toc = createCollapsibleToc({
        label: L(`Sommaire (${item.sections.length})`, `Contents (${item.sections.length})`, `Índice (${item.sections.length})`, lang),
        items: item.sections.map((s, idx) => ({ id: `${idx}-${s.id}`, label: s.label })),
        onSelect: (it) => document.getElementById(`mlib-sec-${it.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      });
      actions.appendChild(toc.wrap);
    }
    if (typeof hostCallbacks.onSaveToCarnet === 'function') {
      const saveBtn = el('button', 'btn-outline-ios mlib-save-btn', L('+ Ajouter au Carnet', '+ Add to Notebook', '+ Añadir al Cuaderno', lang));
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', async () => {
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        try {
          const textOut = item.sections
            .map((s) => `# ${s.label}\n${state.langMode === 'la' ? (s.la || s.t) : (s.t || s.la)}`)
            .join('\n\n');
          await hostCallbacks.onSaveToCarnet({
            title: item.title,
            content: textOut,
            folder: L('Missel', 'Missal', 'Misal', lang)
          });
        } finally {
          saveBtn.disabled = false;
        }
      });
      actions.appendChild(saveBtn);
    }
    headCard.appendChild(actions);
    frag.appendChild(headCard);

    const bodySheet = el('article', 'prayer-sheet missal-body-sheet');
    for (let sIdx = 0; sIdx < (item.sections || []).length; sIdx += 1) {
      const sec = item.sections[sIdx];
      const secBox = el('section', 'missal-section');
      secBox.id = `mlib-sec-${sIdx}-${sec.id}`;
      const h2 = el('h2', 'missal-section-title');
      h2.appendChild(el('span', '', sec.label));
      secBox.appendChild(h2);

      if (state.langMode === 'bi' && sec.t && sec.la && sec.t !== sec.la) {
        const grid = el('div', 'missal-bilingual-grid');
        const colV = el('div', 'missal-lang-col');
        colV.appendChild(el('span', 'missal-col-tag', L('Français', 'English', 'Español', lang)));
        renderLiturgicalBlock(colV, sec.t);
        const colL = el('div', 'missal-lang-col missal-col-latin');
        colL.appendChild(el('span', 'missal-col-tag', L('Latin', 'Latin', 'Latín', lang)));
        renderLiturgicalBlock(colL, sec.la);
        grid.append(colV, colL);
        secBox.appendChild(grid);
      } else if (state.langMode === 'la') {
        const col = el('div', 'missal-body-text missal-col-latin');
        renderLiturgicalBlock(col, sec.la || sec.t);
        secBox.appendChild(col);
      } else {
        const col = el('div', 'missal-body-text');
        renderLiturgicalBlock(col, sec.t || sec.la);
        secBox.appendChild(col);
      }
      bodySheet.appendChild(secBox);
    }
    if (item.source) {
      bodySheet.appendChild(el('p', 'missal-source-credit', `${L('Source', 'Source', 'Fuente', lang)} : ${item.source}`));
    }
    frag.appendChild(bodySheet);
    container.replaceChildren(frag);
    return;
  }

  if (state.screen === 'calendar') {
    const backBar = el('div', 'mlib-back-row');
    const backBtn = el('button', 'btn-outline-ios mlib-back-btn', `‹ ${L('Tout le Missel', 'Full Missal', 'Misal completo', lang)}`);
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      state.screen = 'home';
      state.searchQuery = '';
      renderLibrary();
    });
    backBar.appendChild(backBtn);
    frag.appendChild(backBar);

    const head = el('div', 'prayer-sheet mlib-hero-card');
    head.appendChild(el('h1', 'prayer-cover-title missal-feast-title', L('Propre de l’année & Semaine Sainte (1962)', 'Proper of the Year & Holy Week (1962)', 'Propio del año y Semana Santa (1962)', lang)));
    head.appendChild(el('p', 'mlib-reader-sub', L(
      'Temporal, Semaine Sainte, Fêtes du Seigneur et Sanctoral — 365 jours issus du Missel romain 1962.',
      'Temporal, Holy Week, Feasts of the Lord, and Sanctoral — 365 days from the 1962 Roman Missal.',
      'Temporal, Semana Santa, Fiestas del Señor y Santoral — 365 días del Misal romano de 1962.',
      lang
    )));
    const sInput = el('input', 'ios-input mlib-search-input');
    sInput.type = 'search';
    sInput.placeholder = L('Rameaux, Noël, saint Joseph…', 'Palm Sunday, Christmas, Joseph…', 'Ramos, Navidad, san José…', lang);
    sInput.setAttribute('aria-label', sInput.placeholder);
    head.appendChild(el('div', 'mlib-search-wrap')).appendChild(sInput);

    let showAllDays = false;
    const calScopeBar = el('div', 'segmented-control mlib-lang-tabs');
    calScopeBar.setAttribute('role', 'group');
    calScopeBar.setAttribute('aria-label', L('Filtrer le calendrier annuel', 'Filter annual calendar', 'Filtrar calendario anual', lang));
    const btnFeasts = el('button', 'segment-btn active', L('Fêtes & dimanches', 'Feasts & Sundays', 'Fiestas y domingos', lang));
    btnFeasts.type = 'button';
    btnFeasts.setAttribute('aria-pressed', 'true');
    const btnAll365 = el('button', 'segment-btn', L('Tous les jours (365)', 'All days (365)', 'Todos los días (365)', lang));
    btnAll365.type = 'button';
    btnAll365.setAttribute('aria-pressed', 'false');
    calScopeBar.append(btnFeasts, btnAll365);
    head.appendChild(calScopeBar);
    frag.appendChild(head);

    const listHost = el('div', 'mlib-results-area');
    frag.appendChild(listHost);
    container.replaceChildren(frag);

    const curYr = new Date().getFullYear();
    const yearNum = Math.max(2025, Math.min(2035, curYr));
    const yearStr = String(yearNum);
    const [calData, titleMap] = await Promise.all([
      fetchJson(`./data/missel-1962/cal/${yearStr}.json`).catch(() => ({})),
      lang !== 'fr' ? fetchJson(`./data/i18n/${lang}/missel-1962/titles.json`).catch(() => null) : Promise.resolve(null)
    ]);
    if (seq !== renderSeq) return;

    const easterD = getEasterDate(yearNum);
    const shiftDateIso = (d, delta) => {
      const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    };
    const palmIso = shiftDateIso(easterD, -7);
    const holySatIso = shiftDateIso(easterD, -1);
    const easterIso = shiftDateIso(easterD, 0);
    const pentSatIso = shiftDateIso(easterD, 55);
    const dec25 = new Date(yearNum, 11, 25);
    const advOffset = dec25.getDay() === 0 ? 28 : 21 + dec25.getDay();
    const adventIso = shiftDateIso(dec25, -advOffset);

    const bucketDefs = [
      { id: 'holy-week', label: L('Semaine Sainte (Rameaux → Vigile Pascale)', 'Holy Week (Palm Sunday → Easter Vigil)', 'Semana Santa (Ramos → Vigilia Pascual)', lang) },
      { id: 'advent-xmas', label: L('Avent & Temps de Noël', 'Advent & Christmas', 'Adviento y Navidad', lang) },
      { id: 'epiph-lent', label: L('Épiphanie, Septuagésime & Carême', 'Epiphany, Septuagesima & Lent', 'Epifanía, Septuagésima y Cuaresma', lang) },
      { id: 'easter', label: L('Temps pascal & Pentecôte', 'Eastertide & Pentecost', 'Tiempo pascual y Pentecostés', lang) },
      { id: 'pent', label: L('Temps après la Pentecôte & Sanctoral', 'Time after Pentecost & Sanctoral', 'Después de Pentecostés y Santoral', lang) }
    ];
    const classify = (iso) => {
      if (iso >= palmIso && iso <= holySatIso) return 'holy-week';
      if (iso >= adventIso || iso <= `${yearStr}-01-05`) return 'advent-xmas';
      if (iso >= `${yearStr}-01-06` && iso < palmIso) return 'epiph-lent';
      if (iso >= easterIso && iso <= pentSatIso) return 'easter';
      return 'pent';
    };
    const translateCalTitle = (rawTitle) => {
      if (!rawTitle || lang === 'fr' || !titleMap) return rawTitle || '';
      return titleMap[rawTitle] || rawTitle;
    };
    const entries = Object.entries(calData)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, val]) => ({
        iso,
        title: translateCalTitle(val?.t) || iso,
        latin: val?.tl || '',
        rank: val?.r || 4,
        cat: classify(iso)
      }));

    const drawCal = () => {
      listHost.replaceChildren();
      const q = norm(sInput.value);
      const filtered = q
        ? entries.filter((e) => norm(`${e.title} ${e.latin} ${e.iso}`).includes(q))
        : entries;
      if (!filtered.length) {
        listHost.appendChild(el('p', 'empty-sub mlib-empty', L('Aucune messe trouvée.', 'No Mass found.', 'No se encontró ninguna misa.', lang)));
        return;
      }
      for (const b of bucketDefs) {
        const rows = filtered.filter((e) => e.cat === b.id);
        if (!rows.length) continue;
        // Par défaut : Fêtes & dimanches pour rester lisible ; bascule explicite vers les 365 jours complets
        const shown = q || showAllDays || b.id === 'holy-week'
          ? rows
          : rows.filter((e) => e.rank <= 3 || new Date(`${e.iso}T12:00:00Z`).getUTCDay() === 0);
        const sec = el('section', 'mlib-group-block');
        sec.appendChild(el('h2', 'mlib-group-heading', `${b.label} (${shown.length})`));
        const list = el('div', 'mlib-item-list');
        for (const e of shown) {
          const btn = el('button', 'mlib-item-card');
          btn.type = 'button';
          const main = el('div', 'mlib-item-main');
          main.appendChild(el('strong', 'mlib-item-title', e.title));
          if (e.latin) main.appendChild(el('span', 'mlib-item-latin', e.latin));
          main.appendChild(el('span', 'mlib-item-sub', e.iso));
          const chev = el('span', 'mlib-item-chev', '›');
          chev.setAttribute('aria-hidden', 'true');
          btn.append(main, chev);
          btn.addEventListener('click', () => hostCallbacks.onOpenDailyDate?.(e.iso));
          list.appendChild(btn);
        }
        sec.appendChild(list);
        listHost.appendChild(sec);
      }
    };
    btnFeasts.addEventListener('click', () => {
      showAllDays = false;
      btnFeasts.classList.add('active');
      btnFeasts.setAttribute('aria-pressed', 'true');
      btnAll365.classList.remove('active');
      btnAll365.setAttribute('aria-pressed', 'false');
      drawCal();
    });
    btnAll365.addEventListener('click', () => {
      showAllDays = true;
      btnAll365.classList.add('active');
      btnAll365.setAttribute('aria-pressed', 'true');
      btnFeasts.classList.remove('active');
      btnFeasts.setAttribute('aria-pressed', 'false');
      drawCal();
    });
    sInput.addEventListener('input', drawCal);
    drawCal();
    return;
  }

  if (state.screen === 'cat' && state.catId) {
    const catMeta = idx.categories.find((c) => c.id === state.catId);
    if (!catMeta) {
      state.screen = 'home';
      return renderLibrary();
    }
    const backBar = el('div', 'mlib-back-row');
    const backBtn = el('button', 'btn-outline-ios mlib-back-btn', `‹ ${L('Tout le Missel', 'Full Missal', 'Misal completo', lang)}`);
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      state.screen = 'home';
      state.catId = '';
      hostCallbacks.onReplaceHistory?.();
      renderLibrary();
    });
    backBar.appendChild(backBtn);
    frag.appendChild(backBar);

    const head = el('div', 'prayer-sheet mlib-hero-card');
    head.appendChild(el('h1', 'prayer-cover-title missal-feast-title', catMeta.label));
    head.appendChild(el('p', 'mlib-reader-sub', catMeta.subtitle));
    frag.appendChild(head);

    const items = idx.items.filter((x) => x.cat === catMeta.id);
    const groups = new Map();
    for (const it of items) {
      const g = it.group || '';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(it);
    }
    for (const [gName, gItems] of groups.entries()) {
      const sec = el('section', 'mlib-group-block');
      if (gName) sec.appendChild(el('h2', 'mlib-group-heading', gName));
      const list = el('div', 'mlib-item-list');
      for (const it of gItems) list.appendChild(buildItemRowButton(it, lang));
      sec.appendChild(list);
      frag.appendChild(sec);
    }
    container.replaceChildren(frag);
    return;
  }

  // Home screen: hero + instant search + 7 category tiles + offline download
  const hero = el('div', 'prayer-sheet mlib-hero-card');
  hero.appendChild(el('h1', 'prayer-cover-title missal-feast-title', L('Missel complet (1962)', 'Complete Missal (1962)', 'Misal completo (1962)', lang)));
  hero.appendChild(el('p', 'mlib-reader-sub', L(
    'Ordinaire de la Messe, Communion, Confession, Messes spéciales & votives, Litanies, les 7 Sacrements, Dévotions et Exorcismes & Délivrance — bilingue & hors connexion.',
    'Order of Mass, Communion, Confession, Special & Votive Masses, Litanies, the 7 Sacraments, Devotions & Exorcisms & Deliverance — bilingual & offline.',
    'Ordinario de la Misa, Comunión, Confesión, Misas especiales y votivas, Letanías, los 7 Sacramentos, Devociones y Exorcismos y Liberación — bilingüe y sin conexión.',
    lang
  )));
  const searchWrap = el('div', 'mlib-search-wrap');
  const searchInput = el('input', 'ios-input mlib-search-input');
  searchInput.type = 'search';
  searchInput.id = 'mlib-search-input';
  searchInput.value = state.searchQuery;
  searchInput.placeholder = L(
    'Mariage, baptême, examen, litanie…',
    'Marriage, baptism, exam, litany…',
    'Matrimonio, bautismo, examen, letanía…',
    lang
  );
  searchInput.setAttribute('aria-label', searchInput.placeholder);
  searchWrap.appendChild(searchInput);
  hero.appendChild(searchWrap);
  frag.appendChild(hero);

  const resultsBox = el('div', 'mlib-results-area');
  const renderHomeBody = () => {
    resultsBox.replaceChildren();
    const q = norm(state.searchQuery);
    if (q) {
      const hits = idx.items.filter((it) => norm(`${it.title} ${it.latinTitle} ${it.subtitle} ${it.group}`).includes(q));
      if (!hits.length) {
        resultsBox.appendChild(el('p', 'empty-sub mlib-empty', L('Aucun texte du Missel trouvé pour cette recherche.', 'No Missal text matched your search.', 'No se encontró ningún texto del Misal.', lang)));
      } else {
        const list = el('div', 'mlib-item-list');
        for (const h of hits) list.appendChild(buildItemRowButton(h, lang));
        resultsBox.appendChild(list);
      }
      return;
    }

    const grid = el('div', 'mlib-cat-grid');
    for (const cat of idx.categories) {
      const count = idx.items.filter((x) => x.cat === cat.id).length;
      const card = el('button', 'mlib-cat-card');
      card.type = 'button';
      card.dataset.mlibCat = cat.id;
      const ic = el('span', 'mlib-cat-icon');
      ic.appendChild(createIconSvg(cat.id, 20));
      const badge = el('span', 'mlib-cat-count', String(count));
      const top = el('div', 'mlib-cat-top');
      top.append(ic, badge);
      card.append(top, el('strong', 'mlib-cat-title', cat.label), el('span', 'mlib-cat-sub', cat.subtitle));
      card.addEventListener('click', () => {
        state.screen = 'cat';
        state.catId = cat.id;
        hostCallbacks.onReplaceHistory?.();
        renderLibrary();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      grid.appendChild(card);
    }
    // 9e tuile : accès direct au calendrier annuel 1962 (distinct des 76 textes de référence du Missel)
    const calCard = el('button', 'mlib-cat-card');
    calCard.type = 'button';
    calCard.dataset.mlibCat = 'propre-annee';
    const calIc = el('span', 'mlib-cat-icon');
    calIc.appendChild(createIconSvg('messes-speciales', 20));
    const calTop = el('div', 'mlib-cat-top');
    calTop.append(calIc, el('span', 'mlib-cat-count', L('365 j.', '365 d.', '365 d.', lang)));
    calCard.append(
      calTop,
      el('strong', 'mlib-cat-title', L('Propre de l’année & Semaine Sainte', 'Proper of the Year & Holy Week', 'Propio del año y Semana Santa', lang)),
      el('span', 'mlib-cat-sub', L('Calendrier 1962 (hors décompte des 76 textes) : Temporal, Triduum & Sanctoral', '1962 Calendar (separate from the 76 texts): Temporal, Triduum & Sanctoral', 'Calendario 1962 (aparte de los 76 textos): Temporal, Triduo y Santoral', lang))
    );
    calCard.addEventListener('click', () => {
      state.screen = 'calendar';
      renderLibrary();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    grid.appendChild(calCard);
    resultsBox.appendChild(grid);

    const offlineBar = el('div', 'missal-offline-bar mlib-offline-bar');
    const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L('Mode avion : télécharger tout le Missel (~850 Ko)', 'Airplane mode: download full Missal (~850 KB)', 'Modo avión: descargar el Misal completo (~850 KB)', lang));
    dlBtn.type = 'button';
    const dlStatus = el('span', 'field-help missal-offline-status', '');
    dlBtn.addEventListener('click', () => downloadAllOffline(dlBtn, dlStatus));
    offlineBar.append(dlBtn, dlStatus);
    resultsBox.appendChild(offlineBar);
  };

  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    renderHomeBody();
  });
  renderHomeBody();
  frag.appendChild(resultsBox);

  container.replaceChildren(frag);
}

export function getMissalLibraryState() {
  return { screen: state.screen, catId: state.catId, itemId: state.itemId };
}

export async function openMissalLibrary(opts = {}) {
  hostCallbacks = {
    ...hostCallbacks,
    ...opts,
    directReturn: Boolean(opts.directReturn && opts.initialItemId),
    returnLabel: opts.returnLabel || ''
  };
  if (!initialized) {
    initialized = true;
    window.addEventListener('mpq:lang-changed', () => {
      const container = hostCallbacks.containerEl;
      if (container && !container.classList.contains('hidden')) {
        renderLibrary();
      }
    });
  }
  if (opts.initialItemId) {
    // Afficher immédiatement le lecteur cible dès chargement de l'index sans flash du catalogue
    state.screen = 'reader';
    state.itemId = opts.initialItemId;
    const idx = await loadMissalLibraryIndex(getLanguage()).catch(() => null);
    const hit = idx?.items?.find((x) => x.id === opts.initialItemId);
    if (hit) {
      state.catId = hit.cat;
      state.itemId = hit.id;
    } else {
      state.screen = 'home';
      state.itemId = '';
    }
  } else if (opts.initialCatId) {
    state.screen = 'cat';
    state.catId = opts.initialCatId;
    state.itemId = '';
  } else if (opts.resetToHome) {
    state.screen = 'home';
    state.catId = '';
    state.itemId = '';
  }
  await renderLibrary();
}
