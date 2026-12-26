/* =========================================================
   LECTURES DU JOUR — MISSEL 1962 & FORME ORDINAIRE (TEMPS ORDINAIRE)
   - Forme extraordinaire : Missel romain 1962 (Introït à Postcommunion)
   - Forme ordinaire : Calendrier romain général (Paul VI) + Lectionnaire
     résolu 100 % hors connexion sur la Sainte Bible (Crampon 1923 & Vulgate)
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { getLiturgicalRite } from './liturgy.js';
import { isModuleEnabled } from './modules.js';
import { createCollapsibleToc } from './collapsible-ui.js';
import { getActiveServiceWorkerRegistration } from './push.js';
import { L, t, getLanguage, getLocaleCode } from './i18n.js';
import { BoundedMap, fetchJsonDeduped } from './modules/cache-utils.js';
import {
  getMissalPaperTheme,
  applyPaperThemeToView,
  syncPaperMetaColor,
  areMissalNotesHidden,
  setMissalNotesHidden,
  getMissalFlowMode,
  setMissalFlowMode,
  createPaperComfortBar
} from './modules/missal-paper-mode.js';

let continuousModPromise = null;
function loadContinuousMod() {
  if (!continuousModPromise) continuousModPromise = import('./modules/missal-continuous.js');
  return continuousModPromise;
}

const LANG_MODE_KEY = 'mpq_missal_lang_mode';
const ORDO_1962_CACHE = new BoundedMap(4);
let ordo1970Cache = null;
const CALENDAR_CACHE = new BoundedMap(6);
const ORD_CALENDAR_CACHE = new BoundedMap(6);
const PROPER_CACHE = new BoundedMap(36);
const BIBLE_BOOK_CACHE = new BoundedMap(12);
const I18N_TITLES_1962_CACHE = new BoundedMap(4);
const I18N_TITLES_ORD_CACHE = new BoundedMap(4);
const I18N_TITLES_PROMISES = new Map();
const I18N_MISSAL_META_CACHE = new BoundedMap(4);
const I18N_MISSAL_CHUNK_CACHE = new BoundedMap(12);
const I18N_BIBLE_BOOK_CACHE = new BoundedMap(12);

const BIBLE_ABBR_MAP = {
  gn: 'GEN', gen: 'GEN', genese: 'GEN', ex: 'EXO', exode: 'EXO', lv: 'LEV', nb: 'NUM', dt: 'DEU',
  jos: 'JOS', jg: 'JDG', rt: 'RUT',
  '1s': '1SA', '1sa': '1SA', '2s': '2SA', '2sa': '2SA',
  '1r': '1KI', '1ro': '1KI', '2r': '2KI', '2ro': '2KI',
  '1ch': '1CH', '2ch': '2CH', esd: 'EZR', ne: 'NEH',
  tb: 'TOB', tobie: 'TOB', jdt: 'JDT', est: 'EST', '1m': '1MA', '2m': '2MA',
  jb: 'JOB', ps: 'PSA', psaume: 'PSA', psaumes: 'PSA', pr: 'PRO', qo: 'ECC', eccl: 'ECC',
  ct: 'SNG', cant: 'SNG', sg: 'WIS', si: 'SIR', sir: 'SIR',
  is: 'ISA', isaie: 'ISA', esaie: 'ISA', jr: 'JER', lm: 'LAM', ba: 'BAR', ez: 'EZK', dn: 'DAN',
  os: 'HOS', jl: 'JOL', am: 'AMO', ab: 'OBA', jon: 'JON', mi: 'MIC',
  na: 'NAM', ha: 'HAB', so: 'ZEP', ag: 'HAG', za: 'ZEC', ml: 'MAL',
  mt: 'MAT', matthieu: 'MAT', mc: 'MRK', marc: 'MRK', lc: 'LUK', luc: 'LUK',
  jn: 'JHN', jean: 'JHN', ac: 'ACT', actes: 'ACT', rm: 'ROM', romains: 'ROM',
  '1co': '1CO', '2co': '2CO', ga: 'GAL', ep: 'EPH', ph: 'PHP', col: 'COL',
  '1th': '1TH', '2th': '2TH', '1tm': '1TI', '2tm': '2TI',
  tt: 'TIT', phm: 'PHM', he: 'HEB', hebreux: 'HEB', jc: 'JAS',
  '1p': '1PE', '2p': '2PE', '1jn': '1JN', '2jn': '2JN', '3jn': '3JN',
  jude: 'JUD', jd: 'JUD', ap: 'REV', apoc: 'REV', apocalypse: 'REV'
};

function getOrdSeasonLabel(seasonKey, lang = getLanguage()) {
  if (seasonKey === 'avent') return L('Temps de l’Avent', 'Advent', 'Tiempo de Adviento', lang);
  if (seasonKey === 'noel') return L('Temps de Noël', 'Christmas Time', 'Tiempo de Navidad', lang);
  if (seasonKey === 'careme') return L('Temps du Carême', 'Lent', 'Tiempo de Cuaresma', lang);
  if (seasonKey === 'triduum') return L('Triduum pascal', 'Paschal Triduum', 'Triduo Pascual', lang);
  if (seasonKey === 'pascal') return L('Temps pascal', 'Easter Time', 'Tiempo de Pascua', lang);
  return L('Temps ordinaire', 'Ordinary Time', 'Tiempo Ordinario', lang);
}

const SINGLE_CHAPTER_BOOKS = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);

function getOrdReadingLabel(lt, lang = getLanguage()) {
  switch (lt) {
    case 'lecture_1': return L('Première lecture', 'First Reading', 'Primera lectura', lang);
    case 'lecture_2': return L('Deuxième lecture', 'Second Reading', 'Segunda lectura', lang);
    case 'lecture_3': return L('Troisième lecture', 'Third Reading', 'Tercera lectura', lang);
    case 'lecture_4': return L('Quatrième lecture', 'Fourth Reading', 'Cuarta lectura', lang);
    case 'lecture_5': return L('Cinquième lecture', 'Fifth Reading', 'Quinta lectura', lang);
    case 'lecture_6': return L('Sixième lecture', 'Sixth Reading', 'Sexta lectura', lang);
    case 'lecture_7': return L('Septième lecture', 'Seventh Reading', 'Séptima lectura', lang);
    case 'psaume': return L('Psaume responsorial', 'Responsorial Psalm', 'Salmo responsorial', lang);
    case 'cantique': return L('Cantique biblique', 'Biblical Canticle', 'Cántico bíblico', lang);
    case 'epitre': return L('Épître', 'Epistle', 'Epístola', lang);
    case 'sequence': return L('Séquence', 'Sequence', 'Secuencia', lang);
    case 'entree_messianique': return L('Évangile de la Procession (Rameaux)', 'Gospel of the Procession (Palm Sunday)', 'Evangelio de la Procesión (Ramos)', lang);
    case 'evangile': return L('Évangile du jour', 'Gospel', 'Evangelio del día', lang);
    default: return L('Lecture', 'Reading', 'Lectura', lang);
  }
}

const ORD_SEASON_PRAYERS = {
  avent: {
    collectFr: 'Seigneur notre Dieu, éveillez en nos cœurs le désir d’aller à la rencontre de votre Fils qui vient, afin que, purifiés par sa grâce, nous méritions d’être reçus dans votre Royaume. Par Jésus-Christ notre Seigneur. Amen.',
    collectEn: 'Lord our God, awaken in our hearts the desire to go forth to meet your coming Son, so that, purified by his grace, we may merit to be received into your Kingdom. Through Jesus Christ our Lord. Amen.',
    collectEs: 'Señor, Dios nuestro, despierta en nuestros corazones el deseo de salir al encuentro de tu Hijo que viene, para que, purificados por su gracia, merezcamos ser recibidos en tu Reino. Por Jesucristo nuestro Señor. Amén.',
    collectLa: 'Excita, quaesumus, Domine, corda nostra ad praeparandas Unigeniti tui vias, ut per eius adventum purificatis tibi mentibus servire mereamur. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Nourris de votre Parole et de vos saints mystères, nous vous en prions, Seigneur : faites que nous marchions avec vigilance dans la lumière de votre Fils qui vient. Par Jésus-Christ notre Seigneur. Amen.',
    postCommEn: 'Nourished by your Word and your sacred mysteries, we pray, O Lord: grant that we may walk watchfully in the light of your coming Son. Through Jesus Christ our Lord. Amen.',
    postCommEs: 'Alimentados con tu Palabra y tus santos misterios, te rogamos, Señor: concédenos caminar con vigilancia en la luz de tu Hijo que viene. Por Jesucristo nuestro Señor. Amén.',
    postCommLa: 'Satiati, Domine, muneribus sacris, quaesumus, ut, vigilantes in lumine Filii tui venientis, in tua gratia semper permaneamus. Per Christum Dominum nostrum. Amen.'
  },
  noel: {
    collectFr: 'Dieu éternel et tout-puissant, vous qui avez illuminé la nuit du monde par la naissance de votre Fils unique, accordez-nous de garder en nos cœurs la lumière de sa grâce. Par Jésus-Christ notre Seigneur. Amen.',
    collectEn: 'Almighty and eternal God, who illumined the night of the world by the birth of your only-begotten Son, grant us to keep the light of his grace in our hearts. Through Jesus Christ our Lord. Amen.',
    collectEs: 'Dios todopoderoso y eterno, que iluminaste la noche del mundo con el nacimiento de tu Hijo único, concédenos guardar en nuestros corazones la luz de su gracia. Por Jesucristo nuestro Señor. Amén.',
    collectLa: 'Deus, qui hanc sacratissimam lucem veri luminis illustratione fecisti clarescere, da, quaesumus, ut cuius lucis mysteria in terra cognovimus, eius quoque gaudiis in caelo perfruamur. Per Christum Dominum nostrum. Amen.',
    postCommFr: 'Accordez-nous, Seigneur notre Dieu, de correspondre par toute notre vie au mystère de l’Incarnation de votre Fils bien-aimé, qui vit et règne pour les siècles des siècles. Amen.',
    postCommEn: 'Grant us, Lord our God, to respond with our whole life to the mystery of the Incarnation of your beloved Son, who lives and reigns for ever and ever. Amen.',
    postCommEs: 'Concédenos, Señor Dios nuestro, corresponder con toda nuestra vida al misterio de la Encarnación de tu Hijo amado, que vive y reina por los siglos de los siglos. Amén.',
    postCommLa: 'Praesta, quaesumus, omnipotens Deus, ut, quod in Incarnationis Filii tui mysterio celebramus, digna semper conversatione sectemur. Per Christum Dominum nostrum. Amen.'
  },
  careme: {
    collectFr: 'Seigneur, regardez avec bonté votre peuple qui cherche à revenir à vous de tout son cœur : accordez-nous l’esprit de pénitence, la force dans la prière et la persévérance dans la charité. Par Jésus-Christ notre Seigneur. Amen.',
    collectEn: 'O Lord, look kindly upon your people who seek to return to you with all their heart: grant us the spirit of penance, strength in prayer, and perseverance in charity. Through Jesus Christ our Lord. Amen.',
    collectEs: 'Señor, mira con bondad a tu pueblo que busca volver a ti de todo corazón: concédenos espíritu de penitencia, fortaleza en la oración y perseverancia en la caridad. Por Jesucristo nuestro Señor. Amén.',
    collectLa: 'Respice, Domine, familiam tuam, et praesta, ut apud te mens nostra tuo desiderio fulgeat, quae se carnis maceratione castigat. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Que votre grâce, Seigneur, nous soutienne en ce temps de conversion et nous conduise avec un cœur pur jusqu’aux fêtes pascales. Par Jésus-Christ notre Seigneur. Amen.',
    postCommEn: 'May your grace, O Lord, sustain us in this season of conversion and lead us with pure hearts to the celebration of Easter. Through Jesus Christ our Lord. Amen.',
    postCommEs: 'Que tu gracia, Señor, nos sostenga en este tiempo de conversión y nos conduzca con corazón puro hasta las fiestas pascuales. Por Jesucristo nuestro Señor. Amén.',
    postCommLa: 'Tua nos, Domine, gratia et in hoc paenitentiae tempore sustentet, et ad paschalia festa purificatis cordibus perducat. Per Christum Dominum nostrum. Amen.'
  },
  pascal: {
    collectFr: 'Dieu qui nous renouvelez par la Résurrection de votre Fils, gardez en nous la joie de Pâques et faites que nos œuvres témoignent chaque jour de sa vie nouvelle. Par Jésus-Christ notre Seigneur. Amen.',
    collectEn: 'O God, who renew us through the Resurrection of your Son, keep within us the joy of Easter and make our deeds bear witness each day to his new life. Through Jesus Christ our Lord. Amen.',
    collectEs: 'Dios nuestro, que nos renuevas por la Resurrección de tu Hijo, conserva en nosotros la alegría de Pascua y haz que nuestras obras den testimonio cada día de su vida nueva. Por Jesucristo nuestro Señor. Amén.',
    collectLa: 'Deus, qui nos resurrectionis Dominicae annua sollemnitate laetificas, concede propitius, ut per temporalia festa, quae agimus, pervenire ad gaudia aeterna mereamur. Per Christum Dominum nostrum. Amen.',
    postCommFr: 'Seigneur ressuscité, demeurez avec nous et affermissez notre foi, afin que nous demeurions fidèles à votre grâce jusqu’à la vie éternelle. Amen.',
    postCommEn: 'Risen Lord, abide with us and strengthen our faith, that we may remain faithful to your grace unto eternal life. Amen.',
    postCommEs: 'Señor resucitado, quédate con nosotros y fortalece nuestra fe, para que permanezcamos fieles a tu gracia hasta la vida eterna. Amén.',
    postCommLa: 'Mane nobiscum, Domine resurrexisse creditus, et fidem nostram confirma, ut in tua gratia usque ad vitam aeternam permaneamus. Amen.'
  },
  triduum: {
    collectFr: 'Seigneur Jésus-Christ, vous qui par votre Passion et votre Résurrection avez racheté le monde, gravez en nos âmes la mémoire de votre amour et accordez-nous d’entrer dans votre mystère pascal. Vous qui vivez et régnez pour les siècles des siècles. Amen.',
    collectEn: 'Lord Jesus Christ, who by your Passion and Resurrection redeemed the world, imprint upon our souls the memory of your love and grant us to enter into your paschal mystery. Who live and reign for ever and ever. Amen.',
    collectEs: 'Señor Jesucristo, que por tu Pasión y Resurrección redimiste al mundo, graba en nuestras almas la memoria de tu amor y concédenos entrar en tu misterio pascual. Tú que vives y reinas por los siglos de los siglos. Amén.',
    collectLa: 'Domine Jesu Christe, qui per Passionem et Resurrectionem tuam mundum redemisti, imprime in cordibus nostris memoriam caritatis tuae. Qui vivis et regnas in saecula saeculorum. Amen.',
    postCommFr: 'Nous vous rendons grâces, Seigneur, pour le salut accompli sur la Croix ; gardez-nous unis à votre sacrifice et à la gloire de votre Résurrection. Amen.',
    postCommEn: 'We give you thanks, O Lord, for the salvation accomplished upon the Cross; keep us united to your sacrifice and to the glory of your Resurrection. Amen.',
    postCommEs: 'Te damos gracias, Señor, por la salvación cumplida en la Cruz; mantennos unidos a tu sacrificio y a la gloria de tu Resurrección. Amén.',
    postCommLa: 'Gratias tibi agimus, Domine, pro salute in Cruce peracta ; conserva nos in tuo sacrificio et in gloria Resurrectionis tuae. Amen.'
  },
  ordinaire: {
    collectFr: 'Dieu éternel et tout-puissant, augmentez en nous la foi, l’espérance et la charité ; et pour que nous méritions d’obtenir ce que vous promettez, faites-nous aimer ce que vous commandez. Par Jésus-Christ notre Seigneur. Amen.',
    collectEn: 'Almighty ever-living God, increase our faith, hope, and charity, and make us love what you command, so that we may merit what you promise. Through Jesus Christ our Lord. Amen.',
    collectEs: 'Dios todopoderoso y eterno, aumenta nuestra fe, esperanza y caridad, y para que merezcamos alcanzar lo que nos prometes, haznos amar lo que nos mandas. Por Jesucristo nuestro Señor. Amén.',
    collectLa: 'Omnipotens sempiterne Deus, da nobis fidei, spei et caritatis augmentum, et, ut mereamur assequi quod promittis, fac nos amare quod praecipis. Per Dominum nostrum Jesum Christum. Amen.',
    postCommFr: 'Que votre Parole reçue aujourd’hui, Seigneur, porte en nous des fruits de sainteté et nous garde toujours fidèles à votre sainte volonté. Par Jésus-Christ notre Seigneur. Amen.',
    postCommEn: 'May your Word received today, O Lord, bear fruit of holiness in us and keep us ever faithful to your holy will. Through Jesus Christ our Lord. Amen.',
    postCommEs: 'Que tu Palabra recibida hoy, Señor, dé en nosotros frutos de santidad y nos mantenga siempre fieles a tu santa voluntad. Por Jesucristo nuestro Señor. Amén.',
    postCommLa: 'Verbum tuum, Domine, hodie susceptum, sanctitatis fructus in nobis afferat, et nos in tua sancta voluntate semper custodiat. Per Christum Dominum nostrum. Amen.'
  }
};

function getColorMeta(code, lang = getLanguage()) {
  switch (code) {
    case 'w': return { label: L('Blanc', 'White', 'Blanco', lang), css: 'missal-color-white' };
    case 'r': return { label: L('Rouge', 'Red', 'Rojo', lang), css: 'missal-color-red' };
    case 'v': return { label: L('Violet', 'Violet', 'Morado', lang), css: 'missal-color-violet' };
    case 'b': return { label: L('Noir', 'Black', 'Negro', lang), css: 'missal-color-black' };
    case 'p': return { label: L('Rose', 'Rose', 'Rosa', lang), css: 'missal-color-rose' };
    default: return { label: L('Vert', 'Green', 'Verde', lang), css: 'missal-color-green' };
  }
}

function getRankLabel(rankNum, lang = getLanguage()) {
  switch (Number(rankNum)) {
    case 1: return L('1re classe', '1st Class', '1.ª clase', lang);
    case 2: return L('2e classe', '2nd Class', '2.ª clase', lang);
    case 3: return L('3e classe', '3rd Class', '3.ª clase', lang);
    case 4: return L('4e classe', '4th Class', '4.ª clase', lang);
    default: return L('Férie', 'Feria', 'Feria', lang);
  }
}

let initialized = false;
let currentDateIso = '';
let currentMassIndex = 0;
let activeMissalTab = 'daily'; // 'daily' | 'library'
let missalLibModPromise = null;
let langMode = 'fr'; // 'fr' | 'bi' | 'la'
let missalRenderSeq = 0;
let hostCallbacks = {
  onExit: () => {},
  adjustFontSize: () => {},
  openTimer: () => {},
  showToast: () => {},
  onLangChange: () => {},
  onSaveToCarnet: null
};

let lastMissalLibMod = null;

async function setMissalTab(tab, opts = {}) {
  const next = tab === 'library' ? 'library' : 'daily';
  activeMissalTab = next;
  const dailyBtn = $('btn-missal-mode-daily');
  const libBtn = $('btn-missal-mode-library');
  const dateNav = $('missal-date-nav-wrap');
  const dailyContent = $('missal-content');
  const libContent = $('missal-library-content');

  if (dailyBtn) {
    dailyBtn.classList.toggle('active', next === 'daily');
    dailyBtn.setAttribute('aria-selected', String(next === 'daily'));
  }
  if (libBtn) {
    libBtn.classList.toggle('active', next === 'library');
    libBtn.setAttribute('aria-selected', String(next === 'library'));
  }
  dateNav?.classList.toggle('hidden', next === 'library');
  dailyContent?.classList.toggle('hidden', next === 'library');
  libContent?.classList.toggle('hidden', next !== 'library');

  // Appliquer la surface Vrai Missel Papier sur la vue Missel dans les 2 onglets
  const viewEl = $('view-missal');
  if (viewEl) {
    applyPaperThemeToView(viewEl, getMissalPaperTheme());
    setMissalNotesHidden(areMissalNotesHidden());
    syncPaperMetaColor();
  }

  if (next === 'library' && libContent) {
    if (!missalLibModPromise) missalLibModPromise = import('./modules/missal-library.js');
    const mod = await missalLibModPromise;
    lastMissalLibMod = mod;
    await mod.openMissalLibrary({
      containerEl: libContent,
      showToast: hostCallbacks.showToast,
      onSaveToCarnet: hostCallbacks.onSaveToCarnet,
      onReplaceHistory: hostCallbacks.onReplaceHistory,
      onExit: hostCallbacks.onExit,
      directReturn: Boolean(hostCallbacks.directReturn && opts.initialItemId),
      returnLabel: hostCallbacks.returnLabel || '',
      onOpenDailyDate: async (dateIso) => {
        currentDateIso = dateIso;
        currentMassIndex = 0;
        await setMissalTab('daily');
        window.scrollTo({ top: 0, behavior: 'instant' });
      },
      initialItemId: opts.initialItemId || '',
      initialCatId: opts.initialCatId || '',
      resetToHome: Boolean(opts.resetToHome)
    });
  } else if (next === 'daily' && !opts.skipRenderDaily) {
    await renderMissalScreen();
  }
}

function formatLiturgicalTitle(s) {
  return String(s || '')
    .replace(/\bEvêque/g, 'Évêque')
    .replace(/\b([Ll])[’']Eglise\b/g, '$1’Église')
    .replace(/\b1ère\b/g, '1re')
    .replace(/\b(\d+)ème\b/g, '$1e')
    .replace(/Guadaloupé/g, 'Guadalupe');
}

export async function ensureMissalTitlesLoaded(lang = getLanguage()) {
  if (lang !== 'en' && lang !== 'es') return true;
  if (I18N_TITLES_1962_CACHE.has(lang) && I18N_TITLES_ORD_CACHE.has(lang)) return true;
  if (!I18N_TITLES_PROMISES.has(lang)) {
    const p = Promise.all([
      fetchJson(`./data/i18n/${lang}/missel-1962/titles.json`).catch(() => ({})),
      fetchJson(`./data/i18n/${lang}/ordinaire/titles.json`).catch(() => ({}))
    ])
      .then(([m1962, ord]) => {
        I18N_TITLES_1962_CACHE.set(lang, m1962 && typeof m1962 === 'object' ? m1962 : {});
        I18N_TITLES_ORD_CACHE.set(lang, ord && typeof ord === 'object' ? ord : {});
        return true;
      })
      .finally(() => {
        I18N_TITLES_PROMISES.delete(lang);
      });
    I18N_TITLES_PROMISES.set(lang, p);
  }
  return I18N_TITLES_PROMISES.get(lang);
}

export function localizeMissalTitle(rawTitle, rite = '1962', lang = getLanguage()) {
  const s = String(rawTitle || '').trim();
  if (!s) return '';
  if (lang === 'fr') return formatLiturgicalTitle(s);

  const primaryMap = rite === 'ordinary' ? I18N_TITLES_ORD_CACHE.get(lang) : I18N_TITLES_1962_CACHE.get(lang);
  const secondaryMap = rite === 'ordinary' ? I18N_TITLES_1962_CACHE.get(lang) : I18N_TITLES_ORD_CACHE.get(lang);
  const formatted = formatLiturgicalTitle(s);
  const hit = primaryMap?.[s] || primaryMap?.[formatted] || secondaryMap?.[s] || secondaryMap?.[formatted];
  if (hit) return hit;

  if (/^de la f[eé]rie$/i.test(s) || /^f[eé]rie du jour$/i.test(s)) {
    return L('Férie du jour', 'Feria of the Day', 'Feria del día', lang);
  }
  if (/^messe du jour$/i.test(s)) {
    return L('Messe du jour', 'Mass of the Day', 'Misa del día', lang);
  }
  if (/^solennit[eé]$/i.test(s)) return L('Solennité', 'Solemnity', 'Solemnidad', lang);
  if (/^f[eê]te$/i.test(s)) return L('Fête', 'Feast', 'Fiesta', lang);
  if (/^m[eé]moire facultative$/i.test(s)) return L('Mémoire facultative', 'Optional Memorial', 'Memoria libre', lang);
  if (/^m[eé]moire$/i.test(s)) return L('Mémoire', 'Memorial', 'Memoria', lang);
  if (/^f[eé]rie$/i.test(s)) return L('Férie', 'Feria', 'Feria', lang);
  return formatted;
}

function getOrdinaryDisplayTitle(entry, lang = getLanguage()) {
  const rawT = String(entry?.t || '').trim();
  const rawD = String(entry?.d || '').trim();
  const isGenericRankOrFeria = !rawT || /^(?:de la f[eé]rie|solennit[eé](?: du seigneur)?|f[eê]te(?: du seigneur)?|m[eé]moire(?: facultative| obligatoire)?|comm[eé]moration)$/i.test(rawT);
  const chosen = (isGenericRankOrFeria && rawD) ? rawD : (rawT || rawD || 'Férie du jour');
  if (lang !== 'fr') {
    const loc = localizeMissalTitle(chosen, 'ordinary', lang);
    return loc ? loc.charAt(0).toUpperCase() + loc.slice(1) : L('Messe du jour', 'Mass of the Day', 'Misa del día', lang);
  }
  const formatted = formatLiturgicalTitle(chosen);
  return formatted ? formatted.charAt(0).toUpperCase() + formatted.slice(1) : 'Messe du jour';
}

function buildHolySaturdaySections(lang = getLanguage()) {
  return [
    {
      id: 'samedi-saint-silence',
      label: L('Silence auprès du tombeau', 'Silence at the Tomb', 'Silencio junto al sepulcro', lang),
      fr: L(
        'En ce Samedi Saint, l’Église demeure auprès du tombeau du Seigneur, méditant sa Passion et sa mort, sa descente aux enfers, et attendant dans la prière et le jeûne sa Résurrection.\nAucune messe n’est célébrée durant le jour ; l’autel demeure dépouillé jusqu’à la Veillée pascale, à la tombée de la nuit.',
        'On this Holy Saturday, the Church waits at the Lord’s tomb, meditating on his Passion and death, and his descent into hell, awaiting his Resurrection in prayer and fasting.\nNo Mass is celebrated during the day; the altar remains stripped until the Easter Vigil at nightfall.',
        'En este Sábado Santo, la Iglesia permanece junto al sepulcro del Señor, meditando su Pasión y muerte, su descenso a los infiernos, y esperando en oración y ayuno su Resurrección.\nNo se celebra ninguna misa durante el día; el altar permanece despojado hasta la Vigilia Pascual al caer la noche.',
        lang
      ),
      la: 'Hodie Ecclesia moratur apud sepulcrum Domini, meditans passionem et mortem eius, necnon descensum ad inferos, atque in oratione et ieiunio exspectat eius resurrectionem. Missa de die non celebratur usque ad Vigiliam Paschalem.'
    },
    {
      id: 'samedi-saint-oraison',
      label: L('Oraison du Samedi Saint', 'Prayer for Holy Saturday', 'Oración del Sábado Santo', lang),
      fr: L(
        'Dieu éternel et tout-puissant, vous dont le Fils unique est descendu aux profondeurs de la terre et en est remonté glorieux, accordez à vos fidèles, ensevelis avec lui par le baptême, de parvenir par sa résurrection à la vie éternelle. Par Jésus-Christ notre Seigneur. Amen.',
        'Almighty, ever-living God, whose only-begotten Son descended to the depths of the earth and rose again in glory, grant that your faithful, buried with him in baptism, may attain eternal life through his resurrection. Through Jesus Christ our Lord. Amen.',
        'Dios todopoderoso y eterno, cuyo Hijo único descendió a las profundidades de la tierra y subió glorioso, concede a tus fieles, sepultados con él por el bautismo, alcanzar la vida eterna por su resurrección. Por Jesucristo nuestro Señor. Amén.',
        lang
      ),
      la: 'Omnipotens sempiterne Deus, cuius Unigenitus ad ima terrae descendit, unde gloriosus ascendit, concede fidelibus tuis, ut, ei per baptismum consepulti, ad vitam aeternam per eius resurrectionem perveniant. Per Christum Dominum nostrum. Amen.'
    }
  ];
}

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function shiftIsoDate(iso, deltaDays) {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return toIsoDate(d);
}

function formatLongFrDate(iso) {
  try {
    const d = parseIsoDate(iso);
    const str = d.toLocaleDateString(getLocaleCode(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    return str.charAt(0).toUpperCase() + str.slice(1);
  } catch {
    return iso;
  }
}

async function fetchJson(url) {
  return fetchJsonDeduped(url);
}

async function loadYearCalendar(year) {
  const y = Number(year);
  if (CALENDAR_CACHE.has(y)) return CALENDAR_CACHE.get(y);
  const data = await fetchJson(`./data/missel-1962/cal/${y}.json`);
  CALENDAR_CACHE.set(y, data);
  return data;
}

async function loadOrdinaryYearCalendar(year) {
  const y = Number(year);
  if (ORD_CALENDAR_CACHE.has(y)) return ORD_CALENDAR_CACHE.get(y);
  const data = await fetchJson(`./data/ordinaire/cal/${y}.json`);
  ORD_CALENDAR_CACHE.set(y, data);
  return data;
}

async function loadBibleBook(bookId) {
  if (BIBLE_BOOK_CACHE.has(bookId)) return BIBLE_BOOK_CACHE.get(bookId);
  const data = await fetchJson(`./data/bible/books/${encodeURIComponent(bookId)}.json`);
  BIBLE_BOOK_CACHE.set(bookId, data);
  return data;
}

async function loadI18nBibleBook(bookId, lang = getLanguage()) {
  if (lang !== 'en' && lang !== 'es') return null;
  const cacheKey = `${lang}:${bookId}`;
  if (I18N_BIBLE_BOOK_CACHE.has(cacheKey)) return I18N_BIBLE_BOOK_CACHE.get(cacheKey);
  try {
    const data = await fetchJson(`./data/i18n/${lang}/bible/books/${encodeURIComponent(bookId)}.json`);
    I18N_BIBLE_BOOK_CACHE.set(cacheKey, data);
    return data;
  } catch {
    return null;
  }
}

async function loadI18nMissalMeta(lang = getLanguage()) {
  if (lang !== 'en' && lang !== 'es') return null;
  if (I18N_MISSAL_META_CACHE.has(lang)) return I18N_MISSAL_META_CACHE.get(lang);
  try {
    const data = await fetchJson(`./data/i18n/${lang}/missel-1962/meta.json`);
    I18N_MISSAL_META_CACHE.set(lang, data);
    return data;
  } catch {
    return null;
  }
}

async function loadI18nMissalChunk(lang, chunkId) {
  if (!chunkId || (lang !== 'en' && lang !== 'es')) return null;
  const cacheKey = `${lang}:${chunkId}`;
  if (I18N_MISSAL_CHUNK_CACHE.has(cacheKey)) return I18N_MISSAL_CHUNK_CACHE.get(cacheKey);
  try {
    const data = await fetchJson(`./data/i18n/${lang}/missel-1962/chunks/${encodeURIComponent(chunkId)}.json`);
    I18N_MISSAL_CHUNK_CACHE.set(cacheKey, data);
    return data;
  } catch {
    return null;
  }
}

function vulgateToHebrewPsalm(n) {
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

function parseVerseTokenList(specStr) {
  const ranges = [];
  const parts = String(specStr || '').split(/[.,]/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = part.match(/^(\d+)[a-z]*\s*[-–—]\s*(\d+)[a-z]*$/i);
    if (m) {
      ranges.push([Number(m[1]), Number(m[2])]);
    } else {
      const m1 = part.match(/^(\d+)[a-z]*$/i);
      if (m1) {
        const num = Number(m1[1]);
        ranges.push([num, num]);
      }
    }
  }
  return ranges;
}

async function resolveBibleReference(refStr, type) {
  const raw = String(refStr || '')
    .replace(/\u00a0|\u202f/g, ' ')
    .replace(/^\[CANTIQUE\]\s*/i, '')
    .replace(/^Cantique\s+/i, '')
    .replace(/^Stabat\s+Mater\.\s*/i, '')
    .replace(/^Ps(\d)/i, 'Ps $1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return null;

  let bookId = null;
  let rest = raw;

  // Psaume sans préfixe "Ps", ex: "26 (27), 1, 4abcd, 13-14"
  if (type === 'psaume' && /^\d+/.test(raw)) {
    bookId = 'PSA';
  } else {
    const bm = raw.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]+)\s+(.*)$/);
    if (bm) {
      const key = bm[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase();
      bookId = BIBLE_ABBR_MAP[key] || null;
      rest = bm[2].trim();
    }
  }
  if (!bookId) return null;

  const appLang = getLanguage();
  const [book, locBook] = await Promise.all([
    loadBibleBook(bookId).catch(() => null),
    appLang !== 'fr' ? loadI18nBibleBook(bookId, appLang) : null
  ]);
  if (!book || !book.chapters) return null;

  const frOut = [];
  const laOut = [];
  const seenVerses = new Set();

  const getLocVerseText = (chNum, vNum) => {
    const locCh = locBook?.chapters?.[String(chNum)];
    if (!Array.isArray(locCh)) return '';
    const hit = locCh.find((x) => Number(x.v) === Number(vNum));
    return hit?.t || '';
  };

  const pushVerse = (chNum, vObj) => {
    const k = `${chNum}:${vObj.v}`;
    if (seenVerses.has(k)) return;
    seenVerses.add(k);
    const vern = (appLang !== 'fr' ? getLocVerseText(chNum, vObj.v) : '') || vObj.fr;
    if (vern) frOut.push(vern);
    if (vObj.la) laOut.push(vObj.la);
  };

  const pushChapterRange = (chNum, vStart, vEnd) => {
    const chArr = book.chapters[String(chNum)];
    if (!Array.isArray(chArr)) return;
    for (const vObj of chArr) {
      const vn = Number(vObj.v);
      if (vn >= vStart && vn <= vEnd) pushVerse(chNum, vObj);
    }
  };

  const segments = rest.split(';').map((s) => s.trim()).filter(Boolean);
  let lastCh = 1;

  for (const seg of segments) {
    // Plage inter-chapitres : ex "1, 1 – 2, 2" ou "9, 36 – 10, 8" ou "3, 9-15.32 – 4, 4"
    const cross = seg.match(/^(\d+)\s*,\s*(.+?)\s*[–—]\s*(\d+)\s*,\s*(.+)$/);
    if (cross) {
      let c1 = Number(cross[1]);
      let c2 = Number(cross[3]);
      if (bookId === 'PSA') {
        c1 = vulgateToHebrewPsalm(c1);
        c2 = vulgateToHebrewPsalm(c2);
      }
      const r1 = parseVerseTokenList(cross[2]);
      const r2 = parseVerseTokenList(cross[4]);
      if (r1.length > 0) {
        for (let i = 0; i < r1.length - 1; i++) pushChapterRange(c1, r1[i][0], r1[i][1]);
        const lastStart = r1[r1.length - 1][0];
        pushChapterRange(c1, lastStart, 999);
      } else {
        pushChapterRange(c1, 1, 999);
      }
      for (let c = c1 + 1; c < c2; c++) pushChapterRange(c, 1, 999);
      if (r2.length > 0) {
        pushChapterRange(c2, 1, r2[0][1]);
        for (let i = 1; i < r2.length; i++) pushChapterRange(c2, r2[i][0], r2[i][1]);
      }
      lastCh = c2;
      continue;
    }

    // Psaume avec numérotation double : "26 (27), 1, 4abcd, 13-14" ou "44, (45), 11-12a"
    if (bookId === 'PSA') {
      const pm = seg.match(/^(?:Ps\s+)?(\d+)\s*,?\s*(?:\((\d+)\))?\s*,?\s*(.*)$/i);
      if (pm) {
        const chNum = pm[2] ? Number(pm[2]) : vulgateToHebrewPsalm(Number(pm[1]));
        const vSpec = (pm[3] || '').trim();
        const ranges = parseVerseTokenList(vSpec);
        if (ranges.length > 0) {
          for (const [a, b] of ranges) pushChapterRange(chNum, a, b);
        } else {
          pushChapterRange(chNum, 1, 999);
        }
        lastCh = chNum;
        continue;
      }
    }

    // Livre à chapitre unique sans virgule de chapitre (ex: "Phm 7-20", "Jude 17, 20b-25")
    if (SINGLE_CHAPTER_BOOKS.has(bookId) && !/^\d+\s*,\s*\d+/.test(seg)) {
      const ranges = parseVerseTokenList(seg);
      for (const [a, b] of ranges) pushChapterRange(1, a, b);
      lastCh = 1;
      continue;
    }

    // Chapitre standard : "29, 17-24" ou "15, 3-4.15-16"
    const cm = seg.match(/^(\d+)\s*,\s*(.+)$/);
    if (cm) {
      const chNum = Number(cm[1]);
      const ranges = parseVerseTokenList(cm[2]);
      if (ranges.length > 0) {
        for (const [a, b] of ranges) pushChapterRange(chNum, a, b);
      } else {
        pushChapterRange(chNum, 1, 999);
      }
      lastCh = chNum;
    } else {
      const ranges = parseVerseTokenList(seg);
      for (const [a, b] of ranges) pushChapterRange(lastCh, a, b);
    }
  }

  return {
    bookName: (appLang !== 'fr' && locBook?.name) ? locBook.name : (book.name || bookId),
    ref: raw,
    fr: frOut.join(' '),
    la: laOut.join(' ')
  };
}

async function loadProper(slug, lang = getLanguage()) {
  let base = PROPER_CACHE.get(slug);
  if (!base) {
    base = await fetchJson(`./data/missel-1962/propers/${encodeURIComponent(slug)}.json`);
    PROPER_CACHE.set(slug, base);
  }
  if (lang !== 'en' && lang !== 'es') return base;
  const meta = await loadI18nMissalMeta(lang);
  const chunkId = meta?.chunkMap?.[slug];
  const chunk = chunkId ? await loadI18nMissalChunk(lang, chunkId) : null;
  const locEntry = chunk?.[slug] || null;
  const sectionLabels = meta?.sectionLabels || {};
  const prefationes = meta?.prefationes || {};

  const sections = (base.sections || []).map((sec) => {
    const locLabel = sectionLabels[sec.id] || sec.label;
    let locText = locEntry?.[sec.id];
    if (typeof locText === 'string' && locText.startsWith('@')) {
      const refKey = locText.slice(1);
      locText = prefationes[refKey] || locText;
    }
    return {
      ...sec,
      label: locLabel,
      fr: (typeof locText === 'string' && locText.trim()) ? locText : sec.fr
    };
  });
  return { ...base, sections };
}

export async function getMissalYearCalendar(year) {
  const y = Number(year);
  if (y < 2025 || y > 2035) return {};
  try {
    return await loadYearCalendar(y);
  } catch {
    return {};
  }
}

export async function getOrdinaryYearCalendar(year) {
  const y = Number(year);
  if (y < 2025 || y > 2035) return {};
  try {
    return await loadOrdinaryYearCalendar(y);
  } catch {
    return {};
  }
}

/**
 * Retourne un léger résumé de la fête / saint du jour (1962 ou Forme ordinaire)
 * pour la page d'accueil, sans bloquer le démarrage.
 */
export async function getTodayMissalSummary(dateObj = new Date(), rite = getLiturgicalRite()) {
  const iso = toIsoDate(dateObj);
  const year = dateObj.getFullYear();
  if (year < 2025 || year > 2035) return null;
  const appLang = getLanguage();
  if (appLang !== 'fr') {
    await ensureMissalTitlesLoaded(appLang);
  }
  if (rite === 'ordinary') {
    try {
      const cal = await loadOrdinaryYearCalendar(year);
      const entry = cal[iso];
      if (!entry) return null;
      const saint = getOrdinaryDisplayTitle(entry, appLang);
      const dayLabel = localizeMissalTitle(entry.d || saint, 'ordinary', appLang);
      const grade = entry.g ? localizeMissalTitle(entry.g, 'ordinary', appLang) : getOrdSeasonLabel(entry.s, appLang);
      return {
        iso,
        rite: 'ordinary',
        title: saint,
        saint,
        dayLabel,
        grade,
        season: entry.s || 'ordinaire',
        psalterWeek: entry.w || '',
        color: entry.c || 'g'
      };
    } catch {
      return null;
    }
  }
  try {
    const cal = await loadYearCalendar(year);
    const entry = cal[iso];
    if (!entry) return null;
    const cleanTitle = localizeMissalTitle(entry.t || '', '1962', appLang);
    return {
      iso,
      rite: '1962',
      title: cleanTitle,
      saint: cleanTitle,
      dayLabel: cleanTitle,
      grade: getRankLabel(entry.r, appLang),
      rank: entry.r || 4,
      color: entry.c || 'g'
    };
  } catch {
    return null;
  }
}

/**
 * Précharge pour le mode avion les propres du mois en cours ou de l'année entière.
 */
export async function downloadMissalOffline({ scope = 'month', dateObj = new Date(), onProgress } = {}) {
  const iso = toIsoDate(dateObj);
  const year = Number(iso.slice(0, 4));
  const prefix = scope === 'year' ? `${year}-` : `${iso.slice(0, 7)}-`;
  if (year < 2025 || year > 2035) {
    return { total: 0, downloaded: 0, alreadyCached: 0, scope };
  }

  const isOrdinary = getLiturgicalRite() === 'ordinary';
  const appLang = getLanguage();
  let urls = [];
  if (isOrdinary) {
    const calUrl = `./data/ordinaire/cal/${year}.json`;
    const cal = await loadOrdinaryYearCalendar(year);
    const bookIds = new Set();
    for (const [dIso, entry] of Object.entries(cal || {})) {
      if (!dIso.startsWith(prefix)) continue;
      for (const m of entry?.m || []) {
        for (const pair of m?.l || []) {
          const [lt, ref] = pair || [];
          const raw = String(ref || '').trim().replace(/^\[CANTIQUE\]\s*/i, '').replace(/^(?:Cantique|Stabat Mater\.)\s+/i, '');
          if (lt === 'psaume' && /^(?:Ps\.?\s*)?\d+/i.test(raw)) {
            bookIds.add('PSA');
          } else {
            const bm = raw.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]+)\s+/);
            if (bm) {
              const key = bm[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase();
              const bid = BIBLE_ABBR_MAP[key];
              if (bid) bookIds.add(bid);
            }
          }
        }
      }
    }
    urls = ['./data/ordinaire/ordo-1970.json', calUrl, ...Array.from(bookIds, (b) => `./data/bible/books/${encodeURIComponent(b)}.json`)];
    if (appLang !== 'fr') {
      urls.push(`./data/i18n/${appLang}/ordinaire/titles.json`);
      for (const b of bookIds) {
        urls.push(`./data/i18n/${appLang}/bible/books/${encodeURIComponent(b)}.json`);
      }
    }
  } else {
    const calUrl = `./data/missel-1962/cal/${year}.json`;
    const cal = await loadYearCalendar(year);
    const slugs = new Set();
    for (const [dIso, entry] of Object.entries(cal || {})) {
      if (!dIso.startsWith(prefix)) continue;
      for (const m of entry?.m || []) {
        if (m?.p) slugs.add(m.p);
      }
    }
    urls = ['./data/missel-complet/items/ordo.json', calUrl, ...Array.from(slugs, (s) => `./data/missel-1962/propers/${encodeURIComponent(s)}.json`)];
    if (appLang !== 'fr') {
      urls.push(`./data/i18n/${appLang}/missel-complet/items/ordo.json`);
      urls.push(`./data/i18n/${appLang}/missel-1962/titles.json`);
      urls.push(`./data/i18n/${appLang}/missel-1962/meta.json`);
      const meta = await loadI18nMissalMeta(appLang);
      const chunks = new Set();
      for (const s of slugs) {
        if (meta?.chunkMap?.[s]) chunks.add(meta.chunkMap[s]);
      }
      for (const cid of chunks) {
        urls.push(`./data/i18n/${appLang}/missel-1962/chunks/${encodeURIComponent(cid)}.json`);
      }
    }
  }
  const total = urls.length;
  let done = 0;
  let downloaded = 0;
  let alreadyCached = 0;
  let failed = 0;
  const missing = [];

  for (const u of urls) {
    let cached = null;
    try {
      if (typeof caches !== 'undefined') {
        cached = await caches.match(u, { ignoreSearch: true });
      }
    } catch {
      cached = null;
    }
    if (cached) {
      done += 1;
      alreadyCached += 1;
    } else {
      missing.push(u);
    }
  }
  onProgress?.({ done, total, downloaded, alreadyCached, scope });

  // Si le SW n'est pas encore contrôleur, demander aussi au SW actif de peupler CACHE_NAME
  try {
    const reg = await getActiveServiceWorkerRegistration(2000);
    const worker = reg?.active || navigator.serviceWorker?.controller;
    if (worker && !navigator.serviceWorker?.controller && missing.length > 0) {
      worker.postMessage({ type: 'CACHE_URLS', urls: missing });
    }
  } catch {
    // Ignoré
  }

  const chunkSize = 6;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const batch = missing.slice(i, i + chunkSize);
    await Promise.all(
      batch.map(async (u) => {
        try {
          const resp = await fetch(u);
          if (resp && resp.ok) downloaded += 1;
          else failed += 1;
        } catch {
          failed += 1;
        } finally {
          done += 1;
        }
      })
    );
    onProgress?.({ done, total, downloaded, alreadyCached, failed, scope });
  }

  return { total, downloaded, alreadyCached, failed, scope };
}

async function loadOrdo1962Item(lang = getLanguage()) {
  const key = lang === 'en' || lang === 'es' ? lang : 'fr';
  if (ORDO_1962_CACHE.has(key)) return ORDO_1962_CACHE.get(key);
  const url = key === 'fr'
    ? './data/missel-complet/items/ordo.json'
    : `./data/i18n/${key}/missel-complet/items/ordo.json`;
  const pack = await fetchJson(url).catch(() => null);
  const item = pack?.items?.find((x) => x.id === 'ordo-missae') || null;
  if (item) ORDO_1962_CACHE.set(key, item);
  return item;
}

async function loadOrdo1970Data() {
  if (ordo1970Cache) return ordo1970Cache;
  ordo1970Cache = await fetchJson('./data/ordinaire/ordo-1970.json').catch(() => null);
  return ordo1970Cache;
}

function appendInlineLiturgicalText(node, text) {
  const parts = String(text || '').split(/(✠|†)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part === '✠' || part === '†') {
      node.appendChild(el('span', 'missal-cross-mark', '✠'));
    } else {
      node.appendChild(document.createTextNode(part));
    }
  }
}

function renderFormattedLiturgicalText(parent, rawText, { allowDropCap = false } = {}) {
  const lines = String(rawText || '').split('\n');
  let curPara = null;
  let usedDropCap = !allowDropCap;

  const flushPara = () => {
    if (curPara && curPara.childNodes.length > 0) {
      if (!usedDropCap && curPara.className === 'missal-para' && (curPara.textContent || '').trim().length >= 36) {
        curPara.classList.add('missal-dropcap');
        usedDropCap = true;
      }
      parent.appendChild(curPara);
    }
    curPara = null;
  };

  for (const raw of lines) {
    const ln = raw.trim();
    if (!ln) {
      flushPara();
      continue;
    }

    // Rubrique liturgique explicite ([Rubrique] / [Rubrica] / [Rubric] / [Rúbrica])
    if (/^\[(?:Rubrique|Rubric|Rúbrica|Rubrica)\]/i.test(ln)) {
      flushPara();
      const rub = el('p', 'missal-rubric-line');
      appendInlineLiturgicalText(rub, ln.replace(/^\[(?:Rubrique|Rubric|Rúbrica|Rubrica)\]\s*/i, ''));
      parent.appendChild(rub);
      continue;
    }

    // Référence biblique / rubrique entre crochets [Ps 24:1-3] ou [Saint André]
    if (ln.startsWith('[') && ln.endsWith(']') && ln.length <= 120) {
      flushPara();
      parent.appendChild(el('div', 'missal-ref-line', ln.slice(1, -1)));
      continue;
    }

    // Incipit d'Épître / Évangile
    if (/^(Lecture de |Suite du saint Évangile|Commencement du saint Évangile|Reading from |Continuation of the Holy Gospel|Beginning of the Holy Gospel|Lectura de |Continuación del santo Evangelio|Comienzo del santo Evangelio|L[eé]ctio |Sequ[eé]ntia |In[ií]tium )/i.test(ln)) {
      flushPara();
      const inc = el('p', 'missal-incipit');
      appendInlineLiturgicalText(inc, ln);
      parent.appendChild(inc);
      continue;
    }

    // Verset / Répons / Rôle (℣., ℟., S., M., O., P.)
    const roleMatch = ln.match(/^([℣℟SMOP]\.)\s*(.*)$/);
    if (roleMatch) {
      flushPara();
      const p = el('p', 'missal-versicle');
      p.appendChild(el('span', 'missal-rubric-sig', `${roleMatch[1]} `));
      appendInlineLiturgicalText(p, roleMatch[2]);
      parent.appendChild(p);
      continue;
    }

    if (!curPara) {
      curPara = el('p', 'missal-para');
    } else {
      curPara.appendChild(document.createTextNode(' '));
    }
    appendInlineLiturgicalText(curPara, ln);
  }
  flushPara();
}

let prefetchTimer = null;

function prefetchUpcomingWeek(baseIso) {
  if (!navigator.onLine) return;
  if (prefetchTimer) {
    clearTimeout(prefetchTimer);
    prefetchTimer = null;
  }
  const riteAtCall = getLiturgicalRite();
  prefetchTimer = setTimeout(async () => {
    prefetchTimer = null;
    try {
      if (riteAtCall === 'ordinary') {
        const seenYears = new Set();
        for (let offset = 1; offset <= 7; offset += 1) {
          const nextIso = shiftIsoDate(baseIso, offset);
          const y = Number(nextIso.slice(0, 4));
          if (y < 2025 || y > 2035 || seenYears.has(y)) continue;
          seenYears.add(y);
          await loadOrdinaryYearCalendar(y).catch(() => {});
        }
        return;
      }
      const seenSlugs = new Set();
      for (let offset = 1; offset <= 7; offset += 1) {
        const nextIso = shiftIsoDate(baseIso, offset);
        const y = Number(nextIso.slice(0, 4));
        if (y < 2025 || y > 2035) continue;
        const cal = await loadYearCalendar(y);
        const e = cal[nextIso];
        for (const m of e?.m || []) {
          if (m?.p && !seenSlugs.has(m.p)) {
            seenSlugs.add(m.p);
            await loadProper(m.p).catch(() => {});
          }
        }
      }
    } catch {
      // Silencieux si hors connexion
    }
  }, 1500);
}

async function buildOrdinaryMassSections(entry, massObj, lang = getLanguage()) {
  const seasonKey = ORD_SEASON_PRAYERS[entry.s] ? entry.s : 'ordinaire';
  const prayers = ORD_SEASON_PRAYERS[seasonKey];
  const sections = [];

  sections.push({
    id: 'collecte',
    label: L('Prière d’ouverture', 'Opening Prayer', 'Oración colecta', lang),
    fr: lang === 'en' ? prayers.collectEn : (lang === 'es' ? prayers.collectEs : prayers.collectFr),
    la: prayers.collectLa
  });

  const readings = Array.isArray(massObj?.l) ? massObj.l : [];
  for (let i = 0; i < readings.length; i++) {
    const [lt, ref] = readings[i];
    const resolved = await resolveBibleReference(ref, lt);
    const baseLbl = getOrdReadingLabel(lt, lang);
    const frText = resolved?.fr
      ? `[${resolved.bookName} — ${resolved.ref}]\n${resolved.fr}`
      : L(
          `[${ref}]\nRéférence biblique : ${ref} (ouvrez le livre correspondant dans la Sainte Bible).`,
          `[${ref}]\nScripture reference: ${ref} (open the corresponding book in the Holy Bible).`,
          `[${ref}]\nReferencia bíblica: ${ref} (abre el libro correspondiente en la Santa Biblia).`,
          lang
        );
    const laText = resolved?.la
      ? `[${resolved.ref}]\n${resolved.la}`
      : frText;
    sections.push({
      id: `${lt}-${i}`,
      label: baseLbl,
      fr: frText,
      la: laText
    });
  }

  sections.push({
    id: 'postcommunion',
    label: L('Prière après la communion', 'Prayer after Communion', 'Oración después de la comunión', lang),
    fr: lang === 'en' ? prayers.postCommEn : (lang === 'es' ? prayers.postCommEs : prayers.postCommFr),
    la: prayers.postCommLa
  });

  return sections;
}

async function renderMissalScreen() {
  const container = $('missal-content');
  if (!container) return;
  const seq = ++missalRenderSeq;

  const appLang = getLanguage();
  const rite = getLiturgicalRite();
  const isOrdinary = rite === 'ordinary';
  const viewEl = $('view-missal');
  if (viewEl) {
    viewEl.setAttribute(
      'aria-label',
      isOrdinary
        ? L('Lectures du jour — Forme ordinaire', 'Daily Readings — Ordinary Form', 'Lecturas del día — Forma ordinaria', appLang)
        : L('Lectures du jour — Missel romain 1962', 'Daily Readings — 1962 Roman Missal', 'Lecturas del día — Misal romano 1962', appLang)
    );
  }

  const dateInput = $('missal-date-picker');
  if (dateInput) dateInput.value = currentDateIso;
  const todayBtn = $('btn-missal-today');
  if (todayBtn) {
    todayBtn.classList.toggle('hidden', currentDateIso === toIsoDate(new Date()));
  }

  // Appliquer l'ambiance Vrai Missel Papier anti-lumière bleue
  if (viewEl) {
    applyPaperThemeToView(viewEl, getMissalPaperTheme());
    setMissalNotesHidden(areMissalNotesHidden());
    syncPaperMetaColor();
  }

  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch { /* ignoré */ }

  container.replaceChildren(
    (() => {
      const box = el('div', 'ios-card lp-loading-card');
      box.appendChild(el('p', 'empty-sub', isOrdinary
        ? L('Ouverture des lectures (Forme ordinaire)…', 'Opening daily readings (Ordinary Form)…', 'Abriendo lecturas (Forma ordinaria)…', appLang)
        : L('Ouverture du Missel 1962…', 'Opening 1962 Roman Missal…', 'Abriendo Misal de 1962…', appLang)));
      return box;
    })()
  );

  const year = Number(currentDateIso.slice(0, 4));
  if (year < 2025 || year > 2035) {
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('p', 'empty-title', L('Année hors période couverte', 'Year outside covered range', 'Año fuera del periodo cubierto', appLang)));
    box.appendChild(el('p', 'empty-sub', L(
      'Le calendrier liturgique hors connexion couvre actuellement les années 2025 à 2035.',
      'The offline liturgical calendar currently covers the years 2025 through 2035.',
      'El calendario litúrgico sin conexión cubre actualmente los años 2025 a 2035.',
      appLang
    )));
    container.replaceChildren(box);
    return;
  }

  try {
    if (appLang !== 'fr') {
      await ensureMissalTitlesLoaded(appLang);
      if (seq !== missalRenderSeq) return;
    }
    let entry;
    let sections = [];
    let massesList = [];

    if (isOrdinary) {
      const cal = await loadOrdinaryYearCalendar(year);
      if (seq !== missalRenderSeq) return;
      entry = cal[currentDateIso];
      if (!entry) {
        throw new Error(L('Aucune lecture trouvée pour cette date.', 'No reading found for this date.', 'No se encontraron lecturas para esta fecha.', appLang));
      }
      if (!entry.m || entry.m.length === 0) {
        massesList = [];
        sections = buildHolySaturdaySections(appLang);
      } else {
        if (currentMassIndex >= entry.m.length) currentMassIndex = 0;
        massesList = entry.m;
        sections = await buildOrdinaryMassSections(entry, entry.m[currentMassIndex], appLang);
      }
    } else {
      const cal = await loadYearCalendar(year);
      if (seq !== missalRenderSeq) return;
      entry = cal[currentDateIso];
      if (!entry || !entry.m || entry.m.length === 0) {
        throw new Error(L('Aucun propre trouvé pour cette date.', 'No proper found for this date.', 'No se encontró propio para esta fecha.', appLang));
      }
      if (currentMassIndex >= entry.m.length) currentMassIndex = 0;
      massesList = entry.m;
      const activeMass = entry.m[currentMassIndex];
      const proper = await loadProper(activeMass.p, appLang);
      sections = proper.sections || [];
    }
    if (seq !== missalRenderSeq) return;

    const frag = document.createDocumentFragment();
    const vernTag = L('Français', 'English', 'Español', appLang);
    const flowMode = getMissalFlowMode(); // 'continuous' | 'propers'

    // Fusionner les Propres dans l'Ordinaire en mode Messe continue (type Barroux 1962 / Forme ordinaire 1970)
    let displaySections = sections.map((s) => ({ ...s, kind: 'proper' }));
    if (flowMode === 'continuous') {
      if (isOrdinary) {
        const [ordo70, contMod] = await Promise.all([loadOrdo1970Data(), loadContinuousMod()]);
        if (seq !== missalRenderSeq) return;
        displaySections = contMod.buildContinuousOrdinary1970Mass({
          ordo1970: ordo70,
          properSections: sections,
          entry,
          massObj: massesList[currentMassIndex] || null,
          dateIso: currentDateIso,
          lang: appLang
        });
      } else {
        const [ordo62, contMod] = await Promise.all([loadOrdo1962Item(appLang), loadContinuousMod()]);
        if (seq !== missalRenderSeq) return;
        displaySections = contMod.buildContinuous1962Mass({
          ordoItem: ordo62,
          properSections: sections,
          entry,
          dateIso: currentDateIso,
          massIndex: currentMassIndex,
          lang: appLang
        });
      }
    }

    // En-tête liturgique de la fête / saint du jour
    const headCard = el('article', 'prayer-sheet missal-header-sheet');
    const metaRow = el('div', 'missal-meta-row');
    metaRow.appendChild(el('span', 'missal-date-pill', formatLongFrDate(currentDateIso)));

    const badges = el('div', 'missal-badges-row');
    const colInfo = getColorMeta(entry.c, appLang);
    const colPill = el('span', `missal-color-pill ${colInfo.css}`);
    colPill.appendChild(el('span', 'missal-color-dot'));
    colPill.appendChild(document.createTextNode(colInfo.label));
    badges.appendChild(colPill);
    badges.appendChild(
      el(
        'span',
        'missal-rank-pill',
        isOrdinary
          ? (entry.g ? localizeMissalTitle(entry.g, 'ordinary', appLang) : getOrdSeasonLabel(entry.s, appLang))
          : getRankLabel(entry.r, appLang)
      )
    );
    badges.appendChild(el('span', 'missal-rank-pill', isOrdinary ? L('Forme ordinaire', 'Ordinary Form', 'Forma ordinaria', appLang) : '1962'));
    metaRow.appendChild(badges);
    headCard.appendChild(metaRow);

    const activeMassObj = massesList[currentMassIndex] || null;
    const displayMainTitle = isOrdinary
      ? getOrdinaryDisplayTitle(entry, appLang)
      : localizeMissalTitle(entry.t || entry.d || 'Messe du jour', '1962', appLang);
    headCard.appendChild(el('h1', 'prayer-cover-title missal-feast-title', displayMainTitle));
    if (isOrdinary) {
      const subD = localizeMissalTitle(entry.d || '', 'ordinary', appLang);
      if (subD && subD.toLowerCase() !== displayMainTitle.toLowerCase()) {
        headCard.appendChild(el('p', 'missal-latin-title', subD));
      }
    } else {
      const latinSub = activeMassObj?.tl || entry.tl || '';
      if (latinSub && latinSub !== entry.t) {
        headCard.appendChild(el('p', 'missal-latin-title', latinSub));
      }
    }

    if (!isOrdinary && entry.cm && entry.cm.length > 0) {
      const commItems = entry.cm.map((x) => localizeMissalTitle(x, '1962', appLang));
      headCard.appendChild(
        el('p', 'missal-comm-line', `${L('Commémoration', 'Commemoration', 'Conmemoración', appLang)} : ${commItems.join(' · ')}`)
      );
    }

    // Sélecteur multi-messes
    if (massesList.length > 1) {
      const mTabs = el('div', 'segmented-control missal-masses-tabs');
      mTabs.setAttribute('role', 'group');
      mTabs.setAttribute('aria-label', L('Choisir la messe du jour', 'Choose Mass of the day', 'Elegir la misa del día', appLang));
      const christmas1962Labels = [
        L('Minuit', 'Midnight', 'Medianoche', appLang),
        L('Aurore', 'Dawn', 'Aurora', appLang),
        L('Jour', 'Day', 'Día', appLang)
      ];
      const christmas1970Labels = [
        L('Nuit', 'Night', 'Noche', appLang),
        L('Aurore', 'Dawn', 'Aurora', appLang),
        L('Jour', 'Day', 'Día', appLang),
        L('Veille', 'Vigil', 'Vigilia', appLang)
      ];
      const isChristmas1962 = !isOrdinary && currentDateIso.endsWith('-12-25') && massesList.length === 3;
      const isChristmas1970 = isOrdinary && currentDateIso.endsWith('-12-25') && massesList.length === 4;
      massesList.forEach((mObj, idx) => {
        const rawLbl = mObj.n || mObj.t || `${L('Messe', 'Mass', 'Misa', appLang)} ${idx + 1}`;
        const label = localizeMissalTitle(rawLbl, isOrdinary ? 'ordinary' : '1962', appLang);
        const shortLabel = isChristmas1962
          ? christmas1962Labels[idx]
          : isChristmas1970
            ? christmas1970Labels[idx]
            : (label.length > 22 ? `${label.slice(0, 20)}…` : label);
        const b = el('button', `segment-btn${idx === currentMassIndex ? ' active' : ''}`, shortLabel);
        b.type = 'button';
        b.title = label;
        b.setAttribute('aria-pressed', String(idx === currentMassIndex));
        b.addEventListener('click', () => {
          currentMassIndex = idx;
          hostCallbacks.onReplaceHistory?.();
          renderMissalScreen();
        });
        mTabs.appendChild(b);
      });
      headCard.appendChild(mTabs);
    }

    // Barre de lecture Missel Barroux : Flux (Messe continue / Propres seuls) + Langue (FR / Bi / LA) + Confort Papier
    const readerTools = el('div', 'missal-reader-tools');

    const flowSwitch = el('div', 'segmented-control missal-flow-switch');
    flowSwitch.setAttribute('role', 'group');
    flowSwitch.setAttribute('aria-label', L('Affichage de la Messe', 'Mass layout', 'Formato de la Misa', appLang));
    const flowOpts = [
      { id: 'continuous', label: L('Messe complète', 'Full Mass', 'Misa completa', appLang) },
      { id: 'propers', label: L('Propres seuls', 'Propers only', 'Solo Propios', appLang) }
    ];
    for (const fo of flowOpts) {
      const fb = el('button', `segment-btn${flowMode === fo.id ? ' active' : ''}`, fo.label);
      fb.type = 'button';
      fb.dataset.missalFlow = fo.id;
      fb.setAttribute('aria-pressed', String(flowMode === fo.id));
      fb.addEventListener('click', () => {
        if (getMissalFlowMode() === fo.id) return;
        setMissalFlowMode(fo.id);
        renderMissalScreen();
      });
      flowSwitch.appendChild(fb);
    }
    readerTools.appendChild(flowSwitch);

    const langSwitch = el('div', 'segmented-control missal-inline-lang-switch');
    langSwitch.setAttribute('role', 'group');
    langSwitch.setAttribute('aria-label', L('Langue du Missel', 'Missal language', 'Idioma del Misal', appLang));
    const langOpts = [
      { id: 'fr', label: L('FR', 'EN', 'ES', appLang) },
      { id: 'bi', label: L('Bilingue', 'Bilingual', 'Bilingüe', appLang) },
      { id: 'la', label: L('Latin', 'Latin', 'Latín', appLang) }
    ];
    for (const lo of langOpts) {
      const lb = el('button', `segment-btn${langMode === lo.id ? ' active' : ''}`, lo.label);
      lb.type = 'button';
      lb.dataset.missalLang = lo.id;
      lb.setAttribute('aria-pressed', String(langMode === lo.id));
      lb.addEventListener('click', () => {
        if (langMode === lo.id) return;
        langMode = lo.id;
        try { localStorage.setItem(LANG_MODE_KEY, lo.id); } catch { /* ignoré */ }
        // Un seul dispatch : le listener mpq:missal-lang-changed rerend la vue et app.js synchronise + met à jour Paramètres
        window.dispatchEvent(new CustomEvent('mpq:missal-lang-changed', { detail: lo.id }));
      });
      langSwitch.appendChild(lb);
    }
    readerTools.appendChild(langSwitch);

    readerTools.appendChild(createPaperComfortBar({
      includeNotesToggle: true,
      includeImmersiveToggle: true,
      lang: appLang
    }));
    headCard.appendChild(readerTools);

    // Sommaire rétractable fermé par défaut (3.3)
    if (displaySections.length > 0) {
      const toc = createCollapsibleToc({
        label: L('Sommaire de la Messe', 'Order of the Mass', 'Índice de la Misa', appLang),
        items: displaySections.map((sec) => ({
          id: sec.id,
          label: sec.kind === 'proper' && flowMode === 'continuous' ? `✦ ${sec.label}` : sec.label
        })),
        onSelect: (item) => {
          document.getElementById(`missal-sec-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      headCard.appendChild(toc.wrap);
    }
    frag.appendChild(headCard);

    // Corps liturgique complet (édition physique papier)
    const bodySheet = el('article', 'prayer-sheet missal-body-sheet');
    const properBadgeLabel = L('Propre du jour', 'Proper of the Day', 'Propio del día', appLang);
    for (const sec of displaySections) {
      const isProperInContinuous = flowMode === 'continuous' && sec.kind === 'proper';
      const secBox = el('section', `missal-section${isProperInContinuous ? ' is-proper-section' : (flowMode === 'continuous' ? ' is-ordinary-section' : '')}`);
      secBox.id = `missal-sec-${sec.id}`;

      const renderInnerBody = (target) => {
        if (langMode === 'bi' && sec.fr && sec.la && sec.fr !== sec.la) {
          const grid = el('div', 'missal-bilingual-grid');
          const colFr = el('div', 'missal-lang-col');
          colFr.appendChild(el('span', 'missal-col-tag', vernTag));
          renderFormattedLiturgicalText(colFr, sec.fr, { allowDropCap: isProperInContinuous });

          const colLa = el('div', 'missal-lang-col missal-col-latin');
          colLa.appendChild(el('span', 'missal-col-tag', L('Latin', 'Latin', 'Latín', appLang)));
          renderFormattedLiturgicalText(colLa, sec.la, { allowDropCap: isProperInContinuous });

          grid.append(colFr, colLa);
          target.appendChild(grid);
        } else if (langMode === 'la') {
          const col = el('div', 'missal-body-text missal-col-latin');
          renderFormattedLiturgicalText(col, sec.la || sec.fr, { allowDropCap: true });
          target.appendChild(col);
        } else {
          const col = el('div', 'missal-body-text');
          renderFormattedLiturgicalText(col, sec.fr || sec.la, { allowDropCap: true });
          target.appendChild(col);
        }
      };

      if (sec.collapsible) {
        const det = el('details', 'missal-collapsible-sec');
        const sum = el('summary', 'missal-section-title missal-collapsible-summary');
        sum.appendChild(el('span', '', sec.label));
        det.appendChild(sum);
        renderInnerBody(det);
        secBox.appendChild(det);
      } else {
        const h2 = el('h2', 'missal-section-title');
        h2.appendChild(el('span', '', sec.label));
        if (isProperInContinuous) {
          h2.appendChild(el('span', 'missal-proper-ribbon-tag', properBadgeLabel));
        } else if (sec.rubricCue) {
          h2.appendChild(el('span', `missal-rubric-cue-pill${sec.cueActive ? ' is-active' : ''}`, sec.rubricCue));
        }
        secBox.appendChild(h2);
        renderInnerBody(secBox);
      }

      bodySheet.appendChild(secBox);
    }

    const credit = el(
      'p',
      'missal-source-credit',
      isOrdinary
        ? L(
            'Calendrier romain général (Forme ordinaire · Temps ordinaire) — Lectures bibliques résolues hors connexion sur la Sainte Bible (Chanoine Crampon 1923 & Vulgate). Changez de rite à tout moment dans Paramètres.',
            'General Roman Calendar (Ordinary Form · Ordinary Time) — Scripture readings resolved offline from the Douay-Rheims Bible & Latin Vulgate. Switch rites anytime in Settings.',
            'Calendario romano general (Forma ordinaria · Tiempo ordinario) — Lecturas bíblicas resueltas sin conexión con la Biblia Libre Latinoamericana y la Vulgata. Cambia de rito en cualquier momento en Ajustes.',
            appLang
          )
        : L(
            'Missel romain 1962 (Forme extraordinaire · Rubriques 1960) — Textes bilingues issus de Divinum Officium & Missale Meum (licence MIT), disponibles hors connexion. Changez de rite dans Paramètres.',
            '1962 Roman Missal (Extraordinary Form · 1960 Rubrics) — Bilingual texts from Divinum Officium & Missale Meum (MIT license), available offline. Switch rites in Settings.',
            'Misal romano de 1962 (Forma extraordinaria · Rúbricas de 1960) — Textos bilingües de Divinum Officium y Missale Meum (licencia MIT), disponibles sin conexión. Cambia de rito en Ajustes.',
            appLang
          )
    );
    bodySheet.appendChild(credit);

    const offlineBar = el('div', 'missal-offline-bar');
    if (typeof hostCallbacks.onSaveToCarnet === 'function') {
      const saveBtn = el(
        'button',
        'btn-outline-ios missal-offline-btn',
        L('+ Ajouter les Propres au Carnet', '+ Save Propers to Notebook', '+ Guardar Propios en Cuaderno', appLang)
      );
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          const content = sections.map((s) => `# ${s.label}\n${langMode === 'la' ? (s.la || s.fr) : (s.fr || s.la)}`).join('\n\n');
          await hostCallbacks.onSaveToCarnet({
            title: `${displayMainTitle} (${currentDateIso})`,
            content,
            folder: L('Missel', 'Missal', 'Misal', appLang)
          });
        } finally {
          saveBtn.disabled = false;
        }
      });
      offlineBar.appendChild(saveBtn);
    }
    if (isModuleEnabled('breviary')) {
      const brevBridgeBtn = el(
        'button',
        'btn-outline-ios missal-offline-btn',
        L('Bréviaire de ce jour ›', 'Breviary for this day ›', 'Breviario de este día ›', appLang)
      );
      brevBridgeBtn.type = 'button';
      brevBridgeBtn.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('mpq:open-breviary-date', { detail: { dateIso: currentDateIso } }));
      });
      offlineBar.appendChild(brevBridgeBtn);
    }

    const intentBridgeBtn = el(
      'button',
      'btn-outline-ios missal-offline-btn',
      L('Mes intentions de Messe', 'My Mass Intentions', 'Mis intenciones de Misa', appLang)
    );
    intentBridgeBtn.type = 'button';
    intentBridgeBtn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('mpq:open-quick-intentions'));
    });
    offlineBar.appendChild(intentBridgeBtn);

    if (isModuleEnabled('chants')) {
      const chantsBtn = el(
        'button',
        'btn-secondary-ios missal-offline-btn',
        `♪ ${L('Partitions grégoriennes de cette messe', 'Gregorian chants for this Mass', 'Cantos gregorianos de esta misa', appLang)}`
      );
      chantsBtn.id = 'btn-missal-open-chants';
      chantsBtn.type = 'button';
      chantsBtn.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('mpq:open-chants-date', { detail: { dateIso: currentDateIso } }));
      });
      offlineBar.appendChild(chantsBtn);
    }
    const dlMonthBtn = el(
      'button',
      'btn-outline-ios missal-offline-btn',
      L('Mode avion : télécharger le mois en cours', 'Airplane mode: download current month', 'Modo avión: descargar el mes en curso', appLang)
    );
    dlMonthBtn.id = 'btn-missal-view-offline-month';
    dlMonthBtn.type = 'button';
    const dlStatus = el('span', 'field-help missal-offline-status', '');
    dlStatus.id = 'missal-view-offline-status';
    dlMonthBtn.addEventListener('click', async () => {
      dlMonthBtn.disabled = true;
      try {
        const targetDate = parseIsoDate(currentDateIso || toIsoDate(new Date()));
        const res = await downloadMissalOffline({
          scope: 'month',
          dateObj: targetDate,
          onProgress: ({ done, total }) => {
            dlStatus.textContent = L(
              `Téléchargement hors ligne : ${done}/${total}…`,
              `Downloading for offline use: ${done}/${total}…`,
              `Descargando sin conexión: ${done}/${total}…`,
              appLang
            );
          }
        });
        if (!res.failed) {
          dlStatus.textContent = L(
            `Mois prêt pour le mode avion ✓ (${res.total} fichiers)`,
            `Month ready for airplane mode ✓ (${res.total} files)`,
            `Mes listo para modo avión ✓ (${res.total} archivos)`,
            appLang
          );
          hostCallbacks.showToast?.(L(
            'Lectures du mois prêtes pour le mode avion ✓',
            'Month readings ready for airplane mode ✓',
            'Lecturas del mes listas para modo avión ✓',
            appLang
          ));
        } else {
          dlStatus.textContent = L(
            `Téléchargement partiel : ${res.alreadyCached + res.downloaded}/${res.total} fichiers (${res.failed} indisponibles).`,
            `Partial download: ${res.alreadyCached + res.downloaded}/${res.total} files (${res.failed} unavailable).`,
            `Descarga parcial: ${res.alreadyCached + res.downloaded}/${res.total} archivos (${res.failed} no disponibles).`,
            appLang
          );
          hostCallbacks.showToast?.(L(
            'Téléchargement partiel (vérifiez votre connexion).',
            'Partial download (check your connection).',
            'Descarga parcial (comprueba tu conexión).',
            appLang
          ));
        }
      } catch {
        dlStatus.textContent = L('Téléchargement impossible hors connexion.', 'Download unavailable offline.', 'Descarga no disponible sin conexión.', appLang);
        hostCallbacks.showToast?.(L(
          'Connexion Internet requise pour le téléchargement.',
          'Internet connection required to download.',
          'Se requiere conexión a Internet para descargar.',
          appLang
        ));
      } finally {
        dlMonthBtn.disabled = false;
      }
    });
    offlineBar.append(dlMonthBtn, dlStatus);
    bodySheet.appendChild(offlineBar);

    frag.appendChild(bodySheet);

    container.replaceChildren(frag);
    const y = pendingRestoreScrollY !== null ? pendingRestoreScrollY : 0;
    pendingRestoreScrollY = null;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
    if (y > 0) requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' }));
    prefetchUpcomingWeek(currentDateIso);
  } catch (err) {
    if (seq !== missalRenderSeq) return;
    const box = el('div', 'ios-card lp-loading-card');
    box.appendChild(el('p', 'empty-title', L('Lectures indisponibles hors connexion', 'Readings unavailable offline', 'Lecturas no disponibles sin conexión', appLang)));
    box.appendChild(
      el('p', 'empty-sub', L(
        'Ouvrez cette journée une première fois avec Internet pour la conserver en mode avion.',
        'Open this day once while online to keep it available in airplane mode.',
        'Abre este día una vez con Internet para conservarlo en modo avión.',
        appLang
      ))
    );
    const retry = el('button', 'btn-outline-ios', t('common.retry'));
    retry.type = 'button';
    retry.addEventListener('click', () => renderMissalScreen());
    box.appendChild(retry);
    container.replaceChildren(box);
  }
}

function bindEventsOnce() {
  if (initialized) return;
  initialized = true;

  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch {
    // Ignoré
  }

  $('btn-missal-back')?.addEventListener('click', () => hostCallbacks.onExit());
  $('btn-missal-mode-daily')?.addEventListener('click', () => {
    setMissalTab('daily');
    hostCallbacks.onReplaceHistory?.();
  });
  $('btn-missal-mode-library')?.addEventListener('click', () => {
    setMissalTab('library', { resetToHome: activeMissalTab === 'library' });
    hostCallbacks.onReplaceHistory?.();
  });
  $('btn-missal-prev-day')?.addEventListener('click', () => {
    currentDateIso = shiftIsoDate(currentDateIso, -1);
    currentMassIndex = 0;
    hostCallbacks.onReplaceHistory?.();
    renderMissalScreen();
  });
  $('btn-missal-next-day')?.addEventListener('click', () => {
    currentDateIso = shiftIsoDate(currentDateIso, 1);
    currentMassIndex = 0;
    hostCallbacks.onReplaceHistory?.();
    renderMissalScreen();
  });
  $('btn-missal-today')?.addEventListener('click', () => {
    currentDateIso = toIsoDate(new Date());
    currentMassIndex = 0;
    hostCallbacks.onReplaceHistory?.();
    renderMissalScreen();
  });
  $('btn-exit-missal-immersive')?.addEventListener('click', () => {
    $('view-missal')?.classList.remove('is-missal-immersive');
    document.body.classList.remove('is-missal-immersive');
    window.dispatchEvent(new CustomEvent('mpq:missal-immersive-changed', { detail: { active: false } }));
  });
  $('missal-date-picker')?.addEventListener('change', (e) => {
    const val = e.currentTarget.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      currentDateIso = val;
      currentMassIndex = 0;
      hostCallbacks.onReplaceHistory?.();
      renderMissalScreen();
    }
  });
  $('btn-missal-font-smaller')?.addEventListener('click', () => hostCallbacks.adjustFontSize(-1));
  $('btn-missal-font-larger')?.addEventListener('click', () => hostCallbacks.adjustFontSize(1));
  $('btn-missal-timer')?.addEventListener('click', () => hostCallbacks.openTimer());

  window.addEventListener('mpq:missal-lang-changed', (ev) => {
    const m = ev?.detail;
    if (m === 'fr' || m === 'bi' || m === 'la') {
      langMode = m;
      if (!$('view-missal')?.classList.contains('hidden') && activeMissalTab === 'daily') {
        renderMissalScreen();
      }
    }
  });
  window.addEventListener('mpq:lang-changed', () => {
    if (!$('view-missal')?.classList.contains('hidden') && activeMissalTab === 'daily') {
      renderMissalScreen();
    }
  });
  window.addEventListener('mpq:rite-changed', () => {
    if (!$('view-missal')?.classList.contains('hidden') && activeMissalTab === 'daily') {
      currentMassIndex = 0;
      renderMissalScreen();
    }
  });
}

let pendingRestoreScrollY = null;

export function getMissalHistoryState() {
  const libState = activeMissalTab === 'library' ? lastMissalLibMod?.getMissalLibraryState?.() : null;
  return {
    dateIso: currentDateIso,
    massIdx: currentMassIndex,
    tab: activeMissalTab,
    ...(libState ? { libraryScreen: libState.screen, libraryCatId: libState.catId, libraryItemId: libState.itemId } : {})
  };
}

export async function openMissalView(callbacks = {}) {
  const { initialDateIso, initialTab, initialLibraryItemId, initialLibraryCatId, historySubState, restoreScrollY, directReturn, returnLabel, ...rest } = callbacks;
  hostCallbacks = {
    ...hostCallbacks,
    ...rest,
    directReturn: Boolean(directReturn),
    returnLabel: returnLabel || ''
  };
  bindEventsOnce();
  pendingRestoreScrollY = Number.isFinite(restoreScrollY) ? restoreScrollY : null;
  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') langMode = saved;
  } catch {
    // Ignoré
  }
  if (historySubState?.dateIso) {
    currentDateIso = historySubState.dateIso;
    currentMassIndex = Number(historySubState.massIdx) || 0;
  } else {
    currentDateIso = initialDateIso || toIsoDate(new Date());
    currentMassIndex = 0;
  }
  const targetTab = initialTab === 'library' || initialLibraryItemId || initialLibraryCatId || historySubState?.tab === 'library'
    ? 'library'
    : 'daily';
  if (targetTab === 'library') {
    await setMissalTab('library', {
      initialItemId: initialLibraryItemId || '',
      initialCatId: initialLibraryCatId || '',
      skipRenderDaily: true
    });
  } else {
    await setMissalTab('daily', { skipRenderDaily: true });
    await renderMissalScreen();
  }
}

/**
 * Widget compact et repliable des Lectures du jour (Missel 1962),
 * intégrable directement dans un plan de prière sans quitter la page.
 */
export function createInlineMissalPanel({ dateIso = '', startOpen = false, hideToggle = false, onOpenFull = null } = {}) {
  const targetIso = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : toIsoDate(new Date());
  let localLang = 'fr';
  try {
    const saved = localStorage.getItem(LANG_MODE_KEY);
    if (saved === 'fr' || saved === 'bi' || saved === 'la') localLang = saved;
  } catch {
    // Ignoré
  }
  let localMassIdx = 0;
  let isOpen = Boolean(startOpen || hideToggle);
  let loadedEntry = null;

  const wrapper = el('div', `inline-missal-wrap${isOpen ? ' is-open' : ''}${hideToggle ? ' is-embedded' : ''}`);

  let toggleBtn = null;
  let subLabel = null;
  let stateLabel = null;

  if (!hideToggle) {
    toggleBtn = el('button', 'inline-missal-toggle');
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-expanded', String(isOpen));

    const left = el('div', 'inline-missal-toggle-left');
    const iconSpan = el('span', 'inline-missal-icon');
    iconSpan.setAttribute('aria-hidden', 'true');
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20');
    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('d', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z');
    const p3 = document.createElementNS(svgNS, 'path');
    p3.setAttribute('d', 'M12 6v7');
    const p4 = document.createElementNS(svgNS, 'path');
    p4.setAttribute('d', 'M9.5 8.5h5');
    svg.append(p1, p2, p3, p4);
    iconSpan.appendChild(svg);

    const appLang = getLanguage();
    const isOrdInline = getLiturgicalRite() === 'ordinary';
    const labelCol = el('span', 'inline-missal-toggle-labels');
    labelCol.appendChild(el('span', 'inline-missal-toggle-title', isOrdInline
      ? L('Lectures du jour (Forme ordinaire)', 'Daily Readings (Ordinary Form)', 'Lecturas del día (Forma ordinaria)', appLang)
      : L('Lectures du jour (Missel 1962)', 'Daily Readings (1962 Missal)', 'Lecturas del día (Misal 1962)', appLang)));
    subLabel = el('span', 'inline-missal-toggle-sub', formatLongFrDate(targetIso));
    labelCol.appendChild(subLabel);
    left.append(iconSpan, labelCol);

    const right = el('span', 'inline-missal-toggle-right');
    stateLabel = el('span', 'inline-missal-toggle-action', isOpen ? L('Replier', 'Collapse', 'Plegar', appLang) : L('Dérouler', 'Expand', 'Desplegar', appLang));
    const caret = el('span', 'inline-missal-caret', '▾');
    caret.setAttribute('aria-hidden', 'true');
    right.append(stateLabel, caret);

    toggleBtn.append(left, right);
    wrapper.appendChild(toggleBtn);
  }

  const panel = el('div', `inline-missal-panel${isOpen ? '' : ' hidden'}`);
  panel.tabIndex = 0;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', L('Lectures et prières du jour', 'Daily readings and prayers', 'Lecturas y oraciones del día'));
  wrapper.appendChild(panel);

  // Renseigner discrètement le nom de la fête du jour en arrière-plan
  if (subLabel) {
    getTodayMissalSummary(parseIsoDate(targetIso)).then((summary) => {
      if (summary?.title && subLabel.isConnected) {
        subLabel.textContent = summary.title;
      }
    }).catch(() => {});
  }

  let inlineRenderSeq = 0;

  async function renderInlineBody() {
    const seq = ++inlineRenderSeq;
    const appLang = getLanguage();
    panel.replaceChildren(el('p', 'empty-sub inline-missal-loading', L('Chargement des lectures du jour…', 'Loading daily readings…', 'Cargando las lecturas del día…', appLang)));
    try {
      if (appLang !== 'fr') {
        await ensureMissalTitlesLoaded(appLang);
        if (seq !== inlineRenderSeq) return;
      }
      const year = Number(targetIso.slice(0, 4));
      const isOrd = getLiturgicalRite() === 'ordinary';
      let sections = [];
      if (isOrd) {
        const cal = await loadOrdinaryYearCalendar(year);
        if (seq !== inlineRenderSeq) return;
        loadedEntry = cal[targetIso];
        if (!loadedEntry) throw new Error(L('Lectures indisponibles pour cette date.', 'Readings unavailable for this date.', 'Lecturas no disponibles para esta fecha.', appLang));
        if (!loadedEntry.m || loadedEntry.m.length === 0) {
          sections = buildHolySaturdaySections(appLang);
        } else {
          if (localMassIdx >= loadedEntry.m.length) localMassIdx = 0;
          sections = await buildOrdinaryMassSections(loadedEntry, loadedEntry.m[localMassIdx], appLang);
        }
      } else {
        const cal = await loadYearCalendar(year);
        if (seq !== inlineRenderSeq) return;
        loadedEntry = cal[targetIso];
        if (!loadedEntry || !loadedEntry.m?.length) throw new Error(L('Lectures indisponibles pour cette date.', 'Readings unavailable for this date.', 'Lecturas no disponibles para esta fecha.', appLang));
        if (localMassIdx >= loadedEntry.m.length) localMassIdx = 0;
        const activeMass = loadedEntry.m[localMassIdx];
        const proper = await loadProper(activeMass.p, appLang);
        sections = proper.sections || [];
      }
      if (seq !== inlineRenderSeq) return;

      const frag = document.createDocumentFragment();
      const vernTag = L('Français', 'English', 'Español', appLang);

      // Barre compacte : fête, couleur, langue
      const topBar = el('div', 'inline-missal-bar');
      const feastMeta = el('div', 'inline-missal-feast-meta');
      const colInfo = getColorMeta(loadedEntry.c, appLang);
      const colPill = el('span', `missal-color-pill ${colInfo.css}`);
      colPill.append(el('span', 'missal-color-dot'), document.createTextNode(colInfo.label));
      feastMeta.append(colPill, el('span', 'missal-rank-pill', isOrd
        ? (loadedEntry.g ? localizeMissalTitle(loadedEntry.g, 'ordinary', appLang) : (loadedEntry.s === 'triduum' ? getOrdSeasonLabel('triduum', appLang) : L('Forme ordinaire', 'Ordinary Form', 'Forma ordinaria', appLang)))
        : getRankLabel(loadedEntry.r, appLang)));
      topBar.appendChild(feastMeta);
      frag.appendChild(topBar);

      const inlineMainTitle = isOrd ? getOrdinaryDisplayTitle(loadedEntry, appLang) : localizeMissalTitle(loadedEntry.t || loadedEntry.d || 'Messe du jour', '1962', appLang);
      frag.appendChild(el('h3', 'inline-missal-feast-title', inlineMainTitle));
      if (isOrd && loadedEntry.d) {
        const subD = localizeMissalTitle(loadedEntry.d, 'ordinary', appLang);
        if (subD && subD.toLowerCase() !== inlineMainTitle.toLowerCase()) {
          frag.appendChild(el('p', 'missal-latin-title', subD));
        }
      } else if (!isOrd && loadedEntry.tl && loadedEntry.tl !== loadedEntry.t) {
        frag.appendChild(el('p', 'missal-latin-title', loadedEntry.tl));
      }

      if (Array.isArray(loadedEntry.m) && loadedEntry.m.length > 1) {
        const mTabs = el('div', 'segmented-control missal-masses-tabs');
        const christmasLabels = [
          L('Minuit', 'Midnight', 'Medianoche', appLang),
          L('Aurore', 'Dawn', 'Aurora', appLang),
          L('Jour', 'Day', 'Día', appLang)
        ];
        // Ordre réel dans data/ordinaire/cal/*.json (2025..2035) : [0: Nuit, 1: Aurore, 2: Jour, 3: Veille au soir]
        const ordChristmasLabels = [
          L('Nuit', 'Night', 'Noche', appLang),
          L('Aurore', 'Dawn', 'Aurora', appLang),
          L('Jour', 'Day', 'Día', appLang),
          L('Veille', 'Vigil', 'Vigilia', appLang)
        ];
        const isChristmas1962 = !isOrd && targetIso.endsWith('-12-25') && loadedEntry.m.length === 3;
        const isChristmasOrd = isOrd && targetIso.endsWith('-12-25') && loadedEntry.m.length === 4;
        loadedEntry.m.forEach((mObj, idx) => {
          const label = localizeMissalTitle(mObj.n || mObj.t || `${L('Messe', 'Mass', 'Misa', appLang)} ${idx + 1}`, isOrd ? 'ordinary' : '1962', appLang);
          const shortLabel = isChristmas1962
            ? christmasLabels[idx]
            : isChristmasOrd
              ? ordChristmasLabels[idx]
              : (label.length > 20 ? `${label.slice(0, 18)}…` : label);
          const mb = el('button', `segment-btn${idx === localMassIdx ? ' active' : ''}`, shortLabel);
          mb.type = 'button';
          mb.addEventListener('click', () => {
            localMassIdx = idx;
            renderInlineBody();
          });
          mTabs.appendChild(mb);
        });
        frag.appendChild(mTabs);
      }

      // Sommaire rétractable fermé par défaut (3.3)
      if (sections.length > 0) {
        const toc = createCollapsibleToc({
          label: L('Sommaire', 'Contents', 'Índice', appLang),
          items: sections.map((sec) => ({ id: sec.id, label: sec.label })),
          onSelect: (item) => {
            const target = panel.querySelector(`[data-inline-sec="${CSS.escape(item.id)}"]`);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
        frag.appendChild(toc.wrap);
      }

      // Sections complètes
      const sectionsWrap = el('div', 'inline-missal-sections');
      for (const sec of sections) {
        const secBox = el('section', 'missal-section inline-missal-section');
        secBox.dataset.inlineSec = sec.id;
        const h4 = el('h4', 'missal-section-title inline-missal-sec-title');
        h4.appendChild(el('span', '', sec.label));
        secBox.appendChild(h4);

        if (localLang === 'bi' && sec.fr && sec.la && sec.fr !== sec.la) {
          const grid = el('div', 'missal-bilingual-grid');
          const colFr = el('div', 'missal-lang-col');
          colFr.appendChild(el('span', 'missal-col-tag', vernTag));
          renderFormattedLiturgicalText(colFr, sec.fr);
          const colLa = el('div', 'missal-lang-col missal-col-latin');
          colLa.appendChild(el('span', 'missal-col-tag', L('Latin', 'Latin', 'Latín', appLang)));
          renderFormattedLiturgicalText(colLa, sec.la);
          grid.append(colFr, colLa);
          secBox.appendChild(grid);
        } else if (localLang === 'la') {
          const col = el('div', 'missal-body-text missal-col-latin');
          renderFormattedLiturgicalText(col, sec.la || sec.fr);
          secBox.appendChild(col);
        } else {
          const col = el('div', 'missal-body-text');
          renderFormattedLiturgicalText(col, sec.fr || sec.la);
          secBox.appendChild(col);
        }
        sectionsWrap.appendChild(secBox);
      }
      frag.appendChild(sectionsWrap);

      const footActions = el('div', 'inline-missal-foot-actions');
      if (typeof onOpenFull === 'function') {
        const fullBtn = el('button', 'btn-secondary-ios inline-missal-collapse-btn', L('Ouvrir les lectures en plein écran ›', 'Open readings in full screen ›', 'Abrir las lecturas a pantalla completa ›', appLang));
        fullBtn.type = 'button';
        fullBtn.addEventListener('click', () => onOpenFull(targetIso));
        footActions.appendChild(fullBtn);
      }
      if (!hideToggle && toggleBtn) {
        const closeBottomBtn = el('button', 'btn-outline-ios inline-missal-collapse-btn', L('Replier les lectures du jour ▲', 'Collapse daily readings ▲', 'Plegar las lecturas del día ▲', appLang));
        closeBottomBtn.type = 'button';
        closeBottomBtn.addEventListener('click', () => {
          isOpen = false;
          panel.classList.add('hidden');
          wrapper.classList.remove('is-open');
          toggleBtn.setAttribute('aria-expanded', 'false');
          if (stateLabel) stateLabel.textContent = L('Dérouler', 'Expand', 'Desplegar', getLanguage());
          toggleBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        footActions.appendChild(closeBottomBtn);
      }
      if (footActions.childElementCount > 0) frag.appendChild(footActions);

      panel.replaceChildren(frag);
    } catch (err) {
      if (seq !== inlineRenderSeq) return;
      panel.replaceChildren(
        el('p', 'empty-sub inline-missal-loading', err?.message || L('Lectures du jour indisponibles hors connexion.', 'Daily readings unavailable offline.', 'Lecturas del día no disponibles sin conexión.', appLang))
      );
    }
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      isOpen = !isOpen;
      panel.classList.toggle('hidden', !isOpen);
      wrapper.classList.toggle('is-open', isOpen);
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
      if (stateLabel) stateLabel.textContent = isOpen ? L('Replier', 'Collapse', 'Plegar') : L('Dérouler', 'Expand', 'Desplegar');
      if (isOpen && panel.childElementCount === 0) {
        renderInlineBody();
      }
    });
  }

  if (isOpen) {
    renderInlineBody();
  }

  return wrapper;
}
