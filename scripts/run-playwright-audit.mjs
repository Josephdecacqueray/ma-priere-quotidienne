#!/usr/bin/env node
/* =========================================================
   LANCEUR PLAYWRIGHT AUDIT (npm run test:audit)
   - Résout @playwright/test depuis %USERPROFILE%\.mpq-local-runtime\audit-tools\
     afin de ne jamais polluer le dossier Google Drive avec node_modules/
   - Exécute playwright.audit.config.mjs sur la sandbox locale isolée
   ========================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const externalToolsNodeModules = path.join(os.homedir(), '.mpq-local-runtime', 'audit-tools', 'node_modules');
const localNodeModules = path.join(ROOT, 'node_modules');

const pwCliCandidates = [
  path.join(externalToolsNodeModules, '@playwright', 'test', 'cli.js'),
  path.join(localNodeModules, '@playwright', 'test', 'cli.js')
];
const pwCli = pwCliCandidates.find((p) => fs.existsSync(p));
if (!pwCli) {
  console.error(
    'Playwright introuvable. Installez @playwright/test dans %USERPROFILE%\\.mpq-local-runtime\\audit-tools ' +
    '(PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install @playwright/test).'
  );
  process.exit(1);
}

const nodePathParts = [externalToolsNodeModules, localNodeModules, process.env.NODE_PATH || ''].filter(Boolean);
const extraArgs = process.argv.slice(2);

const res = spawnSync(
  process.execPath,
  [pwCli, 'test', '--config', path.join(ROOT, 'playwright.audit.config.mjs'), ...extraArgs],
  {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_PATH: nodePathParts.join(path.delimiter)
    }
  }
);

process.exit(res.status ?? 1);
