import { ROSARY_CYCLE_STORAGE_KEY, getRosaryCycleMode } from './liturgy.js';
import { L, getLanguage } from './i18n.js';

const rosaryPackCache = new Map();
const rosaryPackPromises = new Map();

function getFallbackGroupTitle(key, lang) {
  if (key === 'joyeux') return L('Mystères joyeux', 'Joyful Mysteries', 'Misterios Gozosos', lang);
  if (key === 'lumineux') return L('Mystères lumineux', 'Luminous Mysteries', 'Misterios Luminosos', lang);
  if (key === 'douloureux') return L('Mystères douloureux', 'Sorrowful Mysteries', 'Misterios Dolorosos', lang);
  if (key === 'glorieux') return L('Mystères glorieux', 'Glorious Mysteries', 'Misterios Gloriosos', lang);
  return '';
}

function getFallbackDaysLabel(key, mode, lang) {
  if (mode === 'trad') {
    if (key === 'joyeux') return L('Lundi et Jeudi', 'Monday and Thursday', 'Lunes y Jueves', lang);
    if (key === 'douloureux') return L('Mardi et Vendredi', 'Tuesday and Friday', 'Martes y Viernes', lang);
    if (key === 'glorieux') return L('Mercredi, Samedi et Dimanche', 'Wednesday, Saturday and Sunday', 'Miércoles, Sábado y Domingo', lang);
  }
  if (key === 'joyeux') return L('Lundi et Samedi', 'Monday and Saturday', 'Lunes y Sábado', lang);
  if (key === 'lumineux') return L('Jeudi', 'Thursday', 'Jueves', lang);
  if (key === 'douloureux') return L('Mardi et Vendredi', 'Tuesday and Friday', 'Martes y Viernes', lang);
  if (key === 'glorieux') return L('Mercredi et Dimanche', 'Wednesday and Sunday', 'Miércoles y Domingo', lang);
  return '';
}

export async function ensureRosaryLocalized(lang = getLanguage()) {
  if (lang !== 'en' && lang !== 'es') return null;
  if (rosaryPackCache.has(lang)) return rosaryPackCache.get(lang);
  if (!rosaryPackPromises.has(lang)) {
    const p = fetch(`./data/i18n/${lang}/rosary.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          rosaryPackCache.set(lang, data);
          return data;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        rosaryPackPromises.delete(lang);
      });
    rosaryPackPromises.set(lang, p);
  }
  return rosaryPackPromises.get(lang);
}

if (typeof window !== 'undefined') {
  const initLang = getLanguage();
  if (initLang !== 'fr') {
    ensureRosaryLocalized(initLang).catch(() => {});
  }
  window.addEventListener('mpq:lang-changed', (ev) => {
    const next = /** @type {CustomEvent} */ (ev)?.detail?.lang || getLanguage();
    if (next !== 'fr') {
      ensureRosaryLocalized(next).catch(() => {});
    }
  });
}

export const ROSARY_GROUPS = [
  {
    key: 'joyeux',
    roman: 'I.',
    title: 'Mystères joyeux',
    daysLabel: 'Lundi et Samedi',
    days: [1, 6],
    mysteries: [
      {
        number: 1,
        title: "L'Annonciation",
        ref: 'Lc 1, 26-38',
        fruit: "L'humilité",
        meditation: "L'ange Gabriel annonce à Marie qu'elle concevra le Fils du Très-Haut. Par son « oui » confiant, le Verbe se fait chair."
      },
      {
        number: 2,
        title: 'La Visitation',
        ref: 'Lc 1, 39-56',
        fruit: 'La charité fraternelle',
        meditation: "Marie part en hâte servir sa cousine Élisabeth, portant Jésus caché en elle. Jean-Baptiste tressaille de joie et Marie chante le Magnificat."
      },
      {
        number: 3,
        title: 'La Nativité',
        ref: 'Lc 2, 1-20',
        fruit: "L'esprit de pauvreté et le détachement",
        meditation: "Dans la pauvreté de Bethléem, Jésus naît et repose dans une mangeoire. Les anges chantent la gloire de Dieu et la paix aux hommes."
      },
      {
        number: 4,
        title: 'La Présentation de Jésus au Temple',
        ref: 'Lc 2, 22-38',
        fruit: "L'obéissance et la pureté",
        meditation: "Marie et Joseph offrent Jésus au Seigneur. Le vieillard Syméon reconnaît en l'Enfant la lumière des nations et annonce le glaive qui transpercera Marie."
      },
      {
        number: 5,
        title: 'Le Recouvrement de Jésus au Temple',
        ref: 'Lc 2, 41-52',
        fruit: 'La recherche de Dieu en toutes choses',
        meditation: "Après trois jours d'angoisse, Marie et Joseph retrouvent Jésus assis parmi les docteurs, tout entier occupé aux affaires de son Père."
      }
    ]
  },
  {
    key: 'lumineux',
    roman: 'II.',
    title: 'Mystères lumineux',
    daysLabel: 'Jeudi',
    days: [4],
    mysteries: [
      {
        number: 1,
        title: 'Le Baptême de Jésus dans le Jourdain',
        ref: 'Mt 3, 13-17',
        fruit: 'La fidélité aux promesses du baptême',
        meditation: "Jésus descend dans les eaux du Jourdain. Les cieux s'ouvrent, l'Esprit Saint descend comme une colombe et le Père proclame : « Celui-ci est mon Fils bien-aimé. »"
      },
      {
        number: 2,
        title: 'Les Noces de Cana',
        ref: 'Jn 2, 1-11',
        fruit: 'La confiance en Jésus par Marie',
        meditation: "À la prière de Marie — « Faites tout ce qu'il vous dira » — Jésus change l'eau en vin et manifeste pour la première fois sa gloire."
      },
      {
        number: 3,
        title: "L'Annonce du Royaume de Dieu",
        ref: 'Mc 1, 14-15',
        fruit: 'La conversion du cœur',
        meditation: "Jésus parcourt la Galilée en appelant à la conversion et en pardonnant les péchés, ouvrant à tous le chemin de la miséricorde."
      },
      {
        number: 4,
        title: 'La Transfiguration',
        ref: 'Lc 9, 28-36',
        fruit: 'La grâce de la contemplation',
        meditation: "Sur le mont Thabor, le visage de Jésus resplendit devant Pierre, Jacques et Jean. Le Père invite les disciples : « Écoutez-le ! »"
      },
      {
        number: 5,
        title: "L'Institution de l'Eucharistie",
        ref: 'Mt 26, 26-29',
        fruit: "L'amour de l'Eucharistie",
        meditation: "Lors de la dernière Cène, Jésus offre son Corps et son Sang sous les espèces du pain et du vin, demeurant avec nous jusqu'à la fin des temps."
      }
    ]
  },
  {
    key: 'douloureux',
    roman: 'III.',
    title: 'Mystères douloureux',
    daysLabel: 'Mardi et Vendredi',
    days: [2, 5],
    mysteries: [
      {
        number: 1,
        title: "L'Agonie de Jésus à Gethsémani",
        ref: 'Lc 22, 39-46',
        fruit: 'La contrition des péchés',
        meditation: "Dans la nuit du jardin des Oliviers, Jésus porte nos péchés et s'abandonne au Père : « Non pas ma volonté, mais la vôtre. »"
      },
      {
        number: 2,
        title: 'La Flagellation',
        ref: 'Jn 19, 1',
        fruit: 'La mortification des sens',
        meditation: "Jésus endure en silence la violence des coups pour guérir nos blessures et expier nos infidélités."
      },
      {
        number: 3,
        title: "Le Couronnement d'épines",
        ref: 'Mt 27, 27-31',
        fruit: "La victoire sur l'orgueil",
        meditation: "Couvert d'un manteau dérisoire et couronné d'épines, le Roi de l'univers accepte les moqueries par amour pour nous."
      },
      {
        number: 4,
        title: 'Le Portement de la Croix',
        ref: 'Lc 23, 26-32',
        fruit: 'La patience dans les épreuves',
        meditation: "Chargé du bois de la Croix, Jésus gravit le Calvaire, soutenu un instant par Simon de Cyrène, et croise le regard de sa Mère."
      },
      {
        number: 5,
        title: 'Le Crucifiement et la Mort de Jésus',
        ref: 'Jn 19, 17-37',
        fruit: 'Le pardon des offenses et le zèle des âmes',
        meditation: "Élevé sur la Croix, Jésus pardonne, nous confie à Marie comme notre Mère et remet son esprit entre les mains du Père."
      }
    ]
  },
  {
    key: 'glorieux',
    roman: 'IV.',
    title: 'Mystères glorieux',
    daysLabel: 'Mercredi et Dimanche',
    days: [3, 0],
    mysteries: [
      {
        number: 1,
        title: 'La Résurrection',
        ref: 'Mt 28, 1-10',
        fruit: 'La foi vive',
        meditation: "Au matin de Pâques, le tombeau est vide : Jésus a vaincu la mort et ouvre à tous les croyants l'espérance de la vie éternelle."
      },
      {
        number: 2,
        title: "L'Ascension",
        ref: 'Ac 1, 6-11',
        fruit: "L'espérance et le désir du Ciel",
        meditation: "Quarante jours après Pâques, Jésus monte auprès du Père pour nous préparer une place et nous envoie en mission."
      },
      {
        number: 3,
        title: 'La Pentecôte',
        ref: 'Ac 2, 1-11',
        fruit: 'Les dons du Saint-Esprit',
        meditation: "Réunis au Cénacle avec Marie, les Apôtres reçoivent le feu de l'Esprit Saint et annoncent l'Évangile avec audace."
      },
      {
        number: 4,
        title: "L'Assomption de la Vierge Marie",
        ref: 'Ap 12, 1',
        fruit: 'La grâce d’une bonne mort',
        meditation: "Au terme de sa vie terrestre, la Mère de Dieu est élevée corps et âme dans la gloire du Ciel."
      },
      {
        number: 5,
        title: 'Le Couronnement de Marie au Ciel',
        ref: 'Ap 12, 1 ; Lc 1, 48',
        fruit: 'La persévérance et la confiance en Marie',
        meditation: "Couronnée Reine du Ciel et de la terre, Marie intercède sans cesse auprès de son Fils pour chacun de ses enfants."
      }
    ]
  }
];

export function setRosaryCycleMode(mode) {
  const next = mode === '20' ? '20' : 'trad';
  try {
    localStorage.setItem(ROSARY_CYCLE_STORAGE_KEY, next);
  } catch {
    // Ignoré
  }
  return next;
}

export function getRosaryGroups(lang = getLanguage()) {
  if (lang === 'fr') return ROSARY_GROUPS;
  const pack = rosaryPackCache.get(lang);
  if (!pack?.groups) {
    return ROSARY_GROUPS.map((g) => ({
      ...g,
      title: getFallbackGroupTitle(g.key, lang) || g.title,
      daysLabel: getFallbackDaysLabel(g.key, '20', lang) || g.daysLabel
    }));
  }
  return ROSARY_GROUPS.map((frGroup) => {
    const loc = pack.groups[frGroup.key];
    if (!loc) return frGroup;
    const mysteries = Array.isArray(loc.mysteries)
      ? loc.mysteries.map((m, idx) => ({
          ...m,
          ref: m.ref || frGroup.mysteries[idx]?.ref || ''
        }))
      : frGroup.mysteries;
    return {
      ...frGroup,
      key: frGroup.key,
      roman: loc.roman || frGroup.roman,
      title: loc.title || getFallbackGroupTitle(frGroup.key, lang) || frGroup.title,
      daysLabel: loc.daysLabel || getFallbackDaysLabel(frGroup.key, '20', lang) || frGroup.daysLabel,
      tradDaysLabel: loc.tradDaysLabel || getFallbackDaysLabel(frGroup.key, 'trad', lang),
      days: Array.isArray(loc.days) ? loc.days : frGroup.days,
      mysteries
    };
  });
}

export function getRosaryGroupsForCycle(mode = getRosaryCycleMode(), lang = getLanguage()) {
  const baseGroups = getRosaryGroups(lang);
  if (mode === 'trad') {
    const tradMeta = {
      joyeux: { roman: 'I.', days: [1, 4] },
      douloureux: { roman: 'II.', days: [2, 5] },
      glorieux: { roman: 'III.', days: [3, 6, 0] }
    };
    return baseGroups
      .filter((g) => g.key !== 'lumineux')
      .map((g) => ({
        ...g,
        ...tradMeta[g.key],
        daysLabel: lang === 'fr'
          ? getFallbackDaysLabel(g.key, 'trad', 'fr')
          : (('tradDaysLabel' in g ? g.tradDaysLabel : '') || getFallbackDaysLabel(g.key, 'trad', lang))
      }));
  }
  return baseGroups;
}

export function getTodayRosaryGroup(date = new Date(), mode = getRosaryCycleMode(), lang = getLanguage()) {
  const day = date.getDay();
  const activeGroups = getRosaryGroupsForCycle(mode, lang);
  return activeGroups.find((g) => g.days.includes(day)) || activeGroups[0];
}

export function getRosaryPrayers(lang = getLanguage()) {
  if (lang === 'fr') return ROSARY_PRAYERS;
  const pack = rosaryPackCache.get(lang);
  if (Array.isArray(pack?.prayers) && pack.prayers.length > 0) {
    return pack.prayers;
  }
  return ROSARY_PRAYERS;
}

export const ROSARY_PRAYERS = [
  {
    title: 'Signe de la Croix',
    text: 'Au nom du Père, et du Fils, et du Saint-Esprit. Ainsi soit-il.'
  },
  {
    title: 'Je crois en Dieu (Symbole des Apôtres)',
    text: `Je crois en Dieu, le Père tout-puissant, Créateur du ciel et de la terre ;
et en Jésus-Christ, son Fils unique, notre Seigneur, qui a été conçu du Saint-Esprit, est né de la Vierge Marie, a souffert sous Ponce Pilate, a été crucifié, est mort et a été enseveli, est descendu aux enfers ; le troisième jour est ressuscité d'entre les morts, est monté aux cieux, est assis à la droite de Dieu le Père tout-puissant, d'où il viendra juger les vivants et les morts.
Je crois au Saint-Esprit, à la sainte Église catholique, à la communion des saints, à la rémission des péchés, à la résurrection de la chair, à la vie éternelle. Ainsi soit-il.`
  },
  {
    title: 'Notre Père',
    text: `Notre Père, qui êtes aux cieux,
que votre nom soit sanctifié,
que votre règne arrive,
que votre volonté soit faite sur la terre comme au ciel.
Donnez-nous aujourd'hui notre pain quotidien ;
pardonnez-nous nos offenses,
comme nous pardonnons à ceux qui nous ont offensés ;
et ne nous laissez pas succomber à la tentation,
mais délivrez-nous du mal. Ainsi soit-il.`
  },
  {
    title: 'Je vous salue Marie',
    text: `Je vous salue, Marie, pleine de grâce ;
le Seigneur est avec vous ;
vous êtes bénie entre toutes les femmes,
et Jésus, le fruit de vos entrailles, est béni.
Sainte Marie, Mère de Dieu,
priez pour nous, pauvres pécheurs,
maintenant et à l'heure de notre mort. Ainsi soit-il.`
  },
  {
    title: 'Gloire au Père',
    text: `Gloire au Père, et au Fils, et au Saint-Esprit,
comme il était au commencement, maintenant et toujours,
et dans tous les siècles des siècles. Ainsi soit-il.`
  },
  {
    title: 'Prière de Fatima',
    text: `Ô mon Jésus, pardonnez-nous nos péchés, préservez-nous du feu de l'enfer, et conduisez au Ciel toutes les âmes, surtout celles qui ont le plus besoin de votre miséricorde. Ainsi soit-il.`
  },
  {
    title: 'Salve Regina',
    text: `Salut, ô Reine, Mère de miséricorde, notre vie, notre douceur et notre espérance, salut !
Enfants d'Ève, malheureux exilés, nous élevons nos cris vers vous ;
nous soupirons vers vous, gémissant et pleurant dans cette vallée de larmes.
Ô notre Avocate, tournez donc vers nous vos regards miséricordieux ;
et après cet exil, montrez-nous Jésus, le fruit béni de vos entrailles.
Ô clémente, ô miséricordieuse, ô douce Vierge Marie !
℣. Priez pour nous, sainte Mère de Dieu,
℟. Afin que nous devenions dignes des promesses du Christ.`
  }
];

export const ROSARY_PRAYERS_LATIN = [
  {
    title: 'Signum Crucis',
    text: 'In nómine Patris, et Fílii, et Spíritus Sancti. Amen.'
  },
  {
    title: 'Symbolum Apostolorum (Credo)',
    text: `Credo in Deum, Patrem omnipoténtem, Creatórem cæli et terræ.
Et in Jesum Christum, Fílium ejus únicum, Dóminum nostrum, qui concéptus est de Spíritu Sancto, natus ex María Vírgine, passus sub Póntio Piláto, crucifíxus, mórtuus, et sepúltus, descéndit ad ínferos, tértia die resurréxit a mórtuis, ascéndit ad cælos, sedet ad déxteram Dei Patris omnipoténtis, inde ventúrus est judicáre vivos et mórtuos.
Credo in Spíritum Sanctum, sanctam Ecclésiam cathólicam, sanctórum communiónem, remissiónem peccatórum, carnis resurrectiónem, vitam ætérnam. Amen.`
  },
  {
    title: 'Pater Noster',
    text: `Pater noster, qui es in cælis, sanctificétur nomen tuum.
Advéniat regnum tuum.
Fiat volúntas tua, sicut in cælo et in terra.
Panem nostrum quotidiánum da nobis hódie, et dimítte nobis débita nostra, sicut et nos dimíttimus debitóribus nostris.
Et ne nos indúcas in tentatiónem : sed líbera nos a malo. Amen.`
  },
  {
    title: 'Ave María',
    text: `Ave, María, grátia plena, Dóminus tecum.
Benedícta tu in muliéribus, et benedíctus fructus ventris tui, Jesus.
Sancta María, Mater Dei, ora pro nobis peccatóribus, nunc et in hora mortis nostræ. Amen.`
  },
  {
    title: 'Glória Patri',
    text: `Glória Patri, et Fílio, et Spirítui Sancto.
Sicut erat in princípio, et nunc, et semper, et in sǽcula sæculórum. Amen.`
  },
  {
    title: 'Oratio de Fatima (O mi Jesu)',
    text: `O mi Jesu, dimítte nobis débita nostra, líbera nos ab igne inférni, conduc in cælum omnes ánimas, præsértim illas quæ máxime índigent misericórdia tua. Amen.`
  },
  {
    title: 'Salve Regína',
    text: `Salve, Regína, Mater misericórdiæ, vita, dulcédo, et spes nostra, salve.
Ad te clamámus, éxsules fílii Hevæ. Ad te suspirámus, geméntes et flentes in hac lacrimárum valle.
Eia ergo, advocáta nostra, illos tuos misericórdes óculos ad nos convérte.
Et Jesum, benedíctum fructum ventris tui, nobis post hoc exsílium osténde.
O clemens, O pia, O dulcis Virgo María.
℣. Ora pro nobis, sancta Dei Génitrix.
℟. Ut digni efficiámur promissiónibus Christi.`
  }
];

export function getRosaryClosingOratio(lang = getLanguage()) {
  return {
    title: L('Oraison finale du Rosaire', 'Closing Collect of the Rosary', 'Oración final del Rosario', lang),
    fr: L(
      'Prions. Ô Dieu, dont le Fils unique, par sa vie, sa mort et sa résurrection, nous a acquis les récompenses du salut éternel, accordez-nous, nous vous en supplions, qu’en méditant ces mystères dans le très saint Rosaire de la bienheureuse Vierge Marie, nous imitions ce qu’ils contiennent et nous obtenions ce qu’ils promettent. Par le même Christ notre Seigneur. Amen.',
      'Let us pray. O God, whose only begotten Son, by His life, death, and resurrection, has purchased for us the rewards of eternal life, grant, we beseech Thee, that meditating upon these mysteries of the Most Holy Rosary of the Blessed Virgin Mary, we may imitate what they contain and obtain what they promise, through the same Christ our Lord. Amen.',
      'Oremos. Oh Dios, cuyo Hijo unigénito, por su vida, muerte y resurrección, nos ha merecido el premio de la vida eterna, concédenos, te suplicamos, que meditando estos misterios del santísimo Rosario de la bienaventurada Virgen María, imitemos lo que contienen y alcancemos lo que prometen. Por el mismo Jesucristo nuestro Señor. Amén.',
      lang
    ),
    la: 'Orémus. Deus, cujus Unigénitus per vitam, mortem et resurrectiónem suam nobis salútis ætérnæ prǽmia comparávit : concéde, quǽsumus ; ut hæc mystéria sacratíssimo beátæ Maríæ Vírginis Rosário recoléntes, et imitémur quod cóntinent, et quod promíttunt assequámur. Per eúndem Christum Dóminum nostrum. Amen.'
  };
}
