/* =========================================================
   BIBLIOTHÈQUE DISASTER RECOVERY (AES-256-GCM + SHA-256 + D1/SQLite — V23)
   - Zéro dépendance externe (Node.js 24 natif : node:crypto, node:zlib, node:sqlite)
   - Chiffrement authentifié AES-256-GCM (AAD lié au manifeste + scrypt N=65536, r=8, p=1)
   - Rétro-compatible en lecture avec archives V19..V22 (scrypt N=16384)
   - Validation stricte d'en-tête & borne anti-zip-bomb gunzipSync 64 Mo (B18/B36)
   - Export paginé (B19) + rétention strictement bornée <= retainDays (B18)
   ========================================================= */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

export const BACKUP_MAGIC = Buffer.from('MPQBAK1', 'ascii');
export const CURRENT_SCHEMA_VERSION = 8;
const SCRYPT_N_DEFAULT = 65536;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
const MAX_GUNZIP_OUTPUT_BYTES = 64 * 1024 * 1024; // 64 Mo max (anti-zip-bomb — B36)
const EXPORT_PAGE_SIZE = 1000;

// Ordre strict respectant les clés étrangères (parents avant enfants)
export const DURABLE_TABLES = [
  { name: 'users', pk: ['id'] },
  { name: 'prayers', pk: ['user_id', 'id'] },
  { name: 'novenas', pk: ['user_id', 'id'] },
  { name: 'intentions', pk: ['user_id', 'id'] },
  { name: 'rosary_state', pk: ['user_id'] },
  { name: 'settings', pk: ['user_id'] },
  { name: 'push_subscriptions', pk: ['id'] },
  { name: 'feedback_messages', pk: ['id'] },
  { name: 'announcements', pk: ['id'] },
  { name: 'email_broadcasts', pk: ['id'] },
  { name: 'site_visits_daily', pk: ['day_iso'] },
  { name: 'deleted_accounts_tombstones', pk: ['user_id'], optional: true },
  { name: 'sync_deleted_registry', pk: ['user_id', 'entity_type', 'entity_id'], optional: true },
  { name: 'admin_audit_log', pk: ['id'], optional: true }
];

export function loadDotEnvIfPresent(rootDir) {
  const candidates = ['.env.backup', '.env', '.env.local'];
  for (const name of candidates) {
    const fp = path.join(rootDir, name);
    if (!fs.existsSync(fp)) continue;
    const raw = fs.readFileSync(fp, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

export function requireEncryptionKey() {
  const key = String(process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (key.length < 32) {
    throw new Error(
      'Variable BACKUP_ENCRYPTION_KEY manquante ou trop courte (32 caractères minimum requis). ' +
      'Définissez BACKUP_ENCRYPTION_KEY dans votre environnement ou fichier .env hors Git.'
    );
  }
  if (/^(change_me|changeme|test|default|0+|1+|a+)$/i.test(key) || new Set(key).size < 10) {
    throw new Error('BACKUP_ENCRYPTION_KEY utilise une valeur factice ou de trop faible entropie.');
  }
  return key;
}

export function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function formatUtcStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}_` +
    `${pad(date.getUTCHours())}-${pad(date.getUTCMinutes())}-${pad(date.getUTCSeconds())}`
  );
}

export function encryptBackupPayload(payloadObj, passphrase) {
  const plainJson = JSON.stringify(payloadObj);
  const plainBuf = Buffer.from(plainJson, 'utf8');
  const payloadSha256 = sha256Hex(plainBuf);
  const compressed = zlib.gzipSync(plainBuf, { level: 9 });

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const derivedKey = crypto.scryptSync(passphrase, salt, 32, {
    N: SCRYPT_N_DEFAULT,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM
  });

  const headerObj = {
    format: 'MPQBAK1',
    cipher: 'aes-256-gcm',
    kdf: `scrypt-${SCRYPT_N_DEFAULT}-${SCRYPT_R}-${SCRYPT_P}`,
    compression: 'gzip',
    schemaVersion: payloadObj.schemaVersion,
    createdAtUtc: payloadObj.createdAtUtc,
    payloadSha256,
    saltHex: salt.toString('hex'),
    ivHex: iv.toString('hex')
  };
  const headerBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(headerBuf.length, 0);

  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
  cipher.setAAD(headerBuf);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const archiveBuf = Buffer.concat([BACKUP_MAGIC, lenBuf, headerBuf, encrypted, authTag]);
  return {
    archiveBuf,
    payloadSha256,
    archiveSha256: sha256Hex(archiveBuf)
  };
}

function parseValidatedKdf(kdfStr) {
  const m = String(kdfStr || '').match(/^scrypt-(\d+)-(\d+)-(\d+)$/);
  if (!m) throw new Error(`KDF d’archive non pris en charge : ${kdfStr}`);
  const N = Number(m[1]);
  const r = Number(m[2]);
  const p = Number(m[3]);
  // Autorise scrypt N=16384 (legacy V19..V22), 65536 (V23) ou 131072
  if (![16384, 32768, 65536, 131072].includes(N) || r !== 8 || p !== 1) {
    throw new Error(`Paramètres KDF hors plage autorisée : ${kdfStr}`);
  }
  return { N, r, p, maxmem: Math.max(SCRYPT_MAXMEM, 256 * N * r) };
}

export function decryptBackupArchive(archiveBuf, passphrase) {
  if (!Buffer.isBuffer(archiveBuf) || archiveBuf.length < BACKUP_MAGIC.length + 4 + 16) {
    throw new Error('Archive de sauvegarde tronquée ou invalide.');
  }
  if (!archiveBuf.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) {
    throw new Error('En-tête magique MPQBAK1 absent : fichier non reconnu.');
  }

  const headerLen = archiveBuf.readUInt32BE(BACKUP_MAGIC.length);
  const headerStart = BACKUP_MAGIC.length + 4;
  const headerEnd = headerStart + headerLen;
  if (headerLen <= 0 || headerLen > 65536 || headerEnd + 16 > archiveBuf.length) {
    throw new Error('En-tête d’archive corrompu.');
  }

  const headerBuf = archiveBuf.subarray(headerStart, headerEnd);
  const headerObj = JSON.parse(headerBuf.toString('utf8'));
  // Validation stricte des métadonnées d'en-tête (B36)
  if (headerObj.format !== 'MPQBAK1' || headerObj.cipher !== 'aes-256-gcm' || headerObj.compression !== 'gzip') {
    throw new Error('En-tête cryptographique d’archive invalide ou non supporté.');
  }
  if (!/^[a-f0-9]{32}$/i.test(String(headerObj.saltHex || '')) || !/^[a-f0-9]{24}$/i.test(String(headerObj.ivHex || ''))) {
    throw new Error('Sel ou vecteur d’initialisation (IV) d’archive invalide.');
  }
  const kdfParams = parseValidatedKdf(headerObj.kdf);

  const authTag = archiveBuf.subarray(archiveBuf.length - 16);
  const ciphertext = archiveBuf.subarray(headerEnd, archiveBuf.length - 16);

  const salt = Buffer.from(headerObj.saltHex, 'hex');
  const iv = Buffer.from(headerObj.ivHex, 'hex');
  const derivedKey = crypto.scryptSync(passphrase, salt, 32, kdfParams);

  let compressed;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
    decipher.setAAD(headerBuf);
    decipher.setAuthTag(authTag);
    compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Déchiffrement refusé : mauvaise clé BACKUP_ENCRYPTION_KEY ou archive altérée.');
  }

  // Décompression bornée anti-zip-bomb (B36)
  const plainBuf = zlib.gunzipSync(compressed, { maxOutputLength: MAX_GUNZIP_OUTPUT_BYTES });
  const computedSha = sha256Hex(plainBuf);
  if (computedSha !== headerObj.payloadSha256) {
    throw new Error(`Empreinte SHA-256 invalide (attendu ${headerObj.payloadSha256}, obtenu ${computedSha}).`);
  }

  const payload = JSON.parse(plainBuf.toString('utf8'));
  if (!payload || typeof payload !== 'object' || !payload.tables) {
    throw new Error('Structure JSON de sauvegarde invalide.');
  }
  if (Number(payload.schemaVersion) > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Version de schéma incompatible : sauvegarde v${payload.schemaVersion} > schéma supporté v${CURRENT_SCHEMA_VERSION}.`
    );
  }
  return { header: headerObj, payload, payloadSha256: computedSha };
}

export function readWranglerDatabaseId(rootDir) {
  const tomlPath = path.join(rootDir, 'worker', 'wrangler.toml');
  if (!fs.existsSync(tomlPath)) return '';
  const text = fs.readFileSync(tomlPath, 'utf8');
  const m = text.match(/database_id\s*=\s*"([^"]+)"/);
  return m ? m[1] : '';
}

export function findLatestLocalWranglerSqlite(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return null;
  const found = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, ent.name);
      if (ent.isDirectory()) walk(fp);
      else if (ent.name.endsWith('.sqlite') || ent.name.endsWith('.db')) {
        const st = fs.statSync(fp);
        found.push({ fp, mtimeMs: st.mtimeMs, size: st.size });
      }
    }
  };
  walk(dirPath);
  found.sort((a, b) => b.size - a.size || b.mtimeMs - a.mtimeMs);
  return found[0]?.fp || null;
}

export function openLocalSqliteAdapter(dbPath, { readOnly = true } = {}) {
  const db = new DatabaseSync(dbPath, { readOnly });
  return {
    kind: 'local-sqlite',
    label: dbPath,
    async query(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.all(...params);
    },
    async execStatement(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.run(...params);
    },
    async beginImmediate() {
      db.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;');
    },
    async commit() {
      db.exec('COMMIT;');
    },
    async rollback() {
      try { db.exec('ROLLBACK;'); } catch { /* déjà annulée */ }
    },
    async getTableColumns(tableName) {
      const rows = db.prepare(`PRAGMA table_info(${tableName})`).all();
      return rows.map((r) => r.name);
    },
    close() {
      db.close();
    }
  };
}

export function openRemoteD1Adapter(rootDir) {
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const databaseId = String(process.env.CLOUDFLARE_D1_DATABASE_ID || readWranglerDatabaseId(rootDir) || '').trim();
  if (!apiToken || !accountId || !databaseId) {
    throw new Error(
      'Variables Cloudflare D1 manquantes pour --remote-d1 : ' +
      'CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_D1_DATABASE_ID.'
    );
  }
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function callD1(sql, params = []) {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ sql, params })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.success === false) {
      const errMsg = data?.errors?.map((e) => e.message).join('; ') || `HTTP ${resp.status}`;
      throw new Error(`Erreur API Cloudflare D1 : ${errMsg}`);
    }
    const first = Array.isArray(data.result) ? data.result[0] : data.result;
    return first?.results || [];
  }

  return {
    kind: 'remote-d1',
    label: `cloudflare-d1:${databaseId}`,
    async query(sql, params = []) {
      return callD1(sql, params);
    },
    async execStatement(sql, params = []) {
      return callD1(sql, params);
    },
    async getTableColumns(tableName) {
      const rows = await callD1(`PRAGMA table_info(${tableName})`);
      return rows.map((r) => r.name);
    },
    close() {}
  };
}

export async function exportDatabaseToPayload(adapter) {
  const tables = {};
  const tableCounts = {};
  const tableSchemas = {};

  // Export paginé pour éviter tout dépassement mémoire / payload HTTP D1 REST (B19)
  for (const spec of DURABLE_TABLES) {
    const cols = await adapter.getTableColumns(spec.name);
    if (!cols.length) {
      tables[spec.name] = [];
      tableCounts[spec.name] = 0;
      tableSchemas[spec.name] = [];
      continue;
    }
    const orderCols = spec.pk.join(', ');
    const rows = [];
    let offset = 0;
    while (true) {
      const page = await adapter.query(
        `SELECT * FROM ${spec.name} ORDER BY ${orderCols} ASC LIMIT ? OFFSET ?`,
        [EXPORT_PAGE_SIZE, offset]
      );
      rows.push(...page);
      if (page.length < EXPORT_PAGE_SIZE) break;
      offset += EXPORT_PAGE_SIZE;
    }
    tables[spec.name] = rows;
    tableCounts[spec.name] = rows.length;
    tableSchemas[spec.name] = cols;
  }

  return {
    app: 'ma-priere-quotidienne',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAtUtc: new Date().toISOString(),
    sourceKind: adapter.kind,
    accountCount: tableCounts.users || 0,
    tableCounts,
    tableSchemas,
    tables
  };
}

export function writeEncryptedBackupFiles(outDir, prefix, payload, passphrase) {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = formatUtcStamp(new Date(payload.createdAtUtc));
  const baseName = `${prefix}-${stamp}`;
  const encPath = path.join(outDir, `${baseName}.mpqbak.enc`);
  const manifestPath = path.join(outDir, `${baseName}.manifest.json`);

  const { archiveBuf, payloadSha256, archiveSha256 } = encryptBackupPayload(payload, passphrase);
  fs.writeFileSync(encPath, archiveBuf);

  const manifest = {
    format: 'MPQBAK1',
    cipher: 'aes-256-gcm',
    kdf: `scrypt-${SCRYPT_N_DEFAULT}-${SCRYPT_R}-${SCRYPT_P}`,
    schemaVersion: payload.schemaVersion,
    createdAtUtc: payload.createdAtUtc,
    sourceKind: payload.sourceKind,
    accountCount: payload.accountCount,
    tableCounts: payload.tableCounts,
    payloadSha256,
    archiveSha256,
    archiveFile: path.basename(encPath),
    archiveBytes: archiveBuf.length
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return { encPath, manifestPath, manifest };
}

/**
 * Purge strictement toute archive plus ancienne que retainDays (conformité privacy.html <= 30 j — B18).
 */
export function pruneOldBackups(outDir, { retainDays = 30, prefix = 'backup-' } = {}) {
  if (!fs.existsSync(outDir)) return 0;
  const files = fs
    .readdirSync(outDir)
    .filter((f) => (f.startsWith(prefix) || f.startsWith('pre-restore-')) && f.endsWith('.mpqbak.enc'))
    .map((f) => {
      const fp = path.join(outDir, f);
      return { name: f, fp, mtimeMs: fs.statSync(fp).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const cutoffMs = Date.now() - Math.max(1, Math.min(30, retainDays)) * 86400 * 1000;
  let removed = 0;
  for (const file of files) {
    if (file.mtimeMs < cutoffMs) {
      fs.rmSync(file.fp, { force: true });
      const manifestFp = file.fp.replace(/\.mpqbak\.enc$/, '.manifest.json');
      if (fs.existsSync(manifestFp)) fs.rmSync(manifestFp, { force: true });
      removed += 1;
    }
  }
  return removed;
}
