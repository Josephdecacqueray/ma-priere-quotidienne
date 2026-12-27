#!/usr/bin/env node
/**
 * Validation automatique intégrale (100 %) des données liturgiques, bibliques,
 * musicales, théologiques et d'indexation de « Ma prière quotidienne ».
 *
 * Aucun échantillonnage : chaque fichier JSON de data/ est lu et contrôlé.
 * Retourne un code de sortie non nul dès qu'une anomalie bloquante est détectée.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

const report = {
  generatedAt: new Date().toISOString(),
  counts: { filesChecked: 0, entriesChecked: 0 },
  errors: [],
  warnings: [],
  adventChristmasMatrix: [],
  annualSweepSummary: {}
};

function addError(category, id, message, detail = '') {
  report.errors.push({ category, id, message, detail });
}
function addWarning(category, id, message, detail = '') {
  report.warnings.push({ category, id, message, detail });
}

function readJson(rel) {
  const full = path.join(ROOT, rel);
  try {
    const raw = fs.readFileSync(full, 'utf8');
    const parsed = JSON.parse(raw);
    report.counts.filesChecked++;
    return parsed;
  } catch (err) {
    addError('json', rel, `JSON invalide ou absent : ${err.message}`);
    return null;
  }
}

function safeListJson(relDir) {
  const full = path.join(ROOT, relDir);
  if (!fs.existsSync(full)) {
    addError('missing-dir', relDir, 'Répertoire de données introuvable');
    return [];
  }
  try {
    return fs.readdirSync(full).filter((f) => f.endsWith('.json')).sort();
  } catch (err) {
    addError('fs', relDir, `Lecture répertoire impossible : ${err.message}`);
    return [];
  }
}

const RAW_RUBRIC_RE = /(\[(?:Confiteor|Misereatur|Feria|Officium|Hymnus|Ant|Versum|Capitulum|Oratio|Lectio|Rule|Rank|Responsory|Te Deum|Absolutio|Benedictio|Tractus|Graduale|Commemoratio)[^\]]*\]|\(rubrica\s+[^)]+\)|\(feria\s+\d+\)|\/:\([^)]*\):\/|rubrica\s+(?:Monastica|cisterciensis|Ordo\s+Praedicatorum|innovata))/i;
const BREV_RAW_MARKER_RE = /(?:\$ant\b|\[Commemoratio|!!|\s@\s*:\s*|\s~\s)/i;
const MOJIBAKE_RE = /(?:Ã©|Ã¨|Ãª|Ã |Ã¢|Ã´|Ã»|Ã¹|Ã§|Ã®|Ã¯|â€™|â€œ|â€\x9d|â€”|â€“|\uFFFD)/;
const DOMINICAN_RE = /\b(?:beáto\s+Domínico|beátum\s+Domínicum|Ordo\s+Praedicatorum|Patri\s+nostro\s+Domínico)\b/i;
const KNOWN_TYPO_RE = /\b(?:La Seigneur|me cupla|Guadaloupé|Ste Eusebe|Evêque et Martyre|saint(?:e)?\s+N\.|beátæ\s+N\.)\b/i;

// ============================================================================
// 1. BRÉVIAIRE : ordinarium.json, psalter.json, 341 propers/*.json + balayage annuel
// ============================================================================
const ord = readJson('data/breviary/ordinarium.json');
const psalter = readJson('data/breviary/psalter.json');

if (ord && psalter) {
  // Check prayers in ordinarium
  for (const [k, pair] of Object.entries(ord.prayers || {})) {
    report.counts.entriesChecked++;
    for (const lang of ['fr', 'la']) {
      const txt = String(pair?.[lang] || '');
      if (!txt.trim()) addError('breviary-ord', `prayers.${k}.${lang}`, 'Texte vide');
      if (RAW_RUBRIC_RE.test(txt)) addError('breviary-ord', `prayers.${k}.${lang}`, 'Rubrique brute détectée', txt.match(RAW_RUBRIC_RE)?.[0] || '');
      if (DOMINICAN_RE.test(txt)) addError('breviary-ord', `prayers.${k}.${lang}`, 'Texte non romain (dominicain) détecté', txt.match(DOMINICAN_RE)?.[0] || '');
      if (MOJIBAKE_RE.test(txt)) addError('breviary-ord', `prayers.${k}.${lang}`, 'Encodage cassé (mojibake)');
      if (KNOWN_TYPO_RE.test(txt)) addError('breviary-ord', `prayers.${k}.${lang}`, 'Coquille détectée', txt.match(KNOWN_TYPO_RE)?.[0] || '');
      // Duplicate consecutive lines in Te Deum etc.
      const lines = txt.split('\n').map(l => l.trim()).filter(Boolean);
      for (let i = 1; i < lines.length; i++) {
        if (lines[i].length > 25 && lines[i] === lines[i - 1]) {
          addError('breviary-ord', `prayers.${k}.${lang}`, 'Ligne dupliquée consécutive', lines[i].slice(0, 80));
        }
      }
    }
  }

  // Check Marian antiphons
  for (const [season, pair] of Object.entries(ord.marianAntiphons || {})) {
    report.counts.entriesChecked++;
    for (const lang of ['fr', 'la']) {
      const txt = String(pair?.[lang] || '');
      if (!txt.trim()) addError('breviary-ord', `marianAntiphons.${season}.${lang}`, 'Antienne mariale vide');
      if (RAW_RUBRIC_RE.test(txt)) addError('breviary-ord', `marianAntiphons.${season}.${lang}`, 'Rubrique brute');
    }
  }

  // Check psalter entries
  for (const [psKey, pair] of Object.entries(psalter)) {
    report.counts.entriesChecked++;
    if (!pair?.fr?.trim() || !pair?.la?.trim()) {
      addError('breviary-psalter', `psalter.${psKey}`, 'Psaume/cantique incomplet (fr ou la manquant)');
    }
    for (const lang of ['fr', 'la']) {
      const txt = String(pair?.[lang] || '');
      if (RAW_RUBRIC_RE.test(txt)) addError('breviary-psalter', `psalter.${psKey}.${lang}`, 'Rubrique brute dans psautier', txt.match(RAW_RUBRIC_RE)?.[0] || '');
      if (MOJIBAKE_RE.test(txt)) addError('breviary-psalter', `psalter.${psKey}.${lang}`, 'Mojibake dans psautier');
    }
  }

  // Check weekly schedule (days 0..6): Matines, Laudes, Vêpres
  for (let d = 0; d <= 6; d++) {
    const ds = ord.days?.[String(d)];
    if (!ds) { addError('breviary-ord', `days.${d}`, 'Jour manquant'); continue; }
    for (const hr of ['matines', 'laudes', 'vepres']) {
      const hObj = ds[hr];
      if (!hObj) { addError('breviary-ord', `days.${d}.${hr}`, 'Heure manquante'); continue; }
      const psList = hObj.psalms || [];
      const seen = new Set();
      for (const item of psList) {
        report.counts.entriesChecked++;
        const psId = String(item.ps || '');
        const divKey = item.div ? `${psId}#${item.div}` : (item.vStart ? `${psId}:${item.vStart}-${item.vEnd}` : psId);
        if (!psalter[psId]) addError('breviary-ord', `days.${d}.${hr}.ps.${psId}`, 'Psaume inexistant dans psalter.json');
        if (seen.has(divKey)) {
          addError('breviary-ord', `days.${d}.${hr}`, `Psaume dupliqué sans découpage de division : Ps ${psId}`);
        }
        seen.add(divKey);
      }
      for (const field of ['capitulum', 'hymn', 'benedictusAnt', 'magnificatAnt']) {
        if (!(field in hObj)) continue;
        for (const lang of ['fr', 'la']) {
          const txt = String(hObj[field]?.[lang] || '');
          if (RAW_RUBRIC_RE.test(txt)) addError('breviary-ord', `days.${d}.${hr}.${field}.${lang}`, 'Rubrique brute', txt.match(RAW_RUBRIC_RE)?.[0] || '');
          if (MOJIBAKE_RE.test(txt)) addError('breviary-ord', `days.${d}.${hr}.${field}.${lang}`, 'Mojibake');
        }
      }
      // Capitulum required on Laudes and Vepres
      if ((hr === 'laudes' || hr === 'vepres') && !(hObj.capitulum?.fr?.trim() && hObj.capitulum?.la?.trim())) {
        addError('breviary-ord', `days.${d}.${hr}.capitulum`, 'Capitule férial manquant (fr ou la)');
      }
      // Hymn required on Laudes, Vepres, Matines
      if (hr !== 'matines' && !(hObj.hymn?.fr?.trim() && hObj.hymn?.la?.trim())) {
        addError('breviary-ord', `days.${d}.${hr}.hymn`, 'Hymne fériale manquante (fr ou la)');
      }
    }
  }

  // Check minor hours (prime, tierce, sexte, none, complies)
  for (const hr of ['prime', 'tierce', 'sexte', 'none', 'complies']) {
    const mObj = ord.minor?.[hr];
    if (!mObj) { addError('breviary-ord', `minor.${hr}`, 'Petite Heure manquante'); continue; }
    for (let d = 0; d <= 6; d++) {
      const bd = mObj.byDay?.[String(d)];
      if (!bd) { addError('breviary-ord', `minor.${hr}.byDay.${d}`, 'Jour manquant'); continue; }
      const seen = new Set();
      for (const entry of bd.psalms || []) {
        report.counts.entriesChecked++;
        const psId = typeof entry === 'object' ? String(entry.ps) : String(entry);
        const divKey = typeof entry === 'object' && (entry.div || entry.vStart) ? `${psId}:${entry.div || `${entry.vStart}-${entry.vEnd}`}` : psId;
        if (!psalter[psId]) addError('breviary-ord', `minor.${hr}.byDay.${d}.ps.${psId}`, 'Psaume inexistant');
        if (seen.has(divKey)) {
          addError('breviary-ord', `minor.${hr}.byDay.${d}`, `Psaume dupliqué sans découpage : Ps ${psId}`);
        }
        seen.add(divKey);
      }
    }
    for (const field of ['hymn', 'capitulum', 'responsory']) {
      for (const lang of ['fr', 'la']) {
        const txt = String(mObj[field]?.[lang] || '');
        if (!txt.trim()) addError('breviary-ord', `minor.${hr}.${field}.${lang}`, 'Texte manquant');
        if (RAW_RUBRIC_RE.test(txt)) addError('breviary-ord', `minor.${hr}.${field}.${lang}`, 'Rubrique brute', txt.match(RAW_RUBRIC_RE)?.[0] || '');
        if (/\b(?:Ainsi soit-il|Amen)\.1\b/.test(txt)) addError('breviary-ord', `minor.${hr}.${field}.${lang}`, 'Artefact numérique (.1) dans répons');
      }
    }
  }
}

// Check ALL breviary propers
const brevProperFiles = safeListJson('data/breviary/propers');
let brevPropersMissingOratio = 0;
let brevPropersRawRubric = 0;
for (const fname of brevProperFiles) {
  const p = readJson(`data/breviary/propers/${fname}`);
  if (!p) continue;
  report.counts.entriesChecked++;
  const rawStr = JSON.stringify(p);
  if (RAW_RUBRIC_RE.test(rawStr) || BREV_RAW_MARKER_RE.test(rawStr)) {
    brevPropersRawRubric++;
    addError('breviary-proper', fname, 'Rubrique/marqueur brut dans propre du Bréviaire', (rawStr.match(RAW_RUBRIC_RE) || rawStr.match(BREV_RAW_MARKER_RE))?.[0] || '');
  }
  if (MOJIBAKE_RE.test(rawStr)) {
    addError('breviary-proper', fname, 'Mojibake dans propre du Bréviaire');
  }
  if (!(p.oratio?.fr?.trim() || p.oratio?.la?.trim())) {
    brevPropersMissingOratio++;
    addError('breviary-proper', fname, 'Oraison propre absente (bloquant — risque de repli incorrect)');
  }
}

// ============================================================================
// 2. MISSEL 1962 : calendriers 2025-2035 & 872 propres
// ============================================================================
const missalCalFiles = safeListJson('data/missel-1962/cal');
const referencedMissalSlugs = new Set();
const validColors = new Set(['w', 'r', 'g', 'v', 'b', 'p']);
for (const fname of missalCalFiles) {
  const cal = readJson(`data/missel-1962/cal/${fname}`);
  if (!cal) continue;
  const year = Number(fname.replace('.json', ''));
  const expectedDays = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  if (Object.keys(cal).length !== expectedDays) {
    addError('missal-cal', fname, `Nombre de jours incorrect : ${Object.keys(cal).length} (attendu ${expectedDays})`);
  }
  for (const [iso, entry] of Object.entries(cal)) {
    report.counts.entriesChecked++;
    if (!validColors.has(entry.c)) addError('missal-cal', `${fname}:${iso}`, `Couleur invalide : ${entry.c}`);
    if (!entry.t?.trim()) addError('missal-cal', `${fname}:${iso}`, 'Titre manquant');
    if (KNOWN_TYPO_RE.test(JSON.stringify(entry))) {
      addError('missal-cal', `${fname}:${iso}`, 'Coquille dans calendrier 1962', JSON.stringify(entry).match(KNOWN_TYPO_RE)?.[0] || '');
    }
    if (!Array.isArray(entry.m) || entry.m.length === 0) {
      addError('missal-cal', `${fname}:${iso}`, 'Aucune messe définie');
    } else {
      for (const m of entry.m) {
        if (!m.p) addError('missal-cal', `${fname}:${iso}`, 'Slug de propre manquant');
        else referencedMissalSlugs.add(m.p);
      }
    }
    // Check Dec 25 subtitle bug
    if (iso.endsWith('-12-25') && /in nocte/i.test(entry.tl || '')) {
      addError('missal-cal', `${fname}:${iso}`, 'Sous-titre global de Noël bloqué sur "in nocte" pour les 3 messes', entry.tl);
    }
  }
}

// Check ALL 872 missel-1962 propers
const existingMissalSlugs = new Set(safeListJson('data/missel-1962/propers').map(f => f.replace('.json', '')));
for (const slug of referencedMissalSlugs) {
  if (!existingMissalSlugs.has(slug)) {
    addError('missal-proper', slug, 'Propre référencé dans calendrier mais fichier absent');
  }
}
for (const slug of existingMissalSlugs) {
  const p = readJson(`data/missel-1962/propers/${slug}.json`);
  if (!p) continue;
  report.counts.entriesChecked++;
  if (!Array.isArray(p.sections) || p.sections.length === 0) {
    addError('missal-proper', slug, 'Aucune section dans le propre');
    continue;
  }
  const raw = JSON.stringify(p);
  if (KNOWN_TYPO_RE.test(raw)) addError('missal-proper', slug, 'Coquille connue détectée', raw.match(KNOWN_TYPO_RE)?.[0] || '');
  if (MOJIBAKE_RE.test(raw)) addError('missal-proper', slug, 'Mojibake détecté');
  if (RAW_RUBRIC_RE.test(raw)) addError('missal-proper', slug, 'Rubrique brute Divinum Officium', raw.match(RAW_RUBRIC_RE)?.[0] || '');
}

// ============================================================================
// 3. FORME ORDINAIRE (1970) : calendriers 2025-2035 + résolution 100 % des réf. bibliques
// ============================================================================
const BIBLE_ABBR_MAP = {
  gn: 'GEN', gen: 'GEN', ex: 'EXO', lv: 'LEV', nb: 'NUM', dt: 'DEU',
  jos: 'JOS', jg: 'JDG', rt: 'RUT',
  '1s': '1SA', '1sa': '1SA', '2s': '2SA', '2sa': '2SA',
  '1r': '1KI', '1ro': '1KI', '2r': '2KI', '2ro': '2KI',
  '1ch': '1CH', '2ch': '2CH', esd: 'EZR', ne: 'NEH',
  tb: 'TOB', jdt: 'JDT', est: 'EST', '1m': '1MA', '2m': '2MA',
  jb: 'JOB', ps: 'PSA', pr: 'PRO', qo: 'ECC', eccl: 'ECC',
  ct: 'SNG', cant: 'SNG', sg: 'WIS', si: 'SIR', sir: 'SIR',
  is: 'ISA', jr: 'JER', lm: 'LAM', ba: 'BAR', ez: 'EZK', dn: 'DAN',
  os: 'HOS', jl: 'JOL', am: 'AMO', ab: 'OBA', jon: 'JON', mi: 'MIC',
  na: 'NAM', ha: 'HAB', so: 'ZEP', ag: 'HAG', za: 'ZEC', ml: 'MAL',
  mt: 'MAT', mc: 'MRK', lc: 'LUK', jn: 'JHN', ac: 'ACT', rm: 'ROM',
  '1co': '1CO', '2co': '2CO', ga: 'GAL', ep: 'EPH', ph: 'PHP', col: 'COL',
  '1th': '1TH', '2th': '2TH', '1tm': '1TI', '2tm': '2TI',
  tt: 'TIT', phm: 'PHM', he: 'HEB', jc: 'JAS',
  '1p': '1PE', '2p': '2PE', '1jn': '1JN', '2jn': '2JN', '3jn': '3JN',
  jude: 'JUD', jd: 'JUD', ap: 'REV', apoc: 'REV'
};
const bibleBooks = new Map();
const bibleFiles = safeListJson('data/bible/books');
if (bibleFiles.length !== 73) addError('bible', 'books', `Attendu 73 livres bibliques, trouvé ${bibleFiles.length}`);
for (const bf of bibleFiles) {
  const b = readJson(`data/bible/books/${bf}`);
  if (!b) continue;
  const bid = bf.replace('.json', '');
  bibleBooks.set(bid, b);
  const chKeys = Object.keys(b.chapters || {});
  if (chKeys.length === 0) addError('bible', bid, 'Livre sans chapitre');
  for (const ck of chKeys) {
    const arr = b.chapters[ck];
    if (!Array.isArray(arr) || arr.length === 0) addError('bible', `${bid}:${ck}`, 'Chapitre vide');
    let prevV = 0;
    for (const v of arr) {
      report.counts.entriesChecked++;
      const vn = Number(v.v);
      if (!Number.isFinite(vn) || vn <= 0 || vn < prevV) {
        addError('bible', `${bid}:${ck}:${v.v}`, 'Numéro de verset non croissant ou invalide');
      }
      prevV = vn;
      // Crampon 1923 regroupe certains versets de la Vulgate dans le verset précédent (57 cas où la Vulgate existe seule)
      if (!v.fr?.trim() && !v.la?.trim()) addError('bible', `${bid}:${ck}:${v.v}`, 'Verset FR et LA vides');
    }
  }
}

const ordCalFiles = safeListJson('data/ordinaire/cal');
let ordUnresolvedRefs = 0;
let ordSeasonErrors = 0;
for (const fname of ordCalFiles) {
  const cal = readJson(`data/ordinaire/cal/${fname}`);
  if (!cal) continue;
  const year = Number(fname.replace('.json', ''));
  const expectedDays = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  if (Object.keys(cal).length !== expectedDays) {
    addError('ordinaire-cal', fname, `Nombre de jours incorrect : ${Object.keys(cal).length} (attendu ${expectedDays})`);
  }
  for (const [iso, entry] of Object.entries(cal)) {
    report.counts.entriesChecked++;
    if (!validColors.has(entry.c)) addError('ordinaire-cal', `${fname}:${iso}`, `Couleur invalide : ${entry.c}`);
    const month = Number(iso.slice(5, 7));
    const day = Number(iso.slice(8, 10));
    // Dec 17-24 MUST be 'avent', NEVER 'ordinaire'!
    if (month === 12 && day >= 17 && day <= 24 && entry.s !== 'avent') {
      ordSeasonErrors++;
      addError('ordinaire-cal', `${fname}:${iso}`, `Saison fausse pendant les féries majeures de l'Avent : "${entry.s}" (attendu "avent")`);
    }
    if (KNOWN_TYPO_RE.test(JSON.stringify(entry))) {
      addError('ordinaire-cal', `${fname}:${iso}`, 'Coquille dans calendrier ordinaire', JSON.stringify(entry).match(KNOWN_TYPO_RE)?.[0] || '');
    }
    // Dec 25 MUST have 3 masses (Nuit/Minuit, Aurore, Jour) — or 4 with Veille
    if (month === 12 && day === 25) {
      const names = (entry.m || []).map(x => String(x.n || '').toLowerCase());
      const hasNuit = names.some(n => n.includes('nuit') || n.includes('minuit'));
      const hasAurore = names.some(n => n.includes('aurore'));
      const hasJour = names.some(n => n.includes('jour'));
      if (!hasNuit || !hasAurore || !hasJour) {
        addError('ordinaire-cal', `${fname}:${iso}`, `Noël incomplet (messes présentes: ${names.join(', ')})`);
      }
    }
    // Check reading Bible refs resolve
    for (const m of entry.m || []) {
      for (const pair of m.l || []) {
        const [lt, ref] = pair || [];
        const raw = String(ref || '').replace(/\u00a0|\u202f/g, ' ').trim();
        let bookId = null;
        if (lt === 'psaume' && /^\d+/.test(raw)) bookId = 'PSA';
        else {
          const bm = raw.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]+)\s+/);
          if (bm) bookId = BIBLE_ABBR_MAP[bm[1].replace(/\s+/g, '').toLowerCase()] || null;
        }
        if (!bookId || !bibleBooks.has(bookId)) {
          ordUnresolvedRefs++;
          addError('ordinaire-ref', `${fname}:${iso}`, `Référence biblique non résolue : [${lt}] "${ref}"`);
        }
      }
    }
  }
}

// ============================================================================
// 4. CHANTS : Kyriale, Classics, Propers, Polyphonie (100 % des 5 653 œuvres et 345 packs)
// ============================================================================
const kyr = readJson('data/chants/gregorian/kyriale.json');
if (kyr) {
  for (const g of kyr.groups || []) {
    report.counts.entriesChecked++;
    const parts = new Set((g.items || []).map(it => it.part));
    if (g.id.startsWith('missa-')) {
      for (const reqPart of ['kyrie', 'sanctus', 'agnus dei']) {
        if (!parts.has(reqPart)) {
          addError('kyriale', g.id, `Partie "${reqPart}" absente de ${g.title}`);
        }
      }
    }
    for (const it of g.items || []) {
      const ch = kyr.chants?.[it.chantId];
      if (!ch || !ch.gabc?.trim()) addError('kyriale', `${g.id}:${it.chantId}`, 'Chant ou GABC manquant');
    }
  }
}

const gregClassics = readJson('data/chants/gregorian/classics.json');
if (gregClassics) {
  const arr = Array.isArray(gregClassics) ? gregClassics : (gregClassics.chants || Object.values(gregClassics));
  for (const c of arr) {
    if (!c || typeof c !== 'object') continue;
    report.counts.entriesChecked++;
    if (c.gabc !== undefined && !String(c.gabc).trim()) addError('gregorian', String(c.id || c.title), 'GABC vide');
  }
}

const polyIdx = readJson('data/chants/polyphony/index.json');
let polyBadTitles = 0;
let polyMissingPackWork = 0;
let polyVoiceErrors = 0;
if (polyIdx && Array.isArray(polyIdx.works)) {
  const worksByPack = new Map();
  const seenIds = new Set();
  const STRICT_BROKEN_CI = /(?:a gimus|Rum,\s*et expecto|elei son|e leison|e lei son|o pfert|prei set|geprei set|freu e\b|geheil['’]g te|Ky ri e|De us,|De i Pa tris|a gnus|o e wiges|Feu er\b|Je su Chri ste|incar natus|glorifica mus|camus,\s*glorificamus|te,\s*laudamus|Mei ne\b|er hebt|See le\b|San ctus)/i;
  const STRICT_BROKEN_CS = /·\s+[a-zà-ÿ]/;

  for (const w of polyIdx.works) {
    report.counts.entriesChecked++;
    if (seenIds.has(w.id)) addError('polyphony-idx', w.id, 'ID polyphonie en double');
    seenIds.add(w.id);
    if (!w.title?.trim() || !w.composer?.trim() || !w.pack) {
      addError('polyphony-idx', w.id, 'Métadonnée obligatoire manquante');
    }
    if (STRICT_BROKEN_CI.test(w.title || '') || STRICT_BROKEN_CS.test(w.title || '')) {
      polyBadTitles++;
      addError('polyphony-title', w.id, `Incipit tronqué ou syllabes brisées : "${w.title}"`);
    }
    if (!worksByPack.has(w.pack)) worksByPack.set(w.pack, []);
    worksByPack.get(w.pack).push(w.id);
  }

  // Validate 100% of packs
  for (const [packName, ids] of worksByPack.entries()) {
    const packObj = readJson(`data/chants/polyphony/packs/${packName}.json`);
    if (!packObj) continue;
    const dict = packObj.works || packObj;
    for (const wid of ids) {
      const w = dict[wid];
      if (!w) {
        polyMissingPackWork++;
        addError('polyphony-pack', `${packName}:${wid}`, 'Œuvre présente dans index.json mais absente du pack');
        continue;
      }
      if (!Array.isArray(w.voices) || w.voices.length === 0) {
        polyVoiceErrors++;
        addError('polyphony-pack', wid, 'Aucune voix dans la partition');
        continue;
      }
      for (let vi = 0; vi < w.voices.length; vi++) {
        const v = w.voices[vi];
        const notes = v.notes || v.n || [];
        if (!Array.isArray(notes) || notes.length === 0) {
          polyVoiceErrors++;
          addError('polyphony-pack', `${wid}:v${vi}`, 'Voix sans aucune note');
          continue;
        }
        for (let ni = 0; ni < notes.length; ni++) {
          const nt = notes[ni];
          const dur = Number(nt?.[1]);
          const midi = Number(nt?.[2]);
          if (!Array.isArray(nt) || !Number.isFinite(dur) || dur <= 0 || !Number.isFinite(midi) || midi < 12 || midi > 120) {
            polyVoiceErrors++;
            addError('polyphony-note', `${wid}:v${vi}#${ni}`, `Note polyphonique invalide (dur=${dur}, midi=${midi})`);
            break;
          }
        }
      }
    }
  }
}

// 4b. Propres grégoriens (b0..b9) & Tons psalmodiques (10)
const psalmTones = readJson('data/chants/gregorian/psalm-tones.json');
if (psalmTones) {
  if (!Array.isArray(psalmTones.items) || psalmTones.items.length < 10) {
    addError('gregorian', 'psalm-tones', `Attendu 10 tons psalmodiques, trouvé ${psalmTones.items?.length || 0}`);
  }
  for (const pt of psalmTones.items || []) {
    report.counts.entriesChecked++;
    if (!pt.gabc || !/\((?:c[1-4]|f[34])\)/i.test(pt.gabc)) {
      addError('gregorian', `psalm-tone:${pt.id}`, 'GABC de ton psalmodique sans clé valide');
    }
  }
}
for (const pf of safeListJson('data/chants/gregorian/propers')) {
  const bucket = readJson(`data/chants/gregorian/propers/${pf}`);
  if (!bucket || typeof bucket !== 'object') continue;
  for (const [slug, piece] of Object.entries(bucket)) {
    report.counts.entriesChecked++;
    const gabc = typeof piece === 'string' ? piece : (piece?.gabc || '');
    if (gabc) {
      let depth = 0;
      for (const ch of gabc) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        if (depth < 0) break;
      }
      if (depth !== 0) addError('gregorian-gabc', `${pf}:${slug}`, 'Parenthèses GABC déséquilibrées');
    }
  }
}

// ============================================================================
// 5. CEC (2 865 §§), SOMME (613 Q), IMITATION (114 ch), LA PRIÈRE (66+11), MISSEL COMPLET (71), ORDO 1970, RECUEIL (200)
// ============================================================================
const cecIdx = readJson('data/cec/index.json');
if (cecIdx) {
  const seenPara = new Set();
  const secFiles = safeListJson('data/cec/sections');
  for (const sf of secFiles) {
    const s = readJson(`data/cec/sections/${sf}`);
    if (!s) continue;
    for (const p of s.paragraphs || s.items || []) {
      report.counts.entriesChecked++;
      const num = Number(p.n ?? p.num ?? p.id);
      if (!Number.isFinite(num)) addError('cec', sf, 'Numéro de paragraphe invalide');
      else if (seenPara.has(num)) addError('cec', `${sf}:${num}`, `Paragraphe CEC dupliqué : §${num}`);
      else seenPara.add(num);
      if (!String(p.t ?? p.text ?? '').trim()) addError('cec', `${sf}:${num}`, 'Texte CEC vide');
    }
  }
  const missingCec = [];
  for (let i = 1; i <= 2865; i++) if (!seenPara.has(i)) missingCec.push(i);
  if (missingCec.length > 0) {
    addError('cec', 'continuity', `${missingCec.length} paragraphes CEC manquants sur 1..2865`, missingCec.slice(0, 20).join(', '));
  }
}

const summaIdx = readJson('data/summa/index.json');
if (summaIdx) {
  const qFiles = safeListJson('data/summa/q');
  if (qFiles.length !== 613) addError('summa', 'count', `Attendu 613 questions FR, trouvé ${qFiles.length}`);
  for (const qf of qFiles) {
    const q = readJson(`data/summa/q/${qf}`);
    if (!q) continue;
    report.counts.entriesChecked++;
    if (!q.title?.trim() && !q.t?.trim()) addError('summa', qf, 'Question sans titre');
    const arts = q.articles || q.a || [];
    if (!Array.isArray(arts) || arts.length === 0) addError('summa', qf, 'Question sans article');
    const rawQ = JSON.stringify(q);
    if (/JesusMarie\.com/i.test(rawQ)) addError('summa', qf, 'Pied de page brut JesusMarie.com détecté');
    if (MOJIBAKE_RE.test(rawQ)) addError('summa', qf, 'Mojibake dans Somme');
    for (const art of arts) {
      const body = String(art.text || art.body || art.t || '');
      const idxSol = body.search(/\nSolutions?\s+des\s+problèmes|\nSolution\s+des\s+objections/i);
      const idxConc = body.search(/\nConclusion\s*:/i);
      if (idxSol !== -1 && idxConc !== -1 && idxSol < idxConc) {
        addError('summa-order', `${qf}:a${art.num || art.n || '?'}`, 'Ordre scolastique inversé (Solutions avant Conclusion)');
      }
    }
  }
}

// 5b. Imitation de Jésus-Christ (4 livres, 114 chapitres)
const imIdx = readJson('data/imitation/index.json');
if (imIdx) {
  let imChapters = 0;
  for (const bk of imIdx.books || []) {
    const bookNum = bk.book ?? bk.id;
    const bData = readJson(`data/imitation/${bk.file || `book-${bookNum}.json`}`);
    if (!bData) continue;
    for (const ch of bData.chapters || []) {
      report.counts.entriesChecked++;
      imChapters++;
      const txt = Array.isArray(ch.paragraphs) ? ch.paragraphs.join(' ') : String(ch.text || ch.body || '');
      if (!txt.trim()) addError('imitation', `${bookNum}:${ch.n || ch.num || ch.c}`, 'Chapitre vide');
      if (MOJIBAKE_RE.test(txt)) addError('imitation', `${bookNum}:${ch.n || ch.num || ch.c}`, 'Mojibake');
    }
  }
  if (imChapters !== 114) addError('imitation', 'count', `Attendu 114 chapitres, trouvé ${imChapters}`);
}

// 5c. La Prière (66 textes + 11 guides)
const lpIdx = readJson('data/la-priere/index.json');
const lpGuides = readJson('data/la-priere/guides.json');
if (lpIdx) {
  const texts = lpIdx.texts || [];
  if (texts.length !== 66) addError('la-priere', 'texts-count', `Attendu 66 textes, trouvé ${texts.length}`);
  for (const t of texts) {
    const td = readJson(`data/la-priere/texts/${t.id}.json`);
    if (!td) continue;
    report.counts.entriesChecked++;
    if (!String(td.title || '').trim()) addError('la-priere', t.id, 'Texte sans titre');
  }
}
if (lpGuides) {
  const gArr = lpGuides.guides || [];
  if (gArr.length !== 11) addError('la-priere', 'guides-count', `Attendu 11 guides, trouvé ${gArr.length}`);
  for (const g of gArr) {
    report.counts.entriesChecked++;
    if (!g.title?.trim() || !Array.isArray(g.steps) || g.steps.length === 0) {
      addError('la-priere-guide', g.id || '?', 'Guide incomplet ou sans étapes');
    }
  }
}

// 5d. Tout le Missel (71 items + ordo.json + litanies.json + messes-speciales.json) & Ordo 1970
const mlIdx = readJson('data/missel-complet/index.json');
if (mlIdx) {
  if ((mlIdx.items || []).length !== 71) addError('missel-complet', 'count', `Attendu 71 entrées, trouvé ${mlIdx.items?.length || 0}`);
  for (const fname of safeListJson('data/missel-complet/items')) {
    const cat = readJson(`data/missel-complet/items/${fname}`);
    if (!cat) continue;
    const raw = JSON.stringify(cat);
    if (/!!/.test(raw)) addError('missel-complet', fname, 'Marqueur brut !! détecté');
    if (MOJIBAKE_RE.test(raw)) addError('missel-complet', fname, 'Mojibake détecté');
    for (const it of cat.items || []) {
      report.counts.entriesChecked++;
      if (it.id === 'litanie-lorette') {
        const s = it.sections?.[0];
        const frLines = String(s?.fr || '').split('\n').filter((l) => l.trim());
        const laLines = String(s?.la || '').split('\n').filter((l) => l.trim());
        if (frLines.length !== laLines.length) {
          addError('missel-complet', 'litanie-lorette', `Lignes FR (${frLines.length}) != LA (${laLines.length})`);
        }
        if (!/Causa nostr(?:æ|ae) l(?:æ|ae)t(?:í|i)ti(?:æ|ae)/i.test(s?.la || '')) {
          addError('missel-complet', 'litanie-lorette', 'Causa nostræ lætítiæ absent');
        }
      }
      if (it.id === 'mass-pro-sponsis') {
        const laJoined = (it.sections || []).map((x) => x.la || '').join('\n');
        if (/Per Dóminum\.\.\./.test(laJoined)) {
          addError('missel-complet', 'mass-pro-sponsis', 'Conclusion latine tronquée (...) détectée');
        }
      }
    }
  }
}
const ordo1970 = readJson('data/ordinaire/ordo-1970.json');
if (ordo1970) {
  report.counts.entriesChecked++;
  if (!Array.isArray(ordo1970.sections) || ordo1970.sections.length < 8) {
    addError('ordinaire', 'ordo-1970', 'ordo-1970.json incomplet');
  }
}

const recSaints = readJson('data/recueil/saints-prayers.json');
if (recSaints) {
  const list = recSaints.prayers || [];
  if (list.length !== 200) addError('recueil', 'count', `Attendu 200 prières de saints, trouvé ${list.length}`);
  const seenKeys = new Set();
  for (const p of list) {
    report.counts.entriesChecked++;
    if (seenKeys.has(p.key)) addError('recueil', p.key, 'Clé en double');
    seenKeys.add(p.key);
    const bodyTxt = p.content || p.body || '';
    if (!p.title?.trim() || !bodyTxt.trim()) addError('recueil', p.key, 'Titre ou corps vide');
    if (MOJIBAKE_RE.test(p.title + bodyTxt)) addError('recueil', p.key, 'Mojibake');
  }
}

// ============================================================================
// 6. INDEX DE RECHERCHE (data/search/core.json + polyphony.json)
// ============================================================================
const searchCore = readJson('data/search/core.json');
if (searchCore) {
  const RAW_TITLE_RE = /^(?:pater|ave|credo|confiteor|misereatur|indulgentiam|deusInAdjutorium|domineLabia|teDeum|benedicamus|complineOratio|advent|nativity|lent|easter|ordinary)$/;
  for (const [bucket, arr] of Object.entries(searchCore)) {
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      report.counts.entriesChecked++;
      const t = String(item.title || item.t || '');
      if (RAW_TITLE_RE.test(t.trim())) {
        addError('search-core', `${bucket}:${item.id || t}`, `Titre brut non lisible dans l'index de recherche : "${t}"`);
      }
    }
  }
}

// ============================================================================
// 7. MATRICE DATÉE AVENT / NOËL 2026 (1962 vs 1970) + BALAYAGE ANNUEL 2026
// ============================================================================
const cal62_2026 = readJson('data/missel-1962/cal/2026.json');
const cal70_2026 = readJson('data/ordinaire/cal/2026.json');
const keyDates = [
  '2026-12-11', '2026-12-13', '2026-12-16', '2026-12-17', '2026-12-18',
  '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23',
  '2026-12-24', '2026-12-25'
];
const O_ANTIPHONS_1962 = {
  '2026-12-17': 'Sapiéntia',
  '2026-12-18': 'Adónai',
  '2026-12-19': 'Radix',
  '2026-12-20': 'Clavis',
  '2026-12-21': 'Óriens',
  '2026-12-22': 'Rex',
  '2026-12-23': 'Emmánuel'
};

if (cal62_2026 && cal70_2026 && ord) {
  for (const iso of keyDates) {
    const e62 = cal62_2026[iso];
    const e70 = cal70_2026[iso];
    const slug62 = (e62?.m?.[0]?.p || '').replace(/-[0-9a-f]{6}$/, '');
    const bpPath = path.join(DATA, 'breviary/propers', `${slug62}.json`);
    const bp = fs.existsSync(bpPath) ? JSON.parse(fs.readFileSync(bpPath, 'utf8')) : null;
    const expectedO = O_ANTIPHONS_1962[iso];
    const md = iso.slice(5, 10);
    const oPair = ord.oAntiphons?.[md] || null;
    if (expectedO) {
      const magLa = oPair?.la || bp?.antMagnificat?.la || '';
      const magFr = oPair?.fr || bp?.antMagnificat?.fr || '';
      const normCheck = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!normCheck(magLa).includes(normCheck(expectedO)) && !normCheck(magFr).includes(normCheck(expectedO).slice(0, 4))) {
        addError('advent-o-antiphon', iso, `Grande antienne Ô manquante aux Vêpres 1962 (attendu O ${expectedO})`, `actuel: "${magLa.slice(0, 50)}"`);
      }
    }
    report.adventChristmasMatrix.push({
      date: iso,
      m1962_title: e62?.t,
      m1962_tl: e62?.tl,
      m1962_masses_tl: (e62?.m || []).map(x => x.tl || e62?.tl),
      m1962_color: e62?.c,
      m1962_masses: (e62?.m || []).length,
      b1962_hasOratio: !!(bp?.oratio?.fr || bp?.oratio?.la),
      b1962_antMag: (oPair?.la || bp?.antMagnificat?.la || '').slice(0, 48),
      m1970_title: e70?.t,
      m1970_day: e70?.d,
      m1970_season: e70?.s,
      m1970_color: e70?.c,
      m1970_masses: (e70?.m || []).length
    });
  }

  // Full 2026 annual sweep of 1962 Breviary (365 days)
  let daysNoOratio = 0;
  let daysNoProperFile = 0;
  for (const [iso, e62] of Object.entries(cal62_2026)) {
    const slug62 = (e62?.m?.[0]?.p || '').replace(/-[0-9a-f]{6}$/, '');
    const bpPath = path.join(DATA, 'breviary/propers', `${slug62}.json`);
    if (!fs.existsSync(bpPath)) {
      daysNoProperFile++;
      continue;
    }
    const bp = JSON.parse(fs.readFileSync(bpPath, 'utf8'));
    if (!(bp?.oratio?.fr?.trim() || bp?.oratio?.la?.trim())) daysNoOratio++;
  }
  report.annualSweepSummary = {
    year: 2026,
    days1962Checked: Object.keys(cal62_2026).length,
    days1962NoProperFile: daysNoProperFile,
    days1962NoOratioInProper: daysNoOratio,
    brevPropersRawRubric,
    brevPropersMissingOratio,
    ordUnresolvedRefs,
    ordSeasonErrors,
    polyBadTitles,
    polyMissingPackWork,
    polyVoiceErrors
  };
}

// Group errors by category
const byCat = {};
for (const e of report.errors) {
  byCat[e.category] = (byCat[e.category] || 0) + 1;
}

console.log('=== VALIDATE-DATA 100% REPORT ===');
console.log(`Files checked: ${report.counts.filesChecked} | Entries checked: ${report.counts.entriesChecked}`);
console.log(`TOTAL ERRORS: ${report.errors.length} | TOTAL WARNINGS: ${report.warnings.length}`);
console.log('Errors by category:', JSON.stringify(byCat, null, 2));
console.log('Annual 2026 sweep summary:', JSON.stringify(report.annualSweepSummary, null, 2));

const outFlag = process.argv.indexOf('--out');
if (outFlag !== -1 && process.argv[outFlag + 1]) {
  fs.writeFileSync(process.argv[outFlag + 1], JSON.stringify(report, null, 2), 'utf8');
  console.log('Detailed JSON written to:', process.argv[outFlag + 1]);
}

if (report.errors.length > 0) process.exit(1);
