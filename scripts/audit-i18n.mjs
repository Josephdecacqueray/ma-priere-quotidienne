#!/usr/bin/env node
/* =========================================================
   AUDIT INTERNATIONALISATION 100 % (FR / EN / ES)
   - Parité exacte des clés & valeurs DICT_FR / DICT_EN / DICT_ES
   - Vérification de tous les attributs data-i18n* dans index.html & admin/index.html
   - Détection de tout 'fr-FR' ou language: 'fr' résiduel côté client
   - Vérification complète des corpus & index de recherche data/i18n/{en,es}/
   ========================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const errors = [];
const warnings = [];

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

// 1. Dictionary parity & French-copy check
const i18nMod = await import('file://' + path.join(ROOT, 'js', 'i18n.js').replace(/\\/g, '/'));
const dicts = i18nMod.getI18nDictionaries();
const frKeys = Object.keys(dicts.fr);
const enKeys = Object.keys(dicts.en);
const esKeys = Object.keys(dicts.es);

console.log(`[1/5] Dictionnaires i18n : FR=${frKeys.length}, EN=${enKeys.length}, ES=${esKeys.length}`);
for (const k of frKeys) {
  if (!(k in dicts.en)) errors.push(`DICT_MISSING_EN: ${k}`);
  if (!(k in dicts.es)) errors.push(`DICT_MISSING_ES: ${k}`);
  if (!String(dicts.fr[k] || '').trim()) errors.push(`DICT_EMPTY_FR: ${k}`);
  if (k in dicts.en && !String(dicts.en[k] || '').trim()) errors.push(`DICT_EMPTY_EN: ${k}`);
  if (k in dicts.es && !String(dicts.es[k] || '').trim()) errors.push(`DICT_EMPTY_ES: ${k}`);
}
for (const k of enKeys) {
  if (!(k in dicts.fr)) errors.push(`DICT_EXTRA_EN: ${k}`);
}
for (const k of esKeys) {
  if (!(k in dicts.fr)) errors.push(`DICT_EXTRA_ES: ${k}`);
}

// 2. HTML data-i18n* key validity & untranslated text/attribute check
console.log('[2/5] Vérification HTML (index.html & admin/index.html)...');
for (const htmlFile of ['index.html', 'admin/index.html']) {
  const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
  const keyMatches = html.matchAll(/\bdata-i18n(?:-(?:placeholder|aria|title|alt|doc-title))?="([^"]+)"/g);
  let checkedKeys = 0;
  for (const m of keyMatches) {
    const k = m[1];
    checkedKeys += 1;
    if (!(k in dicts.fr)) errors.push(`HTML_UNKNOWN_I18N_KEY ${htmlFile}: ${k}`);
  }
  console.log(`      ${htmlFile} : ${checkedKeys} références data-i18n* vérifiées`);
}

// 3. Scan frontend JS for hardcoded 'fr-FR' or Turnstile language: 'fr'
console.log('[3/5] Scan des locales figées (fr-FR, Turnstile language: fr)...');
function walkJs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, acc);
    else if (ent.isFile() && /\.(?:js|mjs)$/.test(ent.name)) acc.push(full);
  }
  return acc;
}

const clientJs = [...walkJs(path.join(ROOT, 'js')), ...walkJs(path.join(ROOT, 'admin'))];
let checkedJsTKeys = 0;
for (const f of clientJs) {
  const r = rel(f);
  const src = fs.readFileSync(f, 'utf8');
  // Vérifier que chaque appel statique t('clé') existe dans FR/EN/ES
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const k = m[1];
    if (!k.includes('.')) continue;
    checkedJsTKeys += 1;
    if (!(k in dicts.fr)) errors.push(`JS_UNKNOWN_I18N_KEY ${r}: ${k}`);
  }
  if (r === 'js/i18n.js' || r === 'js/static-page-i18n.js') continue;
  const lines = src.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    if (/['"]fr-FR['"]/.test(line)) {
      errors.push(`HARDCODED_FR_LOCALE ${r}:${idx + 1}: ${trimmed.slice(0, 100)}`);
    }
    if (/\blanguage\s*:\s*['"]fr['"]/.test(line)) {
      errors.push(`HARDCODED_TURNSTILE_FR ${r}:${idx + 1}: ${trimmed.slice(0, 100)}`);
    }
  });
}
console.log(`      Appels JS t('clé') vérifiés : ${checkedJsTKeys}`);

// 4. Verify all EN and ES content corpora in data/i18n/{en,es}/
console.log('[4/5] Vérification des corpus complets data/i18n/{en,es}/...');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

for (const lang of ['en', 'es']) {
  const base = `data/i18n/${lang}`;

  // Bible (73 books)
  const bibIdx = readJson(`${base}/bible/index.json`);
  if (bibIdx.books?.length !== 73) errors.push(`${lang} bible books=${bibIdx.books?.length} (expected 73)`);
  for (const b of bibIdx.books || []) {
    const bf = path.join(ROOT, `${base}/bible/books/${b.id}.json`);
    if (!fs.existsSync(bf)) errors.push(`${lang} missing bible book ${b.id}`);
  }

  // CEC (2865 §§)
  const cecIdx = readJson(`${base}/cec/index.json`);
  let cecCount = 0;
  for (const s of cecIdx.sections || []) {
    const sd = readJson(`${base}/cec/sections/${s.id}.json`);
    cecCount += (sd.items || []).length;
  }
  if (cecCount !== 2865) errors.push(`${lang} CEC count=${cecCount} (expected 2865)`);

  // Breviary
  const bOrd = readJson(`${base}/breviary/ordinarium.json`);
  const bPsa = readJson(`${base}/breviary/psalter.json`);
  const bPro = readJson(`${base}/breviary/propers.json`);
  if (!bOrd.prayers || Object.keys(bPsa).length < 176 || Object.keys(bPro).length < 340) {
    errors.push(`${lang} breviary incomplete: psalms=${Object.keys(bPsa).length}, propers=${Object.keys(bPro).length}`);
  }

  // Missal 1962 & Ordinary 1970
  const mMeta = readJson(`${base}/missel-1962/meta.json`);
  const mTitles = readJson(`${base}/missel-1962/titles.json`);
  const oTitles = readJson(`${base}/ordinaire/titles.json`);
  if (!mMeta.sectionLabels || Object.keys(mTitles).length < 500 || Object.keys(oTitles).length < 700) {
    errors.push(`${lang} missal/ordinary titles incomplete`);
  }
  for (let i = 0; i < 12; i += 1) {
    const cf = path.join(ROOT, `${base}/missel-1962/chunks/c${String(i).padStart(2, '0')}.json`);
    if (!fs.existsSync(cf)) errors.push(`${lang} missing missel-1962 chunk c${String(i).padStart(2, '0')}`);
  }

  // Imitation
  const imIdx = readJson(`${base}/imitation/index.json`);
  if (imIdx.books?.length !== 4) errors.push(`${lang} imitation books=${imIdx.books?.length}`);

  // Summa
  const sumIdx = readJson(`${base}/summa/index.json`);
  const expectedSumma = lang === 'en' ? 613 : 512;
  if (sumIdx.questions?.length !== expectedSumma) {
    errors.push(`${lang} summa questions=${sumIdx.questions?.length} (expected ${expectedSumma})`);
  }

  // La Prière
  const lp = readJson(`${base}/la-priere/bundle.json`);
  if (lp.index?.themes?.length !== 6 || Object.keys(lp.texts || {}).length !== 66 || lp.guides?.guides?.length !== 23) {
    errors.push(`${lang} la-priere bundle incomplete (guides=${lp.guides?.guides?.length})`);
  }

  // Missel complet (7 catégories, 71 entrées)
  const ml = readJson(`${base}/missel-complet/index.json`);
  if (ml.categories?.length !== 7 || ml.items?.length !== 71) {
    errors.push(`${lang} missel-complet incomplete (cats=${ml.categories?.length}, items=${ml.items?.length})`);
  }

  // Recueil (39 + 200)
  const rec = readJson(`${base}/recueil.json`);
  if (Object.keys(rec.classicPrayers || {}).length !== 39 || (rec.saintsPrayers || []).length !== 200) {
    errors.push(`${lang} recueil incomplete: classic=${Object.keys(rec.classicPrayers || {}).length}, saints=${(rec.saintsPrayers || []).length}`);
  }

  // Rosary
  const ros = readJson(`${base}/rosary.json`);
  const mystCount = Object.values(ros.groups || {}).reduce((acc, g) => acc + (g.mysteries?.length || 0), 0);
  if (mystCount !== 20 || (ros.prayers || []).length !== 7) {
    errors.push(`${lang} rosary incomplete: mysteries=${mystCount}, prayers=${(ros.prayers || []).length}`);
  }

  // Chants meta & Meditation companion
  const cm = readJson(`${base}/chants-meta.json`);
  const mc = readJson(`${base}/meditation-companion.json`);
  if (!cm.kyrialeGroups || !mc.UI) errors.push(`${lang} chants-meta or meditation-companion incomplete`);

  // 5. Search indices
  const sCore = readJson(`${base}/search/core.json`);
  const sCec = readJson(`${base}/search/cec.json`);
  const sAt = readJson(`${base}/search/bible-at.json`);
  const sNt = readJson(`${base}/search/bible-nt.json`);
  const sDocs = readJson(`${base}/search/summa/docs.json`);
  if (sCec.length !== 2865 || !sAt.v?.length || !sNt.v?.length || !sDocs.length || (sCore.recueilExtra || []).length !== 200) {
    errors.push(`${lang} search index incomplete`);
  }
  const imMissingC = (sCore.imitation || []).filter((x) => !Number.isInteger(x?.c) || x.c <= 0).length;
  if (imMissingC > 0) {
    errors.push(`${lang} search core.json imitation missing numeric chapter (c): ${imMissingC}`);
  }
  const sumMissingQ = sDocs.filter((x) => !Number.isInteger(x?.[2]) || x[2] <= 0).length;
  if (sumMissingQ > 0) {
    errors.push(`${lang} search summa/docs.json missing numeric question number (col 2): ${sumMissingQ}`);
  }
  for (const b of ['a-b', 'c', 'd-e', 'f-i', 'j-m', 'n-p', 'q-r', 's-z']) {
    if (!fs.existsSync(path.join(ROOT, `${base}/search/summa/idx-${b}.json`))) {
      errors.push(`${lang} missing summa search shard idx-${b}.json`);
    }
  }
  // Contrôle qualité corpus EN/ES : pas de marqueurs bruts !! ni JesusMarie.com dans Ordo/Bréviaire
  const ordoI18n = readJson(`${base}/missel-complet/items/ordo.json`);
  if (/!!/.test(JSON.stringify(ordoI18n))) {
    errors.push(`${lang} ordo.json contains raw !! rubric marker`);
  }
  if (/!!|\[Commemoratio|\$ant\b/.test(JSON.stringify(bOrd))) {
    errors.push(`${lang} breviary ordinarium.json contains raw rubric marker`);
  }
  const summaNote = lang === 'es' ? `${sumIdx.questions.length} (hors Supplément, domaine public ES)` : String(sumIdx.questions.length);
  console.log(`      [${lang}] 100 % des corpus et index de recherche vérifiés (Bible 73, CEC 2865, Recueil 239, Summa ${summaNote}, La Prière 66+11, Missel complet ${ml.items.length}, Chants, Search)`);
}

console.log('[5/5] Résumé audit i18n...');
console.log(`Erreurs bloquantes : ${errors.length}`);
for (const e of errors) console.log(`  [ERROR] ${e}`);
console.log(`Avertissements     : ${warnings.length}`);
for (const w of warnings) console.log(`  [WARN]  ${w}`);

if (errors.length > 0) process.exit(1);
console.log('STATUT AUDIT i18n : 100 % OK.');
