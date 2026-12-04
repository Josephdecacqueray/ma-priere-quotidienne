/* =========================================================
   LECTURES DU JOUR — MISSEL ROMAIN 1962 (FORME EXTRAORDINAIRE)
   - De l’Introït à la Postcommunion (+ Commémorations, Préface, Séquence)
   - Bilingue Français / Latin (sources MIT Divinum Officium & Missale Meum)
   - Chargement 100 % paresseux (0 octet au boot) + préchargement 7 jours hors-ligne
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

const LANG_MODE_KEY = 'mpq_missal_lang_mode';
const CALENDAR_CACHE = new Map();
const PROPER_CACHE = new Map();

const COLOR_META = {
  w: { label: 'Blanc', css: 'missal-color-white' },
  r: { label: 'Rouge', css: 'missal-color-red' },
  g: { label: 'Vert', css: 'missal-color-green' },
  v: { label: 'Violet', css: 'missal-color-violet' },
  b: { label: 'Noir', css: 'missal-color-black' },
  p: { label: 'Rose', css: 'missal-color-rose' }
};

const RANK_LABELS = {
  1: '1re classe',
  2: '2e classe',
  3: '3e classe',
  4: '4e classe'
};

let initialized = false;
let currentDateIso = '';
let currentMassIndex = 0;
let langMode = 'fr'; // 'fr' | 'bi' | 'la'
let hostCallbacks = {
  onExit: () => {},
  adjustFontSize: () => {},
  openTimer: () => {},
  showToast: () => {},
  onLangChange: () => {}
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function shiftIsoDate(iso, deltaDays) {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return toIsoDate(d);
}

function formatLongFrDate(iso) {
  try {
    const d = parseIsoDate(iso);
    const str = d.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    return str.charAt(0).toUpperCase() + str.slice(1);
  } catch {
    return iso;
  }
}

async function fetchJson(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

async function loadYearCalendar(year) {
  const y = Number(year);
  if (CALENDAR_CACHE.has(y)) return CALENDAR_CACHE.get(y);
  const data = await fetchJson(`./data/missel-1962/cal/${y}.json`);
  CALENDAR_CACHE.set(y, data);
  return data;
}

async function loadProper(slug) {
  if (PROPER_CACHE.has(slug)) return PROPER_CACHE.get(slug);
  const data = await fetchJson(`./data/missel-1962/propers/${encodeURIComponent(slug)}.json`);
  PROPER_CACHE.set(slug, data);
  return data;
}

export async function getMissalYearCalendar(year) {
  const y = Number(year);
  if (y < 2025 || y > 2035) return {};
  try {
    return await loadYearCalendar(y);
  } catch {
    return {};
  }
}

/**
 * Retourne un léger résumé de la fête 1962 du jour (pour la carte Accueil),
 * sans bloquer le démarrage.
 */
export async function getTodayMissalSummary(dateObj = new Date()) {
  const iso = toIsoDate(dateObj);
  const year = dateObj.getFullYear();
  if (year < 2025 || year > 2035) return null;
  try {
    const cal = await loadYearCalendar(year);
    const entry = cal[iso];
    if (!entry) return null;
    return {
      iso,
      title: entry.t || '',
      rank: entry.r || 4,
      color: entry.c || 'g'
    };
  } catch {
    return null;
  }
}

/**
 * Précharge pour le mode avion les propres du mois en cours ou de l'année entière.
 */
export async function downloadMissalOffline({ scope = 'month', dateObj = new Date(), onProgress } = {}) {
  const iso = toIsoDate(dateObj);
  const year = Number(iso.slice(0, 4));
  const prefix = scope === 'year' ? `${year}-` : `${iso.slice(0, 7)}-`;
  if (year < 2025 || year > 2035) {
    return { total: 0, downloaded: 0, alreadyCached: 0, scope };
  }

  const calUrl = `./data/missel-1962/cal/${year}.json`;
  const cal = await loadYearCalendar(year);
  const slugs = new Set();
  for (const [dIso, entry] of Object.entries(cal || {})) {
    if (!dIso.startsWith(prefix)) continue;
    for (const m of entry?.m || []) {
      if (m?.p) slugs.add(m.p);
    }
  }

  const urls = [calUrl, ...Array.from(slugs, (s) => `./data/missel-1962/propers/${encodeURIComponent(s)}.json`)];
  const total = urls.length;
  let done = 0;
  let downloaded = 0;
  let alreadyCached = 0;
  const missing = [];

  for (const u of urls) {
    let cached = null;
    try {
      if (typeof caches !== 'undefined') {
        cached = await caches.match(u, { ignoreSearch: true });
      }
    } catch {
      cached = null;
    }
    if (cached) {
      done += 1;
      alreadyCached += 1;
    } else {
      missing.push(u);
    }
  }
  onProgress?.({ done, total, downloaded, alreadyCached, scope });

  // Si le SW n'est pas encore contrôleur, demander aussi au SW actif de peupler CACHE_NAME
  try {
    const reg = await navigator.serviceWorker?.ready;
    const worker = reg?.active || navigator.serviceWorker?.controller;
    if (worker && !navigator.serviceWorker?.controller && missing.length > 0) {
      worker.postMessage({ type: 'CACHE_URLS', urls: missing });
    }
  } catch {
    // Ignoré
  }

  const chunkSize = 6;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const batch = missing.slice(i, i + chunkSize);
    await Promise.all(
      batch.map(async (u) => {
        try {
          const resp = await fetch(u);
          if (resp && resp.ok) downloaded += 1;
        } catch {
          // Hors-ligne
        } finally {
          done += 1;
        }
      })
    );
    onProgress?.({ done, total, downloaded, alreadyCached, scope });
  }

  return { total, downloaded, alreadyCached, scope };
}

function renderFormattedLiturgicalText(parent, rawText) {
  const lines = String(rawText || '').split('\n');
  let curPara = null;

  const flushPara = () => {
    if (curPara && curPara.childNodes.length > 0) {
      parent.appendChild(curPara);
    }
    curPara = null;
  };

  for (const raw of lines) {
    const ln = raw.trim();
    if (!ln) {
      flushPara();
      continue;
    }

    // Référence biblique / rubrique entre crochets [Ps 24:1-3] ou [Saint André]
    if (ln.startsWith('[') && ln.endsWith(']') && ln.length <= 120) {
      flushPara();
      parent.appendChild(el('div', 'missal-ref-line', ln.slice(1, -1)));
      continue;
    }

    // Incipit d'Épître / Évangile
    if (/^(Lecture de |Suite du saint Évangile|Commencement du saint Évangile|L[eé]ctio |Sequ[eé]ntia |In[ií]tium )/i.test(ln)) {
      flushPara();
      parent.appendChild(el('p', 'missal-incipit', ln));
      continue;
    }

    // Verset / Répons (℣. / ℟.)
    if (ln.startsWith('℣.') || ln.startsWith('℟.')) {
      flushPara();
      const p = el('p', 'missal-versicle');
      const sig = el('span', 'missal-rubric-sig', `${ln.slice(0, 2)} `);
      p.append(sig, document.createTextNode(ln.slice(2).trim()));
      parent.appendChild(p);
      continue;
    }

    if (!curPara) {
      curPara = el('p', 'missal-para');
    } else {
      curPara.appendChild(document.createTextNode(' '));
    }
    curPara.appendChild(document.createTextNode(ln));
  }
  flushPara();
}

function prefetchUpcomingWeek(baseIso) {
  if (!navigator.onLine) return;
  setTimeout(async () => {
    try {
      const seenSlugs = new Set();
      for (let offset = 1; offset <= 7; offset += 1) {
        const nextIso = shiftIsoDate(baseIso, offset);
        const y = Number(nextIso.slice(0, 4));
        if (y < 2025 || y > 2035) continue;
        const cal = await loadYearCalendar(y);
        const e = cal[nextIso];
        for (const m of e?.m || []) {
          if (m?.p && !seenSlugs.has(m.p)) {
            seenSlugs.add(m.p);
            await loadProper(m.p).catch(() => {});
          }
        }
      }
    } catch {
      // Silencieux si hors connexion
    }
  }, 1500);
}

async function renderMissalScreen() {
  const container = $('missal-content');
  if (!container) return;

  const dateInput = $('missal-date-picker');
  if (dateInput) dateInput.value = currentDateIso;

  const todayIso = toIsoDate(new Date());
  const todayBtn = $('btn-missal-today');
  if (todayBtn) todayBtn.classList.toggle('active', currentDateIso === todayIso);

  document.querySelectorAll('.missal-lang-btn').forEach((b) => {
    const active = b.dataset.missalLang === langMode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });

  container.replaceChildren(
    (() => {
      const box = el('div', 'ios-card lp-loading-card');
      box.appendChild(el('p', 'empty-sub', 'Ouverture du Missel 1962…'));
      return box;
    })()
  );

  const year = Number(currentDateIso.slice(0, 4));
  if (year < 2025 || year > 2035) {
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('p', 'empty-title', 'Année hors période couverte'));
    box.appendChild(el('p', 'empty-sub', 'Le calendrier extraordinaire hors connexion couvre actuellement les années 2025 à 2035.'));
    container.replaceChildren(box);
    return;
  }

  try {
    const cal = await loadYearCalendar(year);
    const entry = cal[currentDateIso];
    if (!entry || !entry.m || entry.m.length === 0) {
      throw new Error('Aucun propre trouvé pour cette date.');
    }

    if (currentMassIndex >= entry.m.length) currentMassIndex = 0;
    const activeMass = entry.m[currentMassIndex];
    const proper = await loadProper(activeMass.p);

    const frag = document.createDocumentFragment();

    // En-tête liturgique de la fête du jour
    const headCard = el('article', 'prayer-sheet missal-header-sheet');
    const metaRow = el('div', 'missal-meta-row');
    metaRow.appendChild(el('span', 'missal-date-pill', formatLongFrDate(currentDateIso)));

    const badges = el('div', 'missal-badges-row');
    const colInfo = COLOR_META[entry.c] || COLOR_META.g;
    const colPill = el('span', `missal-color-pill ${colInfo.css}`);
    colPill.appendChild(el('span', 'missal-color-dot'));
    colPill.appendChild(document.createTextNode(colInfo.label));
    badges.appendChild(colPill);
    badges.appendChild(el('span', 'missal-rank-pill', RANK_LABELS[entry.r] || 'Férie'));
    metaRow.appendChild(badges);
    headCard.appendChild(metaRow);

    headCard.appendChild(el('h1', 'prayer-cover-title missal-feast-title', entry.t || 'Messe du jour'));
    if (entry.tl && entry.tl !== entry.t) {
      headCard.appendChild(el('p', 'missal-latin-title', entry.tl));
    }

    if (entry.cm && entry.cm.length > 0) {
      headCard.appendChild(
        el('p', 'missal-comm-line', `Commémoration : ${entry.cm.join(' · ')}`)
      );
    }

    // Sélecteur multi-messes (Noël : 3 messes, Défunts : 3 messes)
    if (entry.m.length > 1) {
      const mTabs = el('div', 'segmented-control missal-masses-tabs');
      const christmasLabels = ['Minuit', 'Aurore', 'Jour'];
      const isChristmas = currentDateIso.endsWith('-12-25') && entry.m.length === 3;
      entry.m.forEach((mObj, idx) => {
        const label = mObj.t || `Messe ${idx + 1}`;
        const shortLabel = isChristmas
          ? christmasLabels[idx]
          : (label.length > 20 ? `${idx + 1}${idx === 0 ? 're' : 'e'} messe` : label);
        const b = el('button', `segment-btn${idx === currentMassIndex ? ' active' : ''}`, shortLabel);
        b.type = 'button';
        b.title = label;
        b.addEventListener('click', () => {
          currentMassIndex = idx;
          renderMissalScreen();
        });
        mTabs.appendChild(b);
      });
      headCard.appendChild(mTabs);
    }

    // Sommaire rapide des parties (Introït -> Postcommunion)
    const navStrip = el('div', 'missal-jump-strip');
    for (const sec of proper.sections || []) {
      const chip = el('button', 'missal-jump-chip', sec.label);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        const target = document.getElementById(`missal-sec-${sec.id}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      navStrip.appendChild(chip);
    }
    headCard.appendChild(navStrip);
    frag.appendChild(headCard);

    // Corps liturgique complet : de l'Introït à la Postcommunion
    const bodySheet = el('article', 'prayer-sheet missal-body-sheet');
    for (const sec of proper.sections || []) {
      const secBox = el('section', 'missal-section');
      secBox.id = `missal-sec-${sec.id}`;

      const h2 = el('h2', 'missal-section-title');
      h2.appendChild(el('span', '', sec.label));
      secBox.appendChild(h2);

      if (langMode === 'bi' && sec.fr && sec.la && sec.fr !== sec.la) {
        const grid = el('div', 'missal-bilingual-grid');
        const colFr = el('div', 'missal-lang-col');
        colFr.appendChild(el('span', 'missal-col-tag', 'Français'));
        renderFormattedLiturgicalText(colFr, sec.fr);

        const colLa = el('div', 'missal-lang-col missal-col-latin');
        colLa.appendChild(el('span', 'missal-col-tag', 'Latin'));
        renderFormattedLiturgicalText(colLa, sec.la);

        grid.append(colFr, colLa);
        secBox.appendChild(grid);
      } else if (langMode === 'la') {
        const col = el('div', 'missal-body-text missal-col-latin');
        renderFormattedLiturgicalText(col, sec.la || sec.fr);
        secBox.appendChild(col);
      } else {
        const col = el('div', 'missal-body-text');
        renderFormattedLiturgicalText(col, sec.fr || sec.la);
        secBox.appendChild(col);
      }

      bodySheet.appendChild(secBox);
    }

    const credit = el(
      'p',
      'missal-source-credit',
      'Missel romain 1962 (Forme extraordinaire · Rubriques 1960) — Textes bilingues issus de Divinum Officium & Missale Meum (licence MIT), disponibles hors connexion.'
    );
    bodySheet.appendChild(credit);

    const offlineBar = el('div', 'missal-offline-bar');
    try {
      const modsRaw = JSON.parse(localStorage.getItem('mpq_enabled_modules') || '{}');
      if (modsRaw && modsRaw.chants === true) {
        const chantsBtn = el('button', 'btn-secondary-ios missal-offline-btn', '♪ Partitions grégoriennes de cette messe');
        chantsBtn.id = 'btn-missal-open-chants';
        chantsBtn.type = 'button';
        chantsBtn.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('mpq:open-chants-date', { detail: { dateIso: currentDateIso } }));
        });
        offlineBar.appendChild(chantsBtn);
      }
    } catch {
      // Ignoré
    }
    const dlMonthBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger le mois en cours');
    dlMonthBtn.id = 'btn-missal-view-offline-month';
    dlMonthBtn.type = 'button';
    const dlStatus = el('span', 'field-help missal-offline-status', '');
    dlStatus.id = 'missal-view-offline-status';
    dlMonthBtn.addEventListener('click', async () => {
      dlMonthBtn.disabled = true;
      const targetDate = parseIsoDate(currentDateIso || toIsoDate(new Date()));
      const res = await downloadMissalOffline({
        scope: 'month',
        dateObj: targetDate,
        onProgress: ({ done, total }) => {
          dlStatus.textContent = `Téléchargement hors ligne : ${done}/${total}…`;
        }
      });
      dlMonthBtn.disabled = false;
      dlStatus.textContent = `Mois prêt pour le mode avion ✓ (${res.total} fichiers)`;
      hostCallbacks.showToast?.('Missel du mois prêt pour le mode avion ✓');
    });
    offlineBar.append(dlMonthBtn, dlStatus);
    bodySheet.appendChild(offlineBar);

    frag.appendChild(bodySheet);

    container.replaceChildren(frag);
    window.scrollTo({ top: 0, behavior: 'instant' });
    prefetchUpcomingWeek(currentDateIso);
  } catch (err) {
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('p', 'empty-title', 'Lectures indisponibles hors connexion'));
    box.appendChild(
      el('p', 'empty-sub', 'Ouvrez cette journée une première fois avec Internet pour la conserver en mode avion.')
    );
    const retry = el('button', 'btn-outline-ios', 'Réessayer');
    retry.type = 'button';
    retry.addEventListener('click', () => renderMissalScreen());
    box.appendChild(retry);
    container.replaceChildren(box);
  }
}

function bindEventsOnce() {
  if (initialized) return;
  initialized = true;

  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch {
    // Ignoré
  }

  $('btn-missal-back')?.addEventListener('click', () => hostCallbacks.onExit());
  $('btn-missal-prev-day')?.addEventListener('click', () => {
    currentDateIso = shiftIsoDate(currentDateIso, -1);
    currentMassIndex = 0;
    renderMissalScreen();
  });
  $('btn-missal-next-day')?.addEventListener('click', () => {
    currentDateIso = shiftIsoDate(currentDateIso, 1);
    currentMassIndex = 0;
    renderMissalScreen();
  });
  $('btn-missal-today')?.addEventListener('click', () => {
    currentDateIso = toIsoDate(new Date());
    currentMassIndex = 0;
    renderMissalScreen();
  });
  $('missal-date-picker')?.addEventListener('change', (e) => {
    const val = e.currentTarget.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      currentDateIso = val;
      currentMassIndex = 0;
      renderMissalScreen();
    }
  });
  $('btn-missal-font-smaller')?.addEventListener('click', () => hostCallbacks.adjustFontSize(-1));
  $('btn-missal-font-larger')?.addEventListener('click', () => hostCallbacks.adjustFontSize(1));
  $('btn-missal-timer')?.addEventListener('click', () => hostCallbacks.openTimer());

  document.querySelectorAll('.missal-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.missalLang;
      if (m === 'fr' || m === 'bi' || m === 'la') {
        langMode = m;
        try { localStorage.setItem(LANG_MODE_KEY, m); } catch { /* ignoré */ }
        hostCallbacks.onLangChange?.(m);
        renderMissalScreen();
      }
    });
  });
}

export async function openMissalView(callbacks = {}) {
  const { initialDateIso, ...rest } = callbacks;
  hostCallbacks = { ...hostCallbacks, ...rest };
  bindEventsOnce();
  currentDateIso = initialDateIso || toIsoDate(new Date());
  currentMassIndex = 0;
  await renderMissalScreen();
}

/**
 * Widget compact et repliable des Lectures du jour (Missel 1962),
 * intégrable directement dans un plan de prière sans quitter la page.
 */
export function createInlineMissalPanel({ dateIso = '' } = {}) {
  const targetIso = dateIso || toIsoDate(new Date());
  let localLang = 'fr';
  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') localLang = saved;
  } catch {
    // Ignoré
  }
  let localMassIdx = 0;
  let isOpen = false;
  let loadedEntry = null;

  const wrapper = el('div', 'inline-missal-wrap');

  const toggleBtn = el('button', 'inline-missal-toggle');
  toggleBtn.type = 'button';
  toggleBtn.id = 'btn-inline-missal-toggle';
  toggleBtn.setAttribute('aria-expanded', 'false');

  const left = el('div', 'inline-missal-toggle-left');
  const iconSpan = el('span', 'inline-missal-icon');
  iconSpan.setAttribute('aria-hidden', 'true');
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p1 = document.createElementNS(svgNS, 'path');
  p1.setAttribute('d', 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20');
  const p2 = document.createElementNS(svgNS, 'path');
  p2.setAttribute('d', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z');
  const p3 = document.createElementNS(svgNS, 'path');
  p3.setAttribute('d', 'M12 6v7');
  const p4 = document.createElementNS(svgNS, 'path');
  p4.setAttribute('d', 'M9.5 8.5h5');
  svg.append(p1, p2, p3, p4);
  iconSpan.appendChild(svg);

  const labelCol = el('span', 'inline-missal-toggle-labels');
  labelCol.appendChild(el('span', 'inline-missal-toggle-title', 'Lectures du jour (Missel 1962)'));
  const subLabel = el('span', 'inline-missal-toggle-sub', formatLongFrDate(targetIso));
  labelCol.appendChild(subLabel);
  left.append(iconSpan, labelCol);

  const right = el('span', 'inline-missal-toggle-right');
  const stateLabel = el('span', 'inline-missal-toggle-action', 'Dérouler');
  const caret = el('span', 'inline-missal-caret', '▾');
  caret.setAttribute('aria-hidden', 'true');
  right.append(stateLabel, caret);

  toggleBtn.append(left, right);
  wrapper.appendChild(toggleBtn);

  const panel = el('div', 'inline-missal-panel hidden');
  panel.id = 'inline-missal-panel';
  wrapper.appendChild(panel);

  // Renseigner discrètement le nom de la fête du jour en arrière-plan
  getTodayMissalSummary().then((summary) => {
    if (summary?.title && subLabel.isConnected) {
      subLabel.textContent = summary.title;
    }
  }).catch(() => {});

  async function renderInlineBody() {
    panel.replaceChildren(el('p', 'empty-sub inline-missal-loading', 'Chargement des lectures du jour…'));
    try {
      const year = Number(targetIso.slice(0, 4));
      const cal = await loadYearCalendar(year);
      loadedEntry = cal[targetIso];
      if (!loadedEntry || !loadedEntry.m?.length) {
        throw new Error('Lectures indisponibles pour cette date.');
      }
      if (localMassIdx >= loadedEntry.m.length) localMassIdx = 0;
      const activeMass = loadedEntry.m[localMassIdx];
      const proper = await loadProper(activeMass.p);

      const frag = document.createDocumentFragment();

      // Barre compacte : fête, couleur, langue
      const topBar = el('div', 'inline-missal-bar');
      const feastMeta = el('div', 'inline-missal-feast-meta');
      const colInfo = COLOR_META[loadedEntry.c] || COLOR_META.g;
      const colPill = el('span', `missal-color-pill ${colInfo.css}`);
      colPill.append(el('span', 'missal-color-dot'), document.createTextNode(colInfo.label));
      feastMeta.append(colPill, el('span', 'missal-rank-pill', RANK_LABELS[loadedEntry.r] || 'Férie'));
      topBar.appendChild(feastMeta);

      const langRow = el('div', 'missal-lang-switch');
      [
        { k: 'fr', label: 'Français' },
        { k: 'bi', label: 'Bilingue' },
        { k: 'la', label: 'Latin' }
      ].forEach((opt) => {
        const b = el('button', `pill-btn missal-lang-btn${localLang === opt.k ? ' active' : ''}`, opt.label);
        b.type = 'button';
        b.dataset.inlineMissalLang = opt.k;
        b.addEventListener('click', () => {
          localLang = opt.k;
          try { localStorage.setItem(LANG_MODE_KEY, opt.k); } catch { /* ignoré */ }
          window.dispatchEvent(new CustomEvent('mpq:missal-lang-changed', { detail: opt.k }));
          renderInlineBody();
        });
        langRow.appendChild(b);
      });
      topBar.appendChild(langRow);
      frag.appendChild(topBar);

      frag.appendChild(el('h3', 'inline-missal-feast-title', loadedEntry.t || 'Messe du jour'));
      if (loadedEntry.tl && loadedEntry.tl !== loadedEntry.t) {
        frag.appendChild(el('p', 'missal-latin-title', loadedEntry.tl));
      }

      if (loadedEntry.m.length > 1) {
        const mTabs = el('div', 'segmented-control missal-masses-tabs');
        const christmasLabels = ['Minuit', 'Aurore', 'Jour'];
        const isChristmas = targetIso.endsWith('-12-25') && loadedEntry.m.length === 3;
        loadedEntry.m.forEach((mObj, idx) => {
          const label = mObj.t || `Messe ${idx + 1}`;
          const shortLabel = isChristmas
            ? christmasLabels[idx]
            : (label.length > 20 ? `${idx + 1}${idx === 0 ? 're' : 'e'} messe` : label);
          const mb = el('button', `segment-btn${idx === localMassIdx ? ' active' : ''}`, shortLabel);
          mb.type = 'button';
          mb.addEventListener('click', () => {
            localMassIdx = idx;
            renderInlineBody();
          });
          mTabs.appendChild(mb);
        });
        frag.appendChild(mTabs);
      }

      // Sommaire rapide des parties
      const strip = el('div', 'missal-jump-strip inline-missal-jump');
      for (const sec of proper.sections || []) {
        const chip = el('button', 'missal-jump-chip', sec.label);
        chip.type = 'button';
        chip.addEventListener('click', () => {
          const target = panel.querySelector(`[data-inline-sec="${CSS.escape(sec.id)}"]`);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        strip.appendChild(chip);
      }
      frag.appendChild(strip);

      // Sections complètes (Introït -> Postcommunion)
      const sectionsWrap = el('div', 'inline-missal-sections');
      for (const sec of proper.sections || []) {
        const secBox = el('section', 'missal-section inline-missal-section');
        secBox.dataset.inlineSec = sec.id;
        const h4 = el('h4', 'missal-section-title inline-missal-sec-title');
        h4.appendChild(el('span', '', sec.label));
        secBox.appendChild(h4);

        if (localLang === 'bi' && sec.fr && sec.la && sec.fr !== sec.la) {
          const grid = el('div', 'missal-bilingual-grid');
          const colFr = el('div', 'missal-lang-col');
          colFr.appendChild(el('span', 'missal-col-tag', 'Français'));
          renderFormattedLiturgicalText(colFr, sec.fr);
          const colLa = el('div', 'missal-lang-col missal-col-latin');
          colLa.appendChild(el('span', 'missal-col-tag', 'Latin'));
          renderFormattedLiturgicalText(colLa, sec.la);
          grid.append(colFr, colLa);
          secBox.appendChild(grid);
        } else if (localLang === 'la') {
          const col = el('div', 'missal-body-text missal-col-latin');
          renderFormattedLiturgicalText(col, sec.la || sec.fr);
          secBox.appendChild(col);
        } else {
          const col = el('div', 'missal-body-text');
          renderFormattedLiturgicalText(col, sec.fr || sec.la);
          secBox.appendChild(col);
        }
        sectionsWrap.appendChild(secBox);
      }
      frag.appendChild(sectionsWrap);

      const closeBottomBtn = el('button', 'btn-outline-ios inline-missal-collapse-btn', 'Replier les lectures du jour ▲');
      closeBottomBtn.type = 'button';
      closeBottomBtn.addEventListener('click', () => {
        isOpen = false;
        panel.classList.add('hidden');
        wrapper.classList.remove('is-open');
        toggleBtn.setAttribute('aria-expanded', 'false');
        stateLabel.textContent = 'Dérouler';
        toggleBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      frag.appendChild(closeBottomBtn);

      panel.replaceChildren(frag);
    } catch (err) {
      panel.replaceChildren(
        el('p', 'empty-sub inline-missal-loading', err?.message || 'Lectures du jour indisponibles hors connexion.')
      );
    }
  }

  toggleBtn.addEventListener('click', () => {
    isOpen = !isOpen;
    panel.classList.toggle('hidden', !isOpen);
    wrapper.classList.toggle('is-open', isOpen);
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    stateLabel.textContent = isOpen ? 'Replier' : 'Dérouler';
    if (isOpen && panel.childElementCount === 0) {
      renderInlineBody();
    }
  });

  return wrapper;
}
