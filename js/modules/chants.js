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
  ChantAudioEngine
} from './chant-audio-svg.js';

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
const polyWorkCache = new Map();

let initialized = false;
let listRenderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  showToast: () => {}
};

export function stopChantsAudio() {
  audioEngine.releaseResources();
}

const TEMPO_STEPS = [0.75, 0.88, 1.0, 1.15];

const state = {
  tab: 'gregorian', // 'gregorian' | 'polyphony'
  gregSub: 'day', // 'day' | 'kyriale' | 'classics'
  dateIso: '',
  searchQuery: '',
  composerFilter: 'all', // 'all' | 'mozart' | 'bach' | 'renaissance'
  seasonFilter: 'all',
  activeGregChant: null,
  activePolyWork: null,
  polyMode: 'tutti', // 'tutti' | 'solo' | 'boost'
  polyFocusVoice: '',
  polyTempoIdx: 2, // 1.0x
  polyLoop: false,
  polyMixerOpen: false,
  gregTempoIdx: 2 // 1.0x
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
  }
  return svg;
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
  const b = `b${Number(chantId) % 10}`;
  if (!gregBucketCache.has(b)) {
    gregBucketCache.set(b, await fetchJson(`./data/chants/gregorian/propers/${b}.json`));
  }
  return gregBucketCache.get(b)?.[String(chantId)] || null;
}
async function loadMissalYearCal(year) {
  const y = Math.max(2025, Math.min(2035, Number(year) || new Date().getFullYear()));
  if (!missalCalCache.has(y)) {
    missalCalCache.set(y, await fetchJson(`./data/missel-1962/cal/${y}.json`));
  }
  return missalCalCache.get(y);
}
async function ensurePolyIndex() {
  if (!polyIndexCache) polyIndexCache = await fetchJson(POLY_INDEX_URL);
  return polyIndexCache;
}
async function loadPolyWork(workId) {
  if (!polyWorkCache.has(workId)) {
    polyWorkCache.set(workId, await fetchJson(`./data/chants/polyphony/works/${encodeURIComponent(workId)}.json`));
  }
  return polyWorkCache.get(workId);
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
    const urls = [
      GREG_INDEX_URL, GREG_KYRIALE_URL, GREG_CLASSICS_URL, GREG_PROPERS_MAP_URL, POLY_INDEX_URL,
      ...Array.from({ length: 10 }, (_, i) => `./data/chants/gregorian/propers/b${i}.json`),
      ...(polyIdx.works || []).map((w) => `./data/chants/polyphony/works/${encodeURIComponent(w.id)}.json`)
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
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${urls.length} partitions…`;
    }
    if (failCount === 0) {
      if (statusEl) statusEl.textContent = 'Répertoire Grégorien 1962 & Polyphonie (Bach, Mozart, Renaissance) prêt hors connexion ✓ (~7,2 Mo)';
      hostCallbacks.showToast?.('Partitions grégoriennes & polyphoniques prêtes hors ligne ✓');
    } else if (okCount > 0) {
      if (statusEl) statusEl.textContent = `Téléchargement partiel : ${okCount}/${urls.length} partitions (${failCount} indisponibles).`;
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
  updateChantsBackLabel();

  const seq = gabcToAudioSequence(chant.gabc);
  const baseTempo = 104;
  audioEngine.load([{ id: 'G', notes: seq.notes }], seq.totalBeats, baseTempo, {
    title: chant.title || 'Chant grégorien',
    artist: chant.frLabel ? `Grégorien · ${chant.frLabel}` : 'Chant grégorien (1962)'
  });
  audioEngine.setTempoMultiplier(TEMPO_STEPS[state.gregTempoIdx]);

  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  const kickerParts = [];
  if (chant.frLabel) kickerParts.push(chant.frLabel);
  if (chant.category && chant.category !== chant.frLabel) kickerParts.push(chant.category);
  if (chant.mode) kickerParts.push(`Mode ${chant.mode}`);
  sheet.appendChild(el('span', 'module-kicker', kickerParts.join(' · ') || 'Chant grégorien'));
  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title', chant.title));

  // Partition SVG interactive en premier plan (systèmes défilants + illumination temps réel)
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
  sheet.appendChild(el('p', 'missal-source-credit', `Source : ${chant.source || 'GregoBase (CC0 / domaine public)'} · Touchez une note pour y aller · Lecture active même écran verrouillé.`));
  frag.appendChild(sheet);

  // === BARRE DE LECTURE COMPACTE LIQUID GLASS iOS 26 (DOCKÉE EN BAS) ===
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
  const timeText = el('span', '', `0:00 / ${formatSec((seq.totalBeats * 60) / (baseTempo * TEMPO_STEPS[state.gregTempoIdx]))}`);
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

  const tempoBtn = el('button', 'chant-dock-pill-btn', formatTempoShort(TEMPO_STEPS[state.gregTempoIdx]));
  tempoBtn.type = 'button';
  tempoBtn.title = 'Changer la vitesse (tempo)';
  tempoBtn.setAttribute('aria-label', 'Vitesse de lecture');
  tempoBtn.addEventListener('click', () => {
    state.gregTempoIdx = (state.gregTempoIdx + 1) % TEMPO_STEPS.length;
    const m = TEMPO_STEPS[state.gregTempoIdx];
    audioEngine.setTempoMultiplier(m);
    tempoBtn.textContent = formatTempoShort(m);
  });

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
    const bps = (baseTempo * TEMPO_STEPS[state.gregTempoIdx]) / 60;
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

function renderPolyphonyDetail(container, work) {
  audioEngine.stop();
  updateChantsBackLabel();

  const tracks = (work.voices || []).map((v) => ({ id: v.id, notes: v.notes || [] }));
  const baseTempo = work.tempo || 82;
  audioEngine.load(tracks, work.totalBeats, baseTempo, {
    title: work.title || 'Polyphonie sacrée',
    artist: work.composer || 'Polyphonie sacrée (SATB)'
  });
  audioEngine.setTempoMultiplier(TEMPO_STEPS[state.polyTempoIdx]);
  audioEngine.setLoop(state.polyLoop, 0, work.totalBeats);
  const initialPcts = applyPolyphonyPreset(work);

  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const frag = document.createDocumentFragment();
  const sheet = el('article', 'prayer-sheet chant-sheet-with-dock');

  // En-tête sobre & compact (la partition commence tout de suite!)
  sheet.appendChild(el('span', 'module-kicker', `${work.period} · ${work.season} · ${work.voicing}`));
  sheet.appendChild(el('h1', 'prayer-cover-title chant-compact-title', work.title));
  sheet.appendChild(el('p', 'chant-composer-line', work.composer));

  // Partition multi-portées continue (auto-scroll + playhead + notes illuminées)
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
  sheet.appendChild(el('p', 'missal-source-credit', `Édition : ${work.source || 'Domaine public'} · Touchez une mesure pour y sauter · Lecture active écran verrouillé.`));
  frag.appendChild(sheet);

  // === DOCK FLOTTANT LIQUID GLASS + POPOVER MIXEUR SATB COMPACT ===
  const dockWrap = el('div', 'chant-player-dock-wrap');

  // Popover Mixeur SATB (dépliable au-dessus de la barre, compact & harmonieux)
  const popover = el('section', `satb-popover-panel${state.polyMixerOpen ? '' : ' hidden'}`);
  popover.setAttribute('aria-label', 'Mixeur polyphonique SATB');

  const popHead = el('div', 'satb-popover-head');
  popHead.appendChild(el('strong', '', 'Mixeur des voix (SATB)'));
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

  function syncMixerUi() {
    const pcts = applyPolyphonyPreset(work);
    for (const v of work.voices || []) {
      const val = Math.round(pcts[v.id] ?? 100);
      const sl = slidersByVoice.get(v.id);
      if (sl) {
        sl.value = String(val);
        sl.style.setProperty('--slider-pct', `${val}%`);
      }
      const lb = pctLabelsByVoice.get(v.id);
      if (lb) lb.textContent = `${val} %`;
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
    { id: 'tutti', label: 'Ensemble (Tutti)' },
    { id: 'boost', label: 'Ma voix +' },
    { id: 'solo', label: 'Solo' }
  ].forEach((m) => {
    const b = el('button', `pill-btn${state.polyMode === m.id ? ' active' : ''}`, m.label);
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

  // Sliders compacts par pupitre + diapason
  const vGrid = el('div', 'satb-voice-grid');
  for (const v of work.voices || []) {
    const ch = el('div', 'satb-voice-channel');
    const head = el('div', 'satb-voice-head');
    head.appendChild(el('span', '', v.name));
    const initPct = Math.round(initialPcts[v.id] ?? 100);
    const pct = el('span', '', `${initPct} %`);
    pctLabelsByVoice.set(v.id, pct);
    const diap = el('button', 'missal-jump-chip', '♪');
    diap.type = 'button';
    diap.title = `1re note ${v.name}`;
    diap.setAttribute('aria-label', `Donner la première note de ${v.name}`);
    diap.addEventListener('click', () => {
      const f = (v.notes || [])[0];
      if (f) audioEngine.playPitchReference(f[2], v.id);
    });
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
      pct.textContent = `${val} %`;
      slider.style.setProperty('--slider-pct', `${val}%`);
      audioEngine.setVoiceSlider(v.id, val, { immediate: false });
    });
    slider.addEventListener('change', () => {
      const val = Number(slider.value);
      audioEngine.setVoiceSlider(v.id, val, { immediate: true });
    });
    slidersByVoice.set(v.id, slider);
    ch.appendChild(slider);
    vGrid.appendChild(ch);
  }
  popover.appendChild(vGrid);
  dockWrap.appendChild(popover);

  // Barre principale 1 ligne Liquid Glass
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
  const durLabel = el('span', '', formatSec((work.totalBeats * 60) / (baseTempo * TEMPO_STEPS[state.polyTempoIdx])));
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

  const mixBtn = el('button', 'chant-dock-pill-btn');
  mixBtn.type = 'button';
  mixBtn.dataset.satbMixerToggle = '1';
  mixBtn.setAttribute('aria-expanded', String(state.polyMixerOpen));
  mixBtn.appendChild(makeIconSvg('sliders'));
  const mixBtnLabel = el('span', '', getPolyShortBadge());
  mixBtn.appendChild(mixBtnLabel);
  mixBtn.addEventListener('click', () => {
    state.polyMixerOpen = !state.polyMixerOpen;
    popover.classList.toggle('hidden', !state.polyMixerOpen);
    mixBtn.setAttribute('aria-expanded', String(state.polyMixerOpen));
  });

  const tempoBtn = el('button', 'chant-dock-pill-btn', formatTempoShort(TEMPO_STEPS[state.polyTempoIdx]));
  tempoBtn.type = 'button';
  tempoBtn.title = 'Vitesse (tempo)';
  tempoBtn.setAttribute('aria-label', 'Changer le tempo');
  tempoBtn.addEventListener('click', () => {
    state.polyTempoIdx = (state.polyTempoIdx + 1) % TEMPO_STEPS.length;
    const m = TEMPO_STEPS[state.polyTempoIdx];
    audioEngine.setTempoMultiplier(m);
    tempoBtn.textContent = formatTempoShort(m);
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
  const subPills = el('div', 'module-pills-scroll');
  subPills.setAttribute('role', 'group');
  subPills.setAttribute('aria-label', 'Sections du répertoire grégorien');
  [
    { id: 'day', label: 'Messe du jour (1962)' },
    { id: 'kyriale', label: 'Kyriale (I–XVIII)' },
    { id: 'classics', label: 'Hymnes & Antiennes' }
  ].forEach((s) => {
    const act = state.gregSub === s.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s.label);
    b.type = 'button';
    b.dataset.gregSub = s.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.gregSub = s.id; renderChants(); });
    subPills.appendChild(b);
  });
  wrap.appendChild(subPills);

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
      card.addEventListener('click', () => { state.activeGregChant = { ...chant, frLabel: label }; renderChants(); });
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
        card.addEventListener('click', () => { state.activeGregChant = full; renderChants(); });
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
    card.addEventListener('click', () => { state.activeGregChant = c; renderChants(); });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

async function renderPolyphonyTab(wrap) {
  const idx = await ensurePolyIndex();
  const worksAll = idx.works || [];

  // Filtre compositeur (Tous / W. A. Mozart / J.-S. Bach / Renaissance)
  const countByComp = { all: worksAll.length, mozart: 0, bach: 0, renaissance: 0 };
  for (const w of worksAll) {
    const ck = w.composerKey || 'renaissance';
    countByComp[ck] = (countByComp[ck] || 0) + 1;
  }

  const compPills = el('div', 'module-pills-scroll');
  compPills.setAttribute('role', 'group');
  compPills.setAttribute('aria-label', 'Filtrer par compositeur');
  [
    { id: 'all', label: `Tout (${countByComp.all})` },
    { id: 'mozart', label: `W. A. Mozart (${countByComp.mozart})` },
    { id: 'bach', label: `J.-S. Bach (${countByComp.bach})` },
    { id: 'renaissance', label: `Renaissance (${countByComp.renaissance})` }
  ].forEach((c) => {
    const act = state.composerFilter === c.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, c.label);
    b.type = 'button';
    b.dataset.polyComp = c.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.composerFilter = c.id; renderChants(); });
    compPills.appendChild(b);
  });
  wrap.appendChild(compPills);

  const seasons = ['all', ...(idx.seasons || [])];
  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Filtrer par temps liturgique');
  for (const s of seasons) {
    const act = state.seasonFilter === s;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s === 'all' ? 'Tous les temps' : s);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => { state.seasonFilter = s; renderChants(); });
    pills.appendChild(b);
  }
  wrap.appendChild(pills);

  const q = norm(state.searchQuery);
  const filtered = worksAll.filter((w) => {
    if (state.composerFilter !== 'all' && (w.composerKey || 'renaissance') !== state.composerFilter) return false;
    if (state.seasonFilter !== 'all' && w.season !== state.seasonFilter) return false;
    if (!q) return true;
    return norm(`${w.title} ${w.composer} ${w.collection || ''} ${w.period} ${w.season} ${w.voicing}`).includes(q);
  });

  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucune œuvre polyphonique trouvée.'));
    return;
  }

  const openWorkCard = async (w) => {
    try {
      const full = await loadPolyWork(w.id);
      state.activePolyWork = full;
      state.polyMode = 'tutti';
      state.polyFocusVoice = '';
      state.polyMixerOpen = false;
      renderChants();
    } catch (err) {
      hostCallbacks.showToast?.(err?.message || 'Partition indisponible hors connexion.');
    }
  };

  // Regroupement élégant par grande œuvre, avec les chefs-d'œuvre majeurs en tête
  const COLLECTION_PRIORITY = [
    'Requiem en ré mineur (K. 626)',
    'Messe du Couronnement (K. 317)',
    'Grande Messe en ut mineur (K. 427)',
    'Vêpres solennelles d’un confesseur (K. 339)',
    'Motets & Hymnes sacrés de Mozart',
    'Messe en si mineur (BWV 232)',
    'Passion selon saint Matthieu (BWV 244)',
    'Passion selon saint Jean (BWV 245)',
    'Motets de Bach (BWV 225–230)',
    'Magnificat en ré majeur (BWV 243)',
    'Oratorio de Noël (BWV 248)',
    'Polyphonie de la Renaissance & Baroque'
  ];
  const groups = new Map();
  for (const w of filtered) {
    const gKey = w.collection || w.composer || 'Polyphonie sacrée';
    if (!groups.has(gKey)) groups.set(gKey, []);
    groups.get(gKey).push(w);
  }
  const orderedGroups = Array.from(groups.entries()).sort(([a], [b]) => {
    const ia = COLLECTION_PRIORITY.indexOf(a);
    const ib = COLLECTION_PRIORITY.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'fr');
  });

  let gIdx = 0;
  for (const [collName, items] of orderedGroups) {
    const det = el('details', 'poly-collection-group');
    if (Boolean(q) || groups.size <= 3 || gIdx < 2) {
      det.open = true;
    }
    const sum = el('summary', 'poly-collection-summary');
    const sumTitle = el('span', 'poly-collection-title', collName);
    const sumCount = el('span', 'missal-badge-pill', `${items.length}`);
    sum.append(sumTitle, sumCount);
    det.appendChild(sum);

    const grid = el('div', 'module-grid poly-collection-grid');
    for (const w of items) {
      const card = el('button', 'module-card-btn');
      card.type = 'button';
      card.dataset.polyWork = w.id;
      const head = el('div', 'module-card-head');
      head.appendChild(el('span', 'module-card-title', w.title));
      head.appendChild(el('span', 'missal-badge-pill', `${w.voiceCount} voix`));
      card.appendChild(head);
      card.appendChild(el('span', 'module-card-sub', `${w.composer} · ${w.season} · ~${formatSec(w.durationSec)}`));
      card.addEventListener('click', () => openWorkCard(w));
      grid.appendChild(card);
    }
    det.appendChild(grid);
    wrap.appendChild(det);
    gIdx += 1;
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
  updateChantsBackLabel();
  const frag = document.createDocumentFragment();

  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', 'Schola & Chorale · Suivi animé hors ligne'));
  hero.appendChild(el('h1', 'prayer-cover-title', 'Chants sacrés'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Partitions grégoriennes 1962 et polyphonies SATB avec défilement automatique et mixeur voix par voix.'));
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
    b.addEventListener('click', () => { state.tab = t.id; renderChants(); });
    mainTabs.appendChild(b);
  });
  frag.appendChild(mainTabs);

  const searchRow = el('div', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = state.tab === 'gregorian'
    ? 'Chercher un chant grégorien (Salve Regina, Kyrie VIII, Veni Creator)…'
    : 'Chercher une œuvre ou un compositeur (Palestrina, Victoria, Bach, Mozart)…';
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
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger toutes les partitions (~7,2 Mo)');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllChantsOffline(dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
  await refreshBodyOnly();
}

function bindOnce() {
  if (initialized) return;
  initialized = true;
  $('btn-chants-back')?.addEventListener('click', () => {
    audioEngine.stop();
    if (state.activeGregChant || state.activePolyWork) {
      state.activeGregChant = null;
      state.activePolyWork = null;
      renderChants();
    } else {
      hostCallbacks.onExit?.();
    }
  });
}

export async function openChants(opts = {}) {
  hostCallbacks = {
    onExit: opts.onExit || hostCallbacks.onExit,
    showToast: opts.showToast || hostCallbacks.showToast
  };
  bindOnce();

  if (!state.dateIso) state.dateIso = todayIso();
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
  if (opts.initialQuery) {
    const q = String(opts.initialQuery);
    state.searchQuery = q;
    state.activeGregChant = null;
    state.activePolyWork = null;
    if (/palestrina|victoria|josquin|bach|mozart|tallis|allegri|lotti|polyphonie|motet/i.test(q)) {
      state.tab = 'polyphony';
    } else {
      state.tab = 'gregorian';
      state.gregSub = 'classics';
    }
  }

  await renderChants();
}
