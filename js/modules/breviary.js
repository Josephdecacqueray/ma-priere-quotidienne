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
import { getLiturgicalRite, getEasterDate } from '../liturgy.js';
import {
  getMissalYearCalendar,
  getOrdinaryYearCalendar,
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
let hostCallbacks = { onExit: () => {}, showToast: () => {} };

let state = {
  dateIso: '',
  hour: 'laudes',
  lang: 'fr' // 'fr' (vernacular) | 'bi' | 'la'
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
    if (trimmed.startsWith('@:') || trimmed === '~') continue;
    const norm = trimmed.replace(/\/:\s*(.+?)\s*:\//g, '[$1]');
    if (norm) cleanedLines.push(norm);
  }
  const joined = cleanedLines.join('\n').trim();
  if (!joined) return '';
  if (isAntiphon && /^\[[^\]]+\]$/.test(joined)) return '';
  if (/^(Let us pray\.?|Oremos\.?)$/i.test(joined)) return '';
  return joined;
}

function overlayPair(basePair, locStr, appLang, opts = {}) {
  if (appLang === 'fr') return basePair;
  const cleaned = cleanDivinumText(locStr, opts);
  if (cleaned) return { fr: cleaned, la: basePair?.la || '' };
  if (basePair?.la) return { fr: basePair.la, la: basePair.la };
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
      p && typeof p === 'object' ? { ...p, antFr: p.antLa || '' } : p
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
      byDay[dow] = { ...dObj, antFr: dObj.antLa || '' };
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
  const start = Math.max(0, Number(range[0]) || 0);
  const end = Math.min(lines.length - 1, Number(range[1]) ?? lines.length - 1);
  if (end < start) return lines.join('\n');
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

function appendPsalmBlock(sheet, psalter, psEntry, labelPrefix, antFr, antLa, tocEntries = null, i18nPs = null) {
  const appLang = getLanguage();
  const isObj = psEntry && typeof psEntry === 'object';
  const psId = isObj ? String(psEntry.ps || '') : String(psEntry || '');
  const ps = psalter[psId];
  if (!ps) return;
  const rawVern = (appLang !== 'fr' && typeof i18nPs?.[psId] === 'string' && i18nPs[psId].trim())
    ? i18nPs[psId]
    : (appLang !== 'fr' ? (ps.la || ps.fr) : ps.fr);
  const vernRange = isObj ? (appLang !== 'fr' ? (psEntry.laRange || psEntry.frRange) : psEntry.frRange) : null;
  let psFr = vernRange ? slicePsalmText(rawVern, vernRange) : rawVern;
  const psLa = isObj && psEntry.laRange ? slicePsalmText(ps.la, psEntry.laRange) : ps.la;
  const antPair = {
    fr: antFr ? `Ant. ${antFr}` : '',
    la: antLa ? `Ant. ${antLa}` : ''
  };
  if (appLang !== 'fr' && psFr && psFr.includes('$ant')) {
    psFr = psFr
      .split('\n')
      .map((ln) => (ln.trim() === '$ant' ? antPair.fr : ln))
      .filter(Boolean)
      .join('\n');
  }
  const gloriaVern = L(
    'Gloire au Père, et au Fils, et au Saint-Esprit…',
    'Glory be to the Father, and to the Son, and to the Holy Ghost…',
    'Gloria al Padre, y al Hijo, y al Espíritu Santo…',
    appLang
  );
  const bodyFr = [antPair.fr, psFr, gloriaVern, antPair.fr].filter(Boolean).join('\n');
  const bodyLa = [antPair.la, psLa, 'Glória Patri, et Fílio, et Spirítui Sancto…', antPair.la].filter(Boolean).join('\n');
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
  const n = parseInt(String(psId || ''), 10);
  if (!Number.isFinite(n) || n < 9 || n > 147) return '';
  const tag = L('Hébr.', 'Heb.', 'Heb.', appLang);
  if (n === 9) return ` (${tag} 9–10)`;
  if (n >= 10 && n <= 112) return ` (${tag} ${n + 1})`;
  if (n === 113) return ` (${tag} 114–115)`;
  if (n === 114 || n === 115) return ` (${tag} 116)`;
  if (n >= 116 && n <= 145) return ` (${tag} ${n + 1})`;
  if (n === 146 || n === 147) return ` (${tag} 147)`;
  return '';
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
          'Par fidélité liturgique, l’application ne vous sert pas le psautier 1962 sous l’étiquette 1970. Vous pouvez toutefois prier librement le Bréviaire romain 1962 complet (bilingue français / latin, 8 Heures canoniales, rubriques 1960) ci-dessous.',
          'Out of liturgical fidelity, the app does not present the 1962 Psalter under a 1970 label. However, you may freely pray the complete 1962 Roman Breviary (bilingual English / Latin, all 8 Canonical Hours, 1960 rubrics) below.',
          'Por fidelidad litúrgica, la aplicación no presenta el salterio de 1962 bajo la etiqueta de 1970. Sin embargo, puedes rezar libremente el Breviario Romano de 1962 completo (bilingüe español / latín, las 8 Horas canónicas, rúbricas de 1960) a continuación.',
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
    const cal1962 = await getMissalYearCalendar(year, appLang);
    if (seq !== renderSeq) return;
    const calEntry = cal1962?.[state.dateIso] || null;
    const rawSlug = calEntry?.m?.[0]?.p || '';
    const properBaseSlug = rawSlug ? String(rawSlug).replace(/-[0-9a-f]{6}$/, '') : '';
    const baseProper = await loadProperBySlug(rawSlug);
    if (seq !== renderSeq) return;
    const locProper = appLang !== 'fr' && properBaseSlug ? (i18nPropers?.[properBaseSlug] || null) : null;
    const proper = buildLocalizedProper(baseProper, locProper, appLang);
    const dow = parseIso(state.dateIso).getDay(); // 0=Dimanche .. 6=Samedi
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
    prevBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, -1); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    const picker = el('input', 'missal-date-input');
    picker.type = 'date';
    picker.min = '2025-01-01';
    picker.max = '2035-12-31';
    picker.value = state.dateIso;
    picker.setAttribute('aria-label', L('Choisir la date du Bréviaire', 'Choose Breviary date', 'Elegir la fecha del Breviario', appLang));
    picker.addEventListener('change', () => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(picker.value)) {
        state.dateIso = picker.value;
        hostCallbacks.onReplaceHistory?.();
        renderBreviary();
      }
    });
    const todayBtn = el('button', `missal-today-btn${state.dateIso === toIso(new Date()) ? ' active' : ''}`, L('Auj.', 'Today', 'Hoy', appLang));
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = toIso(new Date()); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', L('Jour suivant', 'Next day', 'Día siguiente', appLang));
    nextBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, 1); hostCallbacks.onReplaceHistory?.(); renderBreviary(); });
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
        ? formatLiturgicalLabel(proper?.titleFr || calEntry?.t || 'Office férial')
        : (locProper?.title || localizeMissalTitle(calEntry?.t || baseProper?.titleFr || '', '1962', appLang) || L('Office férial', 'Ferial Office', 'Oficio ferial', appLang));
    const displayFeastLa = isDec24FirstVespers
      ? ord.firstVespersChristmas?.titleLa || 'In I Vesperis Nativitatis Domini'
      : (proper?.titleLa || calEntry?.tl || '');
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

    if (state.hour === 'matines') {
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.domineLabia, 'domineLabia', tocEntries);
      appendLiturgicalBlock(bodySheet, L('Invocation', 'Invocation', 'Invocación', appLang), ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendPsalmBlock(bodySheet, ps, ord.canticles.invitatory, L('Invitatoire — Psaume 94', 'Invitatory — Psalm 94', 'Invitatorio — Salmo 94', appLang), proper?.invitatory?.fr, proper?.invitatory?.la, tocEntries, i18nPs);
      appendLiturgicalBlock(bodySheet, lblHymn, pickPair(proper?.hymnMatines, daySched.matines.hymn), '', tocEntries);
      for (const item of daySched.matines.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `${lblPsalm} ${item.ps}`, item.antFr, item.antLa, tocEntries, i18nPs);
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
      for (const item of daySched.laudes.psalms || []) {
        const pLabel = Number(item.ps) >= 200
          ? `${L('Cantique biblique', 'Biblical Canticle', 'Cántico bíblico', appLang)} (${item.ps})`
          : `${lblPsalm} ${item.ps}`;
        appendPsalmBlock(bodySheet, ps, item, pLabel, item.antFr, item.antLa, tocEntries, i18nPs);
      }
      appendLiturgicalBlock(bodySheet, lblCapitulum, pickPair(proper?.capitulumLaudes, daySched.laudes.capitulum), '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblHymn, pickPair(proper?.hymnLaudes, daySched.laudes.hymn), '', tocEntries);
      const benAnt = pickPair(proper?.antBenedictus, daySched.laudes.benedictusAnt);
      appendPsalmBlock(bodySheet, ps, ord.canticles.benedictus, L('Cantique de Zacharie (Benedictus)', 'Canticle of Zachary (Benedictus)', 'Cántico de Zacarías (Benedictus)', appLang), benAnt.fr, benAnt.la, tocEntries, i18nPs);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblConclusion, ord.prayers.benedicamus, '', tocEntries);
    } else if (state.hour === 'vepres') {
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      for (const item of daySched.vepres.psalms || []) {
        appendPsalmBlock(bodySheet, ps, item, `${lblPsalm} ${item.ps}`, item.antFr, item.antLa, tocEntries, i18nPs);
      }
      appendLiturgicalBlock(bodySheet, lblCapitulum, pickPair(proper?.capitulumVepres, daySched.vepres.capitulum), '', tocEntries);
      const vespHymn = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.hymnVepres, daySched.vepres.hymn)
        : pickPair(proper?.hymnVepres, daySched.vepres.hymn);
      appendLiturgicalBlock(bodySheet, lblHymn, vespHymn, '', tocEntries);
      // Grandes antiennes « Ô » du 17 au 23 décembre & Premières Vêpres de Noël le 24 décembre
      const oAnt = ord.oAntiphons?.[monthDay] || null;
      const magAnt = isDec24FirstVespers
        ? pickPair(ord.firstVespersChristmas?.antMagnificat, proper?.antMagnificat)
        : (oAnt ? oAnt : pickPair(proper?.antMagnificat, daySched.vepres.magnificatAnt));
      appendPsalmBlock(bodySheet, ps, ord.canticles.magnificat, L('Cantique de la Sainte Vierge (Magnificat)', 'Canticle of the Blessed Virgin (Magnificat)', 'Cántico de la Santísima Virgen (Magnificat)', appLang), magAnt.fr, magAnt.la, tocEntries, i18nPs);
      if (oratioDay.fr || oratioDay.la) appendLiturgicalBlock(bodySheet, lblOratio, oratioDay, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblConclusion, ord.prayers.benedicamus, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblMarian, marianAnt, '', tocEntries);
    } else if (state.hour === 'complies') {
      appendLiturgicalBlock(bodySheet, 'Confiteor', ord.prayers.confiteor, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      const compInfo = ord.minor.complies;
      const dayPs = compInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['4', '90', '133'] };
      for (const pEntry of dayPs.psalms || ['4', '90', '133']) {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        appendPsalmBlock(bodySheet, ps, pEntry, `${lblPsalm} ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries, i18nPs);
      }
      appendLiturgicalBlock(bodySheet, L('Hymne (Te lucis ante terminum)', 'Hymn (Te lucis ante terminum)', 'Himno (Te lucis ante terminum)', appLang), compInfo?.hymn, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblCapitulum, compInfo?.capitulum, '', tocEntries);
      appendLiturgicalBlock(bodySheet, lblShortResp, compInfo?.responsory, '', tocEntries);
      const salvaNos = getComplineNuncDimittisAntiphon(marianKey, appLang);
      appendPsalmBlock(bodySheet, ps, ord.canticles.nuncDimittis, L('Cantique de Syméon (Nunc dimittis)', 'Canticle of Simeon (Nunc dimittis)', 'Cántico de Simeón (Nunc dimittis)', appLang), salvaNos.fr, salvaNos.la, tocEntries, i18nPs);
      appendLiturgicalBlock(bodySheet, L('Oraison (Visita, quæsumus)', 'Collect (Visita, quæsumus)', 'Oración (Visita, quæsumus)', appLang), ord.prayers.complineOratio, 'complineOratio', tocEntries);
      appendLiturgicalBlock(bodySheet, lblMarian, marianAnt, '', tocEntries);
    } else {
      // Petites Heures : Prime, Tierce, Sexte, None
      const minInfo = ord.minor[state.hour] || ord.minor.sexte;
      const dayPs = minInfo?.byDay?.[String(dow)] || { antFr: '', antLa: '', psalms: ['118'] };
      appendLiturgicalBlock(bodySheet, lblOpening, ord.prayers.deusInAdjutorium, 'deusInAdjutorium', tocEntries);
      appendLiturgicalBlock(bodySheet, lblHymn, minInfo?.hymn, '', tocEntries);
      for (const pEntry of dayPs.psalms || []) {
        const pid = typeof pEntry === 'object' ? pEntry.ps : pEntry;
        appendPsalmBlock(bodySheet, ps, pEntry, `${lblPsalm} ${pid}`, dayPs.antFr, dayPs.antLa, tocEntries, i18nPs);
      }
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
          'Breviarium Romanum (1962 · Rubriques 1960) — Textes bilingues issus de Divinum Officium (licence MIT), disponibles hors connexion.',
          'Breviarium Romanum (1962 · 1960 Rubrics) — Bilingual texts from Divinum Officium (MIT license), available offline.',
          'Breviarium Romanum (1962 · Rúbricas de 1960) — Textos bilingües de Divinum Officium (licencia MIT), disponibles sin conexión.',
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
