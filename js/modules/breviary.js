/* =========================================================
   MODULE 2 : BRÉVIAIRE ROMAIN 1962 (PRIÈRE DES HEURES)
   - Les 8 Heures canoniales : Matines, Laudes, Prime, Tierce,
     Sexte, None, Vêpres et Complies
   - Bilingue Français / Latin (sources MIT Divinum Officium)
   - Psautier factorisé + Propres du calendrier 1962 (2025–2035)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { getCurrentCanonicalHourInfo, isBreviaryTutoiementEnabled } from '../modules.js';
import { convertOfficeTextToTutoiement } from './breviary-tutoiement.js';
import { getLiturgicalRite } from '../liturgy.js';
import { getMissalYearCalendar, getOrdinaryYearCalendar } from '../missal.js';

const ORD_URL = './data/breviary/ordinarium.json';
const PSALTER_URL = './data/breviary/psalter.json';
const LANG_KEY = 'mpq_breviary_lang_mode';

const HOURS_1962 = [
  { key: 'matines', label: 'Matines' },
  { key: 'laudes', label: 'Laudes' },
  { key: 'prime', label: 'Prime' },
  { key: 'tierce', label: 'Tierce' },
  { key: 'sexte', label: 'Sexte' },
  { key: 'none', label: 'None' },
  { key: 'vepres', label: 'Vêpres' },
  { key: 'complies', label: 'Complies' }
];

const HOURS_ORDINARY = [
  { key: 'matines', label: 'Lectures' },
  { key: 'laudes', label: 'Laudes' },
  { key: 'tierce', label: 'Tierce' },
  { key: 'sexte', label: 'Sexte' },
  { key: 'none', label: 'None' },
  { key: 'vepres', label: 'Vêpres' },
  { key: 'complies', label: 'Complies' }
];

let ordCache = null;
let psalterCache = null;
const properCache = new Map();
let initialized = false;
let renderSeq = 0;
let hostCallbacks = { onExit: () => {}, showToast: () => {} };

let state = {
  dateIso: '',
  hour: 'laudes',
  lang: 'fr' // 'fr' | 'bi' | 'la'
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function toIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseIso(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function shiftIso(iso, delta) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + delta);
  return toIso(d);
}

function formatFrDate(iso) {
  try {
    const s = parseIso(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch {
    return iso;
  }
}

async function ensureCoreData() {
  const [ord, ps] = await Promise.all([
    ordCache ? Promise.resolve(ordCache) : fetch(ORD_URL).then((r) => { if (!r.ok) throw new Error('Ordinaire indisponible'); return r.json(); }),
    psalterCache ? Promise.resolve(psalterCache) : fetch(PSALTER_URL).then((r) => { if (!r.ok) throw new Error('Psautier indisponible'); return r.json(); })
  ]);
  ordCache = ord;
  psalterCache = ps;
  return { ord, ps };
}

async function loadProperBySlug(missalSlug) {
  if (!missalSlug) return null;
  const base = String(missalSlug).replace(/-[0-9a-f]{6}$/, '');
  if (properCache.has(base)) return properCache.get(base);
  try {
    const r = await fetch(`./data/breviary/propers/${encodeURIComponent(base)}.json`);
    if (!r.ok) {
      properCache.set(base, null);
      return null;
    }
    const d = await r.json();
    properCache.set(base, d);
    return d;
  } catch {
    return null;
  }
}

function pickMarianSeasonKey(iso, calEntry) {
  const d = parseIso(iso);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const t = String(calEntry?.t || '').toLowerCase();
  if (t.includes('avent')) return 'advent';
  if ((m === 12 && day >= 25) || m === 1 || (m === 2 && day <= 2)) return 'nativity';
  if (t.includes('pâques') || t.includes('pascal') || t.includes('ascension') || t.includes('pentecôte')) return 'easter';
  if (t.includes('carême') || t.includes('passion') || t.includes('cendres') || t.includes('septuagésime') || t.includes('sexagésime') || t.includes('quinquagésime')) return 'lent';
  return 'ordinary';
}

function renderLines(parent, rawText) {
  for (const raw of String(rawText || '').split('\n')) {
    const ln = raw.trim();
    if (!ln) continue;
    if (ln.startsWith('[') && ln.endsWith(']')) {
      parent.appendChild(el('div', 'missal-ref-line', ln.slice(1, -1)));
    } else if (ln.startsWith('℣.') || ln.startsWith('℟.')) {
      const p = el('p', 'missal-versicle');
      p.append(el('span', 'missal-rubric-sig', `${ln.slice(0, 2)} `), document.createTextNode(ln.slice(2).trim()));
      parent.appendChild(p);
    } else {
      parent.appendChild(el('p', 'missal-para', ln));
    }
  }
}

function appendLiturgicalBlock(sheet, title, pairObj, canonicalKey = '', tocEntries = null, opts = {}) {
  const rawFr = pairObj?.fr || '';
  const fr = rawFr && isBreviaryTutoiementEnabled()
    ? convertOfficeTextToTutoiement(rawFr, canonicalKey, opts)
    : rawFr;
  const la = pairObj?.la || '';
  if (!fr && !la) return;
  const sec = el('section', 'missal-section');
  if (tocEntries) {
    const anchorId = `brev-sec-${tocEntries.length}`;
    sec.id = anchorId;
    tocEntries.push({ id: anchorId, label: title });
  }
  const h2 = el('h2', 'missal-section-title');
  h2.appendChild(el('span', '', title));
  sec.appendChild(h2);

  if (state.lang === 'bi' && fr && la && fr !== la) {
    const grid = el('div', 'missal-bilingual-grid');
    const colFr = el('div', 'missal-lang-col');
    colFr.appendChild(el('span', 'missal-col-tag', 'Français'));
    renderLines(colFr, fr);
    const colLa = el('div', 'missal-lang-col missal-col-latin');
    colLa.appendChild(el('span', 'missal-col-tag', 'Latin'));
    renderLines(colLa, la);
    grid.append(colFr, colLa);
    sec.appendChild(grid);
  } else if (state.lang === 'la') {
    const col = el('div', 'missal-body-text missal-col-latin');
    renderLines(col, la || fr);
    sec.appendChild(col);
  } else {
    const col = el('div', 'missal-body-text');
    renderLines(col, fr || la);
    sec.appendChild(col);
  }
  sheet.appendChild(sec);
}

function appendPsalmBlock(sheet, psalter, psId, labelPrefix, antFr, antLa, tocEntries = null) {
  const ps = psalter[String(psId)];
  if (!ps) return;
  const antPair = {
    fr: antFr ? `Ant. ${antFr}` : '',
    la: antLa ? `Ant. ${antLa}` : ''
  };
  const bodyFr = [antPair.fr, ps.fr, 'Gloire au Père, et au Fils, et au Saint-Esprit…', antPair.fr].filter(Boolean).join('\n');
  const bodyLa = [antPair.la, ps.la, 'Glória Patri, et Fílio, et Spirítui Sancto…', antPair.la].filter(Boolean).join('\n');
  appendLiturgicalBlock(sheet, labelPrefix || `Psaume ${psId}`, { fr: bodyFr, la: bodyLa }, '', tocEntries);
}

function pickPair(primary, fallback) {
  if (primary && (primary.fr || primary.la)) return primary;
  return fallback || { fr: '', la: '' };
}

function formatLiturgicalLabel(s) {
  return String(s || '')
    .replace(/\bEvêque/g, 'Évêque')
    .replace(/\b([Ll])[’']Eglise\b/g, '$1’Église')
    .replace(/\b1ère\b/g, '1re');
}

async function renderBreviary() {
  const container = $('breviary-content');
  if (!container) return;
  const seq = ++renderSeq;
  const rite = getLiturgicalRite();
  const isOrdinary = rite === 'ordinary';
  const activeHours = isOrdinary ? HOURS_ORDINARY : HOURS_1962;
  if (isOrdinary && state.hour === 'prime') state.hour = 'laudes';

  container.replaceChildren(el('p', 'empty-sub', isOrdinary ? 'Ouverture de la Prière des Heures (Forme ordinaire)…' : 'Ouverture du Bréviaire romain 1962…'));

  try {
    const { ord, ps } = await ensureCoreData();
    const year = Number(state.dateIso.slice(0, 4));
    const [cal1962, calOrd] = await Promise.all([
      getMissalYearCalendar(year),
      isOrdinary ? getOrdinaryYearCalendar(year) : Promise.resolve({})
    ]);
    if (seq !== renderSeq) return;
    const calEntry1962 = cal1962?.[state.dateIso] || null;
    const calEntryOrd = isOrdinary ? (calOrd?.[state.dateIso] || null) : null;
    const calEntry = isOrdinary ? (calEntryOrd || calEntry1962) : calEntry1962;
    const proper = !isOrdinary ? await loadProperBySlug(calEntry1962?.m?.[0]?.p || '') : null;
    if (seq !== renderSeq) return;
    const dow = parseIso(state.dateIso).getDay(); // 0=Dimanche .. 6=Samedi
    const daySched = ord.days[String(dow)] || ord.days['0'];

    const frag = document.createDocumentFragment();

    // Barre date & langue
    const topControls = el('div', 'missal-controls-bar');
    const dateNav = el('div', 'missal-date-nav');
    const prevBtn = el('button', 'missal-day-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', 'Jour précédent');
    prevBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, -1); renderBreviary(); });
    const picker = el('input', 'missal-date-input');
    picker.type = 'date';
    picker.min = '2025-01-01';
    picker.max = '2035-12-31';
    picker.value = state.dateIso;
    picker.setAttribute('aria-label', 'Choisir la date du Bréviaire');
    picker.addEventListener('change', () => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(picker.value)) {
        state.dateIso = picker.value;
        renderBreviary();
      }
    });
    const todayBtn = el('button', `missal-today-btn${state.dateIso === toIso(new Date()) ? ' active' : ''}`, 'Auj.');
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = toIso(new Date()); renderBreviary(); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', 'Jour suivant');
    nextBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, 1); renderBreviary(); });
    dateNav.append(prevBtn, picker, todayBtn, nextBtn);

    const langSwitch = el('div', 'missal-lang-switch');
    [
      { k: 'fr', label: 'Français' },
      { k: 'bi', label: 'Bilingue' },
      { k: 'la', label: 'Latin' }
    ].forEach((opt) => {
      const b = el('button', `pill-btn${state.lang === opt.k ? ' active' : ''}`, opt.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        state.lang = opt.k;
        try { localStorage.setItem(LANG_KEY, opt.k); } catch { /* ignoré */ }
        renderBreviary();
      });
      langSwitch.appendChild(b);
    });
    topControls.append(dateNav, langSwitch);
    frag.appendChild(topControls);

    // Sélecteur des Heures canoniales (ruban horizontal fluide sur 1 ligne)
    const hourBar = el('div', 'module-pills-scroll');
    const nowHourKey = getCurrentCanonicalHourInfo().key;
    let activeHourBtn = null;
    for (const h of activeHours) {
      const isAct = state.hour === h.key;
      const hb = el('button', `pill-btn${isAct ? ' active' : ''}`, h.key === nowHourKey ? `${h.label} •` : h.label);
      hb.type = 'button';
      hb.dataset.breviaryHour = h.key;
      hb.addEventListener('click', () => {
        state.hour = h.key;
        renderBreviary();
      });
      if (isAct) activeHourBtn = hb;
      hourBar.appendChild(hb);
    }
    frag.appendChild(hourBar);
    if (activeHourBtn) {
      requestAnimationFrame(() => {
        try { activeHourBtn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }); } catch { /* ignoré */ }
      });
    }

    // En-tête de l'Office du jour
    const headSheet = el('article', 'prayer-sheet missal-header-sheet');
    const hourObj = activeHours.find((x) => x.key === state.hour) || activeHours[1];
    const kickerSuffix = isOrdinary
      ? `Liturgie des Heures (Forme ordinaire)${calEntryOrd?.w ? ` · Semaine ${calEntryOrd.w} du Psautier` : ''}`
      : 'Breviarium Romanum 1962';
    headSheet.appendChild(el('span', 'module-kicker', `${formatFrDate(state.dateIso)} · ${kickerSuffix}`));
    headSheet.appendChild(el('h1', 'prayer-cover-title', `${hourObj.label} — ${formatLiturgicalLabel(proper?.titleFr || calEntry?.t || 'Office férial')}`));
    if (isOrdinary && calEntryOrd?.d && calEntryOrd.d !== calEntryOrd.t) {
      headSheet.appendChild(el('p', 'missal-latin-title', formatLiturgicalLabel(calEntryOrd.d)));
    } else if (!isOrdinary && (proper?.titleLa || calEntry?.tl)) {
      headSheet.appendChild(el('p', 'missal-latin-title', proper?.titleLa || calEntry?.tl));
    }
    frag.appendChild(headSheet);

    // Corps complet de l'Heure sélectionnée + Sommaire rétractable (3.3)
    const bodySheet = el('article', 'prayer-sheet');
    const tocEntries = [];
    const tocPlaceholder = el('div', 'collapsible-toc-slot');
    bodySheet.appendChild(tocPlaceholder);
    const oratioDay = pickPair(proper?.oratio, ord.prayers.complineOratio);
    const marianKey = pickMarianSeasonKey(state.dateIso, calEntry);
    const marianAnt = ord.marianAntiphons[marianKey] || ord.marianAntiphons.ordinary;

    if (state.hour === 'matines') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.domineLabia, 'domineLabia', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Invocation', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.invitatory, 'Invitatoire — Psaume 94', proper?.invitatory?.fr, proper?.invitatory?.la, tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', pickPair(proper?.hymnMatines, daySched.matines.hymn), '', tocEntries);
      for (const item of daySched.matines.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item.ps, `Psaume ${item.ps}`, item.antFr, item.antLa, tocEntries);
      }
      for (const lec of proper?.lessons || []) {
        appendLiturgicalBlock(bodySheet, `Leçon ${lec.num}`, { fr: lec.fr, la: lec.la }, '', tocEntries, { isLesson: true });
      }
      if (dow === 0 || (calEntry?.r && calEntry.r <= 3)) {
        appendLiturgicalBlock(bodySheet, 'Hymne ambrosienne (Te Deum)', ord.prayers.teDeum, '', tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
    } else if (state.hour === 'laudes') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.laudes.psalms || []) {
        const pLabel = Number(item.ps) >= 200 ? `Cantique biblique (${item.ps})` : `Psaume ${item.ps}`;
        appendPsalmBlock(bodySheet, ps, item.ps, pLabel, item.antFr, item.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', pickPair(proper?.capitulumLaudes, daySched.laudes.capitulum), '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', pickPair(proper?.hymnLaudes, daySched.laudes.hymn), '', tocEntries);
      const benAnt = pickPair(proper?.antBenedictus, daySched.laudes.benedictusAnt);
      appendPsalmBlock(bodySheet, ps, ord.canticles.benedictus, 'Cantique de Zacharie (Benedictus)', benAnt.fr, benAnt.la, tocEntries);
      appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Conclusion', ord.prayers.benedicamus, '', tocEntries);
    } else if (state.hour === 'vepres') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.vepres.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item.ps, `Psaume ${item.ps}`, item.antFr, item.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', pickPair(proper?.capitulumVepres, daySched.vepres.capitulum), '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', pickPair(proper?.hymnVepres, daySched.vepres.hymn), '', tocEntries);
      const magAnt = pickPair(proper?.antMagnificat, daySched.vepres.magnificatAnt);
      appendPsalmBlock(bodySheet, ps, ord.canticles.magnificat, 'Cantique de la Sainte Vierge (Magnificat)', magAnt.fr, magAnt.la, tocEntries);
      appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Conclusion', ord.prayers.benedicamus, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Antienne finale à la Sainte Vierge', marianAnt, '', tocEntries);
    } else if (state.hour === 'complies') {
      appendLiturgicalBlock(bodySheet, 'Confiteor', ord.prayers.confiteor, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      const compInfo = ord.minor.complies;
      const dayPs = compInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['4', '90', '133'] };
      for (const pid of dayPs.psalms || ['4', '90', '133']) {
        appendPsalmBlock(bodySheet, ps, pid, `Psaume ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Hymne (Te lucis ante terminum)', compInfo?.hymn, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Capitule', compInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Répons bref', compInfo?.responsory, '', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.nuncDimittis, 'Cantique de Syméon (Nunc dimittis)', '', '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Oraison (Visita, quaesumus)', ord.prayers.complineOratio, 'complineOratio', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Antienne finale à la Sainte Vierge', marianAnt, '', tocEntries);
    } else {
      // Petites Heures : Prime, Tierce, Sexte, None
      const minInfo = ord.minor[state.hour] || ord.minor.sexte;
      const dayPs = minInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['118'] };
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', minInfo?.hymn, '', tocEntries);
      for (const pid of dayPs.psalms || []) {
        appendPsalmBlock(bodySheet, ps, pid, `Psaume ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', minInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Répons bref', minInfo?.responsory, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Conclusion', ord.prayers.benedicamus, '', tocEntries);
    }

    if (tocEntries.length >= 3) {
      const tocWrap = el('div', 'collapsible-toc-wrap');
      const tocBtn = el('button', 'collapsible-trigger-btn', `Sommaire de l’Office (${tocEntries.length})`);
      tocBtn.type = 'button';
      tocBtn.setAttribute('aria-expanded', 'false');
      const tocPanel = el('div', 'collapsible-drawer collapsible-toc-drawer hidden');
      for (const entry of tocEntries) {
        const jBtn = el('button', 'missal-jump-chip', entry.label);
        jBtn.type = 'button';
        jBtn.addEventListener('click', () => {
          document.getElementById(entry.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          tocPanel.classList.add('hidden');
          tocBtn.setAttribute('aria-expanded', 'false');
        });
        tocPanel.appendChild(jBtn);
      }
      tocBtn.addEventListener('click', () => {
        const isOpen = !tocPanel.classList.contains('hidden');
        tocPanel.classList.toggle('hidden', isOpen);
        tocBtn.setAttribute('aria-expanded', String(!isOpen));
      });
      tocWrap.append(tocBtn, tocPanel);
      tocPlaceholder.replaceWith(tocWrap);
    } else {
      tocPlaceholder.remove();
    }

    bodySheet.appendChild(
      el(
        'p',
        'missal-source-credit',
        isOrdinary
          ? 'Prière des Heures (calendrier de la Forme ordinaire · Psautier & cantiques bilingues hors connexion). Changez de rite dans Paramètres.'
          : 'Breviarium Romanum (1962 · Rubriques 1960) — Textes bilingues issus de Divinum Officium (licence MIT), disponibles hors connexion.'
      )
    );
    frag.appendChild(bodySheet);
    container.replaceChildren(frag);
    const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : 0;
    pendingRestoreScrollY = null;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
    if (y > 0) requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  } catch (err) {
    if (seq !== renderSeq) return;
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('h1', 'prayer-cover-title', 'Bréviaire romain 1962'));
    box.appendChild(el('p', 'empty-sub', err?.message || 'Office indisponible hors connexion.'));
    const retry = el('button', 'btn-outline-ios', 'Réessayer');
    retry.type = 'button';
    retry.addEventListener('click', renderBreviary);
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
  $('btn-breviary-back')?.addEventListener('click', () => hostCallbacks.onExit?.());
  window.addEventListener('mpq:breviary-tutoiement-changed', () => {
    if (!$('view-breviary')?.classList.contains('hidden')) {
      renderBreviary();
    }
  });
}

let pendingRestoreScrollY = null;

export function getBreviaryHistoryState() {
  return { dateIso: state.dateIso, hour: state.hour };
}

export async function openBreviary(opts = {}) {
  hostCallbacks = { ...hostCallbacks, ...opts };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  if (opts.historySubState) {
    state.dateIso = opts.historySubState.dateIso || state.dateIso || toIso(new Date());
    state.hour = opts.historySubState.hour || state.hour || getCurrentCanonicalHourInfo().key;
  } else {
    state.dateIso = opts.initialDateIso || toIso(new Date());
    const validKeys = HOURS_1962.map((h) => h.key);
    state.hour = validKeys.includes(opts.initialHour) ? opts.initialHour : getCurrentCanonicalHourInfo().key;
  }
  if (getLiturgicalRite() === 'ordinary' && state.hour === 'prime') state.hour = 'laudes';
  await renderBreviary();
}
