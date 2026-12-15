/* =========================================================
   SYNCHRONISATION MULTI-UTILISATEURS v8 (CLOUDFLARE D1)
   - Uniquement texte & métadonnées (ZÉRO binaire PDF envoyé au serveur)
   - Détection d'empreinte (contentHash) : 0 requête si rien n'a changé
   - Backoff exponentiel doux sur 429 / 5xx / perte réseau
   - Vidage automatique de la file hors-ligne de contact (feedbackQueue)
   ========================================================= */

import {
  exportSyncPayload,
  computePayloadFingerprint,
  replaceAllFromMergedState,
  markSyncDirty,
  isSyncDirty,
  getLocalMutationSeq,
  getMeta,
  setMeta,
  getFeedbackQueue,
  removeFeedbackQueueItem
} from './db.js';
import { getApiBaseUrl } from './config.js';
import { isSignedIn, authFetch, getAuthState, getAuthGeneration, onAuthChange } from './auth.js';

let activeSyncPromise = null;
let activeSyncAbort = null;
let backoffUntil = 0;
let consecutiveFailures = 0;
let lastKnownSyncUid = '';

// Annule immédiatement toute synchro en vol lors d'une déconnexion ou d'un changement de compte
onAuthChange((snap) => {
  const uid = snap?.user?.id || '';
  if (uid !== lastKnownSyncUid) {
    lastKnownSyncUid = uid;
    if (activeSyncAbort) {
      try { activeSyncAbort.abort(); } catch { /* déjà annulé */ }
      activeSyncAbort = null;
    }
    activeSyncPromise = null;
    resetBackoff();
  }
});

function recordFailure(retryAfterSec = 0) {
  consecutiveFailures = Math.min(6, consecutiveFailures + 1);
  const waitMs = retryAfterSec > 0
    ? retryAfterSec * 1000
    : Math.min(5 * 60 * 1000, 4000 * (2 ** (consecutiveFailures - 1)));
  backoffUntil = Date.now() + waitMs;
}

function resetBackoff() {
  consecutiveFailures = 0;
  backoffUntil = 0;
}

export async function flushFeedbackQueue() {
  const base = getApiBaseUrl();
  if (!base || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0 };
  }
  const queued = await getFeedbackQueue();
  if (!queued.length) return { flushed: 0 };

  let flushed = 0;
  for (const item of queued) {
    try {
      const reqOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload)
      };
      const resp = isSignedIn()
        ? await authFetch('/api/feedback', reqOpts)
        : await fetch(`${base}/api/feedback`, reqOpts);
      // Supprime l'élément s'il est accepté (2xx) ou définitivement non rejouable (400 / 403 anonyme sans jeton Turnstile)
      if (resp.ok || resp.status === 400 || resp.status === 403) {
        await removeFeedbackQueueItem(item.id);
        if (resp.ok) flushed += 1;
      } else if (resp.status === 429) {
        break;
      }
    } catch {
      break;
    }
  }
  return { flushed };
}

async function runSync({ keepalive = false, force = false, pullOnly = false, onStatus } = {}) {
  const base = getApiBaseUrl();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    onStatus?.('offline');
    return { ok: false, offline: true };
  }

  // Vider les messages de contact en attente dès le retour en ligne
  if (!keepalive && base) {
    flushFeedbackQueue().catch(() => {});
  }

  if (!base || !isSignedIn()) {
    onStatus?.('local');
    return { ok: false, localOnly: true };
  }

  const startGen = getAuthGeneration();
  const startUserId = getAuthState().user?.id || '';
  const isStaleAccount = () => getAuthGeneration() !== startGen || (getAuthState().user?.id || '') !== startUserId;

  if (!force && Date.now() < backoffUntil) {
    onStatus?.('error');
    return { ok: false, backedOff: true };
  }

  const syncStartedAt = Date.now();
  const startMutSeq = getLocalMutationSeq();
  const payload = await exportSyncPayload();
  if (isStaleAccount()) return { ok: false, aborted: true };
  const localFp = await computePayloadFingerprint(payload);
  const lastFp = await getMeta('lastSyncedFingerprint');
  const dirty = await isSyncDirty();
  if (isStaleAccount()) return { ok: false, aborted: true };

  // Économie maximale de requêtes gratuites : si rien n'a changé et qu'on ne force pas un pull
  if (!force && !dirty && !pullOnly && lastFp && localFp === lastFp) {
    onStatus?.('synced');
    return { ok: true, skipped: true };
  }

  if (keepalive) {
    if (!dirty && lastFp === localFp) {
      return { ok: true, skipped: true };
    }
    const bodyStr = JSON.stringify(payload);
    if (bodyStr.length >= 60000) return { ok: false };
    try {
      const resp = await authFetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        keepalive: true
      });
      if (isStaleAccount()) return { ok: false, aborted: true };
      if (resp.ok) {
        const data = await resp.json();
        if (isStaleAccount()) return { ok: false, aborted: true };
        let preserved = false;
        if (data?.state) {
          const r = await replaceAllFromMergedState(data.state, { syncStartedAt });
          preserved = Boolean(r?.preservedLocalEdits);
        }
        if (isStaleAccount()) return { ok: false, aborted: true };
        const mutatedDuringSync = getLocalMutationSeq() !== startMutSeq;
        if (!preserved && !mutatedDuringSync) {
          const postFp = await computePayloadFingerprint(await exportSyncPayload());
          if (!isStaleAccount()) {
            await setMeta('lastSyncedFingerprint', postFp);
            await markSyncDirty(false);
          }
        } else {
          await markSyncDirty(true);
        }
        resetBackoff();
        onStatus?.('synced');
        return { ok: true };
      }
    } catch {
      return { ok: false };
    }
    return { ok: false };
  }

  onStatus?.('syncing');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  activeSyncAbort = controller;
  try {
    const shouldPost = force || dirty || !lastFp || localFp !== lastFp;
    let resp;
    if (!shouldPost && pullOnly) {
      resp = await authFetch('/api/sync', { method: 'GET', ...(controller ? { signal: controller.signal } : {}) });
    } else {
      resp = await authFetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {})
      });
    }
    if (isStaleAccount()) return { ok: false, aborted: true };

    if (resp.status === 429) {
      const retryAfter = Number(resp.headers.get('Retry-After')) || 30;
      recordFailure(retryAfter);
      onStatus?.('error');
      return { ok: false, rateLimited: true };
    }

    if (resp.status === 413) {
      onStatus?.('quota');
      return { ok: false, quotaExceeded: true };
    }

    if (!resp.ok) {
      recordFailure();
      onStatus?.(navigator.onLine ? 'error' : 'offline');
      return { ok: false, status: resp.status };
    }

    const data = await resp.json();
    if (isStaleAccount()) return { ok: false, aborted: true };
    if (data?.userRole || typeof data?.emailVerified === 'boolean') {
      const { updateSessionUserMeta } = await import('./auth.js');
      if (isStaleAccount()) return { ok: false, aborted: true };
      await updateSessionUserMeta({
        role: data.userRole,
        emailVerified: data.emailVerified
      });
    }
    if (isStaleAccount()) return { ok: false, aborted: true };
    const mergedState = data?.state;
    let preserved = false;
    if (mergedState) {
      const r = await replaceAllFromMergedState(mergedState, { syncStartedAt });
      preserved = Boolean(r?.preservedLocalEdits);
    }
    if (isStaleAccount()) return { ok: false, aborted: true };

    const mutatedDuringSync = getLocalMutationSeq() !== startMutSeq;
    const stillDirty = preserved || mutatedDuringSync;
    if (!stillDirty) {
      const postFp = await computePayloadFingerprint(await exportSyncPayload());
      if (!isStaleAccount()) {
        await setMeta('lastSyncedFingerprint', postFp);
      }
    }
    if (typeof data?.textBytesUsed === 'number' && !isStaleAccount()) {
      await setMeta('lastTextBytesUsed', data.textBytesUsed);
    }
    if (!isStaleAccount()) {
      await markSyncDirty(stillDirty);
    }
    resetBackoff();
    onStatus?.('synced');
    return { ok: true, state: mergedState, textBytesUsed: data?.textBytesUsed, preservedLocalEdits: stillDirty };
  } catch (err) {
    if (err?.name === 'AbortError' || isStaleAccount()) {
      return { ok: false, aborted: true };
    }
    if (err?.code === 'TOKEN_REVOKED') {
      onStatus?.('revoked');
      return { ok: false, revoked: true };
    }
    recordFailure();
    onStatus?.(navigator.onLine ? 'error' : 'offline');
    return { ok: false, error: err };
  } finally {
    if (activeSyncAbort === controller) activeSyncAbort = null;
  }
}

export function syncWithServer(options = {}) {
  if (options.keepalive) {
    return runSync(options);
  }
  if (activeSyncPromise) {
    // Ne jamais coalescer un push forcé (ex. avant déconnexion) sur un pullOnly en cours !
    if (options.force && !options.pullOnly) {
      return activeSyncPromise.finally(() => {}).then(() => {
        activeSyncPromise = runSync(options).finally(() => {
          activeSyncPromise = null;
        });
        return activeSyncPromise;
      });
    }
    return activeSyncPromise;
  }
  activeSyncPromise = runSync(options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}
