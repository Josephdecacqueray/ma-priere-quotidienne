/* =========================================================
   CONFIGURATION APPLICATION v23 (ZERO SECRET DANS LE CLIENT)
   - L'URL du Worker Cloudflare et le Client ID Google OAuth sont figés en production (B04)
   - Les overrides localStorage / window.__MPQ_* sont STRICTEMENT verrouillés
     aux origines locales de développement (localhost / 127.0.0.1)
   ========================================================= */

export const APP_VERSION = '24.2.0';

// URL publique du Cloudflare Worker (aucun secret)
export const DEFAULT_API_BASE_URL = 'https://ma-priere-api.ma-priere-quotidienne.workers.dev';

// Client ID OAuth Web Google (public, scope strictement non sensible drive.appdata pour les PDF/photos)
export const DEFAULT_GOOGLE_CLIENT_ID = '1074191293598-vmenhjkdjmnpjb57nad3gdfpkh22ere9.apps.googleusercontent.com';

const API_URL_STORAGE_KEY = 'mpq_api_base_url';
const GOOGLE_CLIENT_ID_STORAGE_KEY = 'mpq_google_client_id';

let cachedServerConfig = null;
let serverConfigPromise = null;

export function isLocalDevHost() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location?.hostname || '').toLowerCase();
  return host === '127.0.0.1' || host === 'localhost';
}

function isSafeApiUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return u.origin;
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return u.origin;
    }
    return '';
  } catch {
    return '';
  }
}

export function getApiBaseUrl() {
  // Sécurité B04 : les overrides d'API sont strictement refusés hors localhost/127.0.0.1
  if (isLocalDevHost()) {
    if (typeof window !== 'undefined' && window.__MPQ_API_URL__) {
      const testUrl = isSafeApiUrl(window.__MPQ_API_URL__);
      if (testUrl) return testUrl;
    }
    try {
      const override = isSafeApiUrl(localStorage.getItem(API_URL_STORAGE_KEY));
      if (override) return override;
    } catch {
      // Stockage indisponible
    }
    return window.location.origin;
  }
  return isSafeApiUrl(DEFAULT_API_BASE_URL);
}

export function setCustomApiBaseUrl(url) {
  if (!isLocalDevHost()) return isSafeApiUrl(DEFAULT_API_BASE_URL);
  const clean = isSafeApiUrl(url);
  cachedServerConfig = null;
  serverConfigPromise = null;
  try {
    if (clean) localStorage.setItem(API_URL_STORAGE_KEY, clean);
    else localStorage.removeItem(API_URL_STORAGE_KEY);
  } catch {
    // Ignoré
  }
  return clean;
}

export function getGoogleClientId() {
  // Sécurité B04 : aucun override Google OAuth Client ID hors localhost/127.0.0.1
  if (isLocalDevHost()) {
    if (typeof window !== 'undefined' && window.__MPQ_GOOGLE_CLIENT_ID__) {
      return String(window.__MPQ_GOOGLE_CLIENT_ID__).trim();
    }
    try {
      const saved = localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // Ignoré
    }
  }
  return DEFAULT_GOOGLE_CLIENT_ID.trim();
}

export function setCustomGoogleClientId(clientId) {
  if (!isLocalDevHost()) return DEFAULT_GOOGLE_CLIENT_ID.trim();
  const clean = String(clientId || '').trim();
  try {
    if (clean) localStorage.setItem(GOOGLE_CLIENT_ID_STORAGE_KEY, clean);
    else localStorage.removeItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
  } catch {
    // Ignoré
  }
  return clean;
}

export async function fetchServerConfig({ force = false } = {}) {
  const base = getApiBaseUrl();
  if (!base) {
    return {
      configured: false,
      maxUsers: 1000,
      maxTextBytes: 2097152,
      vapidPublicKey: '',
      turnstileSiteKey: ''
    };
  }
  if (!force && cachedServerConfig) return cachedServerConfig;
  if (!force && serverConfigPromise) return serverConfigPromise;

  serverConfigPromise = fetch(`${base}/api/config`, { method: 'GET', cache: 'no-store' })
    .then(async (resp) => {
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        return {
          configured: true,
          offline: false,
          errorStatus: resp.status,
          errorMessage: String(errBody?.error || `HTTP ${resp.status}`),
          maxUsers: 1000,
          maxTextBytes: 2097152,
          vapidPublicKey: '',
          turnstileSiteKey: ''
        };
      }
      const data = await resp.json();
      cachedServerConfig = {
        configured: true,
        offline: false,
        maxUsers: Number(data.maxUsers) || 1000,
        maxTextBytes: Number(data.maxTextBytes) || 2097152,
        vapidPublicKey: String(data.vapidPublicKey || ''),
        turnstileSiteKey: String(data.turnstileSiteKey || ''),
        emailResetAvailable: Boolean(data.emailResetAvailable)
      };
      return cachedServerConfig;
    })
    .catch((err) => ({
      configured: true,
      offline: true,
      errorMessage: String(err?.message || ''),
      maxUsers: 1000,
      maxTextBytes: 2097152,
      vapidPublicKey: '',
      turnstileSiteKey: ''
    }))
    .finally(() => {
      serverConfigPromise = null;
    });

  return serverConfigPromise;
}
