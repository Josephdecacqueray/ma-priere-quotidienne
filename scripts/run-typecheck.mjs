#!/usr/bin/env node
/* =========================================================
   LANCEUR TYPESCRIPT CHECKJS (npm run typecheck)
   - Résout typescript/bin/tsc depuis %USERPROFILE%\.mpq-local-runtime\lint-tools\node_modules
     (ou MPQ_LINT_TOOLS_DIR en CI) sans polluer le dépôt avec node_modules/
   - Vérifie séparément le client navigateur (jsconfig.json) et le Worker (worker/jsconfig.json)
   ========================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const candidates = [
  process.env.MPQ_LINT_TOOLS_DIR
    ? path.join(process.env.MPQ_LINT_TOOLS_DIR, 'typescript', 'bin', 'tsc')
    : '',
  path.join(os.homedir(), '.mpq-local-runtime', 'lint-tools', 'node_modules', 'typescript', 'bin', 'tsc'),
  path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')
].filter(Boolean);

const tscBin = candidates.find((p) => fs.existsSync(p));
if (!tscBin) {
  console.error(
    'TypeScript (tsc) introuvable. Installez typescript@5 dans %USERPROFILE%\\.mpq-local-runtime\\lint-tools ' +
    '(ou définissez MPQ_LINT_TOOLS_DIR).'
  );
  process.exit(1);
}

for (const cfgRel of ['jsconfig.json', 'worker/jsconfig.json']) {
  console.log(`[typecheck] Vérification de ${cfgRel}...`);
  const res = spawnSync(
    process.execPath,
    [tscBin, '-p', path.join(ROOT, cfgRel), '--noEmit'],
    {
      cwd: ROOT,
      stdio: 'inherit'
    }
  );
  if ((res.status ?? 1) !== 0) {
    process.exit(res.status ?? 1);
  }
}

console.log('[typecheck] 100 % OK (0 erreur).');
