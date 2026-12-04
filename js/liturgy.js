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
  const immaculate = dayNum(new Date(y, 11, 8));

  if (cur === christmas) return { key: 'christmas', name: 'Nativité du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === jan1) return { key: 'christmas', name: 'Sainte Marie, Mère de Dieu', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === epiphany) return { key: 'christmas', name: 'Épiphanie du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === baptism) return { key: 'christmas', name: 'Baptême du Seigneur', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ashWednesday) return { key: 'lent', name: 'Mercredi des Cendres', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === laetare) return { key: 'lent', name: 'Dimanche de Lætare', colorLabel: 'Rose', rgb: '176, 98, 122', accentHex: '#B0627A' };
  if (cur === palmSunday) return { key: 'holy_week', name: 'Dimanche des Rameaux', colorLabel: 'Rouge', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holyThursday) return { key: 'holy_week', name: 'Jeudi Saint', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === goodFriday) return { key: 'holy_week', name: 'Vendredi Saint', colorLabel: 'Rouge', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holySaturday) return { key: 'holy_week', name: 'Samedi Saint', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === easter) return { key: 'easter', name: 'Dimanche de Pâques', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ascension) return { key: 'easter', name: 'Ascension du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === pentecost) return { key: 'pentecost', name: 'Dimanche de la Pentecôte', colorLabel: 'Rouge', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === trinity) return { key: 'solemnity', name: 'Sainte Trinité', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === corpusChristi) return { key: 'solemnity', name: 'Saint-Sacrement (Fête-Dieu)', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === sacredHeart) return { key: 'solemnity', name: 'Sacré-Cœur de Jésus', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === assumption) return { key: 'solemnity', name: 'Assomption de la Vierge Marie', colorLabel: 'Bleu marial & Blanc', rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === allSaints) return { key: 'solemnity', name: 'Toussaint', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSouls) return { key: 'all_souls', name: 'Commémoration des fidèles défunts', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === christKing) return { key: 'solemnity', name: 'Christ, Roi de l’Univers', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === immaculate) return { key: 'solemnity', name: 'Immaculée Conception', colorLabel: 'Bleu marial & Blanc', rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === gaudete) return { key: 'advent', name: 'Dimanche de Gaudete', colorLabel: 'Rose', rgb: '176, 98, 122', accentHex: '#B0627A' };

  if (cur <= baptism || cur >= christmas) {
    return { key: 'christmas', name: 'Temps de Noël', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  }
  if (cur >= advent && cur < christmas) {
    return { key: 'advent', name: 'Temps de l’Avent', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur >= ashWednesday && cur < palmSunday) {
    return { key: 'lent', name: 'Temps du Carême', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur > palmSunday && cur < easter) {
    return { key: 'holy_week', name: 'Semaine Sainte', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  }
  if (cur >= easter && cur < pentecost) {
    return { key: 'easter', name: 'Temps Pascal', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  }
  return { key: 'ordinary', name: 'Temps ordinaire', colorLabel: 'Vert', rgb: '47, 104, 74', accentHex: '#2F684A' };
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
  const stJoseph = dayNum(new Date(y, 2, 19));
  const stsPeterPaul = dayNum(new Date(y, 5, 29));
  const assumption = dayNum(new Date(y, 7, 15));
  const christKing = dayNum(getLastSundayOfOctober(y));
  const allSaints = dayNum(new Date(y, 10, 1));
  // Commémoration des fidèles défunts : 2 nov., transférée au 3 nov. si le 2 nov. tombe un dimanche
  const nov2Date = new Date(y, 10, 2);
  const allSouls = dayNum(nov2Date.getDay() === 0 ? new Date(y, 10, 3) : nov2Date);
  const immaculate = dayNum(new Date(y, 11, 8));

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

  // Fêtes de 1re classe majeures (couleurs selon les rubriques de 1962)
  if (cur === christmas) return { key: 'christmas', name: 'Nativité du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === jan1) return { key: 'christmas', name: 'Octave de la Nativité', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === epiphany) return { key: 'christmas', name: 'Épiphanie du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === purification && cur < septuagesima) return { key: 'christmas', name: 'Purification de la Sainte Vierge', colorLabel: 'Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ashWednesday) return { key: 'lent', name: 'Mercredi des Cendres', colorLabel: 'Violet', rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === laetare) return { key: 'lent', name: 'Dimanche de Lætare', colorLabel: 'Rose', rgb: '176, 98, 122', accentHex: '#B0627A' };
  if (cur === palmSunday) return { key: 'holy_week', name: 'Dimanche des Rameaux', colorLabel: 'Rouge & Violet', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === holyThursday) return { key: 'holy_week', name: 'Jeudi Saint', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === goodFriday) return { key: 'holy_week', name: 'Vendredi Saint', colorLabel: 'Noir', rgb: '62, 66, 82', accentHex: '#3E4252' };
  if (cur === holySaturday) return { key: 'holy_week', name: 'Samedi Saint', colorLabel: 'Violet & Blanc', rgb: '103, 74, 138', accentHex: '#674A8A' };
  if (cur === easter) return { key: 'easter', name: 'Dimanche de Pâques', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === ascension) return { key: 'easter', name: 'Ascension du Seigneur', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === pentecost) return { key: 'pentecost', name: 'Dimanche de la Pentecôte', colorLabel: 'Rouge', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === trinitySunday) return { key: 'solemnity', name: 'Très Sainte Trinité', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === corpusChristi) return { key: 'solemnity', name: 'Fête-Dieu (Saint-Sacrement)', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === sacredHeart) return { key: 'solemnity', name: 'Sacré-Cœur de Jésus', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === stJoseph && cur < palmSunday) return { key: 'solemnity', name: 'Saint Joseph', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === stsPeterPaul) return { key: 'pentecost', name: 'Saints Pierre et Paul', colorLabel: 'Rouge', rgb: '164, 69, 48', accentHex: '#A44530' };
  if (cur === assumption) return { key: 'solemnity', name: 'Assomption de la Sainte Vierge', colorLabel: 'Bleu marial & Blanc', rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === christKing) return { key: 'solemnity', name: 'Fête du Christ-Roi', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSaints) return { key: 'solemnity', name: 'Toussaint', colorLabel: 'Or & Blanc', rgb: '154, 120, 68', accentHex: '#9A7844' };
  if (cur === allSouls) return { key: 'all_souls', name: 'Commémoration des fidèles défunts', colorLabel: 'Noir', rgb: '62, 66, 82', accentHex: '#3E4252' };
  if (cur === immaculate) return { key: 'solemnity', name: 'Immaculée Conception', colorLabel: 'Bleu marial & Blanc', rgb: '46, 62, 130', accentHex: '#2E3E82' };
  if (cur === gaudete) return { key: 'advent', name: 'Dimanche de Gaudete', colorLabel: 'Rose', rgb: '176, 98, 122', accentHex: '#B0627A' };

  // Temps de Noël (25 déc. -> 13 janvier inclus dans le rite de 1962)
  if (cur <= baptism1962 || cur >= christmas) {
    return {
      key: 'christmas',
      name: 'Temps de Noël',
      colorLabel: 'Or & Blanc',
      rgb: '154, 120, 68',
      accentHex: '#9A7844'
    };
  }

  // Temps de l'Avent
  if (cur >= advent && cur < christmas) {
    return {
      key: 'advent',
      name: "Temps de l'Avent",
      colorLabel: 'Violet',
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps après l'Épiphanie (14 janvier -> veille de la Septuagésime)
  if (cur > baptism1962 && cur < septuagesima) {
    return {
      key: 'after_epiphany',
      name: "Temps après l'Épiphanie",
      colorLabel: 'Vert',
      rgb: '47, 104, 74',
      accentHex: '#2F684A'
    };
  }

  // Temps de la Septuagésime (Septuagésime, Sexagésime, Quinquagésime — Violet)
  if (cur >= septuagesima && cur < ashWednesday) {
    return {
      key: 'septuagesima',
      name: 'Temps de la Septuagésime',
      colorLabel: 'Violet',
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps du Carême (Mercredi des Cendres -> veille du Dimanche de la Passion)
  if (cur >= ashWednesday && cur < passionSunday) {
    return {
      key: 'lent',
      name: 'Temps du Carême',
      colorLabel: 'Violet',
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Temps de la Passion (1er Dimanche de la Passion -> veille des Rameaux)
  if (cur >= passionSunday && cur < palmSunday) {
    return {
      key: 'passiontide',
      name: 'Temps de la Passion',
      colorLabel: 'Violet',
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Semaine Sainte (Lundi–Mercredi Saints : Violet)
  if (cur > palmSunday && cur < easter) {
    return {
      key: 'holy_week',
      name: 'Semaine Sainte',
      colorLabel: 'Violet',
      rgb: '103, 74, 138',
      accentHex: '#674A8A'
    };
  }

  // Octave de la Pentecôte (Rouge jusqu'au samedi des Quatre-Temps de Pentecôte)
  if (cur > pentecost && cur < trinitySunday) {
    return {
      key: 'pentecost',
      name: 'Octave de la Pentecôte',
      colorLabel: 'Rouge',
      rgb: '164, 69, 48',
      accentHex: '#A44530'
    };
  }

  // Temps Pascal (Pâques -> veille de la Pentecôte)
  if (cur >= easter && cur < pentecost) {
    return {
      key: 'easter',
      name: 'Temps Pascal',
      colorLabel: 'Or & Blanc',
      rgb: '154, 120, 68',
      accentHex: '#9A7844'
    };
  }

  // Temps après la Pentecôte (Vert)
  return {
    key: 'after_pentecost',
    name: 'Temps après la Pentecôte',
    colorLabel: 'Vert',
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
    if (dow === 1 || dow === 4) return { key: 'joyeux', title: 'Mystères joyeux', daysLabel: 'Lundi et Jeudi' };
    if (dow === 2 || dow === 5) return { key: 'douloureux', title: 'Mystères douloureux', daysLabel: 'Mardi et Vendredi' };
    return { key: 'glorieux', title: 'Mystères glorieux', daysLabel: 'Mercredi, Samedi et Dimanche' };
  }
  if (dow === 1 || dow === 6) return { key: 'joyeux', title: 'Mystères joyeux', daysLabel: 'Lundi et Samedi' };
  if (dow === 4) return { key: 'lumineux', title: 'Mystères lumineux', daysLabel: 'Jeudi' };
  if (dow === 2 || dow === 5) return { key: 'douloureux', title: 'Mystères douloureux', daysLabel: 'Mardi et Vendredi' };
  return { key: 'glorieux', title: 'Mystères glorieux', daysLabel: 'Mercredi et Dimanche' };
}
