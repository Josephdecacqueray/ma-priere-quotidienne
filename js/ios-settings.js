/* =========================================================
   PARAMÈTRES STYLE RÉGLAGES iPHONE (iOS)
   - Liste groupée avec icônes squircle colorées, séparateurs fins,
     valeurs en direct et sous-pages dédiées avec retour ‹ Paramètres
   - Intègre : Compte, Missel/Liturgie, Langue (FR/EN/ES), Affichage,
     Navigation, Bibliothèques, Audio/Partitions, Sauvegarde, Hors ligne,
     Nouveautés, Suggestions/Contact, Aide, À propos (+ Admin si autorisé)
   ========================================================= */

import {
  L,
  SUPPORTED_LANGS,
  getLanguage,
  getLanguageNativeLabel,
  setLanguage,
  t
} from './i18n.js';
import { AUDIO_TIMBRES, getSavedAudioTimbre, saveAudioTimbre } from './audio-prefs.js';

let currentPage = 'root';
let globalListenersBound = false;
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
    const backLabel = t('settings.backToRoot');
    backBtn.setAttribute('aria-label', backLabel);
    const span = backBtn.querySelector('span');
    if (span) span.textContent = backLabel;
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
  const langSubMap = {
    fr: L('Français (FR)', 'French (FR)', 'Francés (FR)'),
    en: L('Anglais (EN)', 'English (EN)', 'Inglés (EN)'),
    es: L('Espagnol (ES)', 'Spanish (ES)', 'Español (ES)')
  };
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
    sub.textContent = langSubMap[lang.code] || lang.code.toUpperCase();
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
    organ: L(
      'Flûte 8’ et bourdon d’église · chaud, pur et équilibré',
      'Warm church chamber flute pipe organ · smooth & serene',
      'Órgano de iglesia cálido y suave · limpio y sereno'
    ),
    choir: L(
      'Ensemble vocal de cathédrale · timbre doux et enveloppant',
      'Soft cathedral vocal ensemble · gentle formant warmth',
      'Coro de catedral suave y envolvente · armónicos dulces'
    ),
    piano: L(
      'Piano feutré de répétition · attaque claire et naturelle',
      'Felt chamber piano · crisp attacks for choir rehearsal',
      'Piano de cámara suave · ataques precisos para ensayar'
    )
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

  const syncPill = $('settings-sync-pill');
  const offlineLabel = $('offline-label');
  if (offlineLabel) {
    const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false)
      || Boolean(syncPill?.classList.contains('is-offline'));
    if (isOffline) {
      offlineLabel.textContent = t('settings.accountOffline');
    } else if (syncPill?.classList.contains('is-syncing')) {
      offlineLabel.textContent = L('Synchronisation…', 'Syncing…', 'Sincronizando…');
    } else if (syncPill?.classList.contains('is-error')) {
      const curTxt = (offlineLabel.textContent || '').trim();
      if (/limite|limit|límite/i.test(curTxt)) {
        offlineLabel.textContent = L('Limite atteinte', 'Limit reached', 'Límite alcanzado');
      } else if (/expir|caduc/i.test(curTxt)) {
        offlineLabel.textContent = L('Session expirée', 'Session expired', 'Sesión caducada');
      } else {
        offlineLabel.textContent = L('Enregistré sur l’appareil', 'Saved on device', 'Guardado en el dispositivo');
      }
    } else if (user?.email && !syncPill?.classList.contains('is-local')) {
      offlineLabel.textContent = t('settings.accountSynced');
    } else {
      offlineLabel.textContent = t('settings.accountLocal');
    }
  }

  const titleEl = $('sheet-info-title');
  if (titleEl) titleEl.textContent = t(PAGE_TITLE_KEYS[currentPage] || 'settings.title');
  const backBtn = $('btn-settings-sub-back');
  if (backBtn) {
    const backLabel = t('settings.backToRoot');
    backBtn.setAttribute('aria-label', backLabel);
    const backSpan = backBtn.querySelector('span');
    if (backSpan) backSpan.textContent = backLabel;
  }

  // Lien Admin visible UNIQUEMENT si connecté avec le rôle owner ou admin (contrôle réel côté serveur)
  const adminRow = $('btn-ios-open-admin');
  if (adminRow) {
    const isAdmin = Boolean(user && (user.role === 'owner' || user.role === 'admin'));
    adminRow.classList.toggle('hidden', !isAdmin);
  }
}

export const refreshIosSettingsValues = refreshIosSettingsSummaryValues;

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

  if (!globalListenersBound) {
    globalListenersBound = true;
    window.addEventListener('mpq:audio-timbre-changed', () => {
      renderAudioTimbrePickerList();
      refreshIosSettingsSummaryValues();
    });
    window.addEventListener('mpq:lang-changed', () => {
      renderLanguagePickerList();
      renderAudioTimbrePickerList();
      refreshIosSettingsSummaryValues();
    });
  }

  renderLanguagePickerList();
  renderAudioTimbrePickerList();
  navigateSettingsPage('root');
}
