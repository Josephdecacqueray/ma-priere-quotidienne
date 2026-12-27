#!/usr/bin/env node
/* =========================================================
   AUDIT STATIQUE INTÉGRAL (100 % DU PROJET — ZÉRO DÉPENDANCE)
   - Syntaxe ESM (node --check) sur 100 % des fichiers JS/MJS
   - Graphe d'imports, symboles exportés, cycles & fichiers orphelins
   - Scan sécurité (innerHTML, eval, secrets exposés, http:// non locaux)
   - Parité i18n FR / EN / ES (100 % des clés)
   - Vérification sw.js PRECACHE_URLS & OFFLINE_EXTRA_ASSETS
   - Vérification CSS (accolades, variables non définies)
   - Vérification HTML (IDs dupliqués, assets locaux)
   - Vérification DDL SQL migrations 0001..0007 en mémoire (node:sqlite)
   ========================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const errors = [];
const warnings = [];

function walkFiles(dir, filterFn, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['node_modules', '.git', '.wrangler', 'backups', 'data', 'vendor', 'fonts', 'icons', 'img'].includes(ent.name)) continue;
      walkFiles(full, filterFn, acc);
    } else if (ent.isFile() && filterFn(full)) {
      acc.push(full);
    }
  }
  return acc;
}

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

// 1. Collect all JS/MJS files
const jsFiles = walkFiles(ROOT, (f) => /\.(js|mjs)$/.test(f));
console.log(`[1/9] Vérification syntaxe sur ${jsFiles.length} fichiers JS/MJS...`);
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`SYNTAX ${rel(f)}: ${err.stderr?.toString()?.trim() || err.message}`);
  }
}

// 2. Import graph, named exports, circular dependencies & orphan check
console.log('[2/9] Analyse du graphe d’imports, exports et dépendances circulaires...');
const importGraph = new Map();
const exportsByFile = new Map();

function collectExports(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const asMatch = cleaned.match(/\bas\s+([A-Za-z_$][\w$]*)$/);
      names.add(asMatch ? asMatch[1] : cleaned.split(/\s+/)[0]);
    }
  }
  if (/export\s+default\b/.test(src)) names.add('default');
  return names;
}

for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  exportsByFile.set(f, collectExports(src));
}

for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  // Strip single-line and block comments lightly for import scanning
  const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  const deps = [];
  // Static imports: import { a, b } from './x.js' or import x from './x.js'
  const staticRe = /import\s+(?:([\s\S]*?)\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const m of stripped.matchAll(staticRe)) {
    const clause = (m[1] || '').trim();
    const spec = m[2];
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(f), spec);
    if (!fs.existsSync(resolved)) {
      errors.push(`BROKEN_IMPORT ${rel(f)} -> ${spec}`);
      continue;
    }
    deps.push(resolved);
    // Verify named imports exist in target exports
    const braceMatch = clause.match(/\{([^}]+)\}/);
    if (braceMatch && exportsByFile.has(resolved)) {
      const targetExports = exportsByFile.get(resolved);
      for (const item of braceMatch[1].split(',')) {
        const clean = item.trim();
        if (!clean) continue;
        const orig = clean.split(/\s+as\s+/)[0].trim();
        if (orig && !targetExports.has(orig)) {
          errors.push(`MISSING_EXPORT ${rel(f)} imports '${orig}' not exported by ${rel(resolved)}`);
        }
      }
    }
  }
  // Dynamic imports: import('./x.js')
  const dynRe = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of stripped.matchAll(dynRe)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(f), spec);
    if (!fs.existsSync(resolved)) {
      errors.push(`BROKEN_DYNAMIC_IMPORT ${rel(f)} -> ${spec}`);
      continue;
    }
    deps.push(resolved);
  }
  importGraph.set(f, deps);
}

// Detect circular dependencies via DFS
const visiting = new Set();
const visited = new Set();
const cycleReports = new Set();
function dfs(node, stack) {
  visiting.add(node);
  for (const nxt of importGraph.get(node) || []) {
    if (visiting.has(nxt)) {
      const idx = stack.indexOf(nxt);
      const cyc = [...stack.slice(idx), nxt].map(rel).join(' -> ');
      if (!cycleReports.has(cyc)) {
        cycleReports.add(cyc);
        warnings.push(`CIRCULAR_DEP: ${cyc}`);
      }
    } else if (!visited.has(nxt)) {
      dfs(nxt, [...stack, nxt]);
    }
  }
  visiting.delete(node);
  visited.add(node);
}
for (const f of jsFiles) {
  if (!visited.has(f)) dfs(f, [f]);
}

// Check orphan JS files in js/ and worker/src/
const referenced = new Set();
for (const deps of importGraph.values()) {
  for (const d of deps) referenced.add(d);
}
for (const entry of [
  'js/app.js', 'js/theme-init.js', 'js/static-page-i18n.js', 'admin/admin.js', 'admin/admin-boot.js',
  'worker/src/index.js', 'sw.js'
]) {
  const full = path.join(ROOT, entry);
  if (fs.existsSync(full)) referenced.add(full);
}
for (const f of jsFiles) {
  const r = rel(f);
  if ((r.startsWith('js/') || r.startsWith('worker/src/') || r.startsWith('admin/')) && !referenced.has(f)) {
    warnings.push(`ORPHAN_JS_FILE: ${r}`);
  }
}

// 3. Security & hygiene scan across JS/HTML
console.log('[3/9] Scan sécurité (DOM XSS, eval, secrets exposés)...');
const secretPatterns = [
  { name: 'PRIVATE_KEY', re: /-----BEGIN\s+[A-Z ]*PRIVATE KEY-----/ },
  { name: 'STRIPE_OR_RESEND_KEY', re: /\b(?:re_[A-Za-z0-9]{20,}|xkeysib-[A-Za-z0-9-]{20,}|sk_live_[A-Za-z0-9]{16,})\b/ },
  { name: 'AWS_ACCESS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/ }
];
const domDangerRe = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new\s+Function\()/g;

for (const f of jsFiles) {
  const r = rel(f);
  if (r.startsWith('scripts/')) continue;
  const rawSrc = fs.readFileSync(f, 'utf8');
  // Preserve line numbers while blanking out block comments
  const noBlockComments = rawSrc.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\r\n]/g, ' '));
  const lines = noBlockComments.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) return;
    if (domDangerRe.test(line)) {
      errors.push(`UNSAFE_DOM_OR_EVAL ${r}:${idx + 1}: ${trimmed.slice(0, 100)}`);
    }
    domDangerRe.lastIndex = 0;
    for (const sp of secretPatterns) {
      if (sp.re.test(line)) {
        errors.push(`SECRET_EXPOSED (${sp.name}) ${r}:${idx + 1}`);
      }
    }
  });
}

// 4. Hygiene scan: console.log / debugger / TODO / FIXME
console.log('[4/9] Scan hygiène (debugger, console.log en prod, TODO/FIXME)...');
for (const f of jsFiles) {
  const r = rel(f);
  if (r.startsWith('scripts/') || r.startsWith('tests/')) continue;
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (/^\s*debugger\b/.test(line)) {
      errors.push(`DEBUGGER_STMT ${r}:${idx + 1}`);
    }
    if (!trimmed.startsWith('//') && !trimmed.startsWith('*') && /\bconsole\.log\s*\(/.test(line)) {
      warnings.push(`CONSOLE_LOG ${r}:${idx + 1}: ${trimmed.slice(0, 90)}`);
    }
    if (/\b(?:TODO|FIXME|HACK|XXX)\b/.test(line)) {
      warnings.push(`TODO_MARKER ${r}:${idx + 1}: ${trimmed.slice(0, 90)}`);
    }
  });
}

// 5. Service Worker precache check
console.log('[5/9] Vérification intégrité sw.js PRECACHE_URLS & OFFLINE_EXTRA_ASSETS...');
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
for (const m of swSrc.matchAll(/'(\.\/[^']+)'/g)) {
  const u = m[1];
  if (u === './') continue;
  const target = path.join(ROOT, u.slice(2));
  if (!fs.existsSync(target)) {
    errors.push(`SW_MISSING_ASSET: ${u}`);
  }
}

// 6. i18n parity check (FR / EN / ES)
console.log('[6/9] Vérification parité i18n FR / EN / ES...');
try {
  const i18nMod = await import('file://' + path.join(ROOT, 'js', 'i18n.js').replace(/\\/g, '/'));
  const dicts = typeof i18nMod.getI18nDictionaries === 'function' ? i18nMod.getI18nDictionaries() : null;
  if (dicts?.fr && dicts?.en && dicts?.es) {
    const frK = new Set(Object.keys(dicts.fr));
    const enK = new Set(Object.keys(dicts.en));
    const esK = new Set(Object.keys(dicts.es));
    for (const k of frK) {
      if (!enK.has(k)) errors.push(`I18N_MISSING_EN: ${k}`);
      if (!esK.has(k)) errors.push(`I18N_MISSING_ES: ${k}`);
      if (!String(dicts.fr[k] || '').trim()) errors.push(`I18N_EMPTY_FR: ${k}`);
      if (enK.has(k) && !String(dicts.en[k] || '').trim()) errors.push(`I18N_EMPTY_EN: ${k}`);
      if (esK.has(k) && !String(dicts.es[k] || '').trim()) errors.push(`I18N_EMPTY_ES: ${k}`);
    }
    for (const k of enK) {
      if (!frK.has(k)) errors.push(`I18N_EXTRA_EN: ${k}`);
    }
    for (const k of esK) {
      if (!frK.has(k)) errors.push(`I18N_EXTRA_ES: ${k}`);
    }
    console.log(`      Clés i18n : FR=${frK.size}, EN=${enK.size}, ES=${esK.size} (exports=${Object.keys(i18nMod).length})`);
  } else {
    errors.push('I18N_DICT_EXPORT_MISSING');
  }
} catch (err) {
  errors.push(`I18N_CHECK_ERROR: ${err.message}`);
}

// 7. CSS balanced braces & undefined CSS vars check
console.log('[7/9] Vérification CSS (accolades & variables personnalisées)...');
for (const cssRel of ['css/styles.css', 'admin/admin.css']) {
  const full = path.join(ROOT, cssRel);
  const css = fs.readFileSync(full, 'utf8');
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of clean) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) {
        errors.push(`CSS_UNBALANCED_CLOSE ${cssRel}`);
        break;
      }
    }
  }
  if (depth !== 0) errors.push(`CSS_UNBALANCED_BRACES ${cssRel}: remaining depth=${depth}`);

  const definedVars = new Set();
  for (const m of clean.matchAll(/(--[a-zA-Z0-9-_]+)\s*:/g)) definedVars.add(m[1]);
  // Vars set dynamically via JS style.setProperty
  for (const f of jsFiles) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/setProperty\(\s*['"](--[a-zA-Z0-9-_]+)['"]/g)) definedVars.add(m[1]);
  }
  const missingVars = new Set();
  for (const m of clean.matchAll(/var\(\s*(--[a-zA-Z0-9-_]+)\s*\)/g)) {
    if (!definedVars.has(m[1])) missingVars.add(m[1]);
  }
  for (const mv of missingVars) {
    warnings.push(`CSS_UNDEF_VAR_NO_FALLBACK ${cssRel}: ${mv}`);
  }
}

// 8. HTML duplicate IDs, local asset references & JS->HTML dead ID cross-check (F-10)
console.log('[8/9] Vérification HTML (IDs dupliqués, liens locaux & croisement IDs JS)...');
const knownHtmlIds = new Set();
for (const htmlRel of ['index.html', 'admin/index.html', 'privacy.html', 'terms.html', '404.html']) {
  const full = path.join(ROOT, htmlRel);
  const html = fs.readFileSync(full, 'utf8');
  const seenIds = new Set();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
    const id = m[1];
    if (seenIds.has(id)) errors.push(`HTML_DUPLICATE_ID ${htmlRel}: #${id}`);
    seenIds.add(id);
    knownHtmlIds.add(id);
  }
  for (const m of html.matchAll(/(?:src|href)="(\.?\/[^"#?]+)"/g)) {
    const ref = m[1];
    if (ref === '/' || ref === './' || ref === '/admin/' || ref.startsWith('/api/')) continue;
    const target = ref.startsWith('./')
      ? path.resolve(path.dirname(full), ref)
      : path.join(ROOT, ref.replace(/^\/+/, ''));
    if (!fs.existsSync(target)) {
      errors.push(`HTML_BROKEN_ASSET ${htmlRel}: ${ref}`);
    }
  }
}
const clientJsFiles = jsFiles.filter((f) => {
  const r = rel(f);
  return r.startsWith('js/') || r.startsWith('admin/');
});
const dynamicJsIds = new Set();
for (const f of clientJsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\.id\s*=\s*['"]([a-zA-Z0-9_-]+)['"]/g)) dynamicJsIds.add(m[1]);
  for (const m of src.matchAll(/\b(?:id|domId)\s*:\s*['"]([a-zA-Z0-9_-]+)['"]/g)) dynamicJsIds.add(m[1]);
  for (const m of src.matchAll(/setAttribute\(\s*['"]id['"]\s*,\s*['"]([a-zA-Z0-9_-]+)['"]/g)) dynamicJsIds.add(m[1]);
}
for (const f of clientJsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const r = rel(f);
  for (const m of src.matchAll(/(?:\$|getElementById)\(\s*['"]([a-zA-Z0-9_-]+)['"]\s*\)/g)) {
    const id = m[1];
    if (!knownHtmlIds.has(id) && !dynamicJsIds.has(id)) {
      errors.push(`DEAD_DOM_ID ${r}: #${id}`);
    }
  }
}

// 9. SQLite in-memory migration verification (ZERO disk / remote touch)
console.log('[9/9] Vérification DDL des migrations SQL en mémoire (node:sqlite)...');
try {
  const db = new DatabaseSync(':memory:');
  const migDir = path.join(ROOT, 'worker', 'migrations');
  const migs = fs.readdirSync(migDir).filter((n) => n.endsWith('.sql')).sort();
  for (const mf of migs) {
    const sql = fs.readFileSync(path.join(migDir, mf), 'utf8');
    db.exec(sql);
  }
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
  console.log(`      ${migs.length} migrations appliquées en mémoire -> ${tables.length} tables OK (${tables.join(', ')})`);
  db.close();
} catch (err) {
  errors.push(`SQL_MIGRATION_ERROR: ${err.message}`);
}

console.log('\n================ RÉSUMÉ AUDIT STATIQUE ================');
console.log(`Erreurs bloquantes : ${errors.length}`);
for (const e of errors) console.log(`  [ERROR] ${e}`);
console.log(`Avertissements     : ${warnings.length}`);
for (const w of warnings) console.log(`  [WARN]  ${w}`);

if (errors.length > 0) process.exit(1);
console.log('STATUT : 100 % OK (0 erreur bloquante).');
