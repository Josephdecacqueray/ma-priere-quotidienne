/* =========================================================
   LECTURES DU JOUR — MISSEL 1962 & FORME ORDINAIRE (TEMPS ORDINAIRE)
   - Forme extraordinaire : Missel romain 1962 (Introït à Postcommunion)
   - Forme ordinaire : Calendrier romain général (Paul VI) + Lectionnaire
     résolu 100 % hors connexion sur la Sainte Bible (Crampon 1923 & Vulgate)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { getLiturgicalRite } from './liturgy.js';
import { createCollapsibleToc } from './collapsible-ui.js';
import { getActiveServiceWorkerRegistration } from './push.js';

const LANG_MODE_KEY = 'mpq_missal_lang_mode';
const CALENDAR_CACHE = new Map();
const ORD_CALENDAR_CACHE = new Map();
const PROPER_CACHE = new Map();
const BIBLE_BOOK_CACHE = new Map();

const BIBLE_ABBR_MAP = {
  gn: 'GEN', gen: 'GEN', genese: 'GEN', ex: 'EXO', exode: 'EXO', lv: 'LEV', nb: 'NUM', dt: 'DEU',
  jos: 'JOS', jg: 'JDG', rt: 'RUT',
  '1s': '1SA', '1sa': '1SA', '2s': '2SA', '2sa': '2SA',
  '1r': '1KI', '1ro': '1KI', '2r': '2KI', '2ro': '2KI',
  '1ch': '1CH', '2ch': '2CH', esd: 'EZR', ne: 'NEH',
  tb: 'TOB', tobie: 'TOB', jdt: 'JDT', est: 'EST', '1m': '1MA', '2m': '2MA',
  jb: 'JOB', ps: 'PSA', psaume: 'PSA', psaumes: 'PSA', pr: 'PRO', qo: 'ECC', eccl: 'ECC',
  ct: 'SNG', cant: 'SNG', sg: 'WIS', si: 'SIR', sir: 'SIR',
  is: 'ISA', isaie: 'ISA', esaie: 'ISA', jr: 'JER', lm: 'LAM', ba: 'BAR', ez: 'EZK', dn: 'DAN',
  os: 'HOS', jl: 'JOL', am: 'AMO', ab: 'OBA', jon: 'JON', mi: 'MIC',
  na: 'NAM', ha: 'HAB', so: 'ZEP', ag: 'HAG', za: 'ZEC', ml: 'MAL',
  mt: 'MAT', matthieu: 'MAT', mc: 'MRK', marc: 'MRK', lc: 'LUK', luc: 'LUK',
  jn: 'JHN', jean: 'JHN', ac: 'ACT', actes: 'ACT', rm: 'ROM', romains: 'ROM',
  '1co': '1CO', '2co': '2CO', ga: 'GAL', ep: 'EPH', ph: 'PHP', col: 'COL',
  '1th': '1TH', '2th': '2TH', '1tm': '1TI', '2tm': '2TI',
  tt: 'TIT', phm: 'PHM', he: 'HEB', hebreux: 'HEB', jc: 'JAS',
  '1p': '1PE', '2p': '2PE', '1jn': '1JN', '2jn': '2JN', '3jn': '3JN',
  jude: 'JUD', jd: 'JUD', ap: 'REV', apoc: 'REV', apocalypse: 'REV'
};

const ORD_SEASON_LABELS = {
  avent: 'Temps de l’Avent',
  noel: 'Temps de Noël',
  careme: 'Temps du Carême',
  triduum: 'Triduum pascal',
  pascal: 'Temps pascal',
  ordinaire: 'Temps ordinaire'
};

const SINGLE_CHAPTER_BOOKS = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);

const ORD_READING_LABELS = {
  lecture_1: 'Première lecture',
  lecture_2: 'Deuxième lecture',
  lecture_3: 'Troisième lecture',
  lecture_4: 'Quatrième lecture',
  lecture_5: 'Cinquième lecture',
  lecture_6: 'Sixième lecture',
  lecture_7: 'Septième lecture',
  psaume: 'Psaume responsorial',
  cantique: 'Cantique biblique',
  epitre: 'Épître',
  sequence: 'Séquence',
  evangile: 'Évangile du jour'
};

const ORD_SEASON_PRAYERS = {
  avent: {
    collectFr: 'Seigneur notre Dieu, éveillez en nos cœurs le désir d’aller à la rencontre de votre Fils qui vient, afin que, purifiés par sa grâce, nous méritions d’être reçus dans votre Royaume. Par Jésus-Christ notre Seigneur. Amen.',
    collectLa: 'Excita, quaesumus, Domine, corda nostra ad praeparandas Unigeniti tui vias, ut per eius adventum purificatis tibi mentibus servire mereamur. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Nourris de votre Parole et de vos saints mystères, nous vous en prions, Seigneur : faites que nous marchions avec vigilance dans la lumière de votre Fils qui vient. Par Jésus-Christ notre Seigneur. Amen.',
    postCommLa: 'Satiati, Domine, muneribus sacris, quaesumus, ut, vigilantes in lumine Filii tui venientis, in tua gratia semper permaneamus. Per Christum Dominum nostrum. Amen.'
  },
  noel: {
    collectFr: 'Dieu éternel et tout-puissant, vous qui avez illuminé la nuit du monde par la naissance de votre Fils unique, accordez-nous de garder en nos cœurs la lumière de sa grâce. Par Jésus-Christ notre Seigneur. Amen.',
    collectLa: 'Deus, qui hanc sacratissimam lucem veri luminis illustratione fecisti clarescere, da, quaesumus, ut cuius lucis mysteria in terra cognovimus, eius quoque gaudiis in caelo perfruamur. Per Christum Dominum nostrum. Amen.',
    postCommFr: 'Accordez-nous, Seigneur notre Dieu, de correspondre par toute notre vie au mystère de l’Incarnation de votre Fils bien-aimé, qui vit et règne pour les siècles des siècles. Amen.',
    postCommLa: 'Praesta, quaesumus, omnipotens Deus, ut, quod in Incarnationis Filii tui mysterio celebramus, digna semper conversatione sectemur. Per Christum Dominum nostrum. Amen.'
  },
  careme: {
    collectFr: 'Seigneur, regardez avec bonté votre peuple qui cherche à revenir à vous de tout son cœur : accordez-nous l’esprit de pénitence, la force dans la prière et la persévérance dans la charité. Par Jésus-Christ notre Seigneur. Amen.',
    collectLa: 'Respice, Domine, familiam tuam, et praesta, ut apud te mens nostra tuo desiderio fulgeat, quae se carnis maceratione castigat. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Que votre grâce, Seigneur, nous soutienne en ce temps de conversion et nous conduise avec un cœur pur jusqu’aux fêtes pascales. Par Jésus-Christ notre Seigneur. Amen.',
    postCommLa: 'Tua nos, Domine, gratia et in hoc paenitentiae tempore sustentet, et ad paschalia festa purificatis cordibus perducat. Per Christum Dominum nostrum. Amen.'
  },
  pascal: {
    collectFr: 'Dieu qui nous renouvelez par la Résurrection de votre Fils, gardez en nous la joie de Pâques et faites que nos œuvres témoignent chaque jour de sa vie nouvelle. Par Jésus-Christ notre Seigneur. Amen.',
    collectLa: 'Deus, qui nos resurrectionis Dominicae annua sollemnitate laetificas, concede propitius, ut per temporalia festa, quae agimus, pervenire ad gaudia aeterna mereamur. Per Christum Dominum nostrum. Amen.',
    postCommFr: 'Seigneur ressuscité, demeurez avec nous et affermissez notre foi, afin que nous demeurions fidèles à votre grâce jusqu’à la vie éternelle. Amen.',
    postCommLa: 'Mane nobiscum, Domine resurrexisse creditus, et fidem nostram confirma, ut in tua gratia usque ad vitam aeternam permaneamus. Amen.'
  },
  triduum: {
    collectFr: 'Seigneur Jésus-Christ, vous qui par votre Passion et votre Résurrection avez racheté le monde, gravez en nos âmes la mémoire de votre amour et accordez-nous d’entrer dans votre mystère pascal. Vous qui vivez et régnez pour les siècles des siècles. Amen.',
    collectLa: 'Domine Jesu Christe, qui per Passionem et Resurrectionem tuam mundum redemisti, imprime in cordibus nostris memoriam caritatis tuae. Qui vivis et regnas in saecula saeculorum. Amen.',
    postCommFr: 'Nous vous rendons grâces, Seigneur, pour le salut accompli sur la Croix ; gardez-nous unis à votre sacrifice et à la gloire de votre Résurrection. Amen.',
    postCommLa: 'Gratias tibi agimus, Domine, pro salute in Cruce peracta ; conserva nos in tuo sacrificio et in gloria Resurrectionis tuae. Amen.'
  },
  ordinaire: {
    collectFr: 'Dieu éternel et tout-puissant, augmentez en nous la foi, l’espérance et la charité ; et pour que nous méritions d’obtenir ce que vous promettez, faites-nous aimer ce que vous commandez. Par Jésus-Christ notre Seigneur. Amen.',
    collectLa: 'Omnipotens sempiterne Deus, da nobis fidei, spei et caritatis augmentum, et, ut mereamur assequi quod promittis, fac nos amare quod praecipis. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Que votre Parole reçue aujourd’hui, Seigneur, porte en nous des fruits de sainteté et nous garde toujours fidèles à votre sainte volonté. Par Jésus-Christ notre Seigneur. Amen.',
    postCommLa: 'Verbum tuum, Domine, hodie susceptum, sanctitatis fructus in nobis afferat, et nos in tua sancta voluntate semper custodiat. Per Christum Dominum nostrum. Amen.'
  }
};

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
let missalRenderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  adjustFontSize: () => {},
  openTimer: () => {},
  showToast: () => {},
  onLangChange: () => {}
};

function formatLiturgicalTitle(s) {
  return String(s || '')
    .replace(/\bEvêque/g, 'Évêque')
    .replace(/\b([Ll])[’']Eglise\b/g, '$1’Église')
    .replace(/\b1ère\b/g, '1re')
    .replace(/\b(\d+)ème\b/g, '$1e')
    .replace(/Guadaloupé/g, 'Guadalupe');
}

function getOrdinaryDisplayTitle(entry) {
  const rawT = String(entry?.t || '').trim();
  const rawD = String(entry?.d || '').trim();
  const isGenericFeria = !rawT || /^de la f[eé]rie$/i.test(rawT);
  const chosen = isGenericFeria ? (rawD || 'Férie du jour') : rawT;
  const formatted = formatLiturgicalTitle(chosen);
  return formatted ? formatted.charAt(0).toUpperCase() + formatted.slice(1) : 'Messe du jour';
}

function buildHolySaturdaySections() {
  return [
    {
      id: 'samedi-saint-silence',
      label: 'Silence auprès du tombeau',
      fr: 'En ce Samedi Saint, l’Église demeure auprès du tombeau du Seigneur, méditant sa Passion et sa mort, sa descente aux enfers, et attendant dans la prière et le jeûne sa Résurrection.\nAucune messe n’est célébrée durant le jour ; l’autel demeure dépouillé jusqu’à la Veillée pascale, à la tombée de la nuit.',
      la: 'Hodie Ecclesia moratur apud sepulcrum Domini, meditans passionem et mortem eius, necnon descensum ad inferos, atque in oratione et ieiunio exspectat eius resurrectionem. Missa de die non celebratur usque ad Vigiliam Paschalem.'
    },
    {
      id: 'samedi-saint-oraison',
      label: 'Oraison du Samedi Saint',
      fr: 'Dieu éternel et tout-puissant, vous dont le Fils unique est descendu aux profondeurs de la terre et en est remonté glorieux, accordez à vos fidèles, ensevelis avec lui par le baptême, de parvenir par sa résurrection à la vie éternelle. Par Jésus-Christ notre Seigneur. Amen.',
      la: 'Omnipotens sempiterne Deus, cuius Unigenitus ad ima terrae descendit, unde gloriosus ascendit, concede fidelibus tuis, ut, ei per baptismum consepulti, ad vitam aeternam per eius resurrectionem perveniant. Per Christum Dominum nostrum. Amen.'
    }
  ];
}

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

async function loadOrdinaryYearCalendar(year) {
  const y = Number(year);
  if (ORD_CALENDAR_CACHE.has(y)) return ORD_CALENDAR_CACHE.get(y);
  const data = await fetchJson(`./data/ordinaire/cal/${y}.json`);
  ORD_CALENDAR_CACHE.set(y, data);
  return data;
}

async function loadBibleBook(bookId) {
  if (BIBLE_BOOK_CACHE.has(bookId)) return BIBLE_BOOK_CACHE.get(bookId);
  const data = await fetchJson(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
  BIBLE_BOOK_CACHE.set(bookId, data);
  return data;
}

function vulgateToHebrewPsalm(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 1;
  if (v <= 8 || v >= 148) return v;
  if (v === 9) return 9;
  if (v >= 10 && v <= 112) return v + 1;
  if (v === 113) return 114;
  if (v === 114 || v === 115) return 116;
  if (v >= 116 && v <= 145) return v + 1;
  return 147;
}

function parseVerseTokenList(specStr) {
  const ranges = [];
  const parts = String(specStr || '').split(/[.,]/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = part.match(/^(\d+)[a-z]*\s*[-–—]\s*(\d+)[a-z]*$/i);
    if (m) {
      ranges.push([Number(m[1]), Number(m[2])]);
    } else {
      const m1 = part.match(/^(\d+)[a-z]*$/i);
      if (m1) {
        const num = Number(m1[1]);
        ranges.push([num, num]);
      }
    }
  }
  return ranges;
}

async function resolveBibleReference(refStr, type) {
  const raw = String(refStr || '')
    .replace(/\u00a0|\u202f/g, ' ')
    .replace(/^\[CANTIQUE\]\s*/i, '')
    .replace(/^Cantique\s+/i, '')
    .replace(/^Stabat\s+Mater\.\s*/i, '')
    .replace(/^Ps(\d)/i, 'Ps $1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return null;

  let bookId = null;
  let rest = raw;

  // Psaume sans préfixe "Ps", ex: "26 (27), 1, 4abcd, 13-14"
  if (type === 'psaume' && /^\d+/.test(raw)) {
    bookId = 'PSA';
  } else {
    const bm = raw.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]+)\s+(.*)$/);
    if (bm) {
      const key = bm[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase();
      bookId = BIBLE_ABBR_MAP[key] || null;
      rest = bm[2].trim();
    }
  }
  if (!bookId) return null;

  const book = await loadBibleBook(bookId).catch(() => null);
  if (!book || !book.chapters) return null;

  const frOut = [];
  const laOut = [];
  const seenVerses = new Set();

  const pushVerse = (chNum, vObj) => {
    const k = `${chNum}:${vObj.v}`;
    if (seenVerses.has(k)) return;
    seenVerses.add(k);
    if (vObj.fr) frOut.push(vObj.fr);
    if (vObj.la) laOut.push(vObj.la);
  };

  const pushChapterRange = (chNum, vStart, vEnd) => {
    const chArr = book.chapters[String(chNum)];
    if (!Array.isArray(chArr)) return;
    for (const vObj of chArr) {
      const vn = Number(vObj.v);
      if (vn >= vStart && vn <= vEnd) pushVerse(chNum, vObj);
    }
  };

  const segments = rest.split(';').map((s) => s.trim()).filter(Boolean);
  let lastCh = 1;

  for (const seg of segments) {
    // Plage inter-chapitres : ex "1, 1 – 2, 2" ou "9, 36 – 10, 8" ou "3, 9-15.32 – 4, 4"
    const cross = seg.match(/^(\d+)\s*,\s*(.+?)\s*[–—]\s*(\d+)\s*,\s*(.+)$/);
    if (cross) {
      let c1 = Number(cross[1]);
      let c2 = Number(cross[3]);
      if (bookId === 'PSA') {
        c1 = vulgateToHebrewPsalm(c1);
        c2 = vulgateToHebrewPsalm(c2);
      }
      const r1 = parseVerseTokenList(cross[2]);
      const r2 = parseVerseTokenList(cross[4]);
      if (r1.length > 0) {
        for (let i = 0; i < r1.length - 1; i++) pushChapterRange(c1, r1[i][0], r1[i][1]);
        const lastStart = r1[r1.length - 1][0];
        pushChapterRange(c1, lastStart, 999);
      } else {
        pushChapterRange(c1, 1, 999);
      }
      for (let c = c1 + 1; c < c2; c++) pushChapterRange(c, 1, 999);
      if (r2.length > 0) {
        pushChapterRange(c2, 1, r2[0][1]);
        for (let i = 1; i < r2.length; i++) pushChapterRange(c2, r2[i][0], r2[i][1]);
      }
      lastCh = c2;
      continue;
    }

    // Psaume avec numérotation double : "26 (27), 1, 4abcd, 13-14"
    if (bookId === 'PSA') {
      const pm = seg.match(/^(?:Ps\s+)?(\d+)\s*(?:\((\d+)\))?\s*,?\s*(.*)$/i);
      if (pm) {
        const chNum = pm[2] ? Number(pm[2]) : vulgateToHebrewPsalm(Number(pm[1]));
        const vSpec = (pm[3] || '').trim();
        const ranges = parseVerseTokenList(vSpec);
        if (ranges.length > 0) {
          for (const [a, b] of ranges) pushChapterRange(chNum, a, b);
        } else {
          pushChapterRange(chNum, 1, 999);
        }
        lastCh = chNum;
        continue;
      }
    }

    // Livre à chapitre unique sans virgule de chapitre (ex: "Phm 7-20", "Jude 17, 20b-25")
    if (SINGLE_CHAPTER_BOOKS.has(bookId) && !/^\d+\s*,\s*\d+/.test(seg)) {
      const ranges = parseVerseTokenList(seg);
      for (const [a, b] of ranges) pushChapterRange(1, a, b);
      lastCh = 1;
      continue;
    }

    // Chapitre standard : "29, 17-24" ou "15, 3-4.15-16"
    const cm = seg.match(/^(\d+)\s*,\s*(.+)$/);
    if (cm) {
      const chNum = Number(cm[1]);
      const ranges = parseVerseTokenList(cm[2]);
      if (ranges.length > 0) {
        for (const [a, b] of ranges) pushChapterRange(chNum, a, b);
      } else {
        pushChapterRange(chNum, 1, 999);
      }
      lastCh = chNum;
    } else {
      const ranges = parseVerseTokenList(seg);
      for (const [a, b] of ranges) pushChapterRange(lastCh, a, b);
    }
  }

  return {
    bookName: book.name || bookId,
    ref: raw,
    fr: frOut.join(' '),
    la: laOut.join(' ')
  };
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

export async function getOrdinaryYearCalendar(year) {
  const y = Number(year);
  if (y < 2025 || y > 2035) return {};
  try {
    return await loadOrdinaryYearCalendar(y);
  } catch {
    return {};
  }
}

/**
 * Retourne un léger résumé de la fête / saint du jour (1962 ou Forme ordinaire)
 * pour la page d'accueil, sans bloquer le démarrage.
 */
export async function getTodayMissalSummary(dateObj = new Date(), rite = getLiturgicalRite()) {
  const iso = toIsoDate(dateObj);
  const year = dateObj.getFullYear();
  if (year < 2025 || year > 2035) return null;
  if (rite === 'ordinary') {
    try {
      const cal = await loadOrdinaryYearCalendar(year);
      const entry = cal[iso];
      if (!entry) return null;
      const saint = getOrdinaryDisplayTitle(entry);
      const dayLabel = formatLiturgicalTitle(entry.d || saint);
      return {
        iso,
        rite: 'ordinary',
        title: saint,
        saint,
        dayLabel,
        grade: entry.g || ORD_SEASON_LABELS[entry.s] || 'Temps ordinaire',
        season: entry.s || 'ordinaire',
        psalterWeek: entry.w || '',
        color: entry.c || 'g'
      };
    } catch {
      return null;
    }
  }
  try {
    const cal = await loadYearCalendar(year);
    const entry = cal[iso];
    if (!entry) return null;
    const cleanTitle = formatLiturgicalTitle(entry.t || '');
    return {
      iso,
      rite: '1962',
      title: cleanTitle,
      saint: cleanTitle,
      dayLabel: cleanTitle,
      grade: RANK_LABELS[entry.r] || 'Férie',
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

  const isOrdinary = getLiturgicalRite() === 'ordinary';
  let urls = [];
  if (isOrdinary) {
    const calUrl = `./data/ordinaire/cal/${year}.json`;
    const cal = await loadOrdinaryYearCalendar(year);
    const bookIds = new Set();
    for (const [dIso, entry] of Object.entries(cal || {})) {
      if (!dIso.startsWith(prefix)) continue;
      for (const m of entry?.m || []) {
        for (const pair of m?.l || []) {
          const [lt, ref] = pair || [];
          const raw = String(ref || '').trim();
          if (lt === 'psaume' && /^\d+/.test(raw)) {
            bookIds.add('PSA');
          } else {
            const bm = raw.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]+)\s+/);
            if (bm) {
              const bid = BIBLE_ABBR_MAP[bm[1].replace(/\s+/g, '').toLowerCase()];
              if (bid) bookIds.add(bid);
            }
          }
        }
      }
    }
    urls = [calUrl, ...Array.from(bookIds, (b) => `./data/bible/books/${encodeURIComponent(b)}.json`)];
  } else {
    const calUrl = `./data/missel-1962/cal/${year}.json`;
    const cal = await loadYearCalendar(year);
    const slugs = new Set();
    for (const [dIso, entry] of Object.entries(cal || {})) {
      if (!dIso.startsWith(prefix)) continue;
      for (const m of entry?.m || []) {
        if (m?.p) slugs.add(m.p);
      }
    }
    urls = [calUrl, ...Array.from(slugs, (s) => `./data/missel-1962/propers/${encodeURIComponent(s)}.json`)];
  }
  const total = urls.length;
  let done = 0;
  let downloaded = 0;
  let alreadyCached = 0;
  let failed = 0;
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
    const reg = await getActiveServiceWorkerRegistration(2000);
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
          else failed += 1;
        } catch {
          failed += 1;
        } finally {
          done += 1;
        }
      })
    );
    onProgress?.({ done, total, downloaded, alreadyCached, failed, scope });
  }

  return { total, downloaded, alreadyCached, failed, scope };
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

let prefetchTimer = null;

function prefetchUpcomingWeek(baseIso) {
  if (!navigator.onLine) return;
  if (prefetchTimer) {
    clearTimeout(prefetchTimer);
    prefetchTimer = null;
  }
  const riteAtCall = getLiturgicalRite();
  prefetchTimer = setTimeout(async () => {
    prefetchTimer = null;
    try {
      if (riteAtCall === 'ordinary') {
        const seenYears = new Set();
        for (let offset = 1; offset <= 7; offset += 1) {
          const nextIso = shiftIsoDate(baseIso, offset);
          const y = Number(nextIso.slice(0, 4));
          if (y < 2025 || y > 2035 || seenYears.has(y)) continue;
          seenYears.add(y);
          await loadOrdinaryYearCalendar(y).catch(() => {});
        }
        return;
      }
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

async function buildOrdinaryMassSections(entry, massObj) {
  const seasonKey = ORD_SEASON_PRAYERS[entry.s] ? entry.s : 'ordinaire';
  const prayers = ORD_SEASON_PRAYERS[seasonKey];
  const sections = [];

  sections.push({
    id: 'collecte',
    label: 'Prière d’ouverture',
    fr: prayers.collectFr,
    la: prayers.collectLa
  });

  const readings = Array.isArray(massObj?.l) ? massObj.l : [];
  for (let i = 0; i < readings.length; i++) {
    const [lt, ref] = readings[i];
    const resolved = await resolveBibleReference(ref, lt);
    const baseLbl = ORD_READING_LABELS[lt] || 'Lecture';
    const frText = resolved?.fr
      ? `[${resolved.bookName} — ${resolved.ref}]\n${resolved.fr}`
      : `[${ref}]\nRéférence biblique : ${ref} (ouvrez le livre correspondant dans la Sainte Bible).`;
    const laText = resolved?.la
      ? `[${resolved.ref}]\n${resolved.la}`
      : frText;
    sections.push({
      id: `${lt}-${i}`,
      label: baseLbl,
      fr: frText,
      la: laText
    });
  }

  sections.push({
    id: 'postcommunion',
    label: 'Prière après la communion',
    fr: prayers.postCommFr,
    la: prayers.postCommLa
  });

  return sections;
}

async function renderMissalScreen() {
  const container = $('missal-content');
  if (!container) return;
  const seq = ++missalRenderSeq;

  const rite = getLiturgicalRite();
  const isOrdinary = rite === 'ordinary';
  const viewEl = $('view-missal');
  if (viewEl) {
    viewEl.setAttribute(
      'aria-label',
      isOrdinary ? 'Lectures du jour — Forme ordinaire' : 'Lectures du jour — Missel romain 1962'
    );
  }

  const dateInput = $('missal-date-picker');
  if (dateInput) dateInput.value = currentDateIso;

  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch { /* ignoré */ }

  container.replaceChildren(
    (() => {
      const box = el('div', 'ios-card lp-loading-card');
      box.appendChild(el('p', 'empty-sub', isOrdinary ? 'Ouverture des lectures (Forme ordinaire)…' : 'Ouverture du Missel 1962…'));
      return box;
    })()
  );

  const year = Number(currentDateIso.slice(0, 4));
  if (year < 2025 || year > 2035) {
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('p', 'empty-title', 'Année hors période couverte'));
    box.appendChild(el('p', 'empty-sub', 'Le calendrier liturgique hors connexion couvre actuellement les années 2025 à 2035.'));
    container.replaceChildren(box);
    return;
  }

  try {
    let entry;
    let sections = [];
    let massesList = [];

    if (isOrdinary) {
      const cal = await loadOrdinaryYearCalendar(year);
      if (seq !== missalRenderSeq) return;
      entry = cal[currentDateIso];
      if (!entry) {
        throw new Error('Aucune lecture trouvée pour cette date.');
      }
      if (!entry.m || entry.m.length === 0) {
        massesList = [];
        sections = buildHolySaturdaySections();
      } else {
        if (currentMassIndex >= entry.m.length) currentMassIndex = 0;
        massesList = entry.m;
        sections = await buildOrdinaryMassSections(entry, entry.m[currentMassIndex]);
      }
    } else {
      const cal = await loadYearCalendar(year);
      if (seq !== missalRenderSeq) return;
      entry = cal[currentDateIso];
      if (!entry || !entry.m || entry.m.length === 0) {
        throw new Error('Aucun propre trouvé pour cette date.');
      }
      if (currentMassIndex >= entry.m.length) currentMassIndex = 0;
      massesList = entry.m;
      const activeMass = entry.m[currentMassIndex];
      const proper = await loadProper(activeMass.p);
      sections = proper.sections || [];
    }
    if (seq !== missalRenderSeq) return;

    const frag = document.createDocumentFragment();

    // En-tête liturgique de la fête / saint du jour
    const headCard = el('article', 'prayer-sheet missal-header-sheet');
    const metaRow = el('div', 'missal-meta-row');
    metaRow.appendChild(el('span', 'missal-date-pill', formatLongFrDate(currentDateIso)));

    const badges = el('div', 'missal-badges-row');
    const colInfo = COLOR_META[entry.c] || COLOR_META.g;
    const colPill = el('span', `missal-color-pill ${colInfo.css}`);
    colPill.appendChild(el('span', 'missal-color-dot'));
    colPill.appendChild(document.createTextNode(colInfo.label));
    badges.appendChild(colPill);
    badges.appendChild(
      el(
        'span',
        'missal-rank-pill',
        isOrdinary
          ? (entry.g || ORD_SEASON_LABELS[entry.s] || 'Temps ordinaire')
          : (RANK_LABELS[entry.r] || 'Férie')
      )
    );
    badges.appendChild(el('span', 'missal-rank-pill', isOrdinary ? 'Forme ordinaire' : '1962'));
    metaRow.appendChild(badges);
    headCard.appendChild(metaRow);

    const activeMassObj = massesList[currentMassIndex] || null;
    const displayMainTitle = isOrdinary
      ? getOrdinaryDisplayTitle(entry)
      : formatLiturgicalTitle(entry.t || entry.d || 'Messe du jour');
    headCard.appendChild(el('h1', 'prayer-cover-title missal-feast-title', displayMainTitle));
    if (isOrdinary) {
      const subD = formatLiturgicalTitle(entry.d || '');
      if (subD && subD.toLowerCase() !== displayMainTitle.toLowerCase()) {
        headCard.appendChild(el('p', 'missal-latin-title', subD));
      }
    } else {
      const latinSub = activeMassObj?.tl || entry.tl || '';
      if (latinSub && latinSub !== entry.t) {
        headCard.appendChild(el('p', 'missal-latin-title', latinSub));
      }
    }

    if (!isOrdinary && entry.cm && entry.cm.length > 0) {
      headCard.appendChild(
        el('p', 'missal-comm-line', `Commémoration : ${entry.cm.join(' · ')}`)
      );
    }

    // Sélecteur multi-messes
    if (massesList.length > 1) {
      const mTabs = el('div', 'segmented-control missal-masses-tabs');
      mTabs.setAttribute('role', 'group');
      mTabs.setAttribute('aria-label', 'Choisir la messe du jour');
      const christmas1962Labels = ['Minuit', 'Aurore', 'Jour'];
      const christmas1970Labels = ['Nuit', 'Aurore', 'Jour', 'Veille'];
      const isChristmas1962 = !isOrdinary && currentDateIso.endsWith('-12-25') && massesList.length === 3;
      const isChristmas1970 = isOrdinary && currentDateIso.endsWith('-12-25') && massesList.length === 4;
      massesList.forEach((mObj, idx) => {
        const label = mObj.n || mObj.t || `Messe ${idx + 1}`;
        const shortLabel = isChristmas1962
          ? christmas1962Labels[idx]
          : isChristmas1970
            ? christmas1970Labels[idx]
            : (label.length > 22 ? `${label.slice(0, 20)}…` : label);
        const b = el('button', `segment-btn${idx === currentMassIndex ? ' active' : ''}`, shortLabel);
        b.type = 'button';
        b.title = label;
        b.setAttribute('aria-pressed', String(idx === currentMassIndex));
        b.addEventListener('click', () => {
          currentMassIndex = idx;
          hostCallbacks.onReplaceHistory?.();
          renderMissalScreen();
        });
        mTabs.appendChild(b);
      });
      headCard.appendChild(mTabs);
    }

    // Sommaire rétractable fermé par défaut (3.3)
    if (sections.length > 0) {
      const toc = createCollapsibleToc({
        label: 'Sommaire de la Messe',
        items: sections.map((sec) => ({ id: sec.id, label: sec.label })),
        onSelect: (item) => {
          document.getElementById(`missal-sec-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      headCard.appendChild(toc.wrap);
    }
    frag.appendChild(headCard);

    // Corps liturgique complet
    const bodySheet = el('article', 'prayer-sheet missal-body-sheet');
    for (const sec of sections) {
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
      isOrdinary
        ? 'Calendrier romain général (Forme ordinaire · Temps ordinaire) — Lectures bibliques résolues hors connexion sur la Sainte Bible (Chanoine Crampon 1923 & Vulgate). Changez de rite à tout moment dans Paramètres.'
        : 'Missel romain 1962 (Forme extraordinaire · Rubriques 1960) — Textes bilingues issus de Divinum Officium & Missale Meum (licence MIT), disponibles hors connexion. Changez de rite dans Paramètres.'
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
      try {
        const targetDate = parseIsoDate(currentDateIso || toIsoDate(new Date()));
        const res = await downloadMissalOffline({
          scope: 'month',
          dateObj: targetDate,
          onProgress: ({ done, total }) => {
            dlStatus.textContent = `Téléchargement hors ligne : ${done}/${total}…`;
          }
        });
        if (!res.failed) {
          dlStatus.textContent = `Mois prêt pour le mode avion ✓ (${res.total} fichiers)`;
          hostCallbacks.showToast?.('Lectures du mois prêtes pour le mode avion ✓');
        } else {
          dlStatus.textContent = `Téléchargement partiel : ${res.alreadyCached + res.downloaded}/${res.total} fichiers (${res.failed} indisponibles).`;
          hostCallbacks.showToast?.('Téléchargement partiel (vérifiez votre connexion).');
        }
      } catch {
        dlStatus.textContent = 'Téléchargement impossible hors connexion.';
        hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
      } finally {
        dlMonthBtn.disabled = false;
      }
    });
    offlineBar.append(dlMonthBtn, dlStatus);
    bodySheet.appendChild(offlineBar);

    frag.appendChild(bodySheet);

    container.replaceChildren(frag);
    const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : 0;
    pendingRestoreScrollY = null;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
    if (y > 0) requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
    prefetchUpcomingWeek(currentDateIso);
  } catch (err) {
    if (seq !== missalRenderSeq) return;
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
    hostCallbacks.onReplaceHistory?.();
    renderMissalScreen();
  });
  $('btn-missal-next-day')?.addEventListener('click', () => {
    currentDateIso = shiftIsoDate(currentDateIso, 1);
    currentMassIndex = 0;
    hostCallbacks.onReplaceHistory?.();
    renderMissalScreen();
  });
  $('missal-date-picker')?.addEventListener('change', (e) => {
    const val = e.currentTarget.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      currentDateIso = val;
      currentMassIndex = 0;
      hostCallbacks.onReplaceHistory?.();
      renderMissalScreen();
    }
  });
  $('btn-missal-font-smaller')?.addEventListener('click', () => hostCallbacks.adjustFontSize(-1));
  $('btn-missal-font-larger')?.addEventListener('click', () => hostCallbacks.adjustFontSize(1));
  $('btn-missal-timer')?.addEventListener('click', () => hostCallbacks.openTimer());

  window.addEventListener('mpq:missal-lang-changed', (ev) => {
    const m = ev?.detail;
    if (m === 'fr' || m === 'bi' || m === 'la') {
      langMode = m;
      if (!$('view-missal')?.classList.contains('hidden')) {
        renderMissalScreen();
      }
    }
  });
}

let pendingRestoreScrollY = null;

export function getMissalHistoryState() {
  return { dateIso: currentDateIso, massIdx: currentMassIndex };
}

export async function openMissalView(callbacks = {}) {
  const { initialDateIso, historySubState, restoreScrollY, ...rest } = callbacks;
  hostCallbacks = { ...hostCallbacks, ...rest };
  bindEventsOnce();
  pendingRestoreScrollY = Number.isFinite(restoreScrollY) ? restoreScrollY : null;
  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch {
    // Ignoré
  }
  if (historySubState?.dateIso) {
    currentDateIso = historySubState.dateIso;
    currentMassIndex = Number(historySubState.massIdx) || 0;
  } else {
    currentDateIso = initialDateIso || toIsoDate(new Date());
    currentMassIndex = 0;
  }
  await renderMissalScreen();
}

/**
 * Widget compact et repliable des Lectures du jour (Missel 1962),
 * intégrable directement dans un plan de prière sans quitter la page.
 */
export function createInlineMissalPanel({ dateIso = '', startOpen = false, hideToggle = false, onOpenFull = null } = {}) {
  const targetIso = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : toIsoDate(new Date());
  let localLang = 'fr';
  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') localLang = saved;
  } catch {
    // Ignoré
  }
  let localMassIdx = 0;
  let isOpen = Boolean(startOpen || hideToggle);
  let loadedEntry = null;

  const wrapper = el('div', `inline-missal-wrap${isOpen ? ' is-open' : ''}${hideToggle ? ' is-embedded' : ''}`);

  let toggleBtn = null;
  let subLabel = null;
  let stateLabel = null;

  if (!hideToggle) {
    toggleBtn = el('button', 'inline-missal-toggle');
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-expanded', String(isOpen));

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

    const isOrdInline = getLiturgicalRite() === 'ordinary';
    const labelCol = el('span', 'inline-missal-toggle-labels');
    labelCol.appendChild(el('span', 'inline-missal-toggle-title', isOrdInline ? 'Lectures du jour (Forme ordinaire)' : 'Lectures du jour (Missel 1962)'));
    subLabel = el('span', 'inline-missal-toggle-sub', formatLongFrDate(targetIso));
    labelCol.appendChild(subLabel);
    left.append(iconSpan, labelCol);

    const right = el('span', 'inline-missal-toggle-right');
    stateLabel = el('span', 'inline-missal-toggle-action', isOpen ? 'Replier' : 'Dérouler');
    const caret = el('span', 'inline-missal-caret', '▾');
    caret.setAttribute('aria-hidden', 'true');
    right.append(stateLabel, caret);

    toggleBtn.append(left, right);
    wrapper.appendChild(toggleBtn);
  }

  const panel = el('div', `inline-missal-panel${isOpen ? '' : ' hidden'}`);
  panel.tabIndex = 0;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Lectures et prières du jour');
  wrapper.appendChild(panel);

  // Renseigner discrètement le nom de la fête du jour en arrière-plan
  if (subLabel) {
    getTodayMissalSummary(parseIsoDate(targetIso)).then((summary) => {
      if (summary?.title && subLabel.isConnected) {
        subLabel.textContent = summary.title;
      }
    }).catch(() => {});
  }

  let inlineRenderSeq = 0;

  async function renderInlineBody() {
    const seq = ++inlineRenderSeq;
    panel.replaceChildren(el('p', 'empty-sub inline-missal-loading', 'Chargement des lectures du jour…'));
    try {
      const year = Number(targetIso.slice(0, 4));
      const isOrd = getLiturgicalRite() === 'ordinary';
      let sections = [];
      if (isOrd) {
        const cal = await loadOrdinaryYearCalendar(year);
        if (seq !== inlineRenderSeq) return;
        loadedEntry = cal[targetIso];
        if (!loadedEntry) throw new Error('Lectures indisponibles pour cette date.');
        if (!loadedEntry.m || loadedEntry.m.length === 0) {
          sections = buildHolySaturdaySections();
        } else {
          if (localMassIdx >= loadedEntry.m.length) localMassIdx = 0;
          sections = await buildOrdinaryMassSections(loadedEntry, loadedEntry.m[localMassIdx]);
        }
      } else {
        const cal = await loadYearCalendar(year);
        if (seq !== inlineRenderSeq) return;
        loadedEntry = cal[targetIso];
        if (!loadedEntry || !loadedEntry.m?.length) throw new Error('Lectures indisponibles pour cette date.');
        if (localMassIdx >= loadedEntry.m.length) localMassIdx = 0;
        const activeMass = loadedEntry.m[localMassIdx];
        const proper = await loadProper(activeMass.p);
        sections = proper.sections || [];
      }
      if (seq !== inlineRenderSeq) return;

      const frag = document.createDocumentFragment();

      // Barre compacte : fête, couleur, langue
      const topBar = el('div', 'inline-missal-bar');
      const feastMeta = el('div', 'inline-missal-feast-meta');
      const colInfo = COLOR_META[loadedEntry.c] || COLOR_META.g;
      const colPill = el('span', `missal-color-pill ${colInfo.css}`);
      colPill.append(el('span', 'missal-color-dot'), document.createTextNode(colInfo.label));
      feastMeta.append(colPill, el('span', 'missal-rank-pill', isOrd ? (loadedEntry.g || (loadedEntry.s === 'triduum' ? 'Triduum pascal' : 'Forme ordinaire')) : (RANK_LABELS[loadedEntry.r] || 'Férie')));
      topBar.appendChild(feastMeta);
      frag.appendChild(topBar);

      frag.appendChild(el('h3', 'inline-missal-feast-title', formatLiturgicalTitle(loadedEntry.t || loadedEntry.d || 'Messe du jour')));
      if (isOrd && loadedEntry.d && loadedEntry.d !== loadedEntry.t) {
        frag.appendChild(el('p', 'missal-latin-title', formatLiturgicalTitle(loadedEntry.d)));
      } else if (!isOrd && loadedEntry.tl && loadedEntry.tl !== loadedEntry.t) {
        frag.appendChild(el('p', 'missal-latin-title', loadedEntry.tl));
      }

      if (Array.isArray(loadedEntry.m) && loadedEntry.m.length > 1) {
        const mTabs = el('div', 'segmented-control missal-masses-tabs');
        const christmasLabels = ['Minuit', 'Aurore', 'Jour'];
        const isChristmas = !isOrd && targetIso.endsWith('-12-25') && loadedEntry.m.length === 3;
        loadedEntry.m.forEach((mObj, idx) => {
          const label = mObj.n || mObj.t || `Messe ${idx + 1}`;
          const shortLabel = isChristmas
            ? christmasLabels[idx]
            : (label.length > 20 ? `${label.slice(0, 18)}…` : label);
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

      // Sommaire rétractable fermé par défaut (3.3)
      if (sections.length > 0) {
        const toc = createCollapsibleToc({
          label: 'Sommaire',
          items: sections.map((sec) => ({ id: sec.id, label: sec.label })),
          onSelect: (item) => {
            const target = panel.querySelector(`[data-inline-sec="${CSS.escape(item.id)}"]`);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
        frag.appendChild(toc.wrap);
      }

      // Sections complètes
      const sectionsWrap = el('div', 'inline-missal-sections');
      for (const sec of sections) {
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

      const footActions = el('div', 'inline-missal-foot-actions');
      if (typeof onOpenFull === 'function') {
        const fullBtn = el('button', 'btn-secondary-ios inline-missal-collapse-btn', 'Ouvrir les lectures en plein écran ›');
        fullBtn.type = 'button';
        fullBtn.addEventListener('click', () => onOpenFull(targetIso));
        footActions.appendChild(fullBtn);
      }
      if (!hideToggle && toggleBtn) {
        const closeBottomBtn = el('button', 'btn-outline-ios inline-missal-collapse-btn', 'Replier les lectures du jour ▲');
        closeBottomBtn.type = 'button';
        closeBottomBtn.addEventListener('click', () => {
          isOpen = false;
          panel.classList.add('hidden');
          wrapper.classList.remove('is-open');
          toggleBtn.setAttribute('aria-expanded', 'false');
          if (stateLabel) stateLabel.textContent = 'Dérouler';
          toggleBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        footActions.appendChild(closeBottomBtn);
      }
      if (footActions.childElementCount > 0) frag.appendChild(footActions);

      panel.replaceChildren(frag);
    } catch (err) {
      if (seq !== inlineRenderSeq) return;
      panel.replaceChildren(
        el('p', 'empty-sub inline-missal-loading', err?.message || 'Lectures du jour indisponibles hors connexion.')
      );
    }
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      isOpen = !isOpen;
      panel.classList.toggle('hidden', !isOpen);
      wrapper.classList.toggle('is-open', isOpen);
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
      if (stateLabel) stateLabel.textContent = isOpen ? 'Replier' : 'Dérouler';
      if (isOpen && panel.childElementCount === 0) {
        renderInlineBody();
      }
    });
  }

  if (isOpen) {
    renderInlineBody();
  }

  return wrapper;
}
