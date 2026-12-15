#!/usr/bin/env node
/* =========================================================
   SERVEUR ISOLÉ POUR LA SUITE PLAYWRIGHT E2E (RÈGLE N°0)
   - Crée une sandbox SQLite/D1 jetable dans %USERPROFILE%\.mpq-local-runtime\
   - Applique les 7 migrations localement (zéro contact production)
   - Démarre Wrangler local (127.0.0.1:8788) avec secrets isolés + relais désactivés
   - Pré-crée le compte owner isolé __audit_test_admin@example.test
   - Démarre scripts/local-dev-server.mjs (127.0.0.1:4174 -> proxy 8788)
   - Tue proprement tous les sous-processus et supprime la sandbox à l'arrêt
   ========================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WORKER_DIR = path.join(ROOT, 'worker');
const RUNTIME_DIR = path.join(os.homedir(), '.mpq-local-runtime');
const WRANGLER_JS = path.join(RUNTIME_DIR, 'worker-tools', 'node_modules', 'wrangler', 'bin', 'wrangler.js');

const WEB_PORT = Number(process.env.MPQ_AUDIT_WEB_PORT || 4174);
const API_PORT = Number(process.env.MPQ_AUDIT_API_PORT || 8788);
const INSPECTOR_PORT = Number(process.env.MPQ_AUDIT_INSPECTOR_PORT || 9232);
const SANDBOX_DIR = path.join(RUNTIME_DIR, `audit-sandbox-e2e-${process.pid}-${Date.now()}`);
const D1_PERSIST_DIR = path.join(SANDBOX_DIR, 'd1-state');

const ADMIN_EMAIL = '__audit_test_admin@example.test';
const ADMIN_PASS = 'AuditAdmin-2026!#99';
const OWNER_CODE = 'audit_e2e_local_owner_code_only_32chars';

let workerProc = null;
let webProc = null;
let shuttingDown = false;

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch { /* ignoré */ }
}

function cleanupAndExit(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(webProc);
  killTree(workerProc);
  try {
    fs.rmSync(SANDBOX_DIR, { recursive: true, force: true });
  } catch { /* best effort */ }
  process.exit(code);
}

process.on('SIGINT', () => cleanupAndExit(0));
process.on('SIGTERM', () => cleanupAndExit(0));
process.on('exit', () => {
  killTree(webProc);
  killTree(workerProc);
});

async function waitUrl(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* en attente */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timeout en attendant ${url}`);
}

async function main() {
  if (!fs.existsSync(WRANGLER_JS)) {
    throw new Error(`Wrangler introuvable : ${WRANGLER_JS}`);
  }
  fs.mkdirSync(D1_PERSIST_DIR, { recursive: true });

  // 1. Générer un wrangler.toml isolé dans SANDBOX_DIR (garantit que worker/.dev.vars n'est JAMAIS chargé)
  const workerMainPosix = path.join(WORKER_DIR, 'src', 'index.js').replace(/\\/g, '/');
  const workerMigPosix = path.join(WORKER_DIR, 'migrations').replace(/\\/g, '/');
  const sandboxConfigPath = path.join(SANDBOX_DIR, 'wrangler.sandbox.toml');
  fs.writeFileSync(
    sandboxConfigPath,
    [
      'name = "ma-priere-api-audit-sandbox"',
      `main = "${workerMainPosix}"`,
      'compatibility_date = "2025-02-01"',
      '[[d1_databases]]',
      'binding = "DB"',
      'database_name = "ma_priere_db"',
      'database_id = "00000000-0000-0000-0000-000000000000"',
      `migrations_dir = "${workerMigPosix}"`,
      '[vars]',
      'ENVIRONMENT = "development"',
      `APP_ORIGIN = "http://127.0.0.1:${WEB_PORT},http://localhost:${WEB_PORT}"`,
      `APP_URL = "http://127.0.0.1:${WEB_PORT}/"`,
      'MAX_USERS = "1000"',
      'MAX_USER_TEXT_BYTES = "2097152"',
      'MAX_PUSH_PER_CRON = "40"',
      'EMAIL_RELAY_PROVIDER = "brevo"',
      'VAPID_SUBJECT = "mailto:noreply@ma-priere-quotidienne.app"'
    ].join('\n'),
    'utf8'
  );

  // Appliquer les 7 migrations localement sur la sandbox jetable
  const mig = spawnSync(
    process.execPath,
    [WRANGLER_JS, 'd1', 'migrations', 'apply', 'ma_priere_db', '--config', sandboxConfigPath, '--local', '--persist-to', D1_PERSIST_DIR],
    { cwd: SANDBOX_DIR, encoding: 'utf8', input: 'y\n' }
  );
  if (mig.status !== 0) {
    throw new Error(`Migrations E2E locales échouées:\n${mig.stdout}\n${mig.stderr}`);
  }

  // 2. Démarrer le Worker local isolé (0 secret de production, 0 .dev.vars, 0 relais externe)
  workerProc = spawn(
    process.execPath,
    [
      WRANGLER_JS,
      'dev',
      '--config', sandboxConfigPath,
      '--local',
      '--persist-to', D1_PERSIST_DIR,
      '--ip', '127.0.0.1',
      '--port', String(API_PORT),
      '--inspector-port', String(INSPECTOR_PORT),
      '--var', 'ENVIRONMENT:development',
      '--var', 'JWT_SIGNING_KEY:audit_e2e_local_jwt_signing_key_isolated_32chars_min',
      '--var', `ADMIN_EMAIL:${ADMIN_EMAIL}`,
      '--var', `OWNER_MIGRATION_CODE:${OWNER_CODE}`,
      '--var', 'EMAIL_RELAY_KEY:',
      '--var', 'CONTACT_TARGET_EMAIL:',
      '--var', 'TURNSTILE_SECRET_KEY:',
      '--var', 'TURNSTILE_SITE_KEY:'
    ],
    { cwd: SANDBOX_DIR, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  workerProc.stdout?.resume();
  workerProc.stderr?.resume();
  workerProc.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[audit-webserver] Worker exited unexpectedly (${code})`);
      cleanupAndExit(1);
    }
  });

  await waitUrl(`http://127.0.0.1:${API_PORT}/health`, 30000);

  // 3. Créer le compte owner isolé __audit_test_admin@example.test pour les tests /admin/
  const regResp = await fetch(`http://127.0.0.1:${API_PORT}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: `http://127.0.0.1:${WEB_PORT}`
    },
    body: JSON.stringify({
      email: ADMIN_EMAIL,
      password: ADMIN_PASS,
      ownerCode: OWNER_CODE,
      deviceLabel: 'E2E Sandbox Owner'
    })
  });
  if (!regResp.ok) {
    const txt = await regResp.text().catch(() => '');
    throw new Error(`Échec création compte admin sandbox (${regResp.status}): ${txt}`);
  }

  // 4. Démarrer le serveur statique + proxy local sur 127.0.0.1:4174
  webProc = spawn(
    process.execPath,
    [path.join(ROOT, 'scripts', 'local-dev-server.mjs')],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        MPQ_HOST: '127.0.0.1',
        MPQ_PORT: String(WEB_PORT),
        MPQ_API_HOST: '127.0.0.1',
        MPQ_API_PORT: String(API_PORT)
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  webProc.stdout?.resume();
  webProc.stderr?.resume();
  webProc.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[audit-webserver] Web server exited unexpectedly (${code})`);
      cleanupAndExit(1);
    }
  });

  await waitUrl(`http://127.0.0.1:${WEB_PORT}/health`, 15000);
  console.log(`[audit-webserver] Prêt sur http://127.0.0.1:${WEB_PORT}/ (API sandbox 127.0.0.1:${API_PORT})`);

  // Garder vivant jusqu'au signal d'arrêt de Playwright
  setInterval(() => {}, 60000);
}

main().catch((err) => {
  console.error(`[audit-webserver] ERREUR: ${err?.message || err}`);
  cleanupAndExit(1);
});
