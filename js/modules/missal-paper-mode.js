/* =========================================================
   INTERFACE « VRAI MISSEL PAPIER » ANTI-LUMIÈRE BLEUE (V22)
   - 3 ambiances papier physiques sans agression lumineuse :
     * 'day'    : Papier Jour (ivoire chaud Bible #F4EBDC)
     * 'candle' : Papier Bougie / Église (parchemin ambré #EFE0C2)
     * 'night'  : Papier Nuit (ébène chaud #16120E + encre sépia)
     * 'off'    : Apparence standard de l'application (optionnelle hors Missel)
   - Contrôle commentaires/rubriques détaillées repliables & mode recueillement
   - Utilisable sur le Missel (actif par défaut) + Bréviaire, Bible, Imitation
   ========================================================= */

import { L, getLanguage } from '../i18n.js';

export const PAPER_THEME_KEY = 'mpq_paper_theme_v1';
export const READER_PAPER_OPT_KEY = 'mpq_reader_paper_opt_v1';
export const MISSAL_HIDE_NOTES_KEY = 'mpq_missal_hide_notes_v1';
export const MISSAL_FLOW_MODE_KEY = 'mpq_missal_flow_mode_v1';

const VALID_PAPER_THEMES = new Set(['day', 'candle', 'night']);

export function getMissalPaperTheme() {
  try {
    const saved = localStorage.getItem(PAPER_THEME_KEY);
    if (saved && VALID_PAPER_THEMES.has(saved)) return saved;
  } catch { /* ignoré */ }
  // Si le thème global est sombre, démarrer naturellement sur Papier Nuit ; sinon Papier Jour
  const isGlobalDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  return isGlobalDark ? 'night' : 'day';
}

export function syncAutoPaperThemeWithApp() {
  let hasManualOverride = false;
  try {
    const saved = localStorage.getItem(PAPER_THEME_KEY);
    hasManualOverride = Boolean(saved && VALID_PAPER_THEMES.has(saved));
  } catch { /* ignoré */ }
  if (hasManualOverride) return;
  const isGlobalDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  const next = isGlobalDark ? 'night' : 'day';
  const missalView = document.getElementById('view-missal');
  if (missalView && missalView.classList.contains('paper-missal-surface')) {
    applyPaperThemeToView(missalView, next);
  }
  if (isLongReaderPaperEnabled()) {
    for (const id of ['view-breviary', 'view-bible', 'view-imitation']) {
      const el = document.getElementById(id);
      if (el && el.classList.contains('paper-missal-surface')) applyPaperThemeToView(el, next);
    }
  }
  syncPaperMetaColor(next);
}

if (typeof window !== 'undefined') {
  window.addEventListener('mpq:theme-changed', () => {
    syncAutoPaperThemeWithApp();
  });
}

function notifyPaperSettingChanged() {
  try {
    localStorage.setItem('mpq_settings_updated_at', String(Date.now()));
  } catch { /* ignoré */ }
  window.dispatchEvent(new CustomEvent('mpq:settings-local-changed'));
}

export function setMissalPaperTheme(theme, { silentSync = false } = {}) {
  const next = VALID_PAPER_THEMES.has(theme) ? theme : 'day';
  try {
    localStorage.setItem(PAPER_THEME_KEY, next);
  } catch { /* ignoré */ }
  applyPaperThemeToView(document.getElementById('view-missal'), next);
  if (isLongReaderPaperEnabled()) {
    for (const id of ['view-breviary', 'view-bible', 'view-imitation']) {
      const el = document.getElementById(id);
      if (el && el.classList.contains('paper-missal-surface')) applyPaperThemeToView(el, next);
    }
  }
  syncPaperMetaColor(next);
  if (!silentSync) notifyPaperSettingChanged();
  window.dispatchEvent(new CustomEvent('mpq:paper-theme-changed', { detail: { theme: next } }));
  return next;
}

export function isLongReaderPaperEnabled() {
  try {
    return localStorage.getItem(READER_PAPER_OPT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLongReaderPaperEnabled(enabled, { silentSync = false } = {}) {
  const on = Boolean(enabled);
  try {
    localStorage.setItem(READER_PAPER_OPT_KEY, on ? '1' : '0');
  } catch { /* ignoré */ }
  const paperTheme = getMissalPaperTheme();
  for (const id of ['view-breviary', 'view-bible', 'view-imitation']) {
    const el = document.getElementById(id);
    if (el) applyPaperThemeToView(el, on ? paperTheme : '');
  }
  syncPaperMetaColor(paperTheme);
  if (!silentSync) notifyPaperSettingChanged();
  window.dispatchEvent(new CustomEvent('mpq:paper-theme-changed', { detail: { theme: on ? paperTheme : 'off' } }));
  return on;
}

export function areMissalNotesHidden() {
  try {
    return localStorage.getItem(MISSAL_HIDE_NOTES_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMissalNotesHidden(hidden, { silentSync = false } = {}) {
  const val = Boolean(hidden);
  try {
    localStorage.setItem(MISSAL_HIDE_NOTES_KEY, val ? '1' : '0');
  } catch { /* ignoré */ }
  const view = document.getElementById('view-missal');
  if (view) view.classList.toggle('is-notes-collapsed', val);
  if (!silentSync) notifyPaperSettingChanged();
  window.dispatchEvent(new CustomEvent('mpq:missal-notes-changed', { detail: { hidden: val } }));
  return val;
}

export function getMissalFlowMode(rite = '') {
  try {
    if (rite === 'ordinary' || rite === '1962') {
      const perRite = localStorage.getItem(`${MISSAL_FLOW_MODE_KEY}_${rite}`);
      if (perRite === 'propers' || perRite === 'continuous') return perRite;
      // En Forme ordinaire, ne pas hériter d'un mode "propers" choisi en 1962
      if (rite === 'ordinary') return 'continuous';
    }
    const v = localStorage.getItem(MISSAL_FLOW_MODE_KEY);
    if (v === 'propers' || v === 'continuous') return v;
  } catch { /* ignoré */ }
  return 'continuous';
}

export function setMissalFlowMode(mode, { silentSync = false, rite = '' } = {}) {
  const next = mode === 'propers' ? 'propers' : 'continuous';
  try {
    if (rite === 'ordinary' || rite === '1962') {
      localStorage.setItem(`${MISSAL_FLOW_MODE_KEY}_${rite}`, next);
    }
    if (!rite || rite === '1962') {
      localStorage.setItem(MISSAL_FLOW_MODE_KEY, next);
    }
  } catch { /* ignoré */ }
  if (!silentSync) notifyPaperSettingChanged();
  return next;
}

export function applyPaperThemeToView(viewEl, theme) {
  if (!viewEl) return;
  if (!theme || !VALID_PAPER_THEMES.has(theme)) {
    delete viewEl.dataset.paperTheme;
    viewEl.classList.remove('paper-missal-surface');
    return;
  }
  viewEl.dataset.paperTheme = theme;
  viewEl.classList.add('paper-missal-surface');
}

export function getPaperThemeMetaHex(theme = getMissalPaperTheme()) {
  if (theme === 'candle') return '#EFE0C2';
  if (theme === 'night') return '#16120E';
  return '#F4EBDC';
}

export function syncPaperMetaColor(theme = getMissalPaperTheme()) {
  const meta = document.getElementById('meta-theme-color');
  const activePaperView = ['view-missal', 'view-breviary', 'view-bible', 'view-imitation']
    .map((id) => document.getElementById(id))
    .find((v) => v && !v.classList.contains('hidden'));
  if (!activePaperView) return;
  let hex;
  if (activePaperView.classList.contains('paper-missal-surface')) {
    hex = getPaperThemeMetaHex(activePaperView.dataset.paperTheme || theme);
  } else {
    const isDark = document.documentElement.dataset.theme === 'dark';
    hex = isDark ? '#07090D' : '#F3EDE1';
  }
  document.documentElement.style.setProperty('--status-shield-bg', hex);
  if (meta) meta.setAttribute('content', hex);
}

/**
 * Crée une barre compacte et élégante de réglage Papier (Jour / Bougie / Nuit)
 * utilisable sur le Missel et, en option, sur Bréviaire / Bible / Imitation.
 */
export function createPaperComfortBar({
  includeNotesToggle = false,
  includeImmersiveToggle = false,
  isOptionalReader = false,
  onChange = null,
  lang = getLanguage()
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'paper-comfort-bar';
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', L('Confort papier anti-lumière bleue', 'Blue-light-free paper reading comfort', 'Comodidad papel sin luz azul', lang));

  const group = document.createElement('div');
  group.className = 'paper-ambiance-group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', L('Teinte du papier', 'Paper tone', 'Tono del papel', lang));

  const current = isOptionalReader
    ? (isLongReaderPaperEnabled() ? getMissalPaperTheme() : 'off')
    : getMissalPaperTheme();

  const opts = [
    ...(isOptionalReader ? [{ id: 'off', label: L('Standard', 'Standard', 'Estándar', lang), dot: 'std' }] : []),
    { id: 'day', label: L('Papier Jour', 'Day Paper', 'Papel Día', lang), dot: 'day' },
    { id: 'candle', label: L('Bougie', 'Candle', 'Vela', lang), dot: 'candle' },
    { id: 'night', label: L('Nuit', 'Night', 'Noche', lang), dot: 'night' }
  ];

  const btns = [];
  const syncActive = (activeId) => {
    for (const b of btns) {
      const on = b.dataset.paperOpt === activeId;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };

  for (const o of opts) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `paper-opt-btn${current === o.id ? ' active' : ''}`;
    b.dataset.paperOpt = o.id;
    b.setAttribute('aria-pressed', String(current === o.id));
    const sw = document.createElement('span');
    sw.className = `paper-swatch paper-swatch-${o.dot}`;
    sw.setAttribute('aria-hidden', 'true');
    b.append(sw, document.createTextNode(o.label));
    b.addEventListener('click', () => {
      if (isOptionalReader) {
        if (o.id === 'off') {
          setLongReaderPaperEnabled(false);
        } else {
          setMissalPaperTheme(o.id);
          setLongReaderPaperEnabled(true);
        }
        syncActive(o.id);
        onChange?.(o.id);
        return;
      }
      setMissalPaperTheme(o.id);
      syncActive(o.id);
      onChange?.(o.id);
    });
    btns.push(b);
    group.appendChild(b);
  }
  wrap.appendChild(group);

  if (includeNotesToggle || includeImmersiveToggle) {
    const extras = document.createElement('div');
    extras.className = 'paper-extras-group';

    if (includeNotesToggle) {
      const hiddenNow = areMissalNotesHidden();
      const notesBtn = document.createElement('button');
      notesBtn.type = 'button';
      notesBtn.dataset.paperAction = 'toggle-notes';
      notesBtn.className = `paper-util-btn${hiddenNow ? ' active' : ''}`;
      notesBtn.setAttribute('aria-pressed', String(hiddenNow));
      const updateNotesLbl = (isHid) => {
        notesBtn.classList.toggle('active', isHid);
        notesBtn.setAttribute('aria-pressed', String(isHid));
        notesBtn.textContent = isHid
          ? L('Afficher rubriques', 'Show rubrics', 'Mostrar rúbricas', lang)
          : L('Texte seul', 'Prayers only', 'Solo oraciones', lang);
      };
      updateNotesLbl(hiddenNow);
      notesBtn.addEventListener('click', () => {
        const next = !areMissalNotesHidden();
        setMissalNotesHidden(next);
        updateNotesLbl(next);
      });
      const onNotesSync = (ev) => {
        if (!notesBtn.isConnected) {
          window.removeEventListener('mpq:missal-notes-changed', onNotesSync);
          return;
        }
        updateNotesLbl(Boolean(ev?.detail?.hidden));
      };
      window.addEventListener('mpq:missal-notes-changed', onNotesSync);
      extras.appendChild(notesBtn);
    }

    if (includeImmersiveToggle) {
      const view = document.getElementById('view-missal');
      const isImm = Boolean(view?.classList.contains('is-missal-immersive'));
      const immBtn = document.createElement('button');
      immBtn.type = 'button';
      immBtn.dataset.paperAction = 'toggle-immersive';
      immBtn.className = `paper-util-btn${isImm ? ' active' : ''}`;
      immBtn.setAttribute('aria-pressed', String(isImm));
      immBtn.textContent = L('Recueillement', 'Quiet mode', 'Recogimiento', lang);
      immBtn.addEventListener('click', () => {
        const v = document.getElementById('view-missal');
        if (!v) return;
        const next = !v.classList.contains('is-missal-immersive');
        v.classList.toggle('is-missal-immersive', next);
        document.body.classList.toggle('is-missal-immersive', next);
        window.dispatchEvent(new CustomEvent('mpq:missal-immersive-changed', { detail: { active: next } }));
      });
      const onImmSync = (ev) => {
        if (!immBtn.isConnected) {
          window.removeEventListener('mpq:missal-immersive-changed', onImmSync);
          return;
        }
        const active = Boolean(ev?.detail?.active);
        immBtn.classList.toggle('active', active);
        immBtn.setAttribute('aria-pressed', String(active));
      };
      window.addEventListener('mpq:missal-immersive-changed', onImmSync);
      extras.appendChild(immBtn);
    }

    wrap.appendChild(extras);
  }

  // Synchronise les boutons d'ambiance entre toutes les barres Papier montées
  const onThemeSync = () => {
    if (!wrap.isConnected) {
      window.removeEventListener('mpq:paper-theme-changed', onThemeSync);
      return;
    }
    const nextActive = isOptionalReader
      ? (isLongReaderPaperEnabled() ? getMissalPaperTheme() : 'off')
      : getMissalPaperTheme();
    syncActive(nextActive);
  };
  window.addEventListener('mpq:paper-theme-changed', onThemeSync);

  return wrap;
}
