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
let force1962View = false;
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

function pickMarianSeasonKey(iso, calEntry, hour = '') {
  const d = parseIso(iso);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const t = String(calEntry?.t || '').toLowerCase();
  // Premières Vêpres & Complies du 24 décembre marquent l'entrée dans le Temps de Noël
  if (m === 12 && day === 24 && (hour === 'vepres' || hour === 'complies')) return 'nativity';
  if ((m === 12 && day >= 25) || m === 1 || (m === 2 && day <= 2)) return 'nativity';
  if (t.includes('avent')) return 'advent';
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

function slicePsalmText(rawText, range) {
  const lines = String(rawText || '').split('\n').filter(Boolean);
  if (!Array.isArray(range) || range.length < 2) return lines.join('\n');
  const start = Math.max(0, Number(range[0]) || 0);
  const end = Math.min(lines.length - 1, Number(range[1]) ?? lines.length - 1);
  if (end < start) return lines.join('\n');
  return lines.slice(start, end + 1).join('\n');
}

function formatPsalmDivisionLabel(baseLabel, item) {
  if (!item || typeof item !== 'object') return baseLabel;
  if (item.div && item.vRange) {
    const ordLbl = item.div === 1 ? '1re div.' : `${item.div}e div.`;
    return `${baseLabel} — ${ordLbl} (vv. ${item.vRange})`;
  }
  if (item.vRange) return `${baseLabel} (vv. ${item.vRange})`;
  return baseLabel;
}

function appendPsalmBlock(sheet, psalter, psEntry, labelPrefix, antFr, antLa, tocEntries = null) {
  const isObj = psEntry && typeof psEntry === 'object';
  const psId = isObj ? String(psEntry.ps || '') : String(psEntry || '');
  const ps = psalter[psId];
  if (!ps) return;
  const psFr = isObj && psEntry.frRange ? slicePsalmText(ps.fr, psEntry.frRange) : ps.fr;
  const psLa = isObj && psEntry.laRange ? slicePsalmText(ps.la, psEntry.laRange) : ps.la;
  const antPair = {
    fr: antFr ? `Ant. ${antFr}` : '',
    la: antLa ? `Ant. ${antLa}` : ''
  };
  const bodyFr = [antPair.fr, psFr, 'Gloire au Père, et au Fils, et au Saint-Esprit…', antPair.fr].filter(Boolean).join('\n');
  const bodyLa = [antPair.la, psLa, 'Glória Patri, et Fílio, et Spirítui Sancto…', antPair.la].filter(Boolean).join('\n');
  const baseLbl = labelPrefix || `Psaume ${psId}`;
  const fullLbl = isObj ? formatPsalmDivisionLabel(baseLbl, psEntry) : baseLbl;
  appendLiturgicalBlock(sheet, fullLbl, { fr: bodyFr, la: bodyLa }, '', tocEntries);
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
  const viewEl = $('view-breviary');

  // Règle de vérité liturgique : ne JAMAIS déguiser le psautier 1962 (1 semaine) en Liturgie des Heures 1970 (4 semaines / AELF)
  if (isOrdinary && !force1962View) {
    if (viewEl) viewEl.setAttribute('aria-label', 'Liturgie des Heures (Forme ordinaire)');
    const noticeCard = el('article', 'prayer-sheet missal-header-sheet');
    noticeCard.appendChild(el('span', 'module-kicker', `${formatFrDate(state.dateIso)} · Forme ordinaire (1970)`));
    noticeCard.appendChild(el('h1', 'prayer-cover-title', 'Liturgie des Heures (1970)'));
    noticeCard.appendChild(
      el(
        'p',
        'missal-para',
        'Les textes officiels de la Liturgie des Heures 1970 (psautier réparti sur 4 semaines et traduction liturgique francophone AELF) ne sont pas encore embarqués hors connexion dans cette version.'
      )
    );
    noticeCard.appendChild(
      el(
        'p',
        'missal-para',
        'Par fidélité liturgique, l’application ne vous sert pas le psautier 1962 sous l’étiquette 1970. Vous pouvez toutefois prier librement le Bréviaire romain 1962 complet (bilingue français / latin, 8 Heures canoniales, rubriques 1960) ci-dessous.'
      )
    );
    const actionsRow = el('div', 'missal-offline-bar');
    const open1962Btn = el('button', 'btn-primary-ios', 'Prier le Bréviaire romain 1962');
    open1962Btn.id = 'btn-breviary-open-1962';
    open1962Btn.type = 'button';
    open1962Btn.addEventListener('click', () => {
      force1962View = true;
      renderBreviary();
    });
    const backBtn = el('button', 'btn-outline-ios', 'Retour');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => hostCallbacks.onExit?.());
    actionsRow.append(open1962Btn, backBtn);
    noticeCard.appendChild(actionsRow);
    container.replaceChildren(noticeCard);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  if (viewEl) viewEl.setAttribute('aria-label', 'Bréviaire romain 1962 — Prière des Heures');
  const activeHours = HOURS_1962;

  container.replaceChildren(el('p', 'empty-sub', 'Ouverture du Bréviaire romain 1962…'));

  try {
    const { ord, ps } = await ensureCoreData();
    const year = Number(state.dateIso.slice(0, 4));
    const cal1962 = await getMissalYearCalendar(year);
    if (seq !== renderSeq) return;
    const calEntry = cal1962?.[state.dateIso] || null;
    const proper = await loadProperBySlug(calEntry?.m?.[0]?.p || '');
    if (seq !== renderSeq) return;
    const dow = parseIso(state.dateIso).getDay(); // 0=Dimanche .. 6=Samedi
    const daySched = ord.days[String(dow)] || ord.days['0'];
    const monthDay = state.dateIso.slice(5, 10);
    const isDec24FirstVespers = monthDay === '12-24' && state.hour === 'vepres';

    const frag = document.createDocumentFragment();

    if (isOrdinary && force1962View) {
      const banner = el('div', 'info-card');
      banner.style.marginBottom = '12px';
      banner.appendChild(el('strong', '', 'Office affiché : Breviarium Romanum (1962)'));
      banner.appendChild(
        el('p', 'field-help', 'Votre préférence globale reste réglée sur la Forme ordinaire ; cet écran affiche explicitement le Bréviaire romain 1962 bilingue.')
      );
      frag.appendChild(banner);
    }

    // Barre date & langue
    const topControls = el('div', 'missal-controls-bar');
    const dateNav = el('div', 'missal-date-nav');
    const prevBtn = el('button', 'missal-day-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', 'Jour précédent');
    prevBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, -1); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    const picker = el('input', 'missal-date-input');
    picker.type = 'date';
    picker.min = '2025-01-01';
    picker.max = '2035-12-31';
    picker.value = state.dateIso;
    picker.setAttribute('aria-label', 'Choisir la date du Bréviaire');
    picker.addEventListener('change', () => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(picker.value)) {
        state.dateIso = picker.value;
        hostCallbacks.onReplaceHistory?.();
        renderBreviary();
      }
    });
    const todayBtn = el('button', `missal-today-btn${state.dateIso === toIso(new Date()) ? ' active' : ''}`, 'Auj.');
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = toIso(new Date()); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', 'Jour suivant');
    nextBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, 1); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    dateNav.append(prevBtn, picker, todayBtn, nextBtn);

    const langSwitch = el('div', 'missal-lang-switch');
    langSwitch.setAttribute('role', 'group');
    langSwitch.setAttribute('aria-label', 'Langue du Bréviaire');
    [
      { k: 'fr', label: 'Français' },
      { k: 'bi', label: 'Bilingue' },
      { k: 'la', label: 'Latin' }
    ].forEach((opt) => {
      const b = el('button', `pill-btn${state.lang === opt.k ? ' active' : ''}`, opt.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.lang === opt.k));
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
    hourBar.setAttribute('role', 'group');
    hourBar.setAttribute('aria-label', 'Choisir l’Heure canoniale');
    const nowHourKey = getCurrentCanonicalHourInfo().key;
    let activeHourBtn = null;
    for (const h of activeHours) {
      const isAct = state.hour === h.key;
      const hb = el('button', `pill-btn${isAct ? ' active' : ''}`, h.key === nowHourKey ? `${h.label} •` : h.label);
      hb.type = 'button';
      hb.dataset.breviaryHour = h.key;
      hb.setAttribute('aria-pressed', String(isAct));
      if (h.key === 'none') hb.title = 'None (office de 15 h)';
      hb.addEventListener('click', () => {
        state.hour = h.key;
        hostCallbacks.onReplaceHistory?.();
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
    headSheet.appendChild(el('span', 'module-kicker', `${formatFrDate(state.dateIso)} · Breviarium Romanum 1962`));
    const displayFeastFr = isDec24FirstVespers
      ? ord.firstVespersChristmas?.titleFr || 'Premières Vêpres de la Nativité du Seigneur'
      : formatLiturgicalLabel(proper?.titleFr || calEntry?.t || 'Office férial');
    const displayFeastLa = isDec24FirstVespers
      ? ord.firstVespersChristmas?.titleLa || 'In I Vesperis Nativitatis Domini'
      : (proper?.titleLa || calEntry?.tl || '');
    headSheet.appendChild(
      el(
        'h1',
        'prayer-cover-title',
        isDec24FirstVespers ? displayFeastFr : `${hourObj.label} — ${displayFeastFr}`
      )
    );
    if (displayFeastLa) {
      headSheet.appendChild(el('p', 'missal-latin-title', displayFeastLa));
    }
    frag.appendChild(headSheet);

    // Corps complet de l'Heure sélectionnée + Sommaire rétractable (3.3)
    const bodySheet = el('article', 'prayer-sheet');
    const tocEntries = [];
    const tocPlaceholder = el('div', 'collapsible-toc-slot');
    bodySheet.appendChild(tocPlaceholder);
    // Règle absolue : JAMAIS servir l'oraison des Complies (« Visita, quaesumus ») à une autre Heure !
    const oratioDay = isDec24FirstVespers
      ? pickPair(ord.firstVespersChristmas?.oratio, proper?.oratio)
      : pickPair(proper?.oratio, null);
    const marianKey = pickMarianSeasonKey(state.dateIso, calEntry, state.hour);
    const marianAnt = ord.marianAntiphons[marianKey] || ord.marianAntiphons.ordinary;

    if (state.hour === 'matines') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.domineLabia, 'domineLabia', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Invocation', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.invitatory, 'Invitatoire — Psaume 94', proper?.invitatory?.fr, proper?.invitatory?.la, tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', pickPair(proper?.hymnMatines, daySched.matines.hymn), '', tocEntries);
      for (const item of daySched.matines.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `Psaume ${item.ps}`, item.antFr, item.antLa, tocEntries);
      }
      for (const lec of proper?.lessons || []) {
        appendLiturgicalBlock(bodySheet, `Leçon ${lec.num}`, { fr: lec.fr, la: lec.la }, '', tocEntries, { isLesson: true });
      }
      if (dow === 0 || (calEntry?.r && calEntry.r <= 3)) {
        appendLiturgicalBlock(bodySheet, 'Hymne ambrosienne (Te Deum)', ord.prayers.teDeum, '', tocEntries);
      }
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
    } else if (state.hour === 'laudes') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.laudes.psalms || []) {
        const pLabel = Number(item.ps) >= 200 ? `Cantique biblique (${item.ps})` : `Psaume ${item.ps}`;
        appendPsalmBlock(bodySheet, ps, item, pLabel, item.antFr, item.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', pickPair(proper?.capitulumLaudes, daySched.laudes.capitulum), '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', pickPair(proper?.hymnLaudes, daySched.laudes.hymn), '', tocEntries);
      const benAnt = pickPair(proper?.antBenedictus, daySched.laudes.benedictusAnt);
      appendPsalmBlock(bodySheet, ps, ord.canticles.benedictus, 'Cantique de Zacharie (Benedictus)', benAnt.fr, benAnt.la, tocEntries);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Conclusion', ord.prayers.benedicamus, '', tocEntries);
    } else if (state.hour === 'vepres') {
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.vepres.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `Psaume ${item.ps}`, item.antFr, item.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', pickPair(proper?.capitulumVepres, daySched.vepres.capitulum), '', tocEntries);
      const vespHymn = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.hymnVepres, daySched.vepres.hymn)
        : pickPair(proper?.hymnVepres, daySched.vepres.hymn);
      appendLiturgicalBlock(bodySheet, 'Hymne', vespHymn, '', tocEntries);
      // Grandes antiennes « Ô » du 17 au 23 décembre & Premières Vêpres de Noël le 24 décembre
      const oAnt = ord.oAntiphons?.[monthDay] || null;
      const magAnt = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.antMagnificat, proper?.antMagnificat)
        : (oAnt ? oAnt : pickPair(proper?.antMagnificat, daySched.vepres.magnificatAnt));
      appendPsalmBlock(bodySheet, ps, ord.canticles.magnificat, 'Cantique de la Sainte Vierge (Magnificat)', magAnt.fr, magAnt.la, tocEntries);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Conclusion', ord.prayers.benedicamus, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Antienne finale à la Sainte Vierge', marianAnt, '', tocEntries);
    } else if (state.hour === 'complies') {
      appendLiturgicalBlock(bodySheet, 'Confiteor', ord.prayers.confiteor, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      const compInfo = ord.minor.complies;
      const dayPs = compInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['4', '90', '133'] };
      for (const pEntry of dayPs.psalms || ['4', '90', '133']) {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        appendPsalmBlock(bodySheet, ps, pEntry, `Psaume ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Hymne (Te lucis ante terminum)', compInfo?.hymn, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Capitule', compInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Répons bref', compInfo?.responsory, '', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.nuncDimittis, 'Cantique de Syméon (Nunc dimittis)', '', '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Oraison (Visita, quæsumus)', ord.prayers.complineOratio, 'complineOratio', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Antienne finale à la Sainte Vierge', marianAnt, '', tocEntries);
    } else {
      // Petites Heures : Prime, Tierce, Sexte, None
      const minInfo = ord.minor[state.hour] || ord.minor.sexte;
      const dayPs = minInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['118'] };
      appendLiturgicalBlock(bodySheet, 'Ouverture', ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Hymne', minInfo?.hymn, '', tocEntries);
      for (const pEntry of dayPs.psalms || []) {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        appendPsalmBlock(bodySheet, ps, pEntry, `Psaume ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries);
      }
      appendLiturgicalBlock(bodySheet, 'Capitule', minInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Répons bref', minInfo?.responsory, '', tocEntries);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, 'Oraison', oratioDay, '', tocEntries);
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
        'Breviarium Romanum (1962 · Rubriques 1960) — Textes bilingues issus de Divinum Officium (licence MIT), disponibles hors connexion.'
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
  if (opts.force1962 !== undefined) {
    force1962View = Boolean(opts.force1962);
  } else if (getLiturgicalRite() === 'ordinary' && !opts.historySubState) {
    force1962View = false;
  }
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  if (opts.historySubState) {
    state.dateIso = opts.historySubState.dateIso || state.dateIso || toIso(new Date());
    state.hour = opts.historySubState.hour || state.hour || getCurrentCanonicalHourInfo().key;
  } else {
    state.dateIso = opts.initialDateIso || toIso(new Date());
    const validKeys = HOURS_1962.map((h) => h.key);
    state.hour = validKeys.includes(opts.initialHour) ? opts.initialHour : getCurrentCanonicalHourInfo().key;
  }
  await renderBreviary();
}
