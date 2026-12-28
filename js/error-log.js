/* =========================================================
   JOURNAL D’ERREURS DIAGNOSTIC LOCAL + ALERTES ANONYMES (V23.2)
   - Remplace les console.error/warn bruyants et les catch {} silencieux
   - Conserve un tampon circulaire (60 entrées) en mémoire + sessionStorage
   - Capture automatiquement les vrais plantages (window.onerror, unhandledrejection)
   - Envoie un signalement strictement ANONYME (max 5/session, zéro PII, zéro prière)
     vers /api/telemetry/client-error pour l’indicateur d’alertes dans /admin/
   ========================================================= */

import { APP_VERSION, getApiBaseUrl } from './config.js';

const DIAG_STORAGE_KEY = 'mpq_diag_log_v1';
const MAX_DIAG_ENTRIES = 60;
const MAX_REPORTS_PER_SESSION = 5;

const memoryBuffer = [];
const sentReportKeys = new Set();
let hydrated = false;
let globalErrorHandlersBound = false;

function hydrateBuffer() {
  if (hydrated) return;
  hydrated = true;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const raw = sessionStorage.getItem(DIAG_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed.slice(-MAX_DIAG_ENTRIES)) {
        if (item && typeof item === 'object') memoryBuffer.push(item);
      }
    }
  } catch {
    // Stockage de session indisponible
  }
}

function persistBuffer() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DIAG_STORAGE_KEY, JSON.stringify(memoryBuffer.slice(-MAX_DIAG_ENTRIES)));
    }
  } catch {
    // Quota ou navigation privée
  }
}

/**
 * Nettoie un texte technique avant stockage ou envoi anonyme :
 * masque e-mails, query strings, fragments #share=..., JWT et jetons longs.
 */
export function scrubDiagnosticText(raw, maxLen = 220) {
  let s = String(raw || '');
  // Supprime caractères de contrôle
  s = s.replace(/[\u0000-\u001F\u007F]+/g, ' ');
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g, '[email]');
  s = s.replace(/#share=[^\s"'<>)]+/gi, '#share=[redacted]');
  s = s.replace(/\?[^\s"'<>)]+/g, '?[redacted]');
  s = s.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[redacted]');
  s = s.replace(/\b[A-Za-z0-9_-]{36,}\b/g, '[redacted]');
  return s.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function formatErrorMessage(err) {
  if (!err) return 'unknown_error';
  if (typeof err === 'string') return scrubDiagnosticText(err, 240);
  const name = err.name ? `${err.name}: ` : '';
  const msg = err.message ? String(err.message) : String(err);
  return scrubDiagnosticText(`${name}${msg}`, 240);
}

function getActiveViewName() {
  try {
    if (typeof document === 'undefined') return '';
    const views = document.querySelectorAll('.app-view:not(.hidden)');
    const first = views[0];
    return first?.id ? first.id.replace(/^view-/, '').slice(0, 48) : '';
  } catch {
    return '';
  }
}

function shouldIgnoreNoise(message) {
  if (!message) return true;
  if (/^Script error\.?$/i.test(message)) return true;
  if (/ResizeObserver loop/i.test(message)) return true;
  return false;
}

function dispatchAnonymousErrorReport(entry) {
  try {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (sentReportKeys.size >= MAX_REPORTS_PER_SESSION) return;
    const base = getApiBaseUrl();
    if (!base) return;
    const cleanScope = scrubDiagnosticText(entry.scope, 64);
    const cleanMsg = scrubDiagnosticText(entry.message, 220);
    if (!cleanScope || !cleanMsg || shouldIgnoreNoise(cleanMsg)) return;
    const viewName = scrubDiagnosticText(entry.meta?.view || getActiveViewName(), 48);
    const dedupKey = `${cleanScope}|${cleanMsg.slice(0, 120)}|${viewName}`;
    if (sentReportKeys.has(dedupKey)) return;
    sentReportKeys.add(dedupKey);

    fetch(`${base}/api/telemetry/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        version: APP_VERSION,
        scope: cleanScope,
        message: cleanMsg,
        view: viewName
      })
    }).catch(() => {
      // Silencieux : ne jamais boucler ni polluer la console si offline / 404
    });
  } catch {
    // Silencieux : aucune erreur de télémétrie ne doit perturber la prière
  }
}

/**
 * Enregistre une erreur technique dans le tampon de diagnostic local.
 * Ne pollue pas la console utilisateur et n’inclut aucune donnée sensible.
 */
export function recordError(scope, err, meta = null) {
  hydrateBuffer();
  const cleanScope = String(scope || 'app').slice(0, 64);
  const entry = {
    ts: Date.now(),
    scope: cleanScope,
    message: formatErrorMessage(err)
  };
  let isFatal = cleanScope === 'window.onerror' || cleanScope === 'unhandledrejection';
  if (meta && typeof meta === 'object') {
    const safeMeta = {};
    for (const [k, v] of Object.entries(meta)) {
      if (['status', 'code', 'view', 'step', 'module', 'retryable', 'fatal'].includes(k)) {
        safeMeta[k] = typeof v === 'number' || typeof v === 'boolean' ? v : scrubDiagnosticText(v ?? '', 80);
      }
    }
    if (safeMeta.fatal === true) isFatal = true;
    if (Object.keys(safeMeta).length > 0) entry.meta = safeMeta;
  }
  memoryBuffer.push(entry);
  if (memoryBuffer.length > MAX_DIAG_ENTRIES) {
    memoryBuffer.splice(0, memoryBuffer.length - MAX_DIAG_ENTRIES);
  }
  persistBuffer();
  if (isFatal) {
    dispatchAnonymousErrorReport(entry);
  }
  return entry;
}

export function getDiagnosticErrors() {
  hydrateBuffer();
  return memoryBuffer.slice();
}

export function clearDiagnosticErrors() {
  hydrated = true;
  memoryBuffer.length = 0;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(DIAG_STORAGE_KEY);
    }
  } catch {
    // Ignoré
  }
}

if (typeof window !== 'undefined') {
  try {
    window.__MPQ_DIAG__ = {
      getErrors: getDiagnosticErrors,
      clear: clearDiagnosticErrors
    };
    if (!globalErrorHandlersBound) {
      globalErrorHandlersBound = true;
      window.addEventListener('error', (ev) => {
        const msg = ev?.error?.message || ev?.message || '';
        if (shouldIgnoreNoise(String(msg || '').trim())) return;
        recordError('window.onerror', ev?.error || msg, { view: getActiveViewName() });
      });
      window.addEventListener('unhandledrejection', (ev) => {
        const reason = ev?.reason;
        const msg = reason?.message || String(reason || '');
        if (shouldIgnoreNoise(String(msg || '').trim())) return;
        recordError('unhandledrejection', reason || msg, { view: getActiveViewName() });
      });
    }
  } catch {
    // Ignoré
  }
}
