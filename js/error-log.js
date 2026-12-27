/* =========================================================
   JOURNAL D’ERREURS DIAGNOSTIC LOCAL (F-08 / F-23)
   - Remplace les console.error/warn bruyants et les catch {} silencieux
   - Conserve un tampon circulaire (60 entrées) en mémoire + sessionStorage
   - Aucune donnée personnelle (aucun texte de prière ni jeton)
   ========================================================= */

const DIAG_STORAGE_KEY = 'mpq_diag_log_v1';
const MAX_DIAG_ENTRIES = 60;

const memoryBuffer = [];
let hydrated = false;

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

function formatErrorMessage(err) {
  if (!err) return 'unknown_error';
  if (typeof err === 'string') return err.slice(0, 240);
  const name = err.name ? `${err.name}: ` : '';
  const msg = err.message ? String(err.message) : String(err);
  return `${name}${msg}`.slice(0, 240);
}

/**
 * Enregistre une erreur technique dans le tampon de diagnostic local.
 * Ne pollue pas la console utilisateur et n’inclut aucune donnée sensible.
 */
export function recordError(scope, err, meta = null) {
  hydrateBuffer();
  const entry = {
    ts: Date.now(),
    scope: String(scope || 'app').slice(0, 64),
    message: formatErrorMessage(err)
  };
  if (meta && typeof meta === 'object') {
    const safeMeta = {};
    for (const [k, v] of Object.entries(meta)) {
      if (['status', 'code', 'view', 'step', 'module', 'retryable'].includes(k)) {
        safeMeta[k] = typeof v === 'number' || typeof v === 'boolean' ? v : String(v ?? '').slice(0, 80);
      }
    }
    if (Object.keys(safeMeta).length > 0) entry.meta = safeMeta;
  }
  memoryBuffer.push(entry);
  if (memoryBuffer.length > MAX_DIAG_ENTRIES) {
    memoryBuffer.splice(0, memoryBuffer.length - MAX_DIAG_ENTRIES);
  }
  persistBuffer();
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
  } catch {
    // Ignoré
  }
}
