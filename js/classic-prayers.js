/* =========================================================
   RECUEIL DE PRIÈRES CATHOLIQUES (AUTHENTIQUES & SOURCÉES)
   - 35 prières classiques de saints et de la Tradition romaine
   - 100 % vouvoiement strict · aucune formulation sentimentale
   - Classées par temps de la vie chrétienne, lisibles sur place
     ou ajoutables en un geste au carnet personnel
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { createCollapsibleFilterBar } from './collapsible-ui.js';
import { t, L, getLanguage } from './i18n.js';

const SECTION_LABELS_FALLBACK = {
  en: {
    all: 'All',
    Matin: 'Morning',
    'Avant la Messe': 'Before Mass',
    'Après la Communion': 'After Communion',
    Confession: 'Confession',
    'Jésus-Christ & Passion': 'Jesus Christ & Passion',
    'Esprit Saint & Trinité': 'Holy Spirit & Trinity',
    'Sainte Vierge': 'Blessed Virgin Mary',
    'Confiance & Épreuve': 'Trust & Trial',
    'Saints & Vertus': 'Saints & Virtues',
    'Soir & Complies': 'Evening & Compline'
  },
  es: {
    all: 'Todas',
    Matin: 'Mañana',
    'Avant la Messe': 'Antes de la Misa',
    'Après la Communion': 'Después de la Comunión',
    Confession: 'Confesión',
    'Jésus-Christ & Passion': 'Jesucristo y Pasión',
    'Esprit Saint & Trinité': 'Espíritu Santo y Trinidad',
    'Sainte Vierge': 'Santísima Virgen',
    'Confiance & Épreuve': 'Confianza y Prueba',
    'Saints & Vertus': 'Santos y Virtudes',
    'Soir & Complies': 'Noche y Completas'
  }
};

export const PRAYER_SECTIONS = [
  { id: 'all', label: 'Toutes' },
  { id: 'Matin', label: 'Matin' },
  { id: 'Avant la Messe', label: 'Avant la Messe' },
  { id: 'Après la Communion', label: 'Après la Communion' },
  { id: 'Confession', label: 'Confession' },
  { id: 'Jésus-Christ & Passion', label: 'Jésus-Christ & Passion' },
  { id: 'Esprit Saint & Trinité', label: 'Esprit Saint & Trinité' },
  { id: 'Sainte Vierge', label: 'Sainte Vierge' },
  { id: 'Confiance & Épreuve', label: 'Confiance & Épreuve' },
  { id: 'Saints & Vertus', label: 'Saints & Vertus' },
  { id: 'Soir & Complies', label: 'Soir & Complies' }
];

export const CLASSIC_PRAYERS = [
  /* ===================== 0. PRIÈRES FONDAMENTALES ===================== */
  {
    key: 'notre-pere',
    title: 'Notre Père (Pater Noster)',
    section: 'Matin',
    folder: 'Matin',
    author: 'Notre Seigneur Jésus-Christ — Évangile (Mt 6, 9–13)',
    source: 'Catéchisme de l’Église catholique (§§ 2759–2865) · Missale Romanum',
    subtitle: 'La Prière du Seigneur, en français et en latin',
    content: `# En français
Notre Père qui êtes aux cieux,
que votre nom soit sanctifié,
que votre règne arrive,
que votre volonté soit faite sur la terre comme au ciel.

Donnez-nous aujourd’hui notre pain de chaque jour ;
pardonnez-nous nos offenses,
comme nous pardonnons aussi à ceux qui nous ont offensés ;
et ne nous laissez pas succomber à la tentation,
mais délivrez-nous du mal. Amen.

# En latin (Pater Noster)
Pater noster, qui es in cælis,
sanctificétur nomen tuum.
Advéniat regnum tuum.
Fiat volúntas tua, sicut in cælo et in terra.
Panem nostrum quotidiánum da nobis hódie,
et dimítte nobis débita nostra,
sicut et nos dimíttimus debitóribus nostris.
Et ne nos indúcas in tentatiónem :
sed líbera nos a malo. Amen.`
  },
  {
    key: 'je-vous-salue-marie',
    title: 'Je vous salue, Marie (Ave Maria)',
    section: 'Sainte Vierge',
    folder: 'Saints',
    author: 'Écriture Sainte (Lc 1, 28.42) & Tradition de l’Église',
    source: 'Catéchisme du Concile de Trente · Bréviaire romain',
    subtitle: 'Salutation angélique, en français et en latin',
    content: `# En français
Je vous salue, Marie, pleine de grâce ;
le Seigneur est avec vous ;
vous êtes bénie entre toutes les femmes,
et Jésus, le fruit de vos entrailles, est béni.

Sainte Marie, Mère de Dieu,
priez pour nous, pauvres pécheurs,
maintenant et à l’heure de notre mort. Amen.

# En latin (Ave Maria)
Ave, María, grátia plena, Dóminus tecum.
Benedícta tu in muliéribus,
et benedíctus fructus ventris tui, Jesus.
Sancta María, Mater Dei,
ora pro nobis peccatóribus,
nunc et in hora mortis nostræ. Amen.`
  },
  {
    key: 'symbole-des-apotres',
    title: 'Symbole des Apôtres (Credo)',
    section: 'Matin',
    folder: 'Matin',
    author: 'Tradition apostolique de l’Église romaine',
    source: 'Catéchisme de l’Église catholique (§ 194) · Bréviaire romain',
    subtitle: 'Profession de foi baptismale, en français et en latin',
    content: `# En français
Je crois en Dieu, le Père tout-puissant, Créateur du ciel et de la terre,
et en Jésus-Christ, son Fils unique, notre Seigneur,
qui a été conçu du Saint-Esprit, est né de la Vierge Marie,
a souffert sous Ponce Pilate, a été crucifié, est mort et a été enseveli,
est descendu aux enfers, le troisième jour est ressuscité des morts,
est monté aux cieux, est assis à la droite de Dieu le Père tout-puissant,
d’où il viendra juger les vivants et les morts.

Je crois au Saint-Esprit, à la sainte Église catholique,
à la communion des saints, à la rémission des péchés,
à la résurrection de la chair, à la vie éternelle. Amen.

# En latin (Symbolum Apostolorum)
Credo in Deum, Patrem omnipoténtem, Creatórem cæli et terræ.
Et in Jesum Christum, Fílium ejus únicum, Dóminum nostrum,
qui concéptus est de Spíritu Sancto, natus ex María Vírgine,
passus sub Póntio Piláto, crucifixus, mórtuus, et sepúltus,
descéndit ad ínferos, tértia die resurréxit a mórtuis,
ascéndit ad cælos, sedet ad déxteram Dei Patris omnipoténtis,
inde ventúrus est judicáre vivos et mórtuos.
Credo in Spíritum Sanctum, sanctam Ecclésiam cathólicam,
sanctórum communiónem, remissiónem peccatórum,
carnis resurrectiónem, vitam ætérnam. Amen.`
  },
  {
    key: 'gloire-au-pere',
    title: 'Gloire au Père (Gloria Patri)',
    section: 'Esprit Saint & Trinité',
    folder: 'Matin',
    author: 'Tradition liturgique de l’Église (IVe s.)',
    source: 'Doxologie mineure · Bréviaire et Missel romains',
    subtitle: 'Louange à la Très Sainte Trinité, en français et en latin',
    content: `# En français
Gloire au Père, et au Fils, et au Saint-Esprit,
comme il était au commencement, maintenant et toujours,
et dans tous les siècles des siècles. Amen.

# En latin (Gloria Patri)
Glória Patri, et Fílio, et Spirítui Sancto.
Sicut erat in princípio, et nunc, et semper,
et in sǽcula sæculórum. Amen.`
  },

  /* ===================== 1. MATIN ===================== */
  {
    key: 'offrande-matin-tradition',
    title: 'Prière d’offrande du matin',
    section: 'Matin',
    folder: 'Matin',
    author: 'Tradition catholique',
    source: 'Catéchisme traditionnel & Paroissien romain',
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

C’est vous qui me l’avez donné : à vous, Seigneur, je le rends tout entier,
et je le remets absolument à votre volonté pour qu’elle le gouverne.
Donnez-moi seulement votre amour avec votre grâce, et je suis assez riche ; je ne demande rien de plus. Amen.`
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

Vous êtes l’Esprit aux sept dons, le doigt de la droite paternelle,
la promesse solennelle du Père, qui enrichissez nos lèvres de votre parole.

Allumez en nos sens votre lumière, répandez votre amour en nos cœurs,
affermissez de votre force éternelle la faiblesse de notre corps.

Repoussez l’ennemi au loin, donnez-nous sans retard la paix ;
afin que, sous votre conduite, nous évitions tout mal.

Faites-nous par vous connaître le Père, faites-nous connaître aussi le Fils,
et que nous croyions en tout temps en vous, l’Esprit de l’un et de l’autre.

Gloire soit à Dieu le Père, et au Fils ressuscité des morts,
ainsi qu’au Consolateur, dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'ange-gardien',
    title: 'Prière à l’Ange gardien (Angele Dei)',
    section: 'Matin',
    folder: 'Matin',
    author: 'Tradition de l’Église (XIe–XIIe s.)',
    source: 'Attribuée à Réginald de Cantorbéry · Enchiridion Indulgentiarum',
    subtitle: 'Invocation de son ange tutélaire',
    content: `Ange de Dieu, qui êtes mon gardien,
puisque la bonté divine m’a confié à vous,
éclairez-moi, gardez-moi, dirigez-moi et gouvernez-moi. Amen.`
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
vous qui, des trésors de votre sagesse, avez établi les trois hiérarchies des anges,
les avez disposées dans un ordre admirable au-dessus du ciel empyrée
et avez réparti avec une parfaite harmonie toutes les parties de l’univers :
vous qui êtes nommé la vraie source de la lumière et de la sagesse,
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
Ô Dieu très doux, accordez-moi de recevoir si dignement le Corps de votre Fils unique, notre Seigneur Jésus-Christ, qu’il a tiré de la Vierge Marie, que je mérite d’être incorporé à son Corps mystique et compté parmi ses membres.

Ô Père très aimant, accordez-moi de contempler éternellement à visage découvert votre Fils bien-aimé, que je me propose de recevoir maintenant sous le voile durant le chemin de cette vie : lui qui vit et règne avec vous, en l’unité du Saint-Esprit, Dieu, dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'ambroise-avant-messe',
    title: 'Prière de saint Ambroise avant la Messe',
    section: 'Avant la Messe',
    folder: 'Messe',
    author: 'Attribuée à saint Ambroise (Jean de Fécamp, XIe s.)',
    source: 'Missale Romanum (1962), Praeparatio ad Missam — Feria II (Lundi)',
    subtitle: 'À la table de votre très doux festin (Oraison intégrale du lundi)',
    content: `À la table de votre très doux festin, ô bon Seigneur Jésus-Christ, moi pécheur, ne présumant rien de mes propres mérites, mais confiant dans votre miséricorde et votre bonté, je crains et je tremble d’approcher.
Car j’ai le cœur et le corps souillés par de nombreux péchés, l’esprit et la langue trop peu gardés.

C’est pourquoi, ô Divinité pleine de bonté, ô redoutable Majesté, moi misérable, pris dans de grandes angoisses, je recours à vous, source de miséricorde ; je me hâte vers vous pour être guéri, je me réfugie sous votre protection, et Celui que je ne puis soutenir comme Juge, je soupire après Lui comme Sauveur.
À vous, Seigneur, je montre mes plaies ; devant vous, je découvre ma confusion. Je connais mes péchés nombreux et grands, à cause desquels je crains ; mais j’espère en vos miséricordes, qui sont sans nombre.

Jetez donc sur moi un regard de pitié, Seigneur Jésus-Christ, Roi éternel, Dieu et homme, crucifié pour l’homme.
Exaucez-moi qui espère en vous ; ayez pitié de moi, rempli de misères et de péchés, vous qui ne cesserez jamais de faire jaillir la source de votre compassion.
Salut, Victime salutaire, offerte sur le gibet de la Croix pour moi et pour tout le genre humain.
Salut, noble et précieux Sang, qui coulez des plaies de mon Seigneur Jésus-Christ crucifié et lavez les péchés du monde entier.

Souvenez-vous, Seigneur, de votre créature que vous avez rachetée par votre Sang. Je me repens d’avoir péché, je désire réparer ce que j’ai fait.
Ôtez donc de moi, Père très clément, toutes mes iniquités et tous mes péchés, afin que, purifié d’esprit et de corps, je mérite de goûter dignement au Saint des saints.
Et accordez-moi que cette sainte communion à votre Corps et à votre Sang, que moi, indigne, j’ai l’intention de recevoir, soit la rémission de mes péchés, l’entière purification de mes fautes, la fuite des pensées mauvaises, le renouvellement des bons sentiments, la force salutaire d’accomplir les œuvres qui vous plaisent, et pour mon âme comme pour mon corps la plus ferme défense contre les embûches de mes ennemis. Amen.`
  },
  {
    key: 'offrande-saint-sacrifice',
    title: 'Union au Saint Sacrifice de la Messe',
    section: 'Avant la Messe',
    folder: 'Messe',
    author: 'Tradition catholique',
    source: 'Paroissien romain (Forme extraordinaire) · Prière avant l’Introït',
    subtitle: 'Les quatre fins du Sacrifice : adoration, action de grâces, expiation, impétration',
    content: `Ô Dieu éternel et tout-puissant, je m’unis aux intentions de Jésus-Christ votre Fils, Souverain Prêtre, et à celles de toute votre Église, pour vous offrir l’auguste Sacrifice de la Messe par les mains du prêtre :

premièrement, pour reconnaître votre souverain domaine et vous rendre l’hommage d’adoration qui n’est dû qu’à vous seul ;
deuxièmement, pour vous remercier de tous les bienfaits dont vous comblez sans cesse vos créatures ;
troisièmement, pour satisfaire à votre justice pour mes péchés innombrables et obtenir le soulagement des âmes du Purgatoire ;
quatrièmement, pour obtenir de votre miséricorde la conversion des pécheurs, la persévérance des justes, et toutes les grâces nécessaires à ma sanctification et au salut de mes proches.

Recevez donc, Père saint, ce divin Sacrifice, et daignez m’y unir tout entier avec votre Fils Jésus-Christ notre Seigneur. Amen.`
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
De l’ennemi malin défendez-moi.
À l’heure de ma mort, appelez-moi.

Et commandez-moi de venir à vous,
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
car en vous contemplant il défaillit tout entier.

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
accordez à mon esprit de vivre de vous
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
et je les contemple en esprit, ayant devant les yeux ces paroles que le prophète David mettait déjà sur vos lèvres à votre sujet, ô bon Jésus :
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
    content: `Transpercez, très doux Seigneur Jésus, les replis secrets de mon âme du trait très doux et très salutaire de votre amour, de cette très sainte charité véritable, sereine et toute apostolique, afin que mon âme languisse et se fonde toujours du seul amour et du seul désir de vous ; qu’elle vous convoite avec ardeur, qu’elle défaille dans le désir de vos parvis, et qu’elle aspire à être déliée de ce corps pour être avec vous.

Accordez que mon âme ait faim de vous, Pain des anges, réfection des âmes saintes, notre Pain quotidien et supersubstantiel, qui renfermez toute douceur, toute saveur et tout charme de suavité.
Que mon cœur ait toujours faim de vous et se nourrisse de vous, vous que les anges désirent contempler ; et que les profondeurs de mon âme soient remplies de la douceur de votre goût.
Qu’elle ait toujours soif de vous, source de vie, source de sagesse et de science, source de l’éternelle lumière, torrent de délices, abondance de la maison de Dieu.

Qu’elle vous recherche toujours, vous désire, vous trouve, tende vers vous, parvienne jusqu’à vous, vous médite, parle de vous et opère toutes choses à la louange et à la gloire de votre nom, avec humilité et discrétion, avec amour et délectation, avec promptitude et ferveur, avec persévérance jusqu’à la fin.

Soyez vous seul toujours mon espérance, toute ma confiance, ma richesse, ma délectation, ma joie, mon allégresse, mon repos et ma tranquillité, ma paix, ma suavité, mon parfum, ma douceur, ma nourriture, mon soutien, mon refuge, mon secours, ma sagesse, mon partage, mon bien, mon trésor, en qui mon esprit et mon cœur demeurent toujours fixés, affermis et immuablement enracinés. Amen.`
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
    key: 'avant-confession-tradition',
    title: 'Prière avant l’examen et la confession',
    section: 'Confession',
    folder: 'Messe',
    author: 'Tradition catholique',
    source: 'Paroissien romain (Forme extraordinaire) · Préparation à la Pénitence',
    subtitle: 'Lumière sur ses fautes, contrition vraie et aveu sincère',
    content: `Ô Dieu éternel et tout-puissant, qui ne voulez pas la mort du pécheur, mais qu’il se convertisse et qu’il vive,
daignez m’éclairer des lumières de votre Saint-Esprit, afin que je connaisse tous les péchés que j’ai commis en pensées, en paroles, en actions et par omission.

Touchez mon cœur d’une douleur sincère et surnaturelle de vous avoir offensé, vous qui êtes infiniment bon et souverainement aimable.
Accordez-moi la grâce de confesser humblement et intégralement mes fautes au prêtre votre ministre, sans déguisement et sans excuse,
et de prendre la ferme résolution de fuir désormais le péché et toutes ses occasions.

Sainte Vierge Marie, refuge des pécheurs, priez pour moi afin que je fasse une sainte et fructueuse confession. Par Jésus-Christ notre Seigneur. Amen.`
  },
  {
    key: 'psaume-50-miserere',
    title: 'Miserere (Psaume 50)',
    section: 'Confession',
    folder: 'Psaumes',
    author: 'Roi David — Écriture Sainte',
    source: 'Psaume 50 (Vulgate), vv. 3–21 (intégral) · Tradition pénitentielle romaine',
    subtitle: 'Grand psaume de pénitence et de purification du cœur',
    content: `Ayez pitié de moi, ô Dieu, selon votre grande miséricorde ;
et selon la multitude de vos compassions, effacez mon iniquité.

Lavez-moi de plus en plus de mon iniquité, et purifiez-moi de mon péché.
Car je reconnais mon iniquité, et mon péché est toujours devant moi.

Contre vous seul j’ai péché, et j’ai fait le mal devant vos yeux ;
afin que vous soyez reconnu juste dans vos paroles, et vainqueur quand on vous juge.

Voici, en effet, que j’ai été conçu dans l’iniquité,
et que ma mère m’a conçu dans le péché.
Mais vous avez aimé la vérité ; vous m’avez manifesté les mystères cachés de votre sagesse.

Vous m’aspergerez avec l’hysope, et je serai purifié ;
vous me laverez, et je deviendrai plus blanc que la neige.
Vous ferez entendre à mon oreille la joie et l’allégresse,
et les os humiliés tressailliront de joie.

Détournez votre face de mes péchés, et effacez toutes mes iniquités.
Créez en moi un cœur pur, ô Dieu, et renouvelez dans mes entrailles un esprit droit.

Ne me rejetez pas loin de votre face, et ne retirez pas de moi votre Esprit Saint.
Rendez-moi la joie de votre salut, et affermissez-moi par un esprit souverain.

J’enseignerai vos voies aux impies, et les pécheurs se convertiront à vous.
Délivrez-moi du sang versé, ô Dieu, Dieu de mon salut ; et ma langue célébrera avec allégresse votre justice.

Seigneur, vous ouvrirez mes lèvres, et ma bouche annoncera votre louange.
Car si vous aviez voulu un sacrifice, je vous l’aurais certes offert ; mais vous ne prenez point plaisir aux holocaustes.
Le sacrifice agréable à Dieu, c’est un esprit brisé ; ô Dieu, vous ne mépriserez point un cœur contrit et humilié.

Traitez Sion avec bonté, Seigneur, dans votre bienveillance, afin que soient rebâtis les murs de Jérusalem.
Alors vous agréerez les sacrifices de justice, les oblations et les holocaustes ; alors on offrira de jeunes taureaux sur votre autel.

Gloire au Père, et au Fils, et au Saint-Esprit,
comme il était au commencement, maintenant et toujours, et dans tous les siècles des siècles. Amen.`
  },
  {
    key: 'apres-confession-tradition',
    title: 'Action de grâces après la confession',
    section: 'Confession',
    folder: 'Messe',
    author: 'Tradition catholique',
    source: 'Paroissien romain (Forme extraordinaire), Prières après la Pénitence',
    subtitle: 'Gratitude pour l’absolution et vigilance spirituelle',
    content: `Je vous rends grâces, ô Dieu infiniment bon, de la miséricorde que vous venez d’exercer envers moi en me pardonnant mes péchés par le ministère de votre prêtre.
Daignez ratifier dans le ciel la sentence d’absolution qui vient d’être prononcée sur la terre.

Suppléez, par les mérites infinis de la Passion de Jésus-Christ votre Fils, à tout ce qui a pu manquer à la perfection de ma douleur, à l’exactitude de mon aveu et à la fermeté de mon propos.
Gardez mon âme pure de toute nouvelle rechute, affermissez-moi dans votre sainte grâce, et faites que je vous demeure fidèle jusqu’à la mort. Par le même Jésus-Christ notre Seigneur. Amen.`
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
Répandez, Seigneur, votre grâce dans nos âmes, afin qu’ayant connu par la voix de l’Ange l’Incarnation du Christ votre Fils, nous soyons conduits par sa Passion et par sa Croix jusqu’à la gloire de sa Résurrection. Par le même Christ notre Seigneur. Amen.`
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
Ô Dieu, qui par la Résurrection de votre Fils, notre Seigneur Jésus-Christ, avez daigné réjouir le monde, faites, nous vous en supplions, que par la Vierge Marie sa Mère, nous recevions les joies de la vie éternelle. Par le même Christ notre Seigneur. Amen.`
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
dans nos nécessités,
mais délivrez-nous toujours
de tout danger,
ô Vierge glorieuse et bénie. Amen.`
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
    source: 'L’Amour de la Sagesse éternelle, n° 223–227 (Traité de la vraie dévotion)',
    subtitle: 'Consécration de soi-même à Jésus-Christ, la Sagesse incarnée, par Marie',
    content: `Ô Sagesse éternelle et incarnée ! Ô très aimable et adorable Jésus, vrai Dieu et vrai homme, Fils unique du Père éternel et de Marie, toujours Vierge ! Je vous adore profondément dans le sein et les splendeurs de votre Père, pendant l’éternité, et dans le sein virginal de Marie, votre très digne Mère, au temps de votre Incarnation.

Je vous remercie de ce que vous vous êtes anéanti vous-même, en prenant la forme d’un esclave, pour me tirer du cruel esclavage du démon. Je vous loue et glorifie de ce que vous avez bien voulu vous soumettre à Marie, votre sainte Mère, en toutes choses, afin de me rendre par elle votre fidèle esclave.

Je renonce donc à Satan, à ses pompes et à ses œuvres, et je me donne tout entier à Jésus-Christ, la Sagesse incarnée, pour porter ma croix à sa suite, tous les jours de ma vie, et afin que je lui sois plus fidèle que je n’ai été jusqu’ici.

Je vous choisis aujourd’hui, ô Marie, en présence de toute la cour céleste, pour ma Mère et ma Maîtresse. Je vous livre et consacre, en qualité d’esclave, mon corps et mon âme, mes biens intérieurs et extérieurs, et la valeur même de mes bonnes actions passées, présentes et futures, vous laissant un entier et plein droit de disposer de moi et de tout ce qui m’appartient, sans exception, selon votre bon plaisir, à la plus grande gloire de Dieu, dans le temps et l’éternité.

Recevez, ô Vierge bénigne, cette petite offrande de mon esclavage, en l’honneur et union de la soumission que la Sagesse éternelle a bien voulu avoir à votre maternité ; en hommage de la puissance que vous avez tous deux sur ce petit vermisseau et ce misérable pécheur ; et en action de grâces des privilèges dont la Sainte Trinité vous a favorisée. Amen.`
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
    content: `Ô Dieu, je vous aime ;
je ne vous aime point pour que vous me sauviez,
ni parce que vous punissez d’un feu éternel
ceux qui ne vous aiment pas.

Mais vous, ô mon Jésus, vous m’avez tout entier
embrassé sur la Croix.
Vous avez enduré les clous, la lance,
tant d’ignominie, d’innombrables douleurs,
des sueurs, des angoisses et la mort même ;
et tout cela pour moi, et pour moi pécheur !

Pourquoi donc ne vous aimerais-je pas,
ô très aimable Jésus ?
Non afin que vous me sauviez dans le ciel,
ni pour que vous ne me damniez pas à jamais,
ni dans l’espoir d’aucune récompense ;
mais comme vous m’avez aimé,
ainsi je vous aime et je vous aimerai :
uniquement parce que vous êtes mon Roi,
et uniquement parce que vous êtes mon Dieu. Amen.`
  },
  {
    key: 'augustin-confessions',
    title: 'Bien tard je vous ai aimé (Confessions)',
    section: 'Saints & Vertus',
    folder: 'Saints',
    author: 'Saint Augustin d’Hippone (354–430)',
    source: 'Confessions, Livre X, ch. 27, 38 (texte authentique)',
    subtitle: 'Action de grâces pour la grâce qui éveille et guérit l’âme',
    content: `Bien tard je vous ai aimé, Beauté si ancienne et si nouvelle, bien tard je vous ai aimé !
Et voici que vous étiez au-dedans, et moi j’étais au-dehors, et c’est là que je vous cherchais ; et moi, difforme, je me précipitais sur ces beautés que vous avez créées.

Vous étiez avec moi, et je n’étais pas avec vous. Elles me retenaient loin de vous, ces choses qui n’existeraient point si elles n’existaient en vous.
Vous m’avez appelé, vous avez crié, et vous avez brisé ma surdité.

Vous avez brillé, vous avez resplendi, et vous avez dissipé mon aveuglement.
Vous avez répandu votre parfum, j’ai respiré, et maintenant je soupire après vous.
J’ai goûté, et j’ai faim et soif. Vous m’avez touché, et je me suis enflammé pour votre paix. Amen.`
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
selon votre bonté accoutumée,
soyez notre gardien et notre défenseur.

Que s’éloignent les songes
et les fantômes de la nuit ;
réprimez notre ennemi,
afin que nos corps ne soient point souillés.

Accordez-nous cette grâce, Père très miséricordieux,
et vous, Fils unique égal au Père,
qui avec l’Esprit Consolateur
régnez dans tous les siècles. Amen.`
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
    key: 'priere-du-soir-tradition',
    title: 'Prière du soir',
    section: 'Soir & Complies',
    folder: 'Soir',
    author: 'Tradition catholique',
    source: 'Catéchisme traditionnel & Paroissien romain',
    subtitle: 'Action de grâces, contrition et remise de l’âme à Dieu avant le sommeil',
    content: `Mon Dieu, je vous adore et je vous aime de tout mon cœur.
Je vous remercie de m’avoir créé, fait chrétien et conservé pendant cette journée.

Pardonnez-moi le mal que j’ai fait aujourd’hui ; et si j’ai fait quelque bien, daignez l’accepter.
Veillez sur moi pendant mon sommeil, et délivrez-moi de tout danger de l’âme et du corps.

Mon Dieu, je remets mon âme entre vos mains.
Sainte Vierge Marie, mon bon ange gardien et tous les saints, priez pour moi.
Que la grâce et la bénédiction de Notre-Seigneur Jésus-Christ soient toujours avec moi et avec tous ceux qui me sont chers. Amen.`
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
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const recueilPackCache = new Map();
const recueilPackPromises = new Map();
const allPrayersCacheByLang = new Map();
const allPrayersPromiseByLang = new Map();

export function getLocalizedPrayerSections(lang = getLanguage()) {
  if (lang === 'fr') return PRAYER_SECTIONS;
  const packMap = recueilPackCache.get(lang)?.prayerSections || SECTION_LABELS_FALLBACK[lang] || {};
  return PRAYER_SECTIONS.map((sec) => ({
    id: sec.id,
    label: packMap[sec.id] || sec.label
  }));
}

function getSectionLabelById(sectionId, lang = getLanguage()) {
  if (sectionId === 'all') return '';
  const list = getLocalizedPrayerSections(lang);
  return list.find((s) => s.id === sectionId)?.label || sectionId;
}

function resolveSectionId(rawSection, lang = getLanguage()) {
  if (!rawSection || rawSection === 'all') return 'all';
  if (PRAYER_SECTIONS.some((s) => s.id === rawSection)) return rawSection;
  const list = getLocalizedPrayerSections(lang);
  const hit = list.find((s) => s.label === rawSection);
  return hit ? hit.id : rawSection;
}

function itemMatchesSection(item, sectionId, lang = getLanguage()) {
  if (!sectionId || sectionId === 'all') return true;
  if (item.sectionId === sectionId || item.section === sectionId) return true;
  const locLbl = getSectionLabelById(sectionId, lang);
  return Boolean(locLbl && item.section === locLbl);
}

function buildLocalizedRecueilList(lang, pack) {
  const secMap = pack?.prayerSections || SECTION_LABELS_FALLBACK[lang] || {};
  const labelToId = new Map();
  for (const [frId, locLbl] of Object.entries(secMap)) {
    if (locLbl) labelToId.set(locLbl, frId);
  }
  const classicMap = pack?.classicPrayers || {};
  const seen = new Set();
  const merged = [];

  for (const base of CLASSIC_PRAYERS) {
    seen.add(base.key);
    const loc = classicMap[base.key];
    if (loc && typeof loc === 'object') {
      merged.push({
        key: base.key,
        sectionId: base.section,
        title: loc.title || base.title,
        section: loc.section || secMap[base.section] || base.section,
        folder: loc.folder || base.folder,
        author: loc.author || base.author,
        source: loc.source || base.source,
        subtitle: loc.subtitle || base.subtitle,
        content: loc.content || base.content
      });
    } else {
      merged.push({
        ...base,
        sectionId: base.section,
        section: secMap[base.section] || base.section
      });
    }
  }

  const saints = Array.isArray(pack?.saintsPrayers) ? pack.saintsPrayers : [];
  for (const item of saints) {
    if (item && item.key && !seen.has(item.key)) {
      seen.add(item.key);
      merged.push({
        ...item,
        sectionId: labelToId.get(item.section) || item.section
      });
    }
  }
  return merged;
}

export async function ensureRecueilLocalized(lang = getLanguage()) {
  if (lang !== 'en' && lang !== 'es') return null;
  if (recueilPackCache.has(lang)) return recueilPackCache.get(lang);
  if (!recueilPackPromises.has(lang)) {
    const p = fetch(`./data/i18n/${lang}/recueil.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          recueilPackCache.set(lang, data);
          allPrayersCacheByLang.set(lang, buildLocalizedRecueilList(lang, data));
          return data;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        recueilPackPromises.delete(lang);
      });
    recueilPackPromises.set(lang, p);
  }
  return recueilPackPromises.get(lang);
}

export function getAllClassicPrayers(lang = getLanguage()) {
  if (allPrayersCacheByLang.has(lang)) return allPrayersCacheByLang.get(lang);
  return CLASSIC_PRAYERS;
}

export async function loadAllClassicPrayers(lang = getLanguage()) {
  if (allPrayersCacheByLang.has(lang)) return allPrayersCacheByLang.get(lang);
  if (lang === 'en' || lang === 'es') {
    await ensureRecueilLocalized(lang);
    if (allPrayersCacheByLang.has(lang)) return allPrayersCacheByLang.get(lang);
    return loadAllClassicPrayers('fr');
  }
  if (!allPrayersPromiseByLang.has('fr')) {
    const p = fetch('./data/recueil/saints-prayers.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const extra = Array.isArray(d?.prayers) ? d.prayers : (Array.isArray(d) ? d : []);
        if (extra.length === 0) return CLASSIC_PRAYERS;
        const seen = new Set(CLASSIC_PRAYERS.map((pr) => pr.key));
        const merged = [...CLASSIC_PRAYERS];
        for (const item of extra) {
          if (item && item.key && !seen.has(item.key)) {
            seen.add(item.key);
            merged.push(item);
          }
        }
        allPrayersCacheByLang.set('fr', merged);
        return merged;
      })
      .catch(() => CLASSIC_PRAYERS)
      .finally(() => { allPrayersPromiseByLang.delete('fr'); });
    allPrayersPromiseByLang.set('fr', p);
  }
  return allPrayersPromiseByLang.get('fr');
}

let activeClassicOverlayCloser = null;

export function openClassicPrayersLibrary({
  existingTitles = new Set(),
  onAddPrayer = null,
  onSharePrayer = null,
  onToggleWakeLock = null,
  onSyncWakeLockUi = null,
  onAdjustFontSize = null,
  onStartNovenaWithPrayer = null,
  initialSection = 'all',
  initialKey = '',
  directReturn = false,
  returnLabel = '',
  onOpen = null,
  onClose = null
} = {}) {
  if (typeof activeClassicOverlayCloser === 'function') {
    const prevCloser = activeClassicOverlayCloser;
    activeClassicOverlayCloser = null;
    prevCloser();
  }
  const prev = document.getElementById('classic-prayers-overlay');
  if (prev) prev.remove();

  let currentLang = getLanguage();
  let activeSection = resolveSectionId(initialSection || 'all', currentLang);
  let searchTerm = '';
  let isLoadingLocalized = currentLang !== 'fr' && !allPrayersCacheByLang.has(currentLang);
  let allPrayers = allPrayersCacheByLang.get(currentLang) || [...CLASSIC_PRAYERS];
  let previewItem = !isLoadingLocalized && initialKey
    ? (allPrayers.find((p) => p.key === initialKey) || null)
    : null;
  let pendingKey = initialKey || '';
  const addedSet = new Set(existingTitles);

  const prevFocused = document.activeElement;
  let searchDebounce = null;
  let kickerNode = null;
  let currentRenderRows = null;
  let loadSeq = 0;

  const formatKicker = (count, lang) => L(
    `${count} prières sourcées · Tradition catholique`,
    `${count} sourced prayers · Catholic Tradition`,
    `${count} oraciones con fuentes · Tradición católica`,
    lang
  );

  const overlay = el('div', 'tour-overlay');
  overlay.id = 'classic-prayers-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', L('Recueil de prières catholiques', 'Catholic Prayer Treasury', 'Devocionario católico', currentLang));

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('mpq-dialog-overlay')) return;
      e.preventDefault();
      e.stopPropagation();
      closeOverlay();
    }
  };
  document.addEventListener('keydown', onKeyDown, false);

  const onLangChanged = (ev) => {
    if (!overlay.isConnected) return;
    const nextLang = ev?.detail?.lang || getLanguage();
    if (nextLang === currentLang) return;
    currentLang = nextLang;
    overlay.setAttribute('aria-label', L('Recueil de prières catholiques', 'Catholic Prayer Treasury', 'Devocionario católico', currentLang));
    const currentPreviewKey = previewItem?.key || pendingKey || '';
    const seq = ++loadSeq;
    if (allPrayersCacheByLang.has(currentLang)) {
      isLoadingLocalized = false;
      allPrayers = allPrayersCacheByLang.get(currentLang);
      previewItem = currentPreviewKey ? (allPrayers.find((p) => p.key === currentPreviewKey) || null) : null;
      renderModal();
    } else {
      isLoadingLocalized = currentLang !== 'fr';
      renderModal();
      loadAllClassicPrayers(currentLang).then((merged) => {
        if (!overlay.isConnected || seq !== loadSeq) return;
        isLoadingLocalized = false;
        allPrayers = merged;
        if (currentPreviewKey) {
          previewItem = allPrayers.find((p) => p.key === currentPreviewKey) || null;
        }
        renderModal();
      });
    }
  };
  window.addEventListener('mpq:lang-changed', onLangChanged);

  let isClosed = false;
  const closeOverlay = () => {
    if (isClosed) return;
    isClosed = true;
    if (activeClassicOverlayCloser === closeOverlay) activeClassicOverlayCloser = null;
    clearTimeout(searchDebounce);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('mpq:lang-changed', onLangChanged);
    overlay.remove();
    onClose?.();
    if (prevFocused && typeof /** @type {HTMLElement} */ (prevFocused).focus === 'function' && prevFocused.isConnected) {
      try { /** @type {HTMLElement} */ (prevFocused).focus({ preventScroll: true }); } catch { /* ignoré */ }
    }
  };
  activeClassicOverlayCloser = closeOverlay;

  const card = el('div', 'tour-card classic-library-card');

  const renderModal = () => {
    const lang = currentLang;
    card.replaceChildren();

    const head = el('div', 'tour-top-bar');
    if (previewItem) {
      const openedDirectly = Boolean(initialKey && (directReturn || previewItem.key === initialKey));
      const backText = openedDirectly
        ? `← ${returnLabel || L('Retour', 'Back', 'Volver', lang)}`
        : L('← Recueil', '← Treasury', '← Devocionario', lang);
      const backBtn = el('button', 'tour-skip-btn', backText);
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => {
        if (openedDirectly) {
          closeOverlay();
          return;
        }
        previewItem = null;
        pendingKey = '';
        renderModal();
      });
      head.appendChild(backBtn);
    } else {
      kickerNode = el('span', 'tour-kicker', formatKicker(allPrayers.length, lang));
      head.appendChild(kickerNode);
    }
    const headRight = el('div', 'tour-top-actions');
    if (previewItem && typeof onAdjustFontSize === 'function') {
      const fDown = el('button', 'tour-skip-btn classic-font-btn', 'A-');
      fDown.type = 'button';
      fDown.setAttribute('aria-label', L('Réduire la taille du texte', 'Decrease text size', 'Reducir tamaño del texto', lang));
      fDown.addEventListener('click', () => onAdjustFontSize(-1));
      const fUp = el('button', 'tour-skip-btn classic-font-btn', 'A+');
      fUp.type = 'button';
      fUp.setAttribute('aria-label', L('Agrandir la taille du texte', 'Increase text size', 'Aumentar tamaño del texto', lang));
      fUp.addEventListener('click', () => onAdjustFontSize(1));
      headRight.append(fDown, fUp);
    }
    if (previewItem && typeof onToggleWakeLock === 'function') {
      const wlBtn = el('button', 'tour-skip-btn classic-wake-btn', t('common.screenShort', null, lang));
      wlBtn.type = 'button';
      wlBtn.id = 'btn-classic-wake-lock';
      wlBtn.dataset.wakeLock = '1';
      wlBtn.addEventListener('click', () => onToggleWakeLock());
      headRight.appendChild(wlBtn);
    }
    const closeBtn = el('button', 'tour-skip-btn', t('common.close', null, lang));
    closeBtn.id = 'btn-classics-close';
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeOverlay);
    headRight.appendChild(closeBtn);
    head.appendChild(headRight);
    card.appendChild(head);
    if (previewItem) onSyncWakeLockUi?.();

    if (isLoadingLocalized) {
      card.appendChild(el('h2', 'tour-title', L('Recueil de prières', 'Prayer Treasury', 'Devocionario de oraciones', lang)));
      card.appendChild(el('p', 'field-help classic-library-intro', L('Chargement du Recueil…', 'Loading Prayer Treasury…', 'Cargando el Devocionario…', lang)));
      return;
    }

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

      const actionStack = el('div', 'info-btn-stack');
      const already = addedSet.has(item.title.toLowerCase());
      const addBtn = el(
        'button',
        already ? 'btn-outline-ios' : 'btn-primary-ios',
        already
          ? L('Déjà ajoutée dans votre carnet ✓', 'Already in your notebook ✓', 'Ya añadida a tu cuaderno ✓', lang)
          : L('+ Ajouter à mon carnet', '+ Add to my notebook', '+ Añadir a mi cuaderno', lang)
      );
      addBtn.type = 'button';
      addBtn.disabled = already;
      addBtn.addEventListener('click', async () => {
        if (addBtn.disabled) return;
        addBtn.disabled = true;
        try {
          const enriched = {
            ...item,
            content: `${item.content}\n\n— ${item.author} (${item.source})`
          };
          await onAddPrayer?.(enriched);
          addedSet.add(item.title.toLowerCase());
          addBtn.className = 'btn-outline-ios';
          addBtn.textContent = L('Ajoutée dans votre carnet ✓', 'Added to your notebook ✓', 'Añadida a tu cuaderno ✓', lang);
        } catch {
          addBtn.disabled = false;
        }
      });
      actionStack.appendChild(addBtn);

      if (typeof onStartNovenaWithPrayer === 'function') {
        const novBtn = el('button', 'btn-secondary-ios', L('Lancer une neuvaine avec cette prière', 'Start a novena with this prayer', 'Iniciar una novena con esta oración', lang));
        novBtn.type = 'button';
        novBtn.addEventListener('click', async () => {
          novBtn.disabled = true;
          try {
            const enriched = {
              ...item,
              content: `${item.content}\n\n— ${item.author} (${item.source})`
            };
            closeOverlay();
            await onStartNovenaWithPrayer(enriched);
          } finally {
            novBtn.disabled = false;
          }
        });
        actionStack.appendChild(novBtn);
      }

      if (typeof onSharePrayer === 'function') {
        const shareBtn = el('button', 'btn-secondary-ios', L('Exporter en PDF / Partager', 'Export PDF / Share', 'Exportar a PDF / Compartir', lang));
        shareBtn.type = 'button';
        shareBtn.addEventListener('click', () => {
          closeOverlay();
          onSharePrayer(item);
        });
        actionStack.appendChild(shareBtn);
      }
      card.appendChild(actionStack);
      return;
    }

    card.appendChild(el('h2', 'tour-title', L('Recueil de prières', 'Prayer Treasury', 'Devocionario de oraciones', lang)));
    card.appendChild(
      el(
        'p',
        'field-help classic-library-intro',
        L(
          'Prières authentiques des saints et de la Tradition catholique au vouvoiement. Consultez-les sur place, exportez-les en PDF ou ajoutez-les à votre carnet.',
          'Authentic prayers of the saints and Catholic Tradition. Read them here, export them to PDF, or add them to your notebook.',
          'Oraciones auténticas de los santos y de la Tradición católica. Léelas aquí, expórtalas a PDF o añádelas a tu cuaderno.',
          lang
        )
      )
    );

    // Recherche rapide dans la bibliothèque (titre, auteur, source, texte)
    const searchInput = el('input', 'ios-input classic-search-input');
    searchInput.type = 'search';
    searchInput.id = 'classic-library-search';
    searchInput.placeholder = L('Rechercher un saint, un titre, un mot…', 'Search a saint, title, or word…', 'Buscar un santo, un título, una palabra…', lang);
    searchInput.setAttribute('aria-label', L('Rechercher une prière dans le Recueil', 'Search for a prayer in the Treasury', 'Buscar una oración en el Devocionario', lang));
    searchInput.value = searchTerm;
    searchInput.addEventListener('input', (e) => {
      searchTerm = e.currentTarget.value;
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => renderRows(), 110);
    });
    card.appendChild(searchInput);

    // Filtres par section rétractables (fermés par défaut · 3.3)
    const sectionsList = getLocalizedPrayerSections(lang);
    const tabsWrap = el('div', 'classic-sections-scroll');
    tabsWrap.setAttribute('role', 'tablist');
    let filterBarRef = null;
    for (const sec of sectionsList) {
      const count = sec.id === 'all'
        ? allPrayers.length
        : allPrayers.filter((p) => itemMatchesSection(p, sec.id, lang)).length;
      if (sec.id !== 'all' && count === 0) continue;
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
        filterBarRef?.setActiveSummary(activeSection === 'all' ? '' : getSectionLabelById(activeSection, lang));
        renderRows();
      });
      tabsWrap.appendChild(pill);
    }
    filterBarRef = createCollapsibleFilterBar({
      label: L('Filtrer par thème', 'Filter by theme', 'Filtrar por tema', lang),
      activeSummary: activeSection === 'all' ? '' : getSectionLabelById(activeSection, lang),
      contentEl: tabsWrap
    });
    card.appendChild(filterBarRef.wrap);

    const list = el('div', 'classic-library-list');
    card.appendChild(list);

    const renderRows = () => {
      list.replaceChildren();
      const q = normalizeQuery(searchTerm);
      const qTerms = q ? q.split(/[^a-z0-9]+/).filter((w) => w.length >= 2) : [];
      const items = allPrayers.filter((item) => {
        if (!itemMatchesSection(item, activeSection, lang)) return false;
        if (!q) return true;
        const hay = normalizeQuery(`${item.title} ${item.author} ${item.source} ${item.section} ${item.subtitle || ''} ${item.content || ''}`);
        if (hay.includes(q)) return true;
        return qTerms.length > 0 && qTerms.every((term) => hay.includes(term));
      });

      if (items.length === 0) {
        list.appendChild(el('p', 'field-help', L('Aucune prière ne correspond à cette recherche.', 'No prayer matches this search.', 'Ninguna oración coincide con esta búsqueda.', lang)));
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
          already
            ? L('Ajoutée ✓', 'Added ✓', 'Añadida ✓', lang)
            : L('+ Ajouter', '+ Add', '+ Añadir', lang)
        );
        addBtn.type = 'button';
        addBtn.dataset.classicKey = item.key;
        if (already) addBtn.disabled = true;
        addBtn.addEventListener('click', async () => {
          if (addBtn.disabled) return;
          addBtn.disabled = true;
          try {
            const enriched = {
              ...item,
              content: `${item.content}\n\n— ${item.author} (${item.source})`
            };
            await onAddPrayer?.(enriched);
            addedSet.add(item.title.toLowerCase());
            addBtn.className = 'btn-outline-ios classic-add-btn';
            addBtn.textContent = L('Ajoutée ✓', 'Added ✓', 'Añadida ✓', lang);
          } catch {
            addBtn.disabled = false;
          }
        });

        row.append(info, addBtn);
        list.appendChild(row);
      }
    };

    currentRenderRows = renderRows;
    renderRows();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeOverlay();
  });

  renderModal();
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  onOpen?.(closeOverlay);
  requestAnimationFrame(() => {
    const focusTarget = card.querySelector('button, input');
    if (focusTarget && typeof focusTarget.focus === 'function') {
      try { focusTarget.focus({ preventScroll: true }); } catch { /* ignoré */ }
    }
  });

  // Charger les 200 prières de saints complémentaires (et la langue active EN/ES) sans voler le focus de recherche
  if (!allPrayersCacheByLang.has(currentLang)) {
    const seq = ++loadSeq;
    loadAllClassicPrayers(currentLang).then((merged) => {
      if (!overlay.isConnected || seq !== loadSeq) return;
      isLoadingLocalized = false;
      allPrayers = merged;
      if (pendingKey && !previewItem) {
        const hit = allPrayers.find((p) => p.key === pendingKey);
        if (hit) {
          previewItem = hit;
          renderModal();
          return;
        }
      }
      if (!previewItem) {
        if (kickerNode) kickerNode.textContent = formatKicker(allPrayers.length, currentLang);
        const activeSearch = document.activeElement?.id === 'classic-library-search';
        if (activeSearch && typeof currentRenderRows === 'function') {
          currentRenderRows();
        } else {
          renderModal();
        }
      }
    });
  }
}
