import { L } from './i18n.js';
import { localTodayIso } from './liturgy.js';

const DB_NAME = 'ma_priere_quotidienne_db';
const DB_VERSION = 3;

export const SAINT_JOSEPH_PRAYER = {
  id: 'prayer-saint-joseph',
  type: 'text',
  title: 'Prière à saint Joseph',
  pinned: false,
  folder: '',
  content: `Glorieux saint Joseph,
époux de Marie,
accordez-nous votre protection paternelle,
nous vous en supplions par le Cœur de Jésus-Christ.
O vous dont la puissance infinie
s'étend à toutes nos nécessités
et sait nous rendre possibles
les choses les plus impossibles,
ouvrez vos yeux de père
sur les intérêts de vos enfants.
Dans l'embarras et la peine
qui nous pressent,
nous recourons à vous avec confiance ;
daignez nous prendre sous votre charitable conduite
et réglez pour nous
cette affaire si importante et si difficile, (l'exprimer)
cause de toutes nos inquiétudes.
Faites que son heureuse issue
tourne à la gloire de Dieu
et au bien de ses dévoués serviteurs.`
};

let dbPromise = null;
let localMutationSeq = 0;
let accountEpoch = 0;

export function getLocalMutationSeq() {
  return localMutationSeq;
}

export function getAccountEpoch() {
  return accountEpoch;
}

export function bumpAccountEpoch() {
  accountEpoch += 1;
  return accountEpoch;
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = /** @type {IDBOpenDBRequest} */ (event.target).result;
      if (!db.objectStoreNames.contains('prayers')) {
        const store = db.createObjectStore('prayers', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('novenas')) {
        const store = db.createObjectStore('novenas', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('intentions')) {
        const store = db.createObjectStore('intentions', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('feedbackQueue')) {
        db.createObjectStore('feedbackQueue', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => {
        try { db.close(); } catch { /* déjà fermé */ }
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error(L('Base locale IndexedDB bloquée par un autre onglet.', 'Local IndexedDB database is blocked by another tab.', 'La base de datos local IndexedDB está bloqueada por otra pestaña.')));
    };
  });
  return dbPromise;
}

function txPromise(storeName, mode, operation) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = operation(store);
    let result;
    req.onsuccess = () => {
      result = req.result;
      if (mode === 'readonly') resolve(result);
    };
    req.onerror = () => reject(req.error || tx.error || new Error(L('Erreur IndexedDB', 'IndexedDB error', 'Error de IndexedDB')));
    if (mode !== 'readonly') {
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || req.error || new Error(L('Échec de la transaction IndexedDB', 'IndexedDB transaction failed', 'Error en la transacción de IndexedDB')));
      tx.onabort = () => reject(tx.error || new Error(L('Transaction IndexedDB annulée', 'IndexedDB transaction aborted', 'Transacción de IndexedDB cancelada')));
    }
  }));
}

export function getPrayerBinary(prayer) {
  return prayer?.mediaBlob || prayer?.pdfBlob || null;
}

export async function getMeta(key) {
  if (!key) return undefined;
  const row = await txPromise('meta', 'readonly', (s) => s.get(key));
  return row ? row.value : undefined;
}

export async function setMeta(key, value) {
  return txPromise('meta', 'readwrite', (s) => s.put({ key, value }));
}

export async function initDbAndSeed() {
  // Chaque nouvel utilisateur démarre avec un carnet, des intentions et des neuvaines vierges.
  await openDb();
}

export async function clearUserStoresLocal() {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const stores = ['prayers', 'novenas', 'intentions', 'meta'];
    if (db.objectStoreNames.contains('feedbackQueue')) stores.push('feedbackQueue');
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore('prayers').clear();
    tx.objectStore('novenas').clear();
    tx.objectStore('intentions').clear();
    if (stores.includes('feedbackQueue')) tx.objectStore('feedbackQueue').clear();
    const mStore = tx.objectStore('meta');
    mStore.delete('deletedIds');
    mStore.delete('lastSyncedFingerprint');
    mStore.delete('syncDirty');
    mStore.delete('lastSyncAt');
    mStore.delete('lastDriveSyncAt');
    mStore.delete('lastTextBytesUsed');
    mStore.delete('lastBackupExportAt');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error(L('Effacement local interrompu', 'Local clear interrupted', 'Borrado local interrumpido')));
  });
  localMutationSeq += 1;
  try {
    const userScopedKeys = [
      'mpq_drive_sync_enabled',
      'mpq_settings_updated_at',
      'mpq_theme_mode',
      'mpq_font_size_px',
      'mpq_rosary_cycle_mode',
      'mpq_missal_lang_mode',
      'mpq_breviary_lang_mode',
      'mpq_liturgical_rite',
      'mpq_enabled_modules',
      'mpq_auto_wake_lock',
      'mpq_last_reading_v1',
      'mpq_bible_lang_mode',
      'mpq_bookmarks_v1',
      'mpq_pinned_chants',
      'mpq_nav_bar_items',
      'mpq_space_profile',
      'mpq_home_shortcuts',
      'mpq_calm_mode',
      'mpq_breviary_tutoiement',
      'mpq_audio_timbre',
      'mpq_lang',
      'mpq_last_seen_announcement',
      'mpq_pdf_night',
      'mpq_recent_searches_v1',
      'mpq_paper_theme_v1',
      'mpq_reader_paper_opt_v1',
      'mpq_missal_hide_notes_v1',
      'mpq_missal_flow_mode_v1',
      'mpq_rosary_counter_v1',
      'mpq_rosary_prayers_lang_v1',
      'mpq_today_liturgy_cache_v1'
    ];
    for (const k of userScopedKeys) {
      localStorage.removeItem(k);
    }
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('mpq_pdf_page_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
    if (typeof document !== 'undefined') {
      document.body?.classList?.remove('is-missal-immersive');
      for (const vid of ['view-missal', 'view-breviary', 'view-bible', 'view-imitation']) {
        const vEl = document.getElementById(vid);
        if (vEl) {
          vEl.classList.remove('paper-missal-surface', 'is-notes-collapsed', 'is-missal-immersive');
          delete vEl.dataset.paperTheme;
        }
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('mpq:bookmarks-changed', { detail: { count: 0 } }));
      window.dispatchEvent(new CustomEvent('mpq:pinned-chants-changed'));
    }
  } catch {
    // Ignoré
  }
}

export async function computeBlobSha256(blob) {
  if (!blob || typeof crypto === 'undefined' || !crypto.subtle) return '';
  try {
    const buf = await blob.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persisted && navigator.storage?.persist) {
      const already = await navigator.storage.persisted();
      if (!already) {
        return await navigator.storage.persist();
      }
      return true;
    }
  } catch {
    // Ignoré
  }
  return false;
}

export async function getLocalStorageStats() {
  const [prayers, novenas, intentions] = await Promise.all([
    getAllPrayers(),
    getAllNovenas(),
    getAllIntentions()
  ]);
  let mediaBytes = 0;
  let mediaCount = 0;
  let driveSyncedCount = 0;
  for (const p of prayers) {
    if (p.type === 'pdf' || p.type === 'image') {
      mediaCount += 1;
      const bin = getPrayerBinary(p);
      mediaBytes += bin?.size || p.fileSize || 0;
      if (p.driveFileId) driveSyncedCount += 1;
    }
  }

  let quotaBytes = 0;
  let usageBytes = 0;
  let persisted = false;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = Number(est.quota) || 0;
      usageBytes = Number(est.usage) || 0;
    }
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Ignoré
  }

  return {
    mediaBytes,
    mediaCount,
    driveSyncedCount,
    prayersCount: prayers.length,
    novenasCount: novenas.length,
    intentionsCount: intentions.length,
    quotaBytes,
    usageBytes,
    persisted
  };
}

export async function getAllPrayers() {
  const list = await txPromise('prayers', 'readonly', (s) => s.getAll());
  return list.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export async function getPrayer(id) {
  if (!id) return undefined;
  return txPromise('prayers', 'readonly', (s) => s.get(id));
}

export async function savePrayer(prayer) {
  const toSave = {
    pinned: false,
    folder: '',
    ...prayer
  };
  const bin = getPrayerBinary(toSave);
  if ((toSave.type === 'pdf' || toSave.type === 'image') && bin) {
    if (!toSave.fileSize) toSave.fileSize = bin.size;
    if (!toSave.fileSha256) {
      toSave.fileSha256 = await computeBlobSha256(bin);
    }
    if (typeof toSave.pdfSynced !== 'boolean') {
      toSave.pdfSynced = Boolean(toSave.driveFileId);
    }
  }
  await txPromise('prayers', 'readwrite', (s) => s.put(toSave));
  await markSyncDirty(true);
}

export async function updatePrayerDriveMeta(id, { driveFileId = undefined, fileSha256 = undefined, driveUploadedSha256 = undefined, pdfSynced = undefined } = {}) {
  const prayer = await getPrayer(id);
  if (!prayer) return;
  if (driveFileId !== undefined) prayer.driveFileId = driveFileId;
  if (fileSha256 !== undefined) prayer.fileSha256 = fileSha256;
  if (driveUploadedSha256 !== undefined) prayer.driveUploadedSha256 = driveUploadedSha256;
  if (pdfSynced !== undefined) prayer.pdfSynced = Boolean(pdfSynced);
  prayer.updatedAt = Date.now();
  await txPromise('prayers', 'readwrite', (s) => s.put(prayer));
  await markSyncDirty(true);
}

export async function attachMediaBlob(id, blob, { driveFileId = undefined, driveUploadedSha256 = undefined } = {}) {
  const prayer = await getPrayer(id);
  if (!prayer) return;
  if (prayer.type === 'image') {
    prayer.mediaBlob = blob;
  } else {
    prayer.pdfBlob = blob;
  }
  prayer.fileSize = blob.size;
  if (!prayer.fileSha256) {
    prayer.fileSha256 = await computeBlobSha256(blob);
  }
  if (driveFileId) prayer.driveFileId = driveFileId;
  if (driveUploadedSha256) prayer.driveUploadedSha256 = driveUploadedSha256;
  prayer.pdfSynced = Boolean(prayer.driveFileId);
  await txPromise('prayers', 'readwrite', (s) => s.put(prayer));
}

export async function deletePrayer(id) {
  await txPromise('prayers', 'readwrite', (s) => s.delete(id));
  await recordDeletion('prayers', id);
  await markSyncDirty(true);
}

export async function getAllNovenas() {
  const list = await txPromise('novenas', 'readonly', (s) => s.getAll());
  return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getNovena(id) {
  if (!id) return undefined;
  return txPromise('novenas', 'readonly', (s) => s.get(id));
}

export async function saveNovena(novena) {
  await txPromise('novenas', 'readwrite', (s) => s.put(novena));
  await markSyncDirty(true);
}

export async function deleteNovena(id) {
  await txPromise('novenas', 'readwrite', (s) => s.delete(id));
  await recordDeletion('novenas', id);
  await markSyncDirty(true);
}

export async function getAllIntentions() {
  const list = await txPromise('intentions', 'readonly', (s) => s.getAll());
  return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getIntention(id) {
  if (!id) return undefined;
  return txPromise('intentions', 'readonly', (s) => s.get(id));
}

export async function saveIntention(intention) {
  await txPromise('intentions', 'readwrite', (s) => s.put(intention));
  await markSyncDirty(true);
}

export async function deleteIntention(id) {
  await txPromise('intentions', 'readwrite', (s) => s.delete(id));
  await recordDeletion('intentions', id);
  await markSyncDirty(true);
}

/* File d'attente hors-ligne pour les signalements / suggestions */
export async function getFeedbackQueue() {
  return txPromise('feedbackQueue', 'readonly', (s) => s.getAll());
}

export async function enqueueFeedback(item) {
  return txPromise('feedbackQueue', 'readwrite', (s) => s.put(item));
}

export async function removeFeedbackQueueItem(id) {
  return txPromise('feedbackQueue', 'readwrite', (s) => s.delete(id));
}

export async function getDeletedIds() {
  const existing = await getMeta('deletedIds');
  return {
    prayers: { ...(existing?.prayers || {}) },
    novenas: { ...(existing?.novenas || {}) },
    intentions: { ...(existing?.intentions || {}) }
  };
}

export async function recordDeletion(kind, id, ts = Date.now()) {
  const deleted = await getDeletedIds();
  if (!deleted[kind]) deleted[kind] = {};
  deleted[kind][id] = Math.max(deleted[kind][id] || 0, ts);
  await setMeta('deletedIds', deleted);
}

export async function markSyncDirty(flag = true) {
  if (flag) localMutationSeq += 1;
  await setMeta('syncDirty', Boolean(flag));
}

export async function isSyncDirty() {
  return Boolean(await getMeta('syncDirty'));
}

function readLocalSettingsState() {
  try {
    const rawMissal = localStorage.getItem('mpq_missal_lang_mode');
    let enabledModules = null;
    try {
      const rawMods = localStorage.getItem('mpq_enabled_modules');
      if (rawMods) enabledModules = JSON.parse(rawMods);
    } catch {
      enabledModules = null;
    }
    let navBarItems = null;
    try {
      const rawNav = localStorage.getItem('mpq_nav_bar_items');
      if (rawNav) {
        const parsed = JSON.parse(rawNav);
        if (Array.isArray(parsed) && parsed.length > 0) navBarItems = parsed;
      }
    } catch {
      navBarItems = null;
    }
    const savedLang = localStorage.getItem('mpq_lang');
    const savedTimbre = localStorage.getItem('mpq_audio_timbre');
    const savedAnn = localStorage.getItem('mpq_last_seen_announcement') || '';
    let pinnedChants = null;
    try {
      const rawPinned = localStorage.getItem('mpq_pinned_chants');
      if (rawPinned) {
        const parsed = JSON.parse(rawPinned);
        if (Array.isArray(parsed)) {
          pinnedChants = parsed
            .map((x) => (typeof x === 'string' ? x : String(x?.key || '')))
            .filter((k) => /^(?:poly:[a-zA-Z0-9._:-]{1,96}|greg:(?:classics|kyriale|proper|psalmtones):[a-zA-Z0-9._:-]{1,80})$/.test(k))
            .slice(0, 120);
        }
      }
    } catch {
      pinnedChants = null;
    }
    let homeShortcuts = null;
    try {
      const rawHs = localStorage.getItem('mpq_home_shortcuts');
      if (rawHs) {
        const parsed = JSON.parse(rawHs);
        if (Array.isArray(parsed)) homeShortcuts = parsed.map((k) => String(k || '').trim()).filter(Boolean).slice(0, 6);
      }
    } catch {
      homeShortcuts = null;
    }
    const savedProfile = localStorage.getItem('mpq_space_profile') || '';
    const rawCalm = localStorage.getItem('mpq_calm_mode');
    const rawTut = localStorage.getItem('mpq_breviary_tutoiement');
    const rawPaperTheme = localStorage.getItem('mpq_paper_theme_v1');
    const rawReaderPaper = localStorage.getItem('mpq_reader_paper_opt_v1');
    const rawMissalNotes = localStorage.getItem('mpq_missal_hide_notes_v1');
    const rawMissalFlow = localStorage.getItem('mpq_missal_flow_mode_v1');
    const rawRosaryLang = localStorage.getItem('mpq_rosary_prayers_lang_v1');
    const rawAutoWake = localStorage.getItem('mpq_auto_wake_lock');
    const rawBibleLang = localStorage.getItem('mpq_bible_lang_mode');
    const rawBrevLang = localStorage.getItem('mpq_breviary_lang_mode');
    const uiPrefs = {
      ...(navBarItems ? { navBarItems } : {}),
      ...(savedProfile ? { spaceProfile: savedProfile.slice(0, 40) } : {}),
      ...(homeShortcuts !== null ? { homeShortcuts } : {}),
      ...(rawCalm !== null ? { calmMode: rawCalm === '1' } : {}),
      ...(rawTut !== null ? { breviaryTutoiement: rawTut === '1' } : {}),
      ...(['fr', 'en', 'es'].includes(savedLang) ? { lang: savedLang } : {}),
      ...(['organ', 'choir', 'piano'].includes(savedTimbre) ? { audioTimbre: savedTimbre } : {}),
      ...(['day', 'candle', 'night'].includes(rawPaperTheme) ? { paperTheme: rawPaperTheme } : {}),
      ...(rawReaderPaper !== null ? { readerPaperOpt: rawReaderPaper === '1' } : {}),
      ...(rawMissalNotes !== null ? { missalHideNotes: rawMissalNotes === '1' } : {}),
      ...(['continuous', 'propers'].includes(rawMissalFlow) ? { missalFlowMode: rawMissalFlow } : {}),
      ...(['fr', 'bi', 'la'].includes(rawRosaryLang) ? { rosaryPrayersLang: rawRosaryLang } : {}),
      ...(rawAutoWake !== null ? { autoWakeLock: rawAutoWake !== '0' } : {}),
      ...(['fr', 'bi', 'la'].includes(rawBibleLang) ? { bibleLangMode: rawBibleLang } : {}),
      ...(['fr', 'bi', 'la'].includes(rawBrevLang) ? { breviaryLangMode: rawBrevLang } : {}),
      ...(savedAnn ? { lastSeenAnnouncementId: savedAnn.slice(0, 80) } : {}),
      ...(pinnedChants !== null ? { pinnedChants } : {})
    };
    const rawTheme = localStorage.getItem('mpq_theme_mode');
    const rawFont = Number(localStorage.getItem('mpq_font_size_px'));
    const rawDrive = localStorage.getItem('mpq_drive_sync_enabled');
    const rawRosary = localStorage.getItem('mpq_rosary_cycle_mode');
    const rawRite = localStorage.getItem('mpq_liturgical_rite');
    return {
      ...(['auto', 'dark', 'light'].includes(rawTheme) ? { themeMode: rawTheme } : {}),
      ...(Number.isFinite(rawFont) && rawFont >= 13 && rawFont <= 22 ? { fontSizePx: rawFont } : {}),
      ...(rawDrive !== null ? { driveSyncEnabled: rawDrive === '1' } : {}),
      ...(rawRosary === 'trad' || rawRosary === '20' ? { rosaryCycle: rawRosary } : {}),
      ...(['fr', 'bi', 'la'].includes(rawMissal) ? { missalLang: rawMissal } : {}),
      ...(rawRite === 'ordinary' || rawRite === '1962' ? { liturgicalRite: rawRite } : {}),
      ...(enabledModules ? { enabledModules } : {}),
      uiPrefs,
      updatedAt: Number(localStorage.getItem('mpq_settings_updated_at')) || 1
    };
  } catch {
    return null;
  }
}

export async function exportSyncPayload() {
  const [prayers, novenas, intentions, deletedIds] = await Promise.all([
    getAllPrayers(),
    getAllNovenas(),
    getAllIntentions(),
    getDeletedIds()
  ]);

  // ZÉRO binaire PDF/image dans le payload synchronisé vers Cloudflare D1
  const serializablePrayers = prayers.map((p) => {
    const {
      pdfBlob: _pdfBlob,
      mediaBlob: _mediaBlob,
      pdfSynced: _pdfSynced,
      embeddedDataUrl: _embeddedDataUrl,
      ...rest
    } = p;
    return {
      ...rest,
      pinned: Boolean(p.pinned),
      folder: p.folder || '',
      fileName: p.fileName || '',
      mimeType: p.mimeType || '',
      fileSize: Number(p.fileSize) || 0,
      fileSha256: p.fileSha256 || '',
      driveFileId: p.driveFileId || '',
      hasPdf: p.type === 'pdf' || p.type === 'image'
    };
  });

  const normalizedIntentions = intentions.map((i) => ({
    id: i.id,
    text: i.text,
    done: Boolean(i.done ?? i.answered),
    createdAt: Number(i.createdAt) || 1,
    updatedAt: Number(i.updatedAt) || 1
  }));

  return {
    prayers: serializablePrayers,
    novenas,
    intentions: normalizedIntentions,
    settings: readLocalSettingsState(),
    deletedIds
  };
}

export async function computePayloadFingerprint(payload) {
  const str = JSON.stringify(payload);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(str);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }
  return `${str.length}:${str.slice(0, 40)}`;
}

export async function replaceAllFromMergedState(mergedState, { syncStartedAt = 0 } = {}) {
  const db = await openDb();
  const [existingPrayers, existingNovenas, existingIntentions, localDeletedIds] = await Promise.all([
    getAllPrayers(),
    getAllNovenas(),
    getAllIntentions(),
    getDeletedIds()
  ]);

  const localPrayerById = new Map();
  for (const p of existingPrayers) {
    localPrayerById.set(p.id, p);
  }
  const localNovenaById = new Map();
  for (const n of existingNovenas) {
    localNovenaById.set(n.id, n);
  }
  const localIntentionById = new Map();
  for (const it of existingIntentions) {
    localIntentionById.set(it.id, it);
  }

  let preservedLocalEdits = false;
  const mergedDeleted = {
    prayers: { ...(mergedState.deletedIds?.prayers || {}) },
    novenas: { ...(mergedState.deletedIds?.novenas || {}) },
    intentions: { ...(mergedState.deletedIds?.intentions || {}) }
  };
  for (const kind of ['prayers', 'novenas', 'intentions']) {
    for (const [id, ts] of Object.entries(localDeletedIds[kind] || {})) {
      if (syncStartedAt > 0 && ts > syncStartedAt && ts > (mergedDeleted[kind][id] || 0)) {
        mergedDeleted[kind][id] = ts;
        preservedLocalEdits = true;
      }
    }
  }

  // Fusion sans perte : toute modification locale survenue PENDANT l'appel réseau (> syncStartedAt) prime
  const finalPrayersMap = new Map();
  for (const p of mergedState.prayers || []) {
    if ((mergedDeleted.prayers[p.id] || 0) >= (p.updatedAt || 0)) continue;
    const local = localPrayerById.get(p.id);
    if (local && syncStartedAt > 0 && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (p.updatedAt || 0)) {
      finalPrayersMap.set(p.id, local);
      preservedLocalEdits = true;
      continue;
    }
    const driveFileId = p.driveFileId || local?.driveFileId || '';
    const fileSha256 = p.fileSha256 || local?.fileSha256 || '';
    finalPrayersMap.set(p.id, {
      ...p,
      ...(fileSha256 ? { fileSha256 } : {}),
      ...(driveFileId ? { driveFileId } : {}),
      ...(local?.pdfBlob ? { pdfBlob: local.pdfBlob } : {}),
      ...(local?.mediaBlob ? { mediaBlob: local.mediaBlob } : {}),
      pdfSynced: Boolean(driveFileId || local?.pdfSynced)
    });
  }
  if (syncStartedAt > 0) {
    for (const [id, local] of localPrayerById.entries()) {
      if (!finalPrayersMap.has(id) && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (mergedDeleted.prayers[id] || 0)) {
        finalPrayersMap.set(id, local);
        preservedLocalEdits = true;
      }
    }
  }

  const finalNovenasMap = new Map();
  for (const n of mergedState.novenas || []) {
    if ((mergedDeleted.novenas[n.id] || 0) >= (n.updatedAt || 0)) continue;
    const local = localNovenaById.get(n.id);
    if (local && syncStartedAt > 0 && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (n.updatedAt || 0)) {
      finalNovenasMap.set(n.id, local);
      preservedLocalEdits = true;
    } else {
      finalNovenasMap.set(n.id, n);
    }
  }
  if (syncStartedAt > 0) {
    for (const [id, local] of localNovenaById.entries()) {
      if (!finalNovenasMap.has(id) && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (mergedDeleted.novenas[id] || 0)) {
        finalNovenasMap.set(id, local);
        preservedLocalEdits = true;
      }
    }
  }

  const finalIntentionsMap = new Map();
  for (const item of mergedState.intentions || []) {
    if ((mergedDeleted.intentions[item.id] || 0) >= (item.updatedAt || 0)) continue;
    const local = localIntentionById.get(item.id);
    if (local && syncStartedAt > 0 && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (item.updatedAt || 0)) {
      finalIntentionsMap.set(item.id, local);
      preservedLocalEdits = true;
    } else {
      finalIntentionsMap.set(item.id, {
        ...item,
        done: Boolean(item.done ?? item.answered)
      });
    }
  }
  if (syncStartedAt > 0) {
    for (const [id, local] of localIntentionById.entries()) {
      if (!finalIntentionsMap.has(id) && (local.updatedAt || 0) > syncStartedAt && (local.updatedAt || 0) > (mergedDeleted.intentions[id] || 0)) {
        finalIntentionsMap.set(id, local);
        preservedLocalEdits = true;
      }
    }
  }

  await new Promise((resolve, reject) => {
    const tx = db.transaction(['prayers', 'novenas', 'intentions', 'meta'], 'readwrite');
    const pStore = tx.objectStore('prayers');
    const nStore = tx.objectStore('novenas');
    const iStore = tx.objectStore('intentions');
    const mStore = tx.objectStore('meta');

    pStore.clear();
    for (const p of finalPrayersMap.values()) {
      pStore.put(p);
    }

    nStore.clear();
    for (const n of finalNovenasMap.values()) {
      nStore.put(n);
    }

    iStore.clear();
    for (const item of finalIntentionsMap.values()) {
      iStore.put(item);
    }

    mStore.put({ key: 'deletedIds', value: mergedDeleted });
    mStore.put({ key: 'lastSyncAt', value: Date.now() });

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  // Appliquer les préférences utilisateur si la version distante est plus récente (LWW)
  try {
    if (mergedState.settings) {
      const localTs = Number(localStorage.getItem('mpq_settings_updated_at')) || 0;
      if ((mergedState.settings.updatedAt || 0) > localTs) {
        if (mergedState.settings.themeMode) {
          localStorage.setItem('mpq_theme_mode', mergedState.settings.themeMode);
        }
        if (mergedState.settings.fontSizePx) {
          localStorage.setItem('mpq_font_size_px', String(mergedState.settings.fontSizePx));
        }
        if (mergedState.settings.rosaryCycle === 'trad' || mergedState.settings.rosaryCycle === '20') {
          localStorage.setItem('mpq_rosary_cycle_mode', mergedState.settings.rosaryCycle);
        }
        if (['fr', 'bi', 'la'].includes(mergedState.settings.missalLang)) {
          localStorage.setItem('mpq_missal_lang_mode', mergedState.settings.missalLang);
        }
        if (mergedState.settings.liturgicalRite === 'ordinary' || mergedState.settings.liturgicalRite === '1962') {
          localStorage.setItem('mpq_liturgical_rite', mergedState.settings.liturgicalRite);
        }
        if (mergedState.settings.enabledModules && typeof mergedState.settings.enabledModules === 'object') {
          localStorage.setItem('mpq_enabled_modules', JSON.stringify(mergedState.settings.enabledModules));
        }
        if (mergedState.settings.uiPrefs && typeof mergedState.settings.uiPrefs === 'object') {
          if (Array.isArray(mergedState.settings.uiPrefs.navBarItems) && mergedState.settings.uiPrefs.navBarItems.length > 0) {
            localStorage.setItem('mpq_nav_bar_items', JSON.stringify(mergedState.settings.uiPrefs.navBarItems));
          }
          if (typeof mergedState.settings.uiPrefs.spaceProfile === 'string' && mergedState.settings.uiPrefs.spaceProfile) {
            localStorage.setItem('mpq_space_profile', mergedState.settings.uiPrefs.spaceProfile);
          }
          if (Array.isArray(mergedState.settings.uiPrefs.homeShortcuts)) {
            localStorage.setItem('mpq_home_shortcuts', JSON.stringify(mergedState.settings.uiPrefs.homeShortcuts.slice(0, 6)));
          }
          if (typeof mergedState.settings.uiPrefs.calmMode === 'boolean') {
            localStorage.setItem('mpq_calm_mode', mergedState.settings.uiPrefs.calmMode ? '1' : '0');
          }
          if (typeof mergedState.settings.uiPrefs.breviaryTutoiement === 'boolean') {
            localStorage.setItem('mpq_breviary_tutoiement', mergedState.settings.uiPrefs.breviaryTutoiement ? '1' : '0');
          }
          if (['fr', 'en', 'es'].includes(mergedState.settings.uiPrefs.lang)) {
            const prevLang = localStorage.getItem('mpq_lang') || 'fr';
            const nextLang = mergedState.settings.uiPrefs.lang;
            localStorage.setItem('mpq_lang', nextLang);
            if (prevLang !== nextLang) {
              if (typeof document !== 'undefined' && document.documentElement) {
                document.documentElement.lang = nextLang;
              }
              if (typeof window !== 'undefined') {
                try {
                  window.dispatchEvent(new CustomEvent('mpq:lang-changed', { detail: { lang: nextLang, fromSync: true } }));
                } catch { /* ignoré */ }
              }
            }
          }
          if (['organ', 'choir', 'piano'].includes(mergedState.settings.uiPrefs.audioTimbre)) {
            localStorage.setItem('mpq_audio_timbre', mergedState.settings.uiPrefs.audioTimbre);
          }
          if (['day', 'candle', 'night'].includes(mergedState.settings.uiPrefs.paperTheme)) {
            localStorage.setItem('mpq_paper_theme_v1', mergedState.settings.uiPrefs.paperTheme);
          }
          if (typeof mergedState.settings.uiPrefs.readerPaperOpt === 'boolean') {
            localStorage.setItem('mpq_reader_paper_opt_v1', mergedState.settings.uiPrefs.readerPaperOpt ? '1' : '0');
          }
          if (typeof mergedState.settings.uiPrefs.missalHideNotes === 'boolean') {
            localStorage.setItem('mpq_missal_hide_notes_v1', mergedState.settings.uiPrefs.missalHideNotes ? '1' : '0');
          }
          if (['continuous', 'propers'].includes(mergedState.settings.uiPrefs.missalFlowMode)) {
            localStorage.setItem('mpq_missal_flow_mode_v1', mergedState.settings.uiPrefs.missalFlowMode);
          }
          if (['fr', 'bi', 'la'].includes(mergedState.settings.uiPrefs.rosaryPrayersLang)) {
            localStorage.setItem('mpq_rosary_prayers_lang_v1', mergedState.settings.uiPrefs.rosaryPrayersLang);
          }
          if (typeof mergedState.settings.uiPrefs.autoWakeLock === 'boolean') {
            localStorage.setItem('mpq_auto_wake_lock', mergedState.settings.uiPrefs.autoWakeLock ? '1' : '0');
          }
          if (['fr', 'bi', 'la'].includes(mergedState.settings.uiPrefs.bibleLangMode)) {
            localStorage.setItem('mpq_bible_lang_mode', mergedState.settings.uiPrefs.bibleLangMode);
          }
          if (['fr', 'bi', 'la'].includes(mergedState.settings.uiPrefs.breviaryLangMode)) {
            localStorage.setItem('mpq_breviary_lang_mode', mergedState.settings.uiPrefs.breviaryLangMode);
          }
          if (typeof mergedState.settings.uiPrefs.lastSeenAnnouncementId === 'string' && mergedState.settings.uiPrefs.lastSeenAnnouncementId) {
            localStorage.setItem('mpq_last_seen_announcement', mergedState.settings.uiPrefs.lastSeenAnnouncementId);
          }
          if (Array.isArray(mergedState.settings.uiPrefs.pinnedChants)) {
            localStorage.setItem('mpq_pinned_chants', JSON.stringify(mergedState.settings.uiPrefs.pinnedChants.slice(0, 120)));
            try { window.dispatchEvent(new CustomEvent('mpq:pinned-chants-changed')); } catch { /* ignoré */ }
          }
        }
        localStorage.setItem('mpq_drive_sync_enabled', mergedState.settings.driveSyncEnabled ? '1' : '0');
        localStorage.setItem('mpq_settings_updated_at', String(mergedState.settings.updatedAt));
      }
    }
  } catch {
    // Ignoré
  }

  return { preservedLocalEdits };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export const SAFE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function isValidPdfBlob(blob) {
  if (!blob || typeof blob.slice !== 'function' || blob.size < 5) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
    return head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46 && head[4] === 0x2d; // %PDF-
  } catch {
    return false;
  }
}

function dataUrlToBlob(dataUrl, expectedType = 'pdf') {
  const str = String(dataUrl || '');
  const commaIdx = str.indexOf(',');
  if (commaIdx === -1) throw new Error(L('Data URL invalide', 'Invalid Data URL', 'Data URL no válida'));
  const header = str.slice(0, commaIdx);
  const b64 = str.slice(commaIdx + 1);
  const rawMime = ((header.match(/^data:([^;,]+)/i) || [])[1] || '').trim().toLowerCase();
  let safeMime = '';
  if (expectedType === 'image') {
    if (!SAFE_IMAGE_MIMES.has(rawMime)) {
      throw new Error(L('Type d’image non autorisé', 'Unsupported image type', 'Tipo de imagen no permitido'));
    }
    safeMime = rawMime;
  } else {
    if (rawMime !== 'application/pdf') {
      throw new Error(L('Type PDF requis', 'PDF file type required', 'Se requiere formato PDF'));
    }
    safeMime = 'application/pdf';
  }
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  if (safeMime === 'application/pdf') {
    if (bytes.length < 5 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d) {
      throw new Error(L('Signature PDF invalide', 'Invalid PDF signature', 'Firma PDF no válida'));
    }
  }
  return new Blob([bytes], { type: safeMime });
}

export async function getBackupWitness() {
  const [lastSyncAt, lastDriveSyncAt, lastBackupExportAt] = await Promise.all([
    getMeta('lastSyncAt'),
    getMeta('lastDriveSyncAt'),
    getMeta('lastBackupExportAt')
  ]);
  return {
    lastSyncAt: Number(lastSyncAt) || 0,
    lastDriveSyncAt: Number(lastDriveSyncAt) || 0,
    lastBackupExportAt: Number(lastBackupExportAt) || 0
  };
}

export async function exportBackupData() {
  const [prayers, novenas, intentions] = await Promise.all([
    getAllPrayers(),
    getAllNovenas(),
    getAllIntentions()
  ]);

  const encodedPrayers = [];
  for (const p of prayers) {
    const { pdfBlob, mediaBlob, ...rest } = p;
    const bin = mediaBlob || pdfBlob;
    if (bin && bin.size <= 12 * 1024 * 1024) {
      rest.embeddedDataUrl = await blobToDataUrl(bin);
    }
    encodedPrayers.push(rest);
  }

  await setMeta('lastBackupExportAt', Date.now());

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    prayers: encodedPrayers,
    novenas,
    intentions
  };
}

const SAFE_BACKUP_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

function sanitizeBackupId(rawId, prefix) {
  const s = String(rawId || '').trim();
  if (SAFE_BACKUP_ID_RE.test(s)) return s;
  const cleaned = s.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 72);
  return cleaned || generateId(prefix);
}

export async function importBackupData(backup) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
    throw new Error(L('Sauvegarde invalide', 'Invalid backup file', 'Copia de seguridad no válida'));
  }
  const now = Date.now();
  const preparedPrayers = [];
  const preparedNovenas = [];
  const preparedIntentions = [];

  // Phase 1 : validation complète en mémoire AVANT toute écriture IndexedDB (atomicité + liste blanche stricte)
  for (const p of Array.isArray(backup.prayers) ? backup.prayers : []) {
    if (!p || typeof p !== 'object' || !p.id) continue;
    const embeddedDataUrl = typeof p.embeddedDataUrl === 'string' ? p.embeddedDataUrl : '';
    const type = ['text', 'pdf', 'image'].includes(p.type) ? p.type : 'text';
    const item = {
      id: sanitizeBackupId(p.id, 'prayer'),
      type,
      title: String(p.title || L('Prière sans titre', 'Untitled prayer', 'Oración sin título')).slice(0, 200),
      content: type === 'text' ? String(p.content || '').slice(0, 100000) : '',
      folder: String(p.folder || '').slice(0, 60),
      pinned: Boolean(p.pinned),
      ...(p.fileName ? { fileName: String(p.fileName).slice(0, 240) } : {}),
      ...(p.mimeType ? { mimeType: String(p.mimeType).slice(0, 100) } : {}),
      ...(Number.isFinite(Number(p.fileSize)) && Number(p.fileSize) > 0 ? { fileSize: Number(p.fileSize) } : {}),
      ...(p.fileSha256 ? { fileSha256: String(p.fileSha256).slice(0, 128) } : {}),
      ...(p.driveFileId ? { driveFileId: String(p.driveFileId).slice(0, 160) } : {}),
      createdAt: Number(p.createdAt) || now,
      updatedAt: Number(p.updatedAt) || now
    };
    if (embeddedDataUrl && embeddedDataUrl.startsWith('data:') && (type === 'pdf' || type === 'image')) {
      try {
        const blob = dataUrlToBlob(embeddedDataUrl, type);
        const itemMut = /** @type {Record<string, unknown>} */ (item);
        if (type === 'image') itemMut.mediaBlob = blob;
        else itemMut.pdfBlob = blob;
        item.mimeType = blob.type;
        item.fileSize = blob.size;
        item.fileSha256 = await computeBlobSha256(blob);
        itemMut.pdfSynced = false;
      } catch {
        throw new Error(L(`Fichier intégré invalide ou corrompu dans la prière « ${item.title} ».`, `Invalid or corrupted embedded file in prayer “${item.title}”.`, `Archivo integrado no válido o dañado en la oración «${item.title}».`));
      }
    }
    preparedPrayers.push(item);
  }

  for (const n of Array.isArray(backup.novenas) ? backup.novenas : []) {
    if (!n || typeof n !== 'object' || !n.id) continue;
    const totalDays = Math.max(1, Math.min(365, Math.floor(Number(n.totalDays) || 9)));
    const completedDays = Array.isArray(n.completedDays)
      ? [...new Set(n.completedDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 1 && d <= totalDays))].sort((a, b) => a - b)
      : [];
    const rem = n.reminder && typeof n.reminder === 'object' ? n.reminder : {};
    preparedNovenas.push({
      id: sanitizeBackupId(n.id, 'novena'),
      title: String(n.title || L('Neuvaine', 'Novena', 'Novena')).slice(0, 200),
      prayerId: n.prayerId ? sanitizeBackupId(n.prayerId, 'prayer') : '',
      intention: String(n.intention || '').slice(0, 1500),
      totalDays,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(n.startDate || '')) ? String(n.startDate) : localTodayIso(),
      completedDays,
      reminder: {
        enabled: Boolean(rem.enabled),
        time: /^\d{2}:\d{2}$/.test(String(rem.time || '')) ? String(rem.time) : '08:00',
        channel: ['iphone', 'sms', 'email'].includes(rem.channel) ? rem.channel : 'iphone',
        phone: String(rem.phone || '').slice(0, 40),
        email: String(rem.email || '').slice(0, 160)
      },
      createdAt: Number(n.createdAt) || now,
      updatedAt: Number(n.updatedAt) || now
    });
  }

  for (const i of Array.isArray(backup.intentions) ? backup.intentions : []) {
    if (!i || typeof i !== 'object' || !i.id) continue;
    const text = String(i.text || '').trim().slice(0, 2000);
    if (!text) continue;
    preparedIntentions.push({
      id: sanitizeBackupId(i.id, 'int'),
      text,
      done: Boolean(i.done ?? i.answered),
      createdAt: Number(i.createdAt) || now,
      updatedAt: Number(i.updatedAt) || now
    });
  }

  // Phase 2 : lever les tombstones des éléments restaurés + écriture atomique en une seule transaction IndexedDB
  const existingDeleted = await getDeletedIds();
  const nextDeleted = {
    prayers: { ...(existingDeleted.prayers || {}) },
    novenas: { ...(existingDeleted.novenas || {}) },
    intentions: { ...(existingDeleted.intentions || {}) }
  };
  for (const p of preparedPrayers) {
    const delTs = Number(nextDeleted.prayers[p.id]) || 0;
    if (delTs > 0) {
      p.updatedAt = Math.max(Number(p.updatedAt) || now, now, delTs + 1);
      delete nextDeleted.prayers[p.id];
    }
  }
  for (const n of preparedNovenas) {
    const delTs = Number(nextDeleted.novenas[n.id]) || 0;
    if (delTs > 0) {
      n.updatedAt = Math.max(Number(n.updatedAt) || now, now, delTs + 1);
      delete nextDeleted.novenas[n.id];
    }
  }
  for (const it of preparedIntentions) {
    const delTs = Number(nextDeleted.intentions[it.id]) || 0;
    if (delTs > 0) {
      it.updatedAt = Math.max(Number(it.updatedAt) || now, now, delTs + 1);
      delete nextDeleted.intentions[it.id];
    }
  }

  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['prayers', 'novenas', 'intentions', 'meta'], 'readwrite');
    const pStore = tx.objectStore('prayers');
    const nStore = tx.objectStore('novenas');
    const iStore = tx.objectStore('intentions');
    const mStore = tx.objectStore('meta');
    for (const p of preparedPrayers) pStore.put(p);
    for (const n of preparedNovenas) nStore.put(n);
    for (const it of preparedIntentions) iStore.put(it);
    mStore.put({ key: 'deletedIds', value: nextDeleted });
    mStore.put({ key: 'syncDirty', value: true });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error(L('Importation interrompue', 'Import interrupted', 'Importación interrumpida')));
  });
  localMutationSeq += 1;

  return preparedPrayers.length + preparedNovenas.length + preparedIntentions.length;
}

export function generateId(prefix = 'item') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
