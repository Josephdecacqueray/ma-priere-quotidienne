/* =========================================================
   GESTIONNAIRE DE MODULES ACTIVABLES À LA CARTE (v12)
   - Permet à chaque utilisateur de choisir ses sections actives
   - 0 octet chargé au démarrage pour les modules désactivés
   - Synchronisé dans le compte (D1 settings.enabled_modules_json)
   ========================================================= */

import { L } from './i18n.js';

export const ENABLED_MODULES_KEY = 'mpq_enabled_modules';
export const NAV_BAR_ITEMS_KEY = 'mpq_nav_bar_items';
export const BREVIARY_TUTOIEMENT_KEY = 'mpq_breviary_tutoiement';

export const DEFAULT_NAV_BAR_ITEMS = Object.freeze(['carnet', 'rosary', 'library']);

export const APP_SECTIONS_REGISTRY = Object.freeze([
  {
    id: 'missal',
    get title() { return L('Lectures du jour', 'Daily Readings', 'Lecturas del día'); },
    get navLabel() { return L('Lectures', 'Readings', 'Lecturas'); },
    get subtitle() { return L('Missel & prières du jour', 'Missal & daily prayers', 'Misal y oraciones del día'); },
    accent: 'gold',
    moduleReq: null
  },
  {
    id: 'breviary',
    get title() { return L('Bréviaire', 'Breviary', 'Breviario'); },
    get navLabel() { return L('Bréviaire', 'Breviary', 'Breviario'); },
    get subtitle() { return L('Prière des Heures', 'Liturgy of the Hours', 'Liturgia de las Horas'); },
    accent: 'gold',
    moduleReq: 'breviary'
  },
  {
    id: 'intentions',
    get title() { return L('Mes intentions', 'My Intentions', 'Mis intenciones'); },
    get navLabel() { return L('Intentions', 'Intentions', 'Intenciones'); },
    get subtitle() { return L('Carnet de mes intentions', 'Personal prayer intentions', 'Cuaderno de mis intenciones'); },
    accent: 'red',
    moduleReq: null
  },
  {
    id: 'library',
    get title() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    get navLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    get subtitle() { return L('Bible, Imitation, Somme, CEC', 'Bible, Imitation, Summa, CCC', 'Biblia, Imitación, Suma, CEC'); },
    accent: 'green',
    moduleReq: 'anyLibrary'
  },
  {
    id: 'chants',
    get title() { return L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados'); },
    get navLabel() { return L('Chants', 'Chants', 'Cantos'); },
    get subtitle() { return L('Grégorien & Polyphonie', 'Gregorian & Polyphony', 'Gregoriano y Polifonía'); },
    accent: 'gold',
    moduleReq: 'chants'
  },
  {
    id: 'carnet',
    get title() { return L('Carnet', 'Notebook', 'Cuaderno'); },
    get navLabel() { return L('Carnet', 'Notebook', 'Cuaderno'); },
    get subtitle() { return L('Mes prières, intentions & neuvaines', 'My Prayers, Intentions & Novenas', 'Mis oraciones, intenciones y novenas'); },
    accent: 'navy',
    moduleReq: null
  },
  {
    id: 'rosary',
    get title() { return L('Chapelet', 'Rosary', 'Rosario'); },
    get navLabel() { return L('Chapelet', 'Rosary', 'Rosario'); },
    get subtitle() { return L('Mystères du Rosaire', 'Mysteries of the Rosary', 'Misterios del Rosario'); },
    accent: 'gold',
    moduleReq: null
  },
  {
    id: 'novenas',
    get title() { return L('Neuvaines', 'Novenas', 'Novenas'); },
    get navLabel() { return L('Neuvaines', 'Novenas', 'Novenas'); },
    get subtitle() { return L('Suivi & rappels quotidiens', 'Tracker & daily reminders', 'Seguimiento y recordatorios'); },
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
    const availDefaults = DEFAULT_NAV_BAR_ITEMS.filter((id) => isSectionAvailable(id, enabledMap));
    return availDefaults.length > 0 ? availDefaults : ['carnet'];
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
    get title() { return L('Bréviaire romain 1962', '1962 Roman Breviary', 'Breviario Romano 1962'); },
    get shortTitle() { return L('Bréviaire', 'Breviary', 'Breviario'); },
    get subtitle() {
      return L(
        'Prière des Heures · Matines à Complies (FR / Latin)',
        'Divine Office · Matins to Compline (EN / Latin)',
        'Oficio Divino · Maitines a Completas (ES / Latín)'
      );
    },
    category: 'liturgy',
    get categoryLabel() { return L('Liturgie', 'Liturgy', 'Liturgia'); },
    defaultEnabled: true,
    get sizeLabel() { return L('~3,8 Mo hors ligne', '~3.8 MB offline', '~3,8 MB sin conexión'); },
    badge: '1962',
    dataPrefix: './data/breviary/'
  },
  {
    id: 'bible',
    get title() { return L('Sainte Bible (AT & NT)', 'Holy Bible (OT & NT)', 'Santa Biblia (AT y NT)'); },
    get shortTitle() { return L('Bible', 'Bible', 'Biblia'); },
    get subtitle() {
      return L(
        '73 livres · Traduction Crampon 1923 & Vulgate',
        '73 books · Douay-Rheims / Crampon & Vulgate',
        '73 libros · Torres Amat / Crampon y Vulgata'
      );
    },
    category: 'library',
    get categoryLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    defaultEnabled: true,
    get sizeLabel() { return L('~9,3 Mo hors ligne', '~9.3 MB offline', '~9,3 MB sin conexión'); },
    badge: '73',
    dataPrefix: './data/bible/'
  },
  {
    id: 'laPriere',
    get title() { return L('La prière (Guides & Sources)', 'Prayer (Guides & Sources)', 'La oración (Guías y Fuentes)'); },
    get shortTitle() { return L('La prière', 'Prayer', 'La oración'); },
    get subtitle() {
      return L(
        '66 textes choisis (CEC & saint Thomas) et 11 guides',
        '66 selected texts (CCC & St. Thomas) and 11 guides',
        '66 textos escogidos (CEC y Sto. Tomás) y 11 guías'
      );
    },
    category: 'library',
    get categoryLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    defaultEnabled: true,
    get sizeLabel() { return L('~0,8 Mo hors ligne', '~0.8 MB offline', '~0,8 MB sin conexión'); },
    badge: '66',
    dataPrefix: './data/la-priere/'
  },
  {
    id: 'imitation',
    get title() { return L('L’Imitation de Jésus-Christ', 'The Imitation of Christ', 'La Imitación de Cristo'); },
    get shortTitle() { return L('Imitation', 'Imitation', 'Imitación'); },
    get subtitle() {
      return L(
        'Thomas a Kempis · 4 Livres, 114 chapitres (Lamennais)',
        'Thomas à Kempis · 4 Books, 114 chapters',
        'Tomás de Kempis · 4 Libros, 114 capítulos'
      );
    },
    category: 'library',
    get categoryLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    defaultEnabled: true,
    get sizeLabel() { return L('~0,4 Mo hors ligne', '~0.4 MB offline', '~0,4 MB sin conexión'); },
    get badge() { return L('IJC', 'IOC', 'IC'); },
    dataPrefix: './data/imitation/'
  },
  {
    id: 'summa',
    get title() { return L('Somme théologique', 'Summa Theologiae', 'Suma Teológica'); },
    get shortTitle() { return L('Somme', 'Summa', 'Suma'); },
    get subtitle() {
      return L(
        'Saint Thomas d’Aquin · Traduction intégrale (Drioux)',
        'St. Thomas Aquinas · Complete Translation',
        'Santo Tomás de Aquino · Traducción integral'
      );
    },
    category: 'library',
    get categoryLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    defaultEnabled: false,
    get sizeLabel() { return L('~17,3 Mo hors ligne', '~17.3 MB offline', '~17,3 MB sin conexión'); },
    badge: 'ST',
    dataPrefix: './data/summa/'
  },
  {
    id: 'catechism',
    get title() { return L('Catéchisme intégral (CEC)', 'Complete Catechism (CCC)', 'Catecismo integral (CEC)'); },
    get shortTitle() { return L('CEC', 'CCC', 'CEC'); },
    get subtitle() {
      return L(
        'Catéchisme de l’Église Catholique (§§ 1–2865)',
        'Catechism of the Catholic Church (§§ 1–2865)',
        'Catecismo de la Iglesia Católica (§§ 1–2865)'
      );
    },
    category: 'library',
    get categoryLabel() { return L('Bibliothèque', 'Library', 'Biblioteca'); },
    defaultEnabled: false,
    get sizeLabel() { return L('~1,5 Mo hors ligne', '~1.5 MB offline', '~1,5 MB sin conexión'); },
    get badge() { return L('CEC', 'CCC', 'CEC'); },
    dataPrefix: './data/cec/'
  },
  {
    id: 'chants',
    get title() { return L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados'); },
    get shortTitle() { return L('Chants', 'Chants', 'Cantos'); },
    get subtitle() {
      return L(
        'Grégorien 1962 & 5 653 polyphonies sacrées',
        '1962 Gregorian & 5,653 sacred polyphonies',
        'Gregoriano 1962 y 5 653 polifonías sagradas'
      );
    },
    category: 'chants',
    get categoryLabel() { return L('Chants sacrés', 'Sacred Chants', 'Cantos sagrados'); },
    defaultEnabled: false,
    get sizeLabel() { return L('Chargement à la demande', 'Loaded on demand', 'Carga bajo demanda'); },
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
    get label() { return L('Essentiel', 'Essential', 'Esencial'); },
    get description() {
      return L(
        'Carnet, Missel 1962, Chapelet, Neuvaines, Recueil et La prière',
        'Notebook, 1962 Missal, Rosary, Novenas, Treasury, and Prayer',
        'Cuaderno, Misal 1962, Rosario, Novenas, Tesoro y La oración'
      );
    },
    modules: { breviary: false, bible: false, laPriere: true, imitation: false, summa: false, catechism: false, chants: false }
  },
  {
    id: 'liturgie',
    get label() { return L('Liturgie & Parole', 'Liturgy & Scripture', 'Liturgia y Palabra'); },
    get description() {
      return L(
        'Essentiel + Bréviaire 1962 + Sainte Bible + Imitation de Jésus-Christ',
        'Essential + 1962 Breviary + Holy Bible + Imitation of Christ',
        'Esencial + Breviario 1962 + Santa Biblia + Imitación de Cristo'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: false, catechism: false, chants: false }
  },
  {
    id: 'etude',
    get label() { return L('Étude & Doctrine', 'Study & Doctrine', 'Estudio y Doctrina'); },
    get description() {
      return L(
        'Liturgie & Parole + Somme théologique + CEC intégral',
        'Liturgy & Scripture + Summa Theologiae + Complete CCC',
        'Liturgia y Palabra + Suma Teológica + CEC integral'
      );
    },
    modules: { breviary: true, bible: true, laPriere: true, imitation: true, summa: true, catechism: true, chants: false }
  },
  {
    id: 'choriste',
    get label() { return L('Choriste & Schola', 'Choir & Schola', 'Coro y Schola'); },
    get description() {
      return L(
        'Liturgie & Parole + Chants sacrés (Grégorien 1962 & Polyphonie)',
        'Liturgy & Scripture + Sacred Chants (1962 Gregorian & Polyphony)',
        'Liturgia y Palabra + Cantos sagrados (Gregoriano 1962 y Polifonía)'
      );
    },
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
  if (h < 5.5) {
    return {
      key: 'matines',
      label: L('Matines', 'Matins', 'Maitines'),
      shortLabel: L('Matines', 'Matins', 'Maitines'),
      hint: L('Office de la nuit', 'Night Office', 'Oficio de la noche')
    };
  }
  if (h < 8.5) {
    return {
      key: 'laudes',
      label: L('Laudes', 'Lauds', 'Laudes'),
      shortLabel: L('Laudes', 'Lauds', 'Laudes'),
      hint: L('Louange du matin', 'Morning praise', 'Alabanza de la mañana')
    };
  }
  if (h < 9.5) {
    return {
      key: 'prime',
      label: L('Prime', 'Prime', 'Prima'),
      shortLabel: L('Prime', 'Prime', 'Prima'),
      hint: L('Première heure du jour', 'First hour of the day', 'Primera hora del día')
    };
  }
  if (h < 11.5) {
    return {
      key: 'tierce',
      label: L('Tierce', 'Terce', 'Tercia'),
      shortLabel: L('Tierce', 'Terce', 'Tercia'),
      hint: L('Milieu de matinée', 'Mid-morning', 'Media mañana')
    };
  }
  if (h < 14.5) {
    return {
      key: 'sexte',
      label: L('Sexte', 'Sext', 'Sexta'),
      shortLabel: L('Sexte', 'Sext', 'Sexta'),
      hint: L('Heure de midi', 'Midday hour', 'Hora del mediodía')
    };
  }
  if (h < 17.0) {
    return {
      key: 'none',
      label: L('None', 'None', 'Nona'),
      shortLabel: L('None · 15 h', 'None · 3 PM', 'Nona · 15 h'),
      hint: L('Milieu d’après-midi', 'Mid-afternoon', 'Media tarde')
    };
  }
  if (h < 20.5) {
    return {
      key: 'vepres',
      label: L('Vêpres', 'Vespers', 'Vísperas'),
      shortLabel: L('Vêpres', 'Vespers', 'Vísperas'),
      hint: L('Office du soir', 'Evening Office', 'Oficio de la tarde')
    };
  }
  return {
    key: 'complies',
    label: L('Complies', 'Compline', 'Completas'),
    shortLabel: L('Complies', 'Compline', 'Completas'),
    hint: L('Prière avant le repos', 'Night prayer before rest', 'Oración antes del descanso')
  };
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
