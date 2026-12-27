#!/usr/bin/env node
/* =========================================================
   TEST RÉEL DE CATASTROPHE SIMULÉE — DISASTER RECOVERY (100 % ISOLÉ)
   - RÈGLE N°0 : ZÉRO contact avec la production Cloudflare D1.
   - Crée une sandbox SQLite/D1 jetable dans %USERPROFILE%\.mpq-local-runtime\
   - Démarre le vrai Cloudflare Worker en mode --local --persist-to <sandbox>
   - Crée 2 comptes réels (__audit_test_alice & __audit_test_bob) + prières/neuvaines/intentions/réglages
   - Exécute backup-accounts.mjs (AES-256-GCM + SHA-256)
   - Vérifie l'absence de PII en clair, le rejet de mauvaise clé et d'archive altérée
   - DÉTRUIT 100 % des comptes et données de la sandbox locale
   - Prouve que la base est vide et que /api/auth/login renvoie 401
   - Exécute restore-accounts.mjs en mode --dry-run (prouve 0 écriture)
   - Exécute restore-accounts.mjs --confirm-restore (2× pour prouver l'idempotence + snapshot pré-restauration)
   - Prouve par vérification bit-à-bit ET vrais appels /api/auth/login + /api/sync que 100 % est revenu à l'identique !
   ========================================================= */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  DURABLE_TABLES,
  decryptBackupArchive,
  findLatestLocalWranglerSqlite
} from './dr-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WORKER_DIR = path.join(ROOT, 'worker');
const RUNTIME_DIR = path.join(os.homedir(), '.mpq-local-runtime');
const WRANGLER_JS = path.join(
  RUNTIME_DIR,
  'worker-tools',
  'node_modules',
  'wrangler',
  'bin',
  'wrangler.js'
);
const SANDBOX_OWNER_CODE = 'audit_dr_local_owner_code_only_32chars';

const DR_PORT = 8791;
const API_BASE = `http://127.0.0.1:${DR_PORT}`;
const SANDBOX_DIR = path.join(RUNTIME_DIR, `audit-sandbox-dr-${Date.now()}`);
const D1_PERSIST_DIR = path.join(SANDBOX_DIR, 'd1-state');
const BACKUP_OUT_DIR = path.join(SANDBOX_DIR, 'backups');
const ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');

function runNodeScript(scriptRel, args, envExtra = {}) {
  const res = spawnSync(process.execPath, [path.join(ROOT, scriptRel), ...args], {
    cwd: ROOT,
    env: { ...process.env, ...envExtra },
    encoding: 'utf8'
  });
  return res;
}

function killProcessTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch { /* ignoré */ }
}

async function waitForHealth(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${url}/health`);
      if (r.ok) return true;
    } catch { /* en attente */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Le Worker local sur ${url} n'a pas démarré dans le délai imparti.`);
}

async function apiJson(route, { method = 'GET', token = '', body = null } = {}) {
  const headers = { Origin: 'http://127.0.0.1:4173' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const resp = await fetch(`${API_BASE}${route}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, ok: resp.ok, data, setCookie: resp.headers.get('set-cookie') || '' };
}

function snapshotAllTables(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const out = {};
    for (const spec of DURABLE_TABLES) {
      out[spec.name] = db.prepare(`SELECT * FROM ${spec.name} ORDER BY ${spec.pk.join(', ')} ASC`).all();
    }
    return out;
  } finally {
    db.close();
  }
}

function ensureSandboxWranglerConfig() {
  const cfgPath = path.join(SANDBOX_DIR, 'wrangler.dr.toml');
  const mainPosix = path.join(WORKER_DIR, 'src', 'index.js').replace(/\\/g, '/');
  const migPosix = path.join(WORKER_DIR, 'migrations').replace(/\\/g, '/');
  fs.writeFileSync(
    cfgPath,
    [
      'name = "ma-priere-api-dr-sandbox"',
      `main = "${mainPosix}"`,
      'compatibility_date = "2025-02-01"',
      '[[d1_databases]]',
      'binding = "DB"',
      'database_name = "ma_priere_db"',
      'database_id = "00000000-0000-0000-0000-000000000000"',
      `migrations_dir = "${migPosix}"`,
      '[vars]',
      'ENVIRONMENT = "development"',
      'APP_ORIGIN = "http://127.0.0.1:4173,http://localhost:4173"',
      'APP_URL = "http://127.0.0.1:4173/"',
      'MAX_USERS = "1000"',
      'MAX_USER_TEXT_BYTES = "2097152"',
      'MAX_PUSH_PER_CRON = "40"',
      'EMAIL_RELAY_PROVIDER = "brevo"',
      'VAPID_SUBJECT = "mailto:noreply@ma-priere-quotidienne.app"'
    ].join('\n'),
    'utf8'
  );
  return cfgPath;
}

async function startLocalWorker() {
  assert.ok(fs.existsSync(WRANGLER_JS), `Wrangler introuvable à ${WRANGLER_JS}`);
  const cfgPath = ensureSandboxWranglerConfig();
  const args = [
    WRANGLER_JS,
    'dev',
    '--config', cfgPath,
    '--local',
    '--persist-to', D1_PERSIST_DIR,
    '--ip', '127.0.0.1',
    '--port', String(DR_PORT),
    '--inspector-port', '9231',
    '--var', 'ENVIRONMENT:development',
    '--var', 'JWT_SIGNING_KEY:audit_dr_local_jwt_signing_key_isolated_32chars_min',
    '--var', 'ADMIN_EMAIL:__audit_test_alice@example.test',
    '--var', `OWNER_MIGRATION_CODE:${SANDBOX_OWNER_CODE}`,
    '--var', 'EMAIL_RELAY_KEY:',
    '--var', 'CONTACT_TARGET_EMAIL:',
    '--var', 'TURNSTILE_SECRET_KEY:',
    '--var', 'TURNSTILE_SITE_KEY:'
  ];
  const proc = spawn(process.execPath, args, {
    cwd: SANDBOX_DIR,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  proc.stdout?.resume();
  let stderrTail = '';
  proc.stderr?.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-2000); });
  try {
    await waitForHealth(API_BASE);
  } catch (err) {
    killProcessTree(proc);
    throw new Error(`${err.message}\n${stderrTail}`);
  }
  return proc;
}

async function applyMigrationsLocally() {
  const cfgPath = ensureSandboxWranglerConfig();
  const res = spawnSync(
    process.execPath,
    [WRANGLER_JS, 'd1', 'migrations', 'apply', 'ma_priere_db', '--config', cfgPath, '--local', '--persist-to', D1_PERSIST_DIR],
    {
      cwd: SANDBOX_DIR,
      encoding: 'utf8',
      input: 'y\n'
    }
  );
  if (res.status !== 0) {
    throw new Error(`Migrations locales échouées:\n${res.stdout}\n${res.stderr}`);
  }
}

async function main() {
  console.log('=== EXERCICE DISASTER RECOVERY (SANDBOX LOCALE 100 % ISOLÉE) ===');
  console.log(`Sandbox jetable : ${SANDBOX_DIR}`);
  fs.mkdirSync(D1_PERSIST_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_OUT_DIR, { recursive: true });

  let workerProc = null;
  try {
    // 1. Migrations locales sur la sandbox vierge
    console.log('[1/8] Application des 8 migrations SQL dans la sandbox locale isolée...');
    await applyMigrationsLocally();

    // 2. Démarrage du vrai Worker sur la sandbox
    console.log('[2/8] Démarrage du Worker local sur 127.0.0.1:' + DR_PORT + '...');
    workerProc = await startLocalWorker();

    // 3. Création de 2 comptes réels (__audit_test_alice & __audit_test_bob) + données riches
    console.log('[3/8] Création de 2 comptes factices + synchronisation de données complètes...');
    const alicePw = 'AuditDR-Alice-2026!#99';
    const bobPw = 'AuditDR-Bob-2026!#88';

    const regAlice = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: '__audit_test_alice@example.test',
        password: alicePw,
        ownerCode: SANDBOX_OWNER_CODE,
        deviceLabel: 'DR Test Alice'
      }
    });
    assert.equal(regAlice.status, 201, `Register Alice failed: ${JSON.stringify(regAlice.data)}`);
    assert.equal(regAlice.data.user?.role, 'owner', 'Alice doit être owner dans la sandbox.');
    assert.match(regAlice.setCookie, /mpq_rt=.*HttpOnly/i, 'Cookie HttpOnly mpq_rt attendu sur register.');

    const regBob = await apiJson('/api/auth/register', {
      method: 'POST',
      body: { email: '__audit_test_bob@example.test', password: bobPw, deviceLabel: 'DR Test Bob' }
    });
    assert.equal(regBob.status, 201, `Register Bob failed: ${JSON.stringify(regBob.data)}`);
    assert.ok(regBob.data.devVerifyCode, 'devVerifyCode attendu en mode development.');

    // B07 : un compte non vérifié DOIT être rejeté en 403 EMAIL_NOT_VERIFIED sur /api/sync !
    const blockedBobSync = await apiJson('/api/sync', { token: regBob.data.accessToken });
    assert.equal(blockedBobSync.status, 403, `Sync non vérifié doit renvoyer 403, reçu ${blockedBobSync.status}`);
    assert.equal(blockedBobSync.data.code, 'EMAIL_NOT_VERIFIED');

    // Validation de l'e-mail de Bob avec son code HMAC-SHA256
    const verifyBob = await apiJson('/api/auth/verify-email', {
      method: 'POST',
      token: regBob.data.accessToken,
      body: { code: regBob.data.devVerifyCode }
    });
    assert.equal(verifyBob.status, 200, `Verify Bob failed: ${JSON.stringify(verifyBob.data)}`);

    // Compte Carol pour tester la protection RGPD anti-résurrection (B02)
    const carolPw = 'AuditDR-Carol-2026!#77';
    const regCarol = await apiJson('/api/auth/register', {
      method: 'POST',
      body: { email: '__audit_test_carol@example.test', password: carolPw, deviceLabel: 'DR Test Carol' }
    });
    assert.equal(regCarol.status, 201);
    const verifyCarol = await apiJson('/api/auth/verify-email', {
      method: 'POST',
      token: regCarol.data.accessToken,
      body: { code: regCarol.data.devVerifyCode }
    });
    assert.equal(verifyCarol.status, 200);

    const now = Date.now();
    const syncAlice = await apiJson('/api/sync', {
      method: 'POST',
      token: regAlice.data.accessToken,
      body: {
        prayers: [{
          id: 'prayer-alice-1',
          type: 'text',
          title: 'Prière de test Alice',
          content: 'Seigneur, gardez mes données intactes.',
          folder: 'Matin',
          pinned: true,
          createdAt: now,
          updatedAt: now
        }],
        novenas: [{
          id: 'novena-alice-1',
          title: 'Neuvaine Saint Joseph DR',
          prayerId: 'prayer-alice-1',
          intention: 'Intégrité des sauvegardes',
          totalDays: 9,
          startDate: '2026-12-13',
          completedDays: [1, 2, 3],
          reminder: { enabled: true, time: '08:30', channel: 'iphone' },
          createdAt: now,
          updatedAt: now
        }],
        intentions: [{
          id: 'intent-alice-1',
          text: 'Pour la fidélité quotidienne',
          done: false,
          createdAt: now,
          updatedAt: now
        }],
        rosaryState: { groupKey: 'glorieux', decadeIndex: 2, beadIndex: 5, updatedAt: now },
        settings: {
          themeMode: 'dark',
          fontSizePx: 17,
          driveSyncEnabled: false,
          rosaryCycle: 'full',
          missalLang: 'bi',
          liturgicalRite: 'ordinary',
          enabledModules: { breviary: true, bible: true, chants: true },
          uiPrefs: { pinnedChants: ['poly:tobi-bach-bwv-0227-m01'], lang: 'fr' },
          updatedAt: now
        }
      }
    });
    assert.equal(syncAlice.status, 200, `Sync Alice failed: ${JSON.stringify(syncAlice.data)}`);

    const syncBob = await apiJson('/api/sync', {
      method: 'POST',
      token: regBob.data.accessToken,
      body: {
        prayers: [{
          id: 'prayer-bob-1',
          type: 'text',
          title: 'Prière privée de Bob',
          content: 'Confidentiel Bob uniquement.',
          folder: 'Soir',
          pinned: false,
          createdAt: now,
          updatedAt: now
        }],
        intentions: [{
          id: 'intent-bob-1',
          text: 'Intention secrète de Bob',
          done: false,
          createdAt: now,
          updatedAt: now
        }],
        settings: { themeMode: 'light', fontSizePx: 15.5, liturgicalRite: '1962', updatedAt: now }
      }
    });
    assert.equal(syncBob.status, 200, `Sync Bob failed: ${JSON.stringify(syncBob.data)}`);

    // Créer aussi une annonce admin (Alice = owner)
    const annRes = await apiJson('/api/admin/announcements', {
      method: 'POST',
      token: regAlice.data.accessToken,
      body: { title: 'Annonce DR V19', versionLabel: 'V19', body: 'Test sauvegarde annonce.', status: 'published' }
    });
    assert.equal(annRes.status, 201, `Create announcement failed: ${JSON.stringify(annRes.data)}`);

    // Arrêter temporairement le Worker pour flusher WAL SQLite proprement
    killProcessTree(workerProc);
    workerProc = null;
    await new Promise((r) => setTimeout(r, 600));

    const sqlitePath = findLatestLocalWranglerSqlite(D1_PERSIST_DIR);
    assert.ok(sqlitePath, 'Fichier SQLite de la sandbox D1 introuvable.');
    const beforeSnapshot = snapshotAllTables(sqlitePath);
    assert.equal(beforeSnapshot.users.length, 3, '3 comptes attendus avant catastrophe (Alice, Bob, Carol).');
    assert.equal(beforeSnapshot.prayers.length, 2, '2 prières attendues avant catastrophe.');
    assert.equal(beforeSnapshot.novenas.length, 1, '1 neuvaine attendue avant catastrophe.');
    assert.equal(beforeSnapshot.intentions.length, 2, '2 intentions attendues avant catastrophe.');
    assert.equal(beforeSnapshot.announcements.length, 1, '1 annonce attendue avant catastrophe.');

    // 4. Sauvegarde chiffrée AES-256-GCM (contenant Alice, Bob et Carol)
    console.log('[4/8] Exécution de scripts/backup-accounts.mjs (AES-256-GCM scrypt N=65536 + SHA-256)...');
    const bakRes = runNodeScript(
      'scripts/backup-accounts.mjs',
      ['--local-db', sqlitePath, '--out-dir', BACKUP_OUT_DIR],
      { BACKUP_ENCRYPTION_KEY: ENCRYPTION_KEY }
    );
    assert.equal(bakRes.status, 0, `backup-accounts échoué:\n${bakRes.stdout}\n${bakRes.stderr}`);

    const encFiles = fs.readdirSync(BACKUP_OUT_DIR).filter((f) => f.startsWith('backup-') && f.endsWith('.mpqbak.enc'));
    assert.equal(encFiles.length, 1, 'Une archive .mpqbak.enc doit être créée.');
    const encPath = path.join(BACKUP_OUT_DIR, encFiles[0]);
    const manifestPath = encPath.replace(/\.mpqbak\.enc$/, '.manifest.json');
    assert.ok(fs.existsSync(manifestPath), 'Manifeste JSON attendu.');
    const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifestJson.kdf, 'scrypt-65536-8-1', 'KDF scrypt N=65536 attendu (B18).');

    // Vérifier absence totale de PII en clair dans l'archive chiffrée et le manifeste
    const encBytes = fs.readFileSync(encPath);
    const manifestText = fs.readFileSync(manifestPath, 'utf8');
    assert.equal(encBytes.includes(Buffer.from('__audit_test_alice')), false, 'FUITE PII dans archive chiffrée !');
    assert.equal(encBytes.includes(Buffer.from('Confidentiel Bob')), false, 'FUITE contenu dans archive chiffrée !');
    assert.equal(manifestText.includes('__audit_test_alice'), false, 'FUITE PII dans manifeste !');

    // Vérifier rejet de mauvaise clé & archive altérée (GCM auth tag)
    assert.throws(
      () => decryptBackupArchive(encBytes, 'mauvaise_cle_totalement_differente_1234567890'),
      /Déchiffrement refusé/
    );
    const tampered = Buffer.from(encBytes);
    tampered[tampered.length - 20] ^= 0xff;
    assert.throws(() => decryptBackupArchive(tampered, ENCRYPTION_KEY), /Déchiffrement refusé/);

    // B02 : Carol exerce son droit à l'effacement RGPD APRÈS la sauvegarde, puis catastrophe simulée sur les autres comptes
    workerProc = await startLocalWorker();
    const delCarol = await apiJson('/api/auth/account', {
      method: 'DELETE',
      token: regCarol.data.accessToken,
      body: { password: carolPw }
    });
    assert.equal(delCarol.status, 200, `Delete Carol failed: ${JSON.stringify(delCarol.data)}`);
    killProcessTree(workerProc);
    workerProc = null;
    await new Promise((r) => setTimeout(r, 500));

    // 5. CATASTROPHE SIMULÉE : effacement brutal de 100 % des comptes restants (en conservant deleted_accounts_tombstones !)
    console.log('[5/8] CATASTROPHE SIMULÉE : destruction volontaire de 100 % des comptes dans la sandbox...');
    {
      const db = new DatabaseSync(sqlitePath);
      try {
        db.exec('PRAGMA foreign_keys = ON;');
        db.exec('DELETE FROM announcements; DELETE FROM feedback_messages; DELETE FROM email_broadcasts; DELETE FROM site_visits_daily; DELETE FROM admin_audit_log; DELETE FROM users;');
      } finally {
        db.close();
      }
    }
    const afterDisaster = snapshotAllTables(sqlitePath);
    assert.equal(afterDisaster.users.length, 0, 'users doit être 0 après catastrophe.');
    assert.equal(afterDisaster.deleted_accounts_tombstones.length, 1, 'Le tombstone RGPD de Carol doit être conservé.');
    assert.equal(afterDisaster.prayers.length, 0, 'prayers doit être 0 après catastrophe.');
    assert.equal(afterDisaster.novenas.length, 0, 'novenas doit être 0 après catastrophe.');

    // Prouver que la connexion échoue (401) pendant la catastrophe
    workerProc = await startLocalWorker();
    const deadLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: '__audit_test_alice@example.test', password: alicePw }
    });
    assert.equal(deadLogin.status, 401, `Login pendant catastrophe doit renvoyer 401, reçu ${deadLogin.status}`);
    killProcessTree(workerProc);
    workerProc = null;
    await new Promise((r) => setTimeout(r, 500));

    // 6. Dry-run par défaut : ZERO écriture !
    console.log('[6/8] Exécution de scripts/restore-accounts.mjs (--dry-run par défaut)...');
    const dryRes = runNodeScript(
      'scripts/restore-accounts.mjs',
      ['--file', encPath, '--local-db', sqlitePath],
      { BACKUP_ENCRYPTION_KEY: ENCRYPTION_KEY }
    );
    assert.equal(dryRes.status, 0, `dry-run échoué:\n${dryRes.stdout}\n${dryRes.stderr}`);
    assert.match(dryRes.stdout, /DRY-RUN/);
    const afterDryRun = snapshotAllTables(sqlitePath);
    assert.equal(afterDryRun.users.length, 0, 'dry-run ne doit rien écrire dans la base !');

    // 7. Restauration réelle (--confirm-restore) + second passage pour prouver l'idempotence
    console.log('[7/8] Exécution de scripts/restore-accounts.mjs --confirm-restore (x2 pour idempotence)...');
    const rest1 = runNodeScript(
      'scripts/restore-accounts.mjs',
      ['--file', encPath, '--local-db', sqlitePath, '--confirm-restore', '--snapshot-dir', BACKUP_OUT_DIR],
      { BACKUP_ENCRYPTION_KEY: ENCRYPTION_KEY }
    );
    assert.equal(rest1.status, 0, `restore #1 échoué:\n${rest1.stdout}\n${rest1.stderr}`);
    const preSnaps = fs.readdirSync(BACKUP_OUT_DIR).filter((f) => f.startsWith('pre-restore-') && f.endsWith('.mpqbak.enc'));
    assert.ok(preSnaps.length >= 1, 'Snapshot pré-restauration automatique manquant.');

    const rest2 = runNodeScript(
      'scripts/restore-accounts.mjs',
      ['--file', encPath, '--local-db', sqlitePath, '--confirm-restore', '--snapshot-dir', BACKUP_OUT_DIR],
      { BACKUP_ENCRYPTION_KEY: ENCRYPTION_KEY }
    );
    assert.equal(rest2.status, 0, `restore #2 (idempotence) échoué:\n${rest2.stdout}\n${rest2.stderr}`);
    assert.match(rest2.stdout, /0 ligne\(s\) écrite\(s\)/, 'Le second passage doit détecter 0 modification (100 % idempotent).');

    // 8. Vérification bit-à-bit de Alice & Bob + preuve que Carol (supprimée RGPD) N'A PAS été ressuscitée (B02) !
    console.log('[8/8] Vérification bit-à-bit Alice & Bob + non-résurrection RGPD Carol + reconnexion réelle...');
    const afterRestore = snapshotAllTables(sqlitePath);
    assert.equal(afterRestore.users.length, 2, 'Exactement 2 comptes restaurés (Alice et Bob) ; Carol supprimée RGPD ne doit JAMAIS être ressuscitée !');
    assert.equal(afterRestore.users.some((u) => u.email_normalized === '__audit_test_carol@example.test'), false, 'Carol RGPD ne doit pas exister après restauration !');
    const expectedWithoutCarol = {
      ...beforeSnapshot,
      users: beforeSnapshot.users.filter((u) => u.email_normalized !== '__audit_test_carol@example.test'),
      deleted_accounts_tombstones: afterRestore.deleted_accounts_tombstones
    };
    assert.deepEqual(afterRestore, expectedWithoutCarol, 'Les données restaurées d’Alice et Bob ne correspondent pas à 100 % à l’état avant catastrophe !');

    workerProc = await startLocalWorker();

    const loginAlice = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: '__audit_test_alice@example.test', password: alicePw }
    });
    assert.equal(loginAlice.status, 200, `Login Alice post-restore échoué: ${JSON.stringify(loginAlice.data)}`);
    assert.equal(loginAlice.data.user.role, 'owner', 'Rôle owner Alice perdu !');

    const pullAlice = await apiJson('/api/sync', { token: loginAlice.data.accessToken });
    assert.equal(pullAlice.status, 200);
    const stAlice = pullAlice.data.state;
    assert.equal(stAlice.prayers.length, 1);
    assert.equal(stAlice.prayers[0].title, 'Prière de test Alice');
    assert.equal(stAlice.novenas.length, 1);
    assert.deepEqual(stAlice.novenas[0].completedDays, [1, 2, 3]);
    assert.equal(stAlice.intentions.length, 1);
    assert.equal(stAlice.rosaryState.groupKey, 'glorieux');
    assert.equal(stAlice.rosaryState.decadeIndex, 2);
    assert.equal(stAlice.settings.liturgicalRite, 'ordinary');
    assert.deepEqual(stAlice.settings.uiPrefs.pinnedChants, ['poly:tobi-bach-bwv-0227-m01']);

    const loginBob = await apiJson('/api/auth/login', {
      method: 'POST',
      body: { email: '__audit_test_bob@example.test', password: bobPw }
    });
    assert.equal(loginBob.status, 200, `Login Bob post-restore échoué: ${JSON.stringify(loginBob.data)}`);
    const pullBob = await apiJson('/api/sync', { token: loginBob.data.accessToken });
    assert.equal(pullBob.status, 200);
    const stBob = pullBob.data.state;
    assert.equal(stBob.prayers.length, 1);
    assert.equal(stBob.prayers[0].title, 'Prière privée de Bob');
    assert.equal(stBob.intentions[0].text, 'Intention secrète de Bob');

    // Vérifier aussi que l'annonce restaurée répond sur /api/announcements/latest
    const latestAnn = await apiJson('/api/announcements/latest');
    assert.equal(latestAnn.status, 200);
    assert.equal(latestAnn.data.latest?.title, 'Annonce DR V19');

    console.log('\n=== SUCCÈS TOTAL DISASTER RECOVERY (100 % BIT-À-BIT + AUTH/SYNC VÉRIFIÉS) ===');
  } finally {
    killProcessTree(workerProc);
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(SANDBOX_DIR, { recursive: true, force: true });
    } catch { /* nettoyage best-effort */ }
  }
}

main().catch((err) => {
  console.error(`\n[ÉCHEC TEST DR] ${err?.stack || err?.message || err}`);
  process.exit(1);
});
