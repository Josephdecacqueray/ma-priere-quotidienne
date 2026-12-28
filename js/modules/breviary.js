/* =========================================================
   MODULE 2 : BRÉVIAIRE ROMAIN 1962 (PRIÈRE DES HEURES)
   - Les 8 Heures canoniales : Matines, Laudes, Prime, Tierce,
     Sexte, None, Vêpres et Complies
   - Bilingue Français / Latin (sources MIT Divinum Officium)
   - Psautier factorisé + Propres du calendrier 1962 (2025–2035)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { getCurrentCanonicalHourInfo, isBreviaryTutoiementEnabled, isModuleEnabled } from '../modules.js';
import { convertOfficeTextToTutoiement } from './breviary-tutoiement.js';
import { getLiturgicalRite, getEasterDate, formatLiturgicalLabel, getHebrewPsalmLabel } from '../liturgy.js';
import {
  getMissalYearCalendar,
  localizeMissalTitle,
  ensureMissalTitlesLoaded
} from '../missal.js';
import {
  applyPaperThemeToView,
  createPaperComfortBar,
  getMissalPaperTheme,
  isLongReaderPaperEnabled
} from './missal-paper-mode.js';
import { t, L, getLanguage, getLocaleCode } from '../i18n.js';

const ORD_URL = './data/breviary/ordinarium.json';
const PSALTER_URL = './data/breviary/psalter.json';
const LANG_KEY = 'mpq_breviary_lang_mode';

const HOURS_1962_KEYS = ['matines', 'laudes', 'prime', 'tierce', 'sexte', 'none', 'vepres', 'complies'];

function getHours1962(lang = getLanguage()) {
  return [
    { key: 'matines', label: L('Matines', 'Matins', 'Maitines', lang) },
    { key: 'laudes', label: L('Laudes', 'Lauds', 'Laudes', lang) },
    { key: 'prime', label: L('Prime', 'Prime', 'Prima', lang) },
    { key: 'tierce', label: L('Tierce', 'Terce', 'Tercia', lang) },
    { key: 'sexte', label: L('Sexte', 'Sext', 'Sexta', lang) },
    { key: 'none', label: L('None', 'None', 'Nona', lang) },
    { key: 'vepres', label: L('Vêpres', 'Vespers', 'Vísperas', lang) },
    { key: 'complies', label: L('Complies', 'Compline', 'Completas', lang) }
  ];
}

let ordCache = null;
let psalterCache = null;
const properCache = new Map();
const i18nOrdCache = new Map();
const i18nPsalterCache = new Map();
const i18nPropersCache = new Map();
let initialized = false;
let renderSeq = 0;
let force1962View = false;
let hostCallbacks = { onExit: () => {}, showToast: (_msg) => {} };

let state = {
  dateIso: '',
  hour: 'laudes',
  lang: 'fr' // 'fr' (vernacular) | 'bi' | 'la'
};

/** @returns {DomNode | null} */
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

function formatLocalizedDate(iso, lang = getLanguage()) {
  try {
    const s = parseIso(iso).toLocaleDateString(getLocaleCode(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch {
    return iso;
  }
}

async function ensureCoreData() {
  const [ord, ps] = await Promise.all([
    ordCache ? Promise.resolve(ordCache) : fetch(ORD_URL).then((r) => { if (!r.ok) throw new Error(L('Ordinaire indisponible', 'Ordinary unavailable', 'Ordinario no disponible')); return r.json(); }),
    psalterCache ? Promise.resolve(psalterCache) : fetch(PSALTER_URL).then((r) => { if (!r.ok) throw new Error(L('Psautier indisponible', 'Psalter unavailable', 'Salterio no disponible')); return r.json(); })
  ]);
  ordCache = ord;
  psalterCache = ps;
  return { ord, ps };
}

async function ensureLocalizedBreviaryPacks(lang) {
  if (lang !== 'en' && lang !== 'es') {
    return { i18nOrd: null, i18nPs: null, i18nPropers: null };
  }
  const fetchOrNull = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [i18nOrd, i18nPs, i18nPropers] = await Promise.all([
    i18nOrdCache.has(lang)
      ? Promise.resolve(i18nOrdCache.get(lang))
      : fetchOrNull(`./data/i18n/${lang}/breviary/ordinarium.json`).then((d) => { if (d) i18nOrdCache.set(lang, d); return d; }),
    i18nPsalterCache.has(lang)
      ? Promise.resolve(i18nPsalterCache.get(lang))
      : fetchOrNull(`./data/i18n/${lang}/breviary/psalter.json`).then((d) => { if (d) i18nPsalterCache.set(lang, d); return d; }),
    i18nPropersCache.has(lang)
      ? Promise.resolve(i18nPropersCache.get(lang))
      : fetchOrNull(`./data/i18n/${lang}/breviary/propers.json`).then((d) => { if (d) i18nPropersCache.set(lang, d); return d; }),
    ensureMissalTitlesLoaded(lang).catch(() => false)
  ]);
  return { i18nOrd, i18nPs, i18nPropers };
}

function cleanDivinumText(raw, { isAntiphon = false } = {}) {
  if (typeof raw !== 'string') return '';
  const cleanedLines = [];
  for (const rawLn of raw.split('\n')) {
    const trimmed = rawLn.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('@:') || trimmed === '~' || trimmed.startsWith('$$')) continue;
    if (/^\[Commemoratio[^\]]*\]\s*\]?$/i.test(trimmed)) continue;
    const norm = trimmed
      .replace(/\s*§\s*/g, ' ')
      .replace(/\/:\s*(.+?)\s*:\//g, '[$1]')
      .replace(/^!!+\s*/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (norm) cleanedLines.push(norm);
  }
  const joined = cleanedLines.join('\n').trim();
  if (!joined) return '';
  if (isAntiphon && /^\[[^\]]+\]$/.test(joined)) return '';
  if (/^(Let us pray\.?|Oremos\.?)$/i.test(joined)) return '';
  return joined;
}

function overlayPair(basePair, locStr, appLang, opts = {}) {
  if (appLang === 'fr') {
    if (!basePair) return null;
    const cleanFr = cleanDivinumText(basePair.fr || '', opts);
    const cleanLa = cleanDivinumText(basePair.la || '', opts);
    return (cleanFr || cleanLa) ? { fr: cleanFr, la: cleanLa } : null;
  }
  const cleaned = cleanDivinumText(locStr, opts);
  const cleanLa = cleanDivinumText(basePair?.la || '', opts);
  if (cleaned) return { fr: cleaned, la: cleanLa };
  // Ne jamais présenter silencieusement du latin comme de l'anglais ou de l'espagnol
  if (cleanLa) return { fr: `[Latin]\n${cleanLa}`, la: cleanLa, isLatinFallback: true };
  return null;
}

function buildLocalizedOrdinarium(baseOrd, i18nOrd, appLang) {
  if (appLang === 'fr') return baseOrd;
  const loc = i18nOrd || {};

  const mapDict = (baseDict, locDict) => {
    const out = {};
    for (const [k, v] of Object.entries(baseDict || {})) {
      out[k] = overlayPair(v, locDict?.[k], appLang) || (v?.la ? { fr: v.la, la: v.la } : v);
    }
    return out;
  };

  const days = {};
  for (const [dow, dVal] of Object.entries(baseOrd.days || {})) {
    const locDay = loc.days?.[dow] || {};
    const mapPsalms = (list) => (list || []).map((p) => (
      p && typeof p === 'object' ? { ...p, antFr: p.antLa ? `[Latin] ${p.antLa}` : '' } : p
    ));
    days[dow] = {
      matines: {
        ...dVal.matines,
        psalms: mapPsalms(dVal.matines?.psalms),
        hymn: overlayPair(dVal.matines?.hymn, locDay.matines?.hymn, appLang) || dVal.matines?.hymn
      },
      laudes: {
        ...dVal.laudes,
        psalms: mapPsalms(dVal.laudes?.psalms),
        capitulum: overlayPair(dVal.laudes?.capitulum, locDay.laudes?.capitulum, appLang) || dVal.laudes?.capitulum,
        hymn: overlayPair(dVal.laudes?.hymn, locDay.laudes?.hymn, appLang) || dVal.laudes?.hymn,
        benedictusAnt: overlayPair(dVal.laudes?.benedictusAnt, locDay.laudes?.benedictusAnt, appLang, { isAntiphon: true }) || { fr: '', la: dVal.laudes?.benedictusAnt?.la || '' }
      },
      vepres: {
        ...dVal.vepres,
        psalms: mapPsalms(dVal.vepres?.psalms),
        capitulum: overlayPair(dVal.vepres?.capitulum, locDay.vepres?.capitulum, appLang) || dVal.vepres?.capitulum,
        hymn: overlayPair(dVal.vepres?.hymn, locDay.vepres?.hymn, appLang) || dVal.vepres?.hymn,
        magnificatAnt: overlayPair(dVal.vepres?.magnificatAnt, locDay.vepres?.magnificatAnt, appLang, { isAntiphon: true }) || { fr: '', la: dVal.vepres?.magnificatAnt?.la || '' }
      }
    };
  }

  const minor = {};
  for (const [hk, mVal] of Object.entries(baseOrd.minor || {})) {
    const locM = loc.minor?.[hk] || {};
    const byDay = {};
    for (const [dow, dObj] of Object.entries(mVal?.byDay || {})) {
      byDay[dow] = { ...dObj, antFr: dObj.antLa ? `[Latin] ${dObj.antLa}` : '' };
    }
    minor[hk] = {
      ...mVal,
      hymn: overlayPair(mVal?.hymn, locM.hymn, appLang) || mVal?.hymn,
      capitulum: overlayPair(mVal?.capitulum, locM.capitulum, appLang) || mVal?.capitulum,
      responsory: overlayPair(mVal?.responsory, locM.responsory, appLang) || mVal?.responsory,
      byDay
    };
  }

  const baseXmas = baseOrd.firstVespersChristmas || {};
  const locXmas = loc.firstVespersChristmas || {};
  const firstVespersChristmas = {
    ...baseXmas,
    titleFr: locXmas.title || L('Premières Vêpres de la Nativité du Seigneur', 'First Vespers of the Nativity of Our Lord', 'Primeras Vísperas de la Natividad del Señor', appLang),
    antMagnificat: overlayPair(baseXmas.antMagnificat, locXmas.antMagnificat, appLang, { isAntiphon: true }) || baseXmas.antMagnificat,
    hymnVepres: overlayPair(baseXmas.hymnVepres, locXmas.hymnVepres, appLang) || baseXmas.hymnVepres,
    oratio: overlayPair(baseXmas.oratio, locXmas.oratio, appLang) || baseXmas.oratio
  };

  return {
    ...baseOrd,
    prayers: mapDict(baseOrd.prayers, loc.prayers),
    marianAntiphons: mapDict(baseOrd.marianAntiphons, loc.marianAntiphons),
    oAntiphons: mapDict(baseOrd.oAntiphons, loc.oAntiphons),
    days,
    minor,
    firstVespersChristmas
  };
}

function buildLocalizedProper(baseProper, locProper, appLang) {
  if (appLang === 'fr' || !locProper) return baseProper;
  const base = baseProper || {};
  const locLessons = Array.isArray(locProper.lessons) ? locProper.lessons : [];
  let lessons = [];
  if (Array.isArray(base.lessons) && base.lessons.length > 0) {
    lessons = base.lessons.map((lec, idx) => {
      const match = locLessons.find((l) => Number(l?.n) === Number(lec.num)) || locLessons[idx];
      const cleaned = cleanDivinumText(match?.t || '');
      return {
        num: lec.num,
        fr: cleaned || lec.la || lec.fr || '',
        la: lec.la || ''
      };
    });
  } else if (locLessons.length > 0) {
    lessons = locLessons
      .map((l, idx) => ({ num: l?.n ?? idx + 1, fr: cleanDivinumText(l?.t || ''), la: '' }))
      .filter((l) => l.fr);
  }
  return {
    ...base,
    titleFr: locProper.title || base.titleFr || '',
    invitatory: overlayPair(base.invitatory, locProper.invitatory, appLang, { isAntiphon: true }),
    hymnMatines: overlayPair(base.hymnMatines, locProper.hymnMatines, appLang),
    hymnLaudes: overlayPair(base.hymnLaudes, locProper.hymnLaudes, appLang),
    hymnVepres: overlayPair(base.hymnVepres, locProper.hymnVepres, appLang),
    antBenedictus: overlayPair(base.antBenedictus, locProper.antBenedictus, appLang, { isAntiphon: true }),
    antMagnificat: overlayPair(base.antMagnificat, locProper.antMagnificat, appLang, { isAntiphon: true }),
    capitulumLaudes: overlayPair(base.capitulumLaudes, locProper.capitulumLaudes, appLang),
    capitulumVepres: overlayPair(base.capitulumVepres, locProper.capitulumVepres, appLang),
    oratio: overlayPair(base.oratio, locProper.oratio, appLang),
    lessons
  };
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
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const utcDay = Date.UTC(y, m - 1, day);
  // Premières Vêpres & Complies du 24 décembre marquent l'entrée dans le Temps de Noël
  if (m === 12 && day === 24 && (hour === 'vepres' || hour === 'complies')) return 'nativity';
  if ((m === 12 && day >= 25) || m === 1 || (m === 2 && day <= 2)) return 'nativity';

  // Calcul calendaire exact (indépendant des fêtes de saints en Avent/Carême/Temps pascal !)
  // 1er dimanche de l'Avent : 4e dimanche avant le 25 décembre
  const dec25 = new Date(y, 11, 25);
  const dec25Dow = dec25.getDay() || 7; // 1=Lun..7=Dim
  const advent1Utc = Date.UTC(y, 11, 25 - dec25Dow - 21);
  if (utcDay >= advent1Utc && utcDay <= Date.UTC(y, 11, 24)) return 'advent';

  const easter = getEasterDate(y);
  const easterUtc = Date.UTC(easter.getFullYear(), easter.getMonth(), easter.getDate());
  const diffEaster = Math.round((utcDay - easterUtc) / 86400000);
  // Du Samedi Saint (Complies) au Samedi de l'Octave de Pentecôte (None) -> Temps pascal (Regina Caeli / Alleluia)
  if (diffEaster >= 0 && diffEaster <= 55) return 'easter';
  if (diffEaster === -1 && (hour === 'vepres' || hour === 'complies')) return 'easter';
  // Du 3 février (lendemain de la Purification) jusqu'au Samedi Saint -> Ave Regina Caelorum (et temps de Septuagésime/Carême/Passion)
  if (utcDay >= Date.UTC(y, 1, 3) && diffEaster < 0) return 'lent';

  const titleFr = String(calEntry?.tFr || calEntry?.t || '').toLowerCase();
  if (titleFr.includes('avent')) return 'advent';
  if (titleFr.includes('pâques') || titleFr.includes('pascal') || titleFr.includes('ascension') || titleFr.includes('pentecôte')) return 'easter';
  if (titleFr.includes('carême') || titleFr.includes('passion') || titleFr.includes('cendres') || titleFr.includes('septuagésime')) return 'lent';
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
  const appLang = getLanguage();
  const rawFr = pairObj?.fr || '';
  const fr = (appLang === 'fr' && rawFr && isBreviaryTutoiementEnabled())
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
    colFr.appendChild(el('span', 'missal-col-tag', L('Français', 'English', 'Español', appLang)));
    renderLines(colFr, fr);
    const colLa = el('div', 'missal-lang-col missal-col-latin');
    colLa.appendChild(el('span', 'missal-col-tag', L('Latin', 'Latin', 'Latín', appLang)));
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
  if (!lines.length) return '';
  const rawStart = Number(range[0]);
  const rawEnd = Number(range[1]);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd < rawStart || rawStart >= lines.length) {
    return `[Plage de versets indisponible (${rawStart}–${rawEnd})]`;
  }
  const start = Math.max(0, rawStart);
  const end = Math.min(lines.length - 1, rawEnd);
  return lines.slice(start, end + 1).join('\n');
}

function formatPsalmDivisionLabel(baseLabel, item, appLang = getLanguage()) {
  if (!item || typeof item !== 'object') return baseLabel;
  if (item.div && item.vRange) {
    let ordLbl;
    if (appLang === 'en') {
      ordLbl = item.div === 1 ? '1st div.' : item.div === 2 ? '2nd div.' : item.div === 3 ? '3rd div.' : `${item.div}th div.`;
    } else if (appLang === 'es') {
      ordLbl = `${item.div}.ª div.`;
    } else {
      ordLbl = item.div === 1 ? '1re div.' : `${item.div}e div.`;
    }
    return `${baseLabel} — ${ordLbl} (vv. ${item.vRange})`;
  }
  if (item.vRange) return `${baseLabel} (vv. ${item.vRange})`;
  return baseLabel;
}

function stripAlleluiaFromAntiphon(antText) {
  return String(antText || '')
    .replace(/,?\s*all[ée]lu[ij]a(?:,?\s*all[ée]lu[ij]a)*\.?/gi, '')
    .replace(/^all[ée]lu[ij]a,\s*\*\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

function appendPsalmBlock(sheet, psalter, psEntry, labelPrefix, antFr, antLa, tocEntries = null, i18nPs = null, blockOpts = {}) {
  const appLang = getLanguage();
  const isObj = psEntry && typeof psEntry === 'object';
  const psId = isObj ? String(psEntry.ps || '') : String(psEntry || '');
  const ps = psalter[psId];
  if (!ps) {
    appendLiturgicalBlock(
      sheet,
      labelPrefix || `${L('Psaume', 'Psalm', 'Salmo', appLang)} ${psId}`,
      {
        fr: L(`[Psaume ${psId} absent du psautier local.]`, `[Psalm ${psId} missing from local psalter.]`, `[Salmo ${psId} ausente del salterio local.]`, appLang),
        la: `[Psalmus ${psId} deest.]`
      },
      '',
      tocEntries
    );
    return;
  }
  const showStartAnt = blockOpts.showStartAnt !== false;
  const showEndAnt = blockOpts.showEndAnt !== false;
  const isInvitatory = Boolean(blockOpts.isInvitatory);
  const rawVern = (appLang !== 'fr' && typeof i18nPs?.[psId] === 'string' && i18nPs[psId].trim())
    ? i18nPs[psId]
    : (appLang !== 'fr' ? `[Latin]\n${ps.la || ps.fr}` : ps.fr);
  const vernRange = isObj ? (appLang !== 'fr' ? (psEntry.laRange || psEntry.frRange) : psEntry.frRange) : null;
  let psFr = vernRange ? slicePsalmText(rawVern, vernRange) : rawVern;
  let psLa = isObj && psEntry.laRange ? slicePsalmText(ps.la, psEntry.laRange) : ps.la;
  const cleanAntFr = blockOpts.stripAlleluia ? stripAlleluiaFromAntiphon(antFr) : (antFr || '');
  const cleanAntLa = blockOpts.stripAlleluia ? stripAlleluiaFromAntiphon(antLa) : (antLa || '');
  const antPair = {
    fr: cleanAntFr ? `Ant. ${cleanAntFr}` : '',
    la: cleanAntLa ? `Ant. ${cleanAntLa}` : ''
  };
  // Substituer les refrains $ant (Psaume 94 Invitatoire) dans TOUTES les langues (FR, EN, ES et Latin!)
  const expandAntPlaceholder = (txt, antStr) => {
    if (!txt || !txt.includes('$ant')) return txt;
    return txt
      .split('\n')
      .map((ln) => (ln.trim() === '$ant' ? (antStr || '') : ln))
      .filter(Boolean)
      .join('\n');
  };
  psFr = expandAntPlaceholder(psFr, antPair.fr);
  psLa = expandAntPlaceholder(psLa, antPair.la);

  const gloriaVern = L(
    'Gloire au Père, et au Fils, et au Saint-Esprit…',
    'Glory be to the Father, and to the Son, and to the Holy Ghost…',
    'Gloria al Padre, y al Hijo, y al Espíritu Santo…',
    appLang
  );
  // Pour l'Invitatoire (Ps 94), le refrain est déjà intercalé sur $ant ; on ajoute Gloria Patri + reprise finale sans doubler.
  const bodyFr = isInvitatory
    ? [antPair.fr, psFr, gloriaVern, antPair.fr].filter(Boolean).join('\n')
    : [showStartAnt ? antPair.fr : '', psFr, gloriaVern, showEndAnt ? antPair.fr : ''].filter(Boolean).join('\n');
  const bodyLa = isInvitatory
    ? [antPair.la, psLa, 'Glória Patri, et Fílio, et Spirítui Sancto…', antPair.la].filter(Boolean).join('\n')
    : [showStartAnt ? antPair.la : '', psLa, 'Glória Patri, et Fílio, et Spirítui Sancto…', showEndAnt ? antPair.la : ''].filter(Boolean).join('\n');
  const psNum = parseInt(psId, 10);
  const hebrewSuffix = (Number.isFinite(psNum) && psNum >= 1 && psNum <= 150)
    ? formatVulgateToHebrewPsalmSuffix(psNum, appLang)
    : '';
  const rawBase = labelPrefix || `${L('Psaume', 'Psalm', 'Salmo', appLang)} ${psId}`;
  const baseLbl = hebrewSuffix && !rawBase.includes('(') ? `${rawBase}${hebrewSuffix}` : rawBase;
  const fullLbl = isObj ? formatPsalmDivisionLabel(baseLbl, psEntry, appLang) : baseLbl;
  appendLiturgicalBlock(sheet, fullLbl, { fr: bodyFr, la: bodyLa }, '', tocEntries);
}

export function shouldSayTeDeum1962(calEntry, marianKey, dow) {
  const color = String(calEntry?.c || '').toLowerCase();
  const titleStr = `${calEntry?.tFr || ''} ${calEntry?.t || ''} ${calEntry?.tl || ''}`;
  // Rubriques 1960 (#202) : JAMAIS de Te Deum en temps pénitentiel (Avent, Septuagésime, Carême, Passion, Semaine Sainte dont Rameaux & Triduum, vigiles, défunts)
  if (/rameaux|palmis|passion|jeudi saint|vendredi saint|samedi saint|c[oœ]na domini|passione|vigile de no[eë]l|cendres/i.test(titleStr)) {
    return false;
  }
  if (color === 'v' || color === 'b' || color === 'p') return false;
  if (marianKey === 'advent' || marianKey === 'lent') {
    // Seules les fêtes de saints de 1re/2e/3e classe en blanc ou rouge (ex. S. Joseph, Annonciation, Immaculée Conception) disent le Te Deum en Avent/Carême
    return Boolean((color === 'w' || color === 'r') && calEntry?.r && calEntry.r <= 3);
  }
  // Temps pascal (y compris féries 4e classe, #202b) & Office de la Sainte Vierge le samedi (#202a) -> Te Deum prescrit !
  if (marianKey === 'easter') return true;
  if (dow === 6 && /sainte vierge|b\.?\s*m\.?\s*v\.?\s*in sabbato|sabbato/i.test(titleStr)) return true;
  return dow === 0 || Boolean(calEntry?.r && calEntry.r <= 3);
}

export function getComplineNuncDimittisAntiphon(marianKey, appLang = getLanguage()) {
  const isEaster = marianKey === 'easter';
  const la = isEaster
    ? 'Salva nos, Dómine, vigilántes, custódi nos dormiéntes : ut vigilémus cum Christo, et requiescámus in pace. Allelúia.'
    : 'Salva nos, Dómine, vigilántes, custódi nos dormiéntes : ut vigilémus cum Christo, et requiescámus in pace.';
  // Tutoiement direct aux Offices (conforme à la règle absolue Bréviaire)
  const fr = isEaster
    ? 'Sauve-nous, Seigneur, quand nous veillons, garde-nous quand nous dormons : afin que nous veillions avec le Christ et que nous reposions en paix. Alléluia.'
    : 'Sauve-nous, Seigneur, quand nous veillons, garde-nous quand nous dormons : afin que nous veillions avec le Christ et que nous reposions en paix.';
  const en = isEaster
    ? 'Save us, O Lord, while we are awake, guard us while we sleep: that we may watch with Christ, and rest in peace. Alleluia.'
    : 'Save us, O Lord, while we are awake, guard us while we sleep: that we may watch with Christ, and rest in peace.';
  const es = isEaster
    ? 'Sálvanos, Señor, despiertos, protégenos mientras dormimos, para que velemos con Cristo y descansemos en paz. Aleluya.'
    : 'Sálvanos, Señor, despiertos, protégenos mientras dormimos, para que velemos con Cristo y descansemos en paz.';
  return { fr: L(fr, en, es, appLang), la };
}

function formatVulgateToHebrewPsalmSuffix(psId, appLang = getLanguage()) {
  const heb = getHebrewPsalmLabel(psId);
  if (!heb) return '';
  const tag = L('Hébr.', 'Heb.', 'Heb.', appLang);
  return ` (${tag} ${heb.replace('-', '–')})`;
}

function pickPair(primary, fallback) {
  if (primary && (primary.fr || primary.la)) return primary;
  return fallback || { fr: '', la: '' };
}

async function renderBreviary() {
  const container = $('breviary-content');
  if (!container) return;
  const seq = ++renderSeq;
  const appLang = getLanguage();
  const rite = getLiturgicalRite();
  const isOrdinary = rite === 'ordinary';
  const viewEl = $('view-breviary');

  // Règle de vérité liturgique : ne JAMAIS déguiser le psautier 1962 (1 semaine) en Liturgie des Heures 1970 (4 semaines / AELF)
  if (isOrdinary && !force1962View) {
    if (viewEl) {
      viewEl.setAttribute('aria-label', L('Liturgie des Heures (Forme ordinaire)', 'Liturgy of the Hours (Ordinary Form)', 'Liturgia de las Horas (Forma ordinaria)', appLang));
    }
    const noticeCard = el('article', 'prayer-sheet missal-header-sheet');
    noticeCard.appendChild(el('span', 'module-kicker', `${formatLocalizedDate(state.dateIso, appLang)} · ${L('Forme ordinaire (1970)', 'Ordinary Form (1970)', 'Forma ordinaria (1970)', appLang)}`));
    noticeCard.appendChild(el('h1', 'prayer-cover-title', L('Liturgie des Heures (1970)', 'Liturgy of the Hours (1970)', 'Liturgia de las Horas (1970)', appLang)));
    noticeCard.appendChild(
      el(
        'p',
        'missal-para',
        L(
          'Les textes officiels de la Liturgie des Heures 1970 (psautier réparti sur 4 semaines et traduction liturgique francophone AELF) ne sont pas encore embarqués hors connexion dans cette version.',
          'The official texts of the 1970 Liturgy of the Hours (4-week Psalter and official liturgical translations) are not yet bundled offline in this version.',
          'Los textos oficiales de la Liturgia de las Horas de 1970 (salterio de 4 semanas y traducciones litúrgicas oficiales) aún no están incluidos sin conexión en esta versión.',
          appLang
        )
      )
    );
    noticeCard.appendChild(
      el(
        'p',
        'missal-para',
        L(
          'Par fidélité liturgique, l’application ne vous sert pas le psautier 1962 sous l’étiquette 1970. Vous pouvez toutefois prier librement le Bréviaire romain 1962 (psautier férial de la semaine, hymnes, cantiques, leçons et oraisons propres du jour, 8 Heures canoniales bilingues) ci-dessous.',
          'Out of liturgical fidelity, the app does not present the 1962 Psalter under a 1970 label. However, you may freely pray the 1962 Roman Breviary (weekly ferial Psalter, hymns, canticles, daily lessons and collects, all 8 bilingual Canonical Hours) below.',
          'Por fidelidad litúrgica, la aplicación no presenta el salterio de 1962 bajo la etiqueta de 1970. Sin embargo, puedes rezar libremente el Breviario Romano de 1962 (salterio ferial semanal, himnos, cánticos, lecciones y oraciones propias del día, 8 Horas canónicas bilingües) a continuación.',
          appLang
        )
      )
    );
    const actionsRow = el('div', 'missal-offline-bar');
    const open1962Btn = el('button', 'btn-primary-ios', L('Prier le Bréviaire romain 1962', 'Pray the 1962 Roman Breviary', 'Rezar el Breviario Romano de 1962', appLang));
    open1962Btn.id = 'btn-breviary-open-1962';
    open1962Btn.type = 'button';
    open1962Btn.addEventListener('click', () => {
      force1962View = true;
      renderBreviary();
    });
    const backBtn = el('button', 'btn-outline-ios', t('common.back', null, appLang));
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => hostCallbacks.onExit?.());
    actionsRow.append(open1962Btn, backBtn);
    noticeCard.appendChild(actionsRow);
    if (viewEl) applyPaperThemeToView(viewEl, '');
    container.replaceChildren(noticeCard);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  if (viewEl) {
    viewEl.setAttribute('aria-label', L('Bréviaire romain 1962 — Prière des Heures', '1962 Roman Breviary — Divine Office', 'Breviario Romano 1962 — Oficio Divino', appLang));
    applyPaperThemeToView(viewEl, isLongReaderPaperEnabled() ? getMissalPaperTheme() : '');
  }
  const activeHours = getHours1962(appLang);

  container.replaceChildren(el('p', 'empty-sub', L('Ouverture du Bréviaire romain 1962…', 'Opening the 1962 Roman Breviary…', 'Abriendo el Breviario Romano de 1962…', appLang)));

  try {
    const [{ ord: baseOrd, ps }, { i18nOrd, i18nPs, i18nPropers }] = await Promise.all([
      ensureCoreData(),
      ensureLocalizedBreviaryPacks(appLang)
    ]);
    const ord = buildLocalizedOrdinarium(baseOrd, i18nOrd, appLang);
    const year = Number(state.dateIso.slice(0, 4));
    if (year < 2025 || year > 2035) {
      const oobCard = el('article', 'prayer-sheet missal-header-sheet');
      oobCard.appendChild(el('h1', 'prayer-cover-title', L('Calendrier hors période couverte', 'Calendar outside covered range', 'Calendario fuera del periodo cubierto', appLang)));
      oobCard.appendChild(el('p', 'missal-para', L('Le calendrier liturgique 1962 couvre les années 2025 à 2035.', 'The 1962 liturgical calendar covers the years 2025 to 2035.', 'El calendario litúrgico de 1962 cubre los años 2025 a 2035.', appLang)));
      const backToday = el('button', 'btn-primary-ios', L('Revenir à aujourd’hui', 'Return to today', 'Volver a hoy', appLang));
      backToday.type = 'button';
      backToday.addEventListener('click', () => { state.dateIso = toIso(new Date()); renderBreviary(); });
      oobCard.appendChild(backToday);
      container.replaceChildren(oobCard);
      return;
    }
    const cal1962 = await getMissalYearCalendar(year);
    if (seq !== renderSeq) return;
    const calEntry = cal1962?.[state.dateIso] || null;
    const rawSlug = calEntry?.m?.[0]?.p || '';
    const properBaseSlug = rawSlug ? String(rawSlug).replace(/-[0-9a-f]{6}$/, '') : '';
    const baseProper = await loadProperBySlug(rawSlug);
    if (seq !== renderSeq) return;
    const locProper = appLang !== 'fr' && properBaseSlug ? (i18nPropers?.[properBaseSlug] || null) : null;
    const rawProper = buildLocalizedProper(baseProper, locProper, appLang);
    const dow = parseIso(state.dateIso).getDay(); // 0=Dimanche .. 6=Samedi
    // Si une férie de semaine (ex. mardi 01/12) pointe à la Messe vers un propre dominical (adv1-0),
    // ne garder pour le Bréviaire que l'oraison dominicale (règle 1962) et jamais le titre/leçons/antiennes du dimanche !
    const isWeekdayReusingSundayProper = dow !== 0 && rawProper && /(?:dimanche|dominica|sunday|domingo)/i.test(`${rawProper.titleFr || ''} ${rawProper.titleLa || ''}`) && !/(?:dimanche|dominica)/i.test(`${calEntry?.t || ''} ${calEntry?.tl || ''}`);
    const proper = isWeekdayReusingSundayProper
      ? { key: rawProper.key, titleFr: calEntry?.t || '', titleLa: calEntry?.tl || '', oratio: rawProper.oratio, lessons: [] }
      : rawProper;
    const daySched = ord.days[String(dow)] || ord.days['0'];
    const monthDay = state.dateIso.slice(5, 10);
    const isDec24FirstVespers = monthDay === '12-24' && state.hour === 'vepres';

    const frag = document.createDocumentFragment();

    if (isOrdinary && force1962View) {
      const banner = el('div', 'info-card');
      banner.style.marginBottom = '12px';
      banner.appendChild(el('strong', '', L('Office affiché : Breviarium Romanum (1962)', 'Displayed Office: Breviarium Romanum (1962)', 'Oficio mostrado: Breviarium Romanum (1962)', appLang)));
      banner.appendChild(
        el(
          'p',
          'field-help',
          L(
            'Votre préférence globale reste réglée sur la Forme ordinaire ; cet écran affiche explicitement le Bréviaire romain 1962 bilingue.',
            'Your global preference remains set to the Ordinary Form; this screen explicitly displays the bilingual 1962 Roman Breviary.',
            'Tu preferencia global sigue configurada en la Forma ordinaria; esta pantalla muestra explícitamente el Breviario Romano de 1962 bilingüe.',
            appLang
          )
        )
      );
      frag.appendChild(banner);
    }

    // Barre date & langue
    const topControls = el('div', 'missal-controls-bar');
    const dateNav = el('div', 'missal-date-nav');
    const prevBtn = el('button', 'missal-day-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', L('Jour précédent', 'Previous day', 'Día anterior', appLang));
    prevBtn.addEventListener('click', () => {
      const nextIso = shiftIso(state.dateIso, -1);
      if (nextIso < '2025-01-01') {
        hostCallbacks.showToast?.(L('Calendrier disponible de 2025 à 2035.', 'Calendar available from 2025 to 2035.', 'Calendario disponible de 2025 a 2035.', appLang));
        return;
      }
      state.dateIso = nextIso;
      hostCallbacks.onReplaceHistory?.();
      renderBreviary();
    });
    const picker = el('input', 'missal-date-input');
    picker.type = 'date';
    picker.min = '2025-01-01';
    picker.max = '2035-12-31';
    picker.value = state.dateIso;
    picker.setAttribute('aria-label', L('Choisir la date du Bréviaire', 'Choose Breviary date', 'Elegir la fecha del Breviario', appLang));
    let dateCommitTimer = null;
    const commitPickerDate = () => {
      clearTimeout(dateCommitTimer);
      const val = picker.value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(val) && val !== state.dateIso) {
        if (val < '2025-01-01' || val > '2035-12-31') {
          hostCallbacks.showToast?.(L('Calendrier disponible de 2025 à 2035.', 'Calendar available from 2025 to 2035.', 'Calendario disponible de 2025 a 2035.', appLang));
          picker.value = state.dateIso;
          return;
        }
        state.dateIso = val;
        hostCallbacks.onReplaceHistory?.();
        renderBreviary();
      }
    };
    // Ne pas détruire l'input au milieu de la saisie clavier (ex. taper "13" déclenchait change sur "01") !
    picker.addEventListener('change', () => {
      clearTimeout(dateCommitTimer);
      if (document.activeElement === picker) {
        dateCommitTimer = setTimeout(commitPickerDate, 700);
      } else {
        commitPickerDate();
      }
    });
    picker.addEventListener('blur', commitPickerDate);
    picker.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitPickerDate();
      }
    });
    const todayBtn = el('button', `missal-today-btn${state.dateIso === toIso(new Date()) ? ' active' : ''}`, L('Auj.', 'Today', 'Hoy', appLang));
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = toIso(new Date()); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', L('Jour suivant', 'Next day', 'Día siguiente', appLang));
    nextBtn.addEventListener('click', () => {
      const nextIso = shiftIso(state.dateIso, 1);
      if (nextIso > '2035-12-31') {
        hostCallbacks.showToast?.(L('Calendrier disponible de 2025 à 2035.', 'Calendar available from 2025 to 2035.', 'Calendario disponible de 2025 a 2035.', appLang));
        return;
      }
      state.dateIso = nextIso;
      hostCallbacks.onReplaceHistory?.();
      renderBreviary();
    });
    dateNav.append(prevBtn, picker, todayBtn, nextBtn);

    const langSwitch = el('div', 'missal-lang-switch');
    langSwitch.setAttribute('role', 'group');
    langSwitch.setAttribute('aria-label', L('Langue du Bréviaire', 'Breviary language', 'Idioma del Breviario', appLang));
    [
      { k: 'fr', label: L('Français', 'English', 'Español', appLang) },
      { k: 'bi', label: L('Bilingue', 'Bilingual', 'Bilingüe', appLang) },
      { k: 'la', label: L('Latin', 'Latin', 'Latín', appLang) }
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
    hourBar.setAttribute('aria-label', L('Choisir l’Heure canoniale', 'Choose Canonical Hour', 'Elegir la Hora canónica', appLang));
    const nowHourKey = getCurrentCanonicalHourInfo().key;
    let activeHourBtn = null;
    for (const h of activeHours) {
      const isAct = state.hour === h.key;
      const hb = el('button', `pill-btn${isAct ? ' active' : ''}`, h.key === nowHourKey ? `${h.label} •` : h.label);
      hb.type = 'button';
      hb.dataset.breviaryHour = h.key;
      hb.setAttribute('aria-pressed', String(isAct));
      if (h.key === 'none') hb.title = L('None (office de 15 h)', 'None (3:00 PM hour)', 'Nona (oficio de las 15 h)', appLang);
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
    headSheet.appendChild(el('span', 'module-kicker', `${formatLocalizedDate(state.dateIso, appLang)} · Breviarium Romanum 1962`));
    const displayFeastTitle = isDec24FirstVespers
      ? (ord.firstVespersChristmas?.titleFr || L('Premières Vêpres de la Nativité du Seigneur', 'First Vespers of the Nativity of Our Lord', 'Primeras Vísperas de la Natividad del Señor', appLang))
      : appLang === 'fr'
        ? formatLiturgicalLabel(calEntry?.t || proper?.titleFr || 'Office férial')
        : (isWeekdayReusingSundayProper
            ? localizeMissalTitle(calEntry?.t || '', '1962', appLang)
            : (locProper?.title || localizeMissalTitle(calEntry?.t || baseProper?.titleFr || '', '1962', appLang)))
          || L('Office férial', 'Ferial Office', 'Oficio ferial', appLang);
    const displayFeastLa = isDec24FirstVespers
      ? ord.firstVespersChristmas?.titleLa || 'In I Vesperis Nativitatis Domini'
      : (calEntry?.tl || proper?.titleLa || '');
    headSheet.appendChild(
      el(
        'h1',
        'prayer-cover-title',
        isDec24FirstVespers ? displayFeastTitle : `${hourObj.label} — ${displayFeastTitle}`
      )
    );
    if (displayFeastLa) {
      headSheet.appendChild(el('p', 'missal-latin-title', displayFeastLa));
    }
    if (Array.isArray(calEntry?.cm) && calEntry.cm.length > 0 && !isDec24FirstVespers) {
      const commLabels = calEntry.cm.map((c) => localizeMissalTitle(c, '1962', appLang));
      headSheet.appendChild(
        el('p', 'missal-comm-line', `${L('Commémoration', 'Commemoration', 'Conmemoración', appLang)} : ${commLabels.join(' · ')}`)
      );
    }

    // Outils rapides Bréviaire : Confort Papier optionnel + ponts Messe / Chants / Carnet
    const brevTools = el('div', 'missal-reader-tools');
    brevTools.appendChild(createPaperComfortBar({ isOptionalReader: true, lang: appLang }));
    const bridgesRow = el('div', 'missal-jump-strip');
    const massLink = el('button', 'missal-jump-chip', L('Messe de ce jour ›', 'Mass of this day ›', 'Misa de este día ›', appLang));
    massLink.type = 'button';
    massLink.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('mpq:open-missal-date', { detail: { dateIso: state.dateIso } }));
    });
    const chantsLink = el('button', 'missal-jump-chip', L('Chants du jour ›', 'Chants of the day ›', 'Cantos del día ›', appLang));
    chantsLink.type = 'button';
    chantsLink.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('mpq:open-chants-date', { detail: { dateIso: state.dateIso } }));
    });
    const saveBrevBtn = el('button', 'missal-jump-chip', L('+ Carnet', '+ Notebook', '+ Cuaderno', appLang));
    saveBrevBtn.type = 'button';
    saveBrevBtn.addEventListener('click', async () => {
      if (saveBrevBtn.disabled) return;
      saveBrevBtn.disabled = true;
      try {
        const plain = Array.from(bodySheet.querySelectorAll('.missal-section')).map((sec) => {
          const h = sec.querySelector('.missal-section-title')?.textContent?.trim() || '';
          const txt = Array.from(sec.querySelectorAll('p')).map((p) => p.textContent.trim()).filter(Boolean).join('\n');
          return h ? `# ${h}\n${txt}` : txt;
        }).filter(Boolean).join('\n\n');
        await hostCallbacks.onSaveToCarnet?.({
          title: `${hourObj.label} — ${displayFeastTitle} (${state.dateIso})`,
          content: `${plain}\n\n— Breviarium Romanum (1962)`,
          folder: L('Bréviaire', 'Breviary', 'Breviario', appLang)
        });
      } finally {
        saveBrevBtn.disabled = false;
      }
    });
    bridgesRow.append(massLink);
    if (isModuleEnabled('chants')) {
      bridgesRow.append(chantsLink);
    }
    bridgesRow.append(saveBrevBtn);
    brevTools.appendChild(bridgesRow);
    headSheet.appendChild(brevTools);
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

    const lblOpening = L('Ouverture', 'Opening', 'Apertura', appLang);
    const lblHymn = L('Hymne', 'Hymn', 'Himno', appLang);
    const lblCapitulum = L('Capitule', 'Little Chapter', 'Capítulo', appLang);
    const lblOratio = L('Oraison', 'Collect', 'Oración', appLang);
    const lblConclusion = L('Conclusion', 'Conclusion', 'Conclusión', appLang);
    const lblPsalm = L('Psaume', 'Psalm', 'Salmo', appLang);
    const lblMarian = L('Antienne finale à la Sainte Vierge', 'Final Antiphon of the Blessed Virgin', 'Antífona final a la Santísima Virgen', appLang);
    const lblShortResp = L('Répons bref', 'Short Responsory', 'Responsorio breve', appLang);

    const isAdventSeason = marianKey === 'advent';
    const isPenitentialNoAlleluia = marianKey === 'advent' || marianKey === 'lent';
    const adventHymns = isAdventSeason ? ord.seasonalHymns?.advent : null;

    if (state.hour === 'matines') {
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.domineLabia, 'domineLabia', tocEntries);
      appendLiturgicalBlock(bodySheet, L('Invocation', 'Invocation', 'Invocación', appLang), ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.invitatory, L('Invitatoire — Psaume 94', 'Invitatory — Psalm 94', 'Invitatorio — Salmo 94', appLang), proper?.invitatory?.fr, proper?.invitatory?.la, tocEntries, i18nPs, { isInvitatory: true });
      appendLiturgicalBlock(bodySheet, lblHymn, pickPair(proper?.hymnMatines, adventHymns?.matines || daySched.matines.hymn), '', tocEntries);
      for (const item of daySched.matines.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `${lblPsalm} ${item.ps}`, item.antFr, item.antLa, tocEntries, i18nPs, { stripAlleluia: isPenitentialNoAlleluia });
      }
      for (const lec of proper?.lessons || []) {
        appendLiturgicalBlock(bodySheet, `${L('Leçon', 'Lesson', 'Lección', appLang)} ${lec.num}`, { fr: lec.fr, la: lec.la }, '', tocEntries, { isLesson: true });
      }
      if (shouldSayTeDeum1962(calEntry, marianKey, dow)) {
        appendLiturgicalBlock(bodySheet, L('Hymne ambrosienne (Te Deum)', 'Ambrosian Hymn (Te Deum)', 'Himno ambrosiano (Te Deum)', appLang), ord.prayers.teDeum, '', tocEntries);
      }
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
    } else if (state.hour === 'laudes') {
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      // Rubriques 1962 : aux dimanches pénitentiels (Avent, Septuagésime, Carême), Laudes II utilise Ps 50 & Ps 117 à la place de Ps 92 & Ps 99, sans Alléluia
      const useLaudesII = dow === 0 && isPenitentialNoAlleluia;
      const laudesPsalms = useLaudesII
        ? [
            { ps: '50', antFr: L('Aie pitié de moi, ô Dieu, * selon ta grande miséricorde.', 'Have mercy on me, O God, * according to Thy great mercy.', 'Misericordia, Dios mío, * por tu gran bondad.', appLang), antLa: 'Miserére mei, Deus, * secúndum magnam misericórdiam tuam.' },
            { ps: '117', antFr: L('Confiez-vous au Seigneur, * car il est bon.', 'Give praise to the Lord, * for He is good.', 'Dad gracias al Señor, * porque es bueno.', appLang), antLa: 'Confitémini Dómino, * quóniam bonus.' },
            ...(daySched.laudes.psalms || []).slice(2)
          ]
        : (daySched.laudes.psalms || []);
      for (const item of laudesPsalms) {
        const pLabel = Number(item.ps) >= 200
          ? `${L('Cantique biblique', 'Biblical Canticle', 'Cántico bíblico', appLang)} (${item.ps})`
          : `${lblPsalm} ${item.ps}`;
        appendPsalmBlock(bodySheet, ps, item, pLabel, item.antFr, item.antLa, tocEntries, i18nPs, { stripAlleluia: isPenitentialNoAlleluia });
      }
      appendLiturgicalBlock(bodySheet, lblCapitulum, pickPair(proper?.capitulumLaudes, daySched.laudes.capitulum), '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblHymn, pickPair(proper?.hymnLaudes, adventHymns?.laudes || daySched.laudes.hymn), '', tocEntries);
      const benAnt = pickPair(proper?.antBenedictus, daySched.laudes.benedictusAnt);
      appendPsalmBlock(bodySheet, ps, ord.canticles.benedictus, L('Cantique de Zacharie (Benedictus)', 'Canticle of Zachary (Benedictus)', 'Cántico de Zacarías (Benedictus)', appLang), benAnt.fr, benAnt.la, tocEntries, i18nPs, { stripAlleluia: marianKey === 'lent' });
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblConclusion, ord.prayers.benedicamus, '', tocEntries);
    } else if (state.hour === 'vepres') {
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.vepres.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `${lblPsalm} ${item.ps}`, item.antFr, item.antLa, tocEntries, i18nPs, { stripAlleluia: isPenitentialNoAlleluia });
      }
      appendLiturgicalBlock(bodySheet, lblCapitulum, pickPair(proper?.capitulumVepres, daySched.vepres.capitulum), '', tocEntries);
      const vespHymn = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.hymnVepres, daySched.vepres.hymn)
        : pickPair(proper?.hymnVepres, adventHymns?.vepres || daySched.vepres.hymn);
      appendLiturgicalBlock(bodySheet, lblHymn, vespHymn, '', tocEntries);
      // Grandes antiennes « Ô » du 17 au 23 décembre & Premières Vêpres de Noël le 24 décembre
      const oAnt = ord.oAntiphons?.[monthDay] || null;
      const magAnt = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.antMagnificat, proper?.antMagnificat)
        : (oAnt ? oAnt : pickPair(proper?.antMagnificat, daySched.vepres.magnificatAnt));
      appendPsalmBlock(bodySheet, ps, ord.canticles.magnificat, L('Cantique de la Sainte Vierge (Magnificat)', 'Canticle of the Blessed Virgin (Magnificat)', 'Cántico de la Santísima Virgen (Magnificat)', appLang), magAnt.fr, magAnt.la, tocEntries, i18nPs, { stripAlleluia: marianKey === 'lent' });
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblConclusion, ord.prayers.benedicamus, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblMarian, marianAnt, '', tocEntries);
    } else if (state.hour === 'complies') {
      // Ouverture authentique des Complies romaines 1962 : Jube domne → Leçon brève → Adjutorium → Confiteor → Misereatur → Indulgentiam → Converte nos → Deus in adjutorium
      if (ord.prayers.jubeDomne) appendLiturgicalBlock(bodySheet, L('Bénédiction (Jube, domne)', 'Blessing (Jube, domne)', 'Bendición (Jube, domne)', appLang), ord.prayers.jubeDomne, '', tocEntries);
      if (ord.prayers.lectioBrevisCompline) appendLiturgicalBlock(bodySheet, L('Leçon brève (1 P 5, 8-9)', 'Short Lesson (1 Pet 5:8-9)', 'Lectura breve (1 Pe 5, 8-9)', appLang), ord.prayers.lectioBrevisCompline, '', tocEntries, { isLesson: true });
      if (ord.prayers.adjutorium) appendLiturgicalBlock(bodySheet, 'Adjutorium & Pater', ord.prayers.adjutorium, '', tocEntries);
      appendLiturgicalBlock(bodySheet, 'Confiteor', ord.prayers.confiteor, '', tocEntries);
      if (ord.prayers.misereatur) appendLiturgicalBlock(bodySheet, 'Misereatur', ord.prayers.misereatur, '', tocEntries);
      if (ord.prayers.indulgentiam) appendLiturgicalBlock(bodySheet, 'Indulgentiam', ord.prayers.indulgentiam, '', tocEntries);
      if (ord.prayers.converteNos) appendLiturgicalBlock(bodySheet, 'Converte nos', ord.prayers.converteNos, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      const compInfo = ord.minor.complies;
      const dayPs = compInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['4', '90', '133'] };
      const compPsalms = dayPs.psalms || ['4', '90', '133'];
      compPsalms.forEach((pEntry, idx) => {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        // Une seule antienne pour les 3 psaumes : dite avant le 1er et reprise après le 3e !
        appendPsalmBlock(bodySheet, ps, pEntry, `${lblPsalm} ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries, i18nPs, {
          showStartAnt: idx === 0,
          showEndAnt: idx === compPsalms.length - 1,
          stripAlleluia: isPenitentialNoAlleluia
        });
      });
      appendLiturgicalBlock(bodySheet, L('Hymne (Te lucis ante terminum)', 'Hymn (Te lucis ante terminum)', 'Himno (Te lucis ante terminum)', appLang), compInfo?.hymn, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblCapitulum, compInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblShortResp, compInfo?.responsory, '', tocEntries);
      const salvaNos = getComplineNuncDimittisAntiphon(marianKey, appLang);
      appendPsalmBlock(bodySheet, ps, ord.canticles.nuncDimittis, L('Cantique de Syméon (Nunc dimittis)', 'Canticle of Simeon (Nunc dimittis)', 'Cántico de Simeón (Nunc dimittis)', appLang), salvaNos.fr, salvaNos.la, tocEntries, i18nPs);
      appendLiturgicalBlock(bodySheet, L('Oraison (Visita, quæsumus)', 'Collect (Visita, quæsumus)', 'Oración (Visita, quæsumus)', appLang), ord.prayers.complineOratio, 'complineOratio', tocEntries);
      if (ord.prayers.complineBlessing) appendLiturgicalBlock(bodySheet, L('Bénédiction finale', 'Final Blessing', 'Bendición final', appLang), ord.prayers.complineBlessing, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblMarian, marianAnt, '', tocEntries);
    } else {
      // Petites Heures : Prime, Tierce, Sexte, None — une seule antienne avant le 1er psaume et après le dernier !
      const minInfo = ord.minor[state.hour] || ord.minor.sexte;
      const dayPs = minInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['118'] };
      const minPsalms = dayPs.psalms || [];
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendLiturgicalBlock(bodySheet, lblHymn, minInfo?.hymn, '', tocEntries);
      minPsalms.forEach((pEntry, idx) => {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        appendPsalmBlock(bodySheet, ps, pEntry, `${lblPsalm} ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries, i18nPs, {
          showStartAnt: idx === 0,
          showEndAnt: idx === minPsalms.length - 1,
          stripAlleluia: isPenitentialNoAlleluia
        });
      });
      appendLiturgicalBlock(bodySheet, lblCapitulum, minInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblShortResp, minInfo?.responsory, '', tocEntries);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblConclusion, ord.prayers.benedicamus, '', tocEntries);
    }

    if (tocEntries.length >= 3) {
      const tocWrap = el('div', 'collapsible-toc-wrap');
      const tocBtn = el(
        'button',
        'collapsible-trigger-btn',
        L(`Sommaire de l’Office (${tocEntries.length})`, `Office Contents (${tocEntries.length})`, `Índice del Oficio (${tocEntries.length})`, appLang)
      );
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
        L(
          'Breviarium Romanum (1962 · Rubriques 1960) — Psautier férial de la semaine avec hymnes, cantiques, leçons et oraisons propres du jour (hors répons de Matines et psalmodies propres des fêtes/Communs). Textes issus de Divinum Officium (MIT), disponibles hors connexion.',
          'Breviarium Romanum (1962 · 1960 Rubrics) — Weekly ferial Psalter with daily hymns, canticles, lessons and proper collects (excluding Matins responsories and feast/Common-specific psalmodies). Texts from Divinum Officium (MIT), available offline.',
          'Breviarium Romanum (1962 · Rúbricas de 1960) — Salterio ferial semanal con himnos, cánticos, lecciones y oraciones propias del día (sin responsorios de Maitines ni salmodias propias de fiestas/Comunes). Textos de Divinum Officium (MIT), sin conexión.',
          appLang
        )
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
    box.appendChild(el('h1', 'prayer-cover-title', L('Bréviaire romain 1962', '1962 Roman Breviary', 'Breviario Romano de 1962', appLang)));
    box.appendChild(el('p', 'empty-sub', err?.message || L('Office indisponible hors connexion.', 'Office unavailable offline.', 'Oficio no disponible sin conexión.', appLang)));
    const retry = el('button', 'btn-outline-ios', L('Réessayer', 'Retry', 'Reintentar', appLang));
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
  window.addEventListener('mpq:lang-changed', () => {
    if (!$('view-breviary')?.classList.contains('hidden')) {
      renderBreviary();
    }
  });
  window.addEventListener('mpq:rite-changed', () => {
    if (getLiturgicalRite() === 'ordinary') {
      force1962View = false;
    }
    if (!$('view-breviary')?.classList.contains('hidden')) {
      renderBreviary();
    }
  });
}

let pendingRestoreScrollY = null;

export function getBreviaryHistoryState() {
  return { dateIso: state.dateIso, hour: state.hour, force1962: force1962View };
}

export async function openBreviary(opts = {}) {
  hostCallbacks = { ...hostCallbacks, ...opts };
  bindOnce();
  if (opts.force1962 !== undefined) {
    force1962View = Boolean(opts.force1962);
  } else if (opts.historySubState && typeof opts.historySubState.force1962 === 'boolean') {
    force1962View = opts.historySubState.force1962;
  } else if (getLiturgicalRite() === 'ordinary' && !opts.historySubState) {
    force1962View = false;
  }
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  if (opts.historySubState) {
    state.dateIso = opts.historySubState.dateIso || state.dateIso || toIso(new Date());
    state.hour = opts.historySubState.hour || state.hour || getCurrentCanonicalHourInfo().key;
  } else {
    state.dateIso = opts.initialDateIso || toIso(new Date());
    state.hour = HOURS_1962_KEYS.includes(opts.initialHour) ? opts.initialHour : getCurrentCanonicalHourInfo().key;
  }
  await renderBreviary();
}
