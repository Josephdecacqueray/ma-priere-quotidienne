#!/usr/bin/env node
/* =========================================================
   RESTAURATION FIABLE & RÉVERSIBLE DES COMPTES (npm run restore:accounts)
   - Mode --dry-run PAR DÉFAUT (zéro écriture sans --confirm-restore)
   - Vérifie AES-256-GCM + empreinte SHA-256 + compatibilité schéma AVANT toute écriture
   - Crée automatiquement un snapshot de sécurité PRÉ-RESTAURATION chiffré
   - Restauration idempotente en transaction atomique (upsert, zéro doublon, ROLLBACK si erreur)
   - Pour Cloudflare D1 distant, exige la double confirmation --confirm-restore --allow-remote

   Exemples :
     npm run restore:accounts -- --file backups/backup-2026-12-13.mpqbak.enc --local-db C:\chemin\d1.sqlite
     npm run restore:accounts -- --file backups/backup-2026-12-13.mpqbak.enc --local-db C:\chemin\d1.sqlite --confirm-restore
   ========================================================= */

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

function parseArgs(argv) {
  const opts = {
    file: '',
    localDb: '',
    remoteD1: false,
    confirmRestore: false,
    allowRemote: false,
    preSnapshotDir: ''
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file' && argv[i + 1]) opts.file = path.resolve(argv[++i]);
    else if (a === '--local-db' && argv[i + 1]) opts.localDb = path.resolve(argv[++i]);
    else if (a === '--remote-d1') opts.remoteD1 = true;
    else if (a === '--confirm-restore') opts.confirmRestore = true;
    else if (a === '--allow-remote') opts.allowRemote = true;
    else if (a === '--dry-run') opts.confirmRestore = false;
    else if (a === '--snapshot-dir' && argv[i + 1]) opts.preSnapshotDir = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: npm run restore:accounts -- --file <archive.mpqbak.enc> [--local-db <path> | --remote-d1] [--dry-run | --confirm-restore [--allow-remote]]'
      );
      process.exit(0);
    }
  }
  return opts;
}

function makePkKey(row, pkCols) {
  return pkCols.map((c) => String(row[c] ?? '')).join('\u0001');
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

async function computePlan(adapter, payload) {
  const plan = [];
  for (const spec of DURABLE_TABLES) {
    const liveCols = await adapter.getTableColumns(spec.name);
    if (!liveCols.length) {
      throw new Error(`Table cible manquante dans la base : ${spec.name} (appliquez d'abord les migrations 0001..0007).`);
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
    const ops = [];

    for (const row of backupRows) {
      const k = makePkKey(row, spec.pk);
      const prev = existingMap.get(k);
      if (!prev) {
        toInsert += 1;
        ops.push({ row, cols });
      } else if (!rowsEqualForCols(prev, row, cols)) {
        toUpdate += 1;
        ops.push({ row, cols });
      } else {
        unchanged += 1;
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
    const plan = await computePlan(adapter, payload);

    console.log(`=== ${isDryRun ? 'SIMULATION RESTAURATION (--dry-run, ZÉRO ÉCRITURE)' : 'RESTAURATION RÉELLE DES COMPTES'} ===`);
    console.log(`Archive        : ${opts.file}`);
    console.log(`Date archive   : ${payload.createdAtUtc} (schéma v${payload.schemaVersion})`);
    console.log(`SHA-256 vérifié: ${payloadSha256}`);
    console.log(`Cible          : ${adapter.kind}`);
    console.log('');
    for (const item of plan) {
      console.log(
        `  - ${item.table.padEnd(20)} | archive=${String(item.backupTotal).padStart(4)} | cible=${String(item.existingTotal).padStart(4)} | +créer=${item.toInsert} | ~maj=${item.toUpdate} | =identique=${item.unchanged}`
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
