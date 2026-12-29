/* =========================================================
   MODULE 5 : CHANTS SACRÉS (GRÉGORIEN 1962 & POLYPHONIE SATB — v18)
   - « Mon répertoire actuel » : épinglage 1 clic (local + synchro cloud)
   - Organisation claire : Collections · Compositeurs · Temps liturgique · Messes & Cycles
   - Recherche instantanée pré-normalisée + debounce 150 ms (zéro lag mobile)
   - Partition mise en valeur (85 % écran), suivi auto respectueux + reprise 1 clic
   - Barre de lecture compacte iOS 26 Liquid Glass + scrubbing tactile + clavier
     + Popover Mixeur SATB (exclusivement sous « Tutti ») & Popover Tempo BPM
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import {
  gabcToAudioSequence,
  renderGregorianInteractiveScore,
  renderPolyphonyInteractiveScore,
  ChantAudioEngine,
  sliderPctToDbLabel,
  AUDIO_TIMBRES,
  getSavedAudioTimbre
} from './chant-audio-svg.js';
import { createCollapsibleFilterBar, createCollapsibleToc } from '../collapsible-ui.js';
import { t, L, getLanguage, getLocaleCode } from '../i18n.js';
import { BoundedMap, fetchJsonDeduped } from './cache-utils.js';
import { recordError } from '../error-log.js';

const GREG_INDEX_URL = './data/chants/gregorian/index.json';
const GREG_KYRIALE_URL = './data/chants/gregorian/kyriale.json';
const GREG_CLASSICS_URL = './data/chants/gregorian/classics.json';
const GREG_PSALM_TONES_URL = './data/chants/gregorian/psalm-tones.json';
const GREG_PROPERS_MAP_URL = './data/chants/gregorian/propers-map.json';
const POLY_INDEX_URL = './data/chants/polyphony/index.json';
const PINNED_CHANTS_KEY = 'mpq_pinned_chants';
const MAX_PINNED_CHANTS = 120;
const MAX_PACK_CACHE = 10;

const audioEngine = new ChantAudioEngine();

let gregKyrialeCache = null;
let gregClassicsCache = null;
let gregPsalmTonesCache = null;
let gregPropersMapCache = null;
const gregBucketCache = new BoundedMap(6);
const missalCalCache = new BoundedMap(4);

let polyIndexCache = null;
let polyMetaById = null;
const polyWorkCache = new BoundedMap(20);
const polyPackCache = new BoundedMap(MAX_PACK_CACHE);
const polyPackPromises = new Map();
const chantsMetaCache = new Map();
const missal1962TitlesCache = new Map();

async function ensureChantsMeta(lang = getLanguage()) {
  if (lang === 'fr') return null;
  if (!chantsMetaCache.has(lang)) {
    try {
      const data = await fetchJson(`./data/i18n/${lang}/chants-meta.json`);
      chantsMetaCache.set(lang, data);
    } catch {
      chantsMetaCache.set(lang, null);
    }
  }
  return chantsMetaCache.get(lang);
}

async function ensureMissal1962Titles(lang = getLanguage()) {
  if (lang === 'fr') return null;
  if (!missal1962TitlesCache.has(lang)) {
    try {
      const data = await fetchJson(`./data/i18n/${lang}/missel-1962/titles.json`);
      missal1962TitlesCache.set(lang, data);
    } catch {
      missal1962TitlesCache.set(lang, null);
    }
  }
  return missal1962TitlesCache.get(lang);
}

function getActiveChantsMeta() {
  const lang = getLanguage();
  if (lang === 'fr') return null;
  return chantsMetaCache.get(lang) || null;
}

function locPeriod(p) {
  return getActiveChantsMeta()?.periods?.[p] || p;
}

function locSeason(s) {
  return getActiveChantsMeta()?.seasons?.[s] || s;
}

function locCategory(c) {
  return getActiveChantsMeta()?.categories?.[c] || c;
}

function locFrLabel(lbl) {
  const meta = getActiveChantsMeta();
  if (!meta) return lbl;
  return meta.frLabels?.[lbl] || meta.parts?.[String(lbl || '').toLowerCase()] || lbl;
}

function locVoicing(v) {
  const meta = getActiveChantsMeta();
  if (meta?.voicings?.[v]) return meta.voicings[v];
  const lang = getLanguage();
  if (lang === 'en') return String(v || '').replace(/\bvoix\b/g, 'voices');
  if (lang === 'es') return String(v || '').replace(/\bvoix\b/g, 'voces');
  return v;
}

function locVoiceCount(n) {
  return L(`${n} voix`, `${n} voices`, `${n} voces`);
}

function locVoiceName(name) {
  const lang = getLanguage();
  if (lang === 'fr') return name;
  let s = String(name || '');
  if (lang === 'en') {
    s = s.replace(/\bBasse\b/g, 'Bass').replace(/\bTénor\b/g, 'Tenor')
      .replace(/\bHaute-contre\b/gi, 'Countertenor').replace(/\bVoix\b/g, 'Voice')
      .replace(/\bChœur\b/g, 'Choir');
  } else if (lang === 'es') {
    s = s.replace(/\bBasse\b/g, 'Bajo').replace(/\bTénor\b/g, 'Tenor')
      .replace(/\bHaute-contre\b/gi, 'Contratenor').replace(/\bVoix\b/g, 'Voz')
      .replace(/\bChœur\b/g, 'Coro');
  }
  return s;
}

function locCollectionName(name) {
  const lang = getLanguage();
  const s = String(name || '');
  if (lang === 'fr' || !s) return s;
  if (s === 'Maître anonyme (Tradition sacrée)') {
    return L(s, 'Anonymous Master (Sacred Tradition)', 'Maestro anónimo (Tradición sagrada)');
  }
  if (s === 'Polyphonie sacrée') {
    return L(s, 'Sacred Polyphony', 'Polifonía sacra');
  }
  let out = s;
  if (lang === 'en') {
    out = out
      .replace(/^Œuvres sacrées — /, 'Sacred Works — ')
      .replace(/^Chorals sacrés à 4 voix de Bach\b/, 'Bach 4-Part Sacred Chorales')
      .replace(/^Requiem en ré mineur\b/, 'Requiem in D minor')
      .replace(/^Messe en si mineur\b/, 'Mass in B minor')
      .replace(/^Passion selon saint Matthieu\b/, 'St. Matthew Passion')
      .replace(/^Passion selon saint Jean\b/, 'St. John Passion')
      .replace(/^Oratorio de Noël\b/, 'Christmas Oratorio')
      .replace(/^Magnificat en ré majeur\b/, 'Magnificat in D major')
      .replace(/^Gloria en ré majeur\b/, 'Gloria in D major')
      .replace(/^Cantus Missae en mi bémol majeur\b/, 'Cantus Missae in E-flat major')
      .replace(/^Motet « ([^»]+) »/, 'Motet “$1”');
  } else if (lang === 'es') {
    out = out
      .replace(/^Œuvres sacrées — /, 'Obras sagradas — ')
      .replace(/^Chorals sacrés à 4 voix de Bach\b/, 'Corales sagrados a 4 voces de Bach')
      .replace(/^Requiem en ré mineur\b/, 'Réquiem en re menor')
      .replace(/^Messe en si mineur\b/, 'Misa en si menor')
      .replace(/^Passion selon saint Matthieu\b/, 'Pasión según San Mateo')
      .replace(/^Passion selon saint Jean\b/, 'Pasión según San Juan')
      .replace(/^Oratorio de Noël\b/, 'Oratorio de Navidad')
      .replace(/^Magnificat en ré majeur\b/, 'Magnificat en re mayor')
      .replace(/^Gloria en ré majeur\b/, 'Gloria en re mayor')
      .replace(/^Cantus Missae en mi bémol majeur\b/, 'Cantus Missae en mi bemol mayor')
      .replace(/^Motet « ([^»]+) »/, 'Motete «$1»');
  }
  return out;
}

function locKyrialeGroupTitle(grp) {
  return getActiveChantsMeta()?.kyrialeGroups?.[grp.id] || grp.title;
}

function locGregMeta(chant, kind) {
  const meta = getActiveChantsMeta();
  if (!meta || !chant) {
    return {
      title: chant?.title || '',
      category: chant?.category || '',
      frLabel: chant?.frLabel || ''
    };
  }
  const idStr = String(chant.id || '');
  const entry = (kind === 'kyriale' ? meta.kyrialeChants?.[idStr] : null)
    || meta.classics?.[idStr]
    || meta.kyrialeChants?.[idStr]
    || null;
  return {
    title: entry?.title || chant.title || '',
    category: entry?.category || locCategory(chant.category || ''),
    frLabel: entry?.frLabel || locFrLabel(chant.frLabel || '')
  };
}

function locMissalTitle(title) {
  const lang = getLanguage();
  if (lang === 'fr' || !title) return title;
  const map = missal1962TitlesCache.get(lang);
  return map?.[title] || title;
}

function locMissalRank(rank) {
  const lang = getLanguage();
  const s = String(rank || '');
  if (lang === 'fr' || !s) return s;
  if (lang === 'en') {
    return s
      .replace(/1re classe/gi, '1st Class')
      .replace(/2e classe/gi, '2nd Class')
      .replace(/3e classe/gi, '3rd Class')
      .replace(/4e classe/gi, '4th Class')
      .replace(/\bFérie\b/g, 'Feria')
      .replace(/\bDimanche\b/g, 'Sunday')
      .replace(/\bCommémoration\b/gi, 'Commemoration');
  }
  if (lang === 'es') {
    return s
      .replace(/1re classe/gi, '1.ª clase')
      .replace(/2e classe/gi, '2.ª clase')
      .replace(/3e classe/gi, '3.ª clase')
      .replace(/4e classe/gi, '4.ª clase')
      .replace(/\bFérie\b/g, 'Feria')
      .replace(/\bDimanche\b/g, 'Domingo')
      .replace(/\bCommémoration\b/gi, 'Conmemoración');
  }
  return s;
}

function locModeBadge(mode) {
  if (!mode) return '';
  return L(`Mode ${mode}`, `Mode ${mode}`, `Modo ${mode}`);
}

let initialized = false;
let listRenderSeq = 0;
let activeScoreCleanup = null;
let activeDockDocCloser = null;
let searchDebounceTimer = null;

let hostCallbacks = {
  onExit: () => {},
  onBack: null,
  onBeforeNav: null,
  onPushHistory: null,
  onReplaceHistory: null,
  onPinnedChanged: null,
  showToast: (_msg) => {}
};

let catalogScrollY = 0;
let pendingRestoreScrollY = null;

/* =========================================================
   GESTION « MON RÉPERTOIRE ACTUEL » (ÉPINGLAGE + SYNCHRO)
   ========================================================= */
const SAFE_PIN_KEY_RE = /^(?:poly:[a-zA-Z0-9._:-]{1,96}|greg:(?:classics|kyriale|proper|psalmtones):[a-zA-Z0-9._:-]{1,80})$/;

export function getPinnedChantKeys() {
  try {
    const raw = localStorage.getItem(PINNED_CHANTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const clean = [];
    for (const item of arr) {
      const k = typeof item === 'string' ? item.trim() : String(item?.key || '').trim();
      if (SAFE_PIN_KEY_RE.test(k) && !clean.includes(k)) {
        clean.push(k);
        if (clean.length >= MAX_PINNED_CHANTS) break;
      }
    }
    return clean;
  } catch {
    return [];
  }
}

function savePinnedChantKeys(keys) {
  const clean = [];
  for (const k of keys || []) {
    if (SAFE_PIN_KEY_RE.test(k) && !clean.includes(k)) {
      clean.push(k);
      if (clean.length >= MAX_PINNED_CHANTS) break;
    }
  }
  try {
    localStorage.setItem(PINNED_CHANTS_KEY, JSON.stringify(clean));
    localStorage.setItem('mpq_settings_updated_at', String(Date.now()));
  } catch { /* ignoré */ }
  hostCallbacks.onPinnedChanged?.(clean);
  window.dispatchEvent(new CustomEvent('mpq:pinned-chants-changed', { detail: { keys: clean } }));
  return clean;
}

function isChantPinned(pinKey) {
  return getPinnedChantKeys().includes(pinKey);
}

function togglePinChant(pinKey, displayTitle = '') {
  if (!SAFE_PIN_KEY_RE.test(pinKey)) return false;
  const cur = getPinnedChantKeys();
  const idx = cur.indexOf(pinKey);
  let nowPinned = false;
  if (idx >= 0) {
    cur.splice(idx, 1);
    nowPinned = false;
    hostCallbacks.showToast?.(displayTitle
      ? L(`« ${displayTitle} » retiré de votre répertoire`, `“${displayTitle}” removed from your repertoire`, `«${displayTitle}» retirado de tu repertorio`)
      : L('Retiré de votre répertoire', 'Removed from your repertoire', 'Retirado de tu repertorio'));
  } else {
    cur.unshift(pinKey);
    nowPinned = true;
    hostCallbacks.showToast?.(displayTitle
      ? L(`« ${displayTitle} » ajouté à Mon répertoire actuel ✓`, `“${displayTitle}” added to My Current Repertoire ✓`, `«${displayTitle}» añadido a Mi repertorio actual ✓`)
      : L('Ajouté à Mon répertoire actuel ✓', 'Added to My Current Repertoire ✓', 'Añadido a Mi repertorio actual ✓'));
  }
  savePinnedChantKeys(cur);
  return nowPinned;
}

export function getChantsHistoryState() {
  return {
    tab: state.tab,
    gregSub: state.gregSub,
    polyGroupBy: state.polyGroupBy,
    activePolyId: state.activePolyWork?.id || '',
    activeGregId: state.activeGregChant ? String(state.activeGregChant.id || '') : '',
    activeGregKind: state.activeGregChant?._gregKind || ''
  };
}

function applyScrollRestore(defaultTop = 0) {
  const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : defaultTop;
  pendingRestoreScrollY = null;
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  if (y > 0) {
    requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
  }
}

function cleanupScoreBindings() {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  audioEngine.onStateChange = null;
  audioEngine.onVisualFrame = null;
  audioEngine.onProgress = null;
  if (typeof activeScoreCleanup === 'function') {
    try { activeScoreCleanup(); } catch {}
    activeScoreCleanup = null;
  }
  if (typeof activeDockDocCloser === 'function') {
    try { activeDockDocCloser(); } catch {}
    activeDockDocCloser = null;
  }
}

function setScoreChromeMode(isOpen) {
  if (typeof document === 'undefined') return;
  const active = Boolean(isOpen);
  document.body.classList.toggle('is-chant-score-open', active);
  const bottomBar = document.getElementById('bottom-tab-bar');
  if (bottomBar) {
    if (active) {
      bottomBar.setAttribute('aria-hidden', 'true');
      bottomBar.inert = true;
    } else {
      bottomBar.removeAttribute('aria-hidden');
      bottomBar.inert = false;
    }
  }
}

export function stopChantsAudio() {
  audioEngine.releaseResources();
  cleanupScoreBindings();
  setScoreChromeMode(false);
  try {
    window.dispatchEvent(new CustomEvent('mpq:chant-now-playing', { detail: null }));
  } catch { /* ignoré */ }
}

export function setChantsAudioTimbre(timbreId) {
  audioEngine.setTimbre(timbreId);
}

export function getChantsAudioEngine() {
  return audioEngine;
}

const state = {
  tab: 'gregorian', // 'gregorian' | 'polyphony'
  gregSub: 'day', // 'day' | 'kyriale' | 'classics'
  polyGroupBy: 'collections', // 'collections' | 'composers' | 'seasons' | 'cycles'
  dateIso: '',
  searchQuery: '',
  periodFilter: 'all',
  composerFilter: 'all',
  seasonFilter: 'all',
  voicingFilter: 'all',
  polyPageLimit: 36,
  openGroups: new Set(),
  repertoireExpanded: false,
  activeGregChant: null,
  activePolyWork: null,
  polyMode: 'tutti', // 'tutti' | 'solo' | 'boost' | 'custom'
  polyFocusVoice: '',
  polyBpm: null,
  polyLoop: false,
  polyMixerOpen: false,
  polyTempoOpen: false,
  gregBpm: null,
  gregLoop: false,
  gregTempoOpen: false
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function makeIconSvg(kind, filled = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '17');
  svg.setAttribute('height', '17');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', (kind === 'play' || kind === 'pause' || kind === 'stop' || (kind === 'pin' && filled)) ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (kind === 'play') {
    const p = document.createElementNS(ns, 'polygon');
    p.setAttribute('points', '6 4 20 12 6 20 6 4');
    svg.appendChild(p);
  } else if (kind === 'pause') {
    const r1 = document.createElementNS(ns, 'rect');
    r1.setAttribute('x', '6'); r1.setAttribute('y', '4'); r1.setAttribute('width', '4'); r1.setAttribute('height', '16'); r1.setAttribute('rx', '1');
    const r2 = document.createElementNS(ns, 'rect');
    r2.setAttribute('x', '14'); r2.setAttribute('y', '4'); r2.setAttribute('width', '4'); r2.setAttribute('height', '16'); r2.setAttribute('rx', '1');
    svg.append(r1, r2);
  } else if (kind === 'stop') {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', '6'); r.setAttribute('y', '6'); r.setAttribute('width', '12'); r.setAttribute('height', '12'); r.setAttribute('rx', '2');
    svg.appendChild(r);
  } else if (kind === 'pitch') {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M9 18V5l12-2v13');
    const c1 = document.createElementNS(ns, 'circle');
    c1.setAttribute('cx', '6'); c1.setAttribute('cy', '18'); c1.setAttribute('r', '3');
    const c2 = document.createElementNS(ns, 'circle');
    c2.setAttribute('cx', '18'); c2.setAttribute('cy', '16'); c2.setAttribute('r', '3');
    svg.append(p, c1, c2);
  } else if (kind === 'sliders') {
    for (const [x1, y1, x2, y2] of [['4', '21', '4', '14'], ['4', '10', '4', '3'], ['12', '21', '12', '12'], ['12', '8', '12', '3'], ['20', '21', '20', '16'], ['20', '12', '20', '3'], ['1', '14', '7', '14'], ['9', '8', '15', '8'], ['17', '16', '23', '16']]) {
      const ln = document.createElementNS(ns, 'line');
      ln.setAttribute('x1', x1); ln.setAttribute('y1', y1); ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
      svg.appendChild(ln);
    }
  } else if (kind === 'share') {
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8');
    const p2 = document.createElementNS(ns, 'polyline');
    p2.setAttribute('points', '16 6 12 2 8 6');
    const p3 = document.createElementNS(ns, 'line');
    p3.setAttribute('x1', '12'); p3.setAttribute('y1', '2'); p3.setAttribute('x2', '12'); p3.setAttribute('y2', '15');
    svg.append(p1, p2, p3);
  } else if (kind === 'pin') {
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M12 17v5');
    const p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z');
    svg.append(p1, p2);
  } else if (kind === 'download') {
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4');
    const p2 = document.createElementNS(ns, 'polyline');
    p2.setAttribute('points', '7 10 12 15 17 10');
    const p3 = document.createElementNS(ns, 'line');
    p3.setAttribute('x1', '12'); p3.setAttribute('y1', '15'); p3.setAttribute('x2', '12'); p3.setAttribute('y2', '3');
    svg.append(p1, p2, p3);
  }
  return svg;
}

async function exportCurrentScoreToWav(title, triggerBtn) {
  if (!triggerBtn || triggerBtn.disabled) return;
  triggerBtn.disabled = true;
  const origLabel = triggerBtn.querySelector('span');
  const prevText = origLabel ? origLabel.textContent : '';
  if (origLabel) origLabel.textContent = L('Rendu…', 'Rendering…', 'Generando…');
  hostCallbacks.showToast?.(L('Rendu audio WAV en cours…', 'Rendering WAV audio…', 'Generando audio WAV…'));
  try {
    const blob = await audioEngine.renderToWavBlob();
    const safeSlug = String(title || 'chant-sacre')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 64) || 'chant-sacre';
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeSlug}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignoré */ } }, 30000);
    }
    hostCallbacks.showToast?.(L('Audio WAV téléchargé ✓ (compatible écran éteint)', 'WAV audio downloaded ✓ (lock-screen ready)', 'Audio WAV descargado ✓ (apto para pantalla apagada)'));
  } catch (err) {
    hostCallbacks.showToast?.(err?.message || L('Export WAV indisponible sur ce navigateur.', 'WAV export unavailable in this browser.', 'Exportación WAV no disponible en este navegador.'));
  } finally {
    triggerBtn.disabled = false;
    if (origLabel && prevText) origLabel.textContent = prevText;
  }
}

function buildChantShareUrl(kind, id) {
  const base = `${window.location.origin}${window.location.pathname}`;
  const u = new URL(base);
  u.searchParams.set('chant', `${kind}:${id}`);
  return u.toString();
}

async function copyTextFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* fallback */ }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function shareChantScore({ kind, id, title, subtitle = '' }) {
  const url = buildChantShareUrl(kind, id);
  const text = subtitle ? `${title} — ${subtitle}` : title;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `${title} — ${t('app.title')}`, text, url });
      hostCallbacks.showToast?.(L('Partition partagée ✓', 'Score shared ✓', 'Partitura compartida ✓'));
      return url;
    } catch (err) {
      if (err?.name === 'AbortError') return url;
    }
  }
  const copied = await copyTextFallback(url);
  hostCallbacks.showToast?.(copied ? L('Lien direct de la partition copié ✓', 'Direct link to score copied ✓', 'Enlace directo a la partitura copiado ✓') : url);
  return url;
}

/** Tactile pointer-capture scrubbing + full keyboard ARIA slider support on progress bar */
function bindProgressScrubber(progWrap, getTotalBeats) {
  let dragging = false;
  let activePointerId = null;

  const seekFromClientX = (clientX) => {
    const rect = progWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    audioEngine.seek(ratio * Math.max(1, getTotalBeats()));
  };

  progWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    try { progWrap.setPointerCapture(e.pointerId); } catch {}
    seekFromClientX(e.clientX);
  });
  progWrap.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    seekFromClientX(e.clientX);
  });
  const endDrag = (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    try { progWrap.releasePointerCapture(e.pointerId); } catch {}
  };
  progWrap.addEventListener('pointerup', endDrag);
  progWrap.addEventListener('pointercancel', endDrag);

  progWrap.addEventListener('keydown', (e) => {
    const total = Math.max(1, getTotalBeats());
    const cur = audioEngine.getLiveBeat();
    const step = Math.max(2, total * 0.04);
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      audioEngine.seek(Math.min(total, cur + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      audioEngine.seek(Math.max(0, cur - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      audioEngine.seek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      audioEngine.seek(total);
    }
  });
}

function bindDockDismissListeners(dockWrap, closeAllPopovers) {
  if (typeof activeDockDocCloser === 'function') {
    activeDockDocCloser();
    activeDockDocCloser = null;
  }
  const onDocPointerDown = (e) => {
    if (!dockWrap.contains(e.target)) {
      closeAllPopovers();
    }
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeAllPopovers();
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('keydown', onKeyDown);
  activeDockDocCloser = () => {
    document.removeEventListener('pointerdown', onDocPointerDown, true);
    document.removeEventListener('keydown', onKeyDown);
  };
}

function createTempoPopoverPanel({
  baseTempo,
  initialBpm,
  onChangeBpm,
  onClose,
  includeGregExtras = false,
  initialLoop = false,
  onToggleLoop = null,
  totalMeasures = 0,
  beatsPerMeasure = 4,
  onLoopRangeChange = null
}) {
  const panel = el('section', 'satb-popover-panel tempo-popover-panel hidden');
  panel.setAttribute('aria-label', L('Réglage précis du tempo en BPM', 'Fine tempo control in BPM', 'Ajuste preciso del tempo en BPM'));

  let curBpm = Math.max(30, Math.min(220, Math.round(initialBpm || baseTempo)));
  let rafTempoPending = null;
  let pendingBpm = curBpm;

  const head = el('div', 'satb-popover-head');
  const titleGroup = el('div', 'tempo-head-title-group');
  titleGroup.appendChild(el('strong', '', t('chants.tempo') || 'Tempo'));
  const badge = el('span', 'missal-badge-pill tempo-live-badge', `${curBpm} BPM · ${Math.round((curBpm / baseTempo) * 100)} %`);
  titleGroup.appendChild(badge);
  head.appendChild(titleGroup);

  const headRight = el('div', 'satb-head-actions');
  const resetBtn = el('button', 'pill-btn tempo-reset-btn', `${t('chants.originalTempo') || L('Origine', 'Original', 'Original')} (${baseTempo})`);
  resetBtn.type = 'button';
  resetBtn.dataset.tempoReset = '1';
  const closeBtn = el('button', 'missal-jump-chip', t('common.close') || L('Fermer', 'Close', 'Cerrar'));
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => onClose?.());
  headRight.append(resetBtn, closeBtn);
  head.appendChild(headRight);
  panel.appendChild(head);

  const stepRow = el('div', 'tempo-stepper-row');
  const makeStep = (delta, label) => {
    const b = el('button', 'pill-btn tempo-step-btn', label);
    b.type = 'button';
    b.dataset.tempoStep = String(delta);
    b.addEventListener('click', () => applyBpm(curBpm + delta, { immediate: true }));
    return b;
  };
  const numInput = el('input', 'ios-input tempo-bpm-input');
  numInput.type = 'number';
  numInput.min = '30';
  numInput.max = '220';
  numInput.step = '1';
  numInput.value = String(curBpm);
  numInput.dataset.tempoInput = '1';
  numInput.setAttribute('aria-label', L('Tempo en battements par minute (BPM)', 'Tempo in beats per minute (BPM)', 'Tempo en pulsaciones por minuto (BPM)'));
  numInput.addEventListener('change', () => {
    const v = parseInt(numInput.value, 10);
    if (Number.isFinite(v)) applyBpm(v, { immediate: true });
    else numInput.value = String(curBpm);
  });
  stepRow.append(makeStep(-5, '−5'), makeStep(-1, '−1'), numInput, makeStep(1, '+1'), makeStep(5, '+5'));
  panel.appendChild(stepRow);

  const slider = el('input', 'satb-voice-slider tempo-bpm-slider');
  slider.type = 'range';
  slider.min = '30';
  slider.max = '220';
  slider.step = '1';
  slider.value = String(curBpm);
  slider.dataset.tempoSlider = '1';
  slider.setAttribute('aria-label', L('Curseur de tempo en BPM', 'Tempo slider in BPM', 'Control deslizante de tempo en BPM'));
  const updateSliderBg = (v) => {
    const pct = Math.round(((v - 30) / (220 - 30)) * 100);
    slider.style.setProperty('--slider-pct', `${pct}%`);
  };
  updateSliderBg(curBpm);
  slider.addEventListener('input', () => applyBpm(Number(slider.value), { immediate: false }));
  panel.appendChild(slider);

  const presetsRow = el('div', 'satb-compact-row tempo-presets-row');
  const presetBtns = [];
  for (const pctVal of [50, 75, 90, 100, 120, 140]) {
    const targetBpm = Math.max(30, Math.min(220, Math.round((baseTempo * pctVal) / 100)));
    const pb = el('button', `pill-btn${curBpm === targetBpm ? ' active' : ''}`, `${pctVal} %`);
    pb.type = 'button';
    pb.dataset.tempoPreset = String(pctVal);
    pb.addEventListener('click', () => applyBpm(targetBpm, { immediate: true }));
    presetsRow.appendChild(pb);
    presetBtns.push({ btn: pb, targetBpm });
  }
  panel.appendChild(presetsRow);

  // Extras pour le grégorien (timbre sacré + boucle)
  if (includeGregExtras) {
    const extraRow = el('div', 'satb-compact-row satb-timbre-row');
    const curTimbre = getSavedAudioTimbre();
    for (const tm of AUDIO_TIMBRES) {
      const tb = el('button', `pill-btn${curTimbre === tm.id ? ' active' : ''}`, tm.label);
      tb.type = 'button';
      tb.dataset.audioTimbre = tm.id;
      tb.addEventListener('click', () => {
        audioEngine.setTimbre(tm.id);
        extraRow.querySelectorAll('[data-audio-timbre]').forEach((x) => {
          x.classList.toggle('active', x.dataset.audioTimbre === tm.id);
        });
        window.dispatchEvent(new CustomEvent('mpq:audio-timbre-changed', { detail: { timbre: tm.id } }));
      });
      extraRow.appendChild(tb);
    }
    if (onToggleLoop) {
      let loopState = Boolean(initialLoop);
      const lb = el('button', `pill-btn${loopState ? ' active' : ''}`, `↻ ${L('Boucle', 'Loop', 'Bucle')}`);
      lb.type = 'button';
      lb.setAttribute('aria-pressed', String(loopState));
      lb.addEventListener('click', () => {
        loopState = !loopState;
        lb.classList.toggle('active', loopState);
        lb.setAttribute('aria-pressed', String(loopState));
        onToggleLoop(loopState);
      });
      extraRow.appendChild(lb);
    }
    panel.appendChild(extraRow);
  }

  // === Transposition (demi-tons) & Diapason (A4 Hz) — niveau Chant Tools / Studio choral ===
  const pitchRow = el('div', 'tempo-extra-row tempo-pitch-row');
  pitchRow.appendChild(el('span', 'tempo-extra-label', L('Transposition', 'Transpose', 'Transposición')));
  const pitchCtrls = el('div', 'tempo-extra-controls');
  let curSemi = audioEngine.getTransposeSemitones();
  const semiReadout = el('span', 'missal-badge-pill tempo-semi-badge', curSemi === 0 ? '0 st' : `${curSemi > 0 ? '+' : ''}${curSemi} st`);
  semiReadout.dataset.transposeReadout = '1';
  const applySemi = (next) => {
    curSemi = audioEngine.setTransposeSemitones(next);
    semiReadout.textContent = curSemi === 0 ? '0 st' : `${curSemi > 0 ? '+' : ''}${curSemi} st`;
    semiReset.classList.toggle('active', curSemi === 0);
  };
  const semiMinus = el('button', 'pill-btn tempo-mini-btn', '−1');
  semiMinus.type = 'button';
  semiMinus.dataset.transposeStep = '-1';
  semiMinus.setAttribute('aria-label', L('Baisser d’un demi-ton', 'Transpose down 1 semitone', 'Bajar un semitono'));
  semiMinus.addEventListener('click', () => applySemi(curSemi - 1));
  const semiReset = el('button', `pill-btn tempo-mini-btn${curSemi === 0 ? ' active' : ''}`, '0');
  semiReset.type = 'button';
  semiReset.dataset.transposeReset = '1';
  semiReset.title = L('Tonalité originale', 'Original pitch', 'Tonalidad original');
  semiReset.addEventListener('click', () => applySemi(0));
  const semiPlus = el('button', 'pill-btn tempo-mini-btn', '+1');
  semiPlus.type = 'button';
  semiPlus.dataset.transposeStep = '1';
  semiPlus.setAttribute('aria-label', L('Monter d’un demi-ton', 'Transpose up 1 semitone', 'Subir un semitono'));
  semiPlus.addEventListener('click', () => applySemi(curSemi + 1));
  pitchCtrls.append(semiMinus, semiReadout, semiPlus, semiReset);
  pitchRow.appendChild(pitchCtrls);
  panel.appendChild(pitchRow);

  const diapRow = el('div', 'tempo-extra-row tempo-diapason-row');
  diapRow.appendChild(el('span', 'tempo-extra-label', L('Diapason A4', 'Tuning A4', 'Diapasón A4')));
  const diapCtrls = el('div', 'tempo-extra-controls');
  let curA4 = audioEngine.getTuningA4Hz();
  for (const hz of [415, 432, 440, 442]) {
    const db = el('button', `pill-btn tempo-mini-btn${curA4 === hz ? ' active' : ''}`, `${hz} Hz`);
    db.type = 'button';
    db.dataset.diapasonHz = String(hz);
    db.addEventListener('click', () => {
      curA4 = audioEngine.setTuningA4Hz(hz);
      diapCtrls.querySelectorAll('[data-diapason-hz]').forEach((x) => {
        x.classList.toggle('active', Number(x.dataset.diapasonHz) === curA4);
      });
    });
    diapCtrls.appendChild(db);
  }
  diapRow.appendChild(diapCtrls);
  panel.appendChild(diapRow);

  // === Boucle A–B par mesures exactes (Polyphonie) ===
  let clearAbLoopUi = null;
  if (totalMeasures > 1) {
    const abRow = el('div', 'tempo-extra-row tempo-loop-ab-row');
    abRow.appendChild(el('span', 'tempo-extra-label', L('Boucle A–B (mes.)', 'A–B Loop (bars)', 'Bucle A–B (comp.)')));
    const abCtrls = el('div', 'tempo-extra-controls');
    const inA = el('input', 'ios-input loop-ab-input');
    inA.type = 'number';
    inA.min = '1';
    inA.max = String(totalMeasures);
    inA.value = '1';
    inA.dataset.loopBarA = '1';
    inA.setAttribute('aria-label', L('Mesure de début A', 'Start bar A', 'Compás inicial A'));
    const dash = el('span', 'tempo-ab-dash', '→');
    const inB = el('input', 'ios-input loop-ab-input');
    inB.type = 'number';
    inB.min = '1';
    inB.max = String(totalMeasures);
    inB.value = String(Math.min(totalMeasures, 8));
    inB.dataset.loopBarB = '1';
    inB.setAttribute('aria-label', L('Mesure de fin B', 'End bar B', 'Compás final B'));

    let abActive = false;
    const abToggle = el('button', 'pill-btn tempo-mini-btn', `↻ ${L('Boucler A–B', 'Loop A–B', 'Bucle A–B')}`);
    abToggle.type = 'button';
    abToggle.dataset.loopAbToggle = '1';
    abToggle.setAttribute('aria-pressed', 'false');

    const applyAbLoop = (nextActive) => {
      let a = Math.max(1, Math.min(totalMeasures, parseInt(inA.value, 10) || 1));
      let b = Math.max(1, Math.min(totalMeasures, parseInt(inB.value, 10) || totalMeasures));
      if (a > b) { const tmp = a; a = b; b = tmp; }
      inA.value = String(a);
      inB.value = String(b);
      abActive = Boolean(nextActive);
      abToggle.classList.toggle('active', abActive);
      abToggle.setAttribute('aria-pressed', String(abActive));
      const startB = (a - 1) * beatsPerMeasure;
      const endB = b * beatsPerMeasure;
      if (abActive) {
        audioEngine.setLoop(true, startB, endB);
        onLoopRangeChange?.(true, startB, endB);
        if (audioEngine.getLiveBeat() < startB || audioEngine.getLiveBeat() >= endB) {
          audioEngine.seek(startB);
        }
      } else {
        audioEngine.setLoop(false, 0, totalMeasures * beatsPerMeasure);
        onLoopRangeChange?.(false, 0, 0);
      }
    };
    abToggle.addEventListener('click', () => applyAbLoop(!abActive));
    inA.addEventListener('change', () => { if (abActive) applyAbLoop(true); });
    inB.addEventListener('change', () => { if (abActive) applyAbLoop(true); });
    clearAbLoopUi = () => {
      abActive = false;
      abToggle.classList.remove('active');
      abToggle.setAttribute('aria-pressed', 'false');
    };
    abCtrls.append(inA, dash, inB, abToggle);
    abRow.appendChild(abCtrls);
    panel.appendChild(abRow);
  }

  function applyBpm(nextVal, { immediate = false } = {}) {
    curBpm = Math.max(30, Math.min(220, Math.round(Number(nextVal) || baseTempo)));
    const pct = Math.round((curBpm / baseTempo) * 100);
    badge.textContent = `${curBpm} BPM · ${pct} %`;
    numInput.value = String(curBpm);
    slider.value = String(curBpm);
    updateSliderBg(curBpm);
    resetBtn.classList.toggle('active', curBpm === baseTempo);
    presetBtns.forEach(({ btn, targetBpm }) => btn.classList.toggle('active', curBpm === targetBpm));
    pendingBpm = curBpm;
    if (immediate) {
      if (rafTempoPending) { cancelAnimationFrame(rafTempoPending); rafTempoPending = null; }
      onChangeBpm?.(curBpm);
    } else if (!rafTempoPending) {
      rafTempoPending = requestAnimationFrame(() => {
        rafTempoPending = null;
        onChangeBpm?.(pendingBpm);
      });
    }
  }

  resetBtn.addEventListener('click', () => applyBpm(baseTempo, { immediate: true }));
  resetBtn.classList.toggle('active', curBpm === baseTempo);

  return {
    panel,
    clearAbLoop: () => clearAbLoopUi?.(),
    applyBpm,
    getBpm: () => curBpm,
    destroy: () => {
      if (rafTempoPending) {
        cancelAnimationFrame(rafTempoPending);
        rafTempoPending = null;
      }
    }
  };
}

function norm(s) {
  return String(s || '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftIso(iso, deltaDays) {
  const [y, m, d] = String(iso || todayIso()).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  if (dt.getFullYear() < 2025 || dt.getFullYear() > 2035) return iso;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatDateFr(iso) {
  try {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(getLocaleCode(), {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  } catch { return iso; }
}

function formatSec(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(L(`Ressource indisponible hors connexion (${url}).`, `Resource unavailable offline (${url}).`, `Recurso no disponible sin conexión (${url}).`));
  return r.json();
}

async function ensureGregKyriale() {
  if (!gregKyrialeCache) gregKyrialeCache = await fetchJson(GREG_KYRIALE_URL);
  return gregKyrialeCache;
}
async function ensureGregClassics() {
  if (!gregClassicsCache) gregClassicsCache = await fetchJson(GREG_CLASSICS_URL);
  return gregClassicsCache;
}
async function ensureGregPsalmTones() {
  if (!gregPsalmTonesCache) gregPsalmTonesCache = await fetchJson(GREG_PSALM_TONES_URL);
  return gregPsalmTonesCache;
}
async function ensureGregPropersMap() {
  if (!gregPropersMapCache) gregPropersMapCache = await fetchJson(GREG_PROPERS_MAP_URL);
  return gregPropersMapCache;
}
async function loadGregProperChant(chantId) {
  const cleanId = String(chantId || '').trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const b = `b${Number(cleanId) % 10}`;
  if (!gregBucketCache.has(b)) {
    gregBucketCache.set(b, await fetchJson(`./data/chants/gregorian/propers/${b}.json`));
  }
  return gregBucketCache.get(b)?.[cleanId] || null;
}
async function loadMissalYearCal(year) {
  const y = Math.max(2025, Math.min(2035, Number(year) || new Date().getFullYear()));
  if (!missalCalCache.has(y)) {
    missalCalCache.set(y, await fetchJsonDeduped(`./data/missel-1962/cal/${y}.json`));
  }
  return missalCalCache.get(y);
}
async function ensurePolyIndex() {
  if (!polyIndexCache) {
    polyIndexCache = await fetchJson(POLY_INDEX_URL);
    polyMetaById = new Map();
    for (const w of polyIndexCache.works || []) {
      // Pre-compute normalized search haystack once -> instant 0-lag search filtering!
      w._hay = norm(`${w.title} ${w.composer} ${w.collection || ''} ${w.period} ${w.season} ${w.voicing}`);
      polyMetaById.set(w.id, w);
    }
  }
  return polyIndexCache;
}

function evictPackCacheIfNeeded() {
  while (polyPackCache.size > MAX_PACK_CACHE) {
    const oldestKey = polyPackCache.keys().next().value;
    const oldPack = polyPackCache.get(oldestKey);
    polyPackCache.delete(oldestKey);
    if (oldPack && typeof oldPack === 'object') {
      for (const wid of Object.keys(oldPack)) {
        if (state.activePolyWork?.id !== wid) {
          polyWorkCache.delete(wid);
        }
      }
    }
  }
}

async function loadPolyPack(packId) {
  if (polyPackCache.has(packId)) {
    // Refresh LRU order
    const cached = polyPackCache.get(packId);
    polyPackCache.delete(packId);
    polyPackCache.set(packId, cached);
    return cached;
  }
  if (!polyPackPromises.has(packId)) {
    const p = fetchJson(`./data/chants/polyphony/packs/${encodeURIComponent(packId)}.json`)
      .then((packObj) => {
        polyPackCache.set(packId, packObj);
        for (const [wid, wData] of Object.entries(packObj || {})) {
          polyWorkCache.set(wid, wData);
        }
        evictPackCacheIfNeeded();
        return packObj;
      })
      .finally(() => { polyPackPromises.delete(packId); });
    polyPackPromises.set(packId, p);
  }
  return polyPackPromises.get(packId);
}

async function loadPolyWork(workId) {
  if (polyWorkCache.has(workId)) return polyWorkCache.get(workId);
  await ensurePolyIndex();
  const meta = polyMetaById?.get(workId);
  if (meta?.pack) {
    const packObj = await loadPolyPack(meta.pack);
    const found = packObj?.[workId] || polyWorkCache.get(workId);
    if (!found) throw new Error(L(`Partition introuvable (${workId}).`, `Score not found (${workId}).`, `Partitura no encontrada (${workId}).`));
    return found;
  }
  const single = await fetchJson(`./data/chants/polyphony/works/${encodeURIComponent(workId)}.json`);
  polyWorkCache.set(workId, single);
  return single;
}

function updateChantsBackLabel() {
  const lbl = $('chants-back-label');
  if (!lbl) return;
  if (hostCallbacks.directReturn && (state.activeGregChant || state.activePolyWork)) {
    lbl.textContent = hostCallbacks.returnLabel || t('nav.home') || L('Accueil', 'Home', 'Inicio');
    return;
  }
  if (state.activeGregChant) lbl.textContent = L('Grégorien', 'Gregorian', 'Gregoriano');
  else if (state.activePolyWork) lbl.textContent = L('Polyphonie', 'Polyphony', 'Polifonía');
  else lbl.textContent = hostCallbacks.returnLabel || t('nav.home') || L('Accueil', 'Home', 'Inicio');
}

function makePinButton({ pinKey, title, compact = true, onToggled = null }) {
  const pinned = isChantPinned(pinKey);
  const btn = el('button', compact ? `chant-pin-icon-btn${pinned ? ' is-pinned' : ''}` : `pill-btn chant-pin-score-btn${pinned ? ' active' : ''}`);
  btn.type = 'button';
  btn.dataset.chantPin = pinKey;
  btn.setAttribute('aria-pressed', String(pinned));
  btn.setAttribute('aria-label', pinned ? `${t('chants.unpin') || 'Retirer du répertoire'} : ${title}` : `${t('chants.pin') || 'Épingler'} : ${title}`);
  btn.title = pinned ? (t('chants.unpin') || 'Retirer de Mon répertoire actuel') : (t('chants.pin') || 'Épingler dans Mon répertoire actuel');

  const renderBtnVisual = (isP) => {
    btn.classList.toggle(compact ? 'is-pinned' : 'active', isP);
    btn.setAttribute('aria-pressed', String(isP));
    btn.setAttribute('aria-label', isP ? `${t('chants.unpin') || 'Retirer du répertoire'} : ${title}` : `${t('chants.pin') || 'Épingler'} : ${title}`);
    if (compact) {
      btn.replaceChildren(makeIconSvg('pin', isP));
    } else {
      btn.replaceChildren(makeIconSvg('pin', isP), el('span', '', isP ? (t('chants.pinned') || 'Épinglé') : (t('chants.pin') || 'Épingler')));
    }
  };
  renderBtnVisual(pinned);

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextPinned = togglePinChant(pinKey, title);
    renderBtnVisual(nextPinned);
    onToggled?.(nextPinned);
  });
  return btn;
}

async function openChantByPinKey(pinKey) {
  const seq = ++openWorkSeq;
  catalogScrollY = Math.round(window.scrollY || 0);
  hostCallbacks.onBeforeNav?.();
  if (pinKey.startsWith('poly:')) {
    const workId = pinKey.slice(5);
    try {
      await ensurePolyIndex();
      const full = await loadPolyWork(workId);
      if (seq !== openWorkSeq || $('view-chants')?.classList.contains('hidden')) return;
      state.tab = 'polyphony';
      state.activeGregChant = null;
      state.activePolyWork = full;
      state.polyLoop = false;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      state.polyTempoOpen = false;
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderChants();
    } catch (err) {
      if (seq !== openWorkSeq) return;
      hostCallbacks.showToast?.(err?.message || L('Partition indisponible hors connexion.', 'Score unavailable offline.', 'Partitura no disponible sin conexión.'));
    }
    return;
  }
  if (pinKey.startsWith('greg:')) {
    const parts = pinKey.split(':');
    const gKind = parts[1] || 'classics';
    const gid = parts.slice(2).join(':');
    try {
      let found = null;
      if (gKind === 'proper') {
        found = await loadGregProperChant(gid);
      } else if (gKind === 'psalmtones') {
        const pt = await ensureGregPsalmTones();
        found = (pt.items || []).find((c) => String(c.id) === gid) || null;
      } else {
        const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
        found = (classics.items || []).find((c) => String(c.id) === gid)
          || kyr.chants?.[gid]
          || Object.values(kyr.chants || {}).find((c) => String(c.id) === gid)
          || null;
      }
      if (seq !== openWorkSeq || $('view-chants')?.classList.contains('hidden')) return;
      if (!found) {
        hostCallbacks.showToast?.(L('Chant grégorien introuvable.', 'Gregorian chant not found.', 'Canto gregoriano no encontrado.'));
        return;
      }
      state.tab = 'gregorian';
      state.activePolyWork = null;
      state.activeGregChant = { ...found, id: found.id || gid, _gregKind: gKind };
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderChants();
    } catch (err) {
      if (seq !== openWorkSeq) return;
      hostCallbacks.showToast?.(err?.message || L('Chant indisponible hors connexion.', 'Chant unavailable offline.', 'Canto no disponible sin conexión.'));
    }
  }
}

async function resolvePinnedItems() {
  const keys = getPinnedChantKeys();
  if (keys.length === 0) return [];
  const needPoly = keys.some((k) => k.startsWith('poly:'));
  const needGreg = keys.some((k) => k.startsWith('greg:'));
  const [polyIdx, classics, kyr, psalmTones] = await Promise.all([
    needPoly ? ensurePolyIndex().catch(() => null) : null,
    needGreg ? ensureGregClassics().catch(() => null) : null,
    needGreg ? ensureGregKyriale().catch(() => null) : null,
    needGreg ? ensureGregPsalmTones().catch(() => null) : null
  ]);
  const resolved = [];
  for (const key of keys) {
    if (key.startsWith('poly:')) {
      const wid = key.slice(5);
      const meta = polyMetaById?.get(wid) || (polyIdx?.works || []).find((w) => w.id === wid);
      if (meta) {
        resolved.push({
          key,
          kind: 'poly',
          title: meta.title,
          subtitle: `${meta.composer} · ${locSeason(meta.season)} · ~${formatSec(meta.durationSec)}`,
          badge: locVoiceCount(meta.voiceCount)
        });
      }
    } else if (key.startsWith('greg:')) {
      const parts = key.split(':');
      const gKind = parts[1] || 'classics';
      const gid = parts.slice(2).join(':');
      let found = null;
      if (gKind === 'proper') {
        found = await loadGregProperChant(gid).catch(() => null);
      } else if (gKind === 'psalmtones') {
        found = (psalmTones?.items || []).find((c) => String(c.id) === gid) || null;
      } else {
        found = (classics?.items || []).find((c) => String(c.id) === gid)
          || kyr?.chants?.[gid]
          || Object.values(kyr?.chants || {}).find((c) => String(c.id) === gid)
          || null;
      }
      if (found) {
        const gm = locGregMeta({ ...found, id: found.id || gid }, gKind);
        resolved.push({
          key,
          kind: 'greg',
          title: gm.title || found.title || gid,
          subtitle: `${gm.category || gm.frLabel || L('Grégorien 1962', 'Gregorian 1962', 'Gregoriano 1962')} · ${found.source || 'Solesmes'}`,
          badge: found.mode ? locModeBadge(found.mode) : L('Grégorien', 'Gregorian', 'Gregoriano')
        });
      }
    }
  }
  return resolved;
}

async function renderMyRepertoireSection(hostEl, onCatalogRefresh) {
  const items = await resolvePinnedItems();
  const sec = el('section', 'chant-repertoire-card');
  sec.dataset.myRepertoire = '1';
  sec.setAttribute('aria-label', t('chants.myRepertoire') || 'Mon répertoire actuel');

  const head = el('div', 'chant-repertoire-head');
  const titleBtn = el('button', 'chant-repertoire-toggle');
  titleBtn.type = 'button';
  titleBtn.setAttribute('aria-expanded', String(state.repertoireExpanded));
  const pinIcon = makeIconSvg('pin', true);
  const chev = el('span', 'chant-repertoire-chev', state.repertoireExpanded ? '▾' : '▸');
  chev.setAttribute('aria-hidden', 'true');
  titleBtn.append(
    pinIcon,
    el('span', 'chant-repertoire-title', t('chants.myRepertoire') || 'Mon répertoire actuel'),
    el('span', 'missal-badge-pill', String(items.length)),
    chev
  );
  head.appendChild(titleBtn);
  sec.appendChild(head);

  const body = el('div', `chant-repertoire-body${state.repertoireExpanded ? '' : ' hidden'}`);
  if (items.length === 0) {
    body.appendChild(el('p', 'chant-repertoire-empty', t('chants.myRepertoireEmpty') || 'Épinglez vos polyphonies ou chants grégoriens en cours de répétition pour les retrouver ici en un geste.'));
  } else {
    const grid = el('div', 'module-grid chant-repertoire-grid');
    for (const it of items) {
      const row = el('div', 'chant-card-shell');
      const card = el('button', 'module-card-btn chant-card-with-pin');
      card.type = 'button';
      card.dataset.pinnedOpen = it.key;
      const cHead = el('div', 'module-card-head');
      cHead.appendChild(el('span', 'module-card-title music-title-apple', it.title));
      cHead.appendChild(el('span', 'missal-badge-pill', it.badge));
      card.appendChild(cHead);
      card.appendChild(el('span', 'module-card-sub', it.subtitle));
      card.addEventListener('click', () => openChantByPinKey(it.key));

      const pinBtn = makePinButton({
        pinKey: it.key,
        title: it.title,
        compact: true,
        onToggled: () => onCatalogRefresh?.()
      });
      row.append(card, pinBtn);
      grid.appendChild(row);
    }
    body.appendChild(grid);
  }
  sec.appendChild(body);

  titleBtn.addEventListener('click', () => {
    state.repertoireExpanded = !state.repertoireExpanded;
    body.classList.toggle('hidden', !state.repertoireExpanded);
    titleBtn.setAttribute('aria-expanded', String(state.repertoireExpanded));
    chev.textContent = state.repertoireExpanded ? '▾' : '▸';
  });

  hostEl.replaceChildren(sec);
}

async function downloadAllChantsOffline(statusEl, btn) {
  btn.disabled = true;
  try {
    const polyIdx = await ensurePolyIndex();
    const worksAll = polyIdx.works || [];
    const hasFilter = state.tab === 'polyphony' && (state.composerFilter !== 'all' || state.periodFilter !== 'all' || state.seasonFilter !== 'all' || state.voicingFilter !== 'all' || Boolean(norm(state.searchQuery)));
    const qTerms = norm(state.searchQuery).split(/\s+/).filter(Boolean);
    const targetWorks = hasFilter
      ? worksAll.filter((w) => matchesPolyFilters(w, qTerms))
      : worksAll;
    const packSet = new Set();
    for (const w of targetWorks) {
      if (w.pack) packSet.add(w.pack);
    }
    const urls = [
      GREG_INDEX_URL, GREG_KYRIALE_URL, GREG_CLASSICS_URL, GREG_PSALM_TONES_URL, GREG_PROPERS_MAP_URL, POLY_INDEX_URL,
      './data/search/polyphony.json',
      ...Array.from({ length: 10 }, (_, i) => `./data/chants/gregorian/propers/b${i}.json`),
      ...Array.from(packSet).map((pid) => `./data/chants/polyphony/packs/${encodeURIComponent(pid)}.json`)
    ];
    let done = 0;
    let okCount = 0;
    let failCount = 0;
    for (let i = 0; i < urls.length; i += 6) {
      const batch = urls.slice(i, i + 6);
      await Promise.all(batch.map(async (u) => {
        try {
          const resp = await fetch(u);
          if (resp && resp.ok) okCount += 1;
          else failCount += 1;
        } catch {
          failCount += 1;
        }
        done += 1;
      }));
      if (statusEl) statusEl.textContent = L(
        `Téléchargement hors ligne : ${done} / ${urls.length} packs…`,
        `Offline download: ${done} / ${urls.length} packs…`,
        `Descarga sin conexión: ${done} / ${urls.length} paquetes…`
      );
    }
    if (failCount === 0) {
      const scopeTxt = hasFilter
        ? L(
            `${targetWorks.length} polyphonies filtrées + Grégorien 1962 prêts hors connexion ✓`,
            `${targetWorks.length} filtered polyphonic works + Gregorian 1962 ready offline ✓`,
            `${targetWorks.length} obras polifónicas filtradas + Gregoriano 1962 listos sin conexión ✓`
          )
        : L(
            `Grégorien 1962 & ${worksAll.length.toLocaleString(getLocaleCode())} polyphonies sacrées prêts hors connexion ✓`,
            `Gregorian 1962 & ${worksAll.length.toLocaleString(getLocaleCode())} sacred polyphonic works ready offline ✓`,
            `Gregoriano 1962 y ${worksAll.length.toLocaleString(getLocaleCode())} obras polifónicas sacras listas sin conexión ✓`
          );
      if (statusEl) statusEl.textContent = scopeTxt;
      hostCallbacks.showToast?.(L('Partitions prêtes hors ligne ✓', 'Scores ready offline ✓', 'Partituras listas sin conexión ✓'));
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = L(
        `Téléchargement partiel : ${okCount}/${urls.length} packs (${failCount} indisponibles).`,
        `Partial download: ${okCount}/${urls.length} packs (${failCount} unavailable).`,
        `Descarga parcial: ${okCount}/${urls.length} paquetes (${failCount} no disponibles).`
      );
      hostCallbacks.showToast?.(L('Téléchargement partiel (vérifiez votre connexion).', 'Partial download (check your connection).', 'Descarga parcial (comprueba tu conexión).'));
    } else {
      if (statusEl) statusEl.textContent = L('Téléchargement impossible hors connexion.', 'Download unavailable offline.', 'Descarga no disponible sin conexión.');
      hostCallbacks.showToast?.(L('Connexion Internet requise pour le téléchargement.', 'Internet connection required to download.', 'Se requiere conexión a Internet para descargar.'));
    }
  } catch {
    if (statusEl) statusEl.textContent = L('Téléchargement impossible hors connexion.', 'Download unavailable offline.', 'Descarga no disponible sin conexión.');
    hostCallbacks.showToast?.(L('Connexion Internet requise pour le téléchargement.', 'Internet connection required to download.', 'Se requiere conexión a Internet para descargar.'));
  } finally {
    btn.disabled = false;
  }
}

/* =========================================================
   RENDU : PARTITION GRÉGORIENNE (AUTO-SCROLL + NOTE GLOW + DOCK LIQUID GLASS)
   ========================================================= */
function renderGregorianDetail(container, chant) {
  cleanupScoreBindings();
  audioEngine.stop();
  setScoreChromeMode(true);
  updateChantsBackLabel();

  const seq = gabcToAudioSequence(chant.gabc);
  const baseTempo = 104;
  state.gregBpm = baseTempo;
  state.gregTempoOpen = false;
  const gregKind = chant._gregKind || 'classics';
  const gm = locGregMeta(chant, gregKind);
  const displayTitle = gm.title || chant.title || L('Chant grégorien', 'Gregorian chant', 'Canto gregoriano');
  const displayFrLabel = gm.frLabel || locFrLabel(chant.frLabel || '');
  const displayCategory = gm.category || locCategory(chant.category || '');

  audioEngine.load([{ id: 'G', notes: seq.notes }], seq.totalBeats, baseTempo, {
    title: displayTitle,
    artist: displayFrLabel ? `${L('Grégorien', 'Gregorian', 'Gregoriano')} · ${displayFrLabel}` : L('Chant grégorien (1962)', 'Gregorian chant (1962)', 'Canto gregoriano (1962)')
  });
  audioEngine.setLoop(state.gregLoop, 0, seq.totalBeats);

  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  const topMetaRow = el('div', 'chant-score-top-row');
  const kickerParts = [];
  if (displayFrLabel) kickerParts.push(displayFrLabel);
  if (displayCategory && displayCategory !== displayFrLabel) kickerParts.push(displayCategory);
  if (chant.mode) kickerParts.push(locModeBadge(chant.mode));
  topMetaRow.appendChild(el('span', 'module-kicker', kickerParts.join(' · ') || L('Chant grégorien', 'Gregorian chant', 'Canto gregoriano')));

  const pinKey = `greg:${gregKind}:${String(chant.id || '')}`;
  const topActions = el('div', 'chant-score-top-actions');
  topActions.appendChild(makePinButton({ pinKey, title: displayTitle, compact: false }));

  const wavBtn = el('button', 'pill-btn chant-wav-btn');
  wavBtn.type = 'button';
  wavBtn.dataset.chantWavExport = '1';
  wavBtn.title = L('Exporter l’audio WAV (lecture hors ligne & écran éteint)', 'Export WAV audio (offline & lock-screen playback)', 'Exportar audio WAV (sin conexión y pantalla apagada)');
  wavBtn.append(makeIconSvg('download'), el('span', '', 'WAV'));
  wavBtn.addEventListener('click', () => exportCurrentScoreToWav(displayTitle, wavBtn));
  topActions.appendChild(wavBtn);

  const shareBtn = el('button', 'pill-btn chant-share-score-btn');
  shareBtn.type = 'button';
  shareBtn.dataset.chantShare = '1';
  shareBtn.setAttribute('aria-label', L('Partager cette partition', 'Share this score', 'Compartir esta partitura'));
  shareBtn.append(makeIconSvg('share'), el('span', '', t('chants.shareScore') || L('Partager', 'Share', 'Compartir')));
  shareBtn.addEventListener('click', () => {
    shareChantScore({
      kind: `greg:${gregKind}`,
      id: String(chant.id || ''),
      title: displayTitle,
      subtitle: kickerParts.join(' · ')
    });
  });
  topActions.appendChild(shareBtn);
  topMetaRow.appendChild(topActions);
  sheet.appendChild(topMetaRow);
  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title music-title-apple', displayTitle));

  if (/O\.?\s*P\.?|Dominic|Suarez/i.test(String(chant.source || ''))) {
    const domNote = el('p', 'field-help chant-provenance-note', L(
      `Note liturgique : partition issue du ${chant.source} (variante du rite dominicain sur GregoBase, et non du Graduale Romanum de Solesmes).`,
      `Liturgical note: score sourced from ${chant.source} (Dominican rite variant on GregoBase rather than the Roman Graduale).`,
      `Nota litúrgica: partitura procedente de ${chant.source} (variante del rito dominico en GregoBase y no del Graduale Romanum).`
    ));
    sheet.appendChild(domNote);
  }

  const followPill = el('button', 'pill-btn chant-follow-pill hidden', `↺ ${t('chants.followPlayback') || 'Suivre la lecture'}`);
  followPill.type = 'button';

  const scoreBox = el('div', 'chant-score-box is-gregorian-sheet');
  const interactive = renderGregorianInteractiveScore(chant.gabc, {
    parsed: seq.parsed,
    mode: chant.mode || '',
    part: chant.part || '',
    category: chant.category || displayCategory || '',
    source: chant.source || '',
    title: displayTitle,
    onSeek: (beat) => audioEngine.seek(beat),
    onAutoFollowChange: (paused) => {
      followPill.classList.toggle('hidden', !paused || !audioEngine.isPlaying);
    }
  });
  followPill.addEventListener('click', () => interactive.resumeAutoFollow?.());
  activeScoreCleanup = () => interactive.destroy?.();
  scoreBox.appendChild(interactive.element);
  sheet.appendChild(scoreBox);

  if (chant.latin) {
    const latSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', L('Texte latin', 'Latin text', 'Texto latino')));
    latSec.appendChild(h2);
    latSec.appendChild(el('p', 'missal-body-text missal-col-latin', chant.latin));
    sheet.appendChild(latSec);
  }
  sheet.appendChild(el('p', 'missal-source-credit', L(
    `Source : ${chant.source || 'GregoBase (CC0 / domaine public)'} · Touchez une note pour y aller.`,
    `Source: ${chant.source || 'GregoBase (CC0 / public domain)'} · Tap any note to jump there.`,
    `Fuente: ${chant.source || 'GregoBase (CC0 / dominio público)'} · Toca una nota para ir a ella.`
  )));
  frag.appendChild(sheet);

  // === BARRE DE LECTURE COMPACTE LIQUID GLASS + POPOVER TEMPO / TIMBRE / BOUCLE ===
  const dockWrap = el('div', 'chant-player-dock-wrap');
  dockWrap.appendChild(followPill);
  const dock = el('div', 'chant-player-dock');
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', L('Contrôles de lecture grégorienne', 'Gregorian playback controls', 'Controles de reproducción gregoriana'));

  const playBtn = el('button', 'chant-dock-play-btn');
  playBtn.type = 'button';
  playBtn.dataset.chantPlay = 'greg';
  playBtn.setAttribute('aria-label', L('Lire ou mettre en pause la mélodie', 'Play or pause melody', 'Reproducir o pausar la melodía'));
  playBtn.appendChild(makeIconSvg('play'));

  const centerCol = el('div', 'chant-dock-center');
  const metaLine = el('div', 'chant-dock-meta');
  const timeText = el('span', '', `0:00 / ${formatSec((seq.totalBeats * 60) / state.gregBpm)}`);
  const statusHint = el('span', '', L('Suivi auto', 'Auto-follow', 'Seguimiento auto'));
  metaLine.append(timeText, statusHint);

  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', L('Avancement du chant grégorien', 'Gregorian chant progress', 'Progreso del canto gregoriano'));
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  bindProgressScrubber(progWrap, () => seq.totalBeats);
  centerCol.append(metaLine, progWrap);

  const tempoBtn = el('button', 'chant-dock-pill-btn', `${state.gregBpm} BPM`);
  tempoBtn.type = 'button';
  tempoBtn.dataset.tempoToggle = '1';
  tempoBtn.title = L('Régler le tempo, le timbre et la boucle', 'Adjust tempo, timbre and loop', 'Ajustar tempo, timbre y bucle');
  tempoBtn.setAttribute('aria-label', L('Réglage du tempo en BPM', 'Tempo control in BPM', 'Ajuste de tempo en BPM'));
  tempoBtn.setAttribute('aria-expanded', 'false');

  const closeGregPop = () => {
    state.gregTempoOpen = false;
    tempoPop.panel.classList.add('hidden');
    tempoBtn.setAttribute('aria-expanded', 'false');
  };

  const tempoPop = createTempoPopoverPanel({
    baseTempo,
    initialBpm: state.gregBpm,
    includeGregExtras: true,
    initialLoop: state.gregLoop,
    onToggleLoop: (enabled) => {
      state.gregLoop = enabled;
      audioEngine.setLoop(enabled, 0, seq.totalBeats);
    },
    onChangeBpm: (nextBpm) => {
      state.gregBpm = nextBpm;
      audioEngine.setTempoBpm(nextBpm);
      tempoBtn.textContent = `${nextBpm} BPM`;
      const liveB = audioEngine.getLiveBeat();
      const bps = nextBpm / 60;
      timeText.textContent = `${formatSec(liveB / bps)} / ${formatSec(seq.totalBeats / bps)}`;
    },
    onClose: closeGregPop
  });
  tempoBtn.addEventListener('click', () => {
    state.gregTempoOpen = !state.gregTempoOpen;
    tempoPop.panel.classList.toggle('hidden', !state.gregTempoOpen);
    tempoBtn.setAttribute('aria-expanded', String(state.gregTempoOpen));
  });
  dockWrap.appendChild(tempoPop.panel);
  bindDockDismissListeners(dockWrap, closeGregPop);
  const prevGregCleanup = activeScoreCleanup;
  activeScoreCleanup = () => {
    prevGregCleanup?.();
    tempoPop.destroy?.();
  };

  const pitchBtn = el('button', 'chant-dock-icon-btn');
  pitchBtn.type = 'button';
  pitchBtn.title = L('Donner la note d’intonation (diapason)', 'Play pitch reference (tuning note)', 'Dar la nota de entonación (diapasón)');
  pitchBtn.setAttribute('aria-label', L('Intonation', 'Pitch reference', 'Entonación'));
  pitchBtn.appendChild(makeIconSvg('pitch'));
  pitchBtn.addEventListener('click', () => {
    const first = seq.notes[0];
    if (first) {
      try {
        Promise.resolve(audioEngine.playPitchReference(first[2])).catch(() => {
          hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
        });
      } catch {
        hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
      }
    }
  });

  const stopBtn = el('button', 'chant-dock-icon-btn');
  stopBtn.type = 'button';
  stopBtn.title = L('Arrêter et revenir au début', 'Stop and return to the start', 'Detener y volver al principio');
  stopBtn.setAttribute('aria-label', L('Stop', 'Stop', 'Detener'));
  stopBtn.dataset.chantStop = '1';
  stopBtn.appendChild(makeIconSvg('stop'));
  stopBtn.addEventListener('click', () => audioEngine.stop());

  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else {
      try {
        Promise.resolve(audioEngine.play()).catch(() => {
          hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
        });
      } catch {
        hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
      }
    }
  });

  const controlsRow = el('div', 'chant-dock-controls');
  controlsRow.append(tempoBtn, pitchBtn, stopBtn);
  dock.append(playBtn, centerCol, controlsRow);
  dockWrap.appendChild(dock);
  frag.appendChild(dockWrap);

  audioEngine.onStateChange = (playing) => {
    playBtn.replaceChildren(makeIconSvg(playing ? 'pause' : 'play'));
    playBtn.classList.toggle('is-playing', playing);
    if (!playing) followPill.classList.add('hidden');
    try {
      window.dispatchEvent(new CustomEvent('mpq:chant-now-playing', {
        detail: { title: displayTitle || chant?.title || L('Chant grégorien', 'Gregorian Chant', 'Canto gregoriano'), subtitle: L('Grégorien', 'Gregorian', 'Gregoriano'), playing: Boolean(playing) }
      }));
    } catch { /* ignoré */ }
  };
  audioEngine.onVisualFrame = (beat, playing) => {
    interactive.updatePlaybackVisual(beat, playing);
  };
  audioEngine.onProgress = (beat, total) => {
    const pct = total > 0 ? Math.min(100, Math.round((beat / total) * 100)) : 0;
    progFill.style.width = `${pct}%`;
    progWrap.setAttribute('aria-valuenow', String(pct));
    const bps = (state.gregBpm || baseTempo) / 60;
    timeText.textContent = `${formatSec(beat / bps)} / ${formatSec(total / bps)}`;
  };

  container.replaceChildren(frag);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* =========================================================
   RENDU : POLYPHONIE SATB (AUTO-SCROLL + GLOW VOIX + DOCK & POPOVER)
   ========================================================= */
function applyPolyphonyPreset(work, { immediate = false } = {}) {
  const sliderPcts = {};
  for (const v of work.voices || []) {
    if (state.polyMode === 'tutti' || !state.polyFocusVoice) sliderPcts[v.id] = 100;
    else if (state.polyMode === 'solo') sliderPcts[v.id] = v.id === state.polyFocusVoice ? 100 : 0;
    else if (state.polyMode === 'boost') sliderPcts[v.id] = v.id === state.polyFocusVoice ? 100 : 62;
    else sliderPcts[v.id] = audioEngine.voiceSliders.get(v.id) ?? 100;
  }
  audioEngine.setAllVoiceSliders(sliderPcts, { immediate });
  return sliderPcts;
}

function getPolyShortBadge() {
  if (state.polyMode === 'custom') return 'Mix';
  if (state.polyMode === 'tutti' || !state.polyFocusVoice) return t('chants.tutti') || 'Tutti';
  if (state.polyMode === 'solo') return `${t('chants.solo') || 'Solo'} ${state.polyFocusVoice}`;
  return `${state.polyFocusVoice} +`;
}

const ROMAN_VAL = { I: 1, V: 5, X: 10, L: 50 };
function parseRomanPrefix(str) {
  const m = String(str || '').match(/^([IVXL]{1,6})\.\s+/);
  if (!m) return 0;
  let total = 0;
  const s = m[1];
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN_VAL[s[i]] || 0;
    const nxt = ROMAN_VAL[s[i + 1]] || 0;
    total += v < nxt ? -v : v;
  }
  return total;
}

function massPartOrder(title) {
  const low = norm(shortMovementLabel(title));
  if (/\b(?:kyrie|christe)\b/.test(low)) return 10;
  if (/\b(?:gloria|et in terra|laudamus|gratias|domine deus|domine fili|qui tollis|qui sedes|quoniam|cum sancto)\b/.test(low)) return 20;
  if (/\b(?:credo|patrem|et in unum|et incarnatus|crucifixus|et resurrexit|et in spiritum|confiteor|et expecto)\b/.test(low)) return 30;
  if (/\b(?:sanctus|pleni sunt|osanna|hosanna)\b/.test(low)) return 40;
  if (/\bbenedictus\b/.test(low)) return 50;
  if (/\b(?:agnus|dona nobis)\b/.test(low)) return 60;
  return 0;
}

function movementSortKey(w) {
  const label = shortMovementLabel(w?.title || '');
  // 1. Numéro explicite "n° 12" ou "12. " dans le libellé ou l'ID
  const noMatch = label.match(/\bn°\s*(\d+)/i) || label.match(/(?:^|\.\s+)(\d+)\.\s+/);
  if (noMatch) return { tier: 1, num: Number(noMatch[1]), sub: 0, text: label };
  // 2. Ordre de messe + chiffre romain éventuel
  const mp = massPartOrder(w?.title || '');
  const rom = parseRomanPrefix(label);
  if (mp > 0) return { tier: 2, num: mp, sub: rom, text: label };
  if (rom > 0) return { tier: 3, num: rom, sub: 0, text: label };
  const idNum = String(w?.id || '').match(/[-_]m?0*(\d+)$/);
  if (idNum) return { tier: 4, num: Number(idNum[1]), sub: 0, text: label };
  return { tier: 5, num: 9999, sub: 0, text: label };
}

function sortMovements(list) {
  return list.slice().sort((a, b) => {
    const ka = movementSortKey(a);
    const kb = movementSortKey(b);
    if (ka.tier !== kb.tier) {
      // Si un cycle mélange "n° N" et "I. 21. Chorus", utiliser num directement quand tous deux ont un numéro explicite
      if (ka.tier <= 2 && kb.tier <= 2 && ka.num !== kb.num) return ka.num - kb.num;
      return ka.tier - kb.tier;
    }
    if (ka.num !== kb.num) return ka.num - kb.num;
    if (ka.sub !== kb.sub) return ka.sub - kb.sub;
    return ka.text.localeCompare(kb.text, getLanguage(), { numeric: true });
  });
}

function getSiblingMovements(work) {
  const all = polyIndexCache?.works || [];
  if (!work || all.length === 0) return [];
  const meta = polyMetaById?.get(work.id) || all.find((w) => w.id === work.id);
  const wg = work.workGroup || meta?.workGroup || '';
  if (wg) {
    const byWg = all.filter((w) => w.workGroup === wg);
    if (byWg.length >= 2) return sortMovements(byWg);
  }
  const rawTitle = String(work.title || '');
  const dashIdx = rawTitle.indexOf(' — ');
  if (dashIdx > 3) {
    const prefix = rawTitle.slice(0, dashIdx + 3);
    if (!/^(?:Œuvres|Motets|Chorals|Tradition)\b/i.test(prefix)) {
      const byPrefix = all.filter((w) => w.composerKey === (work.composerKey || meta?.composerKey) && String(w.title || '').startsWith(prefix));
      if (byPrefix.length >= 2) return sortMovements(byPrefix);
    }
  }
  return [];
}

function shortMovementLabel(title) {
  const s = String(title || '');
  const idx = s.indexOf(' — ');
  return idx >= 0 ? s.slice(idx + 3).trim() : s;
}

let openWorkSeq = 0;

async function openPolyWorkById(workId, { preserveVoice = true } = {}) {
  const seq = ++openWorkSeq;
  try {
    await ensurePolyIndex();
    const prevVoice = preserveVoice ? state.polyFocusVoice : '';
    const prevMode = preserveVoice ? state.polyMode : 'tutti';
    const full = await loadPolyWork(workId);
    if (seq !== openWorkSeq || $('view-chants')?.classList.contains('hidden')) return;
    state.activePolyWork = full;
    state.polyLoop = false;
    const hasMatchingVoice = prevVoice && (full.voices || []).some((v) => v.id === prevVoice);
    state.polyFocusVoice = hasMatchingVoice ? prevVoice : '';
    state.polyMode = hasMatchingVoice && (prevMode === 'solo' || prevMode === 'boost') ? prevMode : 'tutti';
    state.polyMixerOpen = false;
    state.polyTempoOpen = false;
    hostCallbacks.onReplaceHistory?.();
    renderChants();
  } catch (err) {
    if (seq !== openWorkSeq) return;
    hostCallbacks.showToast?.(err?.message || L('Partition indisponible hors connexion.', 'Score unavailable offline.', 'Partitura no disponible sin conexión.'));
  }
}

function renderPolyphonyDetail(container, work) {
  cleanupScoreBindings();
  audioEngine.stop();
  setScoreChromeMode(true);
  updateChantsBackLabel();

  const tracks = (work.voices || []).map((v) => ({ id: v.id, notes: v.notes || [] }));
  const baseTempo = Math.max(36, Math.min(180, Math.round(work.tempo || 82)));
  state.polyBpm = baseTempo;
  state.polyMixerOpen = false;
  state.polyTempoOpen = false;

  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  const topMetaRow = el('div', 'chant-score-top-row');
  topMetaRow.appendChild(el('span', 'module-kicker', `${locPeriod(work.period)} · ${locSeason(work.season)} · ${locVoicing(work.voicing)}`));

  const topActions = el('div', 'chant-score-top-actions');
  topActions.appendChild(makePinButton({
    pinKey: `poly:${String(work.id || '')}`,
    title: work.title || L('Polyphonie sacrée', 'Sacred polyphony', 'Polifonía sacra'),
    compact: false
  }));

  const wavBtn = el('button', 'pill-btn chant-wav-btn');
  wavBtn.type = 'button';
  wavBtn.dataset.chantWavExport = '1';
  wavBtn.title = L('Exporter l’audio WAV (lecture hors ligne & écran éteint)', 'Export WAV audio (offline & lock-screen playback)', 'Exportar audio WAV (sin conexión y pantalla apagada)');
  wavBtn.append(makeIconSvg('download'), el('span', '', 'WAV'));
  wavBtn.addEventListener('click', () => exportCurrentScoreToWav(work.title || 'polyphonie', wavBtn));
  topActions.appendChild(wavBtn);

  const shareBtn = el('button', 'pill-btn chant-share-score-btn');
  shareBtn.type = 'button';
  shareBtn.dataset.chantShare = '1';
  shareBtn.setAttribute('aria-label', L('Partager cette partition', 'Share this score', 'Compartir esta partitura'));
  shareBtn.append(makeIconSvg('share'), el('span', '', t('chants.shareScore') || L('Partager', 'Share', 'Compartir')));
  shareBtn.addEventListener('click', () => {
    shareChantScore({
      kind: 'poly',
      id: String(work.id || ''),
      title: work.title || L('Polyphonie sacrée', 'Sacred polyphony', 'Polifonía sacra'),
      subtitle: work.composer || ''
    });
  });
  topActions.appendChild(shareBtn);
  topMetaRow.appendChild(topActions);
  sheet.appendChild(topMetaRow);

  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title music-title-apple', work.title));
  sheet.appendChild(el('p', 'chant-composer-line', work.composer));

  // Sommaire interactif rétractable des mouvements pour les longues œuvres
  const siblings = getSiblingMovements(work);
  if (siblings.length >= 2) {
    const curIdx = siblings.findIndex((s) => s.id === work.id);
    const movWrap = el('div', 'poly-movements-bar');
    const toc = createCollapsibleToc({
      label: L('Mouvements de l’œuvre', 'Movements of the work', 'Movimientos de la obra'),
      items: siblings.map((m) => ({
        id: m.id,
        label: shortMovementLabel(m.title),
        subtitle: m.durationSec ? `~${formatSec(m.durationSec)}` : '',
        active: m.id === work.id
      })),
      onSelect: (item) => {
        if (item.id !== work.id) openPolyWorkById(item.id, { preserveVoice: true });
      }
    });
    movWrap.appendChild(toc.wrap);

    const navArrows = el('div', 'poly-movement-arrows');
    if (curIdx > 0) {
      const prevBtn = el('button', 'missal-jump-chip', L('‹ Précédent', '‹ Previous', '‹ Anterior'));
      prevBtn.type = 'button';
      prevBtn.addEventListener('click', () => openPolyWorkById(siblings[curIdx - 1].id, { preserveVoice: true }));
      navArrows.appendChild(prevBtn);
    }
    if (curIdx >= 0 && curIdx + 1 < siblings.length) {
      const nextBtn = el('button', 'missal-jump-chip', L('Suivant ›', 'Next ›', 'Siguiente ›'));
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => openPolyWorkById(siblings[curIdx + 1].id, { preserveVoice: true }));
      navArrows.appendChild(nextBtn);
    }
    if (navArrows.childElementCount > 0) movWrap.appendChild(navArrows);
    sheet.appendChild(movWrap);
  }

  const followPill = el('button', 'pill-btn chant-follow-pill hidden', `↺ ${t('chants.followPlayback') || L('Suivre la lecture', 'Follow playback', 'Seguir la lectura')}`);
  followPill.type = 'button';

  const scoreBox = el('div', 'chant-score-box is-polyphony-sheet');
  const interactive = renderPolyphonyInteractiveScore(work, {
    onSeek: (beat) => audioEngine.seek(beat),
    onAutoFollowChange: (paused) => {
      followPill.classList.toggle('hidden', !paused || !audioEngine.isPlaying);
    }
  });
  followPill.addEventListener('click', () => interactive.resumeAutoFollow?.());
  activeScoreCleanup = () => interactive.destroy?.();

  const effectiveTotalBeats = interactive.effectiveTotalBeats || work.totalBeats;
  audioEngine.load(tracks, effectiveTotalBeats, baseTempo, {
    title: work.title || L('Polyphonie sacrée', 'Sacred polyphony', 'Polifonía sacra'),
    artist: work.composer || L('Polyphonie sacrée (SATB)', 'Sacred polyphony (SATB)', 'Polifonía sacra (SATB)')
  });
  audioEngine.setLoop(state.polyLoop, 0, effectiveTotalBeats);
  const initialPcts = applyPolyphonyPreset(work, { immediate: true });

  interactive.setFocusVoice(state.polyMode === 'tutti' || state.polyMode === 'custom' ? '' : state.polyFocusVoice);
  scoreBox.appendChild(interactive.element);
  sheet.appendChild(scoreBox);

  const showFrTrans = getLanguage() === 'fr' && Boolean(work.fr);
  if (work.latin || showFrTrans) {
    const txtSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', showFrTrans
      ? L('Paroles & traduction', 'Lyrics & translation', 'Letra y traducción')
      : L('Paroles chantées', 'Sung lyrics', 'Letra cantada')));
    txtSec.appendChild(h2);
    const grid = el('div', 'missal-bilingual-grid');
    if (work.latin) {
      const colL = el('div', 'missal-lang-col missal-col-latin');
      colL.appendChild(el('span', 'missal-col-tag', L('Texte chanté', 'Sung text', 'Texto cantado')));
      colL.appendChild(el('p', 'missal-para', work.latin));
      grid.appendChild(colL);
    }
    if (showFrTrans) {
      const colF = el('div', 'missal-lang-col');
      colF.appendChild(el('span', 'missal-col-tag', 'Traduction française'));
      colF.appendChild(el('p', 'missal-para', work.fr));
      grid.appendChild(colF);
    }
    txtSec.appendChild(grid);
    sheet.appendChild(txtSec);
  }
  sheet.appendChild(el('p', 'missal-source-credit', L(
    `Édition : ${work.source || 'Domaine public'} · Touchez une mesure pour y sauter.`,
    `Edition: ${work.source || 'Public domain'} · Tap any measure to jump there.`,
    `Edición: ${work.source || 'Dominio público'} · Toca un compás para ir a él.`
  )));
  frag.appendChild(sheet);

  // === DOCK FLOTTANT LIQUID GLASS + POPOVER TUTTI (MIXEUR VOIX) + POPOVER TEMPO BPM ===
  const dockWrap = el('div', 'chant-player-dock-wrap');
  dockWrap.appendChild(followPill);

  // Popover Mixeur SATB : accessible EXCLUSIVEMENT en cliquant sur « Tutti » (scrollable sur 7–12 voix!)
  const popover = el('section', 'satb-popover-panel hidden');
  popover.setAttribute('aria-label', L('Mixeur et volume des voix', 'Voice mixer and volume', 'Mezclador y volumen de voces'));

  const closeAllPopovers = () => {
    if (state.polyMixerOpen) {
      state.polyMixerOpen = false;
      popover.classList.add('hidden');
      mixBtn.setAttribute('aria-expanded', 'false');
    }
    if (state.polyTempoOpen) {
      state.polyTempoOpen = false;
      tempoPop.panel.classList.add('hidden');
      tempoBtn.setAttribute('aria-expanded', 'false');
    }
  };

  const popHead = el('div', 'satb-popover-head');
  popHead.appendChild(el('strong', '', `${t('chants.voiceVolume') || L('Volume des voix', 'Voice volume', 'Volumen de voces')} (${(work.voices || []).length})`));
  const loopBtn = el('button', `pill-btn${state.polyLoop ? ' active' : ''}`, `↻ ${L('Boucle', 'Loop', 'Bucle')}`);
  loopBtn.type = 'button';
  loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  loopBtn.addEventListener('click', () => {
    state.polyLoop = !state.polyLoop;
    audioEngine.setLoop(state.polyLoop, 0, effectiveTotalBeats);
    interactive.setLoopRange?.(false, 0, 0);
    tempoPop.clearAbLoop?.();
    loopBtn.classList.toggle('active', state.polyLoop);
    loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  });
  const closePopBtn = el('button', 'missal-jump-chip', t('common.close') || L('Fermer', 'Close', 'Cerrar'));
  closePopBtn.type = 'button';
  closePopBtn.addEventListener('click', closeAllPopovers);
  const popHeadRight = el('div', 'satb-head-actions');
  popHeadRight.append(loopBtn, closePopBtn);
  popHead.appendChild(popHeadRight);
  popover.appendChild(popHead);

  const modeRow = el('div', 'satb-compact-row');
  const voiceRow = el('div', 'satb-compact-row');
  const slidersByVoice = new Map();
  const pctLabelsByVoice = new Map();

  function syncVoiceControlPair(voiceId, val) {
    const clean = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
    for (const sl of slidersByVoice.get(voiceId) || []) {
      sl.value = String(clean);
      sl.style.setProperty('--slider-pct', `${clean}%`);
    }
    const labelStr = clean === 0 ? L('Muet', 'Mute', 'Silencio') : `${clean} %`;
    const dbTip = `${clean} % · ${sliderPctToDbLabel(clean)}`;
    for (const lb of pctLabelsByVoice.get(voiceId) || []) {
      lb.textContent = labelStr;
      lb.title = dbTip;
    }
  }

  function syncModeButtonsUi() {
    modeRow.querySelectorAll('[data-satb-mode]').forEach((b) => {
      const act = b.dataset.satbMode === state.polyMode;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    voiceRow.querySelectorAll('[data-satb-voice]').forEach((b) => {
      const act = (state.polyMode === 'solo' || state.polyMode === 'boost') && b.dataset.satbVoice === state.polyFocusVoice;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    mixBtnLabel.textContent = getPolyShortBadge();
    interactive.setFocusVoice((state.polyMode === 'solo' || state.polyMode === 'boost') ? state.polyFocusVoice : '');
  }

  function syncMixerUi() {
    const pcts = applyPolyphonyPreset(work, { immediate: false });
    for (const v of work.voices || []) {
      syncVoiceControlPair(v.id, pcts[v.id] ?? 100);
    }
    syncModeButtonsUi();
  }

  [
    { id: 'tutti', full: `${L('Ensemble', 'All voices', 'Conjunto')} (${t('chants.tutti') || 'Tutti'})` },
    { id: 'boost', full: t('chants.myVoice') || L('Ma voix +', 'My voice +', 'Mi voz +') },
    { id: 'solo', full: t('chants.solo') || 'Solo' }
  ].forEach((m) => {
    const b = el('button', `pill-btn${state.polyMode === m.id ? ' active' : ''}`, m.full);
    b.type = 'button';
    b.dataset.satbMode = m.id;
    b.setAttribute('aria-pressed', String(state.polyMode === m.id));
    b.addEventListener('click', () => {
      state.polyMode = m.id;
      if (m.id !== 'tutti' && !state.polyFocusVoice) state.polyFocusVoice = work.voices?.[0]?.id || '';
      if (m.id === 'tutti') state.polyFocusVoice = '';
      syncMixerUi();
    });
    modeRow.appendChild(b);
  });
  popover.appendChild(modeRow);

  for (const v of work.voices || []) {
    const vDisp = locVoiceName(v.name);
    const act = (state.polyMode === 'solo' || state.polyMode === 'boost') && state.polyFocusVoice === v.id;
    const vb = el('button', `pill-btn${act ? ' active' : ''}`, vDisp);
    vb.type = 'button';
    vb.dataset.satbVoice = v.id;
    vb.setAttribute('aria-pressed', String(act));
    vb.addEventListener('click', () => {
      state.polyFocusVoice = v.id;
      if (state.polyMode === 'tutti' || state.polyMode === 'custom') state.polyMode = 'boost';
      syncMixerUi();
    });
    voiceRow.appendChild(vb);
  }
  popover.appendChild(voiceRow);

  const timbreRow = el('div', 'satb-compact-row satb-timbre-row');
  const curTimbre = getSavedAudioTimbre();
  for (const tm of AUDIO_TIMBRES) {
    const tb = el('button', `pill-btn${curTimbre === tm.id ? ' active' : ''}`, tm.label);
    tb.type = 'button';
    tb.dataset.audioTimbre = tm.id;
    tb.addEventListener('click', () => {
      audioEngine.setTimbre(tm.id);
      timbreRow.querySelectorAll('[data-audio-timbre]').forEach((x) => {
        x.classList.toggle('active', x.dataset.audioTimbre === tm.id);
      });
      window.dispatchEvent(new CustomEvent('mpq:audio-timbre-changed', { detail: { timbre: tm.id } }));
    });
    timbreRow.appendChild(tb);
  }
  popover.appendChild(timbreRow);

  const vGrid = el('div', 'satb-voice-grid');
  for (const v of work.voices || []) {
    const vDisp = locVoiceName(v.name);
    const ch = el('div', 'satb-voice-channel');
    const head = el('div', 'satb-voice-head');
    const nameBtn = el('button', 'satb-voice-name-btn', vDisp);
    nameBtn.type = 'button';
    nameBtn.title = L(`Mettre ${vDisp} en avant`, `Highlight ${vDisp}`, `Destacar ${vDisp}`);
    nameBtn.addEventListener('click', () => {
      state.polyFocusVoice = v.id;
      state.polyMode = state.polyMode === 'solo' ? 'boost' : 'solo';
      syncMixerUi();
    });

    const initPct = Math.round(initialPcts[v.id] ?? 100);
    const pct = el('span', 'satb-voice-db-readout', initPct === 0 ? L('Muet', 'Mute', 'Silencio') : `${initPct} %`);
    pct.title = `${initPct} % · ${sliderPctToDbLabel(initPct)}`;
    pctLabelsByVoice.set(v.id, [pct]);

    const diap = el('button', 'missal-jump-chip', '♪');
    diap.type = 'button';
    diap.title = L(`1re note ${vDisp}`, `1st note ${vDisp}`, `1.ª nota ${vDisp}`);
    diap.setAttribute('aria-label', L(`Donner la première note de ${vDisp}`, `Play first note of ${vDisp}`, `Dar la primera nota de ${vDisp}`));
    diap.addEventListener('click', () => {
      const f = (v.notes || [])[0];
      if (f) {
        try {
          Promise.resolve(audioEngine.playPitchReference(f[2])).catch(() => {
            hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
          });
        } catch {
          hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
        }
      }
    });
    head.appendChild(nameBtn);
    const headRight = el('div', 'satb-head-actions');
    headRight.append(pct, diap);
    head.appendChild(headRight);
    ch.appendChild(head);

    const slider = el('input', 'satb-voice-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = String(initPct);
    slider.style.setProperty('--slider-pct', `${initPct}%`);
    slider.setAttribute('aria-label', L(`Volume ${vDisp}`, `${vDisp} volume`, `Volumen ${vDisp}`));
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      syncVoiceControlPair(v.id, val);
      audioEngine.setVoiceSlider(v.id, val);
      // Basculer proprement en mode Mix si l'utilisateur ajuste un curseur hors preset (plus de désync Solo!)
      if (state.polyMode !== 'custom') {
        state.polyMode = 'custom';
        syncModeButtonsUi();
      }
    });
    slidersByVoice.set(v.id, [slider]);
    ch.appendChild(slider);
    vGrid.appendChild(ch);
  }
  popover.appendChild(vGrid);
  dockWrap.appendChild(popover);

  const dock = el('div', 'chant-player-dock');
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', L('Contrôles de lecture polyphonique', 'Polyphony playback controls', 'Controles de reproducción polifónica'));

  const playBtn = el('button', 'chant-dock-play-btn');
  playBtn.type = 'button';
  playBtn.dataset.satbPlay = '1';
  playBtn.setAttribute('aria-label', L('Lire ou mettre en pause la polyphonie', 'Play or pause polyphony', 'Reproducir o pausar la polifonía'));
  playBtn.appendChild(makeIconSvg('play'));
  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else {
      try {
        Promise.resolve(audioEngine.play()).catch(() => {
          hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
        });
      } catch {
        hostCallbacks.showToast?.(L('Lecture audio indisponible sur ce navigateur.', 'Audio playback is unavailable in this browser.', 'Reproducción de audio no disponible en este navegador.'));
      }
    }
  });

  const measPrefix = L('Mes.', 'Bar', 'Comp.');
  const centerCol = el('div', 'chant-dock-center');
  const metaLine = el('div', 'chant-dock-meta');
  const measLabel = el('span', '', `${measPrefix} 1 / ${interactive.totalMeasures}`);
  const durLabel = el('span', '', formatSec((effectiveTotalBeats * 60) / state.polyBpm));
  metaLine.append(measLabel, durLabel);

  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', L('Position dans la polyphonie', 'Position in polyphonic score', 'Posición en la polifonía'));
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  bindProgressScrubber(progWrap, () => effectiveTotalBeats);
  centerCol.append(metaLine, progWrap);

  const tempoBtn = el('button', 'chant-dock-pill-btn', `${state.polyBpm} BPM`);
  tempoBtn.type = 'button';
  tempoBtn.dataset.tempoToggle = '1';
  tempoBtn.title = L('Régler le tempo (BPM)', 'Adjust tempo (BPM)', 'Ajustar el tempo (BPM)');
  tempoBtn.setAttribute('aria-label', L('Réglage du tempo en BPM', 'Tempo control in BPM', 'Ajuste de tempo en BPM'));
  tempoBtn.setAttribute('aria-expanded', 'false');

  const tempoPop = createTempoPopoverPanel({
    baseTempo,
    initialBpm: state.polyBpm,
    totalMeasures: interactive.totalMeasures,
    beatsPerMeasure,
    onLoopRangeChange: (enabled, startB, endB) => {
      state.polyLoop = Boolean(enabled);
      loopBtn.classList.toggle('active', state.polyLoop);
      loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
      interactive.setLoopRange?.(enabled, startB, endB);
    },
    onChangeBpm: (nextBpm) => {
      state.polyBpm = nextBpm;
      audioEngine.setTempoBpm(nextBpm);
      tempoBtn.textContent = `${nextBpm} BPM`;
      durLabel.textContent = formatSec((effectiveTotalBeats * 60) / nextBpm);
    },
    onClose: closeAllPopovers
  });
  dockWrap.appendChild(tempoPop.panel);
  const prevCleanup = activeScoreCleanup;
  activeScoreCleanup = () => {
    tempoPop.destroy?.();
    prevCleanup?.();
  };

  const mixBtn = el('button', 'chant-dock-pill-btn');
  mixBtn.type = 'button';
  mixBtn.dataset.satbMixerToggle = '1';
  mixBtn.setAttribute('aria-expanded', 'false');
  mixBtn.appendChild(makeIconSvg('sliders'));
  const mixBtnLabel = el('span', '', getPolyShortBadge());
  mixBtn.appendChild(mixBtnLabel);
  mixBtn.addEventListener('click', () => {
    state.polyMixerOpen = !state.polyMixerOpen;
    if (state.polyMixerOpen && state.polyTempoOpen) {
      state.polyTempoOpen = false;
      tempoPop.panel.classList.add('hidden');
      tempoBtn.setAttribute('aria-expanded', 'false');
    }
    popover.classList.toggle('hidden', !state.polyMixerOpen);
    mixBtn.setAttribute('aria-expanded', String(state.polyMixerOpen));
  });

  tempoBtn.addEventListener('click', () => {
    state.polyTempoOpen = !state.polyTempoOpen;
    if (state.polyTempoOpen && state.polyMixerOpen) {
      state.polyMixerOpen = false;
      popover.classList.add('hidden');
      mixBtn.setAttribute('aria-expanded', 'false');
    }
    tempoPop.panel.classList.toggle('hidden', !state.polyTempoOpen);
    tempoBtn.setAttribute('aria-expanded', String(state.polyTempoOpen));
  });

  const stopBtn = el('button', 'chant-dock-icon-btn');
  stopBtn.type = 'button';
  stopBtn.title = L('Stop', 'Stop', 'Detener');
  stopBtn.setAttribute('aria-label', L('Arrêter la lecture', 'Stop playback', 'Detener la reproducción'));
  stopBtn.dataset.chantStop = '1';
  stopBtn.appendChild(makeIconSvg('stop'));
  stopBtn.addEventListener('click', () => audioEngine.stop());

  const controlsRow = el('div', 'chant-dock-controls');
  controlsRow.append(mixBtn, tempoBtn, stopBtn);
  dock.append(playBtn, centerCol, controlsRow);
  dockWrap.appendChild(dock);
  bindDockDismissListeners(dockWrap, closeAllPopovers);
  frag.appendChild(dockWrap);

  audioEngine.onStateChange = (playing) => {
    playBtn.replaceChildren(makeIconSvg(playing ? 'pause' : 'play'));
    playBtn.classList.toggle('is-playing', playing);
    if (!playing) followPill.classList.add('hidden');
    try {
      const mTitle = work?.title || L('Polyphonie sacrée', 'Sacred Polyphony', 'Polifonía sacra');
      const mComp = work?.composer || '';
      window.dispatchEvent(new CustomEvent('mpq:chant-now-playing', {
        detail: { title: mTitle, subtitle: mComp, playing: Boolean(playing) }
      }));
    } catch { /* ignoré */ }
  };
  audioEngine.onVisualFrame = (beat, playing) => {
    interactive.updatePlaybackVisual(beat, playing);
  };
  audioEngine.onProgress = (beat, total) => {
    const pct = total > 0 ? Math.min(100, Math.round((beat / total) * 100)) : 0;
    progFill.style.width = `${pct}%`;
    progWrap.setAttribute('aria-valuenow', String(pct));
    const curM = Math.min(interactive.totalMeasures, Math.floor((beat + 1e-6) / beatsPerMeasure) + 1);
    measLabel.textContent = `${measPrefix} ${curM} / ${interactive.totalMeasures}`;
  };

  container.replaceChildren(frag);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* =========================================================
   CATALOGUES : GRÉGORIEN 1962 & POLYPHONIE SACRÉE
   ========================================================= */
function buildGregCardWithPin({ title, subtitle, badge, pinKey, chantId, onOpen, onPinToggled }) {
  const shell = el('div', 'chant-card-shell');
  const card = el('button', 'module-card-btn chant-card-with-pin');
  card.type = 'button';
  card.dataset.gregChant = String(chantId);
  const head = el('div', 'module-card-head');
  head.appendChild(el('span', 'module-card-title music-title-apple', title));
  if (badge) head.appendChild(el('span', 'missal-badge-pill', badge));
  card.appendChild(head);
  card.appendChild(el('span', 'module-card-sub', subtitle));
  card.addEventListener('click', onOpen);

  const pinBtn = makePinButton({ pinKey, title, compact: true, onToggled: onPinToggled });
  shell.append(card, pinBtn);
  return shell;
}

async function renderGregorianTab(wrap, onRepertoireDirty) {
  const gregOpts = [
    { id: 'day', label: L('Messe du jour (1962)', 'Mass of the Day (1962)', 'Misa del día (1962)'), short: L('Messe du jour', 'Mass of the Day', 'Misa del día') },
    { id: 'kyriale', label: L('Kyriale (Messes usuelles)', 'Kyriale (Ordinary Masses)', 'Kyriale (Misas ordinarias)'), short: 'Kyriale' },
    { id: 'classics', label: L('Hymnes & Antiennes', 'Hymns & Antiphons', 'Himnos y Antífonas'), short: L('Hymnes', 'Hymns', 'Himnos') },
    { id: 'psalmtones', label: L('Tons psalmodiques (8 modes)', 'Psalm Tones (8 modes)', 'Tonos salmódicos (8 modos)'), short: L('Psalmodie', 'Psalm tones', 'Salmodia') }
  ];
  const subPills = el('div', 'module-pills-scroll');
  subPills.setAttribute('role', 'group');
  subPills.setAttribute('aria-label', L('Sections du répertoire grégorien', 'Gregorian repertoire sections', 'Secciones del repertorio gregoriano'));
  gregOpts.forEach((s) => {
    const act = state.gregSub === s.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s.label);
    b.type = 'button';
    b.dataset.gregSub = s.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.gregSub = s.id;
      hostCallbacks.onReplaceHistory?.();
      onRepertoireDirty?.({ bodyOnly: true });
    });
    subPills.appendChild(b);
  });
  const activeGreg = gregOpts.find((s) => s.id === state.gregSub);
  const gregFilterBar = createCollapsibleFilterBar({
    label: L('Filtres grégoriens', 'Gregorian filters', 'Filtros gregorianos'),
    activeSummary: activeGreg?.short || '',
    contentEl: subPills
  });
  wrap.appendChild(gregFilterBar.wrap);

  const q = norm(state.searchQuery);

  if (state.gregSub === 'day' && !q) {
    const dateNav = el('div', 'missal-date-nav');
    dateNav.style.marginBottom = '12px';
    const prevBtn = el('button', 'missal-day-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', L('Jour précédent', 'Previous day', 'Día anterior'));
    prevBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, -1); onRepertoireDirty?.({ bodyOnly: true }); });
    const dateInput = el('input', 'missal-date-input');
    dateInput.type = 'date';
    dateInput.min = '2025-01-01';
    dateInput.max = '2035-12-31';
    dateInput.value = state.dateIso;
    dateInput.setAttribute('aria-label', L('Choisir la date liturgique 1962', 'Choose 1962 liturgical date', 'Elegir fecha litúrgica 1962'));
    dateInput.addEventListener('change', () => { if (dateInput.value) { state.dateIso = dateInput.value; onRepertoireDirty?.({ bodyOnly: true }); } });
    const todayBtn = el('button', 'missal-today-btn', L('Auj.', 'Today', 'Hoy'));
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = todayIso(); onRepertoireDirty?.({ bodyOnly: true }); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', L('Jour suivant', 'Next day', 'Día siguiente'));
    nextBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, 1); onRepertoireDirty?.({ bodyOnly: true }); });
    dateNav.append(prevBtn, dateInput, todayBtn, nextBtn);
    wrap.appendChild(dateNav);

    const year = Number(state.dateIso.slice(0, 4)) || new Date().getFullYear();
    const [cal, pMap] = await Promise.all([loadMissalYearCal(year), ensureGregPropersMap(), ensureMissal1962Titles()]);
    const dayEntry = cal?.[state.dateIso] || null;
    const firstMass = dayEntry?.m?.[0] || null;
    const rawFeastTitle = firstMass?.t || dayEntry?.t || '';
    const rankNum = Number(dayEntry?.r);
    const rankLabel = rankNum === 1
      ? L('1re classe', '1st class', '1.ª clase')
      : rankNum === 2
        ? L('2e classe', '2nd class', '2.ª clase')
        : rankNum === 3
          ? L('3e classe', '3rd class', '3.ª clase')
          : rankNum === 4
            ? L('4e classe', '4th class', '4.ª clase')
            : (firstMass?.r ? locMissalRank(firstMass.r) : '');

    const feastCard = el('div', 'info-card');
    feastCard.appendChild(el('strong', '', rawFeastTitle ? locMissalTitle(rawFeastTitle) : L('Messe du jour (1962)', 'Mass of the Day (1962)', 'Misa del día (1962)')));
    feastCard.appendChild(el('p', 'field-help', `${formatDateFr(state.dateIso)}${rankLabel ? ` · ${rankLabel}` : ''}`));
    wrap.appendChild(feastCard);

    const chantIds = pMap?.[firstMass?.p || ''];
    if (!chantIds) {
      wrap.appendChild(el('p', 'empty-sub', L(
        'Aucun propre grégorien associé à cette férie. Consultez le Kyriale ou les Hymnes & Antiennes.',
        'No Gregorian proper is associated with this feria. Browse the Kyriale or Hymns & Antiphons.',
        'No hay propio gregoriano asociado a esta feria. Consulta el Kyriale o los Himnos y Antífonas.'
      )));
      return;
    }

    const grid = el('div', 'module-grid');
    const propDefs = [
      ['introit', locFrLabel('Introït')], ['gradual', locFrLabel('Graduel')], ['alleluia', locFrLabel('Alléluia')],
      ['tract', locFrLabel('Trait')], ['sequence', locFrLabel('Séquence')], ['offertory', locFrLabel('Offertoire')], ['communion', locFrLabel('Communion')]
    ].filter(([key]) => Boolean(chantIds[key]));
    const loadedPropers = await Promise.all(
      propDefs.map(async ([key, label]) => ({ label, chant: await loadGregProperChant(chantIds[key]).catch(() => null) }))
    );
    for (const { label, chant } of loadedPropers) {
      if (!chant) continue;
      grid.appendChild(buildGregCardWithPin({
        title: label,
        subtitle: chant.title,
        badge: chant.mode ? locModeBadge(chant.mode) : '',
        pinKey: `greg:proper:${String(chant.id)}`,
        chantId: chant.id,
        onPinToggled: () => onRepertoireDirty?.({ repertoireOnly: true }),
        onOpen: () => {
          catalogScrollY = Math.round(window.scrollY || 0);
          hostCallbacks.onBeforeNav?.();
          state.activeGregChant = { ...chant, frLabel: label, _gregKind: 'proper' };
          hostCallbacks.onPushHistory?.();
          pendingRestoreScrollY = 0;
          renderChants();
        }
      }));
    }
    wrap.appendChild(grid);
    return;
  }

  if (state.gregSub === 'kyriale' && !q) {
    const kyr = await ensureGregKyriale();
    const kyrNote = el('p', 'field-help', L(
      'Sélection des 12 messes les plus usuelles du Kyriale Romanum (I, II, IV, VIII–XII, XV–XVIII), Credo I–IV et Messe des Défunts (hors Ite missa est).',
      'Selection of the 12 most common Kyriale Romanum Masses (I, II, IV, VIII–XII, XV–XVIII), Credo I–IV, and Requiem Mass (Ite missa est not included).',
      'Selección de las 12 misas más usuales del Kyriale Romanum (I, II, IV, VIII–XII, XV–XVIII), Credo I–IV y Misa de Difuntos (sin Ite missa est).'
    ));
    wrap.appendChild(kyrNote);
    for (const grp of kyr.groups || []) {
      const h2 = el('h2', 'missal-section-title');
      h2.style.marginTop = '14px';
      h2.appendChild(el('span', 'music-title-apple', locKyrialeGroupTitle(grp)));
      wrap.appendChild(h2);
      const grid = el('div', 'module-grid');
      for (const it of grp.items || []) {
        const full = kyr.chants?.[it.chantId];
        if (!full) continue;
        const gm = locGregMeta({ ...full, id: it.chantId }, 'kyriale');
        grid.appendChild(buildGregCardWithPin({
          title: gm.frLabel || it.label,
          subtitle: full.source || 'Kyriale Romanum',
          badge: it.mode ? locModeBadge(it.mode) : '',
          pinKey: `greg:kyriale:${it.chantId}`,
          chantId: it.chantId,
          onPinToggled: () => onRepertoireDirty?.({ repertoireOnly: true }),
          onOpen: () => {
            catalogScrollY = Math.round(window.scrollY || 0);
            hostCallbacks.onBeforeNav?.();
            state.activeGregChant = { ...full, id: it.chantId, _gregKind: 'kyriale' };
            hostCallbacks.onPushHistory?.();
            pendingRestoreScrollY = 0;
            renderChants();
          }
        }));
      }
      wrap.appendChild(grid);
    }
    return;
  }

  if (state.gregSub === 'psalmtones' && !q) {
    const pt = await ensureGregPsalmTones();
    const intro = el('div', 'info-card');
    intro.appendChild(el('strong', '', L('Tons psalmodiques romains (Liber Usualis)', 'Roman Psalm Tones (Liber Usualis)', 'Tonos salmódicos romanos (Liber Usualis)')));
    intro.appendChild(el('p', 'field-help', L(
      'Les 8 modes ecclésiastiques, le Tonus Peregrinus et le Tonus in Directum avec médiation, flexe (†), astérisque (*) et terminaison.',
      'The 8 ecclesiastical modes, Tonus Peregrinus and Tonus in Directum with mediation, flex (†), asterisk (*) and termination.',
      'Los 8 modos eclesiásticos, el Tonus Peregrinus y el Tonus in Directum con mediación, flexa (†), asterisco (*) y terminación.'
    )));
    wrap.appendChild(intro);

    const locPsalmTitle = (raw) => {
      const lang = getLanguage();
      if (lang === 'fr') return raw;
      return String(raw || '')
        .replace(/^Ton\s+/i, lang === 'en' ? 'Tone ' : 'Tono ')
        .replace(/\(terminaison\s+([^)]+)\)/i, lang === 'en' ? '(termination $1)' : '(terminación $1)')
        .replace(/\(Ton pèlerin\)/i, lang === 'en' ? '(Pilgrim Tone)' : '(Tono peregrino)')
        .replace(/\(sans reprise\)/i, lang === 'en' ? '(direct psalmody)' : '(salmodia directa)');
    };
    const locPsalmSub = (raw) => {
      const lang = getLanguage();
      if (lang === 'fr') return raw;
      return String(raw || '')
        .replace(/\bMode\b/g, lang === 'en' ? 'Mode' : 'Modo')
        .replace(/authentique/gi, lang === 'en' ? 'authentic' : 'auténtico')
        .replace(/plagal/gi, lang === 'en' ? 'plagal' : 'plagal')
        .replace(/teneur\s+/gi, lang === 'en' ? 'reciting tone ' : 'tenor ')
        .replace(/Double teneur/gi, lang === 'en' ? 'Double reciting tone' : 'Doble tenor')
        .replace(/Psalmodie directe/gi, lang === 'en' ? 'Direct psalmody' : 'Salmodia directa');
    };
    const grid = el('div', 'module-grid');
    for (const c of pt.items || []) {
      grid.appendChild(buildGregCardWithPin({
        title: locPsalmTitle(c.title),
        subtitle: `${locPsalmSub(c.frLabel || c.category || '')} · ${c.source || 'Liber Usualis'}`,
        badge: c.mode ? locModeBadge(c.mode) : '',
        pinKey: `greg:psalmtones:${String(c.id)}`,
        chantId: c.id,
        onPinToggled: () => onRepertoireDirty?.({ repertoireOnly: true }),
        onOpen: () => {
          catalogScrollY = Math.round(window.scrollY || 0);
          hostCallbacks.onBeforeNav?.();
          state.activeGregChant = { ...c, title: locPsalmTitle(c.title), _gregKind: 'psalmtones' };
          hostCallbacks.onPushHistory?.();
          pendingRestoreScrollY = 0;
          renderChants();
        }
      }));
    }
    wrap.appendChild(grid);
    return;
  }

  const [classics, kyr, ptData] = await Promise.all([ensureGregClassics(), ensureGregKyriale(), ensureGregPsalmTones().catch(() => ({ items: [] }))]);
  let items = (classics.items || []).map((c) => ({ ...c, _gregKind: 'classics' }));
  if (q) {
    const kyrItems = Object.entries(kyr.chants || {}).map(([k, v]) => ({ ...v, id: k, _gregKind: 'kyriale' }));
    const ptItems = (ptData?.items || []).map((c) => ({ ...c, _gregKind: 'psalmtones' }));
    items = [...items, ...kyrItems, ...ptItems]
      .filter((c) => {
        const gm = locGregMeta(c, c._gregKind);
        return norm(`${c.title} ${gm.title} ${c.category || ''} ${gm.category || ''} ${c.latin || ''} ${c.frLabel || ''} ${gm.frLabel || ''}`).includes(q);
      });
  }
  if (items.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', L('Aucun chant grégorien trouvé.', 'No Gregorian chant found.', 'No se encontró ningún canto gregoriano.')));
    return;
  }
  const grid = el('div', 'module-grid');
  for (const c of items) {
    const gk = c._gregKind || 'classics';
    const gm = locGregMeta(c, gk);
    grid.appendChild(buildGregCardWithPin({
      title: gm.title || c.title,
      subtitle: `${gm.category || L('Grégorien', 'Gregorian', 'Gregoriano')} · ${c.source || 'Solesmes'}`,
      badge: c.mode ? locModeBadge(c.mode) : '',
      pinKey: `greg:${gk}:${String(c.id)}`,
      chantId: c.id,
      onPinToggled: () => onRepertoireDirty?.({ repertoireOnly: true }),
      onOpen: () => {
        catalogScrollY = Math.round(window.scrollY || 0);
        hostCallbacks.onBeforeNav?.();
        state.activeGregChant = { ...c, _gregKind: gk };
        hostCallbacks.onPushHistory?.();
        pendingRestoreScrollY = 0;
        renderChants();
      }
    }));
  }
  wrap.appendChild(grid);
}

function matchesPolyFilters(w, qTerms) {
  if (state.periodFilter !== 'all' && w.period !== state.periodFilter) return false;
  if (state.composerFilter !== 'all' && w.composerKey !== state.composerFilter) return false;
  if (state.seasonFilter !== 'all' && w.season !== state.seasonFilter) return false;
  if (state.voicingFilter !== 'all') {
    const vc = Number(w.voiceCount) || 4;
    if (state.voicingFilter === '2-3' && vc > 3) return false;
    if (state.voicingFilter === '4' && vc !== 4) return false;
    if (state.voicingFilter === '5-6' && (vc < 5 || vc > 6)) return false;
    if (state.voicingFilter === '7+' && vc < 7) return false;
  }
  if (state.polyGroupBy === 'cycles' && !w.workGroup) return false;
  if (qTerms.length === 0) return true;
  const hay = w._hay || norm(`${w.title} ${w.composer} ${w.collection || ''} ${w.period} ${w.season} ${w.voicing}`);
  return qTerms.every((term) => hay.includes(term));
}

const FEATURED_KEYS = [
  ['all', 'Tous'],
  ['bach', 'J.-S. Bach'],
  ['palestrina', 'Palestrina'],
  ['victoria', 'Victoria'],
  ['byrd', 'Byrd'],
  ['lassus', 'Lasso'],
  ['josquin', 'Josquin'],
  ['schutz', 'Schütz'],
  ['mozart', 'Mozart'],
  ['haydn', 'Haydn'],
  ['handel', 'Handel'],
  ['tallis', 'Tallis'],
  ['morales', 'Morales'],
  ['guerrero', 'Guerrero'],
  ['monteverdi', 'Monteverdi'],
  ['gabrieli', 'Gabrieli'],
  ['mendelssohn', 'Mendelssohn'],
  ['bruckner', 'Bruckner'],
  ['brahms', 'Brahms'],
  ['faure', 'Fauré'],
  ['rheinberger', 'Rheinberger'],
  ['cfranck', 'C. Franck'],
  ['praetorius', 'Praetorius'],
  ['sweelinck', 'Sweelinck'],
  ['purcell', 'Purcell'],
  ['dufay', 'Du Fay']
];

const COLLECTION_PRIORITY = [
  'Requiem en ré mineur (K. 626)',
  'Motet « Jesu, meine Freude » (BWV 227)',
  'Motet « Singet dem Herrn » (BWV 225)',
  'Motet « Der Geist hilft » (BWV 226)',
  'Motet « Fürchte dich nicht » (BWV 228)',
  'Motet « Komm, Jesu, komm » (BWV 229)',
  'Messe en si mineur (BWV 232)',
  'Passion selon saint Matthieu (BWV 244)',
  'Passion selon saint Jean (BWV 245)',
  'Oratorio de Noël (BWV 248)',
  'Magnificat en ré majeur (BWV 243)',
  'Gloria en ré majeur (RV 589)',
  'Requiem (Op. 48)',
  '9 Adventsmotetten (Op. 176)',
  'Deutsche Messe (D. 872)',
  'Stabat Mater (P. 77)',
  'Œuvres sacrées — Giovanni Pierluigi da Palestrina',
  'Œuvres sacrées — Tomás Luis de Victoria',
  'Œuvres sacrées — William Byrd',
  'Œuvres sacrées — Orlando di Lasso',
  'Œuvres sacrées — Josquin des Prez',
  'Œuvres sacrées — Heinrich Schütz',
  'Kleine geistliche Konzerte (SWV 282–337)',
  'Œuvres sacrées — Thomas Tallis',
  'Œuvres sacrées — Anton Bruckner',
  'Œuvres sacrées — Wolfgang Amadeus Mozart',
  'Œuvres sacrées — Gabriel Fauré',
  'Œuvres sacrées — Johannes Brahms',
  'Œuvres sacrées — Felix Mendelssohn',
  'Œuvres sacrées — Josef Rheinberger',
  'Cantus Missae en mi bémol majeur (Op. 109)',
  'Chorals sacrés à 4 voix de Bach (BWV 250–438)'
];

async function renderPolyphonyTab(wrap, onRepertoireDirty) {
  const idx = await ensurePolyIndex();
  const worksAll = idx.works || [];
  const composersAll = idx.composers || [];
  const periodsAll = idx.periods || ['Moyen Âge', 'Renaissance', 'Baroque', 'Classique', 'Romantique', 'Moderne sacré'];
  const seasonsAll = idx.seasons || [];
  const compCountMap = new Map(composersAll.map((c) => [c.key, c]));

  // Conteneur de résultats mis à jour SANS refermer le panneau Filtres ni sauter en haut de page!
  const resultsHost = el('div', 'poly-results-host');

  // Sélecteur d'organisation clair : Collections | Compositeurs | Temps liturgique | Messes & Cycles
  const orgBar = el('div', 'module-pills-scroll poly-org-bar');
  orgBar.setAttribute('role', 'group');
  orgBar.setAttribute('aria-label', L('Classer les polyphonies', 'Group polyphonic works', 'Agrupar polifonías'));
  const orgOpts = [
    { id: 'collections', label: t('chants.groupByCollections') || L('Collections', 'Collections', 'Colecciones') },
    { id: 'composers', label: t('chants.groupByComposers') || L('Compositeurs', 'Composers', 'Compositores') },
    { id: 'seasons', label: t('chants.groupBySeasons') || L('Temps liturgique', 'Liturgical Season', 'Tiempo litúrgico') },
    { id: 'cycles', label: `${t('chants.groupByCycles') || L('Messes & Cycles', 'Masses & Cycles', 'Misas y Ciclos')}${idx.cyclesCount ? ` (${idx.cyclesCount})` : ''}` }
  ];
  const orgBtns = [];
  for (const o of orgOpts) {
    const act = state.polyGroupBy === o.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, o.label);
    b.type = 'button';
    b.dataset.polyGroupBy = o.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.polyGroupBy = o.id;
      state.polyPageLimit = 36;
      hostCallbacks.onReplaceHistory?.();
      orgBtns.forEach(({ btn, id }) => {
        const isA = id === o.id;
        btn.classList.toggle('active', isA);
        btn.setAttribute('aria-pressed', String(isA));
      });
      refreshPolyResultsOnly();
    });
    orgBar.appendChild(b);
    orgBtns.push({ btn: b, id: o.id });
  }
  wrap.appendChild(orgBar);

  // Tous les filtres Polyphonie rassemblés derrière un bouton Filtres discret, fermé par défaut
  const filterContent = el('div', 'poly-filter-drawer-stack');

  const voiceOpts = [
    ['all', locVoicing('Toutes voix')],
    ['2-3', locVoicing('2–3 voix')],
    ['4', locVoicing('4 voix (SATB)')],
    ['5-6', locVoicing('5–6 voix')],
    ['7+', locVoicing('7+ voix / Double chœur')]
  ];

  const getActiveFilterSummary = () => {
    const parts = [];
    if (state.periodFilter !== 'all') parts.push(locPeriod(state.periodFilter));
    if (state.composerFilter !== 'all') {
      const cm = compCountMap.get(state.composerFilter);
      parts.push(cm ? cm.name.split('(')[0].trim() : state.composerFilter);
    }
    if (state.seasonFilter !== 'all') parts.push(locSeason(state.seasonFilter));
    if (state.voicingFilter !== 'all') {
      const vo = voiceOpts.find((x) => x[0] === state.voicingFilter);
      if (vo) parts.push(vo[1]);
    }
    return parts.join(' · ');
  };

  let polyFilterBar = null;
  const syncFilterSummaryBadge = () => {
    polyFilterBar?.setActiveSummary?.(getActiveFilterSummary());
  };

  // 1. Filtre Époque
  const periodPills = el('div', 'module-pills-scroll');
  periodPills.setAttribute('role', 'group');
  periodPills.setAttribute('aria-label', L('Filtrer par époque', 'Filter by era', 'Filtrar por época'));
  for (const p of ['all', ...periodsAll]) {
    const act = state.periodFilter === p;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, p === 'all' ? L('Toutes époques', 'All eras', 'Todas las épocas') : locPeriod(p));
    b.type = 'button';
    b.dataset.polyPeriod = p;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.periodFilter = p;
      state.polyPageLimit = 36;
      periodPills.querySelectorAll('[data-poly-period]').forEach((x) => {
        const a = x.dataset.polyPeriod === p;
        x.classList.toggle('active', a);
        x.setAttribute('aria-pressed', String(a));
      });
      syncFilterSummaryBadge();
      refreshPolyResultsOnly();
    });
    periodPills.appendChild(b);
  }

  // 2. Filtre Compositeurs majeurs + sélecteur complet
  const compPills = el('div', 'module-pills-scroll');
  compPills.setAttribute('role', 'group');
  compPills.setAttribute('aria-label', L('Compositeurs majeurs', 'Major composers', 'Compositores principales'));
  const compSelect = el('select', 'poly-composer-select');
  compSelect.setAttribute('aria-label', L('Choisir parmi tous les compositeurs', 'Choose from all composers', 'Elegir entre todos los compositores'));
  const optAll = el('option', '', L(`Tous les compositeurs (${composersAll.length})`, `All composers (${composersAll.length})`, `Todos los compositores (${composersAll.length})`));
  optAll.value = 'all';
  compSelect.appendChild(optAll);
  for (const c of composersAll) {
    const opt = el('option', '', `${c.name} (${c.count})`);
    opt.value = c.key;
    if (c.key === state.composerFilter) opt.selected = true;
    compSelect.appendChild(opt);
  }
  const syncComposerFilterUi = (ck) => {
    state.composerFilter = ck || 'all';
    state.polyPageLimit = 36;
    compSelect.value = state.composerFilter;
    compPills.querySelectorAll('[data-poly-comp]').forEach((x) => {
      const a = x.dataset.polyComp === state.composerFilter;
      x.classList.toggle('active', a);
      x.setAttribute('aria-pressed', String(a));
    });
    syncFilterSummaryBadge();
    refreshPolyResultsOnly();
  };
  for (const [ck, shortLbl] of FEATURED_KEYS) {
    if (ck !== 'all' && !compCountMap.has(ck)) continue;
    const act = state.composerFilter === ck;
    const cnt = ck === 'all' ? worksAll.length : compCountMap.get(ck).count;
    const lblText = ck === 'all' ? L('Tous', 'All', 'Todos') : shortLbl;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, `${lblText} (${cnt})`);
    b.type = 'button';
    b.dataset.polyComp = ck;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => syncComposerFilterUi(ck));
    compPills.appendChild(b);
  }
  compSelect.addEventListener('change', () => syncComposerFilterUi(compSelect.value));

  // 3. Filtre Temps liturgique
  const seasonPills = el('div', 'module-pills-scroll');
  seasonPills.setAttribute('role', 'group');
  seasonPills.setAttribute('aria-label', L('Filtrer par temps liturgique', 'Filter by liturgical season', 'Filtrar por tiempo litúrgico'));
  for (const s of ['all', ...seasonsAll]) {
    const act = state.seasonFilter === s;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s === 'all' ? L('Tous les temps', 'All seasons', 'Todos los tiempos') : locSeason(s));
    b.type = 'button';
    b.dataset.polySeason = s;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.seasonFilter = s;
      state.polyPageLimit = 36;
      seasonPills.querySelectorAll('[data-poly-season]').forEach((x) => {
        const a = x.dataset.polySeason === s;
        x.classList.toggle('active', a);
        x.setAttribute('aria-pressed', String(a));
      });
      syncFilterSummaryBadge();
      refreshPolyResultsOnly();
    });
    seasonPills.appendChild(b);
  }

  // 4. Filtre Effectif vocal
  const voicePills = el('div', 'module-pills-scroll');
  voicePills.setAttribute('role', 'group');
  voicePills.setAttribute('aria-label', L('Filtrer par nombre de voix', 'Filter by voice count', 'Filtrar por número de voces'));
  for (const [vk, vlbl] of voiceOpts) {
    const act = state.voicingFilter === vk;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, vlbl);
    b.type = 'button';
    b.dataset.polyVoicing = vk;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.voicingFilter = vk;
      state.polyPageLimit = 36;
      voicePills.querySelectorAll('[data-poly-voicing]').forEach((x) => {
        const a = x.dataset.polyVoicing === vk;
        x.classList.toggle('active', a);
        x.setAttribute('aria-pressed', String(a));
      });
      syncFilterSummaryBadge();
      refreshPolyResultsOnly();
    });
    voicePills.appendChild(b);
  }

  // Bouton Réinitialiser les filtres
  const resetFiltersBtn = el('button', 'missal-jump-chip', L('Réinitialiser les filtres', 'Reset filters', 'Restablecer filtros'));
  resetFiltersBtn.type = 'button';
  resetFiltersBtn.addEventListener('click', () => {
    state.periodFilter = 'all';
    state.composerFilter = 'all';
    state.seasonFilter = 'all';
    state.voicingFilter = 'all';
    state.polyPageLimit = 36;
    periodPills.querySelectorAll('[data-poly-period]').forEach((x) => {
      const a = x.dataset.polyPeriod === 'all';
      x.classList.toggle('active', a);
      x.setAttribute('aria-pressed', String(a));
    });
    seasonPills.querySelectorAll('[data-poly-season]').forEach((x) => {
      const a = x.dataset.polySeason === 'all';
      x.classList.toggle('active', a);
      x.setAttribute('aria-pressed', String(a));
    });
    voicePills.querySelectorAll('[data-poly-voicing]').forEach((x) => {
      const a = x.dataset.polyVoicing === 'all';
      x.classList.toggle('active', a);
      x.setAttribute('aria-pressed', String(a));
    });
    syncComposerFilterUi('all');
  });

  filterContent.append(
    el('span', 'collapsible-filter-group-label', L('Époque', 'Era', 'Época')),
    periodPills,
    el('span', 'collapsible-filter-group-label', L('Compositeurs', 'Composers', 'Compositores')),
    compPills,
    compSelect,
    el('span', 'collapsible-filter-group-label', L('Temps liturgique', 'Liturgical season', 'Tiempo litúrgico')),
    seasonPills,
    el('span', 'collapsible-filter-group-label', L('Effectif vocal', 'Voicing', 'Efectivo vocal')),
    voicePills,
    resetFiltersBtn
  );

  polyFilterBar = createCollapsibleFilterBar({
    label: L('Filtres', 'Filters', 'Filtros'),
    activeSummary: getActiveFilterSummary(),
    contentEl: filterContent
  });
  wrap.appendChild(polyFilterBar.wrap);
  wrap.appendChild(resultsHost);

  const openWorkCard = async (w) => {
    const seq = ++openWorkSeq;
    try {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      const full = await loadPolyWork(w.id);
      if (seq !== openWorkSeq || $('view-chants')?.classList.contains('hidden')) return;
      state.activePolyWork = full;
      state.polyLoop = false;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      state.polyTempoOpen = false;
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderChants();
    } catch (err) {
      if (seq !== openWorkSeq) return;
      hostCallbacks.showToast?.(err?.message || L('Partition indisponible hors connexion.', 'Score unavailable offline.', 'Partitura no disponible sin conexión.'));
    }
  };

  const locComposer = (name) => {
    if (String(name || '') === 'Maître anonyme (Tradition sacrée)') {
      return L('Maître anonyme (Tradition sacrée)', 'Anonymous Master (Sacred Tradition)', 'Maestro anónimo (Tradición sacra)');
    }
    return name || '';
  };

  const buildWorkCard = (w) => {
    const shell = el('div', 'chant-card-shell');
    const card = el('button', 'module-card-btn chant-card-with-pin');
    card.type = 'button';
    card.dataset.polyWork = w.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title music-title-apple', w.title));
    head.appendChild(el('span', 'missal-badge-pill', locVoiceCount(w.voiceCount)));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${locComposer(w.composer)} · ${locSeason(w.season)} · ~${formatSec(w.durationSec)}`));
    card.addEventListener('click', () => openWorkCard(w));

    const pinBtn = makePinButton({
      pinKey: `poly:${w.id}`,
      title: w.title,
      compact: true,
      onToggled: () => onRepertoireDirty?.({ repertoireOnly: true })
    });
    shell.append(card, pinBtn);
    return shell;
  };

  const populateGroupGrid = (grid, items, isSearch) => {
    if (grid.dataset.rendered === '1') return;
    grid.dataset.rendered = '1';
    const INITIAL_SHOW = isSearch ? 80 : 30;
    const slice = items.slice(0, INITIAL_SHOW);
    for (const w of slice) grid.appendChild(buildWorkCard(w));
    if (items.length > INITIAL_SHOW) {
      const rem = items.length - INITIAL_SHOW;
      const moreBtn = el('button', 'btn-outline-ios poly-load-more-btn', L(
        `Afficher les ${rem} autres œuvres de cette section`,
        `Show ${rem} more works in this section`,
        `Mostrar ${rem} obras más en esta sección`
      ));
      moreBtn.type = 'button';
      moreBtn.addEventListener('click', () => {
        moreBtn.remove();
        for (const w of items.slice(INITIAL_SHOW)) grid.appendChild(buildWorkCard(w));
      });
      grid.appendChild(moreBtn);
    }
  };

  function refreshPolyResultsOnly() {
    const q = norm(state.searchQuery);
    const qTerms = q ? q.split(/\s+/).filter(Boolean) : [];
    const filtered = worksAll.filter((w) => matchesPolyFilters(w, qTerms));

    const out = document.createDocumentFragment();
    const activeSum = getActiveFilterSummary();
    const locN = filtered.length.toLocaleString(getLocaleCode());
    const totN = worksAll.length.toLocaleString(getLocaleCode());
    const metaLine = el('p', 'poly-catalog-meta',
      L(
        `${locN} œuvre${filtered.length > 1 ? 's' : ''} unique${filtered.length > 1 ? 's' : ''} vérifiée${filtered.length > 1 ? 's' : ''}`
          + (activeSum || q || state.polyGroupBy === 'cycles'
            ? ` (sur ${totN})`
            : ` · ${composersAll.length} compositeurs · voix séparées & paroles alignées`),
        `${locN} verified unique work${filtered.length > 1 ? 's' : ''}`
          + (activeSum || q || state.polyGroupBy === 'cycles'
            ? ` (of ${totN})`
            : ` · ${composersAll.length} composers · separate voices & aligned lyrics`),
        `${locN} obra${filtered.length > 1 ? 's' : ''} única${filtered.length > 1 ? 's' : ''} verificada${filtered.length > 1 ? 's' : ''}`
          + (activeSum || q || state.polyGroupBy === 'cycles'
            ? ` (de ${totN})`
            : ` · ${composersAll.length} compositores · voces separadas y letra alineada`)
      )
    );
    out.appendChild(metaLine);

    if (filtered.length === 0) {
      out.appendChild(el('p', 'empty-sub', L(
        'Aucune œuvre polyphonique trouvée pour ces critères.',
        'No polyphonic work found matching these criteria.',
        'No se encontró ninguna obra polifónica con estos criterios.'
      )));
      resultsHost.replaceChildren(out);
      return;
    }

    const groups = new Map();
    const groupDisplayName = new Map();
    const groupSortCanonical = new Map();
    for (const w of filtered) {
      let gKey = '';
      let gLabel = '';
      let gCanon = '';
      if (state.polyGroupBy === 'composers') {
        gKey = w.composer || 'Maître anonyme (Tradition sacrée)';
        gCanon = gKey;
        gLabel = locCollectionName(gKey);
      } else if (state.polyGroupBy === 'seasons') {
        gKey = w.season || 'Psaumes & Motets';
        gCanon = gKey;
        gLabel = locSeason(gKey);
      } else if (state.polyGroupBy === 'cycles') {
        const compShort = String(w.composer || '').split('(')[0].trim();
        gKey = w.workGroup || `${w.collection}::${w.composerKey || w.composer || ''}`;
        gCanon = compShort ? `${w.collection} — ${compShort}` : (w.collection || '');
        gLabel = compShort ? `${locCollectionName(w.collection)} — ${compShort}` : locCollectionName(w.collection);
      } else {
        gKey = w.collection || w.composer || 'Polyphonie sacrée';
        gCanon = gKey;
        gLabel = locCollectionName(gKey);
      }
      if (!groups.has(gKey)) {
        groups.set(gKey, []);
        groupDisplayName.set(gKey, gLabel);
        groupSortCanonical.set(gKey, gCanon);
      }
      groups.get(gKey).push(w);
    }

    const orderedGroups = Array.from(groups.entries())
      .map(([gKey, list]) => [
        groupDisplayName.get(gKey) || gKey,
        state.polyGroupBy === 'cycles' ? sortMovements(list) : list,
        groupSortCanonical.get(gKey) || gKey
      ])
      .sort(([a, la, ca], [b, lb, cb]) => {
        if (state.polyGroupBy === 'seasons') {
          const sa = seasonsAll.indexOf(ca);
          const sb = seasonsAll.indexOf(cb);
          if (sa !== -1 && sb !== -1) return sa - sb;
        }
        if (state.polyGroupBy === 'collections' || state.polyGroupBy === 'cycles') {
          const findPrio = (lbl) => {
            const exact = COLLECTION_PRIORITY.indexOf(lbl);
            if (exact !== -1) return exact;
            return COLLECTION_PRIORITY.indexOf(lbl.split(' — ')[0]);
          };
          const ia = findPrio(ca);
          const ib = findPrio(cb);
          if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
        }
        if (lb.length !== la.length && !q) return lb.length - la.length;
        return a.localeCompare(b, getLanguage());
      });

    const groupsContainer = el('div', 'poly-groups-stack');
    let renderedGroupsCount = 0;

    const appendGroupSlice = (fromIdx, toIdx) => {
      const slice = orderedGroups.slice(fromIdx, toIdx);
      for (let i = 0; i < slice.length; i++) {
        const [gName, items] = slice[i];
        const absIdx = fromIdx + i;
        const persistKey = `${state.polyGroupBy}::${gName}`;
        const det = el('details', 'poly-collection-group');
        const shouldOpen = state.openGroups.has(persistKey) || (Boolean(q) && absIdx < 6) || orderedGroups.length <= 2 || absIdx < 2;
        if (shouldOpen) det.open = true;

        const sum = el('summary', 'poly-collection-summary');
        const badgeTxt = state.polyGroupBy === 'cycles' ? L(`${items.length} mouv.`, `${items.length} mov.`, `${items.length} mov.`) : `${items.length}`;
        sum.append(
          el('span', 'poly-collection-title music-title-apple', gName),
          el('span', 'missal-badge-pill', badgeTxt)
        );
        det.appendChild(sum);

        const grid = el('div', 'module-grid poly-collection-grid');
        if (shouldOpen) {
          populateGroupGrid(grid, items, Boolean(q));
        }
        det.addEventListener('toggle', () => {
          if (det.open) {
            state.openGroups.add(persistKey);
            populateGroupGrid(grid, items, Boolean(q));
          } else {
            state.openGroups.delete(persistKey);
          }
        });
        det.appendChild(grid);
        groupsContainer.appendChild(det);
      }
      renderedGroupsCount = Math.min(orderedGroups.length, toIdx);
    };

    appendGroupSlice(0, state.polyPageLimit);
    out.appendChild(groupsContainer);

    if (orderedGroups.length > renderedGroupsCount) {
      const remTxt = (n) => L(
        `Afficher plus de sections (${n} restantes)`,
        `Show more sections (${n} remaining)`,
        `Mostrar más secciones (${n} restantes)`
      );
      const loadMoreColls = el('button', 'btn-outline-ios poly-load-more-btn', remTxt(orderedGroups.length - renderedGroupsCount));
      loadMoreColls.type = 'button';
      loadMoreColls.addEventListener('click', () => {
        const nextEnd = renderedGroupsCount + 48;
        state.polyPageLimit = nextEnd;
        appendGroupSlice(renderedGroupsCount, nextEnd);
        if (renderedGroupsCount >= orderedGroups.length) {
          loadMoreColls.remove();
        } else {
          loadMoreColls.textContent = remTxt(orderedGroups.length - renderedGroupsCount);
        }
      });
      out.appendChild(loadMoreColls);
    }

    resultsHost.replaceChildren(out);
  }

  refreshPolyResultsOnly();
  return { refreshPolyResultsOnly };
}

let renderChantsSeq = 0;

async function renderChants() {
  const container = $('chants-content');
  if (!container) return;
  const rSeq = ++renderChantsSeq;

  if (!container.childElementCount) {
    const loadingBox = el('div', 'ios-card lp-loading-card');
    loadingBox.appendChild(el('p', 'empty-sub', L('Chargement des chants sacrés…', 'Loading sacred chants…', 'Cargando los cantos sagrados…')));
    container.replaceChildren(loadingBox);
  }

  await ensureChantsMeta();
  if (rSeq !== renderChantsSeq || $('view-chants')?.classList.contains('hidden')) return;

  if (state.activeGregChant) {
    try {
      renderGregorianDetail(container, state.activeGregChant);
    } catch (err) {
      recordError('chants.gregorian', err, { view: 'chants', fatal: true });
      cleanupScoreBindings();
      setScoreChromeMode(false);
      state.activeGregChant = null;
      throw err;
    }
    return;
  }
  if (state.activePolyWork) {
    try {
      renderPolyphonyDetail(container, state.activePolyWork);
    } catch (err) {
      recordError('chants.polyphony', err, { view: 'chants', fatal: true });
      cleanupScoreBindings();
      setScoreChromeMode(false);
      state.activePolyWork = null;
      throw err;
    }
    return;
  }

  cleanupScoreBindings();
  audioEngine.stop();
  setScoreChromeMode(false);
  updateChantsBackLabel();
  const frag = document.createDocumentFragment();

  // Encadré titre Chants sacrés : strictement le titre
  const hero = el('div', 'lp-header-block module-hero-card chants-title-only-card');
  hero.appendChild(el('h1', 'prayer-cover-title', t('chants.title') || L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados')));
  frag.appendChild(hero);

  // Section dédiée « Mon répertoire actuel » (épinglés)
  const repertoireHost = el('div', 'chant-repertoire-host');
  frag.appendChild(repertoireHost);

  const mainTabs = el('div', 'module-pills-scroll');
  mainTabs.setAttribute('role', 'group');
  mainTabs.setAttribute('aria-label', L('Catégories de chants sacrés', 'Sacred chant categories', 'Categorías de cantos sagrados'));
  [
    { id: 'gregorian', label: `♪ ${t('chants.gregorian') || L('Grégorien 1962', 'Gregorian 1962', 'Gregoriano 1962')}` },
    { id: 'polyphony', label: `♫ ${t('chants.polyphony') || L('Polyphonie sacrée (SATB)', 'Sacred Polyphony (SATB)', 'Polifonía sacra (SATB)')}` }
  ].forEach((tabObj) => {
    const act = state.tab === tabObj.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, tabObj.label);
    b.type = 'button';
    b.dataset.chantsTab = tabObj.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      if (state.tab !== tabObj.id) {
        state.tab = tabObj.id;
        state.searchQuery = '';
      }
      hostCallbacks.onReplaceHistory?.();
      renderChants();
    });
    mainTabs.appendChild(b);
  });
  frag.appendChild(mainTabs);

  const searchRow = el('div', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = state.tab === 'gregorian'
    ? L('Chercher un chant grégorien…', 'Search a Gregorian chant…', 'Buscar un canto gregoriano…')
    : L('Chercher une œuvre, un compositeur ou un temps…', 'Search a work, composer, or season…', 'Buscar una obra, compositor o tiempo…');
  input.setAttribute('aria-label', L('Rechercher dans les chants sacrés', 'Search sacred chants', 'Buscar en los cantos sagrados'));
  input.value = state.searchQuery;
  const bodyWrap = el('div', '');
  let polyController = null;

  const refreshRepertoire = () => renderMyRepertoireSection(repertoireHost, () => {
    refreshRepertoire();
    // Synchronise aussi l'état visuel des boutons épingles visibles dans la liste
    const pinnedSet = new Set(getPinnedChantKeys());
    bodyWrap.querySelectorAll('[data-chant-pin]').forEach((btn) => {
      const k = btn.dataset.chantPin;
      const isP = pinnedSet.has(k);
      const pinTip = isP ? (t('chants.unpin') || L('Retirer du répertoire', 'Remove from repertoire', 'Quitar del repertorio')) : (t('chants.pin') || L('Épingler', 'Pin', 'Fijar'));
      btn.classList.toggle('is-pinned', isP);
      btn.setAttribute('aria-pressed', String(isP));
      btn.setAttribute('aria-label', pinTip);
      btn.title = pinTip;
      btn.replaceChildren(makeIconSvg('pin', isP));
    });
  });

  const refreshBodyOnly = async () => {
    const seq = ++listRenderSeq;
    if (!bodyWrap.childElementCount) {
      const waitBox = el('div', 'ios-card lp-loading-card');
      waitBox.appendChild(el('p', 'empty-sub', L('Chargement du répertoire…', 'Loading repertoire…', 'Cargando el repertorio…')));
      bodyWrap.replaceChildren(waitBox);
    }
    const temp = document.createDocumentFragment();
    const holder = el('div', '');
    polyController = null;
    try {
      const onDirty = ({ repertoireOnly = false, bodyOnly = false } = {}) => {
        if (repertoireOnly) refreshRepertoire();
        if (bodyOnly) refreshBodyOnly();
      };
      if (state.tab === 'gregorian') {
        await renderGregorianTab(holder, onDirty);
      } else {
        polyController = await renderPolyphonyTab(holder, onDirty);
      }
      if (seq !== listRenderSeq) return;
      while (holder.firstChild) temp.appendChild(holder.firstChild);
      bodyWrap.replaceChildren(temp);
    } catch (err) {
      if (seq !== listRenderSeq) return;
      const box = el('div', 'info-card');
      box.appendChild(el('strong', '', L('Répertoire indisponible hors connexion', 'Repertoire unavailable offline', 'Repertorio no disponible sin conexión')));
      box.appendChild(el('p', 'field-help', err?.message || L('Connectez-vous ou utilisez le Mode avion ci-dessous.', 'Connect to the Internet or use Airplane Mode below.', 'Conéctate o usa el Modo avión abajo.')));
      bodyWrap.replaceChildren(box);
    }
  };

  // Debounce 150 ms + rafraîchissement chirurgical sans détruire le panneau Filtres!
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      if (state.tab === 'polyphony' && polyController?.refreshPolyResultsOnly) {
        polyController.refreshPolyResultsOnly();
      } else {
        refreshBodyOnly();
      }
    }, 150);
  });
  searchRow.appendChild(input);
  frag.appendChild(searchRow);
  frag.appendChild(bodyWrap);

  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', L(
    'Mode avion : télécharger le répertoire hors ligne',
    'Airplane mode: download repertoire for offline use',
    'Modo avión: descargar el repertorio sin conexión'
  ));
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllChantsOffline(dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
  await Promise.all([refreshRepertoire(), refreshBodyOnly()]);
  applyScrollRestore(0);
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-chants-back')?.addEventListener('click', () => {
    cleanupScoreBindings();
    audioEngine.stop();
    if (hostCallbacks.directReturn && (state.activeGregChant || state.activePolyWork)) {
      state.activeGregChant = null;
      state.activePolyWork = null;
      hostCallbacks.onExit?.();
      return;
    }
    if (state.activeGregChant || state.activePolyWork) {
      if (typeof hostCallbacks.onBack === 'function' && hostCallbacks.onBack()) {
        return;
      }
      state.activeGregChant = null;
      state.activePolyWork = null;
      pendingRestoreScrollY = catalogScrollY || 0;
      hostCallbacks.onReplaceHistory?.();
      renderChants();
    } else {
      hostCallbacks.onExit?.();
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    const viewEl = $('view-chants');
    if (viewEl && !viewEl.classList.contains('hidden')) {
      renderChants();
    } else {
      updateChantsBackLabel();
    }
  });
}

let openChantsSeq = 0;

export async function openChants(opts = {}) {
  const myOpenSeq = ++openChantsSeq;
  // Couper l'audio IMMÉDIATEMENT avant tout await réseau (y compris saut chant → chant via recherche globale)
  audioEngine.stop();
  const initialHost = $('chants-content');
  if (initialHost && !initialHost.childElementCount) {
    const waitCard = el('div', 'ios-card lp-loading-card');
    waitCard.appendChild(el('p', 'empty-sub', L('Ouverture des chants sacrés…', 'Opening sacred chants…', 'Abriendo los cantos sagrados…')));
    initialHost.replaceChildren(waitCard);
  }
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBack: opts.onBack !== undefined ? opts.onBack : hostCallbacks.onBack,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    onPinnedChanged: opts.onPinnedChanged || hostCallbacks.onPinnedChanged,
    showToast: opts.showToast || hostCallbacks.showToast,
    directReturn: Boolean(opts.directReturn && (opts.initialPolyWorkId || opts.initialGregChantId)),
    returnLabel: opts.returnLabel || ''
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;

  if (!state.dateIso) state.dateIso = todayIso();
  if (opts.historySubState) {
    audioEngine.stop();
    const sub = opts.historySubState;
    if (sub.tab === 'polyphony' || sub.tab === 'gregorian') state.tab = sub.tab;
    if (sub.gregSub) state.gregSub = sub.gregSub;
    if (sub.polyGroupBy) state.polyGroupBy = sub.polyGroupBy;
    if (sub.activePolyId) {
      state.activeGregChant = null;
      try {
        await ensurePolyIndex();
        const loaded = await loadPolyWork(sub.activePolyId);
        if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
        state.activePolyWork = loaded;
      } catch {
        state.activePolyWork = null;
      }
    } else if (sub.activeGregId) {
      state.activePolyWork = null;
      try {
        const [classics, kyr, ptData] = await Promise.all([ensureGregClassics(), ensureGregKyriale(), ensureGregPsalmTones().catch(() => ({ items: [] }))]);
        const cid = String(sub.activeGregId);
        let found = null;
        let foundKind = sub.activeGregKind || '';
        const classicHit = (classics.items || []).find((c) => String(c.id) === cid);
        const ptHit = (ptData?.items || []).find((c) => String(c.id) === cid);
        if (classicHit) {
          found = classicHit;
          foundKind = foundKind || 'classics';
        } else if (ptHit) {
          found = ptHit;
          foundKind = foundKind || 'psalmtones';
        } else if (kyr.chants?.[cid]) {
          found = { ...kyr.chants[cid], id: cid };
          foundKind = foundKind || 'kyriale';
        } else {
          const kyrEntry = Object.entries(kyr.chants || {}).find(([, v]) => String(v.id) === cid);
          if (kyrEntry) {
            found = { ...kyrEntry[1], id: kyrEntry[0] };
            foundKind = foundKind || 'kyriale';
          }
        }
        if (!found && /^\d+$/.test(cid)) {
          found = await loadGregProperChant(cid);
          foundKind = 'proper';
        }
        if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
        state.activeGregChant = found ? { ...found, _gregKind: foundKind || 'classics' } : null;
      } catch {
        state.activeGregChant = null;
      }
    } else {
      state.activeGregChant = null;
      state.activePolyWork = null;
    }
    if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
    await renderChants();
    return;
  }
  if (opts.initialDateIso) {
    state.dateIso = opts.initialDateIso;
    state.tab = 'gregorian';
    state.gregSub = 'day';
    state.activeGregChant = null;
    state.activePolyWork = null;
  }
  if (opts.initialTab === 'polyphony' || opts.initialTab === 'gregorian') {
    state.tab = opts.initialTab;
    state.activeGregChant = null;
    state.activePolyWork = null;
  }
  if (opts.deepLinkChant) {
    const raw = String(opts.deepLinkChant || '').trim();
    if (raw.startsWith('greg:')) {
      const parts = raw.split(':');
      const gKind = parts[1] || 'classics';
      const gid = parts.slice(2).join(':');
      state.tab = 'gregorian';
      state.activePolyWork = null;
      try {
        if (gKind === 'proper') {
          const pr = await loadGregProperChant(gid);
          state.activeGregChant = pr ? { ...pr, _gregKind: 'proper' } : null;
        } else if (gKind === 'psalmtones') {
          const pt = await ensureGregPsalmTones();
          const hit = (pt.items || []).find((c) => String(c.id) === gid) || null;
          state.activeGregChant = hit ? { ...hit, _gregKind: 'psalmtones' } : null;
        } else {
          const [classics, kyr, pt] = await Promise.all([ensureGregClassics(), ensureGregKyriale(), ensureGregPsalmTones().catch(() => ({ items: [] }))]);
          const found = (classics.items || []).find((c) => String(c.id) === gid)
            || (pt?.items || []).find((c) => String(c.id) === gid)
            || (kyr.chants?.[gid] ? { ...kyr.chants[gid], id: gid } : null)
            || Object.values(kyr.chants || {}).find((c) => String(c.id) === gid)
            || null;
          state.activeGregChant = found ? { ...found, id: found.id || gid, _gregKind: gKind } : null;
        }
      } catch {
        state.activeGregChant = null;
      }
      if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
      if (!state.activeGregChant) {
        hostCallbacks.showToast?.(L('Partition introuvable.', 'Score not found.', 'Partitura no encontrada.'));
      }
      await renderChants();
      return;
    }
    const workId = raw.startsWith('poly:') ? raw.slice(5) : raw;
    state.tab = 'polyphony';
    state.activeGregChant = null;
    try {
      await ensurePolyIndex();
      state.activePolyWork = await loadPolyWork(workId);
      state.polyLoop = false;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      state.polyTempoOpen = false;
    } catch {
      state.activePolyWork = null;
    }
    if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
    if (!state.activePolyWork) {
      hostCallbacks.showToast?.(L('Partition introuvable.', 'Score not found.', 'Partitura no encontrada.'));
    }
    await renderChants();
    return;
  }
  if (opts.initialPolyWorkId) {
    state.tab = 'polyphony';
    state.activeGregChant = null;
    try {
      await ensurePolyIndex();
      state.activePolyWork = await loadPolyWork(opts.initialPolyWorkId);
      state.polyLoop = false;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
    } catch {
      state.activePolyWork = null;
    }
    if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
  } else if (opts.initialGregChantId) {
    state.tab = 'gregorian';
    state.activePolyWork = null;
    try {
      const [classics, kyr, pt] = await Promise.all([ensureGregClassics(), ensureGregKyriale(), ensureGregPsalmTones().catch(() => ({ items: [] }))]);
      if (myOpenSeq !== openChantsSeq || $('view-chants')?.classList.contains('hidden')) return;
      const cid = String(opts.initialGregChantId);
      const classicHit = (classics.items || []).find((c) => String(c.id) === cid);
      const ptHit = (pt?.items || []).find((c) => String(c.id) === cid);
      let found = null;
      if (classicHit) {
        found = { ...classicHit, _gregKind: 'classics' };
      } else if (ptHit) {
        found = { ...ptHit, _gregKind: 'psalmtones' };
      } else if (kyr.chants?.[cid]) {
        found = { ...kyr.chants[cid], id: cid, _gregKind: 'kyriale' };
      } else {
        const kyrEntry = Object.entries(kyr.chants || {}).find(([, v]) => String(v.id) === cid);
        if (kyrEntry) found = { ...kyrEntry[1], id: kyrEntry[0], _gregKind: 'kyriale' };
      }
      state.activeGregChant = found;
    } catch {
      state.activeGregChant = null;
    }
  } else if (opts.initialQuery) {
    const q = String(opts.initialQuery);
    state.searchQuery = q;
    state.activeGregChant = null;
    state.activePolyWork = null;
    if (/palestrina|victoria|josquin|bach|mozart|tallis|byrd|lasso|lassus|schutz|schuetz|bruckner|brahms|faure|handel|haydn|mendelssohn|monteverdi|rheinberger|allegri|lotti|gabrieli|morales|guerrero|purcell|praetorius|sweelinck|dufay|ockeghem|pergolesi|vivaldi|schubert|franck|polyphonie|motet|requiem|missa|messe/i.test(q)) {
      state.tab = 'polyphony';
    } else {
      state.tab = 'gregorian';
      state.gregSub = 'classics';
    }
  }

  await renderChants();
}
