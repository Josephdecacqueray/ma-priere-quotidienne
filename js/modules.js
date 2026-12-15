/* =========================================================
   GESTIONNAIRE DE MODULES ACTIVABLES À LA CARTE (v12)
   - Permet à chaque utilisateur de choisir ses sections actives
   - 0 octet chargé au démarrage pour les modules désactivés
   - Synchronisé dans le compte (D1 settings.enabled_modules_json)
   ========================================================= */

export const ENABLED_MODULES_KEY = 'mpq_enabled_modules';
export const NAV_BAR_ITEMS_KEY = 'mpq_nav_bar_items';
export const BREVIARY_TUTOIEMENT_KEY = 'mpq_breviary_tutoiement';

export const DEFAULT_NAV_BAR_ITEMS = Object.freeze(['carnet', 'rosary', 'novenas']);

export const APP_SECTIONS_REGISTRY = Object.freeze([
  {
    id: 'missal',
    title: 'Lectures du jour',
    navLabel: 'Lectures',
    subtitle: 'Missel & prières du jour',
    accent: 'gold',
    moduleReq: null
  },
  {
    id: 'breviary',
    title: 'Bréviaire',
    navLabel: 'Bréviaire',
    subtitle: 'Prière des Heures',
    accent: 'gold',
    moduleReq: 'breviary'
  },
  {
    id: 'intentions',
    title: 'Mes intentions',
    navLabel: 'Intentions',
    subtitle: 'Carnet de mes intentions',
    accent: 'red',
    moduleReq: null
  },
  {
    id: 'library',
    title: 'Bibliothèque',
    navLabel: 'Bibliothèque',
    subtitle: 'Bible, Imitation, Somme, CEC',
    accent: 'green',
    moduleReq: 'anyLibrary'
  },
  {
    id: 'chants',
    title: 'Chants sacrés',
    navLabel: 'Chants',
    subtitle: 'Grégorien & Polyphonie',
    accent: 'gold',
    moduleReq: 'chants'
  },
  {
    id: 'carnet',
    title: 'Carnet',
    navLabel: 'Carnet',
    subtitle: 'Mes prières & Recueil',
    accent: 'navy',
    moduleReq: null
  },
  {
    id: 'rosary',
    title: 'Chapelet',
    navLabel: 'Chapelet',
    subtitle: 'Mystères du Rosaire',
    accent: 'gold',
    moduleReq: null
  },
  {
    id: 'novenas',
    title: 'Neuvaines',
    navLabel: 'Neuvaines',
    subtitle: 'Suivi & rappels quotidiens',
    accent: 'red',
    moduleReq: null
  }
]);

export const VALID_SECTION_IDS = APP_SECTIONS_REGISTRY.map((s) => s.id);

export function isSectionAvailable(sectionId, enabledMap = getEnabledModules()) {
  const sec = APP_SECTIONS_REGISTRY.find((s) => s.id === sectionId);
  if (!sec) return false;
  if (!sec.moduleReq) return true;
  if (sec.moduleReq === 'anyLibrary') return getActiveLibraryModules(enabledMap).length > 0;
  return Boolean(enabledMap[sec.moduleReq]);
}

export const MAX_CUSTOM_NAV_ITEMS = 3; // 3 sections personnalisées + Accueil fixe = 4 sections au total

export function sanitizeNavBarItems(raw, enabledMap = getEnabledModules()) {
  const input = Array.isArray(raw) ? raw : [...DEFAULT_NAV_BAR_ITEMS];
  const out = [];
  for (const id of input) {
    if (VALID_SECTION_IDS.includes(id) && !out.includes(id) && isSectionAvailable(id, enabledMap)) {
      out.push(id);
      if (out.length >= MAX_CUSTOM_NAV_ITEMS) break;
    }
  }
  if (out.length === 0) {
    return [...DEFAULT_NAV_BAR_ITEMS];
  }
  return out;
}

export function getNavBarItems(enabledMap = getEnabledModules()) {
  try {
    const raw = localStorage.getItem(NAV_BAR_ITEMS_KEY);
    if (!raw) return sanitizeNavBarItems(DEFAULT_NAV_BAR_ITEMS, enabledMap);
    return sanitizeNavBarItems(JSON.parse(raw), enabledMap);
  } catch {
    return sanitizeNavBarItems(DEFAULT_NAV_BAR_ITEMS, enabledMap);
  }
}

export function saveNavBarItems(items) {
  const clean = sanitizeNavBarItems(items);
  try {
    localStorage.setItem(NAV_BAR_ITEMS_KEY, JSON.stringify(clean));
  } catch {
    // Stockage indisponible
  }
  return clean;
}

export function resetNavBarItems() {
  return saveNavBarItems([...DEFAULT_NAV_BAR_ITEMS]);
}

export function getHomeGridSections(enabledMap = getEnabledModules()) {
  const navSet = new Set(getNavBarItems(enabledMap));
  return APP_SECTIONS_REGISTRY.filter((sec) => isSectionAvailable(sec.id, enabledMap) && !navSet.has(sec.id));
}

export function isBreviaryTutoiementEnabled() {
  try {
    return localStorage.getItem(BREVIARY_TUTOIEMENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBreviaryTutoiementEnabled(enabled) {
  try {
    localStorage.setItem(BREVIARY_TUTOIEMENT_KEY, enabled ? '1' : '0');
  } catch {
    // Stockage indisponible
  }
  return Boolean(enabled);
}

export const MODULE_REGISTRY = [
  {
    id: 'breviary',
    title: 'Bréviaire romain 1962',
    shortTitle: 'Bréviaire',
    subtitle: 'Prière des Heures · Matines à Complies (FR / Latin)',
    category: 'liturgy',
    defaultEnabled: true,
    sizeLabel: '~3,8 Mo hors ligne',
    badge: '1962',
    dataPrefix: './data/breviary/'
  },
  {
    id: 'bible',
    title: 'Sainte Bible (AT & NT)',
    shortTitle: 'Bible',
    subtitle: '73 livres · Traduction Crampon 1923 & Vulgate',
    category: 'library',
    defaultEnabled: true,
    sizeLabel: '~9,3 Mo hors ligne',
    badge: '73',
    dataPrefix: './data/bible/'
  },
  {
    id: 'laPriere',
    title: 'La prière (Guides & Sources)',
    shortTitle: 'La prière',
    subtitle: '66 textes choisis (CEC & saint Thomas) et 10 guides',
    category: 'library',
    defaultEnabled: true,
    sizeLabel: '~0,8 Mo hors ligne',
    badge: '66',
    dataPrefix: './data/la-priere/'
  },
  {
    id: 'imitation',
    title: 'L’Imitation de Jésus-Christ',
    shortTitle: 'Imitation',
    subtitle: 'Thomas a Kempis · 4 Livres, 114 chapitres (Lamennais)',
    category: 'library',
    defaultEnabled: true,
    sizeLabel: '~0,4 Mo hors ligne',
    badge: 'IJC',
    dataPrefix: './data/imitation/'
  },
  {
    id: 'summa',
    title: 'Somme théologique',
    shortTitle: 'Somme',
    subtitle: 'Saint Thomas d’Aquin · Traduction intégrale (Drioux)',
    category: 'library',
    defaultEnabled: false,
    sizeLabel: '~17,3 Mo hors ligne',
    badge: 'ST',
    dataPrefix: './data/summa/'
  },
  {
    id: 'catechism',
    title: 'Catéchisme intégral (CEC)',
    shortTitle: 'CEC',
    subtitle: 'Catéchisme de l’Église Catholique (§§ 1–2865)',
    category: 'library',
    defaultEnabled: false,
    sizeLabel: '~1,5 Mo hors ligne',
    badge: 'CEC',
    dataPrefix: './data/cec/'
  },
  {
    id: 'chants',
    title: 'Chants sacrés',
    shortTitle: 'Chants',
    subtitle: 'Grégorien 1962 & 5 653 polyphonies sacrées',
    category: 'chants',
    defaultEnabled: false,
    sizeLabel: 'Chargement à la demande',
    badge: '♪',
    dataPrefix: './data/chants/'
  }
];

export const VALID_MODULE_IDS = MODULE_REGISTRY.map((m) => m.id);

export const DEFAULT_ENABLED_MODULES = Object.freeze(
  Object.fromEntries(MODULE_REGISTRY.map((m) => [m.id, m.defaultEnabled]))
);

export const MODULE_PROFILES = [
  {
    id: 'essentiel',
    label: 'Essentiel',
    description: 'Carnet, Missel 1962, Chapelet, Neuvaines, Recueil et La prière',
    modules: { breviary: false, bible: false, laPriere: true, imitation: false, summa: false, catechism: false, chants: false }
  },
  {
    id: 'liturgie',
    label: 'Liturgie & Parole',
    description: 'Essentiel + Bréviaire 1962 + Sainte Bible + Imitation de Jésus-Christ',
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: false, catechism: false, chants: false }
  },
  {
    id: 'etude',
    label: 'Étude & Doctrine',
    description: 'Liturgie & Parole + Somme théologique + CEC intégral',
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: false }
  },
  {
    id: 'choriste',
    label: 'Choriste & Schola',
    description: 'Liturgie & Parole + Chants sacrés (Grégorien 1962 & Polyphonie)',
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: false, catechism: false, chants: true }
  }
];

export function sanitizeEnabledModules(raw) {
  const out = { ...DEFAULT_ENABLED_MODULES };
  if (!raw || typeof raw !== 'object') return out;
  for (const id of VALID_MODULE_IDS) {
    if (typeof raw[id] === 'boolean') {
      out[id] = raw[id];
    }
  }
  return out;
}

export function getEnabledModules() {
  try {
    const raw = localStorage.getItem(ENABLED_MODULES_KEY);
    if (!raw) return { ...DEFAULT_ENABLED_MODULES };
    return sanitizeEnabledModules(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ENABLED_MODULES };
  }
}

export function isModuleEnabled(id) {
  const map = getEnabledModules();
  return Boolean(map[id]);
}

export function saveEnabledModules(map) {
  const clean = sanitizeEnabledModules(map);
  try {
    localStorage.setItem(ENABLED_MODULES_KEY, JSON.stringify(clean));
  } catch {
    // Stockage indisponible
  }
  return clean;
}

export function setModuleEnabled(id, enabled) {
  if (!VALID_MODULE_IDS.includes(id)) return getEnabledModules();
  const current = getEnabledModules();
  current[id] = Boolean(enabled);
  return saveEnabledModules(current);
}

export function applyModuleProfile(profileId) {
  const prof = MODULE_PROFILES.find((p) => p.id === profileId);
  if (!prof) return getEnabledModules();
  return saveEnabledModules(prof.modules);
}

export function detectActiveProfileId(enabledMap = getEnabledModules()) {
  for (const prof of MODULE_PROFILES) {
    const match = VALID_MODULE_IDS.every((id) => Boolean(enabledMap[id]) === Boolean(prof.modules[id]));
    if (match) return prof.id;
  }
  return 'custom';
}

export function getActiveLibraryModules(enabledMap = getEnabledModules()) {
  return MODULE_REGISTRY.filter((m) => m.category === 'library' && enabledMap[m.id]);
}

export function getCurrentCanonicalHourInfo(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h < 5.5) return { key: 'matines', label: 'Matines', shortLabel: 'Matines', hint: 'Office de la nuit' };
  if (h < 8.5) return { key: 'laudes', label: 'Laudes', shortLabel: 'Laudes', hint: 'Louange du matin' };
  if (h < 9.5) return { key: 'prime', label: 'Prime', shortLabel: 'Prime', hint: 'Première heure du jour' };
  if (h < 11.5) return { key: 'tierce', label: 'Tierce', shortLabel: 'Tierce', hint: 'Milieu de matinée' };
  if (h < 14.5) return { key: 'sexte', label: 'Sexte', shortLabel: 'Sexte', hint: 'Heure de midi' };
  if (h < 17.0) return { key: 'none', label: 'None', shortLabel: 'None · 15 h', hint: 'Milieu d’après-midi' };
  if (h < 20.5) return { key: 'vepres', label: 'Vêpres', shortLabel: 'Vêpres', hint: 'Office du soir' };
  return { key: 'complies', label: 'Complies', shortLabel: 'Complies', hint: 'Prière avant le repos' };
}

export async function estimateStorageUsage() {
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: Number(est.usage) || 0,
        quotaBytes: Number(est.quota) || 0
      };
    }
  } catch {
    // Ignoré
  }
  return { usageBytes: 0, quotaBytes: 0 };
}

export async function clearModuleCachePrefix(prefix) {
  if (!prefix || typeof caches === 'undefined') return 0;
  let removed = 0;
  try {
    const names = await caches.keys();
    const absPrefix = new URL(prefix, window.location.href).pathname;
    for (const name of names) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      for (const req of keys) {
        try {
          const path = new URL(req.url).pathname;
          if (path.includes(absPrefix)) {
            await cache.delete(req);
            removed += 1;
          }
        } catch {
          // Ignoré
        }
      }
    }
  } catch {
    // Ignoré
  }
  return removed;
}
