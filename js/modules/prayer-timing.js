/* =========================================================
   ACCOMPAGNEMENTS ADAPTATIFS PAR DURÉE (BASE ARDOR GARANTIE)
   - Défaut : 15 min
   - 9 durées sélectionnables : 5, 10, 15, 20, 30, 45, 60, 90 (1h30), 120 (2h)
   - Garantit à chaque durée au minimum les 5 piliers ARDOR :
     Adoration, Repentir, Demande, Offrande, Remerciement
   - Module pur, zéro innerHTML, trilingue FR / EN / ES
   ========================================================= */

import { L, getLanguage } from '../i18n.js';

export const DEFAULT_GUIDE_MINUTES = 15;
export const SELECTABLE_DURATIONS = Object.freeze([5, 10, 15, 20, 30, 45, 60, 90, 120]);

export function formatDurationLabel(minutes) {
  const m = Number(minutes) || DEFAULT_GUIDE_MINUTES;
  if (m === 60) return '60 min';
  if (m === 90) return '1h30';
  if (m === 120) return '2h';
  return `${m} min`;
}

function formatCue(minutes) {
  const m = Math.max(1, Math.round(minutes));
  if (m >= 60 && m % 60 === 0) return `${m / 60} h`;
  return `${m} min`;
}

function classifyBand(minutes) {
  if (minutes <= 10) return 'short';
  if (minutes <= 20) return 'daily';
  if (minutes <= 45) return 'deep';
  return 'long';
}

const ARDOR_PILLARS = [
  {
    id: 'adoration',
    matchRe: /ador|louang|presenc|présenc|accueil|foi|praise|worship|alabanz/i,
    title: (lang) => L('A — Adoration', 'A — Adoration', 'A — Adoración', lang),
    guidance: (lang) => L(
      'Reconnaissez la grandeur et la tendresse de Dieu présent avec vous. Adorez-Le simplement : « Mon Seigneur et mon Dieu, je vous adore. »',
      'Acknowledge God’s greatness and tenderness present with you. Adore Him simply: “My Lord and my God, I adore You.”',
      'Reconoce la grandeza y ternura de Dios presente contigo. Adóralo con sencillez: «Señor mío y Dios mío, te adoro.»',
      lang
    ),
    tip: (lang) => L(
      'Un bref silence sous le regard de Dieu prépare tout le cœur.',
      'A brief silence under God’s gaze disposes the whole heart.',
      'Un breve silencio bajo la mirada de Dios dispone todo el corazón.',
      lang
    )
  },
  {
    id: 'repentir',
    matchRe: /repent|pardon|contrit|confess|examen|miseric|miséric|forgiv|penit|arrepent|perdón|perdon/i,
    title: (lang) => L('R — Repentir & pardon', 'R — Repentance & Forgiveness', 'R — Arrepentimiento y perdón', lang),
    guidance: (lang) => L(
      'Demandez humblement pardon au Seigneur pour vos fautes et vos manques de charité (Acte de contrition), et pardonnez de cœur à ceux qui vous ont blessé.',
      'Humbly ask the Lord to forgive your sins and lapses in charity (Act of Contrition), and forgive from the heart anyone who has hurt you.',
      'Pide humildemente perdón al Señor por tus faltas (Acto de contrición) y perdona de corazón a quienes te han herido.',
      lang
    ),
    tip: (lang) => L(
      'La miséricorde apporte la paix, jamais l’angoisse.',
      'Mercy brings peace, never anxiety.',
      'La misericordia trae paz, nunca angustia.',
      lang
    )
  },
  {
    id: 'demande',
    matchRe: /demand|intercess|supplic|intent|petition|petición|request|besoin|grâce|grace|gracias/i,
    title: (lang) => L('D — Demande & intercession', 'D — Petition & Intercession', 'D — Petición e intercesión', lang),
    guidance: (lang) => L(
      'Demandez d’abord la grâce dont vous avez besoin aujourd’hui, puis confiez vos proches, les malades, l’Église et le monde au Père.',
      'Ask first for the grace you need today, then entrust your loved ones, the sick, the Church, and the world to the Father.',
      'Pide primero la gracia que necesitas hoy y confía al Padre a tus seres queridos, a los enfermos, a la Iglesia y al mundo.',
      lang
    ),
    tip: (lang) => L(
      'Concluez comme le Christ : « Non pas ma volonté, mais la vôtre. »',
      'Conclude with Christ: “Not my will, but Yours be done.”',
      'Concluye con Cristo: «No se haga mi voluntad, sino la tuya.»',
      lang
    )
  },
  {
    id: 'offrande',
    matchRe: /offrand|offrir|abandon|consecr|consécr|remett|envoi|offer|surrender|ofrend|entreg/i,
    title: (lang) => L('O — Offrande', 'O — Offering', 'O — Ofrenda', lang),
    guidance: (lang) => L(
      'Remettez entièrement à Dieu vos joies, vos efforts, vos travaux et vos croix, en les unissant à l’offrande du Christ sur la Croix.',
      'Place your joys, efforts, work, and crosses entirely into God’s hands, uniting them with Christ’s offering on the Cross.',
      'Entrega totalmente a Dios tus alegrías, trabajos y cruces, uniéndolos a la ofrenda de Cristo en la Cruz.',
      lang
    ),
    tip: (lang) => L(
      'Offrir transforme même les tâches humbles en prière.',
      'Offering turns even humble daily duties into prayer.',
      'Ofrecer transforma incluso las tareas sencillas en oración.',
      lang
    )
  },
  {
    id: 'remerciement',
    matchRe: /remerci|grâce|grace|gratit|action de gr|thanksgiv|louer|agradec|gracias/i,
    title: (lang) => L('R — Remerciement', 'R — Thanksgiving', 'R — Acción de gracias', lang),
    guidance: (lang) => L(
      'Nommez deux ou trois bienfaits précis reçus de Dieu et rendez grâce de tout cœur avant de repartir en paix.',
      'Name two or three concrete gifts received from God and give thanks with your whole heart before going forth in peace.',
      'Nombra dos o tres dones concretos recibidos de Dios y da gracias de corazón antes de seguir en paz.',
      lang
    ),
    tip: (lang) => L(
      'Terminer par la gratitude ancre l’âme dans l’espérance.',
      'Closing with gratitude anchors the soul in hope.',
      'Cerrar con gratitud ancla el alma en la esperanza.',
      lang
    )
  }
];

function bandCoachingNote(band, minutes, lang) {
  if (band === 'short') {
    return L(
      `Format court (${formatDurationLabel(minutes)}) : allez à l’essentiel avec un cœur sincère — une phrase vraie par temps ARDOR suffit pleinement.`,
      `Short format (${formatDurationLabel(minutes)}): stay with what matters most — one sincere sentence for each ARDOR step is enough.`,
      `Formato breve (${formatDurationLabel(minutes)}): ve a lo esencial con corazón sincero; una frase verdadera por paso ARDOR basta.`,
      lang
    );
  }
  if (band === 'daily') {
    return L(
      `Format quotidien (${formatDurationLabel(minutes)}) : un rythme équilibré qui laisse respirer chaque temps de la base ARDOR sans précipitation.`,
      `Daily format (${formatDurationLabel(minutes)}): a balanced rhythm letting each ARDOR movement breathe without haste.`,
      `Formato diario (${formatDurationLabel(minutes)}): un ritmo equilibrado que deja respirar cada paso ARDOR sin prisa.`,
      lang
    );
  }
  if (band === 'deep') {
    return L(
      `Format approfondi (${formatDurationLabel(minutes)}) : prenez le temps de savourer la Parole de Dieu et de garder quelques minutes de silence paisible entre les étapes ARDOR.`,
      `Deep format (${formatDurationLabel(minutes)}): take time to savor Scripture and hold quiet minutes of stillness between the ARDOR movements.`,
      `Formato profundo (${formatDurationLabel(minutes)}): saborea la Palabra de Dios y guarda minutos de silencio sereno entre los pasos ARDOR.`,
      lang
    );
  }
  return L(
    `Format long (${formatDurationLabel(minutes)}) : alternez lecture lente, silence contemplatif, changement de posture si besoin (assis, à genoux, debout), intercession élargie et action de grâces — toujours porté par la trame ARDOR.`,
    `Extended format (${formatDurationLabel(minutes)}): alternate slow reading, contemplative silence, gentle posture shifts (seated, kneeling, standing), broad intercession, and thanksgiving — carried throughout by ARDOR.`,
    `Formato largo (${formatDurationLabel(minutes)}): alterna lectura pausada, silencio contemplativo, cambio suave de postura si ayuda, intercesión amplia y acción de gracias — siempre guiado por ARDOR.`,
    lang
  );
}

function stepBandExtra(band, lang) {
  if (band === 'short') {
    return L(
      'Une phrase lente et attentive suffit pour ce temps.',
      'One slow, attentive sentence is enough here.',
      'Una frase lenta y atenta basta para este paso.',
      lang
    );
  }
  if (band === 'daily') return '';
  if (band === 'deep') {
    return L(
      'Prolongez par 1 à 2 minutes de silence attentif devant le Seigneur.',
      'Linger for 1–2 quiet minutes before the Lord.',
      'Permanece 1 o 2 minutos en silencio atento ante el Señor.',
      lang
    );
  }
  return L(
    'Appuyez-vous sur un psaume ou un passage d’Évangile, puis laissez reposer votre cœur en silence sans vous presser.',
    'Rest on a psalm or Gospel passage, then let your heart dwell quietly without rushing.',
    'Apóyate en un salmo o pasaje del Evangelio y deja descansar tu corazón en silencio sin prisa.',
    lang
  );
}

function distributeMinutesExact(count, totalMinutes) {
  const safeCount = Math.max(1, count);
  const safeTotal = Math.max(safeCount, Math.round(totalMinutes));
  const base = Math.floor(safeTotal / safeCount);
  let rem = safeTotal - base * safeCount;
  const out = new Array(safeCount).fill(base);
  // Priorise légèrement les étapes centrales (méditation / demande / cœur de l'oraison)
  const mid = Math.floor(safeCount / 2);
  let offset = 0;
  while (rem > 0) {
    const idx = (mid + (offset % 2 === 0 ? Math.floor(offset / 2) : -Math.ceil(offset / 2)) + safeCount) % safeCount;
    out[idx] += 1;
    rem -= 1;
    offset += 1;
  }
  return out;
}

/**
 * Construit un parcours chronométré exact pour un guide et une durée choisie.
 * Garantit toujours la présence minimale des 5 piliers ARDOR.
 */
export function buildTimedGuidePlan(guide, requestedMinutes = DEFAULT_GUIDE_MINUTES, lang = getLanguage()) {
  const totalMinutes = SELECTABLE_DURATIONS.includes(Number(requestedMinutes))
    ? Number(requestedMinutes)
    : DEFAULT_GUIDE_MINUTES;
  const band = classifyBand(totalMinutes);
  const baseSteps = Array.isArray(guide?.steps) ? guide.steps.map((s) => ({ ...s, injectedArdor: false })) : [];

  // En format très court (5 min), on assure les 5 piliers ARDOR de façon concise
  let steps;
  if (totalMinutes <= 5) {
    const matchedPillars = [];
    for (const pillar of ARDOR_PILLARS) {
      const existing = baseSteps.find((st) => pillar.matchRe.test(`${st.title || ''} ${st.guidance || ''}`));
      if (existing) {
        matchedPillars.push({ ...existing, ardorPillar: pillar.id });
      } else {
        matchedPillars.push({
          title: pillar.title(lang),
          guidance: pillar.guidance(lang),
          tip: pillar.tip(lang),
          injectedArdor: true,
          ardorPillar: pillar.id
        });
      }
    }
    steps = matchedPillars;
  } else {
    steps = baseSteps.slice();
    // Vérifie que les 5 piliers ARDOR sont couverts ; ajoute proprement tout pilier manquant
    const haystack = steps.map((s) => `${s.title || ''} ${s.guidance || ''}`).join(' ');
    for (const pillar of ARDOR_PILLARS) {
      if (!pillar.matchRe.test(haystack)) {
        steps.push({
          title: pillar.title(lang),
          guidance: pillar.guidance(lang),
          tip: pillar.tip(lang),
          injectedArdor: true,
          ardorPillar: pillar.id
        });
      }
    }
    // En format long (>= 60 min), ajoute un vrai temps de pause silencieuse / Lectio
    if (totalMinutes >= 60 && steps.length < 7) {
      steps.splice(Math.min(3, steps.length), 0, {
        title: L('Temps de silence contemplatif & Lectio Divina', 'Contemplative Silence & Lectio Divina', 'Silencio contemplativo y Lectio Divina', lang),
        guidance: L(
          'Relisez lentement l’Évangile du jour ou un psaume. Laissez reposer l’esprit et demeurez simplement sous le regard du Seigneur.',
          'Slowly reread the day’s Gospel or a psalm. Let the mind rest and simply remain under the Lord’s gaze.',
          'Relee despacio el Evangelio del día o un salmo. Deja descansar la mente y permanece bajo la mirada del Señor.',
          lang
        ),
        tip: L(
          'En cas de fatigue, changez doucement de posture ou priez un chapelet.',
          'If fatigued, gently shift posture or pray a decade of the Rosary.',
          'Si llega el cansancio, cambia suavemente de postura o reza un misterio del Rosario.',
          lang
        ),
        injectedArdor: true,
        ardorPillar: 'silence'
      });
    }
  }

  const minsList = distributeMinutesExact(steps.length, totalMinutes);
  const extra = stepBandExtra(band, lang);
  const timedSteps = steps.map((st, idx) => ({
    ...st,
    minutes: minsList[idx],
    timeCue: formatCue(minsList[idx]),
    bandNote: extra
  }));

  const sumMinutes = timedSteps.reduce((acc, s) => acc + s.minutes, 0);
  return {
    minutes: totalMinutes,
    durationLabel: formatDurationLabel(totalMinutes),
    band,
    summaryNote: bandCoachingNote(band, totalMinutes, lang),
    sumMinutes,
    steps: timedSteps
  };
}
