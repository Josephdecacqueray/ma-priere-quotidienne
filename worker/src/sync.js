/* =========================================================
   SYNCHRONISATION MULTI-UTILISATEURS (CLOUDFLARE D1 — V23)
   - Isolation absolue : user_id issu UNIQUEMENT du JWT vérifié
   - Réservé aux comptes dont l'adresse e-mail est vérifiée (B07)
   - Zéro binaire PDF/image stocké dans D1 (métadonnées validées uniquement)
   - Rejet explicite HTTP 422 (zéro troncature ou rejet silencieux — B13/B26)
   - Horodatage ancré serveur (+60 s max) & suppressions toujours permises hors quota
   - Tombstones vidés de toute PII + registre persistant anti-résurrection > 180 j (B14)
   - Rate-limit sur GET /api/sync et POST /api/sync (B36)
   ========================================================= */

import { sha256Hex } from './crypto.js';
import { SAFE_ID_RE, readJsonBounded, jsonResponse, sanitizeString, checkRateLimit } from './security.js';
import { resolveEffectiveRole } from './auth.js';

const MAX_PRAYERS = 1000;
const MAX_NOVENAS = 200;
const MAX_INTENTIONS = 1000;
const MAX_PRAYER_CONTENT_CHARS = 100000;
const MAX_MEDIA_FILE_BYTES = 50 * 1024 * 1024; // 50 Mo max déclaré par fichier PDF/image (B26)
const MAX_SYNC_PAYLOAD_BYTES = 1024 * 1024; // 1 Mo max par requête sync
const MAX_CLOCK_DRIFT_MS = 60 * 1000; // +60 s max par rapport au serveur (B13)

const ALLOWED_MEDIA_MIMES = new Set([
  '', 'application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'
]);

function cleanTs(v, serverNow = Date.now()) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), serverNow + MAX_CLOCK_DRIFT_MS);
}

function isRealCalendarIsoDate(raw) {
  const s = String(raw || '');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1970 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === mo && dt.getUTCDate() === d;
}

function isRealClockTime(raw) {
  const m = String(raw || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return false;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h >= 0 && h <= 23 && mi >= 0 && mi <= 59;
}

function validatePrayerInput(raw, serverNow) {
  if (!raw || typeof raw !== 'object') {
    return { error: { entity: 'prayer', id: '', reason: 'INVALID_OBJECT' } };
  }
  const id = String(raw.id || '');
  if (!SAFE_ID_RE.test(id)) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_ID' } };
  }

  const type = ['text', 'pdf', 'image'].includes(raw.type) ? raw.type : null;
  if (!type) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_TYPE' } };
  }

  const rawContent = type === 'text' ? String(raw.content ?? '') : '';
  if (rawContent.length > MAX_PRAYER_CONTENT_CHARS) {
    return { error: { entity: 'prayer', id, reason: 'CONTENT_TOO_LONG', maxChars: MAX_PRAYER_CONTENT_CHARS } };
  }
  if (/^data:(application\/pdf|image\/)/i.test(rawContent.trim())) {
    return { error: { entity: 'prayer', id, reason: 'BINARY_DATA_URL_FORBIDDEN' } };
  }

  const rawFileSize = raw.fileSize === undefined || raw.fileSize === null || raw.fileSize === '' ? 0 : Number(raw.fileSize);
  if (!Number.isFinite(rawFileSize) || rawFileSize < 0 || rawFileSize > MAX_MEDIA_FILE_BYTES) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_FILE_SIZE' } };
  }
  const mimeType = sanitizeString(raw.mimeType || '', 80).trim().toLowerCase();
  if (mimeType && !ALLOWED_MEDIA_MIMES.has(mimeType)) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_MIME_TYPE' } };
  }
  const driveFileId = String(raw.driveFileId || '');
  if (driveFileId && !/^[a-zA-Z0-9_-]{8,160}$/.test(driveFileId)) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_DRIVE_FILE_ID' } };
  }
  const fileSha256 = String(raw.fileSha256 || '');
  if (fileSha256 && !/^[a-f0-9]{64}$/i.test(fileSha256)) {
    return { error: { entity: 'prayer', id, reason: 'INVALID_FILE_SHA256' } };
  }

  return {
    value: {
      id,
      type,
      title: sanitizeString(raw.title || 'Prière sans titre', 200).trim() || 'Prière sans titre',
      content: rawContent,
      folder: sanitizeString(raw.folder || '', 60).trim(),
      pinned: raw.pinned ? 1 : 0,
      fileName: sanitizeString(raw.fileName || '', 240),
      mimeType,
      fileSize: Math.floor(rawFileSize),
      fileSha256: fileSha256 ? fileSha256.toLowerCase() : '',
      driveFileId,
      createdAt: cleanTs(raw.createdAt, serverNow) || serverNow,
      updatedAt: cleanTs(raw.updatedAt, serverNow) || serverNow
    }
  };
}

function validateNovenaInput(raw, serverNow) {
  if (!raw || typeof raw !== 'object') {
    return { error: { entity: 'novena', id: '', reason: 'INVALID_OBJECT' } };
  }
  const id = String(raw.id || '');
  if (!SAFE_ID_RE.test(id)) {
    return { error: { entity: 'novena', id, reason: 'INVALID_ID' } };
  }

  const totalDays = Math.max(1, Math.min(365, Math.floor(Number(raw.totalDays) || 9)));
  const rawStartDate = raw.startDate ? String(raw.startDate) : new Date(serverNow).toISOString().slice(0, 10);
  if (!isRealCalendarIsoDate(rawStartDate)) {
    return { error: { entity: 'novena', id, reason: 'INVALID_START_DATE' } };
  }

  const rawIntention = String(raw.intention ?? '');
  if (rawIntention.length > 1500) {
    return { error: { entity: 'novena', id, reason: 'INTENTION_TOO_LONG', maxChars: 1500 } };
  }

  const completedDays = Array.isArray(raw.completedDays)
    ? [...new Set(raw.completedDays.map((d) => Math.floor(Number(d))).filter((d) => d >= 1 && d <= totalDays))].sort((a, b) => a - b)
    : [];

  const rem = raw.reminder && typeof raw.reminder === 'object' ? raw.reminder : {};
  const rawRemTime = rem.time !== undefined && rem.time !== '' ? String(rem.time) : '08:00';
  if (!isRealClockTime(rawRemTime)) {
    return { error: { entity: 'novena', id, reason: 'INVALID_REMINDER_TIME' } };
  }
  const remChannel = ['iphone', 'sms', 'email'].includes(rem.channel) ? rem.channel : 'iphone';

  return {
    value: {
      id,
      title: sanitizeString(raw.title || 'Neuvaine', 200).trim() || 'Neuvaine',
      prayerId: SAFE_ID_RE.test(String(raw.prayerId || '')) ? String(raw.prayerId) : '',
      intention: rawIntention,
      totalDays,
      startDate: rawStartDate,
      completedDaysJson: JSON.stringify(completedDays),
      reminderEnabled: rem.enabled ? 1 : 0,
      reminderTime: rawRemTime,
      reminderChannel: remChannel,
      // Champs tiers inutilisés non collectés en base (minimisation RGPD — B26)
      reminderPhone: '',
      reminderEmail: '',
      createdAt: cleanTs(raw.createdAt, serverNow) || serverNow,
      updatedAt: cleanTs(raw.updatedAt, serverNow) || serverNow
    }
  };
}

const ALLOWED_MODULE_KEYS = ['breviary', 'bible', 'laPriere', 'imitation', 'summa', 'catechism', 'chants'];
const ALLOWED_NAV_SECTION_KEYS = ['carnet', 'rosary', 'novenas', 'missal', 'breviary', 'intentions', 'library', 'chants'];
const ALLOWED_SPACE_PROFILE_KEYS = ['essentiel', 'messe_chapelet', 'liturgie', 'etude', 'chorale', 'tout', 'custom'];
const ALLOWED_HOME_SHORTCUT_KEYS = [
  'breviary', 'missal-complete', 'ardor', 'chants',
  'rosary', 'intentions', 'novenas', 'carnet',
  'bible', 'catechism', 'summa', 'imitation', 'recueil'
];

function sanitizeEnabledModulesInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clean = {};
  let hasAny = false;
  for (const k of ALLOWED_MODULE_KEYS) {
    if (typeof raw[k] === 'boolean') {
      clean[k] = raw[k];
      hasAny = true;
    }
  }
  return hasAny ? clean : null;
}

function parseStoredEnabledModules(jsonStr) {
  if (!jsonStr || typeof jsonStr !== 'string') return null;
  try {
    return sanitizeEnabledModulesInput(JSON.parse(jsonStr));
  } catch {
    return null;
  }
}

function sanitizeUiPrefsInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clean = {};
  let hasAny = false;
  if (Array.isArray(raw.navBarItems)) {
    const dedup = [];
    for (const item of raw.navBarItems) {
      const k = String(item || '').trim();
      if (ALLOWED_NAV_SECTION_KEYS.includes(k) && !dedup.includes(k)) {
        dedup.push(k);
        if (dedup.length >= 3) break;
      }
    }
    if (dedup.length >= 1) {
      clean.navBarItems = dedup;
      hasAny = true;
    }
  }
  if (typeof raw.spaceProfile === 'string' && ALLOWED_SPACE_PROFILE_KEYS.includes(raw.spaceProfile.trim())) {
    clean.spaceProfile = raw.spaceProfile.trim();
    hasAny = true;
  }
  if (Array.isArray(raw.homeShortcuts)) {
    const hs = [];
    for (const item of raw.homeShortcuts) {
      const k = String(item || '').trim();
      if (ALLOWED_HOME_SHORTCUT_KEYS.includes(k) && !hs.includes(k)) {
        hs.push(k);
        if (hs.length >= 6) break;
      }
    }
    clean.homeShortcuts = hs;
    hasAny = true;
  }
  if (typeof raw.calmMode === 'boolean') {
    clean.calmMode = raw.calmMode;
    hasAny = true;
  }
  if (typeof raw.breviaryTutoiement === 'boolean') {
    clean.breviaryTutoiement = raw.breviaryTutoiement;
    hasAny = true;
  }
  if (raw.lang === 'fr' || raw.lang === 'en' || raw.lang === 'es') {
    clean.lang = raw.lang;
    hasAny = true;
  }
  if (raw.audioTimbre === 'organ' || raw.audioTimbre === 'choir' || raw.audioTimbre === 'piano') {
    clean.audioTimbre = raw.audioTimbre;
    hasAny = true;
  }
  if (raw.paperTheme === 'day' || raw.paperTheme === 'candle' || raw.paperTheme === 'night') {
    clean.paperTheme = raw.paperTheme;
    hasAny = true;
  }
  if (typeof raw.readerPaperOpt === 'boolean') {
    clean.readerPaperOpt = raw.readerPaperOpt;
    hasAny = true;
  }
  if (typeof raw.missalHideNotes === 'boolean') {
    clean.missalHideNotes = raw.missalHideNotes;
    hasAny = true;
  }
  if (raw.missalFlowMode === 'continuous' || raw.missalFlowMode === 'propers') {
    clean.missalFlowMode = raw.missalFlowMode;
    hasAny = true;
  }
  if (raw.rosaryPrayersLang === 'fr' || raw.rosaryPrayersLang === 'bi' || raw.rosaryPrayersLang === 'la') {
    clean.rosaryPrayersLang = raw.rosaryPrayersLang;
    hasAny = true;
  }
  if (typeof raw.autoWakeLock === 'boolean') {
    clean.autoWakeLock = raw.autoWakeLock;
    hasAny = true;
  }
  if (raw.bibleLangMode === 'fr' || raw.bibleLangMode === 'bi' || raw.bibleLangMode === 'la') {
    clean.bibleLangMode = raw.bibleLangMode;
    hasAny = true;
  }
  if (raw.breviaryLangMode === 'fr' || raw.breviaryLangMode === 'bi' || raw.breviaryLangMode === 'la') {
    clean.breviaryLangMode = raw.breviaryLangMode;
    hasAny = true;
  }
  if (typeof raw.lastSeenAnnouncementId === 'string' && raw.lastSeenAnnouncementId.trim()) {
    clean.lastSeenAnnouncementId = sanitizeString(raw.lastSeenAnnouncementId.trim(), 80);
    hasAny = true;
  }
  if (Array.isArray(raw.pinnedChants)) {
    const SAFE_CHANT_KEY_RE = /^(?:poly:[a-zA-Z0-9._:-]{1,96}|greg:(?:classics|kyriale|proper|psalmtones):[a-zA-Z0-9._:-]{1,80})$/;
    const pinned = [];
    for (const item of raw.pinnedChants) {
      const k = typeof item === 'string' ? item.trim() : String(item?.key || '').trim();
      if (SAFE_CHANT_KEY_RE.test(k) && !pinned.includes(k)) {
        pinned.push(k);
        if (pinned.length >= 120) break;
      }
    }
    clean.pinnedChants = pinned;
    hasAny = true;
  }
  return hasAny ? clean : null;
}

function parseStoredUiPrefs(jsonStr) {
  if (!jsonStr || typeof jsonStr !== 'string') return null;
  try {
    return sanitizeUiPrefsInput(JSON.parse(jsonStr));
  } catch {
    return null;
  }
}

function validateIntentionInput(raw, serverNow) {
  if (!raw || typeof raw !== 'object') {
    return { error: { entity: 'intention', id: '', reason: 'INVALID_OBJECT' } };
  }
  const id = String(raw.id || '');
  if (!SAFE_ID_RE.test(id)) {
    return { error: { entity: 'intention', id, reason: 'INVALID_ID' } };
  }
  const rawText = String(raw.text ?? '').trim();
  if (!rawText) {
    return { error: { entity: 'intention', id, reason: 'EMPTY_TEXT' } };
  }
  if (rawText.length > 2000) {
    return { error: { entity: 'intention', id, reason: 'TEXT_TOO_LONG', maxChars: 2000 } };
  }

  return {
    value: {
      id,
      text: rawText,
      answered: (raw.done ?? raw.answered) ? 1 : 0,
      createdAt: cleanTs(raw.createdAt, serverNow) || serverNow,
      updatedAt: cleanTs(raw.updatedAt, serverNow) || serverNow
    }
  };
}

async function readUserState(db, userId) {
  const [prayersRes, novenasRes, intentionsRes, rosaryRow, settingsRow, delRegRes] = await Promise.all([
    db.prepare('SELECT * FROM prayers WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC').bind(userId).all(),
    db.prepare('SELECT * FROM novenas WHERE user_id = ? ORDER BY updated_at DESC').bind(userId).all(),
    db.prepare('SELECT * FROM intentions WHERE user_id = ? ORDER BY updated_at DESC').bind(userId).all(),
    db.prepare('SELECT * FROM rosary_state WHERE user_id = ?').bind(userId).first(),
    db.prepare('SELECT * FROM settings WHERE user_id = ?').bind(userId).first(),
    db.prepare('SELECT entity_type, entity_id, deleted_at FROM sync_deleted_registry WHERE user_id = ?').bind(userId).all()
  ]);

  const prayers = [];
  const deletedPrayers = {};
  for (const r of prayersRes.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      deletedPrayers[r.id] = r.deleted_at;
    } else {
      prayers.push({
        id: r.id,
        type: r.type,
        title: r.title,
        content: r.content,
        folder: r.folder,
        pinned: Boolean(r.pinned),
        fileName: r.file_name || undefined,
        mimeType: r.mime_type || undefined,
        fileSize: r.file_size || undefined,
        fileSha256: r.file_sha256 || undefined,
        driveFileId: r.drive_file_id || undefined,
        hasPdf: r.type === 'pdf' || r.type === 'image',
        createdAt: r.created_at,
        updatedAt: r.updated_at
      });
    }
  }

  const novenas = [];
  const deletedNovenas = {};
  for (const r of novenasRes.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      deletedNovenas[r.id] = r.deleted_at;
    } else {
      let completedDays = [];
      try { completedDays = JSON.parse(r.completed_days_json || '[]'); } catch { completedDays = []; }
      novenas.push({
        id: r.id,
        title: r.title,
        prayerId: r.prayer_id || '',
        intention: r.intention || '',
        totalDays: r.total_days,
        startDate: r.start_date,
        completedDays,
        reminder: {
          enabled: Boolean(r.reminder_enabled),
          time: r.reminder_time || '08:00',
          channel: r.reminder_channel || 'iphone',
          phone: '',
          email: ''
        },
        createdAt: r.created_at,
        updatedAt: r.updated_at
      });
    }
  }

  const intentions = [];
  const deletedIntentions = {};
  for (const r of intentionsRes.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      deletedIntentions[r.id] = r.deleted_at;
    } else {
      intentions.push({
        id: r.id,
        text: r.text,
        done: Boolean(r.answered),
        createdAt: r.created_at,
        updatedAt: r.updated_at
      });
    }
  }

  // Inclure aussi les suppressions archivées > 180 j (anti-résurrection — B14)
  for (const dr of delRegRes.results || []) {
    if (dr.entity_type === 'prayer' && !deletedPrayers[dr.entity_id]) deletedPrayers[dr.entity_id] = dr.deleted_at;
    else if (dr.entity_type === 'novena' && !deletedNovenas[dr.entity_id]) deletedNovenas[dr.entity_id] = dr.deleted_at;
    else if (dr.entity_type === 'intention' && !deletedIntentions[dr.entity_id]) deletedIntentions[dr.entity_id] = dr.deleted_at;
  }

  const state = {
    prayers,
    novenas,
    intentions,
    rosaryState: rosaryRow
      ? {
          groupKey: rosaryRow.group_key,
          decadeIndex: rosaryRow.decade_index,
          beadIndex: rosaryRow.bead_index,
          updatedAt: rosaryRow.updated_at
        }
      : null,
    settings: settingsRow
      ? {
          themeMode: settingsRow.theme_mode,
          fontSizePx: settingsRow.font_size_px,
          driveSyncEnabled: Boolean(settingsRow.drive_sync_enabled),
          rosaryCycle: settingsRow.rosary_cycle === '20' ? '20' : 'trad',
          missalLang: ['fr', 'bi', 'la'].includes(settingsRow.missal_lang) ? settingsRow.missal_lang : 'fr',
          liturgicalRite: settingsRow.liturgical_rite === 'ordinary' ? 'ordinary' : '1962',
          enabledModules: parseStoredEnabledModules(settingsRow.enabled_modules_json),
          uiPrefs: parseStoredUiPrefs(settingsRow.ui_prefs_json),
          updatedAt: settingsRow.updated_at
        }
      : null,
    deletedIds: {
      prayers: deletedPrayers,
      novenas: deletedNovenas,
      intentions: deletedIntentions
    }
  };

  const stateJson = JSON.stringify(state);
  const textBytesUsed = new TextEncoder().encode(stateJson).byteLength;
  const contentHash = (await sha256Hex(stateJson)).slice(0, 24);
  return { state, textBytesUsed, contentHash };
}

async function readSyncUserMeta(db, env, userId) {
  const u = await db
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE id = ?')
    .bind(userId)
    .first();
  if (!u) return { userRole: 'user', emailVerified: false };
  return {
    userRole: resolveEffectiveRole(u, env),
    emailVerified: u.email_verified !== 0
  };
}

export async function handleGetSync(request, env, origin, auth) {
  // Gate e-mail vérifié (B07)
  if (!auth.emailVerified) {
    return jsonResponse(
      { code: 'EMAIL_NOT_VERIFIED', error: 'Veuillez confirmer votre adresse e-mail avant de synchroniser vos données.' },
      403,
      origin
    );
  }
  // Rate-limit sur GET /api/sync (B36)
  const rl = await checkRateLimit(env.DB, `syncget:${auth.userId}`, 120, 600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Synchronisation temporairement limitée. Patientez quelques instants.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }

  const [{ state, textBytesUsed, contentHash }, userMeta] = await Promise.all([
    readUserState(env.DB, auth.userId),
    readSyncUserMeta(env.DB, env, auth.userId)
  ]);
  return jsonResponse({ ok: true, state, textBytesUsed, contentHash, ...userMeta }, 200, origin);
}

export async function handlePostSync(request, env, origin, auth) {
  // Gate e-mail vérifié (B07)
  if (!auth.emailVerified) {
    return jsonResponse(
      { code: 'EMAIL_NOT_VERIFIED', error: 'Veuillez confirmer votre adresse e-mail avant de synchroniser vos données.' },
      403,
      origin
    );
  }

  const rl = await checkRateLimit(env.DB, `sync:${auth.userId}`, 60, 600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Synchronisation temporairement limitée. Vos données restent sauvegardées sur l’appareil.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, MAX_SYNC_PAYLOAD_BYTES);
  const userId = auth.userId;
  const serverNow = Date.now();

  // Validation stricte avant toute écriture : rejette avec 422 explicite au lieu de tronquer/ignorer en silence (B13/B26)
  const rejected = [];
  const rawPrayers = Array.isArray(body.prayers) ? body.prayers : [];
  const rawNovenas = Array.isArray(body.novenas) ? body.novenas : [];
  const rawIntentions = Array.isArray(body.intentions) ? body.intentions : [];

  if (rawPrayers.length > MAX_PRAYERS) {
    rejected.push({ entity: 'prayers', id: '', reason: 'TOO_MANY_ITEMS', max: MAX_PRAYERS });
  }
  if (rawNovenas.length > MAX_NOVENAS) {
    rejected.push({ entity: 'novenas', id: '', reason: 'TOO_MANY_ITEMS', max: MAX_NOVENAS });
  }
  if (rawIntentions.length > MAX_INTENTIONS) {
    rejected.push({ entity: 'intentions', id: '', reason: 'TOO_MANY_ITEMS', max: MAX_INTENTIONS });
  }

  const validPrayers = [];
  for (const raw of rawPrayers.slice(0, MAX_PRAYERS)) {
    const res = validatePrayerInput(raw, serverNow);
    if (res.error) rejected.push(res.error);
    else validPrayers.push(res.value);
  }
  const validNovenas = [];
  for (const raw of rawNovenas.slice(0, MAX_NOVENAS)) {
    const res = validateNovenaInput(raw, serverNow);
    if (res.error) rejected.push(res.error);
    else validNovenas.push(res.value);
  }
  const validIntentions = [];
  for (const raw of rawIntentions.slice(0, MAX_INTENTIONS)) {
    const res = validateIntentionInput(raw, serverNow);
    if (res.error) rejected.push(res.error);
    else validIntentions.push(res.value);
  }

  if (rejected.length > 0) {
    return jsonResponse(
      {
        code: 'SYNC_VALIDATION_FAILED',
        error: 'Certains éléments dépassent les limites autorisées ou ont un format invalide. Aucune donnée n’a été tronquée.',
        rejected: rejected.slice(0, 25)
      },
      422,
      origin
    );
  }

  const textEnc = new TextEncoder();
  const utf8Len = (s) => textEnc.encode(String(s || '')).byteLength;

  const [exP, exN, exI, exSettings, delRegRes] = await Promise.all([
    env.DB.prepare('SELECT id, updated_at, deleted_at, LENGTH(CAST(title AS BLOB)) + LENGTH(CAST(content AS BLOB)) + LENGTH(CAST(file_name AS BLOB)) + LENGTH(CAST(drive_file_id AS BLOB)) + 120 AS approx_bytes FROM prayers WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT id, updated_at, deleted_at, completed_days_json, LENGTH(CAST(title AS BLOB)) + LENGTH(CAST(intention AS BLOB)) + LENGTH(CAST(completed_days_json AS BLOB)) + 140 AS approx_bytes FROM novenas WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT id, updated_at, deleted_at, LENGTH(CAST(text AS BLOB)) + 60 AS approx_bytes FROM intentions WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT theme_mode, font_size_px, drive_sync_enabled, rosary_cycle, missal_lang, liturgical_rite, enabled_modules_json, ui_prefs_json FROM settings WHERE user_id = ?').bind(userId).first(),
    env.DB.prepare('SELECT entity_type, entity_id, deleted_at FROM sync_deleted_registry WHERE user_id = ?').bind(userId).all()
  ]);

  const delRegP = new Map();
  const delRegN = new Map();
  const delRegI = new Map();
  for (const dr of delRegRes.results || []) {
    if (dr.entity_type === 'prayer') delRegP.set(dr.entity_id, Number(dr.deleted_at) || 0);
    else if (dr.entity_type === 'novena') delRegN.set(dr.entity_id, Number(dr.deleted_at) || 0);
    else if (dr.entity_type === 'intention') delRegI.set(dr.entity_id, Number(dr.deleted_at) || 0);
  }

  const mapP = new Map((exP.results || []).map((r) => [r.id, r]));
  const mapN = new Map((exN.results || []).map((r) => [r.id, r]));
  const mapI = new Map((exI.results || []).map((r) => [r.id, r]));

  const sizeMapP = new Map();
  let activeCountP = 0;
  for (const r of exP.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      sizeMapP.set(r.id, 0);
    } else {
      sizeMapP.set(r.id, Number(r.approx_bytes) || 0);
      activeCountP += 1;
    }
  }
  const sizeMapN = new Map();
  let activeCountN = 0;
  for (const r of exN.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      sizeMapN.set(r.id, 0);
    } else {
      sizeMapN.set(r.id, Number(r.approx_bytes) || 0);
      activeCountN += 1;
    }
  }
  const sizeMapI = new Map();
  let activeCountI = 0;
  for (const r of exI.results || []) {
    if (r.deleted_at > 0 && r.deleted_at >= r.updated_at) {
      sizeMapI.set(r.id, 0);
    } else {
      sizeMapI.set(r.id, Number(r.approx_bytes) || 0);
      activeCountI += 1;
    }
  }

  let currentTotalBytes = 0;
  for (const v of sizeMapP.values()) currentTotalBytes += v;
  for (const v of sizeMapN.values()) currentTotalBytes += v;
  for (const v of sizeMapI.values()) currentTotalBytes += v;

  const statements = [];
  let hasNonDeletionWrite = false;

  // Suppressions prières : effacement intégral de toute PII + inscription au registre persistant (B14)
  const delP = body.deletedIds?.prayers && typeof body.deletedIds.prayers === 'object' ? body.deletedIds.prayers : {};
  for (const [id, rawTs] of Object.entries(delP).slice(0, MAX_PRAYERS)) {
    const ts = cleanTs(rawTs, serverNow);
    if (!SAFE_ID_RE.test(id) || ts <= 0) continue;
    const prev = mapP.get(id);
    if (!prev) continue;
    if (ts >= Math.max(prev.updated_at || 0, prev.deleted_at || 0)) {
      if (!(prev.deleted_at > 0 && prev.deleted_at >= prev.updated_at)) activeCountP = Math.max(0, activeCountP - 1);
      sizeMapP.set(id, 0);
      delRegP.set(id, Math.max(delRegP.get(id) || 0, ts));
      mapP.set(id, { ...prev, deleted_at: ts });
      statements.push(
        env.DB
          .prepare(
            "UPDATE prayers SET title='', content='', folder='', pinned=0, file_name='', mime_type='', file_size=0, file_sha256='', drive_file_id='', deleted_at=MAX(deleted_at, ?) " +
            'WHERE user_id = ? AND id = ? AND ? >= updated_at'
          )
          .bind(ts, userId, id, ts),
        env.DB
          .prepare('INSERT OR REPLACE INTO sync_deleted_registry (user_id, entity_type, entity_id, deleted_at) VALUES (?, \'prayer\', ?, ?)')
          .bind(userId, id, ts)
      );
    }
  }

  // Prières entrantes
  for (const p of validPrayers) {
    const regDelTs = delRegP.get(p.id) || 0;
    if (regDelTs > 0 && p.updatedAt <= regDelTs) continue; // Anti-résurrection > 180 j (B14)
    const prev = mapP.get(p.id);
    if (!prev && activeCountP >= MAX_PRAYERS) {
      return jsonResponse(
        { code: 'SYNC_VALIDATION_FAILED', error: `Plafond de ${MAX_PRAYERS} prières atteint.`, rejected: [{ entity: 'prayer', id: p.id, reason: 'QUOTA_COUNT_EXCEEDED' }] },
        422,
        origin
      );
    }
    const prevMax = prev ? Math.max(prev.updated_at || 0, prev.deleted_at || 0) : 0;
    if (!prev || p.updatedAt >= prevMax) {
      hasNonDeletionWrite = true;
      if (!prev || (prev.deleted_at > 0 && prev.deleted_at >= prev.updated_at)) activeCountP += 1;
      mapP.set(p.id, { id: p.id, updated_at: p.updatedAt, deleted_at: 0 });
      sizeMapP.set(p.id, utf8Len(p.title) + utf8Len(p.content) + utf8Len(p.fileName) + utf8Len(p.driveFileId) + 120);
      statements.push(
        env.DB
          .prepare(
            'INSERT INTO prayers (user_id, id, type, title, content, folder, pinned, file_name, mime_type, file_size, file_sha256, drive_file_id, created_at, updated_at, deleted_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0) ' +
            'ON CONFLICT(user_id, id) DO UPDATE SET ' +
            'type=excluded.type, title=excluded.title, content=excluded.content, folder=excluded.folder, pinned=excluded.pinned, ' +
            'file_name=excluded.file_name, mime_type=excluded.mime_type, file_size=excluded.file_size, file_sha256=excluded.file_sha256, ' +
            'drive_file_id=CASE WHEN excluded.drive_file_id != \'\' THEN excluded.drive_file_id ELSE prayers.drive_file_id END, ' +
            'updated_at=excluded.updated_at, deleted_at=0'
          )
          .bind(
            userId, p.id, p.type, p.title, p.content, p.folder, p.pinned,
            p.fileName, p.mimeType, p.fileSize, p.fileSha256, p.driveFileId,
            p.createdAt, p.updatedAt
          )
      );
    }
  }

  // Suppressions neuvaines : effacement intégral de toute PII + registre persistant (B14)
  const delN = body.deletedIds?.novenas && typeof body.deletedIds.novenas === 'object' ? body.deletedIds.novenas : {};
  for (const [id, rawTs] of Object.entries(delN).slice(0, MAX_NOVENAS)) {
    const ts = cleanTs(rawTs, serverNow);
    if (!SAFE_ID_RE.test(id) || ts <= 0) continue;
    const prev = mapN.get(id);
    if (!prev) continue;
    if (ts >= Math.max(prev.updated_at || 0, prev.deleted_at || 0)) {
      if (!(prev.deleted_at > 0 && prev.deleted_at >= prev.updated_at)) activeCountN = Math.max(0, activeCountN - 1);
      sizeMapN.set(id, 0);
      delRegN.set(id, Math.max(delRegN.get(id) || 0, ts));
      mapN.set(id, { ...prev, deleted_at: ts });
      statements.push(
        env.DB
          .prepare(
            "UPDATE novenas SET title='', prayer_id='', intention='', completed_days_json='[]', reminder_enabled=0, reminder_phone='', reminder_email='', deleted_at=MAX(deleted_at, ?) " +
            'WHERE user_id = ? AND id = ? AND ? >= updated_at'
          )
          .bind(ts, userId, id, ts),
        env.DB
          .prepare('INSERT OR REPLACE INTO sync_deleted_registry (user_id, entity_type, entity_id, deleted_at) VALUES (?, \'novena\', ?, ?)')
          .bind(userId, id, ts)
      );
    }
  }

  // Neuvaines entrantes
  for (const n of validNovenas) {
    const regDelTs = delRegN.get(n.id) || 0;
    if (regDelTs > 0 && n.updatedAt <= regDelTs) continue;
    const prev = mapN.get(n.id);
    if (!prev && activeCountN >= MAX_NOVENAS) {
      return jsonResponse(
        { code: 'SYNC_VALIDATION_FAILED', error: `Plafond de ${MAX_NOVENAS} neuvaines atteint.`, rejected: [{ entity: 'novena', id: n.id, reason: 'QUOTA_COUNT_EXCEEDED' }] },
        422,
        origin
      );
    }
    const prevDeleted = Boolean(prev && prev.deleted_at > 0 && prev.deleted_at >= (prev.updated_at || 0));
    const prevMax = prev ? Math.max(prev.updated_at || 0, prev.deleted_at || 0) : 0;
    if (prevDeleted && n.updatedAt < prev.deleted_at) continue;

    let mergedCompletedJson = n.completedDaysJson;
    if (prev && !prevDeleted) {
      let prevDays = [];
      let incDays = [];
      try { prevDays = JSON.parse(prev.completed_days_json || '[]'); } catch { prevDays = []; }
      try { incDays = JSON.parse(n.completedDaysJson || '[]'); } catch { incDays = []; }
      const isNewerClientWrite = n.updatedAt > (prev.updated_at || 0);
      if (!isNewerClientWrite && prevDays.length > 0) {
        const union = [...new Set([...prevDays, ...incDays])]
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= n.totalDays)
          .sort((a, b) => a - b);
        mergedCompletedJson = JSON.stringify(union);
      }
    }

    if (!prev || n.updatedAt >= prevMax) {
      hasNonDeletionWrite = true;
      if (!prev || prevDeleted) activeCountN += 1;
      mapN.set(n.id, { id: n.id, updated_at: n.updatedAt, deleted_at: 0, completed_days_json: mergedCompletedJson });
      sizeMapN.set(n.id, utf8Len(n.title) + utf8Len(n.intention) + utf8Len(mergedCompletedJson) + 140);
      statements.push(
        env.DB
          .prepare(
            'INSERT INTO novenas (user_id, id, title, prayer_id, intention, total_days, start_date, completed_days_json, reminder_enabled, reminder_time, reminder_channel, reminder_phone, reminder_email, created_at, updated_at, deleted_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0) ' +
            'ON CONFLICT(user_id, id) DO UPDATE SET ' +
            'title=excluded.title, prayer_id=excluded.prayer_id, intention=excluded.intention, total_days=excluded.total_days, ' +
            'start_date=excluded.start_date, completed_days_json=excluded.completed_days_json, reminder_enabled=excluded.reminder_enabled, ' +
            'reminder_time=excluded.reminder_time, reminder_channel=excluded.reminder_channel, reminder_phone=excluded.reminder_phone, ' +
            'reminder_email=excluded.reminder_email, updated_at=excluded.updated_at, deleted_at=0'
          )
          .bind(
            userId, n.id, n.title, n.prayerId, n.intention, n.totalDays, n.startDate,
            mergedCompletedJson, n.reminderEnabled, n.reminderTime, n.reminderChannel,
            n.reminderPhone, n.reminderEmail, n.createdAt, n.updatedAt
          )
      );
    } else if (!prevDeleted && mergedCompletedJson !== prev.completed_days_json) {
      hasNonDeletionWrite = true;
      statements.push(
        env.DB
          .prepare('UPDATE novenas SET completed_days_json = ? WHERE user_id = ? AND id = ? AND deleted_at = 0')
          .bind(mergedCompletedJson, userId, n.id)
      );
    }
  }

  // Suppressions intentions : effacement intégral + registre persistant (B14)
  const delI = body.deletedIds?.intentions && typeof body.deletedIds.intentions === 'object' ? body.deletedIds.intentions : {};
  for (const [id, rawTs] of Object.entries(delI).slice(0, MAX_INTENTIONS)) {
    const ts = cleanTs(rawTs, serverNow);
    if (!SAFE_ID_RE.test(id) || ts <= 0) continue;
    const prev = mapI.get(id);
    if (!prev) continue;
    if (ts >= Math.max(prev.updated_at || 0, prev.deleted_at || 0)) {
      if (!(prev.deleted_at > 0 && prev.deleted_at >= prev.updated_at)) activeCountI = Math.max(0, activeCountI - 1);
      sizeMapI.set(id, 0);
      delRegI.set(id, Math.max(delRegI.get(id) || 0, ts));
      mapI.set(id, { ...prev, deleted_at: ts });
      statements.push(
        env.DB
          .prepare("UPDATE intentions SET text = '', answered = 0, deleted_at = MAX(deleted_at, ?) WHERE user_id = ? AND id = ? AND ? >= updated_at")
          .bind(ts, userId, id, ts),
        env.DB
          .prepare('INSERT OR REPLACE INTO sync_deleted_registry (user_id, entity_type, entity_id, deleted_at) VALUES (?, \'intention\', ?, ?)')
          .bind(userId, id, ts)
      );
    }
  }

  // Intentions entrantes
  for (const item of validIntentions) {
    const regDelTs = delRegI.get(item.id) || 0;
    if (regDelTs > 0 && item.updatedAt <= regDelTs) continue;
    const prev = mapI.get(item.id);
    if (!prev && activeCountI >= MAX_INTENTIONS) {
      return jsonResponse(
        { code: 'SYNC_VALIDATION_FAILED', error: `Plafond de ${MAX_INTENTIONS} intentions atteint.`, rejected: [{ entity: 'intention', id: item.id, reason: 'QUOTA_COUNT_EXCEEDED' }] },
        422,
        origin
      );
    }
    const prevMax = prev ? Math.max(prev.updated_at || 0, prev.deleted_at || 0) : 0;
    if (!prev || item.updatedAt >= prevMax) {
      hasNonDeletionWrite = true;
      if (!prev || (prev.deleted_at > 0 && prev.deleted_at >= prev.updated_at)) activeCountI += 1;
      mapI.set(item.id, { id: item.id, updated_at: item.updatedAt, deleted_at: 0 });
      sizeMapI.set(item.id, utf8Len(item.text) + 60);
      statements.push(
        env.DB
          .prepare(
            'INSERT INTO intentions (user_id, id, text, answered, created_at, updated_at, deleted_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, 0) ' +
            'ON CONFLICT(user_id, id) DO UPDATE SET text=excluded.text, answered=excluded.answered, updated_at=excluded.updated_at, deleted_at=0'
          )
          .bind(userId, item.id, item.text, item.answered, item.createdAt, item.updatedAt)
      );
    }
  }

  // État du chapelet
  if (body.rosaryState && typeof body.rosaryState === 'object') {
    const gk = ['joyeux', 'lumineux', 'douloureux', 'glorieux'].includes(body.rosaryState.groupKey)
      ? body.rosaryState.groupKey
      : 'joyeux';
    const dec = Math.max(0, Math.min(4, Math.floor(Number(body.rosaryState.decadeIndex) || 0)));
    const bead = Math.max(0, Math.min(11, Math.floor(Number(body.rosaryState.beadIndex) || 0)));
    const rTs = cleanTs(body.rosaryState.updatedAt, serverNow);
    statements.push(
      env.DB
        .prepare(
          'INSERT INTO rosary_state (user_id, group_key, decade_index, bead_index, updated_at) VALUES (?, ?, ?, ?, ?) ' +
          'ON CONFLICT(user_id) DO UPDATE SET group_key=excluded.group_key, decade_index=excluded.decade_index, bead_index=excluded.bead_index, updated_at=excluded.updated_at ' +
          'WHERE excluded.updated_at >= rosary_state.updated_at'
        )
        .bind(userId, gk, dec, bead, rTs)
    );
  }

  // Préférences utilisateur
  if (body.settings && typeof body.settings === 'object') {
    const tm = ['auto', 'dark', 'light'].includes(body.settings.themeMode)
      ? body.settings.themeMode
      : (['auto', 'dark', 'light'].includes(exSettings?.theme_mode) ? exSettings.theme_mode : 'auto');
    const rawFs = Number(body.settings.fontSizePx);
    const fs = Number.isFinite(rawFs) && rawFs >= 13 && rawFs <= 22
      ? rawFs
      : (Number.isFinite(Number(exSettings?.font_size_px)) ? Number(exSettings.font_size_px) : 15.5);
    const driveOn = typeof body.settings.driveSyncEnabled === 'boolean'
      ? (body.settings.driveSyncEnabled ? 1 : 0)
      : (exSettings?.drive_sync_enabled ? 1 : 0);
    const rc = ['trad', '20'].includes(body.settings.rosaryCycle)
      ? body.settings.rosaryCycle
      : (exSettings?.rosary_cycle === '20' ? '20' : 'trad');
    const ml = ['fr', 'bi', 'la'].includes(body.settings.missalLang)
      ? body.settings.missalLang
      : (['fr', 'bi', 'la'].includes(exSettings?.missal_lang) ? exSettings.missal_lang : 'fr');
    const lr = ['1962', 'ordinary'].includes(body.settings.liturgicalRite)
      ? body.settings.liturgicalRite
      : (exSettings?.liturgical_rite === 'ordinary' ? 'ordinary' : '1962');
    const existingMods = parseStoredEnabledModules(exSettings?.enabled_modules_json);
    const incomingMods = sanitizeEnabledModulesInput(body.settings.enabledModules);
    const mergedMods = incomingMods ? { ...(existingMods || {}), ...incomingMods } : existingMods;
    const emJson = mergedMods
      ? JSON.stringify(mergedMods)
      : (typeof exSettings?.enabled_modules_json === 'string' ? exSettings.enabled_modules_json : '');
    const existingUiPrefs = parseStoredUiPrefs(exSettings?.ui_prefs_json);
    const incomingUiPrefs = sanitizeUiPrefsInput(body.settings.uiPrefs);
    const mergedUiPrefs = incomingUiPrefs
      ? { ...(existingUiPrefs || {}), ...incomingUiPrefs }
      : existingUiPrefs;
    const uiPrefsJson = mergedUiPrefs
      ? JSON.stringify(mergedUiPrefs)
      : (typeof exSettings?.ui_prefs_json === 'string' ? exSettings.ui_prefs_json : '');
    const sTs = cleanTs(body.settings.updatedAt, serverNow);
    statements.push(
      env.DB
        .prepare(
          'INSERT INTO settings (user_id, theme_mode, font_size_px, drive_sync_enabled, rosary_cycle, missal_lang, liturgical_rite, enabled_modules_json, ui_prefs_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
          'ON CONFLICT(user_id) DO UPDATE SET theme_mode=excluded.theme_mode, font_size_px=excluded.font_size_px, drive_sync_enabled=excluded.drive_sync_enabled, rosary_cycle=excluded.rosary_cycle, missal_lang=excluded.missal_lang, liturgical_rite=excluded.liturgical_rite, enabled_modules_json=excluded.enabled_modules_json, ui_prefs_json=excluded.ui_prefs_json, updated_at=excluded.updated_at ' +
          'WHERE excluded.updated_at >= settings.updated_at'
        )
        .bind(userId, tm, fs, driveOn, rc, ml, lr, emJson, uiPrefsJson, sTs)
    );
  }

  // Quota calculé STRICTEMENT sur l'état projeté (et TOUJOURS autoriser les suppressions/réductions — B13)
  const maxTextBytes = Number(env.MAX_USER_TEXT_BYTES) || 2097152;
  let projectedBytes = 0;
  for (const v of sizeMapP.values()) projectedBytes += v;
  for (const v of sizeMapN.values()) projectedBytes += v;
  for (const v of sizeMapI.values()) projectedBytes += v;
  if (hasNonDeletionWrite && projectedBytes > maxTextBytes && projectedBytes > currentTotalBytes) {
    return jsonResponse(
      {
        code: 'TEXT_QUOTA_EXCEEDED',
        error: 'Le plafond de 2 Mo de texte par compte est atteint. Supprimez d’anciens textes ou synchronisez vos PDF via Google Drive.'
      },
      413,
      origin
    );
  }

  for (let i = 0; i < statements.length; i += 80) {
    await env.DB.batch(statements.slice(i, i + 80));
  }

  const [{ state, textBytesUsed, contentHash }, userMeta] = await Promise.all([
    readUserState(env.DB, userId),
    readSyncUserMeta(env.DB, env, userId)
  ]);
  await env.DB
    .prepare('UPDATE users SET text_bytes_used = ? WHERE id = ?')
    .bind(textBytesUsed, userId)
    .run();

  return jsonResponse({ ok: true, state, textBytesUsed, contentHash, serverTime: serverNow, ...userMeta }, 200, origin);
}
