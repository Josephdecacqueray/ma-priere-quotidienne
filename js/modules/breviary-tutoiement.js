/* =========================================================
   OPTION TUTOIEMENT — UNIQUEMENT POUR LES OFFICES DES HEURES
   - Appliqué EXCLUSIVEMENT dans js/modules/breviary.js lorsque
     l'utilisateur active « Tutoyer Dieu dans les Offices des Heures »
   - Ne modifie JAMAIS les autres prières du site (Missel, Recueil,
     Chapelet, Carnet, etc.) qui restent strictement au vouvoiement.
   - Respecte scrupuleusement les pluriels adressés aux peuples/fidèles.
   ========================================================= */

const CANONICAL_TUTOIEMENT_OVERRIDES = {
  pater:
    'Notre Père, qui es aux cieux, que ton nom soit sanctifié, que ton règne vienne, que ta volonté soit faite sur la terre comme au ciel. ' +
    'Donne-nous aujourd’hui notre pain de ce jour. Pardonne-nous nos offenses, comme nous pardonnons aussi à ceux qui nous ont offensés. ' +
    'Et ne nous laisse pas entrer en tentation, mais délivre-nous du mal. Ainsi soit-il.',
  deusInAdjutorium:
    '℣. Ô Dieu, viens à mon aide.\n' +
    '℟. Seigneur, hâte-toi de me secourir.\n' +
    'Gloire au Père, et au Fils, et au Saint-Esprit.\n' +
    'Comme il était au commencement, maintenant et toujours, et dans tous les siècles des siècles. Ainsi soit-il.',
  domineLabia:
    '℣. Seigneur, ouvre mes lèvres.\n' +
    '℟. Et ma bouche annoncera ta louange.',
  complineOratio:
    'Visite, nous t’en supplions, Seigneur, cette demeure, et éloigne-en toutes les embûches de l’ennemi ; ' +
    'que tes saints anges y habitent pour nous garder dans la paix, et que ta bénédiction demeure toujours sur nous. ' +
    'Par Jésus-Christ notre Seigneur. Ainsi soit-il.',
  nuncDimittis:
    '(Cantique de Siméon · Lc 2, 29-32)\n' +
    'Maintenant, Seigneur, + tu peux laisser ton serviteur s’en aller * en paix, selon ta parole,\n' +
    'puisque mes yeux ont vu * le salut qui vient de toi,\n' +
    'que tu as préparé * à la face de tous les peuples :\n' +
    'lumière pour éclairer les nations, * et gloire d’Israël ton peuple.'
};

// Noms féminins courants dans le Psautier et le Bréviaire (pour choisir "ta" vs "ton")
const FEMININE_CONSONANT_NOUNS = new Set([
  'misericorde', 'bonte', 'grace', 'parole', 'face', 'droite', 'main', 'loi', 'gloire',
  'louange', 'maison', 'justice', 'verite', 'colere', 'fureur', 'force', 'puissance',
  'voix', 'lumiere', 'sagesse', 'presence', 'benediction', 'demeure', 'ville', 'montagne',
  'tente', 'terre', 'promesse', 'protection', 'saintete', 'volonte', 'clemence', 'pitie',
  'vie', 'croix', 'mort', 'resurrection', 'passion', 'providence', 'tendresse', 'splendeur',
  'majeste', 'grandeur', 'fidelite', 'paix', 'joie', 'vue', 'crainte', 'voie', 'route',
  'trace', 'source', 'nuee', 'foudre', 'verge', 'houlette', 'table', 'coupe', 'tete',
  'bouche', 'langue', 'chair', 'delivrance', 'consolation', 'vengeance', 'reprimande',
  'menace', 'colombe', 'vigne', 'brebis', 'servante', 'creature', 'cour', 'cite', 'porte',
  'gauche', 'joue', 'poitrine', 'robe', 'tunique', 'ceinture', 'couronne', 'harpe', 'lyre',
  'trompette', 'fleche', 'lance', 'cuirasse', 'defense', 'garde', 'veille', 'nuit', 'journee',
  'fete', 'solennite', 'memoire', 'pensee', 'science', 'connaissance', 'doctrine', 'discipline',
  'regle', 'mesure', 'balance', 'part', 'recompense', 'famille', 'nation', 'tribu', 'race',
  'generation', 'posterite', 'semence', 'mere', 'fille', 'sœur', 'soeur', 'epouse', 'reine',
  'charite', 'patience', 'douceur', 'purete', 'beaute', 'richesse', 'largesse', 'pluie',
  'rosee', 'nuage', 'flamme', 'colonne', 'mer', 'riviere', 'fontaine', 'pierre', 'muraille',
  'tour', 'forteresse', 'retraite', 'grande', 'sainte', 'divine', 'celeste', 'toute', 'seule',
  'douce', 'belle', 'bonne', 'juste', 'vive', 'vraie', 'pleine', 'ferme', 'forte', 'longue',
  'haute', 'profonde', 'nouvelle', 'premiere', 'derniere'
]);

const IRREG_PRESENT_2S = {
  'êtes': 'es',
  'avez': 'as',
  'faites': 'fais',
  'dites': 'dis',
  'pouvez': 'peux',
  'voulez': 'veux',
  'savez': 'sais',
  'voyez': 'vois',
  'connaissez': 'connais',
  'reconnaissez': 'reconnais',
  'venez': 'viens',
  'revenez': 'reviens',
  'devenez': 'deviens',
  'souvenez': 'souviens',
  'tenez': 'tiens',
  'soutenez': 'soutiens',
  'retenez': 'retiens',
  'maintenez': 'maintiens',
  'prenez': 'prends',
  'apprenez': 'apprends',
  'comprenez': 'comprends',
  'reprenez': 'reprends',
  'rendez': 'rends',
  'entendez': 'entends',
  'répondez': 'réponds',
  'descendez': 'descends',
  'attendez': 'attends',
  'défendez': 'défends',
  'étendez': 'étends',
  'répandez': 'répands',
  'tendez': 'tends',
  'confondez': 'confonds',
  'fondez': 'fonds',
  'mettez': 'mets',
  'promettez': 'promets',
  'permettez': 'permets',
  'soumettez': 'soumets',
  'remettez': 'remets',
  'battez': 'bats',
  'abattez': 'abats',
  'combattez': 'combats',
  'bénissez': 'bénis',
  'punissez': 'punis',
  'établissez': 'établis',
  'accomplissez': 'accomplis',
  'remplissez': 'remplis',
  'réjouissez': 'réjouis',
  'guérissez': 'guéris',
  'choisissez': 'choisis',
  'haïssez': 'hais',
  'agissez': 'agis',
  'affermissez': 'affermis',
  'fortifiez': 'fortifies',
  'nourrissez': 'nourris',
  'chérissez': 'chéris',
  'fléchissez': 'fléchis',
  'franchissez': 'franchis',
  'rougissez': 'rougis',
  'périssez': 'péris',
  'finissez': 'finis',
  'unissez': 'unis',
  'ouvres': 'ouvres',
  'ouvrez': 'ouvres',
  'couvrez': 'couvres',
  'découvrez': 'découvres',
  'souffrez': 'souffres',
  'offrez': 'offres',
  'conduisez': 'conduis',
  'instruisez': 'instruis',
  'détruisez': 'détruis',
  'produisez': 'produis',
  'réduisez': 'réduis',
  'séduisez': 'séduis',
  'luisez': 'luis',
  'vivez': 'vis',
  'suivez': 'suis',
  'poursuivez': 'poursuis',
  'servez': 'sers',
  'dormez': 'dors',
  'sortez': 'sors',
  'partez': 'pars',
  'sentez': 'sens',
  'mentez': 'mens',
  'mourez': 'meurs',
  'courez': 'cours',
  'secourez': 'secours',
  'parcourez': 'parcours',
  'craignez': 'crains',
  'plaignez': 'plains',
  'atteignez': 'atteins',
  'éteignez': 'éteins',
  'joignez': 'joins',
  'oignez': 'oins',
  'écrivez': 'écris',
  'lisez': 'lis',
  'élisez': 'élis',
  'plaisez': 'plais',
  'taisez': 'tais',
  'naissez': 'nais',
  'paraissez': 'parais',
  'apparaissez': 'apparais',
  'disparaissez': 'disparais',
  'croissez': 'crois',
  'recevez': 'reçois',
  'concevez': 'conçois',
  'apercevez': 'aperçois',
  'devez': 'dois',
  'buvez': 'bois',
  'croyez': 'crois',
  'fuyez': 'fuis',
  'envoyez': 'envoies',
  'appuyez': 'appuies',
  'essuyez': 'essuies',
  'soyez': 'sois',
  'ayez': 'aies',
  'allez': 'vas',
  'serez': 'seras',
  'aurez': 'auras',
  'ferez': 'feras',
  'irez': 'iras',
  'verrez': 'verras',
  'saurez': 'sauras',
  'pourrez': 'pourras',
  'voudrez': 'voudras',
  'viendrez': 'viendras',
  'tiendrez': 'tiendras',
  'fûtes': 'fus',
  'eûtes': 'eus',
  'fîtes': 'fis',
  'vîntes': 'vins',
  'tîntes': 'tins'
};

// Impératifs fréquents adressés à Dieu dans le Psautier et le Bréviaire
const IMPERATIVE_GOD_MAP = {
  'Ayez': 'Aie', 'ayez': 'aie',
  'Soyez': 'Sois', 'soyez': 'sois',
  'Venez': 'Viens', 'venez': 'viens',
  'Revenez': 'Reviens', 'revenez': 'reviens',
  'Délivrez': 'Délivre', 'délivrez': 'délivre',
  'Sauvez': 'Sauve', 'sauvez': 'sauve',
  'Exaucez': 'Exauce', 'exaucez': 'exauce',
  'Écoutez': 'Écoute', 'écoutez': 'écoute',
  'Regardez': 'Regarde', 'regardez': 'regarde',
  'Gardez': 'Garde', 'gardez': 'garde',
  'Conduisez': 'Conduis', 'conduisez': 'conduis',
  'Dirigez': 'Dirige', 'dirigez': 'dirige',
  'Protégez': 'Protège', 'protégez': 'protège',
  'Soutenez': 'Soutiens', 'soutenez': 'soutiens',
  'Secourez': 'Secours', 'secourez': 'secours',
  'Aidez': 'Aide', 'aidez': 'aide',
  'Hâtez': 'Hâte', 'hâtez': 'hâte',
  'Levez': 'Lève', 'levez': 'lève',
  'Souvenez': 'Souviens', 'souvenez': 'souviens',
  'Détournez': 'Détourne', 'détournez': 'détourne',
  'Éloignez': 'Éloigne', 'éloignez': 'éloigne',
  'Effacez': 'Efface', 'effacez': 'efface',
  'Lavez': 'Lave', 'lavez': 'lave',
  'Purifiez': 'Purifie', 'purifiez': 'purifie',
  'Créez': 'Crée', 'créez': 'crée',
  'Renouvelez': 'Renouvelle', 'renouvelez': 'renouvelle',
  'Rendez': 'Rends', 'rendez': 'rends',
  'Donnez': 'Donne', 'donnez': 'donne',
  'Accordez': 'Accorde', 'accordez': 'accorde',
  'Envoyez': 'Envoie', 'envoyez': 'envoie',
  'Répandez': 'Répands', 'répandez': 'répands',
  'Versez': 'Verse', 'versez': 'verse',
  'Faites': 'Fais', 'faites': 'fais',
  'Ouvrez': 'Ouvre', 'ouvrez': 'ouvre',
  'Étendez': 'Étends', 'étendez': 'étends',
  'Inclinez': 'Incline', 'inclinez': 'incline',
  'Prêtez': 'Prête', 'prêtez': 'prête',
  'Tendez': 'Tends', 'tendez': 'tends',
  'Montrez': 'Montre', 'montrez': 'montre',
  'Enseignez': 'Enseigne', 'enseignez': 'enseigne',
  'Instruisez': 'Instruis', 'instruisez': 'instruis',
  'Éclairez': 'Éclaire', 'éclairez': 'éclaire',
  'Guérissez': 'Guéris', 'guérissez': 'guéris',
  'Consolez': 'Console', 'consolez': 'console',
  'Fortifiez': 'Fortifie', 'fortifiez': 'fortifie',
  'Affermissez': 'Affermis', 'affermissez': 'affermis',
  'Visitez': 'Visite', 'visitez': 'visite',
  'Daignez': 'Daigne', 'daignez': 'daigne',
  'Pardonnez': 'Pardonne', 'pardonnez': 'pardonne',
  'Jugez': 'Juge', 'jugez': 'juge',
  'Vengez': 'Venge', 'vengez': 'venge',
  'Défendez': 'Défends', 'défendez': 'défends',
  'Prenez': 'Prends', 'prenez': 'prends',
  'Relevez': 'Relève', 'relevez': 'relève',
  'Brisez': 'Brise', 'brisez': 'brise',
  'Dispersez': 'Disperse', 'dispersez': 'disperse',
  'Confondez': 'Confonds', 'confondez': 'confonds',
  'Frappez': 'Frappe', 'frappez': 'frappe',
  'Abattez': 'Abats', 'abattez': 'abats',
  'Abandonnez': 'Abandonne', 'abandonnez': 'abandonne',
  'Rejetez': 'Rejette', 'rejetez': 'rejette',
  'Tardez': 'Tarde', 'tardez': 'tarde',
  'Reprenez': 'Reprends', 'reprenez': 'reprends',
  'Châtiez': 'Châtie', 'châtiez': 'châtie',
  'Voyez': 'Vois', 'voyez': 'vois',
  'Traitez': 'Traite', 'traitez': 'traite',
  'Rassemblez': 'Rassemble', 'rassemblez': 'rassemble',
  'Bénissez': 'Bénis', 'bénissez': 'bénis',
  'Réveillez': 'Réveille', 'réveillez': 'réveille',
  'Éveillez': 'Éveille', 'éveillez': 'éveille',
  'Apparaissez': 'Apparais', 'apparaissez': 'apparais',
  'Taisez': 'Tais', 'taisez': 'tais',
  'Oubliez': 'Oublie', 'oubliez': 'oublie',
  'Méprisez': 'Méprise', 'méprisez': 'méprise',
  'Remplissez': 'Remplis', 'remplissez': 'remplis',
  'Rassasiez': 'Rassasie', 'rassasiez': 'rassasie',
  'Réjouissez': 'Réjouis', 'réjouissez': 'réjouis',
  'Retirez': 'Retire', 'retirez': 'retire',
  'Tirez': 'Tire', 'tirez': 'tire',
  'Arrachez': 'Arrache', 'arrachez': 'arrache',
  'Cachez': 'Cache', 'cachez': 'cache',
  'Couvrez': 'Couvre', 'couvrez': 'couvre',
  'Marchez': 'Marche', 'marchez': 'marche',
  'Demeurez': 'Demeure', 'demeurez': 'demeure',
  'Restez': 'Reste', 'restez': 'reste',
  'Parlez': 'Parle', 'parlez': 'parle',
  'Regardez-moi': 'Regarde-moi'
};

function stripAccents(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function startsWithVowelSound(word) {
  const clean = stripAccents(word);
  if (!clean) return false;
  if (/^[aeiouy]/.test(clean)) return true;
  if (clean.startsWith('h')) {
    // h aspiré courants (hauteur, honte, haine, harpe, héros, houlette)
    return !/^(haut|hont|hain|harp|hero|houlet|hors|hardi)/.test(clean);
  }
  return false;
}

function pickTonOrTa(followingWord, capitalized) {
  const norm = stripAccents(followingWord);
  let form = 'ton';
  if (!startsWithVowelSound(followingWord) && FEMININE_CONSONANT_NOUNS.has(norm)) {
    form = 'ta';
  }
  return capitalized ? form.charAt(0).toUpperCase() + form.slice(1) : form;
}

function conjugateVerb2pTo2s(verb) {
  const low = verb.toLowerCase();
  const cap = verb[0] === verb[0].toUpperCase() && verb[0] !== verb[0].toLowerCase();
  const applyCap = (res) => (cap ? res.charAt(0).toUpperCase() + res.slice(1) : res);

  if (IRREG_PRESENT_2S[low]) {
    return applyCap(IRREG_PRESENT_2S[low]);
  }
  if (low.endsWith('âtes')) return applyCap(`${low.slice(0, -4)}as`);
  if (low.endsWith('îtes')) return applyCap(`${low.slice(0, -4)}is`);
  if (low.endsWith('ûtes')) return applyCap(`${low.slice(0, -4)}us`);
  // Futur / conditionnel (-erez, -irez, -rez, -riez)
  if (low.endsWith('riez')) return applyCap(`${low.slice(0, -3)}ais`);
  if (low.endsWith('iez') && low.length > 4) return applyCap(`${low.slice(0, -3)}ais`);
  if (/(?:er|ir|dr|tr|vr|rr)ez$/.test(low) && !['venez', 'tenez', 'prenez', 'ouvrez', 'couvrez', 'offrez', 'souffrez', 'livrez', 'délivrez', 'entrez', 'montrez', 'rencontrez', 'pleurez', 'demeurez', 'honorez', 'adorez', 'implorez', 'restorez', 'procurez', 'assurez', 'endurez', 'mesurez', 'jurez', 'murez', 'tirez', 'retirez', 'attirez', 'admirez', 'aspirez', 'inspirez', 'respirez', 'expirez', 'désirez', 'préférez', 'espérez', 'considérez', 'modérez', 'opérez', 'libérez', 'vénérez', 'célébrez', 'altérez', 'éclairez', 'préparez', 'séparez', 'réparez', 'déclarez', 'égarez'].includes(low)) {
    return applyCap(`${low.slice(0, -2)}as`);
  }
  // Présent régulier -ez -> -es
  if (low.endsWith('ez') && low.length > 3) {
    return applyCap(`${low.slice(0, -2)}es`);
  }
  return verb;
}

// Détecte une ligne clairement adressée à un groupe humain (ne PAS tutoyer!)
const PLURAL_HUMAN_LINE_RE = /\b(peuples|nations|fils des hommes|enfants des hommes|rois de la terre|juges de la terre|vous qui craignez|vous tous|serviteurs du seigneur|toutes les nations|tous les peuples|maison d’israël|maison d’aaron|frères|mes frères|ô vous qui|louez le seigneur|chantez au seigneur|célébrez le seigneur|bénissez le seigneur|servez le seigneur|adorez le seigneur|craignez le seigneur|acclamez|battez des mains|poussez des cris|entrez dans ses|venez, adorons|venez, crions|réjouissez-vous dans le seigneur|rendez grâces au seigneur|offrez au seigneur|donnez au seigneur|faites monter|glorifiez le seigneur|exaltez le seigneur|célébrez-le|louez-le|bénissez-le|cherchez le seigneur|espérez en lui|marchez dans ses|écoutez, cieux|écoutez ceci|prêtez l’oreille, vous|soyez dans la joie|chantez-lui|chantez un cantique)\b/i;

function convertLine(line) {
  if (!line || !line.trim()) return line;
  // Protéger les lignes clairement adressées à l'assemblée / aux peuples
  if (PLURAL_HUMAN_LINE_RE.test(line)) {
    return line;
  }

  let s = line;

  // 1) Possessifs : Votre/votre + mot suivant, Vos/vos
  s = s.replace(/\b(V|v)otre\s+([A-Za-zÀ-ÿœŒæÆ]+)/g, (_, vChar, nextWord) => {
    const isStart = vChar === 'V' && false; // En français courant tutoyé : "ton"/"ta" minuscule sauf début de phrase
    return `${pickTonOrTa(nextWord, isStart)} ${nextWord}`;
  });
  s = s.replace(/(^|[.!?]\s+|℣\.\s+|℟\.\s+)(ton|ta)\b/g, (_, pre, w) => `${pre}${w.charAt(0).toUpperCase()}${w.slice(1)}`);
  s = s.replace(/\bVos\b/g, 'tes').replace(/\bvos\b/g, 'tes');
  s = s.replace(/(^|[.!?]\s+|℣\.\s+|℟\.\s+)tes\b/g, '$1Tes');

  // 2) "Vous qui + verbe 2p" -> "toi qui + verbe 2s"
  s = s.replace(/\b([Vv])ous\s+qui\s+(ne\s+|n’)?([a-zà-ÿ]+)\b/g, (m, v, neg, verb, offset) => {
    const startCap = offset === 0 || /(?:^|[.!?]\s+|:\s+)$/.test(s.slice(0, offset));
    const pron = startCap ? 'Toi' : 'toi';
    return `${pron} qui ${neg || ''}${conjugateVerb2pTo2s(verb)}`;
  });

  // 3) "Vous + clitiques optionnels + verbe 2p" -> "Tu/tu + clitiques + verbe 2s"
  s = s.replace(
    /\b([Vv])ous\s+((?:ne\s+|n’)?(?:me\s+|m’|nous\s+|le\s+|la\s+|l’|les\s+|lui\s+|leur\s+|y\s+|en\s+){0,2})([a-zà-ÿ]+(?:ez|êtes|faites|dites|âtes|îtes|ûtes|fûtes|eûtes|fîtes))\b/g,
    (m, v, clitics, verb, offset) => {
      const startCap = offset === 0 || /(?:^|[.!?]\s+|:\s+|℣\.\s+|℟\.\s+)$/.test(s.slice(0, offset));
      const pron = startCap ? 'Tu' : 'tu';
      const conv = conjugateVerb2pTo2s(verb);
      return `${pron} ${clitics}${conv}`;
    }
  );

  // 4) "Vous-même" -> "toi-même"
  s = s.replace(/\b([Vv])ous-même\b/g, (_, v) => (v === 'V' ? 'toi-même' : 'toi-même'));

  // 5) Prépositions + Vous -> toi
  s = s.replace(
    /\b(en|de|d’|à|vers|pour|par|avec|devant|contre|sans|sur|sous|chez|comme|selon|après|avant|près de|loin de|auprès de|au-devant de|hors de|outre|que|ni)\s+[Vv]ous\b/g,
    '$1 toi'
  );
  s = s.replace(/\b[Vv]ous seul\b/g, 'toi seul');

  // 6) Pronom objet "je/nous/il/ils/terre/*/… + Vous + verbe (3e pers. ou 1re pers.)" -> te / t'
  s = s.replace(
    /\b(je|nous|il|ils|elle|elles|on|qui|ne|se|et|car|mais|terre|ciel|monde|église|peuple|cœur|âme|bouche|voix|création)\s+[Vv]ous\s+([a-zà-ÿœæ]+)/gi,
    (m, subj, nextW) => {
      const elide = startsWithVowelSound(nextW);
      return elide ? `${subj} t’${nextW}` : `${subj} te ${nextW}`;
    }
  );
  s = s.replace(
    /([*†,]\s+)[Vv]ous\s+([a-zà-ÿœæ]+(?:e|ent|a|ait|aient|era|eront|it|issent|oit|oient|ut|urent|ons|ai|ais)\b)/g,
    (m, pre, nextW) => {
      const elide = startsWithVowelSound(nextW);
      return elide ? `${pre}t’${nextW}` : `${pre}te ${nextW}`;
    }
  );
  s = s.replace(/\b(en|y)\s+[Vv]ous\b/g, '$1 toi');

  // 7) Impératifs adressés à Dieu : "Hâtez-vous", "Souvenez-vous", "Ayez pitié", "a Ayez pitié", "Délivrez-moi", etc.
  s = s.replace(/\b([A-ZÀ-Ÿa-zà-ÿ]+)-vous\b/g, (m, verb) => {
    const conv = IMPERATIVE_GOD_MAP[verb];
    return conv ? `${conv}-toi` : m;
  });
  s = s.replace(/\b([A-ZÀ-Ÿa-zà-ÿ]+)-(moi|nous|le|la|les|lui|leur|en)\b/g, (m, verb, obj) => {
    const conv = IMPERATIVE_GOD_MAP[verb];
    if (!conv) return m;
    return `${conv}-${obj}`;
  });
  s = s.replace(
    /(^[a-z]\s+|^|[.!?;:*†]\s+|℣\.\s+|℟\.\s+|,\s+|et\s+|mais\s+)((?:Ne\s+|ne\s+|N’|n’)(?:me\s+|m’|nous\s+|le\s+|la\s+|l’|les\s+|te\s+|t’|vous\s+)?)?([A-ZÀ-Ÿa-zà-ÿ]+)\b/g,
    (m, pre, negPart, verb) => {
      const conv = IMPERATIVE_GOD_MAP[verb];
      if (!conv) return m;
      const cleanNeg = negPart
        ? negPart.replace(/\bvous\s+$/i, () => (startsWithVowelSound(conv) ? 't’' : 'te '))
        : '';
      return `${pre}${cleanNeg}${conv}`;
    }
  );

  // 8) Cas résiduels "Vous" majuscule divin en milieu de phrase
  s = s.replace(/\bVous\s+(me|m’|nous|le|la|l’|les|lui|leur|ne|n’)\b/g, 'tu $1');
  s = s.replace(/\b([Vv])ous\s+êtes\b/g, 'tu es');
  s = s.replace(/\b([Vv])ous\s+avez\b/g, 'tu as');
  s = s.replace(/(^|[.!?]\s+|℣\.\s+|℟\.\s+)tu\b/g, '$1Tu');
  s = s.replace(/(^|[.!?]\s+|℣\.\s+|℟\.\s+)toi\b/g, '$1Toi');

  return s;
}

/**
 * Transforme un texte français d'Office des Heures en tutoiement naturel.
 * @param {string} frText
 * @param {string} [canonicalKey] clé éventuelle ('pater', 'deusInAdjutorium', 'domineLabia', 'complineOratio', 'nuncDimittis')
 */
export function convertOfficeTextToTutoiement(frText, canonicalKey = '') {
  if (canonicalKey && CANONICAL_TUTOIEMENT_OVERRIDES[canonicalKey]) {
    return CANONICAL_TUTOIEMENT_OVERRIDES[canonicalKey];
  }
  const raw = String(frText || '');
  if (!raw.trim()) return raw;

  // Détection automatique si le texte correspond au Notre Père ou Nunc Dimittis
  if (/^Notre Père,\s*qui êtes aux cieux/i.test(raw.trim())) {
    return CANONICAL_TUTOIEMENT_OVERRIDES.pater;
  }
  if (/Cantique de Siméon/i.test(raw) && /vous laisserez Votre serviteur/i.test(raw)) {
    return CANONICAL_TUTOIEMENT_OVERRIDES.nuncDimittis;
  }

  return raw
    .split('\n')
    .map((ln) => convertLine(ln))
    .join('\n');
}
