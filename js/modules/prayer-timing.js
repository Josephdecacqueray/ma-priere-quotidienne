/* =========================================================
   ACCOMPAGNEMENTS ADAPTATIFS PAR DURÉE (VRAI ARDOR GARANTI)
   - Défaut : 15 min
   - 9 durées sélectionnables : 5, 10, 15, 20, 30, 45, 60, 90 (1h30), 120 (2h)
   - Garantit à chaque durée EXACTEMENT les 5 piliers ARDOR sans doublon :
     A — Adorer
     R — Remercier
     D — Demander (pardon et grâces)
     O — Offrir
     R — Résolution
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
    id: 'adorer',
    matchRe: /\bador|louang|présenc|presenc|praise|worship|alabanz/i,
    title: (lang) => L('A — Adorer', 'A — Adore', 'A — Adorar', lang),
    guidance: (lang) => L(
      'Reconnaissez la grandeur et la tendresse de Dieu présent avec vous. Adorez-Le simplement : « Mon Seigneur et mon Dieu, je vous adore, je crois en vous et je vous aime par-dessus toutes choses. »',
      'Acknowledge God’s greatness and tenderness present with you. Adore Him simply: “My Lord and my God, I adore You, I believe in You, and I love You above all things.”',
      'Reconoce la grandeza y ternura de Dios presente contigo. Adóralo con sencillez: «Señor mío y Dios mío, te adoro, creo en ti y te amo sobre todas las cosas.»',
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
    id: 'remercier',
    matchRe: /remerci|action de gr|gratit|thanksgiv|give thanks|agradec/i,
    title: (lang) => L('R — Remercier', 'R — Give Thanks', 'R — Agradecer', lang),
    guidance: (lang) => L(
      'Nommez deux ou trois bienfaits précis reçus de Dieu (la foi, la vie, une rencontre, un secours discret) et rendez grâce de tout cœur.',
      'Name two or three concrete gifts received from God (faith, life, a loved one, a quiet grace) and give thanks with your whole heart.',
      'Nombra dos o tres dones concretos recibidos de Dios (la fe, la vida, un ser querido, una ayuda discreta) y da gracias de corazón.',
      lang
    ),
    tip: (lang) => L(
      'La gratitude ouvre le cœur à la confiance et chasse l’inquiétude.',
      'Gratitude opens the heart to trust and drives away anxiety.',
      'La gratitud abre el corazón a la confianza y aleja la inquietud.',
      lang
    )
  },
  {
    id: 'demander',
    matchRe: /demand|pardon|contrit|confess|intercess|supplic|intent|petition|petici|perd[oó]n|forgiv|\bask\b|pedir/i,
    title: (lang) => L('D — Demander (pardon et grâces)', 'D — Ask (Forgiveness & Graces)', 'D — Pedir (perdón y gracias)', lang),
    guidance: (lang) => L(
      'Demandez d’abord humblement pardon pour vos fautes et manques de charité (Acte de contrition), puis demandez les grâces nécessaires et intercédez pour vos proches, les malades, l’Église et le monde.',
      'First ask humbly for forgiveness for your sins and lapses in charity (Act of Contrition), then ask for the graces you need and intercede for your loved ones, the sick, the Church, and the world.',
      'Pide primero humildemente perdón por tus faltas (Acto de contrición), luego pide las gracias que necesitas e intercede por tus seres queridos, los enfermos, la Iglesia y el mundo.',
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
    id: 'offrir',
    matchRe: /offrand|offrir|abandon|cons[ée]cr|remett|\boffer\b|surrender|ofrend|entreg/i,
    title: (lang) => L('O — Offrir', 'O — Offer', 'O — Ofrecer', lang),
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
    id: 'resolution',
    matchRe: /r[ée]solut|prop[óo]sit|engagement|geste concret|concrete resolution|concrete step|gesto concreto/i,
    title: (lang) => L('R — Résolution', 'R — Resolution', 'R — Propósito', lang),
    guidance: (lang) => L(
      'Choisissez une seule résolution modeste, précise et réalisable pour les heures qui viennent (un geste de patience, de silence, de vérité ou de service), puis concluez par un signe de croix posé.',
      'Choose one modest, concrete, achievable resolution for the coming hours (an act of patience, silence, truth, or service), then close with a peaceful Sign of the Cross.',
      'Elige un solo propósito humilde, concreto y realizable para las próximas horas (un gesto de paciencia, silencio, verdad o servicio) y concluye con una señal de la cruz pausada.',
      lang
    ),
    tip: (lang) => L(
      'Mieux vaut un tout petit pas fidèle que dix grands projets oubliés.',
      'One small faithful step is better than ten grand plans forgotten.',
      'Más vale un pequeño paso fiel que diez grandes proyectos olvidados.',
      lang
    )
  }
];

function bandCoachingNote(band, minutes, lang) {
  if (band === 'short') {
    return L(
      `Format court (${formatDurationLabel(minutes)}) : les 5 étapes ARDOR (Adorer, Remercier, Demander pardon & grâces, Offrir, Résolution) — une phrase sincère par étape suffit.`,
      `Short format (${formatDurationLabel(minutes)}): all 5 ARDOR steps (Adore, Give Thanks, Ask for forgiveness & graces, Offer, Resolution) — one sincere sentence per step is enough.`,
      `Formato breve (${formatDurationLabel(minutes)}): los 5 pasos ARDOR (Adorar, Agradecer, Pedir perdón y gracias, Ofrecer, Propósito) — una frase sincera por paso basta.`,
      lang
    );
  }
  if (band === 'daily') {
    return L(
      `Format quotidien (${formatDurationLabel(minutes)}) : un rythme équilibré qui laisse respirer chaque étape ARDOR (Adorer, Remercier, Demander, Offrir, Résolution).`,
      `Daily format (${formatDurationLabel(minutes)}): a balanced rhythm letting every ARDOR step breathe (Adore, Give Thanks, Ask, Offer, Resolution).`,
      `Formato diario (${formatDurationLabel(minutes)}): un ritmo equilibrado que deja respirar cada paso ARDOR (Adorar, Agradecer, Pedir, Ofrecer, Propósito).`,
      lang
    );
  }
  if (band === 'deep') {
    return L(
      `Format approfondi (${formatDurationLabel(minutes)}) : prenez le temps de savourer la Parole de Dieu et de garder quelques minutes de silence paisible entre les étapes ARDOR.`,
      `Deep format (${formatDurationLabel(minutes)}): take time to savor Scripture and hold quiet minutes of stillness between the ARDOR steps.`,
      `Formato profundo (${formatDurationLabel(minutes)}): saborea la Palabra de Dios y guarda minutos de silencio sereno entre los pasos ARDOR.`,
      lang
    );
  }
  return L(
    `Format long (${formatDurationLabel(minutes)}) : alternez lecture lente, silence contemplatif, changement de posture si besoin (assis, à genoux, debout) et intercession élargie — toujours porté par ARDOR.`,
    `Extended format (${formatDurationLabel(minutes)}): alternate slow reading, contemplative silence, gentle posture shifts (seated, kneeling, standing), and broad intercession — carried throughout by ARDOR.`,
    `Formato largo (${formatDurationLabel(minutes)}): alterna lectura pausada, silencio contemplativo, cambio suave de postura si ayuda e intercesión amplia — siempre guiado por ARDOR.`,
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
 * Identifie si une étape correspond déjà à un pilier ARDOR (priorité au titre explicite).
 */
function findMatchingUnusedStep(baseSteps, pillar, usedIndices) {
  // 1) Correspondance stricte dans le titre (prioritaire)
  for (let i = 0; i < baseSteps.length; i += 1) {
    if (usedIndices.has(i)) continue;
    const title = String(baseSteps[i].title || '');
    if (pillar.matchRe.test(title)) return i;
  }
  // 2) Sinon correspondance dans le texte de guidance
  for (let i = 0; i < baseSteps.length; i += 1) {
    if (usedIndices.has(i)) continue;
    const combined = `${baseSteps[i].title || ''} ${baseSteps[i].guidance || ''}`;
    if (pillar.matchRe.test(combined)) return i;
  }
  return -1;
}

/**
 * Construit un parcours chronométré exact pour un guide et une durée choisie.
 * Garantit toujours les 5 vrais piliers ARDOR sans AUCUN doublon :
 *   Adorer · Remercier · Demander (pardon & grâces) · Offrir · Résolution
 */
export function buildTimedGuidePlan(guide, requestedMinutes = DEFAULT_GUIDE_MINUTES, lang = getLanguage()) {
  const totalMinutes = SELECTABLE_DURATIONS.includes(Number(requestedMinutes))
    ? Number(requestedMinutes)
    : DEFAULT_GUIDE_MINUTES;
  const band = classifyBand(totalMinutes);
  const baseSteps = Array.isArray(guide?.steps) ? guide.steps.map((s) => ({ ...s, injectedArdor: false })) : [];

  let steps;
  if (totalMinutes <= 5) {
    // En 5 min : EXACTEMENT 5 étapes A · R · D · O · R dans l'ordre exact, zéro doublon !
    const used = new Set();
    steps = ARDOR_PILLARS.map((pillar) => {
      const idx = findMatchingUnusedStep(baseSteps, pillar, used);
      if (idx >= 0) {
        used.add(idx);
        return {
          ...baseSteps[idx],
          ardorPillar: pillar.id
        };
      }
      return {
        title: pillar.title(lang),
        guidance: pillar.guidance(lang),
        tip: pillar.tip(lang),
        injectedArdor: true,
        ardorPillar: pillar.id
      };
    });
  } else {
    // Au-delà de 5 min : conserve toutes les étapes du guide, vérifie chaque pilier ARDOR
    // sur des étapes STRICTEMENT DISTINCTES, puis injecte tout pilier manquant à sa place logique.
    steps = baseSteps.slice();
    const used = new Set();
    const matchedOrder = [];
    for (const pillar of ARDOR_PILLARS) {
      const idx = findMatchingUnusedStep(steps, pillar, used);
      if (idx >= 0) {
        used.add(idx);
        matchedOrder.push({ pillar, found: true, idx });
      } else {
        matchedOrder.push({ pillar, found: false, idx: -1 });
      }
    }
    const missing = matchedOrder.filter((m) => !m.found);
    for (const m of missing) {
      const newStep = {
        title: m.pillar.title(lang),
        guidance: m.pillar.guidance(lang),
        tip: m.pillar.tip(lang),
        injectedArdor: true,
        ardorPillar: m.pillar.id
      };
      if (m.pillar.id === 'adorer') {
        steps.unshift(newStep);
      } else if (m.pillar.id === 'resolution') {
        steps.push(newStep);
      } else {
        steps.splice(Math.max(0, steps.length - 1), 0, newStep);
      }
    }
    // En format long (>= 60 min), ajoute un vrai temps de silence contemplatif / Lectio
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
          'En cas de fatigue, changez doucement de posture ou priez une dizaine de chapelet.',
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
