/* =========================================================
   PARAMÈTRES STYLE RÉGLAGES iPHONE (iOS)
   - Liste groupée avec icônes squircle colorées, séparateurs fins,
     valeurs en direct et sous-pages dédiées avec retour ‹ Paramètres
   - Intègre : Compte, Missel/Liturgie, Langue (FR/EN/ES), Affichage,
     Navigation, Bibliothèques, Audio/Partitions, Sauvegarde, Hors ligne,
     Nouveautés, Suggestions/Contact, Aide, À propos (+ Admin si autorisé)
   ========================================================= */

import {
  SUPPORTED_LANGS,
  getLanguage,
  getLanguageNativeLabel,
  setLanguage,
  t
} from './i18n.js';
import { AUDIO_TIMBRES, getSavedAudioTimbre, saveAudioTimbre } from './modules/chant-audio-svg.js';

let currentPage = 'root';
let callbacks = {
  getRite: () => '1962',
  getThemeMode: () => 'auto',
  getAuthUser: () => null,
  onOpenAccount: () => {},
  onOpenFeedback: () => {},
  onOpenAnnouncements: () => {},
  onLangChanged: () => {},
  onAudioTimbreChanged: () => {}
};

const $ = (id) => document.getElementById(id);

const PAGE_TITLE_KEYS = {
  root: 'settings.title',
  liturgy: 'settings.rowLiturgy',
  reminders: 'settings.rowReminders',
  language: 'settings.rowLanguage',
  appearance: 'settings.rowAppearance',
  navigation: 'settings.rowNavigation',
  modules: 'settings.rowModules',
  audio: 'settings.rowAudio',
  backup: 'settings.rowBackup',
  offline: 'settings.rowOffline',
  help: 'settings.rowHelp',
  about: 'settings.rowAbout'
};

export function navigateSettingsPage(pageId = 'root') {
  currentPage = pageId || 'root';
  const rootEl = $('ios-settings-home');
  const backBtn = $('btn-settings-sub-back');
  const titleEl = $('sheet-info-title');
  const body = document.querySelector('#sheet-info .info-sheet-body');

  if (rootEl) rootEl.classList.toggle('hidden', currentPage !== 'root');
  document.querySelectorAll('#sheet-info [data-settings-page]').forEach((sec) => {
    sec.classList.toggle('hidden', sec.dataset.settingsPage !== currentPage);
  });

  if (backBtn) {
    backBtn.classList.toggle('hidden', currentPage === 'root');
    const span = backBtn.querySelector('span');
    if (span) span.textContent = t('settings.backToRoot');
  }
  if (titleEl) {
    titleEl.textContent = t(PAGE_TITLE_KEYS[currentPage] || 'settings.title');
  }
  if (body) body.scrollTop = 0;
  refreshIosSettingsSummaryValues();
}

export function getActiveSettingsPage() {
  return currentPage;
}

export function renderLanguagePickerList() {
  const wrap = $('settings-lang-list');
  if (!wrap) return;
  const active = getLanguage();
  const frag = document.createDocumentFragment();
  SUPPORTED_LANGS.forEach((lang) => {
    const selected = lang.code === active;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ios-settings-row ios-check-row${selected ? ' is-selected' : ''}`;
    btn.dataset.langChoice = lang.code;
    btn.setAttribute('aria-pressed', String(selected));

    const left = document.createElement('div');
    left.className = 'ios-settings-row-text';
    const title = document.createElement('span');
    title.className = 'ios-settings-row-title';
    title.textContent = lang.native;
    const sub = document.createElement('span');
    sub.className = 'ios-settings-row-sub';
    sub.textContent = lang.code.toUpperCase();
    left.append(title, sub);

    const check = document.createElement('span');
    check.className = 'ios-settings-checkmark';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = selected ? '✓' : '';

    btn.append(left, check);
    btn.addEventListener('click', () => {
      setLanguage(lang.code);
      callbacks.onLangChanged?.(lang.code);
      renderLanguagePickerList();
      renderAudioTimbrePickerList();
      refreshIosSettingsSummaryValues();
      const titleEl = $('sheet-info-title');
      if (titleEl) titleEl.textContent = t(PAGE_TITLE_KEYS[currentPage] || 'settings.title');
      const backSpan = $('btn-settings-sub-back')?.querySelector('span');
      if (backSpan) backSpan.textContent = t('settings.backToRoot');
    });
    frag.appendChild(btn);
  });
  wrap.replaceChildren(frag);
}

export function renderAudioTimbrePickerList() {
  const wrap = $('settings-audio-timbre-list');
  if (!wrap) return;
  const active = getSavedAudioTimbre();
  const labelMap = {
    organ: t('settings.timbreOrgan'),
    choir: t('settings.timbreChoir'),
    piano: t('settings.timbrePiano')
  };
  const descMap = {
    organ: getLanguage() === 'en'
      ? 'Warm church chamber flute pipe organ · smooth & serene'
      : getLanguage() === 'es'
        ? 'Órgano de iglesia cálido y suave · limpio y sereno'
        : 'Flûte 8’ et bourdon d’église · chaud, pur et équilibré',
    choir: getLanguage() === 'en'
      ? 'Soft cathedral vocal ensemble · gentle formant warmth'
      : getLanguage() === 'es'
        ? 'Coro de catedral suave y envolvente · armónicos dulces'
        : 'Ensemble vocal de cathédrale · timbre doux et enveloppant',
    piano: getLanguage() === 'en'
      ? 'Felt chamber piano · crisp attacks for choir rehearsal'
      : getLanguage() === 'es'
        ? 'Piano de cámara suave · ataques precisos para ensayar'
        : 'Piano feutré de répétition · attaque claire et naturelle'
  };

  const frag = document.createDocumentFragment();
  AUDIO_TIMBRES.forEach((tm) => {
    const selected = tm.id === active;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ios-settings-row ios-check-row${selected ? ' is-selected' : ''}`;
    btn.dataset.settingsAudioTimbre = tm.id;
    btn.setAttribute('aria-pressed', String(selected));

    const left = document.createElement('div');
    left.className = 'ios-settings-row-text';
    const title = document.createElement('span');
    title.className = 'ios-settings-row-title';
    title.textContent = labelMap[tm.id] || tm.label;
    const sub = document.createElement('span');
    sub.className = 'ios-settings-row-sub';
    sub.textContent = descMap[tm.id] || '';
    left.append(title, sub);

    const check = document.createElement('span');
    check.className = 'ios-settings-checkmark';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = selected ? '✓' : '';

    btn.append(left, check);
    btn.addEventListener('click', () => {
      saveAudioTimbre(tm.id);
      renderAudioTimbrePickerList();
      refreshIosSettingsSummaryValues();
      callbacks.onAudioTimbreChanged?.(tm.id);
    });
    frag.appendChild(btn);
  });
  wrap.replaceChildren(frag);
}

export function refreshIosSettingsSummaryValues() {
  const rite = callbacks.getRite?.() || '1962';
  const riteVal = $('ios-val-liturgy');
  if (riteVal) riteVal.textContent = rite === 'ordinary' ? t('home.ordinaryTime') : t('home.missal1962');

  const langVal = $('ios-val-language');
  if (langVal) langVal.textContent = getLanguageNativeLabel();

  const theme = callbacks.getThemeMode?.() || 'auto';
  const themeVal = $('ios-val-appearance');
  if (themeVal) {
    themeVal.textContent = theme === 'dark'
      ? t('settings.themeDark')
      : theme === 'light'
        ? t('settings.themeLight')
        : t('settings.themeAuto');
  }

  const timbre = getSavedAudioTimbre();
  const audioVal = $('ios-val-audio');
  if (audioVal) {
    audioVal.textContent = timbre === 'choir'
      ? t('settings.timbreChoir')
      : timbre === 'piano'
        ? t('settings.timbrePiano')
        : t('settings.timbreOrgan');
  }

  const user = callbacks.getAuthUser?.();
  const accTitle = $('ios-settings-account-title');
  const accSub = $('ios-settings-account-sub');
  if (accTitle) accTitle.textContent = user?.email || t('settings.accountLocal');
  if (accSub) accSub.textContent = user?.email ? t('settings.accountSubSigned') : t('settings.accountSubLocal');

  const titleEl = $('sheet-info-title');
  if (titleEl) titleEl.textContent = t(PAGE_TITLE_KEYS[currentPage] || 'settings.title');
  const backSpan = $('btn-settings-sub-back')?.querySelector('span');
  if (backSpan) backSpan.textContent = t('settings.backToRoot');

  // Lien Admin visible UNIQUEMENT si connecté avec le rôle owner ou admin (contrôle réel côté serveur)
  const adminRow = $('btn-ios-open-admin');
  if (adminRow) {
    const isAdmin = Boolean(user && (user.role === 'owner' || user.role === 'admin'));
    adminRow.classList.toggle('hidden', !isAdmin);
  }
}

export function initIosSettings(opts = {}) {
  callbacks = { ...callbacks, ...opts };

  $('btn-settings-sub-back')?.addEventListener('click', () => {
    navigateSettingsPage('root');
  });

  document.querySelectorAll('#ios-settings-home [data-open-settings-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.openSettingsPage;
      if (target) navigateSettingsPage(target);
    });
  });

  $('ios-settings-account-row')?.addEventListener('click', () => {
    callbacks.onOpenAccount?.();
  });

  $('btn-ios-open-whatsnew')?.addEventListener('click', () => {
    callbacks.onOpenAnnouncements?.();
  });

  $('btn-ios-open-feedback')?.addEventListener('click', () => {
    callbacks.onOpenFeedback?.();
  });

  $('btn-ios-open-admin')?.addEventListener('click', () => {
    window.open('./admin/', '_blank', 'noopener');
  });

  window.addEventListener('mpq:audio-timbre-changed', () => {
    renderAudioTimbrePickerList();
    refreshIosSettingsSummaryValues();
  });

  renderLanguagePickerList();
  renderAudioTimbrePickerList();
  navigateSettingsPage('root');
}
