/* =========================================================
   UTILITAIRES ANTI-ACCUMULATION, CACHE BORNÉ & DÉDUPLICATION (V21)
   - BoundedMap (LRU) : empêche toute croissance mémoire illimitée
   - fetchJsonDeduped : fusionne les requêtes simultanées (ex. cal/2026.json)
   - pruneStaleLocalStorage : nettoie les clés orphelines/anciennes sans perte
   - createLatestController : annule les recherches/fetches obsolètes
   ========================================================= */

export class BoundedMap extends Map {
  constructor(maxSize = 24) {
    super();
    this.maxSize = Math.max(1, Number(maxSize) || 24);
  }

  get(key) {
    if (!super.has(key)) return undefined;
    const val = super.get(key);
    super.delete(key);
    super.set(key, val);
    return val;
  }

  set(key, value) {
    if (super.has(key)) super.delete(key);
    super.set(key, value);
    while (super.size > this.maxSize) {
      const oldest = super.keys().next().value;
      super.delete(oldest);
    }
    return this;
  }
}

const sharedJsonCache = new BoundedMap(36);
const inFlightRequests = new Map();

export async function fetchJsonDeduped(url, { cache = sharedJsonCache, signal = undefined } = {}) {
  const key = String(url || '');
  if (!key) throw new Error('URL vide');
  if (cache && cache.has(key)) return cache.get(key);

  if (!signal && inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const req = (async () => {
    const resp = await fetch(key, signal ? { signal } : undefined);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${key}`);
    const data = await resp.json();
    if (cache) cache.set(key, data);
    return data;
  })();

  if (!signal) {
    inFlightRequests.set(key, req);
    try {
      return await req;
    } finally {
      if (inFlightRequests.get(key) === req) {
        inFlightRequests.delete(key);
      }
    }
  }
  return req;
}

export function createLatestController() {
  let active = null;
  return {
    next() {
      if (active) {
        try { active.abort(); } catch { /* déjà annulé */ }
      }
      active = typeof AbortController === 'function' ? new AbortController() : null;
      return active ? active.signal : undefined;
    },
    abort() {
      if (active) {
        try { active.abort(); } catch { /* déjà annulé */ }
        active = null;
      }
    }
  };
}

export function pruneStaleLocalStorage({ maxPdfPageKeys = 40 } = {}) {
  if (typeof localStorage === 'undefined') return 0;
  let removed = 0;
  try {
    const pdfKeys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('mpq_pdf_page_')) {
        const val = Number(localStorage.getItem(k));
        if (!Number.isFinite(val) || val < 1) {
          pdfKeys.push({ k, bad: true });
        } else {
          pdfKeys.push({ k, bad: false });
        }
      }
    }
    for (const item of pdfKeys) {
      if (item.bad) {
        localStorage.removeItem(item.k);
        removed += 1;
      }
    }
    const validPdf = pdfKeys.filter((x) => !x.bad);
    if (validPdf.length > maxPdfPageKeys) {
      const overflow = validPdf.length - maxPdfPageKeys;
      for (let i = 0; i < overflow; i += 1) {
        localStorage.removeItem(validPdf[i].k);
        removed += 1;
      }
    }
  } catch {
    // Stockage restreint / privé
  }
  return removed;
}
