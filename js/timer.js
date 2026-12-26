/* =========================================================
   MINUTEUR DE RECUEILLEMENT / ORAISON SILENCIEUSE
   - Chargé dynamiquement uniquement si l'utilisateur touche l'icône Minuteur
   - Doux tintement harmonique Web Audio API à la fin (0 fichier audio, 100 % hors-ligne)
   ========================================================= */

import { L, t } from './i18n.js';

let intervalId = null;
let endAtMs = 0;
let remainingSec = 0;
let selectedMinutes = 15;
let running = false;
let audioCtx = null;
let timerWakeLock = null;
let timerWakeLockRequesting = false;
let visibilityBound = false;
let langListenerBound = false;

function getWakeLockReadyText() {
  return L(
    'Écran maintenu allumé · sonnerie prête',
    'Screen kept awake · bell ready',
    'Pantalla encendida · campana lista'
  );
}

function getRunningReadyText() {
  return L(
    'Minuteur en cours · sonnerie prête',
    'Timer running · bell ready',
    'Temporizador en curso · campana lista'
  );
}

function updateFloatingTimerPill() {
  const badge = document.getElementById('floating-timer-pill');
  if (!badge) return;
  badge.setAttribute('aria-label', t('common.timerRunningAria'));
  if (running && remainingSec > 0) {
    badge.textContent = `${L('Oraison', 'Prayer', 'Oración')} · ${formatMmSs(remainingSec)}`;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    // Amorçage silencieux synchrone dans le geste utilisateur (indispensable sur iPhone Safari)
    const buf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
    const src = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.00001, audioCtx.currentTime);
    src.buffer = buf;
    src.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(0);
  } catch {
    // Ignoré si audio non disponible
  }
}

async function acquireTimerWakeLock() {
  if (!('wakeLock' in navigator) || timerWakeLock || timerWakeLockRequesting || !running) return;
  timerWakeLockRequesting = true;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!running) {
      try { await sentinel.release(); } catch { /* ignoré */ }
      return;
    }
    timerWakeLock = sentinel;
    timerWakeLock.addEventListener('release', () => {
      timerWakeLock = null;
      const st = document.getElementById('prayer-timer-status');
      if (st && !running) st.textContent = '';
    });
    const st = document.getElementById('prayer-timer-status');
    if (st && running) st.textContent = getWakeLockReadyText();
  } catch {
    // Silencieux si refusé
  } finally {
    timerWakeLockRequesting = false;
  }
}

async function releaseTimerWakeLock() {
  if (timerWakeLock) {
    try {
      await timerWakeLock.release();
    } catch {
      // Ignoré
    }
    timerWakeLock = null;
  }
  const st = document.getElementById('prayer-timer-status');
  if (st) st.textContent = '';
}

function bindVisibilityWakeLockOnce() {
  if (visibilityBound) return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && running && !timerWakeLock) {
      acquireTimerWakeLock();
    }
  });
  if (!langListenerBound) {
    langListenerBound = true;
    window.addEventListener('mpq:lang-changed', () => {
      updateFloatingTimerPill();
    });
  }
}

function formatMmSs(totalSec) {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function playGentleBell() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    // Accord doux de clochette (fondamentale 528 Hz + harmonique 1056 Hz)
    [528, 1056].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.14 : 0.04, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 2.7);
    });
  } catch {
    // Silencieux si audio bloqué
  }
}

let activeTimerOnClose = null;

export function openPrayerTimerSheet({ showToast, onOpen, onClose, initialMinutes = null } = {}) {
  bindVisibilityWakeLockOnce();
  const hasExplicitMin = Number.isFinite(Number(initialMinutes)) && Number(initialMinutes) >= 1;
  if (hasExplicitMin) {
    if (running) stopTimer();
    selectedMinutes = Math.max(1, Math.min(180, Math.round(Number(initialMinutes))));
    remainingSec = selectedMinutes * 60;
  } else if (!running && ![5, 10, 15, 20, 30, 60].includes(selectedMinutes)) {
    selectedMinutes = 10;
    remainingSec = 600;
  }
  const existingModal = document.getElementById('prayer-timer-overlay');
  if (existingModal) {
    existingModal.remove();
    const prevClose = activeTimerOnClose;
    activeTimerOnClose = null;
    prevClose?.();
  }
  activeTimerOnClose = onClose || null;

  const overlay = document.createElement('div');
  overlay.id = 'prayer-timer-overlay';
  overlay.className = 'tour-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', t('common.timerTitle'));

  const closeOverlay = () => {
    overlay.remove();
    activeTimerOnClose = null;
    onClose?.();
  };

  const card = document.createElement('div');
  card.className = 'tour-card timer-card';

  const head = document.createElement('div');
  head.className = 'tour-top-bar';
  const title = document.createElement('span');
  title.className = 'tour-kicker';
  title.textContent = L('Oraison silencieuse', 'Silent Prayer', 'Oración silenciosa');
  const closeBtn = document.createElement('button');
  closeBtn.id = 'btn-timer-close';
  closeBtn.type = 'button';
  closeBtn.className = 'tour-skip-btn';
  closeBtn.textContent = t('common.close');
  closeBtn.setAttribute('aria-label', t('common.close'));
  closeBtn.addEventListener('click', closeOverlay);
  head.append(title, closeBtn);
  card.appendChild(head);

  const h2 = document.createElement('h2');
  h2.className = 'tour-title';
  h2.textContent = L('Minuteur de recueillement', 'Recollection Timer', 'Temporizador de recogimiento');
  card.appendChild(h2);

  const display = document.createElement('div');
  display.id = 'prayer-timer-display';
  display.className = 'timer-clock-display';
  display.textContent = formatMmSs(remainingSec > 0 ? remainingSec : selectedMinutes * 60);
  card.appendChild(display);

  const statusLine = document.createElement('p');
  statusLine.id = 'prayer-timer-status';
  statusLine.className = 'field-help timer-status-line';
  if (running) {
    statusLine.textContent = timerWakeLock ? getWakeLockReadyText() : getRunningReadyText();
  }
  card.appendChild(statusLine);

  const presetsRow = document.createElement('div');
  presetsRow.className = 'timer-presets-row';
  presetsRow.setAttribute('role', 'group');
  presetsRow.setAttribute('aria-label', L('Durées prédéfinies', 'Preset durations', 'Duraciones predefinidas'));
  const presetBtns = [];
  const syncPresetActive = () => {
    presetBtns.forEach(({ btn, min }) => {
      btn.classList.toggle('active', min === selectedMinutes);
      btn.setAttribute('aria-pressed', String(min === selectedMinutes));
    });
  };
  [5, 10, 15, 20, 30, 60].forEach((min) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill-btn';
    b.dataset.timerMin = String(min);
    b.textContent = min === 60 ? L('1 h', '1 hr', '1 h') : `${min} min`;
    b.setAttribute(
      'aria-label',
      min === 60
        ? L('1 heure', '1 hour', '1 hora')
        : L(`${min} minutes`, `${min} minutes`, `${min} minutos`)
    );
    b.addEventListener('click', () => {
      stopTimer();
      selectedMinutes = min;
      remainingSec = min * 60;
      display.textContent = formatMmSs(remainingSec);
      syncPresetActive();
      syncButtons();
    });
    presetBtns.push({ btn: b, min });
    presetsRow.appendChild(b);
  });
  syncPresetActive();
  card.appendChild(presetsRow);

  const note = document.createElement('p');
  note.className = 'field-help timer-note';
  note.textContent = L(
    'Un tintement discret retentit à la fin du temps choisi, sans interrompre votre prière.',
    'A gentle bell chimes softly when your chosen time ends, without disturbing your prayer.',
    'Una campana suave suena al finalizar el tiempo elegido, sin interrumpir tu oración.'
  );
  card.appendChild(note);

  const ctrlRow = document.createElement('div');
  ctrlRow.className = 'tour-actions';
  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'btn-timer-toggle';
  toggleBtn.type = 'button';
  toggleBtn.className = 'btn-primary-ios';
  const resetBtn = document.createElement('button');
  resetBtn.id = 'btn-timer-reset';
  resetBtn.type = 'button';
  resetBtn.className = 'btn-outline-ios';
  resetBtn.textContent = L('Réinitialiser', 'Reset', 'Reiniciar');

  const updateFloatingBadge = () => {
    updateFloatingTimerPill();
  };

  const stopTimer = () => {
    running = false;
    clearInterval(intervalId);
    intervalId = null;
    updateFloatingBadge();
    releaseTimerWakeLock();
  };

  const syncButtons = () => {
    const liveToggle = document.getElementById('btn-timer-toggle') || toggleBtn;
    liveToggle.textContent = running
      ? L('Pause', 'Pause', 'Pausa')
      : (remainingSec > 0 && remainingSec < selectedMinutes * 60
        ? L('Reprendre', 'Resume', 'Reanudar')
        : L('Démarrer', 'Start', 'Iniciar'));
  };

  toggleBtn.addEventListener('click', () => {
    if (running) {
      remainingSec = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
      stopTimer();
      syncButtons();
      return;
    }
    unlockAudio();
    if (remainingSec <= 0) remainingSec = selectedMinutes * 60;
    endAtMs = Date.now() + remainingSec * 1000;
    running = true;
    const st = document.getElementById('prayer-timer-status');
    if (st) {
      st.textContent = L(
        'Sonnerie activée · minuteur en cours',
        'Bell enabled · timer running',
        'Campana activada · temporizador en curso'
      );
    }
    acquireTimerWakeLock();
    syncButtons();
    updateFloatingBadge();
    intervalId = setInterval(() => {
      remainingSec = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
      const d = document.getElementById('prayer-timer-display');
      if (d) d.textContent = formatMmSs(remainingSec);
      updateFloatingBadge();
      if (remainingSec <= 0) {
        stopTimer();
        playGentleBell();
        showToast?.(L(
          'Temps d’oraison terminé. Gloire à Dieu.',
          'Prayer time complete. Glory be to God.',
          'Tiempo de oración finalizado. Gloria a Dios.'
        ));
        syncButtons();
      }
    }, 500);
  });

  resetBtn.addEventListener('click', () => {
    stopTimer();
    remainingSec = selectedMinutes * 60;
    display.textContent = formatMmSs(remainingSec);
    syncButtons();
  });

  syncButtons();
  ctrlRow.append(resetBtn, toggleBtn);
  card.appendChild(ctrlRow);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeOverlay();
  });

  overlay.appendChild(card);
  document.body.appendChild(overlay);
  onOpen?.(closeOverlay);
}
