/* =========================================================
   MODULE 5 : CHANTS SACRÉS (GRÉGORIEN 1962 & POLYPHONIE SATB)
   - Répertoire grégorien complet de l'année liturgique 1962
     (869 propres de Messe, 14 Kyriale / 50 pièces, 33 hymnes & antiennes)
   - Polyphonie sacrée (36 chefs-d'œuvre : Josquin, Palestrina, Victoria,
     Morales, Lassus, Tallis, Allegri, Lotti, Bach, Mozart)
   - Partitions SVG vectorielles (neumes carrés & multi-portées SATB)
   - Lecteur & mixeur SATB temps réel (Tutti, Solo, Ma voix en avant,
     sliders par pupitre, diapason, tempo, boucle, 100 % hors ligne)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import {
  renderGabcScoreSvg,
  gabcToAudioSequence,
  renderPolyphonyScoreSvg,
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
let hostCallbacks = {
  onExit: () => {},
  showToast: () => {}
};

const state = {
  tab: 'gregorian', // 'gregorian' | 'polyphony'
  gregSub: 'day', // 'day' | 'kyriale' | 'classics'
  dateIso: '',
  searchQuery: '',
  seasonFilter: 'all',
  // Active detail view
  activeGregChant: null,
  activePolyWork: null,
  polyPageMeasure: 1,
  polyMode: 'tutti', // 'tutti' | 'solo' | 'boost'
  polyFocusVoice: '',
  polyTempoMult: 1.0,
  polyLoop: false,
  gregTempoMult: 1.0
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftIso(iso, deltaDays) {
  const [y, m, d] = String(iso || todayIso()).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const clampedYear = Math.max(2025, Math.min(2035, dt.getFullYear()));
  if (dt.getFullYear() !== clampedYear) return iso;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatDateFr(iso) {
  try {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  } catch {
    return iso;
  }
}

function formatSec(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Ressource indisponible hors connexion (${url}).`);
  return r.json();
}

async function ensureGregIndex() {
  if (!gregIndexCache) gregIndexCache = await fetchJson(GREG_INDEX_URL);
  return gregIndexCache;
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

async function downloadAllChantsOffline(statusEl, btn) {
  btn.disabled = true;
  try {
    const polyIdx = await ensurePolyIndex();
    const urls = [
      GREG_INDEX_URL,
      GREG_KYRIALE_URL,
      GREG_CLASSICS_URL,
      GREG_PROPERS_MAP_URL,
      POLY_INDEX_URL,
      ...Array.from({ length: 10 }, (_, i) => `./data/chants/gregorian/propers/b${i}.json`),
      ...(polyIdx.works || []).map((w) => `./data/chants/polyphony/works/${encodeURIComponent(w.id)}.json`)
    ];
    let done = 0;
    for (let i = 0; i < urls.length; i += 6) {
      const batch = urls.slice(i, i + 6);
      await Promise.all(
        batch.map(async (u) => {
          try { await fetch(u); } catch {}
          done += 1;
        })
      );
      if (statusEl) statusEl.textContent = `Téléchargement hors ligne : ${done} / ${urls.length} partitions…`;
    }
    if (statusEl) statusEl.textContent = 'Tout le répertoire Grégorien 1962 + Polyphonie SATB est prêt hors connexion ✓ (~1,7 Mo)';
    hostCallbacks.showToast?.('Partitions grégoriennes & polyphoniques prêtes hors ligne ✓');
  } finally {
    btn.disabled = false;
  }
}

/* =========================================================
   RENDU : LECTEUR D'UNE PARTITION GRÉGORIENNE (GABC -> SVG + AUDIO)
   ========================================================= */
function renderGregorianDetail(container, chant) {
  audioEngine.stop();
  const seq = gabcToAudioSequence(chant.gabc);
  audioEngine.load([{ id: 'G', notes: seq.notes }], seq.totalBeats, 106);
  audioEngine.setTempoMultiplier(state.gregTempoMult);

  const frag = document.createDocumentFragment();

  const topBar = el('div', 'module-controls-bar');
  const backBtn = el('button', 'btn-outline-ios', '← Retour au répertoire grégorien');
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    audioEngine.stop();
    state.activeGregChant = null;
    renderChants();
  });
  topBar.appendChild(backBtn);
  frag.appendChild(topBar);

  const sheet = el('article', 'prayer-sheet');
  const kickerParts = [];
  if (chant.frLabel) kickerParts.push(chant.frLabel);
  if (chant.category) kickerParts.push(chant.category);
  if (chant.mode) kickerParts.push(`Mode ${chant.mode}`);
  sheet.appendChild(el('span', 'module-kicker', kickerParts.join(' · ') || 'Chant grégorien'));
  sheet.appendChild(el('h1', 'prayer-cover-title', chant.title));

  // Lecteur audio grégorien intégré
  const playerCard = el('div', 'satb-mixer-card');
  const row = el('div', 'satb-transport-row');

  const playBtn = el('button', 'btn-primary-soft', '▶ Écouter la mélodie');
  playBtn.type = 'button';
  playBtn.dataset.chantPlay = 'greg';
  const stopBtn = el('button', 'btn-outline-ios', '■ Stop');
  stopBtn.type = 'button';
  const pitchBtn = el('button', 'btn-outline-ios', '♪ Intonation');
  pitchBtn.type = 'button';
  pitchBtn.title = 'Donner la première note (diapason)';

  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else audioEngine.play();
  });
  stopBtn.addEventListener('click', () => audioEngine.stop());
  pitchBtn.addEventListener('click', () => {
    const firstNote = seq.notes[0];
    if (firstNote) audioEngine.playPitchReference(firstNote[2], 'G');
  });

  row.append(playBtn, stopBtn, pitchBtn);
  playerCard.appendChild(row);

  // Vitesse (Tempo)
  const tempoRow = el('div', 'module-pills-scroll');
  tempoRow.setAttribute('role', 'group');
  tempoRow.setAttribute('aria-label', 'Tempo grégorien');
  [
    { m: 0.78, label: 'Lent (78 %)' },
    { m: 1.0, label: 'Normal (100 %)' },
    { m: 1.18, label: 'Allant (118 %)' }
  ].forEach((t) => {
    const active = Math.abs(state.gregTempoMult - t.m) < 0.03;
    const tb = el('button', `pill-btn${active ? ' active' : ''}`, t.label);
    tb.type = 'button';
    tb.setAttribute('aria-pressed', String(active));
    tb.addEventListener('click', () => {
      state.gregTempoMult = t.m;
      audioEngine.setTempoMultiplier(t.m);
      tempoRow.querySelectorAll('.pill-btn').forEach((b) => {
        const isMe = b === tb;
        b.classList.toggle('active', isMe);
        b.setAttribute('aria-pressed', String(isMe));
      });
    });
    tempoRow.appendChild(tb);
  });
  playerCard.appendChild(tempoRow);

  // Barre de progression cliquable
  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', 'Avancement du chant grégorien');
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  progWrap.style.cursor = 'pointer';
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  progWrap.addEventListener('click', (e) => {
    const rect = progWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    audioEngine.seek(ratio * seq.totalBeats);
  });
  const timeLabel = el('p', 'field-help', `Durée estimée : ${formatSec((seq.totalBeats * 60) / (106 * state.gregTempoMult))} · ${seq.notes.length} notes neumatiques (100 % hors ligne)`);
  playerCard.append(progWrap, timeLabel);

  audioEngine.onStateChange = (playing) => {
    playBtn.textContent = playing ? '❚❚ Pause' : '▶ Écouter la mélodie';
  };
  audioEngine.onProgress = (beat, total) => {
    const pct = total > 0 ? Math.min(100, Math.round((beat / total) * 100)) : 0;
    progFill.style.width = `${pct}%`;
    progWrap.setAttribute('aria-valuenow', String(pct));
  };
  sheet.appendChild(playerCard);

  // Partition vectorielle SVG (neumes carrés)
  const scoreBox = el('div', 'chant-score-box');
  scoreBox.appendChild(renderGabcScoreSvg(chant.gabc, { ariaLabel: `Partition grégorienne : ${chant.title}` }));
  sheet.appendChild(scoreBox);

  // Texte latin complet
  if (chant.latin) {
    const latSec = el('section', 'missal-section');
    const h2 = el('h2', 'missal-section-title');
    h2.appendChild(el('span', '', 'Texte latin'));
    latSec.appendChild(h2);
    latSec.appendChild(el('p', 'missal-body-text missal-col-latin', chant.latin));
    sheet.appendChild(latSec);
  }

  sheet.appendChild(el('p', 'missal-source-credit', `Source : ${chant.source || 'GregoBase (CC0 / domaine public)'}.`));
  frag.appendChild(sheet);
  container.replaceChildren(frag);
  container.scrollTop = 0;
}

/* =========================================================
   RENDU : STUDIO DE RÉPÉTITION POLYPHONIE SATB (VOIX ENSEMBLE & VOIX PAR VOIX)
   ========================================================= */
function applyPolyphonyPreset(work) {
  const vols = {};
  for (const v of work.voices || []) {
    if (state.polyMode === 'tutti' || !state.polyFocusVoice) {
      vols[v.id] = 1.0;
    } else if (state.polyMode === 'solo') {
      vols[v.id] = v.id === state.polyFocusVoice ? 1.0 : 0.0;
    } else if (state.polyMode === 'boost') {
      vols[v.id] = v.id === state.polyFocusVoice ? 1.0 : 0.28;
    }
  }
  audioEngine.setAllVolumes(vols);
  return vols;
}

function renderPolyphonyDetail(container, work) {
  audioEngine.stop();
  const tracks = (work.voices || []).map((v) => ({ id: v.id, notes: v.notes || [] }));
  audioEngine.load(tracks, work.totalBeats, work.tempo || 82);
  audioEngine.setTempoMultiplier(state.polyTempoMult);
  audioEngine.setLoop(state.polyLoop, 0, work.totalBeats);
  const initialVols = applyPolyphonyPreset(work);

  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const totalMeasures = Math.max(1, Math.ceil((work.totalBeats || 16) / beatsPerMeasure));

  const frag = document.createDocumentFragment();

  const topBar = el('div', 'module-controls-bar');
  const backBtn = el('button', 'btn-outline-ios', '← Retour aux polyphonies');
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    audioEngine.stop();
    state.activePolyWork = null;
    renderChants();
  });
  topBar.appendChild(backBtn);
  frag.appendChild(topBar);

  const sheet = el('article', 'prayer-sheet');
  sheet.appendChild(el('span', 'module-kicker', `${work.period} · ${work.season} · ${work.voicing}`));
  sheet.appendChild(el('h1', 'prayer-cover-title', work.title));
  sheet.appendChild(el('p', 'lp-intro-subtitle', work.composer));

  // === MIXEUR DE RÉPÉTITION SATB (VOIX ENSEMBLE & VOIX PAR VOIX) ===
  const mixer = el('section', 'satb-mixer-card');
  mixer.setAttribute('aria-label', 'Mixeur polyphonique voix ensemble et voix par voix');

  // 1. Transport principal
  const transport = el('div', 'satb-transport-row');
  const playBtn = el('button', 'btn-primary-soft', '▶ Lire (Tutti)');
  playBtn.type = 'button';
  playBtn.dataset.satbPlay = '1';
  const stopBtn = el('button', 'btn-outline-ios', '■ Stop');
  stopBtn.type = 'button';
  const loopBtn = el('button', `pill-btn${state.polyLoop ? ' active' : ''}`, '↻ Boucle');
  loopBtn.type = 'button';
  loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  loopBtn.addEventListener('click', () => {
    state.polyLoop = !state.polyLoop;
    audioEngine.setLoop(state.polyLoop, 0, work.totalBeats);
    loopBtn.classList.toggle('active', state.polyLoop);
    loopBtn.setAttribute('aria-pressed', String(state.polyLoop));
  });
  playBtn.addEventListener('click', () => {
    if (audioEngine.isPlaying) audioEngine.pause();
    else audioEngine.play();
  });
  stopBtn.addEventListener('click', () => audioEngine.stop());
  transport.append(playBtn, stopBtn, loopBtn);
  mixer.appendChild(transport);

  // 2. Modes d'écoute rapide : Tutti / Ma voix en avant / Voix seule (Solo)
  const modePills = el('div', 'module-pills-scroll');
  modePills.setAttribute('role', 'group');
  modePills.setAttribute('aria-label', 'Mode de répétition des voix');

  const slidersByVoice = new Map();
  const pctLabelsByVoice = new Map();
  let scoreBoxRef = null;
  let pageInfoRef = null;

  function syncMixerUiFromState() {
    const vols = applyPolyphonyPreset(work);
    for (const v of work.voices || []) {
      const val = Math.round((vols[v.id] ?? 1) * 100);
      const sl = slidersByVoice.get(v.id);
      if (sl) sl.value = String(val);
      const lb = pctLabelsByVoice.get(v.id);
      if (lb) lb.textContent = `${val} %`;
    }
    modePills.querySelectorAll('[data-satb-mode]').forEach((b) => {
      const act = b.dataset.satbMode === state.polyMode;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    voicePills.querySelectorAll('[data-satb-voice]').forEach((b) => {
      const act = b.dataset.satbVoice === (state.polyMode === 'tutti' ? '' : state.polyFocusVoice);
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    updatePlayLabel(audioEngine.isPlaying);
    if (scoreBoxRef) refreshScoreSvg();
  }

  function updatePlayLabel(playing) {
    if (playing) {
      playBtn.textContent = '❚❚ Pause';
    } else if (state.polyMode === 'tutti') {
      playBtn.textContent = '▶ Voix ensemble (Tutti)';
    } else if (state.polyMode === 'solo') {
      playBtn.textContent = `▶ Solo ${state.polyFocusVoice}`;
    } else {
      playBtn.textContent = `▶ ${state.polyFocusVoice} en avant`;
    }
  }

  [
    { id: 'tutti', label: 'Voix ensemble (Tutti)' },
    { id: 'boost', label: 'Ma voix en avant (100 % / 28 %)' },
    { id: 'solo', label: 'Voix par voix (Solo)' }
  ].forEach((m) => {
    const b = el('button', `pill-btn${state.polyMode === m.id ? ' active' : ''}`, m.label);
    b.type = 'button';
    b.dataset.satbMode = m.id;
    b.setAttribute('aria-pressed', String(state.polyMode === m.id));
    b.addEventListener('click', () => {
      state.polyMode = m.id;
      if (m.id !== 'tutti' && !state.polyFocusVoice) {
        state.polyFocusVoice = work.voices?.[0]?.id || '';
      }
      if (m.id === 'tutti') state.polyFocusVoice = '';
      syncMixerUiFromState();
    });
    modePills.appendChild(b);
  });
  mixer.appendChild(modePills);

  // 3. Sélection directe du pupitre (Soprano / Alto / Ténor / Basse)
  const voicePills = el('div', 'module-pills-scroll');
  voicePills.setAttribute('role', 'group');
  voicePills.setAttribute('aria-label', 'Choisir un pupitre à travailler');
  for (const v of work.voices || []) {
    const isAct = state.polyMode !== 'tutti' && state.polyFocusVoice === v.id;
    const vb = el('button', `pill-btn${isAct ? ' active' : ''}`, `${v.name} (${v.id})`);
    vb.type = 'button';
    vb.dataset.satbVoice = v.id;
    vb.setAttribute('aria-pressed', String(isAct));
    vb.addEventListener('click', () => {
      state.polyFocusVoice = v.id;
      if (state.polyMode === 'tutti') state.polyMode = 'boost';
      syncMixerUiFromState();
    });
    voicePills.appendChild(vb);
  }
  mixer.appendChild(voicePills);

  // 4. Contrôle Tempo
  const tempoRow = el('div', 'module-pills-scroll');
  tempoRow.setAttribute('role', 'group');
  tempoRow.setAttribute('aria-label', 'Tempo de répétition');
  [
    { m: 0.72, label: '72 % (Travail lent)' },
    { m: 0.85, label: '85 %' },
    { m: 1.0, label: '100 % (Tempo)' },
    { m: 1.12, label: '112 %' }
  ].forEach((t) => {
    const active = Math.abs(state.polyTempoMult - t.m) < 0.03;
    const tb = el('button', `pill-btn${active ? ' active' : ''}`, t.label);
    tb.type = 'button';
    tb.setAttribute('aria-pressed', String(active));
    tb.addEventListener('click', () => {
      state.polyTempoMult = t.m;
      audioEngine.setTempoMultiplier(t.m);
      tempoRow.querySelectorAll('.pill-btn').forEach((b) => {
        const isMe = b === tb;
        b.classList.toggle('active', isMe);
        b.setAttribute('aria-pressed', String(isMe));
      });
    });
    tempoRow.appendChild(tb);
  });
  mixer.appendChild(tempoRow);

  // 5. Barre de progression cliquable + mesure courante
  const progWrap = el('div', 'chant-progress-bar');
  progWrap.setAttribute('role', 'slider');
  progWrap.setAttribute('aria-label', 'Position dans la polyphonie');
  progWrap.setAttribute('aria-valuemin', '0');
  progWrap.setAttribute('aria-valuemax', '100');
  progWrap.setAttribute('aria-valuenow', '0');
  progWrap.tabIndex = 0;
  progWrap.style.cursor = 'pointer';
  const progFill = el('div', 'chant-progress-fill');
  progWrap.appendChild(progFill);
  progWrap.addEventListener('click', (e) => {
    const rect = progWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    audioEngine.seek(ratio * work.totalBeats);
  });
  const progLabel = el('p', 'field-help', `Mesure 1 / ${totalMeasures} · Durée ~${formatSec((work.totalBeats * 60) / ((work.tempo || 82) * state.polyTempoMult))}`);
  mixer.append(progWrap, progLabel);

  // 6. Sliders individuels par pupitre + Diapason (note de départ de chaque voix)
  const vGrid = el('div', 'satb-voice-grid');
  for (const v of work.voices || []) {
    const ch = el('div', 'satb-voice-channel');
    const head = el('div', 'satb-voice-head');
    head.appendChild(el('span', '', `${v.name}`));
    const pct = el('span', '', `${Math.round((initialVols[v.id] ?? 1) * 100)} %`);
    pctLabelsByVoice.set(v.id, pct);
    head.appendChild(pct);
    ch.appendChild(head);

    const slider = el('input', 'satb-voice-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = String(Math.round((initialVols[v.id] ?? 1) * 100));
    slider.setAttribute('aria-label', `Volume ${v.name}`);
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      pct.textContent = `${val} %`;
      audioEngine.setVoiceVolume(v.id, val / 100);
    });
    slidersByVoice.set(v.id, slider);
    ch.appendChild(slider);

    const chActions = el('div', 'satb-transport-row');
    chActions.style.marginBottom = '0';
    const soloBtn = el('button', 'missal-jump-chip', 'Solo');
    soloBtn.type = 'button';
    soloBtn.addEventListener('click', () => {
      state.polyMode = 'solo';
      state.polyFocusVoice = v.id;
      syncMixerUiFromState();
    });
    const diapBtn = el('button', 'missal-jump-chip', '♪ Note 1');
    diapBtn.type = 'button';
    diapBtn.title = `Entendre la première note de ${v.name}`;
    diapBtn.addEventListener('click', () => {
      const firstN = (v.notes || [])[0];
      if (firstN) audioEngine.playPitchReference(firstN[2], v.id);
    });
    chActions.append(soloBtn, diapBtn);
    ch.appendChild(chActions);
    vGrid.appendChild(ch);
  }
  mixer.appendChild(vGrid);

  audioEngine.onStateChange = (playing) => updatePlayLabel(playing);
  audioEngine.onProgress = (beat, total) => {
    const pct = total > 0 ? Math.min(100, Math.round((beat / total) * 100)) : 0;
    progFill.style.width = `${pct}%`;
    progWrap.setAttribute('aria-valuenow', String(pct));
    const curM = Math.min(totalMeasures, Math.floor(beat / beatsPerMeasure) + 1);
    progLabel.textContent = `Mesure ${curM} / ${totalMeasures} · ${pct} %`;
  };
  sheet.appendChild(mixer);

  // === PARTITION VECTORIELLE SVG MULTI-PORTÉES (PAGINÉE PAR 8 MESURES) ===
  const scoreCtrl = el('div', 'module-controls-bar');
  const prevPageBtn = el('button', 'btn-outline-ios', '‹ Mesures préc.');
  prevPageBtn.type = 'button';
  pageInfoRef = el('span', 'field-help', '');
  pageInfoRef.style.margin = '0 auto';
  const nextPageBtn = el('button', 'btn-outline-ios', 'Mesures suiv. ›');
  nextPageBtn.type = 'button';

  scoreBoxRef = el('div', 'chant-score-box');

  function refreshScoreSvg() {
    const res = renderPolyphonyScoreSvg(work, {
      startMeasure: state.polyPageMeasure,
      measuresPerPage: 8,
      focusVoiceId: state.polyMode === 'tutti' ? '' : state.polyFocusVoice
    });
    scoreBoxRef.replaceChildren(res.svg);
    pageInfoRef.textContent = `Partition · Mesures ${res.startMeasure}–${res.endMeasure} sur ${res.totalMeasures}`;
    prevPageBtn.disabled = res.startMeasure <= 1;
    nextPageBtn.disabled = res.endMeasure >= res.totalMeasures;
  }

  prevPageBtn.addEventListener('click', () => {
    state.polyPageMeasure = Math.max(1, state.polyPageMeasure - 8);
    refreshScoreSvg();
  });
  nextPageBtn.addEventListener('click', () => {
    state.polyPageMeasure = Math.min(Math.max(1, totalMeasures - 7), state.polyPageMeasure + 8);
    refreshScoreSvg();
  });
  scoreCtrl.append(prevPageBtn, pageInfoRef, nextPageBtn);
  sheet.append(scoreCtrl, scoreBoxRef);
  refreshScoreSvg();

  // === TEXTE LATIN & TRADUCTION FRANÇAISE ===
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

  sheet.appendChild(el('p', 'missal-source-credit', `Édition : ${work.source || 'Domaine public'} · Synthèse vocale multi-pupitres 100 % hors ligne.`));
  frag.appendChild(sheet);
  container.replaceChildren(frag);
  container.scrollTop = 0;
}

/* =========================================================
   RENDU : ONGLET GRÉGORIEN 1962 (MESSE DU JOUR / KYRIALE / CLASSIQUES)
   ========================================================= */
async function renderGregorianTab(wrap) {
  const subPills = el('div', 'module-pills-scroll');
  subPills.setAttribute('role', 'group');
  subPills.setAttribute('aria-label', 'Sections du répertoire grégorien');
  [
    { id: 'day', label: 'Messe du jour (1962)' },
    { id: 'kyriale', label: 'Kyriale (Messes I–XVIII)' },
    { id: 'classics', label: 'Hymnes & Antiennes (33)' }
  ].forEach((s) => {
    const act = state.gregSub === s.id;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s.label);
    b.type = 'button';
    b.dataset.gregSub = s.id;
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.gregSub = s.id;
      renderChants();
    });
    subPills.appendChild(b);
  });
  wrap.appendChild(subPills);

  const q = norm(state.searchQuery);

  if (state.gregSub === 'day' && !q) {
    // Propres grégoriens du jour (aligné sur le calendrier 1962 du Missel !)
    const dateNav = el('div', 'missal-date-nav');
    dateNav.style.marginBottom = '12px';
    const prevBtn = el('button', 'missal-day-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', 'Jour précédent');
    prevBtn.addEventListener('click', () => {
      state.dateIso = shiftIso(state.dateIso, -1);
      renderChants();
    });
    const dateInput = el('input', 'missal-date-input');
    dateInput.type = 'date';
    dateInput.min = '2025-01-01';
    dateInput.max = '2035-12-31';
    dateInput.value = state.dateIso;
    dateInput.setAttribute('aria-label', 'Choisir la date liturgique 1962');
    dateInput.addEventListener('change', () => {
      if (dateInput.value) {
        state.dateIso = dateInput.value;
        renderChants();
      }
    });
    const todayBtn = el('button', 'missal-today-btn', 'Auj.');
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', () => {
      state.dateIso = todayIso();
      renderChants();
    });
    const nextBtn = el('button', 'missal-day-btn', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', 'Jour suivant');
    nextBtn.addEventListener('click', () => {
      state.dateIso = shiftIso(state.dateIso, 1);
      renderChants();
    });
    dateNav.append(prevBtn, dateInput, todayBtn, nextBtn);
    wrap.appendChild(dateNav);

    const year = Number(state.dateIso.slice(0, 4)) || new Date().getFullYear();
    const [cal, pMap] = await Promise.all([loadMissalYearCal(year), ensureGregPropersMap()]);
    const dayEntry = cal?.[state.dateIso];
    const firstMass = dayEntry?.m?.[0];

    const feastCard = el('div', 'info-card');
    feastCard.appendChild(el('strong', '', firstMass?.t || 'Messe du jour (1962)'));
    feastCard.appendChild(el('p', 'field-help', `${formatDateFr(state.dateIso)}${firstMass?.r ? ` · ${firstMass.r}` : ''}`));
    wrap.appendChild(feastCard);

    const slug = firstMass?.p || '';
    const chantIds = pMap?.[slug];
    if (!chantIds) {
      wrap.appendChild(el('p', 'empty-sub', 'Aucun propre grégorien associé à cette férie. Consultez le Kyriale ou les Hymnes & Antiennes ci-dessus.'));
      return;
    }

    const PART_ORDER = [
      ['introit', 'Introït'],
      ['gradual', 'Graduel'],
      ['alleluia', 'Alléluia'],
      ['tract', 'Trait'],
      ['sequence', 'Séquence'],
      ['offertory', 'Offertoire'],
      ['communion', 'Communion']
    ];

    const grid = el('div', 'module-grid');
    for (const [key, label] of PART_ORDER) {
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
        state.activeGregChant = { ...chant, frLabel: label };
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
          state.activeGregChant = full;
          renderChants();
        });
        grid.appendChild(card);
      }
      wrap.appendChild(grid);
    }
    return;
  }

  // Classiques (ou recherche globale dans Classiques + Kyriale)
  const [classics, kyr] = await Promise.all([ensureGregClassics(), ensureGregKyriale()]);
  let items = [...(classics.items || [])];
  if (q) {
    items = [
      ...items,
      ...Object.values(kyr.chants || {})
    ].filter((c) => norm(`${c.title} ${c.category || ''} ${c.latin || ''} ${c.frLabel || ''}`).includes(q));
  }

  if (items.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucun chant grégorien ne correspond à cette recherche.'));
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
      state.activeGregChant = c;
      renderChants();
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

/* =========================================================
   RENDU : ONGLET POLYPHONIE SACRÉE (36 CHEFS-D'ŒUVRE SATB)
   ========================================================= */
async function renderPolyphonyTab(wrap) {
  const idx = await ensurePolyIndex();
  const seasons = ['all', ...(idx.seasons || [])];

  const pills = el('div', 'module-pills-scroll');
  pills.setAttribute('role', 'group');
  pills.setAttribute('aria-label', 'Filtrer par temps liturgique');
  for (const s of seasons) {
    const act = state.seasonFilter === s;
    const b = el('button', `pill-btn${act ? ' active' : ''}`, s === 'all' ? `Toutes (${idx.worksCount})` : s);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(act));
    b.addEventListener('click', () => {
      state.seasonFilter = s;
      renderChants();
    });
    pills.appendChild(b);
  }
  wrap.appendChild(pills);

  const q = norm(state.searchQuery);
  const filtered = (idx.works || []).filter((w) => {
    if (state.seasonFilter !== 'all' && w.season !== state.seasonFilter) return false;
    if (!q) return true;
    return norm(`${w.title} ${w.composer} ${w.period} ${w.season} ${w.voicing}`).includes(q);
  });

  if (filtered.length === 0) {
    wrap.appendChild(el('p', 'empty-sub', 'Aucune œuvre polyphonique ne correspond à cette recherche.'));
    return;
  }

  const grid = el('div', 'module-grid');
  for (const w of filtered) {
    const card = el('button', 'module-card-btn');
    card.type = 'button';
    card.dataset.polyWork = w.id;
    const head = el('div', 'module-card-head');
    head.appendChild(el('span', 'module-card-title', w.title));
    head.appendChild(el('span', 'missal-badge-pill', `${w.voiceCount} voix`));
    card.appendChild(head);
    card.appendChild(el('span', 'module-card-sub', `${w.composer} · ${w.season} · ~${formatSec(w.durationSec)}`));
    card.addEventListener('click', async () => {
      try {
        const full = await loadPolyWork(w.id);
        state.activePolyWork = full;
        state.polyPageMeasure = 1;
        state.polyMode = 'tutti';
        state.polyFocusVoice = '';
        renderChants();
      } catch (err) {
        hostCallbacks.showToast?.(err?.message || 'Partition indisponible hors connexion.');
      }
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
}

/* =========================================================
   RENDU PRINCIPAL DE LA VUE CHANTS SACRÉS
   ========================================================= */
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
  const frag = document.createDocumentFragment();

  const hero = el('div', 'lp-header-block module-hero-card');
  hero.appendChild(el('span', 'module-kicker', 'Schola & Chorale · Partitions & Audio hors ligne'));
  hero.appendChild(el('h1', 'prayer-cover-title', 'Chants sacrés'));
  hero.appendChild(el('p', 'lp-intro-subtitle', 'Répertoire grégorien 1962 (neumes carrés) & Polyphonie sacrée avec mixeur voix ensemble / voix par voix (SATB).'));
  frag.appendChild(hero);

  // Onglets principaux : Grégorien 1962 | Polyphonie sacrée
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
      renderChants();
    });
    mainTabs.appendChild(b);
  });
  frag.appendChild(mainTabs);

  // Recherche
  const searchRow = el('div', 'module-search-row');
  const input = el('input', 'module-search-input');
  input.type = 'search';
  input.placeholder = state.tab === 'gregorian'
    ? 'Chercher un chant grégorien (Salve Regina, Kyrie VIII, Veni Creator)…'
    : 'Chercher une œuvre ou un compositeur (Palestrina, Victoria, Bach, Mozart)…';
  input.setAttribute('aria-label', 'Rechercher dans les chants sacrés');
  input.value = state.searchQuery;
  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    renderChants();
  });
  searchRow.appendChild(input);
  frag.appendChild(searchRow);

  const bodyWrap = el('div', '');
  frag.appendChild(bodyWrap);

  try {
    if (state.tab === 'gregorian') {
      await renderGregorianTab(bodyWrap);
    } else {
      await renderPolyphonyTab(bodyWrap);
    }
  } catch (err) {
    const box = el('div', 'info-card');
    box.appendChild(el('strong', '', 'Répertoire indisponible hors connexion'));
    box.appendChild(el('p', 'field-help', err?.message || 'Connectez-vous ou utilisez le bouton Mode avion ci-dessous.'));
    bodyWrap.replaceChildren(box);
  }

  // Téléchargement Mode avion
  const offBar = el('div', 'missal-offline-bar');
  const dlBtn = el('button', 'btn-outline-ios missal-offline-btn', 'Mode avion : télécharger toutes les partitions (~1,7 Mo)');
  dlBtn.type = 'button';
  const dlStatus = el('span', 'field-help missal-offline-status', '');
  dlBtn.addEventListener('click', () => downloadAllChantsOffline(dlStatus, dlBtn));
  offBar.append(dlBtn, dlStatus);
  frag.appendChild(offBar);

  container.replaceChildren(frag);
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
