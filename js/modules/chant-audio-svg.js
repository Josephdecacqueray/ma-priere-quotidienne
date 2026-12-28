/* =========================================================
   MOTEUR VECTORIEL SVG & AUDIO LITURGIQUE (v18)
   - Parseur GABC Solesmes complet (barres en cours de mélisme, custos muet,
     transposition globale cohérente sans saut d'octave, coupure de longs mélismes)
   - Rendu SVG polyphonique multi-portées continu :
     · Clés vectorielles SVG pures (Sol, Sol 8va, Fa — zéro tofu Unicode)
     · Armures (♯ / ♭), chiffrages de mesure, altérations par mesure exactes
     · Alignement mathématique exact barres de mesure / notes / curseur / clic
     · Points d'augmentation, doubles croches, liaisons inter-mesures, anti-collision paroles
     · Rendu paresseux (IntersectionObserver) pour les œuvres de 100–500 mesures
     · Défilement automatique respectueux (pause sur scroll manuel + reprise 1 clic)
   - Moteur Web Audio haute fidélité sans clic, sans saturation, iOS Safari-safe :
     · Enveloppes ADSR propres (envGain initialisé à 0.0001, zéro pop/blast)
     · Tempo BPM fluide en direct sans couper les notes tenues
     · Rebouclage propre + fin de réverbération cathédrale préservée
   - 100 % DOM / SVG pur (zéro innerHTML, zéro CDN, 100 % hors ligne)
   ========================================================= */

import { AUDIO_TIMBRE_KEY, AUDIO_TIMBRES, getSavedAudioTimbre, saveAudioTimbre } from '../audio-prefs.js';
import { L, t } from '../i18n.js';
import {
  BRAVURA_UNITS_PER_SPACE,
  BRAVURA_GLYPHS,
  SOLESMES_UNITS_PER_STEP,
  SOLESMES_GLYPHS
} from './chant-glyphs.js';
export { AUDIO_TIMBRE_KEY, AUDIO_TIMBRES, getSavedAudioTimbre, saveAudioTimbre };

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) n.setAttribute(k, String(v));
  }
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

/* =========================================================
   1. PARSEUR GABC -> TOKENS HORODATÉS (SVG + AUDIO SYNCHRONISÉS)
   ========================================================= */
const GABC_STEP = {
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7, i: 8, j: 9, k: 10, l: 11, m: 12
};
const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

function diatonicStepToMidiRaw(step, clefType, clefLine, bFlatActive) {
  // Convention officielle Gregorio GABC : ligne 1 = d (3), ligne 2 = f (5), ligne 3 = h (7), ligne 4 = j (9)
  const clefStep = clefLine * 2 + 1;
  const clefDegree = clefType === 'f' ? -4 : 0;
  const degFromC4 = clefDegree + (step - clefStep);
  const octShift = Math.floor(degFromC4 / 7);
  const scaleIdx = ((degFromC4 % 7) + 7) % 7;
  let midi = 60 + octShift * 12 + MAJOR_SEMITONES[scaleIdx];
  if (scaleIdx === 6 && bFlatActive) midi -= 1;
  return midi;
}

function cleanSyllableText(raw) {
  return String(raw || '')
    .replace(/<sp>V\/<\/sp>/gi, '℣.')
    .replace(/<sp>R\/<\/sp>/gi, '℟.')
    .replace(/<sp>A\/<\/sp>/gi, 'Ant.')
    .replace(/<sp>'?ae<\/sp>/gi, 'æ')
    .replace(/<sp>'?oe<\/sp>/gi, 'œ')
    .replace(/<[^>]+>/g, '')
    .replace(/\{|\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function barPauseBeats(barStr) {
  if (barStr === '`') return 0.22;
  if (barStr === '::') return 1.35;
  if (barStr === ':') return 0.95;
  if (barStr === ';') return 0.65;
  return 0.35;
}

/**
 * Supprime proprement les attributs Gregorio entre crochets [oh:h], [ll:1], [cs:...]
 * avant l'analyse des hauteurs, afin qu'aucune lettre interne ne soit interprétée en note.
 */
function stripGregorioAttributes(gabcCode) {
  return String(gabcCode || '').replace(/\[[^\]]*\]/g, '');
}

export function parseGabc(gabcBody) {
  const rawStr = String(gabcBody || '');
  const sepIdx = rawStr.indexOf('%%');
  const body = sepIdx >= 0 ? rawStr.slice(sepIdx + 2) : rawStr;

  const tokens = [];
  let clefType = 'c';
  let clefLine = 4;
  let globalBFlat = false;
  let localBFlat = false;
  let beat = 0;

  const re = /([^(]*)\(([^)]*)\)/g;
  let m;
  let prevWasSyllable = false;

  while ((m = re.exec(body)) !== null) {
    const rawText = m[1] || '';
    const code = stripGregorioAttributes(m[2] || '').trim();
    const startsNewWord = !prevWasSyllable || /^\s/.test(rawText) || /^[*†℣℟]/.test(rawText.trim());
    const syl = cleanSyllableText(rawText);

    // Règle Solesmes : un bémol accidentel expire en début de nouveau mot (comme aux barres)
    if (startsNewWord) {
      localBFlat = globalBFlat;
    }

    if (!code) {
      if (syl) {
        tokens.push({ type: 'syllable', syl, notes: [], clefType, clefLine, bFlat: globalBFlat, wordStart: startsNewWord, beatStart: beat, beatEnd: beat });
        prevWasSyllable = !/[,;:.?!*]$/.test(syl);
      }
      continue;
    }

    const clefMatch = code.match(/^([cf])(b)?([1-4])$/);
    if (clefMatch) {
      clefType = clefMatch[1];
      globalBFlat = Boolean(clefMatch[2]);
      localBFlat = globalBFlat;
      clefLine = Number(clefMatch[3]);
      tokens.push({ type: 'clef', clefType, clefLine, bFlat: globalBFlat, syl: '' });
      prevWasSyllable = false;
      continue;
    }

    if (/^[zZ][0+-]?$/.test(code)) {
      if (syl) {
        tokens.push({ type: 'syllable', syl, notes: [], clefType, clefLine, bFlat: globalBFlat, wordStart: startsNewWord, beatStart: beat, beatEnd: beat });
      }
      prevWasSyllable = false;
      continue;
    }

    if (/^[`,;:]+$/.test(code)) {
      localBFlat = globalBFlat;
      const pause = barPauseBeats(code);
      tokens.push({ type: 'bar', bar: code, syl, beatStart: beat, beatEnd: beat + pause });
      beat += pause;
      prevWasSyllable = false;
      continue;
    }

    // Parse inline segments so mid-melisma barlines (e.g. "ghED , de/ghg") stay at their exact musical position
    let curNotes = [];
    let sylAttached = false;
    let segStartBeat = beat;
    let pendingGroupBreak = 'none';

    const flushSegment = () => {
      if (curNotes.length > 0 || (!sylAttached && syl)) {
        tokens.push({
          type: 'syllable',
          syl: !sylAttached ? syl : '',
          notes: curNotes,
          clefType,
          clefLine,
          bFlat: globalBFlat,
          wordStart: !sylAttached ? startsNewWord : false,
          beatStart: segStartBeat,
          beatEnd: beat
        });
        sylAttached = true;
        curNotes = [];
        segStartBeat = beat;
      }
    };

    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      if (ch === ' ' || ch === '\t') {
        pendingGroupBreak = 'space';
        continue;
      }
      if (ch === '/') {
        if (code[i + 1] === '/') {
          pendingGroupBreak = 'space';
          i += 1;
        } else {
          pendingGroupBreak = pendingGroupBreak === 'space' ? 'space' : 'thin';
        }
        continue;
      }
      if (ch === '!') {
        pendingGroupBreak = 'thin';
        continue;
      }
      if (ch === '`' || ch === ',' || ch === ';' || ch === ':') {
        let barStr = ch;
        if (ch !== '`') {
          while (i + 1 < code.length && (code[i + 1] === ',' || code[i + 1] === ';' || code[i + 1] === ':')) {
            barStr += code[i + 1];
            i += 1;
          }
        }
        flushSegment();
        localBFlat = globalBFlat;
        const pause = barPauseBeats(barStr);
        tokens.push({ type: 'bar', bar: barStr, syl: '', beatStart: beat, beatEnd: beat + pause });
        beat += pause;
        segStartBeat = beat;
        prevWasSyllable = false;
        pendingGroupBreak = 'none';
        continue;
      }
      if (ch === 'z' || ch === 'Z') {
        if (i + 1 < code.length && (code[i + 1] === '+' || code[i + 1] === '-' || code[i + 1] === '0')) i += 1;
        continue;
      }
      // Changement de clé inline (ex. "(z0::c3)", "(e+::c4)", "(::cb3)")
      const inlineClef = code.slice(i).match(/^([cf])(b)?([1-4])/);
      if (inlineClef && (i === 0 || /[,;:zZ0+-\s]/.test(code[i - 1]))) {
        flushSegment();
        clefType = inlineClef[1];
        globalBFlat = Boolean(inlineClef[2]);
        localBFlat = globalBFlat;
        clefLine = Number(inlineClef[3]);
        tokens.push({ type: 'clef', clefType, clefLine, bFlat: globalBFlat, syl: '' });
        i += inlineClef[0].length - 1;
        pendingGroupBreak = 'none';
        continue;
      }
      const lower = ch.toLowerCase();
      if (lower >= 'a' && lower <= 'm') {
        const step = GABC_STEP[lower];
        const isInclinatum = ch >= 'A' && ch <= 'M';
        let flat = false;
        let nat = false;
        let custos = false;
        let dotCount = 0;
        let episema = false;
        let episemaPos = 'top';
        let ictus = false;
        let quilisma = false;
        let oriscus = false;
        let liquescent = '';
        let strophicus = false;
        let virga = '';
        let cavum = false;

        while (i + 1 < code.length) {
          const nxt = code[i + 1];
          if (nxt === 'x') { flat = true; localBFlat = true; i += 1; }
          else if (nxt === 'y') { nat = true; localBFlat = false; i += 1; }
          else if (nxt === '+') { custos = true; i += 1; }
          else if (nxt === '#') { i += 1; }
          else if (nxt === '.') { dotCount += 1; i += 1; }
          else if (nxt === '_') {
            episema = true;
            i += 1;
            if (i + 1 < code.length && code[i + 1] >= '0' && code[i + 1] <= '5') {
              const d = code[i + 1];
              if (d === '0' || d === '2') episemaPos = 'bottom';
              i += 1;
            }
          }
          else if (nxt === '\'') {
            ictus = true;
            i += 1;
            if (i + 1 < code.length && (code[i + 1] === '0' || code[i + 1] === '1')) i += 1;
          }
          else if (nxt === 'w') { quilisma = true; i += 1; }
          else if (nxt === 'o' || nxt === 'O') { oriscus = true; i += 1; }
          else if (nxt === '~') { liquescent = 'dim'; i += 1; }
          else if (nxt === '<') { liquescent = 'asc'; i += 1; }
          else if (nxt === '>') { liquescent = 'desc'; i += 1; }
          else if (nxt === 's') { strophicus = true; i += 1; }
          else if (nxt === 'v') { virga = 'right'; i += 1; }
          else if (nxt === 'V') { virga = 'left'; i += 1; }
          else if (nxt === 'r' || nxt === 'R') { cavum = true; i += 1; }
          else if (nxt === '@') { i += 1; }
          else if (nxt >= '0' && nxt <= '9') { i += 1; }
          else {
            break;
          }
        }
        if (flat || nat) {
          curNotes.push({ kind: flat ? 'flat' : 'nat', step, groupBreak: pendingGroupBreak });
          pendingGroupBreak = 'none';
          continue;
        }
        if (custos) {
          // GABC guide note (custos): visual cue only, never sung in audio!
          curNotes.push({ kind: 'custos', step });
          pendingGroupBreak = 'none';
          continue;
        }
        const midi = diatonicStepToMidiRaw(step, clefType, clefLine, localBFlat);
        // Règle rythmique de Solesmes : la note précédant un quilisma est légèrement allongée (×1.25)
        if (quilisma && curNotes.length > 0) {
          const prevN = curNotes[curNotes.length - 1];
          if (prevN && prevN.kind === 'note' && !prevN.dot && prevN.dur < 1.05) {
            const extra = 0.22;
            prevN.dur += extra;
            prevN.beatEnd += extra;
            beat += extra;
          }
        }
        const dot = dotCount > 0;
        const dur = dot ? 1.7 : (episema ? 1.2 : 0.85);
        curNotes.push({
          kind: 'note',
          step,
          midi,
          inclinatum: isInclinatum,
          dot,
          dotCount,
          episema,
          episemaPos,
          ictus,
          quilisma,
          oriscus,
          liquescent,
          strophicus,
          virga,
          cavum,
          groupBreak: pendingGroupBreak,
          beatStart: beat,
          beatEnd: beat + dur,
          dur
        });
        pendingGroupBreak = 'none';
        beat += dur;
      }
    }

    flushSegment();
    if (syl) {
      prevWasSyllable = !/[,;:.?!*†:]$/.test(syl);
    }
  }

  // Whole-chant uniform transposition into a warm vocal register (around F4=65) — ZERO mid-phrase octave drops!
  const rawMidis = [];
  for (const tk of tokens) {
    if (tk.type === 'syllable') {
      for (const n of tk.notes || []) {
        if (n.kind === 'note' && Number.isFinite(n.midi)) rawMidis.push(n.midi);
      }
    }
  }
  let chantShift = 0;
  if (rawMidis.length > 0) {
    const minM = Math.min(...rawMidis);
    const maxM = Math.max(...rawMidis);
    const center = (minM + maxM) / 2;
    if (center > 70) chantShift = -12;
    else if (center < 52) chantShift = 12;
    if (maxM + chantShift > 76 && minM + chantShift - 5 >= 50) {
      chantShift -= 5;
    } else if (minM + chantShift < 53 && maxM + chantShift + 5 <= 74) {
      chantShift += 5;
    }
  }
  if (chantShift !== 0) {
    for (const tk of tokens) {
      if (tk.type === 'syllable') {
        for (const n of tk.notes || []) {
          if (n.kind === 'note') n.midi += chantShift;
        }
      }
    }
  }

  // Mark hyphen cleanly on syllables continued by the next syllable of the same word
  for (let i = 0; i < tokens.length - 1; i++) {
    const cur = /** @type {Record<string, unknown>} */ (tokens[i]);
    const nxt = /** @type {Record<string, unknown>} */ (tokens[i + 1]);
    if (cur.type === 'syllable' && cur.syl && nxt.type === 'syllable' && nxt.syl && !nxt.wordStart) {
      if (!/[-,;:.?!*†]$/.test(String(cur.syl))) {
        cur.displaySyl = `${cur.syl}-`;
      }
    }
    if (cur.type === 'syllable' && !cur.displaySyl) {
      cur.displaySyl = cur.syl || '';
    }
  }
  if (tokens.length > 0 && tokens[tokens.length - 1].type === 'syllable') {
    const lastTok = /** @type {Record<string, unknown>} */ (tokens[tokens.length - 1]);
    lastTok.displaySyl = lastTok.syl || '';
  }

  const audioNotes = [];
  for (const tk of tokens) {
    if (tk.type === 'syllable') {
      for (const n of tk.notes || []) {
        if (n.kind === 'note') audioNotes.push([n.beatStart, n.dur, n.midi]);
      }
    }
  }

  return { tokens, audioNotes, totalBeats: Math.max(1, beat), initialClef: { clefType, clefLine, bFlat: globalBFlat } };
}

export function gabcToAudioSequence(gabcBody) {
  const parsed = parseGabc(gabcBody);
  return { notes: parsed.audioNotes, totalBeats: parsed.totalBeats, parsed };
}

/* =========================================================
   2. RENDU GRÉGORIEN SOLESMES AUTHENTIQUE (EXSURGE / GRECILIAE — NIVEAU CHANT TOOLS)
   - Glyphes vectoriels authentiques Exsurge (greciliae) : DoClef, FaClef, Flat,
     Natural, PunctumQuadratum, PodatusLower/Upper, Porrectus1..4 courbes,
     PunctumInclinatum, Quilisma, Oriscus, Stropha, Liquescents, VirgaLong,
     Mora, VerticalEpisema, CustosLong/Short, Virgula
   - Mise en page d'édition Solesmes : lettrine monumentale + annotation liturgique
     en petites capitales (INTR. / VIII), source rubriquée en carmin, justification
     pleine largeur avec custos en bord droit, rubriques carmin (*, †, Ps., ℣., ℟.)
   ========================================================= */
const GREG_PART_ABBR = {
  in: 'Intr.', introitus: 'Intr.', introit: 'Intr.',
  gr: 'Grad.', graduale: 'Grad.', gradual: 'Grad.',
  al: 'All.', alleluia: 'All.',
  tr: 'Tract.', tractus: 'Tract.',
  of: 'Off.', offertorium: 'Off.', offertory: 'Off.',
  co: 'Comm.', communio: 'Comm.', communion: 'Comm.',
  ky: 'Kyr.', kyrie: 'Kyr.',
  gl: 'Glor.', gloria: 'Glor.',
  cr: 'Cred.', credo: 'Cred.',
  sa: 'Sanc.', sanctus: 'Sanc.',
  ag: 'Agn.', agnus: 'Agn.',
  hy: 'Hymn.', hymnus: 'Hymn.', hymn: 'Hymn.',
  an: 'Ant.', antiphona: 'Ant.', antiphon: 'Ant.',
  re: 'Resp.', responsorium: 'Resp.',
  se: 'Seq.', sequentia: 'Seq.', sequencia: 'Seq.',
  ps: 'Ps.', psalmus: 'Ps.',
  it: 'Ite.', or: 'Or.', va: 'Cant.'
};

function formatGregorianPartAbbr(part, category) {
  const raw = String(part || '').trim().toLowerCase();
  if (GREG_PART_ABBR[raw]) return GREG_PART_ABBR[raw];
  const cat = String(category || '').trim().toLowerCase();
  if (cat.includes('kyriale')) return 'Kyr.';
  if (cat.includes('hymn')) return 'Hymn.';
  if (cat.includes('antien') || cat.includes('antiph')) return 'Ant.';
  if (cat.includes('psalm') || cat.includes('ton')) return 'Ps.';
  if (cat.includes('séquen') || cat.includes('sequen')) return 'Seq.';
  if (cat.includes('intro')) return 'Intr.';
  if (cat.includes('grad')) return 'Grad.';
  if (cat.includes('all')) return 'All.';
  if (cat.includes('offert')) return 'Off.';
  if (cat.includes('commun')) return 'Comm.';
  return '';
}

function formatGregorianModeRoman(mode) {
  const m = String(mode || '').trim().toLowerCase();
  if (!m) return '';
  const map = {
    '1': 'I', '2': 'II', '3': 'III', '4': 'IV',
    '5': 'V', '6': 'VI', '7': 'VII', '8': 'VIII',
    i: 'I', ii: 'II', iii: 'III', iv: 'IV',
    v: 'V', vi: 'VI', vii: 'VII', viii: 'VIII',
    p: 'PER.', per: 'PER.', peregrinus: 'PER.', irreg: 'IRR.'
  };
  if (map[m]) return map[m];
  const dig = m.match(/^([1-8])/);
  return dig ? map[dig[1]] : m.toUpperCase().slice(0, 5);
}

function drawSolesmesGlyph(parent, key, x, y, scale, extraAttrs = {}) {
  const g = SOLESMES_GLYPHS[key];
  if (!g) return null;
  const attrs = {
    d: g.d,
    transform: `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)})`,
    ...extraAttrs
  };
  if (key === 'PunctumCavum' && !attrs['fill-rule']) {
    attrs['fill-rule'] = 'evenodd';
  }
  const el = svgEl('path', attrs);
  parent.appendChild(el);
  return el;
}

function drawGregorianCustos(svg, x, y, exScale, step = 6, opacity = '0.94') {
  const key = step >= 10 ? 'CustosDescLong' : (step >= 8 ? 'CustosShort' : 'CustosLong');
  drawSolesmesGlyph(svg, key, x, y, exScale, { fill: 'currentColor', opacity });
}

/** Construit un élément <text> de syllabe avec rubriques Solesmes en carmin (*, †, Ps., ℣., ℟., ij.) */
function buildStyledGregorianSyllableEl(x, y, text, fontSize, isSmallCapsStart = false, textAnchor = 'middle') {
  const txtEl = svgEl('text', {
    x: x.toFixed(2),
    y: y.toFixed(2),
    'text-anchor': textAnchor,
    'font-family': 'Georgia, "Iowan Old Style", "Times New Roman", serif',
    'font-size': isSmallCapsStart ? (fontSize - 1.0) : fontSize,
    'font-weight': '400',
    'letter-spacing': isSmallCapsStart ? '0.4px' : undefined,
    class: 'chant-syl-text',
    fill: 'currentColor'
  });

  const rubricRe = /(\bPs\.|\bAnt\.|\bT\.P\.|\bi{1,3}j\.|℣\.?|℟\.?|\*|†)/g;
  let lastIdx = 0;
  let m;
  let hasRubric = false;
  while ((m = rubricRe.exec(text)) !== null) {
    hasRubric = true;
    if (m.index > lastIdx) {
      txtEl.appendChild(svgEl('tspan', {}, text.slice(lastIdx, m.index)));
    }
    const seg = m[0];
    const isItalicRubric = /^(Ps\.|Ant\.|T\.P\.|i+j\.)$/.test(seg);
    txtEl.appendChild(svgEl('tspan', {
      class: 'chant-syl-rubric',
      'font-style': isItalicRubric ? 'italic' : 'normal'
    }, seg));
    lastIdx = m.index + seg.length;
  }
  if (!hasRubric) {
    txtEl.textContent = text;
  } else if (lastIdx < text.length) {
    txtEl.appendChild(svgEl('tspan', {}, text.slice(lastIdx)));
  }
  return txtEl;
}

/** Estime la largeur visuelle exacte d'une syllabe en police serif Georgia */
function measureGregorianTextWidth(text, fontSize) {
  if (!text) return 0;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilíìîïj.,;:\'!*†- '.includes(ch)) units += 0.36;
    else if ('mwMWÆŒæœ'.includes(ch)) units += 0.88;
    else if (ch >= 'A' && ch <= 'Z') units += 0.72;
    else units += 0.56;
  }
  return units * fontSize;
}

/**
 * Calcule les coordonnées X relatives exactes (en unités SVG calibrées sur Exsurge)
 * de chaque note d'une syllabe : Porrectus1..4 courbes, Torculus horizontal,
 * Podatus empilé, Clivis avec hampe gauche, Climacus losanges, Quilisma, Liquescents.
 */
function layoutGregorianSyllableNotes(notes, exScale) {
  const u = exScale;
  const layout = [];
  let cursorX = 0;

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const prev = i > 0 ? notes[i - 1] : null;
    const nxt = i + 1 < notes.length ? notes[i + 1] : null;
    const nxt2 = i + 2 < notes.length ? notes[i + 2] : null;
    const nxt3 = i + 3 < notes.length ? notes[i + 3] : null;

    if (n.kind === 'flat' || n.kind === 'nat') {
      if (i > 0) cursorX += (n.groupBreak === 'space' ? 95 : 42) * u;
      layout.push({ n, x: cursorX, cx: cursorX + (n.kind === 'flat' ? 48 : 35) * u, shape: n.kind });
      cursorX += (n.kind === 'flat' ? 124 : 96) * u;
      continue;
    }
    if (n.kind === 'custos') {
      layout.push({ n, x: cursorX + 24 * u, cx: cursorX + 46 * u, shape: 'custos' });
      cursorX += 92 * u;
      continue;
    }

    const joined = Boolean(prev && prev.kind === 'note' && n.groupBreak === 'none');
    if (i > 0 && !joined) {
      if (n.groupBreak === 'space') cursorX += 118 * u;
      else if (n.groupBreak === 'thin') cursorX += 64 * u;
    } else if (joined && prev.kind === 'note') {
      if (prev.step === n.step && !n.inclinatum && !prev.inclinatum) {
        cursorX += 26 * u;
      } else if (!n.inclinatum && !prev.inclinatum && !n.quilisma && !prev.quilisma) {
        cursorX -= 9 * u;
      }
    }

    // 1. Porrectus (descente <= 4 degrés puis montée dans le même neume : Porrectus1..4 + PodatusUpper)
    const isPorrectus = Boolean(
      !n.inclinatum && !n.quilisma && !n.oriscus && !n.virga && !n.liquescent && !n.cavum && !n.strophicus &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && !nxt.quilisma && !nxt.virga &&
      nxt.step < n.step && (n.step - nxt.step) <= 4 &&
      nxt2 && nxt2.kind === 'note' && nxt2.groupBreak === 'none' && !nxt2.inclinatum && !nxt2.quilisma &&
      nxt2.step > nxt.step
    );
    if (isPorrectus) {
      const dStep = Math.max(1, Math.min(4, n.step - nxt.step));
      const pKey = `Porrectus${dStep}`;
      const pg = SOLESMES_GLYPHS[pKey];
      const cx0 = cursorX + 50 * u;
      const xRight = cx0 + (pg.w - 50) * u;
      const cxMid = cx0 + (pg.w - 110) * u;
      layout.push({
        n, x: cx0, cx: cx0, xRight, shape: 'porrectus-start', porrectusKey: pKey,
        hasLeftStem: !joined || prev.step === n.step,
        joinedFrom: joined ? i - 1 : -1
      });
      layout.push({
        n: nxt, x: cxMid, cx: cxMid, xRight, shape: 'porrectus-mid',
        joinedFrom: i
      });
      layout.push({
        n: nxt2, x: xRight, cx: xRight - 45 * u, xRight,
        shape: nxt2.liquescent ? 'porrectus-end-liq' : 'porrectus-end',
        joinedFrom: i + 1
      });
      cursorX = xRight + (nxt2.dot ? 92 * u : 0);
      i += 2;
      continue;
    }

    // 2. Torculus horizontal (montée puis descente : 3 puncta adjacents reliés par hampes verticales)
    // Si suivi immédiatement d'une nouvelle montée (Torculus resupinus, ex. ghgh), laisser la 1re note libre
    // pour que les 3 dernières forment un Porrectus courbe authentique !
    const isTorculus = Boolean(
      !n.inclinatum && !n.quilisma && !n.virga && !n.strophicus && !n.cavum && !n.liquescent &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && !nxt.quilisma && !nxt.virga &&
      nxt.step > n.step &&
      nxt2 && nxt2.kind === 'note' && nxt2.groupBreak === 'none' && !nxt2.inclinatum && !nxt2.quilisma &&
      nxt2.step < nxt.step &&
      !(nxt3 && nxt3.kind === 'note' && nxt3.groupBreak === 'none' && !nxt3.inclinatum && nxt3.step > nxt2.step)
    );
    if (isTorculus) {
      const cx0 = cursorX + 50 * u;
      const cx1 = cx0 + 91 * u;
      const cx2 = cx1 + 91 * u;
      layout.push({ n, x: cx0, cx: cx0, shape: 'punctum', joinedFrom: joined ? i - 1 : -1 });
      layout.push({ n: nxt, x: cx1, cx: cx1, shape: 'punctum', joinedFrom: i });
      if (nxt2.liquescent) {
        layout.push({ n: nxt2, x: cx1 + 100 * u, cx: cx1 + 75 * u, shape: 'clivis-bot-liq', joinedFrom: i + 1 });
        cursorX = cx1 + 102 * u + (nxt2.dot ? 92 * u : 0);
      } else {
        layout.push({ n: nxt2, x: cx2, cx: cx2, shape: 'punctum', joinedFrom: i + 1, pairPrevStep: nxt.step });
        cursorX = cx2 + 50 * u + (nxt2.dot ? 92 * u : 0);
      }
      i += 2;
      continue;
    }

    // 3. Podatus / Pes empilé (montée directe, non suivie d'une autre montée dans un scandicus f-g-h
    //    ni d'une descente ouvrant un Porrectus resupinus comme ghgh)
    const isPodatus = Boolean(
      !n.inclinatum && !n.quilisma && !n.virga && !n.strophicus && !n.cavum && !n.liquescent &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && !nxt.quilisma && !nxt.virga && !nxt.cavum &&
      nxt.step > n.step &&
      !(nxt2 && nxt2.kind === 'note' && nxt2.groupBreak === 'none' && !nxt2.inclinatum && (nxt2.step > nxt.step || nxt2.step < nxt.step))
    );
    if (isPodatus) {
      const cx = cursorX + 50 * u;
      const xRight = cx + 50 * u;
      layout.push({
        n, x: cx, cx, xRight, shape: 'podatus-lower', isPodatusBottom: true,
        joinedFrom: joined ? i - 1 : -1
      });
      layout.push({
        n: nxt, x: xRight, cx, xRight,
        shape: nxt.liquescent ? 'podatus-upper-liq' : 'podatus-upper',
        joinedFrom: i, pairPrevStep: n.step
      });
      cursorX = xRight + ((n.dot || nxt.dot) ? 94 * u : 0);
      i += 1;
      continue;
    }

    // 4. Clivis (descente directe dans un même neume : punctum avec hampe gauche + note inférieure adjacente)
    const isClivis = Boolean(
      !n.inclinatum && !n.quilisma && !n.virga && !n.cavum && !n.liquescent &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && !nxt.quilisma && !nxt.virga &&
      nxt.step < n.step
    );
    if (isClivis) {
      const cx0 = cursorX + 50 * u;
      layout.push({
        n, x: cx0, cx: cx0, shape: 'clivis-top',
        hasLeftStem: !joined || prev.step === n.step,
        joinedFrom: joined ? i - 1 : -1
      });
      if (nxt.liquescent) {
        layout.push({
          n: nxt, x: cx0 + 91 * u, cx: cx0 + 66 * u, shape: 'clivis-bot-liq',
          joinedFrom: i, pairPrevStep: n.step
        });
        cursorX = cx0 + 94 * u + (nxt.dot ? 92 * u : 0);
      } else {
        const cx1 = cx0 + 91 * u;
        layout.push({
          n: nxt, x: cx1, cx: cx1, shape: 'clivis-bot',
          joinedFrom: i, pairPrevStep: n.step
        });
        cursorX = cx1 + 50 * u + (nxt.dot ? 94 * u : 0);
      }
      i += 1;
      continue;
    }

    // 5. Note simple / Climacus losange / Virga / Quilisma / Oriscus / Stropha / Cavum / Liquescent
    if (joined && prev.kind === 'note') {
      if (n.inclinatum) {
        cursorX += (prev.inclinatum ? 18 : 14) * u;
      } else if (prev.inclinatum) {
        cursorX += 24 * u;
      } else if (n.quilisma || prev.quilisma) {
        cursorX -= 5 * u;
      }
    }
    const cx = cursorX + 50 * u;
    let shape = 'punctum';
    if (n.inclinatum) shape = 'inclinatum';
    else if (n.quilisma) shape = 'quilisma';
    else if (n.oriscus) shape = (nxt && nxt.kind === 'note' && nxt.step > n.step) ? 'oriscus-asc' : 'oriscus-des';
    else if (n.virga === 'right') shape = 'virga-right';
    else if (n.virga === 'left') shape = 'virga-left';
    else if (n.strophicus) shape = 'stropha';
    else if (n.cavum) shape = 'cavum';
    else if (n.liquescent) shape = n.liquescent === 'asc' ? 'liq-asc' : 'liq-des';

    layout.push({ n, x: cx, cx, shape, joinedFrom: joined ? i - 1 : -1 });
    cursorX = cx + 50 * u + (n.dot ? 94 * u : 0);
  }

  return { items: layout, totalW: Math.max(100 * u, cursorX) };
}

export function renderGregorianInteractiveScore(gabcBody, options = {}) {
  const parsed = options.parsed || parseGabc(gabcBody);
  const { tokens } = parsed;

  // Proportions authentiques Exsurge / Chant Tools (lisibilité parfaite sur iPhone SE 375px comme sur Desktop)
  const maxWidth = options.width || 440;
  const lineGap = 12.8;
  const stepPx = lineGap / 2; // 6.4
  const exScale = stepPx / SOLESMES_UNITS_PER_STEP; // 0.064
  const stemW = Math.max(0.68, 10.5 * exScale);
  const fontSize = 18.6;
  const leftPad = 5;
  const rightEdge = maxWidth - 5;
  const rightCustosReserve = 13;

  // Split ultra-long melismas (> 34 notes on one syllable) into chunks so they never clip off the right edge
  const expandedTokens = [];
  for (const tk of tokens) {
    if (tk.type === 'syllable' && (tk.notes || []).length > 34) {
      const notes = tk.notes;
      const chunkSize = 26;
      for (let i = 0; i < notes.length; i += chunkSize) {
        const sl = notes.slice(i, i + chunkSize);
        const firstNote = sl.find((n) => n.kind === 'note');
        const lastNote = [...sl].reverse().find((n) => n.kind === 'note');
        expandedTokens.push({
          ...tk,
          syl: i === 0 ? tk.syl : '',
          displaySyl: i === 0 ? (tk.displaySyl || tk.syl || '') : '',
          wordStart: i === 0 ? tk.wordStart : false,
          notes: sl,
          beatStart: firstNote ? firstNote.beatStart : tk.beatStart,
          beatEnd: lastNote ? lastNote.beatEnd : tk.beatEnd
        });
      }
    } else {
      expandedTokens.push(tk);
    }
  }

  // Extraction de la Lettrine monumentale (Drop Cap) sur la 1re syllabe littérale du chant
  let dropCapLetter = '';
  let firstSylIdx = -1;
  for (let i = 0; i < expandedTokens.length; i++) {
    const tk = expandedTokens[i];
    if (tk.type === 'syllable' && (tk.displaySyl || tk.syl)) {
      firstSylIdx = i;
      break;
    }
  }
  const partAbbr = formatGregorianPartAbbr(options.part, options.category);
  const modeRoman = formatGregorianModeRoman(options.mode);
  const sourceRubric = String(options.source || '').trim();

  if (firstSylIdx >= 0) {
    const rawDisplay = expandedTokens[firstSylIdx].displaySyl || expandedTokens[firstSylIdx].syl || '';
    const rawCore = expandedTokens[firstSylIdx].syl || rawDisplay.replace(/-$/, '');
    const letterMatch = rawCore.match(/^([A-Za-zÀ-ÖØ-öø-ÿÆŒæœ])(.*)$/);
    if (letterMatch && !/^(Ps\.|Ant\.|℣|℟|\*|†)/i.test(rawCore)) {
      dropCapLetter = letterMatch[1].toUpperCase();
      const restCore = (letterMatch[2] || '').toUpperCase();
      const hadHyphen = rawDisplay.endsWith('-') && !rawCore.endsWith('-');
      expandedTokens[firstSylIdx] = {
        ...expandedTokens[firstSylIdx],
        syl: restCore,
        displaySyl: restCore ? (hadHyphen ? `${restCore}-` : restCore) : '',
        isDropCapFollower: true
      };
    }
  }
  const hasDropCap = Boolean(dropCapLetter);
  const dropCapIndent = hasDropCap ? 70 : leftPad;

  const lineStartForSys = (isFirst) => (isFirst && hasDropCap ? dropCapIndent : leftPad);

  const measured = expandedTokens.map((tk, idx) => {
    if (tk.type === 'clef') {
      const cw = (tk.clefType === 'f' ? 16 : 10) + (tk.bFlat ? 9 : 0) + 6;
      return { tk, innerW: cw, leadGap: 4, w: cw + 4, noteLayout: null, continuesWord: false, rawLabel: '', textW: 0 };
    }
    if (tk.type === 'bar') {
      const bw = tk.bar === '::' ? 17 : (tk.bar === '`' ? 8 : 13);
      return { tk, innerW: bw, leadGap: 2, w: bw + 2, noteLayout: null, continuesWord: false, rawLabel: '', textW: 0 };
    }
    const noteLayout = layoutGregorianSyllableNotes(tk.notes || [], exScale);
    const nextTk = idx + 1 < expandedTokens.length ? expandedTokens[idx + 1] : null;
    const continuesWord = Boolean(
      tk.syl && nextTk && nextTk.type === 'syllable' && nextTk.syl && !nextTk.wordStart && !/[-,;:.?!*†]$/.test(tk.syl)
    );
    const notesW = noteLayout.totalW + (continuesWord ? 1.0 : 3.0);
    const rawLabel = tk.syl || (tk.displaySyl || '').replace(/-$/, '');
    const effFont = tk.isDropCapFollower ? (fontSize - 1.0) : fontSize;
    const textW = rawLabel ? measureGregorianTextWidth(rawLabel, effFont) : 0;
    const paddedTextW = rawLabel ? (textW + (continuesWord ? 1.2 : 3.4)) : 6;
    const innerW = Math.max(9, notesW, paddedTextW);
    const leadGap = tk.wordStart ? 8.8 : 0.4;
    return { tk, innerW, leadGap, w: innerW + leadGap, noteLayout, continuesWord, rawLabel, textW };
  });

  // Découpage en systèmes (portées) respectant l'indentation de la lettrine sur la 1re portée
  const systems = [];
  let curSys = [];
  let curClef = { clefType: 'c', clefLine: 4, bFlat: false };
  let sysStartClef = { ...curClef };

  const clefWidthOf = (cl) => (cl.clefType === 'f' ? 14 : 9) + (cl.bFlat ? 9 : 0) + 10;
  const resetLineCursor = (isFirst, cl) => lineStartForSys(isFirst) + clefWidthOf(cl);

  let curX = resetLineCursor(true, curClef);

  for (const item of measured) {
    if (item.tk.type === 'clef') {
      const nextClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      if (curSys.length === 0) {
        curClef = nextClef;
        sysStartClef = { ...curClef };
        curX = resetLineCursor(systems.length === 0, curClef);
        continue;
      }
      systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys, endedByClefChange: true });
      curSys = [];
      curClef = nextClef;
      sysStartClef = { ...curClef };
      curX = resetLineCursor(false, curClef);
      continue;
    }

    const effectiveLead = curSys.length === 0 ? 0 : (item.leadGap || 0);
    const itemRight = curX + effectiveLead + item.innerW;
    const lineRightLimit = rightEdge - rightCustosReserve;

    if (itemRight > lineRightLimit && curSys.length > 0) {
      // Ne pas laisser une barre orpheline toute seule en début de portée suivante :
      // si l'élément courant est une barre finale ou majeure et tient encore dans la marge droite, la garder ici
      if (item.tk.type === 'bar' && itemRight <= rightEdge - 2) {
        curSys.push({ ...item, x: curX + effectiveLead });
        systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
        curSys = [];
        sysStartClef = { ...curClef };
        curX = resetLineCursor(false, curClef);
        continue;
      }
      systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
      curSys = [];
      sysStartClef = { ...curClef };
      curX = resetLineCursor(false, curClef);
    }

    if (curSys.length === 0 && item.tk.clefType) {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      sysStartClef = { ...curClef };
      curX = resetLineCursor(systems.length === 0, curClef);
    }
    const leadNow = curSys.length === 0 ? 0 : (item.leadGap || 0);
    curSys.push({ ...item, x: curX + leadNow });
    curX += leadNow + item.innerW;
  }
  if (curSys.length > 0) systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
  if (systems.length === 0) systems.push({ clef: curClef, endClef: curClef, items: [] });

  // Justification pleine largeur Solesmes sur toutes les portées non finales (jusqu'au Custos droit !)
  systems.forEach((sys, sIdx) => {
    const isLast = sIdx === systems.length - 1;
    if (isLast || sys.items.length < 2) return;
    const lineStart = lineStartForSys(sIdx === 0);
    const contentLeft = lineStart + clefWidthOf(sys.clef);
    const lastIt = sys.items[sys.items.length - 1];
    const targetRight = rightEdge - rightCustosReserve - 2;
    const usedEnd = lastIt.x + lastIt.innerW;
    const extra = targetRight - usedEnd;
    const usableSpan = Math.max(80, targetRight - contentLeft);
    if (extra <= 1.5 || extra > usableSpan * 0.48) return;

    const weights = [];
    let totalW = 0;
    for (let k = 1; k < sys.items.length; k++) {
      const it = sys.items[k];
      const prevIt = sys.items[k - 1];
      let w = 0.16;
      if (it.tk.type === 'bar' || prevIt.tk.type === 'bar') w = 1.75;
      else if (it.tk.wordStart) w = 1.45;
      weights.push(w);
      totalW += w;
    }
    if (totalW <= 0) return;
    let shift = 0;
    for (let k = 1; k < sys.items.length; k++) {
      shift += extra * (weights[k - 1] / totalW);
      sys.items[k].x += shift;
    }
  });

  // Trouve la première note chantée d'un système (pour custos exact fin de ligne)
  const findFirstNoteInSys = (sys) => {
    for (const it of sys?.items || []) {
      if (it.tk.type === 'syllable') {
        for (const n of it.tk.notes || []) {
          if (n.kind === 'note' && Number.isFinite(n.step)) {
            return { step: n.step, clef: sys.clef };
          }
        }
      }
    }
    return null;
  };

  function drawClef(svg, x, clef, stepToYFn) {
    const clefStep = clef.clefLine * 2 + 1;
    const cy = stepToYFn(clefStep);
    if (clef.clefType === 'c') {
      drawSolesmesGlyph(svg, 'DoClef', x, cy, exScale, { fill: 'currentColor' });
    } else {
      drawSolesmesGlyph(svg, 'FaClef', x, cy, exScale, { fill: 'currentColor' });
    }
    if (clef.bFlat) {
      const bStep = clef.clefType === 'f'
        ? (clefStep - 4 >= 2 ? clefStep - 4 : clefStep + 3)
        : (clefStep - 1);
      const flatX = x + (clef.clefType === 'f' ? 14.5 : 8.5);
      drawSolesmesGlyph(svg, 'Flat', flatX, stepToYFn(bStep), exScale, { fill: 'currentColor' });
    }
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow is-gregorian-flow';

  const noteHandles = [];
  const systemEls = [];

  systems.forEach((sys, sIdx) => {
    const isFirst = sIdx === 0;
    const isLast = sIdx === systems.length - 1;
    const staffStartX = lineStartForSys(isFirst);

    // Calcul dynamique des marges verticales pour zéro rognage sur notes très hautes ou basses
    let minStep = 3;
    let maxStep = 9;
    for (const it of sys.items) {
      for (const n of it.tk.notes || []) {
        if (Number.isFinite(n.step)) {
          if (n.step < minStep) minStep = n.step;
          if (n.step > maxStep) maxStep = n.step;
        }
      }
    }
    const extraTop = Math.max(0, (maxStep - 10) * stepPx + (maxStep >= 10 ? 4 : 0));
    const extraBot = Math.max(0, (3 - minStep) * stepPx);
    const headerTopOffset = isFirst ? (sourceRubric ? 24 : 10) : 0;
    const staffTopY = headerTopOffset + (isFirst ? 20 : 18) + extraTop;
    const staffBottomY = staffTopY + 3 * lineGap;
    const lyricsY = staffBottomY + 26 + extraBot;
    const sysH = lyricsY + 10;
    const stepToY = (step) => staffBottomY - (step - 3) * stepPx;

    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row is-gregorian-row';
    sysDiv.dataset.sysIdx = String(sIdx);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${maxWidth} ${sysH.toFixed(1)}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': L(`Portée grégorienne ligne ${sIdx + 1}`, `Gregorian staff line ${sIdx + 1}`, `Tetragrama gregoriano línea ${sIdx + 1}`)
    });

    // En-tête de 1re portée : source rubriquée en carmin à droite + Lettrine monumentale + INTR. / VIII
    if (isFirst) {
      if (sourceRubric) {
        const cleanSrc = sourceRubric.length > 52 ? `${sourceRubric.slice(0, 50)}…` : sourceRubric;
        svg.appendChild(svgEl('text', {
          x: rightEdge,
          y: 15,
          'text-anchor': 'end',
          'font-family': 'Georgia, "Iowan Old Style", "Times New Roman", serif',
          'font-size': 13.2,
          'font-style': 'italic',
          class: 'chant-syl-rubric'
        }, cleanSrc));
      }

      if (hasDropCap) {
        const dropCenterX = leftPad + (dropCapIndent - leftPad - 8) / 2;
        if (partAbbr) {
          const partTxt = svgEl('text', {
            x: dropCenterX.toFixed(1),
            y: (staffTopY - 1).toFixed(1),
            'text-anchor': 'middle',
            'font-family': 'Georgia, "Times New Roman", serif',
            fill: 'currentColor'
          });
          partTxt.appendChild(svgEl('tspan', { 'font-size': 12.6 }, partAbbr[0].toUpperCase()));
          partTxt.appendChild(svgEl('tspan', { 'font-size': 9.4, 'letter-spacing': '0.4px' }, partAbbr.slice(1).toUpperCase()));
          svg.appendChild(partTxt);
        }
        if (modeRoman) {
          svg.appendChild(svgEl('text', {
            x: dropCenterX.toFixed(1),
            y: (staffTopY + (partAbbr ? 10.5 : 4)).toFixed(1),
            'text-anchor': 'middle',
            'font-family': 'Georgia, "Times New Roman", serif',
            'font-size': 10.2,
            'letter-spacing': '0.5px',
            fill: 'currentColor'
          }, modeRoman));
        }
        const isWideLetter = 'MWQÆŒ'.includes(dropCapLetter);
        svg.appendChild(svgEl('text', {
          x: dropCenterX.toFixed(1),
          y: lyricsY.toFixed(1),
          'text-anchor': 'middle',
          'font-family': 'Georgia, "Iowan Old Style", "Times New Roman", serif',
          'font-size': isWideLetter ? 56 : 64,
          'font-weight': '400',
          class: 'chant-dropcap-text',
          fill: 'currentColor'
        }, dropCapLetter));
      } else if (partAbbr || modeRoman) {
        const lbl = [partAbbr, modeRoman].filter(Boolean).join(' ');
        svg.appendChild(svgEl('text', {
          x: leftPad,
          y: 14,
          'font-size': 11,
          'font-weight': '600',
          'font-family': 'Georgia, serif',
          fill: 'currentColor',
          opacity: '0.82'
        }, lbl));
      }
    }

    // Portée traditionnelle Solesmes de 4 lignes nettes
    for (let ln = 0; ln < 4; ln++) {
      const y = staffTopY + ln * lineGap;
      svg.appendChild(svgEl('line', {
        x1: staffStartX, y1: y, x2: rightEdge, y2: y,
        stroke: 'currentColor', 'stroke-opacity': '0.72', 'stroke-width': '0.82'
      }));
    }

    drawClef(svg, staffStartX + 1.5, sys.clef, stepToY);

    // Helper : évite qu'un episema horizontal ne coïncide avec une ligne de portée
    const avoidStaffLineY = (rawY, preferUp) => {
      for (let ln = 0; ln < 4; ln++) {
        const ly = staffTopY + ln * lineGap;
        if (Math.abs(rawY - ly) < 1.9) {
          return preferUp ? (ly - 2.6) : (ly + 2.6);
        }
      }
      return rawY;
    };

    for (let itemIdx = 0; itemIdx < sys.items.length; itemIdx++) {
      const item = sys.items[itemIdx];
      const tk = item.tk;
      const x0 = item.x;

      if (tk.type === 'clef') {
        drawClef(svg, x0 + 2, tk, stepToY);
        continue;
      }

      if (tk.type === 'bar') {
        const bx = x0 + item.innerW / 2;
        if (tk.bar === '`') {
          drawSolesmesGlyph(svg, 'Virgula', bx - 3, staffTopY - 2, exScale * 0.72, { fill: 'currentColor' });
        } else if (tk.bar === ',') {
          // Divisio minima (chevauche la 4e ligne supérieure)
          svg.appendChild(svgEl('line', {
            x1: bx, y1: staffTopY - lineGap * 0.45, x2: bx, y2: staffTopY + lineGap * 0.55,
            stroke: 'currentColor', 'stroke-width': '0.95'
          }));
        } else if (tk.bar === ';') {
          // Divisio minor (2 lignes centrales)
          svg.appendChild(svgEl('line', {
            x1: bx, y1: staffTopY + lineGap - 0.5, x2: bx, y2: staffTopY + 2 * lineGap + 0.5,
            stroke: 'currentColor', 'stroke-width': '1.0'
          }));
        } else if (tk.bar === ':') {
          // Divisio major (4 lignes)
          svg.appendChild(svgEl('line', {
            x1: bx, y1: staffTopY, x2: bx, y2: staffBottomY,
            stroke: 'currentColor', 'stroke-width': '1.05'
          }));
        } else {
          // Divisio finalis (double barre Solesmes nette)
          svg.appendChild(svgEl('line', {
            x1: bx - 2.3, y1: staffTopY, x2: bx - 2.3, y2: staffBottomY,
            stroke: 'currentColor', 'stroke-width': '1.05'
          }));
          svg.appendChild(svgEl('line', {
            x1: bx + 2.3, y1: staffTopY, x2: bx + 2.3, y2: staffBottomY,
            stroke: 'currentColor', 'stroke-width': '1.05'
          }));
        }
        continue;
      }

      const layoutObj = item.noteLayout || layoutGregorianSyllableNotes(tk.notes || [], exScale);
      const layoutItems = layoutObj.items;
      const slotW = item.innerW;
      const baseNoteX = x0 + Math.max(0, (slotW - layoutObj.totalW) / 2);

      // Trait d'union intelligent Exsurge :
      // affiché uniquement en fin de portée ou lorsqu'un mélisme ouvre un écart visible (> 4.5 px) ;
      // omis entre syllabes rapprochées d'un même mot (ex. "Dóminus", "fortitúdinem", "sermo") !
      let label = item.rawLabel || '';
      if (label && item.continuesWord) {
        const nextItemOnLine = itemIdx + 1 < sys.items.length ? sys.items[itemIdx + 1] : null;
        if (!nextItemOnLine || nextItemOnLine.tk.type !== 'syllable') {
          label = `${label}-`;
        } else {
          const curTextRight = (x0 + slotW / 2) + (item.textW || 0) / 2;
          const nextTextLeft = (nextItemOnLine.x + nextItemOnLine.innerW / 2) - (nextItemOnLine.textW || 0) / 2;
          if (nextTextLeft - curTextRight >= 5.2) {
            label = `${label}-`;
          }
        }
      }

      let sylEl = null;
      if (label) {
        // Pour la suite immédiate de la lettrine (ex. "UM" après "D", "E-" après "S"),
        // aligner flush-left tout près de la lettrine (style Exsurge / Liber Usualis)
        // afin d'éviter qu'un long mélisme initial ne détache visuellement le reste de la 1re syllabe.
        const isDropFollower = Boolean(tk.isDropCapFollower && hasDropCap && sIdx === 0);
        const sylX = isDropFollower ? (dropCapIndent + 2) : (x0 + slotW / 2);
        const sylAnchor = isDropFollower ? 'start' : 'middle';
        sylEl = buildStyledGregorianSyllableEl(
          sylX,
          lyricsY,
          label,
          fontSize,
          Boolean(tk.isDropCapFollower),
          sylAnchor
        );
        if (options.onSeek && Number.isFinite(tk.beatStart)) {
          sylEl.style.cursor = 'pointer';
          sylEl.addEventListener('click', () => options.onSeek(tk.beatStart));
        }
        svg.appendChild(sylEl);
      }

      // Pré-calcul des spans d'episema horizontal continu (ex. torculus j_k_j_ avec une seule barre droite au sommet)
      const episemaHandled = new Set();

      for (let li = 0; li < layoutItems.length; li++) {
        const cur = layoutItems[li];
        const n = cur.n;
        const nx = baseNoteX + cur.x;
        const cx = baseNoteX + cur.cx;
        const ny = stepToY(n.step);

        if (cur.shape === 'flat') {
          drawSolesmesGlyph(svg, 'Flat', nx, ny, exScale, { fill: 'currentColor' });
          continue;
        }
        if (cur.shape === 'nat') {
          drawSolesmesGlyph(svg, 'Natural', nx, ny, exScale, { fill: 'currentColor' });
          continue;
        }
        if (cur.shape === 'custos') {
          drawGregorianCustos(svg, nx, ny, exScale, n.step, '0.82');
          continue;
        }

        // Lignes supplémentaires (pas impairs 1=b, 11=l, 13=n)
        if (n.step <= 1) {
          for (let ls = 1; ls >= n.step; ls -= 2) {
            const ly = stepToY(ls);
            svg.appendChild(svgEl('line', {
              x1: cx - 5.2, y1: ly, x2: cx + 5.2, y2: ly,
              stroke: 'currentColor', 'stroke-opacity': '0.72', 'stroke-width': '0.82'
            }));
          }
        } else if (n.step >= 11) {
          for (let ls = 11; ls <= n.step; ls += 2) {
            const ly = stepToY(ls);
            svg.appendChild(svgEl('line', {
              x1: cx - 5.2, y1: ly, x2: cx + 5.2, y2: ly,
              stroke: 'currentColor', 'stroke-opacity': '0.72', 'stroke-width': '0.82'
            }));
          }
        }

        // Hampes de connexion inter-notes authentiques (largeur exacte Exsurge)
        if (cur.joinedFrom >= 0 && cur.shape !== 'porrectus-mid' && cur.shape !== 'inclinatum') {
          const prevL = layoutItems[cur.joinedFrom];
          if (prevL && prevL.n?.kind === 'note' && prevL.shape !== 'inclinatum') {
            const py = stepToY(prevL.n.step);
            if (cur.shape === 'podatus-upper' || cur.shape === 'podatus-upper-liq' || cur.shape === 'porrectus-end' || cur.shape === 'porrectus-end-liq') {
              // Hampe droite reliant PodatusLower/Porrectus à PodatusUpper
              const rightEdgeX = baseNoteX + cur.x;
              const yTop = Math.min(py, ny);
              const yBot = Math.max(py, ny);
              svg.appendChild(svgEl('rect', {
                x: (rightEdgeX - stemW).toFixed(2),
                y: yTop.toFixed(2),
                width: stemW.toFixed(2),
                height: Math.max(1, yBot - yTop).toFixed(2),
                fill: 'currentColor'
              }));
            } else if (Math.abs(prevL.n.step - n.step) >= 1) {
              // Hampe de liaison à la jonction de deux puncta adjacents (torculus, clivis, quilisma, porrectus flexus)
              const prevRight = (prevL.shape === 'porrectus-end' || prevL.shape === 'podatus-upper')
                ? (baseNoteX + prevL.x)
                : (baseNoteX + prevL.cx + 50 * exScale);
              const connX = Math.min(prevRight - stemW, cx - 50 * exScale);
              const yTop = Math.min(py, ny);
              const yBot = Math.max(py, ny);
              svg.appendChild(svgEl('rect', {
                x: connX.toFixed(2),
                y: yTop.toFixed(2),
                width: stemW.toFixed(2),
                height: Math.max(1, yBot - yTop).toFixed(2),
                fill: 'currentColor'
              }));
            }
          }
        }

        const noteG = svgEl('g', { class: 'chant-note-el' });
        noteG.appendChild(svgEl('circle', { cx: cx.toFixed(2), cy: ny.toFixed(2), r: 8.2, class: 'chant-note-halo' }));

        if (cur.shape === 'porrectus-start') {
          if (cur.hasLeftStem) {
            noteG.appendChild(svgEl('rect', {
              x: (nx - 50 * exScale).toFixed(2),
              y: ny.toFixed(2),
              width: stemW.toFixed(2),
              height: (195 * exScale).toFixed(2),
              rx: 0.35,
              class: 'chant-note-head'
            }));
          }
          drawSolesmesGlyph(noteG, cur.porrectusKey, nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'porrectus-mid') {
          // Cible cliquable transparente sur la 2e note du Porrectus
          noteG.appendChild(svgEl('rect', {
            x: (cx - 4).toFixed(2), y: (ny - 4).toFixed(2), width: 8, height: 8, fill: 'transparent'
          }));
        } else if (cur.shape === 'porrectus-end' || cur.shape === 'podatus-upper') {
          drawSolesmesGlyph(noteG, 'PodatusUpper', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'porrectus-end-liq' || cur.shape === 'podatus-upper-liq') {
          drawSolesmesGlyph(noteG, 'TerminatingAscLiquescent', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'podatus-lower') {
          drawSolesmesGlyph(noteG, 'PodatusLower', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'clivis-top') {
          if (cur.hasLeftStem) {
            noteG.appendChild(svgEl('rect', {
              x: (nx - 50 * exScale).toFixed(2),
              y: ny.toFixed(2),
              width: stemW.toFixed(2),
              height: (205 * exScale).toFixed(2),
              rx: 0.35,
              class: 'chant-note-head'
            }));
          }
          drawSolesmesGlyph(noteG, 'PunctumQuadratum', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'clivis-bot-liq') {
          drawSolesmesGlyph(noteG, 'TerminatingDesLiquescent', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'inclinatum') {
          drawSolesmesGlyph(noteG, n.liquescent ? 'PunctumInclinatumLiquescent' : 'PunctumInclinatum', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'quilisma') {
          drawSolesmesGlyph(noteG, 'Quilisma', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'oriscus-asc') {
          drawSolesmesGlyph(noteG, 'OriscusAsc', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'oriscus-des') {
          drawSolesmesGlyph(noteG, 'OriscusDes', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'virga-right') {
          drawSolesmesGlyph(noteG, 'VirgaLong', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'virga-left') {
          noteG.appendChild(svgEl('rect', {
            x: (nx - 50 * exScale).toFixed(2),
            y: ny.toFixed(2),
            width: stemW.toFixed(2),
            height: (220 * exScale).toFixed(2),
            rx: 0.35,
            class: 'chant-note-head'
          }));
          drawSolesmesGlyph(noteG, 'PunctumQuadratum', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'stropha') {
          drawSolesmesGlyph(noteG, 'Stropha', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'cavum') {
          drawSolesmesGlyph(noteG, 'PunctumCavum', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'liq-asc') {
          drawSolesmesGlyph(noteG, 'PunctumQuadratumAscLiquescent', nx, ny, exScale, { class: 'chant-note-head' });
        } else if (cur.shape === 'liq-des') {
          drawSolesmesGlyph(noteG, 'PunctumQuadratumDesLiquescent', nx, ny, exScale, { class: 'chant-note-head' });
        } else {
          drawSolesmesGlyph(noteG, 'PunctumQuadratum', nx, ny, exScale, { class: 'chant-note-head' });
        }

        // Episema horizontal (_) — barre droite nette groupée sur les notes consécutives sans jamais chevaucher une ligne
        if (n.episema && !episemaHandled.has(li)) {
          const isBottom = n.episemaPos === 'bottom';
          let spanEnd = li;
          let extremeY = ny;
          while (
            spanEnd + 1 < layoutItems.length &&
            layoutItems[spanEnd + 1].n?.kind === 'note' &&
            layoutItems[spanEnd + 1].n.episema &&
            layoutItems[spanEnd + 1].n.episemaPos === n.episemaPos &&
            layoutItems[spanEnd + 1].n.groupBreak === 'none' &&
            Math.abs(layoutItems[spanEnd + 1].n.step - layoutItems[spanEnd].n.step) <= 2
          ) {
            spanEnd += 1;
            const sy = stepToY(layoutItems[spanEnd].n.step);
            extremeY = isBottom ? Math.max(extremeY, sy) : Math.min(extremeY, sy);
          }
          for (let k = li; k <= spanEnd; k++) episemaHandled.add(k);
          const rawEpY = isBottom ? (extremeY + 108 * exScale) : (extremeY - 108 * exScale);
          const epY = avoidStaffLineY(rawEpY, !isBottom);
          const xStart = baseNoteX + layoutItems[li].cx - 52 * exScale;
          const xEnd = baseNoteX + layoutItems[spanEnd].cx + 52 * exScale;
          noteG.appendChild(svgEl('rect', {
            x: xStart.toFixed(2),
            y: (epY - 0.72).toFixed(2),
            width: Math.max(4, xEnd - xStart).toFixed(2),
            height: '1.45',
            rx: '0.4',
            class: 'chant-note-head'
          }));
        }

        // Episema vertical / Ictus (') — vrai glyphe effilé Exsurge VerticalEpisemaAbove / Below
        if (n.ictus) {
          const ictusAbove = cur.shape === 'podatus-upper' || cur.shape === 'porrectus-end' || n.step <= 2;
          const onLine = n.step % 2 === 1;
          const offsetU = onLine ? 98 : 78;
          if (ictusAbove) {
            drawSolesmesGlyph(noteG, 'VerticalEpisemaAbove', cx, ny - offsetU * exScale, exScale, { class: 'chant-note-head' });
          } else {
            drawSolesmesGlyph(noteG, 'VerticalEpisemaBelow', cx, ny + offsetU * exScale, exScale, { class: 'chant-note-head' });
          }
        }

        // Punctum mora (. ou ..) — vrai glyphe Mora Exsurge, décalé hors des lignes de portée
        // Pour un double point (..) sur clivis/podatus (ex. gf..), les 2 points s'empilent verticalement !
        if (n.dot) {
          const rightEdgeNote = (cur.shape === 'podatus-upper' || cur.shape === 'porrectus-end' || cur.shape === 'clivis-bot-liq')
            ? (baseNoteX + cur.x)
            : (cx + 50 * exScale);
          const moraX = rightEdgeNote + 10 * exScale;
          const dotYForStep = (st) => {
            const baseY = stepToY(st);
            return (st % 2 === 1) ? (baseY - stepPx * 0.48) : baseY;
          };
          const primaryDotY = dotYForStep(n.step);
          drawSolesmesGlyph(noteG, 'Mora', moraX, primaryDotY, exScale, { class: 'chant-note-head' });
          if (n.dotCount >= 2 && Number.isFinite(cur.pairPrevStep)) {
            let secondDotY = dotYForStep(cur.pairPrevStep);
            if (Math.abs(secondDotY - primaryDotY) < 4.4) {
              secondDotY = cur.pairPrevStep > n.step ? (primaryDotY - 5.2) : (primaryDotY + 5.2);
            }
            drawSolesmesGlyph(noteG, 'Mora', moraX, secondDotY, exScale, { class: 'chant-note-head' });
          }
        }

        if (options.onSeek) {
          noteG.style.cursor = 'pointer';
          noteG.addEventListener('click', () => options.onSeek(n.beatStart));
        }
        svg.appendChild(noteG);

        noteHandles.push({
          start: n.beatStart,
          end: n.beatEnd,
          el: noteG,
          sylEl,
          sysIdx: sIdx,
          sysEl: sysDiv
        });
      }
    }

    // Custos automatique Solesmes en bord droit de ligne (sauf dernière portée)
    if (!isLast) {
      const nextNote = findFirstNoteInSys(systems[sIdx + 1]);
      if (nextNote !== null) {
        const curC = sys.endClef || sys.clef;
        const nextC = nextNote.clef || curC;
        const clefToRefDia = (c) => (c.clefType === 'f' ? 3 : 0) - ((c.clefLine * 2) + 1);
        const custosStep = nextNote.step + (clefToRefDia(nextC) - clefToRefDia(curC));
        if (custosStep >= 0 && custosStep <= 13) {
          drawGregorianCustos(svg, rightEdge - 4.2, stepToY(custosStep), exScale, custosStep, '0.94');
        }
      }
    }

    sysDiv.appendChild(svg);
    wrapper.appendChild(sysDiv);
    systemEls.push(sysDiv);
  });

  // Respectful auto-scroll controller (pauses cleanly when user manually scrolls)
  let lastActiveSys = -1;
  let userScrollPausedUntil = 0;
  let autoFollowPaused = false;
  const activeNotesSet = new Set();
  const activeSylsSet = new Set();

  const onUserScrollIntent = () => {
    if (lastActiveSys >= 0) {
      userScrollPausedUntil = Date.now() + 6000;
      if (!autoFollowPaused) {
        autoFollowPaused = true;
        options.onAutoFollowChange?.(true);
      }
    }
  };
  window.addEventListener('wheel', onUserScrollIntent, { passive: true });
  window.addEventListener('touchmove', onUserScrollIntent, { passive: true });

  function resumeAutoFollow() {
    userScrollPausedUntil = 0;
    autoFollowPaused = false;
    options.onAutoFollowChange?.(false);
    if (lastActiveSys >= 0 && systemEls[lastActiveSys]) {
      systemEls[lastActiveSys].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function destroy() {
    window.removeEventListener('wheel', onUserScrollIntent);
    window.removeEventListener('touchmove', onUserScrollIntent);
  }

  function updatePlaybackVisual(curBeat, isPlaying) {
    if (autoFollowPaused && Date.now() >= userScrollPausedUntil) {
      autoFollowPaused = false;
      options.onAutoFollowChange?.(false);
    }
    if (!isPlaying && curBeat <= 0.01) {
      for (const elN of activeNotesSet) elN.classList.remove('is-note-active');
      for (const elS of activeSylsSet) elS.classList.remove('is-syl-active');
      activeNotesSet.clear();
      activeSylsSet.clear();
      if (lastActiveSys >= 0 && systemEls[lastActiveSys]) {
        systemEls[lastActiveSys].classList.remove('is-sys-active');
      }
      lastActiveSys = -1;
      return;
    }

    const nextNotes = new Set();
    const nextSyls = new Set();
    let curSysIdx = -1;

    for (const h of noteHandles) {
      if (curBeat >= h.start - 0.04 && curBeat <= h.end + 0.04) {
        nextNotes.add(h.el);
        if (h.sylEl) nextSyls.add(h.sylEl);
        curSysIdx = h.sysIdx;
      }
    }

    for (const elN of activeNotesSet) {
      if (!nextNotes.has(elN)) {
        elN.classList.remove('is-note-active');
        activeNotesSet.delete(elN);
      }
    }
    for (const elN of nextNotes) {
      if (!activeNotesSet.has(elN)) {
        elN.classList.add('is-note-active');
        activeNotesSet.add(elN);
      }
    }
    for (const elS of activeSylsSet) {
      if (!nextSyls.has(elS)) {
        elS.classList.remove('is-syl-active');
        activeSylsSet.delete(elS);
      }
    }
    for (const elS of nextSyls) {
      if (!activeSylsSet.has(elS)) {
        elS.classList.add('is-syl-active');
        activeSylsSet.add(elS);
      }
    }

    if (curSysIdx >= 0 && curSysIdx !== lastActiveSys) {
      if (lastActiveSys >= 0 && systemEls[lastActiveSys]) {
        systemEls[lastActiveSys].classList.remove('is-sys-active');
      }
      lastActiveSys = curSysIdx;
      const targetSys = systemEls[curSysIdx];
      if (targetSys) {
        targetSys.classList.add('is-sys-active');
        if (isPlaying && Date.now() >= userScrollPausedUntil) {
          const r = targetSys.getBoundingClientRect();
          if (r.top < 84 || r.bottom > window.innerHeight - 140) {
            targetSys.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }
    }
  }

  return { element: wrapper, updatePlaybackVisual, resumeAutoFollow, destroy, systemCount: systems.length };
}

/* =========================================================
   3. RENDU POLYPHONIE MULTI-SYSTÈMES CONTINU (SVG PUR + LAZY)
   ========================================================= */
// Diatonic pitch spelling for sharp keys (keySig >= 0) vs flat keys (keySig < 0)
const SHARP_DIATONIC_IDX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; // C C# D D# E F F# G G# A A# B
const SHARP_ALTER =        [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const FLAT_DIATONIC_IDX =  [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]; // C Db D Eb E F Gb G Ab A Bb B
const FLAT_ALTER =         [0,-1, 0,-1, 0, 0,-1, 0,-1, 0,-1, 0];

// Order of sharps (F C G D A E B -> diatonic idx 3,0,4,1,5,2,6) and flats (B E A D G C F -> 6,2,5,1,4,0,3)
const SHARP_ORDER_DIA = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER_DIA  = [6, 2, 5, 1, 4, 0, 3];

// Canonical staff steps (0 = bottom line, 8 = top line) for key signatures in G/G8 vs F clef
const SHARP_STEPS_G = [8, 5, 9, 6, 3, 7, 4];
const SHARP_STEPS_F = [6, 3, 7, 4, 1, 5, 2];
const FLAT_STEPS_G  = [4, 7, 3, 6, 2, 5, 1];
const FLAT_STEPS_F  = [2, 5, 1, 4, 0, 3, -1];

function buildKeySigAlterMap(keySig) {
  const m = [0, 0, 0, 0, 0, 0, 0]; // C D E F G A B
  const k = Math.max(-7, Math.min(7, Number(keySig) || 0));
  if (k > 0) {
    for (let i = 0; i < k; i++) m[SHARP_ORDER_DIA[i]] = 1;
  } else if (k < 0) {
    for (let i = 0; i < -k; i++) m[FLAT_ORDER_DIA[i]] = -1;
  }
  return m;
}

export function detectMinorTonicPc(voices, keySig) {
  const k = Math.max(-7, Math.min(7, Number(keySig) || 0));
  const relMinorPc = ((9 + k * 7) % 12 + 12) % 12;
  const relMajorPc = ((k * 7) % 12 + 12) % 12;
  const leadingTonePc = (relMinorPc + 11) % 12;
  let lastBassPc = -1;
  let lastBassEnd = -1;
  let leadingToneHits = 0;
  for (let vi = 0; vi < voices.length; vi++) {
    const notes = voices[vi].notes || [];
    for (const n of notes) {
      const midi = Number(n[2]);
      if (!Number.isFinite(midi) || midi <= 0) continue;
      const pc = ((midi % 12) + 12) % 12;
      if (pc === leadingTonePc) leadingToneHits += 1;
      if (vi === voices.length - 1) {
        const end = (Number(n[0]) || 0) + (Number(n[1]) || 0);
        if (end >= lastBassEnd) {
          lastBassEnd = end;
          lastBassPc = pc;
        }
      }
    }
  }
  if (lastBassPc === relMinorPc) return relMinorPc;
  if (lastBassPc !== relMajorPc && leadingToneHits >= 3) return relMinorPc;
  return -1;
}

export function spellMidiForKey(midi, clef, keySig, minorTonicPc = -1) {
  const oct = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  let useFlat = (Number(keySig) || 0) < 0;
  // En tonalité mineure avec bémols à l'armure (ex. Ré mineur K.626), les sensibles/tierces picardes s'épellent en dièses (Do#, Sol#, Fa#) !
  if (useFlat && minorTonicPc >= 0) {
    const leadingPc = (minorTonicPc + 11) % 12;
    const raisedSubdomPc = (minorTonicPc + 6) % 12;
    const picardyThirdPc = (minorTonicPc + 4) % 12;
    if (pc === leadingPc || pc === raisedSubdomPc || pc === picardyThirdPc) {
      useFlat = false;
    }
  }
  const diaIdx = useFlat ? FLAT_DIATONIC_IDX[pc] : SHARP_DIATONIC_IDX[pc];
  const alter = useFlat ? FLAT_ALTER[pc] : SHARP_ALTER[pc];
  const diaAbs = oct * 7 + diaIdx;
  const bottomDia = clef === 'F' ? 18 : (clef === 'G8' ? 23 : 30);
  return { step: diaAbs - bottomDia, diaIdx, alter, oct };
}

/** Helper gravure SMuFL Bravura (glyphes calligraphiques pleins 100 % SVG pur) */
function drawBravuraGlyph(parent, key, x, y, staffGap, extraAttrs = {}) {
  const g = BRAVURA_GLYPHS[key];
  if (!g) return null;
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  const el = svgEl('path', {
    d: g.d,
    transform: `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(5)})`,
    fill: 'currentColor',
    stroke: 'none',
    ...extraAttrs
  });
  parent.appendChild(el);
  return el;
}

/** Clés calligraphiques gravées SMuFL Bravura (Sol, Sol 8vb ténor, Fa, Ut) */
function drawVectorClef(parent, x, stTop, staffGap, clef) {
  const g = svgEl('g', { class: 'chant-clef-group' });
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  if (clef === 'F') {
    const fLineY = stTop + staffGap;
    drawBravuraGlyph(g, 'fClef', x + 0.4, fLineY, staffGap, { class: 'chant-clef-path' });
  } else if (clef === 'C') {
    const cLineY = stTop + staffGap * 2;
    drawBravuraGlyph(g, 'cClef', x, cLineY, staffGap, { class: 'chant-clef-path' });
  } else {
    const gLineY = stTop + staffGap * 3;
    drawBravuraGlyph(g, 'gClef', x, gLineY, staffGap, { class: 'chant-clef-path' });
    if (clef === 'G8') {
      g.appendChild(svgEl('text', {
        x: (x + 485 * s).toFixed(2),
        y: (stTop + staffGap * 4 + 18.6).toFixed(2),
        'text-anchor': 'middle',
        'font-size': 9.2,
        'font-style': 'italic',
        'font-weight': '700',
        'font-family': 'Georgia, "Times New Roman", serif',
        fill: 'currentColor',
        stroke: 'none'
      }, '8'));
    }
  }
  parent.appendChild(g);
}

/** Altérations gravées SMuFL Bravura (♯, ♭, ♮, 𝄪, 𝄫) + parenthèses gravées de précaution */
function drawAccidentalGlyph(parent, x, y, kind, courtesy = false, staffGap = 6.6) {
  const g = svgEl('g', { fill: 'currentColor' });
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  const keyMap = {
    1: 'accidentalSharp',
    '-1': 'accidentalFlat',
    0: 'accidentalNatural',
    2: 'accidentalDoubleSharp',
    '-2': 'accidentalDoubleFlat'
  };
  const key = keyMap[String(kind)];
  const glyph = key ? BRAVURA_GLYPHS[key] : null;
  if (glyph) {
    const cx = Number.isFinite(glyph.cx) ? glyph.cx : 160;
    const halfW = ((Number.isFinite(glyph.w) ? glyph.w : 300) / 2) * s;
    drawBravuraGlyph(g, key, x - cx * s, y, staffGap);
    if (courtesy) {
      const pL = BRAVURA_GLYPHS.accidentalParensLeft;
      const pR = BRAVURA_GLYPHS.accidentalParensRight;
      if (pL && pR) {
        drawBravuraGlyph(g, 'accidentalParensLeft', x - halfW - (pL.w + 35) * s, y, staffGap, { opacity: '0.88' });
        drawBravuraGlyph(g, 'accidentalParensRight', x + halfW + 35 * s, y, staffGap, { opacity: '0.88' });
      }
    }
  }
  parent.appendChild(g);
}

/** Silences gravés SMuFL Bravura (pause, demi-pause, soupir, demi-soupir, quart et huitième de soupir + point) */
function drawVectorRest(parent, x, stTop, staffGap, dur, isWholeMeasure = false) {
  const g = svgEl('g', { class: 'poly-rest-el', fill: 'currentColor', opacity: '0.92' });
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  const line2 = stTop + staffGap;
  const line3 = stTop + staffGap * 2;
  let rightEdgeX = x + 4;
  if (isWholeMeasure || dur >= 3.75) {
    const rw = BRAVURA_GLYPHS.restWhole;
    const cx = rw?.cx || 203;
    drawBravuraGlyph(g, 'restWhole', x - cx * s, line2, staffGap);
    rightEdgeX = x + ((rw?.w || 406) / 2) * s;
  } else if (dur >= 1.85) {
    const rh = BRAVURA_GLYPHS.restHalf;
    const cx = rh?.cx || 203;
    drawBravuraGlyph(g, 'restHalf', x - cx * s, line3, staffGap);
    rightEdgeX = x + ((rh?.w || 406) / 2) * s;
  } else if (dur >= 0.85) {
    const rq = BRAVURA_GLYPHS.restQuarter;
    const cx = rq?.cx || 195;
    drawBravuraGlyph(g, 'restQuarter', x - cx * s, line3, staffGap);
    rightEdgeX = x + ((rq?.w || 388) / 2) * s;
  } else if (dur >= 0.42) {
    const r8 = BRAVURA_GLYPHS.rest8th;
    const cx = r8?.cx || 178;
    drawBravuraGlyph(g, 'rest8th', x - cx * s, line3, staffGap);
    rightEdgeX = x + ((r8?.w || 356) / 2) * s;
  } else if (dur >= 0.20) {
    const r16 = BRAVURA_GLYPHS.rest16th;
    const cx = r16?.cx || 231;
    drawBravuraGlyph(g, 'rest16th', x - cx * s, line3, staffGap);
    rightEdgeX = x + ((r16?.w || 461) / 2) * s;
  } else {
    const r32 = BRAVURA_GLYPHS.rest32nd;
    const cx = r32?.cx || 262;
    drawBravuraGlyph(g, 'rest32nd', x - cx * s, line3, staffGap);
    rightEdgeX = x + ((r32?.w || 523) / 2) * s;
  }
  if (!isWholeMeasure && isDottedDuration(dur)) {
    drawBravuraGlyph(g, 'augmentationDot', rightEdgeX + 1.8, stTop + staffGap * 1.5, staffGap);
  }
  parent.appendChild(g);
}

/** Chiffrage gravé SMuFL Bravura (C, ₵ alla breve, et chiffres gravés 0..9 centrés) */
function drawBravuraTimeSig(parent, tx, stTop, staffGap, num, den) {
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  if (num === 4 && den === 4) {
    const g = BRAVURA_GLYPHS.timeSigCommon;
    drawBravuraGlyph(parent, 'timeSigCommon', tx - (g?.cx || 309) * s, stTop + staffGap * 2, staffGap, { class: 'chant-timesig-el' });
    return;
  }
  if (num === 2 && den === 2) {
    const g = BRAVURA_GLYPHS.timeSigCutCommon;
    drawBravuraGlyph(parent, 'timeSigCutCommon', tx - (g?.cx || 301) * s, stTop + staffGap * 2, staffGap, { class: 'chant-timesig-el' });
    return;
  }
  const drawNumRow = (val, centerY) => {
    const digits = String(val).split('');
    const glyphs = digits.map((d) => BRAVURA_GLYPHS[`timeSig${d}`]).filter(Boolean);
    if (glyphs.length !== digits.length) {
      parent.appendChild(svgEl('text', {
        class: 'chant-timesig-el', x: tx, y: centerY + staffGap * 0.6, 'text-anchor': 'middle',
        'font-size': 12.5, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
      }, String(val)));
      return;
    }
    const gapU = 45;
    const totalU = glyphs.reduce((acc, g) => acc + (g.w || 540), 0) + Math.max(0, glyphs.length - 1) * gapU;
    let curX = tx - (totalU / 2) * s;
    for (let i = 0; i < digits.length; i++) {
      const g = glyphs[i];
      drawBravuraGlyph(parent, `timeSig${digits[i]}`, curX - (g.x0 || 0) * s, centerY, staffGap, { class: 'chant-timesig-el' });
      curX += ((g.w || 540) + gapU) * s;
    }
  };
  drawNumRow(num, stTop + staffGap);
  drawNumRow(den, stTop + staffGap * 3);
}

/** Crochet choral gravé SMuFL Bravura (bracketTop + barre épaisse + bracketBottom) */
function drawBravuraChoralBracket(parent, x, topY, bottomY, staffGap) {
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  const thick = Math.max(2.4, 180 * s);
  parent.appendChild(svgEl('rect', {
    x: x.toFixed(2),
    y: topY.toFixed(2),
    width: thick.toFixed(2),
    height: Math.max(1, bottomY - topY).toFixed(2),
    fill: 'currentColor'
  }));
  drawBravuraGlyph(parent, 'bracketTop', x, topY, staffGap);
  drawBravuraGlyph(parent, 'bracketBottom', x, bottomY, staffGap);
}

/** Point d'orgue (fermata) gravé SMuFL Bravura */
function drawFermataGlyph(parent, x, y, staffGap = 6.6) {
  const s = staffGap / BRAVURA_UNITS_PER_SPACE;
  const fg = BRAVURA_GLYPHS.fermataAbove;
  drawBravuraGlyph(parent, 'fermataAbove', x - (fg?.cx || 438) * s, y, staffGap);
}

/** Liaison / slur calligraphique effilée façon Bärenreiter (double courbe de Bézier pleine) */
function drawTaperedCurve(parent, x1, y1, x2, y2, dir, thickness = 1.4, arcHeight = 6.0, extraClass = 'poly-slur-path') {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 3.5) return;
  // Vecteur unitaire perpendiculaire orienté selon dir (-1 = haut, +1 = bas)
  const ux = dx / dist;
  const uy = dy / dist;
  // Normal pointant vers le bas pour dx > 0 : (-uy, ux)
  let nx = -uy;
  let ny = ux;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const px = nx * dir;
  const py = ny * dir;

  const hOut = arcHeight + thickness * 0.55;
  const hIn = Math.max(1.2, arcHeight - thickness * 0.55);

  const c1x = x1 + dx * 0.26 + px * hOut;
  const c1y = y1 + dy * 0.26 + py * hOut;
  const c2x = x1 + dx * 0.74 + px * hOut;
  const c2y = y1 + dy * 0.74 + py * hOut;

  const i2x = x1 + dx * 0.74 + px * hIn;
  const i2y = y1 + dy * 0.74 + py * hIn;
  const i1x = x1 + dx * 0.26 + px * hIn;
  const i1y = y1 + dy * 0.26 + py * hIn;

  const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} C ${i2x.toFixed(2)} ${i2y.toFixed(2)} ${i1x.toFixed(2)} ${i1y.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
  parent.appendChild(svgEl('path', { d, fill: 'currentColor', stroke: 'none', class: extraClass }));
}

const CANONICAL_NOTE_DURS = [8, 6, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125];

function snapCanonicalDur(dur) {
  for (const c of CANONICAL_NOTE_DURS) {
    const diff = Math.abs(dur - c);
    if (diff <= 0.055 && diff / c <= 0.18) return c;
  }
  return 0;
}

/** Décompose une durée intra-mesure non-canonique (ex. 2.5 -> 2 + 0.5 liée, comme la Basse de BWV 227) en durées imprimables exactes */
function decomposeIntraBarDur(relStart, segDur, beatsPerMeasure) {
  const direct = snapCanonicalDur(segDur);
  if (direct > 0) return [segDur];

  // Respect de la barre médiane en 4/4 (temps 2.0) si la découpe y donne deux valeurs canoniques propres (ex. 0.5+2 ou 2+0.5)
  if (Math.abs(beatsPerMeasure - 4) < 0.05 && relStart < 1.98 && relStart + segDur > 2.02) {
    const dLeft = 2 - relStart;
    const dRight = relStart + segDur - 2;
    if (snapCanonicalDur(dLeft) > 0 && snapCanonicalDur(dRight) > 0) {
      return [dLeft, dRight];
    }
  }

  // Découpe gloutonne propre en 2 morceaux canoniques maximum (ex. 2.5 -> 2 + 0.5, 3.5 -> 3 + 0.5, 1.25 -> 1 + 0.25)
  const first = CANONICAL_NOTE_DURS.find((c) => c < segDur - 0.08);
  if (first && segDur - first >= 0.10) {
    const rem = segDur - first;
    return [first, rem];
  }
  return [segDur];
}

/** Découpe les notes traversant des barres de mesure ou non-canoniques en segments exacts liés, et calcule les silences implicites */
export function buildPolyMeasureSegments(rawNotes, totalMeasures, beatsPerMeasure) {
  const byMeasure = Array.from({ length: totalMeasures }, () => ({ notes: [], rests: [] }));
  const sorted = (rawNotes || [])
    .filter((n) => Number.isFinite(Number(n[0])) && Number.isFinite(Number(n[1])) && Number(n[1]) > 0.01 && Number(n[2]) > 0)
    .map((n) => ({ st: Number(n[0]), dur: Number(n[1]), midi: Number(n[2]), syl: n[3] || '' }))
    .sort((a, b) => a.st - b.st || a.midi - b.midi);

  for (const n of sorted) {
    let cur = n.st;
    const end = n.st + n.dur;
    let firstPiece = true;
    while (cur < end - 0.01) {
      const mIdx = Math.floor((cur + 0.0005) / beatsPerMeasure);
      if (mIdx < 0 || mIdx >= totalMeasures) break;
      const barStart = mIdx * beatsPerMeasure;
      const barEnd = (mIdx + 1) * beatsPerMeasure;
      const segEnd = Math.min(end, barEnd);
      const segDur = segEnd - cur;
      const crossesBar = end > barEnd + 0.02;

      const pieces = decomposeIntraBarDur(cur - barStart, segDur, beatsPerMeasure);
      let subCur = cur;
      for (let pi = 0; pi < pieces.length; pi++) {
        const pDur = pieces[pi];
        const isLastSub = pi === pieces.length - 1;
        const pEnd = isLastSub ? segEnd : Math.min(segEnd, subCur + pDur);
        byMeasure[mIdx].notes.push({
          st: subCur,
          dur: pEnd - subCur,
          end: pEnd,
          midi: n.midi,
          syl: firstPiece ? n.syl : '',
          tieFromPrev: !firstPiece,
          tieToNext: !isLastSub || crossesBar,
          intraTieToNext: !isLastSub,
          origStart: n.st,
          origEnd: end
        });
        subCur = pEnd;
        firstPiece = false;
      }
      cur = segEnd;
    }
  }

  // Calcul exact des silences par mesure (respect de la barre médiane en 4/4 + silences pointés propres)
  const restValues = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25, 0.125];
  const pushRestSpan = (bucket, startBeat, endBeat, mStart) => {
    let gCur = startBeat;
    let guard = 0;
    while (endBeat - gCur >= 0.12 && guard < 16) {
      guard += 1;
      const rel = gCur - mStart;
      let gap = endBeat - gCur;
      // Ne pas traverser le milieu d'une mesure 4/4 avec un silence de 2 temps débutant sur le 2e temps
      if (Math.abs(beatsPerMeasure - 4) < 0.05 && rel > 0.05 && rel < 1.98 && rel + gap > 2.02) {
        gap = 2 - rel;
      }
      const step = restValues.find((rv) => {
        if (rv > gap + 0.03) return false;
        // Autoriser les silences pointés (3 ou 1.5) uniquement sur temps forts
        if (rv === 3 && rel > 0.05) return false;
        if (rv === 1.5 && Math.abs((rel * 2) % 3) > 0.05 && rel > 0.05 && Math.abs(rel - 2) > 0.05) return false;
        return true;
      }) || 0.25;
      bucket.rests.push({ st: gCur, dur: step, whole: false });
      gCur += step;
    }
  };

  for (let mIdx = 0; mIdx < totalMeasures; mIdx++) {
    const mStart = mIdx * beatsPerMeasure;
    const mEnd = mStart + beatsPerMeasure;
    const mNotes = byMeasure[mIdx].notes;
    if (mNotes.length === 0) {
      byMeasure[mIdx].rests.push({ st: mStart + beatsPerMeasure * 0.5, dur: beatsPerMeasure, whole: true });
      continue;
    }
    let cursor = mStart;
    for (const sn of mNotes) {
      if (sn.st - cursor >= 0.18) {
        pushRestSpan(byMeasure[mIdx], cursor, sn.st, mStart);
      }
      if (sn.end > cursor) cursor = sn.end;
    }
    if (mEnd - cursor >= 0.18) {
      pushRestSpan(byMeasure[mIdx], cursor, mEnd, mStart);
    }
  }

  return byMeasure;
}

/** Estime la largeur visuelle exacte d'une syllabe polyphonique en Georgia 10.2px */
function measurePolyLyricWidth(syl) {
  if (!syl) return 0;
  const clean = syl.endsWith('-') ? syl.slice(0, -1) : syl;
  let units = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if ('ilíìîïj.,;:\'!- '.includes(ch)) units += 0.34;
    else if ('mwMWÆŒæœ'.includes(ch)) units += 0.86;
    else if (ch >= 'A' && ch <= 'Z') units += 0.72;
    else units += 0.54;
  }
  return Math.max(8, units * 10.2);
}

/**
 * Pré-calcule les métadonnées d'espacement d'une mesure (largeurs de paroles & altérations)
 * pour le moteur ressort-et-tige (Spring-and-Rod) façon Bärenreiter / LilyPond :
 * garantit 0 collision de syllabes et 0 collision d'altérations !
 */
function buildMeasureSpacingProfile(measureIndex0, voiceMeasuresList, voices, beatsPerMeasure, keySig, keyAlterMap, minorTonicPc, prevAlteredPerVoice) {
  const mStart = measureIndex0 * beatsPerMeasure;
  const onsetsSet = new Set([0, beatsPerMeasure]);
  const accPadBefore = new Map(); // relBeat -> extra px before onset
  const sylHalfW = new Map(); // relBeat -> max half-width of syllable at onset
  const sylEndHyphen = new Map(); // relBeat -> whether any voice has a trailing hyphen here

  for (let vi = 0; vi < voices.length; vi++) {
    const bucket = voiceMeasuresList[vi]?.[measureIndex0];
    if (!bucket) continue;
    const measAlter = new Map();
    const prevSet = prevAlteredPerVoice[vi] || new Set();
    const nextSet = new Set();

    for (const sn of bucket.notes) {
      const rel = Math.max(0, Math.min(beatsPerMeasure, Math.round((sn.st - mStart) * 32) / 32));
      onsetsSet.add(rel);
      const sp = spellMidiForKey(sn.midi, voices[vi].clef, keySig, minorTonicPc);
      const pKey = `${sp.diaIdx}:${sp.oct}`;
      const activeAlter = measAlter.has(pKey) ? measAlter.get(pKey) : keyAlterMap[sp.diaIdx];
      if (!sn.tieFromPrev) {
        if (sp.alter !== activeAlter) {
          accPadBefore.set(rel, Math.max(accPadBefore.get(rel) || 0, 10.5));
          measAlter.set(pKey, sp.alter);
          if (sp.alter !== keyAlterMap[sp.diaIdx]) nextSet.add(pKey);
        } else if (prevSet.has(pKey) && !measAlter.has(pKey)) {
          accPadBefore.set(rel, Math.max(accPadBefore.get(rel) || 0, 14.0));
          measAlter.set(pKey, sp.alter);
        }
      }
      if (sn.syl && !sn.tieFromPrev) {
        const hw = measurePolyLyricWidth(sn.syl) / 2;
        sylHalfW.set(rel, Math.max(sylHalfW.get(rel) || 0, hw));
        if (sn.syl.endsWith('-')) sylEndHyphen.set(rel, true);
      }
    }
    for (const rs of bucket.rests) {
      if (!rs.whole) {
        const rel = Math.max(0, Math.min(beatsPerMeasure, Math.round((rs.st - mStart) * 32) / 32));
        onsetsSet.add(rel);
      }
    }
    prevAlteredPerVoice[vi] = nextSet;
  }

  const pts = Array.from(onsetsSet).sort((a, b) => a - b);
  const firstSylHW = sylHalfW.get(pts[0]) || 0;
  const firstAcc = accPadBefore.get(pts[0]) || 0;
  const padL = Math.max(12, firstSylHW + 3.5, 9 + firstAcc);

  const weights = [];
  let sumW = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dt = Math.max(0.0625, pts[i + 1] - pts[i]);
    const rhythmic = 22 * Math.pow(dt, 0.58);
    const curHW = sylHalfW.get(pts[i]) || 0;
    const nxtHW = (i + 1 < pts.length - 1) ? (sylHalfW.get(pts[i + 1]) || 0) : 0;
    const nxtAcc = (i + 1 < pts.length - 1) ? (accPadBefore.get(pts[i + 1]) || 0) : 0;
    const hyphenExtra = sylEndHyphen.get(pts[i]) ? 7.5 : 5.0;
    const lyricMin = (curHW > 0 && nxtHW > 0) ? (curHW + nxtHW + hyphenExtra) : (curHW > 0 ? curHW + 5 : 0);
    const noteMin = 10.5 + nxtAcc;
    const w = Math.max(rhythmic, lyricMin, noteMin);
    weights.push(w);
    sumW += w;
  }

  const lastNoteRel = pts.length >= 2 ? pts[pts.length - 2] : 0;
  const lastSylHW = sylHalfW.get(lastNoteRel) || 0;
  const padR = Math.max(9, lastSylHW * 0.45 + 4);
  const naturalW = Math.max(52, padL + sumW + padR);

  return { pts, weights, sumW, padL, padR, naturalW };
}

/** Construit un mappeur élastique à partir du profil Spring-and-Rod d'une mesure */
function createElasticMapperFromProfile(profile, beatsPerMeasure, barLeftX, barRightX) {
  const { pts, weights, sumW, padL, padR } = profile;
  const xLeft = barLeftX + padL;
  const xRight = Math.max(xLeft + 14, barRightX - padR);
  const span = Math.max(14, xRight - xLeft);
  const xs = [xLeft];
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    xs.push(xLeft + (acc / Math.max(1e-6, sumW)) * span);
  }
  return {
    relBeatToX(relB) {
      const b = Math.max(0, Math.min(beatsPerMeasure, relB));
      for (let i = 0; i < pts.length - 1; i++) {
        if (b <= pts[i + 1] + 1e-6) {
          const frac = (b - pts[i]) / Math.max(1e-6, pts[i + 1] - pts[i]);
          return xs[i] + frac * (xs[i + 1] - xs[i]);
        }
      }
      return xs[xs.length - 1];
    },
    xToRelBeat(xVal) {
      const x = Math.max(xLeft, Math.min(xRight, xVal));
      for (let i = 0; i < xs.length - 1; i++) {
        if (x <= xs[i + 1] + 1e-6) {
          const frac = (x - xs[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
          return pts[i] + frac * (pts[i + 1] - pts[i]);
        }
      }
      return beatsPerMeasure;
    }
  };
}

function isDottedDuration(dur) {
  return (
    Math.abs(dur - 6.0) < 0.12 ||
    Math.abs(dur - 3.0) < 0.08 ||
    Math.abs(dur - 1.5) < 0.06 ||
    Math.abs(dur - 0.75) < 0.04 ||
    Math.abs(dur - 0.375) < 0.025
  );
}

export function renderPolyphonyInteractiveScore(work, options = {}) {
  const voices = work.voices || [];
  const timeSigNum = Math.max(1, Math.min(12, Number(work.timeSig?.[0]) || 4));
  const timeSigDen = [1, 2, 4, 8].includes(Number(work.timeSig?.[1])) ? Number(work.timeSig[1]) : 4;
  const beatsPerMeasure = timeSigNum * (4 / timeSigDen);
  const keySig = Math.max(-7, Math.min(7, Number(work.keySig) || 0));
  const keyAlterMap = buildKeySigAlterMap(keySig);
  const minorTonicPc = detectMinorTonicPc(voices, keySig);
  const beatGroupSize = (timeSigDen === 8 && timeSigNum % 3 === 0) ? 1.5 : (timeSigDen === 2 ? 2.0 : 1.0);
  const halfBarSize = (Math.abs(beatsPerMeasure - 4) < 0.05) ? 2.0 : beatGroupSize;
  const isChoraleWork = /\bchoral\b/i.test(work.title || '');

  // Compute true musical end across all voices so no trailing notes are ever clipped
  let maxNoteEnd = Number(work.totalBeats) || 16;
  for (const v of voices) {
    for (const n of v.notes || []) {
      const end = (Number(n[0]) || 0) + (Number(n[1]) || 0);
      if (end > maxNoteEnd) maxNoteEnd = end;
    }
  }
  const totalMeasures = Math.max(1, Math.ceil(maxNoteEnd / beatsPerMeasure));
  const voiceMeasuresList = voices.map((v) => buildPolyMeasureSegments(v.notes || [], totalMeasures, beatsPerMeasure));
  const voiceHasLyricsList = voices.map((v) => (v.notes || []).some((n) => Boolean(n[3])));

  // Détection exacte des cadences unanimes de Choral (ex. Bach BWV 227) pour points d'orgue authentiques
  const choraleFermataMeasures = new Set();
  if (isChoraleWork && voices.length >= 2) {
    for (let mIdx = 0; mIdx < totalMeasures; mIdx++) {
      const mEnd = (mIdx + 1) * beatsPerMeasure;
      let commonStart = null;
      let unanimous = true;
      for (let vi = 0; vi < voices.length; vi++) {
        const mNotes = voiceMeasuresList[vi][mIdx]?.notes || [];
        if (mNotes.length === 0) { unanimous = false; break; }
        const lastN = mNotes[mNotes.length - 1];
        if (lastN.dur < 1.9 || Math.abs(lastN.end - mEnd) > 0.06 || lastN.tieToNext) {
          unanimous = false;
          break;
        }
        if (commonStart === null) commonStart = lastN.st;
        else if (Math.abs(lastN.st - commonStart) > 0.06) { unanimous = false; break; }
      }
      if (unanimous) choraleFermataMeasures.add(mIdx);
    }
  }

  // Pré-calcul des profils Spring-and-Rod (paroles + altérations) pour chaque mesure
  const measureProfiles = [];
  const prevAlteredPerVoice = voices.map(() => new Set());
  for (let mIdx = 0; mIdx < totalMeasures; mIdx++) {
    measureProfiles.push(buildMeasureSpacingProfile(
      mIdx, voiceMeasuresList, voices, beatsPerMeasure, keySig, keyAlterMap, minorTonicPc, prevAlteredPerVoice
    ));
  }

  // Densité responsive façon Bärenreiter : 2 mesures sur mobile (très lisibles !), 3 sur tablette, 4 sur bureau
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const measuresPerSystem = options.measuresPerSystem || (vw < 520 ? 2 : (vw < 860 ? 3 : 4));

  const width = vw < 520 ? 460 : (vw < 860 ? 660 : 800);
  const staffGap = 6.6;
  const sBravura = staffGap / BRAVURA_UNITS_PER_SPACE;
  const headHalfW = 213 * sBravura;
  const stemStrokeW = 0.92;
  const keySigW = Math.abs(keySig) * 7.0 + (keySig !== 0 ? 7 : 0);
  const baseLeftMargin = 58 + keySigW;
  const rightMargin = 10;
  const topPad = 20;

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow is-polyphony-flow';

  const systemMeta = [];
  let currentFocusVoiceId = '';
  let loopHighlight = { enabled: false, startBeat: 0, endBeat: 0 };

  // Pré-calcul dynamique des hauteurs par système (espacement compact Bärenreiter, 0 collision même sur lignes supp.)
  function computeSystemVerticalLayout(fromM, mCount) {
    const voiceLayouts = [];
    let curTop = topPad + 12;
    for (let vi = 0; vi < voices.length; vi++) {
      const vm = voiceMeasuresList[vi];
      let minStep = 0;
      let maxStep = 8;
      let hasSysLyrics = false;
      let hasSysFermata = false;
      for (let mi = 0; mi < mCount; mi++) {
        const mAbs = fromM - 1 + mi;
        const bkt = vm[mAbs];
        if (choraleFermataMeasures.has(mAbs) || mAbs === totalMeasures - 1) hasSysFermata = true;
        for (const sn of bkt?.notes || []) {
          const sp = spellMidiForKey(sn.midi, voices[vi].clef, keySig, minorTonicPc);
          if (sp.step < minStep) minStep = sp.step;
          if (sp.step > maxStep) maxStep = sp.step;
          if (sn.syl && !sn.tieFromPrev) hasSysLyrics = true;
        }
      }
      const highExt = Math.max(
        hasSysFermata ? 15 : 8,
        maxStep >= 9 ? (maxStep - 8) * (staffGap / 2) + (hasSysFermata ? 14 : 10) : (maxStep >= 7 ? 10 : 8)
      );
      if (vi === 0) {
        curTop = Math.max(topPad + 10, topPad + highExt);
      } else {
        curTop += highExt + 4;
      }
      const stTop = curTop;
      const stBottom = stTop + 4 * staffGap;
      const lowNoteDrop = minStep <= -1 ? Math.abs(minStep) * (staffGap / 2) + 11 : (minStep <= 2 ? 9 : 6);
      const clefBotDrop = voices[vi].clef === 'G8' ? 20 : (voices[vi].clef === 'G' ? 12 : 4);
      const sylY = stBottom + Math.max(18, lowNoteDrop + 9, clefBotDrop + 3);
      const voiceBottom = hasSysLyrics ? (sylY + 7) : (stBottom + Math.max(12, lowNoteDrop, clefBotDrop));
      voiceLayouts.push({ stTop, stBottom, sylY, hasSysLyrics, minStep, maxStep });
      curTop = voiceBottom;
    }
    const sysH = Math.ceil(curTop + 10);
    return { voiceLayouts, sysH };
  }

  let sIdx = 0;
  let fromM = 1;
  while (fromM <= totalMeasures) {
    const isFirstSys = sIdx === 0;
    const timeSigW = isFirstSys ? (timeSigNum >= 10 ? 25 : 20) : 0;
    const contentStartX = baseLeftMargin + timeSigW;
    const usableW = Math.max(180, width - contentStartX - rightMargin);

    // Découpage dynamique des systèmes selon la largeur réelle (Spring-and-Rod) :
    // garantit 0 collision de paroles même sur les fugues denses en doubles croches !
    let mCount = 1;
    let sumRawNat = measureProfiles[fromM - 1].naturalW;
    while (mCount < measuresPerSystem && fromM + mCount <= totalMeasures) {
      const nextW = measureProfiles[fromM - 1 + mCount].naturalW;
      if (sumRawNat + nextW > usableW * 1.04) break;
      sumRawNat += nextW;
      mCount += 1;
    }
    const toM = fromM + mCount - 1;
    const fromBeat = (fromM - 1) * beatsPerMeasure;
    const toBeat = toM * beatsPerMeasure;

    // Largeurs de mesures proportionnelles au contenu réel (sans jamais écraser une mesure dense)
    const natWs = [];
    for (let mi = 0; mi < mCount; mi++) {
      natWs.push(measureProfiles[fromM - 1 + mi].naturalW);
    }
    const minBarW = Math.max(48, usableW / Math.max(4, measuresPerSystem * 1.55));
    const clampedNat = natWs.map((w) => Math.max(minBarW, w));
    const sumNat = clampedNat.reduce((a, b) => a + b, 0);
    const isFinalShortSys = toM === totalMeasures && mCount < measuresPerSystem && totalMeasures > measuresPerSystem && sumNat < usableW * 0.72;
    const totalSysContentW = isFinalShortSys ? Math.max(usableW * 0.55, Math.min(usableW, sumNat * 1.12)) : usableW;

    const barXs = [contentStartX];
    let bxAcc = contentStartX;
    for (let mi = 0; mi < mCount; mi++) {
      bxAcc += (clampedNat[mi] / Math.max(1e-6, sumNat)) * totalSysContentW;
      barXs.push(bxAcc);
    }
    const sysEndX = barXs[barXs.length - 1];

    const mappers = [];
    for (let mi = 0; mi < mCount; mi++) {
      const mAbsIdx = fromM - 1 + mi;
      mappers.push(createElasticMapperFromProfile(measureProfiles[mAbsIdx], beatsPerMeasure, barXs[mi], barXs[mi + 1]));
    }

    const beatToX = (beatVal) => {
      const clampedRel = Math.max(0, Math.min(mCount * beatsPerMeasure, beatVal - fromBeat));
      if (clampedRel >= mCount * beatsPerMeasure - 1e-6) return sysEndX - 9;
      const mi = Math.min(mCount - 1, Math.floor(clampedRel / beatsPerMeasure));
      const relB = clampedRel - mi * beatsPerMeasure;
      return mappers[mi].relBeatToX(relB);
    };

    const xToBeat = (relX) => {
      let mi = mCount - 1;
      for (let i = 0; i < mCount; i++) {
        if (relX <= barXs[i + 1]) { mi = i; break; }
      }
      const relB = mappers[mi].xToRelBeat(relX);
      return fromBeat + mi * beatsPerMeasure + relB;
    };

    const vLayout = computeSystemVerticalLayout(fromM, mCount);
    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row poly-system-row';
    sysDiv.dataset.sysIdx = String(sIdx);
    sysDiv.dataset.fromM = String(fromM);
    sysDiv.dataset.toM = String(toM);
    sysDiv.style.aspectRatio = `${width} / ${vLayout.sysH}`;

    const sm = {
      sIdx,
      el: sysDiv,
      rendered: false,
      playhead: null,
      loopRect: null,
      voiceGroups: [],
      fromM,
      toM,
      mCount,
      fromBeat,
      toBeat,
      isFirstSys,
      contentStartX,
      barXs,
      sysEndX,
      vLayout,
      beatToX,
      xToBeat,
      notes: []
    };

    wrapper.appendChild(sysDiv);
    systemMeta.push(sm);
    sIdx += 1;
    fromM = toM + 1;
  }

  function updateLoopRectOnSystem(sm) {
    if (!sm?.loopRect) return;
    if (!loopHighlight.enabled || loopHighlight.endBeat <= sm.fromBeat || loopHighlight.startBeat >= sm.toBeat) {
      sm.loopRect.setAttribute('display', 'none');
      return;
    }
    const x1 = sm.beatToX(Math.max(sm.fromBeat, loopHighlight.startBeat)) - 6;
    const x2 = sm.beatToX(Math.min(sm.toBeat, loopHighlight.endBeat)) + 6;
    sm.loopRect.setAttribute('x', String(Math.max(sm.contentStartX, x1)));
    sm.loopRect.setAttribute('width', String(Math.max(8, Math.min(sm.sysEndX, x2) - Math.max(sm.contentStartX, x1))));
    sm.loopRect.removeAttribute('display');
  }

  function hydrateSystem(sm) {
    if (!sm || sm.rendered) return;
    sm.rendered = true;

    const { voiceLayouts, sysH } = sm.vLayout;
    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${sysH}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': L(`Partition ${work.title}, mesures ${sm.fromM} à ${sm.toM}`, `Score ${work.title}, measures ${sm.fromM} to ${sm.toM}`, `Partitura ${work.title}, compases ${sm.fromM} a ${sm.toM}`)
    });

    const topStaffTop = voiceLayouts[0]?.stTop ?? (topPad + 12);
    const lastStaffBottom = voiceLayouts[voiceLayouts.length - 1]?.stBottom ?? (topStaffTop + 4 * staffGap);

    // Bandeau discret pour boucle A–B sur mesures
    const loopRect = svgEl('rect', {
      x: sm.contentStartX, y: topStaffTop - 6, width: 0, height: (lastStaffBottom - topStaffTop) + 14,
      rx: 4, fill: 'rgba(182, 134, 48, 0.13)', stroke: 'rgba(182, 134, 48, 0.42)', 'stroke-width': 0.9,
      display: 'none'
    });
    sm.loopRect = loopRect;
    svg.appendChild(loopRect);
    updateLoopRectOnSystem(sm);

    // Numéro de mesure façon Bärenreiter : net et italique au-dessus du début de système
    svg.appendChild(svgEl('text', {
      x: 28.5, y: Math.max(12, topStaffTop - 8),
      'font-size': 10.2, 'font-style': 'italic', 'font-weight': '600',
      'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor', opacity: '0.84'
    }, String(sm.fromM)));

    // Crochet choral gravé SMuFL Bravura + ligne de barre système gauche continue
    drawBravuraChoralBracket(svg, 22.0, topStaffTop, lastStaffBottom, staffGap);
    svg.appendChild(svgEl('line', {
      x1: 28.5, y1: topStaffTop, x2: 28.5, y2: lastStaffBottom,
      stroke: 'currentColor', 'stroke-opacity': '0.9', 'stroke-width': 0.95
    }));

    // Barres de mesure continues nettes façon Bärenreiter + double barre finale
    for (let mi = 1; mi <= sm.mCount; mi++) {
      const bx = sm.barXs[mi];
      const isFinalBar = mi === sm.mCount && sm.toM === totalMeasures;
      if (isFinalBar) {
        svg.appendChild(svgEl('line', {
          x1: bx - 3.8, y1: topStaffTop, x2: bx - 3.8, y2: lastStaffBottom,
          stroke: 'currentColor', 'stroke-opacity': '0.92', 'stroke-width': 1.0
        }));
        svg.appendChild(svgEl('line', {
          x1: bx - 0.8, y1: topStaffTop, x2: bx - 0.8, y2: lastStaffBottom,
          stroke: 'currentColor', 'stroke-opacity': '0.96', 'stroke-width': 2.6
        }));
      } else {
        svg.appendChild(svgEl('line', {
          x1: bx, y1: topStaffTop, x2: bx, y2: lastStaffBottom,
          stroke: 'currentColor', 'stroke-opacity': '0.84', 'stroke-width': 0.88
        }));
      }
    }

    const playhead = svgEl('line', {
      x1: sm.contentStartX + 12, y1: topStaffTop - 5, x2: sm.contentStartX + 12, y2: lastStaffBottom + 6,
      class: 'poly-playhead'
    });
    sm.playhead = playhead;

    const sysNotes = [];
    const sysVoiceGroups = [];

    voices.forEach((v, vIdx) => {
      const vl = voiceLayouts[vIdx];
      const stTop = vl.stTop;
      const stBottom = vl.stBottom;
      const midLineY = stTop + 2 * staffGap;
      const sysSylY = vl.sylY;
      const voiceHasLyrics = voiceHasLyricsList[vIdx];
      const vg = svgEl('g', { class: 'poly-voice-group', 'data-voice-id': v.id });
      if (currentFocusVoiceId) {
        vg.classList.toggle('is-voice-focus', v.id === currentFocusVoiceId);
        vg.classList.toggle('is-voice-dim', v.id !== currentFocusVoiceId);
      }
      sysVoiceGroups.push({ voiceId: v.id, el: vg });

      // Libellé de pupitre sobre en serif à gauche du crochet choral
      vg.appendChild(svgEl('text', {
        x: 18.8, y: stTop + 16.5, 'text-anchor': 'end',
        'font-size': v.id.length > 2 ? 8.8 : 10.2, 'font-weight': '700',
        'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor', opacity: '0.88'
      }, v.id));

      // 5 lignes de portée fines et nettes façon Bärenreiter
      for (let l = 0; l < 5; l++) {
        const y = stTop + l * staffGap;
        vg.appendChild(svgEl('line', {
          x1: 28.5, y1: y, x2: sm.sysEndX, y2: y,
          stroke: 'currentColor', 'stroke-opacity': '0.72', 'stroke-width': 0.68
        }));
      }

      // Clé calligraphique Bravura
      drawVectorClef(vg, 32.5, stTop, staffGap, v.clef);

      // Armure Bravura
      if (keySig !== 0) {
        const ksG = svgEl('g', { class: 'chant-keysig-el' });
        const stepsArr = keySig > 0
          ? (v.clef === 'F' ? SHARP_STEPS_F : SHARP_STEPS_G)
          : (v.clef === 'F' ? FLAT_STEPS_F : FLAT_STEPS_G);
        const accKind = keySig > 0 ? 1 : -1;
        const countAcc = Math.abs(keySig);
        for (let ai = 0; ai < countAcc; ai++) {
          const ax = 57.0 + ai * 7.0;
          const ay = stBottom - stepsArr[ai] * (staffGap / 2);
          drawAccidentalGlyph(ksG, ax, ay, accKind, false, staffGap);
        }
        vg.appendChild(ksG);
      }

      // Chiffrage gravé Bravura (1re portée uniquement)
      if (sm.isFirstSys) {
        const tx = baseLeftMargin + (timeSigNum >= 10 ? 12 : 9.5);
        drawBravuraTimeSig(vg, tx, stTop, staffGap, timeSigNum, timeSigDen);
      }

      const vm = voiceMeasuresList[vIdx];
      let prevMeasAlteredKeys = new Set();
      // Récupérer les altérations de la mesure précédant ce système pour des altérations de précaution exactes
      if (sm.fromM > 1) {
        const prevBkt = vm[sm.fromM - 2];
        for (const sn of prevBkt?.notes || []) {
          const sp = spellMidiForKey(sn.midi, v.clef, keySig, minorTonicPc);
          if (sp.alter !== keyAlterMap[sp.diaIdx]) prevMeasAlteredKeys.add(`${sp.diaIdx}:${sp.oct}`);
        }
      }

      const allSysPrepared = [];
      let prevSylInfo = null; // { x, rightX, y, endsHyphen, melismaEndX }

      for (let mi = 0; mi < sm.mCount; mi++) {
        const mAbsIdx = sm.fromM - 1 + mi;
        const bucket = vm[mAbsIdx] || { notes: [], rests: [] };
        const mStart = mAbsIdx * beatsPerMeasure;
        const measAlter = new Map();
        const curMeasAlteredKeys = new Set();

        // 1. Silences gravés Bravura
        for (const rs of bucket.rests) {
          const rx = rs.whole
            ? ((sm.barXs[mi] + sm.barXs[mi + 1]) / 2)
            : sm.beatToX(rs.st);
          drawVectorRest(vg, rx, stTop, staffGap, rs.dur, rs.whole);
        }

        // 2. Préparer les notes de la mesure + détection des accords simultanés & syllabes
        let curMelismaId = -1;
        const prepared = bucket.notes.map((sn, idxInMeas) => {
          const nx = sm.beatToX(sn.st);
          const { step, diaIdx, alter, oct } = spellMidiForKey(sn.midi, v.clef, keySig, minorTonicPc);
          const clampedStep = Math.max(-7, Math.min(15, step));
          const ny = stBottom - clampedStep * (staffGap / 2);
          const beatSlot = Math.floor(((sn.st - mStart) + 0.001) / beatGroupSize);
          const halfSlot = Math.floor(((sn.st - mStart) + 0.001) / halfBarSize);
          if (sn.syl && !sn.tieFromPrev) curMelismaId = idxInMeas;
          return {
            sn,
            mi,
            mAbsIdx,
            nx,
            drawX: nx,
            ny,
            step: clampedStep,
            diaIdx,
            alter,
            oct,
            beatSlot,
            halfSlot,
            melismaId: curMelismaId,
            beamable: sn.dur <= 0.62 && sn.dur >= 0.09
          };
        });

        // Gestion propre des secondes dans un accord simultané au sein d'une même voix
        for (let pi = 1; pi < prepared.length; pi++) {
          const prevP = prepared[pi - 1];
          const curP = prepared[pi];
          if (Math.abs(curP.sn.st - prevP.sn.st) < 0.025) {
            curP.isChordSibling = true;
            if (Math.abs(curP.step - prevP.step) === 1) {
              curP.drawX = curP.nx + headHalfW * 1.85;
            }
          }
        }

        // 3. Groupement vocal Bärenreiter des ligatures (beaming) :
        //    - Mélismes sur une même syllabe : ligaturés jusqu'à une demi-mesure (ex. 4 croches sur "Stür-" ou "de-")
        //    - Syllabes distinctes sur croches : crochets calligraphiques séparés (ex. "vor" / "den") ; doubles-croches groupées au temps
        //    - Voix sans paroles : ligature métrique classique par temps
        const beamGroupOf = new Map();
        const beamGroups = [];
        let gi = 0;
        while (gi < prepared.length) {
          if (!prepared[gi].beamable || prepared[gi].isChordSibling) { gi += 1; continue; }
          let gj = gi;
          while (gj + 1 < prepared.length) {
            const cur = prepared[gj];
            const nxt = prepared[gj + 1];
            if (!nxt.beamable || nxt.isChordSibling) break;
            if ((nxt.sn.st - cur.sn.end) >= 0.06) break;
            if (voiceHasLyrics) {
              const sameMelisma = !nxt.sn.syl && cur.melismaId >= 0 && cur.melismaId === nxt.melismaId;
              const any16th = cur.sn.dur <= 0.32 || nxt.sn.dur <= 0.32;
              if (any16th) {
                if (nxt.beatSlot !== cur.beatSlot) break;
              } else if (sameMelisma) {
                if (nxt.halfSlot !== cur.halfSlot) break;
              } else {
                break;
              }
            } else if (nxt.beatSlot !== cur.beatSlot) {
              break;
            }
            gj += 1;
          }
          if (gj > gi) {
            const grp = prepared.slice(gi, gj + 1);
            let maxDist = -1;
            let stemDown = false;
            for (const p of grp) {
              const dist = Math.abs(p.step - 4);
              if (dist > maxDist || (dist === maxDist && p.step >= 4)) {
                maxDist = dist;
                stemDown = p.step >= 4;
              }
            }
            const first = grp[0];
            const last = grp[grp.length - 1];
            const rawSlope = (last.ny - first.ny) / Math.max(1, last.nx - first.nx);
            const slope = Math.max(-0.22, Math.min(0.22, rawSlope));
            const has16th = grp.some((p) => p.sn.dur <= 0.32);
            const baseStemLen = has16th ? 24.5 : 21.8;
            let beamY0 = stemDown ? (first.ny + baseStemLen) : (first.ny - baseStemLen);
            const minStem = has16th ? 17.5 : 15.0;
            for (const p of grp) {
              const yAtP = beamY0 + slope * (p.nx - first.nx);
              if (stemDown && yAtP < p.ny + minStem) beamY0 += (p.ny + minStem - yAtP);
              if (!stemDown && yAtP > p.ny - minStem) beamY0 -= (yAtP - (p.ny - minStem));
            }
            const gObj = { grp, stemDown, first, last, beamY0, slope };
            beamGroups.push(gObj);
            for (const p of grp) beamGroupOf.set(p, gObj);
          }
          gi = gj + 1;
        }

        // 4. Dessiner chaque note (tête Bravura, lignes supp., altération, hampe, crochet Bravura, point d'orgue, liaison, parole)
        for (let pi = 0; pi < prepared.length; pi++) {
          const p = prepared[pi];
          const { sn, drawX, nx, ny, step: clampedStep, diaIdx, alter, oct } = p;
          const bGrp = beamGroupOf.get(p);
          const stemDown = bGrp ? bGrp.stemDown : (clampedStep >= 4);
          p.stemDown = stemDown;

          const isBreve = sn.dur >= 7.5;
          const isWhole = !isBreve && sn.dur >= 3.75;
          const isHalf = !isBreve && !isWhole && sn.dur >= 1.85;
          const headKey = isBreve ? 'noteheadDoubleWhole' : (isWhole ? 'noteheadWhole' : (isHalf ? 'noteheadHalf' : 'noteheadBlack'));
          const headGlyph = BRAVURA_GLYPHS[headKey];
          const curHalfW = ((headGlyph?.w || 425) / 2) * sBravura;
          p.headHalfW = curHalfW;

          // Lignes supplémentaires fines façon Bärenreiter
          const ledgerHalfW = curHalfW + 2.4;
          if (clampedStep <= -2) {
            for (let ls = -2; ls >= clampedStep; ls -= 2) {
              const ly = stBottom - ls * (staffGap / 2);
              vg.appendChild(svgEl('line', {
                x1: (drawX - ledgerHalfW).toFixed(2), y1: ly.toFixed(2),
                x2: (drawX + ledgerHalfW).toFixed(2), y2: ly.toFixed(2),
                stroke: 'currentColor', 'stroke-opacity': '0.86', 'stroke-width': 0.85
              }));
            }
          } else if (clampedStep >= 10) {
            for (let ls = 10; ls <= clampedStep; ls += 2) {
              const ly = stBottom - ls * (staffGap / 2);
              vg.appendChild(svgEl('line', {
                x1: (drawX - ledgerHalfW).toFixed(2), y1: ly.toFixed(2),
                x2: (drawX + ledgerHalfW).toFixed(2), y2: ly.toFixed(2),
                stroke: 'currentColor', 'stroke-opacity': '0.86', 'stroke-width': 0.85
              }));
            }
          }

          // Altérations gravées Bravura (par hauteur exacte diaIdx:oct + précaution entre parenthèses Bravura)
          const pitchKey = `${diaIdx}:${oct}`;
          const activeAlter = measAlter.has(pitchKey) ? measAlter.get(pitchKey) : keyAlterMap[diaIdx];
          if (!sn.tieFromPrev) {
            if (alter !== activeAlter) {
              drawAccidentalGlyph(vg, drawX - curHalfW - 4.8, ny, alter, false, staffGap);
              measAlter.set(pitchKey, alter);
              if (alter !== keyAlterMap[diaIdx]) curMeasAlteredKeys.add(pitchKey);
            } else if (prevMeasAlteredKeys.has(pitchKey) && !measAlter.has(pitchKey)) {
              drawAccidentalGlyph(vg, drawX - curHalfW - 6.8, ny, alter, true, staffGap);
              measAlter.set(pitchKey, alter);
            }
          }

          const noteG = svgEl('g', { class: 'chant-note-el poly-note-el' });
          noteG.appendChild(svgEl('circle', { cx: drawX.toFixed(2), cy: ny.toFixed(2), r: 7.8, class: 'chant-note-halo' }));

          // Véritable tête de note calligraphique SMuFL Bravura (ronde, blanche, noire, brève)
          drawBravuraGlyph(noteG, headKey, drawX - (headGlyph?.cx || 213) * sBravura, ny, staffGap, { class: 'chant-note-head' });

          // Point d'augmentation Bravura
          if (isDottedDuration(sn.dur)) {
            const dotY = (clampedStep % 2 === 0) ? (ny - staffGap * 0.44) : ny;
            drawBravuraGlyph(noteG, 'augmentationDot', drawX + curHalfW + 1.8, dotY, staffGap, { class: 'chant-note-head' });
          }

          // Hampe fine Bärenreiter + crochets calligraphiques Bravura (si non ligaturée)
          let stemTipY = ny;
          if (!isWhole && !isBreve && !p.isChordSibling) {
            const sx = stemDown ? (nx - curHalfW + stemStrokeW * 0.5) : (nx + curHalfW - stemStrokeW * 0.5);
            const syStart = stemDown ? (ny + staffGap * 0.14) : (ny - staffGap * 0.14);
            let sy2;
            if (bGrp) {
              sy2 = bGrp.beamY0 + bGrp.slope * (nx - bGrp.first.nx);
            } else {
              const flagLen = sn.dur <= 0.16 ? (staffGap * 4.1) : (sn.dur <= 0.32 ? (staffGap * 3.65) : (staffGap * 3.45));
              const rawSy2 = stemDown ? (ny + flagLen) : (ny - flagLen);
              sy2 = stemDown ? Math.max(rawSy2, midLineY) : Math.min(rawSy2, midLineY);
            }
            stemTipY = sy2;
            noteG.appendChild(svgEl('line', {
              x1: sx.toFixed(2), y1: syStart.toFixed(2), x2: sx.toFixed(2), y2: sy2.toFixed(2),
              stroke: 'currentColor', 'stroke-width': stemStrokeW
            }));

            // Véritables crochets calligraphiques Bravura (8e, 16e, 32e)
            if (!bGrp && sn.dur <= 0.62) {
              const flagKey = sn.dur <= 0.16
                ? (stemDown ? 'flag32ndDown' : 'flag32ndUp')
                : (sn.dur <= 0.32
                  ? (stemDown ? 'flag16thDown' : 'flag16thUp')
                  : (stemDown ? 'flag8thDown' : 'flag8thUp'));
              drawBravuraGlyph(noteG, flagKey, sx - stemStrokeW * 0.5, sy2, staffGap, { class: 'chant-note-head' });
            }
          }
          p.stemTipY = stemTipY;

          // Point d'orgue gravé Bravura (accord final tenu + cadences unanimes de Choral)
          const isFinalHold = mAbsIdx === totalMeasures - 1 && pi === prepared.length - 1 && sn.dur >= 1.85 && sn.end >= maxNoteEnd - 0.5;
          const isChoraleCadence = choraleFermataMeasures.has(mAbsIdx) && pi === prepared.length - 1;
          if (isFinalHold || isChoraleCadence) {
            const topClear = Math.min(stTop - 6.0, ny - 10.5, (!stemDown ? stemTipY - 5.0 : stTop));
            drawFermataGlyph(noteG, drawX, topClear, staffGap);
          }

          // Liaisons de prolongation effilées Bärenreiter (intra-mesure EX. 2+0.5 ET inter-mesures !)
          const tieDir = stemDown ? -1 : 1;
          if (sn.tieFromPrev && mi === 0 && pi === 0) {
            drawTaperedCurve(noteG, nx - 11.5, ny + tieDir * 3.2, nx - curHalfW - 0.8, ny + tieDir * 3.2, tieDir, 1.25, 4.2, 'poly-tie-path');
          }
          if (sn.tieToNext) {
            let tieEndX = null;
            if (sn.intraTieToNext && pi + 1 < prepared.length) {
              tieEndX = prepared[pi + 1].nx - headHalfW - 0.6;
            } else if (mi + 1 < sm.mCount) {
              const nextM = vm[mAbsIdx + 1];
              const nextLinked = nextM?.notes?.find((nn) => nn.tieFromPrev && nn.midi === sn.midi);
              if (nextLinked) tieEndX = sm.beatToX(nextLinked.st) - headHalfW - 0.6;
            }
            const dotOffset = isDottedDuration(sn.dur) ? 5.2 : 0.8;
            const tieStartX = nx + curHalfW + dotOffset;
            if (tieEndX === null) tieEndX = Math.min(sm.sysEndX - 1.2, tieStartX + 12);
            if (tieEndX > tieStartX + 2.8) {
              const spanLen = tieEndX - tieStartX;
              const tieH = Math.max(4.0, Math.min(7.2, spanLen * 0.22));
              drawTaperedCurve(noteG, tieStartX, ny + tieDir * 3.2, tieEndX, ny + tieDir * 3.2, tieDir, 1.35, tieH, 'poly-tie-path');
            }
          }

          // Paroles gravées façon Bärenreiter : 1 ligne droite nette, tirets centrés (ou doubles si large), lignes d'extension sur la ligne de base
          if (sn.syl && !sn.tieFromPrev) {
            const endsHyphen = sn.syl.endsWith('-');
            const cleanTxt = endsHyphen ? sn.syl.slice(0, -1) : sn.syl;
            const approxW = measurePolyLyricWidth(cleanTxt);
            const placedX = Math.max(sm.barXs[mi] + approxW / 2 + 2, Math.min(sm.sysEndX - approxW / 2 - 1, nx));
            const curLeftX = placedX - approxW / 2;

            if (prevSylInfo?.endsHyphen) {
              const gap = curLeftX - prevSylInfo.rightX;
              if (gap >= 54) {
                for (const frac of [0.33, 0.67]) {
                  vg.appendChild(svgEl('text', {
                    x: (prevSylInfo.rightX + gap * frac).toFixed(1), y: sysSylY, 'text-anchor': 'middle',
                    'font-size': 10.2, 'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor'
                  }, '-'));
                }
              } else if (gap >= 8) {
                vg.appendChild(svgEl('text', {
                  x: ((prevSylInfo.rightX + curLeftX) / 2).toFixed(1), y: sysSylY, 'text-anchor': 'middle',
                  'font-size': 10.2, 'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor'
                }, '-'));
              } else {
                vg.appendChild(svgEl('text', {
                  x: (prevSylInfo.rightX + 1.6).toFixed(1), y: sysSylY, 'text-anchor': 'start',
                  'font-size': 10.2, 'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor'
                }, '-'));
              }
            }

            noteG.appendChild(svgEl('text', {
              x: placedX.toFixed(1), y: sysSylY, 'text-anchor': 'middle',
              'font-size': 10.2, 'font-family': 'Georgia, "Times New Roman", serif',
              fill: 'currentColor', class: 'chant-syl-text poly-syl-text'
            }, cleanTxt));

            prevSylInfo = {
              x: placedX,
              rightX: placedX + approxW / 2,
              y: sysSylY,
              endsHyphen,
              melismaEndX: placedX + approxW / 2,
              extenderEl: /** @type {SVGLineElement | null} */ (null)
            };
          } else if (prevSylInfo && !prevSylInfo.endsHyphen && nx > prevSylInfo.melismaEndX + 2.5) {
            // Ligne d'extension de mélisme Bärenreiter : UN SEUL trait continu net sur la ligne de base du texte
            const lineEnd = nx + curHalfW;
            if (prevSylInfo.extenderEl) {
              prevSylInfo.extenderEl.setAttribute('x2', lineEnd.toFixed(1));
              prevSylInfo.melismaEndX = lineEnd;
            } else {
              const lineStart = prevSylInfo.rightX + 2.4;
              if (lineEnd - lineStart >= 3.5) {
                const extLine = svgEl('line', {
                  x1: lineStart.toFixed(1), y1: (sysSylY + 0.6).toFixed(1),
                  x2: lineEnd.toFixed(1), y2: (sysSylY + 0.6).toFixed(1),
                  stroke: 'currentColor', 'stroke-width': 0.72, opacity: '0.88'
                });
                vg.appendChild(extLine);
                prevSylInfo.extenderEl = extLine;
                prevSylInfo.melismaEndX = lineEnd;
              }
            }
          }

          vg.appendChild(noteG);
          sysNotes.push({ start: sn.origStart, end: sn.origEnd, el: noteG, voiceId: v.id });
          allSysPrepared.push(p);
        }

        // 5. Ligatures (beams) gravées en parallélogrammes pleins inclinés façon Bärenreiter
        const beamThick = 3.0;
        const secBeamThick = 2.3;
        const secBeamGap = 4.3;
        for (const bg of beamGroups) {
          const sx1 = bg.stemDown ? (bg.first.nx - headHalfW + stemStrokeW * 0.5) : (bg.first.nx + headHalfW - stemStrokeW * 0.5);
          const sx2 = bg.stemDown ? (bg.last.nx - headHalfW + stemStrokeW * 0.5) : (bg.last.nx + headHalfW - stemStrokeW * 0.5);
          const by1 = bg.beamY0;
          const by2 = bg.beamY0 + bg.slope * (bg.last.nx - bg.first.nx);
          const inDir = bg.stemDown ? -1 : 1; // La barre s'épaissit vers l'intérieur des hampes
          const xL = sx1 - stemStrokeW * 0.5;
          const xR = sx2 + stemStrokeW * 0.5;
          vg.appendChild(svgEl('polygon', {
            points: `${xL.toFixed(2)},${by1.toFixed(2)} ${xR.toFixed(2)},${by2.toFixed(2)} ${xR.toFixed(2)},${(by2 + inDir * beamThick).toFixed(2)} ${xL.toFixed(2)},${(by1 + inDir * beamThick).toFixed(2)}`,
            fill: 'currentColor'
          }));

          // Barres secondaires (doubles croches <= 0.32 et triples croches <= 0.16)
          const drawSubBeams = (maxDur, level) => {
            const off = inDir * (level * secBeamGap);
            for (let k = 0; k < bg.grp.length; k++) {
              if (bg.grp[k].sn.dur > maxDur) continue;
              const curN = bg.grp[k];
              const curSx = bg.stemDown ? (curN.nx - headHalfW + stemStrokeW * 0.5) : (curN.nx + headHalfW - stemStrokeW * 0.5);
              const curBy = bg.beamY0 + bg.slope * (curN.nx - bg.first.nx) + off;
              if (k + 1 < bg.grp.length && bg.grp[k + 1].sn.dur <= maxDur) {
                const nxtN = bg.grp[k + 1];
                const nxtSx = bg.stemDown ? (nxtN.nx - headHalfW + stemStrokeW * 0.5) : (nxtN.nx + headHalfW - stemStrokeW * 0.5);
                const nxtBy = bg.beamY0 + bg.slope * (nxtN.nx - bg.first.nx) + off;
                const sxL = curSx - stemStrokeW * 0.5;
                const sxR = nxtSx + stemStrokeW * 0.5;
                vg.appendChild(svgEl('polygon', {
                  points: `${sxL.toFixed(2)},${curBy.toFixed(2)} ${sxR.toFixed(2)},${nxtBy.toFixed(2)} ${sxR.toFixed(2)},${(nxtBy + inDir * secBeamThick).toFixed(2)} ${sxL.toFixed(2)},${(curBy + inDir * secBeamThick).toFixed(2)}`,
                  fill: 'currentColor'
                }));
              } else if (!(k > 0 && bg.grp[k - 1].sn.dur <= maxDur)) {
                const stubDir = k === 0 ? 1 : -1;
                const stubLen = 6.2;
                const xA = curSx;
                const xB = curSx + stubDir * stubLen;
                const yB = curBy + bg.slope * (stubDir * stubLen);
                vg.appendChild(svgEl('polygon', {
                  points: `${xA.toFixed(2)},${curBy.toFixed(2)} ${xB.toFixed(2)},${yB.toFixed(2)} ${xB.toFixed(2)},${(yB + inDir * secBeamThick).toFixed(2)} ${xA.toFixed(2)},${(curBy + inDir * secBeamThick).toFixed(2)}`,
                  fill: 'currentColor'
                }));
              }
            }
          };
          drawSubBeams(0.32, 1);
          drawSubBeams(0.16, 2);
        }

        prevMeasAlteredKeys = curMeasAlteredKeys;
      }

      // 6. Liaisons de mélisme vocales calligraphiques (slurs Bärenreiter) sans jamais couper une note, hampe ou parole
      if (voiceHasLyrics && allSysPrepared.length >= 2) {
        let si = 0;
        while (si < allSysPrepared.length) {
          const startP = allSysPrepared[si];
          if (!startP.sn.syl || startP.sn.tieFromPrev) { si += 1; continue; }
          let sj = si;
          while (sj + 1 < allSysPrepared.length) {
            const cur = allSysPrepared[sj];
            const nxt = allSysPrepared[sj + 1];
            if (nxt.sn.syl) break;
            if ((nxt.sn.st - cur.sn.end) > 0.06) break;
            sj += 1;
          }
          const spanLen = sj - si + 1;
          if (spanLen >= 2 && spanLen <= 6) {
            const grp = allSysPrepared.slice(si, sj + 1);
            const distinctPitches = new Set(grp.map((p) => p.sn.midi));
            const p1 = grp[0];
            const p2 = grp[grp.length - 1];
            const dx = p2.nx - p1.nx;
            const hasInternalTie = grp.some((p, k) => k < grp.length - 1 && p.sn.tieToNext);
            if (distinctPitches.size >= 2 && dx >= 6 && dx <= 165 && !hasInternalTie) {
              const allStemDown = grp.every((p) => p.stemDown);
              const allStemUp = grp.every((p) => !p.stemDown);
              let slurDir = allStemDown ? -1 : (allStemUp ? 1 : -1);
              // Si un slur en dessous risquerait d'approcher les paroles, basculer proprement au-dessus
              const lowestY = Math.max(...grp.map((p) => p.ny));
              if (slurDir > 0 && lowestY + 13 > sysSylY - 8) slurDir = -1;

              const endClear = (p) => {
                if (slurDir < 0) return (!p.stemDown && p.stemTipY < p.ny - 6) ? (p.stemTipY - 2.2) : (p.ny - staffGap * 0.72);
                return (p.stemDown && p.stemTipY > p.ny + 6) ? (p.stemTipY + 2.2) : (p.ny + staffGap * 0.72);
              };
              const x1 = p1.nx;
              const y1 = endClear(p1);
              const x2 = p2.nx;
              const y2 = endClear(p2);

              let maxBulge = 0;
              for (let k = 1; k < grp.length - 1; k++) {
                const pk = grp[k];
                const t = (pk.nx - x1) / Math.max(1, dx);
                const lineY = y1 + (y2 - y1) * t;
                const obsY = endClear(pk);
                const pen = slurDir < 0 ? (lineY - obsY) : (obsY - lineY);
                if (pen > maxBulge) maxBulge = pen;
              }
              const baseH = Math.max(5.2, Math.min(10.0, dx * 0.14));
              const arcH = Math.min(17.5, baseH + Math.max(0, maxBulge * 1.45 + 1.5));
              drawTaperedCurve(vg, x1, y1, x2, y2, slurDir, 1.42, arcH, 'poly-slur-path');
            }
          }
          si = sj + 1;
        }
      }

      // Si la dernière syllabe du système se termine par un tiret sans suite sur cette portée, l'afficher proprement
      if (prevSylInfo?.endsHyphen) {
        vg.appendChild(svgEl('text', {
          x: (prevSylInfo.rightX + 2.0).toFixed(1), y: prevSylInfo.y, 'text-anchor': 'start',
          'font-size': 10.2, 'font-family': 'Georgia, "Times New Roman", serif', fill: 'currentColor'
        }, '-'));
      }

      svg.appendChild(vg);
    });

    svg.appendChild(playhead);

    if (options.onSeek) {
      svg.style.cursor = 'pointer';
      svg.addEventListener('click', (e) => {
        const rect = svg.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * width;
        const rawBeat = sm.xToBeat(relX);
        const clampedBeat = sm.toM < totalMeasures ? Math.min(sm.toBeat - 0.01, rawBeat) : rawBeat;
        options.onSeek(clampedBeat);
      });
    }

    sm.notes = sysNotes;
    sm.voiceGroups = sysVoiceGroups;
    sm.el.style.aspectRatio = '';
    sm.el.replaceChildren(svg);
  }

  // Hydrate initial systems immediately (first 12 systems = instant paint), lazy-hydrate remaining via IntersectionObserver
  const initialEager = Math.min(systemMeta.length, 12);
  for (let i = 0; i < initialEager; i++) {
    hydrateSystem(systemMeta[i]);
  }

  let io = null;
  if (systemMeta.length > initialEager && typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((entries) => {
      for (const ent of entries) {
        if (ent.isIntersecting) {
          const idx = Number(/** @type {HTMLElement} */ (ent.target).dataset.sysIdx);
          if (Number.isFinite(idx) && systemMeta[idx]) {
            hydrateSystem(systemMeta[idx]);
            if (systemMeta[idx + 1]) hydrateSystem(systemMeta[idx + 1]);
            io.unobserve(ent.target);
          }
        }
      }
    }, { rootMargin: '600px 0px' });
    for (let i = initialEager; i < systemMeta.length; i++) {
      io.observe(systemMeta[i].el);
    }
  } else {
    for (let i = initialEager; i < systemMeta.length; i++) {
      hydrateSystem(systemMeta[i]);
    }
  }

  function setFocusVoice(focusVoiceId) {
    currentFocusVoiceId = focusVoiceId || '';
    for (const sm of systemMeta) {
      if (!sm.rendered) continue;
      for (const vg of sm.voiceGroups) {
        vg.el.classList.toggle('is-voice-focus', Boolean(currentFocusVoiceId && vg.voiceId === currentFocusVoiceId));
        vg.el.classList.toggle('is-voice-dim', Boolean(currentFocusVoiceId && vg.voiceId !== currentFocusVoiceId));
      }
    }
  }

  let lastActiveSys = -1;
  let userScrollPausedUntil = 0;
  let autoFollowPaused = false;
  const activeNotesSet = new Set();

  const onUserScrollIntent = () => {
    if (lastActiveSys >= 0) {
      userScrollPausedUntil = Date.now() + 6000;
      if (!autoFollowPaused) {
        autoFollowPaused = true;
        options.onAutoFollowChange?.(true);
      }
    }
  };
  window.addEventListener('wheel', onUserScrollIntent, { passive: true });
  window.addEventListener('touchmove', onUserScrollIntent, { passive: true });

  function resumeAutoFollow() {
    userScrollPausedUntil = 0;
    autoFollowPaused = false;
    options.onAutoFollowChange?.(false);
    if (lastActiveSys >= 0 && systemMeta[lastActiveSys]) {
      const targetEl = systemMeta[lastActiveSys].el;
      const tall = targetEl.offsetHeight > window.innerHeight - 220;
      targetEl.scrollIntoView({ behavior: 'smooth', block: tall ? 'start' : 'center' });
    }
  }

  function destroy() {
    if (io) {
      io.disconnect();
      io = null;
    }
    window.removeEventListener('wheel', onUserScrollIntent);
    window.removeEventListener('touchmove', onUserScrollIntent);
  }

  // Binary search on actual Spring-and-Rod [fromBeat, toBeat) bounds (variable measures per system)
  function findSystemIndexForBeat(beat) {
    if (!systemMeta.length) return -1;
    let lo = 0;
    let hi = systemMeta.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beat >= systemMeta[mid].toBeat - 1e-6) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  function updatePlaybackVisual(curBeat, isPlaying) {
    if (autoFollowPaused && Date.now() >= userScrollPausedUntil) {
      autoFollowPaused = false;
      options.onAutoFollowChange?.(false);
    }
    if (!isPlaying && curBeat <= 0.01) {
      for (const n of activeNotesSet) n.classList.remove('is-note-active');
      activeNotesSet.clear();
      if (lastActiveSys >= 0 && systemMeta[lastActiveSys]) {
        systemMeta[lastActiveSys].el.classList.remove('is-sys-active');
        systemMeta[lastActiveSys].playhead?.classList.remove('is-visible');
      }
      lastActiveSys = -1;
      return;
    }

    // Locate current system using exact Spring-and-Rod [fromBeat, toBeat) bounds (O(log N))
    const targetIdx = findSystemIndexForBeat(curBeat);
    const curSys = systemMeta[targetIdx];
    if (!curSys) return;
    if (!curSys.rendered) hydrateSystem(curSys);
    if (systemMeta[targetIdx + 1] && !systemMeta[targetIdx + 1].rendered) hydrateSystem(systemMeta[targetIdx + 1]);

    // Move playhead using the EXACT same piecewise beatToX coordinate mapper as notes!
    const px = curSys.beatToX(curBeat);
    curSys.playhead.setAttribute('x1', String(px));
    curSys.playhead.setAttribute('x2', String(px));
    curSys.playhead.classList.add('is-visible');

    const nextNotes = new Set();
    for (const h of curSys.notes) {
      if (curBeat >= h.start - 0.03 && curBeat <= h.end + 0.03) {
        nextNotes.add(h.el);
      }
    }
    for (const n of activeNotesSet) {
      if (!nextNotes.has(n)) {
        n.classList.remove('is-note-active');
        activeNotesSet.delete(n);
      }
    }
    for (const n of nextNotes) {
      if (!activeNotesSet.has(n)) {
        n.classList.add('is-note-active');
        activeNotesSet.add(n);
      }
    }

    if (curSys.sIdx !== lastActiveSys) {
      if (lastActiveSys >= 0 && systemMeta[lastActiveSys]) {
        systemMeta[lastActiveSys].el.classList.remove('is-sys-active');
        systemMeta[lastActiveSys].playhead?.classList.remove('is-visible');
      }
      lastActiveSys = curSys.sIdx;
      curSys.el.classList.add('is-sys-active');
      if (isPlaying && Date.now() >= userScrollPausedUntil) {
        const r = curSys.el.getBoundingClientRect();
        const isTall = curSys.el.offsetHeight > window.innerHeight - 220;
        if (r.top < 84 || r.bottom > window.innerHeight - 150) {
          curSys.el.scrollIntoView({ behavior: 'smooth', block: isTall ? 'nearest' : 'center' });
        }
      }
    }
  }

  function setLoopRange(enabled, startBeat = 0, endBeat = 0) {
    loopHighlight = {
      enabled: Boolean(enabled && endBeat > startBeat),
      startBeat: Number(startBeat) || 0,
      endBeat: Number(endBeat) || 0
    };
    for (const sm of systemMeta) {
      if (sm.rendered) updateLoopRectOnSystem(sm);
    }
  }

  return {
    element: wrapper,
    totalMeasures,
    effectiveTotalBeats: maxNoteEnd,
    setFocusVoice,
    setLoopRange,
    updatePlaybackVisual,
    resumeAutoFollow,
    destroy,
    getRenderedSystemCount: () => systemMeta.filter((sm) => sm.rendered).length
  };
}

/* =========================================================
   4. MOTEUR AUDIO SACRÉ WEB AUDIO HAUTE FIDÉLITÉ (v18)
   - Synthèse temps réel Web Audio 44,1 / 48 kHz sans aliasing (PeriodicWave)
   - 3 timbres sacrés chaleureux : Orgue doux · Chœur sacré · Piano feutré
   - Réverbération cathédrale veloutée (ConvolverNode stéréo hors ligne)
   - Enveloppes ADSR sans clic (envGain initialisé à 0.0001 dès la création)
   - Compatible WebKit/iOS Safari (zéro double osc.stop(), unlock synchrone)
   - Gain staging strict par pupitre + Compresseur / Limiteur Master double étage
   - Tempo BPM fluide sans coupure des notes tenues + fin de réverbération préservée
   ========================================================= */
function midiToFreq(midi, tuningA4 = 440) {
  return (Number(tuningA4) || 440) * Math.pow(2, (midi - 69) / 12);
}

/** Encode un AudioBuffer Web Audio en fichier RIFF/WAV stéréo 16 bits PCM (compatible lecture hors ligne / écran éteint iOS) */
export function encodeAudioBufferToWav(audioBuffer) {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels || 1);
  const sampleRate = audioBuffer.sampleRate || 44100;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numChannels; c++) channels.push(audioBuffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      offset += 2;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * Courbe de volume perceptuelle logarithmique en décibels (fader audio pro).
 * 0 % -> 0 (-∞ dB) | 25 % -> -36 dB | 50 % -> -24 dB | 75 % -> -12 dB | 100 % -> 0 dB
 */
export function sliderPctToGain(pct) {
  const x = Math.max(0, Math.min(1, Number(pct) / 100));
  if (x <= 0.005) return 0;
  const db = (x - 1) * 48;
  const expGain = Math.pow(10, db / 20);
  const fadeIn = x < 0.05 ? x / 0.05 : 1;
  return expGain * fadeIn;
}

export function sliderPctToDbLabel(pct) {
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  if (p <= 0) return L('Muet', 'Mute', 'Silencio');
  const db = Math.round(((p / 100) - 1) * 48);
  return db === 0 ? '0 dB' : `${db} dB`;
}

const TIMBRE_HARMONICS = {
  organ: [0, 1.0, 0.38, 0.14, 0.06, 0.024, 0.009],
  choir: [0, 1.0, 0.52, 0.28, 0.13, 0.055, 0.02, 0.008],
  piano: [0, 1.0, 0.44, 0.20, 0.095, 0.042, 0.018, 0.007]
};

function createBandLimitedWave(ctx, timbreId) {
  const coeffs = TIMBRE_HARMONICS[timbreId] || TIMBRE_HARMONICS.organ;
  const real = new Float32Array(coeffs.length);
  const imag = new Float32Array(coeffs.length);
  for (let i = 1; i < coeffs.length; i++) imag[i] = coeffs[i];
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createCathedralImpulseBuffer(ctx, durationSec = 1.55) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1024, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(2, len, sr);
  const preDelay = Math.floor(sr * 0.022);
  let seed = 18641962;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const lpAlpha = Math.exp((-2 * Math.PI * 2400) / sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    let sumSq = 0;
    for (let i = 0; i < len; i++) {
      if (i < preDelay) { data[i] = 0; continue; }
      const t = (i - preDelay) / Math.max(1, len - preDelay);
      const fadeIn = Math.min(1, (i - preDelay) / Math.max(1, sr * 0.025));
      const decay = Math.pow(1 - t, 2.75) * Math.exp(-3.1 * t);
      const raw = nextRand();
      lp = lpAlpha * lp + (1 - lpAlpha) * raw;
      lp2 = lpAlpha * lp2 + (1 - lpAlpha) * lp;
      const sample = lp2 * decay * fadeIn;
      data[i] = sample;
      sumSq += sample * sample;
    }
    const energy = Math.sqrt(sumSq);
    if (energy > 1e-6) {
      const gain = 0.62 / energy;
      for (let i = 0; i < len; i++) data[i] *= gain;
    }
  }
  return buf;
}

function createSoftSafetyCurve() {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    if (Math.abs(x) <= 0.72) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      const excess = (Math.abs(x) - 0.72) / 0.28;
      curve[i] = sign * (0.72 + 0.18 * Math.tanh(excess * 1.45));
    }
  }
  return curve;
}

function createMasterAudioGraph(ctx) {
  const voiceMixBus = ctx.createGain();
  voiceMixBus.gain.value = 1.0;

  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 35;
  highpass.Q.value = 0.707;

  const warmLowpass = ctx.createBiquadFilter();
  warmLowpass.type = 'lowpass';
  warmLowpass.frequency.value = 4800;
  warmLowpass.Q.value = 0.65;

  const dryGain = ctx.createGain();
  dryGain.gain.value = 0.86;

  const wetGain = ctx.createGain();
  wetGain.gain.value = 0.36;

  const convolver = ctx.createConvolver();
  convolver.normalize = false;
  convolver.buffer = createCathedralImpulseBuffer(ctx, 1.6);

  const preCompSum = ctx.createGain();
  preCompSum.gain.value = 1.0;

  const busComp = ctx.createDynamicsCompressor();
  busComp.threshold.value = -14;
  busComp.knee.value = 18;
  busComp.ratio.value = 2.6;
  busComp.attack.value = 0.008;
  busComp.release.value = 0.18;

  const brickLimiter = ctx.createDynamicsCompressor();
  brickLimiter.threshold.value = -2.8;
  brickLimiter.knee.value = 3;
  brickLimiter.ratio.value = 20;
  brickLimiter.attack.value = 0.001;
  brickLimiter.release.value = 0.08;

  const safetyShaper = ctx.createWaveShaper();
  safetyShaper.curve = createSoftSafetyCurve();
  safetyShaper.oversample = '2x';

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.88;

  voiceMixBus.connect(highpass);
  highpass.connect(warmLowpass);

  warmLowpass.connect(dryGain);
  dryGain.connect(preCompSum);

  warmLowpass.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(preCompSum);

  preCompSum.connect(busComp);
  busComp.connect(brickLimiter);
  brickLimiter.connect(safetyShaper);
  safetyShaper.connect(masterGain);
  masterGain.connect(ctx.destination);

  return {
    voiceMixBus,
    masterGain,
    dryGain,
    wetGain,
    busComp,
    brickLimiter,
    waves: {
      organ: createBandLimitedWave(ctx, 'organ'),
      choir: createBandLimitedWave(ctx, 'choir'),
      piano: createBandLimitedWave(ctx, 'piano')
    }
  };
}

function scheduleSacredNote(ctx, graph, destNode, { midi, startTime, durSec, amp, timbre = 'organ', activeList = null, tuningA4 = 440 }) {
  if (!midi || midi < 24 || midi > 108 || durSec <= 0.015) return;
  const freq = midiToFreq(midi, tuningA4);
  const now = ctx.currentTime;
  const t0 = Math.max(now + 0.003, startTime);
  const wave = graph.waves[timbre] || graph.waves.organ;

  // CRITICAL: Initialize gain.value = 0.0001 immediately so cancelling future events NEVER jumps to 1.0!
  const envGain = ctx.createGain();
  envGain.gain.value = 0.0001;
  envGain.gain.setValueAtTime(0.0001, now);
  envGain.gain.setValueAtTime(0.0001, t0);

  const noteFilter = ctx.createBiquadFilter();
  noteFilter.type = 'lowpass';
  noteFilter.Q.value = timbre === 'choir' ? 0.9 : 0.65;

  const osc1 = ctx.createOscillator();
  osc1.setPeriodicWave(wave);
  osc1.frequency.setValueAtTime(freq, t0);

  const nodesToDisconnect = [envGain, noteFilter];
  const oscs = [osc1];
  const peakAmp = Math.max(0.0005, Math.min(0.45, amp));

  let stopAt = t0 + durSec + 0.16;

  if (timbre === 'choir') {
    const attackSec = Math.min(0.068, Math.max(0.025, durSec * 0.28));
    const releaseSec = Math.min(0.175, Math.max(0.065, durSec * 0.35));
    const cutoff = Math.min(2400, Math.max(1150, freq * 3.2));
    noteFilter.frequency.setValueAtTime(cutoff, t0);

    const formantFilter = ctx.createBiquadFilter();
    formantFilter.type = 'peaking';
    formantFilter.frequency.setValueAtTime(Math.min(920, Math.max(460, freq * 1.45)), t0);
    formantFilter.Q.setValueAtTime(1.5, t0);
    formantFilter.gain.setValueAtTime(2.6, t0);

    const osc2 = ctx.createOscillator();
    osc2.setPeriodicWave(wave);
    osc2.frequency.setValueAtTime(freq, t0);
    osc2.detune.setValueAtTime(3.2, t0);
    osc1.detune.setValueAtTime(-3.2, t0);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.42, t0);
    oscs.push(osc2);
    nodesToDisconnect.push(formantFilter, osc2Gain);

    const holdEnd = t0 + Math.max(attackSec + 0.015, durSec);
    envGain.gain.linearRampToValueAtTime(peakAmp * 0.86, t0 + attackSec);
    if (holdEnd > t0 + attackSec + 0.04) {
      envGain.gain.linearRampToValueAtTime(peakAmp * 0.78, holdEnd);
    }
    envGain.gain.exponentialRampToValueAtTime(0.0001, holdEnd + releaseSec);

    osc1.connect(noteFilter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(noteFilter);
    noteFilter.connect(formantFilter);
    formantFilter.connect(envGain);
    envGain.connect(destNode);

    stopAt = holdEnd + releaseSec + 0.025;
  } else if (timbre === 'piano') {
    const attackSec = 0.014;
    const releaseSec = Math.min(0.18, Math.max(0.08, durSec * 0.35));
    const startCut = Math.min(3600, Math.max(1600, freq * 5.0));
    const endCut = Math.min(1400, Math.max(680, freq * 1.9));
    noteFilter.frequency.setValueAtTime(startCut, t0);
    noteFilter.frequency.exponentialRampToValueAtTime(endCut, t0 + Math.min(1.4, durSec + 0.2));

    const holdEnd = t0 + Math.max(attackSec + 0.02, durSec);
    const decayTime = Math.min(1.6, Math.max(0.015, holdEnd - (t0 + attackSec)));
    envGain.gain.linearRampToValueAtTime(peakAmp * 1.02, t0 + attackSec);
    envGain.gain.exponentialRampToValueAtTime(Math.max(0.002, peakAmp * 0.38), t0 + attackSec + decayTime);
    envGain.gain.exponentialRampToValueAtTime(0.0001, holdEnd + releaseSec);

    osc1.connect(noteFilter);
    noteFilter.connect(envGain);
    envGain.connect(destNode);

    stopAt = holdEnd + releaseSec + 0.03;
  } else {
    // Orgue doux d'église
    const attackSec = Math.min(0.042, Math.max(0.018, durSec * 0.22));
    const releaseSec = Math.min(0.135, Math.max(0.055, durSec * 0.30));
    const cutoff = Math.min(3100, Math.max(1350, freq * 3.8));
    noteFilter.frequency.setValueAtTime(cutoff, t0);

    const osc2 = ctx.createOscillator();
    osc2.setPeriodicWave(wave);
    osc2.frequency.setValueAtTime(freq, t0);
    osc2.detune.setValueAtTime(2.2, t0);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.26, t0);
    oscs.push(osc2);
    nodesToDisconnect.push(osc2Gain);

    const holdEnd = t0 + Math.max(attackSec + 0.01, durSec);
    envGain.gain.linearRampToValueAtTime(peakAmp * 0.90, t0 + attackSec);
    envGain.gain.linearRampToValueAtTime(peakAmp * 0.88, holdEnd);
    envGain.gain.exponentialRampToValueAtTime(0.0001, holdEnd + releaseSec);

    osc1.connect(noteFilter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(noteFilter);
    noteFilter.connect(envGain);
    envGain.connect(destNode);

    stopAt = holdEnd + releaseSec + 0.025;
  }

  for (const osc of oscs) {
    osc.start(t0);
    osc.stop(stopAt);
  }

  if (activeList) {
    const handle = {
      oscs,
      envGain,
      nodesToDisconnect,
      startTime: t0,
      stopAt,
      fadedOut: false,
      cleanupTimer: null
    };
    activeList.add(handle);
    osc1.onended = () => {
      activeList.delete(handle);
      if (handle.cleanupTimer) clearTimeout(handle.cleanupTimer);
      for (const nd of nodesToDisconnect) {
        try { nd.disconnect(); } catch {}
      }
    };
  }
}

export class ChantAudioEngine {
  constructor() {
    this.ctx = null;
    this.graph = null;
    this.voiceBuses = new Map();
    this.activeNotes = new Set();
    this.voiceSliders = new Map();
    this.timbre = getSavedAudioTimbre();

    this.tracks = [];
    this.trackCursors = [];
    this.totalBeats = 0;
    this.baseTempo = 84;
    this.currentBpm = 84;
    this.tempoMultiplier = 1.0;

    this.isPlaying = false;
    this.playSeq = 0;
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.anchorTime = 0;
    this.endTailUntil = 0;

    this.loopEnabled = false;
    this.loopStartBeat = 0;
    this.loopEndBeat = 0;
    this.transposeSemitones = 0;
    this.tuningA4Hz = 440;

    this.schedulerTimer = null;
    this.rafId = null;

    this.mediaInfo = { title: L('Chant sacré', 'Sacred Chant', 'Canto sagrado'), artist: t('app.title') };
    this.onProgress = null;
    this.onVisualFrame = null;
    this.onStateChange = null;
    this.pendingCleanupTimers = new Set();
    this._boundVisibility = () => {
      if (!document.hidden && this.isPlaying) {
        const visSeq = this.playSeq;
        if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
          this.ctx.resume().then(() => {
            if (!this.isPlaying || !this.ctx || visSeq !== this.playSeq) return;
            this.anchorBeat = this.currentBeat;
            this.anchorTime = this.ctx.currentTime + 0.02;
            this.resetCursorsForBeat(this.currentBeat);
            this.scheduleAhead();
          }).catch(() => {});
        }
        this.startVisualLoop();
      } else if (document.hidden && this.isPlaying) {
        // Schedule a slightly deeper horizon immediately before background throttling kicks in
        this.scheduleAhead(1.4);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._boundVisibility);
    }
  }

  ensureContext() {
    if (typeof navigator !== 'undefined' && navigator.audioSession && 'type' in navigator.audioSession) {
      try { navigator.audioSession.type = 'playback'; } catch {}
    }
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error(L('Web Audio API indisponible sur ce navigateur.', 'Web Audio API unavailable in this browser.', 'Web Audio API no disponible en este navegador.'));
      try {
        this.ctx = new AudioCtx({ latencyHint: 'playback' });
      } catch {
        this.ctx = new AudioCtx();
      }
      this.ctx.onstatechange = () => {
        if (this.ctx && this.ctx.state === 'interrupted' && this.isPlaying) {
          this.pause();
        }
      };
      this.graph = createMasterAudioGraph(this.ctx);
      this.rebuildVoiceBuses();
    }
    return this.ctx;
  }

  rebuildVoiceBuses() {
    for (const bus of this.voiceBuses.values()) {
      try { bus.gain.disconnect(); } catch {}
      try { bus.panner?.disconnect(); } catch {}
    }
    this.voiceBuses.clear();
    if (!this.ctx || !this.graph) return;

    const count = Math.max(1, this.tracks.length);
    this.tracks.forEach((tr, idx) => {
      const gain = this.ctx.createGain();
      const pct = this.voiceSliders.get(tr.id) ?? 100;
      gain.gain.value = sliderPctToGain(pct);

      let panner = null;
      if (typeof this.ctx.createStereoPanner === 'function' && count > 1) {
        panner = this.ctx.createStereoPanner();
        const normPos = count === 1 ? 0 : (idx / (count - 1)) * 2 - 1;
        panner.pan.value = normPos * 0.24;
        gain.connect(panner);
        panner.connect(this.graph.voiceMixBus);
      } else {
        gain.connect(this.graph.voiceMixBus);
      }
      this.voiceBuses.set(tr.id, { gain, panner });
    });
  }

  /**
   * Safari/WebKit-safe smooth fadeout: NEVER calls osc.stop() a second time (prevents InvalidStateError);
   * instead cleanly anchors envGain and ramps to 0.0001, then disconnects after fade completes.
   */
  fadeAndClearActiveNotes(fadeSec = 0.028, { onlyFuture = false } = {}) {
    if (!this.ctx) {
      if (!onlyFuture) this.activeNotes.clear();
      return;
    }
    const now = this.ctx.currentTime;
    const msDisconnect = Math.max(25, Math.round((fadeSec + 0.03) * 1000));
    for (const h of Array.from(this.activeNotes)) {
      if (onlyFuture && h.startTime <= now + 0.008) continue;
      if (h.fadedOut) continue;
      h.fadedOut = true;
      this.activeNotes.delete(h);
      try {
        if (typeof h.envGain.gain.cancelAndHoldAtTime === 'function') {
          h.envGain.gain.cancelAndHoldAtTime(now);
        } else {
          const curVal = Math.max(0.0001, h.envGain.gain.value || 0.0001);
          h.envGain.gain.cancelScheduledValues(now);
          h.envGain.gain.setValueAtTime(curVal, now);
        }
        if (h.startTime > now + 0.005) {
          // Note has not even started yet: clamp strictly to silence immediately
          h.envGain.gain.setValueAtTime(0.0001, now);
        } else {
          h.envGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.012, fadeSec));
        }
        const tid = setTimeout(() => {
          this.pendingCleanupTimers?.delete(tid);
          h.cleanupTimer = null;
          for (const osc of h.oscs || []) {
            try { osc.disconnect(); } catch {}
          }
          for (const nd of h.nodesToDisconnect || []) {
            try { nd.disconnect(); } catch {}
          }
        }, msDisconnect);
        h.cleanupTimer = tid;
        this.pendingCleanupTimers?.add(tid);
      } catch {}
    }
  }

  clearMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
      for (const action of /** @type {MediaSessionAction[]} */ (['play', 'pause', 'stop', 'seekbackward', 'seekforward'])) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch {}
      }
    } catch {}
  }

  releaseResources() {
    this.stop();
    this.clearMediaSession();
    if (this.pendingCleanupTimers) {
      for (const tid of this.pendingCleanupTimers) clearTimeout(tid);
      this.pendingCleanupTimers.clear();
    }
    for (const h of Array.from(this.activeNotes)) {
      if (h.cleanupTimer) {
        clearTimeout(h.cleanupTimer);
        h.cleanupTimer = null;
      }
      for (const osc of h.oscs || []) { try { osc.disconnect(); } catch {} }
      for (const nd of h.nodesToDisconnect || []) { try { nd.disconnect(); } catch {} }
    }
    this.activeNotes.clear();
    for (const bus of this.voiceBuses.values()) {
      try { bus.gain.disconnect(); } catch {}
      try { bus.panner?.disconnect(); } catch {}
    }
    this.voiceBuses.clear();
    if (this.ctx) {
      const ctxToClose = this.ctx;
      ctxToClose.onstatechange = null;
      this.ctx = null;
      this.graph = null;
      try { ctxToClose.close(); } catch {}
    }
  }

  load(tracks, totalBeats, baseTempo = 84, mediaInfo = null) {
    this.stop();
    this.tracks = (tracks || []).map((t) => ({
      id: t.id,
      notes: (t.notes || []).slice().sort((a, b) => a[0] - b[0])
    }));
    let computedEnd = Math.max(1, Number(totalBeats) || 1);
    for (const tr of this.tracks) {
      for (const n of tr.notes) {
        const end = (Number(n[0]) || 0) + (Number(n[1]) || 0);
        if (end > computedEnd) computedEnd = end;
      }
    }
    this.totalBeats = computedEnd;
    this.baseTempo = Math.max(36, Math.min(180, Math.round(Number(baseTempo) || 84)));
    this.currentBpm = this.baseTempo;
    this.tempoMultiplier = 1.0;
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.endTailUntil = 0;
    this.loopStartBeat = 0;
    this.loopEndBeat = this.totalBeats;
    this.transposeSemitones = 0;
    this.tuningA4Hz = 440;
    this.timbre = getSavedAudioTimbre();

    if (mediaInfo && typeof mediaInfo === 'object') {
      this.mediaInfo = {
        title: String(mediaInfo.title || L('Chant sacré', 'Sacred Chant', 'Canto sagrado')),
        artist: String(mediaInfo.artist || t('app.title'))
      };
    }

    this.voiceSliders.clear();
    for (const t of this.tracks) this.voiceSliders.set(t.id, 100);
    if (this.ctx && this.graph) {
      this.rebuildVoiceBuses();
    }
  }

  setTimbre(timbreId) {
    this.timbre = saveAudioTimbre(timbreId);
  }

  getTimbre() {
    return this.timbre;
  }

  setTransposeSemitones(semitones) {
    const next = Math.max(-6, Math.min(6, Math.round(Number(semitones) || 0)));
    if (next === this.transposeSemitones) return next;
    this.transposeSemitones = next;
    if (this.isPlaying && this.ctx) {
      const liveBeat = this.getLiveBeat();
      this.fadeAndClearActiveNotes(0.02);
      this.anchorBeat = liveBeat;
      this.anchorTime = this.ctx.currentTime + 0.025;
      this.resetCursorsForBeat(liveBeat + 0.015);
      this.scheduleSustainedNotesAt(liveBeat);
      this.scheduleAhead();
    }
    return this.transposeSemitones;
  }

  getTransposeSemitones() {
    return this.transposeSemitones || 0;
  }

  setTuningA4Hz(hz) {
    const allowed = [415, 432, 440, 442];
    const n = Number(hz) || 440;
    const next = allowed.includes(n) ? n : Math.max(400, Math.min(460, Math.round(n)));
    if (next === this.tuningA4Hz) return next;
    this.tuningA4Hz = next;
    if (this.isPlaying && this.ctx) {
      const liveBeat = this.getLiveBeat();
      this.fadeAndClearActiveNotes(0.02);
      this.anchorBeat = liveBeat;
      this.anchorTime = this.ctx.currentTime + 0.025;
      this.resetCursorsForBeat(liveBeat + 0.015);
      this.scheduleSustainedNotesAt(liveBeat);
      this.scheduleAhead();
    }
    return this.tuningA4Hz;
  }

  getTuningA4Hz() {
    return this.tuningA4Hz || 440;
  }

  setVoiceSlider(voiceId, sliderPct, { immediate = false } = {}) {
    const pct = Math.max(0, Math.min(100, Number(sliderPct)));
    this.voiceSliders.set(voiceId, pct);
    const bus = this.voiceBuses.get(voiceId);
    if (bus && this.ctx) {
      const now = this.ctx.currentTime;
      const g = sliderPctToGain(pct);
      bus.gain.gain.cancelScheduledValues(now);
      if (immediate) {
        bus.gain.gain.setValueAtTime(g, now);
      } else {
        bus.gain.gain.setTargetAtTime(g, now, 0.022);
      }
    }
  }

  setVoiceVolume(voiceId, vol01, opts = {}) {
    const pct = Math.max(0, Math.min(100, Number(vol01) * 100));
    this.setVoiceSlider(voiceId, pct, opts);
  }

  setAllVoiceSliders(mapObj, opts = {}) {
    for (const [id, pct] of Object.entries(mapObj || {})) {
      this.setVoiceSlider(id, pct, opts);
    }
  }

  setAllVolumes(mapObj, opts = {}) {
    const pctMap = {};
    for (const [id, val] of Object.entries(mapObj || {})) {
      pctMap[id] = Number(val) <= 1 ? Number(val) * 100 : Number(val);
    }
    this.setAllVoiceSliders(pctMap, opts);
  }

  getEffectiveBpm() {
    return Math.max(30, Math.min(220, Math.round(this.currentBpm || this.baseTempo)));
  }

  setTempoBpm(bpm) {
    const nextBpm = Math.max(30, Math.min(220, Math.round(Number(bpm) || this.baseTempo)));
    if (nextBpm === this.currentBpm) return this.currentBpm;
    if (this.isPlaying && this.ctx) {
      const liveBeat = this.getLiveBeat();
      // Keep currently sounding notes alive; only discard future lookahead notes so sliding tempo stays fluid!
      this.fadeAndClearActiveNotes(0.015, { onlyFuture: true });
      this.anchorBeat = liveBeat;
      this.anchorTime = this.ctx.currentTime;
      this.currentBeat = liveBeat;
      this.currentBpm = nextBpm;
      this.tempoMultiplier = nextBpm / Math.max(1, this.baseTempo);
      this.resetCursorsForBeat(liveBeat + 0.015);
      this.scheduleAhead();
    } else {
      this.currentBpm = nextBpm;
      this.tempoMultiplier = nextBpm / Math.max(1, this.baseTempo);
    }
    this.updateMediaSessionPosition();
    return this.currentBpm;
  }

  setTempoMultiplier(mult) {
    const clamped = Math.max(0.35, Math.min(2.2, Number(mult) || 1.0));
    return this.setTempoBpm(Math.round(this.baseTempo * clamped));
  }

  setLoop(enabled, startBeat = 0, endBeat = null) {
    this.loopEnabled = Boolean(enabled);
    this.loopStartBeat = Math.max(0, Number(startBeat) || 0);
    this.loopEndBeat = endBeat && endBeat > this.loopStartBeat ? Math.min(this.totalBeats, endBeat) : this.totalBeats;
  }

  resetCursorsForBeat(beat) {
    this.trackCursors = this.tracks.map((tr) => {
      let lo = 0;
      let hi = tr.notes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tr.notes[mid][0] < beat - 0.001) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    });
  }

  /** Re-trigger currently sustained chord when seeking into the middle of long Renaissance/Baroque notes */
  scheduleSustainedNotesAt(beat) {
    if (!this.isPlaying || !this.ctx || !this.graph) return;
    const now = this.ctx.currentTime;
    const secPerBeat = 60 / this.getEffectiveBpm();
    const voiceCount = Math.max(1, this.tracks.length);
    const perNoteAmp = 0.42 / Math.max(1.25, Math.sqrt(voiceCount * 1.55));
    const endLimit = this.loopEnabled ? this.loopEndBeat : this.totalBeats;

    for (let ti = 0; ti < this.tracks.length; ti++) {
      const tr = this.tracks[ti];
      const bus = this.voiceBuses.get(tr.id);
      const cursor = this.trackCursors[ti] || 0;
      if (!bus || cursor <= 0) continue;
      // Check the immediately preceding note in this voice
      const prev = tr.notes[cursor - 1];
      if (!prev) continue;
      const [nb, ndur, midi] = prev;
      const remBeats = Math.min(endLimit, nb + ndur) - beat;
      if (remBeats > 0.12) {
        scheduleSacredNote(this.ctx, this.graph, bus.gain, {
          midi: midi + (this.transposeSemitones || 0),
          startTime: now + 0.015,
          durSec: Math.max(0.06, Math.min(8.0, remBeats * secPerBeat)),
          amp: perNoteAmp,
          timbre: this.timbre,
          activeList: this.activeNotes,
          tuningA4: this.tuningA4Hz || 440
        });
      }
    }
  }

  beatToContextTime(beat) {
    const secPerBeat = 60 / this.getEffectiveBpm();
    return this.anchorTime + (beat - this.anchorBeat) * secPerBeat;
  }

  getLiveBeat() {
    if (this.isPlaying && this.ctx) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.anchorTime);
      const b = this.anchorBeat + elapsed * (this.getEffectiveBpm() / 60);
      return Math.max(0, Math.min(this.totalBeats, b));
    }
    return this.currentBeat;
  }

  scheduleAhead(customLookaheadSec = null) {
    if (!this.isPlaying || !this.ctx || !this.graph) return;
    const now = this.ctx.currentTime;
    const lookahead = customLookaheadSec || (typeof document !== 'undefined' && document.hidden ? 1.35 : 0.24);
    const horizonTime = now + lookahead;
    const secPerBeat = 60 / this.getEffectiveBpm();
    const voiceCount = Math.max(1, this.tracks.length);
    const perNoteAmp = 0.42 / Math.max(1.25, Math.sqrt(voiceCount * 1.55));
    const endLimit = this.loopEnabled ? this.loopEndBeat : this.totalBeats;

    for (let ti = 0; ti < this.tracks.length; ti++) {
      const tr = this.tracks[ti];
      const bus = this.voiceBuses.get(tr.id);
      if (!bus) continue;
      let idx = this.trackCursors[ti] || 0;
      while (idx < tr.notes.length) {
        const [nb, ndur, midi] = tr.notes[idx];
        if (nb >= endLimit - 0.001) break;
        const tNote = this.beatToContextTime(nb);
        if (tNote > horizonTime) break;
        const effectiveBeats = Math.min(ndur, Math.max(0.05, endLimit - nb));
        if (tNote + effectiveBeats * secPerBeat > now - 0.02) {
          const clampedDur = Math.max(0.045, Math.min(10.0, effectiveBeats * secPerBeat));
          const actualStart = Math.max(now + 0.004, tNote);
          scheduleSacredNote(this.ctx, this.graph, bus.gain, {
            midi: midi + (this.transposeSemitones || 0),
            startTime: actualStart,
            durSec: clampedDur,
            amp: perNoteAmp,
            timbre: this.timbre,
            activeList: this.activeNotes,
            tuningA4: this.tuningA4Hz || 440
          });
        }
        idx += 1;
      }
      this.trackCursors[ti] = idx;
    }

    const liveBeat = this.getLiveBeat();
    this.currentBeat = liveBeat;
    if (liveBeat >= endLimit - 0.02) {
      if (this.loopEnabled) {
        this.fadeAndClearActiveNotes(0.025);
        this.anchorBeat = this.loopStartBeat;
        this.anchorTime = now + 0.03;
        this.currentBeat = this.loopStartBeat;
        this.endTailUntil = 0;
        this.resetCursorsForBeat(this.loopStartBeat);
        this.scheduleAhead();
      } else {
        // Let the final chord & cathedral reverb tail ring naturally before stopping!
        if (!this.endTailUntil) {
          this.endTailUntil = now + 0.65;
        }
        if (this.activeNotes.size === 0 && now >= this.endTailUntil) {
          this.stop();
        }
      }
    }
  }

  playPitchReference(midi) {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.graph) return Promise.reject(new Error(L('Web Audio indisponible.', 'Web Audio unavailable.', 'Web Audio no disponible.')));
      const refSeq = this.playSeq;
      const fire = () => {
        if (!this.ctx || !this.graph || refSeq !== this.playSeq) return;
        const now = this.ctx.currentTime;
        scheduleSacredNote(this.ctx, this.graph, this.graph.voiceMixBus, {
          midi: midi + (this.transposeSemitones || 0),
          startTime: now + 0.012,
          durSec: 1.25,
          amp: 0.34,
          timbre: this.timbre,
          activeList: this.activeNotes,
          tuningA4: this.tuningA4Hz || 440
        });
      };
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        return ctx.resume().then(fire);
      }
      fire();
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  async auditRenderOffline({ durationSec = 4.0, tempoBpm = null } = {}) {
    const OffCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OffCtx) throw new Error(L('OfflineAudioContext indisponible', 'OfflineAudioContext unavailable', 'OfflineAudioContext no disponible'));
    const sr = 44100;
    const len = Math.max(sr, Math.floor(durationSec * sr));
    const offCtx = new OffCtx(2, len, sr);
    const graph = createMasterAudioGraph(offCtx);
    const bpm = Math.max(30, Math.min(220, Math.round(tempoBpm || this.getEffectiveBpm())));
    const secPerBeat = 60 / bpm;
    const voiceCount = Math.max(1, this.tracks.length);
    const perNoteAmp = 0.42 / Math.max(1.25, Math.sqrt(voiceCount * 1.55));

    this.tracks.forEach((tr, idx) => {
      const g = offCtx.createGain();
      g.gain.value = sliderPctToGain(this.voiceSliders.get(tr.id) ?? 100);
      if (typeof offCtx.createStereoPanner === 'function' && voiceCount > 1) {
        const pan = offCtx.createStereoPanner();
        pan.pan.value = ((idx / (voiceCount - 1)) * 2 - 1) * 0.24;
        g.connect(pan);
        pan.connect(graph.voiceMixBus);
      } else {
        g.connect(graph.voiceMixBus);
      }
      for (const [nb, ndur, midi] of tr.notes) {
        const t0 = 0.03 + nb * secPerBeat;
        if (t0 >= durationSec - 0.05) break;
        scheduleSacredNote(offCtx, graph, g, {
          midi,
          startTime: t0,
          durSec: Math.max(0.045, Math.min(8.0, ndur * secPerBeat)),
          amp: perNoteAmp,
          timbre: this.timbre
        });
      }
    });

    const rendered = await offCtx.startRendering();
    let maxPeak = 0;
    let sumSq = 0;
    let maxDelta = 0;
    let nanCount = 0;
    let totalCount = 0;
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const d = rendered.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < d.length; i++) {
        const v = d[i];
        if (!Number.isFinite(v)) { nanCount += 1; continue; }
        const a = Math.abs(v);
        if (a > maxPeak) maxPeak = a;
        const delta = Math.abs(v - prev);
        if (delta > maxDelta) maxDelta = delta;
        prev = v;
        sumSq += v * v;
        totalCount += 1;
      }
    }
    return {
      bpm,
      timbre: this.timbre,
      voiceCount,
      maxPeak: Number(maxPeak.toFixed(4)),
      rms: Number(Math.sqrt(sumSq / Math.max(1, totalCount)).toFixed(4)),
      maxDelta: Number(maxDelta.toFixed(4)),
      nanCount,
      clipped: maxPeak >= 0.995
    };
  }

  /**
   * Rendu studio hors ligne intégral de la partition actuelle (avec mixeur Tutti, tempo,
   * timbre, transposition et diapason courants) -> Blob audio/wav 16 bits stéréo
   * compatible lecture écran éteint sur iOS / Android.
   */
  async renderToWavBlob({ maxDurationSec = 420 } = {}) {
    const OffCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OffCtx) throw new Error(L('OfflineAudioContext indisponible', 'OfflineAudioContext unavailable', 'OfflineAudioContext no disponible'));
    const sr = 44100;
    const bpm = this.getEffectiveBpm();
    const secPerBeat = 60 / bpm;
    const startB = this.loopEnabled ? this.loopStartBeat : 0;
    const endB = this.loopEnabled ? this.loopEndBeat : this.totalBeats;
    const pieceDurSec = Math.min(maxDurationSec, Math.max(1.0, (endB - startB) * secPerBeat + 1.8));
    const len = Math.floor(pieceDurSec * sr);
    const offCtx = new OffCtx(2, len, sr);
    const graph = createMasterAudioGraph(offCtx);
    const voiceCount = Math.max(1, this.tracks.length);
    const perNoteAmp = 0.42 / Math.max(1.25, Math.sqrt(voiceCount * 1.55));
    const transpose = this.transposeSemitones || 0;
    const tuningA4 = this.tuningA4Hz || 440;

    this.tracks.forEach((tr, idx) => {
      const g = offCtx.createGain();
      g.gain.value = sliderPctToGain(this.voiceSliders.get(tr.id) ?? 100);
      if (typeof offCtx.createStereoPanner === 'function' && voiceCount > 1) {
        const pan = offCtx.createStereoPanner();
        pan.pan.value = ((idx / (voiceCount - 1)) * 2 - 1) * 0.24;
        g.connect(pan);
        pan.connect(graph.voiceMixBus);
      } else {
        g.connect(graph.voiceMixBus);
      }
      for (const [nb, ndur, midi] of tr.notes) {
        if (nb + ndur <= startB + 0.01) continue;
        if (nb >= endB - 0.01) break;
        const relStart = Math.max(0, nb - startB);
        const effBeats = Math.max(0, Math.min(nb + ndur, endB) - Math.max(nb, startB));
        const t0 = 0.04 + relStart * secPerBeat;
        if (t0 >= pieceDurSec - 0.1) break;
        scheduleSacredNote(offCtx, graph, g, {
          midi: midi + transpose,
          startTime: t0,
          durSec: Math.max(0.045, Math.min(10.0, effBeats * secPerBeat)),
          amp: perNoteAmp,
          timbre: this.timbre,
          tuningA4
        });
      }
    });

    const rendered = await offCtx.startRendering();
    return encodeAudioBufferToWav(rendered);
  }

  setupMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const iconUrl = new URL('./icons/icon-512.png', window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.mediaInfo.title || L('Chant sacré', 'Sacred Chant', 'Canto sagrado'),
        artist: this.mediaInfo.artist || t('app.title'),
        album: `${t('app.title')} — ${t('chants.title')}`,
        artwork: [{ src: iconUrl, sizes: '512x512', type: 'image/png' }]
      });
      const safeSet = (action, fn) => {
        try { navigator.mediaSession.setActionHandler(action, fn); } catch {}
      };
      safeSet('play', () => this.play());
      safeSet('pause', () => this.pause());
      safeSet('stop', () => this.stop());
      safeSet('seekbackward', (d) => {
        const stepBeats = ((d?.seekOffset || 10) * this.getEffectiveBpm()) / 60;
        this.seek(Math.max(0, this.getLiveBeat() - stepBeats));
      });
      safeSet('seekforward', (d) => {
        const stepBeats = ((d?.seekOffset || 10) * this.getEffectiveBpm()) / 60;
        this.seek(Math.min(this.totalBeats, this.getLiveBeat() + stepBeats));
      });
    } catch { /* ignoré */ }
  }

  updateMediaSessionState(stateStr) {
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = stateStr;
        if (stateStr === 'playing') this.updateMediaSessionPosition();
      }
    } catch {}
  }

  updateMediaSessionPosition() {
    try {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
      const bpm = this.getEffectiveBpm();
      const dur = Math.max(1, (this.totalBeats * 60) / bpm);
      const pos = Math.max(0, Math.min(dur, (this.getLiveBeat() * 60) / bpm));
      if (typeof navigator.mediaSession.setPositionState === 'function') {
        navigator.mediaSession.setPositionState({ duration: dur, playbackRate: 1, position: pos });
      }
    } catch {}
  }

  startVisualLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    let lastProgAt = 0;
    const step = (ts) => {
      if (!this.isPlaying) return;
      const liveB = this.getLiveBeat();
      this.currentBeat = liveB;
      this.onVisualFrame?.(liveB, true);
      if (ts - lastProgAt >= 100) {
        lastProgAt = ts;
        this.onProgress?.(liveB, this.totalBeats);
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  play() {
    if (!this.tracks.length || this.isPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.graph) return;
    if (this.voiceBuses.size !== this.tracks.length) {
      this.rebuildVoiceBuses();
    }
    if (this.currentBeat >= this.totalBeats - 0.05) {
      this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    }

    const mySeq = ++this.playSeq;
    this.isPlaying = true;
    this.endTailUntil = 0;
    this.setupMediaSession();
    this.onStateChange?.(true);
    this.updateMediaSessionState('playing');

    const startRunning = () => {
      if (!this.isPlaying || mySeq !== this.playSeq || !this.ctx || !this.graph) return;
      const now = this.ctx.currentTime;
      this.graph.masterGain.gain.cancelScheduledValues(now);
      this.graph.masterGain.gain.setValueAtTime(Math.max(0.0001, this.graph.masterGain.gain.value), now);
      this.graph.masterGain.gain.linearRampToValueAtTime(0.88, now + 0.025);

      this.anchorBeat = this.currentBeat;
      this.anchorTime = now + 0.02;
      this.resetCursorsForBeat(this.currentBeat);
      if (this.currentBeat > 0.05) {
        this.scheduleSustainedNotesAt(this.currentBeat);
      }
      this.scheduleAhead();
      if (this.schedulerTimer) clearInterval(this.schedulerTimer);
      this.schedulerTimer = setInterval(() => this.scheduleAhead(), 30);
      this.startVisualLoop();
    };

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      // Déverrouillage synchrone iOS Safari / WebKit dans le geste utilisateur (tampon silencieux 1 échantillon + resume)
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        const silentSrc = ctx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(ctx.destination);
        silentSrc.start(0);
      } catch { /* ignoré */ }
      return ctx.resume().then(() => {
        if (!this.isPlaying || mySeq !== this.playSeq) return;
        startRunning();
      }).catch((err) => {
        if (mySeq === this.playSeq) this.pause();
        throw err;
      });
    }
    startRunning();
    return Promise.resolve();
  }

  pause() {
    this.playSeq += 1;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.isPlaying) {
      this.currentBeat = this.getLiveBeat();
    }
    this.isPlaying = false;
    this.endTailUntil = 0;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.fadeAndClearActiveNotes(0.028);
    this.onVisualFrame?.(this.currentBeat, false);
    this.onStateChange?.(false);
    this.updateMediaSessionState('paused');
  }

  stop() {
    this.pause();
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.onProgress?.(0, this.totalBeats);
    this.onVisualFrame?.(0, false);
    this.updateMediaSessionState('none');
  }

  seek(beat) {
    const b = Math.max(0, Math.min(this.totalBeats, Number(beat) || 0));
    const wasPlaying = this.isPlaying;
    this.currentBeat = b;
    this.endTailUntil = 0;
    if (wasPlaying && this.ctx) {
      this.fadeAndClearActiveNotes(0.02);
      this.anchorBeat = b;
      this.anchorTime = this.ctx.currentTime + 0.025;
      this.resetCursorsForBeat(b);
      this.scheduleSustainedNotesAt(b);
      this.scheduleAhead();
    }
    this.onProgress?.(b, this.totalBeats);
    this.onVisualFrame?.(b, this.isPlaying);
    this.updateMediaSessionPosition();
  }
}
