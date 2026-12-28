/* =========================================================
   MODULE 4 : CATÉCHISME DE L'ÉGLISE CATHOLIQUE INTÉGRAL (CEC)
   - Numéros §§ 1–2865 complets (42 sections légères) · FR / EN / ES
   - Saut direct par numéro (§ 1324, CCC 2558, CIC 2558, CEC 2558) + filtrage par Partie
   - Chargement 100 % paresseux + mode avion à la carte
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { createCollapsibleFilterBar } from '../collapsible-ui.js';
import { L, getLanguage } from '../i18n.js';

const LAST_READING_KEY = 'mpq_last_reading_v1';

let indexCache = null;
let indexLang = '';
const sectionCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  onSaveToCarnet: async (_payload) => {},
  showToast: (_msg) => {}
};

let state = {
  screen: 'catalog', // 'catalog' | 'reader'
  partFilter: 'all', // 'all' | 'p1' | 'p2' | 'p3' | 'p4'
  searchQuery: '',
  sectionId: '',
  highlightPara: 0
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

function getCecIndexUrl(lang = getLanguage()) {
  return lang === 'fr' ? './data/cec/index.json' : `./data/i18n/${lang}/cec/index.json`;
}

function getCecSectionUrl(secId, lang = getLanguage()) {
  const enc = encodeURIComponent(secId);
  return lang === 'fr' ? `./data/cec/sections/${enc}.json` : `./data/i18n/${lang}/cec/sections/${enc}.json`;
}

function getSectionPartGroup(sec) {
  if (sec?.partGroup) return sec.partGroup;
  const id = String(sec?.id || '');
  if (id === 'prologue') return 'prologue';
  const m = id.match(/^(p[1-4])(?:-|$)/);
  return m ? m[1] : '';
}

async function loadIndex(lang = getLanguage()) {
  if (indexCache && indexLang === lang) return indexCache;
  const r = await fetch(getCecIndexUrl(lang));
  if (!r.ok) {
    throw new Error(L(
      'Index du Catéchisme indisponible hors connexion.',
      'Catechism index unavailable offline.',
      'Índice del Catecismo no disponible sin conexión.',
      lang
    ));
  }
  indexCache = await r.json();
  indexLang = lang;
  return indexCache;
}

async function loadSection(secId, lang = getLanguage()) {
  const cacheKey = `${lang}:${secId}`;
  if (sectionCache.has(cacheKey)) return sectionCache.get(cacheKey);
  const r = await fetch(getCecSectionUrl(secId, lang));
  if (!r.ok) {
    throw new Error(L(
      'Section du Catéchisme indisponible hors connexion.',
      'Catechism section unavailable offline.',
      'Sección del Catecismo no disponible sin conexión.',
      lang
    ));
  }
  const data = await r.json();
  sectionCache.set(cacheKey, data);
  return data;
}

function saveLastCecReading(paraNum) {
  const lang = getLanguage();
  try {
    localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        type: 'catechism',
        id: Number(paraNum),
        title: L(`CEC § ${paraNum}`, `CCC § ${paraNum}`, `CEC § ${paraNum}`, lang),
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
  const m = cleaned.match(/^(?:(?:cec|ccc|cic|catechisme|catechism|catecismo)\s*(?:§|#|n[°º]|no\.?)?|§|#|n[°º]|no\.?)?\s*(\d{1,4})(?:\s*[-–]\s*\d{1,4})?$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return n >= 1 && n <= 2865 ? n : 0;
}

async function downloadAllCecOffline(sections, statusEl, btn) {
  if (!sections?.length) return;
  const lang = getLanguage();
  btn.disabled = true;
  let done = 0;
  let okCount = 0;
  let failCount = 0;
  const urls = [getCecIndexUrl(lang), ...sections.map((s) => getCecSectionUrl(s.id, lang))];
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
          `Téléchargement hors ligne : ${done} / ${total} sections…`,
          `Offline download: ${done} / ${total} files…`,
          `Descarga sin conexión: ${done} / ${total} archivos…`,
          lang
        );
      }
    }
    if (failCount === 0) {
      if (statusEl) {
        statusEl.textContent = L(
          `Catéchisme complet prêt pour le mode avion ✓ (${sections.length} sections · ~1,5 Mo)`,
          `Complete Catechism ready for offline mode ✓ (${sections.length} sections · ~1.3 MB)`,
          `Catecismo completo listo para el modo sin conexión ✓ (${sections.length} secciones · ~1,4 MB)`,
          lang
        );
      }
      hostCallbacks.showToast?.(L(
        'Catéchisme complet prêt pour le mode avion ✓',
        'Complete Catechism ready for offline mode ✓',
        'Catecismo completo listo sin conexión ✓',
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

function renderCatalog(container, idx) {
  const lang = getLanguage();
  const frag = document.createDocumentFragment();
  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', L(
    'Magistère · §§ 1–2865',
    'Magisterium · §§ 1–2865',
    'Magisterio · §§ 1–2865',
    lang
  )));
  hero.appendChild(el('h1', 'prayer-cover-title', idx.title || L(
    'Catéchisme de l’Église Catholique',
    'Catechism of the Catholic Church',
    'Catecismo de la Iglesia Católica',
    lang
  )));
  hero.appendChild(el('p', 'lp-intro-subtitle', L(
    'Texte intégral français (Profession de foi, Sacrements, Vie dans le Christ, Prière chrétienne).',
    'Complete English text (Profession of Faith, Sacraments, Life in Christ, Christian Prayer).',
    'Texto íntegro en español (Profesión de fe, Sacramentos, Vida en Cristo, Oración cristiana).',
    lang
  )));
  frag.appendChild(hero);

  // Saut direct § N ou filtre titre
  const searchForm = el('form', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = L(
    'Ex. 1324, 2558 ou thème…',
    'E.g. CCC 2558, 1324, or topic…',
    'P. ej. CEC 2558, 1324 o tema…',
    lang
  );
  input.setAttribute('aria-label', L(
    'Aller à un paragraphe du Catéchisme ou filtrer les sections',
    'Go to a Catechism paragraph or filter sections',
    'Ir a un párrafo del Catecismo o filtrar secciones',
    lang
  ));
  input.value = state.searchQuery;
  const goBtn = el('button', 'btn-secondary-ios', L('Aller', 'Go', 'Ir', lang));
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
    { id: 'all', label: L('Toutes les parties', 'All parts', 'Todas las partes', lang), short: '' },
    { id: 'p1', label: L('1re · Credo', 'Part 1 · Creed', '1.ª · Credo', lang), short: L('Credo', 'Creed', 'Credo', lang) },
    { id: 'p2', label: L('2e · Sacrements', 'Part 2 · Sacraments', '2.ª · Sacramentos', lang), short: L('Sacrements', 'Sacraments', 'Sacramentos', lang) },
    { id: 'p3', label: L('3e · Vie morale', 'Part 3 · Moral Life', '3.ª · Vida moral', lang), short: L('Vie morale', 'Moral Life', 'Vida moral', lang) },
    { id: 'p4', label: L('4e · Prière', 'Part 4 · Prayer', '4.ª · Oración', lang), short: L('Prière', 'Prayer', 'Oración', lang) }
  ];
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', L('Parties du Catéchisme', 'Parts of the Catechism', 'Partes del Catecismo', lang));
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
    label: L('Filtrer par partie', 'Filter by part', 'Filtrar por parte', lang),
    activeSummary: activePart?.short || '',
    contentEl: pills
  });
  frag.appendChild(filterBar.wrap);

  const listWrap = el('div', '');
  renderSectionsList(listWrap, idx);
  frag.appendChild(listWrap);

  // Mode avion complet (~1.5 Mo)
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L(
    'Mode avion : télécharger le CEC complet (~1,5 Mo)',
    'Offline mode: download complete CCC (~1.3 MB)',
    'Modo sin conexión: descargar el CEC completo (~1,4 MB)',
    lang
  ));
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllCecOffline(idx.sections, dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  frag.appendChild(el('p', 'missal-source-credit', idx.credit || L(
    'Texte officiel français — Libreria Editrice Vaticana (vatican.va).',
    'Official English text — Libreria Editrice Vaticana (vatican.va).',
    'Texto oficial en español — Libreria Editrice Vaticana (vatican.va).',
    lang
  )));
  container.replaceChildren(frag);
}

function renderSectionsList(wrap, idx) {
  const lang = getLanguage();
  const q = norm(state.searchQuery);
  const paraNum = parseParaNumber(state.searchQuery);
  const filtered = (idx.sections || []).filter((sec) => {
    if (paraNum > 0) return paraNum >= sec.from && paraNum <= sec.to;
    if (state.partFilter !== 'all') {
      const grp = getSectionPartGroup(sec);
      if (state.partFilter === 'p1' && grp !== 'p1' && grp !== 'prologue') return false;
      if (state.partFilter !== 'p1' && grp !== state.partFilter) return false;
    }
    if (!q) return true;
    const hay = norm(`${sec.part} ${sec.title} ${sec.from} ${sec.to}`);
    return hay.includes(q);
  });

  wrap.replaceChildren();
  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', L(
      'Aucune section ne correspond à cette recherche.',
      'No section matches this search.',
      'Ninguna sección coincide con esta búsqueda.',
      lang
    )));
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
  const lang = getLanguage();
  const sections = idx.sections || [];
  const rawIdx = sections.findIndex((s) => s.id === state.sectionId);
  const sIdx = rawIdx >= 0 ? rawIdx : 0;
  const secMeta = sections[sIdx];
  if (!secMeta) return;
  state.sectionId = secMeta.id;
  saveLastCecReading(state.highlightPara || secMeta.from);

  container.replaceChildren(el('p', 'empty-sub', L(
    'Chargement de la section…',
    'Loading section…',
    'Cargando la sección…',
    lang
  )));

  let secData;
  try {
    secData = await loadSection(secMeta.id, lang);
  } catch (err) {
    if (seq !== renderSeq) return;
    const errBox = el('div', 'info-card');
    errBox.appendChild(el('strong', '', L(
      'Section indisponible hors connexion',
      'Section unavailable offline',
      'Sección no disponible sin conexión',
      lang
    )));
    errBox.appendChild(el('p', 'field-help', err?.message || L(
      'Téléchargez le CEC complet depuis le catalogue pour le mode avion.',
      'Download the complete CCC from the catalog for offline mode.',
      'Descarga el CEC completo desde el catálogo para el modo sin conexión.',
      lang
    )));
    const retryBtn = el('button', 'btn-primary-soft', L('Réessayer', 'Retry', 'Reintentar', lang));
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => renderCatechism());
    const backBtn = el('button', 'btn-outline-ios', L('← Toutes les sections', '← All sections', '← Todas las secciones', lang));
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
  const backBtn = el('button', 'btn-outline-ios', L('← Sommaire CEC', '← CCC Contents', '← Índice CEC', lang));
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
  jumpInput.placeholder = L(
    'Aller directement au § (1–2865)…',
    'Jump directly to § (1–2865)…',
    'Ir directamente al § (1–2865)…',
    lang
  );
  jumpInput.setAttribute('aria-label', L(
    'Aller directement à un numéro de paragraphe du CEC',
    'Jump directly to a CCC paragraph number',
    'Ir directamente a un número de párrafo del CEC',
    lang
  ));
  const jumpBtn = el('button', 'btn-secondary-ios', L('§ Aller', '§ Go', '§ Ir', lang));
  jumpBtn.type = 'submit';
  jumpForm.addEventListener('submit', (e) => {
    e.preventDefault();
    jumpInput.blur();
    const n = parseParaNumber(jumpInput.value);
    if (!n) {
      hostCallbacks.showToast?.(L(
        'Entrez un numéro entre 1 et 2865.',
        'Enter a number between 1 and 2865.',
        'Introduce un número entre 1 y 2865.',
        lang
      ));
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

function appendCecLineWithCrossLinks(parent, text, sections) {
  // Rend les références croisées internes CEC/CCC/§ cliquables (ex. « cf. § 1324 », « CEC 2558 », « (§ 1854) »)
  // SANS JAMAIS capturer les canons du Code de Droit Canonique (CIC / CCEO) !
  const rx = /(?<!\b(?:CIC|CCEO)\s{1,3})(?:(?:\bcf\.?\s*)?(?:(?:CEC|CCC)\s*)?§{1,2}\s*(\d{1,4})(?:\s*[-–]\s*\d{1,4})?|\b(?:CEC|CCC)\s+(\d{1,4})\b)/gi;
  let lastIdx = 0;
  let m;
  while ((m = rx.exec(text)) !== null) {
    if (m.index > lastIdx) {
      parent.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));
    }
    const num = Number(m[1] || m[2] || 0);
    if (num >= 1 && num <= 2865) {
      const refBtn = el('button', 'cec-inline-ref-btn', m[0]);
      refBtn.type = 'button';
      refBtn.dataset.cecJumpPara = String(num);
      refBtn.title = `§ ${num}`;
      refBtn.addEventListener('click', () => {
        const targetSec = findSectionForPara(num, sections);
        if (targetSec) {
          hostCallbacks.onBeforeNav?.();
          state.sectionId = targetSec.id;
          state.highlightPara = num;
          state.screen = 'reader';
          hostCallbacks.onPushHistory?.();
          renderCatechism();
        }
      });
      parent.appendChild(refBtn);
    } else {
      parent.appendChild(document.createTextNode(m[0]));
    }
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIdx)));
  }
}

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
      appendCecLineWithCrossLinks(p, line, sections);
      card.appendChild(p);
    });
    const paraActions = el('div', 'cec-para-actions');
    const copyPBtn = el('button', 'missal-jump-chip', L('Copier', 'Copy', 'Copiar', lang));
    copyPBtn.type = 'button';
    copyPBtn.addEventListener('click', async () => {
      const refTag = `${L('CEC', 'CCC', 'CEC', lang)} § ${item.n}`;
      try {
        await navigator.clipboard?.writeText(`« ${item.t} » — ${refTag}`);
        hostCallbacks.showToast?.(L(`${refTag} copié ✓`, `${refTag} copied ✓`, `${refTag} copiado ✓`, lang));
      } catch { /* ignoré */ }
    });
    const savePBtn = el('button', 'missal-jump-chip', L('+ Carnet', '+ Notebook', '+ Cuaderno', lang));
    savePBtn.type = 'button';
    savePBtn.addEventListener('click', async () => {
      if (savePBtn.disabled) return;
      savePBtn.disabled = true;
      try {
        const refTag = `${L('CEC', 'CCC', 'CEC', lang)} § ${item.n}`;
        await hostCallbacks.onSaveToCarnet?.({
          title: `${refTag} — ${secData.title || secMeta.title}`,
          content: `${item.t}\n\n— ${refTag} (${secData.part || secMeta.part})`,
          folder: L('Catéchisme', 'Catechism', 'Catecismo', lang)
        });
      } finally {
        savePBtn.disabled = false;
      }
    });
    paraActions.append(copyPBtn, savePBtn);
    card.appendChild(paraActions);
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
  sheet.appendChild(el('p', 'missal-source-credit', idx.credit || L(
    'Catéchisme de l’Église Catholique — Texte officiel français, Libreria Editrice Vaticana (vatican.va).',
    'Catechism of the Catholic Church — Official English text, Libreria Editrice Vaticana (vatican.va).',
    'Catecismo de la Iglesia Católica — Texto oficial en español, Libreria Editrice Vaticana (vatican.va).',
    lang
  )));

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
  const lang = getLanguage();
  try {
    const idx = await loadIndex(lang);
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
    box.appendChild(el('strong', '', L('Catéchisme indisponible', 'Catechism unavailable', 'Catecismo no disponible', lang)));
    box.appendChild(el('p', 'field-help', err?.message || L('Erreur de chargement.', 'Loading error.', 'Error de carga.', lang)));
    const retryBtn = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', lang));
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
  window.addEventListener('mpq:lang-changed', () => {
    indexCache = null;
    indexLang = '';
    const view = $('view-catechism');
    if (view && !view.classList.contains('hidden')) {
      renderCatechism();
    }
  });
}

export async function openCatechism(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    onSaveToCarnet: opts.onSaveToCarnet || hostCallbacks.onSaveToCarnet,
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
      const idx = await loadIndex(getLanguage());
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
