/* =========================================================
   MODULE 5 : CHANTS SACRÉS (GRÉGORIEN 1962 & POLYPHONIE SATB)
   - Partition mise en valeur dès l'ouverture (85 % de l'écran)
   - Défilement automatique fluide + illumination temps réel des notes jouées
   - Barre de lecture compacte iOS 26 Liquid Glass dockée en bas
     + Popover Mixeur SATB (Tutti / Ma voix + / Solo / sliders / diapason)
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

const GREG_INDEX_URL = './data/chants/gregorian/index.json';
const GREG_KYRIALE_URL = './data/chants/gregorian/kyriale.json';
const GREG_CLASSICS_URL = './data/chants/gregorian/classics.json';
const GREG_PROPERS_MAP_URL = './data/chants/gregorian/propers-map.json';
const POLY_INDEX_URL = './data/chants/polyphony/index.json';

const audioEngine = new ChantAudioEngine();

let gregIndexCache = null;
let gregKyrialeCache = null;
let gregClassicsCache = null;
let gregPropersMapCache = null;
const gregBucketCache = new Map();
const missalCalCache = new Map();

let polyIndexCache = null;
let polyMetaById = null;
const polyWorkCache = new Map();
const polyPackCache = new Map();
const polyPackPromises = new Map();

let initialized = false;
let listRenderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  showToast: () => {}
};

let catalogScrollY = 0;
let pendingRestoreScrollY = null;

export function getChantsHistoryState() {
  return {
    tab: state.tab,
    gregSub: state.gregSub,
    activePolyId: state.activePolyWork?.id || '',
    activeGregId: state.activeGregChant ? String(state.activeGregChant.id || '') : ''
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

function setScoreChromeMode(isOpen) {
  if (typeof document === 'undefined') return;
  document.body.classList.toggle('is-chant-score-open', Boolean(isOpen));
  const bottomBar = document.getElementById('bottom-tab-bar');
  if (bottomBar) {
    if (isOpen) bottomBar.setAttribute('aria-hidden', 'true');
    else bottomBar.removeAttribute('aria-hidden');
  }
}

export function stopChantsAudio() {
  audioEngine.releaseResources();
  setScoreChromeMode(false);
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
  dateIso: '',
  searchQuery: '',
  periodFilter: 'all',
  composerFilter: 'all',
  seasonFilter: 'all',
  voicingFilter: 'all',
  polyPageLimit: 36,
  activeGregChant: null,
  activePolyWork: null,
  polyMode: 'tutti', // 'tutti' | 'solo' | 'boost'
  polyFocusVoice: '',
  polyBpm: null,
  polyLoop: false,
  polyMixerOpen: false,
  polyTempoOpen: false,
  gregBpm: null,
  gregTempoOpen: false
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function makeIconSvg(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '17');
  svg.setAttribute('height', '17');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', kind === 'play' || kind === 'pause' || kind === 'stop' ? 'currentColor' : 'none');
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
  }
  return svg;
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
      await navigator.share({ title: `${title} — Ma prière quotidienne`, text, url });
      hostCallbacks.showToast?.('Partition partagée ✓');
      return url;
    } catch (err) {
      if (err?.name === 'AbortError') return url;
    }
  }
  const copied = await copyTextFallback(url);
  hostCallbacks.showToast?.(copied ? 'Lien direct de la partition copié ✓' : url);
  return url;
}

function createTempoPopoverPanel({ baseTempo, initialBpm, onChangeBpm, onClose }) {
  const panel = el('section', 'satb-popover-panel tempo-popover-panel hidden');
  panel.setAttribute('aria-label', 'Réglage précis du tempo en BPM');

  let curBpm = Math.max(30, Math.min(220, Math.round(initialBpm || baseTempo)));

  const head = el('div', 'satb-popover-head');
  const titleGroup = el('div', 'tempo-head-title-group');
  titleGroup.appendChild(el('strong', '', 'Tempo'));
  const badge = el('span', 'missal-badge-pill tempo-live-badge', `${curBpm} BPM · ${Math.round((curBpm / baseTempo) * 100)} %`);
  titleGroup.appendChild(badge);
  head.appendChild(titleGroup);

  const headRight = el('div', 'satb-head-actions');
  const resetBtn = el('button', 'pill-btn tempo-reset-btn', `Origine (${baseTempo})`);
  resetBtn.type = 'button';
  resetBtn.dataset.tempoReset = '1';
  const closeBtn = el('button', 'missal-jump-chip', 'Fermer');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => onClose?.());
  headRight.append(resetBtn, closeBtn);
  head.appendChild(headRight);
  panel.appendChild(head);

  // Ligne de réglage fin (-5 / -1 / saisie directe BPM / +1 / +5)
  const stepRow = el('div', 'tempo-stepper-row');
  const makeStep = (delta, label) => {
    const b = el('button', 'pill-btn tempo-step-btn', label);
    b.type = 'button';
    b.dataset.tempoStep = String(delta);
    b.addEventListener('click', () => applyBpm(curBpm + delta));
    return b;
  };
  const numInput = el('input', 'ios-input tempo-bpm-input');
  numInput.type = 'number';
  numInput.min = '30';
  numInput.max = '220';
  numInput.step = '1';
  numInput.value = String(curBpm);
  numInput.dataset.tempoInput = '1';
  numInput.setAttribute('aria-label', 'Tempo en battements par minute (BPM)');
  numInput.addEventListener('change', () => {
    const v = parseInt(numInput.value, 10);
    if (Number.isFinite(v)) applyBpm(v);
    else numInput.value = String(curBpm);
  });
  stepRow.append(
    makeStep(-5, '−5'),
    makeStep(-1, '−1'),
    numInput,
    makeStep(1, '+1'),
    makeStep(5, '+5')
  );
  panel.appendChild(stepRow);

  // Curseur fluide 30..220 BPM
  const slider = el('input', 'satb-voice-slider tempo-bpm-slider');
  slider.type = 'range';
  slider.min = '30';
  slider.max = '220';
  slider.step = '1';
  slider.value = String(curBpm);
  slider.dataset.tempoSlider = '1';
  slider.setAttribute('aria-label', 'Curseur de tempo en BPM');
  const updateSliderBg = (v) => {
    const pct = Math.round(((v - 30) / (220 - 30)) * 100);
    slider.style.setProperty('--slider-pct', `${pct}%`);
  };
  updateSliderBg(curBpm);
  slider.addEventListener('input', () => applyBpm(Number(slider.value)));
  panel.appendChild(slider);

  // Paliers de répétition confortables
  const presetsRow = el('div', 'satb-compact-row tempo-presets-row');
  const presetBtns = [];
  for (const pctVal of [50, 75, 90, 100, 120, 140]) {
    const targetBpm = Math.max(30, Math.min(220, Math.round((baseTempo * pctVal) / 100)));
    const pb = el('button', `pill-btn${curBpm === targetBpm ? ' active' : ''}`, `${pctVal} %`);
    pb.type = 'button';
    pb.dataset.tempoPreset = String(pctVal);
    pb.addEventListener('click', () => applyBpm(targetBpm));
    presetsRow.appendChild(pb);
    presetBtns.push({ btn: pb, targetBpm });
  }
  panel.appendChild(presetsRow);

  function applyBpm(nextVal) {
    curBpm = Math.max(30, Math.min(220, Math.round(Number(nextVal) || baseTempo)));
    const pct = Math.round((curBpm / baseTempo) * 100);
    badge.textContent = `${curBpm} BPM · ${pct} %`;
    numInput.value = String(curBpm);
    slider.value = String(curBpm);
    updateSliderBg(curBpm);
    resetBtn.classList.toggle('active', curBpm === baseTempo);
    presetBtns.forEach(({ btn, targetBpm }) => btn.classList.toggle('active', curBpm === targetBpm));
    onChangeBpm?.(curBpm);
  }

  resetBtn.addEventListener('click', () => applyBpm(baseTempo));
  resetBtn.classList.toggle('active', curBpm === baseTempo);

  return { panel, applyBpm, getBpm: () => curBpm };
}

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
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
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  } catch { return iso; }
}

function formatSec(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatTempoShort(mult) {
  return `${Math.round(mult * 100)} %`;
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Ressource indisponible hors connexion (${url}).`);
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
    missalCalCache.set(y, await fetchJson(`./data/missel-1962/cal/${y}.json`));
  }
  return missalCalCache.get(y);
}
async function ensurePolyIndex() {
  if (!polyIndexCache) {
    polyIndexCache = await fetchJson(POLY_INDEX_URL);
    polyMetaById = new Map();
    for (const w of polyIndexCache.works || []) {
      polyMetaById.set(w.id, w);
    }
  }
  return polyIndexCache;
}
async function loadPolyPack(packId) {
  if (polyPackCache.has(packId)) return polyPackCache.get(packId);
  if (!polyPackPromises.has(packId)) {
    const p = fetchJson(`./data/chants/polyphony/packs/${encodeURIComponent(packId)}.json`)
      .then((packObj) => {
        polyPackCache.set(packId, packObj);
        for (const [wid, wData] of Object.entries(packObj || {})) {
          polyWorkCache.set(wid, wData);
        }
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
    if (!found) throw new Error(`Partition introuvable (${workId}).`);
    return found;
  }
  const single = await fetchJson(`./data/chants/polyphony/works/${encodeURIComponent(workId)}.json`);
  polyWorkCache.set(workId, single);
  return single;
}

function updateChantsBackLabel() {
  const lbl = $('chants-back-label');
  if (!lbl) return;
  if (state.activeGregChant) lbl.textContent = 'Grégorien';
  else if (state.activePolyWork) lbl.textContent = 'Polyphonie';
  else lbl.textContent = 'Accueil';
}

async function downloadAllChantsOffline(statusEl, btn) {
  btn.disabled = true;
  try {
    const polyIdx = await ensurePolyIndex();
    const worksAll = polyIdx.works || [];
    // Si un filtre polyphonique (compositeur/époque/recherche) est actif, télécharger le Grégorien + les packs filtrés ; sinon Grégorien + packs majeurs
    const hasFilter = state.tab === 'polyphony' && (state.composerFilter !== 'all' || state.periodFilter !== 'all' || state.seasonFilter !== 'all' || Boolean(norm(state.searchQuery)));
    const q = norm(state.searchQuery);
    const targetWorks = hasFilter
      ? worksAll.filter((w) => {
          if (state.periodFilter !== 'all' && w.period !== state.periodFilter) return false;
          if (state.composerFilter !== 'all' && w.composerKey !== state.composerFilter) return false;
          if (state.seasonFilter !== 'all' && w.season !== state.seasonFilter) return false;
          if (q && !norm(`${w.title} ${w.composer} ${w.collection || ''}`).includes(q)) return false;
          return true;
        })
      : worksAll;
    const packSet = new Set();
    for (const w of targetWorks) {
      if (w.pack) packSet.add(w.pack);
    }
    const urls = [
      GREG_INDEX_URL, GREG_KYRIALE_URL, GREG_CLASSICS_URL, GREG_PROPERS_MAP_URL, POLY_INDEX_URL,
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
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${urls.length} packs…`;
    }
    if (failCount === 0) {
      const scopeTxt = hasFilter
        ? `${targetWorks.length} polyphonies filtrées + Grégorien 1962 prêts hors connexion ✓`
        : `Grégorien 1962 & ${worksAll.length.toLocaleString('fr-FR')} polyphonies sacrées prêts hors connexion ✓`;
      if (statusEl) statusEl.textContent = scopeTxt;
      hostCallbacks.showToast?.('Partitions prêtes hors ligne ✓');
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = `Téléchargement partiel : ${okCount}/${urls.length} packs (${failCount} indisponibles).`;
      hostCallbacks.showToast?.('Téléchargement partiel (vérifiez votre connexion).');
    } else {
      if (statusEl) statusEl.textContent = 'Téléchargement impossible hors connexion.';
      hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
    }
  } catch {
    if (statusEl) statusEl.textContent = 'Téléchargement impossible hors connexion.';
    hostCallbacks.showToast?.('Connexion Internet requise pour le téléchargement.');
  } finally {
    btn.disabled = false;
  }
}

/* =========================================================
   RENDU : PARTITION GRÉGORIENNE (AUTO-SCROLL + NOTE GLOW + DOCK LIQUID GLASS)
   ========================================================= */
function renderGregorianDetail(container, chant) {
  audioEngine.stop();
  setScoreChromeMode(true);
  updateChantsBackLabel();

  const seq = gabcToAudioSequence(chant.gabc);
  const baseTempo = 104;
  state.gregBpm = baseTempo;
  state.gregTempoOpen = false;
  audioEngine.load([{ id: 'G', notes: seq.notes }], seq.totalBeats, baseTempo, {
    title: chant.title || 'Chant grégorien',
    artist: chant.frLabel ? `Grégorien · ${chant.frLabel}` : 'Chant grégorien (1962)'
  });

  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  const topMetaRow = el('div', 'chant-score-top-row');
  const kickerParts = [];
  if (chant.frLabel) kickerParts.push(chant.frLabel);
  if (chant.category && chant.category !== chant.frLabel) kickerParts.push(chant.category);
  if (chant.mode) kickerParts.push(`Mode ${chant.mode}`);
  topMetaRow.appendChild(el('span', 'module-kicker', kickerParts.join(' · ') || 'Chant grégorien'));

  const gregKind = chant._gregKind || 'classics';
  const shareBtn = el('button', 'pill-btn chant-share-score-btn');
  shareBtn.type = 'button';
  shareBtn.dataset.chantShare = '1';
  shareBtn.setAttribute('aria-label', 'Partager cette partition');
  shareBtn.append(makeIconSvg('share'), el('span', '', 'Partager'));
  shareBtn.addEventListener('click', () => {
    shareChantScore({
      kind: `greg:${gregKind}`,
      id: String(chant.id || ''),
      title: chant.title || 'Chant grégorien',
      subtitle: kickerParts.join(' · ')
    });
  });
  topMetaRow.appendChild(shareBtn);
  sheet.appendChild(topMetaRow);
  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title', chant.title));

  // Partition SVG interactive en premier plan
  const scoreBox = el('div', 'chant-score-box');
  const interactive = renderGregorianInteractiveScore(chant.gabc, {
    parsed: seq.parsed,
    onSeek: (beat) => audioEngine.seek(beat)
  });
  scoreBox.appendChild(interactive.element);
  sheet.appendChild(scoreBox);

  // Texte latin propre sous la partition
  if (chant.latin) {
    const latSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', 'Texte latin'));
    latSec.appendChild(h2);
    latSec.appendChild(el('p', 'missal-body-text missal-col-latin', chant.latin));
    sheet.appendChild(latSec);
  }
  sheet.appendChild(el('p', 'missal-source-credit', `Source : ${chant.source || 'GregoBase (CC0 / domaine public)'} · Touchez une note pour y aller.`));
  frag.appendChild(sheet);

  // === BARRE DE LECTURE COMPACTE LIQUID GLASS + POPOVER TEMPO BPM ===
  const dockWrap = el('div', 'chant-player-dock-wrap');
  const dock = el('div', 'chant-player-dock');
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', 'Contrôles de lecture grégorienne');

  const playBtn = el('button', 'chant-dock-play-btn');
  playBtn.type = 'button';
  playBtn.dataset.chantPlay = 'greg';
  playBtn.setAttribute('aria-label', 'Lire ou mettre en pause la mélodie');
  playBtn.appendChild(makeIconSvg('play'));

  const centerCol = el('div', 'chant-dock-center');
  const metaLine = el('div', 'chant-dock-meta');
  const timeText = el('span', '', `0:00 / ${formatSec((seq.totalBeats * 60) / state.gregBpm)}`);
  const statusHint = el('span', '', 'Suivi auto');
  metaLine.append(timeText, statusHint);

  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', 'Avancement du chant grégorien');
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  progWrap.addEventListener('click', (e) => {
    const rect = progWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    audioEngine.seek(ratio * seq.totalBeats);
  });
  centerCol.append(metaLine, progWrap);

  const tempoBtn = el('button', 'chant-dock-pill-btn', `${state.gregBpm} BPM`);
  tempoBtn.type = 'button';
  tempoBtn.dataset.tempoToggle = '1';
  tempoBtn.title = 'Régler le tempo (BPM)';
  tempoBtn.setAttribute('aria-label', 'Réglage du tempo en BPM');
  tempoBtn.setAttribute('aria-expanded', 'false');

  const tempoPop = createTempoPopoverPanel({
    baseTempo,
    initialBpm: state.gregBpm,
    onChangeBpm: (nextBpm) => {
      state.gregBpm = nextBpm;
      audioEngine.setTempoBpm(nextBpm);
      tempoBtn.textContent = `${nextBpm} BPM`;
      const liveB = audioEngine.getLiveBeat();
      const bps = nextBpm / 60;
      timeText.textContent = `${formatSec(liveB / bps)} / ${formatSec(seq.totalBeats / bps)}`;
    },
    onClose: () => {
      state.gregTempoOpen = false;
      tempoPop.panel.classList.add('hidden');
      tempoBtn.setAttribute('aria-expanded', 'false');
    }
  });
  tempoBtn.addEventListener('click', () => {
    state.gregTempoOpen = !state.gregTempoOpen;
    tempoPop.panel.classList.toggle('hidden', !state.gregTempoOpen);
    tempoBtn.setAttribute('aria-expanded', String(state.gregTempoOpen));
  });
  dockWrap.appendChild(tempoPop.panel);

  const pitchBtn = el('button', 'chant-dock-icon-btn');
  pitchBtn.type = 'button';
  pitchBtn.title = 'Donner la note d’intonation (diapason)';
  pitchBtn.setAttribute('aria-label', 'Intonation');
  pitchBtn.appendChild(makeIconSvg('pitch'));
  pitchBtn.addEventListener('click', () => {
    const first = seq.notes[0];
    if (first) audioEngine.playPitchReference(first[2], 'G');
  });

  const stopBtn = el('button', 'chant-dock-icon-btn');
  stopBtn.type = 'button';
  stopBtn.title = 'Arrêter et revenir au début';
  stopBtn.setAttribute('aria-label', 'Stop');
  stopBtn.dataset.chantStop = '1';
  stopBtn.appendChild(makeIconSvg('stop'));
  stopBtn.addEventListener('click', () => audioEngine.stop());

  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else audioEngine.play();
  });

  dock.append(playBtn, centerCol, tempoBtn, pitchBtn, stopBtn);
  dockWrap.appendChild(dock);
  frag.appendChild(dockWrap);

  audioEngine.onStateChange = (playing) => {
    playBtn.replaceChildren(makeIconSvg(playing ? 'pause' : 'play'));
    playBtn.classList.toggle('is-playing', playing);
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
   RENDU : POLYPHONIE SATB (AUTO-SCROLL + GLOW 4 VOIX + DOCK & POPOVER LIQUID GLASS)
   ========================================================= */
function applyPolyphonyPreset(work) {
  const sliderPcts = {};
  for (const v of work.voices || []) {
    if (state.polyMode === 'tutti' || !state.polyFocusVoice) sliderPcts[v.id] = 100;
    else if (state.polyMode === 'solo') sliderPcts[v.id] = v.id === state.polyFocusVoice ? 100 : 0;
    else sliderPcts[v.id] = v.id === state.polyFocusVoice ? 100 : 62;
  }
  audioEngine.setAllVoiceSliders(sliderPcts, { immediate: true });
  return sliderPcts;
}

function getPolyShortBadge() {
  if (state.polyMode === 'tutti' || !state.polyFocusVoice) return 'Tutti';
  if (state.polyMode === 'solo') return `Solo ${state.polyFocusVoice}`;
  return `${state.polyFocusVoice} +`;
}

function getSiblingMovements(work) {
  const all = polyIndexCache?.works || [];
  if (!work || all.length === 0) return [];
  const meta = polyMetaById?.get(work.id) || all.find((w) => w.id === work.id);
  const wg = work.workGroup || meta?.workGroup || '';
  if (wg) {
    const byWg = all.filter((w) => w.workGroup === wg);
    if (byWg.length >= 2) return byWg;
  }
  const rawTitle = String(work.title || '');
  const dashIdx = rawTitle.indexOf(' — ');
  if (dashIdx > 3) {
    const prefix = rawTitle.slice(0, dashIdx + 3);
    if (!/^(?:Œuvres|Motets|Chorals|Tradition)\b/i.test(prefix)) {
      const byPrefix = all.filter((w) => w.composerKey === (work.composerKey || meta?.composerKey) && String(w.title || '').startsWith(prefix));
      if (byPrefix.length >= 2) return byPrefix;
    }
  }
  return [];
}

function shortMovementLabel(title) {
  const s = String(title || '');
  const idx = s.indexOf(' — ');
  return idx >= 0 ? s.slice(idx + 3).trim() : s;
}

async function openPolyWorkById(workId) {
  try {
    await ensurePolyIndex();
    const full = await loadPolyWork(workId);
    state.activePolyWork = full;
    state.polyMode = 'tutti';
    state.polyFocusVoice = '';
    state.polyMixerOpen = false;
    renderChants();
  } catch (err) {
    hostCallbacks.showToast?.(err?.message || 'Partition indisponible hors connexion.');
  }
}

function renderPolyphonyDetail(container, work) {
  audioEngine.stop();
  setScoreChromeMode(true);
  updateChantsBackLabel();

  const tracks = (work.voices || []).map((v) => ({ id: v.id, notes: v.notes || [] }));
  const baseTempo = Math.max(36, Math.min(180, Math.round(work.tempo || 82)));
  state.polyBpm = baseTempo;
  state.polyMixerOpen = false;
  state.polyTempoOpen = false;

  audioEngine.load(tracks, work.totalBeats, baseTempo, {
    title: work.title || 'Polyphonie sacrée',
    artist: work.composer || 'Polyphonie sacrée (SATB)'
  });
  audioEngine.setLoop(state.polyLoop, 0, work.totalBeats);
  const initialPcts = applyPolyphonyPreset(work);

  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  // En-tête sobre & compact + bouton Partager direct
  const topMetaRow = el('div', 'chant-score-top-row');
  topMetaRow.appendChild(el('span', 'module-kicker', `${work.period} · ${work.season} · ${work.voicing}`));
  const shareBtn = el('button', 'pill-btn chant-share-score-btn');
  shareBtn.type = 'button';
  shareBtn.dataset.chantShare = '1';
  shareBtn.setAttribute('aria-label', 'Partager cette partition');
  shareBtn.append(makeIconSvg('share'), el('span', '', 'Partager'));
  shareBtn.addEventListener('click', () => {
    shareChantScore({
      kind: 'poly',
      id: String(work.id || ''),
      title: work.title || 'Polyphonie sacrée',
      subtitle: work.composer || ''
    });
  });
  topMetaRow.appendChild(shareBtn);
  sheet.appendChild(topMetaRow);
  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title', work.title));
  sheet.appendChild(el('p', 'chant-composer-line', work.composer));

  // Sommaire interactif rétractable des mouvements pour les longues œuvres
  const siblings = getSiblingMovements(work);
  if (siblings.length >= 2) {
    const curIdx = siblings.findIndex((s) => s.id === work.id);
    const movWrap = el('div', 'poly-movements-bar');
    const toc = createCollapsibleToc({
      label: 'Mouvements de l’œuvre',
      items: siblings.map((m) => ({
        id: m.id,
        label: shortMovementLabel(m.title),
        subtitle: m.durationSec ? `~${formatSec(m.durationSec)}` : '',
        active: m.id === work.id
      })),
      onSelect: (item) => {
        if (item.id !== work.id) openPolyWorkById(item.id);
      }
    });
    movWrap.appendChild(toc.wrap);

    const navArrows = el('div', 'poly-movement-arrows');
    if (curIdx > 0) {
      const prevBtn = el('button', 'missal-jump-chip', '‹ Précédent');
      prevBtn.type = 'button';
      prevBtn.addEventListener('click', () => openPolyWorkById(siblings[curIdx - 1].id));
      navArrows.appendChild(prevBtn);
    }
    if (curIdx >= 0 && curIdx + 1 < siblings.length) {
      const nextBtn = el('button', 'missal-jump-chip', 'Suivant ›');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => openPolyWorkById(siblings[curIdx + 1].id));
      navArrows.appendChild(nextBtn);
    }
    if (navArrows.childElementCount > 0) movWrap.appendChild(navArrows);
    sheet.appendChild(movWrap);
  }

  // Partition multi-portées continue immédiatement visible (le volume des voix est exclusivement sous le bouton « Tutti »)
  const scoreBox = el('div', 'chant-score-box');
  const interactive = renderPolyphonyInteractiveScore(work, {
    onSeek: (beat) => audioEngine.seek(beat)
  });
  interactive.setFocusVoice(state.polyMode === 'tutti' ? '' : state.polyFocusVoice);
  scoreBox.appendChild(interactive.element);
  sheet.appendChild(scoreBox);

  // Paroles & traduction sous la partition
  if (work.latin || work.fr) {
    const txtSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', 'Paroles & traduction'));
    txtSec.appendChild(h2);
    const grid = el('div', 'missal-bilingual-grid');
    if (work.latin) {
      const colL = el('div', 'missal-lang-col missal-col-latin');
      colL.appendChild(el('span', 'missal-col-tag', 'Texte chanté'));
      colL.appendChild(el('p', 'missal-para', work.latin));
      grid.appendChild(colL);
    }
    if (work.fr) {
      const colF = el('div', 'missal-lang-col');
      colF.appendChild(el('span', 'missal-col-tag', 'Traduction française'));
      colF.appendChild(el('p', 'missal-para', work.fr));
      grid.appendChild(colF);
    }
    txtSec.appendChild(grid);
    sheet.appendChild(txtSec);
  }
  sheet.appendChild(el('p', 'missal-source-credit', `Édition : ${work.source || 'Domaine public'} · Touchez une mesure pour y sauter.`));
  frag.appendChild(sheet);

  // === DOCK FLOTTANT LIQUID GLASS + POPOVER TUTTI (MIXEUR VOIX) + POPOVER TEMPO BPM ===
  const dockWrap = el('div', 'chant-player-dock-wrap');

  // Popover Mixeur SATB : accessible EXCLUSIVEMENT en cliquant sur « Tutti »
  const popover = el('section', 'satb-popover-panel hidden');
  popover.setAttribute('aria-label', 'Mixeur et volume des voix');

  const popHead = el('div', 'satb-popover-head');
  popHead.appendChild(el('strong', '', `Volume des voix (${(work.voices || []).length})`));
  const loopBtn = el('button', `pill-btn${state.polyLoop ? ' active' : ''}`, '↻ Boucle');
  loopBtn.type = 'button';
  loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  loopBtn.addEventListener('click', () => {
    state.polyLoop = !state.polyLoop;
    audioEngine.setLoop(state.polyLoop, 0, work.totalBeats);
    loopBtn.classList.toggle('active', state.polyLoop);
    loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  });
  const closePopBtn = el('button', 'missal-jump-chip', 'Fermer');
  closePopBtn.type = 'button';
  closePopBtn.addEventListener('click', () => {
    state.polyMixerOpen = false;
    popover.classList.add('hidden');
    mixBtn.setAttribute('aria-expanded', 'false');
  });
  const popHeadRight = el('div', 'satb-head-actions');
  popHeadRight.append(loopBtn, closePopBtn);
  popHead.appendChild(popHeadRight);
  popover.appendChild(popHead);

  // Modes 3 segments iOS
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
    const labelStr = clean === 0 ? 'Muet' : `${clean} %`;
    const dbTip = `${clean} % · ${sliderPctToDbLabel(clean)}`;
    for (const lb of pctLabelsByVoice.get(voiceId) || []) {
      lb.textContent = labelStr;
      lb.title = dbTip;
    }
  }

  function syncMixerUi() {
    const pcts = applyPolyphonyPreset(work);
    for (const v of work.voices || []) {
      syncVoiceControlPair(v.id, pcts[v.id] ?? 100);
    }
    modeRow.querySelectorAll('[data-satb-mode]').forEach((b) => {
      const act = b.dataset.satbMode === state.polyMode;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    voiceRow.querySelectorAll('[data-satb-voice]').forEach((b) => {
      const act = b.dataset.satbVoice === (state.polyMode === 'tutti' ? '' : state.polyFocusVoice);
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    mixBtnLabel.textContent = getPolyShortBadge();
    interactive.setFocusVoice(state.polyMode === 'tutti' ? '' : state.polyFocusVoice);
  }

  [
    { id: 'tutti', full: 'Ensemble (Tutti)' },
    { id: 'boost', full: 'Ma voix +' },
    { id: 'solo', full: 'Solo' }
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

  // Choix rapide pupitre
  for (const v of work.voices || []) {
    const act = state.polyMode !== 'tutti' && state.polyFocusVoice === v.id;
    const vb = el('button', `pill-btn${act ? ' active' : ''}`, v.name);
    vb.type = 'button';
    vb.dataset.satbVoice = v.id;
    vb.setAttribute('aria-pressed', String(act));
    vb.addEventListener('click', () => {
      state.polyFocusVoice = v.id;
      if (state.polyMode === 'tutti') state.polyMode = 'boost';
      syncMixerUi();
    });
    voiceRow.appendChild(vb);
  }
  popover.appendChild(voiceRow);

  // Sélecteur de timbre sacré (Orgue doux / Chœur sacré / Piano feutré)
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

  // Sliders temps réel par pupitre (zéro clic, zéro grésillement) + diapason
  const vGrid = el('div', 'satb-voice-grid');
  for (const v of work.voices || []) {
    const ch = el('div', 'satb-voice-channel');
    const head = el('div', 'satb-voice-head');
    const nameBtn = el('button', 'satb-voice-name-btn', v.name);
    nameBtn.type = 'button';
    nameBtn.title = `Mettre ${v.name} en avant`;
    nameBtn.addEventListener('click', () => {
      state.polyFocusVoice = v.id;
      state.polyMode = state.polyMode === 'solo' ? 'boost' : 'solo';
      syncMixerUi();
    });

    const initPct = Math.round(initialPcts[v.id] ?? 100);
    const pct = el('span', 'satb-voice-db-readout', initPct === 0 ? 'Muet' : `${initPct} %`);
    pct.title = `${initPct} % · ${sliderPctToDbLabel(initPct)}`;
    pctLabelsByVoice.set(v.id, [pct]);

    const diap = el('button', 'missal-jump-chip', '♪');
    diap.type = 'button';
    diap.title = `1re note ${v.name}`;
    diap.setAttribute('aria-label', `Donner la première note de ${v.name}`);
    diap.addEventListener('click', () => {
      const f = (v.notes || [])[0];
      if (f) audioEngine.playPitchReference(f[2], v.id);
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
    slider.setAttribute('aria-label', `Volume ${v.name}`);
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      syncVoiceControlPair(v.id, val);
      audioEngine.setVoiceSlider(v.id, val);
    });
    slidersByVoice.set(v.id, [slider]);
    ch.appendChild(slider);
    vGrid.appendChild(ch);
  }
  popover.appendChild(vGrid);
  dockWrap.appendChild(popover);

  // Barre principale 1 ligne Liquid Glass (sans la barre d'accueil derrière)
  const dock = el('div', 'chant-player-dock');
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', 'Contrôles de lecture polyphonique');

  const playBtn = el('button', 'chant-dock-play-btn');
  playBtn.type = 'button';
  playBtn.dataset.satbPlay = '1';
  playBtn.setAttribute('aria-label', 'Lire ou mettre en pause la polyphonie');
  playBtn.appendChild(makeIconSvg('play'));
  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else audioEngine.play();
  });

  const centerCol = el('div', 'chant-dock-center');
  const metaLine = el('div', 'chant-dock-meta');
  const measLabel = el('span', '', `Mes. 1 / ${interactive.totalMeasures}`);
  const durLabel = el('span', '', formatSec((work.totalBeats * 60) / state.polyBpm));
  metaLine.append(measLabel, durLabel);

  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', 'Position dans la polyphonie');
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  progWrap.addEventListener('click', (e) => {
    const rect = progWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    audioEngine.seek(ratio * work.totalBeats);
  });
  centerCol.append(metaLine, progWrap);

  const tempoBtn = el('button', 'chant-dock-pill-btn', `${state.polyBpm} BPM`);
  tempoBtn.type = 'button';
  tempoBtn.dataset.tempoToggle = '1';
  tempoBtn.title = 'Régler le tempo (BPM)';
  tempoBtn.setAttribute('aria-label', 'Réglage du tempo en BPM');
  tempoBtn.setAttribute('aria-expanded', 'false');

  const tempoPop = createTempoPopoverPanel({
    baseTempo,
    initialBpm: state.polyBpm,
    onChangeBpm: (nextBpm) => {
      state.polyBpm = nextBpm;
      audioEngine.setTempoBpm(nextBpm);
      tempoBtn.textContent = `${nextBpm} BPM`;
      durLabel.textContent = formatSec((work.totalBeats * 60) / nextBpm);
    },
    onClose: () => {
      state.polyTempoOpen = false;
      tempoPop.panel.classList.add('hidden');
      tempoBtn.setAttribute('aria-expanded', 'false');
    }
  });
  dockWrap.appendChild(tempoPop.panel);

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
  stopBtn.title = 'Stop';
  stopBtn.setAttribute('aria-label', 'Arrêter la lecture');
  stopBtn.dataset.chantStop = '1';
  stopBtn.appendChild(makeIconSvg('stop'));
  stopBtn.addEventListener('click', () => audioEngine.stop());

  dock.append(playBtn, centerCol, mixBtn, tempoBtn, stopBtn);
  dockWrap.appendChild(dock);
  frag.appendChild(dockWrap);

  audioEngine.onStateChange = (playing) => {
    playBtn.replaceChildren(makeIconSvg(playing ? 'pause' : 'play'));
    playBtn.classList.toggle('is-playing', playing);
  };
  audioEngine.onVisualFrame = (beat, playing) => {
    interactive.updatePlaybackVisual(beat, playing);
  };
  audioEngine.onProgress = (beat, total) => {
    const pct = total > 0 ? Math.min(100, Math.round((beat / total) * 100)) : 0;
    progFill.style.width = `${pct}%`;
    progWrap.setAttribute('aria-valuenow', String(pct));
    const curM = Math.min(interactive.totalMeasures, Math.floor(beat / beatsPerMeasure) + 1);
    measLabel.textContent = `Mes. ${curM} / ${interactive.totalMeasures}`;
  };

  container.replaceChildren(frag);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* =========================================================
   CATALOGUES : GRÉGORIEN 1962 & POLYPHONIE SACRÉE
   ========================================================= */
async function renderGregorianTab(wrap) {
  const gregOpts = [
    { id: 'day', label: 'Messe du jour (1962)', short: 'Messe du jour' },
    { id: 'kyriale', label: 'Kyriale (I–XVIII)', short: 'Kyriale' },
    { id: 'classics', label: 'Hymnes & Antiennes', short: 'Hymnes' }
  ];
  const subPills = el('div', 'module-pills-scroll');
  subPills.setAttribute('role', 'group');
  subPills.setAttribute('aria-label', 'Sections du répertoire grégorien');
  gregOpts.forEach((s) => {
    const act = state.gregSub === s.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s.label);
    b.type = 'button';
    b.dataset.gregSub = s.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.gregSub = s.id; renderChants(); });
    subPills.appendChild(b);
  });
  const activeGreg = gregOpts.find((s) => s.id === state.gregSub);
  const gregFilterBar = createCollapsibleFilterBar({
    label: 'Filtres grégoriens',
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
    prevBtn.setAttribute('aria-label', 'Jour précédent');
    prevBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, -1); renderChants(); });
    const dateInput = el('input', 'missal-date-input');
    dateInput.type = 'date';
    dateInput.min = '2025-01-01';
    dateInput.max = '2035-12-31';
    dateInput.value = state.dateIso;
    dateInput.setAttribute('aria-label', 'Choisir la date liturgique 1962');
    dateInput.addEventListener('change', () => { if (dateInput.value) { state.dateIso = dateInput.value; renderChants(); } });
    const todayBtn = el('button', 'missal-today-btn', 'Auj.');
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => { state.dateIso = todayIso(); renderChants(); });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', 'Jour suivant');
    nextBtn.addEventListener('click', () => { state.dateIso = shiftIso(state.dateIso, 1); renderChants(); });
    dateNav.append(prevBtn, dateInput, todayBtn, nextBtn);
    wrap.appendChild(dateNav);

    const year = Number(state.dateIso.slice(0, 4)) || new Date().getFullYear();
    const [cal, pMap] = await Promise.all([loadMissalYearCal(year), ensureGregPropersMap()]);
    const firstMass = cal?.[state.dateIso]?.m?.[0];

    const feastCard = el('div', 'info-card');
    feastCard.appendChild(el('strong', '', firstMass?.t || 'Messe du jour (1962)'));
    feastCard.appendChild(el('p', 'field-help', `${formatDateFr(state.dateIso)}${firstMass?.r ? ` · ${firstMass.r}` : ''}`));
    wrap.appendChild(feastCard);

    const chantIds = pMap?.[firstMass?.p || ''];
    if (!chantIds) {
      wrap.appendChild(el('p', 'empty-sub', 'Aucun propre grégorien associé à cette férie. Consultez le Kyriale ou les Hymnes & Antiennes.'));
      return;
    }

    const grid = el('div', 'module-grid');
    for (const [key, label] of [['introit', 'Introït'], ['gradual', 'Graduel'], ['alleluia', 'Alléluia'], ['tract', 'Trait'], ['sequence', 'Séquence'], ['offertory', 'Offertoire'], ['communion', 'Communion']]) {
      const cid = chantIds[key];
      if (!cid) continue;
      const chant = await loadGregProperChant(cid);
      if (!chant) continue;
      const card = el('button', 'module-card-btn');
      card.type = 'button';
      card.dataset.gregChant = String(chant.id);
      const head = el('div', 'module-card-head');
      head.appendChild(el('span', 'module-card-title', label));
      if (chant.mode) head.appendChild(el('span', 'missal-badge-pill', `Mode ${chant.mode}`));
      card.appendChild(head);
      card.appendChild(el('span', 'module-card-sub', chant.title));
      card.addEventListener('click', () => {
        catalogScrollY = Math.round(window.scrollY || 0);
        hostCallbacks.onBeforeNav?.();
        state.activeGregChant = { ...chant, frLabel: label, _gregKind: 'proper' };
        hostCallbacks.onPushHistory?.();
        pendingRestoreScrollY = 0;
        renderChants();
      });
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    return;
  }

  if (state.gregSub === 'kyriale' && !q) {
    const kyr = await ensureGregKyriale();
    for (const grp of kyr.groups || []) {
      const h2 = el('h2', 'missal-section-title');
      h2.style.marginTop = '14px';
      h2.appendChild(el('span', '', grp.title));
      wrap.appendChild(h2);
      const grid = el('div', 'module-grid');
      for (const it of grp.items || []) {
        const full = kyr.chants?.[it.chantId];
        if (!full) continue;
        const card = el('button', 'module-card-btn');
        card.type = 'button';
        card.dataset.gregChant = it.chantId;
        const head = el('div', 'module-card-head');
        head.appendChild(el('span', 'module-card-title', it.label));
        if (it.mode) head.appendChild(el('span', 'missal-badge-pill', `Mode ${it.mode}`));
        card.appendChild(head);
        card.appendChild(el('span', 'module-card-sub', full.source || 'Kyriale Romanum'));
        card.addEventListener('click', () => {
          catalogScrollY = Math.round(window.scrollY || 0);
          hostCallbacks.onBeforeNav?.();
          state.activeGregChant = { ...full, id: it.chantId, _gregKind: 'kyriale' };
          hostCallbacks.onPushHistory?.();
          pendingRestoreScrollY = 0;
          renderChants();
        });
        grid.appendChild(card);
      }
      wrap.appendChild(grid);
    }
    return;
  }

  const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
  let items = [...(classics.items || [])];
  if (q) {
    items = [...items, ...Object.values(kyr.chants || {})]
      .filter((c) => norm(`${c.title} ${c.category || ''} ${c.latin || ''} ${c.frLabel || ''}`).includes(q));
  }
  if (items.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucun chant grégorien trouvé.'));
    return;
  }
  const grid = el('div', 'module-grid');
  for (const c of items) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.gregChant = String(c.id);
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', c.title));
    if (c.mode) head.appendChild(el('span', 'missal-badge-pill', `Mode ${c.mode}`));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${c.category || 'Grégorien'} · ${c.source || 'Solesmes'}`));
    card.addEventListener('click', () => {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      state.activeGregChant = { ...c, _gregKind: 'classics' };
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderChants();
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

async function renderPolyphonyTab(wrap) {
  const idx = await ensurePolyIndex();
  const worksAll = idx.works || [];
  const composersAll = idx.composers || [];
  const periodsAll = idx.periods || ['Moyen Âge', 'Renaissance', 'Baroque', 'Classique', 'Romantique', 'Moderne sacré'];
  const seasonsAll = idx.seasons || [];

  // Tous les filtres Polyphonie rassemblés derrière un bouton Filtres discret, fermé par défaut (3.3)
  const filterContent = el('div', 'poly-filter-drawer-stack');

  // 1. Filtre Époque
  const periodPills = el('div', 'module-pills-scroll');
  periodPills.setAttribute('role', 'group');
  periodPills.setAttribute('aria-label', 'Filtrer par époque');
  for (const p of ['all', ...periodsAll]) {
    const act = state.periodFilter === p;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, p === 'all' ? 'Toutes époques' : p);
    b.type = 'button';
    b.dataset.polyPeriod = p;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.periodFilter = p; state.polyPageLimit = 36; renderChants(); });
    periodPills.appendChild(b);
  }

  // 2. Filtre Compositeurs majeurs (accès rapide + liste déroulante complète des 900+ compositeurs)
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
    ['monteverdi', 'Monteverdi'],
    ['gabrieli', 'Gabrieli'],
    ['mendelssohn', 'Mendelssohn'],
    ['bruckner', 'Bruckner'],
    ['brahms', 'Brahms'],
    ['faure', 'Fauré'],
    ['rheinberger', 'Rheinberger'],
    ['praetorius', 'Praetorius'],
    ['sweelinck', 'Sweelinck'],
    ['purcell', 'Purcell'],
    ['dufay', 'Du Fay']
  ];
  const compCountMap = new Map(composersAll.map((c) => [c.key, c]));
  const compPills = el('div', 'module-pills-scroll');
  compPills.setAttribute('role', 'group');
  compPills.setAttribute('aria-label', 'Compositeurs majeurs');
  for (const [ck, shortLbl] of FEATURED_KEYS) {
    if (ck !== 'all' && !compCountMap.has(ck)) continue;
    const act = state.composerFilter === ck;
    const cnt = ck === 'all' ? worksAll.length : compCountMap.get(ck).count;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, `${shortLbl} (${cnt})`);
    b.type = 'button';
    b.dataset.polyComp = ck;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.composerFilter = ck; state.polyPageLimit = 36; renderChants(); });
    compPills.appendChild(b);
  }

  const compSelect = el('select', 'poly-composer-select');
  compSelect.setAttribute('aria-label', 'Choisir parmi tous les compositeurs');
  const optAll = el('option', '', `Tous les compositeurs (${composersAll.length})`);
  optAll.value = 'all';
  compSelect.appendChild(optAll);
  for (const c of composersAll) {
    const opt = el('option', '', `${c.name} (${c.count})`);
    opt.value = c.key;
    if (c.key === state.composerFilter) opt.selected = true;
    compSelect.appendChild(opt);
  }
  compSelect.addEventListener('change', () => {
    state.composerFilter = compSelect.value || 'all';
    state.polyPageLimit = 36;
    renderChants();
  });

  // 3. Filtre Temps liturgique
  const seasonPills = el('div', 'module-pills-scroll');
  seasonPills.setAttribute('role', 'group');
  seasonPills.setAttribute('aria-label', 'Filtrer par temps liturgique');
  for (const s of ['all', ...seasonsAll]) {
    const act = state.seasonFilter === s;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s === 'all' ? 'Tous les temps' : s);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.seasonFilter = s; state.polyPageLimit = 36; renderChants(); });
    seasonPills.appendChild(b);
  }

  // 4. Filtre Effectif vocal
  const voiceOpts = [
    ['all', 'Toutes voix'],
    ['2-3', '2–3 voix'],
    ['4', '4 voix (SATB)'],
    ['5-6', '5–6 voix'],
    ['7+', '7+ voix / Double chœur']
  ];
  const voicePills = el('div', 'module-pills-scroll');
  voicePills.setAttribute('role', 'group');
  voicePills.setAttribute('aria-label', 'Filtrer par nombre de voix');
  for (const [vk, vlbl] of voiceOpts) {
    const act = state.voicingFilter === vk;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, vlbl);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.voicingFilter = vk; state.polyPageLimit = 36; renderChants(); });
    voicePills.appendChild(b);
  }

  filterContent.append(
    el('span', 'collapsible-filter-group-label', 'Époque'),
    periodPills,
    el('span', 'collapsible-filter-group-label', 'Compositeurs'),
    compPills,
    compSelect,
    el('span', 'collapsible-filter-group-label', 'Temps liturgique'),
    seasonPills,
    el('span', 'collapsible-filter-group-label', 'Effectif vocal'),
    voicePills
  );

  const activeParts = [];
  if (state.periodFilter !== 'all') activeParts.push(state.periodFilter);
  if (state.composerFilter !== 'all') {
    const cm = compCountMap.get(state.composerFilter);
    activeParts.push(cm ? cm.name.split('(')[0].trim() : state.composerFilter);
  }
  if (state.seasonFilter !== 'all') activeParts.push(state.seasonFilter);
  if (state.voicingFilter !== 'all') {
    const vo = voiceOpts.find((x) => x[0] === state.voicingFilter);
    if (vo) activeParts.push(vo[1]);
  }
  const polyFilterBar = createCollapsibleFilterBar({
    label: 'Filtres',
    activeSummary: activeParts.join(' · '),
    contentEl: filterContent
  });
  wrap.appendChild(polyFilterBar.wrap);

  const q = norm(state.searchQuery);
  const qTerms = q ? q.split(/\s+/).filter(Boolean) : [];
  const filtered = worksAll.filter((w) => {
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
    if (qTerms.length === 0) return true;
    const hay = norm(`${w.title} ${w.composer} ${w.collection || ''} ${w.period} ${w.season} ${w.voicing}`);
    return qTerms.every((t) => hay.includes(t));
  });

  const metaLine = el('p', 'poly-catalog-meta',
    `${filtered.length.toLocaleString('fr-FR')} œuvre${filtered.length > 1 ? 's' : ''} vérifiée${filtered.length > 1 ? 's' : ''}`
    + (activeParts.length || q ? ` (sur ${worksAll.length.toLocaleString('fr-FR')})` : ` · ${composersAll.length} compositeurs · voix séparées & paroles alignées`)
  );
  wrap.appendChild(metaLine);

  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucune œuvre polyphonique trouvée pour ces critères.'));
    return;
  }

  const openWorkCard = async (w) => {
    try {
      catalogScrollY = Math.round(window.scrollY || 0);
      hostCallbacks.onBeforeNav?.();
      const full = await loadPolyWork(w.id);
      state.activePolyWork = full;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      hostCallbacks.onPushHistory?.();
      pendingRestoreScrollY = 0;
      renderChants();
    } catch (err) {
      hostCallbacks.showToast?.(err?.message || 'Partition indisponible hors connexion.');
    }
  };

  const COLLECTION_PRIORITY = [
    'Messe en si mineur (BWV 232)',
    'Passion selon saint Matthieu (BWV 244)',
    'Passion selon saint Jean (BWV 245)',
    'Oratorio de Noël (BWV 248)',
    'Magnificat en ré majeur (BWV 243)',
    'Motets de Bach (BWV 225–230)',
    'Requiem in D Minor K. 626',
    'Œuvres sacrées — Giovanni Pierluigi da Palestrina',
    'Œuvres sacrées — Tomás Luis de Victoria',
    'Œuvres sacrées — William Byrd',
    'Œuvres sacrées — Orlando di Lasso',
    'Motets & Œuvres sacrées de Josquin des Prez',
    'Œuvres sacrées — Heinrich Schütz',
    'Kleine geistliche Konzerte (SWV 282–337)',
    'Œuvres sacrées — Thomas Tallis',
    'Œuvres sacrées — Anton Bruckner',
    'Œuvres sacrées — Wolfgang Amadeus Mozart',
    'Œuvres sacrées — Gabriel Fauré',
    'Œuvres sacrées — Johannes Brahms',
    'Œuvres sacrées — Felix Mendelssohn',
    'Œuvres sacrées — Josef Rheinberger',
    'Stabat Mater (P. 77)',
    'Chorals sacrés à 4 voix de Bach (BWV 250–438)'
  ];

  const groups = new Map();
  for (const w of filtered) {
    const gKey = w.collection || w.composer || 'Polyphonie sacrée';
    if (!groups.has(gKey)) groups.set(gKey, []);
    groups.get(gKey).push(w);
  }
  const orderedGroups = Array.from(groups.entries()).sort(([a, la], [b, lb]) => {
    const ia = COLLECTION_PRIORITY.indexOf(a);
    const ib = COLLECTION_PRIORITY.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    if (lb.length !== la.length && !q) return lb.length - la.length;
    return a.localeCompare(b, 'fr');
  });

  const buildWorkCard = (w) => {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.polyWork = w.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', w.title));
    head.appendChild(el('span', 'missal-badge-pill', `${w.voiceCount} voix`));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${w.composer} · ${w.season} · ~${formatSec(w.durationSec)}`));
    card.addEventListener('click', () => openWorkCard(w));
    return card;
  };

  const populateGroupGrid = (grid, items) => {
    if (grid.dataset.rendered === '1') return;
    grid.dataset.rendered = '1';
    const INITIAL_SHOW = q ? 80 : 30;
    const slice = items.slice(0, INITIAL_SHOW);
    for (const w of slice) grid.appendChild(buildWorkCard(w));
    if (items.length > INITIAL_SHOW) {
      const moreBtn = el('button', 'btn-outline-ios poly-load-more-btn', `Afficher les ${items.length - INITIAL_SHOW} autres œuvres de cette collection`);
      moreBtn.type = 'button';
      moreBtn.addEventListener('click', () => {
        moreBtn.remove();
        for (const w of items.slice(INITIAL_SHOW)) grid.appendChild(buildWorkCard(w));
      });
      grid.appendChild(moreBtn);
    }
  };

  const visibleGroups = orderedGroups.slice(0, state.polyPageLimit);
  let gIdx = 0;
  for (const [collName, items] of visibleGroups) {
    const det = el('details', 'poly-collection-group');
    const shouldOpen = (Boolean(q) && gIdx < 6) || orderedGroups.length <= 2 || gIdx < 2;
    if (shouldOpen) det.open = true;

    const sum = el('summary', 'poly-collection-summary');
    sum.append(
      el('span', 'poly-collection-title', collName),
      el('span', 'missal-badge-pill', `${items.length}`)
    );
    det.appendChild(sum);

    const grid = el('div', 'module-grid poly-collection-grid');
    if (shouldOpen) {
      populateGroupGrid(grid, items);
    } else {
      det.addEventListener('toggle', () => {
        if (det.open) populateGroupGrid(grid, items);
      });
    }
    det.appendChild(grid);
    wrap.appendChild(det);
    gIdx += 1;
  }

  if (orderedGroups.length > state.polyPageLimit) {
    const remaining = orderedGroups.length - state.polyPageLimit;
    const loadMoreColls = el('button', 'btn-outline-ios poly-load-more-btn', `Afficher plus de collections (${remaining} restantes)`);
    loadMoreColls.type = 'button';
    loadMoreColls.addEventListener('click', () => {
      state.polyPageLimit += 48;
      renderChants();
    });
    wrap.appendChild(loadMoreColls);
  }
}

async function renderChants() {
  const container = $('chants-content');
  if (!container) return;

  if (state.activeGregChant) {
    renderGregorianDetail(container, state.activeGregChant);
    return;
  }
  if (state.activePolyWork) {
    renderPolyphonyDetail(container, state.activePolyWork);
    return;
  }

  audioEngine.stop();
  setScoreChromeMode(false);
  updateChantsBackLabel();
  const frag = document.createDocumentFragment();

  // Encadré titre Chants sacrés : strictement le titre (6.1)
  const hero = el('div', 'lp-header-block module-hero-card chants-title-only-card');
  hero.appendChild(el('h1', 'prayer-cover-title', 'Chants sacrés'));
  frag.appendChild(hero);

  const mainTabs = el('div', 'module-pills-scroll');
  mainTabs.setAttribute('role', 'group');
  mainTabs.setAttribute('aria-label', 'Catégories de chants sacrés');
  [
    { id: 'gregorian', label: '♪ Grégorien 1962' },
    { id: 'polyphony', label: '♫ Polyphonie sacrée (SATB)' }
  ].forEach((t) => {
    const act = state.tab === t.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, t.label);
    b.type = 'button';
    b.dataset.chantsTab = t.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.tab = t.id;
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
    ? 'Chercher un chant grégorien…'
    : 'Chercher une œuvre ou un compositeur…';
  input.setAttribute('aria-label', 'Rechercher dans les chants sacrés');
  input.value = state.searchQuery;
  const bodyWrap = el('div', '');
  const refreshBodyOnly = async () => {
    const seq = ++listRenderSeq;
    const temp = document.createDocumentFragment();
    const holder = el('div', '');
    try {
      if (state.tab === 'gregorian') await renderGregorianTab(holder);
      else await renderPolyphonyTab(holder);
      if (seq !== listRenderSeq) return;
      while (holder.firstChild) temp.appendChild(holder.firstChild);
      bodyWrap.replaceChildren(temp);
    } catch (err) {
      if (seq !== listRenderSeq) return;
      const box = el('div', 'info-card');
      box.appendChild(el('strong', '', 'Répertoire indisponible hors connexion'));
      box.appendChild(el('p', 'field-help', err?.message || 'Connectez-vous ou utilisez le Mode avion ci-dessous.'));
      bodyWrap.replaceChildren(box);
    }
  };

  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    refreshBodyOnly();
  });
  searchRow.appendChild(input);
  frag.appendChild(searchRow);
  frag.appendChild(bodyWrap);

  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger le répertoire hors ligne');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllChantsOffline(dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
  await refreshBodyOnly();
  applyScrollRestore(0);
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-chants-back')?.addEventListener('click', () => {
    audioEngine.stop();
    if (state.activeGregChant || state.activePolyWork) {
      state.activeGregChant = null;
      state.activePolyWork = null;
      pendingRestoreScrollY = catalogScrollY || 0;
      hostCallbacks.onReplaceHistory?.();
      renderChants();
    } else {
      hostCallbacks.onExit?.();
    }
  });
}

export async function openChants(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    onBeforeNav: opts.onBeforeNav || hostCallbacks.onBeforeNav,
    onPushHistory: opts.onPushHistory || hostCallbacks.onPushHistory,
    onReplaceHistory: opts.onReplaceHistory || hostCallbacks.onReplaceHistory,
    showToast: opts.showToast || hostCallbacks.showToast
  };
  bindOnce();
  pendingRestoreScrollY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;

  if (!state.dateIso) state.dateIso = todayIso();
  if (opts.historySubState) {
    const sub = opts.historySubState;
    if (sub.tab === 'polyphony' || sub.tab === 'gregorian') state.tab = sub.tab;
    if (sub.gregSub) state.gregSub = sub.gregSub;
    if (sub.activePolyId) {
      state.activeGregChant = null;
      try {
        await ensurePolyIndex();
        state.activePolyWork = await loadPolyWork(sub.activePolyId);
      } catch {
        state.activePolyWork = null;
      }
    } else if (sub.activeGregId) {
      state.activePolyWork = null;
      try {
        const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
        const cid = String(sub.activeGregId);
        let found = (classics.items || []).find((c) => String(c.id) === cid)
          || kyr.chants?.[cid]
          || Object.values(kyr.chants || {}).find((c) => String(c.id) === cid)
          || null;
        if (!found && /^\d+$/.test(cid)) {
          found = await loadGregProperChant(cid);
        }
        state.activeGregChant = found;
      } catch {
        state.activeGregChant = null;
      }
    } else {
      audioEngine.stop();
      state.activeGregChant = null;
      state.activePolyWork = null;
    }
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
        } else {
          const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
          const found = (classics.items || []).find((c) => String(c.id) === gid)
            || kyr.chants?.[gid]
            || Object.values(kyr.chants || {}).find((c) => String(c.id) === gid)
            || null;
          state.activeGregChant = found ? { ...found, _gregKind: gKind } : null;
        }
      } catch {
        state.activeGregChant = null;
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
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      state.polyTempoOpen = false;
    } catch {
      state.activePolyWork = null;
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
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
    } catch {
      state.activePolyWork = null;
    }
  } else if (opts.initialGregChantId) {
    state.tab = 'gregorian';
    state.activePolyWork = null;
    try {
      const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
      const cid = String(opts.initialGregChantId);
      const found = (classics.items || []).find((c) => String(c.id) === cid)
        || kyr.chants?.[cid]
        || Object.values(kyr.chants || {}).find((c) => String(c.id) === cid)
        || null;
      state.activeGregChant = found;
    } catch {
      state.activeGregChant = null;
    }
  } else if (opts.initialQuery) {
    const q = String(opts.initialQuery);
    state.searchQuery = q;
    state.activeGregChant = null;
    state.activePolyWork = null;
    if (/palestrina|victoria|josquin|bach|mozart|tallis|byrd|lasso|lassus|schutz|schuetz|bruckner|brahms|faure|handel|haydn|mendelssohn|monteverdi|rheinberger|allegri|lotti|gabrieli|morales|guerrero|purcell|praetorius|sweelinck|dufay|ockeghem|pergolesi|vivaldi|schubert|polyphonie|motet|requiem|missa|messe/i.test(q)) {
      state.tab = 'polyphony';
    } else {
      state.tab = 'gregorian';
      state.gregSub = 'classics';
    }
  }

  await renderChants();
}
