/* =========================================================
   ORGANISATION DE L'ACCUEIL & PERSONNALISATION SIMPLIFIÉE (V23.2 / Étape 3)
   - Tous les modules de la bibliothèque sont directement sur l'Accueil
     (plus de page Bibliothèque intermédiaire)
   - Ordre 100 % personnalisable depuis le bas de l'Accueil (« Déplacer les modules »)
   - Plus de profils tout prêts, ni « Confort & Clarté », ni « Mettre en avant »
   - ARDOR est rangé dans « La Prière · Méthodes & Plans de prière »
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
  saveNavBarItems,
  setModuleEnabled
} from './modules.js';
import { createAppIconSvg } from './modules/app-icons.js';

export const SPACE_PROFILE_KEY = 'mpq_space_profile';
export const HOME_SHORTCUTS_KEY = 'mpq_home_shortcuts';
export const CALM_MODE_KEY = 'mpq_calm_mode';

export const HOME_SHORTCUT_CATALOG = Object.freeze([
  {
    id: 'missal-complete',
    domId: 'btn-open-missal-complete',
    navSectionId: null,
    icon: 'missal',
    accent: 'gold',
    moduleReq: null,
    get title() { return t('missal.tabComplete'); },
    get subtitle() { return L('76 textes · 1962', '76 texts · 1962', '76 textos · 1962'); },
    get desc() { return L('Ordinaire, sacrements, communion, litanies', 'Ordinary, sacraments, communion, litanies', 'Ordinario, sacramentos, comunión, letanías'); }
  },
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
    id: 'laPriere',
    domId: 'btn-open-la-priere-home',
    navSectionId: null,
    icon: 'ardor',
    accent: 'red',
    moduleReq: 'laPriere',
    get title() { return L('La Prière', 'Prayer', 'La Oración'); },
    get shortTitle() { return L('La Prière', 'Prayer', 'La Oración'); },
    get subtitle() { return L('Méthodes, ARDOR & CEC', 'Methods, ARDOR & CCC', 'Métodos, ARDOR y CEC'); },
    get desc() { return L('23 accompagnements adaptés à chaque durée', '23 guided companions for every duration', '23 guías adaptadas a cada duración'); }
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
  }
]);

export const DEFAULT_HOME_MODULE_ORDER = Object.freeze([
  'missal-complete',
  'breviary',
  'laPriere',
  'recueil',
  'chants',
  'bible',
  'catechism',
  'summa',
  'imitation',
  'intentions',
  'novenas',
  'rosary',
  'carnet'
]);

const DEFAULT_HOME_CORE_IDS = Object.freeze([
  'missal-complete',
  'breviary',
  'laPriere',
  'recueil',
  'chants',
  'bible',
  'catechism',
  'summa',
  'imitation'
]);

export function isShortcutAvailable(shortcutId, enabledMap = getEnabledModules()) {
  const item = HOME_SHORTCUT_CATALOG.find((s) => s.id === shortcutId);
  if (!item) return false;
  if (!item.moduleReq) return true;
  return Boolean(enabledMap[item.moduleReq]);
}

function normalizeShortcutId(id) {
  if (id === 'ardor') return 'laPriere';
  return id;
}

export function sanitizeHomeShortcuts(raw, enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  const navSet = new Set(navBarItems || []);
  const out = [];
  const appendIfEligible = (rawId) => {
    const id = normalizeShortcutId(rawId);
    const item = HOME_SHORTCUT_CATALOG.find((s) => s.id === id);
    if (!item || out.includes(id)) return;
    if (!isShortcutAvailable(id, enabledMap)) return;
    if (item.navSectionId && navSet.has(item.navSectionId)) return;
    out.push(id);
  };

  if (Array.isArray(raw)) {
    for (const id of raw) appendIfEligible(id);
  }
  // Garantit que tous les modules de la bibliothèque activés apparaissent directement sur l'Accueil
  for (const id of DEFAULT_HOME_CORE_IDS) appendIfEligible(id);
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

export function moveHomeShortcut(id, delta, enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  const cur = getHomeShortcuts(enabledMap, navBarItems);
  const idx = cur.indexOf(id);
  const targetIdx = idx + (delta < 0 ? -1 : 1);
  if (idx < 0 || targetIdx < 0 || targetIdx >= cur.length) return cur;
  const next = cur.slice();
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return saveHomeShortcuts(next, enabledMap, navBarItems);
}

export function resetHomeShortcutOrder(enabledMap = getEnabledModules(), navBarItems = getNavBarItems(enabledMap)) {
  return saveHomeShortcuts([...DEFAULT_HOME_CORE_IDS], enabledMap, navBarItems);
}

export function isCalmModeEnabled() {
  return false;
}

export function applyCalmModeToDom() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  delete document.documentElement.dataset.calm;
}

export function getActiveSpaceProfileLabel() {
  const enabled = getEnabledModules();
  const count = MODULE_REGISTRY.filter((m) => Boolean(enabled[m.id])).length;
  return L(`${count} modules`, `${count} modules`, `${count} módulos`);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

/* =========================================================
   RENDU DE LA SOUS-PAGE « PERSONNALISER MON ESPACE » (ÉPURÉE)
   - Uniquement Barre du bas + Livres & Modules visibles
   ========================================================= */
export function renderPersonalizeSpacePanel(container, { onChanged = null, showToast = null } = {}) {
  if (!container) return;
  const enabled = getEnabledModules();
  const navItems = getNavBarItems(enabled);
  const navSet = new Set(navItems);

  const frag = document.createDocumentFragment();

  // 1) Barre principale du bas (max 3 + Accueil)
  const barBlock = el('div', 'info-block pers-block');
  barBlock.appendChild(el('h4', 'pers-section-title', L('1. Barre principale en bas', '1. Bottom Navigation Bar', '1. Barra principal inferior')));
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
        const curHome = getHomeShortcuts(getEnabledModules(), nextBar);
        saveHomeShortcuts(curHome, getEnabledModules(), nextBar);
      }
      onChanged?.();
      renderPersonalizeSpacePanel(container, { onChanged, showToast });
    });
    barGrid.appendChild(btn);
  }
  barBlock.appendChild(barGrid);
  frag.appendChild(barBlock);

  // 2) Livres & Modules affichés sur l'Accueil
  const modBlock = el('div', 'info-block pers-block');
  modBlock.appendChild(el('h4', 'pers-section-title', L('2. Modules affichés sur l’Accueil', '2. Modules Shown on Home', '2. Módulos visibles en Inicio')));
  modBlock.appendChild(el('p', 'field-help', L(
    'Masquez les modules que vous n’utilisez pas : rien n’est supprimé et vous pouvez réorganiser l’ordre directement en bas de l’Accueil.',
    'Hide modules you do not use: nothing is deleted, and you can reorder them anytime from the bottom of Home.',
    'Oculta los módulos que no uses: nada se borra y puedes reordenarlos al final del Inicio.'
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
      setModuleEnabled(mod.id, sw.checked);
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
