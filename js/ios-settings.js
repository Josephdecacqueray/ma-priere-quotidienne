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
  getSpaceProfileLabel: () => '',
  onRenderPersonalize: () => {},
  onOpenAccount: () => {},
  onOpenFeedback: () => {},
  onOpenAnnouncements: () => {},
  onLangChanged: (_code) => {},
  onAudioTimbreChanged: (_id) => {}
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

const PAGE_TITLE_KEYS = {
  root: 'settings.title',
  personalize: 'settings.rowPersonalize',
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
    sec.classList.toggle('hidden', /** @type {HTMLElement} */ (sec).dataset.settingsPage !== currentPage);
  });

  if (currentPage === 'root') {
    const searchEl = $('settings-search-input');
    if (searchEl && searchEl.value) filterSettingsRows(searchEl.value);
  } else if (currentPage === 'personalize') {
    callbacks.onRenderPersonalize?.();
  }
  updateSettingsLivePreview();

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
  const persVal = $('ios-val-personalize');
  if (persVal && callbacks.getSpaceProfileLabel) {
    persVal.textContent = callbacks.getSpaceProfileLabel();
  }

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

  // Localisation dynamique des textes iOS 27 Spatial 4B (FR/EN/ES)
  const srch = $('settings-search-input');
  if (srch) {
    const ph = L('Rechercher un réglage…', 'Search settings…', 'Buscar un ajuste…');
    srch.placeholder = ph;
    srch.setAttribute('aria-label', ph);
  }
  const advLbl = $('ios-adv-pill-label');
  if (advLbl) {
    advLbl.textContent = L('Réglages avancés & V24', 'Advanced settings & V24', 'Ajustes avanzados y V24');
  }
  const subMap = {
    personalize: L('Barre du bas et modules affichés', 'Bottom bar & visible modules', 'Barra inferior y módulos visibles'),
    liturgy: L('1962 ou Temps ordinaire, latin, tutoiement', '1962 or Ordinary Time, Latin, tu/you', '1962 u Ordinario, latín, tuteo'),
    appearance: L('Taille des lettres, clair ou sombre, écran actif', 'Text size, light or dark, keep awake', 'Tamaño, claro u oscuro, pantalla activa'),
    language: L('Français, English, Español', 'French, English, Spanish', 'Francés, inglés, español'),
    audio: L('Orgue doux, chœur ou piano de répétition', 'Warm organ, choir or rehearsal piano', 'Órgano suave, coro o piano de ensayo'),
    help: L('Guide pas à pas, installer et nous écrire', 'Step-by-step guide, install & contact us', 'Guía paso a paso, instalar y escribirnos')
  };
  document.querySelectorAll('#ios-spatial-main-group [data-open-settings-page]').forEach((row) => {
    const sub = row.querySelector('.ios-settings-row-sub');
    const id = /** @type {HTMLElement} */ (row).dataset.openSettingsPage;
    if (sub && subMap[id]) sub.textContent = subMap[id];
  });
  updateSettingsLivePreview();
}

export function updateSettingsLivePreview() {
  const kicker = $('settings-preview-kicker');
  const txt = $('settings-font-live-text');
  if (kicker) kicker.textContent = L('Aperçu en direct', 'Live preview', 'Vista previa en directo');
  if (txt) {
    txt.textContent = L(
      '« Notre Père, qui êtes aux cieux, que votre nom soit sanctifié… »',
      '“Our Father, who art in heaven, hallowed be thy name…”',
      '«Padre nuestro, que estás en el cielo, santificado sea tu nombre…»'
    );
  }
}

function normSetting(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function filterSettingsRows(rawQuery) {
  const q = normSetting(rawQuery);
  const advDrawer = $('settings-advanced-drawer');
  const advBtn = $('btn-toggle-advanced-settings');
  const mainGroup = $('ios-spatial-main-group');
  const emptyEl = $('settings-search-empty');
  const allRows = Array.from(document.querySelectorAll('#ios-settings-home .ios-settings-row'));
  let visibleCount = 0;

  for (const row of allRows) {
    if (row.id === 'btn-ios-open-admin') {
      const user = callbacks.getAuthUser?.();
      const isAdmin = Boolean(user && (user.role === 'owner' || user.role === 'admin'));
      if (!isAdmin) {
        row.classList.add('hidden');
        continue;
      }
    }
    const hay = normSetting(`${row.textContent || ''} ${/** @type {HTMLElement} */ (row).dataset.searchTerms || ''}`);
    const match = !q || hay.includes(q);
    row.classList.toggle('hidden', !match);
    if (match) visibleCount += 1;
  }

  if (mainGroup) {
    const anyMain = Array.from(mainGroup.querySelectorAll('.ios-settings-row')).some((r) => !r.classList.contains('hidden'));
    mainGroup.classList.toggle('hidden', !anyMain);
  }

  if (advDrawer && advBtn) {
    if (q) {
      const anyAdv = Array.from(advDrawer.querySelectorAll('.ios-settings-row')).some((r) => !r.classList.contains('hidden'));
      advDrawer.classList.toggle('hidden', !anyAdv);
      advBtn.classList.add('hidden');
    } else {
      advBtn.classList.remove('hidden');
      const expanded = advBtn.getAttribute('aria-expanded') === 'true';
      advDrawer.classList.toggle('hidden', !expanded);
    }
  }

  const accRow = $('ios-settings-account-row');
  if (accRow) {
    const accHay = normSetting(`${accRow.textContent || ''} compte synchro cloud connexion account sync cuenta sincronizar`);
    const accMatch = !q || accHay.includes(q);
    accRow.classList.toggle('hidden', !accMatch);
    if (accMatch) visibleCount += 1;
  }

  if (emptyEl) {
    emptyEl.classList.toggle('hidden', !(q && visibleCount === 0));
    emptyEl.textContent = L('Aucun réglage trouvé.', 'No matching setting.', 'No se encontró ningún ajuste.');
  }
}

export const refreshIosSettingsValues = refreshIosSettingsSummaryValues;

export function initIosSettings(opts = {}) {
  callbacks = { ...callbacks, ...opts };

  if (!globalListenersBound) {
    globalListenersBound = true;
    $('btn-settings-sub-back')?.addEventListener('click', () => {
      navigateSettingsPage('root');
    });

    document.querySelectorAll('#ios-settings-home [data-open-settings-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = /** @type {HTMLElement} */ (btn).dataset.openSettingsPage;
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

    const advBtn = $('btn-toggle-advanced-settings');
    const advDrawer = $('settings-advanced-drawer');
    advBtn?.addEventListener('click', () => {
      const next = advBtn.getAttribute('aria-expanded') !== 'true';
      advBtn.setAttribute('aria-expanded', String(next));
      advDrawer?.classList.toggle('hidden', !next);
      const chev = advBtn.querySelector('.ios-adv-chev');
      if (chev) chev.textContent = next ? '▴' : '▾';
    });

    const searchInput = $('settings-search-input');
    searchInput?.addEventListener('input', () => filterSettingsRows(searchInput.value));
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) {
        e.stopPropagation();
        searchInput.value = '';
        filterSettingsRows('');
      }
    });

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
