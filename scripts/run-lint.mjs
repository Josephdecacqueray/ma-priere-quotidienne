#!/usr/bin/env node
/* =========================================================
   LANCEUR ESLINT STRICT (npm run lint)
   - Résout eslint depuis %USERPROFILE%\.mpq-local-runtime\lint-tools\node_modules
     (ou MPQ_LINT_TOOLS_DIR en CI) afin de garder le dépôt sans node_modules/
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
    ? path.join(process.env.MPQ_LINT_TOOLS_DIR, 'eslint', 'bin', 'eslint.js')
    : '',
  path.join(os.homedir(), '.mpq-local-runtime', 'lint-tools', 'node_modules', 'eslint', 'bin', 'eslint.js'),
  path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js')
].filter(Boolean);

const eslintBin = candidates.find((p) => fs.existsSync(p));
if (!eslintBin) {
  console.error(
    'ESLint introuvable. Installez eslint@9 dans %USERPROFILE%\\.mpq-local-runtime\\lint-tools ' +
    '(ou définissez MPQ_LINT_TOOLS_DIR).'
  );
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
const targets = extraArgs.length > 0 ? extraArgs : ['.'];

const res = spawnSync(
  process.execPath,
  [eslintBin, '--config', path.join(ROOT, 'eslint.config.mjs'), '--max-warnings', '0', ...targets],
  {
    cwd: ROOT,
    stdio: 'inherit'
  }
);

process.exit(res.status ?? 1);
