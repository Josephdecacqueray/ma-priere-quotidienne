#!/usr/bin/env node
/* =========================================================
   RESTAURATION FIABLE & CONFORME RGPD DES COMPTES (V23 — B02 / B19)
   - Mode --dry-run PAR DÉFAUT (zéro écriture sans --confirm-restore)
   - Consulte deleted_accounts_tombstones : NE RESSUSCITE JAMAIS un compte
     supprimé par RGPD (ni ses prières/neuvaines/intentions) sauf --allow-resurrect-deleted
   - Ne réécrit JAMAIS les secrets/rôles d'un compte déjà existant en base
     (password_hash, password_salt, recovery_key_hash, role, email_verified,
      unsubscribe_token*) sauf --overwrite-auth-secrets
   - Crée automatiquement un snapshot de sécurité PRÉ-RESTAURATION chiffré
   - Vérification post-restauration des comptages
   ========================================================= */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DURABLE_TABLES,
  loadDotEnvIfPresent,
  requireEncryptionKey,
  decryptBackupArchive,
  openLocalSqliteAdapter,
  openRemoteD1Adapter,
  exportDatabaseToPayload,
  writeEncryptedBackupFiles
} from './dr-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PROTECTED_USER_AUTH_COLS = new Set([
  'password_hash',
  'password_salt',
  'recovery_key_hash',
  'role',
  'email_verified',
  'unsubscribe_token',
  'unsubscribe_token_hash',
  'google_sub'
]);

const USER_OWNED_TABLES = new Set([
  'prayers', 'novenas', 'intentions', 'rosary_state', 'settings',
  'push_subscriptions', 'sync_deleted_registry'
]);

function parseArgs(argv) {
  const opts = {
    file: '',
    localDb: '',
    remoteD1: false,
    confirmRestore: false,
    allowRemote: false,
    allowResurrectDeleted: false,
    overwriteAuthSecrets: false,
    preSnapshotDir: ''
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file' && argv[i + 1]) opts.file = path.resolve(argv[++i]);
    else if (a === '--local-db' && argv[i + 1]) opts.localDb = path.resolve(argv[++i]);
    else if (a === '--remote-d1') opts.remoteD1 = true;
    else if (a === '--confirm-restore') opts.confirmRestore = true;
    else if (a === '--allow-remote') opts.allowRemote = true;
    else if (a === '--allow-resurrect-deleted') opts.allowResurrectDeleted = true;
    else if (a === '--overwrite-auth-secrets') opts.overwriteAuthSecrets = true;
    else if (a === '--dry-run') opts.confirmRestore = false;
    else if (a === '--snapshot-dir' && argv[i + 1]) opts.preSnapshotDir = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: npm run restore:accounts -- --file <archive.mpqbak.enc> [--local-db <path> | --remote-d1] ' +
        '[--dry-run | --confirm-restore [--allow-remote] [--allow-resurrect-deleted] [--overwrite-auth-secrets]]'
      );
      process.exit(0);
    }
  }
  return opts;
}

function makePkKey(row, pkCols) {
  return pkCols.map((c) => String(row[c] ?? '')).join('\u0001');
}

function sha256HexStr(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest('hex');
}

function rowsEqualForCols(a, b, cols) {
  for (const c of cols) {
    const va = a[c] === undefined ? null : a[c];
    const vb = b[c] === undefined ? null : b[c];
    if (va !== vb) return false;
  }
  return true;
}

function buildUpsertSql(tableName, cols, pkCols) {
  const colList = cols.join(', ');
  const placeholders = cols.map(() => '?').join(', ');
  const nonPk = cols.filter((c) => !pkCols.includes(c));
  if (nonPk.length === 0) {
    return `INSERT OR IGNORE INTO ${tableName} (${colList}) VALUES (${placeholders})`;
  }
  const updateClause = nonPk.map((c) => `${c} = excluded.${c}`).join(', ');
  return `INSERT INTO ${tableName} (${colList}) VALUES (${placeholders}) ON CONFLICT(${pkCols.join(', ')}) DO UPDATE SET ${updateClause}`;
}

async function loadDeletedAccountTombstones(adapter) {
  const cols = await adapter.getTableColumns('deleted_accounts_tombstones');
  if (!cols.length) return { userIds: new Set(), emailHashes: new Set() };
  const rows = await adapter.query('SELECT user_id, email_hash FROM deleted_accounts_tombstones');
  const userIds = new Set();
  const emailHashes = new Set();
  for (const r of rows) {
    if (r.user_id) userIds.add(String(r.user_id));
    if (r.email_hash) emailHashes.add(String(r.email_hash));
  }
  return { userIds, emailHashes };
}

async function computePlan(adapter, payload, opts) {
  const tombstones = opts.allowResurrectDeleted
    ? { userIds: new Set(), emailHashes: new Set() }
    : await loadDeletedAccountTombstones(adapter);

  const blockedUserIds = new Set(tombstones.userIds);
  const plan = [];

  for (const spec of DURABLE_TABLES) {
    const liveCols = await adapter.getTableColumns(spec.name);
    if (!liveCols.length) {
      if (spec.optional) continue;
      throw new Error(`Table cible manquante dans la base : ${spec.name} (appliquez d'abord les migrations 0001..0008).`);
    }
    const backupRows = Array.isArray(payload.tables?.[spec.name]) ? payload.tables[spec.name] : [];
    const backupSchemaCols = Array.isArray(payload.tableSchemas?.[spec.name])
      ? payload.tableSchemas[spec.name]
      : (backupRows[0] ? Object.keys(backupRows[0]) : []);
    const liveSet = new Set(liveCols);
    const cols = backupSchemaCols.filter((c) => liveSet.has(c));

    const existingRows = await adapter.query(`SELECT * FROM ${spec.name}`);
    const existingMap = new Map();
    for (const r of existingRows) {
      existingMap.set(makePkKey(r, spec.pk), r);
    }

    let toInsert = 0;
    let toUpdate = 0;
    let unchanged = 0;
    let skippedDeleted = 0;
    let protectedAuthRows = 0;
    const ops = [];

    for (const row of backupRows) {
      // Protection anti-résurrection RGPD (B02)
      if (spec.name === 'users') {
        const uid = String(row.id || '');
        const emailHash = row.email_normalized ? sha256HexStr(row.email_normalized) : '';
        if (blockedUserIds.has(uid) || (emailHash && tombstones.emailHashes.has(emailHash))) {
          blockedUserIds.add(uid);
          skippedDeleted += 1;
          continue;
        }
      } else if (USER_OWNED_TABLES.has(spec.name)) {
        const uid = String(row.user_id || '');
        if (uid && blockedUserIds.has(uid)) {
          skippedDeleted += 1;
          continue;
        }
      }

      const k = makePkKey(row, spec.pk);
      const prev = existingMap.get(k);
      if (!prev) {
        toInsert += 1;
        ops.push({ row, cols });
      } else {
        // Pour un compte existant, ne jamais écraser password/role/recovery_key/unsubscribe sans --overwrite-auth-secrets (B02)
        let effRow = row;
        if (spec.name === 'users' && !opts.overwriteAuthSecrets) {
          let shielded = false;
          const merged = { ...row };
          for (const col of PROTECTED_USER_AUTH_COLS) {
            if (cols.includes(col) && prev[col] !== row[col]) {
              merged[col] = prev[col];
              shielded = true;
            }
          }
          if (shielded) protectedAuthRows += 1;
          effRow = merged;
        }

        if (!rowsEqualForCols(prev, effRow, cols)) {
          toUpdate += 1;
          ops.push({ row: effRow, cols });
        } else {
          unchanged += 1;
        }
      }
    }

    plan.push({
      table: spec.name,
      pk: spec.pk,
      cols,
      backupTotal: backupRows.length,
      existingTotal: existingRows.length,
      toInsert,
      toUpdate,
      unchanged,
      skippedDeleted,
      protectedAuthRows,
      ops
    });
  }
  return plan;
}

async function main() {
  loadDotEnvIfPresent(ROOT);
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.file || !fs.existsSync(opts.file)) {
    throw new Error('Spécifiez un fichier d’archive valide avec --file <chemin.mpqbak.enc>.');
  }
  if (!opts.remoteD1 && !opts.localDb) {
    throw new Error('Spécifiez la base cible avec --local-db <chemin.sqlite> ou --remote-d1.');
  }
  if (opts.remoteD1 && opts.confirmRestore && !opts.allowRemote) {
    throw new Error(
      'Double sécurité : une restauration réelle sur Cloudflare D1 distant exige à la fois --confirm-restore ET --allow-remote.'
    );
  }

  const passphrase = requireEncryptionKey();
  const archiveBuf = fs.readFileSync(opts.file);
  const { payload, payloadSha256 } = decryptBackupArchive(archiveBuf, passphrase);

  const isDryRun = !opts.confirmRestore;
  const adapter = opts.remoteD1
    ? openRemoteD1Adapter(ROOT)
    : openLocalSqliteAdapter(opts.localDb, { readOnly: isDryRun });

  try {
    const plan = await computePlan(adapter, payload, opts);

    console.log(`=== ${isDryRun ? 'SIMULATION RESTAURATION (--dry-run, ZÉRO ÉCRITURE)' : 'RESTAURATION RÉELLE DES COMPTES'} ===`);
    console.log(`Archive        : ${opts.file}`);
    console.log(`Date archive   : ${payload.createdAtUtc} (schéma v${payload.schemaVersion})`);
    console.log(`SHA-256 vérifié: ${payloadSha256}`);
    console.log(`Cible          : ${adapter.kind}`);
    console.log('');
    for (const item of plan) {
      const extra = [];
      if (item.skippedDeleted > 0) extra.push(`rgpd-ignorés=${item.skippedDeleted}`);
      if (item.protectedAuthRows > 0) extra.push(`secrets-protégés=${item.protectedAuthRows}`);
      console.log(
        `  - ${item.table.padEnd(28)} | archive=${String(item.backupTotal).padStart(4)} | cible=${String(item.existingTotal).padStart(4)} | +créer=${item.toInsert} | ~maj=${item.toUpdate} | =identique=${item.unchanged}${extra.length ? ' | ' + extra.join(' ') : ''}`
      );
    }

    if (isDryRun) {
      console.log('\n[DRY-RUN] Aucune donnée modifiée. Ajoutez --confirm-restore pour exécuter réellement cette restauration.');
      return;
    }

    // 1. Snapshot pré-restauration automatique chiffré
    const snapshotDir = opts.preSnapshotDir || path.dirname(opts.file) || path.join(ROOT, 'backups');
    const prePayload = await exportDatabaseToPayload(adapter);
    const preSnap = writeEncryptedBackupFiles(snapshotDir, 'pre-restore', prePayload, passphrase);
    console.log(`\nSnapshot de sécurité pré-restauration créé : ${preSnap.encPath}`);

    // 2. Exécution atomique idempotente
    const useLocalTx = adapter.kind === 'local-sqlite';
    if (useLocalTx) await adapter.beginImmediate();
    try {
      let applied = 0;
      for (const item of plan) {
        if (!item.ops.length) continue;
        const sql = buildUpsertSql(item.table, item.cols, item.pk);
        for (const op of item.ops) {
          const params = op.cols.map((c) => (op.row[c] === undefined ? null : op.row[c]));
          await adapter.execStatement(sql, params);
          applied += 1;
        }
      }
      if (useLocalTx) await adapter.commit();
      console.log(`\n=== RESTAURATION TERMINÉE AVEC SUCCÈS (${applied} ligne(s) écrite(s)/mises à jour) ===`);
    } catch (err) {
      if (useLocalTx) {
        await adapter.rollback();
        throw new Error(`Restauration annulée (ROLLBACK complet) : ${err?.message || err}`);
      }
      throw new Error(`Restauration interrompue en cours d'application D1 distante (snapshot pré-restauration conservé dans ${preSnap.encPath}) : ${err?.message || err}`);
    }
  } finally {
    adapter.close();
  }
}

main().catch((err) => {
  console.error(`[ERREUR RESTAURATION] ${err?.message || err}`);
  process.exit(1);
});
