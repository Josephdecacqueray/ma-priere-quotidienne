/* =========================================================
   SYNCHRONISATION 5 Go PDF & PHOTOS VIA GOOGLE DRIVE PERSONNEL (V23)
   - Scope STRICTEMENT non sensible : https://www.googleapis.com/auth/drive.appdata
   - Mock Drive verrouillé strictement à localhost / 127.0.0.1 (B04)
   - Réconciliation appDataFolder par prayerId (zéro doublon), ré-upload si SHA modifié,
     et borne stricte 25 Mo sur téléchargement avant resp.blob() (B27)
   ========================================================= */

import {
  getAllPrayers,
  getPrayerBinary,
  updatePrayerDriveMeta,
  attachMediaBlob,
  computeBlobSha256,
  setMeta,
  getAccountEpoch
} from './db.js';
import { getGoogleClientId, isLocalDevHost } from './config.js';
import { L } from './i18n.js';
import { recordError } from './error-log.js';

const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DRIVE_SYNC_FLAG_KEY = 'mpq_drive_sync_enabled';
const SETTINGS_UPDATED_KEY = 'mpq_settings_updated_at';
const MAX_DRIVE_DOWNLOAD_BYTES = 25 * 1024 * 1024; // 25 Mo max (anti-OOM mobile — B27)

let gisLoadPromise = null;
let memoryAccessToken = '';
let memoryTokenExpiresAt = 0;
let activeDriveSyncPromise = null;

function getMock() {
  if (!isLocalDevHost()) return null; // Sécurité B04 : jamais actif en production
  return typeof window !== 'undefined' && window.__MPQ_DRIVE_MOCK__ ? window.__MPQ_DRIVE_MOCK__ : null;
}

export function isDriveSyncEnabled() {
  try {
    return localStorage.getItem(DRIVE_SYNC_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDriveSyncEnabled(enabled) {
  try {
    localStorage.setItem(DRIVE_SYNC_FLAG_KEY, enabled ? '1' : '0');
    localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now()));
  } catch {
    // Ignoré
  }
}

export function isDriveConfigured() {
  return Boolean(getMock() || getGoogleClientId());
}

export function hasActiveDriveToken() {
  if (getMock()) return Boolean(getMock().connected);
  return Boolean(memoryAccessToken && Date.now() < memoryTokenExpiresAt - 30000);
}

function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      let tries = 0;
      const waitReady = () => {
        if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2);
        else if (++tries > 120) {
          gisLoadPromise = null;
          reject(new Error(L('Google Identity Services indisponible.', 'Google Identity Services unavailable.', 'Google Identity Services no disponible.')));
        } else {
          setTimeout(waitReady, 80);
        }
      };
      waitReady();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2);
      else {
        gisLoadPromise = null;
        script.remove();
        reject(new Error(L('Google Identity Services indisponible.', 'Google Identity Services unavailable.', 'Google Identity Services no disponible.')));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      script.remove();
      reject(new Error(L('Impossible de charger Google Sign-In (vérifiez votre connexion).', 'Unable to load Google Sign-In (check your connection).', 'No se pudo cargar Google Sign-In (comprueba tu conexión).')));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function preloadGoogleIdentityServices() {
  if (typeof window === 'undefined' || getMock() || !getGoogleClientId()) return;
  loadGisScript().catch(() => {});
}

function requestDriveTokenSync(oauth2, clientId, promptMode) {
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_APPDATA_SCOPE,
      callback: (resp) => {
        if (resp?.error) {
          const e = new Error(resp.error_description || resp.error);
          e.code = String(resp.error || 'OAUTH_ERROR');
          reject(e);
          return;
        }
        memoryAccessToken = resp.access_token || '';
        memoryTokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
        setDriveSyncEnabled(true);
        resolve(memoryAccessToken);
      },
      error_callback: (err) => {
        const type = String(err?.type || '');
        if (type === 'popup_failed_to_open') {
          const e = new Error(L(
            'Fenêtre Google bloquée par votre appareil. Ouvrez le site dans Safari pour relier Google Drive ou autorisez les fenêtres pop-up.',
            'Google window blocked by your device. Open the site in Safari to link Google Drive or allow pop-ups.',
            'Ventana de Google bloqueada por tu dispositivo. Abre el sitio en Safari para vincular Google Drive o permite ventanas emergentes.'
          ));
          e.code = 'POPUP_BLOCKED';
          reject(e);
          return;
        }
        if (type === 'popup_closed') {
          const e = new Error(L('Autorisation Google Drive annulée.', 'Google Drive authorization canceled.', 'Autorización de Google Drive cancelada.'));
          e.code = 'POPUP_CLOSED';
          reject(e);
          return;
        }
        const e = new Error(err?.message || type || L('Autorisation Google Drive impossible.', 'Google Drive authorization failed.', 'Error en la autorización de Google Drive.'));
        e.code = type || 'OAUTH_POPUP_ERROR';
        reject(e);
      }
    });
    client.requestAccessToken({ prompt: promptMode });
  });
}

export async function connectGoogleDrive({ prompt = 'consent' } = {}) {
  const mock = getMock();
  if (mock) {
    mock.connected = true;
    setDriveSyncEnabled(true);
    return 'mock-drive-token';
  }

  const clientId = getGoogleClientId();
  if (!clientId) {
    const err = new Error(L('Identifiant client Google manquant.', 'Google Client ID is missing.', 'Falta el identificador de cliente de Google.'));
    err.code = 'GOOGLE_CLIENT_ID_MISSING';
    throw err;
  }

  if (hasActiveDriveToken()) {
    return memoryAccessToken;
  }

  // CRITIQUE Safari/iOS : invoquer requestAccessToken de façon synchrone si GIS est déjà préchargé
  const oauth2 = window.google?.accounts?.oauth2 || await loadGisScript();
  try {
    return await requestDriveTokenSync(oauth2, clientId, prompt);
  } catch (err) {
    const code = String(err?.code || '');
    if (prompt === '' && ['consent_required', 'interaction_required', 'login_required'].includes(code)) {
      return requestDriveTokenSync(oauth2, clientId, 'consent');
    }
    if (code !== 'POPUP_CLOSED') {
      recordError('drive.connect', err, { code, fatal: true });
    }
    throw err;
  }
}

export function disconnectGoogleDrive({ persistSetting = true } = {}) {
  const mock = getMock();
  if (mock) {
    mock.connected = false;
  }
  if (memoryAccessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(memoryAccessToken, () => {});
    } catch {
      // Ignoré
    }
  }
  memoryAccessToken = '';
  memoryTokenExpiresAt = 0;
  if (persistSetting) {
    setDriveSyncEnabled(false);
  } else {
    try { localStorage.setItem(DRIVE_SYNC_FLAG_KEY, '0'); } catch { /* ignoré */ }
  }
}

async function ensureDriveToken() {
  if (hasActiveDriveToken()) return memoryAccessToken || 'mock-drive-token';
  return connectGoogleDrive({ prompt: '' });
}

/**
 * Liste les fichiers du dossier isolé appDataFolder pour réconcilier les driveFileId perdus (anti-doublons — B27).
 */
async function listAppDataByPrayerId(token) {
  const map = new Map();
  try {
    const resp = await fetch(
      'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,appProperties,size)&pageSize=200',
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!resp.ok) return map;
    const data = await resp.json().catch(() => ({}));
    for (const f of data.files || []) {
      const pid = f?.appProperties?.prayerId;
      if (pid && f.id) {
        map.set(pid, { id: f.id, sha256: f.appProperties?.sha256 || '' });
      }
    }
  } catch {
    // Repli silencieux si listing indisponible
  }
  return map;
}

export async function uploadPrayerMediaToDrive(prayer, { existingDriveId = '' } = {}) {
  const bin = getPrayerBinary(prayer);
  if (!bin) return null;

  const sha256 = await computeBlobSha256(bin);
  const mimeType = bin.type || prayer.mimeType || (prayer.type === 'pdf' ? 'application/pdf' : 'image/jpeg');
  const fileName = prayer.fileName || `${prayer.id}.${prayer.type === 'pdf' ? 'pdf' : 'jpg'}`;
  const targetId = existingDriveId || prayer.driveFileId || '';

  const mock = getMock();
  if (mock) {
    const fileId = await mock.upload({ prayerId: prayer.id, fileName, mimeType, sha256, blob: bin, driveFileId: targetId });
    await updatePrayerDriveMeta(prayer.id, { driveFileId: fileId, fileSha256: sha256, driveUploadedSha256: sha256, pdfSynced: true });
    await setMeta('lastDriveSyncAt', Date.now());
    return fileId;
  }

  const token = await ensureDriveToken();
  const metadata = targetId
    ? {
        name: fileName,
        mimeType,
        appProperties: { prayerId: prayer.id, sha256 }
      }
    : {
        name: fileName,
        mimeType,
        parents: ['appDataFolder'],
        appProperties: { prayerId: prayer.id, sha256 }
      };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', bin, fileName);

  const uploadUrl = targetId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(targetId)}?uploadType=multipart&fields=id`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';

  const resp = await fetch(uploadUrl, {
    method: targetId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  if (!resp.ok) {
    if (resp.status === 401) {
      memoryAccessToken = '';
      memoryTokenExpiresAt = 0;
    }
    throw new Error(L(`Échec envoi Google Drive (HTTP ${resp.status})`, `Google Drive upload failed (HTTP ${resp.status})`, `Error al subir a Google Drive (HTTP ${resp.status})`));
  }
  const data = await resp.json();
  const finalId = data?.id || targetId;
  if (!finalId) throw new Error(L('Réponse Google Drive incomplète.', 'Incomplete Google Drive response.', 'Respuesta incompleta de Google Drive.'));

  await updatePrayerDriveMeta(prayer.id, {
    driveFileId: finalId,
    fileSha256: sha256,
    driveUploadedSha256: sha256,
    pdfSynced: true
  });
  await setMeta('lastDriveSyncAt', Date.now());
  return finalId;
}

export async function downloadPrayerMediaFromDrive(prayer) {
  if (!prayer?.driveFileId) {
    const err = new Error(L('Identifiant de fichier Google Drive manquant.', 'Missing Google Drive file ID.', 'Falta el identificador de archivo de Google Drive.'));
    err.code = 'NO_DRIVE_FILE_ID';
    throw err;
  }

  const mock = getMock();
  let blob;
  if (mock) {
    blob = await mock.download(prayer.driveFileId);
  } else {
    const token = await ensureDriveToken();
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(prayer.driveFileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!resp.ok) {
      if (resp.status === 401) {
        memoryAccessToken = '';
        memoryTokenExpiresAt = 0;
      }
      throw new Error(L(`Téléchargement Google Drive impossible (HTTP ${resp.status})`, `Google Drive download failed (HTTP ${resp.status})`, `Error al descargar de Google Drive (HTTP ${resp.status})`));
    }
    // Borne mémoire mobile avant lecture complète en Blob (B27)
    const contentLength = Number(resp.headers.get('Content-Length') || 0);
    if (contentLength > MAX_DRIVE_DOWNLOAD_BYTES) {
      throw new Error(L('Fichier Google Drive trop volumineux (> 25 Mo).', 'Google Drive file is too large (> 25 MB).', 'El archivo de Google Drive es demasiado grande (> 25 MB).'));
    }
    blob = await resp.blob();
  }

  if (!blob || blob.size === 0) {
    throw new Error(L('Fichier vide reçu depuis Google Drive.', 'Empty file received from Google Drive.', 'Archivo vacío recibido desde Google Drive.'));
  }
  if (blob.size > MAX_DRIVE_DOWNLOAD_BYTES) {
    throw new Error(L('Fichier Google Drive trop volumineux (> 25 Mo).', 'Google Drive file is too large (> 25 MB).', 'El archivo de Google Drive es demasiado grande (> 25 MB).'));
  }

  const actualSha = await computeBlobSha256(blob);
  if (prayer.fileSha256 && actualSha && actualSha !== prayer.fileSha256) {
    throw new Error(L('Intégrité du fichier non vérifiée (SHA-256 différent).', 'File integrity check failed (SHA-256 mismatch).', 'Error de integridad del archivo (SHA-256 diferente).'));
  }

  await attachMediaBlob(prayer.id, blob, { driveFileId: prayer.driveFileId, driveUploadedSha256: actualSha || prayer.fileSha256 || '' });
  return blob;
}

export async function deleteDriveFile(driveFileId) {
  if (!driveFileId || !isDriveSyncEnabled()) return;
  const mock = getMock();
  if (mock) {
    await mock.delete?.(driveFileId);
    return;
  }
  if (!hasActiveDriveToken() || !navigator.onLine) return;
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${memoryAccessToken}` }
    });
  } catch {
    // Ignoré
  }
}

export async function syncAllMediaWithDrive({ onProgress = null } = {}) {
  if (!navigator.onLine) {
    return { ok: false, offline: true, uploaded: 0, downloaded: 0, skipped: 0, failed: 0 };
  }
  if (activeDriveSyncPromise) {
    return activeDriveSyncPromise;
  }
  const startAuthGen = getAccountEpoch();
  const run = (async () => {
    const token = await ensureDriveToken();
    if (getAccountEpoch() !== startAuthGen) {
      return { ok: false, aborted: true, uploaded: 0, downloaded: 0, skipped: 0, failed: 0 };
    }
    const remoteByPrayerId = getMock() ? new Map() : await listAppDataByPrayerId(token);
    const prayers = await getAllPrayers();
    const toUpload = [];
    const toDownload = [];
    let skipped = 0;

    for (const p of prayers) {
      if (p.type !== 'pdf' && p.type !== 'image') continue;
      const bin = getPrayerBinary(p);
      const hasLocalBin = Boolean(bin);
      const remoteMatch = remoteByPrayerId.get(p.id);
      const effectiveDriveId = p.driveFileId || remoteMatch?.id || '';

      if (hasLocalBin) {
        const localSha = p.fileSha256 || (await computeBlobSha256(bin));
        const remoteSha = p.driveUploadedSha256 || remoteMatch?.sha256 || '';
        // Ré-uploade si pas encore sur Drive OU si le fichier local a été modifié (SHA différent — B27)
        if (!effectiveDriveId || (localSha && remoteSha && localSha !== remoteSha)) {
          toUpload.push({ prayer: p, existingDriveId: effectiveDriveId });
        } else {
          if (!p.driveFileId && effectiveDriveId) {
            await updatePrayerDriveMeta(p.id, { driveFileId: effectiveDriveId, driveUploadedSha256: remoteSha || localSha, pdfSynced: true });
          }
          skipped += 1;
        }
      } else if (effectiveDriveId) {
        toDownload.push(effectiveDriveId === p.driveFileId ? p : { ...p, driveFileId: effectiveDriveId });
      } else {
        skipped += 1;
      }
    }

    const totalOps = toUpload.length + toDownload.length;
    let step = 0;
    let uploaded = 0;
    let downloaded = 0;
    let failed = 0;

    for (const item of toUpload) {
      if (getAccountEpoch() !== startAuthGen) {
        return { ok: false, aborted: true, uploaded, downloaded, skipped, failed };
      }
      step += 1;
      onProgress?.(step, totalOps, item.prayer.title || item.prayer.fileName || L('Envoi fichier', 'Uploading file', 'Subiendo archivo'));
      try {
        await uploadPrayerMediaToDrive(item.prayer, { existingDriveId: item.existingDriveId });
        uploaded += 1;
      } catch {
        failed += 1;
      }
    }

    for (const p of toDownload) {
      if (getAccountEpoch() !== startAuthGen) {
        return { ok: false, aborted: true, uploaded, downloaded, skipped, failed };
      }
      step += 1;
      onProgress?.(step, totalOps, p.title || p.fileName || L('Récupération fichier', 'Downloading file', 'Descargando archivo'));
      try {
        await downloadPrayerMediaFromDrive(p);
        downloaded += 1;
      } catch {
        failed += 1;
      }
    }

    if ((uploaded > 0 || downloaded > 0) && getAccountEpoch() === startAuthGen) {
      await setMeta('lastDriveSyncAt', Date.now());
    }

    return { ok: failed === 0, uploaded, downloaded, skipped, failed };
  })();
  activeDriveSyncPromise = run;
  try {
    return await run;
  } finally {
    if (activeDriveSyncPromise === run) activeDriveSyncPromise = null;
  }
}
