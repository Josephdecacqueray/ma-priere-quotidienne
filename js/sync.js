/* =========================================================
   SYNCHRONISATION MULTI-UTILISATEURS v23 (CLOUDFLARE D1)
   - Uniquement texte & métadonnées (ZÉRO binaire PDF envoyé au serveur)
   - Détection d'empreinte (contentHash) : 0 requête si rien n'a changé
   - Respect du verrou e-mail vérifié (B07) & rejet 422 sans écrasement local (B13)
   - File hors-ligne de feedback conservée avec statut d'échec visible (B21)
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
  enqueueFeedback,
  removeFeedbackQueueItem
} from './db.js';
import { getApiBaseUrl } from './config.js';
import { isSignedIn, authFetch, getAuthState, getAuthGeneration, onAuthChange } from './auth.js';

let activeSyncPromise = null;
let activeSyncAbort = null;
let backoffUntil = 0;
let consecutiveFailures = 0;
let lastKnownSyncUid = '';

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
    return { flushed: 0, failed: 0 };
  }
  const queued = await getFeedbackQueue();
  if (!queued.length) return { flushed: 0, failed: 0 };

  let flushed = 0;
  let failed = 0;
  for (const item of queued) {
    // Ne pas rejouer indéfiniment un message marqué définitivement en échec (conservé pour l'utilisateur — B21)
    if (item.failedPermanently) {
      failed += 1;
      continue;
    }
    try {
      const reqOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload)
      };
      const resp = isSignedIn()
        ? await authFetch('/api/feedback', reqOpts)
        : await fetch(`${base}/api/feedback`, reqOpts);
      if (resp.ok) {
        await removeFeedbackQueueItem(item.id);
        flushed += 1;
      } else if (resp.status === 400 || resp.status === 403) {
        // B21 : NE JAMAIS supprimer silencieusement un message non transmis ; conserver avec statut d'échec visible
        const errData = await resp.json().catch(() => ({}));
        await enqueueFeedback({
          ...item,
          failedPermanently: true,
          failedStatus: resp.status,
          failedReason: String(errData?.error || `HTTP ${resp.status}`),
          failedAt: Date.now()
        });
        failed += 1;
      } else if (resp.status === 429) {
        break;
      }
    } catch {
      break;
    }
  }
  return { flushed, failed };
}

async function runSync({ keepalive = false, force = false, pullOnly = false, onStatus = null } = {}) {
  const base = getApiBaseUrl();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    onStatus?.('offline');
    return { ok: false, offline: true };
  }

  if (!keepalive && base) {
    flushFeedbackQueue().catch(() => {});
  }

  if (!base || !isSignedIn()) {
    onStatus?.('local');
    return { ok: false, localOnly: true };
  }

  const authSnap = getAuthState();
  // Gate B07 : ne pas spammer /api/sync tant que l'adresse e-mail n'est pas confirmée
  if (authSnap.user && authSnap.user.emailVerified === false) {
    onStatus?.('local');
    return { ok: false, emailNotVerified: true };
  }

  const startGen = getAuthGeneration();
  const startUserId = authSnap.user?.id || '';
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

    if (resp.status === 403) {
      const errBody = await resp.json().catch(() => ({}));
      if (errBody?.code === 'EMAIL_NOT_VERIFIED') {
        onStatus?.('local');
        return { ok: false, emailNotVerified: true, error: errBody.error };
      }
    }

    if (resp.status === 422) {
      const errBody = await resp.json().catch(() => ({}));
      onStatus?.('error');
      return { ok: false, validationFailed: true, rejected: errBody?.rejected || [], error: errBody?.error };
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
