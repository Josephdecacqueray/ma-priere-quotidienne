/* =========================================================
   MESSE CONTINUE — INTÉGRATION DES PROPRES DANS L'ORDINAIRE
   - Missel romain 1962 (type Missel du Barroux) : insère Introït,
     Collecte(s), Épître/Leçons, Graduel/Alléluia/Trait/Séquence,
     Évangile, Offertoire, Secrète(s), Préface propre, Communicantes
     & Hanc igitur propres, Communion, Postcommunion(s) et Dernier
     Évangile aux emplacements liturgiques exacts de l'Ordinaire.
   - Forme ordinaire (1970) : insère prières et lectures bibliques
     du jour dans l'Ordinaire de la Messe (data/ordinaire/ordo-1970.json).
   - 100 % pur & testable en Node (zéro dépendance DOM).
   ========================================================= */

import { L, getLanguage } from '../i18n.js';
import { getEasterDate } from '../liturgy.js';

function parseIso(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

function dayDiff(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ua - ub) / 86400000);
}

/**
 * Communicantes & Hanc igitur propres du Canon romain (Missale Romanum 1962).
 */
export function getProperCanonInserts1962(dateIso, massIndex = 0, lang = getLanguage()) {
  const d = parseIso(dateIso);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const easter = getEasterDate(y);
  const diffEaster = dayDiff(d, easter);

  // Noël & Octave (25 déc – 1er janv)
  const isChristmasNight = m === 12 && day === 25 && massIndex === 0;
  const isChristmasOctave = (m === 12 && day >= 25) || (m === 1 && day === 1);
  if (isChristmasOctave) {
    return {
      feastKey: 'nativity',
      communicantes: {
        label: L('Communicantes propre de la Nativité', 'Proper Communicantes of Christmas', 'Communicantes propio de Navidad', lang),
        labelLa: 'Communicántes proprium in Nativitáte Dómini',
        la: isChristmasNight
          ? 'Communicántes, et noctem sacratíssimam celebrántes, qua beátæ Maríæ intemeráta virgínitas huic mundo édidit Salvatórem : sed et memóriam venerántes, in primis ejúsdem gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi, et beatórum Apostolórum ac Mártyrum tuórum, Petri et Pauli, Andréæ, Jacóbi, Joánnis, Thomæ, Jacóbi, Philíppi, Bartholomǽi, Matthǽi, Simónis et Thaddǽi : Lini, Cleti, Cleméntis, Xysti, Cornélii, Cypriáni, Lauréntii, Chrysógoni, Joánnis et Pauli, Cosmæ et Damiáni : et ómnium Sanctórum tuórum ; quorum méritis precibúsque concédas, ut in ómnibus protectiónis tuæ muniámur auxílio. Per eúmdem Christum Dóminum nostrum. Amen.'
          : 'Communicántes, et diem sacratíssimum celebrántes, quo beátæ Maríæ intemeráta virgínitas huic mundo édidit Salvatórem : sed et memóriam venerántes, in primis ejúsdem gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi, et beatórum Apostolórum ac Mártyrum tuórum, Petri et Pauli, Andréæ, Jacóbi, Joánnis, Thomæ, Jacóbi, Philíppi, Bartholomǽi, Matthǽi, Simónis et Thaddǽi : Lini, Cleti, Cleméntis, Xysti, Cornélii, Cypriáni, Lauréntii, Chrysógoni, Joánnis et Pauli, Cosmæ et Damiáni : et ómnium Sanctórum tuórum ; quorum méritis precibúsque concédas, ut in ómnibus protectiónis tuæ muniámur auxílio. Per eúmdem Christum Dóminum nostrum. Amen.',
        fr: isChristmasNight
          ? 'Unis dans une même communion, et célébrant la nuit très sainte où la virginité sans tache de la bienheureuse Marie a donné le Sauveur à ce monde ; vénérant aussi la mémoire, en premier lieu, de cette même glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge, et de vos bienheureux Apôtres et Martyrs, Pierre et Paul, André, Jacques, Jean, Thomas, Jacques, Philippe, Barthélemy, Matthieu, Simon et Thaddée ; Lin, Clet, Clément, Sixte, Corneille, Cyprien, Laurent, Chrysogone, Jean et Paul, Côme et Damien ; et de tous vos Saints : par leurs mérites et leurs prières, accordez-nous d’être en toutes choses fortifiés du secours de votre protection. Par le même Christ notre Seigneur. Amen.'
          : 'Unis dans une même communion, et célébrant le jour très saint où la virginité sans tache de la bienheureuse Marie a donné le Sauveur à ce monde ; vénérant aussi la mémoire, en premier lieu, de cette même glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge, et de vos bienheureux Apôtres et Martyrs, Pierre et Paul, André, Jacques, Jean, Thomas, Jacques, Philippe, Barthélemy, Matthieu, Simon et Thaddée ; Lin, Clet, Clément, Sixte, Corneille, Cyprien, Laurent, Chrysogone, Jean et Paul, Côme et Damien ; et de tous vos Saints : par leurs mérites et leurs prières, accordez-nous d’être en toutes choses fortifiés du secours de votre protection. Par le même Christ notre Seigneur. Amen.',
        en: isChristmasNight
          ? 'In communion with, and celebrating the most sacred night on which the spotless virginity of blessed Mary brought forth a Savior for this world; and venerating the memory, first of the same glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin, and of Thy blessed Apostles and Martyrs, Peter and Paul, Andrew, James, John, Thomas, James, Philip, Bartholomew, Matthew, Simon and Thaddeus: Linus, Cletus, Clement, Sixtus, Cornelius, Cyprian, Lawrence, Chrysogonus, John and Paul, Cosmas and Damian: and of all Thy Saints; by whose merits and prayers grant that in all things we may be defended by the help of Thy protection. Through the same Christ our Lord. Amen.'
          : 'In communion with, and celebrating the most sacred day on which the spotless virginity of blessed Mary brought forth a Savior for this world; and venerating the memory, first of the same glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin, and of Thy blessed Apostles and Martyrs, Peter and Paul, Andrew, James, John, Thomas, James, Philip, Bartholomew, Matthew, Simon and Thaddeus: Linus, Cletus, Clement, Sixtus, Cornelius, Cyprian, Lawrence, Chrysogonus, John and Paul, Cosmas and Damian: and of all Thy Saints; by whose merits and prayers grant that in all things we may be defended by the help of Thy protection. Through the same Christ our Lord. Amen.',
        es: isChristmasNight
          ? 'Reunidos en comunión y celebrando la noche santísima en que la virginidad intacta de santa María dio al mundo el Salvador; venerando también la memoria, ante todo, de la misma gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen, y de tus santos Apóstoles y Mártires Pedro y Pablo, Andrés, Santiago, Juan, Tomás, Santiago, Felipe, Bartolomé, Mateo, Simón y Tadeo; Lino, Cleto, Clemente, Sixto, Cornelio, Cipriano, Lorenzo, Crisógono, Juan y Pablo, Cosme y Damián, y de todos tus Santos; por cuyos méritos y oraciones te pedimos que en todo nos veamos protegidos por el auxilio de tu protección. Por el mismo Cristo nuestro Señor. Amén.'
          : 'Reunidos en comunión y celebrando el día santísimo en que la virginidad intacta de santa María dio al mundo el Salvador; venerando también la memoria, ante todo, de la misma gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen, y de tus santos Apóstoles y Mártires Pedro y Pablo, Andrés, Santiago, Juan, Tomás, Santiago, Felipe, Bartolomé, Mateo, Simón y Tadeo; Lino, Cleto, Clemente, Sixto, Cornelio, Cipriano, Lorenzo, Crisógono, Juan y Pablo, Cosme y Damián, y de todos tus Santos; por cuyos méritos y oraciones te pedimos que en todo nos veamos protegidos por el auxilio de tu protección. Por el mismo Cristo nuestro Señor. Amén.'
      }
    };
  }

  // Épiphanie (6 janv)
  if (m === 1 && day === 6) {
    return {
      feastKey: 'epiphany',
      communicantes: {
        label: L('Communicantes propre de l’Épiphanie', 'Proper Communicantes of the Epiphany', 'Communicantes propio de la Epifanía', lang),
        labelLa: 'Communicántes proprium in Epiphanía Dómini',
        la: 'Communicántes, et diem sacratíssimum celebrántes, quo Unigénitus tuus, in tua tecum glória coætérnus, in veritáte carnis nostræ visibíliter corporális appáruit : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi, et beatórum Apostolórum ac Mártyrum tuórum, Petri et Pauli, Andréæ, Jacóbi, Joánnis, Thomæ, Jacóbi, Philíppi, Bartholomǽi, Matthǽi, Simónis et Thaddǽi : Lini, Cleti, Cleméntis, Xysti, Cornélii, Cypriáni, Lauréntii, Chrysógoni, Joánnis et Pauli, Cosmæ et Damiáni : et ómnium Sanctórum tuórum ; quorum méritis precibúsque concédas, ut in ómnibus protectiónis tuæ muniámur auxílio. Per eúmdem Christum Dóminum nostrum. Amen.',
        fr: 'Unis dans une même communion, et célébrant le jour très saint où votre Fils unique, coéternel avec vous dans votre gloire, est apparu visiblement en un corps semblable au nôtre dans la vérité de notre chair ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge, et de vos bienheureux Apôtres et Martyrs, Pierre et Paul, André, Jacques, Jean, Thomas, Jacques, Philippe, Barthélemy, Matthieu, Simon et Thaddée ; Lin, Clet, Clément, Sixte, Corneille, Cyprien, Laurent, Chrysogone, Jean et Paul, Côme et Damien ; et de tous vos Saints : par leurs mérites et leurs prières, accordez-nous d’être en toutes choses fortifiés du secours de votre protection. Par le même Christ notre Seigneur. Amen.',
        en: 'In communion with, and celebrating the most sacred day on which Thine only-begotten Son, co-eternal with Thee in Thy glory, appeared visibly in the reality of our flesh; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin, and of Thy blessed Apostles and Martyrs, Peter and Paul, Andrew, James, John, Thomas, James, Philip, Bartholomew, Matthew, Simon and Thaddeus: Linus, Cletus, Clement, Sixtus, Cornelius, Cyprian, Lawrence, Chrysogonus, John and Paul, Cosmas and Damian: and of all Thy Saints; by whose merits and prayers grant that in all things we may be defended by the help of Thy protection. Through the same Christ our Lord. Amen.',
        es: 'Reunidos en comunión y celebrando el día santísimo en que tu Hijo unigénito, coeterno contigo en tu gloria, apareció visiblemente en la realidad de nuestra carne; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen, y de tus santos Apóstoles y Mártires Pedro y Pablo, Andrés, Santiago, Juan, Tomás, Santiago, Felipe, Bartolomé, Mateo, Simón y Tadeo; Lino, Cleto, Clemente, Sixto, Cornelio, Cipriano, Lorenzo, Crisógono, Juan y Pablo, Cosme y Damián, y de todos tus Santos; por cuyos méritos y oraciones te pedimos que en todo nos veamos protegidos por el auxilio de tu protección. Por el mismo Cristo nuestro Señor. Amén.'
      }
    };
  }

  // Jeudi Saint (-3 jours avant Pâques)
  if (diffEaster === -3) {
    return {
      feastKey: 'maundy-thursday',
      communicantes: {
        label: L('Communicantes propre du Jeudi Saint', 'Proper Communicantes of Maundy Thursday', 'Communicantes propio del Jueves Santo', lang),
        labelLa: 'Communicántes proprium in Cœna Dómini',
        la: 'Communicántes, et diem sacratíssimum celebrántes, quo Dóminus noster Jesus Christus pro nobis est tráditus : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi, et beatórum Apostolórum ac Mártyrum tuórum, Petri et Pauli, Andréæ, Jacóbi, Joánnis, Thomæ, Jacóbi, Philíppi, Bartholomǽi, Matthǽi, Simónis et Thaddǽi : Lini, Cleti, Cleméntis, Xysti, Cornélii, Cypriáni, Lauréntii, Chrysógoni, Joánnis et Pauli, Cosmæ et Damiáni : et ómnium Sanctórum tuórum ; quorum méritis precibúsque concédas, ut in ómnibus protectiónis tuæ muniámur auxílio. Per eúmdem Christum Dóminum nostrum. Amen.',
        fr: 'Unis dans une même communion, et célébrant le jour très saint où Notre-Seigneur Jésus-Christ a été livré pour nous ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge, et de vos bienheureux Apôtres et Martyrs, Pierre et Paul, André, Jacques, Jean, Thomas, Jacques, Philippe, Barthélemy, Matthieu, Simon et Thaddée ; Lin, Clet, Clément, Sixte, Corneille, Cyprien, Laurent, Chrysogone, Jean et Paul, Côme et Damien ; et de tous vos Saints : par leurs mérites et leurs prières, accordez-nous d’être en toutes choses fortifiés du secours de votre protection. Par le même Christ notre Seigneur. Amen.',
        en: 'In communion with, and celebrating the most sacred day on which our Lord Jesus Christ was betrayed for us; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin, and of Thy blessed Apostles and Martyrs, Peter and Paul, Andrew, James, John, Thomas, James, Philip, Bartholomew, Matthew, Simon and Thaddeus: Linus, Cletus, Clement, Sixtus, Cornelius, Cyprian, Lawrence, Chrysogonus, John and Paul, Cosmas and Damian: and of all Thy Saints; by whose merits and prayers grant that in all things we may be defended by the help of Thy protection. Through the same Christ our Lord. Amen.',
        es: 'Reunidos en comunión y celebrando el día santísimo en que nuestro Señor Jesucristo fue entregado por nosotros; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen, y de tus santos Apóstoles y Mártires Pedro y Pablo, Andrés, Santiago, Juan, Tomás, Santiago, Felipe, Bartolomé, Mateo, Simón y Tadeo; Lino, Cleto, Clemente, Sixto, Cornelio, Cipriano, Lorenzo, Crisógono, Juan y Pablo, Cosme y Damián, y de todos tus Santos; por cuyos méritos y oraciones te pedimos que en todo nos veamos protegidos por el auxilio de tu protección. Por el mismo Cristo nuestro Señor. Amén.'
      },
      hancIgitur: {
        label: L('Hanc igitur propre du Jeudi Saint', 'Proper Hanc igitur of Maundy Thursday', 'Hanc igitur propio del Jueves Santo', lang),
        labelLa: 'Hanc ígitur proprium in Cœna Dómini',
        la: 'Hanc ígitur oblatiónem servitútis nostræ, sed et cunctæ famíliæ tuæ, quam tibi offérimus ob diem, in qua Dóminus noster Jesus Christus trádidit discípulis suis Córporis et Sánguinis sui mystéria celebránda : quǽsumus, Dómine, ut placátus accípias : diésque nostros in tua pace dispónas, atque ab ætérna damnatióne nos éripi, et in electórum tuórum júbeas grege numerári. Per Christum Dóminum nostrum. Amen.',
        fr: 'Voici donc l’offrande de notre hommage et de toute votre famille, que nous vous présentons en ce jour où Notre-Seigneur Jésus-Christ a remis à ses disciples les mystères de son Corps et de son Sang pour les célébrer : nous vous en prions, Seigneur, accueillez-la avec bonté, disposez nos jours dans votre paix, préservez-nous de la damnation éternelle et daignez nous compter parmi le troupeau de vos élus. Par le Christ notre Seigneur. Amen.',
        en: 'We therefore beseech Thee, O Lord, graciously to accept this oblation of our service and that of Thy whole family, which we offer to Thee in memory of the day on which our Lord Jesus Christ committed to His disciples the mysteries of His Body and Blood to be celebrated: dispose our days in Thy peace, command us to be delivered from eternal damnation, and to be numbered in the flock of Thine elect. Through Christ our Lord. Amen.',
        es: 'Acepta, Señor, en tu bondad esta ofrenda de tus siervos y de toda tu familia santa, que te presentamos en el día en que nuestro Señor Jesucristo confió a sus discípulos la celebración de los misterios de su Cuerpo y de su Sangre: ordena en tu paz nuestros días, líbranos de la condenación eterna y cuéntanos entre tus elegidos. Por Cristo nuestro Señor. Amén.'
      }
    };
  }

  // Veillée pascale (-1) & Pâques & Octave (diffEaster -1..6)
  if (diffEaster >= -1 && diffEaster <= 6) {
    const isVigil = diffEaster === -1;
    return {
      feastKey: 'easter',
      communicantes: {
        label: isVigil
          ? L('Communicantes propre de la Veillée pascale', 'Proper Communicantes of the Easter Vigil', 'Communicantes propio de la Vigilia Pascual', lang)
          : L('Communicantes propre de Pâques', 'Proper Communicantes of Easter', 'Communicantes propio de Pascua', lang),
        labelLa: isVigil ? 'Communicántes proprium in Vigília Paschæ' : 'Communicántes proprium in Resurrectióne Dómini',
        la: isVigil
          ? 'Communicántes, et noctem sacratíssimam celebrántes Resurrectiónis Dómini nostri Jesu Christi secúndum carnem : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi,'
          : 'Communicántes, et diem sacratíssimum celebrántes Resurrectiónis Dómini nostri Jesu Christi secúndum carnem : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi,',
        fr: isVigil
          ? 'Unis dans une même communion, et célébrant la nuit très sainte de la Résurrection de Notre-Seigneur Jésus-Christ selon la chair ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge,'
          : 'Unis dans une même communion, et célébrant le jour très saint de la Résurrection de Notre-Seigneur Jésus-Christ selon la chair ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge,',
        en: isVigil
          ? 'In communion with, and celebrating the most sacred night of the Resurrection of our Lord Jesus Christ according to the flesh; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin,'
          : 'In communion with, and celebrating the most sacred day of the Resurrection of our Lord Jesus Christ according to the flesh; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin,',
        es: isVigil
          ? 'Reunidos en comunión y celebrando la noche santísima de la Resurrección de nuestro Señor Jesucristo según la carne; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen,'
          : 'Reunidos en comunión y celebrando el día santísimo de la Resurrección de nuestro Señor Jesucristo según la carne; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen,'
      },
      hancIgitur: {
        label: L('Hanc igitur propre de Pâques', 'Proper Hanc igitur of Easter', 'Hanc igitur propio de Pascua', lang),
        labelLa: 'Hanc ígitur proprium in Octáva Paschæ',
        la: 'Hanc ígitur oblatiónem servitútis nostræ, sed et cunctæ famíliæ tuæ, quam tibi offérimus pro his quoque, quos regeneráre dignátus es ex aqua et Spíritu Sancto, tríbuens eis remissiónem ómnium peccatórum,',
        fr: 'Voici donc l’offrande de notre hommage et de toute votre famille, que nous vous présentons aussi pour ceux que vous avez daigné faire renaître de l’eau et du Saint-Esprit en leur accordant la rémission de tous leurs péchés,',
        en: 'We therefore beseech Thee, O Lord, graciously to accept this oblation of our service and that of Thy whole family, which we offer to Thee also for those whom Thou hast vouchsafed to bring to new birth by water and the Holy Spirit, granting them remission of all their sins,',
        es: 'Acepta, Señor, en tu bondad esta ofrenda de tus siervos y de toda tu familia santa, que te presentamos también por quienes te dignaste hacer renacer del agua y del Espíritu Santo concediéndoles el perdón de todos sus pecados,'
      }
    };
  }

  // Ascension (+39 jours après Pâques)
  if (diffEaster === 39) {
    return {
      feastKey: 'ascension',
      communicantes: {
        label: L('Communicantes propre de l’Ascension', 'Proper Communicantes of the Ascension', 'Communicantes propio de la Ascensión', lang),
        labelLa: 'Communicántes proprium in Ascensióne Dómini',
        la: 'Communicántes, et diem sacratíssimum celebrántes, quo Dóminus noster, unigénitus Fílius tuus, unítam sibi fragilitátis nostræ substántiam in glóriæ tuæ déxtera collocávit : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi,',
        fr: 'Unis dans une même communion, et célébrant le jour très saint où Notre-Seigneur, votre Fils unique, a placé à la droite de votre gloire la substance de notre fragilité unie à lui ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge,',
        en: 'In communion with, and celebrating the most sacred day on which our Lord, Thine only-begotten Son, placed at the right hand of Thy glory the substance of our frailty united to Himself; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin,',
        es: 'Reunidos en comunión y celebrando el día santísimo en que nuestro Señor, tu Hijo unigénito, colocó a la derecha de tu gloria la sustancia de nuestra fragilidad unida a Él; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen,'
      }
    };
  }

  // Vigile de Pentecôte (+48) & Pentecôte & Octave (+49..+55 jours après Pâques)
  if (diffEaster >= 48 && diffEaster <= 55) {
    return {
      feastKey: 'pentecost',
      communicantes: {
        label: L('Communicantes propre de la Pentecôte', 'Proper Communicantes of Pentecost', 'Communicantes propio de Pentecostés', lang),
        labelLa: 'Communicántes proprium in Pentecóste',
        la: 'Communicántes, et diem sacratíssimum Pentecóstes celebrántes, quo Spíritus Sanctus Apóstolis innúmeris linguis appáruit : sed et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genetrícis ejúsdem Dei et Dómini nostri Jesu Christi : sed et beáti Joseph, ejúsdem Vírginis Sponsi,',
        fr: 'Unis dans une même communion, et célébrant le jour très saint de la Pentecôte, où le Saint-Esprit est apparu aux Apôtres en d’innombrables langues ; vénérant aussi la mémoire, en premier lieu, de la glorieuse et toujours Vierge Marie, Mère de ce même Jésus-Christ, notre Dieu et Seigneur, ainsi que de saint Joseph, époux de la même Vierge,',
        en: 'In communion with, and celebrating the most sacred day of Pentecost, on which the Holy Spirit appeared to the Apostles in countless tongues; and venerating the memory, first of the glorious ever-Virgin Mary, Mother of the same Jesus Christ our God and Lord, also of blessed Joseph, Spouse of the same Virgin,',
        es: 'Reunidos en comunión y celebrando el día santísimo de Pentecostés, en que el Espíritu Santo apareció a los Apóstoles en innumerables lenguas; venerando también la memoria, ante todo, de la gloriosa siempre Virgen María, Madre del mismo Jesucristo, Dios y Señor nuestro, y de san José, Esposo de la misma Virgen,'
      },
      hancIgitur: {
        label: L('Hanc igitur propre de la Pentecôte', 'Proper Hanc igitur of Pentecost', 'Hanc igitur propio de Pentecostés', lang),
        labelLa: 'Hanc ígitur proprium in Octáva Pentecóstes',
        la: 'Hanc ígitur oblatiónem servitútis nostræ, sed et cunctæ famíliæ tuæ, quam tibi offérimus pro his quoque, quos regeneráre dignátus es ex aqua et Spíritu Sancto, tríbuens eis remissiónem ómnium peccatórum,',
        fr: 'Voici donc l’offrande de notre hommage et de toute votre famille, que nous vous présentons aussi pour ceux que vous avez daigné faire renaître de l’eau et du Saint-Esprit en leur accordant la rémission de tous leurs péchés,',
        en: 'We therefore beseech Thee, O Lord, graciously to accept this oblation of our service and that of Thy whole family, which we offer to Thee also for those whom Thou hast vouchsafed to bring to new birth by water and the Holy Spirit, granting them remission of all their sins,',
        es: 'Acepta, Señor, en tu bondad esta ofrenda de tus siervos y de toda tu familia santa, que te presentamos también por quienes te dignaste hacer renacer del agua y del Espíritu Santo concediéndoles el perdón de todos sus pecados,'
      }
    };
  }

  return null;
}

/**
 * Indique si le Gloria et le Credo sont normalement dits selon les rubriques 1962 (Codex Rubricarum 1960 §§ 431-432, 475).
 */
export function getGloriaCredoRubricCues1962(entry, dateIso, lang = getLanguage()) {
  const d = parseIso(dateIso);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const isSunday = d.getDay() === 0;
  const easter = getEasterDate(y);
  const diffEaster = dayDiff(d, easter);
  const col = String(entry?.c || 'g').toLowerCase();
  const rank = Number(entry?.r) || 4;
  const titleStr = `${entry?.t || ''} ${entry?.tl || ''}`;

  const isRequiem = col === 'b' || /défunts|requiem|defunctorum/i.test(titleStr);
  const isPalmSunday = diffEaster === -7 || /rameaux|palmis/i.test(titleStr);
  const isMaundyThursday = diffEaster === -3 || /jeudi saint|c[oœ]na domini/i.test(titleStr);
  const isEasterVigil = diffEaster === -1;
  const isHolyWeekMonWed = diffEaster >= -6 && diffEaster <= -4;
  const isAshWednesday = diffEaster === -46 || /cendres|cinerum/i.test(titleStr);
  const isVigilChristmas = m === 12 && day === 24;
  const isVigilPentecost = diffEaster === 48;
  const isChristmasOctave = (m === 12 && day >= 25) || (m === 1 && day === 1);
  const isEasterOrPentecostOctave = (diffEaster >= 0 && diffEaster <= 6) || (diffEaster >= 49 && diffEaster <= 55);
  const isWeekdayHolyInnocents = m === 12 && day === 28 && !isSunday;
  // Violet (v) & Rose (p: Gaudete/Laetare) n'ont jamais le Gloria ; les Rameaux (c:'r' procession) et les Saints Innocents hors dimanche non plus ; Vigile de Noël (24 déc) n'a pas le Gloria en 1962
  const isPenitentialNoGloria = col === 'v' || col === 'p' || isPalmSunday || isVigilChristmas || isWeekdayHolyInnocents;
  const gloriaSaid = !isRequiem && (
    isMaundyThursday
    || isEasterVigil
    || isVigilPentecost
    || (!isPenitentialNoGloria && (rank <= 3 || isSunday || col === 'w' || col === 'r'))
  );

  // Codex Rubricarum 1960 § 475 : Credo aux Dimanches, fêtes de 1re classe (sauf féries pénitentielles, Semaine Sainte Lun-Jeu, Vigiles de Noël et Pentecôte, Cendres), Octaves de Noël/Pâques/Pentecôte, Apôtres/Évangélistes, et fêtes de 1re/2e classe du Seigneur, de la B.V.M. et des Docteurs
  const isNoCredoFirstClass = isAshWednesday || isHolyWeekMonWed || isMaundyThursday || isVigilChristmas || isVigilPentecost;
  const isApostleOrEvang = /ap[oô]tre|apostol|évangéliste|evangelist/i.test(titleStr);
  const isDoctorOrLordOrBvmTop = rank <= 2 && /docteur|doctor|b\.?\s*v\.?\s*m|vierge marie|seigneur|domini/i.test(titleStr);
  const credoSaid = !isRequiem && !isNoCredoFirstClass && (
    isSunday
    || isChristmasOctave
    || isEasterOrPentecostOctave
    || rank === 1
    || isApostleOrEvang
    || isDoctorOrLordOrBvmTop
  );

  return {
    gloriaSaid,
    credoSaid,
    gloriaCue: gloriaSaid
      ? L('Dit aujourd’hui', 'Said today', 'Se dice hoy', lang)
      : L('Omis (temps pénitentiel / férie)', 'Omitted (penitential / feria)', 'Omitido (tiempo penitencial / feria)', lang),
    credoCue: credoSaid
      ? L('Dit aujourd’hui', 'Said today', 'Se dice hoy', lang)
      : L('Omis les jours ordinaires', 'Omitted on ordinary weekdays', 'Omitido en ferias ordinarias', lang)
  };
}

/**
 * Indique si le Gloria et le Credo sont dits dans la Forme ordinaire (1970).
 */
export function getGloriaCredoRubricCues1970(entry, dateIso, lang = getLanguage()) {
  const d = parseIso(dateIso);
  const isSunday = d.getDay() === 0;
  const season = String(entry?.s || '').toLowerCase();
  const grade = String(entry?.g || '').toLowerCase();
  const titleStr = `${entry?.t || ''} ${entry?.d || ''}`;
  const isSolemnity = /solennit|solemnit|solemnidad/i.test(grade);
  const isFeast = /\bf[eê]te\b|\bfeast\b|\bfiesta\b/i.test(grade);
  const isAdventOrLent = /avent|car[eê]me|passion|semaine sainte|advent|lent|adviento|cuaresma/i.test(`${season} ${titleStr}`);
  const isRequiem = /défunts|fidèles défunts|all souls|difuntos/i.test(titleStr);
  const isMaundyOrVigil = /jeudi saint|c[eè]ne du seigneur|veillée pascale|holy thursday|easter vigil/i.test(titleStr);

  const gloriaSaid = !isRequiem && (isSolemnity || isFeast || isMaundyOrVigil || (isSunday && !isAdventOrLent));
  const credoSaid = !isRequiem && (isSunday || isSolemnity);

  return {
    gloriaSaid,
    credoSaid,
    gloriaCue: gloriaSaid
      ? L('Dit aujourd’hui', 'Said today', 'Se dice hoy', lang)
      : L('Omis (temps pénitentiel / férie)', 'Omitted (penitential / weekday)', 'Omitido (tiempo penitencial / feria)', lang),
    credoCue: credoSaid
      ? L('Dit aujourd’hui', 'Said today', 'Se dice hoy', lang)
      : L('Omis en semaine', 'Omitted on weekdays', 'Omitido entre semana', lang)
  };
}

function splitKyrieAndGloria(kyrieGloriaSec) {
  if (!kyrieGloriaSec) return { kyrie: null, gloria: null };
  const splitPair = (txt, rx) => {
    const s = String(txt || '');
    const idx = s.search(rx);
    if (idx < 0) return [s.trim(), ''];
    return [s.slice(0, idx).trim(), s.slice(idx).trim()];
  };
  const [kyT, glT] = splitPair(
    kyrieGloriaSec.t,
    /\n\n(?:\[(?:Rubrique|Rubric|Rúbrica)\][^\n]*Gl[oó]ria|℣\.\s*(?:Gloire à Dieu|Glory to God|Gloria a Dios))/i
  );
  const [kyLa, glLa] = splitPair(
    kyrieGloriaSec.la,
    /\n\n(?:\[Rubrica\][^\n]*Gl[oó]ria|℣\.\s*Gl[oó]ria in exc[eé]lsis)/i
  );
  return {
    kyrie: {
      id: 'ordo-kyrie',
      kind: 'ordinary',
      label: 'Kyrie eleison',
      fr: kyT,
      la: kyLa
    },
    gloria: {
      id: 'ordo-gloria',
      kind: 'ordinary',
      label: 'Gloria in excelsis',
      fr: glT,
      la: glLa
    }
  };
}

function getOrdoSec(ordoItem, id) {
  return (ordoItem?.sections || []).find((s) => s.id === id) || null;
}

function extractMundaCor(lecturesSec) {
  if (!lecturesSec) return null;
  const pickAfter = (txt, re) => {
    const m = String(txt || '').match(re);
    return m ? txt.slice(m.index).trim() : txt;
  };
  return {
    t: pickAfter(lecturesSec.t, /\[(?:Rubrique|Rubric|Rúbrica)\][^\n]*(?:Munda|Purifiez|Cleanse|Purifica|Évangile|Gospel|Evangelio)|Purifiez mon c[oœ]ur|Cleanse my heart|Purifica mi coraz/i),
    la: pickAfter(lecturesSec.la, /Munda cor meum/i)
  };
}

function extractPrefaceDialogue(prefaceSec) {
  if (!prefaceSec) return null;
  // Coupe strictement AVANT le Sanctus (et avant Vere dignum si présent) afin de ne JAMAIS afficher le Sanctus avant la Préface propre
  const cutBeforeSanctus = (txt) => {
    const s = String(txt || '');
    const rx = /\n(?:\[(?:Rubrique|Rubric|Rubrica|Rúbrica)\][^\n]*Sanctus[^\n]*\n)?(?:℣\.\s*)?(?:Saint,\s*Saint,\s*Saint|Holy,\s*Holy,\s*Holy|Santo,\s*Santo,\s*Santo|Sanctus,\s*Sanctus,\s*Sanctus|Il est vraiment juste|Vere dignum|It is truly meet|En verdad es digno)/i;
    const idx = s.search(rx);
    return idx > 10 ? s.slice(0, idx).trim() : s.trim();
  };
  return {
    t: cutBeforeSanctus(prefaceSec.t),
    la: cutBeforeSanctus(prefaceSec.la)
  };
}

function splitSanctusFromPreface(prefaceSec, lang) {
  const sanctusLa = 'Sanctus, Sanctus, Sanctus Dóminus Deus Sábaoth. Pleni sunt cæli et terra glória tua. Hosánna in excélsis. Benedíctus qui venit in nómine Dómini. Hosánna in excélsis.';
  const sanctusT = {
    fr: 'Saint, Saint, Saint est le Seigneur, le Dieu des armées. Les cieux et la terre sont remplis de votre gloire. Hosanna au plus haut des cieux ! Béni soit celui qui vient au nom du Seigneur ! Hosanna au plus haut des cieux !',
    en: 'Holy, Holy, Holy, Lord God of hosts. Heaven and earth are full of Thy glory. Hosanna in the highest. Blessed is He that cometh in the name of the Lord. Hosanna in the highest.',
    es: 'Santo, Santo, Santo es el Señor, Dios de los ejércitos. Llenos están los cielos y la tierra de tu gloria. ¡Hosanna en las alturas! Bendito el que viene en el nombre del Señor. ¡Hosanna en las alturas!'
  }[lang] || '';
  const hasSanctusInT = /Saint, Saint, Saint|Holy, Holy, Holy|Santo, Santo, Santo/i.test(prefaceSec?.t || '');
  return {
    id: 'ordo-sanctus',
    kind: 'ordinary',
    label: 'Sanctus & Benedictus',
    fr: hasSanctusInT
      ? prefaceSec.t.slice(prefaceSec.t.search(/Saint, Saint, Saint|Holy, Holy, Holy|Santo, Santo, Santo/i)).trim()
      : sanctusT,
    la: sanctusLa
  };
}

function getCommonPrefaceFallback(lang) {
  return {
    id: 'ordo-preface-commune',
    kind: 'ordinary',
    label: L('Préface commune', 'Common Preface', 'Prefacio común', lang),
    fr: {
      fr: 'Il est vraiment juste et nécessaire, c’est notre devoir et notre salut de vous rendre grâces toujours et partout, Seigneur saint, Père tout-puissant, Dieu éternel, par le Christ notre Seigneur. Par lui les Anges louent votre majesté, les Dominations l’adorent, les Puissances la vénèrent, les Cieux, les Vertus des cieux et les bienheureux Séraphins la célèbrent ensemble dans une même allégresse. À leurs voix, nous vous prions d’unir aussi les nôtres, dans une humble confession de louange, en disant :',
      en: 'It is truly meet and just, right and availing unto salvation, that we should at all times and in all places give thanks unto Thee, O holy Lord, Father almighty, everlasting God, through Christ our Lord. Through whom the Angels praise Thy majesty, the Dominions worship it, the Powers stand in awe. The heavens and the heavenly hosts together with the blessed Seraphim in triumphant chorus unite to celebrate it. Together with them we entreat Thee that Thou mayest bid our voices also to be admitted, while we say in lowly praise:',
      es: 'En verdad es digno y justo, equitativo y saludable, darte gracias en todo tiempo y lugar, Señor, Padre santo, Dios todopoderoso y eterno, por Cristo, Señor nuestro. Por Él alaban los Ángeles tu majestad, la adoran las Dominaciones, tiemblan ante ella las Potestades, los Cielos, las Virtudes celestiales y los bienaventurados Serafines la celebran unidos en común alegría. Te rogamos nos permitas unir nuestras voces a las suyas, diciendo con humilde alabanza:'
    }[lang] || '',
    la: 'Vere dignum et justum est, ǽquum et salutáre, nos tibi semper et ubíque grátias ágere: Dómine sancte, Pater omnípotens, ætérne Deus: per Christum, Dóminum nostrum. Per quem majestátem tuam laudant Ángeli, adórant Dominatiónes, tremunt Potestátes. Cæli cælorúmque Virtútes ac beáta Séraphim sócia exsultatióne concélebrant. Cum quibus et nostras voces ut admítti júbeas, deprecámur, súpplici confessióne dicéntes:'
  };
}

/**
 * Insère/remplace proprement Communicantes et Hanc igitur À LEUR EMPLACEMENT EXACT dans le Canon (après Te igitur et Memento).
 */
function injectCanonPropersInPlace(canonT, canonLa, canonInserts, lang) {
  let cT = String(canonT || '');
  let cLa = String(canonLa || '');
  if (!canonInserts) return { cT, cLa };

  if (canonInserts.communicantes) {
    const ins = canonInserts.communicantes;
    const insVern = ins[lang] || ins.fr;
    const rubTag = lang === 'en' ? 'Rubric' : (lang === 'es' ? 'Rúbrica' : 'Rubrique');
    const commBlockT = `[${rubTag}] ${ins.label}\n℣. ${insVern} `;
    const commBlockLa = `[Rubrica] ${ins.labelLa || 'Communicántes proprium'}\n℣. ${ins.la} `;

    // Remplace l'ouverture commune du Communicantes dans le texte vernaculaire
    const vernCommRx = /(?:℣\.\s*)?(?:Unis dans une même communion[^\n]*?époux de la même Vierge,\s*|In communion with, and venerating[^\n]*?Spouse of the same Virgin,\s*|Reunidos en comunión y venerando[^\n]*?Esposo de la misma Virgen,\s*)/i;
    if (vernCommRx.test(cT)) {
      cT = cT.replace(vernCommRx, commBlockT);
    } else {
      const anchorT = /\n\n(?=de vos bienheureux apôtres|and of the blessed Apostles|y la de vuestros santos Apóstoles)/i;
      cT = anchorT.test(cT) ? cT.replace(anchorT, `\n\n${commBlockT}`) : `${cT}\n\n${commBlockT}`;
    }

    const laCommRx = /(?:℣\.\s*)?Communicántes, et memóriam venerántes[^\n]*?Vírginis Sponsi,\s*/i;
    if (laCommRx.test(cLa)) {
      cLa = cLa.replace(laCommRx, commBlockLa);
    } else {
      const anchorLa = /\n\n(?=et beatórum Apostolórum)/i;
      cLa = anchorLa.test(cLa) ? cLa.replace(anchorLa, `\n\n${commBlockLa}`) : `${cLa}\n\n${commBlockLa}`;
    }
  }

  if (canonInserts.hancIgitur) {
    const insH = canonInserts.hancIgitur;
    const insHVern = insH[lang] || insH.fr;
    const rubTag = lang === 'en' ? 'Rubric' : (lang === 'es' ? 'Rúbrica' : 'Rubrique');
    const hancBlockT = `[${rubTag}] ${insH.label}\n℣. ${insHVern}`;
    const hancBlockLa = `[Rubrica] ${insH.labelLa || 'Hanc ígitur proprium'}\n℣. ${insH.la}`;

    const vernHancRx = /℣\.\s*(?:Cette oblation donc de notre ministère[^\n]*|We therefore beseech Thee, O Lord, graciously to accept this oblation[^\n]*|Aceptad propicio, Señor, la ofrenda de vuestros sacerdotes[^\n]*)/i;
    if (vernHancRx.test(cT)) {
      cT = cT.replace(vernHancRx, hancBlockT);
    }
    const laHancRx = /℣\.\s*Hanc ígitur oblatiónem servitútis nostræ[^\n]*/i;
    if (laHancRx.test(cLa)) {
      cLa = cLa.replace(laHancRx, hancBlockLa);
    }
  }

  return { cT, cLa };
}

/**
 * Fusionne les Propres 1962 du jour DANS l'Ordinaire de la Messe (flux continu type Barroux).
 */
export function buildContinuous1962Mass({ ordoItem, properSections = [], entry = /** @type {Record<string, unknown>} */ ({}), dateIso = '', massIndex = 0, lang = getLanguage() }) {
  // Cas particuliers du Triduum (Vendredi Saint sans Messe ordinaire, ou Samedi Saint avec Prelude)
  const hasIntroit = properSections.some((s) => s.id === 'Introitus');
  if (!ordoItem || !hasIntroit) {
    return properSections.map((s) => ({ ...s, kind: 'proper' }));
  }

  const cues = getGloriaCredoRubricCues1962(entry, dateIso, lang);
  const canonInserts = getProperCanonInserts1962(dateIso, massIndex, lang);
  const isRequiem = String(entry?.c || '').toLowerCase() === 'b'
    || /défunts|requiem|defunctorum/i.test(`${entry?.t || ''} ${entry?.tl || ''}`);

  const byId = new Map();
  const extraPropers = [];
  for (const s of properSections) {
    if (!byId.has(s.id)) byId.set(s.id, s);
    else extraPropers.push(s);
  }
  const take = (...ids) => {
    const out = [];
    for (const id of ids) {
      if (byId.has(id)) {
        out.push({ ...byId.get(id), kind: 'proper' });
        byId.delete(id);
      }
    }
    return out;
  };
  const takeByPrefix = (re) => {
    const out = [];
    for (const [k, v] of Array.from(byId.entries())) {
      if (re.test(k)) {
        out.push({ ...v, kind: 'proper' });
        byId.delete(k);
      }
    }
    return out;
  };

  const flow = [];
  const pushOrdo = (id, overrideLabel, extra = {}) => {
    const sec = getOrdoSec(ordoItem, id);
    if (!sec) return;
    flow.push({
      id: `ordo-${id}`,
      kind: 'ordinary',
      label: overrideLabel || sec.label,
      fr: sec.t,
      la: sec.la,
      ...extra
    });
  };

  // 1. Prières au bas de l'autel
  pushOrdo('incipit', null, isRequiem ? {
    rubricCue: L('Requiem : Ps. Judica me et Gloria Patri omis', 'Requiem: Ps. Judica me & Gloria Patri omitted', 'Réquiem: Sal. Judica me y Gloria Patri omitidos', lang),
    cueActive: false
  } : {});

  // 2. Introït du jour (Propre!)
  flow.push(...take('Introitus'));

  // 3. Kyrie (toujours dit) & Gloria (affiché uniquement s'il est prescrit par les rubriques 1962)
  const kgSplit = splitKyrieAndGloria(getOrdoSec(ordoItem, 'kyrie-gloria'));
  if (kgSplit.kyrie) flow.push(kgSplit.kyrie);
  if (kgSplit.gloria) {
    if (cues.gloriaSaid) {
      flow.push({ ...kgSplit.gloria, rubricCue: cues.gloriaCue, cueActive: true });
    } else {
      flow.push({
        id: 'ordo-gloria',
        kind: 'ordinary',
        label: 'Gloria in excelsis',
        omitted: true,
        rubricCue: cues.gloriaCue,
        cueActive: false,
        fr: L(
          '[Rubrique] Le Gloria in excelsis n’est pas dit aujourd’hui selon les rubriques du Missel romain 1962.',
          '[Rubric] The Gloria in excelsis is omitted today according to the 1962 Roman Missal rubrics.',
          '[Rúbrica] El Gloria in excelsis se omite hoy según las rúbricas del Misal romano de 1962.',
          lang
        ),
        la: '[Rubrica] Gloria in excelsis Deo hodie non dicitur.'
      });
    }
  }

  // 4. Dialogue Collecte + Collecte(s) du jour
  pushOrdo('collecte');
  flow.push(...take('Oratio', 'Commemoratio Oratio'));

  // 5. Épître / Leçons (y compris Quatre-Temps LectioL1..L5) & Graduel / Alléluia / Trait / Séquence
  flow.push(...takeByPrefix(/^(?:Lectio|OratioL|Graduale|Tractus|Sequentia)/));

  // 6. Munda cor meum & Évangile du jour
  const munda = extractMundaCor(getOrdoSec(ordoItem, 'lectures'));
  if (munda && (munda.t || munda.la)) {
    flow.push({
      id: 'ordo-munda-cor',
      kind: 'ordinary',
      label: L('Avant l’Évangile (Munda cor meum)', 'Before the Gospel (Munda cor meum)', 'Antes del Evangelio (Munda cor meum)', lang),
      fr: munda.t,
      la: munda.la
    });
  }
  flow.push(...take('Evangelium'));

  // 7. Credo (affiché uniquement s'il est prescrit par les rubriques 1962)
  if (cues.credoSaid) {
    pushOrdo('credo', null, { rubricCue: cues.credoCue, cueActive: true });
  } else {
    flow.push({
      id: 'ordo-credo',
      kind: 'ordinary',
      label: L('Credo (Profession de foi)', 'Credo (Profession of Faith)', 'Credo (Profesión de fe)', lang),
      omitted: true,
      rubricCue: cues.credoCue,
      cueActive: false,
      fr: L(
        '[Rubrique] Le Credo n’est pas dit aujourd’hui selon les rubriques du Missel romain 1962.',
        '[Rubric] The Credo is omitted today according to the 1962 Roman Missal rubrics.',
        '[Rúbrica] El Credo se omite hoy según las rúbricas del Misal romano de 1962.',
        lang
      ),
      la: '[Rubrica] Credo hodie non dicitur.'
    });
  }

  // 8. Offertoire du jour + Prières de l'Offertoire & Lavabo
  flow.push(...take('Offertorium'));
  pushOrdo('offertoire', L('Prières de l’Offertoire & Lavabo', 'Offertory Prayers & Lavabo', 'Oraciones del Ofertorio y Lavabo', lang));

  // 9. Secrète(s) du jour
  flow.push(...take('Secreta', 'Commemoratio Secreta'));

  // 10. Dialogue de la Préface + Préface propre du jour + Sanctus
  const prefOrdo = getOrdoSec(ordoItem, 'preface');
  const prefDlg = extractPrefaceDialogue(prefOrdo);
  if (prefDlg && (prefDlg.t || prefDlg.la)) {
    flow.push({
      id: 'ordo-preface-dialogue',
      kind: 'ordinary',
      label: L('Dialogue de la Préface', 'Preface Dialogue', 'Diálogo del Prefacio', lang),
      fr: prefDlg.t,
      la: prefDlg.la
    });
  }
  const properPref = take('Prefatio');
  if (properPref.length > 0) flow.push(...properPref);
  else flow.push(getCommonPrefaceFallback(lang));
  flow.push(splitSanctusFromPreface(prefOrdo, lang));

  // 11. Canon romain (avec Communicantes & Hanc igitur propres insérés À LEUR PLACE EXACTE si fête concernée!)
  const canonSec = getOrdoSec(ordoItem, 'canon');
  if (canonSec) {
    const { cT, cLa } = injectCanonPropersInPlace(canonSec.t, canonSec.la, canonInserts, lang);
    flow.push({
      id: 'ordo-canon',
      kind: 'ordinary',
      label: canonSec.label,
      fr: cT,
      la: cLa,
      hasProperCanon: Boolean(canonInserts)
    });
  }

  // 12. Pater Noster, Agnus Dei & Communion
  pushOrdo('communion', null, isRequiem ? {
    rubricCue: L('Requiem : Agnus Dei « dona eis requiem / sempiternam » · Baiser de paix omis', 'Requiem: Agnus Dei "dona eis requiem / sempiternam" · Kiss of Peace omitted', 'Réquiem: Agnus Dei «dona eis requiem / sempiternam» · Beso de la paz omitido', lang),
    cueActive: false
  } : {});

  // 13. Antienne de Communion du jour & Postcommunion(s)
  flow.push(...take('Communio', 'Postcommunio', 'Commemoratio Postcommunio', 'Super populum'));

  // Éventuelles sections propres restantes (ex. Bénédictions spéciales)
  for (const [, rem] of byId.entries()) {
    flow.push({ ...rem, kind: 'proper' });
  }
  extraPropers.forEach((ex, idx) => {
    flow.push({ ...ex, id: `${ex.id}-extra-${idx + 2}`, kind: 'proper' });
  });

  // 14. Ite Missa est, Bénédiction & Dernier Évangile (Aux Messes des Défunts : Requiescant in pace, PAS de bénédiction finale ni Dernier Évangile!)
  if (isRequiem) {
    flow.push({
      id: 'ordo-conclusion',
      kind: 'ordinary',
      label: L('Renvoi (Messe des Défunts)', 'Dismissal (Requiem Mass)', 'Despedida (Misa de Difuntos)', lang),
      fr: L(
        '[Rubrique] Aux Messes des Défunts, on ne dit pas Ite, missa est, et l’on ne donne pas la Bénédiction finale.\n℣. Qu’ils reposent en paix.\n℟. Ainsi soit-il.\n[Rubrique] Le prêtre récite Placeat tibi, sancta Trinitas, baise l’autel et se retire (pas de Bénédiction ni de Dernier Évangile lorsque suit l’Absoute).',
        '[Rubric] In Requiem Masses, Ite, missa est and the Final Blessing are omitted.\n℣. May they rest in peace.\n℟. Amen.\n[Rubric] The priest recites Placeat tibi, sancta Trinitas, kisses the altar and withdraws without imparting the Blessing.',
        '[Rúbrica] En las Misas de Difuntos se omiten el Ite, missa est y la Bendición final.\n℣. Descansen en paz.\n℟. Amén.\n[Rúbrica] El sacerdote reza el Placeat tibi, sancta Trinitas, besa el altar y se retira sin dar la Bendición.',
        lang
      ),
      la: '[Rubrica] In Missis Defunctorum non dicitur Ite, missa est, nec datur Benedictio.\n℣. Requiéscant in pace.\n℟. Amen.\n[Rubrica] Sacerdos dicit Placeat tibi, sancta Trínitas, osculatur Altare, et sine Benedictione recedit.'
    });
  } else {
    pushOrdo('conclusion');
  }

  // 15. Prières léonines après la Messe basse (omises aux Messes des Défunts chantées / solennelles)
  if (!isRequiem) {
    pushOrdo('leonines', null, { collapsible: true });
  }

  return flow;
}

/**
 * Fusionne les Lectures & Prières de la Forme ordinaire (1970) DANS l'Ordinaire 1970.
 */
export function buildContinuousOrdinary1970Mass({ ordo1970, properSections = [], entry = /** @type {Record<string, unknown>} */ ({}), massObj = null, dateIso = '', lang = getLanguage() }) {
  if (!ordo1970?.sections?.length || !properSections.length) {
    return properSections.map((s) => ({ ...s, kind: 'proper' }));
  }
  // Cas liturgiques SANS Messe / SANS Prière eucharistique en Forme ordinaire :
  // Samedi Saint (silence), Vendredi Saint (Célébration de la Passion), et Procession seule des Rameaux
  const combinedTitle = `${entry?.t || ''} ${entry?.d || ''} ${massObj?.n || ''}`;
  const isGoodFriday = /vendredi saint|passion du seigneur|good friday|viernes santo|passione/i.test(combinedTitle);
  const isPalmProcessionOnly = /procession des rameaux|palm procession|procesión de ramos/i.test(massObj?.n || '');
  if (properSections.some((s) => s.id === 'samedi-saint-silence') || isGoodFriday || isPalmProcessionOnly) {
    return properSections.map((s) => ({ ...s, kind: 'proper' }));
  }

  const cues = getGloriaCredoRubricCues1970(entry, dateIso, lang);
  const getSec = (id) => ordo1970.sections.find((s) => s.id === id);
  const toEntry = (s, extra = {}) => ({
    id: `ordo70-${s.id}`,
    kind: 'ordinary',
    label: s.label?.[lang] || s.label?.fr || s.id,
    fr: s[lang] || s.fr || s.la,
    la: s.la || s.fr,
    ...extra
  });

  const collecte = properSections.find((s) => s.id === 'collecte');
  const postcomm = properSections.find((s) => s.id === 'postcommunion');
  const aelfNotice = properSections.find((s) => s.id === 'ord-orations-notice');
  const readings = properSections.filter((s) => s.id !== 'collecte' && s.id !== 'postcommunion' && s.id !== 'ord-orations-notice');

  const flow = [];
  const opening = getSec('opening');
  const gloria = getSec('gloria');
  const credo = getSec('credo');
  const offertory = getSec('offertory');
  const prefSanctus = getSec('preface-sanctus');
  const ep = getSec('eucharistic-prayer');
  const comm = getSec('communion');
  const concl = getSec('concluding');

  if (opening) flow.push(toEntry(opening));
  if (gloria) {
    if (cues.gloriaSaid) {
      flow.push(toEntry(gloria, { rubricCue: cues.gloriaCue, cueActive: true }));
    } else {
      flow.push({
        id: 'ordo70-gloria',
        kind: 'ordinary',
        label: gloria.label?.[lang] || gloria.label?.fr || 'Gloria',
        omitted: true,
        rubricCue: cues.gloriaCue,
        cueActive: false,
        fr: L(
          '[Rubrique] Le Gloire à Dieu (Gloria) est omis aujourd’hui.',
          '[Rubric] The Gloria is omitted today.',
          '[Rúbrica] El Gloria se omite hoy.',
          lang
        ),
        la: '[Rubrica] Gloria in excelsis Deo hodie non dicitur.'
      });
    }
  }
  if (collecte) flow.push({ ...collecte, kind: 'proper' });
  else if (aelfNotice) flow.push({ ...aelfNotice, kind: 'ordinary', isNotice: true });
  for (const r of readings) flow.push({ ...r, kind: 'proper' });
  if (credo) {
    if (cues.credoSaid) {
      flow.push(toEntry(credo, { rubricCue: cues.credoCue, cueActive: true }));
    } else {
      flow.push({
        id: 'ordo70-credo',
        kind: 'ordinary',
        label: credo.label?.[lang] || credo.label?.fr || 'Credo',
        omitted: true,
        rubricCue: cues.credoCue,
        cueActive: false,
        fr: L(
          '[Rubrique] La Profession de foi (Credo) est omise en semaine ordinaire.',
          '[Rubric] The Creed is omitted on ordinary weekdays.',
          '[Rúbrica] El Credo se omite en ferias ordinarias.',
          lang
        ),
        la: '[Rubrica] Credo hodie non dicitur.'
      });
    }
  }
  if (offertory) flow.push(toEntry(offertory));
  if (prefSanctus) flow.push(toEntry(prefSanctus));
  if (ep) flow.push(toEntry(ep));
  if (comm) flow.push(toEntry(comm));
  if (postcomm) flow.push({ ...postcomm, kind: 'proper' });
  if (concl) flow.push(toEntry(concl));

  return flow;
}
