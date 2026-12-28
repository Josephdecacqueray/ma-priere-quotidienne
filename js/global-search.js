/* =========================================================
   MOTEUR DE RECHERCHE GLOBAL PLEIN TEXTE (v20)
   - Indexe et recherche dans 100 % de l'application :
     Prières personnelles, Neuvaines, Intentions, Recueil (239),
     Chapelet, Lectures du jour, Bréviaire, Chants sacrés,
     La prière (66 textes + 11 guides), Imitation (114 chap.),
     CEC intégral (2 865 §§), Bible intégrale (73 livres),
     Somme théologique intégrale (613 questions / ~3 100 articles).
   - Frontières de mots strictes (zéro faux positif « mariage » sur « Ave Maria »),
     alias liturgiques bilingues, références directes (Jn 3, 16 · CEC 2558 · IIa-IIae q. 83),
     tolérance aux fautes de frappe (Levenshtein-1) et classement par pertinence.
   ========================================================= */

import { L, getLanguage } from './i18n.js';

const STOPWORDS = new Set([
  // Français
  'les', 'des', 'une', 'que', 'qui', 'pour', 'dans', 'par', 'sur', 'avec', 'est', 'sont',
  'mais', 'plus', 'comme', 'tout', 'tous', 'toute', 'toutes', 'elle', 'elles', 'ils', 'lui',
  'nous', 'vous', 'leur', 'leurs', 'ainsi', 'donc', 'etre', 'avoir', 'fait', 'cette', 'cet',
  'ces', 'aux', 'pas', 'car', 'aussi', 'peut', 'point', 'bien', 'meme', 'sans', 'sous',
  'entre', 'vers', 'chez', 'dont', 'quoi', 'quand', 'alors', 'encore', 'apres', 'avant',
  'autre', 'autres', 'quel', 'quelle', 'quels', 'quelles', 'cela', 'celui', 'celle', 'ceux',
  'celles', 'son', 'ses', 'notre', 'votre', 'nos', 'vos', 'tres', 'peu', 'trop', 'rien',
  'non', 'oui', 'soit', 'etait', 'etant', 'ete', 'ont', 'avait', 'avaient', 'sera', 'serait',
  'doit', 'doivent', 'faut', 'dire', 'dit', 'selon', 'parce', 'puisque',
  'objection', 'reponse', 'conclusion', 'solution', 'article',
  // English
  'the', 'and', 'that', 'for', 'with', 'not', 'are', 'from', 'this', 'but', 'have', 'was',
  'they', 'his', 'her', 'their', 'our', 'your', 'which', 'who', 'whom', 'will', 'would',
  'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'also', 'all', 'any', 'one',
  'more', 'most', 'other', 'some', 'such', 'than', 'then', 'there', 'these', 'those',
  'into', 'unto', 'upon', 'about', 'after', 'before', 'between', 'through', 'under', 'over',
  'because', 'therefore', 'wherefore', 'hence', 'thus', 'since', 'while', 'when', 'where',
  'what', 'how', 'why', 'been', 'being', 'were', 'has', 'had', 'does', 'did', 'done', 'said',
  'reply', 'answer', 'contrary', 'question', 'further', 'however', 'indeed',
  // Español
  'los', 'las', 'una', 'uno', 'unos', 'unas', 'por', 'para', 'con', 'sin', 'sobre',
  'desde', 'hasta', 'hacia', 'como', 'mas', 'pero', 'sino', 'porque', 'pues', 'cuando',
  'donde', 'quien', 'quienes', 'cual', 'cuales', 'todo', 'toda', 'todos', 'todas', 'este',
  'esta', 'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'aquel', 'aquella', 'del', 'era',
  'fue', 'ser', 'estar', 'haber', 'tiene', 'tienen', 'puede', 'pueden', 'debe', 'deben',
  'dice', 'dicen', 'segun', 'tambien', 'asi', 'solo', 'mismo', 'misma', 'otro', 'otra',
  'otros', 'otras', 'sus', 'nuestro', 'nuestra', 'vuestro', 'vuestra', 'hay', 'sido',
  'objecion', 'respuesta', 'solucion', 'cambio', 'articulo', 'cuestion'
]);

const SUMMA_BUCKETS = [
  ['a-b', 'ab'],
  ['c', 'c'],
  ['d-e', 'de'],
  ['f-i', 'fghi'],
  ['j-m', 'jklm'],
  ['n-p', 'nop'],
  ['q-r', 'qr'],
  ['s-z', 'stuvwxyz0123456789']
];

const LITURGICAL_ALIAS_PAIRS = [
  ['ave maria', 'je vous salue marie'],
  ['ave maria', 'hail mary'],
  ['ave maria', 'dios te salve maria'],
  ['pater noster', 'notre pere'],
  ['pater noster', 'our father'],
  ['pater noster', 'padre nuestro'],
  ['credo', 'symbole des apotres'],
  ['credo', 'je crois en dieu'],
  ['credo', 'apostles creed'],
  ['credo', 'credo de los apostoles'],
  ['gloria patri', 'gloire au pere'],
  ['gloria patri', 'glory be'],
  ['gloria patri', 'gloria al padre'],
  ['salve regina', 'salut o reine'],
  ['salve regina', 'hail holy queen'],
  ['salve regina', 'dios te salve reina'],
  ['magnificat', 'mon ame exalte'],
  ['magnificat', 'my soul magnifies'],
  ['magnificat', 'proclama mi alma'],
  ['miserere', 'psaume 50'],
  ['miserere', 'psalm 51'],
  ['miserere', 'salmo 51'],
  ['de profundis', 'des profondeurs'],
  ['de profundis', 'out of the depths'],
  ['angelus', 'ange du seigneur'],
  ['angelus', 'angel of the lord'],
  ['memorare', 'souvenez vous'],
  ['memorare', 'remember o most gracious'],
  ['memorare', 'acordaos'],
  ['sub tuum', 'sous l abri'],
  ['sub tuum', 'we fly to thy patronage'],
  ['sub tuum', 'bajo tu amparo'],
  ['anima christi', 'ame du christ'],
  ['anima christi', 'soul of christ'],
  ['anima christi', 'alma de cristo'],
  ['veni creator', 'venez esprit createur'],
  ['veni creator', 'come creator spirit'],
  ['veni creator', 'ven espiritu creador'],
  ['rosaire', 'chapelet'],
  ['rosary', 'rosario']
];

// Partition STRICTEMENT DISJOINTE : chaque groupe n'appartient qu'à UN seul filtre
// afin que somme(compteurs filtres) === total exact (zéro double comptage Bible / Missel).
const SEARCH_FILTER_GROUP_MAP = {
  all: null,
  prayers: new Set(['prayers', 'recueil', 'novenas', 'intentions', 'rosary']),
  readings: new Set(['missal', 'lectures', 'breviary']),
  chants: new Set(['chants']),
  library: new Set(['bible', 'summa', 'cec', 'imitation', 'la-priere'])
};

export function normalizeQuery(str) {
  return String(str || '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTerms(qNorm) {
  return qNorm
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

function expandQueryVariants(qNorm, exactPhraseOnly = false) {
  if (exactPhraseOnly) {
    return [{ qNorm, terms: splitTerms(qNorm), exactPhraseOnly: true }];
  }
  const variants = [qNorm];
  for (const [a, b] of LITURGICAL_ALIAS_PAIRS) {
    if (qNorm === a || qNorm.includes(a)) variants.push(qNorm.replace(a, b));
    if (qNorm === b || qNorm.includes(b)) variants.push(qNorm.replace(b, a));
  }
  return [...new Set(variants)].map((v) => ({ qNorm: v, terms: splitTerms(v), exactPhraseOnly: false }));
}

function isAlphaNumCode(code) {
  return (code >= 48 && code <= 57) || (code >= 97 && code <= 122);
}

/**
 * Vérifie si `term` apparaît au début d'un mot dans `hay` (frontière gauche obligatoire),
 * et attribue un bonus supérieur si la frontière droite correspond aussi (mot entier).
 * Évite par ex. que « ave » matche « avec » ou « maria » matche « mariage » / « Josémaria » / « Amarias ».
 * Retourne : 0 (aucun match), 1 (préfixe de mot pour termes >= 4), 2 (mot entier exact).
 */
export function matchWordInText(hay, term) {
  if (!hay || !term) return 0;
  const tLen = term.length;
  const hLen = hay.length;
  let pos = hay.indexOf(term);
  let best = 0;
  while (pos !== -1) {
    const leftOk = pos === 0 || !isAlphaNumCode(hay.charCodeAt(pos - 1));
    if (leftOk) {
      const end = pos + tLen;
      const rightOk = end >= hLen || !isAlphaNumCode(hay.charCodeAt(end));
      if (rightOk) return 2;
      // Pour les termes courts (<= 3 car., ex. « ave », « cec », « luc »), exiger le mot entier
      // Pour les termes de 4+ car. (ex. « eucharist », « maria »), autoriser un préfixe UNIQUEMENT
      // si le mot est long (>= 6 car.) ou si le suffixe est un simple pluriel « s » / « x » / « e »
      if (tLen >= 6) {
        best = Math.max(best, 1);
      } else if (tLen >= 4) {
        const nextCh = hay.charCodeAt(end);
        const afterNext = end + 1 >= hLen || !isAlphaNumCode(hay.charCodeAt(end + 1));
        if ((nextCh === 115 || nextCh === 120 || nextCh === 101) && afterNext) {
          best = Math.max(best, 1.5);
        }
      }
    }
    pos = hay.indexOf(term, pos + 1);
  }
  return best;
}

/**
 * Vérifie si l'expression exacte apparaît sur des frontières de mots.
 */
function matchPhraseBoundary(hay, phrase) {
  if (!hay || !phrase) return false;
  let pos = hay.indexOf(phrase);
  const pLen = phrase.length;
  const hLen = hay.length;
  while (pos !== -1) {
    const leftOk = pos === 0 || !isAlphaNumCode(hay.charCodeAt(pos - 1));
    const end = pos + pLen;
    const rightOk = end >= hLen || !isAlphaNumCode(hay.charCodeAt(end));
    if (leftOk && rightOk) return true;
    pos = hay.indexOf(phrase, pos + 1);
  }
  return false;
}

function scoreSingleVariant(haystackNorm, qNorm, terms, exactPhraseOnly = false) {
  if (!haystackNorm || !qNorm) return 0;
  if (haystackNorm === qNorm) return 60;
  if (matchPhraseBoundary(haystackNorm, qNorm)) {
    const startsBoost = haystackNorm.startsWith(qNorm) ? 16 : 0;
    return 32 + startsBoost;
  }
  if (exactPhraseOnly) return 0;
  if (terms.length === 0) {
    return matchWordInText(haystackNorm, qNorm) > 0 ? 10 : 0;
  }
  let total = 0;
  for (const t of terms) {
    const m = matchWordInText(haystackNorm, t);
    if (m <= 0) return 0;
    total += m * 3;
  }
  return total;
}

export function scoreFieldVariants(haystackNorm, variants) {
  if (!haystackNorm) return 0;
  let best = 0;
  for (let i = 0; i < variants.length; i += 1) {
    const v = variants[i];
    const s = scoreSingleVariant(haystackNorm, v.qNorm, v.terms, Boolean(v.exactPhraseOnly));
    if (s > 0) {
      // Légère priorité à la requête saisie telle quelle (i === 0) tout en valorisant fortement les alias liturgiques
      const weighted = i === 0 ? s : s * 0.92;
      if (weighted > best) best = weighted;
    }
  }
  return best;
}

function scoreTitleAndBody(titleNorm, bodyNorm, variants) {
  const tScore = scoreFieldVariants(titleNorm, variants);
  if (tScore > 0) return tScore * 3 + 20;
  if (!bodyNorm) return 0;
  return scoreFieldVariants(bodyNorm, variants);
}

/**
 * Distance de Damerau-Levenshtein bornée à 1 (insertion, suppression, substitution
 * OU transposition de deux lettres adjacentes ex. « palestrnia » -> « palestrina »).
 */
function withinEditDistanceOne(a, b) {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1 || Math.min(la, lb) < 4) return false;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < la && j < lb) {
    if (a.charCodeAt(i) === b.charCodeAt(j)) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      // Transposition adjacente (ex. "ni" <-> "in")
      if (la === lb && i + 1 < la && a.charCodeAt(i) === b.charCodeAt(j + 1) && a.charCodeAt(i + 1) === b.charCodeAt(j)) {
        i += 2;
        j += 2;
      } else if (la > lb) {
        i += 1;
      } else if (lb > la) {
        j += 1;
      } else {
        i += 1;
        j += 1;
      }
    }
  }
  return diffs + (la - i) + (lb - j) <= 1;
}

function fuzzyMatchesTitle(titleNorm, terms) {
  if (!titleNorm || !terms.length) return false;
  const words = titleNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  if (!words.length) return false;
  for (const t of terms) {
    if (t.length < 4) {
      if (!words.includes(t)) return false;
      continue;
    }
    const ok = words.some((w) => w === t || w.startsWith(t) || withinEditDistanceOne(t, w));
    if (!ok) return false;
  }
  return true;
}

function bucketForWord(word) {
  const ch = word[0] || 's';
  for (const [name, chars] of SUMMA_BUCKETS) {
    if (chars.includes(ch)) return name;
  }
  return 's-z';
}

function makeSnippet(text, qNorm, terms, maxLen = 155) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  if (raw.length <= maxLen) return raw;
  const low = normalizeQuery(raw);
  let pos = low.indexOf(qNorm);
  if (pos < 0) {
    for (const t of terms) {
      const p = low.indexOf(t);
      if (p >= 0 && (pos < 0 || p < pos)) pos = p;
    }
  }
  if (pos < 0) return `${truncateAtWord(raw, maxLen)}…`;
  const start = Math.max(0, pos - 42);
  const end = Math.min(raw.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < raw.length ? '…' : '';
  return `${prefix}${raw.slice(start, end).trim()}${suffix}`;
}

function truncateAtWord(str, maxLen) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.55 ? cut.slice(0, lastSpace) : cut).trim();
}

const cache = {
  lang: 'fr',
  core: null,
  corePromise: null,
  polyphony: null,
  polyphonyPromise: null,
  cec: null,
  cecPromise: null,
  bibleNt: null,
  bibleNtPromise: null,
  bibleAt: null,
  bibleAtPromise: null,
  summaDocs: null,
  summaDocsPromise: null,
  summaShards: new Map(),
  missalLib: null,
  missalLibPromise: null
};

function ensureCacheLang() {
  const lang = getLanguage();
  if (cache.lang !== lang) {
    cache.lang = lang;
    cache.core = null;
    cache.corePromise = null;
    cache.cec = null;
    cache.cecPromise = null;
    cache.bibleNt = null;
    cache.bibleNtPromise = null;
    cache.bibleAt = null;
    cache.bibleAtPromise = null;
    cache.summaDocs = null;
    cache.summaDocsPromise = null;
    cache.summaShards.clear();
    cache.missalLib = null;
    cache.missalLibPromise = null;
  }
  return lang;
}

function searchBasePath(lang) {
  return lang === 'fr' ? './data/search' : `./data/i18n/${lang}/search`;
}

async function fetchJsonCached(key, url) {
  if (cache[key]) return cache[key];
  const pKey = `${key}Promise`;
  const reqLang = cache.lang;
  if (!cache[pKey]) {
    cache[pKey] = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && cache.lang === reqLang) cache[key] = d;
        return d;
      })
      .catch(() => null)
      .finally(() => { if (cache.lang === reqLang) cache[pKey] = null; });
  }
  return cache[pKey];
}

async function loadMissalLibrarySearchIndex() {
  const lang = ensureCacheLang();
  const url = lang === 'en' || lang === 'es'
    ? `./data/i18n/${lang}/missel-complet/index.json`
    : './data/missel-complet/index.json';
  const d = await fetchJsonCached('missalLib', url);
  if (d && !d._normReady) {
    for (const it of d.items || []) {
      it._nt = normalizeQuery(`${it.title || ''} ${it.latinTitle || ''}`);
      it._n = normalizeQuery(`${it.title || ''} ${it.latinTitle || ''} ${it.subtitle || ''} ${it.group || ''} ${it.cat || ''}`);
    }
    d._normReady = true;
  }
  return d;
}

async function loadCoreIndex() {
  const lang = ensureCacheLang();
  const d = await fetchJsonCached('core', `${searchBasePath(lang)}/core.json`);
  if (d && !d._normReady) {
    const bookWord = L('livre', 'book', 'libro', lang);
    const chapWord = L('chapitre', 'chapter', 'capitulo', lang);
    for (const it of d.imitation || []) {
      it._nt = normalizeQuery(`${bookWord} ${it.b} ${chapWord} ${it.c} ${it.title}`);
      it._n = normalizeQuery(`${it.title} ${it.t}`);
    }
    for (const it of d.laPriereTexts || []) {
      it._nt = normalizeQuery(`${it.title} ${it.ref}`);
      it._n = normalizeQuery(`${it.title} ${it.ref} ${it.src} ${it.t}`);
    }
    for (const it of d.laPriereGuides || []) {
      it._nt = normalizeQuery(`${it.title} ${it.sub}`);
      it._n = normalizeQuery(`${it.title} ${it.sub} ${it.t}`);
    }
    for (const it of d.polyphony || []) {
      it._nt = normalizeQuery(`${it.title} ${it.composer}`);
      it._n = normalizeQuery(`${it.title} ${it.composer} ${it.collection} ${it.season} ${it.voicing}`);
    }
    for (const it of d.gregorian || []) {
      it._nt = normalizeQuery(it.title);
      it._n = normalizeQuery(`${it.title} ${it.cat}`);
    }
    for (const it of d.recueilExtra || []) {
      it._nt = normalizeQuery(`${it.title} ${it.author || ''}`);
      it._n = normalizeQuery(`${it.title} ${it.section} ${it.subtitle} ${it.author} ${it.t}`);
    }
    for (const it of d.breviary || []) {
      it._nt = normalizeQuery(it.title);
      it._n = normalizeQuery(`${it.title} ${it.t}`);
    }
    d._normReady = true;
  }
  return d;
}

async function loadPsalmTonesSearchIndex() {
  const d = await fetchJsonCached('psalmTones', './data/chants/gregorian/psalm-tones.json');
  if (d && Array.isArray(d.items) && !d._normReady) {
    for (const it of d.items) {
      it._nt = normalizeQuery(`${it.title || ''} ${it.frLabel || ''}`);
      it._n = normalizeQuery(`${it.title || ''} ${it.frLabel || ''} ${it.category || ''} ${it.latin || ''} ton psalmodique psalm tone tono salmodico`);
    }
    d._normReady = true;
  }
  return d;
}

async function loadPolyphonySearchIndex() {
  const d = await fetchJsonCached('polyphony', './data/search/polyphony.json');
  if (d && Array.isArray(d.items) && !d._normReady) {
    const n = d.items.length;
    const nt = new Array(n);
    const nc = new Array(n);
    const nf = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const r = d.items[i];
      const titleOnly = normalizeQuery(r[1]);
      const titleComp = normalizeQuery(`${r[1]} ${r[2]} ${r[3]}`);
      const rest = normalizeQuery(`${r[4]} ${r[5]} ${r[6]} ${r[7]}`);
      nt[i] = titleOnly;
      nc[i] = titleComp;
      nf[i] = `${titleComp} ${rest}`;
    }
    d._nt = nt;
    d._nc = nc;
    d._nf = nf;
    d._normReady = true;
  }
  return d;
}

async function loadCecIndex() {
  const lang = ensureCacheLang();
  /** @type {Array<{ t?: string, _n?: string }> & { _normReady?: boolean }} */
  const d = await fetchJsonCached('cec', `${searchBasePath(lang)}/cec.json`);
  if (Array.isArray(d) && !d._normReady) {
    for (const it of d) {
      it._n = normalizeQuery(it.t);
    }
    d._normReady = true;
  }
  return d;
}

async function loadBiblePart(key, filename) {
  const lang = ensureCacheLang();
  const d = await fetchJsonCached(key, `${searchBasePath(lang)}/${filename}`);
  if (d && !d._normReady) {
    d._nb = (d.books || []).map(([bid, bname, bshort]) => ({
      id: bid,
      name: bname,
      short: bshort,
      nName: normalizeQuery(bname),
      nShort: normalizeQuery(bshort),
      nCompactName: normalizeQuery(bname).replace(/\s+/g, ''),
      nCompactShort: normalizeQuery(bshort).replace(/\s+/g, '')
    }));
    d._nv = (d.v || []).map((row) => normalizeQuery(row[3]));
    d._normReady = true;
  }
  return d;
}

async function loadSummaDocs() {
  const lang = ensureCacheLang();
  /** @type {Array<[string, string, number, string, number, string, string]> & { _nt?: string[], _partsNorm?: string[], _normReady?: boolean }} */
  const docs = await fetchJsonCached('summaDocs', `${searchBasePath(lang)}/summa/docs.json`);
  if (Array.isArray(docs) && !docs._normReady) {
    const n = docs.length;
    const nt = new Array(n);
    const partsNorm = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const d = docs[i];
      nt[i] = normalizeQuery(`${d[1]} q ${d[2]} ${d[3]} ${d[5]}`);
      partsNorm[i] = normalizeQuery(d[1]).replace(/[\s.-]+/g, '');
    }
    docs._nt = nt;
    docs._partsNorm = partsNorm;
    docs._normReady = true;
  }
  return docs;
}

async function loadSummaShard(bucket) {
  const lang = ensureCacheLang();
  const cacheKey = `${lang}:${bucket}`;
  if (cache.summaShards.has(cacheKey)) return cache.summaShards.get(cacheKey);
  const p = fetch(`${searchBasePath(lang)}/summa/idx-${bucket}.json`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  cache.summaShards.set(cacheKey, p);
  const res = await p;
  if (!res) cache.summaShards.delete(cacheKey);
  return res;
}

function normalizeSummaPartQuery(rawPart) {
  const raw = normalizeQuery(rawPart).replace(/\s+/g, '');
  if (!raw) return '';
  if (raw === 'i-ii' || raw === 'ia-iiae' || raw === '1-2' || raw === '1a-2ae') return 'iaiiae';
  if (raw === 'ii-ii' || raw === 'iia-iiae' || raw === '2-2' || raw === '2a-2ae') return 'iiaiiae';
  const s = raw.replace(/[._-]+/g, '');
  if (s === 'i' || s === 'ia' || s === '1a' || s === 'prima' || s === 'primapars') return 'ia';
  if (s === 'iaiiae' || s === '1a2ae' || s === 'primasecundae') return 'iaiiae';
  if (s === 'iiaiiae' || s === '2a2ae' || s === 'secundasecundae') return 'iiaiiae';
  if (s === 'iii' || s === 'iiia' || s === '3a' || s === 'tertia' || s === 'tertiapars') return 'iiia';
  if (s.startsWith('sup')) return 'suppl';
  return '';
}

function parseSummaDirectRef(qNorm) {
  const clean = qNorm.replace(/^(?:somme(?:\s+theologique)?|summa(?:\s+theologiae)?|suma(?:\s+teologica)?|saint\s+thomas|st\.?\s+thomas|santo\s+tomas|st)\s+/i, '').trim();
  const m = clean.match(/^(iia[\s-]*iiae|ia[\s-]*iiae|2a[\s-]*2ae|1a[\s-]*2ae|ii[\s-]+ii|i[\s-]+ii|iiia|iii|3a|ia|1a|suppl?(?:ement(?:o)?)?)?\s*[,]?\s*(?:q\.?|quest(?:ion)?|c\.?|cuest(?:ion)?)\s*(\d{1,3})(?:\s*[,]?\s*(?:a\.?|art(?:icle|iculo)?)\s*(\d{1,2}))?\b/i);
  if (!m) return null;
  const partNorm = m[1] ? normalizeSummaPartQuery(m[1]) : '';
  return { partNorm, qnum: Number(m[2]), artNum: m[3] ? Number(m[3]) : 0 };
}

async function searchSummaFullText(qNorm, terms, variants, maxHits = 8) {
  const docs = await loadSummaDocs();
  if (!Array.isArray(docs)) return [];

  const meaningful = terms.filter((t) => t.length >= 3 && !STOPWORDS.has(t));
  const directRef = parseSummaDirectRef(qNorm);
  const nt = docs._nt || [];
  const partsNorm = docs._partsNorm || [];

  const scoreMap = new Map();
  for (let i = 0; i < docs.length; i += 1) {
    const d = docs[i]; // [qid, part, qnum, qtitle, artIdx, artTitle, excerpt]
    if (directRef && d[2] === directRef.qnum) {
      const partOk = !directRef.partNorm || partsNorm[i] === directRef.partNorm;
      if (partOk) {
        const wantArt = directRef.artNum > 0 ? directRef.artNum - 1 : 0;
        if (d[4] === wantArt) {
          scoreMap.set(i, 190 + (directRef.partNorm ? 30 : 0));
          continue;
        }
        if (directRef.artNum === 0 && d[4] === 0) {
          scoreMap.set(i, 180);
          continue;
        }
      }
    }
    const s = scoreFieldVariants(nt[i], variants);
    if (s > 0) {
      scoreMap.set(i, (scoreMap.get(i) || 0) + s * 2 + (d[4] === 0 ? 4 : 0));
    }
  }

  if (meaningful.length > 0 && !directRef) {
    const uniqueBuckets = [...new Set(meaningful.map(bucketForWord))];
    const shardList = await Promise.all(uniqueBuckets.map((b) => loadSummaShard(b)));
    const shardByBucket = new Map(uniqueBuckets.map((b, i) => [b, shardList[i]]));

    let intersection = null;
    for (const term of meaningful) {
      const shard = shardByBucket.get(bucketForWord(term));
      if (!shard) {
        intersection = new Set();
        break;
      }
      const matchedDocIds = new Set();
      if (Array.isArray(shard[term])) {
        for (const id of shard[term]) matchedDocIds.add(id);
      }
      if (term.length >= 5 && matchedDocIds.size < 250) {
        for (const key of Object.keys(shard)) {
          if (key.startsWith(term) && key !== term) {
            for (const id of shard[key]) matchedDocIds.add(id);
            if (matchedDocIds.size >= 400) break;
          }
        }
      }
      if (intersection === null) {
        intersection = matchedDocIds;
      } else {
        const next = new Set();
        for (const id of intersection) {
          if (matchedDocIds.has(id)) next.add(id);
        }
        intersection = next;
      }
      if (intersection.size === 0) break;
    }

    if (intersection && intersection.size > 0) {
      for (const docIdx of intersection) {
        scoreMap.set(docIdx, (scoreMap.get(docIdx) || 0) + 12);
      }
    }
  }

  const ranked = Array.from(scoreMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, maxHits);

  return ranked.map(([idx, sc]) => {
    const [qid, part, qnum, qtitle, artIdx, artTitle, excerpt] = docs[idx];
    const displayPart = part === 'Suppl' ? L('Supplément', 'Supplement', 'Suplemento') : part;
    return {
      qid,
      part: displayPart,
      qnum,
      title: `${displayPart}, q. ${qnum} — ${qtitle}`,
      subtitle: artTitle || excerpt,
      artIdx,
      score: sc
    };
  });
}

function parseCecDirectRef(qNorm) {
  // Accepter uniquement : "2558", "§ 2558", "#2558", "cec 2558", "ccc 2558", "cic 2558", "catechism 2558", "catecismo 2558"
  // NE JAMAIS capturer un nombre dans "BWV 227", "Missel 1962", "Psaume 50", "Jn 3, 16"
  const m = qNorm.match(/^(?:(?:cec|ccc|cic|catechisme|catechism|catecismo)\s*(?:§|#|n°?)?|§|#|n°)\s*(\d{1,4})(?:\s*[-–]\s*\d{1,4})?$/i)
    || qNorm.match(/^(\d{1,4})$/);
  if (!m) return 0;
  const n = Number(m[1]);
  return n >= 1 && n <= 2865 ? n : 0;
}

function searchCecSync(cecItems, qNorm, terms, variants, maxHits = 8) {
  if (!Array.isArray(cecItems)) return [];
  const exactNum = parseCecDirectRef(qNorm);
  const hits = [];
  const cecAbbr = L('CEC', 'CCC', 'CIC');

  if (exactNum >= 1 && exactNum <= 2865) {
    const exact = cecItems.find((it) => it.n === exactNum);
    if (exact) {
      hits.push({
        n: exact.n,
        title: `${cecAbbr} § ${exact.n}`,
        snippet: makeSnippet(exact.t, qNorm, terms),
        section: exact.s,
        score: 210
      });
    }
  }

  const onlyCecNumber = exactNum > 0 && /^(?:(?:cec|ccc|cic|catechisme|catechism|catecismo)\s*(?:§|#|n°?)?|§|#|n°)?\s*\d{1,4}(?:\s*[-–]\s*\d{1,4})?$/i.test(qNorm);
  if (terms.length > 0 && !onlyCecNumber) {
    for (const it of cecItems) {
      if (it.n === exactNum) continue;
      const sc = scoreFieldVariants(it._n, variants);
      if (sc > 0) {
        hits.push({
          n: it.n,
          title: `${cecAbbr} § ${it.n}`,
          snippet: makeSnippet(it.t, qNorm, terms),
          section: it.s,
          score: sc
        });
      }
    }
  }
  hits.sort((a, b) => b.score - a.score || a.n - b.n);
  return hits.slice(0, maxHits);
}

const EXTRA_BIBLE_ALIASES = {
  // FR
  gn: 'GEN', gen: 'GEN', genesis: 'GEN', ex: 'EXO', exod: 'EXO', exodo: 'EXO', lv: 'LEV', lev: 'LEV',
  nb: 'NUM', num: 'NUM', dt: 'DEU', deut: 'DEU',
  ps: 'PSA', psa: 'PSA', psaume: 'PSA', psaumes: 'PSA', psalm: 'PSA', psalms: 'PSA', sal: 'PSA', salmo: 'PSA', salmos: 'PSA',
  is: 'ISA', es: 'ISA', isa: 'ISA', isaie: 'ISA', esaie: 'ISA', isaiah: 'ISA', isaias: 'ISA',
  jr: 'JER', jer: 'JER', ez: 'EZK', ezek: 'EZK', dn: 'DAN', dan: 'DAN',
  mt: 'MAT', mat: 'MAT', matt: 'MAT', matthew: 'MAT', mateo: 'MAT',
  mc: 'MRK', mk: 'MRK', mrk: 'MRK', mark: 'MRK', marcos: 'MRK',
  lc: 'LUK', lk: 'LUK', luk: 'LUK', luc: 'LUK', luke: 'LUK', lucas: 'LUK',
  jn: 'JHN', joh: 'JHN', jhn: 'JHN', jean: 'JHN', john: 'JHN', juan: 'JHN',
  ac: 'ACT', act: 'ACT', acts: 'ACT', hch: 'ACT', hechos: 'ACT',
  rm: 'ROM', rom: 'ROM', romans: 'ROM', romanos: 'ROM',
  '1co': '1CO', '2co': '2CO', '1cor': '1CO', '2cor': '2CO',
  ga: 'GAL', gal: 'GAL', ep: 'EPH', eph: 'EPH', ef: 'EPH',
  ph: 'PHP', phil: 'PHP', flp: 'PHP', col: 'COL',
  '1th': '1TH', '2th': '2TH', '1ts': '1TH', '2ts': '2TH',
  '1tm': '1TI', '2tm': '2TI', '1tim': '1TI', '2tim': '2TI',
  tt: 'TIT', tit: 'TIT', he: 'HEB', heb: 'HEB',
  jc: 'JAS', jas: 'JAS', james: 'JAS', stg: 'JAS', santiago: 'JAS',
  '1p': '1PE', '2p': '2PE', '1pe': '1PE', '2pe': '2PE', '1pet': '1PE', '2pet': '2PE',
  '1jn': '1JN', '2jn': '2JN', '3jn': '3JN',
  ap: 'REV', apoc: 'REV', rev: 'REV', revelation: 'REV', apocalipsis: 'REV'
};

function parseBibleDirectRef(qNorm, booksNorm) {
  const m = qNorm.match(/^([1-3]?\s*[a-z]+(?:\s+[a-z]+){0,2})\s+(\d{1,3})(?:[,:.\s]+(\d{1,3}))?$/);
  if (!m || !booksNorm?.length) return null;
  const rawBook = m[1].replace(/\s+/g, '');
  const chapter = Math.max(1, Number(m[2]) || 1);
  const verse = m[3] ? Math.max(1, Number(m[3])) : 0;
  const aliasId = EXTRA_BIBLE_ALIASES[rawBook];
  let book = aliasId ? booksNorm.find((b) => b.id === aliasId) : null;
  if (!book) {
    book = booksNorm.find((b) => b.nCompactShort === rawBook || b.nCompactName === rawBook);
  }
  if (!book && rawBook.length >= 3) {
    book = booksNorm.find((b) => b.nCompactName.startsWith(rawBook));
  }
  if (!book) return null;
  return { book, chapter, verse };
}

function searchBibleSync(bibleData, qNorm, terms, variants, maxHits = 6) {
  if (!bibleData || !Array.isArray(bibleData.v)) return [];
  const books = bibleData.books || [];
  const booksNorm = bibleData._nb || [];
  const hits = [];
  const verses = bibleData.v;
  const norms = bibleData._nv || [];

  // 1) Référence directe exacte (ex. « Jn 3, 16 », « Lc 22 », « Ps 50 », « 1 Co 13, 4 »)
  const direct = parseBibleDirectRef(qNorm, booksNorm);
  if (direct) {
    const bIdx = books.findIndex((b) => b[0] === direct.book.id);
    let verseText = '';
    if (bIdx >= 0 && direct.verse > 0) {
      const foundV = verses.find((row) => row[0] === bIdx && row[1] === direct.chapter && row[2] === direct.verse);
      if (foundV) verseText = foundV[3];
    } else if (bIdx >= 0) {
      const foundV = verses.find((row) => row[0] === bIdx && row[1] === direct.chapter);
      if (foundV) verseText = foundV[3];
    }
    if (bIdx >= 0) {
      hits.push({
        bookId: direct.book.id,
        chapter: direct.chapter,
        verse: direct.verse,
        title: `${direct.book.name} ${direct.chapter}${direct.verse ? `, ${direct.verse}` : ''}`,
        snippet: verseText ? truncateAtWord(verseText, 145) : L('Ouvrir ce passage dans la Sainte Bible', 'Open this passage in the Holy Bible', 'Abrir este pasaje en la Santa Biblia'),
        score: 215
      });
    }
  }

  // 2) Match titre de livre (ex: « apocalypse », « évangile selon saint jean »)
  if (!direct) {
    for (let bi = 0; bi < booksNorm.length; bi += 1) {
      const bn = booksNorm[bi];
      const sc = scoreFieldVariants(`${bn.nName} ${bn.nShort}`, variants);
      if (sc > 0) {
        hits.push({
          bookId: bn.id,
          chapter: 1,
          verse: 0,
          title: bn.name,
          snippet: L('Ouvrir le livre dans la Sainte Bible', 'Open book in the Holy Bible', 'Abrir el libro en la Santa Biblia'),
          score: 80 + sc
        });
      }
    }
  }

  // 3) Recherche plein texte dans les versets (frontières de mots strictes)
  if (qNorm.length >= 3 && !direct) {
    for (let i = 0; i < verses.length; i += 1) {
      const sc = scoreFieldVariants(norms[i], variants);
      if (sc > 0) {
        const [bi, ch, vs, txt] = verses[i];
        const b = books[bi] || ['GEN', 'Bible', 'Bible'];
        hits.push({
          bookId: b[0],
          chapter: ch,
          verse: vs,
          title: `${b[1]} ${ch}, ${vs}`,
          snippet: makeSnippet(txt, qNorm, terms),
          score: sc
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, maxHits);
}

function sortAndTrimGroup(id, label, scoredHits, limit) {
  if (!scoredHits.length) return null;
  const lang = getLanguage();
  scoredHits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, lang));
  const topScore = scoredHits[0].score;
  return {
    id,
    label,
    topScore,
    hits: scoredHits.slice(0, limit).map(({ title, subtitle, action }) => ({ title, subtitle, action }))
  };
}

export function filterSearchGroupsByCategory(groups, filterKey = 'all') {
  const allowed = SEARCH_FILTER_GROUP_MAP[filterKey];
  if (!allowed) return groups;
  return groups.filter((g) => allowed.has(g.id));
}

/**
 * Exécute une recherche plein texte complète sur TOUTE l'application.
 * Appelle `onUpdate(groups, { loadingDeep })` immédiatement pour les résultats locaux
 * puis à nouveau dès que les corpus profonds (Imitation, CEC, Bible, Somme, Chants) sont prêts.
 */
export async function runGlobalFullTextSearch({
  query,
  localState,
  classicPrayers = [],
  rosaryGroups = [],
  missalCal = [],
  enabledModules = null,
  isCancelled = () => false,
  onUpdate
}) {
  const isModOn = (key) => (!enabledModules || enabledModules[key] !== false);
  const raw = String(query || '').trim();
  const quotedMatch = raw.match(/^[«"“](.+)[»"”]$/);
  const exactPhraseOnly = Boolean(quotedMatch && quotedMatch[1].trim().length >= 2);
  const qNorm = normalizeQuery(exactPhraseOnly ? quotedMatch[1] : raw);
  if (!qNorm) {
    onUpdate([], { loadingDeep: false, totalHits: 0 });
    return;
  }
  const terms = splitTerms(qNorm);
  const variants = expandQueryVariants(qNorm, exactPhraseOnly);

  const groups = [];

  // 1. Prières personnelles du Carnet
  const myPrayers = [];
  for (const p of localState?.prayers || []) {
    const sc = scoreTitleAndBody(
      normalizeQuery(`${p.title || ''} ${p.folder || ''}`),
      normalizeQuery(`${p.title || ''} ${p.content || ''} ${p.folder || ''}`),
      variants
    );
    if (sc > 0) {
      myPrayers.push({
        score: sc + 15,
        title: p.title || L('Prière sans titre', 'Untitled prayer', 'Oración sin título'),
        subtitle: p.type === 'text' ? makeSnippet(p.content, qNorm, terms) : (p.type === 'pdf' ? L('Document PDF', 'PDF Document', 'Documento PDF') : L('Photo de prière', 'Prayer photo', 'Foto de oración')),
        action: { type: 'prayer', id: p.id }
      });
    }
  }
  const gPrayers = sortAndTrimGroup('prayers', L('Mon carnet de prières', 'My Prayer Notebook', 'Mi cuaderno de oraciones'), myPrayers, 8);
  if (gPrayers) groups.push(gPrayers);

  // 2. Mes neuvaines
  const myNovenas = [];
  for (const n of localState?.novenas || []) {
    const sc = scoreTitleAndBody(
      normalizeQuery(n.title || ''),
      normalizeQuery(`${n.title || ''} ${n.intention || ''}`),
      variants
    );
    if (sc > 0) {
      myNovenas.push({
        score: sc + 12,
        title: n.title || L('Neuvaine', 'Novena', 'Novena'),
        subtitle: n.intention ? makeSnippet(n.intention, qNorm, terms) : L(`${n.totalDays || 9} jours`, `${n.totalDays || 9} days`, `${n.totalDays || 9} días`),
        action: { type: 'novena', id: n.id }
      });
    }
  }
  const gNovenas = sortAndTrimGroup('novenas', L('Mes neuvaines', 'My Novenas', 'Mis novenas'), myNovenas, 6);
  if (gNovenas) groups.push(gNovenas);

  // 3. Mes intentions
  const myIntentions = [];
  for (const it of localState?.intentions || []) {
    const sc = scoreFieldVariants(normalizeQuery(it.text || ''), variants);
    if (sc > 0) {
      myIntentions.push({
        score: sc + 10,
        title: makeSnippet(it.text, qNorm, terms, 120),
        subtitle: L('Ouvrir Mes intentions', 'Open My Intentions', 'Abrir Mis intenciones'),
        action: { type: 'intentions' }
      });
    }
  }
  const gIntentions = sortAndTrimGroup('intentions', L('Mes intentions', 'My Intentions', 'Mis intenciones'), myIntentions, 6);
  if (gIntentions) groups.push(gIntentions);

  // 4. Recueil de prières (base inline + 200 prières de saints)
  const recueilHitsMap = new Map();
  for (const cp of classicPrayers) {
    const tNorm = normalizeQuery(`${cp.title} ${cp.author || ''}`);
    const bNorm = normalizeQuery(`${cp.title} ${cp.section} ${cp.subtitle || ''} ${cp.author || ''} ${cp.content || ''}`);
    const sc = scoreTitleAndBody(tNorm, bNorm, variants);
    if (sc > 0) {
      recueilHitsMap.set(cp.key, {
        score: sc + 12,
        title: cp.title,
        subtitle: `${cp.section}${cp.subtitle ? ` · ${cp.subtitle}` : ''}`,
        action: { type: 'classic', key: cp.key }
      });
    }
  }
  const gRecueilInit = sortAndTrimGroup('recueil', L('Recueil de prières', 'Prayer Treasury', 'Tesoro de oraciones'), Array.from(recueilHitsMap.values()), 8);
  if (gRecueilInit) groups.push(gRecueilInit);

  // 5. Mystères du chapelet
  const rosaryHits = [];
  for (const grp of rosaryGroups) {
    for (const m of grp.mysteries || []) {
      const sc = scoreTitleAndBody(
        normalizeQuery(`${m.title} ${grp.title}`),
        normalizeQuery(`${grp.title} ${m.title} ${m.fruit || ''} ${m.meditation || ''}`),
        variants
      );
      if (sc > 0) {
        rosaryHits.push({
          score: sc,
          title: `${m.title} (${grp.title})`,
          subtitle: makeSnippet(m.meditation || m.fruit || '', qNorm, terms),
          action: { type: 'rosary', groupKey: grp.key }
        });
      }
    }
  }
  const gRosary = sortAndTrimGroup('rosary', L('Chapelet', 'Rosary', 'Rosario'), rosaryHits, 6);
  if (gRosary) groups.push(gRosary);

  // 6. Lectures du jour (calendrier Missel 1962 & Forme ordinaire)
  const missalHits = [];
  for (const row of missalCal) {
    const e = row.entry || {};
    const title = e.t || e.title || e.d || row.iso;
    const extra = [e.d, e.tl, e.saint, Array.isArray(e.cm) ? e.cm.join(' ') : ''].filter(Boolean).join(' ');
    const sc = scoreTitleAndBody(
      normalizeQuery(`${title} ${row.iso}`),
      normalizeQuery(`${title} ${extra} ${row.iso}`),
      variants
    );
    if (sc > 0) {
      missalHits.push({
        score: sc,
        title,
        subtitle: e.d && e.d !== title ? `${row.iso} · ${e.d}` : row.iso,
        action: { type: 'missal', iso: row.iso }
      });
    }
  }
  const gMissal = sortAndTrimGroup('missal', L('Lectures du jour', 'Daily Readings', 'Lecturas del día'), missalHits, 6);
  if (gMissal) groups.push(gMissal);

  groups.sort((a, b) => (b.topScore || 0) - (a.topScore || 0));

  const countTotal = (gs) => gs.reduce((acc, g) => acc + g.hits.length, 0);
  const needDeep = qNorm.length >= 2;
  onUpdate([...groups], { loadingDeep: needDeep, totalHits: countTotal(groups) });

  if (!needDeep || isCancelled()) return;

  // Phase 2 : Index plein texte complet (Core + Polyphonie + Tons psalmodiques + CEC + Bible + Somme théologique)
  const [core, polyIdx, psalmTonesIdx, cec, bibleNt, bibleAt, summaHits] = await Promise.all([
    loadCoreIndex(),
    isModOn('chants') ? loadPolyphonySearchIndex() : Promise.resolve(null),
    isModOn('chants') ? loadPsalmTonesSearchIndex() : Promise.resolve(null),
    isModOn('catechism') ? loadCecIndex() : Promise.resolve(null),
    isModOn('bible') ? loadBiblePart('bibleNt', 'bible-nt.json') : Promise.resolve(null),
    (isModOn('bible') && qNorm.length >= 2) ? loadBiblePart('bibleAt', 'bible-at.json') : Promise.resolve(null),
    (isModOn('summa') && qNorm.length >= 2) ? searchSummaFullText(qNorm, terms, variants, 8) : Promise.resolve([])
  ]);

  if (isCancelled()) return;

  const deepGroups = [...groups];

  // Compléter Recueil de prières avec les 200 prières de saints plein texte
  if (core?.recueilExtra?.length) {
    for (const pr of core.recueilExtra) {
      if (recueilHitsMap.has(pr.key)) continue;
      const sc = scoreTitleAndBody(pr._nt, pr._n, variants);
      if (sc > 0) {
        recueilHitsMap.set(pr.key, {
          score: sc + 10,
          title: pr.title,
          subtitle: `${pr.author || pr.section} · ${makeSnippet(pr.t, qNorm, terms, 100)}`,
          action: { type: 'classic', key: pr.key }
        });
      }
    }
    const gRecueilMerged = sortAndTrimGroup('recueil', L('Recueil de prières', 'Prayer Treasury', 'Tesoro de oraciones'), Array.from(recueilHitsMap.values()), 10);
    const existingIdx = deepGroups.findIndex((g) => g.id === 'recueil');
    if (gRecueilMerged) {
      if (existingIdx >= 0) deepGroups[existingIdx] = gRecueilMerged;
      else deepGroups.push(gRecueilMerged);
    }
  }

  // Imitation de Jésus-Christ (plein texte, 114/119 chapitres)
  if (isModOn('imitation') && core?.imitation?.length) {
    const imHits = [];
    for (const ch of core.imitation) {
      const sc = scoreTitleAndBody(ch._nt, ch._n, variants);
      if (sc > 0) {
        imHits.push({
          score: sc,
          title: L(`Livre ${ch.b}, chap. ${ch.c} — ${ch.title}`, `Book ${ch.b}, ch. ${ch.c} — ${ch.title}`, `Libro ${ch.b}, cap. ${ch.c} — ${ch.title}`),
          subtitle: makeSnippet(ch.t, qNorm, terms),
          action: { type: 'imitation', book: ch.b, chapter: ch.c }
        });
      }
    }
    const gIm = sortAndTrimGroup('imitation', L('Imitation de Jésus-Christ', 'The Imitation of Christ', 'La Imitación de Cristo'), imHits, 8);
    if (gIm) deepGroups.push(gIm);
  }

  // Catéchisme de l'Église catholique (CEC — 2 865 §§ plein texte)
  if (cec) {
    const cecHits = searchCecSync(cec, qNorm, terms, variants, 8).map((h) => ({
      score: h.score,
      title: h.title,
      subtitle: h.snippet,
      action: { type: 'cec', para: h.n }
    }));
    const gCec = sortAndTrimGroup('cec', L('Catéchisme (CEC)', 'Catechism (CCC)', 'Catecismo (CIC)'), cecHits, 8);
    if (gCec) deepGroups.push(gCec);
  }

  // Somme théologique (613 questions / ~3 100 articles plein texte)
  if (summaHits.length) {
    const gSum = sortAndTrimGroup(
      'summa',
      L('Somme théologique (saint Thomas)', 'Summa Theologiae (St. Thomas)', 'Suma Teológica (Santo Tomás)'),
      summaHits.map((h) => ({
        score: h.score,
        title: h.title,
        subtitle: h.subtitle,
        action: { type: 'summa', qid: h.qid, artIdx: h.artIdx }
      })),
      8
    );
    if (gSum) deepGroups.push(gSum);
  }

  // Sainte Bible (NT + AT plein texte + référence directe avec verset)
  const ntHits = searchBibleSync(bibleNt, qNorm, terms, variants, 6);
  const atHits = searchBibleSync(bibleAt, qNorm, terms, variants, 6);
  const bibleSeen = new Set();
  const bibleMerged = [...ntHits, ...atHits]
    .filter((h) => {
      const k = `${h.bookId}:${h.chapter}:${h.verse || 0}`;
      if (bibleSeen.has(k)) return false;
      bibleSeen.add(k);
      return true;
    })
    .map((h) => ({
      score: h.score,
      title: h.title,
      subtitle: h.snippet,
      action: { type: 'bible', bookId: h.bookId, chapter: h.chapter, verse: h.verse || 0 }
    }));
  const gBible = sortAndTrimGroup('bible', L('Sainte Bible', 'Holy Bible', 'Santa Biblia'), bibleMerged, 8);
  if (gBible) deepGroups.push(gBible);

  // La prière (66 textes + 11 guides plein texte)
  if (core) {
    if (isModOn('laPriere')) {
      const lpHits = [];
      for (const g of core.laPriereGuides || []) {
        const sc = scoreTitleAndBody(g._nt, g._n, variants);
        if (sc > 0) {
          lpHits.push({
            score: sc + 6,
            title: L(`Guide : ${g.title}`, `Guide: ${g.title}`, `Guía: ${g.title}`),
            subtitle: g.sub || makeSnippet(g.t, qNorm, terms, 110),
            action: { type: 'lp-guide', id: g.id }
          });
        }
      }
      for (const t of core.laPriereTexts || []) {
        const sc = scoreTitleAndBody(t._nt, t._n, variants);
        if (sc > 0) {
          lpHits.push({
            score: sc,
            title: t.title,
            subtitle: `${t.ref} · ${makeSnippet(t.t, qNorm, terms, 100)}`,
            action: { type: 'lp-text', id: t.id }
          });
        }
      }
      const gLp = sortAndTrimGroup('la-priere', L('La prière & Guides', 'Prayer & Guides', 'La oración y Guías'), lpHits, 8);
      if (gLp) deepGroups.push(gLp);
    }

    // Chants sacrés : Polyphonie + Grégorien classés sur la MÊME échelle de pertinence
    if (isModOn('chants')) {
      const scoredChants = [];
      for (const g of core.gregorian || []) {
        const sc = scoreTitleAndBody(g._nt, g._n, variants);
        if (sc > 0) {
          scoredChants.push({
            score: sc + 14,
            title: g.title,
            subtitle: L(`Grégorien · ${g.cat}`, `Gregorian · ${g.cat}`, `Gregoriano · ${g.cat}`),
            action: { type: 'chant-greg', id: g.id }
          });
        }
      }
      for (const pt of psalmTonesIdx?.items || []) {
        const sc = scoreTitleAndBody(pt._nt, pt._n, variants);
        if (sc > 0) {
          scoredChants.push({
            score: sc + 14,
            title: pt.title,
            subtitle: L(`Grégorien · ${pt.frLabel || pt.category}`, `Gregorian · ${pt.frLabel || pt.category}`, `Gregoriano · ${pt.frLabel || pt.category}`),
            action: { type: 'chant-greg', id: pt.id }
          });
        }
      }
      if (polyIdx && Array.isArray(polyIdx.items)) {
        const items = polyIdx.items;
        const nt = polyIdx._nt || [];
        const nc = polyIdx._nc || [];
        const nf = polyIdx._nf || [];
        for (let i = 0; i < items.length; i += 1) {
          const scFull = scoreFieldVariants(nf[i], variants);
          if (scFull > 0) {
            const scTitleOnly = scoreFieldVariants(nt[i], variants);
            const scTitleComp = scoreFieldVariants(nc[i], variants);
            const r = items[i];
            const incipitClean = r[7] ? truncateAtWord(r[7], 56) : '';
            scoredChants.push({
              score: scTitleOnly * 3 + scTitleComp * 1.2 + scFull,
              title: r[1],
              subtitle: `${r[2]} · ${r[6]}${incipitClean ? L(` · « ${incipitClean} »`, ` · “${incipitClean}”`, ` · «${incipitClean}»`) : ''}`,
              action: { type: 'chant-poly', id: r[0] }
            });
          }
        }
      } else {
        for (const w of core.polyphony || []) {
          const sc = scoreTitleAndBody(w._nt, w._n, variants);
          if (sc > 0) {
            scoredChants.push({
              score: sc,
              title: w.title,
              subtitle: `${w.composer} · ${w.voicing}`,
              action: { type: 'chant-poly', id: w.id }
            });
          }
        }
      }
      const gChants = sortAndTrimGroup('chants', L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados'), scoredChants, 12);
      if (gChants) deepGroups.push(gChants);
    }

    // Missel complet (Ordinaire, Communion, Confession, Messes spéciales, Litanies, 7 Sacrements, Dévotions)
    const missalLibIdx = await loadMissalLibrarySearchIndex().catch(() => null);
    if (!isCancelled() && missalLibIdx && Array.isArray(missalLibIdx.items)) {
      const mlHits = [];
      for (const it of missalLibIdx.items) {
        const sc = scoreTitleAndBody(it._nt, it._n, variants);
        if (sc > 0) {
          mlHits.push({
            score: sc + 10,
            title: it.title,
            subtitle: `${it.group || missalLibIdx.categories?.find((c) => c.id === it.cat)?.label || ''}${it.latinTitle ? ` · ${it.latinTitle}` : ''}`,
            action: { type: 'missal-lib', id: it.id }
          });
        }
      }
      const gMl = sortAndTrimGroup('lectures', L('Missel complet & Sacrements', 'Complete Missal & Sacraments', 'Misal completo y Sacramentos'), mlHits, 8);
      if (gMl) deepGroups.push(gMl);
    }

    // Bréviaire / Prière des Heures
    if (isModOn('breviary')) {
      const brevHits = [];
      for (const b of core.breviary || []) {
        const sc = scoreTitleAndBody(b._nt, b._n, variants);
        if (sc > 0) {
          brevHits.push({
            score: sc + 6,
            title: b.title,
            subtitle: makeSnippet(b.t, qNorm, terms),
            action: { type: 'breviary', hour: b.hour }
          });
        }
      }
      const gBrev = sortAndTrimGroup('breviary', L('Bréviaire · Prière des Heures', 'Breviary · Liturgy of the Hours', 'Breviario · Liturgia de las Horas'), brevHits, 6);
      if (gBrev) deepGroups.push(gBrev);
    }
  }

  // Fallback tolérant aux fautes de frappe (Levenshtein-1) sur les titres si 0 résultat exact
  if (deepGroups.length === 0 && terms.length > 0 && terms.length <= 3) {
    const approxLbl = L('correspondance approchée', 'close match', 'coincidencia aproximada');
    const fuzzyPrayers = [];
    for (const cp of classicPrayers) {
      if (fuzzyMatchesTitle(normalizeQuery(`${cp.title} ${cp.author || ''}`), terms)) {
        fuzzyPrayers.push({
          score: 15,
          title: cp.title,
          subtitle: `${cp.section} · ${approxLbl}`,
          action: { type: 'classic', key: cp.key }
        });
      }
    }
    const gFzP = sortAndTrimGroup('recueil', L('Recueil de prières (proches)', 'Prayer Treasury (close matches)', 'Tesoro de oraciones (aprox.)'), fuzzyPrayers, 6);
    if (gFzP) deepGroups.push(gFzP);

    if (isModOn('chants') && polyIdx && Array.isArray(polyIdx.items)) {
      const fuzzyChants = [];
      for (let i = 0; i < polyIdx.items.length && fuzzyChants.length < 12; i += 1) {
        if (fuzzyMatchesTitle(polyIdx._nc[i], terms)) {
          const r = polyIdx.items[i];
          fuzzyChants.push({
            score: 12,
            title: r[1],
            subtitle: `${r[2]} · ${r[6]} · ${approxLbl}`,
            action: { type: 'chant-poly', id: r[0] }
          });
        }
      }
      const gFzC = sortAndTrimGroup('chants', L('Chants sacrés (proches)', 'Sacred Chants (close matches)', 'Cantos sagrados (aprox.)'), fuzzyChants, 8);
      if (gFzC) deepGroups.push(gFzC);
    }
  }

  deepGroups.sort((a, b) => (b.topScore || 0) - (a.topScore || 0));
  onUpdate(deepGroups, { loadingDeep: false, totalHits: countTotal(deepGroups) });
}
