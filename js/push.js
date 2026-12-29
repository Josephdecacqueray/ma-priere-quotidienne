import { getApiBaseUrl, fetchServerConfig } from './config.js';
import { isSignedIn, authFetch } from './auth.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function getActiveServiceWorkerRegistration(timeoutMs = 2000) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let existing = await navigator.serviceWorker.getRegistration('./');
    if (!existing) {
      existing = await navigator.serviceWorker.getRegistration();
    }
    if (!existing) {
      existing = await navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => null);
    }
    if (!existing) return null;
    if (existing.active) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready.catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(existing.active ? existing : null), timeoutMs))
    ]);
  } catch {
    return null;
  }
}

export async function getPushSubscription() {
  if (!isPushSupported()) return null;
  const reg = await getActiveServiceWorkerRegistration(1500);
  if (!reg?.pushManager) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToPush({ skipPermissionRequest = false } = {}) {
  if (!isPushSupported()) {
    throw new Error('PUSH_UNSUPPORTED');
  }
  if (!getApiBaseUrl()) {
    throw new Error('API_NOT_CONFIGURED');
  }
  if (!isSignedIn()) {
    throw new Error('AUTH_REQUIRED');
  }

  let perm = Notification.permission;
  if (!skipPermissionRequest && perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    throw new Error('PERMISSION_DENIED');
  }

  const cfg = await fetchServerConfig({ force: true });
  if (cfg.offline) {
    const e = new Error(cfg.errorMessage || 'NETWORK_ERROR');
    e.code = 'NETWORK_ERROR';
    throw e;
  }
  if (cfg.errorStatus) {
    const e = new Error(cfg.errorMessage || `HTTP ${cfg.errorStatus}`);
    e.code = 'CONFIG_FETCH_FAILED';
    e.status = cfg.errorStatus;
    throw e;
  }
  const publicKey = cfg.vapidPublicKey;
  if (!publicKey) throw new Error('VAPID_MISSING');

  const reg = await getActiveServiceWorkerRegistration(5000);
  if (!reg?.pushManager) throw new Error('SW_NOT_READY');
  let sub = await reg.pushManager.getSubscription();
  let newlySubscribed = false;
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
    newlySubscribed = true;
  }

  let timezone = 'Europe/Paris';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || timezone;
  } catch {
    // Ignoré
  }

  let saveResp;
  try {
    saveResp = await authFetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        timezone,
        tzOffsetMinutes: new Date().getTimezoneOffset()
      })
    });
  } catch (err) {
    if (newlySubscribed) {
      await sub.unsubscribe().catch(() => {});
    }
    throw err;
  }
  if (!saveResp.ok) {
    if (newlySubscribed) {
      await sub.unsubscribe().catch(() => {});
    }
    const errPayload = await saveResp.json().catch(() => ({}));
    const e = new Error(errPayload?.error || errPayload?.code || 'SUBSCRIBE_SAVE_FAILED');
    e.code = errPayload?.code || 'SUBSCRIBE_SAVE_FAILED';
    e.status = saveResp.status;
    throw e;
  }

  return sub;
}

export async function unsubscribeFromPush() {
  const sub = await getPushSubscription();
  if (!sub) return false;
  if (isSignedIn() && getApiBaseUrl() && navigator.onLine) {
    try {
      await authFetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint })
      });
    } catch {
      // Ignoré si hors-ligne
    }
  }
  await sub.unsubscribe();
  return true;
}

export async function sendTestPush() {
  if (!isSignedIn()) throw new Error('AUTH_REQUIRED');
  const resp = await authFetch('/api/push/test', {
    method: 'POST'
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}
