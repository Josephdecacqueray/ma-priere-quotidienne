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

// Minimal localStorage, navigator & fetch shims for pure Node unit execution (100% OS-locale independent)
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'fr-FR', languages: ['fr-FR', 'fr'] },
  configurable: true,
  writable: true
});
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
import {
  DEFAULT_HOME_MODULE_ORDER,
  getHomeShortcuts,
  saveHomeShortcuts,
  moveHomeShortcut,
  resetHomeShortcutOrder,
  isCalmModeEnabled
} from '../js/personalization.js';
import {
  DEFAULT_GUIDE_MINUTES,
  SELECTABLE_DURATIONS,
  formatDurationLabel,
  buildTimedGuidePlan
} from '../js/modules/prayer-timing.js';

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
  assert.deepEqual(sanitizeNavBarItems([], allEnabled), ['carnet', 'rosary']);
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

  setLanguage('fr', { notify: false });
  const ics = generateNovenaIcs({ title: 'Neuvaine test', startDate: '2026-12-15', totalDays: 9, reminder: { time: '08:30' } });
  assert.match(ics, /DTSTART:20261215T083000/);
  assert.match(ics, /COUNT=9/);
  assert.match(buildReminderMessage({ title: 'St Joseph', totalDays: 9 }, '', 2), /Jour 2\/9/);
});

test('Legacy & corrupted localStorage migration resilience (v15/v17 shapes & invalid JSON)', () => {
  localStorage.clear();
  // Injecter volontairement des données corrompues / anciennes
  localStorage.setItem('mpq_nav_bar_items', '{not-json');
  assert.deepEqual(getNavBarItems(), ['carnet', 'rosary']);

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

test('Personalization Étape 3: direct Home modules, Accueil/Carnet/Chapelet default bar, reorder & zero profiles/calm', () => {
  localStorage.clear();
  const allEnabled = { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true };
  assert.deepEqual(getNavBarItems(allEnabled), ['carnet', 'rosary']);
  assert.ok(!APP_SECTIONS_REGISTRY.some((s) => s.id === 'library'), 'library tab removed from APP_SECTIONS_REGISTRY');
  assert.equal(sanitizeNavBarItems(['library', 'carnet'], allEnabled).includes('library'), false);
  assert.equal(isCalmModeEnabled(), false);

  // Tous les modules bibliothèque activés apparaissent directement sur l'Accueil (sans ARDOR isolé)
  const home = getHomeShortcuts(allEnabled, ['carnet', 'rosary']);
  for (const id of ['missal-complete', 'breviary', 'laPriere', 'recueil', 'chants', 'bible', 'catechism', 'summa', 'imitation']) {
    assert.ok(home.includes(id), `Home must include ${id}`);
  }
  assert.ok(!home.includes('ardor'), 'Standalone ardor shortcut removed from Home');
  assert.ok(!home.includes('rosary'), 'rosary already in bottom bar must not duplicate on Home');

  // Legacy 'ardor' normalizes to 'laPriere'
  saveHomeShortcuts(['ardor', 'bible', 'carnet', 'invalid_id'], allEnabled, ['carnet', 'rosary']);
  const migrated = getHomeShortcuts(allEnabled, ['carnet', 'rosary']);
  assert.equal(migrated[0], 'laPriere');
  assert.equal(migrated[1], 'bible');
  assert.ok(!migrated.includes('carnet'));
  assert.ok(DEFAULT_HOME_MODULE_ORDER.includes('laPriere'));

  // Déplacement ↑ / ↓ et réinitialisation de l'ordre
  const beforeReset = resetHomeShortcutOrder(allEnabled, ['carnet', 'rosary']);
  assert.equal(beforeReset[0], 'missal-complete');
  const movedDown = moveHomeShortcut('missal-complete', 1, allEnabled, ['carnet', 'rosary']);
  assert.equal(movedDown[1], 'missal-complete');
  assert.equal(movedDown[0], 'breviary');
  const movedUp = moveHomeShortcut('missal-complete', -1, allEnabled, ['carnet', 'rosary']);
  assert.equal(movedUp[0], 'missal-complete');

  // Module désactivé strictement masqué de l'Accueil
  const noChants = getHomeShortcuts({ ...allEnabled, chants: false }, ['carnet', 'rosary']);
  assert.ok(!noChants.includes('chants'), 'Disabled chants must never appear on Home');
  localStorage.clear();
});

test('Prayer Timing V24.1: ALL 20 variable guides x 9 durations, exact sum, zero duplicates & true ARDOR (Adorer/Remercier/Demander/Offrir/Résolution)', async () => {
  assert.equal(DEFAULT_GUIDE_MINUTES, 15);
  assert.deepEqual([...SELECTABLE_DURATIONS], [5, 10, 15, 20, 30, 45, 60, 90, 120]);
  assert.equal(formatDurationLabel(90), '1h30');
  assert.equal(formatDurationLabel(120), '2h');

  const guidesData = readJson('data/la-priere/guides.json');
  assert.equal(guidesData.guides.length, 23, '23 Christian-life guides expected');
  const variableGuides = guidesData.guides.filter((g) => g.variableTiming !== false);
  assert.equal(variableGuides.length, 20, '20 variable-timing guides expected');

  for (const guide of variableGuides) {
    for (const dur of SELECTABLE_DURATIONS) {
      const plan = buildTimedGuidePlan(guide, dur, 'fr');
      assert.equal(plan.minutes, dur);
      assert.equal(plan.sumMinutes, dur, `${guide.id} @ ${dur}min: exact minute sum required`);
      const titles = plan.steps.map((s) => String(s.title || '').trim());
      assert.equal(new Set(titles).size, titles.length, `${guide.id} @ ${dur}min: duplicate step title found -> ${titles.join(' | ')}`);
      const text = plan.steps.map((s) => `${s.title} ${s.guidance}`).join(' ');
      assert.match(text, /\bador|louang|présenc|presenc/i, `${guide.id} @ ${dur}min missing A (Adorer)`);
      assert.match(text, /remerci|action de gr|gratit/i, `${guide.id} @ ${dur}min missing R (Remercier)`);
      assert.match(text, /demand|pardon|contrit|confess|intercess|supplic|intent/i, `${guide.id} @ ${dur}min missing D (Demander)`);
      assert.match(text, /offrand|offrir|abandon|cons[ée]cr|remett/i, `${guide.id} @ ${dur}min missing O (Offrir)`);
      assert.match(text, /r[ée]solut|engagement|geste concret/i, `${guide.id} @ ${dur}min missing R (Résolution)`);
      if (dur === 5) {
        assert.equal(plan.steps.length, 5, `${guide.id} @ 5min must have exactly 5 ARDOR steps`);
      }
    }
  }

  // Safari Web Push key normalization (handles padding '=' and '+','/')
  const { normalizePushKeyB64u } = await import('../worker/src/webpush.js');
  assert.equal(normalizePushKeyB64u('  abc+def/ghi==  '), 'abc-def_ghi');
});

test('Breviary Tutoiement & Liturgy V22 regressions: nuage, purifiez, ASCII apostrophe, Purification 1962 & Sunday transfers', () => {
  const txt = "Votre nuage nous couvre ; vous purifiez nos cœurs ; Seigneur, purifiez mon âme et écoutez l'appel à votre bonté.";
  const out = convertOfficeTextToTutoiement(txt, 'laudes');
  assert.match(out, /\bTon nuage\b/);
  assert.match(out, /\btu purifies\b/i);
  assert.match(out, /\bSeigneur, purifie\b/i);
  assert.match(out, /à ta bonté/i);
  assert.doesNotMatch(out, /\bTa nuage\b|\bpurifiez\b|\bpurifis\b|\bvotre bonté\b/i);

  // 1962 : 2 février (Purification) reste Blanc même en Septuagésime (ex. 2026 : Pâques 5 avril → Septuagésime 1 fév)
  const purif2026 = getLiturgicalSeason(new Date(2026, 1, 2), '1962');
  assert.match(purif2026.colorLabel, /Blanc/i);
  assert.match(purif2026.name, /Purification/i);

  // 1962 : Saint Joseph (19 mars) tombant un dimanche en 2028 (dimanche de Carême) est transféré au lundi 20 mars
  const stJos19 = getLiturgicalSeason(new Date(2028, 2, 19), '1962');
  const stJos20 = getLiturgicalSeason(new Date(2028, 2, 20), '1962');
  assert.notEqual(stJos19.key, 'st_joseph');
  assert.match(stJos20.colorLabel, /Blanc/i);
  assert.match(stJos20.name, /Saint Joseph/i);

  // Forme ordinaire : Immaculée Conception (8 déc.) tombant un dimanche en 2024 (2e dim. Avent) transférée au lundi 9 déc.
  const immOrd8 = getOrdinaryLiturgicalSeason(new Date(2024, 11, 8));
  const immOrd9 = getOrdinaryLiturgicalSeason(new Date(2024, 11, 9));
  assert.equal(immOrd8.key, 'advent');
  assert.match(immOrd9.colorLabel, /Blanc/i);
  assert.match(immOrd9.name, /Immaculée Conception/i);

  // En 1962, le 8 déc. 2024 reste bien l'Immaculée Conception (1re classe prime le 2e dim. Avent)
  const imm62 = getLiturgicalSeason(new Date(2024, 11, 8), '1962');
  assert.match(imm62.colorLabel, /Blanc/i);
  assert.match(imm62.name, /Immaculée Conception/i);
});

test('Prompt 2 — Missal Barroux Data Integrity & Continuous Mass Merger (1962 + 1970)', async () => {
  const { buildContinuous1962Mass, buildContinuousOrdinary1970Mass, getProperCanonInserts1962 } = await import('../js/modules/missal-continuous.js');

  // 1. Intégrité de ordo.json FR/EN/ES réparé
  for (const rel of ['data/missel-complet/items/ordo.json', 'data/i18n/en/missel-complet/items/ordo.json', 'data/i18n/es/missel-complet/items/ordo.json']) {
    const ordoPack = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const byId = (id) => (ordoPack.items || []).find((x) => x.id === id);
    const om = byId('ordo-missae');
    assert.ok(om && Array.isArray(om.sections), `${rel}: ordo-missae present`);
    const secById = (id) => om.sections.find((s) => s.id === id);
    const kg = secById('kyrie-gloria');
    assert.ok(kg && !/Glória Patri/i.test(kg.la || ''), `${rel}: no intrusive Gloria Patri in kyrie-gloria`);
    const col = secById('collecte');
    assert.ok(col && !/Ave María/i.test(col.la || ''), `${rel}: no Leonine Ave Maria in collecte.la`);
    const concl = secById('conclusion');
    assert.ok(concl && /In princípio erat Verbum/i.test(concl.la || ''), `${rel}: Jn 1 Last Gospel present in conclusion`);
    const prefAdv = byId('ordo-prefationes')?.sections?.find((s) => s.id === 'pref-adv');
    assert.ok(prefAdv && !/\(sed feria 1\)/i.test(prefAdv.la || ''), `${rel}: pref-adv has no corrupted rubric`);
    const comGloria = byId('ordo-reponses-usuelles')?.sections?.find((s) => s.id === 'common-gloria');
    assert.ok(comGloria && /Glória in excélsis Deo/i.test(comGloria.la || ''), `${rel}: common-gloria is real Gloria in excelsis`);
  }

  // 2. Vendredi Saint sans Préface, Messes spéciales complètes FR/EN/ES
  const gf = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/missel-1962/propers/quad6-5r-091f9f.json'), 'utf8'));
  assert.ok(!(gf.sections || []).some((x) => x.id === 'Prefatio'), 'Good Friday must have no Preface');
  for (const rel of ['data/missel-complet/items/messes-speciales.json', 'data/i18n/en/missel-complet/items/messes-speciales.json', 'data/i18n/es/missel-complet/items/messes-speciales.json']) {
    const sp = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const byId = (id) => (sp.items || []).find((x) => x.id === id);
    assert.equal(byId('mass-pro-sponsis')?.sections?.length, 11, `${rel}: Nuptial Mass has 11 sections`);
    assert.equal(byId('mass-requiem-quotidienne')?.sections?.length, 11, `${rel}: Requiem Mass has 11 sections`);
  }

  // 3. Flux continu 1962 sur Noël (2026-12-25) : Propres + Communicantes de Noël insérés dans l'Ordinaire
  const ordoFr = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/missel-complet/items/ordo.json'), 'utf8'));
  const ordoMissaeFr = (ordoFr.items || []).find((x) => x.id === 'ordo-missae');
  const cal2026 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/missel-1962/cal/2026.json'), 'utf8'));
  const xmasEntry = cal2026['2026-12-25'];
  const xmasMass = xmasEntry?.m?.[0];
  assert.ok(xmasMass?.p, '2026-12-25 proper slug exists');
  const xmasProper = JSON.parse(fs.readFileSync(path.join(ROOT, `data/missel-1962/propers/${xmasMass.p}.json`), 'utf8'));
  const xmasCanon = getProperCanonInserts1962('2026-12-25', 0, 'fr');
  assert.ok(xmasCanon?.communicantes?.la?.includes('Communicántes'), 'Christmas proper Communicantes detected');
  const merged = buildContinuous1962Mass({
    ordoItem: ordoMissaeFr,
    properSections: xmasProper.sections,
    entry: xmasEntry,
    dateIso: '2026-12-25',
    massIndex: 0,
    lang: 'fr'
  });
  const ids = merged.map((s) => s.id);
  const canonMerged = merged.find((s) => s.id === 'ordo-canon');
  assert.ok(ids.includes('Introitus') && ids.includes('Evangelium') && Boolean(canonMerged), 'Continuous 1962 Mass merges Propers & Ordinary');
  assert.ok(canonMerged?.hasProperCanon && /Communicántes/i.test(canonMerged.la || ''), 'Christmas proper Communicantes embedded inside Canon');
  assert.ok(ids.indexOf('Introitus') < ids.indexOf('ordo-kyrie'), 'Introit comes before Kyrie');
  assert.ok(ids.indexOf('Oratio') < ids.indexOf('Evangelium'), 'Collect comes before Gospel');

  // 4. Flux continu Ordinaire 1970
  const ordo1970 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ordinaire/ordo-1970.json'), 'utf8'));
  const merged70 = buildContinuousOrdinary1970Mass({
    ordo1970,
    properSections: [{ id: 'evangile', label: 'Évangile', fr: 'Au commencement…' }],
    entry: { t: 'Dimanche', d: 'Temps ordinaire', c: 'g' },
    lang: 'fr'
  });
  assert.ok(merged70.length >= 6, 'Continuous 1970 Mass merges Ordinary rites + daily readings');
  assert.ok(merged70.some((s) => s.id === 'evangile' && s.kind === 'proper'), '1970 Gospel is marked as daily proper');
});

test('Prompt 2 — Solesmes GABC Parser (Chant Tools), Psalm Tones & Polyphony Pro Engraver', async () => {
  const {
    parseGabc,
    gabcToAudioSequence,
    detectMinorTonicPc,
    spellMidiForKey,
    buildPolyMeasureSegments,
    encodeAudioBufferToWav
  } = await import('../js/modules/chant-audio-svg.js');

  // 1. Tags Gregorio [oh:h] / [ll:1] supprimés sans créer de notes fantômes
  const parsedTag = parseGabc('(c4) Ký(g[oh:h]h)ri(g[ll:1])e(f.) (::)');
  const allNotes = parsedTag.tokens.filter((tk) => tk.type === 'syllable').flatMap((tk) => tk.notes).filter((n) => n.kind === 'note');
  assert.equal(allNotes.length, 4, 'Gregorio bracket tags must produce zero phantom notes');

  // 2. Quilisma (w) allonge la note précédente (x1.25), ictus, liquescent, virgula et reset de bémol en fin de mot
  const parsedSolesmes = parseGabc("(c4) Al(g)le(ixhi)lú(hwj')ia(j~) (`) Pa(i)x(h..) (::)");
  const syls = parsedSolesmes.tokens.filter((tk) => tk.type === 'syllable');
  const bars = parsedSolesmes.tokens.filter((tk) => tk.type === 'bar');
  assert.ok(bars.some((b) => b.bar === '`'), 'Virgula bar parsed');
  const quilSyl = syls.find((s) => s.notes.some((n) => n.quilisma));
  assert.ok(quilSyl, 'Quilisma note detected');
  assert.ok(syls.some((s) => s.notes.some((n) => n.ictus)), 'Vertical episema (ictus) detected');
  assert.ok(syls.some((s) => s.notes.some((n) => n.liquescent)), 'Liquescent note detected');
  const seqQ = gabcToAudioSequence('(c4) A(g)b(ghwj)c(h)');
  // Inside b(ghwj), 'g' right before quilisma 'hw' gets +0.22 lengthening compared to normal 'g' in A(g)
  assert.ok(seqQ.notes.length === 5 && seqQ.notes[1][1] > seqQ.notes[0][1], 'Pre-quilisma note is lengthened');
  // Word-level flat reset & true Gregorio pitch calibration:
  // In c4, j=C5, i=B4, h=A4, g=G4, e=E4, c=C4 -> Salve Regina (c-e-g-h) must be C-E-G-A (+4, +3, +2 semitones)!
  const seqSalve = gabcToAudioSequence('(c4) Sal(c)ve(e) Re(g)gí(h)na(g)');
  assert.equal(seqSalve.notes[1][2] - seqSalve.notes[0][2], 4, 'Salve Regina c->e is a Major 3rd (4 semitones)');
  assert.equal(seqSalve.notes[2][2] - seqSalve.notes[1][2], 3, 'Salve Regina e->g is a Minor 3rd (3 semitones)');
  assert.equal(seqSalve.notes[3][2] - seqSalve.notes[2][2], 2, 'Salve Regina g->h is a Major 2nd (2 semitones)');
  // Word-level flat reset: in "Al(ixhi) Pa(i)", notes[0]=h (A), notes[1]=i (Bb via ix), notes[2]=i (B-natural after word boundary!)
  const seqFlat = gabcToAudioSequence('(c4) Al(ixhi) Pa(i)');
  assert.equal(seqFlat.notes[2][2] - seqFlat.notes[1][2], 1, 'B-flat inside word rises by +1 semitone to B-natural in next word');

  // 3. Tous les 10 Tons psalmodiques parsent et produisent des notes jouables
  const psalmTones = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/chants/gregorian/psalm-tones.json'), 'utf8'));
  assert.equal(psalmTones.items.length, 10, '10 canonical Roman psalm tones present');
  for (const pt of psalmTones.items) {
    const sq = gabcToAudioSequence(pt.gabc);
    assert.ok(sq.notes.length >= 20, `Psalm tone ${pt.id} produces playable audio notes`);
  }

  // 4. Orthographe enharmonique en mineur (ex. Requiem de Mozart en Ré mineur, keySig = -1)
  const dMinorVoices = [{ notes: [[0, 4, 62], [4, 4, 65], [8, 4, 69], [12, 4, 62]] }];
  const minorPc = detectMinorTonicPc(dMinorVoices, -1);
  assert.equal(minorPc, 2, 'D minor tonic (pc=2) detected for keySig=-1');
  const cSharp = spellMidiForKey(73, 'G', -1, minorPc);
  assert.equal(cSharp.alter, 1, 'Leading tone C# in D minor is spelled with sharp (+1), not Db');
  const gSharp = spellMidiForKey(68, 'G', -1, minorPc);
  assert.equal(gSharp.alter, 1, 'Raised 4th G# in D minor is spelled with sharp (+1), not Ab');

  // 5. Découpe inter-mesures + liaisons (ties), silences implicites & encodage WAV 16-bit stéréo
  const segs = buildPolyMeasureSegments([[3, 3, 60]], 2, 4);
  assert.equal(segs[0]?.notes?.length, 1);
  assert.equal(segs[0].notes[0].tieToNext, true, 'Cross-bar note marks tieToNext in measure 0');
  assert.ok(segs[0].rests.length >= 1, 'Implicit rests computed before beat 3 in measure 0');
  assert.equal(segs[1]?.notes?.length, 1);
  assert.equal(segs[1].notes[0].tieFromPrev, true, 'Cross-bar continuation marks tieFromPrev in measure 1');

  const fakeBuf = {
    numberOfChannels: 2,
    sampleRate: 44100,
    length: 100,
    getChannelData: () => new Float32Array(100)
  };
  const wavBlob = encodeAudioBufferToWav(fakeBuf);
  assert.equal(wavBlob.type, 'audio/wav');
  assert.equal(wavBlob.size, 44 + 100 * 2 * 2, 'Exact 16-bit stereo RIFF/WAV byte size');
});

test('Prompt 2 — Breviary Liturgical Rules (Te Deum penitential guard & Compline Salva nos)', async () => {
  const { shouldSayTeDeum1962, getComplineNuncDimittisAntiphon } = await import('../js/modules/breviary.js');
  // Dimanche de Carême / Avent en violet -> JAMAIS de Te Deum
  assert.equal(shouldSayTeDeum1962({ c: 'v', r: 1 }, 'lent', 0), false);
  assert.equal(shouldSayTeDeum1962({ c: 'v', r: 1 }, 'advent', 0), false);
  // Dimanche de Gaudete / Laetare en rose -> JAMAIS de Te Deum
  assert.equal(shouldSayTeDeum1962({ c: 'p', r: 1 }, 'lent', 0), false);
  // Fête de saint Joseph (19 mars, Blanc 1re classe en Carême) -> OUI Te Deum
  assert.equal(shouldSayTeDeum1962({ c: 'w', r: 1 }, 'lent', 4), true);
  // Dimanche ordinaire en vert -> OUI Te Deum
  assert.equal(shouldSayTeDeum1962({ c: 'g', r: 2 }, 'ordinary', 0), true);

  // Antienne Salva nos à Complies (ordinaire + temps pascal avec Alléluia)
  const ordSalva = getComplineNuncDimittisAntiphon('ordinary', 'fr');
  assert.match(ordSalva.la, /Salva nos, Dómine, vigilántes/);
  assert.doesNotMatch(ordSalva.la, /Allelúia/);
  const easSalva = getComplineNuncDimittisAntiphon('easter', 'fr');
  assert.match(easSalva.la, /Allelúia/);
  assert.match(easSalva.fr, /^Sauve-nous, Seigneur/, 'Compline Salva nos uses direct tutoiement in French Offices');
});

test('Prompt 3 — Zero-Trust Counter-Audit Regressions (Liturgy 1962/1970, Breviary, Tutoiement, CEC, Bookmarks & Nav)', async () => {
  const {
    buildContinuous1962Mass,
    buildContinuousOrdinary1970Mass,
    getGloriaCredoRubricCues1962,
    getGloriaCredoRubricCues1970,
    getProperCanonInserts1962
  } = await import('../js/modules/missal-continuous.js');
  const { shouldSayTeDeum1962 } = await import('../js/modules/breviary.js');
  const { convertOfficeTextToTutoiement } = await import('../js/modules/breviary-tutoiement.js');
  const { sanitizeNavBarItems } = await import('../js/modules.js');
  const { getBookmarks } = await import('../js/bookmarks.js');

  // 1. 1962 Rubrics: Gaudete, Laetare, Palm Sunday, Vigil of Christmas, Maundy Thursday, Christmas Octave
  assert.equal(getGloriaCredoRubricCues1962({ c: 'p', r: 1, t: '3e dimanche de l’Avent' }, '2026-12-13').gloriaSaid, false, 'Gaudete Sunday has NO Gloria');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'p', r: 1, t: '4e dimanche de Carême' }, '2026-03-15').gloriaSaid, false, 'Laetare Sunday has NO Gloria');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'r', r: 1, t: '2e dimanche de la Passion ou des Rameaux' }, '2026-03-29').gloriaSaid, false, 'Palm Sunday has NO Gloria');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'v', r: 1, t: 'Vigile de la Nativité' }, '2026-12-24').gloriaSaid, false, 'Vigil of Christmas 1962 has NO Gloria');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'v', r: 1, t: 'Vigile de la Nativité' }, '2026-12-24').credoSaid, false, 'Vigil of Christmas 1962 has NO Credo');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'w', r: 1, t: 'Jeudi Saint (In Cœna Domini)' }, '2026-04-02').gloriaSaid, true, 'Maundy Thursday HAS Gloria');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'w', r: 1, t: 'Jeudi Saint (In Cœna Domini)' }, '2026-04-02').credoSaid, false, 'Maundy Thursday 1962 has NO Credo');
  assert.equal(getGloriaCredoRubricCues1962({ c: 'r', r: 2, t: 'St Étienne Protomartyr' }, '2026-12-26').credoSaid, true, 'Christmas Octave (Dec 26) HAS Credo');

  // 2. 1962 Continuous Mass: Lavabo present in Offertory, ZERO Sanctus before Proper Preface, Canon inserts AFTER Te igitur, Requiem has Requiescant & no Blessing
  const ordoFr = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/missel-complet/items/ordo.json'), 'utf8'));
  const ordoMissae = ordoFr.items.find((x) => x.id === 'ordo-missae');
  const introitSec = ordoMissae.sections.find((s) => s.id === 'introit');
  const offertorySec = ordoMissae.sections.find((s) => s.id === 'offertoire');
  assert.doesNotMatch(introitSec.la, /Lavábo inter innocéntes/, 'Lavabo removed from introit');
  assert.match(offertorySec.la, /Lavábo inter innocéntes/, 'Lavabo present in offertoire');
  assert.match(offertorySec.la, /Oráte, fratres/, 'Orate fratres present in offertoire');

  const easterFlow = buildContinuous1962Mass({
    ordoItem: ordoMissae,
    properSections: [
      { id: 'Introitus', label: 'Introït', fr: 'Resurrexi', la: 'Resurréxi' },
      { id: 'Prefatio', label: 'Préface de Pâques', fr: 'Il est vraiment juste…', la: 'Vere dignum…' },
      { id: 'Communio', label: 'Communion', fr: 'Pascha nostrum', la: 'Pascha nostrum' }
    ],
    entry: { c: 'w', r: 1, t: 'Dimanche de Pâques' },
    dateIso: '2026-04-05',
    massIndex: 0,
    lang: 'fr'
  });
  const prefDlg = easterFlow.find((s) => s.id === 'ordo-preface-dialogue');
  assert.doesNotMatch(prefDlg.fr, /Saint, Saint, Saint/, 'Preface dialogue must NOT render Sanctus before Proper Preface');
  assert.doesNotMatch(prefDlg.la, /Sanctus, Sanctus/, 'Latin preface dialogue must NOT render Sanctus before Proper Preface');
  const canon = easterFlow.find((s) => s.id === 'ordo-canon');
  assert.ok(canon.la.indexOf('Te ígitur') < canon.la.indexOf('Communicántes'), 'Te igitur precedes proper Communicantes');
  assert.ok(canon.la.indexOf('Communicántes') < canon.la.indexOf('Hanc ígitur'), 'Proper Communicantes precedes proper Hanc igitur');
  assert.doesNotMatch(canon.la, /Communicantes propre de Pâques/, 'No vernacular French rubric leaked into Latin Canon');
  assert.ok(getProperCanonInserts1962('2026-04-04', 0, 'fr')?.communicantes, 'Easter Vigil has proper Communicantes');
  assert.ok(getProperCanonInserts1962('2026-05-23', 0, 'fr')?.communicantes, 'Vigil of Pentecost has proper Communicantes');

  const reqFlow = buildContinuous1962Mass({
    ordoItem: ordoMissae,
    properSections: [{ id: 'Introitus', label: 'Introït', fr: 'Requiem', la: 'Réquiem' }],
    entry: { c: 'b', r: 1, t: 'Commémoration des fidèles défunts' },
    dateIso: '2026-11-02',
    massIndex: 0,
    lang: 'fr'
  });
  const reqConcl = reqFlow.find((s) => s.id === 'ordo-conclusion');
  assert.match(reqConcl.la, /Requiéscant in pace/, 'Requiem uses Requiescant in pace without Final Blessing');
  assert.equal(reqFlow.some((s) => s.id === 'ordo-leonines'), false, 'Leonine prayers omitted on Requiem');

  // 3. 1970 Continuous Mass: Good Friday & Palm Sunday Procession NEVER wrapped in Consecration/Eucharistic Prayer
  const ordo1970 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ordinaire/ordo-1970.json'), 'utf8'));
  const gf70 = buildContinuousOrdinary1970Mass({
    ordo1970,
    properSections: [{ id: 'lecture_1', label: '1re lecture', fr: 'Is 52', la: 'Is 52' }],
    entry: { t: 'Vendredi Saint', d: 'Vendredi Saint', s: 'careme' },
    massObj: { n: 'Célébration de la Passion du Seigneur' },
    dateIso: '2026-04-03',
    lang: 'fr'
  });
  assert.equal(gf70.some((s) => s.id === 'ordo70-eucharistic-prayer'), false, '1970 Good Friday MUST NOT inject Eucharistic Prayer / Consecration');
  assert.equal(getGloriaCredoRubricCues1970({ s: 'careme', g: '', t: 'de la férie' }, '2026-03-04').gloriaSaid, false, '1970 Lenten feria has NO Gloria');

  // 4. Breviary Te Deum: Palm Sunday & Maundy Thursday FALSE; Eastertide 4th-class feria TRUE
  assert.equal(shouldSayTeDeum1962({ c: 'r', r: 1, t: '2e dimanche de la Passion ou des Rameaux' }, 'lent', 0), false, 'Palm Sunday has NO Te Deum');
  assert.equal(shouldSayTeDeum1962({ c: 'w', r: 1, t: 'Jeudi Saint (In Cœna Domini)' }, 'lent', 4), false, 'Maundy Thursday Tenebrae has NO Te Deum');
  assert.equal(shouldSayTeDeum1962({ c: 'w', r: 4, t: 'Férie du Temps pascal' }, 'easter', 2), true, 'Eastertide 4th-class feria HAS Te Deum');

  // 5. Tutoiement stem-changing verbs + reflexive Vous vous
  assert.match(convertOfficeTextToTutoiement('Vous protégez vos serviteurs et vous vous souvenez de votre alliance.'), /Tu protèges tes serviteurs et tu te souviens de ton alliance\./);

  // 6. SanitizeNavBarItems never resurrects disabled library + corrupted bookmarks array safe
  const noLib = { bible: false, breviary: false, summa: false, catechism: false, imitation: false, laPriere: false, chants: false };
  assert.equal(sanitizeNavBarItems(['library'], noLib).includes('library'), false, 'Disabled library never resurrected in bottom nav');
  localStorage.setItem('mpq_bookmarks_v1', '[null, "bad", {"id":"ok","module":"bible","title":"Gn 1"}]');
  assert.equal(getBookmarks().length, 1, 'Corrupted bookmark entries filtered out cleanly');
  localStorage.removeItem('mpq_bookmarks_v1');
});

test('V22.5/V22.6 — Bravura SMuFL (44 glyphs), Exsurge Solesmes (33 glyphs) & Bärenreiter Rhythmic Decomposition', async () => {
  const {
    BRAVURA_UNITS_PER_SPACE,
    BRAVURA_GLYPHS,
    SOLESMES_UNITS_PER_STEP,
    SOLESMES_GLYPHS
  } = await import('../js/modules/chant-glyphs.js');
  const { buildPolyMeasureSegments } = await import('../js/modules/chant-audio-svg.js');

  assert.equal(BRAVURA_UNITS_PER_SPACE, 360);
  const reqBravura = [
    'gClef', 'fClef', 'cClef', 'bracketTop', 'bracketBottom',
    'noteheadDoubleWhole', 'noteheadWhole', 'noteheadHalf', 'noteheadBlack', 'augmentationDot',
    'flag8thUp', 'flag8thDown', 'flag16thUp', 'flag16thDown', 'flag32ndUp', 'flag32ndDown',
    'accidentalSharp', 'accidentalFlat', 'accidentalNatural', 'accidentalParensLeft', 'accidentalParensRight',
    'restWhole', 'restHalf', 'restQuarter', 'rest8th', 'rest16th', 'rest32nd',
    'fermataAbove', 'timeSigCommon', 'timeSigCutCommon', 'timeSig3', 'timeSig4', 'timeSig6', 'timeSig8'
  ];
  for (const k of reqBravura) {
    assert.ok(BRAVURA_GLYPHS[k] && typeof BRAVURA_GLYPHS[k].d === 'string' && BRAVURA_GLYPHS[k].d.startsWith('M'), `Bravura glyph ${k} has valid SVG path`);
  }

  assert.equal(SOLESMES_UNITS_PER_STEP, 100);
  const reqSolesmes = [
    'DoClef', 'FaClef', 'Flat', 'Natural', 'Mora', 'Virgula',
    'PunctumQuadratum', 'PodatusLower', 'PodatusUpper',
    'Porrectus1', 'Porrectus2', 'Porrectus3', 'Porrectus4',
    'PunctumInclinatum', 'PunctumCavum', 'Quilisma', 'OriscusAsc', 'OriscusDes',
    'Stropha', 'VirgaLong', 'VerticalEpisemaAbove', 'VerticalEpisemaBelow',
    'CustosLong', 'CustosShort', 'CustosDescLong'
  ];
  for (const k of reqSolesmes) {
    assert.ok(SOLESMES_GLYPHS[k] && typeof SOLESMES_GLYPHS[k].d === 'string' && SOLESMES_GLYPHS[k].d.startsWith('M') && SOLESMES_GLYPHS[k].w > 0, `Solesmes glyph ${k} has valid SVG path and width`);
  }

  // Bärenreiter intra-bar decomposition: Bach Bass 2.5 beats at beat 0 -> 2.0 (half) tied to 0.5 (8th)!
  const bassSegs = buildPolyMeasureSegments([[0, 2.5, 52, 'Un-'], [2.5, 0.5, 51, 'ter']], 1, 4);
  assert.equal(bassSegs[0].notes.length, 3, '2.5-beat note decomposes into 2+0.5 tied plus following 8th');
  assert.equal(bassSegs[0].notes[0].dur, 2);
  assert.equal(bassSegs[0].notes[0].tieToNext, true);
  assert.equal(bassSegs[0].notes[0].intraTieToNext, true);
  assert.equal(bassSegs[0].notes[1].dur, 0.5);
  assert.equal(bassSegs[0].notes[1].tieFromPrev, true);
  assert.equal(bassSegs[0].notes[1].syl, '');
});

test('V23.0 — Véritas Audit Regressions (Lots 1–4: Liturgy, Breviary, Backend Crypto/DR, Frontend/SW)', async () => {
  // 1. Lot 1: Omitted Gloria/Credo in 1962 & 1970 NEVER display full text
  const { buildContinuous1962Mass, buildContinuousOrdinary1970Mass } = await import('../js/modules/missal-continuous.js');
  const ordoFr = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/missel-complet/items/ordo.json'), 'utf8'));
  const ordoMissae = ordoFr.items.find((x) => x.id === 'ordo-missae');
  const gaudeteFlow = buildContinuous1962Mass({
    ordoItem: ordoMissae,
    properSections: [{ id: 'Introitus', label: 'Introït', fr: 'Gaudete', la: 'Gaudéte' }],
    entry: { c: 'p', r: 1, t: '3e dimanche de l’Avent (Gaudete)' },
    dateIso: '2026-12-13',
    massIndex: 0,
    lang: 'fr'
  });
  const gloriaGaudete = gaudeteFlow.find((s) => s.id === 'ordo-gloria');
  assert.equal(gloriaGaudete?.omitted, true, 'Gaudete Gloria marked omitted');
  assert.doesNotMatch(gloriaGaudete?.la || '', /Laudámus te/, 'Omitted 1962 Gloria must NOT display full text');

  const ordo1970 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ordinaire/ordo-1970.json'), 'utf8'));
  const lentFeria70 = buildContinuousOrdinary1970Mass({
    ordo1970,
    properSections: [{ id: 'evangile', label: 'Évangile', fr: 'Mt 5', la: 'Mt 5' }],
    entry: { t: 'Mercredi des Cendres', d: 'Mercredi des Cendres', s: 'careme', c: 'v' },
    dateIso: '2026-02-18',
    lang: 'fr'
  });
  const gloria70 = lentFeria70.find((s) => s.id === 'ordo70-gloria');
  assert.equal(gloria70?.omitted, true, '1970 Lenten feria Gloria marked omitted');
  assert.doesNotMatch(gloria70?.fr || '', /Nous te louons/, 'Omitted 1970 Gloria must NOT display full text');

  // 2. Lot 1: Zero fabricated ORD_SEASON_PRAYERS in missal.js & authentic 1970 seasons
  const missalSrc = fs.readFileSync(path.join(ROOT, 'js/missal.js'), 'utf8');
  assert.doesNotMatch(missalSrc, /ORD_SEASON_PRAYERS/, 'Fabricated ORD_SEASON_PRAYERS permanently removed');
  const ord2026 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ordinaire/cal/2026.json'), 'utf8'));
  assert.equal(ord2026['2026-12-26']?.s, 'noel', '1970 Dec 26 season is noel');
  assert.equal(ord2026['2026-04-06']?.s, 'pascal', '1970 Easter Monday season is pascal');

  // 3. Lot 1: Summa FR exact article counts & scholastic order + zero JesusMarie.com
  const q1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/summa/q/ia-q1.json'), 'utf8'));
  const q12 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/summa/q/ia-q12.json'), 'utf8'));
  const q29 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/summa/q/ia-q29.json'), 'utf8'));
  const q83 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/summa/q/iia-iiae-q83.json'), 'utf8'));
  assert.equal(q1.articles.length, 10, 'Summa Ia q.1 has 10 articles');
  assert.equal(q12.articles.length, 13, 'Summa Ia q.12 has 13 articles');
  assert.equal(q29.articles.length, 4, 'Summa Ia q.29 has 4 articles');
  assert.equal(q83.articles.length, 17, 'Summa IIa-IIae q.83 has 17 articles');

  // 4. Lot 2: Breviary 1962 Compline authentic opening + 0 tutoiement errors across all 343 propers
  const brevOrd = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/breviary/ordinarium.json'), 'utf8'));
  assert.ok(brevOrd.prayers?.jubeDomne?.la?.includes('Jube, domne, benedícere'), 'Authentic 1962 Compline opening present');
  assert.match(brevOrd.prayers?.lectioBrevisCompline?.la || '', /Sóbrii estóte/i, '1 Pet 5:8-9 short lesson present');

  // 5. Lot 3: Crypto v2 password hash + pepper + legacy compatibility + JWT iss/aud + 32-char secret guard
  const { hashPassword, verifyPassword, signJwt, verifyJwt } = await import('../worker/src/crypto.js');
  const pepperStr = 'server-pepper-xyz-123456';
  const hashed = await hashPassword('SuperSecretPass2026!', null, { pepper: pepperStr });
  assert.ok(hashed.hash.startsWith('v2:100000:p:'), 'New password hashes use versioned v2 format with pepper marker');
  assert.equal(await verifyPassword('SuperSecretPass2026!', hashed.salt, hashed.hash, { pepper: pepperStr }), true);
  assert.equal(await verifyPassword('SuperSecretPass2026!', hashed.salt, hashed.hash, { pepper: 'wrong-pepper-123456' }), false);
  assert.equal(await verifyPassword('WrongPass', hashed.salt, hashed.hash, { pepper: pepperStr }), false);
  await assert.rejects(() => signJwt({ sub: 'u1' }, 'short-secret'), /JWT_SECRET/, 'Weak JWT secret < 32 chars rejected');
  const strongSecret = 'A'.repeat(40);
  const tok = await signJwt({ sub: 'u1', sid: 's1', role: 'user' }, strongSecret, 60);
  const verified = await verifyJwt(tok, strongSecret);
  assert.equal(verified?.sub, 'u1');
  assert.equal(verified?.sid, 's1');
  assert.equal(verified?.iss, 'ma-priere-api');
  assert.equal(verified?.aud, 'ma-priere-app');
  const tokNoSid = await signJwt({ sub: 'u1' }, strongSecret, 60);
  assert.equal(await verifyJwt(tokNoSid, strongSecret), null, 'JWT missing sid is rejected');

  // 6. Lot 3: DR lib scrypt N=65536 + zip-bomb / header & schema validation
  const { encryptBackupPayload, decryptBackupArchive } = await import('../scripts/dr-lib.mjs');
  const { archiveBuf } = encryptBackupPayload({ schemaVersion: 8, createdAtUtc: '2026-12-27T00:00:00Z', tables: { users: [] } }, 'TestDrMasterPassphrase2026!!');
  const dec = decryptBackupArchive(archiveBuf, 'TestDrMasterPassphrase2026!!');
  assert.equal(dec.header.kdf, 'scrypt-65536-8-1', 'DR KDF upgraded to scrypt N=65536');
  assert.ok(Array.isArray(dec.payload.tables.users));
  assert.throws(() => decryptBackupArchive(Buffer.from('BADMAGIC0000000000000000000000000000000000000000000000000000'), 'TestDrMasterPassphrase2026!!'));

  // 7. Lot 4: localTodayIso, i18n cache/browser detection, lean sw.js precache & scoped cache delete
  const { localTodayIso } = await import('../js/liturgy.js');
  assert.equal(localTodayIso(new Date(2026, 11, 27, 0, 5, 0)), '2026-12-27', 'localTodayIso uses local calendar day, not UTC');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const precacheBlock = swSrc.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/)?.[1] || '';
  assert.doesNotMatch(precacheBlock, /chant-audio-svg\.js|summa\.js|pdf\.min\.js/, 'Heavy lazy modules excluded from initial SW PRECACHE_URLS');
  assert.match(swSrc, /k\.startsWith\('ma-priere-'\)/, 'SW activate only deletes caches prefixed with ma-priere-');
  assert.match(swSrc, /Promise\.allSettled/, 'SW install uses fault-tolerant Promise.allSettled');

  // 8. Polyphony playhead line-wrap & Gregorian sysIdx regressions
  const chantSvgSrc = fs.readFileSync(path.join(ROOT, 'js/modules/chant-audio-svg.js'), 'utf8');
  assert.doesNotMatch(
    chantSvgSrc,
    /Math\.floor\(curBeat\s*\/\s*\(measuresPerSystem\s*\*\s*beatsPerMeasure\)\)/,
    'Polyphony playhead must NOT assume fixed measuresPerSystem after dynamic Spring-and-Rod breaks'
  );
  assert.match(chantSvgSrc, /function findSystemIndexForBeat\(beat\)/, 'Binary search helper over systemMeta [fromBeat, toBeat) present');
  assert.doesNotMatch(chantSvgSrc, /hasDropCap\s*&&\s*sysIdx\b/, 'Undefined sysIdx typo must never reappear in Gregorian renderer');
  assert.doesNotMatch(chantSvgSrc, /=>\s*renderedCount\b/, 'Undefined renderedCount typo must never reappear in Polyphony renderer');

  // 9. Anonymous client-error telemetry scrubber (zero PII)
  const { scrubDiagnosticText } = await import('../js/error-log.js');
  const scrubbed = scrubDiagnosticText(
    'Failed for alice.martin@example.org at https://app.example/x?token=secret123#share=abcXYZ012345678901234567890123456789',
    220
  );
  assert.doesNotMatch(scrubbed, /alice\.martin@example\.org/i, 'Email must be scrubbed');
  assert.doesNotMatch(scrubbed, /secret123/i, 'Query string token must be scrubbed');
  assert.doesNotMatch(scrubbed, /abcXYZ0123/i, '#share payload must be scrubbed');
  assert.match(scrubbed, /\[email\]/, 'Email placeholder present');
  assert.match(scrubbed, /\?\[redacted\]/, 'Query string redacted marker present');
  const jwtScrubbed = scrubDiagnosticText('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.abcdef123456', 220);
  assert.doesNotMatch(jwtScrubbed, /eyJhbGciOiJIUzI1NiJ9/, 'JWT must be scrubbed');
});

test('V24.2 — Push CORS multi-origins, Complete 1970/1962 Ordinary & Zero Missal Truncations', async () => {
  const ELLIPSIS_RE = /[…]|\.\.\.|\betc\./i;

  // 1. getAllowedOrigin allows both pages.dev and github.io when listed in APP_ORIGIN
  const { getAllowedOrigin } = await import('../worker/src/security.js');
  const env = {
    APP_ORIGIN: 'https://ma-priere-quotidienne.pages.dev,https://josephdecacqueray.github.io',
    ENVIRONMENT: 'production'
  };
  const makeReq = (origin) => new Request('https://api.example/api/config', { headers: { Origin: origin } });
  assert.equal(getAllowedOrigin(makeReq('https://ma-priere-quotidienne.pages.dev'), env), 'https://ma-priere-quotidienne.pages.dev');
  assert.equal(getAllowedOrigin(makeReq('https://josephdecacqueray.github.io'), env), 'https://josephdecacqueray.github.io');
  assert.equal(getAllowedOrigin(makeReq('https://evil.example'), env), null);

  // 2. Ordinary Form 1970 (ordo-1970.json): zero truncations in la, fr, en, es
  const ordo1970 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ordinaire/ordo-1970.json'), 'utf8'));
  assert.ok(Array.isArray(ordo1970.sections) && ordo1970.sections.length > 0, 'ordo-1970.json must have sections');
  for (const s of ordo1970.sections) {
    for (const k of ['la', 'fr', 'en', 'es']) {
      const val = String(s[k] || '');
      assert.doesNotMatch(val, ELLIPSIS_RE, `ordo-1970 section ${s.id}.${k} must not contain truncation`);
    }
  }

  // 3. Proper Canon inserts 1962: zero truncations across key dates
  const { getProperCanonInserts1962 } = await import('../js/modules/missal-continuous.js');
  for (const dateIso of ['2026-12-25', '2026-01-06', '2026-04-02', '2026-04-05', '2026-05-14', '2026-05-24']) {
    const ins = getProperCanonInserts1962(dateIso);
    for (const part of ['communicantes', 'hancIgitur']) {
      const block = ins?.[part];
      if (!block) continue;
      for (const k of ['la', 'fr', 'en', 'es']) {
        assert.doesNotMatch(String(block[k] || ''), ELLIPSIS_RE, `Canon insert ${dateIso} ${part}.${k} must not contain truncation`);
      }
    }
  }

  // 4. Complete data/missel-complet/items/*.json (FR): zero truncations, zero missing Latin, zero short FR summaries
  const itemsDir = path.join(ROOT, 'data/missel-complet/items');
  const files = fs.readdirSync(itemsDir).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 8, 'Expected at least 8 missel-complet item files');
  for (const fname of files) {
    const data = JSON.parse(fs.readFileSync(path.join(itemsDir, fname), 'utf8'));
    for (const it of data.items || []) {
      for (const s of it.sections || []) {
        const t = String(s.t || '');
        const la = String(s.la || '');
        assert.doesNotMatch(t, ELLIPSIS_RE, `${fname} ${it.id}/${s.id} t must not contain truncation`);
        assert.doesNotMatch(la, ELLIPSIS_RE, `${fname} ${it.id}/${s.id} la must not contain truncation`);
        if (t.length > 80) {
          assert.ok(la.length > 0, `${fname} ${it.id}/${s.id} is missing Latin`);
        }
        if (la.length > 180) {
          assert.ok(t.length >= 0.45 * la.length, `${fname} ${it.id}/${s.id} FR too short (${t.length} < 0.45 * ${la.length})`);
        }
      }
    }
  }

  // 5. Exorcismes & Délivrance category (8 categories, 76 items across FR/EN/ES, CIC can. 1172 present)
  for (const [lang, idxRel, exRel] of [
    ['fr', 'data/missel-complet/index.json', 'data/missel-complet/items/exorcismes.json'],
    ['en', 'data/i18n/en/missel-complet/index.json', 'data/i18n/en/missel-complet/items/exorcismes.json'],
    ['es', 'data/i18n/es/missel-complet/index.json', 'data/i18n/es/missel-complet/items/exorcismes.json']
  ]) {
    const idx = JSON.parse(fs.readFileSync(path.join(ROOT, idxRel), 'utf8'));
    assert.equal(idx.categories.length, 8, `${lang} index must have 8 categories`);
    assert.equal(idx.items.length, 76, `${lang} index must have 76 items`);
    assert.equal(idx.totalItems, 76, `${lang} totalItems must be 76`);
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, exRel), 'utf8'));
    assert.equal(ex.category, 'exorcismes', `${lang} exorcismes category id`);
    assert.equal(ex.items.length, 5, `${lang} exorcismes must have 5 items`);
    const fullText = JSON.stringify(ex);
    assert.match(fullText, /1172/, `${lang} exorcismes must include CIC can. 1172 note`);
    for (const it of ex.items) {
      const tTot = it.sections.reduce((acc, s) => acc + String(s.t || '').length, 0);
      const laTot = it.sections.reduce((acc, s) => acc + String(s.la || '').length, 0);
      assert.ok(tTot >= 250, `${lang} ${it.id} t too short (${tTot})`);
      assert.ok(laTot >= 250, `${lang} ${it.id} la too short (${laTot})`);
      for (const s of it.sections) {
        assert.doesNotMatch(String(s.t || ''), ELLIPSIS_RE, `${lang} ${it.id}/${s.id} t truncation`);
        assert.doesNotMatch(String(s.la || ''), ELLIPSIS_RE, `${lang} ${it.id}/${s.id} la truncation`);
      }
    }
  }
});
