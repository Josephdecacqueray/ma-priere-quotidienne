/* =========================================================
   PERSONNALISATION UNIVERSELLE & ARCHITECTURE D'INFORMATION (V22)
   - 6 profils de départ intelligents adaptés à tous les publics :
     Essentiel & Clarté, Messe & Chapelet, Vie liturgique & Prêtre,
     Étude & Bibliothèque, Chorale & Chant sacré, Tout afficher
   - Contrôle granulaire : Accueil (0–6 raccourcis sans doublon),
     Barre du bas (max 3 + Accueil), Livres & Outils visibles,
     Confort & Clarté (mode aéré / accessibilité cognitive)
   - Tiroir « Tous les outils » : accès en 1 geste à 100 % des
     fonctionnalités même lorsqu'elles sont masquées du quotidien
   - 100 % DOM pur (zéro innerHTML), trilingue FR / EN / ES
   ========================================================= */

import { L, t } from './i18n.js';
import {
  APP_SECTIONS_REGISTRY,
  MAX_CUSTOM_NAV_ITEMS,
  MODULE_REGISTRY,
  getCurrentCanonicalHourInfo,
  getEnabledModules,
  getNavBarItems,
  isSectionAvailable,
  saveEnabledModules,
  saveNavBarItems,
  setModuleEnabled
} from './modules.js';
import { createAppIconSvg } from './modules/app-icons.js';

export const SPACE_PROFILE_KEY = 'mpq_space_profile';
export const HOME_SHORTCUTS_KEY = 'mpq_home_shortcuts';
export const CALM_MODE_KEY = 'mpq_calm_mode';
export const MAX_HOME_SHORTCUTS = 6;

export const HOME_SHORTCUT_CATALOG = Object.freeze([
  {
    id: 'breviary',
    domId: 'btn-open-breviary',
    navSectionId: 'breviary',
    icon: 'breviary',
    accent: 'navy',
    moduleReq: 'breviary',
    get title() { return t('nav.breviary'); },
    get subtitle() { return getCurrentCanonicalHourInfo().shortLabel; },
    get desc() { return L('Prière des Heures (8 Offices)', 'Divine Office (8 Hours)', 'Oficio Divino (8 Horas)'); }
  },
  {
    id: 'missal-complete',
    domId: 'btn-open-missal-complete',
    navSectionId: null,
    icon: 'missal',
    accent: 'gold',
    moduleReq: null,
    get title() { return t('missal.tabComplete'); },
    get subtitle() { return L('71 textes · 1962', '71 texts · 1962', '71 textos · 1962'); },
    get desc() { return L('Ordinaire, sacrements, communion, litanies', 'Ordinary, sacraments, communion, litanies', 'Ordinario, sacramentos, comunión, letanías'); }
  },
  {
    id: 'ardor',
    domId: 'btn-open-ardor-home',
    navSectionId: null,
    icon: 'ardor',
    accent: 'red',
    moduleReq: 'laPriere',
    get title() { return L('Prière guidée', 'Guided Prayer', 'Oración guiada'); },
    get shortTitle() { return 'ARDOR'; },
    get subtitle() { return L('Méthode ARDOR', 'ARDOR method', 'Método ARDOR'); },
    get desc() { return L('Prier pas à pas (10 min à 1 h)', 'Step-by-step prayer (10 min to 1 hr)', 'Orar paso a paso (10 min a 1 h)'); }
  },
  {
    id: 'chants',
    domId: 'btn-open-chants',
    navSectionId: 'chants',
    icon: 'chants',
    accent: 'green',
    moduleReq: 'chants',
    get title() { return L('Chants', 'Chants', 'Cantos'); },
    get subtitle() { return L('Chœurs & Grégorien', 'Choirs & Gregorian', 'Coros y Gregoriano'); },
    get desc() { return L('Grégorien 1962 & 5 653 polyphonies', '1962 Gregorian & 5,653 polyphonies', 'Gregoriano 1962 y 5 653 polifonías'); }
  },
  {
    id: 'rosary',
    domId: 'btn-open-rosary-home',
    navSectionId: 'rosary',
    icon: 'rosary',
    accent: 'gold',
    moduleReq: null,
    get title() { return t('nav.rosary'); },
    get subtitle() { return L('Mystères du jour', 'Today’s mysteries', 'Misterios del día'); },
    get desc() { return L('Rosaire (15) ou cycle à 20 mystères', 'Rosary (15) or 20-mystery cycle', 'Rosario (15) o ciclo de 20 misterios'); }
  },
  {
    id: 'intentions',
    domId: 'btn-open-intentions',
    navSectionId: 'intentions',
    icon: 'intentions',
    accent: 'red',
    moduleReq: null,
    get title() { return L('Intentions', 'Intentions', 'Intenciones'); },
    get subtitle() { return L('Confiées à Dieu', 'Entrusted to God', 'Confiadas a Dios'); },
    get desc() { return L('Famille, proches, malades, merci', 'Family, loved ones, sick, gratitude', 'Familia, seres queridos, enfermos'); }
  },
  {
    id: 'novenas',
    domId: 'btn-open-novenas-home',
    navSectionId: 'novenas',
    icon: 'novenas',
    accent: 'navy',
    moduleReq: null,
    get title() { return t('nav.novenas'); },
    get subtitle() { return L('Suivi & rappels', 'Tracker & alerts', 'Seguimiento'); },
    get desc() { return L('Avancer jour après jour sans oublier', 'Track each day with gentle reminders', 'Seguir cada día con recordatorios'); }
  },
  {
    id: 'carnet',
    domId: 'btn-open-carnet-home',
    navSectionId: 'carnet',
    icon: 'carnet',
    accent: 'navy',
    moduleReq: null,
    get title() { return t('nav.carnet'); },
    get subtitle() { return L('Notes, PDF, photos', 'Notes, PDF, photos', 'Notas, PDF, fotos'); },
    get desc() { return L('Vos prières personnelles hors ligne', 'Your personal offline prayers', 'Tus oraciones personales sin conexión'); }
  },
  {
    id: 'recueil',
    domId: 'btn-open-recueil-home',
    navSectionId: null,
    icon: 'recueil',
    accent: 'gold',
    moduleReq: null,
    get title() { return L('Recueil (239)', 'Treasury (239)', 'Tesoro (239)'); },
    get subtitle() { return L('Prières de saints', 'Saints’ prayers', 'Oraciones de santos'); },
    get desc() { return L('200 prières de saints + 39 classiques', '200 saints’ prayers + 39 classics', '200 oraciones de santos + 39 clásicas'); }
  },
  {
    id: 'bible',
    domId: 'btn-open-bible-home',
    navSectionId: null,
    icon: 'bible',
    accent: 'green',
    moduleReq: 'bible',
    get title() { return L('Sainte Bible', 'Holy Bible', 'Santa Biblia'); },
    get subtitle() { return L('73 livres · AT/NT', '73 books · OT/NT', '73 libros · AT/NT'); },
    get desc() { return L('Texte intégral + Vulgate latine', 'Complete text + Latin Vulgate', 'Texto completo + Vulgata latina'); }
  },
  {
    id: 'catechism',
    domId: 'btn-open-catechism-home',
    navSectionId: null,
    icon: 'catechism',
    accent: 'red',
    moduleReq: 'catechism',
    get title() { return L('Catéchisme', 'Catechism', 'Catecismo'); },
    get subtitle() { return L('CEC · 2 865 §§', 'CCC · 2,865 §§', 'CEC · 2 865 §§'); },
    get desc() { return L('Foi catholique paragraphe par paragraphe', 'Catholic faith paragraph by paragraph', 'Fe católica párrafo a párrafo'); }
  },
  {
    id: 'summa',
    domId: 'btn-open-summa-home',
    navSectionId: null,
    icon: 'summa',
    accent: 'navy',
    moduleReq: 'summa',
    get title() { return L('Somme', 'Summa', 'Suma'); },
    get subtitle() { return L('St Thomas · 613 q.', 'St. Thomas · 613 q.', 'Sto. Tomás · 613 q.'); },
    get desc() { return L('Somme théologique intégrale', 'Complete Summa Theologiae', 'Suma Teológica completa'); }
  },
  {
    id: 'imitation',
    domId: 'btn-open-imitation-home',
    navSectionId: null,
    icon: 'imitation',
    accent: 'gold',
    moduleReq: 'imitation',
    get title() { return L('Imitation', 'Imitation', 'Imitación'); },
    get subtitle() { return L('4 livres · 114 ch.', '4 books · 114 ch.', '4 libros · 114 cap.'); },
    get desc() { return L('L’Imitation de Jésus-Christ', 'The Imitation of Christ', 'La Imitación de Cristo'); }
  }
]);

export const VALID_HOME_SHORTCUT_IDS = HOME_SHORTCUT_CATALOG.map((item) => item.id);

const DEFAULT_HOME_SHORTCUT_ORDER = [
  'breviary',
  'missal-complete',
  'ardor',
  'chants',
  'intentions',
  'novenas',
  'rosary',
  'bible'
];

export const SPACE_PROFILES = Object.freeze([
  {
    id: 'essentiel',
    icon: 'ardor',
    accent: 'gold',
    get label() { return L('Essentiel & Clarté', 'Essential & Clear', 'Esencial y Claro'); },
    get shortLabel() { return L('Essentiel', 'Essential', 'Esencial'); },
    get audience() { return L('Aînés, débutants, simplicité absolue', 'Seniors, newcomers, pure simplicity', 'Mayores, principiantes, calma'); },
    get description() {
      return L(
        'Écran très aéré et texte confortable : Messe du jour, Prières, Chapelet, Intentions et guides simples.',
        'Calm, spacious screen with comfortable text: Daily Mass, Prayers, Rosary, Intentions, and simple guides.',
        'Pantalla muy clara y texto cómodo: Misa del día, Oraciones, Rosario, Intenciones y guías sencillas.'
      );
    },
    modules: { breviary: false, bible: false, laPriere: true, imitation: false, summa: false, catechism: false, chants: false },
    navBarItems: ['carnet', 'rosary', 'intentions'],
    homeShortcuts: ['ardor', 'novenas'],
    calmMode: true
  },
  {
    id: 'messe_chapelet',
    icon: 'rosary',
    accent: 'navy',
    get label() { return L('Messe & Chapelet', 'Mass & Rosary', 'Misa y Rosario'); },
    get shortLabel() { return L('Messe & Chapelet', 'Mass & Rosary', 'Misa y Rosario'); },
    get audience() { return L('Vie quotidienne, familles, couples', 'Daily life, families, couples', 'Vida diaria, familias, parejas'); },
    get description() {
      return L(
        'Messe, Tout le Missel, Chapelet, Carnet personnel, Neuvaines, Bible et Imitation de Jésus-Christ.',
        'Mass, Full Missal, Rosary, personal Notebook, Novenas, Bible, and Imitation of Christ.',
        'Misa, Misal completo, Rosario, Cuaderno personal, Novenas, Biblia e Imitación de Cristo.'
      );
    },
    modules: { breviary: false, bible: true, laPriere: true, imitation: true, summa: false, catechism: false, chants: false },
    navBarItems: ['carnet', 'rosary', 'library'],
    homeShortcuts: ['missal-complete', 'ardor', 'intentions', 'novenas'],
    calmMode: false
  },
  {
    id: 'liturgie',
    icon: 'breviary',
    accent: 'navy',
    get label() { return L('Vie liturgique & Prêtre', 'Liturgical Life & Priest', 'Vida litúrgica y Sacerdote'); },
    get shortLabel() { return L('Vie liturgique', 'Liturgical Life', 'Vida litúrgica'); },
    get audience() { return L('Prêtres, fidèles de l’Office & Messe', 'Priests & daily Divine Office', 'Sacerdotes y Oficio Divino'); },
    get description() {
      return L(
        'Messe, Bréviaire (8 Heures), Tout le Missel (71 textes), Bible, Imitation et Chants sacrés.',
        'Mass, Breviary (8 Hours), Full Missal (71 texts), Bible, Imitation, and Sacred Chants.',
        'Misa, Breviario (8 Horas), Misal completo (71 textos), Biblia, Imitación y Cantos sagrados.'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: false, catechism: false, chants: true },
    navBarItems: ['carnet', 'rosary', 'library'],
    homeShortcuts: ['breviary', 'missal-complete', 'ardor', 'chants'],
    calmMode: false
  },
  {
    id: 'etude',
    icon: 'summa',
    accent: 'red',
    get label() { return L('Étude & Bibliothèque', 'Study & Library', 'Estudio y Biblioteca'); },
    get shortLabel() { return L('Étude & Biblio.', 'Study & Library', 'Estudio'); },
    get audience() { return L('Théologie, catéchèse, lectures profondes', 'Theology, study, deep reading', 'Teología, estudio, lectura'); },
    get description() {
      return L(
        'Accès direct à la Bible (73 livres), au Catéchisme intégral (CEC), à saint Thomas et au Bréviaire.',
        'Direct access to the Bible (73 books), Complete Catechism (CCC), St. Thomas, and Breviary.',
        'Acceso directo a la Biblia (73 libros), Catecismo integral (CEC), Santo Tomás y Breviario.'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: false },
    navBarItems: ['carnet', 'library', 'missal'],
    homeShortcuts: ['bible', 'catechism', 'summa', 'breviary'],
    calmMode: false
  },
  {
    id: 'chorale',
    icon: 'chants',
    accent: 'green',
    get label() { return L('Chorale & Chant sacré', 'Choir & Sacred Music', 'Coro y Canto sagrado'); },
    get shortLabel() { return L('Chorale', 'Choir', 'Coro'); },
    get audience() { return L('Choristes, chefs de chœur, schola', 'Choristers, directors, schola', 'Coristas, directores, schola'); },
    get description() {
      return L(
        'Chants sacrés directement dans la barre du bas (Grégorien 1962 + 5 653 polyphonies SATB), Missel et Heures.',
        'Sacred Chants right in the bottom bar (1962 Gregorian + 5,653 SATB polyphonies), Missal, and Hours.',
        'Cantos sagrados en la barra inferior (Gregoriano 1962 + 5 653 polifonías SATB), Misal y Horas.'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: false, summa: false, catechism: false, chants: true },
    navBarItems: ['chants', 'carnet', 'library'],
    homeShortcuts: ['missal-complete', 'breviary', 'rosary', 'intentions'],
    calmMode: false
  },
  {
    id: 'tout',
    icon: 'allTools',
    accent: 'gold',
    get label() { return L('Tout afficher / Sur mesure', 'Show Everything / Custom', 'Mostrar todo / A medida'); },
    get shortLabel() { return L('Tout afficher', 'Everything', 'Todo'); },
    get audience() { return L('Accès intégral personnalisable', 'Full customizable access', 'Acceso completo a medida'); },
    get description() {
      return L(
        'Tous les modules activés (Bible, Somme, CEC, Bréviaire, Chants, Imitation) prêts à être agencés librement.',
        'All modules enabled (Bible, Summa, CCC, Breviary, Chants, Imitation) ready to customize freely.',
        'Todos los módulos activados (Biblia, Suma, CEC, Breviario, Cantos, Imitación) listos a tu medida.'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: true },
    navBarItems: ['carnet', 'rosary', 'library'],
    homeShortcuts: ['breviary', 'missal-complete', 'ardor', 'chants'],
    calmMode: false
  }
]);

export function isShortcutAvailable(shortcutId, enabledMap = getEnabledModules()) {
  const item = HOME_SHORTCUT_CATALOG.find((s) => s.id === shortcutId);
  if (!item) return false;
  if (!item.moduleReq) return true;
  return Boolean(enabledMap[item.moduleReq]);
}

export function sanitizeHomeShortcuts(raw, enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  const navSet = new Set(navBarItems || []);
  const out = [];
  if (Array.isArray(raw)) {
    for (const id of raw) {
      const item = HOME_SHORTCUT_CATALOG.find((s) => s.id === id);
      if (!item || out.includes(id)) continue;
      if (!isShortcutAvailable(id, enabledMap)) continue;
      if (item.navSectionId && navSet.has(item.navSectionId)) continue;
      out.push(id);
      if (out.length >= MAX_HOME_SHORTCUTS) break;
    }
    return out;
  }
  // Valeurs intelligentes par défaut (jamais de doublon avec la barre du bas ni avec Messe du jour, jamais de module désactivé)
  for (const id of DEFAULT_HOME_SHORTCUT_ORDER) {
    const item = HOME_SHORTCUT_CATALOG.find((s) => s.id === id);
    if (!item || out.includes(id)) continue;
    if (!isShortcutAvailable(id, enabledMap)) continue;
    if (item.navSectionId && navSet.has(item.navSectionId)) continue;
    out.push(id);
    if (out.length >= 4) break;
  }
  return out;
}

export function getHomeShortcuts(enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  try {
    const raw = localStorage.getItem(HOME_SHORTCUTS_KEY);
    if (raw === null) return sanitizeHomeShortcuts(null, enabledMap, navBarItems);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return sanitizeHomeShortcuts(null, enabledMap, navBarItems);
    return sanitizeHomeShortcuts(parsed, enabledMap, navBarItems);
  } catch {
    return sanitizeHomeShortcuts(null, enabledMap, navBarItems);
  }
}

export function saveHomeShortcuts(ids, enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  const clean = sanitizeHomeShortcuts(Array.isArray(ids) ? ids : [], enabledMap, navBarItems);
  try {
    localStorage.setItem(HOME_SHORTCUTS_KEY, JSON.stringify(clean));
  } catch { /* ignoré */ }
  return clean;
}

export function isCalmModeEnabled() {
  try {
    return localStorage.getItem(CALM_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCalmModeEnabled(enabled) {
  const on = Boolean(enabled);
  try {
    localStorage.setItem(CALM_MODE_KEY, on ? '1' : '0');
  } catch { /* ignoré */ }
  applyCalmModeToDom(on);
  return on;
}

export function applyCalmModeToDom(forceVal) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const on = typeof forceVal === 'boolean' ? forceVal : isCalmModeEnabled();
  if (on) document.documentElement.dataset.calm = '1';
  else delete document.documentElement.dataset.calm;
}

export function getSpaceProfileId() {
  try {
    const saved = localStorage.getItem(SPACE_PROFILE_KEY) || '';
    if (SPACE_PROFILES.some((p) => p.id === saved) || saved === 'custom') return saved;
  } catch { /* ignoré */ }
  return detectSpaceProfileId();
}

export function setSpaceProfileId(id) {
  const valid = SPACE_PROFILES.some((p) => p.id === id) ? id : 'custom';
  try {
    localStorage.setItem(SPACE_PROFILE_KEY, valid);
  } catch { /* ignoré */ }
  return valid;
}

export function detectSpaceProfileId(enabledMap = getEnabledModules(), navItems = getNavBarItems(enabledMap)) {
  const homeIds = getHomeShortcuts(enabledMap, navItems);
  const calm = isCalmModeEnabled();
  for (const prof of SPACE_PROFILES) {
    const modsMatch = MODULE_REGISTRY.every((m) => Boolean(enabledMap[m.id]) === Boolean(prof.modules[m.id]));
    const navMatch = navItems.length === prof.navBarItems.length && navItems.every((id, i) => id === prof.navBarItems[i]);
    const homeMatch = homeIds.length === prof.homeShortcuts.length && homeIds.every((id, i) => id === prof.homeShortcuts[i]);
    if (modsMatch && navMatch && homeMatch && calm === Boolean(prof.calmMode)) {
      return prof.id;
    }
  }
  return 'custom';
}

export function getActiveSpaceProfileLabel() {
  const id = getSpaceProfileId();
  const found = SPACE_PROFILES.find((p) => p.id === id);
  return found ? found.shortLabel : L('Sur mesure', 'Custom', 'A medida');
}

export function applySpaceProfile(profileId) {
  const prof = SPACE_PROFILES.find((p) => p.id === profileId);
  if (!prof) return null;
  const savedMods = saveEnabledModules(prof.modules);
  const savedNav = saveNavBarItems(prof.navBarItems);
  saveHomeShortcuts(prof.homeShortcuts, savedMods, savedNav);
  setCalmModeEnabled(Boolean(prof.calmMode));
  setSpaceProfileId(prof.id);
  return prof;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

/* =========================================================
   RENDU DE LA SOUS-PAGE « PERSONNALISER MON ESPACE »
   ========================================================= */
export function renderPersonalizeSpacePanel(container, { onChanged, showToast } = {}) {
  if (!container) return;
  const enabled = getEnabledModules();
  const navItems = getNavBarItems(enabled);
  const navSet = new Set(navItems);
  const homeIds = getHomeShortcuts(enabled, navItems);
  const homeSet = new Set(homeIds);
  const activeProfileId = getSpaceProfileId();
  const calmOn = isCalmModeEnabled();

  const frag = document.createDocumentFragment();

  // 1) Profils de départ intelligents
  const profBlock = el('div', 'info-block pers-block');
  profBlock.appendChild(el('h4', 'pers-section-title', L('1. Choisir un profil tout prêt', '1. Choose a Ready-Made Profile', '1. Elegir un perfil listo')));
  profBlock.appendChild(el('p', 'field-help', L(
    'Un profil règle en un geste votre Accueil, la barre du bas et les livres affichés. Vous pouvez ensuite tout ajuster librement.',
    'One tap configures your Home screen, bottom bar, and visible books. You can freely customize anything afterward.',
    'Un toque configura tu Inicio, la barra inferior y los libros visibles. Después puedes ajustar todo libremente.'
  )));

  const profGrid = el('div', 'pers-profile-grid');
  for (const prof of SPACE_PROFILES) {
    const isSel = activeProfileId === prof.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `pers-profile-card${isSel ? ' is-selected' : ''}`;
    card.dataset.spaceProfile = prof.id;
    card.setAttribute('aria-pressed', String(isSel));

    const head = el('div', 'pers-profile-head');
    const ic = el('span', `pers-ic shortcut-icon-${prof.accent}`);
    ic.setAttribute('aria-hidden', 'true');
    ic.appendChild(createAppIconSvg(prof.icon, 18, { strokeWidth: 1.85 }));
    const titles = el('div', 'pers-profile-titles');
    titles.appendChild(el('strong', 'pers-profile-name', prof.label));
    titles.appendChild(el('span', 'pers-profile-aud', prof.audience));
    const chk = el('span', 'pers-check', isSel ? '✓' : '');
    chk.setAttribute('aria-hidden', 'true');
    head.append(ic, titles, chk);

    card.append(head, el('p', 'pers-profile-desc', prof.description));
    card.addEventListener('click', () => {
      applySpaceProfile(prof.id);
      onChanged?.();
      renderPersonalizeSpacePanel(container, { onChanged, showToast });
      showToast?.(L(`Profil « ${prof.shortLabel} » appliqué ✓`, `“${prof.shortLabel}” profile applied ✓`, `Perfil «${prof.shortLabel}» aplicado ✓`));
    });
    profGrid.appendChild(card);
  }
  profBlock.appendChild(profGrid);
  frag.appendChild(profBlock);

  // 2) Confort & Clarté cognitive
  const calmBlock = el('div', 'info-block pers-block');
  calmBlock.appendChild(el('h4', 'pers-section-title', L('2. Confort de lecture & Clarté', '2. Reading Comfort & Clarity', '2. Comodidad y Claridad')));
  const calmRow = el('div', 'toggle-row pers-calm-row');
  const calmLabelWrap = el('label', 'pers-calm-label');
  calmLabelWrap.setAttribute('for', 'toggle-pers-calm-mode');
  calmLabelWrap.appendChild(el('strong', '', L('Affichage simplifié et plus aéré', 'Simplified & spacious layout', 'Vista simplificada y más amplia')));
  calmLabelWrap.appendChild(el('span', 'field-help', L(
    'Boutons plus grands, espacements généreux et contraste renforcé pour prier sans effort.',
    'Larger tap targets, generous spacing, and crisp contrast for effortless daily prayer.',
    'Botones más grandes, espacios generosos y alto contraste para rezar sin esfuerzo.'
  )));
  const calmInput = document.createElement('input');
  calmInput.id = 'toggle-pers-calm-mode';
  calmInput.type = 'checkbox';
  calmInput.className = 'ios-switch';
  calmInput.checked = calmOn;
  calmInput.addEventListener('change', () => {
    setCalmModeEnabled(calmInput.checked);
    setSpaceProfileId(detectSpaceProfileId());
    onChanged?.();
    renderPersonalizeSpacePanel(container, { onChanged, showToast });
    showToast?.(calmInput.checked
      ? L('Affichage simplifié et aéré activé ✓', 'Spacious layout enabled ✓', 'Vista simplificada activada ✓')
      : L('Affichage standard rétabli ✓', 'Standard layout restored ✓', 'Vista estándar restablecida ✓'));
  });
  calmRow.append(calmLabelWrap, calmInput);
  calmBlock.appendChild(calmRow);
  frag.appendChild(calmBlock);

  // 3) Choisir les raccourcis mis en avant sur l'Accueil (0 à 6)
  const homeBlock = el('div', 'info-block pers-block');
  homeBlock.appendChild(el('h4', 'pers-section-title', L('3. Mettre en avant sur mon Accueil', '3. Pin to My Home Screen', '3. Destacar en mi Inicio')));
  homeBlock.appendChild(el('p', 'field-help', L(
    `Choisissez jusqu’à ${MAX_HOME_SHORTCUTS} raccourcis sous la Messe du jour (${homeIds.length}/${MAX_HOME_SHORTCUTS} actifs).`,
    `Choose up to ${MAX_HOME_SHORTCUTS} shortcuts below Mass of the Day (${homeIds.length}/${MAX_HOME_SHORTCUTS} active).`,
    `Elige hasta ${MAX_HOME_SHORTCUTS} accesos bajo la Misa del día (${homeIds.length}/${MAX_HOME_SHORTCUTS} activos).`
  )));

  const homeList = el('div', 'pers-chips-grid');
  for (const item of HOME_SHORTCUT_CATALOG) {
    const inBottomBar = Boolean(item.navSectionId && navSet.has(item.navSectionId));
    if (inBottomBar) continue; // Déjà dans la barre basse : zéro doublon !
    const isActive = homeSet.has(item.id);
    const modEnabled = !item.moduleReq || Boolean(enabled[item.moduleReq]);

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `pers-toggle-chip${isActive ? ' is-active' : ''}${!modEnabled ? ' is-muted' : ''}`;
    pill.dataset.homeShortcutToggle = item.id;
    pill.setAttribute('aria-pressed', String(isActive));

    const ic = el('span', 'pers-chip-ic');
    ic.setAttribute('aria-hidden', 'true');
    ic.appendChild(createAppIconSvg(item.icon, 16, { strokeWidth: 1.9 }));
    const label = el('span', 'pers-chip-lbl', item.title);
    const stateDot = el('span', 'pers-chip-state', isActive ? '✓' : '+');
    stateDot.setAttribute('aria-hidden', 'true');
    pill.append(ic, label, stateDot);

    pill.addEventListener('click', () => {
      const curMods = getEnabledModules();
      const curNavBefore = getNavBarItems(curMods);
      const curHomeBefore = getHomeShortcuts(curMods, curNavBefore);
      if (!curHomeBefore.includes(item.id) && curHomeBefore.length >= MAX_HOME_SHORTCUTS) {
        showToast?.(L(
          `Maximum ${MAX_HOME_SHORTCUTS} raccourcis sur l’accueil pour garder un écran clair.`,
          `Up to ${MAX_HOME_SHORTCUTS} shortcuts on Home to keep the screen calm and clear.`,
          `Máximo ${MAX_HOME_SHORTCUTS} accesos en Inicio para mantener una pantalla despejada.`
        ));
        return;
      }
      if (!curHomeBefore.includes(item.id) && item.moduleReq && !curMods[item.moduleReq]) {
        setModuleEnabled(item.moduleReq, true);
      }
      const nextMods = getEnabledModules();
      const curNav = getNavBarItems(nextMods);
      const curHome = getHomeShortcuts(nextMods, curNav);
      const nextHome = curHome.includes(item.id)
        ? curHome.filter((k) => k !== item.id)
        : [...curHome, item.id];
      saveHomeShortcuts(nextHome, nextMods, curNav);
      setSpaceProfileId(detectSpaceProfileId(nextMods, curNav));
      onChanged?.();
      renderPersonalizeSpacePanel(container, { onChanged, showToast });
    });
    homeList.appendChild(pill);
  }
  homeBlock.appendChild(homeList);
  frag.appendChild(homeBlock);

  // 4) Barre du bas (max 3 + Accueil)
  const barBlock = el('div', 'info-block pers-block');
  barBlock.appendChild(el('h4', 'pers-section-title', L('4. Barre principale en bas', '4. Bottom Navigation Bar', '4. Barra principal inferior')));
  barBlock.appendChild(el('p', 'field-help', L(
    `Choisissez jusqu’à ${MAX_CUSTOM_NAV_ITEMS} accès permanents à côté d’Accueil (${navItems.length}/${MAX_CUSTOM_NAV_ITEMS}).`,
    `Choose up to ${MAX_CUSTOM_NAV_ITEMS} permanent tabs next to Home (${navItems.length}/${MAX_CUSTOM_NAV_ITEMS}).`,
    `Elige hasta ${MAX_CUSTOM_NAV_ITEMS} pestañas fijas junto a Inicio (${navItems.length}/${MAX_CUSTOM_NAV_ITEMS}).`
  )));
  const barGrid = el('div', 'pers-chips-grid');
  for (const sec of APP_SECTIONS_REGISTRY) {
    if (!isSectionAvailable(sec.id, enabled)) continue;
    const inBar = navSet.has(sec.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pers-toggle-chip${inBar ? ' is-active' : ''}`;
    btn.dataset.persNavToggle = sec.id;
    btn.setAttribute('aria-pressed', String(inBar));
    const ic = el('span', 'pers-chip-ic');
    ic.setAttribute('aria-hidden', 'true');
    ic.appendChild(createAppIconSvg(sec.id, 16, { strokeWidth: 1.9 }));
    btn.append(ic, el('span', 'pers-chip-lbl', sec.navLabel), el('span', 'pers-chip-state', inBar ? '✓' : '+'));
    btn.addEventListener('click', () => {
      const cur = getNavBarItems();
      if (cur.includes(sec.id)) {
        if (cur.length <= 1) {
          showToast?.(L('Gardez au moins un onglet dans la barre du bas.', 'Keep at least one tab in the bottom bar.', 'Mantén al menos una pestaña en la barra inferior.'));
          return;
        }
        saveNavBarItems(cur.filter((k) => k !== sec.id));
      } else {
        if (cur.length >= MAX_CUSTOM_NAV_ITEMS) {
          showToast?.(L('Maximum 3 onglets + Accueil. Retirez-en un d’abord.', 'Maximum 3 tabs + Home. Remove one first.', 'Máximo 3 pestañas + Inicio. Quita una primero.'));
          return;
        }
        const nextBar = [...cur, sec.id];
        saveNavBarItems(nextBar);
        // Élaguer l'éventuel raccourci Accueil correspondant pour éviter qu'il ne ressurgisse en fantôme plus tard
        const curHome = getHomeShortcuts(getEnabledModules(), nextBar);
        saveHomeShortcuts(curHome, getEnabledModules(), nextBar);
      }
      setSpaceProfileId(detectSpaceProfileId());
      onChanged?.();
      renderPersonalizeSpacePanel(container, { onChanged, showToast });
    });
    barGrid.appendChild(btn);
  }
  barBlock.appendChild(barGrid);
  frag.appendChild(barBlock);

  // 5) Livres & Outils affichés (avec garantie zéro perte)
  const modBlock = el('div', 'info-block pers-block');
  modBlock.appendChild(el('h4', 'pers-section-title', L('5. Livres & Outils visibles au quotidien', '5. Visible Daily Books & Tools', '5. Libros y Herramientas visibles')));
  modBlock.appendChild(el('p', 'field-help', L(
    'Masquez ce dont vous n’avez pas besoin aujourd’hui : rien n’est supprimé et tout reste accessible dans « Tous les outils ».',
    'Hide anything you do not need today: nothing is deleted and everything stays 1 tap away in “All tools”.',
    'Oculta lo que no necesites hoy: nada se borra y todo sigue a 1 toque en «Todas las herramientas».'
  )));
  const modList = el('div', 'pers-modules-list');
  for (const mod of MODULE_REGISTRY) {
    const row = el('div', 'toggle-row pers-mod-row');
    const lbl = document.createElement('label');
    lbl.setAttribute('for', `pers-mod-${mod.id}`);
    lbl.className = 'pers-mod-label';
    const titleSpan = el('strong', '', mod.title);
    const subSpan = el('span', 'field-help', mod.subtitle);
    lbl.append(titleSpan, subSpan);
    const sw = document.createElement('input');
    sw.id = `pers-mod-${mod.id}`;
    sw.type = 'checkbox';
    sw.className = 'ios-switch';
    sw.checked = Boolean(enabled[mod.id]);
    sw.addEventListener('change', () => {
      const nextMods = setModuleEnabled(mod.id, sw.checked);
      setSpaceProfileId(detectSpaceProfileId(nextMods));
      onChanged?.();
      renderPersonalizeSpacePanel(container, { onChanged, showToast });
    });
    row.append(lbl, sw);
    modList.appendChild(row);
  }
  modBlock.appendChild(modList);
  frag.appendChild(modBlock);

  container.replaceChildren(frag);
}

/* =========================================================
   TIROIR « TOUS LES OUTILS » (ACCÈS UNIVERSEL EN 1 GESTE)
   ========================================================= */
export function renderAllToolsSheet(container, { onOpenTool, onOpenPersonalize } = {}) {
  if (!container) return;
  const enabled = getEnabledModules();
  const navSet = new Set(getNavBarItems(enabled));
  const homeSet = new Set(getHomeShortcuts(enabled));
  const frag = document.createDocumentFragment();

  const intro = el('p', 'field-help alltools-intro', L(
    'Toutes les fonctions de l’application réunies au même endroit, même celles que vous avez choisi de masquer sur l’accueil.',
    'Every tool in the app gathered in one clear place — including features hidden from your daily Home screen.',
    'Todas las funciones de la aplicación en un solo lugar, incluso las que elegiste ocultar del Inicio.'
  ));
  frag.appendChild(intro);

  const groups = [
    {
      heading: L('Prier aujourd’hui', 'Pray Today', 'Rezar hoy'),
      items: [
        { id: 'missal', icon: 'missal', accent: 'navy', title: t('missal.tabDaily'), sub: L('Lectures & propres de la Messe', 'Daily Mass readings & propers', 'Lecturas y propios de la Misa') },
        { id: 'missal-complete', icon: 'missal', accent: 'gold', title: t('missal.tabComplete'), sub: L('71 textes · Ordinaire, sacrements, litanies', '71 texts · Ordinary, sacraments, litanies', '71 textos · Ordinario, sacramentos') },
        { id: 'breviary', icon: 'breviary', accent: 'navy', title: t('nav.breviary'), sub: getCurrentCanonicalHourInfo().label, moduleReq: 'breviary' },
        { id: 'rosary', icon: 'rosary', accent: 'gold', title: t('nav.rosary'), sub: L('Mystères joyeux, douloureux, glorieux', 'Joyful, sorrowful, glorious mysteries', 'Misterios del Santo Rosario') },
        { id: 'ardor', icon: 'ardor', accent: 'red', title: L('Guides & Méthode ARDOR', 'Guides & ARDOR Method', 'Guías y Método ARDOR'), sub: L('11 guides pas à pas + compagnon', '11 step-by-step guides + companion', '11 guías paso a paso + compañero'), moduleReq: 'laPriere' },
        { id: 'timer', icon: 'timer', accent: 'green', title: L('Minuteur d’oraison', 'Silent Prayer Timer', 'Temporizador de oración'), sub: L('Oraison silencieuse chronométrée', 'Timed silent mental prayer', 'Oración silenciosa con aviso') }
      ]
    },
    {
      heading: L('Mon espace personnel', 'My Personal Space', 'Mi espacio personal'),
      items: [
        { id: 'carnet', icon: 'carnet', accent: 'navy', title: L('Mon Carnet personnel', 'My Prayer Notebook', 'Mi Cuaderno personal'), sub: L('Notes, PDF, photos, export & partage', 'Notes, PDFs, photos, export & share', 'Notas, PDF, fotos, exportar') },
        { id: 'novenas', icon: 'novenas', accent: 'red', title: t('nav.novenas'), sub: L('Suivi jour par jour & rappels', 'Day-by-day tracker & reminders', 'Seguimiento diario y avisos') },
        { id: 'intentions', icon: 'intentions', accent: 'gold', title: t('intentions.title'), sub: L('Personnes et grâces confiées', 'People and graces entrusted', 'Personas y gracias confiadas') },
        { id: 'recueil', icon: 'recueil', accent: 'gold', title: L('Recueil de 239 prières', 'Treasury of 239 Prayers', 'Tesoro de 239 oraciones'), sub: L('200 prières de saints + 39 classiques', '200 saints’ prayers + 39 classics', '200 de santos + 39 clásicas') },
        { id: 'bookmarks', icon: 'bookmarks', accent: 'navy', title: t('bookmarks.title'), sub: L('Reprendre un passage marqué', 'Jump back to saved passages', 'Volver a tus pasajes marcados') }
      ]
    },
    {
      heading: L('Bibliothèque & Formation', 'Library & Study', 'Biblioteca y Formación'),
      items: [
        { id: 'bible', icon: 'bible', accent: 'green', title: t('library.bibleTitle'), sub: L('73 livres · Crampon & Vulgate', '73 books · Full text & Vulgate', '73 libros · Texto y Vulgata'), moduleReq: 'bible' },
        { id: 'catechism', icon: 'catechism', accent: 'red', title: t('library.catechismTitle'), sub: L('2 865 paragraphes complets', 'All 2,865 paragraphs', '2 865 párrafos completos'), moduleReq: 'catechism' },
        { id: 'summa', icon: 'summa', accent: 'navy', title: t('library.summaTitle'), sub: L('Saint Thomas d’Aquin · 613 questions', 'St. Thomas Aquinas · 613 questions', 'Santo Tomás de Aquino · 613 q.'), moduleReq: 'summa' },
        { id: 'imitation', icon: 'imitation', accent: 'gold', title: t('library.imitationTitle'), sub: L('4 livres · 114 chapitres', '4 books · 114 chapters', '4 libros · 114 capítulos'), moduleReq: 'imitation' }
      ]
    },
    {
      heading: L('Musique sacrée', 'Sacred Music', 'Música sagrada'),
      items: [
        { id: 'chants', icon: 'chants', accent: 'green', title: t('chants.title'), sub: L('Grégorien 1962 & 5 653 polyphonies SATB', '1962 Gregorian & 5,653 SATB polyphonies', 'Gregoriano 1962 y 5 653 polifonías'), moduleReq: 'chants' }
      ]
    }
  ];

  for (const grp of groups) {
    frag.appendChild(el('p', 'alltools-group-heading', grp.heading));
    const card = el('div', 'alltools-card');
    for (const item of grp.items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'alltools-row';
      btn.dataset.allToolId = item.id;

      const ic = el('span', `alltools-ic shortcut-icon-${item.accent}`);
      ic.setAttribute('aria-hidden', 'true');
      ic.appendChild(createAppIconSvg(item.icon, 18, { strokeWidth: 1.85 }));

      const txt = el('span', 'alltools-txt');
      txt.appendChild(el('strong', '', item.title));
      txt.appendChild(el('span', '', item.sub));

      const right = el('span', 'alltools-right');
      const isHiddenDaily = Boolean(item.moduleReq && !enabled[item.moduleReq]);
      if (isHiddenDaily) {
        right.appendChild(el('span', 'alltools-badge is-hidden-daily', L('Masqué', 'Hidden', 'Oculto')));
      } else if (navSet.has(item.id) || homeSet.has(item.id)) {
        right.appendChild(el('span', 'alltools-badge', L('Épinglé', 'Pinned', 'Fijado')));
      }
      right.appendChild(el('span', 'mp-list-chev', '›'));

      btn.append(ic, txt, right);
      btn.addEventListener('click', () => onOpenTool?.(item.id));
      card.appendChild(btn);
    }
    frag.appendChild(card);
  }

  const footBtn = document.createElement('button');
  footBtn.type = 'button';
  footBtn.id = 'btn-alltools-personalize';
  footBtn.className = 'btn-primary-ios alltools-pers-btn';
  footBtn.textContent = L('Personnaliser mon espace (Profil & Accueil)', 'Personalize My Space (Profile & Home)', 'Personalizar mi espacio (Perfil e Inicio)');
  footBtn.addEventListener('click', () => onOpenPersonalize?.());
  frag.appendChild(footBtn);

  container.replaceChildren(frag);
}
