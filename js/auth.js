/* =========================================================
   AUTHENTIFICATION & SESSION PERSISTANTE (180 JOURS, iOS PWA)
   - Session persistée en IndexedDB + miroir localStorage
   - Rotation silencieuse du refresh token avec verrou anti-concurrence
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
const ACCESS_REFRESH_MARGIN_MS = 3 * 60 * 1000; // Rafraîchit 3 min avant expiration

let currentSession = null;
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

async function persistSession(session) {
  const prevUid = currentSession?.user?.id || '';
  const nextUid = session?.user?.id || '';
  if (prevUid !== nextUid || Boolean(currentSession) !== Boolean(session)) {
    bumpAccountEpoch();
  }
  currentSession = session || null;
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

function normalizeStoredSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.user?.id || !raw.refreshToken) return null;
  return {
    user: {
      id: String(raw.user.id),
      email: String(raw.user.email || ''),
      role: String(raw.user.role || 'user'),
      emailVerified: raw.user.emailVerified !== false
    },
    sessionId: String(raw.sessionId || ''),
    accessToken: String(raw.accessToken || ''),
    accessExpiresAt: Number(raw.accessExpiresAt) || 0,
    refreshToken: String(raw.refreshToken),
    refreshExpiresAt: Number(raw.refreshExpiresAt) || 0,
    deviceLabel: String(raw.deviceLabel || detectDeviceLabel())
  };
}

export async function initAuth() {
  let stored = null;
  try {
    stored = normalizeStoredSession(await getMeta(AUTH_META_KEY));
  } catch {
    stored = null;
  }

  if (!stored) {
    try {
      const mirror = JSON.parse(localStorage.getItem(AUTH_LS_MIRROR_KEY) || 'null');
      stored = normalizeStoredSession(mirror);
      if (stored) {
        // Ré-hydrate IndexedDB silencieusement
        await setMeta(AUTH_META_KEY, stored).catch(() => {});
      }
    } catch {
      stored = null;
    }
  }

  currentSession = stored;
  bumpAccountEpoch();
  if (!storageListenerBound && typeof window !== 'undefined') {
    storageListenerBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== AUTH_LS_MIRROR_KEY) return;
      let next = null;
      try {
        next = ev.newValue ? normalizeStoredSession(JSON.parse(ev.newValue)) : null;
      } catch {
        next = null;
      }
      const prevUid = currentSession?.user?.id || '';
      const nextUid = next?.user?.id || '';
      if (prevUid !== nextUid || Boolean(currentSession) !== Boolean(next)) {
        bumpAccountEpoch();
        currentSession = next;
        notifyListeners();
      } else if (next && currentSession && next.accessToken !== currentSession.accessToken) {
        currentSession = next;
      }
    });
  }
  notifyListeners();

  // Si en ligne et jeton d'accès expiré, rafraîchissement discret en arrière-plan
  if (currentSession && navigator.onLine && getApiBaseUrl()) {
    if (!currentSession.accessToken || currentSession.accessExpiresAt - Date.now() < ACCESS_REFRESH_MARGIN_MS) {
      refreshAccessToken().catch(() => {});
    }
  }
  return getAuthState();
}

export function getAuthState() {
  return {
    signedIn: Boolean(currentSession?.user?.id && currentSession?.refreshToken),
    user: currentSession?.user ? { ...currentSession.user } : null,
    sessionId: currentSession?.sessionId || '',
    refreshExpiresAt: currentSession?.refreshExpiresAt || 0,
    apiConfigured: Boolean(getApiBaseUrl())
  };
}

export function isSignedIn() {
  return Boolean(currentSession?.user?.id && currentSession?.refreshToken);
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

function buildSessionFromAuthPayload(data, fallbackUser = null) {
  const user = data.user || fallbackUser;
  const now = Date.now();
  return normalizeStoredSession({
    user,
    sessionId: data.sessionId || currentSession?.sessionId || '',
    accessToken: data.accessToken,
    accessExpiresAt: now + (Number(data.expiresIn) || 1800) * 1000,
    refreshToken: data.refreshToken,
    refreshExpiresAt: Number(data.refreshExpiresAt) || now + 180 * 86400000,
    deviceLabel: detectDeviceLabel()
  });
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

export async function refreshAccessToken() {
  if (!currentSession?.refreshToken) return { ok: false, reason: 'NO_SESSION' };
  const base = getApiBaseUrl();
  if (!base) return { ok: false, reason: 'NO_API' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    // Règle d'or hors-ligne : on conserve la session intacte
    return { ok: false, offline: true };
  }

  if (activeRefreshPromise) return activeRefreshPromise;

  const runRefreshCore = async () => {
    const startUserId = currentSession?.user?.id || '';
    // Re-lire la session au cas où un autre onglet s'est déconnecté, a changé de compte ou vient de la rafraîchir via Web Locks
    try {
      const latest = normalizeStoredSession(await getMeta(AUTH_META_KEY));
      if (!latest) {
        if (currentSession) {
          bumpAccountEpoch();
          currentSession = null;
          notifyListeners();
        }
        return { ok: false, reason: 'NO_SESSION' };
      }
      if (startUserId && latest.user.id !== startUserId) {
        bumpAccountEpoch();
        currentSession = latest;
        notifyListeners();
        return { ok: false, accountChanged: true };
      }
      if (latest.accessToken && latest.accessExpiresAt - Date.now() >= ACCESS_REFRESH_MARGIN_MS) {
        currentSession = latest;
        notifyListeners();
        return { ok: true };
      }
      if (latest.refreshToken) {
        currentSession = latest;
      }
    } catch {
      // Ignoré
    }

    const usedRefreshToken = currentSession?.refreshToken || '';
    if (!usedRefreshToken) return { ok: false, reason: 'NO_SESSION' };

    try {
      const resp = await fetch(`${base}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refreshToken: usedRefreshToken,
          deviceLabel: detectDeviceLabel()
        })
      });

      // Garde contre une déconnexion ou un changement de compte concurrent pendant le vol réseau
      if (!currentSession || currentSession.refreshToken !== usedRefreshToken) {
        return { ok: false, stale: true };
      }

      if (resp.ok) {
        const data = await resp.json();
        if (!currentSession || currentSession.refreshToken !== usedRefreshToken) {
          return { ok: false, stale: true };
        }
        const next = buildSessionFromAuthPayload(data, currentSession.user);
        if (next) {
          await persistSession(next);
          return { ok: true };
        }
        return { ok: false };
      }

      if (resp.status === 401) {
        let data = null;
        try { data = await resp.json(); } catch { data = null; }
        if (!currentSession || currentSession.refreshToken !== usedRefreshToken) {
          return { ok: false, stale: true };
        }
        // Déconnexion UNIQUEMENT sur révocation explicite du serveur
        if (data?.code === 'TOKEN_REVOKED') {
          await persistSession(null);
          return {
            ok: false,
            revoked: true,
            error: translateApiError(data?.error) || L('Session expirée ou révoquée.', 'Session expired or revoked.', 'Sesión caducada o revocada.')
          };
        }
      }

      // 409 (fenêtre de grâce multi-onglets), 429, 5xx ou autre : on ne déconnecte JAMAIS l'utilisateur
      return { ok: false, transient: true, status: resp.status };
    } catch {
      // Coupure réseau / avion : on conserve la session
      return { ok: false, offline: true };
    }
  };

  activeRefreshPromise = (
    typeof navigator !== 'undefined' && navigator.locks?.request
      ? navigator.locks.request('mpq_auth_refresh_v11', runRefreshCore)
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
  if (!currentSession?.refreshToken) {
    const err = new Error(L('Connectez-vous pour accéder à la synchronisation.', 'Sign in to access cloud sync.', 'Inicia sesión para acceder a la sincronización.'));
    err.code = 'AUTH_REQUIRED';
    throw err;
  }

  // Si le jeton d'accès arrive à expiration, on le renouvelle avant l'appel
  if (!currentSession.accessToken || currentSession.accessExpiresAt - Date.now() < ACCESS_REFRESH_MARGIN_MS) {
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
    return fetch(`${base}${path}`, { ...options, headers });
  };

  let resp = await doRequest(currentSession?.accessToken);

  if (resp.status === 401 && currentSession?.refreshToken && navigator.onLine) {
    const ref = await refreshAccessToken();
    if (ref.ok && currentSession?.accessToken) {
      resp = await doRequest(currentSession.accessToken);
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
    // Ne JAMAIS avaler une erreur d'effacement lors d'un changement de compte : évite toute fuite de données A -> B
    await clearUserStoresLocal();
  }
  await setMeta(LAST_OWNER_KEY, nextUserId);
}

export async function registerAccount({ email, password, turnstileToken = '', ownerCode = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      deviceLabel: detectDeviceLabel(),
      turnstileToken,
      ...(ownerCode ? { ownerCode } : {})
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);

  const data = await resp.json();
  const next = buildSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(next?.user?.id);
  await persistSession(next);
  return {
    user: next.user,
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

export async function loginWithGoogleIdToken({ idToken }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur non configuré.', 'Server is not configured.', 'Servidor no configurado.'));
  const resp = await fetch(`${base}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken: String(idToken || '').trim(),
      deviceLabel: detectDeviceLabel()
    })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  const data = await resp.json();
  const next = buildSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(next?.user?.id);
  await persistSession(next);
  return { user: next.user, isNew: Boolean(data.isNew), recoveryKey: data.recoveryKey || '' };
}

export async function loginAccount({ email, password, turnstileToken = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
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
  const next = buildSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(next?.user?.id);
  await persistSession(next);
  return { user: next.user };
}

export async function recoverAccount({ email, recoveryKey, newPassword, turnstileToken = '' }) {
  const base = getApiBaseUrl();
  if (!base) throw new Error(L('Serveur Cloudflare non encore configuré.', 'Cloudflare server is not configured yet.', 'El servidor Cloudflare aún no está configurado.'));

  const resp = await fetch(`${base}/api/auth/recover`, {
    method: 'POST',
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
  const next = buildSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(next?.user?.id);
  await persistSession(next);
  return { user: next.user, recoveryKey: data.recoveryKey };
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
  const next = buildSessionFromAuthPayload(data, currentSession?.user);
  await persistSession(next);
  return { ok: true };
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, newPassword, deviceLabel: detectDeviceLabel() })
  });
  if (!resp.ok) throw await parseErrorResponse(resp);
  const data = await resp.json();
  const next = buildSessionFromAuthPayload(data);
  await isolateIfDifferentAccount(next?.user?.id);
  await persistSession(next);
  return { user: next.user, recoveryKey: data.recoveryKey };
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
  const token = currentSession?.accessToken;
  const refreshToken = currentSession?.refreshToken;

  // On efface immédiatement la session locale, et on révoque côté serveur + abonnement Push si en ligne
  await persistSession(null);

  if (clearLocal) {
    try {
      await clearUserStoresLocal();
      await setMeta(LAST_OWNER_KEY, '');
    } catch {
      // Ignoré
    }
  }

  if (base && navigator.onLine && (token || refreshToken)) {
    try {
      await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          refreshToken,
          ...(pushEndpoint ? { pushEndpoint } : {})
        })
      });
    } catch {
      // Ignoré si hors-ligne
    }
  }
}
