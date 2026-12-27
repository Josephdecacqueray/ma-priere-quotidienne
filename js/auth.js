/* =========================================================
   AUTHENTIFICATION DURCIE & SESSIONS COOKIE HttpOnly (V23 — B03 / F-01)
   - ZERO refreshToken et ZERO accessToken stockés dans localStorage ou IndexedDB !
   - Le refresh token vit exclusivement dans le cookie HttpOnly (mpq_rt) géré par le Worker
   - Le jeton d'accès court (30 min) vit exclusivement en mémoire vive (RAM)
   - Seules les métadonnées non sensibles (user, sessionId, refreshExpiresAt) sont
     persistées localement pour l'affichage instantané hors-ligne PWA
   - RÈGLE D'OR HORS-LIGNE : ne déconnecte JAMAIS en mode avion,
     sur erreur réseau, 429 ou 5xx. Seule une déconnexion explicite
     ou une révocation serveur explicite (401 TOKEN_REVOKED) ferme la session.
   ========================================================= */

import { getMeta, setMeta, clearUserStoresLocal, getAccountEpoch, bumpAccountEpoch } from './db.js';
import { getApiBaseUrl } from './config.js';
import { L, translateApiError } from './i18n.js';

const AUTH_META_KEY = 'auth_session_v8';
const AUTH_LS_MIRROR_KEY = 'mpq_auth_session_v8';
const LAST_OWNER_KEY = 'last_owner_user_id';
const ACCESS_REFRESH_MARGIN_MS = 3 * 60 * 1000;

let currentSession = null; // Métadonnées non sensibles uniquement
let memoryAccessToken = '';
let memoryAccessExpiresAt = 0;
let activeRefreshPromise = null;
let storageListenerBound = false;
const listeners = new Set();

export function getAuthGeneration() {
  return getAccountEpoch();
}

function notifyListeners() {
  const snapshot = getAuthState();
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Ne jamais casser la chaîne de notification
    }
  }
}

export function onAuthChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function detectDeviceLabel() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const standalone = typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
  let device = L('Navigateur', 'Browser', 'Navegador');
  if (/iPhone/i.test(ua)) device = standalone ? 'iPhone (App)' : 'iPhone (Safari)';
  else if (/iPad/i.test(ua)) device = standalone ? 'iPad (App)' : 'iPad (Safari)';
  else if (/Android/i.test(ua)) device = standalone ? 'Android (App)' : 'Android';
  else if (/Mac OS X/i.test(ua)) device = 'Mac';
  else if (/Windows/i.test(ua)) device = 'Windows';
  else if (/Linux/i.test(ua)) device = 'Linux';
  return device;
}

function toSafeMetadataRecord(raw) {
  if (!raw || typeof raw !== 'object' || !raw.user?.id) return null;
  return {
    user: {
      id: String(raw.user.id),
      email: String(raw.user.email || ''),
      role: String(raw.user.role || 'user'),
      emailVerified: raw.user.emailVerified !== false
    },
    sessionId: String(raw.sessionId || ''),
    refreshExpiresAt: Number(raw.refreshExpiresAt) || 0,
    deviceLabel: String(raw.deviceLabel || detectDeviceLabel()),
    cookieBacked: true
  };
}

async function persistSession(metaRecord, { accessToken = '', accessExpiresAt = 0 } = {}) {
  const prevUid = currentSession?.user?.id || '';
  const nextUid = metaRecord?.user?.id || '';
  if (prevUid !== nextUid || Boolean(currentSession) !== Boolean(metaRecord)) {
    bumpAccountEpoch();
  }
  currentSession = metaRecord ? toSafeMetadataRecord(metaRecord) : null;
  if (currentSession) {
    if (accessToken) {
      memoryAccessToken = String(accessToken);
      memoryAccessExpiresAt = Number(accessExpiresAt) || (Date.now() + 25 * 60 * 1000);
    }
  } else {
    memoryAccessToken = '';
    memoryAccessExpiresAt = 0;
  }

  // Persiste STRICTEMENT les métadonnées sans aucun jeton secret (B03 / F-01)
  try {
    await setMeta(AUTH_META_KEY, currentSession);
  } catch {
    // IndexedDB peut être momentanément occupé
  }
  try {
    if (currentSession) {
      localStorage.setItem(AUTH_LS_MIRROR_KEY, JSON.stringify(currentSession));
    } else {
      localStorage.removeItem(AUTH_LS_MIRROR_KEY);
    }
  } catch {
    // Stockage local indisponible
  }
  notifyListeners();
}

export async function initAuth() {
  let rawStored = null;
  let legacyRefreshToken = '';
  try {
    rawStored = await getMeta(AUTH_META_KEY);
  } catch {
    rawStored = null;
  }

  if (!rawStored) {
    try {
      rawStored = JSON.parse(localStorage.getItem(AUTH_LS_MIRROR_KEY) || 'null');
    } catch {
      rawStored = null;
    }
  }

  // Migration douce V22 -> V23 : si un ancien refreshToken existait en localStorage/IDB,
  // on le purge immédiatement du stockage persistant après l'avoir échangé contre le cookie HttpOnly !
  if (rawStored && typeof rawStored === 'object' && (rawStored.refreshToken || rawStored.accessToken)) {
    legacyRefreshToken = String(rawStored.refreshToken || '');
    const cleaned = toSafeMetadataRecord(rawStored);
    currentSession = cleaned;
    try { await setMeta(AUTH_META_KEY, cleaned); } catch { /* ignoré */ }
    try {
      if (cleaned) localStorage.setItem(AUTH_LS_MIRROR_KEY, JSON.stringify(cleaned));
      else localStorage.removeItem(AUTH_LS_MIRROR_KEY);
    } catch { /* ignoré */ }
  } else {
    currentSession = toSafeMetadataRecord(rawStored);
  }

  bumpAccountEpoch();
  if (!storageListenerBound && typeof window !== 'undefined') {
    storageListenerBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== AUTH_LS_MIRROR_KEY) return;
      let next = null;
      try {
        next = ev.newValue ? toSafeMetadataRecord(JSON.parse(ev.newValue)) : null;
      } catch {
        next = null;
      }
      const prevUid = currentSession?.user?.id || '';
      const nextUid = next?.user?.id || '';
      if (prevUid !== nextUid || Boolean(currentSession) !== Boolean(next)) {
        bumpAccountEpoch();
        currentSession = next;
        if (!next) {
          memoryAccessToken = '';
          memoryAccessExpiresAt = 0;
        }
        notifyListeners();
      }
    });
  }
  notifyListeners();

  // Si en ligne, obtient/renouvelle un jeton d'accès en mémoire via le cookie HttpOnly (ou migre l'ancien jeton une fois)
  if (currentSession && navigator.onLine && getApiBaseUrl()) {
    if (!memoryAccessToken || memoryAccessExpiresAt - Date.now() < ACCESS_REFRESH_MARGIN_MS) {
      refreshAccessToken({ legacyMigrationToken: legacyRefreshToken }).catch(() => {});
    }
  }
  return getAuthState();
}

export function getAuthState() {
  return {
    signedIn: Boolean(currentSession?.user?.id),
    user: currentSession?.user ? { ...currentSession.user } : null,
    sessionId: currentSession?.sessionId || '',
    refreshExpiresAt: currentSession?.refreshExpiresAt || 0,
    apiConfigured: Boolean(getApiBaseUrl())
  };
}

export function isSignedIn() {
  return Boolean(currentSession?.user?.id);
}

export async function updateSessionUserMeta(patch = {}) {
  if (!currentSession?.user) return;
  let changed = false;
  const nextUser = { ...currentSession.user };
  if (typeof patch.role === 'string' && patch.role && patch.role !== nextUser.role) {
    nextUser.role = patch.role;
    changed = true;
  }
  if (typeof patch.emailVerified === 'boolean' && patch.emailVerified !== nextUser.emailVerified) {
    nextUser.emailVerified = patch.emailVerified;
    changed = true;
  }
  if (changed) {
    await persistSession({ ...currentSession, user: nextUser });
  }
}

function extractSessionFromAuthPayload(data, fallbackUser = null) {
  const user = data.user || fallbackUser;
  const now = Date.now();
  return {
    meta: toSafeMetadataRecord({
      user,
      sessionId: data.sessionId || currentSession?.sessionId || '',
      refreshExpiresAt: Number(data.refreshExpiresAt) || now + 30 * 86400000,
      deviceLabel: detectDeviceLabel()
    }),
    accessToken: String(data.accessToken || ''),
    accessExpiresAt: now + (Number(data.expiresIn) || 1800) * 1000
  };
}

async function parseErrorResponse(resp) {
  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    payload = null;
  }
  const rawErr = payload?.error ? translateApiError(payload.error) : '';
  const err = new Error(
    rawErr || L(`Erreur serveur (HTTP ${resp.status})`, `Server error (HTTP ${resp.status})`, `Error del servidor (HTTP ${resp.status})`)
  );
  err.status = resp.status;
  err.code = payload?.code || '';
  err.retryAfterSec = payload?.retryAfterSec || Number(resp.headers.get('Retry-After')) || 0;
  return err;
}

export async function refreshAccessToken({ legacyMigrationToken = '' } = {}) {
  if (!currentSession?.user?.id) return { ok: false, reason: 'NO_SESSION' };
  const base = getApiBaseUrl();
  if (!base) return { ok: false, reason: 'NO_API' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true };
  }

  if (activeRefreshPromise) return activeRefreshPromise;

  const runRefreshCore = async () => {
    const startUserId = currentSession?.user?.id || '';
    try {
      const latest = toSafeMetadataRecord(await getMeta(AUTH_META_KEY));
      if (!latest) {
        if (currentSession) {
          bumpAccountEpoch();
          currentSession = null;
          memoryAccessToken = '';
          memoryAccessExpiresAt = 0;
          notifyListeners();
        }
        return { ok: false, reason: 'NO_SESSION' };
      }
      if (startUserId && latest.user.id !== startUserId) {
        bumpAccountEpoch();
        currentSession = latest;
        memoryAccessToken = '';
        memoryAccessExpiresAt = 0;
        notifyListeners();
        return { ok: false, accountChanged: true };
      }
      if (memoryAccessToken && memoryAccessExpiresAt - Date.now() >= ACCESS_REFRESH_MARGIN_MS) {
        return { ok: true };
      }
    } catch {
      // Ignoré
    }

    try {
      const reqBody = { deviceLabel: detectDeviceLabel() };
      if (legacyMigrationToken) reqBody.refreshToken = legacyMigrationToken;

      const resp = await fetch(`${base}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody)
      });

      if (!currentSession || currentSession.user?.id !== startUserId) {
        return { ok: false, stale: true };
      }

      if (resp.ok) {
        const data = await resp.json();
        if (!currentSession || currentSession.user?.id !== startUserId) {
          return { ok: false, stale: true };
        }
        const extracted = extractSessionFromAuthPayload(data, currentSession.user);
        if (extracted.meta && extracted.accessToken) {
          await persistSession(extracted.meta, {
            accessToken: extracted.accessToken,
            accessExpiresAt: extracted.accessExpiresAt
          });
          return { ok: true };
        }
        return { ok: false };
      }

      if (resp.status === 401) {
        let data = null;
        try { data = await resp.json(); } catch { data = null; }
        if (!currentSession || currentSession.user?.id !== startUserId) {
          return { ok: false, stale: true };
        }
        if (data?.code === 'TOKEN_REVOKED') {
          await persistSession(null);
          return {
            ok: false,
            revoked: true,
            error: translateApiError(data?.error) || L('Session expirée ou révoquée.', 'Session expired or revoked.', 'Sesión caducada o revocada.')
          };
        }
      }

      return { ok: false, transient: true, status: resp.status };
    } catch {
      return { ok: false, offline: true };
    }
  };

  activeRefreshPromise = (
    typeof navigator !== 'undefined' && navigator.locks?.request
      ? navigator.locks.request('mpq_auth_refresh_v23', runRefreshCore)
      : runRefreshCore()
  ).finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
}

export async function authFetch(path, options = {}) {
  const base = getApiBaseUrl();
  if (!base) {
    const err = new Error(L('Serveur Cloudflare non configuré.', 'Cloudflare server is not configured.', 'Servidor Cloudflare no configurado.'));
    err.code = 'API_NOT_CONFIGURED';
    throw err;
  }
  if (!currentSession?.user?.id) {
    const err = new Error(L('Connectez-vous pour accéder à la synchronisation.', 'Sign in to access cloud sync.', 'Inicia sesión para acceder a la sincronización.'));
    err.code = 'AUTH_REQUIRED';
    throw err;
  }

  if (!memoryAccessToken || memoryAccessExpiresAt - Date.now() < ACCESS_REFRESH_MARGIN_MS) {
    if (navigator.onLine) {
      const ref = await refreshAccessToken();
      if (ref.revoked) {
        const err = new Error(translateApiError(ref.error) || L('Session révoquée.', 'Session revoked.', 'Sesión revocada.'));
        err.code = 'TOKEN_REVOKED';
        err.status = 401;
        throw err;
      }
    }
  }

  const doRequest = (token) => {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${base}${path}`, { credentials: 'include', ...options, headers });
  };

  let resp = await doRequest(memoryAccessToken);

  if (resp.status === 401 && currentSession?.user?.id && navigator.onLine) {
    const ref = await refreshAccessToken();
    if (ref.ok && memoryAccessToken) {
      resp = await doRequest(memoryAccessToken);
    } else if (ref.revoked) {
      const err = new Error(translateApiError(ref.error) || L('Session révoquée.', 'Session revoked.', 'Sesión revocada.'));
      err.code = 'TOKEN_REVOKED';
      err.status = 401;
      throw err;
    }
  }

  return resp;
}

async function isolateIfDifferentAccount(nextUserId) {
  if (!nextUserId) return;
  const prevOwner = await getMeta(LAST_OWNER_KEY);
  if (prevOwner && prevOwner !== nextUserId) {
    try {
      const driveMod = await import('./drive-sync.js');
      driveMod.disconnectGoogleDrive({ persistSetting: false });
    } catch {
      // Ignoré si le module Drive n'est pas chargé
    }
    await clearUserStoresLocal();
  }
  await setMeta(LAST_OWNER_KEY, nextUserId);
}

export async function registerAccount({ email, password, turnstileToken = '', ownerCode = '', marketingOptIn = false }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      deviceLabel: detectDeviceLabel(),
      turnstileToken,
      marketingOptIn: Boolean(marketingOptIn),
      ...(ownerCode ? { ownerCode } : {})
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);

  const data = await resp.json();
  if (data && data.ok === false) {
    const err = new Error(
      translateApiError(data.error) ||
      L('Vérifiez votre boîte e-mail ou connectez-vous si vous possédez déjà un compte.', 'Check your inbox or sign in if you already have an account.', 'Comprueba tu correo o inicia sesión si ya tienes una cuenta.')
    );
    err.code = data.code || 'CHECK_EMAIL_OR_LOGIN';
    throw err;
  }

  const extracted = extractSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(extracted.meta?.user?.id);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return {
    user: extracted.meta.user,
    recoveryKey: data.recoveryKey,
    emailVerified: data.user?.emailVerified !== false,
    verificationSent: Boolean(data.verificationSent),
    devVerifyCode: data.devVerifyCode || ''
  };
}

export async function verifyEmailCode({ code }) {
  const resp = await authFetch('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: String(code || '').trim() })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  const data = await resp.json();
  if (currentSession?.user) {
    const nextRole = data?.role || data?.user?.role || currentSession.user.role;
    await persistSession({
      ...currentSession,
      user: { ...currentSession.user, emailVerified: true, role: nextRole }
    });
  }
  return data;
}

export async function resendVerificationCode() {
  const resp = await authFetch('/api/auth/resend-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  return resp.json();
}

export async function loginWithGoogleIdToken({ idToken, nonce = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur non configuré.', 'Server is not configured.', 'Servidor no configurado.'));
  const resp = await fetch(`${base}/api/auth/google`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken: String(idToken || '').trim(),
      ...(nonce ? { nonce: String(nonce) } : {}),
      deviceLabel: detectDeviceLabel()
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  const data = await resp.json();
  const extracted = extractSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(extracted.meta?.user?.id);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return { user: extracted.meta.user, isNew: Boolean(data.isNew), recoveryKey: data.recoveryKey || '' };
}

export async function loginAccount({ email, password, turnstileToken = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      deviceLabel: detectDeviceLabel(),
      turnstileToken
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);

  const data = await resp.json();
  const extracted = extractSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(extracted.meta?.user?.id);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return { user: extracted.meta.user };
}

export async function recoverAccount({ email, recoveryKey, newPassword, turnstileToken = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/recover`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      recoveryKey,
      newPassword,
      deviceLabel: detectDeviceLabel(),
      turnstileToken
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);

  const data = await resp.json();
  const extracted = extractSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(extracted.meta?.user?.id);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return { user: extracted.meta.user, recoveryKey: data.recoveryKey };
}

export async function changePassword({ currentPassword, newPassword }) {
  const resp = await authFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      currentPassword,
      newPassword,
      deviceLabel: detectDeviceLabel()
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);

  const data = await resp.json();
  const extracted = extractSessionFromAuthPayload(data, currentSession?.user);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return { ok: true, recoveryKey: data.recoveryKey || '' };
}

export async function deleteAccount({ password = '', recoveryKey = '' } = {}) {
  const payload = recoveryKey ? { recoveryKey } : { password };
  const resp = await authFetch('/api/auth/account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  await clearUserStoresLocal();
  await setMeta(LAST_OWNER_KEY, '');
  await persistSession(null);
  return { ok: true };
}

export async function requestEmailResetCode({ email, turnstileToken = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare indisponible.', 'Cloudflare server unavailable.', 'Servidor Cloudflare no disponible.'));
  const resp = await fetch(`${base}/api/auth/forgot-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, turnstileToken })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  return resp.json();
}

export async function confirmEmailResetCode({ email, code, newPassword }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare indisponible.', 'Cloudflare server unavailable.', 'Servidor Cloudflare no disponible.'));
  const resp = await fetch(`${base}/api/auth/reset-email`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, newPassword, deviceLabel: detectDeviceLabel() })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  const data = await resp.json();
  const extracted = extractSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(extracted.meta?.user?.id);
  await persistSession(extracted.meta, {
    accessToken: extracted.accessToken,
    accessExpiresAt: extracted.accessExpiresAt
  });
  return { user: extracted.meta.user, recoveryKey: data.recoveryKey };
}

export async function listSessions() {
  const resp = await authFetch('/api/auth/sessions', { method: 'GET' });
  if (!resp.ok) throw await parseErrorResponse(resp);
  return resp.json();
}

export async function revokeSession(sessionId) {
  const resp = await authFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE'
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  if (sessionId === currentSession?.sessionId) {
    await persistSession(null);
  }
  return { ok: true };
}

export async function logoutAccount({ clearLocal = false, pushEndpoint = '' } = {}) {
  const base = getApiBaseUrl();
  const token = memoryAccessToken;

  await persistSession(null);

  if (clearLocal) {
    try {
      await clearUserStoresLocal();
      await setMeta(LAST_OWNER_KEY, '');
    } catch {
      // Ignoré
    }
  }

  if (base && navigator.onLine) {
    try {
      await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          ...(pushEndpoint ? { pushEndpoint } : {})
        })
      });
    } catch {
      // Ignoré si hors-ligne
    }
  }
}
