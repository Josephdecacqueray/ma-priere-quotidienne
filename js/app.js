import {
  initDbAndSeed,
  getAllPrayers,
  getPrayer,
  getPrayerBinary,
  savePrayer,
  deletePrayer,
  getAllNovenas,
  getNovena,
  saveNovena,
  deleteNovena,
  getAllIntentions,
  getIntention,
  saveIntention,
  deleteIntention,
  exportBackupData,
  importBackupData,
  getBackupWitness,
  requestPersistentStorage,
  generateId,
  isValidPdfBlob,
  SAFE_IMAGE_MIMES
} from './db.js';
import { syncWithServer, flushFeedbackQueue } from './sync.js';
import { initAuth, isSignedIn, getAuthState, onAuthChange } from './auth.js';
import { getLanguage, getLocaleCode, setLanguage, applyI18nToDom, t, L, formatBytes as i18nFormatBytes } from './i18n.js';
import {
  initIosSettings,
  navigateSettingsPage,
  getActiveSettingsPage,
  refreshIosSettingsSummaryValues
} from './ios-settings.js';
import {
  trackDailyVisitOnce,
  fetchPublishedAnnouncements,
  getLastSeenAnnouncementId,
  markAnnouncementSeen,
  renderAnnouncementsSheet
} from './announcements.js';
import {
  getLiturgicalSeason,
  getLiturgicalRite,
  setLiturgicalRite,
  getTodayRosarySummary,
  getRosaryCycleMode
} from './liturgy.js';
import { uiConfirm, uiPrompt, showUndoToast, bindGlobalEscapeHandler } from './dialogs.js';
import {
  getBookmarks,
  renderBookmarksSheet,
  startPassagePickMode,
  cancelPassagePickMode,
  decorateActiveViewBookmarks,
  scrollToBookmarkInView
} from './bookmarks.js';
import {
  MODULE_REGISTRY,
  MODULE_PROFILES,
  APP_SECTIONS_REGISTRY,
  MAX_CUSTOM_NAV_ITEMS,
  getEnabledModules,
  isModuleEnabled,
  setModuleEnabled,
  applyModuleProfile,
  detectActiveProfileId,
  getActiveLibraryModules,
  getCurrentCanonicalHourInfo,
  getNavBarItems,
  saveNavBarItems,
  resetNavBarItems,
  isSectionAvailable,
  isBreviaryTutoiementEnabled,
  setBreviaryTutoiementEnabled,
  estimateStorageUsage,
  clearModuleCachePrefix
} from './modules.js';
import {
  HOME_SHORTCUT_CATALOG,
  getHomeShortcuts,
  getSpaceProfileId,
  getActiveSpaceProfileLabel,
  applySpaceProfile,
  applyCalmModeToDom,
  renderPersonalizeSpacePanel,
  renderAllToolsSheet
} from './personalization.js';
import { createCollapsibleToc } from './collapsible-ui.js';
import { createAppIconSvg } from './modules/app-icons.js';
import { pruneStaleLocalStorage, fetchJsonDeduped } from './modules/cache-utils.js';

let mpHubTab = 'overview';
let lastChantMiniState = null;

let globalSearchModPromise = null;
let prayerShareModPromise = null;
function loadGlobalSearch() {
  if (!globalSearchModPromise) globalSearchModPromise = import('./global-search.js');
  return globalSearchModPromise;
}
function loadPrayerShare() {
  if (!prayerShareModPromise) prayerShareModPromise = import('./prayer-share.js');
  return prayerShareModPromise;
}

let formatterModPromise = null;
let icsModPromise = null;
let pdfViewerModPromise = null;
let pushModPromise = null;
let rosaryModPromise = null;
let cachedRosaryMod = null;

function loadFormatter() {
  if (!formatterModPromise) formatterModPromise = import('./formatter.js');
  return formatterModPromise;
}
function loadIcs() {
  if (!icsModPromise) icsModPromise = import('./ics.js');
  return icsModPromise;
}
function loadPdfViewer() {
  if (!pdfViewerModPromise) pdfViewerModPromise = import('./pdf-viewer.js');
  return pdfViewerModPromise;
}
function loadPush() {
  if (!pushModPromise) pushModPromise = import('./push.js');
  return pushModPromise;
}
function loadRosary() {
  if (!rosaryModPromise) {
    rosaryModPromise = import('./rosary.js').then((m) => {
      cachedRosaryMod = m;
      return m;
    });
  }
  return rosaryModPromise;
}
function stripFormattingForPreview(rawText) {
  return String(rawText ?? '')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const FONT_SIZE_KEY = 'mpq_font_size_px';
const THEME_MODE_KEY = 'mpq_theme_mode';
const SETTINGS_UPDATED_KEY = 'mpq_settings_updated_at';
const PDF_NIGHT_KEY = 'mpq_pdf_night';
const AUTO_WAKE_LOCK_KEY = 'mpq_auto_wake_lock';
const TODAY_LITURGY_CACHE_KEY = 'mpq_today_liturgy_cache_v1';
const RECENT_SEARCHES_KEY = 'mpq_recent_searches_v1';
function getHomeSearchFilterDefs(lang = getLanguage()) {
  return [
    { id: 'all', label: L('Tout', 'All', 'Todo', lang) },
    { id: 'prayers', label: L('Prières', 'Prayers', 'Oraciones', lang) },
    { id: 'readings', label: L('Lectures', 'Readings', 'Lecturas', lang) },
    { id: 'chants', label: L('Chants', 'Chants', 'Cantos', lang) },
    { id: 'library', label: L('Bibliothèque', 'Library', 'Biblioteca', lang) }
  ];
}
function getDefaultSearchSuggestions(lang = getLanguage()) {
  if (lang === 'en') return ['Hail Mary', 'John 3:16', 'CCC 2558', 'IIa-IIae q. 83'];
  if (lang === 'es') return ['Ave María', 'Jn 3, 16', 'CIC 2558', 'IIa-IIae q. 83'];
  return ['Ave Maria', 'Jn 3, 16', 'CEC 2558', 'IIa-IIae q. 83'];
}
const STANDARD_FOLDERS = ['Matin', 'Soir', 'Saints', 'Litanies', 'Messe', 'Psaumes'];
function localizeFolderLabel(folder, lang = getLanguage()) {
  switch (folder) {
    case 'Matin': return L('Matin', 'Morning', 'Mañana', lang);
    case 'Soir': return L('Soir', 'Evening', 'Noche', lang);
    case 'Saints': return L('Saints', 'Saints', 'Santos', lang);
    case 'Litanies': return L('Litanies', 'Litanies', 'Letanías', lang);
    case 'Messe': return L('Messe', 'Mass', 'Misa', lang);
    case 'Psaumes': return L('Psaumes', 'Psalms', 'Salmos', lang);
    case 'Écriture': return L('Écriture', 'Scripture', 'Escritura', lang);
    case 'Lectures': return L('Lectures', 'Readings', 'Lecturas', lang);
    default: return folder;
  }
}
const NEW_FOLDER_SENTINEL = '__new__';
const TOUR_SEEN_KEY = 'mpq_tour_seen_v1';

function safeLsGet(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function safeLsSet(key, value) {
  try {
    localStorage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function createSvgNode(tag, attrs = {}) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    n.setAttribute(k, String(v));
  }
  return n;
}

function buildActionIconSvg(size, strokeWidth, shapes) {
  const svg = createSvgNode('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': strokeWidth,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });
  for (const [tag, attrs] of shapes) {
    svg.appendChild(createSvgNode(tag, attrs));
  }
  return svg;
}

let missalSearchCalCache = null;
let missalSearchCalCacheKey = '';
let missalSearchCalPromise = null;
let classicSearchListCache = null;
let classicSearchListLang = '';
let classicSearchPromise = null;
let missalModuleRef = null;
let laPriereModuleRef = null;
let chantsModuleRef = null;
let liturgySeasonSeq = 0;
let prayerRenderSeq = 0;
let novenaRenderSeq = 0;
let photoSelectSeq = 0;
let wakeLockRequesting = false;

function ensureMissalModule() {
  if (!missalModulePromise) {
    missalModulePromise = import('./missal.js').then((m) => {
      missalModuleRef = m;
      return m;
    });
  }
  return missalModulePromise;
}

function getViewTitle(key, lang = getLanguage()) {
  const appTitle = t('app.title', null, lang);
  switch (key) {
    case 'carnet': return `${L('Carnet de prières', 'Prayer Journal', 'Cuaderno de oraciones', lang)} — ${appTitle}`;
    case 'novenas': return `${L('Mes neuvaines', 'My Novenas', 'Mis novenas', lang)} — ${appTitle}`;
    case 'missal': return `${L('Lectures du jour', 'Daily Readings', 'Lecturas del día', lang)} — ${appTitle}`;
    case 'breviary': return `${L('Bréviaire', 'Breviary', 'Breviario', lang)} — ${appTitle}`;
    case 'rosary': return `${L('Chapelet', 'Rosary', 'Rosario', lang)} — ${appTitle}`;
    case 'intentions': return `${L('Mes intentions', 'My Intentions', 'Mis intenciones', lang)} — ${appTitle}`;
    case 'library': return `${L('Bibliothèque catholique', 'Catholic Library', 'Biblioteca católica', lang)} — ${appTitle}`;
    case 'bible': return `${L('Sainte Bible', 'Holy Bible', 'Santa Biblia', lang)} — ${appTitle}`;
    case 'summa': return `${L('Somme théologique', 'Summa Theologiae', 'Suma Teológica', lang)} — ${appTitle}`;
    case 'catechism': return `${L('Catéchisme (CEC)', 'Catechism (CCC)', 'Catecismo (CIC)', lang)} — ${appTitle}`;
    case 'imitation': return `${L('L’Imitation de Jésus-Christ', 'The Imitation of Christ', 'La Imitación de Cristo', lang)} — ${appTitle}`;
    case 'la-priere': return `${L('La prière & Guides', 'Prayer & Guides', 'La oración y Guías', lang)} — ${appTitle}`;
    case 'chants': return `${L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados', lang)} — ${appTitle}`;
    case 'prayer': return `${L('Prière', 'Prayer', 'Oración', lang)} — ${appTitle}`;
    case 'novena': return `${L('Neuvaine', 'Novena', 'Novena', lang)} — ${appTitle}`;
    default: return appTitle;
  }
}

function syncDocumentTitle(viewName = currentViewName, activeTab = state.activeTab) {
  const key = viewName === 'list' ? (activeTab || 'home') : viewName;
  document.title = getViewTitle(key);
}

function buildUrlForSnapshot(snapshot) {
  try {
    const basePath = window.location.pathname || '/';
    const hash = window.location.hash || '';
    if (!snapshot || (snapshot.view === 'list' && (!snapshot.tab || snapshot.tab === 'home'))) {
      return `${basePath}${hash}`;
    }
    const params = new URLSearchParams();
    if (snapshot.view === 'list') {
      params.set('open', snapshot.tab);
    } else {
      params.set('open', snapshot.view);
      if (snapshot.view === 'prayer' && snapshot.prayerId) params.set('id', snapshot.prayerId);
      else if (snapshot.view === 'novena' && snapshot.novenaId) params.set('id', snapshot.novenaId);
    }
    return `${basePath}?${params.toString()}${hash}`;
  } catch {
    return window.location.href;
  }
}

const state = {
  prayers: [],
  novenas: [],
  intentions: [],
  activeTab: 'home',
  filterType: 'all',
  searchQuery: '',
  currentPrayerId: null,
  currentNovenaId: null,
  returnView: 'list',
  editingPrayer: false,
  focusMode: false,
  fontSizePx: Math.max(13, Math.min(22, Number(safeLsGet(FONT_SIZE_KEY)) || 15.5)),
  themeMode: safeLsGet(THEME_MODE_KEY, 'auto') || 'auto',
  pdfScale: 1,
  imageScale: 1,
  pendingPhotoBlob: null,
  rosaryFilter: 'all',
  syncStatus: navigator.onLine ? 'idle' : 'offline',
  homeSearchQuery: '',
  carnetSelectMode: false,
  selectedPrayerIds: new Set()
};

let currentImageObjectUrl = null;
let wakeLockSentinel = null;
let wakeLockDesired = false;
let currentViewName = 'list';
let popStateDepth = 0;
let ignoreNextModalPop = false;
let activeOverlayCloser = null;
let currentPdfPageNum = 1;
let currentPdfTotalPages = 1;

const $ = (id) => document.getElementById(id);

const routeScrollMemory = new Map();
let scrollStampTimer = null;
let popNavSeq = 0;
let activeScrollRestoreToken = 0;
let manualScrollInterruptBound = false;

function cancelActiveScrollRestore() {
  activeScrollRestoreToken += 1;
}

function bindManualScrollInterrupt() {
  if (manualScrollInterruptBound) return;
  manualScrollInterruptBound = true;
  const onUserInput = () => cancelActiveScrollRestore();
  window.addEventListener('wheel', onUserInput, { passive: true });
  window.addEventListener('touchstart', onUserInput, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) {
      cancelActiveScrollRestore();
    }
  });
}

function getCurrentModuleHistoryState() {
  if (currentViewName === 'bible') return bibleModuleRef?.getBibleHistoryState?.() || null;
  if (currentViewName === 'imitation') return imitationModuleRef?.getImitationHistoryState?.() || null;
  if (currentViewName === 'summa') return summaModuleRef?.getSummaHistoryState?.() || null;
  if (currentViewName === 'catechism') return catechismModuleRef?.getCatechismHistoryState?.() || null;
  if (currentViewName === 'chants') return chantsModuleRef?.getChantsHistoryState?.() || null;
  if (currentViewName === 'breviary') return breviaryModuleRef?.getBreviaryHistoryState?.() || null;
  if (currentViewName === 'missal') return missalModuleRef?.getMissalHistoryState?.() || null;
  return null;
}

function getHistorySnapshot() {
  return {
    _mpq: 1,
    view: currentViewName,
    tab: state.activeTab || 'home',
    prayerId: state.currentPrayerId || '',
    novenaId: state.currentNovenaId || '',
    lpDepth: laPriereModuleRef?.getLaPriereDepth?.() || 1,
    subState: getCurrentModuleHistoryState(),
    scrollY: Math.round(window.scrollY || 0)
  };
}

function routeKeyOf(snap) {
  if (!snap) return 'list:home';
  const subStr = snap.subState ? JSON.stringify(snap.subState) : '';
  return `${snap.view || 'list'}|${snap.tab || 'home'}|${snap.prayerId || ''}|${snap.novenaId || ''}|${snap.lpDepth || 1}|${subStr}`;
}

function getSavedScrollForRoute(view, tab = state.activeTab || 'home', extra = {}) {
  const key = routeKeyOf({ view, tab, prayerId: extra.prayerId || '', novenaId: extra.novenaId || '', lpDepth: extra.lpDepth || 1, subState: extra.subState || null });
  return routeScrollMemory.get(key) || 0;
}

function rememberCurrentScrollInMemory() {
  if (popStateDepth > 0) return;
  const backdropOpen = !$('modal-backdrop')?.classList.contains('hidden');
  if (backdropOpen || document.querySelector('.tour-overlay')) return;
  const y = Math.max(0, Math.round(window.scrollY || 0));
  const snap = getHistorySnapshot();
  routeScrollMemory.set(routeKeyOf(snap), y);
}

function stampCurrentScrollInHistory() {
  if (popStateDepth > 0) return;
  const backdropOpen = !$('modal-backdrop')?.classList.contains('hidden');
  if (backdropOpen || document.querySelector('.tour-overlay')) return;
  const y = Math.max(0, Math.round(window.scrollY || 0));
  try {
    const cur = window.history.state && window.history.state._mpq ? window.history.state : getHistorySnapshot();
    const updated = { ...cur, scrollY: y };
    routeScrollMemory.set(routeKeyOf(updated), y);
    if (!cur._mpqModal) {
      window.history.replaceState(updated, '');
    }
  } catch {
    // Ignoré
  }
}

function restoreScrollPosition(y) {
  bindManualScrollInterrupt();
  const targetY = Math.max(0, Math.round(Number(y) || 0));
  const token = ++activeScrollRestoreToken;
  window.scrollTo({ top: targetY, behavior: 'instant' });
  if (targetY <= 0) return;

  const attemptDelays = [0, 65, 175, 360];
  attemptDelays.forEach((delayMs) => {
    const run = () => {
      if (token !== activeScrollRestoreToken) return;
      if (Math.abs(window.scrollY - targetY) <= 4) return;
      if (document.documentElement.scrollHeight >= targetY + 20 || delayMs === 0) {
        window.scrollTo({ top: targetY, behavior: 'instant' });
      }
    };
    if (delayMs === 0) requestAnimationFrame(run);
    else setTimeout(run, delayMs);
  });
}

function sameHistoryRoute(a, b) {
  if (!a || !b) return false;
  return (
    a.view === b.view &&
    a.tab === b.tab &&
    a.prayerId === b.prayerId &&
    a.novenaId === b.novenaId &&
    a.lpDepth === b.lpDepth &&
    JSON.stringify(a.subState || null) === JSON.stringify(b.subState || null) &&
    !a._mpqModal &&
    !b._mpqModal
  );
}

function pushAppHistory(snapshot = getHistorySnapshot()) {
  if (popStateDepth > 0) return;
  try {
    const cur = window.history.state;
    if (sameHistoryRoute(cur, snapshot)) return;
    const nextDepth = (Number(cur?._mpqDepth) || 0) + 1;
    window.history.pushState({ ...snapshot, scrollY: 0, _mpqDepth: nextDepth }, '', buildUrlForSnapshot(snapshot));
  } catch {
    // Ignoré
  }
}

function replaceAppHistory(snapshot = getHistorySnapshot()) {
  if (popStateDepth > 0) return;
  try {
    const curDepth = Number(window.history.state?._mpqDepth) || 0;
    window.history.replaceState({ ...snapshot, _mpqDepth: snapshot._mpqDepth ?? curDepth }, '', buildUrlForSnapshot(snapshot));
  } catch {
    // Ignoré
  }
}

function popAppHistoryOrFallback(fallbackFn) {
  const depth = Number(window.history.state?._mpqDepth) || 0;
  if (depth > 0 && !window.history.state?._mpqModal) {
    try {
      window.history.back();
      return true;
    } catch {
      // fallback ci-dessous
    }
  }
  fallbackFn?.();
  return false;
}

// Ne jamais appeler history.replaceState() dans un listener scroll (limite Safari 100 appels / 30s)
window.addEventListener('scroll', () => {
  if (popStateDepth > 0) return;
  if (scrollStampTimer) return;
  scrollStampTimer = setTimeout(() => {
    scrollStampTimer = null;
    rememberCurrentScrollInMemory();
  }, 150);
}, { passive: true });

function popModalHistoryEntry() {
  if (popStateDepth === 0 && window.history.state?._mpqModal) {
    ignoreNextModalPop = true;
    try { window.history.back(); } catch { ignoreNextModalPop = false; }
    setTimeout(() => { ignoreNextModalPop = false; }, 160);
  } else {
    replaceAppHistory();
  }
}

function pushModalHistory(modalName) {
  if (popStateDepth > 0) return;
  try {
    const cur = window.history.state;
    const curDepth = Number(cur?._mpqDepth) || 0;
    if (cur?._mpqModal === modalName) return;
    if (cur?._mpqModal) {
      // Changement direct de tiroir A -> B : remplacer l'entrée modale en place sans race async
      window.history.replaceState({ ...getHistorySnapshot(), _mpqDepth: curDepth, _mpqModal: modalName }, '');
      return;
    }
    window.history.pushState({ ...getHistorySnapshot(), _mpqDepth: curDepth, _mpqModal: modalName }, '');
  } catch {
    // Ignoré
  }
}

function dismissAnyTopOverlay() {
  const dialogCancel = document.getElementById('btn-dialog-cancel');
  if (dialogCancel) {
    dialogCancel.click();
    return true;
  }
  const hasVisibleOverlay = Boolean(document.querySelector('.tour-overlay'));
  if (typeof activeOverlayCloser === 'function') {
    const fn = activeOverlayCloser;
    activeOverlayCloser = null;
    fn();
    if (hasVisibleOverlay) return true;
  }
  if (hasVisibleOverlay) {
    document.querySelectorAll('.tour-overlay').forEach((n) => n.remove());
    return true;
  }
  const hasSheetOpen = !$('modal-backdrop')?.classList.contains('hidden');
  if (hasSheetOpen) {
    closeAllSheets();
    return true;
  }
  return false;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getNovenaScheduleState(novena) {
  const total = Math.max(1, Number(novena?.totalDays) || 9);
  const doneCount = Array.isArray(novena?.completedDays) ? novena.completedDays.length : 0;
  if (!novena?.startDate) {
    return {
      status: doneCount >= total ? 'finished' : 'active',
      curDay: 1,
      total,
      doneCount,
      diffDays: 0,
      allDone: doneCount >= total,
      expired: false,
      daysUntil: 0
    };
  }
  const startMs = Date.parse(`${novena.startDate}T00:00:00Z`);
  const nowMs = Date.parse(`${todayIso()}T00:00:00Z`);
  const diffDays = Number.isFinite(startMs) && Number.isFinite(nowMs)
    ? Math.floor((nowMs - startMs) / 86400000)
    : 0;
  if (doneCount >= total) {
    return { status: 'finished', curDay: total, total, doneCount, diffDays, allDone: true, expired: false, daysUntil: 0 };
  }
  if (diffDays < 0) {
    return { status: 'upcoming', curDay: 1, total, doneCount, diffDays, allDone: false, expired: false, daysUntil: -diffDays };
  }
  if (diffDays >= total) {
    return { status: 'finished', curDay: total, total, doneCount, diffDays, allDone: false, expired: true, daysUntil: 0 };
  }
  return { status: 'active', curDay: diffDays + 1, total, doneCount, diffDays, allDone: false, expired: false, daysUntil: 0 };
}

function computeCurrentDay(novena) {
  return getNovenaScheduleState(novena).curDay;
}

function formatShortDate(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'short' });
}

function formatBytes(bytes) {
  if (!bytes) return '';
  return i18nFormatBytes(bytes);
}

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

/* =========================================================
   THÈME (JOUR / NUIT / AUTO) & COULEUR LITURGIQUE
   ========================================================= */
function syncMetaThemeColor() {
  const resolved = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const metaTheme = $('meta-theme-color');
  if (!metaTheme) return;
  const activePaperView = ['view-missal', 'view-breviary', 'view-bible', 'view-imitation']
    .map((id) => $(id))
    .find((v) => v && !v.classList.contains('hidden'));
  const onHomeHero = !$('view-list')?.classList.contains('hidden') && state.activeTab === 'home';
  if (activePaperView && (activePaperView.id === 'view-missal' || activePaperView.classList.contains('paper-missal-surface'))) {
    const savedPaper = safeLsGet('mpq_paper_theme_v1', '');
    const pt = activePaperView.dataset.paperTheme
      || (['day', 'candle', 'night'].includes(savedPaper) ? savedPaper : (resolved === 'dark' ? 'night' : 'day'));
    metaTheme.setAttribute('content', pt === 'candle' ? '#EFE0C2' : (pt === 'night' ? '#16120E' : '#F4EBDC'));
  } else if (onHomeHero) {
    metaTheme.setAttribute('content', '#060709');
  } else {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#07090D' : '#F3EDE1');
  }
}

function applyTheme() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = state.themeMode === 'dark' || (state.themeMode === 'auto' && prefersDark)
    ? 'dark'
    : 'light';

  document.documentElement.setAttribute('data-theme', resolved);
  syncMetaThemeColor();

  document.querySelectorAll('#settings-theme-switch [data-theme-choice]').forEach((b) => {
    const act = b.dataset.themeChoice === state.themeMode;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });

  const iconSvg = $('theme-icon-svg');
  if (iconSvg) {
    if (resolved === 'dark') {
      iconSvg.replaceChildren(
        createSvgNode('circle', { cx: 12, cy: 12, r: 5 }),
        createSvgNode('line', { x1: 12, y1: 1, x2: 12, y2: 3 }),
        createSvgNode('line', { x1: 12, y1: 21, x2: 12, y2: 23 }),
        createSvgNode('line', { x1: 4.22, y1: 4.22, x2: 5.64, y2: 5.64 }),
        createSvgNode('line', { x1: 18.36, y1: 18.36, x2: 19.78, y2: 19.78 }),
        createSvgNode('line', { x1: 1, y1: 12, x2: 3, y2: 12 }),
        createSvgNode('line', { x1: 21, y1: 12, x2: 23, y2: 12 }),
        createSvgNode('line', { x1: 4.22, y1: 19.78, x2: 5.64, y2: 18.36 }),
        createSvgNode('line', { x1: 18.36, y1: 5.64, x2: 19.78, y2: 4.22 })
      );
    } else {
      iconSvg.replaceChildren(
        createSvgNode('path', { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' })
      );
    }
  }
}

function setThemeMode(mode, { announce = true } = {}) {
  const next = ['auto', 'dark', 'light'].includes(mode) ? mode : 'auto';
  state.themeMode = next;
  safeLsSet(THEME_MODE_KEY, next);
  safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
  applyTheme();
  scheduleServerSync();
  if (announce) {
    const labels = {
      auto: L('Thème automatique (selon l’appareil)', 'Automatic theme (matches device)', 'Tema automático (según el dispositivo)'),
      dark: L('Mode sombre activé', 'Dark mode enabled', 'Modo oscuro activado'),
      light: L('Mode clair activé', 'Light mode enabled', 'Modo claro activado')
    };
    showToast(labels[next]);
  }
}

function cycleTheme() {
  const order = ['auto', 'dark', 'light'];
  const next = order[(order.indexOf(state.themeMode) + 1) % order.length];
  setThemeMode(next, { announce: true });
}

function getMissalColorToken(code, lang = getLanguage()) {
  switch (code) {
    case 'w': return { rgb: '154, 120, 68', accentHex: '#9A7844', label: L('Blanc', 'White', 'Blanco', lang) };
    case 'r': return { rgb: '164, 69, 48', accentHex: '#A44530', label: L('Rouge', 'Red', 'Rojo', lang) };
    case 'g': return { rgb: '47, 104, 74', accentHex: '#2F684A', label: L('Vert', 'Green', 'Verde', lang) };
    case 'v': return { rgb: '103, 74, 138', accentHex: '#674A8A', label: L('Violet', 'Violet', 'Morado', lang) };
    case 'b': return { rgb: '78, 84, 96', accentHex: '#4E5460', label: L('Noir', 'Black', 'Negro', lang) };
    case 'p': return { rgb: '158, 88, 122', accentHex: '#9E587A', label: L('Rose', 'Rose', 'Rosa', lang) };
    default: return null;
  }
}

function readTodayLiturgyCache(iso, rite, lang = getLanguage()) {
  try {
    const raw = localStorage.getItem(TODAY_LITURGY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.iso === iso && parsed.rite === rite && (parsed.lang || 'fr') === lang && parsed.saintText) return parsed;
  } catch { /* ignoré */ }
  return null;
}

function writeTodayLiturgyCache(entry) {
  try {
    localStorage.setItem(TODAY_LITURGY_CACHE_KEY, JSON.stringify({ ...entry, lang: getLanguage() }));
  } catch { /* ignoré */ }
}

function applyLiturgicalSeason() {
  const seq = ++liturgySeasonSeq;
  const now = new Date();
  const iso = todayIso();
  const appLang = getLanguage();
  const rite = getLiturgicalRite();
  const isOrdinary = rite === 'ordinary';
  const season = getLiturgicalSeason(now, rite);

  const nameEl = $('liturgy-name');
  const headerDateEl = $('header-today-date');
  if (headerDateEl) {
    const rawDate = now.toLocaleDateString(getLocaleCode(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
    headerDateEl.textContent = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);
    headerDateEl.setAttribute('datetime', iso);
  }

  const missalBadge = $('missal-home-badge');
  if (missalBadge) missalBadge.textContent = isOrdinary ? L('Ordinaire', 'Ordinary', 'Ordinario', appLang) : '1962';
  const missalSub = $('missal-home-sub');
  if (missalSub) {
    missalSub.textContent = isOrdinary
      ? L('Forme ordinaire · Lectures & prières du jour', 'Ordinary Form · Daily readings & prayers', 'Forma ordinaria · Lecturas y oraciones del día', appLang)
      : L('Missel 1962 · Introït à Postcommunion', '1962 Missal · Introit to Postcommunion', 'Misal 1962 · Introito a Poscomunión', appLang);
  }
  const brevSub = $('breviary-home-sub');
  if (brevSub) {
    brevSub.textContent = isOrdinary
      ? L('Liturgie des Heures · Forme ordinaire', 'Liturgy of the Hours · Ordinary Form', 'Liturgia de las Horas · Forma ordinaria', appLang)
      : L('Office divin 1962 · Matines à Complies', '1962 Divine Office · Matins to Compline', 'Oficio divino 1962 · Maitines a Completas', appLang);
  }

  const saintKicker = $('today-saint-kicker');
  const saintNameEl = $('today-saint-name');
  const loadingStr = t('common.loading', null, appLang);

  // Éviter tout flash de fausse couleur / faux saint avant résolution
  const cached = readTodayLiturgyCache(iso, rite, appLang);
  if (cached) {
    const col = getMissalColorToken(cached.color, appLang);
    document.documentElement.style.setProperty('--liturgy-rgb', col?.rgb || season.rgb);
    document.documentElement.style.setProperty('--liturgy-accent', col?.accentHex || season.accentHex);
    if (nameEl) nameEl.textContent = `${cached.seasonName || season.name} · ${col?.label || season.colorLabel}`;
    if (saintKicker) saintKicker.textContent = cached.kickerText || (isOrdinary
      ? L('Liturgie du jour (Temps ordinaire)', 'Today’s Liturgy (Ordinary Time)', 'Liturgia del día (Tiempo ordinario)', appLang)
      : L('Liturgie du jour (1962)', 'Today’s Liturgy (1962)', 'Liturgia del día (1962)', appLang));
    if (saintNameEl) saintNameEl.textContent = cached.saintText;
    if (missalSub) missalSub.textContent = cached.saintText;
  } else {
    if (nameEl) nameEl.textContent = season.name;
    if (saintKicker) saintKicker.textContent = isOrdinary
      ? L('Liturgie du jour (Temps ordinaire)', 'Today’s Liturgy (Ordinary Time)', 'Liturgia del día (Tiempo ordinario)', appLang)
      : L('Liturgie du jour (1962)', 'Today’s Liturgy (1962)', 'Liturgia del día (1962)', appLang);
    if (saintNameEl) saintNameEl.textContent = loadingStr;
  }

  const fetchTodaySummary = async () => {
    // Chargement ultra-léger sur l'Accueil (évite de télécharger missal.js + missal-continuous.js 135 ko avant le clic)
    if (appLang === 'fr' && rite === '1962') {
      const y = now.getFullYear();
      if (y >= 2025 && y <= 2035) {
        try {
          const cal = await fetchJsonDeduped(`./data/missel-1962/cal/${y}.json`);
          const entry = cal?.[iso];
          if (entry) {
            const rankLabels = { 1: '1re classe', 2: '2e classe', 3: '3e classe', 4: '4e classe' };
            return {
              title: entry.t || '',
              saint: entry.t || '',
              color: entry.c || '',
              grade: rankLabels[entry.r] || ''
            };
          }
        } catch {
          // Repli sur le module complet
        }
      }
    }
    const m = await ensureMissalModule();
    return m.getTodayMissalSummary(now, rite);
  };

  fetchTodaySummary()
    .then((summary) => {
      if (seq !== liturgySeasonSeq) return;
      if (!summary) {
        document.documentElement.style.setProperty('--liturgy-rgb', season.rgb);
        document.documentElement.style.setProperty('--liturgy-accent', season.accentHex);
        if (nameEl) nameEl.textContent = `${season.name} · ${season.colorLabel}`;
        if (saintNameEl) saintNameEl.textContent = season.name;
        return;
      }
      const col = getMissalColorToken(summary.color, appLang);
      document.documentElement.style.setProperty('--liturgy-rgb', col?.rgb || season.rgb);
      document.documentElement.style.setProperty('--liturgy-accent', col?.accentHex || season.accentHex);
      const rawSaintText = summary.saint || summary.title || season.name;
      const saintText = appLang === 'fr'
        ? String(rawSaintText || '')
            .replace(/\bEtienne\b/g, 'Étienne')
            .replace(/\bEvêque/g, 'Évêque')
            .replace(/\b([Ll])[’']Eglise\b/g, '$1’Église')
            .replace(/\b1ère\b/g, '1re')
        : String(rawSaintText || '');
      const isSaint = /^(?:st|ste|sts|s\.|sta\.|ss\.|san\b|santa\b|santo\b|saint|bienheureu|blessed|beato)/i.test(saintText);
      const gradeTxt = summary.grade ? ` · ${summary.grade}` : '';
      const kickerBase = isSaint
        ? L('Saint du jour', 'Saint of the Day', 'Santo del día', appLang)
        : L('Fête du jour', 'Feast of the Day', 'Fiesta del día', appLang);
      const kickerText = `${kickerBase}${gradeTxt}`;
      if (saintText) {
        if (saintNameEl) saintNameEl.textContent = saintText;
        if (saintKicker) saintKicker.textContent = kickerText;
        if (missalSub) missalSub.textContent = saintText;
        if (nameEl) {
          nameEl.textContent = `${season.name} · ${col?.label || season.colorLabel}`;
        }
        writeTodayLiturgyCache({
          iso,
          rite,
          color: summary.color || '',
          seasonName: season.name,
          saintText,
          kickerText
        });
      }
    })
    .catch(() => {
      if (seq !== liturgySeasonSeq) return;
      document.documentElement.style.setProperty('--liturgy-rgb', season.rgb);
      document.documentElement.style.setProperty('--liturgy-accent', season.accentHex);
      if (nameEl) nameEl.textContent = `${season.name} · ${season.colorLabel}`;
      if (saintNameEl && saintNameEl.textContent === loadingStr) saintNameEl.textContent = season.name;
    });
}

function isAutoWakeLockEnabled() {
  try { return localStorage.getItem(AUTO_WAKE_LOCK_KEY) === '1'; } catch { return false; }
}

function setAutoWakeLockEnabled(on) {
  try { localStorage.setItem(AUTO_WAKE_LOCK_KEY, on ? '1' : '0'); } catch {}
}

function syncRiteAndWakeLockSettingsUi() {
  const rite = getLiturgicalRite();
  document.querySelectorAll('#settings-rite-switch [data-liturgical-rite]').forEach((b) => {
    const act = b.dataset.liturgicalRite === rite;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });
  const desc = $('settings-rite-desc');
  if (desc) {
    desc.textContent = rite === 'ordinary'
      ? L('Forme ordinaire (Temps ordinaire · Calendrier romain général de France).', 'Ordinary Form (Ordinary Time · General Roman Calendar).', 'Forma ordinaria (Tiempo ordinario · Calendario romano general).')
      : L('Forme extraordinaire (Missel et Bréviaire romains de 1962).', 'Extraordinary Form (1962 Roman Missal and Breviary).', 'Forma extraordinaria (Misal y Breviario romanos de 1962).');
  }
  const autoWl = $('toggle-auto-wake-lock');
  if (autoWl) autoWl.checked = isAutoWakeLockEnabled();

  // Langue des Lectures du jour (déplacée dans Paramètres · 4 & 5.3)
  let missalLang = 'fr';
  try {
    const saved = localStorage.getItem('mpq_missal_lang_mode');
    if (saved === 'fr' || saved === 'bi' || saved === 'la') missalLang = saved;
  } catch { /* ignoré */ }
  document.querySelectorAll('#settings-missal-lang-switch [data-settings-missal-lang]').forEach((b) => {
    const act = b.dataset.settingsMissalLang === missalLang;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });

  // Thème Automatique / Clair / Sombre
  document.querySelectorAll('#settings-theme-switch [data-theme-choice]').forEach((b) => {
    const act = b.dataset.themeChoice === state.themeMode;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });

  // Taille du texte + aperçu en direct dans Réglages 4B
  const sz = Number(state.fontSizePx) || 15.5;
  const fontLbl = $('settings-font-size-label');
  if (fontLbl) {
    fontLbl.textContent = sz <= 14
      ? L('Petite', 'Small', 'Pequeña')
      : sz >= 18
        ? L('Grande', 'Large', 'Grande')
        : sz >= 16.5
          ? L('Moyenne +', 'Medium +', 'Mediana +')
          : L('Normale', 'Normal', 'Normal');
  }
  const previewTxt = $('settings-font-live-text');
  if (previewTxt) previewTxt.style.fontSize = `${Math.max(15, Math.min(26, sz * 1.18)).toFixed(1)}px`;

  // Option tutoiement Offices des Heures uniquement (4.4)
  const tutEl = $('toggle-breviary-tutoiement');
  if (tutEl) tutEl.checked = isBreviaryTutoiementEnabled();
}

/* =========================================================
   WAKE LOCK (ÉCRAN ALLUMÉ PENDANT LA PRIÈRE)
   ========================================================= */
function buildWakeLockIconSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle');
  c.setAttribute('cx', '12');
  c.setAttribute('cy', '12');
  c.setAttribute('r', '4');
  svg.appendChild(c);
  const rays = [
    ['12', '2', '12', '4'], ['12', '20', '12', '22'],
    ['4.93', '4.93', '6.34', '6.34'], ['17.66', '17.66', '19.07', '19.07'],
    ['2', '12', '4', '12'], ['20', '12', '22', '12'],
    ['4.93', '19.07', '6.34', '17.66'], ['17.66', '6.34', '19.07', '4.93']
  ];
  for (const [x1, y1, x2, y2] of rays) {
    const ln = document.createElementNS(ns, 'line');
    ln.setAttribute('x1', x1); ln.setAttribute('y1', y1);
    ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
    svg.appendChild(ln);
  }
  return svg;
}

function updateWakeLockButtons() {
  const active = Boolean(wakeLockSentinel);
  const buttons = new Set(document.querySelectorAll('[data-wake-lock]'));
  for (const id of [
    'btn-wake-lock',
    'btn-pdf-wake-lock',
    'btn-image-wake-lock',
    'btn-novena-wake-lock',
    'btn-intentions-wake-lock',
    'btn-rosary-wake-lock',
    'btn-lp-wake-lock',
    'btn-missal-wake-lock',
    'btn-bible-wake-lock',
    'btn-breviary-wake-lock',
    'btn-summa-wake-lock',
    'btn-catechism-wake-lock',
    'btn-imitation-wake-lock',
    'btn-chants-wake-lock',
    'btn-classic-wake-lock'
  ]) {
    const b = $(id);
    if (b) buttons.add(b);
  }
  for (const btn of buttons) {
    const span = document.createElement('span');
    span.className = 'wl-label';
    span.textContent = active ? L('Écran actif', 'Awake', 'Activa') : L('Écran', 'Screen', 'Pantalla');
    btn.replaceChildren(buildWakeLockIconSvg(), span);
    btn.classList.add('nav-wake-btn');
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('is-active-wake', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', active
      ? L('Écran maintenu allumé (toucher pour désactiver)', 'Screen kept awake (tap to disable)', 'Pantalla activa (toca para desactivar)')
      : L('Garder l’écran allumé', 'Keep screen awake', 'Mantener la pantalla encendida'));
    btn.title = active
      ? L('Écran maintenu allumé', 'Screen kept awake', 'Pantalla activa')
      : L('Empêcher l’écran de s’éteindre', 'Prevent screen from turning off', 'Evitar que la pantalla se apague');
  }
}

async function enableWakeLockQuietly() {
  wakeLockDesired = true;
  if (wakeLockSentinel || wakeLockRequesting || !('wakeLock' in navigator)) return;
  wakeLockRequesting = true;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!wakeLockDesired) {
      try { await sentinel.release(); } catch { /* ignoré */ }
      return;
    }
    wakeLockSentinel = sentinel;
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
      updateWakeLockButtons();
    });
    updateWakeLockButtons();
  } catch {
    // Silencieux si refusé
  } finally {
    wakeLockRequesting = false;
  }
}

async function toggleWakeLock() {
  if (!('wakeLock' in navigator)) {
    showToast(L("Le maintien d'écran n'est pas supporté sur ce navigateur.", 'Screen wake lock is not supported in this browser.', 'Mantener la pantalla encendida no es compatible con este navegador.'));
    return;
  }
  if (wakeLockRequesting) return;
  if (wakeLockSentinel) {
    await releaseWakeLock();
    showToast(L('Mise en veille normale rétablie', 'Normal screen sleep restored', 'Reposo normal de pantalla restaurado'));
    return;
  }
  wakeLockRequesting = true;
  try {
    wakeLockDesired = true;
    const sentinel = await navigator.wakeLock.request('screen');
    if (!wakeLockDesired) {
      try { await sentinel.release(); } catch { /* ignoré */ }
      return;
    }
    wakeLockSentinel = sentinel;
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
      updateWakeLockButtons();
    });
    updateWakeLockButtons();
    showToast(L("L'écran restera allumé pendant la prière", 'Screen will stay awake during prayer', 'La pantalla permanecerá encendida durante la oración'));
  } catch {
    wakeLockDesired = false;
    showToast(L("Impossible de maintenir l'écran allumé.", 'Unable to keep screen awake.', 'No se pudo mantener la pantalla encendida.'));
  } finally {
    wakeLockRequesting = false;
  }
}

async function releaseWakeLock() {
  wakeLockDesired = false;
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {
      // Ignoré
    }
    wakeLockSentinel = null;
  }
  updateWakeLockButtons();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLockDesired && !wakeLockSentinel) {
    enableWakeLockQuietly();
  }
});

/* =========================================================
   SYNCHRO, COMPTE, CONTACT, PARTAGE & POLICES
   ========================================================= */
function setSyncStatus(status) {
  state.syncStatus = status;
  const pill = $('settings-sync-pill');
  const label = $('offline-label');
  const desc = $('settings-sync-desc');
  if (pill) pill.classList.remove('is-offline', 'is-syncing', 'is-error', 'is-local');

  let txt = L('Synchronisé ✓', 'Synced ✓', 'Sincronizado ✓');
  let helper = L(
    'Vos prières, intentions, neuvaines et préférences sont synchronisées sur votre compte.',
    'Your prayers, intentions, novenas, and preferences are synced to your account.',
    'Tus oraciones, intenciones, novenas y preferencias están sincronizadas con tu cuenta.'
  );

  if (!navigator.onLine || status === 'offline') {
    pill?.classList.add('is-offline');
    txt = L('Hors ligne', 'Offline', 'Sin conexión');
    helper = L(
      'Mode avion actif : toutes vos données restent accessibles sur cet appareil et se synchroniseront au retour du réseau.',
      'Airplane mode active: all your data remains accessible on this device and will sync when you are back online.',
      'Modo avión activo: todos tus datos siguen accesibles en este dispositivo y se sincronizarán al volver la conexión.'
    );
  } else if (status === 'syncing') {
    pill?.classList.add('is-syncing');
    txt = L('Synchronisation…', 'Syncing…', 'Sincronizando…');
    helper = L(
      'Mise à jour en cours avec votre espace personnel…',
      'Updating your personal account…',
      'Actualizando tu espacio personal…'
    );
  } else if (status === 'quota') {
    pill?.classList.add('is-error');
    txt = L('Limite atteinte', 'Limit reached', 'Límite alcanzado');
    helper = L(
      'La limite de 2 Mo de texte est atteinte. Utilisez Google Drive pour vos fichiers PDF.',
      'The 2 MB text limit has been reached. Use Google Drive for your PDF files.',
      'Se alcanzó el límite de 2 MB de texto. Usa Google Drive para tus archivos PDF.'
    );
  } else if (status === 'revoked') {
    pill?.classList.add('is-error');
    txt = L('Session expirée', 'Session expired', 'Sesión expirada');
    helper = L(
      'Reconnectez-vous dans Mon compte pour reprendre la synchronisation.',
      'Sign in again in My Account to resume syncing.',
      'Vuelve a iniciar sesión en Mi cuenta para reanudar la sincronización.'
    );
  } else if (status === 'error') {
    pill?.classList.add('is-error');
    txt = L('Enregistré sur l’appareil', 'Saved on device', 'Guardado en el dispositivo');
    helper = L(
      'La synchronisation reprendra automatiquement dans quelques instants.',
      'Sync will resume automatically in a moment.',
      'La sincronización se reanudará automáticamente en unos instantes.'
    );
  } else if (status === 'synced') {
    txt = L('Synchronisé ✓', 'Synced ✓', 'Sincronizado ✓');
  } else if (!isSignedIn() || status === 'local') {
    pill?.classList.add('is-local');
    txt = L('Compte local', 'Local account', 'Cuenta local');
    helper = L(
      'Connectez-vous pour retrouver automatiquement vos prières, intentions et neuvaines sur tous vos appareils.',
      'Sign in to automatically sync your prayers, intentions, and novenas across all your devices.',
      'Inicia sesión para encontrar automáticamente tus oraciones, intenciones y novenas en todos tus dispositivos.'
    );
  }

  if (label) label.textContent = txt;
  if (desc) desc.textContent = helper;
}

let syncDebounceTimer = null;
function scheduleServerSync() {
  if (!isSignedIn()) return;
  clearTimeout(syncDebounceTimer);
  // Debounce 6 s pour limiter drastiquement les écritures D1 (1 000 comptes à 0 €)
  syncDebounceTimer = setTimeout(async () => {
    const res = await syncWithServer({ onStatus: setSyncStatus });
    if (res?.ok && !res.skipped) {
      pruneStaleLocalStorage();
  await refreshFromDbOnly();
    } else if (res?.quotaExceeded) {
      showToast(L('Plafond 2 Mo de texte atteint. Utilisez Google Drive pour vos PDF.', '2 MB text limit reached. Use Google Drive for your PDFs.', 'Límite de 2 MB de texto alcanzado. Usa Google Drive para tus PDF.'));
    }
  }, 6000);
}

async function cleanupStateOnAccountChange() {
  clearTimeout(autoSaveEditTimer);
  autoSaveEditTimer = null;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = null;
  state.currentPrayerId = null;
  state.currentNovenaId = null;
  state.editingPrayer = false;
  state.carnetSelectMode = false;
  state.selectedPrayerIds.clear();
  syncCarnetShareBarUi();
  releasePrayerMediaResources();
  if (currentViewName === 'prayer' || currentViewName === 'novena') {
    showView('list', { skipHistory: true });
    replaceAppHistory();
  }
  pruneStaleLocalStorage();
  await refreshFromDbOnly();
}

let accountModulePromise = null;
async function openAccountModal() {
  openSheet('sheet-account');
  try {
    if (!accountModulePromise) {
      accountModulePromise = import('./account-ui.js');
    }
    const mod = await accountModulePromise;
    await mod.openAccountSheet({
      onSynced: async ({ force = false } = {}) => {
        const res = await syncWithServer({ force: true, onStatus: setSyncStatus });
        if (res?.ok || force) {
          pruneStaleLocalStorage();
  await refreshFromDbOnly();
        }
        await refreshPushUi();
        return res;
      },
      onStatusChange: (s) => setSyncStatus(s),
      onLoggedOut: async () => {
        await cleanupStateOnAccountChange();
      },
      showToast,
      closeSheet: closeAllSheets
    });
  } catch (err) {
    console.error('Erreur ouverture Compte:', err);
    showToast(L('Impossible d’ouvrir le panneau Compte.', 'Unable to open Account settings.', 'No se pudo abrir el panel de Cuenta.'));
  }
}

let feedbackModulePromise = null;
async function openFeedbackModal() {
  openSheet('sheet-feedback');
  try {
    if (!feedbackModulePromise) {
      feedbackModulePromise = import('./feedback.js');
    }
    const mod = await feedbackModulePromise;
    await mod.prepareFeedbackSheet({
      showToast,
      closeSheet: closeAllSheets
    });
  } catch (err) {
    console.error('Erreur ouverture Contact:', err);
    showToast(L('Impossible d’ouvrir le formulaire.', 'Unable to open the feedback form.', 'No se pudo abrir el formulario.'));
  }
}

function isMobileShareContext() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod|Android/i.test(ua) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/* =========================================================
   INSTALLATION APPLICATION (ANDROID / CHROME / EDGE / PWA)
   ========================================================= */
let deferredInstallPrompt = null;

function isStandaloneInstalled() {
  if (typeof window === 'undefined') return false;
  return (
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) ||
    window.navigator?.standalone === true
  );
}

function updateInstallPwaUi() {
  const homeBtn = $('btn-install-app-home');
  const infoBtn = $('btn-info-install-app');
  const statusEl = $('info-install-status');
  const installed = isStandaloneInstalled();

  if (installed) {
    homeBtn?.classList.add('hidden');
    infoBtn?.classList.add('hidden');
    if (statusEl) {
      statusEl.textContent = L('Application déjà installée sur votre appareil ✓', 'App already installed on your device ✓', 'Aplicación ya instalada en tu dispositivo ✓');
      statusEl.classList.remove('hidden');
    }
    return;
  }

  const canPrompt = Boolean(deferredInstallPrompt);
  homeBtn?.classList.toggle('hidden', !canPrompt);
  infoBtn?.classList.toggle('hidden', !canPrompt);
  if (statusEl) {
    if (canPrompt) {
      statusEl.textContent = L('Cet appareil prend en charge l’installation directe en un clic.', 'This device supports one-tap direct installation.', 'Este dispositivo admite la instalación directa en un toque.');
      statusEl.classList.remove('hidden');
    } else {
      statusEl.classList.add('hidden');
    }
  }
}

async function promptInstallApplication() {
  if (isStandaloneInstalled()) {
    showToast(L('L’application est déjà installée sur cet appareil ✓', 'The app is already installed on this device ✓', 'La aplicación ya está instalada en este dispositivo ✓'));
    updateInstallPwaUi();
    return;
  }
  if (!deferredInstallPrompt) {
    showToast(L('Menu ⋮ de Chrome → « Installer l’application » (ou Partager sur iPhone).', 'Chrome menu ⋮ → “Install app” (or Share on iPhone).', 'Menú ⋮ de Chrome → «Instalar aplicación» (o Compartir en iPhone).'));
    return;
  }
  const promptEvt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await promptEvt.prompt();
    const choice = await promptEvt.userChoice;
    if (choice?.outcome === 'accepted') {
      showToast(L('Installation de l’application en cours…', 'Installing the app…', 'Instalando la aplicación…'));
    }
  } catch {
    // Prompt annulé ou indisponible
  } finally {
    updateInstallPwaUi();
  }
}

function initPwaInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallPwaUi();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updateInstallPwaUi();
    showToast(L('Application installée sur votre écran d’accueil ✓', 'App installed on your home screen ✓', 'Aplicación instalada en tu pantalla de inicio ✓'));
  });
  updateInstallPwaUi();
}

async function openDeepLinkTarget({ open = '', id = '', tab = '' } = {}) {
  const target = String(open || '').trim().toLowerCase();
  const cleanId = String(id || '').trim();
  if (!target) return;
  closeAllSheets();
  if (typeof activeOverlayCloser === 'function') {
    const fn = activeOverlayCloser;
    activeOverlayCloser = null;
    fn();
  }
  if (target === 'home') {
    await switchMainTab('home');
  } else if (target === 'carnet') {
    await switchMainTab('carnet');
  } else if (target === 'missal') {
    await openMissalPage('', {
      initialTab: tab === 'library' ? 'library' : '',
      initialLibraryItemId: tab === 'library' ? cleanId : ''
    });
  } else if (target === 'recueil' || target === 'treasury') {
    await openClassicLibraryModal(cleanId);
  } else if (target === 'rosary') {
    await switchMainTab('rosary');
  } else if (target === 'novenas') {
    await switchMainTab('novenas');
  } else if (target === 'intentions') {
    openIntentionsView();
  } else if (target === 'la-priere') {
    await openLaPriereView();
  } else if (target === 'library') {
    openLibraryHubView();
  } else if (target === 'bible') {
    await openBibleView({ initialRef: cleanId });
  } else if (target === 'breviary') {
    await openBreviaryView({ initialHour: cleanId });
  } else if (target === 'summa') {
    await openSummaView({ initialRef: cleanId });
  } else if (target === 'catechism' || target === 'cec') {
    await openCatechismView({ initialPara: cleanId });
  } else if (target === 'imitation') {
    await openImitationView({ initialRef: cleanId });
  } else if (target === 'chants') {
    await openChantsView({ initialTab: cleanId });
  } else if (target === 'prayer') {
    if (cleanId) {
      const p = await getPrayer(cleanId);
      if (p) {
        await openPrayer(cleanId, 'list');
        return;
      }
    }
    await switchMainTab('carnet');
  } else if (target === 'novena') {
    if (cleanId) {
      const n = await getNovena(cleanId);
      if (n) {
        await openNovena(cleanId);
        return;
      }
    }
    await switchMainTab('novenas');
  }
}

async function handleLaunchShortcutQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const chantParam = (params.get('chant') || '').trim();
    if (chantParam) {
      await openChantsView({ deepLinkChant: chantParam, skipHistory: true });
      replaceAppHistory();
      return true;
    }
    const target = (params.get('open') || '').trim().toLowerCase();
    const id = (params.get('id') || '').trim();
    const tab = (params.get('tab') || '').trim().toLowerCase();
    if (!target) return false;
    await openDeepLinkTarget({ open: target, id, tab });
    return true;
  } catch {
    return false;
  }
}

async function shareApplication() {
  const url = 'https://ma-priere-quotidienne.pages.dev/';
  const shareData = {
    title: t('app.title'),
    text: L(
      'Carnet de prières hors connexion, Missel 1962, 239 prières de saints, mystères du chapelet et neuvaines. Gratuit sur iPhone et Android.',
      'Offline prayer journal, 1962 Roman Missal, 239 prayers of the saints, Rosary mysteries, and novenas. Free on iPhone and Android.',
      'Cuaderno de oraciones sin conexión, Misal de 1962, 239 oraciones de santos, misterios del Rosario y novenas. Gratis en iPhone y Android.'
    ),
    url
  };
  if (isMobileShareContext() && navigator.share) {
    try {
      await navigator.share(shareData);
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast(L('Lien de l’application copié ✓', 'App link copied ✓', 'Enlace de la aplicación copiado ✓'));
  } catch {
    showToast(url);
  }
}

function applyPrayerFontSize({ persist = false } = {}) {
  document.documentElement.style.setProperty('--prayer-font-size', `${state.fontSizePx}px`);
  safeLsSet(FONT_SIZE_KEY, state.fontSizePx);
  if (persist) {
    safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
  }
  syncRiteAndWakeLockSettingsUi();
}

function adjustPrayerFontSize(delta) {
  state.fontSizePx = Math.max(13, Math.min(22, Number((state.fontSizePx + delta).toFixed(1))));
  applyPrayerFontSize({ persist: true });
  scheduleServerSync();
}

let laPriereModulePromise = null;
let laPriereSearchIndex = null;
let laPriereSearchPromise = null;

function ensureLaPriereSearchIndex() {
  const lang = getLanguage();
  if (laPriereSearchIndex && laPriereSearchIndex.__lang === lang) return Promise.resolve(laPriereSearchIndex);
  if (!laPriereSearchPromise) {
    const url = lang === 'fr' ? './data/la-priere/index.json' : `./data/i18n/${lang}/la-priere/bundle.json`;
    laPriereSearchPromise = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const idx = lang === 'fr' ? d : (d?.index || d);
        if (idx) {
          idx.__lang = lang;
          laPriereSearchIndex = idx;
        }
        return laPriereSearchIndex;
      })
      .catch(() => null)
      .finally(() => { laPriereSearchPromise = null; });
  }
  return laPriereSearchPromise;
}

let pendingGuideReturn = null; // { view: 'la-priere' | 'rosary', scrollY: number, label: string }

function setNavBackLabel(btnId, text) {
  const sp = $(btnId)?.querySelector('span');
  if (sp && text) sp.textContent = text;
}

function consumePendingReturn() {
  const ctx = pendingGuideReturn;
  if (!ctx) return false;
  pendingGuideReturn = null;
  showView(ctx.view, { skipHistory: true });
  if (ctx.view === 'la-priere' || isAutoWakeLockEnabled()) {
    enableWakeLockQuietly();
  }
  requestAnimationFrame(() => window.scrollTo({ top: ctx.scrollY || 0, behavior: 'instant' }));
  replaceAppHistory();
  return true;
}

async function openGuidedResource(res = {}, returnCtx = { view: 'la-priere', label: L('Guide', 'Guide', 'Guía') }) {
  const type = String(res?.type || '').trim().toLowerCase();
  if (!type) return;
  if (type === 'recueil' || type === 'prayer') {
    await openClassicLibraryModal(res.key || '');
    return;
  }
  const returnLabel = returnCtx?.label || L('Guide', 'Guide', 'Guía');
  pendingGuideReturn = {
    view: returnCtx?.view || 'la-priere',
    scrollY: window.scrollY || 0,
    label: returnLabel
  };
  const navOpts = { returnLabel, onReturn: consumePendingReturn };
  if (type === 'missal') {
    await openMissalPage(res.dateIso || '', navOpts);
  } else if (type === 'imitation') {
    await openImitationView({
      ...navOpts,
      initialBook: res.book || 1,
      initialChapter: res.chapter || 1
    });
  } else if (type === 'cec' || type === 'catechism') {
    await openCatechismView({ ...navOpts, initialPara: res.para || 2558 });
  } else if (type === 'bible') {
    await openBibleView({ ...navOpts, initialRef: res.ref || (res.bookId ? `${res.bookId} ${res.chapter || 1}` : '') });
  } else if (type === 'breviary') {
    await openBreviaryView({ ...navOpts, initialHour: res.hour || '' });
  } else if (type === 'summa') {
    await openSummaView({ ...navOpts, initialRef: res.ref || 'II-II q. 83' });
  } else if (type === 'intentions') {
    openIntentionsView(navOpts);
  } else if (type === 'rosary') {
    await openRosaryView('all', navOpts);
  }
}

async function openLaPriereView(opts = '') {
  const initialTextId = typeof opts === 'string' ? opts : (opts?.initialTextId || '');
  const initialGuideId = typeof opts === 'object' && opts ? (opts.initialGuideId || '') : '';
  pendingGuideReturn = null;
  showView('la-priere', { skipHistory: true });
  try {
    if (!laPriereModulePromise) {
      laPriereModulePromise = import('./la-priere.js');
    }
    const mod = await laPriereModulePromise;
    laPriereModuleRef = mod;
    const fromHub = getActiveLibraryModules().length > 1;
    await mod.openLaPriere({
      initialTextId,
      initialGuideId,
      rootBackLabel: fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'),
      onExit: () => {
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          if (getActiveLibraryModules().length > 1) {
            openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
          } else {
            const y = getSavedScrollForRoute('list', state.activeTab || 'home');
            showView('list', { skipHistory: true, restoreScrollY: y });
            renderList();
            restoreScrollPosition(y);
          }
          replaceAppHistory();
        });
      },
      openExternalResource: (res) => openGuidedResource(res, { view: 'la-priere', label: L('Guide', 'Guide', 'Guía') }),
      openTimer: (mins) => openPrayerTimer(mins),
      onSaveToCarnet: saveTextNoteToCarnet,
      adjustFontSize: adjustPrayerFontSize,
      enableWakeLock: enableWakeLockQuietly,
      releaseWakeLock,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      showToast
    });
    pushAppHistory();
  } catch (err) {
    console.error('Erreur ouverture section La prière:', err);
    showToast(L("Impossible d'ouvrir la section La prière.", 'Unable to open the Prayer section.', 'No se pudo abrir la sección La oración.'));
  }
}

let bibleModulePromise = null;
let breviaryModulePromise = null;
let summaModulePromise = null;
let catechismModulePromise = null;
let imitationModulePromise = null;
let chantsModulePromise = null;
let bibleModuleRef = null;
let breviaryModuleRef = null;
let summaModuleRef = null;
let catechismModuleRef = null;
let imitationModuleRef = null;

function buildSectionSvgIcon(sectionId, size = 20) {
  return createAppIconSvg(sectionId, size, { strokeWidth: 1.85 });
}

function getSectionDynamicBadge(sectionId) {
  if (sectionId === 'carnet') return state.prayers.length > 0 ? String(state.prayers.length) : '';
  if (sectionId === 'novenas') return state.novenas.length > 0 ? String(state.novenas.length) : '';
  if (sectionId === 'intentions') return state.intentions.length > 0 ? String(state.intentions.length) : '';
  if (sectionId === 'missal') return getLiturgicalRite() === 'ordinary' ? L('Ordinaire', 'Ordinary', 'Ordinario') : '1962';
  if (sectionId === 'breviary') return getCurrentCanonicalHourInfo().shortLabel;
  if (sectionId === 'library') {
    const activeLib = getActiveLibraryModules();
    return activeLib.length > 1 ? String(activeLib.length) : (activeLib[0]?.badge || '');
  }
  if (sectionId === 'chants') return L('Chœur', 'Choir', 'Coro');
  return '';
}

function renderNavigationAndHomeGrid() {
  const enabled = getEnabledModules();
  const navItems = getNavBarItems(enabled);
  const homeShortcutIds = getHomeShortcuts(enabled, navItems);

  // 1) Barre de navigation principale en bas (icône enveloppée dans .tab-icon-box -> 0 chevauchement badge/icône)
  const capsule = $('bottom-nav-capsule');
  if (capsule) {
    const navDefs = [
      { id: 'home', navLabel: t('nav.home') },
      ...navItems.map((id) => APP_SECTIONS_REGISTRY.find((s) => s.id === id)).filter(Boolean)
    ];
    const layoutSig = `${getLanguage()}|${navDefs.map((d) => d.id).join(',')}`;
    const needRebuild = capsule.dataset.navSig !== layoutSig || capsule.querySelectorAll('.bottom-tab-btn').length !== navDefs.length;

    if (needRebuild) {
      const bubble = $('bottom-tab-bubble');
      capsule.replaceChildren();
      if (bubble) capsule.appendChild(bubble);
      capsule.dataset.navSig = layoutSig;

      for (const sec of navDefs) {
        const labelText = sec.id === 'home' ? t('nav.home') : (t(`nav.${sec.id}`) || sec.navLabel);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bottom-tab-btn';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', 'false');
        btn.setAttribute('aria-label', labelText);
        btn.dataset.navTab = sec.id;

        const iconBox = document.createElement('span');
        iconBox.className = 'tab-icon-box';
        iconBox.appendChild(buildSectionSvgIcon(sec.id, 19));
        if (sec.id === 'carnet' || sec.id === 'novenas' || sec.id === 'intentions') {
          const badge = document.createElement('span');
          badge.className = 'tab-mini-badge hidden';
          badge.setAttribute('aria-hidden', 'true');
          if (sec.id === 'carnet') badge.id = 'count-prayers-badge';
          else if (sec.id === 'novenas') badge.id = 'count-novenas-badge';
          else if (sec.id === 'intentions') badge.id = 'count-intentions-nav-badge';
          iconBox.appendChild(badge);
        }
        btn.appendChild(iconBox);

        const lbl = document.createElement('span');
        lbl.className = 'tab-btn-label';
        lbl.textContent = labelText;
        btn.appendChild(lbl);

        btn.addEventListener('click', () => {
          const cap = btn.closest('.bottom-nav-capsule');
          if (cap && Number(cap.dataset.suppressClickUntil || 0) > Date.now()) return;
          switchMainTab(sec.id);
        });
        capsule.appendChild(btn);
      }
    }

    for (const sec of navDefs) {
      const btn = capsule.querySelector(`.bottom-tab-btn[data-nav-tab="${sec.id}"]`);
      if (!btn) continue;
      const labelText = sec.id === 'home'
        ? t('nav.home')
        : sec.id === 'library'
          ? L('Biblio.', 'Library', 'Biblio.')
          : sec.id === 'intentions'
            ? L('Intentions', 'Intentions', 'Intenciones')
            : (t(`nav.${sec.id}`) || sec.navLabel);
      const spanEl = btn.querySelector('.tab-btn-label');
      if (spanEl) spanEl.textContent = labelText;
      const badge = btn.querySelector('.tab-mini-badge');
      if (badge) {
        const badgeTxt = getSectionDynamicBadge(sec.id);
        badge.textContent = badgeTxt || '';
        badge.classList.toggle('hidden', !badgeTxt);
        btn.setAttribute('aria-label', badgeTxt ? `${labelText} (${badgeTxt})` : labelText);
      } else {
        btn.setAttribute('aria-label', labelText);
      }
    }
  }

  // 2) Grille de raccourcis choisis sur l'Accueil (strictement alignée au profil & modules actifs, 0 doublon)
  const grid = $('home-shortcuts-group');
  if (grid) {
    grid.replaceChildren();
    grid.classList.toggle('is-compact-pair', homeShortcutIds.length > 0 && homeShortcutIds.length <= 2);
    grid.classList.toggle('hidden', homeShortcutIds.length === 0);

    for (const scId of homeShortcutIds) {
      const spec = HOME_SHORTCUT_CATALOG.find((c) => c.id === scId);
      if (!spec) continue;
      const tile = document.createElement('button');
      tile.type = 'button';
      if (spec.domId) tile.id = spec.domId;
      tile.dataset.homeSection = spec.id;
      tile.className = 'home-grid-tile home-grid-tile-1a';

      const icBox = document.createElement('span');
      icBox.className = `home-tile-icon-1a shortcut-icon-${spec.accent || 'gold'}`;
      icBox.setAttribute('aria-hidden', 'true');
      icBox.appendChild(createAppIconSvg(spec.icon, 20, { strokeWidth: 1.85 }));

      const txtCol = document.createElement('span');
      txtCol.className = 'home-tile-txt-1a';
      const tt = document.createElement('span');
      tt.className = 'home-tile-title-1a';
      tt.textContent = spec.shortTitle || spec.title;
      const ts = document.createElement('span');
      ts.className = 'home-tile-sub-1a';
      if (spec.id === 'novenas' && state.novenas.length > 0) {
        ts.textContent = L(`${state.novenas.length} en cours`, `${state.novenas.length} active`, `${state.novenas.length} activas`);
      } else if (spec.id === 'intentions' && state.intentions.length > 0) {
        ts.textContent = L(`${state.intentions.length} enregistrée${state.intentions.length > 1 ? 's' : ''}`, `${state.intentions.length} saved`, `${state.intentions.length} guardadas`);
      } else if (spec.id === 'carnet' && state.prayers.length > 0) {
        ts.textContent = L(`${state.prayers.length} prière${state.prayers.length > 1 ? 's' : ''}`, `${state.prayers.length} prayer${state.prayers.length > 1 ? 's' : ''}`, `${state.prayers.length} ${state.prayers.length > 1 ? 'oraciones' : 'oración'}`);
      } else {
        ts.textContent = spec.subtitle;
      }
      txtCol.append(tt, ts);
      tile.append(icBox, txtCol);
      tile.addEventListener('click', () => openToolById(spec.id));
      grid.appendChild(tile);
    }
  }

  // Synchroniser la bulle active de la barre du bas
  const activeKey = getCurrentActiveNavKey();
  const isNavBarVisible = shouldShowBottomTabBar(currentViewName, state.activeTab);
  syncBottomTabBar(activeKey, isNavBarVisible);
}

async function openToolById(toolId) {
  if (!toolId) return;
  if (toolId === 'missal') { await openMissalPage(''); return; }
  if (toolId === 'missal-complete') { await openMissalPage('', { initialTab: 'library' }); return; }
  if (toolId === 'breviary') { await openBreviaryView({ initialHour: getCurrentCanonicalHourInfo().key }); return; }
  if (toolId === 'ardor') { await openLaPriereView({ initialGuideId: 'guide-ardor' }); return; }
  if (toolId === 'laPriere') { await openLaPriereView(); return; }
  if (toolId === 'chants') { await openChantsView(); return; }
  if (toolId === 'rosary') { await openRosaryView(state.rosaryFilter || 'all'); return; }
  if (toolId === 'intentions') { openIntentionsView(); return; }
  if (toolId === 'novenas') { await switchMainTab('novenas'); return; }
  if (toolId === 'carnet') { await switchMainTab('carnet'); return; }
  if (toolId === 'recueil') { await openClassicLibraryModal(); return; }
  if (toolId === 'bible') { await openBibleView(); return; }
  if (toolId === 'catechism') { await openCatechismView(); return; }
  if (toolId === 'summa') { await openSummaView(); return; }
  if (toolId === 'imitation') { await openImitationView(); return; }
  if (toolId === 'library') { openLibraryHubView(); return; }
  if (toolId === 'timer') { openPrayerTimer(); return; }
  if (toolId === 'bookmarks') { openBookmarksSheet(); return; }
  await openSectionById(toolId);
}

function openAllToolsDrawer() {
  const body = $('all-tools-sheet-body');
  if (!body) return;
  renderAllToolsSheet(body, {
    onOpenTool: (toolId) => {
      closeAllSheets({ keepModalHistory: true });
      openToolById(toolId).catch(() => {});
    },
    onOpenPersonalize: () => {
      closeAllSheets({ keepModalHistory: true });
      openSettingsSubPage('personalize');
    }
  });
  openSheet('sheet-all-tools');
}

function renderPersonalizePanelInSettings() {
  const host = $('personalize-space-host');
  if (!host) return;
  renderPersonalizeSpacePanel(host, {
    onChanged: () => {
      notifyModulesChanged();
      refreshIosSettingsSummaryValues();
    },
    showToast
  });
}

function getCurrentActiveNavKey() {
  if (currentViewName === 'list') {
    return state.activeTab === 'carnet' || state.activeTab === 'novenas' ? state.activeTab : 'home';
  }
  const viewToSection = {
    rosary: 'rosary',
    missal: 'missal',
    breviary: 'breviary',
    intentions: 'intentions',
    library: 'library',
    chants: 'chants'
  };
  return viewToSection[currentViewName] || 'home';
}

function shouldShowBottomTabBar(viewName, activeTab) {
  if (viewName === 'list') return true;
  const navSet = new Set(getNavBarItems());
  const viewToSection = {
    rosary: 'rosary',
    missal: 'missal',
    breviary: 'breviary',
    intentions: 'intentions',
    library: 'library',
    chants: 'chants'
  };
  const sec = viewToSection[viewName];
  return Boolean(sec && navSet.has(sec));
}

async function openSectionById(sectionId, { skipHistory = false } = {}) {
  if (sectionId === 'home' || sectionId === 'carnet' || sectionId === 'novenas') {
    state.activeTab = sectionId;
    showView('list', { skipHistory });
    renderList();
    return;
  }
  if (sectionId === 'rosary') {
    state.activeTab = 'rosary';
    await openRosaryView(state.rosaryFilter || 'all', { skipHistory });
    return;
  }
  if (sectionId === 'missal') {
    await openMissalPage('', { skipHistory });
    return;
  }
  if (sectionId === 'breviary') {
    await openBreviaryView({ skipHistory });
    return;
  }
  if (sectionId === 'intentions') {
    openIntentionsView({ skipHistory });
    return;
  }
  if (sectionId === 'library') {
    openLibraryHubView({ skipHistory });
    return;
  }
  if (sectionId === 'chants') {
    await openChantsView({ skipHistory });
  }
}

function renderNavCustomizerPanel() {
  const listEl = $('nav-customizer-list');
  if (!listEl) return;
  const enabled = getEnabledModules();
  const navItems = getNavBarItems(enabled);
  const navSet = new Set(navItems);
  const available = APP_SECTIONS_REGISTRY.filter((s) => isSectionAvailable(s.id, enabled));
  listEl.replaceChildren();

  for (const sec of available) {
    const inBar = navSet.has(sec.id);
    const row = document.createElement('div');
    row.className = 'nav-customizer-row';

    const left = document.createElement('div');
    left.className = 'nav-customizer-left';
    const ic = document.createElement('span');
    ic.className = `shortcut-icon-pill shortcut-icon-${sec.accent || 'gold'} nav-cust-icon`;
    ic.setAttribute('aria-hidden', 'true');
    ic.appendChild(buildSectionSvgIcon(sec.id, 15));
    const txt = document.createElement('div');
    txt.className = 'module-toggle-info';
    const t = document.createElement('span');
    t.className = 'module-toggle-title';
    t.textContent = sec.title;
    const sub = document.createElement('span');
    sub.className = 'module-toggle-sub';
    sub.textContent = inBar
      ? L('Affichée dans la barre du bas', 'Shown in the bottom bar', 'Mostrada en la barra inferior')
      : L('Affichée sur la page d’accueil', 'Shown on the home screen', 'Mostrada en la pantalla de inicio');
    txt.append(t, sub);
    left.append(ic, txt);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = inBar ? 'pill-btn active nav-cust-btn' : 'pill-btn nav-cust-btn';
    toggleBtn.dataset.navCustomizeSection = sec.id;
    toggleBtn.textContent = inBar ? L('Barre du bas', 'Bottom bar', 'Barra inferior') : L('Accueil', 'Home', 'Inicio');
    toggleBtn.title = inBar
      ? L('Déplacer vers la page d’accueil', 'Move to home screen', 'Mover a la pantalla de inicio')
      : L('Ajouter à la barre du bas', 'Add to bottom bar', 'Añadir a la barra inferior');
    toggleBtn.addEventListener('click', () => {
      const cur = getNavBarItems();
      if (cur.includes(sec.id)) {
        if (cur.length <= 1) {
          showToast(L('Gardez au moins une section dans la barre du bas.', 'Keep at least one section in the bottom bar.', 'Mantén al menos una sección en la barra inferior.'));
          return;
        }
        saveNavBarItems(cur.filter((k) => k !== sec.id));
        showToast(L(`« ${sec.title} » déplacée sur l’accueil ✓`, `“${sec.title}” moved to Home ✓`, `«${sec.title}» movida a Inicio ✓`));
      } else {
        if (cur.length >= MAX_CUSTOM_NAV_ITEMS) {
          showToast(L(
            'La barre du bas accepte 4 sections au total (Accueil + 3 sections). Retirez-en une d’abord.',
            'The bottom bar holds 4 sections total (Home + 3 sections). Remove one first.',
            'La barra inferior admite 4 secciones en total (Inicio + 3 secciones). Retira una primero.'
          ));
          return;
        }
        saveNavBarItems([...cur, sec.id]);
        showToast(L(`« ${sec.title} » ajoutée à la barre du bas ✓`, `“${sec.title}” added to bottom bar ✓`, `«${sec.title}» añadida a la barra inferior ✓`));
      }
      safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
      renderNavigationAndHomeGrid();
      renderNavCustomizerPanel();
      scheduleServerSync();
    });

    row.append(left, toggleBtn);
    listEl.appendChild(row);
  }
}

function notifyModulesChanged() {
  try {
    localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now()));
  } catch {
    // Ignoré
  }
  syncModulesHomeUi();
  renderTodayCard();
  if (!$('view-library')?.classList.contains('hidden')) {
    renderLibraryHubView();
  }
  if (!$('sheet-info')?.classList.contains('hidden')) {
    renderModulesSettingsPanel();
    renderNavCustomizerPanel();
  }
  scheduleServerSync();
}

function syncModulesHomeUi() {
  renderNavigationAndHomeGrid();
}

async function renderModulesSettingsPanel() {
  const enabled = getEnabledModules();
  const activeProfile = detectActiveProfileId(enabled);

  const profRow = $('modules-profiles-row');
  if (profRow) {
    profRow.replaceChildren();
    for (const prof of MODULE_PROFILES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pill-btn${activeProfile === prof.id ? ' active' : ''}`;
      btn.dataset.moduleProfile = prof.id;
      btn.title = prof.description;
      btn.textContent = prof.label;
      btn.addEventListener('click', () => {
        applyModuleProfile(prof.id);
        notifyModulesChanged();
        showToast(L(`Profil « ${prof.label} » appliqué ✓`, `“${prof.label}” profile applied ✓`, `Perfil «${prof.label}» aplicado ✓`));
      });
      profRow.appendChild(btn);
    }
  }

  const listEl = $('modules-toggles-list');
  if (listEl) {
    listEl.replaceChildren();
    for (const mod of MODULE_REGISTRY) {
      const row = document.createElement('div');
      row.className = 'module-toggle-row';

      const info = document.createElement('div');
      info.className = 'module-toggle-info';
      const title = document.createElement('span');
      title.className = 'module-toggle-title';
      title.textContent = mod.title;
      const sub = document.createElement('span');
      sub.className = 'module-toggle-sub';
      sub.textContent = `${mod.subtitle} · ${mod.sizeLabel}`;
      info.append(title, sub);

      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'module-switch-btn';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(Boolean(enabled[mod.id])));
      sw.setAttribute('aria-label', L(`Activer ou masquer ${mod.title}`, `Show or hide ${mod.title}`, `Mostrar u ocultar ${mod.title}`));
      sw.dataset.moduleToggle = mod.id;
      sw.addEventListener('click', () => {
        const nextVal = !isModuleEnabled(mod.id);
        setModuleEnabled(mod.id, nextVal);
        notifyModulesChanged();
        showToast(nextVal
          ? L(`« ${mod.shortTitle} » activé ✓`, `“${mod.shortTitle}” enabled ✓`, `«${mod.shortTitle}» activado ✓`)
          : L(`« ${mod.shortTitle} » masqué`, `“${mod.shortTitle}” hidden`, `«${mod.shortTitle}» oculto`));
      });

      row.append(info, sw);
      listEl.appendChild(row);
    }
  }

  const meter = $('info-storage-meter');
  if (meter) {
    const { usageBytes, quotaBytes } = await estimateStorageUsage();
    if (usageBytes > 0) {
      const usedStr = i18nFormatBytes(usageBytes);
      const quotaStr = quotaBytes > 0 ? i18nFormatBytes(quotaBytes) : '';
      meter.textContent = quotaStr
        ? L(
            `Stockage hors connexion utilisé : ${usedStr} (espace disponible : ~${quotaStr}).`,
            `Offline storage used: ${usedStr} (available space: ~${quotaStr}).`,
            `Almacenamiento sin conexión usado: ${usedStr} (espacio disponible: ~${quotaStr}).`
          )
        : L(
            `Stockage hors connexion utilisé : ${usedStr}.`,
            `Offline storage used: ${usedStr}.`,
            `Almacenamiento sin conexión usado: ${usedStr}.`
          );
    } else {
      meter.textContent = L(
        'Les modules ne téléchargent leurs textes qu’à la demande (0 octet pour les modules masqués).',
        'Modules only download their texts on demand (0 bytes for hidden modules).',
        'Los módulos solo descargan sus textos bajo demanda (0 bytes para los módulos ocultos).'
      );
    }
  }

  const offList = $('info-offline-modules-list');
  if (offList) {
    offList.replaceChildren();
    const activeClearable = MODULE_REGISTRY.filter((m) => enabled[m.id] && m.id !== 'laPriere');
    for (const mod of activeClearable) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-outline-ios';
      btn.textContent = L(`Vider le cache local : ${mod.shortTitle}`, `Clear local cache: ${mod.shortTitle}`, `Vaciar caché local: ${mod.shortTitle}`);
      btn.addEventListener('click', async () => {
        const n = await clearModuleCachePrefix(mod.dataPrefix);
        showToast(n > 0
          ? L(`${n} fichiers supprimés du cache (${mod.shortTitle})`, `${n} files cleared from cache (${mod.shortTitle})`, `${n} archivos eliminados de la caché (${mod.shortTitle})`)
          : L(`Aucun fichier en cache pour ${mod.shortTitle}`, `No cached files for ${mod.shortTitle}`, `Sin archivos en caché para ${mod.shortTitle}`));
        renderModulesSettingsPanel();
      });
      offList.appendChild(btn);
    }
  }
}

const BOOKMARKABLE_VIEWS = new Set([
  'bible', 'imitation', 'summa', 'catechism', 'la-priere', 'missal', 'breviary', 'prayer'
]);

function getCurrentReadingBookmarkContext() {
  const view = currentViewName;
  if (!BOOKMARKABLE_VIEWS.has(view)) {
    return { canPlaceHere: false, viewName: view, title: '', target: {} };
  }
  const sub = getCurrentModuleHistoryState() || {};
  const viewEl = $(`view-${view}`);
  const coverTitle = viewEl?.querySelector('.prayer-cover-title')?.textContent?.trim() || '';

  if (view === 'bible') {
    if (sub.screen !== 'reader' || !sub.bookId) return { canPlaceHere: false, viewName: view, title: '', target: {} };
    return { canPlaceHere: true, viewName: view, title: coverTitle || `Bible · Ch. ${sub.chapter || 1}`, target: { bookId: sub.bookId, chapter: sub.chapter || 1 } };
  }
  if (view === 'imitation') {
    if (sub.screen !== 'reader') return { canPlaceHere: false, viewName: view, title: '', target: {} };
    return { canPlaceHere: true, viewName: view, title: coverTitle || `Imitation ${sub.bookNum || 1}, ${sub.chapterNum || 1}`, target: { bookNum: sub.bookNum || 1, chapterNum: sub.chapterNum || 1 } };
  }
  if (view === 'summa') {
    if (sub.screen !== 'reader' || !sub.questionId) return { canPlaceHere: false, viewName: view, title: '', target: {} };
    return { canPlaceHere: true, viewName: view, title: coverTitle || `Somme · ${sub.questionId}`, target: { questionId: sub.questionId } };
  }
  if (view === 'catechism') {
    if (sub.screen !== 'reader' || !sub.sectionId) return { canPlaceHere: false, viewName: view, title: '', target: {} };
    return { canPlaceHere: true, viewName: view, title: coverTitle || 'Catéchisme (CEC)', target: { sectionId: sub.sectionId } };
  }
  if (view === 'missal') {
    if (sub.tab === 'library') {
      if (sub.libraryScreen !== 'reader' || !sub.libraryItemId) {
        return { canPlaceHere: false, viewName: view, title: '', target: {} };
      }
      return {
        canPlaceHere: true,
        viewName: view,
        title: coverTitle || L('Tout le Missel', 'Full Missal', 'Misal completo'),
        target: { tab: 'library', libraryCatId: sub.libraryCatId || '', libraryItemId: sub.libraryItemId }
      };
    }
    return { canPlaceHere: true, viewName: view, title: coverTitle || 'Lectures du jour', target: { tab: 'daily', dateIso: sub.dateIso || todayIso() } };
  }
  if (view === 'breviary') {
    return { canPlaceHere: true, viewName: view, title: coverTitle || 'Bréviaire', target: { dateIso: sub.dateIso || todayIso(), hour: sub.hour || '' } };
  }
  if (view === 'prayer') {
    if (!state.currentPrayerId || state.editingPrayer) return { canPlaceHere: false, viewName: view, title: '', target: {} };
    return { canPlaceHere: true, viewName: view, title: $('prayer-cover-title')?.textContent?.trim() || 'Prière', target: { prayerId: state.currentPrayerId } };
  }
  if (view === 'la-priere') {
    const lp = laPriereModuleRef?.getLaPriereBookmarkTarget?.() || {};
    const hasContent = Boolean(viewEl?.querySelector('.lp-step-card, .prayer-body p, .missal-para')) && (lp.screen === 'text' || lp.screen === 'guide');
    return { canPlaceHere: hasContent, viewName: view, title: coverTitle || 'La prière', target: lp };
  }
  return { canPlaceHere: false, viewName: view, title: '', target: {} };
}

let bmDecorateTimer = null;
function scheduleDecorateCurrentBookmarks() {
  if (bmDecorateTimer) clearTimeout(bmDecorateTimer);
  bmDecorateTimer = setTimeout(() => {
    bmDecorateTimer = null;
    if (!BOOKMARKABLE_VIEWS.has(currentViewName)) return;
    const ctx = getCurrentReadingBookmarkContext();
    if (ctx.canPlaceHere) {
      decorateActiveViewBookmarks(currentViewName, ctx);
    }
  }, 80);
}

function initBookmarkRibbonObservers() {
  if (typeof MutationObserver !== 'function') return;
  const contentIds = [
    'bible-content', 'imitation-content', 'summa-content', 'catechism-content',
    'missal-content', 'missal-library-content', 'breviary-content', 'lp-content', 'prayer-rendered-body'
  ];
  const obs = new MutationObserver(() => scheduleDecorateCurrentBookmarks());
  for (const id of contentIds) {
    const node = $(id);
    if (node) obs.observe(node, { childList: true });
  }
  window.addEventListener('mpq:bookmarks-changed', () => {
    scheduleDecorateCurrentBookmarks();
    if (currentViewName === 'library') renderLibraryHubView();
  });
}

async function jumpToBookmark(bm) {
  if (!bm || !bm.view) return;
  closeAllSheets();
  const t = bm.target || {};
  if (bm.view === 'bible' && t.bookId) {
    await openBibleView({ initialBookId: t.bookId, initialChapter: t.chapter || 1, initialVerse: t.verse || 0 });
  } else if (bm.view === 'imitation' && t.bookNum) {
    await openImitationView({ initialBook: t.bookNum, initialChapter: t.chapterNum || 1 });
  } else if (bm.view === 'summa' && t.questionId) {
    await openSummaView({ initialQuestionId: t.questionId, initialArticleIndex: Number.isInteger(t.articleIdx) ? t.articleIdx : -1 });
  } else if (bm.view === 'catechism' && (t.paraNum || t.sectionId)) {
    if (t.paraNum) await openCatechismView({ initialPara: t.paraNum });
    else await openCatechismView({ historySubState: { screen: 'reader', sectionId: t.sectionId } });
  } else if (bm.view === 'missal') {
    if (t.tab === 'library' && t.libraryItemId) {
      await openMissalPage('', { initialTab: 'library', initialLibraryItemId: t.libraryItemId, initialLibraryCatId: t.libraryCatId || '' });
    } else {
      await openMissalPage(t.dateIso || '');
    }
  } else if (bm.view === 'breviary') {
    await openBreviaryView({ initialDateIso: t.dateIso || '', initialHour: t.hour || '' });
  } else if (bm.view === 'prayer' && t.prayerId) {
    await openPrayer(t.prayerId, 'list', false);
  } else if (bm.view === 'la-priere') {
    if (t.guideId) await openLaPriereView({ initialGuideId: t.guideId });
    else if (t.textId) await openLaPriereView({ initialTextId: t.textId });
    else await openLaPriereView();
  }
  setTimeout(() => {
    const ctx = getCurrentReadingBookmarkContext();
    decorateActiveViewBookmarks(bm.view, ctx);
    scrollToBookmarkInView(bm.view, bm);
  }, 120);
}

function openBookmarksSheet() {
  cancelPassagePickMode();
  const body = $('bookmarks-sheet-body');
  if (!body) return;
  const ctx = getCurrentReadingBookmarkContext();
  renderBookmarksSheet({
    container: body,
    activeView: currentViewName,
    context: ctx,
    canPlaceHere: ctx.canPlaceHere,
    onOpenBookmark: (bm) => jumpToBookmark(bm),
    onStartPickMode: (viewName, context) => {
      closeAllSheets();
      startPassagePickMode({
        viewName,
        context,
        onPicked: (saved) => {
          showToast(L(
            `Marque-page posé${saved.positionLabel ? ` (${saved.positionLabel})` : ''} ✓`,
            `Bookmark added${saved.positionLabel ? ` (${saved.positionLabel})` : ''} ✓`,
            `Marcador añadido${saved.positionLabel ? ` (${saved.positionLabel})` : ''} ✓`
          ));
        }
      });
    },
    onChanged: () => {
      if (currentViewName === 'library') renderLibraryHubView();
    },
    showToast
  });
  openSheet('sheet-bookmarks');
}

function renderMesPrieresBento() {
  const area = $('mp-bento-area');
  if (!area) return;
  const frag = document.createDocumentFragment();

  // 2 grandes cartes vedettes (2C Bento) : Neuvaine en cours + Prière ARDOR
  const bento = document.createElement('div');
  bento.className = 'mp-bento-grid';

  const activeNov = state.novenas.find((n) => !getNovenaScheduleState(n).allDone) || state.novenas[0] || null;
  const novCard = document.createElement('button');
  novCard.type = 'button';
  novCard.className = 'mp-bento-hero mp-bento-navy';
  const novK = document.createElement('span');
  novK.className = 'mp-bento-kicker';
  const novTitle = document.createElement('strong');
  novTitle.className = 'mp-bento-title';
  const novFoot = document.createElement('span');
  novFoot.className = 'mp-bento-foot';
  if (activeNov) {
    const sched = getNovenaScheduleState(activeNov);
    novK.textContent = L(`JOUR ${sched.curDay}/${activeNov.totalDays || 9}`, `DAY ${sched.curDay}/${activeNov.totalDays || 9}`, `DÍA ${sched.curDay}/${activeNov.totalDays || 9}`);
    novTitle.textContent = activeNov.title || L('Neuvaine', 'Novena', 'Novena');
    novFoot.textContent = L('Continuer ›', 'Continue ›', 'Continuar ›');
    novCard.addEventListener('click', () => openNovena(activeNov.id));
  } else {
    novK.textContent = L('NEUVAINES', 'NOVENAS', 'NOVENAS');
    novTitle.textContent = L('Commencer une neuvaine', 'Start a novena', 'Empezar una novena');
    novFoot.textContent = L('+ Créer ›', '+ Create ›', '+ Crear ›');
    novCard.addEventListener('click', () => openNovenaSheet());
  }
  novCard.append(novK, novTitle, novFoot);

  const laPriereOn = isModuleEnabled('laPriere');
  if (laPriereOn) {
    const ardorCard = document.createElement('button');
    ardorCard.type = 'button';
    ardorCard.className = 'mp-bento-hero mp-bento-burgundy';
    const arK = document.createElement('span');
    arK.className = 'mp-bento-kicker';
    arK.textContent = L('MÉTHODE', 'METHOD', 'M\u00c9TODO');
    const arTitle = document.createElement('strong');
    arTitle.className = 'mp-bento-title';
    arTitle.textContent = L('Prière ARDOR', 'ARDOR Prayer', 'Oración ARDOR');
    const arFoot = document.createElement('span');
    arFoot.className = 'mp-bento-foot';
    arFoot.textContent = L('8 étapes guidées ›', '8 guided steps ›', '8 pasos guiados ›');
    ardorCard.append(arK, arTitle, arFoot);
    ardorCard.addEventListener('click', () => openLaPriereView({ initialGuideId: 'guide-ardor' }));
    bento.append(novCard, ardorCard);
  } else {
    bento.append(novCard);
  }
  frag.appendChild(bento);

  // Liste groupée iOS 27 (Tout le reste)
  const lbl = document.createElement('p');
  lbl.className = 'mp-section-label';
  lbl.textContent = L('Tout le reste', 'Everything else', 'Todo lo demás');
  frag.appendChild(lbl);

  const group = document.createElement('div');
  group.className = 'mp-list-card';
  const items = [
    {
      icon: 'intentions',
      accent: 'gold',
      title: L(`Intentions (${state.intentions.length})`, `Intentions (${state.intentions.length})`, `Intenciones (${state.intentions.length})`),
      sub: L('Famille, amis, malades et actions de grâce', 'Family, friends, the sick & thanksgiving', 'Familia, amigos, enfermos y acción de gracias'),
      onClick: () => openIntentionsView()
    },
    {
      icon: 'carnet',
      accent: 'navy',
      title: L('Recueil des 239 prières', 'Treasury of 239 prayers', 'Tesoro de 239 oraciones'),
      sub: L('200 prières de saints + 39 classiques', '200 saints prayers + 39 classics', '200 oraciones de santos + 39 clásicas'),
      onClick: () => openClassicLibraryModal()
    },
    {
      icon: 'novenas',
      accent: 'green',
      title: L(`Mon Carnet personnel (${state.prayers.length})`, `My Personal Journal (${state.prayers.length})`, `Mi Cuaderno personal (${state.prayers.length})`),
      sub: L('Notes, PDF, photos, export & partage', 'Notes, PDF, photos, export & share', 'Notas, PDF, fotos, exportar y compartir'),
      onClick: () => {
        mpHubTab = 'carnet';
        renderList();
      }
    },
    ...(laPriereOn ? [{
      icon: 'ardor',
      accent: 'red',
      title: L('Guides de méditation', 'Meditation Guides', 'Guías de meditación'),
      sub: L('11 méthodes complètes (10 min à 1 h)', '11 complete methods (10 min to 1 hr)', '11 métodos completos (10 min a 1 h)'),
      onClick: () => openLaPriereView({ initialGuideId: 'guide-10-min' })
    }] : [])
  ];
  for (const it of items) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'mp-list-row';
    const ic = document.createElement('span');
    ic.className = `mp-list-ic shortcut-icon-${it.accent}`;
    ic.setAttribute('aria-hidden', 'true');
    ic.appendChild(createAppIconSvg(it.icon, 18, { strokeWidth: 1.85 }));
    const txt = document.createElement('span');
    txt.className = 'mp-list-txt';
    const t1 = document.createElement('strong');
    t1.textContent = it.title;
    const t2 = document.createElement('span');
    t2.textContent = it.sub;
    txt.append(t1, t2);
    const chev = document.createElement('span');
    chev.className = 'mp-list-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '›';
    row.append(ic, txt, chev);
    row.addEventListener('click', it.onClick);
    group.appendChild(row);
  }
  frag.appendChild(group);
  area.replaceChildren(frag);
}

function renderLibraryHubView() {
  const container = $('library-hub-content');
  if (!container) return;
  const activeLib = getActiveLibraryModules();
  const frag = document.createDocumentFragment();

  // En-tête épuré façon Apple Music (3B)
  const head = document.createElement('div');
  head.className = 'lib-3b-header';
  const h1 = document.createElement('h1');
  h1.className = 'lib-3b-title';
  h1.textContent = t('nav.library');
  head.appendChild(h1);
  frag.appendChild(head);

  // 2 grandes couvertures éditoriales (respecte strictement les modules activés : jamais Chants si désactivé !)
  const covers = document.createElement('div');
  covers.className = 'lib-3b-covers';

  const missalCov = document.createElement('button');
  missalCov.type = 'button';
  missalCov.className = 'lib-3b-cover lib-3b-cover-navy';
  const mIc = document.createElement('span');
  mIc.className = 'lib-3b-cover-ic';
  mIc.setAttribute('aria-hidden', 'true');
  mIc.appendChild(createAppIconSvg('missal', 26, { strokeWidth: 1.7 }));
  const mTitle = document.createElement('strong');
  mTitle.textContent = t('missal.tabComplete');
  const mSub = document.createElement('span');
  mSub.textContent = L('71 textes · 1962', '71 texts · 1962', '71 textos · 1962');
  missalCov.append(mIc, mTitle, mSub);
  missalCov.addEventListener('click', () => openMissalPage('', { initialTab: 'library' }));
  covers.appendChild(missalCov);

  if (isModuleEnabled('chants')) {
    const chantsCov = document.createElement('button');
    chantsCov.type = 'button';
    chantsCov.className = 'lib-3b-cover lib-3b-cover-gold';
    const cIc = document.createElement('span');
    cIc.className = 'lib-3b-cover-ic';
    cIc.setAttribute('aria-hidden', 'true');
    cIc.appendChild(createAppIconSvg('chants', 28, { strokeWidth: 1.65 }));
    const cTitle = document.createElement('strong');
    cTitle.textContent = L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados');
    const cSub = document.createElement('span');
    cSub.textContent = L('5 653 œuvres', '5,653 works', '5 653 obras');
    chantsCov.append(cIc, cTitle, cSub);
    chantsCov.addEventListener('click', () => openChantsView());
    covers.appendChild(chantsCov);
  } else if (isModuleEnabled('bible')) {
    const bibleCov = document.createElement('button');
    bibleCov.type = 'button';
    bibleCov.className = 'lib-3b-cover lib-3b-cover-gold';
    const bIc = document.createElement('span');
    bIc.className = 'lib-3b-cover-ic';
    bIc.setAttribute('aria-hidden', 'true');
    bIc.appendChild(createAppIconSvg('bible', 26, { strokeWidth: 1.7 }));
    const bTitle = document.createElement('strong');
    bTitle.textContent = t('library.bibleTitle');
    const bSub = document.createElement('span');
    bSub.textContent = L('73 livres · AT & NT', '73 books · OT & NT', '73 libros · AT y NT');
    bibleCov.append(bIc, bTitle, bSub);
    bibleCov.addEventListener('click', () => openBibleView());
    covers.appendChild(bibleCov);
  } else {
    covers.classList.add('is-single-cover');
  }

  frag.appendChild(covers);

  // Lecture de reprise en mémoire
  let lastReading = null;
  try {
    lastReading = JSON.parse(localStorage.getItem('mpq_last_reading_v1') || 'null');
  } catch {
    lastReading = null;
  }

  // Liste fine façon Apple Music (3B) avec les logos exacts choisis par l'utilisateur
  const listCard = document.createElement('div');
  listCard.className = 'lib-3b-list';
  const orderedIds = ['bible', 'catechism', 'summa', 'imitation', 'laPriere'];
  const sortedMods = activeLib
    .slice()
    .sort((a, b) => {
      const ia = orderedIds.indexOf(a.id);
      const ib = orderedIds.indexOf(b.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  if (sortedMods.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ios-card lp-loading-card';
    const p = document.createElement('p');
    p.className = 'empty-sub';
    p.textContent = L('Aucun module de bibliothèque n’est actuellement activé.', 'No library module is currently enabled.', 'Ningún módulo de biblioteca está activado.');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-primary-ios';
    btn.textContent = L('Activer des modules', 'Enable modules', 'Activar módulos');
    btn.addEventListener('click', openModulesSettings);
    empty.append(p, btn);
    frag.appendChild(empty);
  } else {
    const accentByMod = {
      bible: 'green',
      catechism: 'red',
      summa: 'navy',
      imitation: 'gold',
      laPriere: 'red'
    };
    for (const mod of sortedMods) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'lib-3b-row';
      row.dataset.openLibraryModule = mod.id;

      const ic = document.createElement('span');
      ic.className = `lib-3b-ic shortcut-icon-${accentByMod[mod.id] || 'navy'}`;
      ic.setAttribute('aria-hidden', 'true');
      ic.appendChild(createAppIconSvg(mod.id, 19, { strokeWidth: 1.8 }));

      const txt = document.createElement('span');
      txt.className = 'lib-3b-txt';
      const st = document.createElement('strong');
      st.textContent = mod.title;
      const sp = document.createElement('span');
      const isLast = lastReading && lastReading.type === mod.id && lastReading.title;
      sp.textContent = isLast
        ? `${L('Reprendre', 'Resume', 'Retomar')} ${lastReading.title}`
        : mod.subtitle;
      txt.append(st, sp);

      const chev = document.createElement('span');
      chev.className = 'mp-list-chev';
      chev.setAttribute('aria-hidden', 'true');
      chev.textContent = '›';
      row.append(ic, txt, chev);
      row.addEventListener('click', () => {
        if (mod.id === 'bible') openBibleView();
        else if (mod.id === 'laPriere') openLaPriereView();
        else if (mod.id === 'imitation') openImitationView();
        else if (mod.id === 'summa') openSummaView();
        else if (mod.id === 'catechism') openCatechismView();
      });
      listCard.appendChild(row);
    }
    frag.appendChild(listCard);
  }

  // Carte « Reprendre ma lecture » compacte si une lecture récente existe
  if (lastReading && lastReading.id && lastReading.title) {
    const resumeCard = document.createElement('button');
    resumeCard.id = 'btn-resume-last-reading';
    resumeCard.type = 'button';
    resumeCard.className = 'library-resume-card lib-3b-resume';
    const metaCol = document.createElement('div');
    metaCol.className = 'library-resume-meta';
    const kicker = document.createElement('span');
    kicker.className = 'library-resume-kicker';
    kicker.textContent = L('Reprendre ma lecture', 'Resume Reading', 'Retomar lectura');
    const rTitle = document.createElement('strong');
    rTitle.className = 'library-resume-title';
    rTitle.textContent = lastReading.title;
    metaCol.append(kicker, rTitle);
    const chev = document.createElement('span');
    chev.className = 'chevron';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '›';
    resumeCard.append(metaCol, chev);
    resumeCard.addEventListener('click', () => {
      if (lastReading.type === 'bible') openBibleView({ initialBookId: lastReading.id, initialChapter: lastReading.chapter || 1 });
      else if (lastReading.type === 'imitation') openImitationView({ initialBook: lastReading.book || 1, initialChapter: lastReading.chapter || 1 });
      else if (lastReading.type === 'summa') openSummaView({ initialQuestionId: lastReading.id });
      else if (lastReading.type === 'catechism') openCatechismView({ initialPara: lastReading.id });
      else if (lastReading.type === 'guide') openLaPriereView({ initialGuideId: lastReading.id });
      else openLaPriereView({ initialTextId: lastReading.id });
    });
    frag.appendChild(resumeCard);
  }

  // Marque-pages (conservés intacts)
  try {
    const bms = getBookmarks();
    if (bms.length > 0) {
      const bmCard = document.createElement('section');
      bmCard.id = 'library-bookmarks-card';
      bmCard.className = 'library-bookmarks-card';
      bmCard.setAttribute('aria-label', L('Mes marque-pages', 'My Bookmarks', 'Mis marcadores'));
      const bmHead = document.createElement('div');
      bmHead.className = 'library-bookmarks-head';
      const bmTitle = document.createElement('span');
      bmTitle.className = 'library-bookmarks-title';
      bmTitle.textContent = L(`Mes marque-pages (${bms.length})`, `My Bookmarks (${bms.length})`, `Mis marcadores (${bms.length})`);
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'pill-btn';
      allBtn.textContent = L('Tout voir', 'See all', 'Ver todo');
      allBtn.addEventListener('click', () => openBookmarksSheet());
      bmHead.append(bmTitle, allBtn);
      bmCard.appendChild(bmHead);
      const bmList = document.createElement('div');
      bmList.className = 'library-bookmarks-list';
      for (const bm of bms.slice(0, 3)) {
        const qBtn = document.createElement('button');
        qBtn.type = 'button';
        qBtn.className = 'library-bookmark-quick-btn';
        qBtn.dataset.libraryBookmarkId = bm.id;
        const meta = document.createElement('div');
        meta.className = 'library-bookmark-quick-meta';
        const st = document.createElement('strong');
        st.textContent = `${bm.title}${bm.positionLabel ? ` · ${bm.positionLabel}` : ''}`;
        const sp = document.createElement('span');
        sp.textContent = bm.note || bm.excerpt || bm.moduleLabel || L('Lecture', 'Reading', 'Lectura');
        meta.append(st, sp);
        const chev = document.createElement('span');
        chev.className = 'chevron';
        chev.setAttribute('aria-hidden', 'true');
        chev.textContent = '›';
        qBtn.append(meta, chev);
        qBtn.addEventListener('click', () => jumpToBookmark(bm));
        bmList.appendChild(qBtn);
      }
      bmCard.appendChild(bmList);
      frag.appendChild(bmCard);
    }
  } catch { /* ignoré */ }

  container.replaceChildren(frag);
}

function openLibraryHubView({ skipHistory = false, restoreScrollY = null } = {}) {
  const activeLib = getActiveLibraryModules();
  if (activeLib.length === 1 && !skipHistory) {
    const only = activeLib[0].id;
    if (only === 'bible') { openBibleView(); return; }
    if (only === 'laPriere') { openLaPriereView(); return; }
    if (only === 'imitation') { openImitationView(); return; }
    if (only === 'summa') { openSummaView(); return; }
    if (only === 'catechism') { openCatechismView(); return; }
  }
  showView('library', { skipHistory, restoreScrollY });
  renderLibraryHubView();
  if (restoreScrollY !== null) restoreScrollPosition(restoreScrollY);
}

async function openSettingsSubPage(pageId = 'root') {
  updateInstallPwaUi();
  syncRiteAndWakeLockSettingsUi();
  renderNavCustomizerPanel();
  await Promise.all([refreshPushUi(), refreshBackupWitness(), renderModulesSettingsPanel()]);
  navigateSettingsPage(pageId);
  openSheet('sheet-info');
}

async function openModulesSettings() {
  return openSettingsSubPage('modules');
}

async function openBibleView(opts = {}) {
  const hasReturn = typeof opts.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  const fromHub = getActiveLibraryModules().length > 1;
  const backLabel = $('bible-back-label');
  if (backLabel) backLabel.textContent = opts.returnLabel || (fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'));
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('bible', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!bibleModulePromise) bibleModulePromise = import('./modules/bible.js');
    const mod = await bibleModulePromise;
    bibleModuleRef = mod;
    await mod.openBible({
      ...opts,
      onBeforeNav: stampCurrentScrollInHistory,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          if (getActiveLibraryModules().length > 1) {
            openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
          } else {
            const y = getSavedScrollForRoute('list', state.activeTab || 'home');
            showView('list', { skipHistory: true, restoreScrollY: y });
            renderList();
            restoreScrollPosition(y);
          }
          replaceAppHistory();
        });
      },
      onSaveToCarnet: async ({ title, content, folder = 'Écriture' }) => {
        const now = Date.now();
        await savePrayer({
          id: generateId('prayer'),
          type: 'text',
          title,
          folder,
          pinned: false,
          content,
          createdAt: now,
          updatedAt: now
        });
        await reloadData({ sync: true });
        showToast(L(`« ${title} » enregistré dans votre carnet ✓`, `“${title}” saved to your journal ✓`, `«${title}» guardado en tu cuaderno ✓`));
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Bible:', err);
    showToast(L('Impossible d’ouvrir la Sainte Bible.', 'Unable to open the Holy Bible.', 'No se pudo abrir la Santa Biblia.'));
  }
}

async function saveTextNoteToCarnet({ title, content, folder = '' }) {
  const now = Date.now();
  const created = {
    id: generateId('prayer'),
    type: 'text',
    title,
    folder: folder || '',
    pinned: false,
    content,
    createdAt: now,
    updatedAt: now
  };
  await savePrayer(created);
  await reloadData({ sync: true });
  showToast(L(`« ${title} » enregistré dans votre carnet ✓`, `“${title}” saved to your journal ✓`, `«${title}» guardado en tu cuaderno ✓`));
  return created;
}

async function openBreviaryView(opts = {}) {
  const hasReturn = typeof opts.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  setNavBackLabel('btn-breviary-back', opts.returnLabel || t('nav.home'));
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('breviary', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!breviaryModulePromise) breviaryModulePromise = import('./modules/breviary.js');
    const mod = await breviaryModulePromise;
    breviaryModuleRef = mod;
    await mod.openBreviary({
      ...opts,
      onSaveToCarnet: saveTextNoteToCarnet,
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          const y = getSavedScrollForRoute('list', state.activeTab || 'home');
          showView('list', { skipHistory: true, restoreScrollY: y });
          renderList();
          restoreScrollPosition(y);
          replaceAppHistory();
        });
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Bréviaire:', err);
    showToast(L('Impossible d’ouvrir le Bréviaire.', 'Unable to open the Breviary.', 'No se pudo abrir el Breviario.'));
  }
}

async function openSummaView(opts = {}) {
  const hasReturn = typeof opts.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  const fromHub = getActiveLibraryModules().length > 1;
  const backLabel = $('summa-back-label');
  if (backLabel) backLabel.textContent = opts.returnLabel || (fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'));
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('summa', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!summaModulePromise) summaModulePromise = import('./modules/summa.js');
    const mod = await summaModulePromise;
    summaModuleRef = mod;
    await mod.openSumma({
      ...opts,
      onBeforeNav: stampCurrentScrollInHistory,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      onSaveToCarnet: saveTextNoteToCarnet,
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          if (getActiveLibraryModules().length > 1) {
            openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
          } else {
            const y = getSavedScrollForRoute('list', state.activeTab || 'home');
            showView('list', { skipHistory: true, restoreScrollY: y });
            renderList();
            restoreScrollPosition(y);
          }
          replaceAppHistory();
        });
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Somme théologique:', err);
    showToast(L('Impossible d’ouvrir la Somme théologique.', 'Unable to open the Summa Theologiae.', 'No se pudo abrir la Suma Teológica.'));
  }
}

async function openCatechismView(opts = {}) {
  const hasReturn = typeof opts.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  const fromHub = getActiveLibraryModules().length > 1;
  const backLabel = $('catechism-back-label');
  if (backLabel) backLabel.textContent = opts.returnLabel || (fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'));
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('catechism', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!catechismModulePromise) catechismModulePromise = import('./modules/catechism.js');
    const mod = await catechismModulePromise;
    catechismModuleRef = mod;
    await mod.openCatechism({
      ...opts,
      onBeforeNav: stampCurrentScrollInHistory,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      onSaveToCarnet: saveTextNoteToCarnet,
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          if (getActiveLibraryModules().length > 1) {
            openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
          } else {
            const y = getSavedScrollForRoute('list', state.activeTab || 'home');
            showView('list', { skipHistory: true, restoreScrollY: y });
            renderList();
            restoreScrollPosition(y);
          }
          replaceAppHistory();
        });
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Catéchisme:', err);
    showToast(L('Impossible d’ouvrir le Catéchisme.', 'Unable to open the Catechism.', 'No se pudo abrir el Catecismo.'));
  }
}

async function openImitationView(opts = {}) {
  const hasReturn = typeof opts.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  const fromHub = getActiveLibraryModules().length > 1;
  const backLabel = $('imitation-back-label');
  if (backLabel) {
    backLabel.dataset.rootLabel = opts.returnLabel || (fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'));
    backLabel.textContent = backLabel.dataset.rootLabel;
  }
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('imitation', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!imitationModulePromise) imitationModulePromise = import('./modules/imitation.js');
    const mod = await imitationModulePromise;
    imitationModuleRef = mod;
    await mod.openImitation({
      ...opts,
      onBeforeNav: stampCurrentScrollInHistory,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          if (getActiveLibraryModules().length > 1) {
            openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
          } else {
            const y = getSavedScrollForRoute('list', state.activeTab || 'home');
            showView('list', { skipHistory: true, restoreScrollY: y });
            renderList();
            restoreScrollPosition(y);
          }
          replaceAppHistory();
        });
      },
      onSaveToCarnet: async ({ title, content, folder = 'Lectures' }) => {
        const now = Date.now();
        await savePrayer({
          id: generateId('prayer'),
          type: 'text',
          title,
          folder,
          pinned: false,
          content,
          createdAt: now,
          updatedAt: now
        });
        await reloadData({ sync: true });
        showToast(L(`« ${title} » enregistré dans votre carnet ✓`, `“${title}” saved to your journal ✓`, `«${title}» guardado en tu cuaderno ✓`));
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Imitation:', err);
    showToast(L('Impossible d’ouvrir L’Imitation de Jésus-Christ.', 'Unable to open The Imitation of Christ.', 'No se pudo abrir La Imitación de Cristo.'));
  }
}

async function openChantsView(opts = {}) {
  const restoreY = Number.isFinite(opts.restoreScrollY) ? opts.restoreScrollY : null;
  showView('chants', { skipHistory: Boolean(opts.skipHistory), restoreScrollY: restoreY });
  try {
    if (!chantsModulePromise) chantsModulePromise = import('./modules/chants.js');
    const mod = await chantsModulePromise;
    chantsModuleRef = mod;
    await mod.openChants({
      ...opts,
      onBeforeNav: stampCurrentScrollInHistory,
      onPushHistory: () => pushAppHistory(),
      onReplaceHistory: () => replaceAppHistory(),
      onPinnedChanged: () => {
        safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
        scheduleServerSync();
      },
      onBack: () => popAppHistoryOrFallback(null),
      onExit: () => {
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          const y = getSavedScrollForRoute('list', state.activeTab || 'home');
          showView('list', { skipHistory: true, restoreScrollY: y });
          renderList();
          restoreScrollPosition(y);
          replaceAppHistory();
        });
      },
      showToast
    });
    if (!opts.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Chants sacrés:', err);
    showToast(L('Impossible d’ouvrir les Chants sacrés.', 'Unable to open Sacred Chants.', 'No se pudo abrir Cantos sagrados.'));
  }
}

let missalModulePromise = null;
async function openMissalPage(initialDateIso = '', opts = {}) {
  const hasReturn = typeof opts?.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  setNavBackLabel('btn-missal-back', opts?.returnLabel || t('nav.home'));
  const restoreY = Number.isFinite(opts?.restoreScrollY) ? opts.restoreScrollY : null;
  showView('missal', { skipHistory: Boolean(opts?.skipHistory), restoreScrollY: restoreY });
  try {
    const mod = await ensureMissalModule();
    missalModuleRef = mod;
    await mod.openMissalView({
      initialDateIso: typeof initialDateIso === 'string' ? initialDateIso : '',
      initialTab: opts?.initialTab || '',
      initialLibraryItemId: opts?.initialLibraryItemId || '',
      initialLibraryCatId: opts?.initialLibraryCatId || '',
      historySubState: opts?.historySubState || null,
      restoreScrollY: restoreY,
      onSaveToCarnet: saveTextNoteToCarnet,
      onExit: () => {
        if (hasReturn && opts.onReturn()) return;
        releaseWakeLock();
        popAppHistoryOrFallback(() => {
          const y = getSavedScrollForRoute('list', state.activeTab || 'home');
          showView('list', { skipHistory: true, restoreScrollY: y });
          renderList();
          restoreScrollPosition(y);
          replaceAppHistory();
        });
      },
      adjustFontSize: adjustPrayerFontSize,
      openTimer: openPrayerTimer,
      onLangChange: () => {
        safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
        scheduleServerSync();
      },
      showToast
    });
    if (!opts?.skipHistory) replaceAppHistory();
  } catch (err) {
    console.error('Erreur ouverture Missel 1962:', err);
    showToast(L('Impossible d’ouvrir les lectures du jour.', 'Unable to open daily readings.', 'No se pudieron abrir las lecturas del día.'));
  }
}

let classicPrayersModulePromise = null;
async function openClassicLibraryModal(initialKey = '') {
  closeAllSheets({ keepModalHistory: true });
  try {
    if (!classicPrayersModulePromise) {
      classicPrayersModulePromise = import('./classic-prayers.js');
    }
    const mod = await classicPrayersModulePromise;
    const existingTitles = new Set(state.prayers.map((p) => String(p.title || '').trim().toLowerCase()));
    mod.openClassicPrayersLibrary({
      existingTitles,
      initialKey: typeof initialKey === 'string' ? initialKey : '',
      onToggleWakeLock: toggleWakeLock,
      onSyncWakeLockUi: updateWakeLockButtons,
      onAdjustFontSize: adjustPrayerFontSize,
      onStartNovenaWithPrayer: async (item) => {
        const existing = state.prayers.find((p) => String(p.title || '').trim().toLowerCase() === String(item.title || '').trim().toLowerCase());
        let linkedId = existing?.id || '';
        if (!linkedId) {
          const saved = await saveTextNoteToCarnet({
            title: item.title,
            content: item.content,
            folder: item.folder || ''
          });
          linkedId = saved.id;
        }
        openNovenaSheet({ prefillPrayerId: linkedId });
      },
      onSharePrayer: (item) => openSharePrayerSheet([item]),
      onOpen: (closeFn) => {
        activeOverlayCloser = closeFn;
        if (isAutoWakeLockEnabled()) enableWakeLockQuietly();
        pushModalHistory('classic');
      },
      onClose: () => {
        activeOverlayCloser = null;
        if (currentViewName === 'list') releaseWakeLock();
        popModalHistoryEntry();
      },
      onAddPrayer: async (item) => {
        const now = Date.now();
        await savePrayer({
          id: generateId('prayer'),
          type: 'text',
          title: item.title,
          folder: item.folder || '',
          pinned: false,
          content: item.content,
          createdAt: now,
          updatedAt: now
        });
        await reloadData({ sync: true });
        showToast(L(`« ${item.title} » ajoutée au carnet ✓`, `“${item.title}” added to journal ✓`, `«${item.title}» añadida al cuaderno ✓`));
      }
    });
  } catch (err) {
    console.error('Erreur bibliothèque prières:', err);
    showToast(L('Impossible d’ouvrir la bibliothèque.', 'Unable to open the treasury.', 'No se pudo abrir el devocionario.'));
  }
}

let timerModulePromise = null;
async function openPrayerTimer(initialMinutes = null) {
  const mins = typeof initialMinutes === 'number' && Number.isFinite(initialMinutes) ? initialMinutes : null;
  try {
    if (!timerModulePromise) {
      timerModulePromise = import('./timer.js');
    }
    const mod = await timerModulePromise;
    mod.openPrayerTimerSheet({
      showToast,
      initialMinutes: mins,
      onOpen: (closeFn) => {
        activeOverlayCloser = closeFn;
        pushModalHistory('timer');
      },
      onClose: () => {
        activeOverlayCloser = null;
        popModalHistoryEntry();
      }
    });
  } catch (err) {
    console.error('Erreur ouverture minuteur:', err);
    showToast(L('Impossible d’ouvrir le minuteur.', 'Unable to open the prayer timer.', 'No se pudo abrir el temporizador.'));
  }
}

async function openAnnouncementsSheet({ force = false } = {}) {
  const body = $('announcements-sheet-body');
  if (!body) return false;
  const { latest, items } = await fetchPublishedAnnouncements();
  if (!force) {
    const activeTag = (document.activeElement?.tagName || '').toLowerCase();
    const isTypingOrSearching = Boolean(state.homeSearchQuery?.trim()) || activeTag === 'input' || activeTag === 'textarea';
    if (userNavigatedSinceBoot || isTypingOrSearching || currentViewName !== 'list' || !$('modal-backdrop')?.classList.contains('hidden') || document.querySelector('.tour-overlay')) {
      return false;
    }
    if (!latest || !latest.id) return false;
    if (getLastSeenAnnouncementId() === latest.id) return false;
  }
  renderAnnouncementsSheet(body, {
    items,
    highlightLatest: Boolean(latest && getLastSeenAnnouncementId() !== latest.id),
    onAcknowledge: (annId) => {
      markAnnouncementSeen(annId);
      scheduleServerSync();
      closeAllSheets();
    }
  });
  if (latest?.id) {
    markAnnouncementSeen(latest.id);
    scheduleServerSync();
  }
  openSheet('sheet-announcements');
  return true;
}

function applyLiturgicalRiteChoice(nextRite, { silent = false } = {}) {
  const cleanRite = nextRite === 'ordinary' ? 'ordinary' : '1962';
  setLiturgicalRite(cleanRite);
  try { localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now())); } catch { /* ignoré */ }
  syncRiteAndWakeLockSettingsUi();
  applyLiturgicalSeason();
  renderTodayCard();
  renderNavigationAndHomeGrid();
  refreshIosSettingsSummaryValues();
  try {
    window.dispatchEvent(new CustomEvent('mpq:rite-changed', { detail: { rite: cleanRite } }));
  } catch { /* ignoré */ }
  scheduleServerSync();
  if (!silent) {
    showToast(
      cleanRite === 'ordinary'
        ? L('Calendrier & lectures réglés sur le Temps ordinaire ✓', 'Calendar & readings set to Ordinary Form ✓', 'Calendario y lecturas ajustados a la Forma ordinaria ✓')
        : L('Calendrier & lectures réglés sur le Missel 1962 ✓', 'Calendar & readings set to the 1962 Missal ✓', 'Calendario y lecturas ajustados al Misal de 1962 ✓')
    );
  }
}

let tourModulePromise = null;
async function openGuidedTourModal() {
  try {
    if (!tourModulePromise) {
      tourModulePromise = import('./tour.js');
    }
    const mod = await tourModulePromise;
    mod.openGuidedTour({
      currentRite: getLiturgicalRite(),
      currentProfile: getSpaceProfileId(),
      onSelectRite: (rite) => applyLiturgicalRiteChoice(rite, { silent: true }),
      onSelectProfile: (profileId) => {
        applySpaceProfile(profileId);
        notifyModulesChanged();
        refreshIosSettingsSummaryValues();
      },
      onOpen: (closeFn) => {
        activeOverlayCloser = closeFn;
        pushModalHistory('tour');
      },
      onClose: () => {
        activeOverlayCloser = null;
        popModalHistoryEntry();
      },
      showToast
    });
  } catch (err) {
    console.error('Erreur ouverture visite guidée:', err);
  }
}

/* =========================================================
   NAVIGATION ENTRE VUES & MODALES
   ========================================================= */
function setFocusMode(enabled) {
  state.focusMode = Boolean(enabled);
  document.body.classList.toggle('focus-mode', state.focusMode);
  $('btn-exit-focus').classList.toggle('hidden', !state.focusMode);
  if (state.focusMode) {
    enableWakeLockQuietly();
  }
}

function releasePrayerMediaResources() {
  if (pdfViewerModPromise) {
    pdfViewerModPromise.then((m) => m.releasePdfResources($('pdf-pages-container'))).catch(() => {});
  } else {
    const pdfBox = $('pdf-pages-container');
    if (pdfBox) pdfBox.replaceChildren();
  }
  if (currentImageObjectUrl) {
    URL.revokeObjectURL(currentImageObjectUrl);
    currentImageObjectUrl = null;
  }
  const imgBox = $('prayer-image-container');
  if (imgBox) imgBox.replaceChildren();
}

let bubbleSlideTimer = null;
let lastBubbleTabKey = '';

function positionBottomTabBubble(activeKey, { animate = true } = {}) {
  const capsule = document.querySelector('#bottom-tab-bar .bottom-nav-capsule');
  const bubble = $('bottom-tab-bubble');
  if (!capsule || !bubble) return;
  const target = capsule.querySelector(`.bottom-tab-btn[data-nav-tab="${activeKey}"]`)
    || capsule.querySelector('.bottom-tab-btn.active');
  if (!target) return;

  const left = target.offsetLeft;
  const width = target.offsetWidth;
  if (width <= 0) return;

  const moved = animate && lastBubbleTabKey && lastBubbleTabKey !== activeKey;
  lastBubbleTabKey = activeKey;

  if (!animate) {
    bubble.classList.add('no-transition');
  } else {
    bubble.classList.remove('no-transition');
  }

  if (moved) {
    bubble.classList.add('is-sliding');
    clearTimeout(bubbleSlideTimer);
    bubbleSlideTimer = setTimeout(() => {
      bubble.classList.remove('is-sliding');
    }, 340);
  }

  bubble.style.width = `${width}px`;
  bubble.style.transform = `translate3d(${left}px, 0, 0)`;

  if (!animate) {
    void bubble.offsetWidth;
    bubble.classList.remove('no-transition');
  }
}

function initLiquidGlassTabBubble() {
  const capsule = document.querySelector('#bottom-tab-bar .bottom-nav-capsule');
  const bubble = $('bottom-tab-bubble');
  if (!capsule || !bubble) return;

  const getTabBtns = () => Array.from(capsule.querySelectorAll('.bottom-tab-btn'));
  let dragging = false;
  let activePointerId = null;
  let movedEnough = false;
  let startX = 0;
  let lastX = 0;
  let hoveredTab = null;

  const getTabAtClientX = (clientX) => {
    const tabBtns = getTabBtns();
    if (!tabBtns.length) return null;
    for (const btn of tabBtns) {
      const r = btn.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) return btn;
    }
    const rect = capsule.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const idx = Math.max(0, Math.min(tabBtns.length - 1, Math.floor((relX / Math.max(1, rect.width)) * tabBtns.length)));
    return tabBtns[idx];
  };

  capsule.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    movedEnough = false;
    startX = e.clientX;
    lastX = e.clientX;
    hoveredTab = getTabAtClientX(e.clientX);
    bubble.classList.add('is-pressed');
  });

  capsule.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const tabBtns = getTabBtns();
    if (!tabBtns.length) return;
    const dx = Math.abs(e.clientX - startX);
    if (!movedEnough && dx > 14) {
      movedEnough = true;
      try { capsule.setPointerCapture(e.pointerId); } catch {}
    }
    if (!movedEnough) return;

    const vx = e.clientX - lastX;
    lastX = e.clientX;
    const stretch = Math.min(0.14, Math.abs(vx) * 0.012);
    const rect = capsule.getBoundingClientRect();
    const pad = 5;
    const over = getTabAtClientX(e.clientX);
    const bw = over?.offsetWidth || tabBtns[0]?.offsetWidth || (rect.width / tabBtns.length);
    const clampedLeft = Math.max(pad, Math.min(rect.width - bw - pad, e.clientX - rect.left - bw / 2));

    bubble.classList.add('is-dragging');
    bubble.style.width = `${bw}px`;
    bubble.style.transform = `translate3d(${clampedLeft}px, 0, 0) scale(${(1.07 + stretch).toFixed(3)}, ${(1.08 - stretch * 0.3).toFixed(3)})`;

    if (over && over !== hoveredTab) {
      hoveredTab = over;
      tabBtns.forEach((b) => b.classList.toggle('is-lens-hover', b === over));
    }
  });

  const resetVisualDrag = (e) => {
    const tabBtns = getTabBtns();
    dragging = false;
    activePointerId = null;
    bubble.classList.remove('is-pressed', 'is-dragging');
    tabBtns.forEach((b) => b.classList.remove('is-lens-hover'));
    try { capsule.releasePointerCapture(e.pointerId); } catch {}
  };

  const finishDrag = (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const didMove = movedEnough;
    const targetBtn = hoveredTab;
    resetVisualDrag(e);
    if (didMove && targetBtn) {
      const targetKey = targetBtn.dataset.navTab || 'home';
      switchMainTab(targetKey);
      capsule.dataset.suppressClickUntil = String(Date.now() + 260);
    } else {
      const curActive = capsule.querySelector('.bottom-tab-btn.active')?.dataset.navTab || 'home';
      positionBottomTabBubble(curActive, { animate: true });
    }
  };

  const cancelDrag = (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    resetVisualDrag(e);
    const curActive = capsule.querySelector('.bottom-tab-btn.active')?.dataset.navTab || 'home';
    positionBottomTabBubble(curActive, { animate: true });
  };

  capsule.addEventListener('pointerup', finishDrag);
  capsule.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('resize', () => {
    const curActive = capsule.querySelector('.bottom-tab-btn.active')?.dataset.navTab || 'home';
    positionBottomTabBubble(curActive, { animate: false });
  });
}

function syncBottomTabBar(activeKey, visible) {
  const bar = $('bottom-tab-bar');
  if (!bar) return;
  const wasHidden = bar.classList.contains('hidden');
  bar.classList.toggle('hidden', !visible);
  document.body.classList.toggle('has-bottom-bar', Boolean(visible));
  let matched = false;
  bar.querySelectorAll('.bottom-tab-btn').forEach((btn) => {
    const isActive = btn.dataset.navTab === activeKey;
    if (isActive) matched = true;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });
  if (!matched) {
    const homeBtn = bar.querySelector('.bottom-tab-btn[data-nav-tab="home"]');
    homeBtn?.classList.add('active');
    homeBtn?.setAttribute('aria-selected', 'true');
  }
  if (visible) {
    requestAnimationFrame(() => positionBottomTabBubble(matched ? activeKey : 'home', { animate: !wasHidden }));
  }
}

const READING_AND_PRAYER_VIEWS = new Set([
  'prayer', 'novena', 'intentions', 'rosary', 'la-priere',
  'missal', 'bible', 'breviary', 'summa', 'catechism', 'imitation', 'chants'
]);

let userNavigatedSinceBoot = false;

function showView(name, { skipHistory = false, restoreScrollY = null } = {}) {
  if (name !== 'list') userNavigatedSinceBoot = true;
  cancelPassagePickMode();
  if (!skipHistory && popStateDepth === 0) {
    stampCurrentScrollInHistory();
  }
  if (currentViewName === 'chants' && name !== 'chants') {
    chantsModuleRef?.stopChantsAudio?.();
  }
  if (name !== 'chants') {
    document.body.classList.remove('is-chant-score-open');
    $('bottom-tab-bar')?.removeAttribute('aria-hidden');
  }
  if (name !== 'missal') {
    $('view-missal')?.classList.remove('is-missal-immersive');
    document.body.classList.remove('is-missal-immersive');
    window.dispatchEvent(new CustomEvent('mpq:missal-immersive-changed', { detail: { active: false } }));
  }
  if (name !== 'prayer') {
    setFocusMode(false);
    releasePrayerMediaResources();
  }
  if (name === 'list') {
    releaseWakeLock();
  } else if (READING_AND_PRAYER_VIEWS.has(name) && isAutoWakeLockEnabled()) {
    enableWakeLockQuietly();
  }
  currentViewName = name;
  $('view-list').classList.toggle('hidden', name !== 'list');
  $('view-prayer').classList.toggle('hidden', name !== 'prayer');
  $('view-novena').classList.toggle('hidden', name !== 'novena');
  $('view-intentions').classList.toggle('hidden', name !== 'intentions');
  $('view-rosary').classList.toggle('hidden', name !== 'rosary');
  $('view-la-priere').classList.toggle('hidden', name !== 'la-priere');
  $('view-missal')?.classList.toggle('hidden', name !== 'missal');
  $('view-library')?.classList.toggle('hidden', name !== 'library');
  $('view-bible')?.classList.toggle('hidden', name !== 'bible');
  $('view-breviary')?.classList.toggle('hidden', name !== 'breviary');
  $('view-summa')?.classList.toggle('hidden', name !== 'summa');
  $('view-catechism')?.classList.toggle('hidden', name !== 'catechism');
  $('view-imitation')?.classList.toggle('hidden', name !== 'imitation');
  $('view-chants')?.classList.toggle('hidden', name !== 'chants');
  const gmpBar = $('global-chant-miniplayer');
  if (gmpBar) {
    const shouldShowGmp = Boolean(lastChantMiniState && lastChantMiniState.title && name !== 'chants');
    gmpBar.classList.toggle('hidden', !shouldShowGmp);
  }

  const isRootView = shouldShowBottomTabBar(name, state.activeTab);
  const activeNav = getCurrentActiveNavKey();
  syncBottomTabBar(activeNav, isRootView);
  document.body.classList.toggle('is-home-screen', name === 'list' && state.activeTab === 'home');
  syncDocumentTitle(name, state.activeTab);
  syncMetaThemeColor();
  if (restoreScrollY !== null && Number.isFinite(restoreScrollY)) {
    restoreScrollPosition(restoreScrollY);
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  if (!skipHistory) {
    pushAppHistory();
  }
}

function clearHomeSearchQuietly() {
  if (!state.homeSearchQuery) return;
  state.homeSearchQuery = '';
  const inp = $('home-search-input');
  if (inp) inp.value = '';
  $('btn-clear-home-search')?.classList.add('hidden');
  $('home-search-count')?.classList.add('hidden');
  $('home-search-filters')?.classList.add('hidden');
  $('home-global-search-results')?.classList.add('hidden');
  $('home-global-search-results')?.replaceChildren();
  $('home-main-body')?.classList.remove('hidden');
  $('home-search-wrap')?.classList.add('hidden');
}

async function switchMainTab(tab, { focusSearch = false, skipHistory = false, restoreScrollY = null } = {}) {
  if (tab === 'home' || tab === 'carnet' || tab === 'novenas') {
    if (!skipHistory && popStateDepth === 0) {
      stampCurrentScrollInHistory();
    }
    if (tab === 'home' && (currentViewName !== 'list' || state.activeTab !== 'home')) {
      clearHomeSearchQuietly();
    }
    state.activeTab = tab;
    showView('list', { skipHistory, restoreScrollY });
    renderList();
    if (restoreScrollY !== null && Number.isFinite(restoreScrollY)) {
      restoreScrollPosition(restoreScrollY);
    }
    if (focusSearch && tab === 'carnet') {
      requestAnimationFrame(() => $('search-input')?.focus());
    }
    return;
  }
  await openSectionById(tab, { skipHistory, restoreScrollY });
}

let lastFocusedBeforeSheet = null;
let currentPhotoPreviewUrl = null;
const SHEET_BG_IDS = [
  'view-list',
  'view-prayer',
  'view-novena',
  'view-intentions',
  'view-rosary',
  'view-la-priere',
  'view-missal',
  'view-library',
  'view-bible',
  'view-breviary',
  'view-summa',
  'view-catechism',
  'view-imitation',
  'view-chants',
  'bottom-tab-bar',
  'global-chant-miniplayer',
  'floating-timer-pill',
  'pwa-update-banner'
];

function setBackgroundInert(inert) {
  for (const id of SHEET_BG_IDS) {
    const node = $(id);
    if (!node) continue;
    if (inert) {
      node.setAttribute('inert', '');
      node.setAttribute('aria-hidden', 'true');
    } else {
      node.removeAttribute('inert');
      node.removeAttribute('aria-hidden');
    }
  }
}

function revokePhotoPreviewUrl() {
  if (currentPhotoPreviewUrl) {
    try { URL.revokeObjectURL(currentPhotoPreviewUrl); } catch { /* ignoré */ }
    currentPhotoPreviewUrl = null;
  }
}

function closeAllSheets({ keepModalHistory = false } = {}) {
  const hadOpenSheet = !$('modal-backdrop')?.classList.contains('hidden');
  $('modal-backdrop').classList.add('hidden');
  document.body.classList.remove('is-sheet-open');
  $('sheet-add').classList.add('hidden');
  $('btn-add-menu')?.classList.remove('is-sheet-open');
  $('sheet-pdf').classList.add('hidden');
  $('sheet-photo').classList.add('hidden');
  $('sheet-novena').classList.add('hidden');
  $('sheet-quick-intentions').classList.add('hidden');
  $('sheet-info').classList.add('hidden');
  $('sheet-account').classList.add('hidden');
  $('sheet-feedback').classList.add('hidden');
  $('sheet-share-prayer')?.classList.add('hidden');
  $('sheet-shared-reader')?.classList.add('hidden');
  $('sheet-bookmarks')?.classList.add('hidden');
  $('sheet-announcements')?.classList.add('hidden');
  $('sheet-all-tools')?.classList.add('hidden');
  document.querySelectorAll('.bottom-sheet').forEach((s) => s.classList.add('hidden'));
  revokePhotoPreviewUrl();
  setBackgroundInert(false);
  if (!keepModalHistory && hadOpenSheet && lastFocusedBeforeSheet && typeof lastFocusedBeforeSheet.focus === 'function') {
    const toFocus = lastFocusedBeforeSheet;
    lastFocusedBeforeSheet = null;
    requestAnimationFrame(() => {
      try { toFocus.focus({ preventScroll: true }); } catch { /* ignoré */ }
    });
  }
  if (!keepModalHistory && hadOpenSheet && popStateDepth === 0) {
    if (window.history.state?._mpqModal) {
      ignoreNextModalPop = true;
      try { window.history.back(); } catch { ignoreNextModalPop = false; }
      setTimeout(() => { ignoreNextModalPop = false; }, 160);
    } else {
      replaceAppHistory();
    }
  }
}

function openSheet(sheetId) {
  const hadOpenSheet = !$('modal-backdrop')?.classList.contains('hidden');
  const prevActive = document.activeElement;
  closeAllSheets({ keepModalHistory: hadOpenSheet });
  if (!hadOpenSheet && prevActive && prevActive !== document.body) {
    lastFocusedBeforeSheet = prevActive;
  }
  $('toast').classList.add('hidden');
  $('modal-backdrop').classList.remove('hidden');
  document.body.classList.add('is-sheet-open');
  const sheet = $(sheetId);
  sheet.classList.remove('hidden');
  if (sheetId === 'sheet-add') $('btn-add-menu')?.classList.add('is-sheet-open');
  setBackgroundInert(true);
  pushModalHistory(sheetId);
  requestAnimationFrame(() => {
    const candidates = sheet.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]');
    const firstFocusable = Array.from(candidates).find((el) => !el.classList.contains('hidden') && el.offsetParent !== null);
    firstFocusable?.focus?.({ preventScroll: true });
  });
}

/* =========================================================
   CHARGEMENT & RENDU GLOBAL
   ========================================================= */
function formatWitnessDate(ts) {
  if (!ts) return L('aucun', 'none', 'ninguno');
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const loc = getLocaleCode();
    const hm = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return L(`aujourd’hui à ${hm}`, `today at ${hm}`, `hoy a las ${hm}`);
    const dateStr = d.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
    return L(`${dateStr} à ${hm}`, `${dateStr} at ${hm}`, `${dateStr} a las ${hm}`);
  } catch {
    return '—';
  }
}

async function refreshBackupWitness() {
  try {
    const w = await getBackupWitness();
    const parts = [];
    if (w.lastSyncAt) parts.push(`${L('Synchro cloud', 'Cloud sync', 'Sincronización')} : ${formatWitnessDate(w.lastSyncAt)}`);
    if (w.lastDriveSyncAt) parts.push(`Drive : ${formatWitnessDate(w.lastDriveSyncAt)}`);
    parts.push(`${L('Export .json', '.json export', 'Exportación .json')} : ${formatWitnessDate(w.lastBackupExportAt)}`);
    const line = parts.join(' · ');

    const infoEl = $('info-backup-witness');
    if (infoEl) infoEl.textContent = `${L('Témoin de sauvegarde', 'Backup status', 'Estado de copia')} — ${line}`;
  } catch {
    // Ignoré
  }
}

async function refreshFromDbOnly() {
  try {
    const rawTheme = localStorage.getItem(THEME_MODE_KEY);
    const nextTheme = rawTheme && ['auto', 'dark', 'light'].includes(rawTheme) ? rawTheme : 'auto';
    if (nextTheme !== state.themeMode) {
      state.themeMode = nextTheme;
      applyTheme();
    }
    const rawFont = Number(localStorage.getItem(FONT_SIZE_KEY));
    const nextFont = Number.isFinite(rawFont) && rawFont >= 13 && rawFont <= 22 ? rawFont : 15.5;
    if (nextFont !== state.fontSizePx) {
      state.fontSizePx = nextFont;
      applyPrayerFontSize();
    }
    const rawLang = localStorage.getItem('mpq_lang');
    const nextLang = rawLang && ['fr', 'en', 'es'].includes(rawLang) ? rawLang : 'fr';
    if (nextLang !== getLanguage()) {
      setLanguage(nextLang, { notify: false });
      applyI18nToDom(document);
    }
    const rawTimbre = localStorage.getItem('mpq_audio_timbre');
    const nextTimbre = rawTimbre && ['organ', 'choir', 'piano'].includes(rawTimbre) ? rawTimbre : 'organ';
    chantsModuleRef?.setChantsAudioTimbre?.(nextTimbre);
    // Effacer aussi les filtres/recherches mémoire résiduels après changement de compte
    if (!localStorage.getItem('mpq_recent_searches_v1')) {
      state.homeSearchQuery = '';
      state.searchQuery = '';
      const hInp = $('home-search-input');
      if (hInp) hInp.value = '';
      const sInp = $('search-input');
      if (sInp) sInp.value = '';
    }
  } catch {
    // Ignoré
  }
  const [prayers, novenas, intentions] = await Promise.all([
    getAllPrayers(),
    getAllNovenas(),
    getAllIntentions()
  ]);
  state.prayers = prayers;
  state.novenas = novenas;
  state.intentions = intentions;

  populateFolderSelects();
  applyCalmModeToDom();
  syncModulesHomeUi();
  syncRiteAndWakeLockSettingsUi();
  applyLiturgicalSeason();
  renderList();
  refreshBackupWitness();
  refreshIosSettingsSummaryValues();
  if (!$('view-rosary').classList.contains('hidden')) {
    await renderRosaryView();
  }
  if (!$('view-intentions').classList.contains('hidden')) {
    renderIntentionsView();
  }
  if (!$('view-novena').classList.contains('hidden') && state.currentNovenaId) {
    await renderCurrentNovena();
  }
  if (!$('view-prayer').classList.contains('hidden') && !state.editingPrayer && state.currentPrayerId) {
    await renderCurrentPrayer();
  }
  if (!$('sheet-quick-intentions').classList.contains('hidden')) {
    renderQuickIntentionsSheet();
  }
}

async function reloadData({ sync = true } = {}) {
  pruneStaleLocalStorage();
  await refreshFromDbOnly();
  if (sync) {
    scheduleServerSync();
  }
}

function populateFolderSelects() {
  const used = new Set(STANDARD_FOLDERS);
  for (const p of state.prayers) {
    if (p.folder && p.folder !== NEW_FOLDER_SENTINEL) used.add(p.folder);
  }
  const folders = Array.from(used);

  for (const id of ['edit-prayer-folder', 'pdf-folder-select', 'photo-folder-select']) {
    const sel = $(id);
    if (!sel) continue;
    const prev = sel.value === NEW_FOLDER_SENTINEL ? (sel.dataset.prevValue || '') : sel.value;
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = L('Aucun dossier', 'No folder', 'Sin carpeta');
    sel.replaceChildren(defOpt);
    for (const f of folders) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = localizeFolderLabel(f);
      sel.appendChild(opt);
    }
    if (prev && !used.has(prev)) {
      const customOpt = document.createElement('option');
      customOpt.value = prev;
      customOpt.textContent = localizeFolderLabel(prev);
      sel.appendChild(customOpt);
    }
    const newOpt = document.createElement('option');
    newOpt.value = NEW_FOLDER_SENTINEL;
    newOpt.textContent = L('+ Nouveau dossier…', '+ New folder…', '+ Nueva carpeta…');
    sel.appendChild(newOpt);
    sel.value = prev;
    sel.dataset.prevValue = prev;
  }

  // Filtres dynamiques pour les dossiers qui contiennent au moins 1 prière
  const usedInPrayers = Array.from(new Set(state.prayers.map((p) => p.folder).filter((f) => f && f !== NEW_FOLDER_SENTINEL)));
  const container = $('folder-filter-pills');
  if (container) {
    container.replaceChildren();
    for (const f of usedInPrayers) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.dataset.filter = `folder:${f}`;
      btn.textContent = localizeFolderLabel(f);
      btn.classList.toggle('active', state.filterType === `folder:${f}`);
      btn.addEventListener('click', () => {
        state.filterType = `folder:${f}`;
        syncFilterPillsActive();
        renderPrayersList();
      });
      container.appendChild(btn);
    }
  }
}

async function handleFolderSelectChange(sel, onChanged) {
  if (!sel) return;
  if (sel.value !== NEW_FOLDER_SENTINEL) {
    sel.dataset.prevValue = sel.value;
    onChanged?.();
    return;
  }
  const raw = await uiPrompt({
    title: L('Nouveau dossier', 'New Folder', 'Nueva carpeta'),
    message: L('Choisissez un nom court pour classer vos prières.', 'Choose a short name to organize your prayers.', 'Elige un nombre corto para organizar tus oraciones.'),
    placeholder: L('Ex. Marie, Carême, Travail', 'e.g. Mary, Lent, Work', 'Ej. María, Cuaresma, Trabajo'),
    confirmLabel: L('Créer', 'Create', 'Crear'),
    maxLength: 32
  });
  const clean = String(raw || '').trim().slice(0, 32);
  if (!clean || clean === NEW_FOLDER_SENTINEL) {
    sel.value = sel.dataset.prevValue || '';
    return;
  }
  for (const id of ['edit-prayer-folder', 'pdf-folder-select', 'photo-folder-select']) {
    const target = $(id);
    if (!target) continue;
    const exists = Array.from(target.options).some((o) => o.value === clean);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = clean;
      opt.textContent = clean;
      const sentinelOpt = target.querySelector(`option[value="${NEW_FOLDER_SENTINEL}"]`);
      if (sentinelOpt) target.insertBefore(opt, sentinelOpt);
      else target.appendChild(opt);
    }
  }
  sel.value = clean;
  sel.dataset.prevValue = clean;
  showToast(L(`Dossier « ${clean} » ajouté`, `Folder “${clean}” added`, `Carpeta «${clean}» añadida`));
  onChanged?.();
}

function updateSmartFilterPillsVisibility() {
  const hasPinned = state.prayers.some((p) => p.pinned);
  const hasText = state.prayers.some((p) => p.type === 'text');
  const hasPdf = state.prayers.some((p) => p.type === 'pdf');
  const hasImage = state.prayers.some((p) => p.type === 'image');

  const rules = {
    pinned: hasPinned,
    text: hasText && (hasPdf || hasImage),
    pdf: hasPdf,
    image: hasImage
  };

  for (const [k, visible] of Object.entries(rules)) {
    const btn = document.querySelector(`#panel-prayers .pill-btn[data-filter="${k}"]`);
    if (btn) btn.classList.toggle('hidden', !visible);
    if (!visible && state.filterType === k) {
      state.filterType = 'all';
    }
  }
  syncFilterPillsActive();
}

function syncFilterPillsActive() {
  document.querySelectorAll('#panel-prayers .pill-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.filter === state.filterType);
  });
}

function renderTodayCard() {
  const quickStrip = $('today-quick-strip');
  if (quickStrip) {
    quickStrip.replaceChildren();
    const enabled = getEnabledModules();
    const appLang = getLanguage();
    const chips = [];
    if (enabled.breviary !== false) {
      const hr = getCurrentCanonicalHourInfo();
      chips.push({
        id: 'today-quick-office',
        label: `${L('Office', 'Office', 'Oficio', appLang)} · ${hr.shortLabel}`,
        title: L(`Ouvrir ${hr.label} (${hr.hint})`, `Open ${hr.label} (${hr.hint})`, `Abrir ${hr.label} (${hr.hint})`, appLang),
        onClick: () => openBreviaryView({ initialHour: hr.key })
      });
    }
    const rosarySummary = getTodayRosarySummary(new Date());
    if (rosarySummary?.key) {
      const shortMystery = String(rosarySummary.title || '')
        .replace(/^Mystères\s+/i, '')
        .replace(/\s+Mysteries$/i, '')
        .replace(/^Misterios\s+/i, '');
      chips.push({
        id: 'today-quick-rosary',
        label: `${t('nav.rosary', null, appLang)} · ${shortMystery}`,
        title: L(`Prier les ${rosarySummary.title}`, `Pray the ${rosarySummary.title}`, `Rezar los ${rosarySummary.title}`, appLang),
        onClick: () => openRosaryView(rosarySummary.key)
      });
    }
    if (state.intentions.length > 0) {
      const cnt = state.intentions.length;
      chips.push({
        id: 'today-quick-intentions',
        label: L(`${cnt} intention${cnt > 1 ? 's' : ''}`, `${cnt} intention${cnt > 1 ? 's' : ''}`, `${cnt} intenci${cnt > 1 ? 'ones' : 'ón'}`, appLang),
        title: L('Ouvrir Mes intentions', 'Open My Intentions', 'Abrir Mis intenciones', appLang),
        onClick: () => openIntentionsView()
      });
    }
    if (chips.length > 0) {
      for (const c of chips) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = c.id;
        btn.className = 'today-quick-pill';
        btn.textContent = c.label;
        btn.title = c.title;
        btn.addEventListener('click', c.onClick);
        quickStrip.appendChild(btn);
      }
      quickStrip.classList.remove('hidden');
    } else {
      quickStrip.classList.add('hidden');
    }
  }

  const pinnedWrap = $('today-pinned-chips');
  if (!pinnedWrap) return;
  const pinnedPrayers = state.prayers.filter((p) => p.pinned);
  if (pinnedPrayers.length > 0) {
    pinnedWrap.classList.remove('hidden');
    pinnedWrap.replaceChildren();
    for (const p of pinnedPrayers.slice(0, 4)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'pinned-quick-chip';
      chip.textContent = p.title || L('Prière', 'Prayer', 'Oración');
      chip.addEventListener('click', () => openPrayer(p.id, 'list'));
      pinnedWrap.appendChild(chip);
    }
  } else {
    pinnedWrap.classList.add('hidden');
    pinnedWrap.replaceChildren();
  }
}

function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function ensureClassicSearchList() {
  const lang = getLanguage();
  if (classicSearchListCache && classicSearchListLang === lang) return Promise.resolve(classicSearchListCache);
  if (!classicSearchPromise || classicSearchListLang !== lang) {
    classicSearchListLang = lang;
    classicSearchPromise = import('./classic-prayers.js')
      .then((m) => (typeof m.loadAllClassicPrayers === 'function' ? m.loadAllClassicPrayers(lang) : m.CLASSIC_PRAYERS))
      .then((list) => {
        if (classicSearchListLang === lang) {
          classicSearchListCache = Array.isArray(list) ? list : [];
        }
        return classicSearchListCache;
      })
      .catch(() => null)
      .finally(() => { classicSearchPromise = null; });
  }
  return classicSearchPromise;
}

function ensureMissalSearchCal() {
  const year = new Date().getFullYear();
  const rite = getLiturgicalRite();
  const lang = getLanguage();
  const key = `${rite}:${year}:${lang}`;
  if (missalSearchCalCache && missalSearchCalCacheKey === key) return Promise.resolve(missalSearchCalCache);
  if (!missalSearchCalPromise || missalSearchCalCacheKey !== key) {
    missalSearchCalCacheKey = key;
    missalSearchCalPromise = ensureMissalModule()
      .then(async (m) => {
        if (lang !== 'fr' && typeof m.ensureMissalTitlesLoaded === 'function') {
          await m.ensureMissalTitlesLoaded(lang);
        }
        const cal = await (rite === 'ordinary' ? m.getOrdinaryYearCalendar(year) : m.getMissalYearCalendar(year));
        return { cal, m };
      })
      .then(({ cal, m }) => {
        if (cal && Object.keys(cal).length > 0 && missalSearchCalCacheKey === key) {
          missalSearchCalCache = Object.entries(cal).map(([iso, entry]) => {
            if (lang !== 'fr' && typeof m.localizeMissalTitle === 'function') {
              return {
                iso,
                entry: {
                  ...entry,
                  t: entry.t ? m.localizeMissalTitle(entry.t, rite, lang) : entry.t,
                  d: entry.d ? m.localizeMissalTitle(entry.d, rite, lang) : entry.d
                }
              };
            }
            return { iso, entry };
          });
        }
        return missalSearchCalCache;
      })
      .catch(() => null)
      .finally(() => { missalSearchCalPromise = null; });
  }
  return missalSearchCalPromise;
}

function formatIsoFrShort(iso) {
  try {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(getLocaleCode(), {
      day: 'numeric',
      month: 'short'
    });
  } catch {
    return iso;
  }
}

let globalSearchSeq = 0;
let lastHomeSearchGroups = [];
let lastHomeSearchLoading = false;
let homeSearchCategory = 'all';

function getRecentSearches() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((x) => typeof x === 'string' && x.trim().length >= 2).slice(0, 5);
  } catch {
    return [];
  }
}

function saveRecentSearch(query) {
  const clean = String(query || '').trim().slice(0, 60);
  if (clean.length < 2) return;
  try {
    const next = [clean, ...getRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch { /* ignoré */ }
}

function clearRecentSearches() {
  try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch { /* ignoré */ }
}

function renderHomeRecentSearchBar({ show = false } = {}) {
  const bar = $('home-search-recent');
  if (!bar) return;
  if (!show || state.homeSearchQuery.trim()) {
    bar.classList.add('hidden');
    bar.replaceChildren();
    return;
  }
  const recents = getRecentSearches();
  const isRecent = recents.length > 0;
  const items = isRecent ? recents : getDefaultSearchSuggestions();

  bar.replaceChildren();
  const lbl = document.createElement('span');
  lbl.className = 'home-recent-label';
  lbl.textContent = isRecent
    ? L('Récentes :', 'Recent:', 'Recientes:')
    : L('Exemples :', 'Examples:', 'Ejemplos:');
  bar.appendChild(lbl);

  for (const qText of items) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'home-recent-chip';
    chip.textContent = qText;
    chip.addEventListener('mousedown', (e) => e.preventDefault());
    chip.addEventListener('click', () => {
      const inp = $('home-search-input');
      if (inp) inp.value = qText;
      state.homeSearchQuery = qText;
      homeSearchCategory = 'all';
      renderHomeRecentSearchBar({ show: false });
      renderHomeSearchState();
    });
    bar.appendChild(chip);
  }

  if (isRecent) {
    const clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'home-recent-clear';
    clr.textContent = L('Effacer', 'Clear', 'Borrar');
    clr.addEventListener('mousedown', (e) => e.preventDefault());
    clr.addEventListener('click', () => {
      clearRecentSearches();
      renderHomeRecentSearchBar({ show: true });
    });
    bar.appendChild(clr);
  }
  bar.classList.remove('hidden');
}

async function applyHomeSearchCategoryFilter() {
  const resultsBox = $('home-global-search-results');
  const countEl = $('home-search-count');
  const filterWrap = $('home-search-filters');
  if (!resultsBox || !state.homeSearchQuery.trim()) return;

  const gsMod = await loadGlobalSearch();
  const totalAll = lastHomeSearchGroups.reduce((acc, g) => acc + g.hits.length, 0);

  if (filterWrap) {
    if (lastHomeSearchGroups.length >= 2) {
      filterWrap.replaceChildren();
      for (const def of getHomeSearchFilterDefs()) {
        const subset = gsMod.filterSearchGroupsByCategory(lastHomeSearchGroups, def.id);
        const cnt = subset.reduce((acc, g) => acc + g.hits.length, 0);
        if (def.id !== 'all' && cnt === 0) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pill-btn home-search-filter-pill${homeSearchCategory === def.id ? ' active' : ''}`;
        btn.dataset.searchCat = def.id;
        btn.setAttribute('aria-pressed', String(homeSearchCategory === def.id));
        btn.textContent = `${def.label} (${cnt})`;
        btn.addEventListener('click', () => {
          homeSearchCategory = def.id;
          applyHomeSearchCategoryFilter();
        });
        filterWrap.appendChild(btn);
      }
      filterWrap.classList.toggle('hidden', filterWrap.childElementCount <= 1);
    } else {
      filterWrap.classList.add('hidden');
      filterWrap.replaceChildren();
    }
  }

  const filteredGroups = gsMod.filterSearchGroupsByCategory(lastHomeSearchGroups, homeSearchCategory);
  const rendered = renderSearchGroupsDom(resultsBox, filteredGroups, { loadingDeep: lastHomeSearchLoading, excludePrayers: false });
  if (countEl) {
    const shown = homeSearchCategory === 'all' ? totalAll : rendered;
    countEl.textContent = lastHomeSearchLoading
      ? `${shown}+…`
      : L(`${shown} résultat${shown > 1 ? 's' : ''}`, `${shown} result${shown === 1 ? '' : 's'}`, `${shown} resultado${shown === 1 ? '' : 's'}`);
    countEl.classList.remove('hidden');
  }
}

function dispatchSearchAction(action, sourceQuery = '') {
  if (!action) return;
  if (sourceQuery) saveRecentSearch(sourceQuery);
  switch (action.type) {
    case 'prayer': openPrayer(action.id, 'list'); break;
    case 'novena': openNovena(action.id); break;
    case 'intentions': openIntentionsView(); break;
    case 'classic': openClassicLibraryModal(action.key); break;
    case 'rosary': openRosaryView(action.groupKey || 'all'); break;
    case 'missal': openMissalPage(action.iso || ''); break;
    case 'missal-lib': openMissalPage('', { initialTab: 'library', initialLibraryItemId: action.id || '' }); break;
    case 'breviary': openBreviaryView({ initialHour: action.hour || '' }); break;
    case 'lp-guide': openLaPriereView({ initialGuideId: action.id }); break;
    case 'lp-text': openLaPriereView({ initialTextId: action.id }); break;
    case 'imitation': openImitationView({ initialBook: action.book || 1, initialChapter: action.chapter || 1 }); break;
    case 'cec': openCatechismView({ initialPara: action.para }); break;
    case 'summa': openSummaView({ initialQuestionId: action.qid, initialArticleIndex: action.artIdx }); break;
    case 'bible': openBibleView({ initialBookId: action.bookId, initialChapter: action.chapter || 1, initialVerse: action.verse || 0 }); break;
    case 'chant-poly': openChantsView({ initialTab: 'polyphony', initialPolyWorkId: action.id }); break;
    case 'chant-greg': openChantsView({ initialTab: 'gregorian', initialGregChantId: action.id }); break;
    default: break;
  }
}

function renderSearchGroupsDom(box, groups, { loadingDeep = false, excludePrayers = false } = {}) {
  const shownGroups = excludePrayers ? groups.filter((g) => g.id !== 'prayers') : groups;
  box.replaceChildren();
  if (shownGroups.length === 0 && !loadingDeep) {
    if (!excludePrayers) {
      const emptyCard = document.createElement('div');
      emptyCard.className = 'global-search-card';
      const p = document.createElement('p');
      p.className = 'field-help';
      p.textContent = L('Aucun résultat trouvé dans l’application.', 'No results found in the app.', 'No se encontraron resultados en la aplicación.');
      emptyCard.appendChild(p);
      box.appendChild(emptyCard);
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
    return 0;
  }

  box.classList.remove('hidden');
  if (loadingDeep) {
    const status = document.createElement('div');
    status.className = 'global-search-loading';
    status.textContent = L(
      'Recherche plein texte (Somme, CEC, Bible, Imitation, 239 prières)…',
      'Full-text search (Summa, CCC, Bible, Imitation, 239 prayers)…',
      'Búsqueda completa (Suma, CIC, Biblia, Imitación, 239 oraciones)…'
    );
    box.appendChild(status);
  }

  let total = 0;
  for (const grp of shownGroups) {
    const card = document.createElement('div');
    card.className = 'global-search-card';
    const heading = document.createElement('h2');
    heading.className = 'global-search-heading';
    heading.textContent = `${grp.label} (${grp.hits.length})`;
    card.appendChild(heading);

    for (const hit of grp.hits) {
      total += 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'global-search-hit';
      const strong = document.createElement('strong');
      if (grp.id === 'chants') strong.className = 'music-title-apple';
      strong.textContent = hit.title;
      const span = document.createElement('span');
      span.textContent = hit.subtitle || '';
      btn.append(strong, span);
      btn.addEventListener('click', () => dispatchSearchAction(hit.action, state.homeSearchQuery || state.searchQuery));
      card.appendChild(btn);
    }
    box.appendChild(card);
  }
  return total;
}

async function triggerFullTextSearch({ query, boxEl, countEl, excludePrayers = false, onTotal = null }) {
  const seq = ++globalSearchSeq;
  const q = String(query || '').trim();
  if (!q) {
    boxEl?.classList.add('hidden');
    boxEl?.replaceChildren();
    countEl?.classList.add('hidden');
    onTotal?.(0);
    return;
  }

  const lang = getLanguage();
  const [gsMod, classics, missalCal, rosaryMod] = await Promise.all([
    loadGlobalSearch(),
    ensureClassicSearchList(),
    ensureMissalSearchCal(),
    cachedRosaryMod ? Promise.resolve(cachedRosaryMod) : loadRosary().catch(() => null)
  ]);
  if (lang !== 'fr' && rosaryMod?.ensureRosaryLocalized) {
    await rosaryMod.ensureRosaryLocalized(lang).catch(() => null);
  }
  if (seq !== globalSearchSeq) return;
  const localizedRosaryGroups = rosaryMod?.getRosaryGroups?.(lang) || rosaryMod?.ROSARY_GROUPS || [];

  await gsMod.runGlobalFullTextSearch({
    query: q,
    localState: state,
    classicPrayers: classics || [],
    rosaryGroups: localizedRosaryGroups,
    missalCal: missalCal || [],
    enabledModules: null, // La recherche globale reste un accès universel en 1 geste à 100 % des outils même masqués de l'accueil
    isCancelled: () => seq !== globalSearchSeq,
    onUpdate: (groups, { loadingDeep }) => {
      if (seq !== globalSearchSeq) return;
      const rendered = renderSearchGroupsDom(boxEl, groups, { loadingDeep, excludePrayers });
      if (countEl) {
        countEl.textContent = loadingDeep
          ? `${rendered}+…`
          : L(`${rendered} résultat${rendered > 1 ? 's' : ''}`, `${rendered} result${rendered === 1 ? '' : 's'}`, `${rendered} resultado${rendered === 1 ? '' : 's'}`);
        countEl.classList.remove('hidden');
      }
      onTotal?.(rendered);
    }
  });
}

function renderHomeSearchState() {
  const q = state.homeSearchQuery.trim();
  const mainBody = $('home-main-body');
  const resultsBox = $('home-global-search-results');
  const countEl = $('home-search-count');
  const filterWrap = $('home-search-filters');
  $('btn-clear-home-search')?.classList.toggle('hidden', !q);
  if (!q) {
    lastHomeSearchGroups = [];
    lastHomeSearchLoading = false;
    homeSearchCategory = 'all';
    mainBody?.classList.remove('hidden');
    resultsBox?.classList.add('hidden');
    resultsBox?.replaceChildren();
    filterWrap?.classList.add('hidden');
    filterWrap?.replaceChildren();
    countEl?.classList.add('hidden');
    return;
  }
  renderHomeRecentSearchBar({ show: false });
  mainBody?.classList.add('hidden');
  const seq = ++globalSearchSeq;
  const lang = getLanguage();
  Promise.all([
    loadGlobalSearch(),
    ensureClassicSearchList(),
    ensureMissalSearchCal(),
    cachedRosaryMod ? Promise.resolve(cachedRosaryMod) : loadRosary().catch(() => null)
  ]).then(async ([gsMod, classics, missalCal, rosaryMod]) => {
    if (lang !== 'fr' && rosaryMod?.ensureRosaryLocalized) {
      await rosaryMod.ensureRosaryLocalized(lang).catch(() => null);
    }
    if (seq !== globalSearchSeq) return;
    const localizedRosaryGroups = rosaryMod?.getRosaryGroups?.(lang) || rosaryMod?.ROSARY_GROUPS || [];
    return gsMod.runGlobalFullTextSearch({
      query: q,
      localState: state,
      classicPrayers: classics || [],
      rosaryGroups: localizedRosaryGroups,
      missalCal: missalCal || [],
      enabledModules: null, // La recherche globale reste un accès universel en 1 geste à 100 % des outils même masqués de l'accueil
      isCancelled: () => seq !== globalSearchSeq,
      onUpdate: (groups, { loadingDeep }) => {
        if (seq !== globalSearchSeq) return;
        lastHomeSearchGroups = groups;
        lastHomeSearchLoading = loadingDeep;
        applyHomeSearchCategoryFilter();
      }
    });
  }).catch(() => {});
}

function renderGlobalSearchResults() {
  const q = state.searchQuery.trim();
  const box = $('global-search-results');
  if (!box) return 0;
  if (!q) {
    box.classList.add('hidden');
    box.replaceChildren();
    return 0;
  }
  triggerFullTextSearch({
    query: q,
    boxEl: box,
    countEl: null,
    excludePrayers: true,
    onTotal: (extraHits) => {
      const prayerHits = $('prayers-list')?.childElementCount || 0;
      const countEl = $('search-results-count');
      if (countEl && state.searchQuery.trim()) {
        const total = prayerHits + extraHits;
        countEl.textContent = L(`${total} résultat${total > 1 ? 's' : ''}`, `${total} result${total === 1 ? '' : 's'}`, `${total} resultado${total === 1 ? '' : 's'}`);
        countEl.classList.remove('hidden');
      }
      const hideEmpty = Boolean(state.searchQuery.trim() && extraHits > 0 && prayerHits === 0);
      if (hideEmpty) $('prayers-empty')?.classList.add('hidden');
    }
  });
  return 0;
}

function renderList() {
  renderNavigationAndHomeGrid();

  const tab = state.activeTab === 'carnet' || state.activeTab === 'novenas' ? state.activeTab : 'home';

  const isHomeHero = tab === 'home';
  const isMpOverview = tab === 'carnet' && mpHubTab !== 'carnet' && !state.searchQuery.trim();
  $('main-list-header')?.classList.toggle('is-home-hero', isHomeHero);
  $('main-list-header')?.classList.toggle('is-mp-hub-hidden', isMpOverview);
  $('home-sanctuary-hero')?.classList.toggle('hidden', !isHomeHero);
  document.body.classList.toggle('is-home-screen', isHomeHero && !$('view-list')?.classList.contains('hidden'));

  const brandTitle = $('main-brand-title');
  if (brandTitle) {
    brandTitle.textContent = (tab === 'novenas' || (tab === 'carnet' && mpHubTab === 'novenas'))
      ? L('Mes neuvaines', 'My Novenas', 'Mis novenas')
      : tab === 'carnet'
        ? L('Carnet de prières', 'Prayer Journal', 'Cuaderno de oraciones')
        : t('app.title');
  }
  syncMetaThemeColor();

  $('carnet-search-wrap')?.classList.toggle('hidden', tab !== 'carnet' || mpHubTab === 'novenas');
  $('btn-header-search')?.classList.toggle('hidden', tab === 'home' || tab === 'carnet');

  $('panel-home')?.classList.toggle('hidden', tab !== 'home');
  $('panel-prayers')?.classList.toggle('hidden', tab !== 'carnet');
  $('panel-novenas')?.classList.toggle('hidden', tab !== 'novenas');

  if (!$('view-list').classList.contains('hidden')) {
    syncBottomTabBar(tab, true);
  }

  if (tab === 'home') {
    renderTodayCard();
    renderHomeRecentPrayers();
    renderHomeSearchState();
  } else if (tab === 'carnet') {
    const hasQuery = Boolean(state.searchQuery.trim());
    const activeChip = hasQuery ? 'carnet' : mpHubTab;
    document.querySelectorAll('#mp-hub-chips .mp-chip').forEach((ch) => {
      const sel = ch.dataset.mpTab === activeChip;
      ch.classList.toggle('active', sel);
      ch.setAttribute('aria-selected', String(sel));
    });
    const showBento = activeChip === 'overview';
    const showCarnet = activeChip === 'carnet';
    const showNovenas = activeChip === 'novenas';
    $('mp-bento-area')?.classList.toggle('hidden', !showBento);
    $('carnet-section-wrap')?.classList.toggle('hidden', !showCarnet);
    $('panel-novenas')?.classList.toggle('hidden', !showNovenas);
    // Mettre à jour l'étiquette "Tout" et le libellé ARIA selon la langue
    const chipsBar = $('mp-hub-chips');
    if (chipsBar) chipsBar.setAttribute('aria-label', L('Filtrer Mes prières', 'Filter My Prayers', 'Filtrar Mis oraciones'));
    const allChip = document.querySelector('#mp-hub-chips .mp-chip[data-mp-tab="overview"]');
    if (allChip) allChip.textContent = L('Tout', 'All', 'Todo');
    if (showBento) renderMesPrieresBento();
    if (showCarnet) {
      updateSmartFilterPillsVisibility();
      const filterBadge = $('carnet-filter-active-badge');
      if (filterBadge) filterBadge.classList.toggle('hidden', state.filterType === 'all');
      const prayerHits = renderPrayersList();
      renderGlobalSearchResults();
      syncCarnetShareBarUi();
      const q = state.searchQuery.trim();
      const countEl = $('search-results-count');
      if (countEl) {
        if (q) {
          countEl.textContent = L(`${prayerHits} résultat${prayerHits > 1 ? 's' : ''}`, `${prayerHits} result${prayerHits === 1 ? '' : 's'}`, `${prayerHits} resultado${prayerHits === 1 ? '' : 's'}`);
          countEl.classList.remove('hidden');
        } else {
          countEl.classList.add('hidden');
        }
      }
    }
    if (showNovenas) renderNovenasList();
  } else if (tab === 'novenas') {
    renderNovenasList();
  }
}

/* Swipe-to-reveal fluide façon iOS Notes (verrouillage d'axe strict, garde bord iOS, vélocité, touchcancel) */
function attachSwipeHandlers(rowEl, contentEl) {
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let velocityX = 0;
  let axisLocked = null; // null | 'x' | 'y'
  let currentOffset = 0;
  let active = false;
  const getMaxReveal = () => -Math.max(128, Math.round(rowEl.querySelector('.swipe-actions')?.offsetWidth || 128));

  const closeOthers = () => {
    document.querySelectorAll('.swipe-row.is-open').forEach((el) => {
      if (el !== rowEl) {
        el.classList.remove('is-open');
        const c = el.querySelector('.swipe-content');
        if (c) c.style.transform = 'translate3d(0px, 0, 0)';
      }
    });
  };

  const snapTo = (open) => {
    const maxReveal = getMaxReveal();
    contentEl.style.transition = '';
    rowEl.classList.remove('is-swiping');
    if (open) {
      rowEl.classList.add('is-open');
      contentEl.style.transform = `translate3d(${maxReveal}px, 0, 0)`;
    } else {
      rowEl.classList.remove('is-open');
      contentEl.style.transform = 'translate3d(0px, 0, 0)';
    }
  };

  contentEl.addEventListener('touchstart', (e) => {
    if (state.carnetSelectMode || e.touches.length !== 1) {
      active = false;
      return;
    }
    const t = e.touches[0];
    // Préserver le geste natif « Retour » depuis le bord gauche sur iOS / Android
    if (t.clientX < 28) {
      active = false;
      return;
    }
    active = true;
    axisLocked = null;
    startX = t.clientX;
    startY = t.clientY;
    lastX = t.clientX;
    lastTime = performance.now();
    velocityX = 0;
    currentOffset = rowEl.classList.contains('is-open') ? getMaxReveal() : 0;
  }, { passive: true });

  contentEl.addEventListener('touchmove', (e) => {
    if (!active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if (!axisLocked) {
      if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        axisLocked = 'y';
        active = false;
        return;
      }
      // Si la ligne est fermée et que l'utilisateur glisse vers la droite, ne pas bloquer le geste système
      if (currentOffset === 0 && dx > 0) {
        axisLocked = 'y';
        active = false;
        return;
      }
      axisLocked = 'x';
      closeOthers();
      rowEl.classList.add('is-swiping');
      contentEl.style.transition = 'none';
    }

    if (axisLocked !== 'x') return;
    if (e.cancelable) e.preventDefault();

    const now = performance.now();
    const dt = Math.max(1, now - lastTime);
    velocityX = (t.clientX - lastX) / dt;
    lastX = t.clientX;
    lastTime = now;

    // Résistance élastique douce au-delà des bornes
    const maxReveal = getMaxReveal();
    const rawNext = currentOffset + dx;
    const next = rawNext < maxReveal
      ? maxReveal + (rawNext - maxReveal) * 0.22
      : Math.min(0, rawNext);
    contentEl.style.transform = `translate3d(${next.toFixed(1)}px, 0, 0)`;
  }, { passive: false });

  const finishSwipe = (cancelled, endX) => {
    if (!active) return;
    active = false;
    if (axisLocked !== 'x') {
      axisLocked = null;
      return;
    }
    axisLocked = null;
    rowEl.dataset.suppressClickUntil = String(Date.now() + 320);
    if (cancelled) {
      snapTo(rowEl.classList.contains('is-open'));
      return;
    }
    const maxReveal = getMaxReveal();
    const dx = endX - startX;
    const finalOffset = currentOffset + dx;
    const shouldOpen = velocityX < -0.32
      ? true
      : (velocityX > 0.32 ? false : finalOffset < maxReveal / 2);
    snapTo(shouldOpen);
  };

  contentEl.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    finishSwipe(false, t ? t.clientX : lastX);
  }, { passive: true });

  contentEl.addEventListener('touchcancel', () => {
    finishSwipe(true, lastX);
  }, { passive: true });
}

async function togglePrayerPinned(id) {
  const p = await getPrayer(id);
  if (!p) return;
  p.pinned = !p.pinned;
  p.updatedAt = Date.now();
  await savePrayer(p);
  await reloadData({ sync: true });
  showToast(p.pinned
    ? L('Prière épinglée en haut', 'Prayer pinned to top', 'Oración fijada arriba')
    : L('Prière désépinglée', 'Prayer unpinned', 'Oración desfijada'));
}

function buildPrayerRowElement(p) {
  const linkedNovena = state.novenas.find((n) => n.prayerId === p.id);
  const swipeRow = document.createElement('div');
  swipeRow.className = 'swipe-row';

  const actions = document.createElement('div');
  actions.className = 'swipe-actions';

  const pinAct = document.createElement('button');
  pinAct.type = 'button';
  pinAct.className = 'swipe-act-btn swipe-act-pin';
  pinAct.textContent = p.pinned ? L('Retirer', 'Unpin', 'Quitar') : L('Épingler', 'Pin', 'Fijar');
  pinAct.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePrayerPinned(p.id);
  });

  const delAct = document.createElement('button');
  delAct.type = 'button';
  delAct.className = 'swipe-act-btn swipe-act-del';
  delAct.textContent = L('Suppr.', 'Del.', 'Elim.');
  delAct.addEventListener('click', (e) => {
    e.stopPropagation();
    confirmAndDeletePrayer(p.id);
  });

  actions.appendChild(pinAct);
  actions.appendChild(delAct);

  const content = document.createElement('div');
  content.className = 'swipe-content';

  const mainBtn = document.createElement('button');
  mainBtn.type = 'button';
  mainBtn.className = 'note-row-main';

  const isSelected = state.carnetSelectMode && state.selectedPrayerIds.has(p.id);
  if (isSelected) swipeRow.classList.add('is-selected-prayer');

  const top = document.createElement('div');
  top.className = 'note-row-top';

  if (state.carnetSelectMode && p.type === 'text') {
    const selDot = document.createElement('span');
    selDot.className = `carnet-select-indicator${isSelected ? ' is-checked' : ''}`;
    selDot.setAttribute('aria-hidden', 'true');
    selDot.textContent = isSelected ? '✓' : '';
    top.appendChild(selDot);
  }

  const title = document.createElement('span');
  title.className = 'note-row-title';
  title.textContent = p.title || L('Sans titre', 'Untitled', 'Sin título');
  top.appendChild(title);

  const badges = document.createElement('span');
  badges.className = 'note-row-badges';
  if (p.pinned) {
    const b = document.createElement('span');
    b.className = 'badge-pin';
    b.textContent = L('Épinglée', 'Pinned', 'Fijada');
    badges.appendChild(b);
  }
  if (p.type === 'pdf') {
    const b = document.createElement('span');
    b.className = 'badge-pdf';
    b.textContent = 'PDF';
    badges.appendChild(b);
  } else if (p.type === 'image') {
    const b = document.createElement('span');
    b.className = 'badge-photo';
    b.textContent = L('Photo', 'Photo', 'Foto');
    badges.appendChild(b);
  }
  if (linkedNovena) {
    const b = document.createElement('span');
    b.className = 'badge-novena';
    b.textContent = `${(linkedNovena.completedDays || []).length}/${linkedNovena.totalDays}${L('j', 'd', 'd')}`;
    badges.appendChild(b);
  }
  top.appendChild(badges);
  mainBtn.appendChild(top);

  const preview = document.createElement('div');
  preview.className = 'note-row-preview';
  if (p.type === 'pdf') {
    preview.textContent = `${L('Document PDF', 'PDF Document', 'Documento PDF')}${p.fileName ? ` • ${p.fileName}` : ''}${p.fileSize ? ` (${formatBytes(p.fileSize)})` : ''}`;
  } else if (p.type === 'image') {
    preview.textContent = `${L('Photo / Scan', 'Photo / Scan', 'Foto / Escaneo')}${p.fileSize ? ` (${formatBytes(p.fileSize)})` : ''}`;
  } else {
    preview.textContent = stripFormattingForPreview(p.content) || L('Note vide…', 'Empty note…', 'Nota vacía…');
  }
  mainBtn.appendChild(preview);

  const meta = document.createElement('div');
  meta.className = 'note-row-meta';
  const dateTxt = p.updatedAt && p.updatedAt > 1000
    ? L(`Modifiée ${formatShortDate(p.updatedAt)}`, `Updated ${formatShortDate(p.updatedAt)}`, `Modificada ${formatShortDate(p.updatedAt)}`)
    : L('Prière incluse', 'Included prayer', 'Oración incluida');
  meta.textContent = dateTxt;
  if (p.folder) {
    const fTag = document.createElement('span');
    fTag.className = 'folder-tag';
    fTag.textContent = localizeFolderLabel(p.folder);
    meta.appendChild(fTag);
  }
  mainBtn.appendChild(meta);

  mainBtn.addEventListener('click', () => {
    if (Number(swipeRow.dataset.suppressClickUntil || 0) > Date.now()) return;
    if (state.carnetSelectMode) {
      if (p.type !== 'text') {
        showToast(L(
          'Seules les prières texte peuvent être incluses dans un export PDF ou lien.',
          'Only text prayers can be included in a PDF export or share link.',
          'Solo las oraciones de texto pueden incluirse en una exportación PDF o enlace.'
        ));
        return;
      }
      if (state.selectedPrayerIds.has(p.id)) state.selectedPrayerIds.delete(p.id);
      else state.selectedPrayerIds.add(p.id);
      syncCarnetShareBarUi();
      renderPrayersList();
      return;
    }
    if (swipeRow.classList.contains('is-open')) {
      swipeRow.classList.remove('is-open');
      content.style.transform = 'translate3d(0px, 0, 0)';
      return;
    }
    openPrayer(p.id, 'list');
  });

  content.appendChild(mainBtn);
  swipeRow.appendChild(actions);
  swipeRow.appendChild(content);
  attachSwipeHandlers(swipeRow, content);
  return swipeRow;
}

function renderHomeRecentPrayers() {
  const emptyCard = $('home-welcome-empty');
  const hasAnyPrayers = state.prayers.length > 0;
  emptyCard?.classList.toggle('hidden', hasAnyPrayers);
}

function renderPrayersList() {
  const q = normalizeSearch(state.searchQuery.trim());
  const filtered = state.prayers.filter((p) => {
    if (state.filterType === 'pinned' && !p.pinned) return false;
    else if (state.filterType.startsWith('folder:')) {
      if ((p.folder || '') !== state.filterType.slice(7)) return false;
    } else if (state.filterType !== 'all' && state.filterType !== 'pinned' && p.type !== state.filterType) {
      return false;
    }
    if (!q) return true;
    const hay = normalizeSearch(`${p.title || ''} ${p.content || ''} ${p.fileName || ''} ${p.folder || ''}`);
    return hay.includes(q);
  });

  const container = $('prayers-list');
  container.replaceChildren();
  $('prayers-empty').classList.toggle('hidden', filtered.length > 0);

  for (const p of filtered) {
    container.appendChild(buildPrayerRowElement(p));
  }
  return filtered.length;
}

function renderNovenasList() {
  const filtered = state.novenas;

  const dueToday = state.novenas.filter((n) => {
    const sched = getNovenaScheduleState(n);
    if (sched.status !== 'active') return false;
    return !(n.completedDays || []).includes(sched.curDay);
  });

  const banner = $('novena-reminder-banner');
  if (dueToday.length > 0) {
    banner.classList.remove('hidden');
    const txtSpan = document.createElement('span');
    const countStrong = document.createElement('strong');
    countStrong.textContent = String(dueToday.length);
    txtSpan.append(
      countStrong,
      document.createTextNode(L(
        ` neuvaine${dueToday.length > 1 ? 's' : ''} à prier aujourd'hui`,
        ` novena${dueToday.length > 1 ? 's' : ''} to pray today`,
        ` novena${dueToday.length > 1 ? 's' : ''} para rezar hoy`
      ))
    );
    const quickBtn = document.createElement('button');
    quickBtn.type = 'button';
    quickBtn.className = 'btn-validate-day';
    quickBtn.textContent = L('Ouvrir', 'Open', 'Abrir');
    quickBtn.addEventListener('click', () => openNovena(dueToday[0].id));
    banner.replaceChildren(txtSpan, quickBtn);
  } else {
    banner.classList.add('hidden');
    banner.replaceChildren();
  }

  const container = $('novenas-list');
  container.replaceChildren();
  $('novenas-empty').classList.toggle('hidden', filtered.length > 0);

  for (const n of filtered) {
    const done = (n.completedDays || []).length;
    const total = n.totalDays || 9;
    const pct = Math.min(100, Math.round((done / total) * 100));

    const row = document.createElement('div');
    row.className = 'note-row';

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'note-row-main';

    const top = document.createElement('div');
    top.className = 'note-row-top';

    const title = document.createElement('span');
    title.className = 'note-row-title';
    title.textContent = n.title || L('Neuvaine', 'Novena', 'Novena');
    top.appendChild(title);

    const badge = document.createElement('span');
    badge.className = 'badge-novena';
    const sched = getNovenaScheduleState(n);
    if (sched.allDone) {
      badge.textContent = L('Terminée ✓', 'Completed ✓', 'Completada ✓');
    } else if (sched.status === 'upcoming') {
      const startLabel = new Date(`${n.startDate}T00:00:00`).toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'short' });
      badge.textContent = L(`Commence le ${startLabel}`, `Starts ${startLabel}`, `Empieza el ${startLabel}`);
    } else if (sched.expired) {
      badge.textContent = L('Terminée', 'Completed', 'Completada');
    } else {
      badge.textContent = L(`Jour ${sched.curDay}/${total}`, `Day ${sched.curDay}/${total}`, `Día ${sched.curDay}/${total}`);
    }
    top.appendChild(badge);
    mainBtn.appendChild(top);

    if (n.intention) {
      const intent = document.createElement('div');
      intent.className = 'note-row-preview';
      intent.textContent = n.intention;
      mainBtn.appendChild(intent);
    }

    const prog = document.createElement('div');
    prog.className = 'novena-row-progress';
    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    const pLabel = document.createElement('span');
    pLabel.className = 'progress-label';
    pLabel.textContent = `${done}/${total} ${L('j', 'd', 'd')}`;
    prog.append(track, pLabel);
    mainBtn.appendChild(prog);

    const meta = document.createElement('div');
    meta.className = 'note-row-meta';
    meta.textContent = n.reminder?.enabled
      ? L(`Rappel ${n.reminder.time || '08:00'} • ${channelLabel(n.reminder.channel)}`, `Reminder ${n.reminder.time || '08:00'} • ${channelLabel(n.reminder.channel)}`, `Recordatorio ${n.reminder.time || '08:00'} • ${channelLabel(n.reminder.channel)}`)
      : L('Rappel désactivé', 'Reminder off', 'Recordatorio desactivado');
    mainBtn.appendChild(meta);

    mainBtn.addEventListener('click', () => openNovena(n.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-delete-btn';
    delBtn.setAttribute('aria-label', L(`Supprimer ${n.title || 'cette neuvaine'}`, `Delete ${n.title || 'this novena'}`, `Eliminar ${n.title || 'esta novena'}`));
    delBtn.appendChild(buildActionIconSvg(18, 1.8, [
      ['polyline', { points: '3 6 5 6 21 6' }],
      ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }]
    ]));
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      confirmAndDeleteNovena(n.id);
    });

    row.appendChild(mainBtn);
    row.appendChild(delBtn);
    container.appendChild(row);
  }
}

function channelLabel(ch) {
  if (ch === 'sms') return 'SMS';
  if (ch === 'email') return L('E-mail', 'Email', 'Correo');
  return L('Appareil', 'Device', 'Dispositivo');
}

/* =========================================================
   VUE PRIÈRE (LECTURE / ÉDITION / PDF / PHOTO)
   ========================================================= */
async function openPrayer(id, returnView = 'list', startEditing = false) {
  const prayer = await getPrayer(id);
  if (!prayer) {
    showToast(L('Prière introuvable.', 'Prayer not found.', 'Oración no encontrada.'));
    return;
  }
  const pType = prayer.type || 'text';
  state.currentPrayerId = id;
  state.returnView = returnView;
  state.editingPrayer = Boolean(startEditing && pType === 'text');
  state.pdfScale = 1;
  state.imageScale = 1;

  $('prayer-back-label').textContent = returnView === 'novena'
    ? L('Neuvaine', 'Novena', 'Novena')
    : L('Prières', 'Prayers', 'Oraciones');
  showView('prayer');
  await renderCurrentPrayer();
}

async function renderCurrentPrayer() {
  const seq = ++prayerRenderSeq;
  if (!state.currentPrayerId) {
    if (currentViewName === 'prayer') {
      showView('list', { skipHistory: true });
      replaceAppHistory();
    }
    return;
  }
  const prayer = await getPrayer(state.currentPrayerId);
  if (seq !== prayerRenderSeq) return;
  if (!prayer) {
    state.currentPrayerId = null;
    if (currentViewName === 'prayer') {
      showView('list', { skipHistory: true });
      replaceAppHistory();
    }
    return;
  }

  const pType = prayer.type || 'text';
  const isPdf = pType === 'pdf';
  const isImage = pType === 'image';
  const isText = !isPdf && !isImage;

  $('btn-prayer-edit-toggle').classList.toggle('hidden', !isText);
  $('btn-prayer-edit-toggle').textContent = state.editingPrayer ? L('OK', 'Done', 'Listo') : L('Modifier', 'Edit', 'Editar');
  $('btn-prayer-pin').classList.toggle('is-pinned', Boolean(prayer.pinned));
  $('btn-prayer-focus').classList.toggle('hidden', state.editingPrayer || !isText);

  const linkedNovena = state.returnView === 'novena' && state.currentNovenaId
    ? await getNovena(state.currentNovenaId)
    : state.novenas.find((n) => n.prayerId === prayer.id);
  if (seq !== prayerRenderSeq) return;

  const novBar = $('prayer-novena-bar');
  if (linkedNovena) {
    novBar.classList.remove('hidden');
    const sched = getNovenaScheduleState(linkedNovena);
    const curDay = sched.curDay;
    const isDone = (linkedNovena.completedDays || []).includes(curDay);
    $('prayer-novena-name').textContent = linkedNovena.title;
    if (sched.status === 'upcoming') {
      const startLabel = new Date(`${linkedNovena.startDate}T00:00:00`).toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'short' });
      $('prayer-novena-progress').textContent = L(`Commence le ${startLabel} · ${sched.total} j`, `Starts ${startLabel} · ${sched.total} d`, `Empieza el ${startLabel} · ${sched.total} d`);
    } else {
      $('prayer-novena-progress').textContent = L(`Jour ${curDay} / ${sched.total}`, `Day ${curDay} / ${sched.total}`, `Día ${curDay} / ${sched.total}`);
    }
    const btn = $('btn-prayer-novena-validate');
    btn.textContent = isDone
      ? L(`✓ Jour ${curDay} validé`, `✓ Day ${curDay} done`, `✓ Día ${curDay} completado`)
      : L(`✓ Valider le Jour ${curDay}`, `✓ Mark Day ${curDay} done`, `✓ Marcar Día ${curDay}`);
    btn.classList.toggle('is-done', isDone);
    btn.onclick = async () => {
      await toggleNovenaDay(linkedNovena.id, curDay);
      await renderCurrentPrayer();
    };
  } else {
    novBar.classList.add('hidden');
  }

  $('prayer-read-pane').classList.toggle('hidden', !isText || state.editingPrayer);
  $('prayer-edit-pane').classList.toggle('hidden', !isText || !state.editingPrayer);
  $('prayer-pdf-pane').classList.toggle('hidden', !isPdf);
  $('prayer-image-pane').classList.toggle('hidden', !isImage);

  if (isText) {
    if (state.editingPrayer) {
      $('edit-prayer-title').value = prayer.title || '';
      $('edit-prayer-folder').value = prayer.folder || '';
      $('edit-prayer-content').value = prayer.content || '';
    } else {
      $('prayer-meta-date').textContent = prayer.updatedAt && prayer.updatedAt > 1000
        ? L(`Modifiée le ${new Date(prayer.updatedAt).toLocaleDateString(getLocaleCode())}`, `Updated ${new Date(prayer.updatedAt).toLocaleDateString(getLocaleCode())}`, `Modificada el ${new Date(prayer.updatedAt).toLocaleDateString(getLocaleCode())}`)
        : L('Carnet de prières', 'Prayer Journal', 'Cuaderno de oraciones');
      const fBadge = $('prayer-folder-badge');
      if (prayer.folder) {
        fBadge.textContent = localizeFolderLabel(prayer.folder);
        fBadge.classList.remove('hidden');
      } else {
        fBadge.classList.add('hidden');
      }
      $('prayer-cover-title').textContent = prayer.title || L('Prière sans titre', 'Untitled prayer', 'Oración sin título');
      const fmtMod = await loadFormatter();
      if (seq !== prayerRenderSeq) return;
      const bodyNode = $('prayer-rendered-body');
      fmtMod.renderPrayerContentToNode(bodyNode, prayer.content || '');
      const tocSlot = $('prayer-toc-slot');
      if (tocSlot) {
        const heads = Array.from(bodyNode.querySelectorAll('h2, h3'));
        if (heads.length >= 3) {
          heads.forEach((h, i) => { h.id = `prayer-heading-${i}`; });
          const toc = createCollapsibleToc({
            label: L('Sommaire de la prière', 'Prayer contents', 'Índice de la oración'),
            items: heads.map((h, i) => ({ id: `prayer-heading-${i}`, label: h.textContent.trim().slice(0, 60) })),
            onSelect: (it) => document.getElementById(it.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          });
          tocSlot.replaceChildren(toc.wrap);
          tocSlot.classList.remove('hidden');
        } else {
          tocSlot.replaceChildren();
          tocSlot.classList.add('hidden');
        }
      }
    }
    $('btn-prayer-share')?.classList.toggle('hidden', !isText);
  } else if (isPdf) {
    const bin = getPrayerBinary(prayer);
    $('pdf-zoom-label').textContent = `${Math.round(state.pdfScale * 100)}%`;
    const container = $('pdf-pages-container');
    let nightOn = false;
    try {
      nightOn = localStorage.getItem(PDF_NIGHT_KEY) === '1';
    } catch {
      nightOn = false;
    }
    container.classList.toggle('is-pdf-night', nightOn);
    const nightBtn = $('btn-pdf-night');
    if (nightBtn) {
      nightBtn.classList.toggle('is-active', nightOn);
      nightBtn.setAttribute('aria-pressed', String(nightOn));
    }

    $('btn-pdf-open-native').onclick = async () => {
      if (bin) {
        const pdfMod = await loadPdfViewer();
        pdfMod.openPdfNatively(bin, prayer.fileName || 'priere.pdf');
      }
    };
    if (!bin) {
      renderMissingMediaDriveCard(container, prayer, 'PDF');
      return;
    }
    let savedPage = 1;
    try {
      savedPage = Math.max(1, Math.floor(Number(localStorage.getItem(`mpq_pdf_page_${prayer.id}`)) || 1));
    } catch {
      savedPage = 1;
    }
    currentPdfPageNum = savedPage;
    currentPdfTotalPages = 1;

    try {
      const pdfMod = await loadPdfViewer();
      if (seq !== prayerRenderSeq) return;
      await pdfMod.renderPdfIntoContainer(bin, container, {
        scale: state.pdfScale,
        initialPage: savedPage,
        onPageCount: (count) => {
          currentPdfTotalPages = Math.max(1, count);
          if (savedPage > currentPdfTotalPages) savedPage = currentPdfTotalPages;
          currentPdfPageNum = Math.min(currentPdfPageNum, currentPdfTotalPages);
          const cleanPdfTitle = /^[0-9a-f]{8}-[0-9a-f-]{12,}$/i.test((prayer.title || '').trim())
            ? 'PDF'
            : (prayer.title || 'PDF');
          $('pdf-page-info').textContent = `${L('Page', 'Page', 'Página')} ${currentPdfPageNum}/${currentPdfTotalPages} • ${cleanPdfTitle}`;
        },
        onCurrentPageChange: (curPage, totalPages) => {
          currentPdfPageNum = curPage;
          currentPdfTotalPages = Math.max(1, totalPages || currentPdfTotalPages);
          try {
            localStorage.setItem(`mpq_pdf_page_${prayer.id}`, String(curPage));
          } catch {
            // Ignoré
          }
          const cleanPdfTitle = /^[0-9a-f]{8}-[0-9a-f-]{12,}$/i.test((prayer.title || '').trim())
            ? 'PDF'
            : (prayer.title || 'PDF');
          $('pdf-page-info').textContent = `${L('Page', 'Page', 'Página')} ${curPage}/${currentPdfTotalPages} • ${cleanPdfTitle}`;
        }
      });
    } catch (err) {
      const box = document.createElement('div');
      box.className = 'empty-state';
      const titleEl = document.createElement('p');
      titleEl.className = 'empty-title';
      titleEl.textContent = L('Aperçu PDF indisponible', 'PDF preview unavailable', 'Vista previa PDF no disponible');
      const subEl = document.createElement('p');
      subEl.className = 'empty-sub';
      subEl.textContent = err?.message || L('Erreur de lecture du document.', 'Error reading document.', 'Error al leer el documento.');
      const fb = document.createElement('button');
      fb.id = 'btn-fallback-pdf';
      fb.className = 'btn-primary-soft';
      fb.type = 'button';
      fb.textContent = L('Ouvrir le PDF dans le lecteur système', 'Open PDF in system viewer', 'Abrir PDF en el lector del sistema');
      fb.addEventListener('click', async () => {
        const pdfMod = await loadPdfViewer();
        pdfMod.openPdfNatively(bin, prayer.fileName);
      });
      box.append(titleEl, subEl, fb);
      container.replaceChildren(box);
    }
  } else if (isImage) {
    const bin = getPrayerBinary(prayer);
    $('image-title-info').textContent = prayer.title || 'Photo de prière';
    $('image-zoom-label').textContent = `${Math.round(state.imageScale * 100)}%`;
    const container = $('prayer-image-container');
    container.replaceChildren();
    if (!bin) {
      renderMissingMediaDriveCard(container, prayer, 'Photo');
      return;
    }
    if (currentImageObjectUrl) URL.revokeObjectURL(currentImageObjectUrl);
    currentImageObjectUrl = URL.createObjectURL(bin);
    const img = document.createElement('img');
    img.src = currentImageObjectUrl;
    img.alt = prayer.title || 'Prière en photo';
    img.className = 'prayer-photo-full';
    const baseImgW = Math.max(260, Math.min(container.clientWidth || window.innerWidth || 360, window.innerWidth || 720) - 24);
    img.style.width = `${Math.round(baseImgW * state.imageScale)}px`;
    img.style.height = 'auto';
    container.appendChild(img);

    $('btn-image-open-native').onclick = async () => {
      const pdfMod = await loadPdfViewer();
      pdfMod.openPdfNatively(bin, prayer.fileName || 'priere.jpg');
    };
  }
}

function renderMissingMediaDriveCard(container, prayer, kindLabel) {
  const card = document.createElement('div');
  card.className = 'pdf-drive-card';

  const title = document.createElement('p');
  title.className = 'empty-title';
  title.textContent = L(`${kindLabel} non présent sur cet appareil`, `${kindLabel} not stored on this device`, `${kindLabel} no disponible en este dispositivo`);
  card.appendChild(title);

  const sub = document.createElement('p');
  sub.className = 'empty-sub';

  if (prayer.driveFileId) {
    sub.textContent = L(
      'Ce fichier est sauvegardé sur votre Google Drive personnel (0 octet sur notre serveur). Touchez ci-dessous pour le télécharger hors-ligne sur cet appareil.',
      'This file is backed up to your personal Google Drive (0 bytes on our server). Tap below to download it for offline use on this device.',
      'Este archivo está guardado en tu Google Drive personal (0 bytes en nuestro servidor). Toca abajo para descargarlo sin conexión en este dispositivo.'
    );
    card.appendChild(sub);

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn-primary-ios';
    dlBtn.textContent = L('Télécharger depuis mon Google Drive', 'Download from Google Drive', 'Descargar desde mi Google Drive');
    dlBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        showToast(L('Connexion Internet requise pour télécharger depuis Google Drive.', 'Internet connection required to download from Google Drive.', 'Se requiere conexión a Internet para descargar desde Google Drive.'));
        return;
      }
      dlBtn.disabled = true;
      dlBtn.textContent = L('Téléchargement…', 'Downloading…', 'Descargando…');
      try {
        const mod = await import('./drive-sync.js');
        await mod.downloadPrayerMediaFromDrive(prayer);
        pruneStaleLocalStorage();
  await refreshFromDbOnly();
        await renderCurrentPrayer();
        showToast(L(`${kindLabel} téléchargé et prêt hors-ligne ✓`, `${kindLabel} downloaded and ready offline ✓`, `${kindLabel} descargado y listo sin conexión ✓`));
      } catch (err) {
        showToast(err?.message || L('Téléchargement Google Drive impossible.', 'Unable to download from Google Drive.', 'No se pudo descargar desde Google Drive.'));
        dlBtn.disabled = false;
        dlBtn.textContent = L('Télécharger depuis mon Google Drive', 'Download from Google Drive', 'Descargar desde mi Google Drive');
      }
    });
    card.appendChild(dlBtn);
  } else {
    sub.textContent = L(
      'Ce fichier a été ajouté depuis un autre appareil sans synchronisation Google Drive. Activez Google Drive (jusqu’à 5 Go gratuit) dans Compte pour retrouver vos PDF partout.',
      'This file was added on another device without Google Drive sync. Enable Google Drive (up to 5 GB free) in Account to access your PDFs everywhere.',
      'Este archivo se añadió desde otro dispositivo sin sincronización con Google Drive. Activa Google Drive (hasta 5 GB gratis) en Cuenta para acceder a tus PDF en todas partes.'
    );
    card.appendChild(sub);

    const accBtn = document.createElement('button');
    accBtn.type = 'button';
    accBtn.className = 'btn-outline-ios';
    accBtn.textContent = L('Configurer Google Drive (5 Go)', 'Set up Google Drive (5 GB)', 'Configurar Google Drive (5 GB)');
    accBtn.addEventListener('click', openAccountModal);
    card.appendChild(accBtn);
  }

  container.replaceChildren(card);
}

async function saveEditedPrayer({ exitEdit = false, silent = false } = {}) {
  const prayer = await getPrayer(state.currentPrayerId);
  if (!prayer || prayer.type !== 'text') return;
  const nextTitle = $('edit-prayer-title').value.trim() || L('Prière sans titre', 'Untitled prayer', 'Oración sin título');
  const rawFolder = $('edit-prayer-folder').value || '';
  const nextFolder = rawFolder === NEW_FOLDER_SENTINEL ? '' : rawFolder;
  const nextContent = $('edit-prayer-content').value;
  if (prayer.title === nextTitle && (prayer.folder || '') === nextFolder && prayer.content === nextContent && !exitEdit) {
    return;
  }

  prayer.title = nextTitle;
  prayer.folder = nextFolder;
  prayer.content = nextContent;
  prayer.updatedAt = Date.now();
  await savePrayer(prayer);
  await reloadData({ sync: true });
  if (exitEdit) {
    state.editingPrayer = false;
    await renderCurrentPrayer();
    if (!silent) showToast(L('Prière enregistrée', 'Prayer saved', 'Oración guardada'));
  }
}

async function createNewTextPrayer() {
  const now = Date.now();
  const prayer = {
    id: generateId('prayer'),
    type: 'text',
    title: L('Nouvelle prière', 'New prayer', 'Nueva oración'),
    folder: '',
    pinned: false,
    content: '',
    createdAt: now,
    updatedAt: now
  };
  await savePrayer(prayer);
  await reloadData({ sync: true });
  await openPrayer(prayer.id, 'list', true);
  $('edit-prayer-title').select();
}

async function confirmAndDeletePrayer(id) {
  clearTimeout(autoSaveEditTimer);
  const prayer = await getPrayer(id);
  if (!prayer) return;
  const ok = await uiConfirm({
    title: L('Supprimer cette prière ?', 'Delete this prayer?', '¿Eliminar esta oración?'),
    message: L(`« ${prayer.title || 'Prière sans titre'} » sera retirée de votre carnet.`, `“${prayer.title || 'Untitled prayer'}” will be removed from your journal.`, `«${prayer.title || 'Oración sin título'}» se eliminará de tu cuaderno.`),
    confirmLabel: L('Supprimer', 'Delete', 'Eliminar'),
    danger: true
  });
  if (!ok) return;

  const snapshot = { ...prayer };
  const driveFileId = prayer.driveFileId || '';
  await deletePrayer(id);
  // Différer la suppression Google Drive au-delà de la fenêtre Annuler (5,2 s) pour éviter toute perte irréversible
  let driveDeleteTimer = null;
  if (driveFileId && localStorage.getItem('mpq_drive_sync_enabled') === '1') {
    driveDeleteTimer = setTimeout(() => {
      driveDeleteTimer = null;
      import('./drive-sync.js')
        .then((m) => m.deleteDriveFile(driveFileId))
        .catch(() => {});
    }, 5600);
  }

  const unlinkedNovenaIds = [];
  const allNovenas = await getAllNovenas();
  for (const n of allNovenas) {
    if (n.prayerId === id) {
      unlinkedNovenaIds.push(n.id);
      n.prayerId = '';
      n.updatedAt = Date.now();
      await saveNovena(n);
    }
  }
  await reloadData({ sync: true });
  if (state.currentPrayerId === id) {
    state.currentPrayerId = null;
    showView('list');
  }
  showUndoToast({
    message: L('Prière supprimée', 'Prayer deleted', 'Oración eliminada'),
    onUndo: async () => {
      if (driveDeleteTimer) {
        clearTimeout(driveDeleteTimer);
        driveDeleteTimer = null;
      }
      snapshot.updatedAt = Date.now();
      await savePrayer(snapshot);
      for (const nid of unlinkedNovenaIds) {
        const nov = await getNovena(nid);
        if (nov) {
          nov.prayerId = snapshot.id;
          nov.updatedAt = Date.now();
          await saveNovena(nov);
        }
      }
      await reloadData({ sync: true });
      showToast(L('Prière restaurée ✓', 'Prayer restored ✓', 'Oración restaurada ✓'));
    }
  });
}

function insertHeadingPrefix(prefix) {
  const ta = $('edit-prayer-content');
  const start = ta.selectionStart ?? ta.value.length;
  const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
  const before = ta.value.slice(0, lineStart);
  const after = ta.value.slice(lineStart);
  const cleanAfter = after.replace(/^#{1,3}\s+/, '');
  ta.value = `${before}${prefix}${cleanAfter}`;
  const cursor = lineStart + prefix.length;
  ta.focus();
  ta.setSelectionRange(cursor, cursor);
  scheduleAutoSaveEdit();
}

let autoSaveEditTimer = null;
function scheduleAutoSaveEdit() {
  if (!state.editingPrayer) return;
  clearTimeout(autoSaveEditTimer);
  autoSaveEditTimer = setTimeout(() => {
    saveEditedPrayer({ exitEdit: false, silent: true });
  }, 500);
}

/* =========================================================
   IMPORT PDF & PHOTO / SCAN
   ========================================================= */
function openPdfImportSheet() {
  $('pdf-file-input').value = '';
  $('pdf-title-input').value = '';
  $('pdf-folder-select').value = '';
  $('pdf-file-meta').textContent = L(
    'Conservé hors connexion sur cet appareil (et synchronisable sur votre Google Drive personnel jusqu’à 5 Go).',
    'Stored offline on this device (and syncable to your personal Google Drive up to 5 GB).',
    'Guardado sin conexión en este dispositivo (y sincronizable con tu Google Drive personal hasta 5 GB).'
  );
  openSheet('sheet-pdf');
}

async function maybeUploadMediaToDrive(prayerId) {
  if (!navigator.onLine || localStorage.getItem('mpq_drive_sync_enabled') !== '1') return;
  try {
    const fresh = await getPrayer(prayerId);
    if (!fresh || fresh.driveFileId) return;
    const mod = await import('./drive-sync.js');
    if (mod.hasActiveDriveToken()) {
      await mod.uploadPrayerMediaToDrive(fresh);
      scheduleServerSync();
    }
  } catch {
    // Le fichier reste intact en local sur l'appareil
  }
}

const MAX_PDF_IMPORT_BYTES = 30 * 1024 * 1024; // 30 Mo max
const MAX_PHOTO_IMPORT_BYTES = 25 * 1024 * 1024; // 25 Mo max avant compression

async function handleSavePdf() {
  const saveBtn = $('btn-save-pdf');
  if (saveBtn?.disabled) return;
  const file = $('pdf-file-input').files?.[0];
  if (!file) {
    showToast(L('Veuillez choisir un fichier PDF.', 'Please choose a PDF file.', 'Por favor, elige un archivo PDF.'));
    return;
  }
  if (file.size > MAX_PDF_IMPORT_BYTES) {
    showToast(L('Ce PDF dépasse la limite de 30 Mo pour le carnet mobile.', 'This PDF exceeds the 30 MB limit.', 'Este PDF supera el límite de 30 MB.'));
    $('pdf-file-meta').textContent = L(`Fichier trop volumineux (${formatBytes(file.size)} — maximum 30 Mo).`, `File too large (${formatBytes(file.size)} — max 30 MB).`, `Archivo demasiado grande (${formatBytes(file.size)} — máximo 30 MB).`);
    return;
  }
  if (saveBtn) saveBtn.disabled = true;
  try {
    if (!(await isValidPdfBlob(file))) {
      showToast(L('Ce fichier n’est pas un document PDF valide.', 'This file is not a valid PDF document.', 'Este archivo no es un documento PDF válido.'));
      $('pdf-file-meta').textContent = L('Signature %PDF- introuvable : veuillez choisir un véritable fichier PDF.', '%PDF- signature not found: please select a real PDF file.', 'Firma %PDF- no encontrada: elige un archivo PDF válido.');
      return;
    }
    const title = $('pdf-title-input').value.trim() || file.name.replace(/\.pdf$/i, '') || L('Prière PDF', 'PDF Prayer', 'Oración PDF');
    const rawFolder = $('pdf-folder-select').value || '';
    const folder = rawFolder === NEW_FOLDER_SENTINEL ? '' : rawFolder;
    const now = Date.now();
    const prayer = {
      id: generateId('pdf'),
      type: 'pdf',
      title,
      folder,
      pinned: false,
      pdfBlob: file,
      mimeType: 'application/pdf',
      pdfSynced: false,
      fileName: file.name,
      fileSize: file.size,
      createdAt: now,
      updatedAt: now
    };
    await requestPersistentStorage();
    await savePrayer(prayer);
    await reloadData({ sync: true });
    maybeUploadMediaToDrive(prayer.id);
    closeAllSheets({ keepModalHistory: true });
    showToast(L('PDF ajouté au carnet (prêt hors-ligne)', 'PDF added to journal (ready offline)', 'PDF añadido al cuaderno (listo sin conexión)'));
    await openPrayer(prayer.id, 'list', false);
  } catch (err) {
    showToast(err?.message || L('Impossible d’enregistrer ce PDF.', 'Unable to save this PDF.', 'No se pudo guardar este PDF.'));
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

function openPhotoImportSheet() {
  state.pendingPhotoBlob = null;
  $('photo-file-input').value = '';
  $('photo-title-input').value = '';
  $('photo-folder-select').value = '';
  $('photo-preview-wrap').classList.add('hidden');
  $('photo-preview-img').src = '';
  $('photo-file-meta').textContent = L(
    'La photo est compressée proprement et conservée hors connexion sur votre appareil.',
    'The photo is cleanly compressed and kept offline on your device.',
    'La foto se comprime y se guarda sin conexión en tu dispositivo.'
  );
  openSheet('sheet-photo');
}

function compressImageFile(file, maxDim = 1600, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Compression impossible'));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image illisible'));
    };
    img.src = url;
  });
}

async function handlePhotoSelected(file) {
  if (!file) return;
  const seq = ++photoSelectSeq;
  const saveBtn = $('btn-save-photo');
  if (file.size > MAX_PHOTO_IMPORT_BYTES) {
    $('photo-file-input').value = '';
    state.pendingPhotoBlob = null;
    showToast(L('Cette image dépasse la limite de 25 Mo.', 'This image exceeds the 25 MB limit.', 'Esta imagen supera el límite de 25 MB.'));
    $('photo-file-meta').textContent = L(`Image trop volumineuse (${formatBytes(file.size)} — maximum 25 Mo).`, `Image too large (${formatBytes(file.size)} — max 25 MB).`, `Imagen demasiado grande (${formatBytes(file.size)} — máximo 25 MB).`);
    return;
  }
  if (saveBtn) saveBtn.disabled = true;
  $('photo-file-meta').textContent = L('Optimisation de la photo…', 'Optimizing photo…', 'Optimizando foto…');
  try {
    const compressed = await compressImageFile(file);
    if (seq !== photoSelectSeq) return;
    state.pendingPhotoBlob = compressed;
    revokePhotoPreviewUrl();
    currentPhotoPreviewUrl = URL.createObjectURL(compressed);
    $('photo-preview-img').src = currentPhotoPreviewUrl;
    $('photo-preview-wrap').classList.remove('hidden');
    if (!$('photo-title-input').value.trim()) {
      $('photo-title-input').value = file.name.replace(/\.[^.]+$/, '') || L('Prière en photo', 'Photo prayer', 'Foto de oración');
    }
    $('photo-file-meta').textContent = L(`Prête (${formatBytes(compressed.size)})`, `Ready (${formatBytes(compressed.size)})`, `Lista (${formatBytes(compressed.size)})`);
  } catch {
    if (seq !== photoSelectSeq) return;
    const rawMime = String(file.type || '').trim().toLowerCase();
    if (!SAFE_IMAGE_MIMES.has(rawMime)) {
      $('photo-file-input').value = '';
      state.pendingPhotoBlob = null;
      showToast(L('Format d’image non pris en charge (JPEG, PNG, WebP ou GIF requis).', 'Unsupported image format (JPEG, PNG, WebP or GIF required).', 'Formato de imagen no compatible (se requiere JPEG, PNG, WebP o GIF).'));
      $('photo-file-meta').textContent = L('Veuillez choisir une photo JPEG, PNG, WebP ou GIF valide.', 'Please select a valid JPEG, PNG, WebP or GIF photo.', 'Elige una foto JPEG, PNG, WebP o GIF válida.');
      return;
    }
    state.pendingPhotoBlob = file;
    $('photo-file-meta').textContent = `${file.name} (${formatBytes(file.size)})`;
  } finally {
    if (seq === photoSelectSeq && saveBtn) saveBtn.disabled = false;
  }
}

async function handleSavePhoto() {
  const saveBtn = $('btn-save-photo');
  if (saveBtn?.disabled) return;
  const blob = state.pendingPhotoBlob || $('photo-file-input').files?.[0];
  if (!blob) {
    showToast(L('Veuillez prendre ou choisir une photo.', 'Please take or choose a photo.', 'Toma o elige una foto.'));
    return;
  }
  if (blob.size > MAX_PHOTO_IMPORT_BYTES) {
    showToast(L('Cette image dépasse la limite de 25 Mo.', 'This image exceeds the 25 MB limit.', 'Esta imagen supera el límite de 25 MB.'));
    return;
  }
  const mimeType = String(blob.type || 'image/jpeg').trim().toLowerCase();
  if (!SAFE_IMAGE_MIMES.has(mimeType)) {
    showToast(L('Format d’image non pris en charge (JPEG, PNG, WebP ou GIF requis).', 'Unsupported image format (JPEG, PNG, WebP or GIF required).', 'Formato de imagen no compatible (se requiere JPEG, PNG, WebP o GIF).'));
    return;
  }
  if (saveBtn) saveBtn.disabled = true;
  try {
    const title = $('photo-title-input').value.trim() || L('Prière en photo', 'Photo prayer', 'Foto de oración');
    const rawFolder = $('photo-folder-select').value || '';
    const folder = rawFolder === NEW_FOLDER_SENTINEL ? '' : rawFolder;
    const now = Date.now();
    const prayer = {
      id: generateId('photo'),
      type: 'image',
      title,
      folder,
      pinned: false,
      mediaBlob: blob,
      mimeType,
      pdfSynced: false,
      fileName: `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'priere'}.jpg`,
      fileSize: blob.size,
      createdAt: now,
      updatedAt: now
    };
    await requestPersistentStorage();
    await savePrayer(prayer);
    await reloadData({ sync: true });
    maybeUploadMediaToDrive(prayer.id);
    closeAllSheets({ keepModalHistory: true });
    showToast(L('Photo ajoutée au carnet', 'Photo added to journal', 'Foto añadida al cuaderno'));
    await openPrayer(prayer.id, 'list', false);
  } catch (err) {
    showToast(err?.message || L('Impossible d’enregistrer cette photo.', 'Unable to save this photo.', 'No se pudo guardar esta foto.'));
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

/* =========================================================
   MODULE NEUVAINE & NOTIFICATIONS PUSH iPHONE
   ========================================================= */
function getNovenaTemplates(lang = getLanguage()) {
  return [
    {
      title: L('Neuvaine à saint Joseph', 'Novena to St. Joseph', 'Novena a San José', lang),
      days: 9,
      intention: L('Pour la famille, le travail et la Providence', 'For family, work, and Divine Providence', 'Por la familia, el trabajo y la Providencia', lang)
    },
    {
      title: L('Neuvaine au Saint-Esprit', 'Novena to the Holy Spirit', 'Novena al Espíritu Santo', lang),
      days: 9,
      intention: L('Pour recevoir les sept dons du Saint-Esprit', 'To receive the seven gifts of the Holy Spirit', 'Para recibir los siete dones del Espíritu Santo', lang)
    },
    {
      title: L('Neuvaine au Sacré-Cœur', 'Novena to the Sacred Heart', 'Novena al Sagrado Corazón', lang),
      days: 9,
      intention: L('Confiance et réparation au Cœur de Jésus', 'Trust and reparation to the Heart of Jesus', 'Confianza y reparación al Corazón de Jesús', lang)
    },
    {
      title: L('Neuvaine à Notre-Dame de Lourdes', 'Novena to Our Lady of Lourdes', 'Novena a Nuestra Señora de Lourdes', lang),
      days: 9,
      intention: L('Pour la guérison des malades et la conversion', 'For healing of the sick and conversion', 'Por la salud de los enfermos y la conversión', lang)
    },
    {
      title: L('Neuvaine à sainte Thérèse', 'Novena to St. Thérèse', 'Novena a Santa Teresita', lang),
      days: 9,
      intention: L('Pour une grâce particulière et la confiance', 'For a special grace and childlike trust', 'Por una gracia especial y la confianza', lang)
    },
    {
      title: L('Neuvaine à saint Michel Archange', 'Novena to St. Michael', 'Novena a San Miguel Arcángel', lang),
      days: 9,
      intention: L('Pour la protection dans le combat spirituel', 'For protection in spiritual combat', 'Por la protección en el combate espiritual', lang)
    },
    {
      title: L('Neuvaine à saint Jude', 'Novena to St. Jude', 'Novena a San Judas Tadeo', lang),
      days: 9,
      intention: L('Pour une cause difficile ou pressante', 'For a difficult or urgent intention', 'Por una causa difícil o urgente', lang)
    },
    {
      title: L('Neuvaine à l’Immaculée Conception', 'Novena to the Immaculate Conception', 'Novena a la Inmaculada Concepción', lang),
      days: 9,
      intention: L('Pour la pureté du cœur et la fidélité à Dieu', 'For purity of heart and fidelity to God', 'Por la pureza de corazón y fidelidad a Dios', lang)
    }
  ];
}

function openNovenaSheet({ existingNovena = null, prefillPrayerId = '' } = {}) {
  const select = $('novena-prayer-select');
  const defOpt = document.createElement('option');
  defOpt.value = '';
  defOpt.textContent = L('— Aucune prière liée —', '— No linked prayer —', '— Ninguna oración vinculada —');
  select.replaceChildren(defOpt);
  for (const p of state.prayers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    const suffix = p.type === 'pdf' ? ' (PDF)' : p.type === 'image' ? ` (${L('Photo', 'Photo', 'Foto')})` : '';
    opt.textContent = `${p.title || L('Sans titre', 'Untitled', 'Sin título')}${suffix}`;
    select.appendChild(opt);
  }

  const tplHost = $('novena-templates-host');
  if (tplHost) {
    tplHost.replaceChildren();
    if (!existingNovena) {
      const lbl = document.createElement('span');
      lbl.className = 'field-label';
      lbl.textContent = L('Modèles prêts à l’emploi (1 geste)', 'Ready-made templates (1 tap)', 'Plantillas listas para usar (1 toque)');
      const strip = document.createElement('div');
      strip.className = 'module-pills-scroll novena-tpl-strip';
      for (const tpl of getNovenaTemplates()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pill-btn novena-tpl-chip';
        b.textContent = tpl.title;
        b.addEventListener('click', () => {
          $('novena-title-input').value = tpl.title;
          $('novena-days-input').value = String(tpl.days);
          if (!$('novena-intention-input').value.trim()) {
            $('novena-intention-input').value = tpl.intention;
          }
          syncNovenaSheetFields();
          showToast(L(`Modèle « ${tpl.title} » appliqué ✓`, `Template “${tpl.title}” applied ✓`, `Plantilla «${tpl.title}» aplicada ✓`));
        });
        strip.appendChild(b);
      }
      tplHost.append(lbl, strip);
      tplHost.classList.remove('hidden');
    } else {
      tplHost.classList.add('hidden');
    }
  }

  if (existingNovena) {
    $('sheet-novena-title').textContent = L('Modifier la neuvaine', 'Edit Novena', 'Editar novena');
    $('novena-edit-id').value = existingNovena.id;
    $('novena-title-input').value = existingNovena.title || '';
    select.value = existingNovena.prayerId || '';
    $('novena-intention-input').value = existingNovena.intention || '';
    $('novena-days-input').value = String(existingNovena.totalDays || 9);
    $('novena-start-input').value = existingNovena.startDate || todayIso();
    $('novena-reminder-enabled').checked = Boolean(existingNovena.reminder?.enabled);
    $('novena-reminder-time').value = existingNovena.reminder?.time || '08:00';
  } else {
    $('sheet-novena-title').textContent = L('Nouvelle neuvaine', 'New Novena', 'Nueva novena');
    $('novena-edit-id').value = '';
    const linked = state.prayers.find((p) => p.id === prefillPrayerId);
    $('novena-title-input').value = linked ? `${L('Neuvaine', 'Novena', 'Novena')} — ${linked.title}` : '';
    select.value = prefillPrayerId || (state.prayers[0]?.id || '');
    $('novena-intention-input').value = '';
    $('novena-days-input').value = '9';
    $('novena-start-input').value = todayIso();
    $('novena-reminder-enabled').checked = true;
    $('novena-reminder-time').value = '08:00';
  }

  syncNovenaSheetFields();
  openSheet('sheet-novena');
}

function syncNovenaSheetFields() {
  const daysVal = Number($('novena-days-input').value);
  document.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.days) === daysVal);
  });

  const enabled = $('novena-reminder-enabled').checked;
  $('novena-reminder-fields').classList.toggle('hidden', !enabled);
}

async function handleSaveNovena() {
  const saveBtn = $('btn-save-novena');
  if (saveBtn?.disabled) return;
  if (saveBtn) saveBtn.disabled = true;
  try {
    const editId = $('novena-edit-id').value;
    const existing = editId ? await getNovena(editId) : null;
    const title = $('novena-title-input').value.trim() || L('Ma neuvaine', 'My Novena', 'Mi novena');
    const totalDays = Math.max(1, Math.min(365, Number($('novena-days-input').value) || 9));
    const now = Date.now();

    const novena = {
      id: existing ? existing.id : generateId('novena'),
      title,
      prayerId: $('novena-prayer-select').value,
      intention: $('novena-intention-input').value.trim(),
      totalDays,
      startDate: $('novena-start-input').value || todayIso(),
      completedDays: (existing?.completedDays || []).filter((d) => d >= 1 && d <= totalDays),
      reminder: {
        enabled: $('novena-reminder-enabled').checked,
        time: $('novena-reminder-time').value || '08:00',
        channel: 'iphone',
        phone: '',
        email: ''
      },
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    await saveNovena(novena);
    await reloadData({ sync: true });
    closeAllSheets({ keepModalHistory: true });
    state.activeTab = 'novenas';
    await openNovena(novena.id);
    showToast(existing
      ? L('Neuvaine mise à jour', 'Novena updated', 'Novena actualizada')
      : L('Neuvaine créée', 'Novena created', 'Novena creada'));
  } catch (err) {
    showToast(err?.message || L('Impossible d’enregistrer cette neuvaine.', 'Unable to save this novena.', 'No se pudo guardar esta novena.'));
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function openNovena(id) {
  const novena = await getNovena(id);
  if (!novena) {
    showToast(L('Neuvaine introuvable.', 'Novena not found.', 'Novena no encontrada.'));
    return;
  }
  state.currentNovenaId = id;
  showView('novena');
  await renderCurrentNovena();
}

async function refreshPushUi() {
  const pushMod = await loadPush();
  const supported = pushMod.isPushSupported();
  let sub = null;
  if (supported) {
    try {
      sub = await pushMod.getPushSubscription();
    } catch {
      sub = null;
    }
  }
  const active = Boolean(sub);

  const novToggle = $('btn-novena-push-toggle');
  const novLabel = $('novena-push-toggle-label');
  const novTest = $('btn-novena-push-test');
  if (novToggle && novLabel && novTest) {
    novToggle.classList.toggle('is-subscribed', active);
    novLabel.textContent = !supported
      ? L('Push disponible après installation sur l’écran d’accueil', 'Push available after installing to home screen', 'Push disponible tras instalar en la pantalla de inicio')
      : active
        ? L('Notifications Push activées ✓ (désactiver)', 'Push notifications enabled ✓ (disable)', 'Notificaciones Push activadas ✓ (desactivar)')
        : L('Activer les notifications Push', 'Enable Push notifications', 'Activar notificaciones Push');
    novTest.classList.toggle('hidden', !active);
  }

  const infoToggle = $('btn-info-push-toggle');
  const infoTest = $('btn-info-push-test');
  const infoStatus = $('info-push-status');
  if (infoToggle && infoTest && infoStatus) {
    infoToggle.classList.toggle('is-subscribed', active);
    infoToggle.textContent = !supported
      ? L('Push disponible sur l’application installée', 'Push available in installed app', 'Push disponible en la app instalada')
      : active
        ? L('Désactiver les notifications Push', 'Disable Push notifications', 'Desactivar notificaciones Push')
        : L('Activer les notifications Push', 'Enable Push notifications', 'Activar notificaciones Push');
    infoTest.classList.toggle('hidden', !active);
    infoStatus.textContent = !supported
      ? L('Installez l’application sur l’écran d’accueil de votre appareil pour activer les notifications Push.', 'Install the app to your device home screen to enable Push notifications.', 'Instala la aplicación en la pantalla de inicio para activar las notificaciones Push.')
      : active
        ? L('Cet appareil est abonné : vos rappels de neuvaine arriveront automatiquement.', 'This device is subscribed: your novena reminders will arrive automatically.', 'Este dispositivo está suscrito: tus recordatorios de novena llegarán automáticamente.')
        : L('Activez les notifications Push pour recevoir vos rappels de neuvaine même application fermée.', 'Enable Push notifications to receive novena reminders even when the app is closed.', 'Activa las notificaciones Push para recibir tus recordatorios incluso con la app cerrada.');
  }
}

async function handlePushToggle() {
  const pushMod = await loadPush();
  if (!pushMod.isPushSupported()) {
    showToast(L('Installez d’abord l’application sur votre écran d’accueil pour activer les notifications Push.', 'Install the app to your home screen first to enable Push notifications.', 'Instala primero la aplicación en tu pantalla de inicio para activar las notificaciones Push.'));
    return;
  }
  try {
    const existing = await pushMod.getPushSubscription();
    if (existing) {
      await pushMod.unsubscribeFromPush();
      showToast(L('Notifications Push désactivées', 'Push notifications disabled', 'Notificaciones Push desactivadas'));
    } else {
      await pushMod.subscribeToPush();
      await syncWithServer({ onStatus: setSyncStatus });
      showToast(L('Notifications Push activées ✓', 'Push notifications enabled ✓', 'Notificaciones Push activadas ✓'));
    }
  } catch (err) {
    if (err?.message === 'AUTH_REQUIRED') {
      showToast(L('Connectez-vous pour activer les notifications Push de votre compte.', 'Sign in to enable Push notifications for your account.', 'Inicia sesión para activar las notificaciones Push de tu cuenta.'));
      openAccountModal();
    } else if (err?.message === 'API_NOT_CONFIGURED') {
      showToast(L('Serveur momentanément indisponible.', 'Server temporarily unavailable.', 'Servidor temporalmente no disponible.'));
    } else if (err?.message === 'PERMISSION_DENIED') {
      showToast(L('Autorisation refusée dans les réglages de votre appareil.', 'Permission denied in your device settings.', 'Permiso denegado en los ajustes del dispositivo.'));
    } else {
      showToast(L('Activation Push impossible (vérifiez la connexion).', 'Could not enable Push (check connection).', 'No se pudo activar Push (comprueba la conexión).'));
    }
  }
  await refreshPushUi();
}

async function handlePushTest() {
  try {
    const pushMod = await loadPush();
    const res = await pushMod.sendTestPush();
    showToast(res.sent > 0
      ? L('Notification de test envoyée sur votre appareil !', 'Test notification sent to your device!', '¡Notificación de prueba enviada a tu dispositivo!')
      : L('Aucun appareil abonné.', 'No subscribed devices.', 'No hay dispositivos suscritos.'));
  } catch (err) {
    if (err?.message === 'AUTH_REQUIRED') {
      showToast(L('Connectez-vous d’abord à votre compte.', 'Sign in to your account first.', 'Inicia sesión en tu cuenta primero.'));
    } else {
      showToast(L("Échec de l'envoi test.", 'Failed to send test notification.', 'Error al enviar la prueba.'));
    }
  }
}

async function renderCurrentNovena() {
  const seq = ++novenaRenderSeq;
  if (!state.currentNovenaId) {
    if (currentViewName === 'novena') {
      showView('list', { skipHistory: true });
      replaceAppHistory();
    }
    return;
  }
  const n = await getNovena(state.currentNovenaId);
  if (seq !== novenaRenderSeq) return;
  if (!n) {
    state.currentNovenaId = null;
    if (currentViewName === 'novena') {
      showView('list', { skipHistory: true });
      replaceAppHistory();
    }
    return;
  }

  const linkedPrayer = n.prayerId ? await getPrayer(n.prayerId) : null;
  if (seq !== novenaRenderSeq) return;
  const doneSet = new Set(n.completedDays || []);
  const sched = getNovenaScheduleState(n);
  const total = sched.total;
  const doneCount = doneSet.size;
  const curDay = sched.curDay;

  $('novena-detail-title').textContent = n.title || L('Neuvaine', 'Novena', 'Novena');
  $('novena-detail-intention').textContent = n.intention || L('Aucune intention particulière renseignée.', 'No specific intention entered.', 'Sin intención particular indicada.');
  const startFr = new Date(`${n.startDate}T00:00:00`).toLocaleDateString(getLocaleCode());
  $('novena-detail-dates').textContent = sched.status === 'upcoming'
    ? L(`Commence le ${startFr} • ${total} jours`, `Starts ${startFr} • ${total} days`, `Empieza el ${startFr} • ${total} días`)
    : L(`Début : ${startFr} • ${total} jours`, `Started: ${startFr} • ${total} days`, `Inicio: ${startFr} • ${total} días`);
  $('novena-detail-counter').textContent = L(`${doneCount} / ${total} jours`, `${doneCount} / ${total} days`, `${doneCount} / ${total} días`);
  $('novena-detail-progress-fill').style.width = `${Math.min(100, Math.round((doneCount / total) * 100))}%`;

  const linkedBtn = $('btn-novena-open-prayer');
  const linkedCta = $('novena-linked-prayer-cta');
  if (linkedPrayer) {
    linkedBtn.disabled = false;
    $('novena-linked-prayer-title').textContent = linkedPrayer.title || L('Prière', 'Prayer', 'Oración');
    if (linkedCta) linkedCta.textContent = L('Lire ›', 'Read ›', 'Leer ›');
    linkedBtn.onclick = () => openPrayer(linkedPrayer.id, 'novena', false);
  } else {
    linkedBtn.disabled = false;
    $('novena-linked-prayer-title').textContent = L('Aucune prière associée', 'No linked prayer', 'Sin oración vinculada');
    if (linkedCta) linkedCta.textContent = L('Choisir ›', 'Choose ›', 'Elegir ›');
    linkedBtn.onclick = () => openNovenaSheet({ existingNovena: n });
  }

  const grid = $('novena-days-grid');
  grid.replaceChildren();
  for (let d = 1; d <= total; d += 1) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'day-cell';
    const isTodayCell = sched.status === 'active' && d === curDay;
    if (isTodayCell) cell.classList.add('is-today');
    if (doneSet.has(d)) cell.classList.add('is-checked');

    const top = document.createElement('span');
    top.textContent = `${L('J', 'D', 'D')}${d}`;
    const sub = document.createElement('span');
    sub.className = 'day-cell-sub';
    sub.textContent = doneSet.has(d)
      ? L('Fait ✓', 'Done ✓', 'Hecho ✓')
      : (isTodayCell ? L('Auj.', 'Today', 'Hoy') : L('À faire', 'To pray', 'Pendiente'));

    cell.appendChild(top);
    cell.appendChild(sub);
    cell.addEventListener('click', async () => {
      await toggleNovenaDay(n.id, d);
      await renderCurrentNovena();
    });
    grid.appendChild(cell);
  }

  const rem = n.reminder || {};
  const pill = $('novena-reminder-status-pill');
  pill.textContent = rem.enabled
    ? L(`Actif • ${rem.time || '08:00'}`, `On • ${rem.time || '08:00'}`, `Activo • ${rem.time || '08:00'}`)
    : L('Désactivé', 'Off', 'Desactivado');
  pill.classList.toggle('active', Boolean(rem.enabled));

  if (rem.enabled) {
    $('novena-reminder-summary').textContent = L(
      `Rappel prévu chaque jour à ${rem.time || '08:00'} pendant ${total} jours (notifications Push ou Calendrier .ics).`,
      `Daily reminder scheduled at ${rem.time || '08:00'} for ${total} days (Push notifications or .ics Calendar).`,
      `Recordatorio diario programado a las ${rem.time || '08:00'} durante ${total} días (notificaciones Push o Calendario .ics).`
    );
  } else {
    $('novena-reminder-summary').textContent = L('Aucun rappel programmé pour cette neuvaine.', 'No reminder scheduled for this novena.', 'Ningún recordatorio programado para esta novena.');
  }

  $('btn-novena-configure-reminder').onclick = () => openNovenaSheet({ existingNovena: n });
  $('btn-novena-download-ics').onclick = async () => {
    const icsMod = await loadIcs();
    icsMod.downloadNovenaIcs(n, linkedPrayer?.title || '', window.location.href.split('#')[0]);
    showToast(L('Calendrier (.ics) généré', 'Calendar (.ics) generated', 'Calendario (.ics) generado'));
  };

  await refreshPushUi();
}

async function toggleNovenaDay(novenaId, dayNumber) {
  const n = await getNovena(novenaId);
  if (!n) return;
  const set = new Set(n.completedDays || []);
  if (set.has(dayNumber)) {
    set.delete(dayNumber);
  } else {
    set.add(dayNumber);
  }
  n.completedDays = Array.from(set).sort((a, b) => a - b);
  n.updatedAt = Date.now();
  await saveNovena(n);
  await reloadData({ sync: true });
}

async function confirmAndDeleteNovena(id) {
  const n = await getNovena(id);
  if (!n) return;
  const ok = await uiConfirm({
    title: L('Supprimer cette neuvaine ?', 'Delete this novena?', '¿Eliminar esta novena?'),
    message: L(`Le parcours « ${n.title} » sera retiré de vos neuvaines.`, `The novena “${n.title}” will be removed from your novenas.`, `La novena «${n.title}» se eliminará de tus novenas.`),
    confirmLabel: L('Supprimer', 'Delete', 'Eliminar'),
    danger: true
  });
  if (!ok) return;
  const snapshot = { ...n };
  await deleteNovena(id);
  await reloadData({ sync: true });
  if (state.currentNovenaId === id) {
    state.currentNovenaId = null;
    showView('list');
  }
  showUndoToast({
    message: L('Neuvaine supprimée', 'Novena deleted', 'Novena eliminada'),
    onUndo: async () => {
      snapshot.updatedAt = Date.now();
      await saveNovena(snapshot);
      await reloadData({ sync: true });
      showToast(L('Neuvaine restaurée ✓', 'Novena restored ✓', 'Novena restaurada ✓'));
    }
  });
}

/* =========================================================
   VUE « MES INTENTIONS » & TIROIR RAPIDE EN LECTURE
   ========================================================= */
function openIntentionsView(opts = {}) {
  const hasReturn = typeof opts?.onReturn === 'function';
  if (!hasReturn) pendingGuideReturn = null;
  setNavBackLabel('btn-intentions-back', opts?.returnLabel || t('nav.home'));
  showView('intentions');
  renderIntentionsView();
}

function syncCarnetShareBarUi() {
  const bar = $('carnet-share-bar');
  const toggleBtn = $('btn-carnet-select-mode');
  const countEl = $('carnet-share-count');
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(state.carnetSelectMode));
    toggleBtn.classList.toggle('is-active', state.carnetSelectMode);
  }
  if (!bar) return;
  bar.classList.toggle('hidden', !state.carnetSelectMode);
  const n = state.selectedPrayerIds.size;
  if (countEl) {
    countEl.textContent = n === 0
      ? L('Touchez les prières à partager', 'Tap prayers to share', 'Toca las oraciones para compartir')
      : L(`${n} prière${n > 1 ? 's' : ''} sélectionnée${n > 1 ? 's' : ''}`, `${n} prayer${n > 1 ? 's' : ''} selected`, `${n} oraci${n > 1 ? 'ones seleccionadas' : 'ón seleccionada'}`);
  }
}

async function openSharePrayerSheet(prayers) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  if (list.length === 0) {
    showToast(L('Sélectionnez au moins une prière texte.', 'Select at least one text prayer.', 'Selecciona al menos una oración de texto.'));
    return;
  }
  const mod = await loadPrayerShare();
  mod.renderSharePrayerSheet({
    container: $('share-prayer-sheet-body'),
    titleEl: $('sheet-share-prayer-title'),
    prayers: list,
    showToast,
    onClose: closeAllSheets
  });
  openSheet('sheet-share-prayer');
}

async function checkIncomingSharedPrayers() {
  const hash = window.location.hash || '';
  const hasShare = hash.startsWith('#share=') || new URLSearchParams(window.location.search || '').has('share');
  if (!hasShare) return false;
  try {
    const mod = await loadPrayerShare();
    const sharedList = await mod.parseSharedPrayersFromLocation();
    if (!sharedList || sharedList.length === 0) return false;
    mod.renderSharedReaderSheet({
      container: $('shared-reader-sheet-body'),
      titleEl: $('sheet-shared-reader-title'),
      prayers: sharedList,
      showToast,
      onImportAll: async (items) => {
        const now = Date.now();
        for (let i = 0; i < items.length; i += 1) {
          const it = items[i];
          await savePrayer({
            id: generateId('prayer'),
            type: 'text',
            title: it.title || L('Prière partagée', 'Shared prayer', 'Oración compartida'),
            folder: it.folder || '',
            pinned: false,
            content: it.author ? `${it.content}\n\n— ${it.author}` : it.content,
            createdAt: now + i,
            updatedAt: now + i
          });
        }
        await reloadData({ sync: true });
        showToast(items.length > 1
          ? L(`${items.length} prières ajoutées au carnet ✓`, `${items.length} prayers added to journal ✓`, `${items.length} oraciones añadidas al cuaderno ✓`)
          : L('Prière ajoutée au carnet ✓', 'Prayer added to journal ✓', 'Oración añadida al cuaderno ✓'));
      }
    });
    // Nettoyer l'URL AVANT openSheet() pour que la fermeture (history.back) ne retombe pas sur #share=
    try {
      const cleanUrl = `${window.location.pathname}${window.location.search.replace(/([?&])share=[^&]*(&?)/, '$1').replace(/[?&]$/, '')}`;
      window.history.replaceState(window.history.state, '', cleanUrl);
    } catch { /* ignoré */ }
    openSheet('sheet-shared-reader');
    return true;
  } catch (err) {
    showToast(err?.message || L('Ce lien de partage est invalide ou incomplet.', 'This share link is invalid or incomplete.', 'Este enlace para compartir no es válido o está incompleto.'));
    return false;
  }
}

let intentionsFilterMode = 'active'; // 'active' | 'answered' | 'all'

function buildIntentionRowElement(item) {
  const row = document.createElement('div');
  row.className = `intention-item${item.done ? ' is-answered' : ''}`;

  const contentCol = document.createElement('div');
  contentCol.className = 'intention-content-col';

  const textP = document.createElement('p');
  textP.className = 'intention-text';
  textP.textContent = item.text;
  contentCol.appendChild(textP);

  const meta = document.createElement('div');
  meta.className = 'intention-meta';
  meta.textContent = item.done
    ? `${formatShortDate(item.updatedAt || item.createdAt)} · ${L('Exaucée / Action de grâces ✓', 'Answered / Thanksgiving ✓', 'Concedida / Acción de gracias ✓')}`
    : formatShortDate(item.updatedAt || item.createdAt);
  contentCol.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'intention-actions';

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = `intention-mini-btn${item.done ? ' is-answered-btn' : ''}`;
  doneBtn.dataset.intentionToggleDone = item.id;
  doneBtn.setAttribute('aria-pressed', String(Boolean(item.done)));
  doneBtn.setAttribute('aria-label', item.done
    ? L('Remettre en cours', 'Mark active again', 'Volver a marcar activa')
    : L('Marquer comme exaucée (Action de grâces)', 'Mark as answered (Thanksgiving)', 'Marcar como concedida (Acción de gracias)'));
  doneBtn.title = doneBtn.getAttribute('aria-label');
  doneBtn.appendChild(buildActionIconSvg(16, 2.2, [
    ['polyline', { points: '20 6 9 17 4 12' }]
  ]));
  doneBtn.addEventListener('click', async () => {
    const fresh = await getIntention(item.id);
    if (!fresh) return;
    fresh.done = !fresh.done;
    fresh.updatedAt = Date.now();
    await saveIntention(fresh);
    await reloadData({ sync: true });
    showToast(fresh.done
      ? L('Intention marquée exaucée — Deo gratias ✓', 'Intention marked answered — Deo gratias ✓', 'Intención marcada concedida — Deo gratias ✓')
      : L('Intention remise en cours', 'Intention marked active', 'Intención marcada activa'));
  });

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'intention-mini-btn';
  editBtn.setAttribute('aria-label', L("Modifier l'intention", 'Edit intention', 'Editar intención'));
  editBtn.appendChild(buildActionIconSvg(16, 1.9, [
    ['path', { d: 'M12 20h9' }],
    ['path', { d: 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z' }]
  ]));
  editBtn.addEventListener('click', async () => {
    const updated = await uiPrompt({
      title: L('Modifier l’intention', 'Edit Intention', 'Editar intención'),
      initialValue: item.text,
      confirmLabel: L('Enregistrer', 'Save', 'Guardar'),
      multiline: true,
      maxLength: 600
    });
    if (updated === null) return;
    const clean = updated.trim();
    if (!clean) return;
    const fresh = await getIntention(item.id);
    if (!fresh) return;
    fresh.text = clean;
    fresh.updatedAt = Date.now();
    await saveIntention(fresh);
    await reloadData({ sync: true });
    showToast(L('Intention mise à jour', 'Intention updated', 'Intención actualizada'));
  });

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'intention-mini-btn danger';
  delBtn.setAttribute('aria-label', L("Supprimer l'intention", 'Delete intention', 'Eliminar intención'));
  delBtn.appendChild(buildActionIconSvg(16, 1.9, [
    ['polyline', { points: '3 6 5 6 21 6' }],
    ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }]
  ]));
  delBtn.addEventListener('click', async () => {
    const snapshot = { ...item };
    await deleteIntention(item.id);
    await reloadData({ sync: true });
    showUndoToast({
      message: L('Intention supprimée', 'Intention deleted', 'Intención eliminada'),
      onUndo: async () => {
        snapshot.updatedAt = Date.now();
        await saveIntention(snapshot);
        await reloadData({ sync: true });
        showToast(L('Intention restaurée ✓', 'Intention restored ✓', 'Intención restaurada ✓'));
      }
    });
  });

  actions.appendChild(doneBtn);
  actions.appendChild(editBtn);
  actions.appendChild(delBtn);

  row.appendChild(contentCol);
  row.appendChild(actions);
  return row;
}

function renderIntentionsView() {
  const filterRow = $('intentions-filter-row');
  const activeCount = state.intentions.filter((i) => !i.done).length;
  const answeredCount = state.intentions.filter((i) => Boolean(i.done)).length;
  if (filterRow) {
    filterRow.replaceChildren();
    if (state.intentions.length > 0) {
      const opts = [
        { id: 'active', label: L(`En cours (${activeCount})`, `Active (${activeCount})`, `En curso (${activeCount})`) },
        { id: 'answered', label: L(`Exaucées (${answeredCount})`, `Answered (${answeredCount})`, `Concedidas (${answeredCount})`) },
        { id: 'all', label: L(`Toutes (${state.intentions.length})`, `All (${state.intentions.length})`, `Todas (${state.intentions.length})`) }
      ];
      for (const o of opts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `pill-btn${intentionsFilterMode === o.id ? ' active' : ''}`;
        b.dataset.intentFilter = o.id;
        b.setAttribute('aria-pressed', String(intentionsFilterMode === o.id));
        b.textContent = o.label;
        b.addEventListener('click', () => {
          intentionsFilterMode = o.id;
          renderIntentionsView();
        });
        filterRow.appendChild(b);
      }
    }
  }

  const shown = state.intentions.filter((item) => {
    if (intentionsFilterMode === 'active') return !item.done;
    if (intentionsFilterMode === 'answered') return Boolean(item.done);
    return true;
  });

  const listEl = $('intentions-list');
  listEl.replaceChildren();
  $('intentions-empty').classList.toggle('hidden', state.intentions.length > 0);
  if (state.intentions.length > 0 && shown.length === 0) {
    const emptyFilter = document.createElement('p');
    emptyFilter.className = 'field-help';
    emptyFilter.textContent = intentionsFilterMode === 'answered'
      ? L('Aucune intention marquée exaucée pour le moment. Touchez ✓ sur une intention exaucée pour rendre grâce.', 'No answered intentions yet. Tap ✓ on an answered intention to give thanks.', 'Ninguna intención marcada concedida por ahora. Toca ✓ en una intención concedida para dar gracias.')
      : L('Toutes vos intentions sont marquées comme exaucées — Deo gratias !', 'All your intentions are marked as answered — Deo gratias!', '¡Todas tus intenciones están marcadas como concedidas — Deo gratias!');
    listEl.appendChild(emptyFilter);
  } else {
    for (const item of shown) {
      listEl.appendChild(buildIntentionRowElement(item));
    }
  }

  const novenaWithIntentions = state.novenas.filter((n) => (n.intention || '').trim() !== '');
  const sec = $('novena-intentions-section');
  const novList = $('novena-intentions-list');
  novList.replaceChildren();
  sec.classList.toggle('hidden', novenaWithIntentions.length === 0);

  for (const n of novenaWithIntentions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'novena-intention-link';
    const left = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = n.title;
    const span = document.createElement('span');
    span.textContent = n.intention;
    left.appendChild(strong);
    left.appendChild(span);
    const arrow = document.createElement('span');
    arrow.className = 'chevron';
    arrow.textContent = '›';
    btn.appendChild(left);
    btn.appendChild(arrow);
    btn.addEventListener('click', () => openNovena(n.id));
    novList.appendChild(btn);
  }
}

function openQuickIntentionsSheet() {
  renderQuickIntentionsSheet();
  openSheet('sheet-quick-intentions');
}

function renderQuickIntentionsSheet() {
  const listEl = $('quick-intentions-list');
  listEl.replaceChildren();
  if (state.intentions.length === 0) {
    const p = document.createElement('p');
    p.className = 'field-help';
    p.textContent = L('Aucune intention personnelle enregistrée.', 'No personal intentions saved.', 'No hay intenciones personales guardadas.');
    listEl.appendChild(p);
    return;
  }
  for (const item of state.intentions) {
    listEl.appendChild(buildIntentionRowElement(item));
  }
}

async function addIntentionText(text) {
  const clean = text.trim();
  if (!clean) return false;
  const now = Date.now();
  await saveIntention({
    id: generateId('intent'),
    text: clean,
    done: false,
    createdAt: now,
    updatedAt: now
  });
  await reloadData({ sync: true });
  showToast(L('Intention enregistrée', 'Intention saved', 'Intención guardada'));
  return true;
}

function buildIntentionsTxt() {
  const lines = [
    L(`MES INTENTIONS — ${t('app.title')}`, `MY INTENTIONS — ${t('app.title')}`, `MIS INTENCIONES — ${t('app.title')}`),
    '========================================',
    ''
  ];
  if (state.intentions.length === 0) {
    lines.push(L('(Aucune intention personnelle)', '(No personal intentions)', '(Sin intenciones personales)'));
  } else {
    for (const item of state.intentions) {
      const dateStr = formatShortDate(item.updatedAt || item.createdAt);
      lines.push(`• ${item.text} (${dateStr})`);
    }
  }
  const novenaIntentions = state.novenas.filter((n) => (n.intention || '').trim());
  if (novenaIntentions.length > 0) {
    lines.push('', L('INTENTIONS DES NEUVAINES', 'NOVENA INTENTIONS', 'INTENCIONES DE NOVENAS'), '------------------------');
    for (const n of novenaIntentions) {
      lines.push(`• ${n.title} : ${n.intention}`);
    }
  }
  return lines.join('\n');
}

async function exportIntentionsFile() {
  const text = buildIntentionsTxt();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(L('Liste des intentions copiée ✓', 'Intentions list copied ✓', 'Lista de intenciones copiada ✓'));
      return;
    } catch {
      // Fallback fichier
    }
  }
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = L('mes-intentions.txt', 'my-intentions.txt', 'mis-intenciones.txt');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast(L('Fichier mes-intentions.txt exporté ✓', 'File my-intentions.txt exported ✓', 'Archivo mis-intenciones.txt exportado ✓'));
}

/* =========================================================
   VUE « MYSTÈRES DU CHAPELET »
   ========================================================= */
async function openRosaryView(filterKey = 'all', { skipHistory = false, returnLabel = '', onReturn = null } = {}) {
  const hasReturn = typeof onReturn === 'function';
  if (!hasReturn && !skipHistory) pendingGuideReturn = null;
  setNavBackLabel('btn-rosary-back', returnLabel || t('nav.home'));
  state.rosaryFilter = filterKey;
  showView('rosary', { skipHistory });
  await renderRosaryView();
}

const ROSARY_COUNTER_KEY = 'mpq_rosary_counter_v1';
const ROSARY_PRAYERS_LANG_KEY = 'mpq_rosary_prayers_lang_v1';

function rosaryTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadRosaryCounterState(groupKey = '') {
  const todayIso = rosaryTodayIso();
  try {
    const raw = JSON.parse(localStorage.getItem(ROSARY_COUNTER_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      if ((raw.dateIso && raw.dateIso !== todayIso) || (groupKey && raw.groupKey && raw.groupKey !== groupKey)) {
        return { decade: 0, bead: 0, groupKey, dateIso: todayIso };
      }
      const d = Math.trunc(Number(raw.decade));
      const b = Math.trunc(Number(raw.bead));
      return {
        decade: Number.isFinite(d) ? Math.max(0, Math.min(4, d)) : 0,
        bead: Number.isFinite(b) ? Math.max(0, Math.min(11, b)) : 0,
        groupKey: groupKey || String(raw.groupKey || ''),
        dateIso: todayIso
      };
    }
  } catch { /* ignoré */ }
  return { decade: 0, bead: 0, groupKey, dateIso: todayIso };
}

function saveRosaryCounterState(st) {
  const clean = {
    decade: Math.max(0, Math.min(4, Math.trunc(Number(st?.decade) || 0))),
    bead: Math.max(0, Math.min(11, Math.trunc(Number(st?.bead) || 0))),
    groupKey: String(st?.groupKey || ''),
    dateIso: rosaryTodayIso()
  };
  try { localStorage.setItem(ROSARY_COUNTER_KEY, JSON.stringify(clean)); } catch { /* ignoré */ }
}

function getRosaryPrayersLangMode() {
  try {
    const v = localStorage.getItem(ROSARY_PRAYERS_LANG_KEY);
    if (v === 'fr' || v === 'bi' || v === 'la') return v;
  } catch { /* ignoré */ }
  return 'fr';
}

function renderInteractiveRosaryCounter(hostEl, activeGroup, lang) {
  if (!hostEl || !activeGroup) return;
  const counter = loadRosaryCounterState(activeGroup.key || '');
  const mystery = activeGroup.mysteries?.[counter.decade] || activeGroup.mysteries?.[0];
  const card = document.createElement('section');
  card.className = 'prayer-sheet rosary-counter-card';
  card.setAttribute('aria-label', L('Compteur interactif du chapelet', 'Interactive rosary bead counter', 'Contador interactivo del rosario', lang));

  const topRow = document.createElement('div');
  topRow.className = 'rosary-counter-head';
  const titleBox = document.createElement('div');
  const kicker = document.createElement('span');
  kicker.className = 'module-kicker';
  kicker.textContent = `${activeGroup.title} · ${L(`Dizaine ${counter.decade + 1}/5`, `Decade ${counter.decade + 1}/5`, `Decena ${counter.decade + 1}/5`, lang)}`;
  const h2 = document.createElement('h2');
  h2.className = 'rosary-counter-mystery';
  h2.textContent = mystery ? `${mystery.number}. ${mystery.title}` : activeGroup.title;
  titleBox.append(kicker, h2);
  topRow.appendChild(titleBox);
  card.appendChild(topRow);

  if (mystery?.fruit) {
    const fruitP = document.createElement('p');
    fruitP.className = 'rosary-fruit';
    fruitP.textContent = L(`Fruit : ${mystery.fruit}`, `Fruit: ${mystery.fruit}`, `Fruto: ${mystery.fruit}`, lang);
    card.appendChild(fruitP);
  }

  // Sélecteur des 5 dizaines
  const decRow = document.createElement('div');
  decRow.className = 'rosary-decade-pills';
  for (let d = 0; d < 5; d += 1) {
    const db = document.createElement('button');
    db.type = 'button';
    db.className = `pill-btn rosary-dec-btn${counter.decade === d ? ' active' : ''}`;
    db.dataset.rosaryDecade = String(d);
    db.textContent = `${d + 1}e`;
    if (lang === 'en') db.textContent = ['1st', '2nd', '3rd', '4th', '5th'][d];
    if (lang === 'es') db.textContent = `${d + 1}.ª`;
    db.addEventListener('click', () => {
      saveRosaryCounterState({ decade: d, bead: 0, groupKey: activeGroup.key || '' });
      renderInteractiveRosaryCounter(hostEl, activeGroup, lang);
    });
    decRow.appendChild(db);
  }
  card.appendChild(decRow);

  // Chapelet visuel : 1 gros grain (Notre Père) + 10 grains (Je vous salue Marie) + Gloire au Père
  const beadsRow = document.createElement('div');
  beadsRow.className = 'rosary-beads-visual';
  beadsRow.setAttribute('aria-hidden', 'true');
  for (let b = 0; b <= 11; b += 1) {
    const dot = document.createElement('span');
    const isPater = b === 0;
    const isGloria = b === 11;
    const done = b < counter.bead;
    const current = b === counter.bead;
    dot.className = `rosary-bead-dot${isPater ? ' is-pater' : ''}${isGloria ? ' is-gloria' : ''}${done ? ' is-done' : ''}${current ? ' is-current' : ''}`;
    beadsRow.appendChild(dot);
  }
  card.appendChild(beadsRow);

  const cueText = counter.bead === 0
    ? L('Notre Père (1 gros grain)', 'Our Father (large bead)', 'Padre Nuestro (cuenta grande)', lang)
    : counter.bead <= 10
      ? L(`Je vous salue Marie — grain ${counter.bead} / 10`, `Hail Mary — bead ${counter.bead} / 10`, `Dios te salve María — cuenta ${counter.bead} / 10`, lang)
      : L('Gloire au Père & Prière de Fatima', 'Glory Be & Fatima Prayer', 'Gloria al Padre y Oración de Fátima', lang);
  const cueEl = document.createElement('p');
  cueEl.className = 'rosary-bead-cue';
  cueEl.dataset.rosaryCue = '1';
  cueEl.textContent = cueText;
  card.appendChild(cueEl);

  const ctrlRow = document.createElement('div');
  ctrlRow.className = 'rosary-counter-controls';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn-outline-ios';
  prevBtn.textContent = '‹';
  prevBtn.setAttribute('aria-label', L('Grain précédent', 'Previous bead', 'Cuenta anterior', lang));
  prevBtn.addEventListener('click', () => {
    let { decade, bead } = loadRosaryCounterState(activeGroup.key || '');
    if (bead > 0) bead -= 1;
    else if (decade > 0) { decade -= 1; bead = 11; }
    saveRosaryCounterState({ decade, bead, groupKey: activeGroup.key || '' });
    renderInteractiveRosaryCounter(hostEl, activeGroup, lang);
  });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn-primary-ios rosary-next-bead-btn';
  nextBtn.dataset.rosaryNextBead = '1';
  nextBtn.textContent = counter.decade === 4 && counter.bead === 11
    ? L('Chapelet achevé ✓ (Salve Regina)', 'Rosary completed ✓ (Salve Regina)', 'Rosario completado ✓ (Salve Regina)', lang)
    : L('Grain suivant →', 'Next bead →', 'Cuenta siguiente →', lang);
  nextBtn.addEventListener('click', () => {
    try { navigator.vibrate?.(12); } catch { /* ignoré */ }
    let { decade, bead } = loadRosaryCounterState(activeGroup.key || '');
    if (bead < 11) {
      bead += 1;
    } else if (decade < 4) {
      decade += 1;
      bead = 0;
      const nextM = activeGroup.mysteries?.[decade];
      if (nextM) showToast(`${decade + 1}. ${nextM.title}`);
    } else {
      showToast(L('Chapelet terminé — Salve Regina & Oraison finale !', 'Rosary complete — Salve Regina & Closing Collect!', '¡Rosario completado — Salve Regina y Oración final!', lang));
      decade = 0;
      bead = 0;
    }
    saveRosaryCounterState({ decade, bead, groupKey: activeGroup.key || '' });
    renderInteractiveRosaryCounter(hostEl, activeGroup, lang);
  });

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn-outline-ios';
  resetBtn.textContent = '↺';
  resetBtn.title = L('Recommencer le chapelet', 'Reset rosary', 'Reiniciar el rosario', lang);
  resetBtn.setAttribute('aria-label', resetBtn.title);
  resetBtn.addEventListener('click', () => {
    saveRosaryCounterState({ decade: 0, bead: 0, groupKey: activeGroup.key || '' });
    renderInteractiveRosaryCounter(hostEl, activeGroup, lang);
  });
  ctrlRow.append(prevBtn, nextBtn, resetBtn);
  card.appendChild(ctrlRow);

  // Liens directs : Litanies de Lorette & Mes intentions
  const quickLinks = document.createElement('div');
  quickLinks.className = 'missal-jump-strip';
  const loretteBtn = document.createElement('button');
  loretteBtn.type = 'button';
  loretteBtn.className = 'missal-jump-chip';
  loretteBtn.textContent = L('Litanies de Lorette ›', 'Litany of Loreto ›', 'Letanías Lauretanas ›', lang);
  loretteBtn.addEventListener('click', () => {
    openMissalPage('', { initialTab: 'library', initialLibraryItemId: 'lit-lorette', returnLabel: t('nav.rosary', null, lang) });
  });
  const intentBtn = document.createElement('button');
  intentBtn.type = 'button';
  intentBtn.className = 'missal-jump-chip';
  intentBtn.textContent = L('Mes intentions ›', 'My intentions ›', 'Mis intenciones ›', lang);
  intentBtn.addEventListener('click', () => openQuickIntentionsSheet());
  quickLinks.append(loretteBtn, intentBtn);
  card.appendChild(quickLinks);

  hostEl.replaceChildren(card);
}

async function renderRosaryView() {
  const lang = getLanguage();
  const rosaryMod = await loadRosary();
  if (lang !== 'fr' && typeof rosaryMod.ensureRosaryLocalized === 'function') {
    await rosaryMod.ensureRosaryLocalized(lang);
  }
  const { getRosaryPrayers, getRosaryGroupsForCycle, getTodayRosaryGroup, ROSARY_PRAYERS, ROSARY_PRAYERS_LATIN, getRosaryClosingOratio } = rosaryMod;
  const cycleMode = getRosaryCycleMode();
  const activeGroups = getRosaryGroupsForCycle(cycleMode, lang);
  const todayGroup = getTodayRosaryGroup(new Date(), cycleMode, lang);
  if (cycleMode === 'trad' && state.rosaryFilter === 'lumineux') {
    state.rosaryFilter = 'all';
  }
  $('rosary-today-banner').textContent = L(
    `Aujourd'hui (${todayGroup.daysLabel}) : ${todayGroup.title}`,
    `Today (${todayGroup.daysLabel}): ${todayGroup.title}`,
    `Hoy (${todayGroup.daysLabel}): ${todayGroup.title}`,
    lang
  );

  const counterGroup = state.rosaryFilter === 'all'
    ? todayGroup
    : (activeGroups.find((g) => g.key === state.rosaryFilter) || todayGroup);
  renderInteractiveRosaryCounter($('rosary-interactive-host'), counterGroup, lang);

  document.querySelectorAll('[data-rosary-cycle]').forEach((btn) => {
    const isAct = btn.dataset.rosaryCycle === cycleMode;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });

  document.querySelectorAll('.rosary-pill').forEach((btn) => {
    const k = btn.dataset.rosaryFilter;
    if (k === 'lumineux') {
      btn.classList.toggle('hidden', cycleMode === 'trad');
    }
    const isAct = k === state.rosaryFilter;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
    btn.classList.toggle('is-today-pill', k === todayGroup.key);
  });

  const groupsToShow = state.rosaryFilter === 'all'
    ? activeGroups
    : activeGroups.filter((g) => g.key === state.rosaryFilter);

  const container = $('rosary-groups-container');
  container.replaceChildren();

  for (const group of groupsToShow) {
    const card = document.createElement('article');
    card.className = 'prayer-sheet rosary-group-card';

    const head = document.createElement('div');
    head.className = 'rosary-group-head';

    const title = document.createElement('h2');
    title.className = 'prayer-h1 rosary-group-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${group.roman} ${group.title}`;
    title.appendChild(titleSpan);
    head.appendChild(title);

    const badges = document.createElement('div');
    badges.className = 'rosary-group-badges';

    const daysBadge = document.createElement('span');
    daysBadge.className = 'rosary-days-badge';
    daysBadge.textContent = group.daysLabel;
    badges.appendChild(daysBadge);

    if (group.key === todayGroup.key) {
      const todayBadge = document.createElement('span');
      todayBadge.className = 'badge-novena';
      todayBadge.textContent = L("Aujourd'hui", 'Today', 'Hoy', lang);
      badges.appendChild(todayBadge);
    }

    head.appendChild(badges);
    card.appendChild(head);

    for (const m of group.mysteries) {
      const item = document.createElement('div');
      item.className = 'rosary-mystery-item';

      const mHead = document.createElement('div');
      mHead.className = 'rosary-mystery-head';

      const mTitle = document.createElement('h3');
      mTitle.className = 'prayer-h2 rosary-mystery-title';
      const mSpan = document.createElement('span');
      mSpan.textContent = `${m.number}) ${m.title}`;
      mTitle.appendChild(mSpan);
      mHead.appendChild(mTitle);

      const refPill = document.createElement('button');
      refPill.type = 'button';
      refPill.className = 'rosary-ref-pill rosary-ref-btn';
      refPill.textContent = m.ref;
      refPill.title = L(`Lire ${m.ref} dans la Sainte Bible`, `Read ${m.ref} in the Holy Bible`, `Leer ${m.ref} en la Santa Biblia`, lang);
      refPill.setAttribute('aria-label', L(`Lire ${m.ref} dans la Sainte Bible`, `Read ${m.ref} in the Holy Bible`, `Leer ${m.ref} en la Santa Biblia`, lang));
      refPill.addEventListener('click', () => {
        openGuidedResource({ type: 'bible', ref: m.ref }, { view: 'rosary', label: t('nav.rosary', null, lang) });
      });
      mHead.appendChild(refPill);

      item.appendChild(mHead);

      const fruitP = document.createElement('p');
      fruitP.className = 'rosary-fruit';
      fruitP.textContent = L(`Fruit du mystère : ${m.fruit}`, `Fruit of the mystery: ${m.fruit}`, `Fruto del misterio: ${m.fruit}`, lang);
      item.appendChild(fruitP);

      const medP = document.createElement('p');
      medP.className = 'prayer-body rosary-meditation';
      medP.textContent = m.meditation;
      item.appendChild(medP);

      card.appendChild(item);
    }

    container.appendChild(card);
  }

  // Prières du chapelet dans l'accordéon (FR / Bilingue / Latin + Oraison finale du Rosaire)
  const prayersBody = $('rosary-prayers-body');
  const prLangMode = getRosaryPrayersLangMode();
  const locPrayers = typeof getRosaryPrayers === 'function' ? getRosaryPrayers(lang) : ROSARY_PRAYERS;
  const isLocalizedLoaded = lang === 'fr' || locPrayers !== ROSARY_PRAYERS;
  const renderKey = `${lang}:${prLangMode}:${isLocalizedLoaded ? '1' : '0'}`;
  if (prayersBody && prayersBody.dataset.renderKey !== renderKey) {
    prayersBody.dataset.renderKey = renderKey;
    const latPrayers = Array.isArray(ROSARY_PRAYERS_LATIN) ? ROSARY_PRAYERS_LATIN : [];
    const closingOratio = typeof getRosaryClosingOratio === 'function' ? getRosaryClosingOratio(lang) : null;
    const frag = document.createDocumentFragment();

    const modeBar = document.createElement('div');
    modeBar.className = 'missal-lang-switch rosary-lang-switch';
    for (const opt of [
      { id: 'fr', label: L('Français', 'English', 'Español', lang) },
      { id: 'bi', label: L('Bilingue', 'Bilingual', 'Bilingüe', lang) },
      { id: 'la', label: L('Latin', 'Latin', 'Latín', lang) }
    ]) {
      const mb = document.createElement('button');
      mb.type = 'button';
      mb.className = `pill-btn${prLangMode === opt.id ? ' active' : ''}`;
      mb.dataset.rosaryLangMode = opt.id;
      mb.textContent = opt.label;
      mb.addEventListener('click', () => {
        try { localStorage.setItem(ROSARY_PRAYERS_LANG_KEY, opt.id); } catch { /* ignoré */ }
        renderRosaryView();
      });
      modeBar.appendChild(mb);
    }
    frag.appendChild(modeBar);

    const appendLines = (pEl, txt) => {
      String(txt || '').split('\n').forEach((line, idx) => {
        if (idx > 0) pEl.appendChild(document.createElement('br'));
        pEl.appendChild(document.createTextNode(line));
      });
    };

    locPrayers.forEach((pr, idx) => {
      const lat = latPrayers[idx] || null;
      const block = document.createElement('div');
      block.className = 'rosary-prayer-block';
      const h4 = document.createElement('h4');
      h4.textContent = prLangMode === 'la' && lat ? lat.title : pr.title;
      block.appendChild(h4);
      if (prLangMode === 'bi' && lat) {
        const grid = document.createElement('div');
        grid.className = 'missal-bilingual-grid';
        const p1 = document.createElement('p');
        appendLines(p1, pr.text);
        const p2 = document.createElement('p');
        p2.className = 'missal-col-latin';
        appendLines(p2, lat.text);
        grid.append(p1, p2);
        block.appendChild(grid);
      } else {
        const p = document.createElement('p');
        if (prLangMode === 'la') p.className = 'missal-col-latin';
        appendLines(p, prLangMode === 'la' && lat ? lat.text : pr.text);
        block.appendChild(p);
      }
      frag.appendChild(block);
    });

    if (closingOratio) {
      const block = document.createElement('div');
      block.className = 'rosary-prayer-block';
      const h4 = document.createElement('h4');
      h4.textContent = prLangMode === 'la' ? 'Oratio finalis Rosarii' : closingOratio.title;
      block.appendChild(h4);
      if (prLangMode === 'bi') {
        const grid = document.createElement('div');
        grid.className = 'missal-bilingual-grid';
        const p1 = document.createElement('p');
        appendLines(p1, closingOratio.fr);
        const p2 = document.createElement('p');
        p2.className = 'missal-col-latin';
        appendLines(p2, closingOratio.la);
        grid.append(p1, p2);
        block.appendChild(grid);
      } else {
        const p = document.createElement('p');
        if (prLangMode === 'la') p.className = 'missal-col-latin';
        appendLines(p, prLangMode === 'la' ? closingOratio.la : closingOratio.fr);
        block.appendChild(p);
      }
      frag.appendChild(block);
    }

    prayersBody.replaceChildren(frag);
  }
}

/* =========================================================
   SAUVEGARDE / RESTAURATION JSON
   ========================================================= */
async function handleExportBackup() {
  try {
    const data = await exportBackupData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const fileName = `ma-priere-sauvegarde-${todayIso()}.json`;
    const file = new File([blob], fileName, { type: 'application/json' });

    if (isMobileShareContext() && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: L('Sauvegarde Ma prière quotidienne', 'My Daily Prayer Backup', 'Copia de seguridad Mi oración diaria'), files: [file] });
        await refreshBackupWitness();
        showToast(L('Sauvegarde exportée ✓', 'Backup exported ✓', 'Copia exportada ✓'));
        return;
      } catch (shareErr) {
        if (shareErr?.name === 'AbortError') return;
        // Fallback téléchargement classique
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    await refreshBackupWitness();
    showToast(L('Sauvegarde exportée ✓', 'Backup exported ✓', 'Copia exportada ✓'));
  } catch {
    showToast(L("Erreur lors de l'export.", 'Export failed.', 'Error al exportar.'));
  }
}

async function handleImportBackup(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    await importBackupData(data);
    await reloadData({ sync: true });
    closeAllSheets();
    showToast(L('Sauvegarde importée ✓', 'Backup imported ✓', 'Copia importada ✓'));
  } catch {
    showToast(L('Fichier de sauvegarde invalide.', 'Invalid backup file.', 'Archivo de copia inválido.'));
  }
}

/* =========================================================
   SAUVEGARDE AUTOMATIQUE À LA FERMETURE / ARRIÈRE-PLAN
   ========================================================= */
async function flushAndSyncOnLeave() {
  clearTimeout(autoSaveEditTimer);
  clearTimeout(syncDebounceTimer);
  if (state.editingPrayer && state.currentPrayerId) {
    try {
      await saveEditedPrayer({ exitEdit: false, silent: true });
    } catch {
      // Ignoré
    }
  }
  syncWithServer({ keepalive: true, onStatus: setSyncStatus });
}

/* =========================================================
   INITIALISATION & ÉVÉNEMENTS
   ========================================================= */
function bindEvents() {
  window.addEventListener('online', async () => {
    flushFeedbackQueue().catch(() => {});
    if (!isSignedIn()) {
      setSyncStatus('local');
      return;
    }
    setSyncStatus('syncing');
    const res = await syncWithServer({ onStatus: setSyncStatus });
    if (res?.ok && !res.skipped) await refreshFromDbOnly();
  });
  window.addEventListener('offline', () => setSyncStatus('offline'));

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMqChange = () => {
      if (state.themeMode === 'auto') applyTheme();
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMqChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onMqChange);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAndSyncOnLeave();
    } else if (document.visibilityState === 'visible' && navigator.onLine) {
      applyLiturgicalSeason();
      flushFeedbackQueue().catch(() => {});
      if (isSignedIn()) {
        syncWithServer({ pullOnly: true, onStatus: setSyncStatus }).then((r) => {
          if (r?.ok && !r.skipped) refreshFromDbOnly();
        });
      }
    }
  });
  window.addEventListener('pagehide', () => flushAndSyncOnLeave());
  window.addEventListener('beforeunload', () => flushAndSyncOnLeave());

  $('sync-status-btn').addEventListener('click', openAccountModal);

  $('btn-install-app-home')?.addEventListener('click', promptInstallApplication);
  $('btn-info-install-app')?.addEventListener('click', promptInstallApplication);
  $('btn-open-feedback')?.addEventListener('click', openFeedbackModal);
  $('btn-share-app')?.addEventListener('click', shareApplication);
  $('btn-info-share-app')?.addEventListener('click', shareApplication);
  $('btn-replay-tour')?.addEventListener('click', () => {
    closeAllSheets({ keepModalHistory: true });
    openGuidedTourModal();
  });
  $('btn-welcome-add-prayer')?.addEventListener('click', () => openSheet('sheet-add'));
  $('btn-welcome-classics')?.addEventListener('click', () => openClassicLibraryModal());
  $('btn-open-all-tools')?.addEventListener('click', openAllToolsDrawer);
  $('btn-open-personalize-home')?.addEventListener('click', () => openSettingsSubPage('personalize'));
  $('btn-home-customize-modules')?.addEventListener('click', () => openSettingsSubPage('personalize'));
  $('btn-settings-open-account')?.addEventListener('click', () => {
    openAccountModal();
  });
  $('btn-reset-nav-bar')?.addEventListener('click', () => {
    resetNavBarItems();
    safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
    renderNavigationAndHomeGrid();
    renderNavCustomizerPanel();
    scheduleServerSync();
    showToast(L('Barre du bas rétablie par défaut ✓', 'Bottom bar reset to defaults ✓', 'Barra inferior restablecida por defecto ✓'));
  });
  document.querySelectorAll('#settings-theme-switch [data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => setThemeMode(btn.dataset.themeChoice, { announce: true }));
  });
  $('btn-settings-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-settings-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  document.querySelectorAll('#settings-missal-lang-switch [data-settings-missal-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = btn.dataset.settingsMissalLang;
      if (lang !== 'fr' && lang !== 'bi' && lang !== 'la') return;
      safeLsSet('mpq_missal_lang_mode', lang);
      safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
      syncRiteAndWakeLockSettingsUi();
      window.dispatchEvent(new CustomEvent('mpq:missal-lang-changed', { detail: lang }));
      scheduleServerSync();
      const labels = {
        fr: L('Français', 'Vernacular', 'Lengua vernácula'),
        bi: L('Bilingue (FR / Latin)', 'Bilingual', 'Bilingüe'),
        la: L('Latin', 'Latin', 'Latín')
      };
      showToast(`${L('Lectures du jour', 'Daily readings', 'Lecturas del día')} : ${labels[lang]} ✓`);
    });
  });
  $('toggle-breviary-tutoiement')?.addEventListener('change', (e) => {
    const on = Boolean(e.currentTarget.checked);
    setBreviaryTutoiementEnabled(on);
    safeLsSet(SETTINGS_UPDATED_KEY, Date.now());
    window.dispatchEvent(new CustomEvent('mpq:breviary-tutoiement-changed', { detail: on }));
    scheduleServerSync();
    showToast(on
      ? L('Tutoiement activé dans les Offices des Heures uniquement ✓', 'Informal “tu” enabled in the Divine Office only ✓', 'Tuteo activado solo en el Oficio divino ✓')
      : L('Vouvoiement rétabli dans les Offices des Heures ✓', 'Formal address restored in the Divine Office ✓', 'Tratamiento formal restablecido en el Oficio divino ✓'));
  });
  $('btn-library-back')?.addEventListener('click', () => {
    popAppHistoryOrFallback(() => {
      const y = getSavedScrollForRoute('list', state.activeTab || 'home');
      showView('list', { skipHistory: true, restoreScrollY: y });
      renderList();
      restoreScrollPosition(y);
      replaceAppHistory();
    });
  });
  $('btn-bible-back')?.addEventListener('click', () => {
    if (bibleModuleRef) return;
    popAppHistoryOrFallback(() => {
      if (getActiveLibraryModules().length > 1) {
        openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
      } else {
        const y = getSavedScrollForRoute('list', state.activeTab || 'home');
        showView('list', { skipHistory: true, restoreScrollY: y });
        renderList();
        restoreScrollPosition(y);
      }
      replaceAppHistory();
    });
  });
  $('btn-library-manage-modules')?.addEventListener('click', openModulesSettings);
  document.querySelectorAll('[data-open-bookmarks="1"]').forEach((btn) => {
    btn.addEventListener('click', openBookmarksSheet);
  });
  initBookmarkRibbonObservers();
  // Lier uniformément TOUS les boutons « Écran allumé » (prières, PDF, photos, neuvaines, intentions, chapelet, lectures…)
  document.querySelectorAll('[data-wake-lock]').forEach((btn) => {
    btn.addEventListener('click', toggleWakeLock);
  });
  $('today-saint-btn')?.addEventListener('click', () => openMissalPage());
  document.querySelectorAll('#settings-rite-switch [data-liturgical-rite]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyLiturgicalRiteChoice(btn.dataset.liturgicalRite);
    });
  });
  $('toggle-auto-wake-lock')?.addEventListener('change', (e) => {
    const on = Boolean(e.currentTarget.checked);
    setAutoWakeLockEnabled(on);
    if (on && READING_AND_PRAYER_VIEWS.has(currentViewName)) {
      enableWakeLockQuietly();
    } else if (!on) {
      releaseWakeLock();
    }
    showToast(on
      ? L('Écran maintenu allumé automatiquement dans les lectures ✓', 'Screen automatically stays awake while reading ✓', 'La pantalla permanecerá encendida automáticamente al leer ✓')
      : L('Maintien automatique de l’écran désactivé', 'Auto screen wake lock disabled', 'Mantener pantalla encendida desactivado'));
  });
  syncRiteAndWakeLockSettingsUi();
  $('btn-bible-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-bible-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  $('btn-breviary-timer')?.addEventListener('click', openPrayerTimer);
  $('btn-breviary-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-breviary-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  $('btn-summa-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-summa-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  $('btn-catechism-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-catechism-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  $('btn-imitation-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-imitation-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  $('btn-rosary-font-smaller')?.addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-rosary-font-larger')?.addEventListener('click', () => adjustPrayerFontSize(1));
  window.addEventListener('mpq:open-chants-date', (e) => {
    openChantsView({ initialTab: 'gregorian', initialDateIso: e.detail?.dateIso || '' });
  });
  window.addEventListener('mpq:open-missal-date', (e) => {
    openMissalPage(e.detail?.dateIso || '');
  });
  window.addEventListener('mpq:open-breviary-date', (e) => {
    openBreviaryView({ initialDateIso: e.detail?.dateIso || '' });
  });
  window.addEventListener('mpq:open-quick-intentions', () => {
    openQuickIntentionsSheet();
  });
  $('btn-prayer-timer')?.addEventListener('click', openPrayerTimer);
  $('btn-lp-timer')?.addEventListener('click', openPrayerTimer);
  $('floating-timer-pill')?.addEventListener('click', openPrayerTimer);
  bindGlobalEscapeHandler(() => {
    const infoSheet = $('sheet-info');
    if (infoSheet && !infoSheet.classList.contains('hidden') && getActiveSettingsPage() !== 'root') {
      navigateSettingsPage('root');
      return;
    }
    closeAllSheets();
  });
  $('btn-trigger-offline-precache')?.addEventListener('click', () => {
    triggerOfflineCorpusPrecache({ notify: true });
  });
  const triggerMissalOffline = async (scope) => {
    const monthBtn = $('btn-download-missal-month');
    const yearBtn = $('btn-download-missal-year');
    const statusEl = $('info-missal-offline-status');
    if (monthBtn) monthBtn.disabled = true;
    if (yearBtn) yearBtn.disabled = true;
    try {
      const m = await ensureMissalModule();
      const res = await m.downloadMissalOffline({
        scope,
        dateObj: new Date(),
        onProgress: ({ done, total }) => {
          if (statusEl) {
            const scopeLbl = scope === 'year' ? L('année', 'year', 'año') : L('mois', 'month', 'mes');
            statusEl.textContent = L(
              `Téléchargement Missel 1962 (${scopeLbl}) : ${done} / ${total}…`,
              `Downloading 1962 Missal (${scopeLbl}): ${done} / ${total}…`,
              `Descargando Misal 1962 (${scopeLbl}): ${done} / ${total}…`
            );
          }
        }
      });
      if (statusEl) {
        const scopeLbl = scope === 'year' ? L('l’année', 'the year', 'el año') : L('le mois', 'the month', 'el mes');
        statusEl.textContent = L(
          `Missel 1962 prêt hors ligne ✓ (${res.total} fichiers pour ${scopeLbl}).`,
          `1962 Missal ready offline ✓ (${res.total} files for ${scopeLbl}).`,
          `Misal 1962 listo sin conexión ✓ (${res.total} archivos para ${scopeLbl}).`
        );
      }
      showToast(L('Missel 1962 téléchargé pour le mode avion ✓', '1962 Missal downloaded for airplane mode ✓', 'Misal 1962 descargado para modo avión ✓'));
    } catch {
      if (statusEl) statusEl.textContent = L('Impossible de télécharger le Missel hors connexion pour le moment.', 'Unable to download the Missal offline right now.', 'No se pudo descargar el Misal sin conexión por ahora.');
      showToast(L('Vérifiez votre connexion puis réessayez.', 'Check your connection and try again.', 'Comprueba tu conexión y vuelve a intentarlo.'));
    } finally {
      if (monthBtn) monthBtn.disabled = false;
      if (yearBtn) yearBtn.disabled = false;
    }
  };
  $('btn-download-missal-month')?.addEventListener('click', () => triggerMissalOffline('month'));
  $('btn-download-missal-year')?.addEventListener('click', () => triggerMissalOffline('year'));

  $('btn-header-search')?.addEventListener('click', () => {
    switchMainTab('home');
    requestAnimationFrame(() => $('home-search-input')?.focus());
  });
  $('btn-home-open-carnet')?.addEventListener('click', () => {
    switchMainTab('carnet');
  });

  // Recherche globale plein texte sur la page d'accueil (2 + Phase G : récentes, filtres, raccourcis clavier)
  const homeSearchEl = $('home-search-input');
  let homeSearchDebounce = null;
  homeSearchEl?.addEventListener('focus', () => {
    if (!homeSearchEl.value.trim()) renderHomeRecentSearchBar({ show: true });
  });
  homeSearchEl?.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== homeSearchEl) renderHomeRecentSearchBar({ show: false });
    }, 160);
  });
  homeSearchEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      homeSearchEl.value = '';
      state.homeSearchQuery = '';
      homeSearchCategory = 'all';
      renderHomeSearchState();
      renderHomeRecentSearchBar({ show: false });
      homeSearchEl.blur();
    }
  });
  homeSearchEl?.addEventListener('input', () => {
    state.homeSearchQuery = homeSearchEl.value;
    homeSearchCategory = 'all';
    clearTimeout(homeSearchDebounce);
    if (!homeSearchEl.value.trim()) {
      renderHomeSearchState();
      renderHomeRecentSearchBar({ show: true });
    } else {
      renderHomeRecentSearchBar({ show: false });
      homeSearchDebounce = setTimeout(renderHomeSearchState, 110);
    }
  });
  $('btn-clear-home-search')?.addEventListener('click', () => {
    if (homeSearchEl) homeSearchEl.value = '';
    state.homeSearchQuery = '';
    homeSearchCategory = 'all';
    renderHomeSearchState();
    renderHomeRecentSearchBar({ show: true });
    homeSearchEl?.focus();
  });

  // Raccourci clavier discret « / » pour ouvrir la recherche depuis l'accueil sur bureau
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable) return;
    if (currentViewName !== 'list' || state.activeTab !== 'home') return;
    if (!$('modal-backdrop')?.classList.contains('hidden') || document.querySelector('.tour-overlay')) return;
    e.preventDefault();
    homeSearchEl?.focus();
  });

  $('btn-toggle-theme').addEventListener('click', cycleTheme);
  $('btn-open-info').addEventListener('click', async () => {
    updateInstallPwaUi();
    syncRiteAndWakeLockSettingsUi();
    renderNavCustomizerPanel();
    await Promise.all([refreshPushUi(), refreshBackupWitness(), renderModulesSettingsPanel()]);
    navigateSettingsPage('root');
    openSheet('sheet-info');
  });

  initIosSettings({
    getRite: () => getLiturgicalRite(),
    getThemeMode: () => state.themeMode,
    getAuthUser: () => getAuthState()?.user || null,
    getSpaceProfileLabel: () => getActiveSpaceProfileLabel(),
    onRenderPersonalize: () => {
      renderPersonalizePanelInSettings();
    },
    onOpenAccount: () => {
      openAccountModal();
    },
    onOpenFeedback: () => {
      openFeedbackModal();
    },
    onOpenAnnouncements: () => {
      closeAllSheets({ keepModalHistory: true });
      openAnnouncementsSheet({ force: true });
    },
    onLangChanged: () => {
      try { localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now())); } catch {}
      scheduleServerSync();
      showToast(t('settings.langSaved'));
    },
    onAudioTimbreChanged: (timbreId) => {
      chantsModuleRef?.setChantsAudioTimbre?.(timbreId);
      try { localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now())); } catch {}
      scheduleServerSync();
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    classicSearchListCache = null;
    classicSearchListLang = '';
    missalSearchCalCache = null;
    missalSearchCalCacheKey = '';
    laPriereSearchIndex = null;
    applyI18nToDom(document);
    syncDocumentTitle();
    populateFolderSelects();
    syncRiteAndWakeLockSettingsUi();
    updateWakeLockButtons();
    updateInstallPwaUi();
    setSyncStatus(state.syncStatus);
    applyLiturgicalSeason();
    renderNavigationAndHomeGrid();
    renderNavCustomizerPanel();
    renderList();
    refreshBackupWitness();
    refreshIosSettingsSummaryValues();
    if (!$('view-library')?.classList.contains('hidden')) renderLibraryHubView();
    if (!$('view-intentions')?.classList.contains('hidden')) renderIntentionsView();
    if (!$('view-rosary')?.classList.contains('hidden')) renderRosaryView();
    if (!$('view-prayer')?.classList.contains('hidden') && !state.editingPrayer && state.currentPrayerId) renderCurrentPrayer();
    if (!$('view-novena')?.classList.contains('hidden') && state.currentNovenaId) renderCurrentNovena();
    if (!$('sheet-info')?.classList.contains('hidden')) {
      renderModulesSettingsPanel();
      renderPersonalizePanelInSettings();
      refreshPushUi();
    }
  });
  $('modal-backdrop').addEventListener('click', closeAllSheets);
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => btn.addEventListener('click', closeAllSheets));

  // Recherche instantanée dans le Carnet + plein texte global (debounced 150 ms)
  const searchEl = $('search-input');
  let carnetSearchTimer = null;
  searchEl.addEventListener('input', () => {
    state.searchQuery = searchEl.value;
    $('btn-clear-search').classList.toggle('hidden', !searchEl.value);
    clearTimeout(carnetSearchTimer);
    if (!searchEl.value.trim()) {
      renderList();
      return;
    }
    carnetSearchTimer = setTimeout(() => {
      renderList();
    }, 150);
  });
  $('btn-clear-search').addEventListener('click', () => {
    clearTimeout(carnetSearchTimer);
    searchEl.value = '';
    state.searchQuery = '';
    $('btn-clear-search').classList.add('hidden');
    renderList();
    searchEl.focus();
  });

  // Filtres rétractables Carnet (fermés par défaut · 3.3)
  $('btn-toggle-carnet-filters')?.addEventListener('click', () => {
    const panel = $('carnet-filter-panel');
    const btn = $('btn-toggle-carnet-filters');
    if (!panel || !btn) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
  });

  // Sélection multiple Carnet pour export PDF & partage (5.1)
  $('btn-carnet-select-mode')?.addEventListener('click', () => {
    state.carnetSelectMode = !state.carnetSelectMode;
    if (!state.carnetSelectMode) state.selectedPrayerIds.clear();
    syncCarnetShareBarUi();
    renderPrayersList();
  });
  $('btn-carnet-select-cancel')?.addEventListener('click', () => {
    state.carnetSelectMode = false;
    state.selectedPrayerIds.clear();
    syncCarnetShareBarUi();
    renderPrayersList();
  });
  $('btn-carnet-export-selected-pdf')?.addEventListener('click', async () => {
    const selected = state.prayers.filter((p) => state.selectedPrayerIds.has(p.id) && p.type === 'text');
    if (selected.length === 0) {
      showToast(L('Sélectionnez au moins une prière texte.', 'Select at least one text prayer.', 'Selecciona al menos una oración de texto.'));
      return;
    }
    const mod = await loadPrayerShare();
    await mod.exportPrayersToPdf(selected, { shareIfSupported: false, showToast });
    state.carnetSelectMode = false;
    state.selectedPrayerIds.clear();
    syncCarnetShareBarUi();
    renderPrayersList();
  });
  $('btn-carnet-share-selected-link')?.addEventListener('click', () => {
    const selected = state.prayers.filter((p) => state.selectedPrayerIds.has(p.id) && p.type === 'text');
    if (selected.length === 0) {
      showToast(L('Sélectionnez au moins une prière texte.', 'Select at least one text prayer.', 'Selecciona al menos una oración de texto.'));
      return;
    }
    openSharePrayerSheet(selected);
  });

  // Partage / Export PDF depuis le détail d'une prière (5.1)
  $('btn-prayer-share')?.addEventListener('click', async () => {
    const p = await getPrayer(state.currentPrayerId);
    if (!p) return;
    openSharePrayerSheet([p]);
  });

  // Barre de navigation fixe en bas + bulle interactive iOS 27 (boutons rendus dynamiquement)
  initLiquidGlassTabBubble();

  // Filtres Prières
  document.querySelectorAll('#panel-prayers .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filterType = btn.dataset.filter;
      syncFilterPillsActive();
      const filterBadge = $('carnet-filter-active-badge');
      if (filterBadge) filterBadge.classList.toggle('hidden', state.filterType === 'all');
      renderPrayersList();
    });
  });

  // Filtres rétractables Chapelet (fermés par défaut · 3.3)
  $('btn-toggle-rosary-filters')?.addEventListener('click', () => {
    const drawer = $('rosary-filter-drawer');
    const btn = $('btn-toggle-rosary-filters');
    if (!drawer || !btn) return;
    const willOpen = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
  });

  // Mes intentions
  $('btn-intentions-back').addEventListener('click', () => {
    if (consumePendingReturn()) return;
    popAppHistoryOrFallback(() => {
      const y = getSavedScrollForRoute('list', state.activeTab || 'home');
      showView('list', { skipHistory: true, restoreScrollY: y });
      renderList();
      restoreScrollPosition(y);
      replaceAppHistory();
    });
  });
  $('intention-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    const input = $('intention-quick-input');
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (await addIntentionText(input.value)) {
        input.value = '';
      } else {
        showToast(L("Écrivez votre intention avant de l'ajouter.", 'Write your intention before adding it.', 'Escribe tu intención antes de añadirla.'));
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
  $('btn-intentions-export').addEventListener('click', exportIntentionsFile);

  // Tiroir intentions rapides en lecture
  $('btn-prayer-quick-intentions').addEventListener('click', openQuickIntentionsSheet);
  $('quick-intention-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    const input = $('quick-intention-input');
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (await addIntentionText(input.value)) {
        input.value = '';
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Mystères du chapelet & Recueil de prières (en bas du Carnet)
  $('btn-open-treasury')?.addEventListener('click', () => openClassicLibraryModal());
  $('btn-rosary-back').addEventListener('click', () => {
    if (consumePendingReturn()) return;
    const y = getSavedScrollForRoute('list', 'home');
    switchMainTab('home', { skipHistory: true, restoreScrollY: y });
    replaceAppHistory();
  });
  $('btn-rosary-today').addEventListener('click', () => {
    const today = getTodayRosarySummary();
    state.rosaryFilter = today.key;
    $('rosary-filter-active-badge')?.classList.remove('hidden');
    renderRosaryView();
    showToast(`${today.title} (${today.daysLabel})`);
  });
  document.querySelectorAll('.rosary-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rosaryFilter = btn.dataset.rosaryFilter;
      $('rosary-filter-active-badge')?.classList.toggle('hidden', state.rosaryFilter === 'all');
      renderRosaryView();
    });
  });
  document.querySelectorAll('[data-rosary-cycle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mod = await loadRosary();
      mod.setRosaryCycleMode(btn.dataset.rosaryCycle);
      try {
        localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now()));
      } catch {
        // Ignoré
      }
      renderList();
      await renderRosaryView();
      scheduleServerSync();
    });
  });
  window.addEventListener('mpq:missal-lang-changed', (ev) => {
    try {
      localStorage.setItem(SETTINGS_UPDATED_KEY, String(Date.now()));
    } catch {
      // Ignoré
    }
    const mode = ev?.detail;
    if (mode) {
      document.querySelectorAll('#settings-missal-lang-switch .segment-btn').forEach((b) => {
        const active = b.dataset.missalLang === mode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }
    scheduleServerSync();
  });
  window.addEventListener('mpq:settings-local-changed', () => {
    scheduleServerSync();
  });

  // Action Sheet ajout & Loupe 🔍 flottante (V21)
  $('btn-add-menu')?.addEventListener('click', () => openSheet('sheet-add'));
  $('btn-global-search-fab')?.addEventListener('click', async () => {
    await switchMainTab('home');
    const wrap = $('home-search-wrap');
    const inp = $('home-search-input');
    if (wrap) wrap.classList.remove('hidden');
    requestAnimationFrame(() => {
      inp?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inp?.focus();
    });
  });

  // Onglets pilules du hub Mes prières (2C Bento)
  document.querySelectorAll('#mp-hub-chips .mp-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const target = chip.dataset.mpTab;
      if (target === 'intentions') {
        openIntentionsView();
        return;
      }
      mpHubTab = target || 'overview';
      renderList();
    });
  });

  // Mini-lecteur flottant Apple Music (écoute les événements de lecture des chants, 0 bouton imbriqué WCAG)
  const gmpEl = $('global-chant-miniplayer');
  const gmpOpenBtn = $('gmp-open-btn');
  const gmpToggleBtn = $('gmp-toggle-btn');
  const gmpIcon = gmpEl?.querySelector('.gmp-icon');
  if (gmpIcon) gmpIcon.replaceChildren(createAppIconSvg('chants', 18, { strokeWidth: 1.7 }));
  window.addEventListener('mpq:chant-now-playing', (ev) => {
    const detail = ev.detail || null;
    lastChantMiniState = detail;
    if (!gmpEl) return;
    if (!detail || !detail.title || currentViewName === 'chants') {
      gmpEl.classList.add('hidden');
      return;
    }
    const tEl = $('gmp-title');
    const sEl = $('gmp-sub');
    if (tEl) tEl.textContent = detail.title;
    if (sEl) sEl.textContent = detail.subtitle || '';
    if (gmpToggleBtn) {
      gmpToggleBtn.textContent = detail.playing ? '❚❚' : '▶';
      gmpToggleBtn.setAttribute('aria-label', detail.playing ? L('Mettre en pause', 'Pause', 'Pausar') : L('Reprendre la lecture', 'Resume playback', 'Reanudar'));
    }
    gmpEl.classList.remove('hidden');
  });
  gmpToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const eng = chantsModuleRef?.getChantsAudioEngine?.();
    if (eng) {
      if (lastChantMiniState?.playing) eng.pause?.();
      else eng.play?.();
    }
  });
  gmpOpenBtn?.addEventListener('click', () => {
    openChantsView();
  });
  $('act-cancel-add').addEventListener('click', closeAllSheets);
  $('act-new-text-prayer').addEventListener('click', () => {
    closeAllSheets({ keepModalHistory: true });
    createNewTextPrayer();
  });
  $('act-classic-prayers')?.addEventListener('click', () => openClassicLibraryModal());
  $('act-new-pdf-prayer').addEventListener('click', openPdfImportSheet);
  $('act-new-photo-prayer').addEventListener('click', openPhotoImportSheet);
  $('act-new-novena').addEventListener('click', () => openNovenaSheet());
  $('act-new-intention').addEventListener('click', () => {
    closeAllSheets({ keepModalHistory: true });
    openIntentionsView();
    $('intention-quick-input').focus();
  });
  $('btn-empty-new-novena').addEventListener('click', () => openNovenaSheet());

  // Import PDF
  $('pdf-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_PDF_IMPORT_BYTES) {
        e.target.value = '';
        showToast(L('Ce PDF dépasse la limite de 30 Mo.', 'This PDF exceeds the 30 MB limit.', 'Este PDF supera el límite de 30 MB.'));
        $('pdf-file-meta').textContent = L(`Fichier trop volumineux (${formatBytes(file.size)} — maximum 30 Mo).`, `File too large (${formatBytes(file.size)} — max 30 MB).`, `Archivo demasiado grande (${formatBytes(file.size)} — máximo 30 MB).`);
        return;
      }
      if (!$('pdf-title-input').value.trim()) {
        $('pdf-title-input').value = file.name.replace(/\.pdf$/i, '');
      }
      $('pdf-file-meta').textContent = `${file.name} (${formatBytes(file.size)})`;
    }
  });
  $('btn-save-pdf').addEventListener('click', handleSavePdf);

  // Import Photo / Scan
  $('photo-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handlePhotoSelected(file);
  });
  $('btn-save-photo').addEventListener('click', handleSavePhoto);

  // Navigation Vue Prière
  $('btn-prayer-back').addEventListener('click', async () => {
    if (state.editingPrayer) {
      await saveEditedPrayer({ exitEdit: false, silent: true });
      state.editingPrayer = false;
    }
    popAppHistoryOrFallback(async () => {
      if (state.returnView === 'novena' && state.currentNovenaId) {
        const y = getSavedScrollForRoute('novena', state.activeTab, { novenaId: state.currentNovenaId });
        showView('novena', { skipHistory: true, restoreScrollY: y });
        await renderCurrentNovena();
        restoreScrollPosition(y);
      } else {
        const y = getSavedScrollForRoute('list', state.activeTab || 'carnet');
        showView('list', { skipHistory: true, restoreScrollY: y });
        renderList();
        restoreScrollPosition(y);
      }
      replaceAppHistory();
    });
  });

  $('btn-prayer-pin').addEventListener('click', async () => {
    if (state.currentPrayerId) {
      await togglePrayerPinned(state.currentPrayerId);
      await renderCurrentPrayer();
    }
  });

  $('btn-prayer-focus').addEventListener('click', () => setFocusMode(!state.focusMode));
  $('btn-exit-focus').addEventListener('click', () => setFocusMode(false));
  $('prayer-rendered-body').addEventListener('click', () => {
    if (window.getSelection && window.getSelection().toString().length > 0) return;
    if (state.focusMode) setFocusMode(false);
  });

  $('btn-prayer-edit-toggle').addEventListener('click', async () => {
    if (state.editingPrayer) {
      await saveEditedPrayer({ exitEdit: true });
    } else {
      state.editingPrayer = true;
      await renderCurrentPrayer();
    }
  });

  $('edit-prayer-title').addEventListener('input', scheduleAutoSaveEdit);
  $('edit-prayer-folder').addEventListener('change', (e) => {
    handleFolderSelectChange(e.currentTarget, scheduleAutoSaveEdit);
  });
  $('pdf-folder-select')?.addEventListener('change', (e) => handleFolderSelectChange(e.currentTarget));
  $('photo-folder-select')?.addEventListener('change', (e) => handleFolderSelectChange(e.currentTarget));
  $('edit-prayer-content').addEventListener('input', scheduleAutoSaveEdit);

  $('btn-prayer-delete').addEventListener('click', () => {
    if (state.currentPrayerId) confirmAndDeletePrayer(state.currentPrayerId);
  });

  $('btn-prayer-to-novena').addEventListener('click', () => {
    openNovenaSheet({ prefillPrayerId: state.currentPrayerId || '' });
  });

  // Taille police lecture
  $('btn-font-smaller').addEventListener('click', () => adjustPrayerFontSize(-1));
  $('btn-font-larger').addEventListener('click', () => adjustPrayerFontSize(1));

  // Outils mise en page rapide
  document.querySelectorAll('.fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => insertHeadingPrefix(btn.dataset.prefix));
  });

  // Confort de lecture PDF (Zoom, Mode nuit, Aller à la page N)
  $('btn-pdf-zoom-out').addEventListener('click', () => {
    state.pdfScale = Math.max(0.75, +(state.pdfScale - 0.25).toFixed(2));
    renderCurrentPrayer();
  });
  $('btn-pdf-zoom-in').addEventListener('click', () => {
    state.pdfScale = Math.min(2.5, +(state.pdfScale + 0.25).toFixed(2));
    renderCurrentPrayer();
  });
  $('btn-pdf-night')?.addEventListener('click', () => {
    let nextNight = true;
    try {
      nextNight = localStorage.getItem(PDF_NIGHT_KEY) !== '1';
      localStorage.setItem(PDF_NIGHT_KEY, nextNight ? '1' : '0');
    } catch {
      // Ignoré
    }
    $('pdf-pages-container')?.classList.toggle('is-pdf-night', nextNight);
    const btn = $('btn-pdf-night');
    if (btn) {
      btn.classList.toggle('is-active', nextNight);
      btn.setAttribute('aria-pressed', String(nextNight));
    }
    showToast(nextNight
      ? L('Mode nuit PDF activé', 'PDF night mode enabled', 'Modo noche PDF activado')
      : L('Mode normal PDF rétabli', 'Normal PDF mode restored', 'Modo normal PDF restablecido'));
  });
  $('pdf-page-info')?.addEventListener('click', async () => {
    if (currentPdfTotalPages <= 1) return;
    const raw = await uiPrompt({
      title: L('Aller à la page', 'Go to Page', 'Ir a la página'),
      message: L(`Indiquez un numéro de page entre 1 et ${currentPdfTotalPages} :`, `Enter a page number between 1 and ${currentPdfTotalPages}:`, `Indica un número de página entre 1 y ${currentPdfTotalPages}:`),
      placeholder: `1–${currentPdfTotalPages}`,
      initialValue: String(currentPdfPageNum || 1),
      confirmLabel: L('Aller', 'Go', 'Ir'),
      cancelLabel: t('common.cancel'),
      maxLength: 8
    });
    if (raw === null) return;
    const targetPage = Math.max(1, Math.min(currentPdfTotalPages, Math.floor(Number(raw))));
    if (!Number.isFinite(targetPage) || targetPage < 1) return;
    const pdfMod = await loadPdfViewer();
    pdfMod.scrollToPdfPage($('pdf-pages-container'), targetPage);
  });
  $('btn-image-zoom-out').addEventListener('click', () => {
    state.imageScale = Math.max(0.75, +(state.imageScale - 0.25).toFixed(2));
    renderCurrentPrayer();
  });
  $('btn-image-zoom-in').addEventListener('click', () => {
    state.imageScale = Math.min(2.5, +(state.imageScale + 0.25).toFixed(2));
    renderCurrentPrayer();
  });

  // Navigation Vue Neuvaine
  $('btn-novena-back').addEventListener('click', () => {
    popAppHistoryOrFallback(() => {
      const y = getSavedScrollForRoute('list', state.activeTab || 'novenas');
      showView('list', { skipHistory: true, restoreScrollY: y });
      renderList();
      restoreScrollPosition(y);
      replaceAppHistory();
    });
  });
  $('btn-novena-edit').addEventListener('click', async () => {
    const n = await getNovena(state.currentNovenaId);
    if (n) openNovenaSheet({ existingNovena: n });
  });
  $('btn-novena-delete').addEventListener('click', () => {
    if (state.currentNovenaId) confirmAndDeleteNovena(state.currentNovenaId);
  });

  // Web Push iPhone (Neuvaine + Infos)
  $('btn-novena-push-toggle').addEventListener('click', handlePushToggle);
  $('btn-novena-push-test').addEventListener('click', handlePushTest);
  $('btn-info-push-toggle').addEventListener('click', handlePushToggle);
  $('btn-info-push-test').addEventListener('click', handlePushTest);

  // Sauvegarde / Restauration JSON
  $('btn-export-backup').addEventListener('click', handleExportBackup);
  $('btn-import-backup').addEventListener('click', () => $('backup-file-input').click());
  $('backup-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleImportBackup(file);
    e.target.value = '';
  });

  // Formulaire Neuvaine
  document.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('novena-days-input').value = btn.dataset.days;
      syncNovenaSheetFields();
    });
  });
  $('novena-days-input').addEventListener('input', syncNovenaSheetFields);
  $('novena-reminder-enabled').addEventListener('change', syncNovenaSheetFields);
  $('btn-save-novena').addEventListener('click', handleSaveNovena);
}

function updateOfflineCorpusUi(status) {
  const homeNote = $('home-offline-corpus-note');
  const infoText = $('info-offline-corpus-status');
  const texts = status?.textsCount || 66;
  const guides = status?.guidesCount || 10;

  if (status?.ready) {
    if (homeNote) {
      homeNote.textContent = L(
        `Mode hors connexion prêt (${texts} textes + ${guides} guides)`,
        `Offline mode ready (${texts} texts + ${guides} guides)`,
        `Modo sin conexión listo (${texts} textos + ${guides} guías)`
      );
      homeNote.classList.remove('hidden');
    }
    if (infoText) {
      infoText.textContent = L(
        `Prêt pour le mode avion ✓ — L’intégralité de l’application, le lecteur PDF, les ${texts} textes (CEC & saint Thomas) et les ${guides} guides sont en cache local.`,
        `Ready for airplane mode ✓ — The entire app, PDF reader, ${texts} texts (CCC & St. Thomas), and ${guides} guides are cached locally.`,
        `Listo para modo avión ✓ — Toda la aplicación, el lector PDF, los ${texts} textos (CIC y Santo Tomás) y las ${guides} guías están en caché local.`
      );
    }
  } else if (status && typeof status.cached === 'number') {
    if (infoText) {
      infoText.textContent = L(
        `Mise en cache hors connexion : ${status.cached} / ${status.total || 70} ressources prêtes…`,
        `Caching for offline use: ${status.cached} / ${status.total || 70} resources ready…`,
        `Guardando en caché sin conexión: ${status.cached} / ${status.total || 70} recursos listos…`
      );
    }
  }
}

async function triggerOfflineCorpusPrecache({ notify = false } = {}) {
  if (!('serviceWorker' in navigator)) return;
  try {
    const pushMod = await loadPush();
    const reg = await pushMod.getActiveServiceWorkerRegistration(2000);
    const worker = reg?.active || navigator.serviceWorker.controller;
    if (worker) {
      worker.postMessage({ type: 'PRECACHE_OFFLINE_CORPUS' });
      if (notify) showToast(L('Vérification du cache hors connexion en cours…', 'Checking offline cache…', 'Comprobando la caché sin conexión…'));
    }
  } catch {
    // Ignoré
  }
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);
    let userRequestedSwReload = false;

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'OFFLINE_CORPUS_STATUS') {
        updateOfflineCorpusUi(event.data);
      } else if (event.data?.type === 'OPEN_DEEP_LINK') {
        openDeepLinkTarget({ open: event.data.open, id: event.data.id });
      }
    });

    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    // Bandeau discret de mise à jour PWA lorsqu'une nouvelle version est prête (zéro rechargement forcé en pleine prière)
    const showUpdateBanner = (waitingWorker) => {
      const banner = $('pwa-update-banner');
      const btn = $('btn-pwa-reload');
      if (!banner || !btn || !waitingWorker) return;
      banner.classList.remove('hidden');
      btn.onclick = () => {
        btn.disabled = true;
        userRequestedSwReload = true;
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      };
    };
    if (reg.waiting && navigator.serviceWorker.controller) {
      showUpdateBanner(reg.waiting);
    }
    reg.addEventListener('updatefound', () => {
      const inst = reg.installing;
      if (!inst) return;
      inst.addEventListener('statechange', () => {
        if (inst.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(inst);
        }
      });
    });
    let reloadingForSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadControllerAtBoot || !userRequestedSwReload || reloadingForSw) return;
      reloadingForSw = true;
      window.location.reload();
    });

    const worker = reg.active || navigator.serviceWorker.controller;
    if (worker) {
      worker.postMessage({ type: 'GET_OFFLINE_CORPUS_STATUS' });
    }

    // Précaching silencieux des 66 textes + 10 guides APRÈS chargement complet + temps mort (0 impact au boot)
    const scheduleBackgroundPrecache = () => {
      const start = () => {
        setTimeout(() => {
          if (navigator.onLine) {
            triggerOfflineCorpusPrecache({ notify: false });
          }
        }, 2500);
      };
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(start, { timeout: 5000 });
      } else {
        start();
      }
    };

    if (document.readyState === 'complete') {
      scheduleBackgroundPrecache();
    } else {
      window.addEventListener('load', scheduleBackgroundPrecache, { once: true });
    }
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}

async function handlePopStateNavigation(event) {
  if (ignoreNextModalPop) {
    ignoreNextModalPop = false;
    return;
  }
  const mySeq = ++popNavSeq;
  const isStale = () => mySeq !== popNavSeq;
  popStateDepth += 1;
  try {
    const closedModal = dismissAnyTopOverlay();
    const target = event.state && event.state._mpq ? event.state : { view: 'list', tab: 'home', lpDepth: 1 };
    if (closedModal && sameHistoryRoute(target, getHistorySnapshot())) {
      return;
    }
    const savedY = Number.isFinite(target.scrollY) && target.scrollY > 0
      ? target.scrollY
      : (routeScrollMemory.get(routeKeyOf(target)) ?? (Number.isFinite(target.scrollY) ? target.scrollY : 0));

    if (target.view === 'la-priere') {
      pendingGuideReturn = null;
      if (laPriereModuleRef && $('lp-content')?.childElementCount > 0) {
        showView('la-priere', { skipHistory: true, restoreScrollY: savedY });
        laPriereModuleRef.syncLaPriereDepthFromHistory(target.lpDepth || 1);
      } else {
        showView('la-priere', { skipHistory: true, restoreScrollY: savedY });
        if (!laPriereModulePromise) laPriereModulePromise = import('./la-priere.js');
        const mod = await laPriereModulePromise;
        if (isStale()) return;
        laPriereModuleRef = mod;
        const fromHub = getActiveLibraryModules().length > 1;
        await mod.openLaPriere({
          rootBackLabel: fromHub ? L('Bibliothèque', 'Library', 'Biblioteca') : t('nav.home'),
          onExit: () => {
            releaseWakeLock();
            popAppHistoryOrFallback(() => {
              if (getActiveLibraryModules().length > 1) {
                openLibraryHubView({ skipHistory: true, restoreScrollY: getSavedScrollForRoute('library') });
              } else {
                const y = getSavedScrollForRoute('list', state.activeTab || 'home');
                showView('list', { skipHistory: true, restoreScrollY: y });
                renderList();
                restoreScrollPosition(y);
              }
              replaceAppHistory();
            });
          },
          openExternalResource: (res) => openGuidedResource(res, { view: 'la-priere', label: L('Guide', 'Guide', 'Guía') }),
          adjustFontSize: adjustPrayerFontSize,
          enableWakeLock: enableWakeLockQuietly,
          releaseWakeLock,
          onPushHistory: () => pushAppHistory(),
          onReplaceHistory: () => replaceAppHistory(),
          showToast
        });
      }
      if (!isStale() && savedY > 0) restoreScrollPosition(savedY);
    } else if (target.view === 'prayer' && target.prayerId) {
      state.currentPrayerId = target.prayerId;
      showView('prayer', { skipHistory: true, restoreScrollY: savedY });
      await renderCurrentPrayer();
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'novena' && target.novenaId) {
      state.currentNovenaId = target.novenaId;
      showView('novena', { skipHistory: true, restoreScrollY: savedY });
      await renderCurrentNovena();
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'missal') {
      await openMissalPage('', { skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'intentions') {
      showView('intentions', { skipHistory: true, restoreScrollY: savedY });
      renderIntentionsView();
      restoreScrollPosition(savedY);
    } else if (target.view === 'library') {
      openLibraryHubView({ skipHistory: true, restoreScrollY: savedY });
    } else if (target.view === 'bible') {
      await openBibleView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'breviary') {
      await openBreviaryView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'summa') {
      await openSummaView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'catechism') {
      await openCatechismView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'imitation') {
      await openImitationView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'chants') {
      await openChantsView({ skipHistory: true, historySubState: target.subState || null, restoreScrollY: savedY });
      if (!isStale()) restoreScrollPosition(savedY);
    } else if (target.view === 'rosary') {
      state.activeTab = 'rosary';
      await openRosaryView(state.rosaryFilter || 'all', { skipHistory: true });
      if (!isStale()) restoreScrollPosition(savedY);
    } else {
      await switchMainTab(target.tab || 'home', { skipHistory: true, restoreScrollY: savedY });
    }
  } finally {
    popStateDepth = Math.max(0, popStateDepth - 1);
  }
}

window.addEventListener('popstate', (event) => {
  handlePopStateNavigation(event);
});

async function boot() {
  // Protection défensive anti-clickjacking (utile sur GitHub Pages où _headers n'est pas appliqué)
  if (window.top !== window.self) {
    try { window.top.location = window.location.href; } catch { /* iframe cross-origin */ }
  }
  if ('scrollRestoration' in window.history) {
    try { window.history.scrollRestoration = 'manual'; } catch { /* ignoré */ }
  }
  const hasLaunchQuery = Boolean(new URLSearchParams(window.location.search).get('open') || new URLSearchParams(window.location.search).get('chant'));
  if (!hasLaunchQuery) {
    replaceAppHistory({ _mpq: 1, view: 'list', tab: 'home', prayerId: '', novenaId: '', lpDepth: 1, subState: null, scrollY: 0 });
  } else {
    try {
      window.history.replaceState({ _mpq: 1, view: 'list', tab: 'home', prayerId: '', novenaId: '', lpDepth: 1, subState: null, scrollY: 0, _mpqDepth: 0 }, '');
    } catch { /* ignoré */ }
  }
  setLanguage(getLanguage(), { notify: false });
  applyI18nToDom(document);
  applyTheme();
  applyCalmModeToDom();
  applyLiturgicalSeason();
  applyPrayerFontSize();
  updateWakeLockButtons();
  syncModulesHomeUi();
  initPwaInstallPrompt();
  bindEvents();
  await initDbAndSeed();
  await initAuth();

  let lastKnownAuthUserId = getAuthState()?.user?.id || '';
  onAuthChange((nextState) => {
    const nextUserId = nextState?.user?.id || '';
    if (lastKnownAuthUserId && nextUserId !== lastKnownAuthUserId) {
      cleanupStateOnAccountChange().catch(() => {});
    }
    lastKnownAuthUserId = nextUserId;
    setSyncStatus(!navigator.onLine ? 'offline' : (isSignedIn() ? 'idle' : 'local'));
    refreshIosSettingsSummaryValues();
  });
  setSyncStatus(!navigator.onLine ? 'offline' : (isSignedIn() ? 'idle' : 'local'));
  refreshIosSettingsSummaryValues();

  pruneStaleLocalStorage();
  await refreshFromDbOnly();
  requestAnimationFrame(() => positionBottomTabBubble(state.activeTab || 'home', { animate: false }));
  const openedDeepLink = await handleLaunchShortcutQuery();
  const openedSharedPrayer = await checkIncomingSharedPrayers();
  window.addEventListener('hashchange', () => { checkIncomingSharedPrayers(); });
  registerServiceWorker().catch(() => {});

  // Visite guidée sereine lors de la toute première visite (jamais par-dessus un lien partagé ou une partition directe)
  try {
    if (!openedDeepLink && !openedSharedPrayer && localStorage.getItem(TOUR_SEEN_KEY) !== '1') {
      setTimeout(() => {
        const backdropOpen = !$('modal-backdrop')?.classList.contains('hidden');
        const overlayOpen = Boolean(document.querySelector('.tour-overlay'));
        if (!backdropOpen && !overlayOpen && localStorage.getItem(TOUR_SEEN_KEY) !== '1') {
          openGuidedTourModal();
        }
      }, 450);
    }
  } catch {
    // Ignoré
  }

  if (navigator.onLine) {
    trackDailyVisitOnce().catch(() => {});
    flushFeedbackQueue().catch(() => {});
    if (isSignedIn()) {
      const res = await syncWithServer({ pullOnly: true, onStatus: setSyncStatus });
      if (res?.ok && !res.skipped) await refreshFromDbOnly();
    }
    // Afficher automatiquement l'annonce de mise à jour (une seule fois par annonce)
    try {
      if (!openedDeepLink && !openedSharedPrayer && localStorage.getItem(TOUR_SEEN_KEY) === '1') {
        setTimeout(() => {
          const backdropOpen = !$('modal-backdrop')?.classList.contains('hidden');
          const overlayOpen = Boolean(document.querySelector('.tour-overlay'));
          if (!backdropOpen && !overlayOpen) {
            openAnnouncementsSheet({ force: false }).catch(() => {});
          }
        }, 900);
      }
    } catch {
      // Ignoré
    }
  }
}

boot();
