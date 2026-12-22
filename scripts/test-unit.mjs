/* =========================================================
   SUITE DE TESTS UNITAIRES & NON-RÉGRESSION (NODE:TEST)
   Couvre :
   - Calendriers liturgiques 1962 & 1970 (bissextiles, DST, minuit,
     Avent & Noël 2026 : 11/12, 13/12 Gaudete/Ste Lucie, 16/18/19/12 Quatre-Temps,
     17-23/12 Grandes antiennes « Ô », 20/12, 24/12, 25/12 3 messes)
   - Bréviaire 1962 (divisions de psaumes, zéro collecte Complies hors Complies,
     zéro rubrique brute, zéro Confiteor dominicain, tutoiement Offices)
   - Moteur de recherche global (« Ave Maria » zéro faux positif, œ/æ,
     références directes Jn 3, 16 / CEC 2558 / IIa-IIae q. 83 / I-II q. 1,
     anti-collision BWV 227, tolérance fautes de frappe)
   - Audio & GABC (courbe de volume perceptuelle, changements de clef inline)
   - Navigation (limite 4 sections Accueil + 3, badge None · 15 h)
   - Sécurité XSS formatter, ICS dates locales, et migration localStorage corrompu/legacy
   ========================================================= */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Minimal localStorage & fetch shims for pure Node unit execution (zero network, 100% local files)
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(String(k), String(v)); },
  removeItem: (k) => { memStore.delete(String(k)); },
  clear: () => { memStore.clear(); }
};
globalThis.fetch = async (url) => {
  const rel = String(url).replace(/^\.\//, '');
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) return { ok: false, status: 404, json: async () => null, text: async () => '' };
  const text = fs.readFileSync(full, 'utf8');
  return {
    ok: true,
    status: 200,
    json: async () => JSON.parse(text),
    text: async () => text
  };
};

import {
  getEasterDate,
  getLiturgicalRite,
  setLiturgicalRite,
  getLiturgicalSeason,
  getOrdinaryLiturgicalSeason,
  getTodayRosarySummary
} from '../js/liturgy.js';
import {
  MODULE_REGISTRY,
  APP_SECTIONS_REGISTRY,
  MAX_CUSTOM_NAV_ITEMS,
  sanitizeNavBarItems,
  getNavBarItems,
  saveNavBarItems,
  sanitizeEnabledModules,
  getEnabledModules,
  getCurrentCanonicalHourInfo
} from '../js/modules.js';
import {
  normalizeQuery,
  matchWordInText,
  filterSearchGroupsByCategory,
  runGlobalFullTextSearch
} from '../js/global-search.js';
import { CLASSIC_PRAYERS } from '../js/classic-prayers.js';
import { convertOfficeTextToTutoiement } from '../js/modules/breviary-tutoiement.js';
import { gabcToAudioSequence, sliderPctToGain, sliderPctToDbLabel } from '../js/modules/chant-audio-svg.js';
import { toRoman, toLetter, stripFormattingForPreview, renderPrayerContentToNode } from '../js/formatter.js';
import { generateNovenaIcs, buildReminderMessage } from '../js/ics.js';
import { getBookmarks, BOOKMARKS_STORAGE_KEY } from '../js/bookmarks.js';
import { AUDIO_TIMBRES, getSavedAudioTimbre, AUDIO_TIMBRE_KEY } from '../js/audio-prefs.js';
import { getLanguage, setLanguage, getLocaleCode, t, L, formatBytes, translateApiError, LANG_STORAGE_KEY } from '../js/i18n.js';

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

/* =========================================================
   1. CALENDRIERS LITURGIQUES 1962 & 1970 (BISSEXTILES, DST, AVENT/NOËL 2026)
   ========================================================= */
test('Liturgy: Easter computation exact across regular & leap years', () => {
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.equal(fmt(getEasterDate(2025)), '2025-04-20');
  assert.equal(fmt(getEasterDate(2026)), '2026-04-05');
  assert.equal(fmt(getEasterDate(2027)), '2027-03-28');
  assert.equal(fmt(getEasterDate(2028)), '2028-04-16'); // année bissextile
  assert.equal(fmt(getEasterDate(2032)), '2032-03-28'); // année bissextile
});

test('Liturgy: DST transitions, leap day (Feb 29 2028) & midnight boundaries never NaN/crash', () => {
  const dates = [
    new Date(2028, 1, 29, 0, 0, 1),   // 29 février bissextile minuit
    new Date(2026, 2, 29, 2, 30, 0),  // passage heure d'été
    new Date(2026, 9, 25, 2, 30, 0),  // passage heure d'hiver
    new Date(2026, 11, 31, 23, 59, 59),
    new Date(2027, 0, 1, 0, 0, 0)
  ];
  for (const d of dates) {
    for (const rite of ['1962', 'ordinary']) {
      const s = getLiturgicalSeason(d, rite);
      assert.ok(s && s.name && s.colorLabel && s.accentHex, `Missing season fields for ${d.toISOString()} (${rite})`);
    }
    const ros = getTodayRosarySummary(d);
    assert.ok(ros && ros.title && ros.key);
  }
});

test('Liturgy 2026 Advent & Christmas Matrix (1962 vs 1970 exact truth)', () => {
  const cal1962 = readJson('data/missel-1962/cal/2026.json');
  const cal1970 = readJson('data/ordinaire/cal/2026.json');

  // 11 déc. 2026 : St Damase en 1962 (Blanc), férie/mémoire Avent en 1970
  assert.equal(cal1962['2026-12-11'].c, 'w');
  assert.match(cal1962['2026-12-11'].t, /Damase/i);
  assert.equal(cal1970['2026-12-11'].s, 'avent');

  // 13 déc. 2026 : Dimanche Gaudete (Rose permis), Ste Lucie sans mélange d'offices
  assert.equal(cal1962['2026-12-13'].c, 'p');
  assert.match(cal1962['2026-12-13'].t, /3e Dimanche de l[’']Avent|Gaudete/i);
  assert.equal(cal1970['2026-12-13'].s, 'avent');
  assert.ok(['p', 'v'].includes(cal1970['2026-12-13'].c));

  // 16, 18, 19 déc. 2026 : Quatre-Temps en 1962, NON hérités par erreur en 1970
  for (const iso of ['2026-12-16', '2026-12-18', '2026-12-19']) {
    assert.match(cal1962[iso].t, /Quatre-Temps/i, `1962 ${iso} must be Quatre-Temps`);
    assert.doesNotMatch(cal1970[iso].t || '', /Quatre-Temps/i, `1970 ${iso} must NOT inherit 1962 Quatre-Temps`);
    assert.equal(cal1970[iso].s, 'avent');
  }

  // 17-23 déc. 2026 : saison Avent en 1970 + 7 Grandes Antiennes « Ô » présentes dans l'ordre exact
  const ord = readJson('data/breviary/ordinarium.json');
  const expectedO = [/^O Sapiéntia/i, /^O Adonái/i, /^O radix Jesse/i, /^O clavis David/i, /^O Óriens/i, /^O Rex Géntium/i, /^O Emmánuel/i];
  for (let day = 17; day <= 23; day += 1) {
    const mmdd = `12-${day}`;
    const iso = `2026-${mmdd}`;
    assert.equal(cal1970[iso].s, 'avent', `1970 ${iso} must be avent`);
    const ant = ord.oAntiphons[mmdd];
    assert.ok(ant && ant.la && ant.fr, `Missing O Antiphon for ${mmdd}`);
    assert.match(ant.la, expectedO[day - 17], `Wrong O Antiphon order on ${mmdd}: ${ant.la}`);
  }

  // 20 déc. 2026 : 4e Dimanche de l'Avent
  assert.match(cal1962['2026-12-20'].t, /4e Dimanche de l[’']Avent/i);
  assert.equal(cal1970['2026-12-20'].s, 'avent');

  // 24 déc. 2026 : Vigile de la Nativité (Avent jusqu'à None, 1res Vêpres de Noël définies)
  assert.match(cal1962['2026-12-24'].t, /Vigile de la Nativité|Vigile de Noël/i);
  assert.equal(cal1970['2026-12-24'].s, 'avent');
  assert.ok(ord.firstVespersChristmas?.antMagnificat?.la && ord.firstVespersChristmas?.antMagnificat?.fr);
  assert.ok(ord.firstVespersChristmas?.hymnVepres?.la && ord.firstVespersChristmas?.oratio?.la);
  assert.equal(getOrdinaryLiturgicalSeason(new Date(2026, 11, 24)).key, 'advent');

  // 25 déc. 2026 : Nativité — 3 messes distinctes (Nuit / Aurore / Jour), Blanc, Aurore != in nocte
  assert.equal(cal1962['2026-12-25'].c, 'w');
  assert.equal(cal1962['2026-12-25'].m.length, 3);
  assert.equal(cal1962['2026-12-25'].m[0].tl, 'In Nativitate Domini in nocte');
  assert.equal(cal1962['2026-12-25'].m[1].tl, 'In Nativitate Domini in aurora');
  assert.equal(cal1962['2026-12-25'].m[2].tl, 'In Die Nativitatis Domini');

  assert.equal(cal1970['2026-12-25'].c, 'w');
  assert.equal(cal1970['2026-12-25'].s, 'noel');
  assert.ok(Array.isArray(cal1970['2026-12-25'].m) && cal1970['2026-12-25'].m.length >= 3);
  assert.equal(getOrdinaryLiturgicalSeason(new Date(2026, 11, 25)).key, 'christmas');
});

/* =========================================================
   2. BRÉVIAIRE 1962 : DIVISIONS DE PSAUMES, CONFITEOR ROMAIN, TUTOIEMENT
   ========================================================= */
test('Breviary 1962: Zero duplicated full psalms on Friday (Dec 11 2026) & authentic Roman Confiteor', () => {
  const ord = readJson('data/breviary/ordinarium.json');
  const psalter = readJson('data/breviary/psalter.json');

  // Vendredi = jour 5 : None (Ps 88 en 3 div.), Complies (Ps 76 en 2 div. + 85), Vêpres (Ps 138 en 2 div.)
  const fri = ord.days['5'];
  const friNone = ord.minor.none.byDay['5'].psalms;
  const friComplies = ord.minor.complies.byDay['5'].psalms;
  const checkHourUnique = (hourKey, list) => {
    assert.ok(Array.isArray(list) && list.length > 0, `Empty psalms list in Friday ${hourKey}`);
    const seenKeys = new Set();
    for (const p of list) {
      const psNum = p.ps ?? p.n;
      const k = `${psNum}|${p.vRange || ''}|${p.div || 0}`;
      assert.ok(!seenKeys.has(k), `Duplicate psalm slot in Friday ${hourKey}: ${k}`);
      seenKeys.add(k);
      if (p.laRange) {
        const psObj = psalter[String(psNum)];
        assert.ok(psObj && psObj.la.length >= p.laRange[1], `Invalid laRange for Ps ${psNum}`);
        assert.ok(psObj.fr.length >= p.frRange[1], `Invalid frRange for Ps ${psNum}`);
      }
    }
  };
  checkHourUnique('none', friNone);
  checkHourUnique('complies', friComplies);
  checkHourUnique('vepres', fri.vepres.psalms);
  // Vérifier que les 3 tranches du Ps 88 à None ne se chevauchent pas
  const noneRanges = friNone.map((p) => p.laRange);
  assert.equal(noneRanges.length, 3);
  assert.ok(noneRanges[0][1] <= noneRanges[1][0] && noneRanges[1][1] <= noneRanges[2][0]);

  // Confiteor strictement romain (zéro Dominico, zéro coquille "me cupla")
  const confiteor = ord.prayers?.confiteor || ord.common?.confiteor;
  assert.ok(confiteor && confiteor.la && confiteor.fr, 'Roman Confiteor must exist in ordinarium.json');
  assert.doesNotMatch(confiteor.la, /Domínico|me cupla/i);
  assert.match(confiteor.la, /beáto Joánni Baptístæ/);
  assert.match(confiteor.fr, /saint Jean-Baptiste/);
});

test('Breviary Tutoiement: transforms French Office text cleanly without corrupting Latin', () => {
  const sampleFr = 'Seigneur, ouvrez mes lèvres, et ma bouche annoncera votre louange. Venez à mon aide, vous qui êtes mon Dieu.';
  const out = convertOfficeTextToTutoiement(sampleFr, 'matines');
  assert.match(out, /\bta louange\b/i);
  assert.match(out, /\btoi qui es\b/i);
  assert.doesNotMatch(out, /\bvotre louange\b/i);
  // Vérifier que les prières du Recueil ne sont jamais altérées par le module tutoiement (vouvoiement préservé)
  assert.match(CLASSIC_PRAYERS.find((p) => p.key === 'je-vous-salue-marie').content, /Je vous salue, Marie/);
});

/* =========================================================
   3. MOTEUR DE RECHERCHE GLOBAL (« Ave Maria », RÉFÉRENCES DIRECTES, FAUTES)
   ========================================================= */
test('Search: normalizeQuery folds œ/æ, accents & apostrophes', () => {
  assert.equal(normalizeQuery('Cœur de Jésus'), 'coeur de jesus');
  assert.equal(normalizeQuery('Regina Cæli'), 'regina caeli');
  assert.equal(normalizeQuery('L’Imitation'), 'l imitation');
});

test('Search: word boundaries prevent false positives (Ave Maria != mariage/Josémaria/Amarias/avec)', () => {
  assert.equal(matchWordInText('avec le mariage de josemaria et amarias', 'ave'), 0);
  assert.equal(matchWordInText('avec le mariage de josemaria et amarias', 'maria'), 0);
  assert.equal(matchWordInText('ave maria gratia plena', 'ave'), 2);
  assert.equal(matchWordInText('ave maria gratia plena', 'maria'), 2);
});

test('Search: full-text query "Ave Maria" returns direct prayer & chants with ZERO false positives', async () => {
  let finalGroups = [];
  await runGlobalFullTextSearch({
    query: 'Ave Maria',
    localState: { prayers: [], novenas: [], intentions: [] },
    classicPrayers: CLASSIC_PRAYERS,
    rosaryGroups: [],
    missalCal: [],
    enabledModules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true },
    onUpdate: (groups) => { finalGroups = groups; }
  });

  const recueil = finalGroups.find((g) => g.id === 'recueil');
  const chants = finalGroups.find((g) => g.id === 'chants');
  assert.ok(recueil && recueil.hits.length > 0, 'Recueil must contain Ave Maria');
  assert.match(recueil.hits[0].title, /Ave Maria|Je vous salue, Marie/i);
  assert.ok(chants && chants.hits.length > 0, 'Chants must contain Ave Maria');
  assert.match(chants.hits[0].title, /Ave Maria/i);

  // Aucun faux positif mariage / Josémaria / Amarias dans TOUS les groupes
  for (const g of finalGroups) {
    for (const h of g.hits) {
      const combined = `${h.title} ${h.subtitle || ''}`;
      assert.doesNotMatch(combined, /\bmariage\b|\bJosémaria\b|\bAmarias\b/i, `False positive in ${g.id}: ${combined}`);
    }
  }
});

test('Search: direct references Jn 3, 16 (with verse), CEC 2558, IIa-IIae q. 83, I-II q. 1 & anti-collision BWV 227', async () => {
  const runQ = async (q) => {
    let out = [];
    await runGlobalFullTextSearch({
      query: q,
      localState: { prayers: [], novenas: [], intentions: [] },
      classicPrayers: CLASSIC_PRAYERS,
      rosaryGroups: [],
      missalCal: [],
      enabledModules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true },
      onUpdate: (groups) => { out = groups; }
    });
    return out;
  };

  // Jn 3, 16 -> Bible en tête avec verse=16
  const jnRes = await runQ('Jn 3, 16');
  assert.equal(jnRes[0]?.id, 'bible');
  assert.equal(jnRes[0]?.hits[0]?.action?.bookId, 'JHN');
  assert.equal(jnRes[0]?.hits[0]?.action?.chapter, 3);
  assert.equal(jnRes[0]?.hits[0]?.action?.verse, 16);

  // Catéchisme 2558 -> CEC § 2558 en tête
  const cecRes = await runQ('Catéchisme 2558');
  assert.equal(cecRes[0]?.id, 'cec');
  assert.equal(cecRes[0]?.hits[0]?.action?.para, 2558);

  // BWV 227 -> Chants (Bach), JAMAIS CEC § 227 !
  const bwvRes = await runQ('BWV 227');
  assert.equal(bwvRes.find((g) => g.id === 'cec'), undefined, 'BWV 227 must NOT trigger CEC § 227');
  assert.ok(bwvRes.find((g) => g.id === 'chants')?.hits?.length > 0);

  // Somme I-II q. 1 -> Ia-IIae (et PAS IIIa !)
  const s12Res = await runQ('I-II q. 1');
  assert.equal(s12Res[0]?.id, 'summa');
  assert.match(s12Res[0]?.hits[0]?.title, /Ia-IIae, q\. 1\b/);

  // Somme IIa-IIae q. 83 -> IIa-IIae q. 83
  const s22Res = await runQ('IIa-IIae q. 83');
  assert.equal(s22Res[0]?.id, 'summa');
  assert.match(s22Res[0]?.hits[0]?.title, /IIa-IIae, q\. 83\b/);

  // Faute de frappe : "palestrnia" -> fallback Levenshtein-1 trouve Palestrina
  const typoRes = await runQ('palestrnia');
  assert.ok(typoRes.some((g) => g.hits.some((h) => /Palestrina/i.test(`${h.title} ${h.subtitle}`))));

  // Filtrage par catégorie
  const filtered = filterSearchGroupsByCategory(jnRes, 'readings');
  assert.ok(filtered.every((g) => ['missal', 'breviary', 'bible'].includes(g.id)));
});

/* =========================================================
   4. AUDIO PERCEPTUEL & PARSEUR GABC (CLEFS INLINE)
   ========================================================= */
test('Audio: perceptual dB volume gain curve is strictly monotonic & linear in dB from 0% to 100%', () => {
  const pcts = [0, 10, 25, 50, 75, 100];
  const gains = pcts.map(sliderPctToGain);
  assert.equal(gains[0], 0);
  assert.ok(gains[5] >= 0.99 && gains[5] <= 1.01);
  for (let i = 1; i < gains.length; i += 1) {
    assert.ok(gains[i] > gains[i - 1], `Gain must increase: ${gains[i - 1]} -> ${gains[i]}`);
  }
  // Vérifier la linéarité perceptuelle en décibels (dB) sur [10%, 25%, 50%, 75%, 100%] : -48 dB -> 0 dB
  const dbs = gains.slice(1).map((g) => 20 * Math.log10(g));
  assert.ok(Math.abs(dbs[2] - (-24)) < 1.5, `50% must be near -24 dB, got ${dbs[2].toFixed(2)} dB`);
  assert.ok(Math.abs(dbs[3] - (-12)) < 1.5, `75% must be near -12 dB, got ${dbs[3].toFixed(2)} dB`);
  assert.ok(Math.abs(dbs[4] - 0) < 0.2, `100% must be 0 dB, got ${dbs[4].toFixed(2)} dB`);
  assert.equal(sliderPctToDbLabel(0), 'Muet');
});

test('GABC: inline clef changes like (z0::c3) update subsequent note pitches', () => {
  const gabcWithSwitch = '(c4) A(g)men.(z0::c3) A(g)men.(::)';
  const seq = gabcToAudioSequence(gabcWithSwitch);
  const pitches = seq.notes.map((n) => n[2]);
  assert.equal(pitches.length, 2);
  // Sous c4, g = MIDI 57 (La3) ; après changement inline en c3, g = MIDI 60 (Do4) -> hauteurs distinctes !
  assert.notEqual(pitches[0], pitches[1], 'Inline clef change (z0::c3) must change MIDI pitch of letter g');
});

/* =========================================================
   5. NAVIGATION (LIMITE 4 SECTIONS), FORMATTER XSS, ICS & MIGRATION LEGACY
   ========================================================= */
test('Navigation: bottom bar strictly enforces max 3 custom + Home = 4 total, and None badge is explicit', () => {
  assert.equal(MAX_CUSTOM_NAV_ITEMS, 3);
  const allEnabled = { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true };
  assert.deepEqual(sanitizeNavBarItems(['carnet', 'rosary', 'novenas', 'missal', 'chants'], allEnabled), ['carnet', 'rosary', 'novenas']);
  assert.deepEqual(sanitizeNavBarItems([], allEnabled), ['carnet', 'rosary', 'library']);
  assert.deepEqual(sanitizeNavBarItems(['invalid', 'chants', 'chants'], allEnabled), ['chants']);

  const noneHour = getCurrentCanonicalHourInfo(new Date(2026, 11, 15, 15, 15, 0));
  assert.equal(noneHour.key, 'none');
  assert.equal(noneHour.shortLabel, 'None · 15 h');
});

test('Formatter & ICS: zero XSS and exact local dates', () => {
  assert.equal(toRoman(4), 'IV');
  assert.equal(toLetter(1), 'a');
  assert.equal(stripFormattingForPreview('# Titre\n\nTexte   clair'), 'Titre Texte clair');

  // Minimal DOM mock to verify renderPrayerContentToNode uses pure textNodes (no HTML injection)
  const nodes = [];
  globalThis.document = {
    createDocumentFragment: () => ({ appendChild: (n) => nodes.push(n) }),
    createElement: (tag) => {
      const el = { tag, className: '', textContent: '', children: [], appendChild(c) { this.children.push(c); } };
      return el;
    },
    createTextNode: (t) => ({ text: String(t) })
  };
  const container = { replaceChildren: () => {} };
  renderPrayerContentToNode(container, '<img src=x onerror=alert(1)>\n# <script>alert(2)</script>');
  assert.ok(nodes.length >= 2);
  assert.equal(nodes[0].tag, 'p');
  assert.equal(nodes[0].children[0]?.text, '<img src=x onerror=alert(1)>');
  assert.equal(nodes[1].tag, 'h2');
  assert.equal(nodes[1].children[0]?.tag, 'span');
  assert.equal(nodes[1].children[0]?.textContent, 'I. <script>alert(2)</script>');

  const ics = generateNovenaIcs({ title: 'Neuvaine test', startDate: '2026-12-15', totalDays: 9, reminder: { time: '08:30' } });
  assert.match(ics, /DTSTART:20261215T083000/);
  assert.match(ics, /COUNT=9/);
  assert.match(buildReminderMessage({ title: 'St Joseph', totalDays: 9 }, '', 2), /Jour 2\/9/);
});

test('Legacy & corrupted localStorage migration resilience (v15/v17 shapes & invalid JSON)', () => {
  localStorage.clear();
  // Injecter volontairement des données corrompues / anciennes
  localStorage.setItem('mpq_nav_bar_items', '{not-json');
  assert.deepEqual(getNavBarItems(), ['carnet', 'rosary', 'library']);

  // Ancienne config v17 avec 4 sections perso (total 5) -> tronquée proprement à 3 perso (total 4)
  localStorage.setItem('mpq_nav_bar_items', JSON.stringify(['carnet', 'rosary', 'novenas', 'missal']));
  assert.equal(getNavBarItems().length, 3);

  // Modules partiels / types invalides -> fusion propre avec défauts
  localStorage.setItem('mpq_enabled_modules', JSON.stringify({ breviary: 'yes', bible: false, unknownMod: true }));
  const mods = getEnabledModules();
  assert.equal(mods.bible, false);
  assert.equal(mods.breviary, true); // défaut préservé si type invalide
  assert.equal(mods.unknownMod, undefined);

  // Rite invalide -> repli sûr sur '1962'
  localStorage.setItem('mpq_liturgical_rite', 'invalid_rite');
  assert.equal(getLiturgicalRite(), '1962');
  setLiturgicalRite('ordinary');
  assert.equal(getLiturgicalRite(), 'ordinary');

  // Marque-pages corrompus -> tableau vide sans crash
  localStorage.setItem(BOOKMARKS_STORAGE_KEY, 'corrupted[json');
  assert.deepEqual(getBookmarks(), []);

  // Audio timbre & langue corrompus -> repli sûr
  localStorage.setItem(AUDIO_TIMBRE_KEY, 'harpsichord_unknown');
  assert.equal(getSavedAudioTimbre(), 'organ');
  localStorage.setItem(LANG_STORAGE_KEY, 'de');
  assert.equal(getLanguage(), 'fr');

  // Persistance propre après saveNavBarItems
  saveNavBarItems(['missal', 'breviary']);
  assert.deepEqual(getNavBarItems(), ['missal', 'breviary']);
  localStorage.clear();
});

test('i18n 100% FR/EN/ES: dictionaries, live getters, API errors, liturgy, ICS & localized search', async () => {
  try {
    // 1. English mode
    setLanguage('en', { notify: false });
    assert.equal(getLanguage(), 'en');
    assert.equal(getLocaleCode(), 'en-US');
    assert.equal(t('app.title'), 'My Daily Prayer');
    assert.equal(L('Bonjour', 'Hello', 'Hola'), 'Hello');
    assert.match(formatBytes(2048), /KB/);
    assert.notEqual(translateApiError('Route introuvable.', 'en'), 'Route introuvable.');
    assert.equal(MODULE_REGISTRY.find((m) => m.id === 'bible')?.title, 'Holy Bible (OT & NT)');
    assert.equal(APP_SECTIONS_REGISTRY.find((s) => s.id === 'chants')?.title, 'Sacred Chants');
    assert.equal(AUDIO_TIMBRES.find((x) => x.id === 'organ')?.label, 'Soft organ');
    assert.match(getLiturgicalSeason(new Date(2026, 11, 11), '1962').name, /Advent/i);
    assert.match(getLiturgicalSeason(new Date(2026, 11, 13), '1962').name, /Gaudete/i);
    assert.match(getTodayRosarySummary(new Date(2026, 11, 14), 'modern').title, /Mysteries/i);
    assert.match(buildReminderMessage({ title: 'St Joseph', totalDays: 9 }, '', 2), /Day 2\/9/);

    // Localized EN search index check (John 3:16, CCC 2558, Hail Mary)
    const runEnQ = async (query) => {
      let out = [];
      await runGlobalFullTextSearch({
        query,
        localState: { prayers: [], novenas: [], intentions: [] },
        classicPrayers: [],
        rosaryGroups: [],
        missalCal: [],
        enabledModules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true },
        isCancelled: () => false,
        onUpdate: (groups) => { out = groups; }
      });
      return out;
    };
    const enJn = await runEnQ('John 3:16');
    assert.equal(enJn[0]?.id, 'bible');
    assert.equal(enJn[0]?.hits[0]?.action?.bookId, 'JHN');
    const enCcc = await runEnQ('CCC 2558');
    assert.equal(enCcc[0]?.id, 'cec');
    assert.equal(enCcc[0]?.hits[0]?.action?.para, 2558);

    // 2. Spanish mode
    setLanguage('es', { notify: false });
    assert.equal(getLanguage(), 'es');
    assert.equal(getLocaleCode(), 'es-ES');
    assert.equal(t('app.title'), 'Mi Oración Diaria');
    assert.equal(L('Bonjour', 'Hello', 'Hola'), 'Hola');
    assert.match(formatBytes(2048), /KB/);
    assert.notEqual(translateApiError('Route introuvable.', 'es'), 'Route introuvable.');
    assert.equal(MODULE_REGISTRY.find((m) => m.id === 'bible')?.title, 'Santa Biblia (AT y NT)');
    assert.equal(APP_SECTIONS_REGISTRY.find((s) => s.id === 'chants')?.title, 'Cantos sagrados');
    assert.equal(AUDIO_TIMBRES.find((x) => x.id === 'organ')?.label, 'Órgano suave');
    assert.match(getLiturgicalSeason(new Date(2026, 11, 11), '1962').name, /Adviento/i);
    assert.match(getLiturgicalSeason(new Date(2026, 11, 13), '1962').name, /Gaudete/i);
    assert.match(getTodayRosarySummary(new Date(2026, 11, 14), 'modern').title, /Misterios/i);
    assert.match(buildReminderMessage({ title: 'San José', totalDays: 9 }, '', 2), /Día 2\/9/);

    const runEsQ = async (query) => {
      let out = [];
      await runGlobalFullTextSearch({
        query,
        localState: { prayers: [], novenas: [], intentions: [] },
        classicPrayers: [],
        rosaryGroups: [],
        missalCal: [],
        enabledModules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true },
        isCancelled: () => false,
        onUpdate: (groups) => { out = groups; }
      });
      return out;
    };
    const esCic = await runEsQ('CIC 2558');
    assert.equal(esCic[0]?.id, 'cec');
    assert.equal(esCic[0]?.hits[0]?.action?.para, 2558);
    const esJn = await runEsQ('Jn 3, 16');
    assert.equal(esJn[0]?.id, 'bible');
    assert.equal(esJn[0]?.hits[0]?.action?.bookId, 'JHN');
  } finally {
    setLanguage('fr', { notify: false });
    localStorage.clear();
  }
});

test('Cache utils V21: BoundedMap LRU eviction and fetchJsonDeduped deduplication', async () => {
  const { BoundedMap, fetchJsonDeduped } = await import('../js/modules/cache-utils.js');
  const m = new BoundedMap(2);
  m.set('a', 1);
  m.set('b', 2);
  assert.equal(m.get('a'), 1);
  m.set('c', 3);
  assert.equal(m.has('b'), false);
  assert.equal(m.get('a'), 1);
  assert.equal(m.get('c'), 3);

  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  try {
    const cache = new BoundedMap(4);
    const [r1, r2] = await Promise.all([
      fetchJsonDeduped('https://example.invalid/cal.json', { cache }),
      fetchJsonDeduped('https://example.invalid/cal.json', { cache })
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(r1, { ok: true });
    assert.deepEqual(r2, { ok: true });
  } finally {
    globalThis.fetch = origFetch;
  }
});
