#!/usr/bin/env node
/* =========================================================
   SAUVEGARDE CHIFFRÉE DES COMPTES (npm run backup:accounts)
   - Lecture seule stricte sur la base cible (SQLite local ou Cloudflare D1 --remote-d1)
   - Exporte 100 % des comptes & données rattachées (11 tables durables)
   - Chiffrement AES-256-GCM + empreinte SHA-256 + manifeste sans PII
   - Jamais commité sur Git (dossier backups/ dans .gitignore)

   Exemples :
     node scripts/backup-accounts.mjs --local-db C:\chemin\vers\d1.sqlite
     node scripts/backup-accounts.mjs --remote-d1 --out-dir ./backups
   ========================================================= */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadDotEnvIfPresent,
  requireEncryptionKey,
  openLocalSqliteAdapter,
  openRemoteD1Adapter,
  findLatestLocalWranglerSqlite,
  exportDatabaseToPayload,
  writeEncryptedBackupFiles,
  pruneOldBackups
} from './dr-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    remoteD1: false,
    localDb: '',
    outDir: path.join(ROOT, 'backups'),
    retainDays: 30,
    prefix: 'backup'
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--remote-d1') opts.remoteD1 = true;
    else if (a === '--local-db' && argv[i + 1]) opts.localDb = path.resolve(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === '--retain-days' && argv[i + 1]) opts.retainDays = Number(argv[++i]) || 30;
    else if (a === '--prefix' && argv[i + 1]) opts.prefix = String(argv[++i]).replace(/[^a-z0-9_-]/gi, '') || 'backup';
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: npm run backup:accounts -- [--local-db <path> | --remote-d1] [--out-dir <dir>] [--retain-days 30]`);
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  loadDotEnvIfPresent(ROOT);
  const opts = parseArgs(process.argv.slice(2));
  const passphrase = requireEncryptionKey();

  let adapter;
  if (opts.remoteD1) {
    adapter = openRemoteD1Adapter(ROOT);
  } else {
    let dbPath = opts.localDb;
    if (!dbPath) {
      const defaultLocalDir = process.env.MPQ_LOCAL_D1_DIR || path.join(ROOT, 'worker', '.wrangler', 'state', 'v3', 'd1');
      dbPath = findLatestLocalWranglerSqlite(defaultLocalDir) || '';
    }
    if (!dbPath) {
      throw new Error(
        'Aucune base SQLite locale trouvée. Passez --local-db <chemin.sqlite> ' +
        'ou --remote-d1 pour sauvegarder la base Cloudflare D1 en lecture seule.'
      );
    }
    adapter = openLocalSqliteAdapter(dbPath, { readOnly: true });
  }

  try {
    const payload = await exportDatabaseToPayload(adapter);
    const { encPath, manifestPath, manifest } = writeEncryptedBackupFiles(
      opts.outDir,
      opts.prefix,
      payload,
      passphrase
    );
    const pruned = pruneOldBackups(opts.outDir, {
      retainDays: opts.retainDays,
      minKeep: 5,
      prefix: `${opts.prefix}-`
    });

    console.log('=== SAUVEGARDE CHIFFRÉE RÉUSSIE (AES-256-GCM) ===');
    console.log(`Source         : ${adapter.kind}`);
    console.log(`Schéma         : v${manifest.schemaVersion}`);
    console.log(`Date UTC       : ${manifest.createdAtUtc}`);
    console.log(`Comptes        : ${manifest.accountCount}`);
    console.log(`Tables         : ${JSON.stringify(manifest.tableCounts)}`);
    console.log(`SHA-256 JSON   : ${manifest.payloadSha256}`);
    console.log(`Archive        : ${encPath} (${manifest.archiveBytes} octets)`);
    console.log(`Manifeste      : ${manifestPath}`);
    if (pruned > 0) console.log(`Rétention      : ${pruned} ancienne(s) archive(s) purgée(s) (> ${opts.retainDays} j)`);
  } finally {
    adapter.close();
  }
}

main().catch((err) => {
  console.error(`[ERREUR SAUVEGARDE] ${err?.message || err}`);
  process.exit(1);
});
