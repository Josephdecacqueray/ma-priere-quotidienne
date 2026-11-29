/* =========================================================
   TRÉSOR DES PRIÈRES CATHOLIQUES (AUTHENTIQUES & SOURCÉES)
   - 35 prières classiques de saints et de la Tradition romaine
   - 100 % vouvoiement strict · aucune formulation sentimentale
   - Classées par temps de la vie chrétienne, lisibles sur place
     ou ajoutables en un geste au carnet personnel
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

export const PRAYER_SECTIONS = [
  { id: 'all', label: 'Toutes' },
  { id: 'Matin', label: 'Matin' },
  { id: 'Avant la Messe', label: 'Avant la Messe' },
  { id: 'Après la Communion', label: 'Après la Communion' },
  { id: 'Confession', label: 'Confession' },
  { id: 'Sainte Vierge', label: 'Sainte Vierge' },
  { id: 'Saints & Vertus', label: 'Saints & Vertus' },
  { id: 'Soir & Complies', label: 'Soir & Complies' }
];

export const CLASSIC_PRAYERS = [
  /* ===================== 1. MATIN ===================== */
  {
    key: 'offrande-matin-tradition',
    title: 'Prière d’offrande du matin',
    section: 'Matin',
    folder: 'Matin',
    author: 'Tradition catholique',
    source: 'Catéchisme traditionnel & Recueil de prières usuelles',
    subtitle: 'Adoration, action de grâces et offrande de la journée',
    content: `Mon Dieu, je vous adore et je vous aime de tout mon cœur.
Je vous remercie de m’avoir créé, fait chrétien et conservé pendant cette nuit.

Je vous offre les actions de cette journée : faites qu’elles soient toutes selon votre sainte volonté, pour votre plus grande gloire.
Préservez-moi du péché et de tout mal.
Que votre grâce soit toujours avec moi et avec tous ceux qui me sont chers. Amen.`
  },
  {
    key: 'ignace-suscipe',
    title: 'Offrande totale (Suscipe)',
    section: 'Matin',
    folder: 'Matin',
    author: 'Saint Ignace de Loyola (1491–1556)',
    source: 'Exercices spirituels, Contemplation pour parvenir à l’amour, n° 234',
    subtitle: 'Remise de la liberté, de la mémoire et de la volonté à Dieu',
    content: `Prenez, Seigneur, et recevez toute ma liberté,
ma mémoire, mon intelligence et toute ma volonté,
tout ce que j’ai et tout ce que je possède.

C’est vous qui me l’avez donné : à vous, Seigneur, je le rends.
Tout est à vous ; disposez-en selon votre entière volonté.
Donnez-moi seulement votre amour et votre grâce : cela me suffit. Amen.`
  },
  {
    key: 'veni-creator',
    title: 'Veni Creator Spiritus',
    section: 'Matin',
    folder: 'Matin',
    author: 'Attribuée à Raban Maur (v. 780–856)',
    source: 'Bréviaire romain (1962), Hymne de Tierce à la Pentecôte',
    subtitle: 'Hymne solennelle à l’Esprit Saint Créateur',
    content: `# Invocation à l’Esprit Saint
Venez, Esprit Créateur, visitez l’âme de vos fidèles,
emplissez de la grâce d’en haut les cœurs que vous avez créés.

Vous qu’on nomme le Consolateur, don du Dieu Très-Haut,
source vive, feu, charité, onction spirituelle.

Vous êtes l’Esprit aux sept dons, le doigt de la main du Père,
la promesse solennelle du Père, qui enrichissez les lèvres de votre parole.

Allumez en nos sens votre lumière, répandez votre amour en nos cœurs,
affermissez de votre force éternelle la faiblesse de notre corps.

Repoussez l’ennemi au loin, donnez-nous sans retard la paix ;
afin que, sous votre conduite, nous évitions tout mal.

Faites-nous par vous connaître le Père, faites-nous connaître aussi le Fils,
et que nous croyions en tout temps en vous, l’Esprit de l’un et de l’autre.

Gloire soit à Dieu le Père, et au Fils ressuscité des morts,
ainsi qu’à l’Esprit Consolateur, dans les siècles des siècles. Amen.`
  },
  {
    key: 'ange-gardien',
    title: 'Prière à l’Ange gardien (Angele Dei)',
    section: 'Matin',
    folder: 'Matin',
    author: 'Tradition de l’Église',
    source: 'Attribuée à Réginald de Cantorbéry (XIIe s.) · Enchiridion Indulgentiarum',
    subtitle: 'Invocation de son ange tutélaire',
    content: `Ange de Dieu, qui êtes mon gardien,
puisque la bonté divine m’a confié à vous,
éclairez-moi, gardez-moi, conduisez-moi et gouvernez-moi aujourd’hui. Amen.`
  },
  {
    key: 'saint-thomas-etude',
    title: 'Prière avant l’étude',
    section: 'Matin',
    folder: 'Matin',
    author: 'Saint Thomas d’Aquin (1225–1274)',
    source: 'Piae Preces, Oratio ante studium',
    subtitle: 'Pour la rectitude de l’intelligence et du travail',
    content: `Créateur ineffable,
vous qui êtes la vraie source de la lumière et de la sagesse,
et le principe suprême de toutes choses,
daignez répandre un rayon de votre clarté
sur les ténèbres de mon intelligence,
en chassant la double obscurité dans laquelle je suis né :
le péché et l’ignorance.

Vous qui rendez éloquente la langue des petits enfants,
façonnez ma parole et versez sur mes lèvres
la grâce de votre bénédiction.

Donnez-moi la pénétration pour comprendre,
la mémoire pour retenir,
la méthode et la facilité pour apprendre,
la subtilité pour interpréter,
et une grâce abondante pour m’exprimer.

Dirigez le début de mon travail,
conduisez-en le progrès,
et couronnez-en l’achèvement,
vous qui êtes vrai Dieu et vrai homme,
et qui vivez et régnez dans les siècles des siècles. Amen.`
  },

  /* ===================== 2. AVANT LA MESSE ===================== */
  {
    key: 'thomas-avant-messe',
    title: 'Prière de saint Thomas d’Aquin avant la Messe',
    section: 'Avant la Messe',
    folder: 'Messe',
    author: 'Saint Thomas d’Aquin (1225–1274)',
    source: 'Missale Romanum (1962), Praeparatio ad Missam',
    subtitle: 'Préparation classique à la sainte Messe et à la Communion',
    content: `Dieu éternel et tout-puissant, voici que je m’approche du sacrement de votre Fils unique, notre Seigneur Jésus-Christ.
Je m’en approche comme un malade vers le médecin de la vie, comme un impur vers la source de miséricorde, comme un aveugle vers la lumière de la clarté éternelle, comme un pauvre et un indigent vers le Seigneur du ciel et de la terre.

J’implore donc l’abondance de votre immense largesse, afin que vous daigniez guérir ma maladie, laver mes souillures, éclairer mon aveuglement, enrichir mon indigence et revêtir ma nudité ;
que je reçoive ainsi le Pain des anges, le Roi des rois et le Seigneur des seigneurs, avec un tel respect et une telle humilité, une telle contrition et une telle dévotion, une telle pureté et une telle foi, un tel propos et une telle intention, qu’il soit utile au salut de mon âme.

Donnez-moi, je vous en supplie, de ne pas recevoir seulement le sacrement du Corps et du Sang du Seigneur, mais encore la réalité et la vertu du sacrement.
Ô Dieu très doux, accordez-moi de recevoir si dignement le Corps de votre Fils unique, notre Seigneur Jésus-Christ, né de la Vierge Marie, que je mérite d’être incorporé à son Corps mystique et compté parmi ses membres.

Ô Père très aimant, faites que ce Fils bien-aimé que je me propose de recevoir maintenant sous le voile de cette vie, je mérite de le contempler enfin à visage découvert pendant l’éternité : lui qui, étant Dieu, vit et règne avec vous, en l’unité du Saint-Esprit, dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'ambroise-avant-messe',
    title: 'Prière de saint Ambroise avant la Messe',
    section: 'Avant la Messe',
    folder: 'Messe',
    author: 'Attribuée à saint Ambroise de Milan (IVe s.)',
    source: 'Missale Romanum (1962), Praeparatio ad Missam (Oraison du lundi)',
    subtitle: 'Humilité et crainte révérencielle devant l’autel',
    content: `Ô grand Prêtre et véritable Pontife, Jésus-Christ,
vous qui vous êtes offert à Dieu le Père comme une victime pure et sans tache sur l’autel de la Croix pour nous, misérables pécheurs,
et qui nous avez donné votre Chair à manger et votre Sang à boire :

Je vous en supplie par ce même Sang très précieux, prix de notre salut, et par cette ineffable charité dont vous avez daigné nous aimer, nous qui en sommes si indignes :
enseignez-moi, votre indigne serviteur, par votre Esprit Saint, à approcher d’un si grand mystère avec le respect et l’honneur, la dévotion et la crainte qu’il convient.

Faites que par votre grâce je croie et comprenne toujours, sente et tienne fermement, dise et médite de ce mystère ce qui vous est agréable et utile à mon âme.
Que votre Esprit bon entre dans mon cœur, y parle sans bruit de paroles et m’enseigne toute vérité ; car ces mystères sont profonds et couverts d’un voile sacré.

Par votre grande miséricorde, accordez-moi de m’unir à ce saint Sacrifice avec un cœur pur et un esprit libre. Par vous-même, Jésus-Christ notre Seigneur. Amen.`
  },
  {
    key: 'offrande-saint-sacrifice',
    title: 'Union au Saint Sacrifice de la Messe',
    section: 'Avant la Messe',
    folder: 'Messe',
    author: 'Tradition liturgique romaine',
    source: 'Missel des fidèles (Forme extraordinaire, préparation à l’autel)',
    subtitle: 'Les quatre fins du Sacrifice : adoration, action de grâces, expiation, impétration',
    content: `Père éternel, je m’unis à l’intention de Jésus-Christ, souverain Prêtre, et à celle de toute l’Église pour vous offrir ce Saint Sacrifice de la Messe :

Premièrement, pour rendre à votre souveraine Majesté l’hommage suprême d’adoration qui vous est dû ;
deuxièmement, pour vous rendre grâces de tous les bienfaits répandus sur le monde et sur moi-même ;
troisièmement, pour obtenir le pardon de mes péchés et satisfaire à votre justice pour les vivants et les défunts ;
quatrièmement, pour implorer de votre bonté les grâces nécessaires à l’Église, à mes proches et à ma sanctification.

Recevez, Seigneur, mon cœur en union avec le Sacrifice de votre Fils bien-aimé. Amen.`
  },

  /* ===================== 3. APRÈS LA COMMUNION ===================== */
  {
    key: 'thomas-apres-communion',
    title: 'Action de grâces de saint Thomas d’Aquin',
    section: 'Après la Communion',
    folder: 'Messe',
    author: 'Saint Thomas d’Aquin (1225–1274)',
    source: 'Missale Romanum (1962), Gratiarum actio post Missam',
    subtitle: 'Grande prière d’action de grâces après la sainte Communion',
    content: `Je vous rends grâces, Seigneur saint, Père tout-puissant, Dieu éternel, de ce que, sans aucun mérite de ma part, mais par la seule condescendance de votre miséricorde, vous avez daigné me rassasier, moi pécheur et votre indigne serviteur, du Corps précieux et du Sang de votre Fils, notre Seigneur Jésus-Christ.

Je vous prie que cette sainte Communion ne soit pas pour moi un sujet de condamnation, mais une intercession salutaire pour obtenir mon pardon.
Qu’elle soit pour moi l’armure de la foi et le bouclier de la bonne volonté.
Qu’elle me délivre de tous mes vices, qu’elle éteigne en moi la concupiscence et les passions, qu’elle augmente ma charité et ma patience, mon humilité, mon obéissance et toutes les vertus.

Qu’elle soit une ferme défense contre les embûches de tous mes ennemis, visibles et invisibles ; l’apaisement parfait de tous mes mouvements, tant charnels que spirituels ; une union indéfectible avec vous, le seul vrai Dieu ; et l’heureux achèvement de ma fin dernière.

Et je vous prie de daigner me conduire, moi pécheur, à ce festin ineffable où vous êtes pour vos saints, avec votre Fils et le Saint-Esprit, la vraie lumière, la pleine satiété, la joie éternelle, la félicité achevée et le bonheur parfait. Par le même Christ notre Seigneur. Amen.`
  },
  {
    key: 'anima-christi',
    title: 'Âme du Christ (Anima Christi)',
    section: 'Après la Communion',
    folder: 'Messe',
    author: 'Prière médiévale anonyme (XIVe s.)',
    source: 'Missale Romanum (1962) · Recommandée par saint Ignace de Loyola (Exercices spirituels)',
    subtitle: 'Invocation classique d’action de grâces après la Communion',
    content: `Âme du Christ, sanctifiez-moi.
Corps du Christ, sauvez-moi.
Sang du Christ, enivrez-moi.
Eau du côté du Christ, lavez-moi.
Passion du Christ, fortifiez-moi.

Ô bon Jésus, exaucez-moi.
Dans vos blessures, cachez-moi.
Ne permettez pas que je sois séparé de vous.
De l’ennemi défendez-moi.
À l’heure de ma mort, appelez-moi.

Ordonnez-moi de venir à vous,
pour qu’avec vos saints je vous loue
dans les siècles des siècles. Amen.`
  },
  {
    key: 'adoro-te-devote',
    title: 'Adoro te devote',
    section: 'Après la Communion',
    folder: 'Messe',
    author: 'Saint Thomas d’Aquin (1225–1274)',
    source: 'Rythmus S. Thomae ad Sacram Eucharistiam (v. 1264) · Missale Romanum (1962)',
    subtitle: 'Hymne eucharistique d’adoration',
    content: `Je vous adore avec dévotion, ô Divinité cachée,
qui sous ces apparences vous voilez vraiment :
à vous mon cœur tout entier se soumet,
car en vous contemplant il défaille tout entier.

La vue, le toucher, le goût en vous se trompent,
mais l’ouïe seule fonde une foi assurée ;
je crois tout ce qu’a dit le Fils de Dieu :
rien n’est plus vrai que cette parole de la Vérité.

Sur la Croix la seule Divinité demeurait cachée,
mais ici l’Humanité même se dérobe encore ;
cependant, croyant et confessant l’une et l’autre,
je demande ce que demanda le larron pénitent.

Je ne vois pas vos plaies comme Thomas les vit,
et pourtant je vous confesse pour mon Dieu :
faites que je croie en vous toujours davantage,
que j’espère en vous et que je vous aime.

Ô mémorial de la mort du Seigneur,
Pain vivant qui donnez la vie à l’homme,
accordez à mon âme de vivre de vous
et de goûter toujours votre douceur.

Seigneur Jésus, pieux Pélican,
purifiez-moi, impur, dans votre Sang,
dont une seule goutte peut sauver
le monde entier de tout péché.

Jésus, que je vois maintenant sous un voile,
je vous en prie, qu’arrive ce dont j’ai tant soif :
qu’en contemplant votre visage dévoilé,
je sois bienheureux dans la vision de votre gloire. Amen.`
  },
  {
    key: 'en-ego-crucifix',
    title: 'Prière devant Jésus crucifié (En ego)',
    section: 'Après la Communion',
    folder: 'Messe',
    author: 'Tradition romaine (XVIe s.)',
    source: 'Missale Romanum (1962), Gratiarum actio post Missam',
    subtitle: 'Contemplation des cinq plaies après la sainte Communion',
    content: `Me voici, ô bon et très doux Jésus, prosterné à genoux en votre présence ;
je vous prie et je vous conjure, avec toute la ferveur de mon âme,
d’imprimer dans mon cœur de vifs sentiments de foi, d’espérance et de charité,
un vrai repentir de mes péchés et une ferme volonté de m’en corriger.

Je considère avec une grande affection et une grande douleur d’âme vos cinq plaies,
et je les contemple en esprit, ayant devant les yeux ce que le prophète David disait déjà de vous, ô bon Jésus :
« Ils ont percé mes mains et mes pieds, ils ont compté tous mes os. » Amen.`
  },
  {
    key: 'bonaventure-transfige',
    title: 'Prière de saint Bonaventure (Transfige)',
    section: 'Après la Communion',
    folder: 'Messe',
    author: 'Saint Bonaventure (1221–1274)',
    source: 'Missale Romanum (1962), Gratiarum actio post Missam',
    subtitle: 'Désir de la charité et de la persévérance finale',
    content: `Transpercez, très doux Seigneur Jésus, les profondeurs de mon âme du trait très doux et très salutaire de votre amour,
de cette charité véritable, sereine et toute apostolique,
afin que mon âme languisse et se fonde toujours du seul amour et du seul désir de vous ;
qu’elle soupire après vous, qu’elle défaille pour vos parvis, qu’elle désire être délivrée et être avec vous.

Accordez que mon âme ait faim de vous, Pain des anges, nourriture des âmes saintes, notre Pain quotidien et supersubstantiel, qui renfermez toute douceur et toute suavité.
Que mon cœur ait toujours faim de vous et se nourrisse de vous, vous que les anges désirent contempler ;
que vous soyez toujours mon espérance, toute ma confiance, ma richesse, ma joie, mon repos, ma paix, ma lumière, ma sagesse et mon partage dans la terre des vivants. Amen.`
  },

  /* ===================== 4. CONFESSION ===================== */
  {
    key: 'acte-contrition',
    title: 'Acte de contrition',
    section: 'Confession',
    folder: 'Soir',
    author: 'Catéchisme traditionnel de l’Église',
    source: 'Catéchisme de saint Pie X & Rituel romain de la Pénitence',
    subtitle: 'Douleur des péchés et ferme propos avant la confession ou le soir',
    content: `Mon Dieu, j’ai un très grand regret de vous avoir offensé,
parce que vous êtes infiniment bon, infiniment aimable,
et que le péché vous déplaît.
Je prends la ferme résolution,
avec le secours de votre sainte grâce,
de ne plus vous offenser et de faire pénitence. Amen.`
  },
  {
    key: 'liguori-avant-confession',
    title: 'Prière avant la confession',
    section: 'Confession',
    folder: 'Messe',
    author: 'Saint Alphonse-Marie de Liguori (1696–1787)',
    source: 'Œuvres ascétiques, Préparation au sacrement de Pénitence',
    subtitle: 'Lumière pour l’examen de conscience et contrition sincère',
    content: `Ô Dieu de miséricorde, qui ne voulez pas la mort du pécheur mais sa conversion et sa vie,
éclairez mon esprit par la lumière de votre Esprit Saint,
afin que je connaisse distinctement tous les péchés que j’ai commis contre votre divine Majesté.

Donnez-moi la grâce d’en concevoir une douleur véritable et surnaturelle,
de les accuser au prêtre votre ministre avec sincérité, humilité et sans rien dissimuler,
et de former un ferme propos de ne plus jamais retomber dans vos disgrâces.

Très Sainte Vierge Marie, refuge des pécheurs, obtenez-moi la grâce d’une bonne confession. Amen.`
  },
  {
    key: 'psaume-50-miserere',
    title: 'Miserere (Psaume 50)',
    section: 'Confession',
    folder: 'Psaumes',
    author: 'Roi David — Écriture Sainte',
    source: 'Psaume 50 (Vulgate), vv. 3–14 · Tradition pénitentielle romaine',
    subtitle: 'Grand psaume de pénitence et de purification du cœur',
    content: `Ayez pitié de moi, ô Dieu, selon votre grande miséricorde ;
et selon la multitude de vos compassions, effacez mon iniquité.

Lavez-moi de plus en plus de mon iniquité, et purifiez-moi de mon péché.
Car je reconnais mon iniquité, et mon péché est sans cesse devant moi.

Contre vous seul j’ai péché, et j’ai fait le mal devant vos yeux ;
afin que vous soyez reconnu juste dans vos paroles, et vainqueur quand on vous juge.

Détournez votre face de mes péchés, et effacez toutes mes iniquités.
Créez en moi un cœur pur, ô Dieu, et renouvelez dans mon sein un esprit droit.

Ne me rejetez pas loin de votre face, et ne retirez pas de moi votre Esprit Saint.
Rendez-moi la joie de votre salut, et affermissez-moi par un esprit généreux.

Seigneur, vous ouvrirez mes lèvres, et ma bouche annoncera votre louange. Amen.`
  },
  {
    key: 'apres-confession-tradition',
    title: 'Action de grâces après la confession',
    section: 'Confession',
    folder: 'Messe',
    author: 'Tradition catholique',
    source: 'Paroissien romain (Forme extraordinaire), Prières après la Pénitence',
    subtitle: 'Gratitude pour l’absolution et vigilance spirituelle',
    content: `Ô Dieu infiniment miséricordieux, je vous rends grâces de tout mon cœur pour le pardon que vous venez de m’accorder par le ministère de votre Église.
Bénissez et confirmez dans le ciel l’absolution que votre prêtre a prononcée sur moi sur la terre.

Suppléez, par les mérites infinis de Jésus-Christ votre Fils, à ce qui a pu manquer à la perfection de ma contrition et de ma confession.
Affermissez ma volonté dans le bien, préservez-moi des occasions de chute, et accordez-moi la persévérance dans votre grâce jusqu’à la mort. Amen.`
  },

  /* ===================== 5. SAINTE VIERGE ===================== */
  {
    key: 'angelus',
    title: 'L’Angélus',
    section: 'Sainte Vierge',
    folder: 'Matin',
    author: 'Tradition de l’Église romaine',
    source: 'Forme définitive approuvée par saint Pie V (1571) · Enchiridion Indulgentiarum',
    subtitle: 'Méditation de l’Incarnation (matin, midi et soir)',
    content: `# Annonce de l’Ange
℣. L’Ange du Seigneur porta l’annonce à Marie,
℟. Et elle conçut du Saint-Esprit.
Je vous salue Marie…

℣. Voici la servante du Seigneur,
℟. Qu’il me soit fait selon votre parole.
Je vous salue Marie…

℣. Et le Verbe s’est fait chair,
℟. Et il a habité parmi nous.
Je vous salue Marie…

℣. Priez pour nous, sainte Mère de Dieu,
℟. Afin que nous devenions dignes des promesses du Christ.

# Oraison
Répandez, Seigneur, votre grâce dans nos âmes, afin qu’ayant connu par la voix de l’Ange l’Incarnation de Jésus-Christ votre Fils, nous arrivions par sa Passion et par sa Croix à la gloire de sa Résurrection. Par le même Jésus-Christ notre Seigneur. Amen.`
  },
  {
    key: 'regina-caeli',
    title: 'Regina Caeli (Temps pascal)',
    section: 'Sainte Vierge',
    folder: 'Matin',
    author: 'Tradition de l’Église (XIIe s.)',
    source: 'Breviarium Romanum (1962), Antienne mariale du Temps pascal',
    subtitle: 'Remplace l’Angélus de Pâques à la Pentecôte',
    content: `Reine du ciel, réjouissez-vous, alléluia,
car Celui que vous avez mérité de porter, alléluia,
est ressuscité comme il l’a dit, alléluia.
Priez Dieu pour nous, alléluia.

℣. Soyez dans la joie et l’allégresse, Vierge Marie, alléluia.
℟. Parce que le Seigneur est vraiment ressuscité, alléluia.

# Oraison
Ô Dieu, qui par la Résurrection de votre Fils, notre Seigneur Jésus-Christ, avez bien voulu réjouir le monde, faites, nous vous en supplions, que par la Vierge Marie, sa Mère, nous parvenions aux joies de la vie éternelle. Par le même Christ notre Seigneur. Amen.`
  },
  {
    key: 'sub-tuum',
    title: 'Sous l’abri de votre miséricorde (Sub tuum)',
    section: 'Sainte Vierge',
    folder: 'Soir',
    author: 'Église ancienne d’Alexandrie (IIIe s.)',
    source: 'Papyrus Rylands 470 (v. 250) · Plus ancienne prière mariale conservée',
    subtitle: 'Recours à la Mère de Dieu dans l’épreuve',
    content: `Sous l’abri de votre miséricorde,
nous nous réfugions, sainte Mère de Dieu.
Ne méprisez pas nos prières
quand nous sommes dans l’épreuve,
mais de tous les dangers
délivrez-nous toujours,
Vierge glorieuse et bénie. Amen.`
  },
  {
    key: 'salve-regina',
    title: 'Salve Regina',
    section: 'Sainte Vierge',
    folder: 'Soir',
    author: 'Attribuée à Hermann Contract (1013–1054)',
    source: 'Breviarium Romanum (1962), Antienne mariale après Complies',
    subtitle: 'Antienne solennelle à la Reine de miséricorde',
    content: `Salut, ô Reine, Mère de miséricorde,
notre vie, notre douceur et notre espérance, salut !
Enfants d’Ève, malheureux exilés,
nous élevons nos cris vers vous ;
nous soupirons vers vous, gémissant et pleurant
dans cette vallée de larmes.

Ô notre Avocate, tournez donc vers nous
vos regards miséricordieux ;
et après cet exil, montrez-nous Jésus,
le fruit béni de vos entrailles.
Ô clémente, ô miséricordieuse, ô douce Vierge Marie !

℣. Priez pour nous, sainte Mère de Dieu,
℟. Afin que nous devenions dignes des promesses du Christ.`
  },
  {
    key: 'memorare',
    title: 'Souvenez-vous (Memorare)',
    section: 'Sainte Vierge',
    folder: 'Saints',
    author: 'Tradition médiévale (popularisée par le P. Claude Bernard, XVIIe s.)',
    source: 'Traditionnellement attribuée à saint Bernard · Enchiridion Indulgentiarum',
    subtitle: 'Confiance filiale en l’intercession de la Vierge Marie',
    content: `Souvenez-vous, ô très miséricordieuse Vierge Marie,
qu’on n’a jamais entendu dire
qu’aucun de ceux qui ont eu recours à votre protection,
imploré votre assistance ou réclamé vos suffrages,
ait été abandonné.

Animé d’une pareille confiance,
ô Vierge des vierges, ô ma Mère,
je viens à vous, et gémissant sous le poids de mes péchés,
je me prosterne à vos pieds.

Ô Mère du Verbe incarné,
ne méprisez pas mes prières,
mais écoutez-les favorablement et daignez les exaucer. Amen.`
  },
  {
    key: 'montfort-consecration',
    title: 'Consécration à Jésus par Marie',
    section: 'Sainte Vierge',
    folder: 'Saints',
    author: 'Saint Louis-Marie Grignion de Montfort (1673–1716)',
    source: 'Traité de la vraie dévotion à la Sainte Vierge, n° 225 (forme courte fidèle)',
    subtitle: 'Renouvellement des promesses du baptême entre les mains de Marie',
    content: `Je vous choisis aujourd’hui, ô Marie, en présence de toute la cour céleste, pour ma Mère et ma Reine.
Je vous livre et consacre, en toute soumission et amour, mon corps et mon âme, mes biens intérieurs et extérieurs, et la valeur même de mes bonnes actions passées, présentes et futures,
vous laissant un entier et plein droit de disposer de moi et de tout ce qui m’appartient, sans exception, selon votre bon plaisir, à la plus grande gloire de Dieu, dans le temps et l’éternité. Amen.`
  },
  {
    key: 'liguori-souveraine',
    title: 'Ô ma Souveraine, ô ma Mère',
    section: 'Sainte Vierge',
    folder: 'Matin',
    author: 'Saint Alphonse-Marie de Liguori (1696–1787)',
    source: 'Les Gloires de Marie · Enchiridion Indulgentiarum',
    subtitle: 'Consécration brève de soi-même à la Sainte Vierge',
    content: `Ô ma Souveraine, ô ma Mère, je m’offre tout à vous ;
et, pour vous prouver mon dévouement, je vous consacre aujourd’hui mes yeux, mes oreilles, ma bouche, mon cœur et tout moi-même.
Puisque je vous appartiens, ô bonne Mère, gardez-moi et défendez-moi comme votre bien et votre propriété. Amen.`
  },

  /* ===================== 6. SAINTS & VERTUS ===================== */
  {
    key: 'saint-joseph',
    title: 'Prière à saint Joseph',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Tradition catholique',
    source: 'Recueil classique de prières à saint Joseph (XIXe s.)',
    subtitle: 'Protection paternelle dans les nécessités graves',
    content: `Glorieux saint Joseph,
époux de Marie,
accordez-nous votre protection paternelle,
nous vous en supplions par le Cœur de Jésus-Christ.

Ô vous dont la puissance infinie
s’étend à toutes nos nécessités
et sait nous rendre possibles
les choses les plus impossibles,
ouvrez vos yeux de père
sur les intérêts de vos enfants.

Dans l’embarras et la peine
qui nous pressent,
nous recourons à vous avec confiance ;
daignez nous prendre sous votre charitable conduite
et réglez pour nous
cette affaire si importante et si difficile, (l’exprimer)
cause de toutes nos inquiétudes.

Faites que son heureuse issue
tourne à la gloire de Dieu
et au bien de ses dévoués serviteurs. Amen.`
  },
  {
    key: 'saint-michel',
    title: 'Prière à saint Michel Archange',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Pape Léon XIII (1810–1903)',
    source: 'Prescrite après la Messe basse (1886) · Raccolta',
    subtitle: 'Défense de l’Église et des âmes dans le combat spirituel',
    content: `Saint Michel Archange,
défendez-nous dans le combat ;
soyez notre secours contre la malice et les embûches du démon.
Que Dieu exerce sur lui son empire, nous vous le demandons en suppliant.
Et vous, Prince de la milice céleste,
par la vertu divine, refoulez en enfer Satan et les autres esprits mauvais
qui rôdent dans le monde pour la perte des âmes. Amen.`
  },
  {
    key: 'actes-theologaux',
    title: 'Actes de Foi, d’Espérance et de Charité',
    section: 'Saints & Vertus',
    folder: 'Matin',
    author: 'Catéchisme traditionnel de l’Église',
    source: 'Catéchisme de saint Pie X & Raccolta (Clément XIV, 1756)',
    subtitle: 'Les trois vertus théologales en formules classiques',
    content: `# Acte de Foi
Mon Dieu, je crois fermement toutes les vérités que vous avez révélées et que vous nous enseignez par votre Église, parce que vous ne pouvez ni vous tromper ni nous tromper.

# Acte d’Espérance
Mon Dieu, j’espère avec une ferme confiance que vous me donnerez, par les mérites de Jésus-Christ, votre grâce en ce monde et, si j’observe vos commandements, le bonheur éternel dans l’autre, parce que vous l’avez promis et que vous êtes fidèle dans vos promesses.

# Acte de Charité
Mon Dieu, je vous aime de tout mon cœur et par-dessus toutes choses, parce que vous êtes infiniment bon et infiniment aimable ; et j’aime mon prochain comme moi-même pour l’amour de vous. Amen.`
  },
  {
    key: 'cure-ars-amour',
    title: 'Acte d’amour du saint Curé d’Ars',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Saint Jean-Marie Vianney (1786–1859)',
    source: 'Prières du saint Curé d’Ars (Archives d’Ars)',
    subtitle: 'Amour pur de Dieu et désir du salut éternel',
    content: `Je vous aime, ô mon Dieu, et mon seul désir est de vous aimer jusqu’au dernier soupir de ma vie.
Je vous aime, ô Dieu infiniment aimable, et j’aime mieux mourir en vous aimant que de vivre un seul instant sans vous aimer.

Je vous aime, Seigneur, et l’unique grâce que je vous demande, c’est de vous aimer éternellement.
Mon Dieu, si ma langue ne peut dire à tous moments que je vous aime, du moins je veux que mon cœur vous le répète autant de fois que je respire.

Ah ! faites-moi la grâce de souffrir en vous aimant, de vous aimer en souffrant, et d’expirer un jour en vous aimant et en sentant que je vous aime.
Et plus j’approche de ma fin, plus je vous conjure d’accroître mon amour et de le perfectionner. Amen.`
  },
  {
    key: 'francois-xavier-amour',
    title: 'Prière de saint François Xavier',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Attribuée à saint François Xavier (1506–1552)',
    source: 'O Deus, ego amo te (XVIe–XVIIe s.) · Tradition jésuite',
    subtitle: 'Aimer Dieu pour Lui-même et pour sa Passion',
    content: `Je vous aime, ô mon Dieu,
non pour obtenir la récompense du ciel,
ni par la seule crainte des peines éternelles réservées à ceux qui ne vous aiment point.

Mais vous, mon Jésus, sur la Croix vous m’avez tout entier embrassé :
vous avez souffert les clous, la lance, tant d’opprobres,
d’innombrables douleurs, des sueurs, des angoisses et la mort même,
et tout cela pour moi, misérable pécheur.

Comment donc ne vous aimerais-je pas, ô très aimable Jésus ?
Non dans l’espoir d’une récompense, ni par crainte du châtiment,
mais comme vous m’avez aimé, ainsi je vous aime et je vous aimerai,
uniquement parce que vous êtes mon Roi, uniquement parce que vous êtes mon Dieu. Amen.`
  },
  {
    key: 'augustin-esprit-saint',
    title: 'Prière au Saint-Esprit de saint Augustin',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Saint Augustin d’Hippone (354–430)',
    source: 'Tradition augustinienne (Respira in me, Sancte Spiritus)',
    subtitle: 'Demande de rectitude des pensées, des actes et des affections',
    content: `Respirez en moi, Saint-Esprit, afin que je pense ce qui est saint.
Agissez en moi, Saint-Esprit, afin que je fasse ce qui est saint.
Attirez-moi, Saint-Esprit, afin que j’aime ce qui est saint.
Fortifiez-moi, Saint-Esprit, afin que je garde ce qui est saint.
Gardez-moi, Saint-Esprit, afin que jamais je ne perde ce qui est saint. Amen.`
  },
  {
    key: 'de-profundis-defunts',
    title: 'De profundis (Pour les fidèles défunts)',
    section: 'Saints & Vertus',
    folder: 'Psaumes',
    author: 'Écriture Sainte & Liturgie romaine',
    source: 'Psaume 129 (Vulgate) · Missale Romanum (1962), Messes des défunts',
    subtitle: 'Intercession pour les âmes du Purgatoire',
    content: `Des profondeurs de l’abîme j’ai crié vers vous, Seigneur ; Seigneur, écoutez ma voix.
Que vos oreilles soient attentives à la voix de ma supplication.

Si vous tenez compte des iniquités, Seigneur, Seigneur, qui pourra subsister ?
Mais auprès de vous se trouve la miséricorde ; et à cause de votre loi, j’ai espéré en vous, Seigneur.

Mon âme s’est appuyée sur sa parole ; mon âme a espéré dans le Seigneur.
Depuis la veille du matin jusqu’à la nuit, qu’Israël espère dans le Seigneur.
Car auprès du Seigneur est la miséricorde, et auprès de lui une abondante rédemption.
Et c’est lui qui rachètera Israël de toutes ses iniquités.

℣. Donnez-leur, Seigneur, le repos éternel.
℟. Et que la lumière perpétuelle luise sur eux.
℣. Qu’ils reposent en paix.
℟. Ainsi soit-il.`
  },

  /* ===================== 7. SOIR & COMPLIES ===================== */
  {
    key: 'te-lucis-complies',
    title: 'Te lucis ante terminum (Hymne des Complies)',
    section: 'Soir & Complies',
    folder: 'Soir',
    author: 'Liturgie romaine antique (Ve–VIe s.)',
    source: 'Breviarium Romanum (1962), Office de Complies',
    subtitle: 'Protection divine avant le repos de la nuit',
    content: `Avant la fin du jour,
nous vous en supplions, Créateur de toutes choses,
selon votre clémence,
soyez notre gardien et notre défenseur.

Que s’éloignent les songes
et les fantômes de la nuit ;
réprimez notre ennemi,
afin que nos corps ne soient point souillés.

Accordez-nous cette grâce, Père très miséricordieux,
et vous, Fils unique égal au Père,
qui régnez avec l’Esprit Consolateur
dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'nunc-dimittis',
    title: 'Cantique de Syméon (Nunc dimittis)',
    section: 'Soir & Complies',
    folder: 'Soir',
    author: 'Évangile selon saint Luc',
    source: 'Luc 2, 29–32 · Breviarium Romanum (1962), Office de Complies',
    subtitle: 'Remise paisible de la journée entre les mains de Dieu',
    content: `Maintenant, Seigneur, vous laissez aller votre serviteur en paix, selon votre parole :
car mes yeux ont vu votre salut,
que vous avez préparé à la face de tous les peuples :
lumière pour éclairer les nations, et gloire de votre peuple Israël.

Gloire au Père, et au Fils, et au Saint-Esprit,
comme il était au commencement, maintenant et toujours,
et dans les siècles des siècles. Amen.`
  },
  {
    key: 'visita-quaesumus',
    title: 'Oraison des Complies (Visita, quaesumus)',
    section: 'Soir & Complies',
    folder: 'Soir',
    author: 'Liturgie romaine antique',
    source: 'Breviarium Romanum (1962), Oraison de Complies',
    subtitle: 'Bénédiction de la demeure et présence des saints anges',
    content: `Visitez, nous vous en supplions, Seigneur, cette demeure,
et éloignez-en toutes les embûches de l’ennemi ;
que vos saints anges y habitent pour nous garder dans la paix,
et que votre bénédiction demeure toujours sur nous.
Par notre Seigneur Jésus-Christ votre Fils, qui, étant Dieu, vit et règne avec vous, en l’unité du Saint-Esprit, dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'augustin-soir',
    title: 'Prière du soir (Veillez, Seigneur)',
    section: 'Soir & Complies',
    folder: 'Soir',
    author: 'Tradition augustinienne',
    source: 'Prières classiques du soir attribuées à saint Augustin',
    subtitle: 'Confier les malades, les affligés et la nuit à la Providence',
    content: `Veillez, cher Seigneur, avec ceux qui veillent, qui travaillent ou qui pleurent cette nuit,
et donnez à vos anges la garde de ceux qui dorment.

Prenez soin des malades, Seigneur Christ ;
accordez le repos aux âmes fatiguées, bénissez les mourants, consolez les affligés,
prenez en pitié ceux qui souffrent, protégez ceux qui sont dans la joie :
nous vous en supplions pour l’amour de votre saint Nom. Amen.`
  }
];

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function normalizeQuery(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function openClassicPrayersLibrary({ existingTitles = new Set(), onAddPrayer, initialSection = 'all' } = {}) {
  const prev = document.getElementById('classic-prayers-overlay');
  if (prev) prev.remove();

  let activeSection = initialSection || 'all';
  let searchTerm = '';
  let previewItem = null;
  const addedSet = new Set(existingTitles);

  const overlay = el('div', 'tour-overlay');
  overlay.id = 'classic-prayers-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Trésor des prières catholiques');

  const card = el('div', 'tour-card classic-library-card');

  const renderModal = () => {
    card.replaceChildren();

    const head = el('div', 'tour-top-bar');
    if (previewItem) {
      const backBtn = el('button', 'tour-skip-btn', '← Toutes les prières');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => {
        previewItem = null;
        renderModal();
      });
      head.appendChild(backBtn);
    } else {
      head.appendChild(el('span', 'tour-kicker', `${CLASSIC_PRAYERS.length} prières sourcées · Tradition catholique`));
    }
    const closeBtn = el('button', 'tour-skip-btn', 'Fermer');
    closeBtn.id = 'btn-classics-close';
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => overlay.remove());
    head.appendChild(closeBtn);
    card.appendChild(head);

    if (previewItem) {
      const item = previewItem;
      const metaRow = el('div', 'classic-preview-meta');
      metaRow.appendChild(el('span', 'folder-tag', item.section));
      card.appendChild(metaRow);

      card.appendChild(el('h2', 'tour-title classic-preview-title', item.title));
      card.appendChild(el('p', 'classic-source-line', `${item.author} — ${item.source}`));

      const bodyWrap = el('div', 'classic-preview-body');
      const blocks = String(item.content || '').split('\n\n');
      for (const blk of blocks) {
        const trimmed = blk.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('# ')) {
          const lines = trimmed.split('\n');
          bodyWrap.appendChild(el('h3', 'classic-preview-subhead', lines[0].slice(2).trim()));
          if (lines.length > 1) {
            const p = el('p', 'classic-preview-para');
            lines.slice(1).forEach((ln, idx) => {
              if (idx > 0) p.appendChild(document.createElement('br'));
              p.appendChild(document.createTextNode(ln));
            });
            bodyWrap.appendChild(p);
          }
        } else {
          const p = el('p', 'classic-preview-para');
          trimmed.split('\n').forEach((ln, idx) => {
            if (idx > 0) p.appendChild(document.createElement('br'));
            p.appendChild(document.createTextNode(ln));
          });
          bodyWrap.appendChild(p);
        }
      }
      card.appendChild(bodyWrap);

      const already = addedSet.has(item.title.toLowerCase());
      const addBtn = el(
        'button',
        already ? 'btn-outline-ios' : 'btn-primary-ios',
        already ? 'Déjà ajoutée dans votre carnet ✓' : '+ Ajouter à mon carnet'
      );
      addBtn.type = 'button';
      addBtn.disabled = already;
      addBtn.addEventListener('click', async () => {
        addBtn.disabled = true;
        const enriched = {
          ...item,
          content: `${item.content}\n\n— ${item.author} (${item.source})`
        };
        await onAddPrayer?.(enriched);
        addedSet.add(item.title.toLowerCase());
        addBtn.className = 'btn-outline-ios';
        addBtn.textContent = 'Ajoutée dans votre carnet ✓';
      });
      card.appendChild(addBtn);
      return;
    }

    card.appendChild(el('h2', 'tour-title', 'Trésor des prières'));
    card.appendChild(
      el(
        'p',
        'field-help classic-library-intro',
        'Prières authentiques des saints et de la liturgie romaine, classées selon les temps de la vie chrétienne. Consultez-les sur place ou ajoutez-les librement à votre carnet.'
      )
    );

    // Recherche rapide dans la bibliothèque
    const searchInput = el('input', 'ios-input classic-search-input');
    searchInput.type = 'search';
    searchInput.id = 'classic-library-search';
    searchInput.placeholder = 'Rechercher un saint, un titre, un moment…';
    searchInput.value = searchTerm;
    searchInput.addEventListener('input', (e) => {
      searchTerm = e.currentTarget.value;
      renderRows();
    });
    card.appendChild(searchInput);

    // Onglets par moment de la vie chrétienne
    const tabsWrap = el('div', 'classic-sections-scroll');
    tabsWrap.setAttribute('role', 'tablist');
    for (const sec of PRAYER_SECTIONS) {
      const count = sec.id === 'all'
        ? CLASSIC_PRAYERS.length
        : CLASSIC_PRAYERS.filter((p) => p.section === sec.id).length;
      const pill = el(
        'button',
        `pill-btn classic-sec-pill${activeSection === sec.id ? ' active' : ''}`,
        `${sec.label} (${count})`
      );
      pill.type = 'button';
      pill.setAttribute('role', 'tab');
      pill.setAttribute('aria-selected', String(activeSection === sec.id));
      pill.dataset.classicSection = sec.id;
      pill.addEventListener('click', () => {
        activeSection = sec.id;
        tabsWrap.querySelectorAll('.classic-sec-pill').forEach((b) => {
          const isAct = b.dataset.classicSection === activeSection;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-selected', String(isAct));
        });
        renderRows();
      });
      tabsWrap.appendChild(pill);
    }
    card.appendChild(tabsWrap);

    const list = el('div', 'classic-library-list');
    card.appendChild(list);

    const renderRows = () => {
      list.replaceChildren();
      const q = normalizeQuery(searchTerm.trim());
      const items = CLASSIC_PRAYERS.filter((item) => {
        if (activeSection !== 'all' && item.section !== activeSection) return false;
        if (!q) return true;
        const hay = normalizeQuery(`${item.title} ${item.author} ${item.source} ${item.section} ${item.subtitle}`);
        return hay.includes(q);
      });

      if (items.length === 0) {
        list.appendChild(el('p', 'field-help', 'Aucune prière ne correspond à cette recherche.'));
        return;
      }

      for (const item of items) {
        const row = el('div', 'classic-prayer-row');
        const info = el('button', 'classic-prayer-info-btn');
        info.type = 'button';
        info.addEventListener('click', () => {
          previewItem = item;
          renderModal();
        });

        const titleLine = el('div', 'classic-prayer-title-line');
        titleLine.appendChild(el('strong', '', item.title));
        titleLine.appendChild(el('span', 'folder-tag', item.section));
        info.appendChild(titleLine);
        info.appendChild(el('span', 'classic-prayer-author', `${item.author} · ${item.source}`));

        const already = addedSet.has(item.title.toLowerCase());
        const addBtn = el(
          'button',
          already ? 'btn-outline-ios classic-add-btn' : 'btn-primary-ios classic-add-btn',
          already ? 'Ajoutée ✓' : '+ Ajouter'
        );
        addBtn.type = 'button';
        addBtn.dataset.classicKey = item.key;
        if (already) addBtn.disabled = true;
        addBtn.addEventListener('click', async () => {
          addBtn.disabled = true;
          const enriched = {
            ...item,
            content: `${item.content}\n\n— ${item.author} (${item.source})`
          };
          await onAddPrayer?.(enriched);
          addedSet.add(item.title.toLowerCase());
          addBtn.className = 'btn-outline-ios classic-add-btn';
          addBtn.textContent = 'Ajoutée ✓';
        });

        row.append(info, addBtn);
        list.appendChild(row);
      }
    };

    renderRows();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  renderModal();
  overlay.appendChild(card);
  document.body.appendChild(overlay);
}
