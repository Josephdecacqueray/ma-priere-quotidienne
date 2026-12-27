import { L } from './i18n.js';

/**
 * Retourne la date locale au format YYYY-MM-DD (évite tout décalage UTC autour de minuit).
 */
export function localTodayIso(d = new Date()) {
  const dt = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Calcul de la date de Pâques (calendrier grégorien, algorithme de Meeus/Jones/Butcher).
 */
export function getEasterDate(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = mars, 4 = avril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function dayNum(d) {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function getAdventStart(year) {
  // 4e dimanche avant Noël (dimanche le plus proche du 30 novembre)
  const nov30 = new Date(year, 10, 30);
  const dow = nov30.getDay(); // 0 = dimanche
  const offset = dow <= 3 ? -dow : 7 - dow;
  return addDays(nov30, offset);
}

function getLastSundayOfOctober(year) {
  // Fête du Christ-Roi dans le Missel de 1962 : dernier dimanche d'octobre
  const oct31 = new Date(year, 9, 31);
  return addDays(oct31, -oct31.getDay());
}

export const LITURGICAL_RITE_KEY = 'mpq_liturgical_rite';

export function getLiturgicalRite() {
  try {
    const v = localStorage.getItem(LITURGICAL_RITE_KEY);
    if (v === 'ordinary' || v === '1962') return v;
  } catch {
    // Ignoré
  }
  return '1962';
}

export function setLiturgicalRite(rite) {
  const clean = rite === 'ordinary' ? 'ordinary' : '1962';
  try {
    localStorage.setItem(LITURGICAL_RITE_KEY, clean);
  } catch {
    // Ignoré
  }
  return clean;
}

export function getLiturgicalRiteLabel(rite = getLiturgicalRite()) {
  return rite === 'ordinary'
    ? L('Forme ordinaire (1970)', 'Ordinary Form (1970)', 'Forma ordinaria (1970)')
    : L('Missel 1962', '1962 Missal', 'Misal 1962');
}

/**
 * Normalise un titre liturgique français (helper unique partagé Missel / Bréviaire / Accueil).
 */
export function formatLiturgicalLabel(s) {
  return String(s || '')
    .replace(/\bEvêque/g, 'Évêque')
    .replace(/\b([Ll])[’']Eglise\b/g, '$1’Église')
    .replace(/\b1ère\b/g, '1re')
    .replace(/\b(\d+)ème\b/g, '$1e')
    .replace(/Guadaloupé/g, 'Guadalupe');
}

/**
 * Convertit un numéro de psaume Vulgate (Septante) en numéro hébreu (Massorétique).
 */
export function vulgateToHebrewPsalm(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 1;
  if (v <= 8 || v >= 148) return v;
  if (v === 9) return 9;
  if (v >= 10 && v <= 112) return v + 1;
  if (v === 113) return 114;
  if (v === 114 || v === 115) return 116;
  if (v >= 116 && v <= 145) return v + 1;
  return 147;
}

export function getHebrewPsalmLabel(vulgateNum) {
  const n = Number(vulgateNum);
  if (!Number.isFinite(n) || n <= 8 || n >= 148) return null;
  if (n === 9) return '9-10';
  if (n >= 10 && n <= 112) return String(n + 1);
  if (n === 113) return '114-115';
  if (n === 114 || n === 115) return '116';
  if (n >= 116 && n <= 145) return String(n + 1);
  if (n === 146 || n === 147) return '147';
  return null;
}

const colGoldWhite = () => L('Or & Blanc', 'Gold & White', 'Oro y Blanco');
const colWhite = () => L('Blanc', 'White', 'Blanco');
const colViolet = () => L('Violet', 'Violet', 'Morado');
const colRose = () => L('Rose', 'Rose', 'Rosa');
const colRed = () => L('Rouge', 'Red', 'Rojo');
const colMarianBlue = () => L('Bleu marial & Blanc', 'Marian Blue & White', 'Azul mariano y Blanco');
const colGreen = () => L('Vert', 'Green', 'Verde');
const colRedViolet = () => L('Rouge & Violet', 'Red & Violet', 'Rojo y Morado');
const colBlack = () => L('Noir', 'Black', 'Negro');
const colVioletWhite = () => L('Violet & Blanc', 'Violet & White', 'Morado y Blanco');

/**
 * Retourne le temps liturgique selon le calendrier romain général actuel (Forme ordinaire / Temps ordinaire).
 */
export function getOrdinaryLiturgicalSeason(date = new Date()) {
  const y = date.getFullYear();
  const cur = dayNum(date);
  const christmas = dayNum(new Date(y, 11, 25));
  const advent = dayNum(getAdventStart(y));
  const gaudete = dayNum(addDays(getAdventStart(y), 14));
  const jan1 = dayNum(new Date(y, 0, 1));
  // Épiphanie en France : dimanche entre le 2 et le 8 janvier ; Baptême du Seigneur : dimanche suivant
  const jan2 = new Date(y, 0, 2);
  const epiOffset = (7 - jan2.getDay()) % 7;
  const epiphanyDate = addDays(jan2, epiOffset);
  const baptismDate = epiphanyDate.getDate() >= 7 ? addDays(epiphanyDate, 1) : addDays(epiphanyDate, 7);
  const epiphany = dayNum(epiphanyDate);
  const baptism = dayNum(baptismDate);

  const easterDate = getEasterDate(y);
  const ashWednesday = dayNum(addDays(easterDate, -46));
  const laetare = dayNum(addDays(easterDate, -21));
  const palmSunday = dayNum(addDays(easterDate, -7));
  const holyThursday = dayNum(addDays(easterDate, -3));
  const goodFriday = dayNum(addDays(easterDate, -2));
  const holySaturday = dayNum(addDays(easterDate, -1));
  const easter = dayNum(easterDate);
  const ascension = dayNum(addDays(easterDate, 39));
  const pentecost = dayNum(addDays(easterDate, 49));
  const trinity = dayNum(addDays(easterDate, 56));
  const corpusChristi = dayNum(addDays(easterDate, 63));
  const sacredHeart = dayNum(addDays(easterDate, 68));
  const christKing = dayNum(addDays(getAdventStart(y), -7));
  const allSaints = dayNum(new Date(y, 10, 1));
  const allSouls = dayNum(new Date(y, 10, 2));
  const assumption = dayNum(new Date(y, 7, 15));
  const immDate = new Date(y, 11, 8);
  const immaculate = dayNum(immDate.getDay() === 0 ? new Date(y, 11, 9) : immDate);
  // Solennités mobiles / transférables en Forme ordinaire : S. Joseph (19 mars), Annonciation (25 mars)
  const calcOrdinaryTransfer = (monthIdx, dayOfMonth) => {
    let dt = new Date(y, monthIdx, dayOfMonth);
    const dn = dayNum(dt);
    // Si Semaine Sainte (Rameaux..Pâques) ou Octave de Pâques : reporté au lundi après l'Octave (Pâques + 8)
    if (dn >= palmSunday && dn <= dayNum(addDays(easterDate, 7))) {
      return dayNum(addDays(easterDate, 8));
    }
    // Si dimanche de Carême : reporté au lundi suivant
    if (dt.getDay() === 0 && dn >= ashWednesday && dn < palmSunday) {
      return dayNum(addDays(dt, 1));
    }
    return dn;
  };
  const stJosephOrd = calcOrdinaryTransfer(2, 19);
  const annunciationOrd = calcOrdinaryTransfer(2, 25);

  if (cur === christmas) return { key: 'christmas', name: L('Nativité du Seigneur', 'Nativity of the Lord', 'Natividad del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === jan1) return { key: 'christmas', name: L('Sainte Marie, Mère de Dieu', 'Mary, Mother of God', 'Santa María, Madre de Dios'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === epiphany) return { key: 'christmas', name: L('Épiphanie du Seigneur', 'Epiphany of the Lord', 'Epifanía del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === baptism) return { key: 'christmas', name: L('Baptême du Seigneur', 'Baptism of the Lord', 'Bautismo del Señor'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === stJosephOrd) return { key: 'solemnity', name: L('Saint Joseph, époux de la Vierge Marie', 'St. Joseph, Spouse of the Blessed Virgin Mary', 'San José, esposo de la Virgen María'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === annunciationOrd) return { key: 'solemnity', name: L('Annonciation du Seigneur', 'Annunciation of the Lord', 'Anunciación del Señor'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ashWednesday) return { key: 'lent', name: L('Mercredi des Cendres', 'Ash Wednesday', 'Miércoles de Ceniza'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === laetare) return { key: 'lent', name: L('Dimanche de Lætare', 'Laetare Sunday', 'Domingo de Lætare'), colorLabel: colRose(), rgb: '176, 98, 122', accentHex: '#B0627A' };
  if (cur === palmSunday) return { key: 'holy_week', name: L('Dimanche des Rameaux', 'Palm Sunday', 'Domingo de Ramos'), colorLabel: colRed(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holyThursday) return { key: 'holy_week', name: L('Jeudi Saint', 'Holy Thursday', 'Jueves Santo'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === goodFriday) return { key: 'holy_week', name: L('Vendredi Saint', 'Good Friday', 'Viernes Santo'), colorLabel: colRed(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holySaturday) return { key: 'holy_week', name: L('Samedi Saint', 'Holy Saturday', 'Sábado Santo'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === easter) return { key: 'easter', name: L('Dimanche de Pâques', 'Easter Sunday', 'Domingo de Pascua'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ascension) return { key: 'easter', name: L('Ascension du Seigneur', 'Ascension of the Lord', 'Ascensión del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === pentecost) return { key: 'pentecost', name: L('Dimanche de la Pentecôte', 'Pentecost Sunday', 'Domingo de Pentecostés'), colorLabel: colRed(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === trinity) return { key: 'solemnity', name: L('Sainte Trinité', 'Most Holy Trinity', 'Santísima Trinidad'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === corpusChristi) return { key: 'solemnity', name: L('Saint-Sacrement (Fête-Dieu)', 'Corpus Christi', 'Corpus Christi'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === sacredHeart) return { key: 'solemnity', name: L('Sacré-Cœur de Jésus', 'Most Sacred Heart of Jesus', 'Sagrado Corazón de Jesús'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === assumption) return { key: 'solemnity', name: L('Assomption de la Vierge Marie', 'Assumption of the Blessed Virgin Mary', 'Asunción de la Virgen María'), colorLabel: colMarianBlue(), rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === allSaints) return { key: 'solemnity', name: L('Toussaint', 'All Saints’ Day', 'Todos los Santos'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSouls) return { key: 'all_souls', name: L('Commémoration des fidèles défunts', 'All Souls’ Day', 'Conmemoración de los Fieles Difuntos'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === christKing) return { key: 'solemnity', name: L('Christ, Roi de l’Univers', 'Christ the King of the Universe', 'Cristo, Rey del Universo'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === immaculate) return { key: 'solemnity', name: L('Immaculée Conception', 'Immaculate Conception', 'Inmaculada Concepción'), colorLabel: colMarianBlue(), rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === gaudete) return { key: 'advent', name: L('Dimanche de Gaudete', 'Gaudete Sunday', 'Domingo de Gaudete'), colorLabel: colRose(), rgb: '176, 98, 122', accentHex: '#B0627A' };

  if (cur <= baptism || cur >= christmas) {
    return { key: 'christmas', name: L('Temps de Noël', 'Christmas Time', 'Tiempo de Navidad'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  }
  if (cur >= advent && cur < christmas) {
    return { key: 'advent', name: L('Temps de l’Avent', 'Advent', 'Tiempo de Adviento'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur >= ashWednesday && cur < palmSunday) {
    return { key: 'lent', name: L('Temps du Carême', 'Lent', 'Tiempo de Cuaresma'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur > palmSunday && cur < easter) {
    return { key: 'holy_week', name: L('Semaine Sainte', 'Holy Week', 'Semana Santa'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur >= easter && cur < pentecost) {
    return { key: 'easter', name: L('Temps Pascal', 'Easter Time', 'Tiempo Pascual'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  }
  return { key: 'ordinary', name: L('Temps ordinaire', 'Ordinary Time', 'Tiempo ordinario'), colorLabel: colGreen(), rgb: '47, 104, 74', accentHex: '#2F684A' };
}

/**
 * Retourne le temps liturgique et sa couleur associée selon le rite choisi (1962 ou Forme ordinaire).
 */
export function getLiturgicalSeason(date = new Date(), rite = getLiturgicalRite()) {
  if (rite === 'ordinary') return getOrdinaryLiturgicalSeason(date);
  const y = date.getFullYear();
  const cur = dayNum(date);

  const christmas = dayNum(new Date(y, 11, 25));
  const advent = dayNum(getAdventStart(y));
  const gaudete = dayNum(addDays(getAdventStart(y), 14)); // 3e dimanche de l'Avent (Rose)
  const jan1 = dayNum(new Date(y, 0, 1));
  const epiphany = dayNum(new Date(y, 0, 6));
  const baptism1962 = dayNum(new Date(y, 0, 13)); // 13 janvier : Baptême de N.-S. (clôture du Temps de Noël)
  const purification = dayNum(new Date(y, 1, 2)); // 2 février : Purification de la B.V.M.
  const stJosephRaw = new Date(y, 2, 19);
  const easterDate = getEasterDate(y);
  const septuagesima = dayNum(addDays(easterDate, -63));
  const ashWednesday = dayNum(addDays(easterDate, -46));
  const laetare = dayNum(addDays(easterDate, -21)); // 4e dimanche de Carême (Rose)
  const passionSunday = dayNum(addDays(easterDate, -14)); // 1er dimanche de la Passion
  const palmSunday = dayNum(addDays(easterDate, -7));
  const holyThursday = dayNum(addDays(easterDate, -3));
  const goodFriday = dayNum(addDays(easterDate, -2));
  const holySaturday = dayNum(addDays(easterDate, -1));
  const easter = dayNum(easterDate);
  const ascension = dayNum(addDays(easterDate, 39));
  const pentecost = dayNum(addDays(easterDate, 49));
  const trinitySunday = dayNum(addDays(easterDate, 56));
  const corpusChristi = dayNum(addDays(easterDate, 60));
  const sacredHeart = dayNum(addDays(easterDate, 68));
  // 1962 : Saint Joseph (19 mars) transféré au 20 mars si dimanche de Carême, ou au mardi après Quasimodo (Pâques+9) / lundi après Quasimodo (Pâques+8) si Semaine Sainte
  const stJosephRawDn = dayNum(stJosephRaw);
  const stJoseph = (stJosephRawDn >= palmSunday && stJosephRawDn <= dayNum(addDays(easterDate, 7)))
    ? dayNum(addDays(easterDate, 8))
    : (stJosephRaw.getDay() === 0 ? dayNum(new Date(y, 2, 20)) : stJosephRawDn);
  const stsPeterPaul = dayNum(new Date(y, 5, 29));
  const assumption = dayNum(new Date(y, 7, 15));
  const christKing = dayNum(getLastSundayOfOctober(y));
  const allSaints = dayNum(new Date(y, 10, 1));
  // Commémoration des fidèles défunts : 2 nov., transférée au 3 nov. si le 2 nov. tombe un dimanche
  const nov2Date = new Date(y, 10, 2);
  const allSouls = dayNum(nov2Date.getDay() === 0 ? new Date(y, 10, 3) : nov2Date);
  const immaculate = dayNum(new Date(y, 11, 8));

  // Fêtes de 1re classe majeures (couleurs selon les rubriques de 1962)
  if (cur === christmas) return { key: 'christmas', name: L('Nativité du Seigneur', 'Nativity of the Lord', 'Natividad del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === jan1) return { key: 'christmas', name: L('Octave de la Nativité', 'Octave of the Nativity', 'Octava de la Natividad'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === epiphany) return { key: 'christmas', name: L('Épiphanie du Seigneur', 'Epiphany of the Lord', 'Epifanía del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === purification) return { key: cur >= septuagesima ? 'solemnity' : 'after_epiphany', name: L('Purification de la Sainte Vierge', 'Purification of the Blessed Virgin Mary', 'Purificación de la Santísima Virgen'), colorLabel: colWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ashWednesday) return { key: 'lent', name: L('Mercredi des Cendres', 'Ash Wednesday', 'Miércoles de Ceniza'), colorLabel: colViolet(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === laetare) return { key: 'lent', name: L('Dimanche de Lætare', 'Laetare Sunday', 'Domingo de Lætare'), colorLabel: colRose(), rgb: '176, 98, 122', accentHex: '#B0627A' };
  if (cur === palmSunday) return { key: 'holy_week', name: L('Dimanche des Rameaux', 'Palm Sunday', 'Domingo de Ramos'), colorLabel: colRedViolet(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holyThursday) return { key: 'holy_week', name: L('Jeudi Saint', 'Holy Thursday', 'Jueves Santo'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === goodFriday) return { key: 'holy_week', name: L('Vendredi Saint', 'Good Friday', 'Viernes Santo'), colorLabel: colBlack(), rgb: '62, 66, 82', accentHex: '#3E4252' };
  if (cur === holySaturday) return { key: 'holy_week', name: L('Samedi Saint', 'Holy Saturday', 'Sábado Santo'), colorLabel: colVioletWhite(), rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === easter) return { key: 'easter', name: L('Dimanche de Pâques', 'Easter Sunday', 'Domingo de Pascua'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ascension) return { key: 'easter', name: L('Ascension du Seigneur', 'Ascension of the Lord', 'Ascensión del Señor'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === pentecost) return { key: 'pentecost', name: L('Dimanche de la Pentecôte', 'Pentecost Sunday', 'Domingo de Pentecostés'), colorLabel: colRed(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === trinitySunday) return { key: 'solemnity', name: L('Très Sainte Trinité', 'Most Holy Trinity', 'Santísima Trinidad'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === corpusChristi) return { key: 'solemnity', name: L('Fête-Dieu (Saint-Sacrement)', 'Corpus Christi', 'Corpus Christi'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === sacredHeart) return { key: 'solemnity', name: L('Sacré-Cœur de Jésus', 'Most Sacred Heart of Jesus', 'Sagrado Corazón de Jesús'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === stJoseph) return { key: 'solemnity', name: L('Saint Joseph', 'St. Joseph', 'San José'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === stsPeterPaul) return { key: 'pentecost', name: L('Saints Pierre et Paul', 'Sts. Peter and Paul', 'Santos Pedro y Pablo'), colorLabel: colRed(), rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === assumption) return { key: 'solemnity', name: L('Assomption de la Sainte Vierge', 'Assumption of the Blessed Virgin Mary', 'Asunción de la Santísima Virgen'), colorLabel: colMarianBlue(), rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === christKing) return { key: 'solemnity', name: L('Fête du Christ-Roi', 'Feast of Christ the King', 'Fiesta de Cristo Rey'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSaints) return { key: 'solemnity', name: L('Toussaint', 'All Saints’ Day', 'Todos los Santos'), colorLabel: colGoldWhite(), rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSouls) return { key: 'all_souls', name: L('Commémoration des fidèles défunts', 'All Souls’ Day', 'Conmemoración de los Fieles Difuntos'), colorLabel: colBlack(), rgb: '62, 66, 82', accentHex: '#3E4252' };
  if (cur === immaculate) return { key: 'solemnity', name: L('Immaculée Conception', 'Immaculate Conception', 'Inmaculada Concepción'), colorLabel: colMarianBlue(), rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === gaudete) return { key: 'advent', name: L('Dimanche de Gaudete', 'Gaudete Sunday', 'Domingo de Gaudete'), colorLabel: colRose(), rgb: '176, 98, 122', accentHex: '#B0627A' };

  // Temps de Noël (25 déc. -> 13 janvier inclus dans le rite de 1962)
  if (cur <= baptism1962 || cur >= christmas) {
    return {
      key: 'christmas',
      name: L('Temps de Noël', 'Christmastide', 'Tiempo de Navidad'),
      colorLabel: colGoldWhite(),
      rgb: '154, 120, 68',
      accentHex: '#9A7844'
    };
  }

  // Temps de l'Avent
  if (cur >= advent && cur < christmas) {
    return {
      key: 'advent',
      name: L("Temps de l'Avent", 'Advent', 'Tiempo de Adviento'),
      colorLabel: colViolet(),
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps après l'Épiphanie (14 janvier -> veille de la Septuagésime)
  if (cur > baptism1962 && cur < septuagesima) {
    return {
      key: 'after_epiphany',
      name: L("Temps après l'Épiphanie", 'Time after Epiphany', 'Tiempo después de Epifanía'),
      colorLabel: colGreen(),
      rgb: '47, 104, 74',
      accentHex: '#2F684A'
    };
  }

  // Temps de la Septuagésime (Septuagésime, Sexagésime, Quinquagésime — Violet)
  if (cur >= septuagesima && cur < ashWednesday) {
    return {
      key: 'septuagesima',
      name: L('Temps de la Septuagésime', 'Septuagesimatide', 'Tiempo de Septuagésima'),
      colorLabel: colViolet(),
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps du Carême (Mercredi des Cendres -> veille du Dimanche de la Passion)
  if (cur >= ashWednesday && cur < passionSunday) {
    return {
      key: 'lent',
      name: L('Temps du Carême', 'Lent', 'Tiempo de Cuaresma'),
      colorLabel: colViolet(),
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps de la Passion (1er Dimanche de la Passion -> veille des Rameaux)
  if (cur >= passionSunday && cur < palmSunday) {
    return {
      key: 'passiontide',
      name: L('Temps de la Passion', 'Passiontide', 'Tiempo de Pasión'),
      colorLabel: colViolet(),
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Semaine Sainte (Lundi–Mercredi Saints : Violet)
  if (cur > palmSunday && cur < easter) {
    return {
      key: 'holy_week',
      name: L('Semaine Sainte', 'Holy Week', 'Semana Santa'),
      colorLabel: colViolet(),
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Octave de la Pentecôte (Rouge jusqu'au samedi des Quatre-Temps de Pentecôte)
  if (cur > pentecost && cur < trinitySunday) {
    return {
      key: 'pentecost',
      name: L('Octave de la Pentecôte', 'Octave of Pentecost', 'Octava de Pentecostés'),
      colorLabel: colRed(),
      rgb: '164, 69, 48',
      accentHex: '#A44530'
    };
  }

  // Temps Pascal (Pâques -> veille de la Pentecôte)
  if (cur >= easter && cur < pentecost) {
    return {
      key: 'easter',
      name: L('Temps Pascal', 'Eastertide', 'Tiempo Pascual'),
      colorLabel: colGoldWhite(),
      rgb: '154, 120, 68',
      accentHex: '#9A7844'
    };
  }

  // Temps après la Pentecôte (Vert)
  return {
    key: 'after_pentecost',
    name: L('Temps après la Pentecôte', 'Time after Pentecost', 'Tiempo después de Pentecostés'),
    colorLabel: colGreen(),
    rgb: '47, 104, 74',
    accentHex: '#2F684A'
  };
}

export const ROSARY_CYCLE_STORAGE_KEY = 'mpq_rosary_cycle_mode';

export function getRosaryCycleMode() {
  try {
    const v = localStorage.getItem(ROSARY_CYCLE_STORAGE_KEY);
    if (v === '20' || v === 'trad') return v;
  } catch {
    // Ignoré
  }
  return 'trad';
}

/**
 * Résumé léger du mystère du chapelet du jour (respecte le cycle traditionnel à 15 mystères ou le cycle à 20 mystères).
 */
export function getTodayRosarySummary(date = new Date()) {
  const dow = date.getDay();
  const mode = getRosaryCycleMode();
  if (mode === 'trad') {
    if (dow === 1 || dow === 4) {
      return {
        key: 'joyeux',
        title: L('Mystères joyeux', 'Joyful Mysteries', 'Misterios Gozosos'),
        daysLabel: L('Lundi et Jeudi', 'Monday & Thursday', 'Lunes y Jueves')
      };
    }
    if (dow === 2 || dow === 5) {
      return {
        key: 'douloureux',
        title: L('Mystères douloureux', 'Sorrowful Mysteries', 'Misterios Dolorosos'),
        daysLabel: L('Mardi et Vendredi', 'Tuesday & Friday', 'Martes y Viernes')
      };
    }
    return {
      key: 'glorieux',
      title: L('Mystères glorieux', 'Glorious Mysteries', 'Misterios Gloriosos'),
      daysLabel: L('Mercredi, Samedi et Dimanche', 'Wednesday, Saturday & Sunday', 'Miércoles, Sábado y Domingo')
    };
  }
  if (dow === 1 || dow === 6) {
    return {
      key: 'joyeux',
      title: L('Mystères joyeux', 'Joyful Mysteries', 'Misterios Gozosos'),
      daysLabel: L('Lundi et Samedi', 'Monday & Saturday', 'Lunes y Sábado')
    };
  }
  if (dow === 4) {
    return {
      key: 'lumineux',
      title: L('Mystères lumineux', 'Luminous Mysteries', 'Misterios Luminosos'),
      daysLabel: L('Jeudi', 'Thursday', 'Jueves')
    };
  }
  if (dow === 2 || dow === 5) {
    return {
      key: 'douloureux',
      title: L('Mystères douloureux', 'Sorrowful Mysteries', 'Misterios Dolorosos'),
      daysLabel: L('Mardi et Vendredi', 'Tuesday & Friday', 'Martes y Viernes')
    };
  }
  return {
    key: 'glorieux',
    title: L('Mystères glorieux', 'Glorious Mysteries', 'Misterios Gloriosos'),
    daysLabel: L('Mercredi et Dimanche', 'Wednesday & Sunday', 'Miércoles y Domingo')
  };
}
