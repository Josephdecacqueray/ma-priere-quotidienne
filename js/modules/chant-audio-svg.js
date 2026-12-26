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
    const cur = tokens[i];
    const nxt = tokens[i + 1];
    if (cur.type === 'syllable' && cur.syl && nxt.type === 'syllable' && nxt.syl && !nxt.wordStart) {
      if (!/[-,;:.?!*†]$/.test(cur.syl)) {
        cur.displaySyl = `${cur.syl}-`;
      }
    }
    if (cur.type === 'syllable' && !cur.displaySyl) {
      cur.displaySyl = cur.syl || '';
    }
  }
  if (tokens.length > 0 && tokens[tokens.length - 1].type === 'syllable') {
    tokens[tokens.length - 1].displaySyl = tokens[tokens.length - 1].syl || '';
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
   2. RENDU GRÉGORIEN SOLESMES AUTHENTIQUE (NIVEAU CHANT TOOLS)
   - Portée 4 lignes, clés c1..c4 / f1..f4 + bémols vectoriels exacts (incl. fb)
   - Tous neumes carrés : punctum, virga (v/V), inclinatum, podatus empilé,
     clivis, porrectus oblique, torculus, climacus, scandicus, quilisma dentelé,
     oriscus, liquescents (~), distropha/tristropha, punctum cavum
   - Signes rythmiques Solesmes : episema horizontal (continu), ictus vertical ('),
     punctum mora (. / ..), virgula (`) & 4 barres, custos automatique fin de ligne
   ========================================================= */
function drawGregorianCustos(svg, x, y, opacity = '0.82') {
  svg.appendChild(svgEl('path', {
    d: `M ${x} ${y - 2.6} L ${x + 5.2} ${y - 1.0} L ${x + 5.2} ${y + 2.4} L ${x} ${y + 0.9} Z M ${x + 4.9} ${y - 1.0} L ${x + 4.9} ${y - 10.5}`,
    fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1.05, opacity
  }));
}

/** Calcule les coordonnées X relatives de chaque note au sein d'une syllabe Solesmes (podatus empilé, porrectus oblique, coupures / et //) */
function layoutGregorianSyllableNotes(notes) {
  const layout = [];
  let cursorX = 0;

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const prev = i > 0 ? notes[i - 1] : null;
    const nxt = i + 1 < notes.length ? notes[i + 1] : null;
    const prev2 = i > 1 ? notes[i - 2] : null;

    if (n.kind === 'flat' || n.kind === 'nat') {
      if (i > 0) cursorX += n.groupBreak === 'space' ? 6 : 3;
      layout.push({ n, x: cursorX, shape: n.kind });
      cursorX += 9.5;
      continue;
    }
    if (n.kind === 'custos') {
      layout.push({ n, x: cursorX + 2, shape: 'custos' });
      cursorX += 9;
      continue;
    }

    const joined = Boolean(prev && prev.kind === 'note' && n.groupBreak === 'none');
    if (i > 0 && !joined) {
      cursorX += n.groupBreak === 'space' ? 8.5 : 4.5;
    }

    // Détection Porrectus (descente puis montée dans un même neume : 2 premières notes en trait oblique)
    const startsPorrectus = Boolean(
      !n.inclinatum && !n.quilisma && !n.oriscus &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && nxt.step < n.step &&
      notes[i + 2] && notes[i + 2].kind === 'note' && notes[i + 2].groupBreak === 'none' && notes[i + 2].step > nxt.step
    );
    const isPorrectusMid = Boolean(layout[i - 1]?.shape === 'porrectus-start');

    // Détection Podatus / Pes empilé (montée immédiate dans un même neume, sauf après inclinatum ou porrectus)
    const isPodatusTop = Boolean(
      joined &&
      !isPorrectusMid &&
      layout[i - 1]?.shape !== 'podatus-top' &&
      !prev.inclinatum && !n.inclinatum && !prev.quilisma && !n.quilisma &&
      !prev.strophicus && !n.strophicus &&
      n.step > prev.step &&
      !(prev2 && prev2.kind === 'note' && prev.groupBreak === 'none' && prev2.step < prev.step)
    );

    if (isPodatusTop) {
      const baseX = layout[i - 1].x;
      layout[i - 1].isPodatusBottom = true;
      layout.push({ n, x: baseX, shape: 'podatus-top', joinedFrom: i - 1 });
      // Avance horizontale déjà réservée par la note du bas ; juste un léger espace si pointée
      if (n.dot) cursorX = Math.max(cursorX, baseX + 12.2);
      continue;
    }

    if (isPorrectusMid) {
      const startX = layout[i - 1].x;
      const midX = startX + 12.5;
      layout.push({ n, x: midX, shape: 'porrectus-mid', joinedFrom: i - 1 });
      cursorX = midX + 7.8;
      continue;
    }

    // Détection Clivis (descente immédiate dans le même neume)
    const startsClivis = Boolean(
      !startsPorrectus && !n.inclinatum && !n.quilisma &&
      nxt && nxt.kind === 'note' && nxt.groupBreak === 'none' && !nxt.inclinatum && nxt.step < n.step &&
      (!prev || !joined || prev.step === n.step)
    );

    // Détection Strophicus / notes répétées serrées (distropha / tristropha)
    const isRepeatedStrophic = Boolean(joined && prev.step === n.step && (n.strophicus || prev.strophicus || (!n.inclinatum && !prev.inclinatum)));

    const nx = cursorX;
    layout.push({
      n,
      x: nx,
      shape: startsPorrectus ? 'porrectus-start' : (startsClivis ? 'clivis-start' : 'normal'),
      joinedFrom: joined ? i - 1 : -1,
      isRepeatedStrophic
    });
    const advance = startsPorrectus ? 0 : (isRepeatedStrophic ? 7.6 : (n.inclinatum ? 7.4 : 8.4)) + (n.dot ? 3.8 : 0);
    cursorX = nx + advance;
  }

  return { items: layout, totalW: Math.max(10, cursorX) };
}

export function renderGregorianInteractiveScore(gabcBody, options = {}) {
  const parsed = options.parsed || parseGabc(gabcBody);
  const { tokens } = parsed;
  const maxWidth = options.width || 640;
  const lineGap = 10;
  const stepPx = lineGap / 2;
  const leftPad = 10;
  const rightPad = 24; // Réserve la place pour le custos automatique en fin de portée
  const clefAreaW = 44;
  const staffTopY = 24;
  const staffBottomY = staffTopY + 3 * lineGap;
  const sysH = 88;
  const maxContentW = maxWidth - leftPad - clefAreaW - rightPad;

  // Split ultra-long melismas (> 34 notes on one syllable) into chunks so they never clip off the right edge
  const expandedTokens = [];
  for (const tk of tokens) {
    if (tk.type === 'syllable' && (tk.notes || []).length > 34) {
      const notes = tk.notes;
      const chunkSize = 28;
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

  const measured = expandedTokens.map((tk) => {
    if (tk.type === 'clef') return { tk, w: 32, leadGap: 0, noteLayout: null };
    if (tk.type === 'bar') return { tk, w: tk.bar === '::' ? 20 : (tk.bar === '`' ? 11 : 15), leadGap: 0, noteLayout: null };
    const noteLayout = layoutGregorianSyllableNotes(tk.notes || []);
    const notesW = Math.max(16, noteLayout.totalW + 8);
    const label = tk.displaySyl || tk.syl || '';
    const textW = label ? Math.max(18, label.length * 7.8 + 10) : 14;
    const leadGap = tk.wordStart ? 9 : 2;
    return { tk, w: Math.min(maxContentW, Math.max(notesW, textW) + leadGap), leadGap, noteLayout };
  });

  const systems = [];
  let curSys = [];
  let curX = leftPad + clefAreaW;
  let curClef = { clefType: 'c', clefLine: 4, bFlat: false };
  let sysStartClef = { ...curClef };

  for (const item of measured) {
    if (item.tk.type === 'clef') {
      const nextClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      if (curSys.length === 0) {
        curClef = nextClef;
        sysStartClef = { ...curClef };
        continue;
      }
      // Changement de clé en cours de pièce : clôt proprement la portée courante avec son ANCIENNE clé (sysStartClef)
      // et ouvre la portée suivante avec la NOUVELLE clé !
      systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
      curSys = [];
      curX = leftPad + clefAreaW;
      curClef = nextClef;
      sysStartClef = { ...curClef };
      continue;
    }
    if (curX + item.w > maxWidth - rightPad && curSys.length > 0) {
      systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
      curSys = [];
      curX = leftPad + clefAreaW;
      sysStartClef = { ...curClef };
    }
    if (curSys.length === 0 && item.tk.clefType) {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      sysStartClef = { ...curClef };
    }
    curSys.push({ ...item, x: curX + (curSys.length === 0 ? 0 : (item.leadGap || 0)) });
    curX += item.w;
  }
  if (curSys.length > 0) systems.push({ clef: { ...sysStartClef }, endClef: { ...curClef }, items: curSys });
  if (systems.length === 0) systems.push({ clef: curClef, endClef: curClef, items: [] });

  const stepToY = (step) => staffBottomY - (step - 3) * stepPx;

  // Trouve la première note chantée d'un système (avec son pas et sa clé, pour custos exact même en changement de clé !)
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

  function drawClef(svg, x, clef) {
    const clefStep = clef.clefLine * 2 + 1;
    const cy = stepToY(clefStep);
    if (clef.clefType === 'c') {
      svg.appendChild(svgEl('rect', { x, y: cy - 7.5, width: 3.4, height: 15, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 3, y: cy - 7.5, width: 7.4, height: 4.1, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 3, y: cy + 3.4, width: 7.4, height: 4.1, fill: 'currentColor' }));
    } else {
      svg.appendChild(svgEl('rect', { x, y: cy - 3.2, width: 5.8, height: 6.4, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 7.8, y: cy - 7.5, width: 4.6, height: 4.6, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 7.8, y: cy + 2.9, width: 4.6, height: 4.6, fill: 'currentColor' }));
      svg.appendChild(svgEl('line', { x1: x + 6.8, y1: cy - 6.5, x2: x + 6.8, y2: cy + 13, stroke: 'currentColor', 'stroke-width': 1.5 }));
    }
    if (clef.bFlat) {
      // En clé d'Ut (c), le Si bémol est 1 degré sous la ligne d'Ut ; en clé de Fa (f), le Si bémol est 4 degrés sous la ligne de Fa (ou +3 au-dessus)
      const bStep = clef.clefType === 'f'
        ? (clefStep - 4 >= 2 ? clefStep - 4 : clefStep + 3)
        : (clefStep - 1);
      drawAccidentalGlyph(svg, x + 17.5, stepToY(bStep), -1);
    }
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow';

  const noteHandles = [];
  const systemEls = [];

  systems.forEach((sys, sIdx) => {
    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row';
    sysDiv.dataset.sysIdx = String(sIdx);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${maxWidth} ${sysH}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': L(`Portée grégorienne ligne ${sIdx + 1}`, `Gregorian staff line ${sIdx + 1}`, `Tetragrama gregoriano línea ${sIdx + 1}`)
    });

    // Indication du Mode Solesmes en tête de 1re portée
    if (sIdx === 0 && options.mode) {
      svg.appendChild(svgEl('text', {
        x: leftPad, y: 12, 'font-size': 10, 'font-weight': '700', 'font-style': 'italic',
        'font-family': 'Georgia, serif', fill: 'currentColor', opacity: '0.72'
      }, `${L('Mode', 'Mode', 'Modo')} ${options.mode}`));
    }

    // Portée traditionnelle de 4 lignes
    for (let ln = 0; ln < 4; ln++) {
      const y = staffTopY + ln * lineGap;
      svg.appendChild(svgEl('line', {
        x1: leftPad, y1: y, x2: maxWidth - 10, y2: y,
        stroke: 'currentColor', 'stroke-opacity': '0.36', 'stroke-width': '1'
      }));
    }

    drawClef(svg, leftPad + 4, sys.clef);

    for (const item of sys.items) {
      const tk = item.tk;
      const x0 = item.x;

      if (tk.type === 'clef') {
        drawClef(svg, x0 + 2, tk);
        continue;
      }

      if (tk.type === 'bar') {
        const bx = x0 + 6;
        if (tk.bar === '`') {
          // Virgula (petit trait de respiration au-dessus de la 4e ligne)
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY - 5, x2: bx, y2: staffTopY + 2, stroke: 'currentColor', 'stroke-width': 1.3 }));
        } else if (tk.bar === ',') {
          // Divisio minima
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY - 3, x2: bx, y2: staffTopY + 6, stroke: 'currentColor', 'stroke-width': 1.4 }));
        } else if (tk.bar === ';') {
          // Divisio minor (2 lignes centrales)
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY + lineGap - 1, x2: bx, y2: staffTopY + 2 * lineGap + 1, stroke: 'currentColor', 'stroke-width': 1.5 }));
        } else if (tk.bar === ':') {
          // Divisio major (4 lignes)
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY, x2: bx, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.65 }));
        } else {
          // Double barre finale Solesmes (2 traits parallèles égaux)
          svg.appendChild(svgEl('line', { x1: bx - 2.3, y1: staffTopY, x2: bx - 2.3, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.75 }));
          svg.appendChild(svgEl('line', { x1: bx + 2.3, y1: staffTopY, x2: bx + 2.3, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.75 }));
        }
        continue;
      }

      const layoutObj = item.noteLayout || layoutGregorianSyllableNotes(tk.notes || []);
      const layoutItems = layoutObj.items;
      const label = tk.displaySyl || tk.syl || '';
      const slotW = item.w - (item.leadGap || 0);
      const baseNoteX = x0 + Math.max(3, (slotW - layoutObj.totalW) / 2);

      let sylEl = null;
      if (label) {
        const isAsteriskOrDagger = /^[*†]+$/.test(label);
        sylEl = svgEl('text', {
          x: x0 + slotW / 2,
          y: staffBottomY + 25,
          'text-anchor': 'middle',
          'font-family': 'Georgia, "Times New Roman", serif',
          'font-size': isAsteriskOrDagger ? 15 : 13.5,
          'font-weight': isAsteriskOrDagger ? '700' : '400',
          class: 'chant-syl-text',
          fill: 'currentColor'
        }, label);
        if (options.onSeek && Number.isFinite(tk.beatStart)) {
          sylEl.style.cursor = 'pointer';
          sylEl.addEventListener('click', () => options.onSeek(tk.beatStart));
        }
        svg.appendChild(sylEl);
      }

      for (let li = 0; li < layoutItems.length; li++) {
        const cur = layoutItems[li];
        const n = cur.n;
        const nx = baseNoteX + cur.x;
        const ny = stepToY(n.step);

        if (cur.shape === 'flat' || cur.shape === 'nat') {
          drawAccidentalGlyph(svg, nx + 3.5, ny, cur.shape === 'flat' ? -1 : 0);
          continue;
        }
        if (cur.shape === 'custos') {
          drawGregorianCustos(svg, nx, ny, '0.72');
          continue;
        }

        // Lignes supplémentaires complètes (en GABC : lignes sur les pas impairs 1=b, 3=d..9=j, 11=l)
        if (n.step <= 1) {
          for (let ls = 1; ls >= n.step; ls -= 2) {
            const ly = stepToY(ls);
            svg.appendChild(svgEl('line', { x1: nx - 2.5, y1: ly, x2: nx + 10, y2: ly, stroke: 'currentColor', 'stroke-opacity': '0.52', 'stroke-width': 1 }));
          }
        } else if (n.step >= 11) {
          for (let ls = 11; ls <= n.step; ls += 2) {
            const ly = stepToY(ls);
            svg.appendChild(svgEl('line', { x1: nx - 2.5, y1: ly, x2: nx + 10, y2: ly, stroke: 'currentColor', 'stroke-opacity': '0.52', 'stroke-width': 1 }));
          }
        }

        // Trait oblique du Porrectus reliant cette note à la note suivante
        if (cur.shape === 'porrectus-start' && layoutItems[li + 1]) {
          const nxtL = layoutItems[li + 1];
          const x2 = baseNoteX + nxtL.x + 6.5;
          const y2 = stepToY(nxtL.n.step);
          // Hampe descendante gauche du porrectus
          svg.appendChild(svgEl('line', { x1: nx + 0.6, y1: ny, x2: nx + 0.6, y2: ny + 14, stroke: 'currentColor', 'stroke-width': 1.25 }));
          // Ligature oblique épaisse authentique Solesmes
          svg.appendChild(svgEl('path', {
            d: `M ${nx} ${ny - 3.3} L ${x2} ${y2 - 3.3} L ${x2} ${y2 + 3.3} L ${nx} ${ny + 3.3} Z`,
            class: 'chant-note-head'
          }));
        } else if (cur.joinedFrom >= 0 && cur.shape !== 'porrectus-mid') {
          const prevL = layoutItems[cur.joinedFrom];
          const py = stepToY(prevL.n.step);
          if (cur.shape === 'podatus-top') {
            // Podatus empilé : hampe verticale à droite reliant exactement le bas et le haut
            svg.appendChild(svgEl('line', {
              x1: nx + 6.9, y1: Math.min(py, ny) - 1, x2: nx + 6.9, y2: Math.max(py, ny) + 2,
              stroke: 'currentColor', 'stroke-width': 1.25
            }));
          } else if (Math.abs(prevL.n.step - n.step) >= 1) {
            const connX = n.step > prevL.n.step ? (baseNoteX + prevL.x + 6.8) : (nx + 0.5);
            svg.appendChild(svgEl('line', {
              x1: connX, y1: Math.min(py, ny), x2: connX, y2: Math.max(py, ny),
              stroke: 'currentColor', 'stroke-width': 1.2
            }));
          }
        }

        const noteG = svgEl('g', { class: 'chant-note-el' });
        noteG.appendChild(svgEl('circle', { cx: nx + 3.8, cy: ny, r: 9.2, class: 'chant-note-halo' }));

        if (cur.shape === 'porrectus-start' || cur.shape === 'porrectus-mid') {
          // Tête déjà portée par la ligature oblique ; ajouter cible interactive transparente
          noteG.appendChild(svgEl('rect', { x: nx, y: ny - 4, width: 7.5, height: 8, fill: 'transparent' }));
        } else if (n.quilisma) {
          // Quilisma dentelé Solesmes authentique (3 dents)
          noteG.appendChild(svgEl('path', {
            d: `M ${nx} ${ny + 2.5} L ${nx + 1.5} ${ny - 3.2} L ${nx + 3.0} ${ny + 2.2} L ${nx + 4.5} ${ny - 3.2} L ${nx + 6.0} ${ny + 2.2} L ${nx + 7.5} ${ny - 3.2} L ${nx + 7.5} ${ny + 0.5} L ${nx + 6.0} ${ny + 4.0} L ${nx + 4.5} ${ny - 0.2} L ${nx + 3.0} ${ny + 4.0} L ${nx + 1.5} ${ny - 0.2} L ${nx} ${ny + 4.0} Z`,
            class: 'chant-note-head'
          }));
        } else if (n.oriscus) {
          // Oriscus ondulé Solesmes
          noteG.appendChild(svgEl('path', {
            d: `M ${nx} ${ny + 1.2} Q ${nx + 2} ${ny - 4.2}, ${nx + 4} ${ny - 0.8} T ${nx + 7.6} ${ny - 2.6} L ${nx + 7.6} ${ny + 1.6} Q ${nx + 5.6} ${ny + 4.4}, ${nx + 3.8} ${ny + 1.6} T ${nx} ${ny + 3.4} Z`,
            class: 'chant-note-head'
          }));
        } else if (n.inclinatum) {
          // Punctum inclinatum (losange)
          noteG.appendChild(svgEl('polygon', {
            points: `${nx + 3.6},${ny - 4.0} ${nx + 7.4},${ny} ${nx + 3.6},${ny + 4.0} ${nx - 0.2},${ny}`,
            class: 'chant-note-head'
          }));
        } else if (n.liquescent) {
          // Liquescent (epiphonus / cephalicus) : tête réduite avec crochet liquescent
          noteG.appendChild(svgEl('rect', { x: nx + 0.8, y: ny - 2.6, width: 5.4, height: 5.2, rx: 0.9, class: 'chant-note-head' }));
          const dir = n.liquescent === 'asc' ? -7.5 : 7.5;
          noteG.appendChild(svgEl('path', {
            d: `M ${nx + 6.0} ${ny} Q ${nx + 8.0} ${ny + dir * 0.5}, ${nx + 5.6} ${ny + dir}`,
            fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25
          }));
        } else if (n.strophicus || cur.isRepeatedStrophic) {
          // Apostropha / Distropha / Tristropha (forme effilée Solesmes)
          noteG.appendChild(svgEl('path', {
            d: `M ${nx + 0.5} ${ny - 3.3} L ${nx + 6.4} ${ny - 3.3} L ${nx + 5.8} ${ny + 2.8} L ${nx + 0.8} ${ny + 4.2} Z`,
            class: 'chant-note-head'
          }));
        } else if (n.cavum) {
          // Punctum cavum (carré blanc évidé)
          noteG.appendChild(svgEl('rect', {
            x: nx + 0.5, y: ny - 3.2, width: 6.6, height: 6.4, rx: 0.7,
            fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5
          }));
        } else {
          // Punctum quadratum Solesmes (légèrement galbé)
          noteG.appendChild(svgEl('rect', {
            x: nx, y: ny - 3.4, width: 7.4, height: 6.8, rx: 0.85,
            class: 'chant-note-head'
          }));
          if (cur.shape === 'clivis-start' || n.virga === 'left') {
            noteG.appendChild(svgEl('line', { x1: nx + 0.5, y1: ny, x2: nx + 0.5, y2: ny + 13.5, stroke: 'currentColor', 'stroke-width': 1.25 }));
          }
          if (n.virga === 'right') {
            noteG.appendChild(svgEl('line', { x1: nx + 6.9, y1: ny, x2: nx + 6.9, y2: ny + 13.5, stroke: 'currentColor', 'stroke-width': 1.25 }));
          }
        }

        // Episema horizontal (_) : positionné dessus ou dessous (_0/_2) + pont continu uniquement si hauteur voisine (<= 1 pas)
        if (n.episema) {
          const epY = n.episemaPos === 'bottom' ? ny + 6.2 : ny - 6.4;
          const nextItem = layoutItems[li + 1];
          const nextHasEp = nextItem?.n?.kind === 'note'
            && nextItem.n.episema
            && nextItem.n.groupBreak === 'none'
            && Math.abs(nextItem.n.step - n.step) <= 1;
          const epEndX = nextHasEp ? (baseNoteX + nextItem.x + 2) : (nx + 7.8);
          noteG.appendChild(svgEl('line', { x1: nx - 0.5, y1: epY, x2: epEndX, y2: epY, stroke: 'currentColor', 'stroke-width': 1.45 }));
        }

        // Episema vertical / Ictus (') : petit trait vertical net centré sous (ou sur) la note
        if (n.ictus) {
          const ictusAbove = cur.shape === 'podatus-top' || n.step <= 2;
          const iy1 = ictusAbove ? ny - 9.8 : ny + 5.6;
          const iy2 = ictusAbove ? ny - 5.4 : ny + 10.0;
          noteG.appendChild(svgEl('line', { x1: nx + 3.7, y1: iy1, x2: nx + 3.7, y2: iy2, stroke: 'currentColor', 'stroke-width': 1.25 }));
        }

        // Punctum mora (. ou ..) — évite les lignes de la portée (pas impairs en GABC) pour rester parfaitement lisible !
        if (n.dot) {
          const onLine = n.step % 2 === 1;
          const dotY = onLine ? ny - 2.3 : ny;
          noteG.appendChild(svgEl('circle', { cx: nx + 10.2, cy: dotY, r: 1.75, class: 'chant-note-head' }));
          if (n.dotCount >= 2 && cur.isPodatusBottom) {
            noteG.appendChild(svgEl('circle', { cx: nx + 10.2, cy: dotY - stepPx, r: 1.75, class: 'chant-note-head' }));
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

    // Custos automatique Solesmes en fin de ligne (sauf dernière portée), converti dans la clé courante en cas de changement de clé !
    if (sIdx < systems.length - 1) {
      const nextNote = findFirstNoteInSys(systems[sIdx + 1]);
      if (nextNote !== null) {
        const curC = sys.endClef || sys.clef;
        const nextC = nextNote.clef || curC;
        const clefToRefDia = (c) => (c.clefType === 'f' ? 3 : 0) - ((c.clefLine * 2) + 1);
        const custosStep = nextNote.step + (clefToRefDia(nextC) - clefToRefDia(curC));
        if (custosStep >= 0 && custosStep <= 13) {
          drawGregorianCustos(svg, maxWidth - 18, stepToY(custosStep), '0.82');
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

/** Crisp pure-SVG vector clefs (zero Unicode font dependency across Windows / iOS / Android) */
function drawVectorClef(parent, x, stTop, staffGap, clef) {
  const g = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  if (clef === 'F') {
    const fLineY = stTop + staffGap; // 4th line from bottom = 2nd line from top
    g.appendChild(svgEl('circle', { cx: x + 3.2, cy: fLineY, r: 2.3, fill: 'currentColor', stroke: 'none' }));
    g.appendChild(svgEl('path', {
      class: 'chant-clef-path',
      d: `M ${x + 3.2} ${fLineY} C ${x + 3} ${stTop - 1.5}, ${x + 12.5} ${stTop - 1.5}, ${x + 12.2} ${stTop + staffGap * 1.4} C ${x + 12} ${stTop + staffGap * 2.9}, ${x + 7} ${stTop + staffGap * 3.8}, ${x + 1.5} ${stTop + staffGap * 4.3}`,
      'stroke-width': 2.0
    }));
    g.appendChild(svgEl('circle', { cx: x + 15.8, cy: stTop + staffGap * 0.5, r: 1.35, fill: 'currentColor', stroke: 'none' }));
    g.appendChild(svgEl('circle', { cx: x + 15.8, cy: stTop + staffGap * 1.5, r: 1.35, fill: 'currentColor', stroke: 'none' }));
  } else {
    // Elegant G (treble) clef calibrated exactly to the 5-line staff
    const gLineY = stTop + staffGap * 3; // 2nd line from bottom = G4
    const topY = stTop - staffGap * 1.25;
    const botY = stTop + staffGap * 4.95;
    g.appendChild(svgEl('path', {
      class: 'chant-clef-path',
      d: `M ${x + 9.2} ${botY} C ${x + 5.2} ${botY + 1.2}, ${x + 4.4} ${botY - 3}, ${x + 7.2} ${botY - 3.6} L ${x + 8.6} ${topY} C ${x + 12.2} ${topY + 1.5}, ${x + 12.4} ${stTop + staffGap * 0.8}, ${x + 7.6} ${stTop + staffGap * 1.9} C ${x + 2.4} ${stTop + staffGap * 2.9}, ${x + 2.4} ${stTop + staffGap * 4.1}, ${x + 8.2} ${stTop + staffGap * 4.05} C ${x + 12.4} ${stTop + staffGap * 4.0}, ${x + 13.0} ${stTop + staffGap * 2.5}, ${x + 8.6} ${gLineY - 1.5} C ${x + 5.8} ${gLineY - 0.8}, ${x + 5.8} ${gLineY + 2.2}, ${x + 8.5} ${gLineY + 2.4}`,
      'stroke-width': 1.55
    }));
    g.appendChild(svgEl('circle', { cx: x + 6.5, cy: botY - 1.2, r: 1.45, fill: 'currentColor', stroke: 'none' }));
    if (clef === 'G8') {
      g.appendChild(svgEl('text', {
        x: x + 8.5, y: stTop + staffGap * 4 + 11.5,
        'text-anchor': 'middle', 'font-size': 8.2, 'font-weight': '700',
        'font-family': 'system-ui, sans-serif', fill: 'currentColor', stroke: 'none'
      }, '8'));
    }
  }
  parent.appendChild(g);
}

/** Draw clean vector sharp (#), flat (b), or natural (nat) accidental */
function drawAccidentalGlyph(parent, x, y, kind, courtesy = false) {
  const g = svgEl('g', { stroke: 'currentColor', fill: 'none', 'stroke-linecap': 'round' });
  if (courtesy) {
    g.appendChild(svgEl('path', { d: `M ${x - 4.4} ${y - 4.6} Q ${x - 6.6} ${y} ${x - 4.4} ${y + 4.6}`, 'stroke-width': 0.85, opacity: '0.78' }));
    g.appendChild(svgEl('path', { d: `M ${x + 4.4} ${y - 4.6} Q ${x + 6.6} ${y} ${x + 4.4} ${y + 4.6}`, 'stroke-width': 0.85, opacity: '0.78' }));
  }
  if (kind === 1) {
    // Sharp
    g.appendChild(svgEl('line', { x1: x - 1.6, y1: y - 5.2, x2: x - 1.6, y2: y + 5.2, 'stroke-width': 0.9 }));
    g.appendChild(svgEl('line', { x1: x + 1.6, y1: y - 5.8, x2: x + 1.6, y2: y + 4.6, 'stroke-width': 0.9 }));
    g.appendChild(svgEl('line', { x1: x - 3.2, y1: y - 1.2, x2: x + 3.2, y2: y - 2.4, 'stroke-width': 1.45 }));
    g.appendChild(svgEl('line', { x1: x - 3.2, y1: y + 2.4, x2: x + 3.2, y2: y + 1.2, 'stroke-width': 1.45 }));
  } else if (kind === -1) {
    // Flat
    g.appendChild(svgEl('path', {
      d: `M ${x - 2.0} ${y - 6.8} L ${x - 2.0} ${y + 3.0} C ${x + 1.6} ${y + 1.6}, ${x + 2.8} ${y - 1.2}, ${x + 1.0} ${y - 2.1} C ${x - 0.4} ${y - 2.7}, ${x - 1.8} ${y - 1.2}, ${x - 2.0} ${y - 0.3}`,
      'stroke-width': 1.1
    }));
  } else if (kind === 0) {
    // Natural
    g.appendChild(svgEl('line', { x1: x - 1.7, y1: y - 5.8, x2: x - 1.7, y2: y + 2.2, 'stroke-width': 0.9 }));
    g.appendChild(svgEl('line', { x1: x + 1.7, y1: y - 2.2, x2: x + 1.7, y2: y + 5.8, 'stroke-width': 0.9 }));
    g.appendChild(svgEl('line', { x1: x - 1.7, y1: y - 1.4, x2: x + 1.7, y2: y - 2.3, 'stroke-width': 1.35 }));
    g.appendChild(svgEl('line', { x1: x - 1.7, y1: y + 2.2, x2: x + 1.7, y2: y + 1.3, 'stroke-width': 1.35 }));
  }
  parent.appendChild(g);
}

/** Dessine les silences vectoriels exacts (pause, demi-pause, soupir, demi-soupir, quart de soupir) */
function drawVectorRest(parent, x, stTop, staffGap, dur, isWholeMeasure = false) {
  const g = svgEl('g', { class: 'poly-rest-el', fill: 'currentColor', stroke: 'currentColor', opacity: '0.78' });
  const line2 = stTop + staffGap;
  const line3 = stTop + staffGap * 2;
  if (isWholeMeasure || dur >= 3.75) {
    // Pause (suspendue sous la 4e ligne depuis le bas = 2e depuis le haut)
    g.appendChild(svgEl('rect', { x: x - 4.2, y: line2, width: 8.4, height: 3.3, stroke: 'none' }));
  } else if (dur >= 1.75) {
    // Demi-pause (posée sur la 3e ligne)
    g.appendChild(svgEl('rect', { x: x - 4.2, y: line3 - 3.3, width: 8.4, height: 3.3, stroke: 'none' }));
  } else if (dur >= 0.85) {
    // Soupir (zigzag gravé)
    g.appendChild(svgEl('path', {
      d: `M ${x - 1.5} ${stTop + staffGap * 0.7} L ${x + 2.2} ${stTop + staffGap * 1.65} L ${x - 1.8} ${stTop + staffGap * 2.45} L ${x + 2.0} ${stTop + staffGap * 3.15} C ${x - 1.8} ${stTop + staffGap * 3.05}, ${x - 2.4} ${stTop + staffGap * 3.9}, ${x + 0.6} ${stTop + staffGap * 4.1}`,
      fill: 'none', 'stroke-width': 1.55, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    }));
  } else if (dur >= 0.42) {
    // Demi-soupir (croche)
    g.appendChild(svgEl('circle', { cx: x - 1.6, cy: stTop + staffGap * 1.45, r: 1.5, stroke: 'none' }));
    g.appendChild(svgEl('path', {
      d: `M ${x - 1.0} ${stTop + staffGap * 1.8} Q ${x + 1.8} ${stTop + staffGap * 1.9} ${x + 2.5} ${stTop + staffGap * 1.2} L ${x - 1.2} ${stTop + staffGap * 3.4}`,
      fill: 'none', 'stroke-width': 1.25, 'stroke-linecap': 'round'
    }));
  } else {
    // Quart de soupir (double croche)
    g.appendChild(svgEl('circle', { cx: x - 1.4, cy: stTop + staffGap * 1.2, r: 1.35, stroke: 'none' }));
    g.appendChild(svgEl('circle', { cx: x - 2.3, cy: stTop + staffGap * 2.25, r: 1.35, stroke: 'none' }));
    g.appendChild(svgEl('path', {
      d: `M ${x + 2.4} ${stTop + staffGap * 1.0} L ${x - 1.4} ${stTop + staffGap * 3.7}`,
      fill: 'none', 'stroke-width': 1.2, 'stroke-linecap': 'round'
    }));
  }
  parent.appendChild(g);
}

/** Point d'orgue (fermata) vectoriel sur accord final tenu */
function drawFermataGlyph(parent, x, y) {
  const g = svgEl('g', { stroke: 'currentColor', fill: 'currentColor' });
  g.appendChild(svgEl('path', {
    d: `M ${x - 6.2} ${y} A 6.2 5.4 0 0 1 ${x + 6.2} ${y}`,
    fill: 'none', 'stroke-width': 1.35, 'stroke-linecap': 'round'
  }));
  g.appendChild(svgEl('circle', { cx: x, cy: y - 1.3, r: 1.25, stroke: 'none' }));
  parent.appendChild(g);
}

/** Découpe les notes traversant des barres de mesure en segments exacts liés, et calcule les silences implicites */
export function buildPolyMeasureSegments(rawNotes, totalMeasures, beatsPerMeasure) {
  const byMeasure = Array.from({ length: totalMeasures }, () => ({ notes: [], rests: [] }));
  const sorted = (rawNotes || [])
    .filter((n) => Number.isFinite(Number(n[0])) && Number.isFinite(Number(n[1])) && Number(n[1]) > 0.01 && Number(n[2]) > 0)
    .map((n) => ({ st: Number(n[0]), dur: Number(n[1]), midi: Number(n[2]), syl: n[3] || '' }))
    .sort((a, b) => a.st - b.st);

  for (const n of sorted) {
    let cur = n.st;
    const end = n.st + n.dur;
    let firstPiece = true;
    while (cur < end - 0.01) {
      const mIdx = Math.floor((cur + 0.0005) / beatsPerMeasure);
      if (mIdx < 0 || mIdx >= totalMeasures) break;
      const barEnd = (mIdx + 1) * beatsPerMeasure;
      const segEnd = Math.min(end, barEnd);
      const segDur = segEnd - cur;
      const tieToNext = end > barEnd + 0.02;
      byMeasure[mIdx].notes.push({
        st: cur,
        dur: segDur,
        end: segEnd,
        midi: n.midi,
        syl: firstPiece ? n.syl : '',
        tieFromPrev: !firstPiece,
        tieToNext,
        origStart: n.st,
        origEnd: end
      });
      cur = segEnd;
      firstPiece = false;
    }
  }

  // Calcul exact des silences par mesure (y compris pause de mesure entière)
  const restValues = [4, 2, 1, 0.5, 0.25];
  for (let mIdx = 0; mIdx < totalMeasures; mIdx++) {
    const mStart = mIdx * beatsPerMeasure;
    const mEnd = mStart + beatsPerMeasure;
    const mNotes = byMeasure[mIdx].notes;
    if (mNotes.length === 0) {
      byMeasure[mIdx].rests.push({ st: mStart + beatsPerMeasure * 0.48, dur: beatsPerMeasure, whole: true });
      continue;
    }
    let cursor = mStart;
    for (const sn of mNotes) {
      let gap = sn.st - cursor;
      if (gap >= 0.22) {
        let gCur = cursor;
        while (gap >= 0.22) {
          const step = restValues.find((rv) => rv <= gap + 0.03) || 0.25;
          byMeasure[mIdx].rests.push({ st: gCur, dur: step, whole: false });
          gCur += step;
          gap = sn.st - gCur;
        }
      }
      if (sn.end > cursor) cursor = sn.end;
    }
    let tailGap = mEnd - cursor;
    if (tailGap >= 0.22) {
      let gCur = cursor;
      while (tailGap >= 0.22) {
        const step = restValues.find((rv) => rv <= tailGap + 0.03) || 0.25;
        byMeasure[mIdx].rests.push({ st: gCur, dur: step, whole: false });
        gCur += step;
        tailGap = mEnd - gCur;
      }
    }
  }

  return byMeasure;
}

/** Construit un mappeur élastique non-linéaire (gravure pro : les doubles croches respirent sans collision !) */
function buildElasticMeasureMapper(measureIndex0, voiceMeasuresList, beatsPerMeasure, xLeft, xRight) {
  const mStart = measureIndex0 * beatsPerMeasure;
  const onsetsSet = new Set([0, beatsPerMeasure]);
  for (const vm of voiceMeasuresList) {
    const bucket = vm[measureIndex0];
    if (!bucket) continue;
    for (const sn of bucket.notes) {
      const rel = Math.max(0, Math.min(beatsPerMeasure, Math.round((sn.st - mStart) * 32) / 32));
      onsetsSet.add(rel);
    }
    for (const rs of bucket.rests) {
      if (!rs.whole) {
        const rel = Math.max(0, Math.min(beatsPerMeasure, Math.round((rs.st - mStart) * 32) / 32));
        onsetsSet.add(rel);
      }
    }
  }
  const pts = Array.from(onsetsSet).sort((a, b) => a - b);
  const weights = [];
  let sumW = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dt = Math.max(0.0625, pts[i + 1] - pts[i]);
    const w = Math.pow(dt, 0.58);
    weights.push(w);
    sumW += w;
  }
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
    Math.abs(dur - 3.0) < 0.08 ||
    Math.abs(dur - 1.5) < 0.06 ||
    Math.abs(dur - 0.75) < 0.04 ||
    Math.abs(dur - 6.0) < 0.12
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

  // Responsive system density: 2 measures on compact mobile (legible lyrics!), 3 on mid, 4 on desktop
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const measuresPerSystem = options.measuresPerSystem || (vw < 480 ? 2 : (vw < 720 ? 3 : 4));

  const width = vw < 480 ? 520 : 660;
  const keySigW = Math.abs(keySig) * 7.2 + (keySig !== 0 ? 6 : 0);
  const baseLeftMargin = 56 + keySigW;
  const rightMargin = 14;
  const staffGap = 6.6;
  const voicePitchSpacing = 82; // Generous vertical clearance: 0 stem/ledger/lyric/melisma collisions even on low ledger-line tenor/bass notes
  const topPad = 22;
  const sysH = topPad + voices.length * voicePitchSpacing + 20;

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow';

  const systemMeta = [];
  let currentFocusVoiceId = '';
  let loopHighlight = { enabled: false, startBeat: 0, endBeat: 0 };
  let renderedCount = 0;

  let sIdx = 0;
  for (let fromM = 1; fromM <= totalMeasures; fromM += measuresPerSystem) {
    const toM = Math.min(totalMeasures, fromM + measuresPerSystem - 1);
    const mCount = toM - fromM + 1;
    const fromBeat = (fromM - 1) * beatsPerMeasure;
    const toBeat = toM * beatsPerMeasure;
    const isFirstSys = sIdx === 0;
    const timeSigW = isFirstSys ? 19 : 0;
    const contentStartX = baseLeftMargin + timeSigW;
    const usableW = Math.max(180, width - contentStartX - rightMargin);
    const effectiveMeasureSlots = (mCount < measuresPerSystem && totalMeasures > measuresPerSystem)
      ? Math.max(mCount, Math.min(measuresPerSystem, mCount + 0.6))
      : mCount;
    const measW = usableW / effectiveMeasureSlots;
    const measPadL = 13;
    const measPadR = 9;
    const sysEndX = contentStartX + mCount * measW;

    const mappers = [];
    for (let mi = 0; mi < mCount; mi++) {
      const mAbsIdx = fromM - 1 + mi;
      const xL = contentStartX + mi * measW + measPadL;
      const xR = contentStartX + (mi + 1) * measW - measPadR;
      mappers.push(buildElasticMeasureMapper(mAbsIdx, voiceMeasuresList, beatsPerMeasure, xL, xR));
    }

    const beatToX = (beatVal) => {
      const clampedRel = Math.max(0, Math.min(mCount * beatsPerMeasure, beatVal - fromBeat));
      if (clampedRel >= mCount * beatsPerMeasure - 1e-6) return sysEndX - measPadR;
      const mi = Math.min(mCount - 1, Math.floor(clampedRel / beatsPerMeasure));
      const relB = clampedRel - mi * beatsPerMeasure;
      return mappers[mi].relBeatToX(relB);
    };

    const xToBeat = (relX) => {
      const xIn = Math.max(0, Math.min(mCount * measW - 0.01, relX - contentStartX));
      const mi = Math.min(mCount - 1, Math.floor(xIn / measW));
      const relB = mappers[mi].xToRelBeat(relX);
      return fromBeat + mi * beatsPerMeasure + relB;
    };

    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row poly-system-row';
    sysDiv.dataset.sysIdx = String(sIdx);
    sysDiv.dataset.fromM = String(fromM);
    sysDiv.dataset.toM = String(toM);
    sysDiv.style.aspectRatio = `${width} / ${sysH}`;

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
      sysEndX,
      measW,
      beatToX,
      xToBeat,
      notes: []
    };

    wrapper.appendChild(sysDiv);
    systemMeta.push(sm);
    sIdx += 1;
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
    renderedCount += 1;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${sysH}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': L(`Partition ${work.title}, mesures ${sm.fromM} à ${sm.toM}`, `Score ${work.title}, measures ${sm.fromM} to ${sm.toM}`, `Partitura ${work.title}, compases ${sm.fromM} a ${sm.toM}`)
    });

    const topStaffTop = topPad + 8;
    const lastStaffBottom = topPad + Math.max(0, voices.length - 1) * voicePitchSpacing + 8 + 4 * staffGap;

    // Bandeau visuel discret pour la boucle A–B sur mesures
    const loopRect = svgEl('rect', {
      x: sm.contentStartX, y: topStaffTop - 6, width: 0, height: (lastStaffBottom - topStaffTop) + 14,
      rx: 4, fill: 'rgba(182, 134, 48, 0.14)', stroke: 'rgba(182, 134, 48, 0.42)', 'stroke-width': 0.9,
      display: 'none'
    });
    sm.loopRect = loopRect;
    svg.appendChild(loopRect);
    updateLoopRectOnSystem(sm);

    // Numéros de mesure gravés en italique en tête de système + repères aux barres
    svg.appendChild(svgEl('text', {
      x: 28, y: 14, 'font-size': 10.5, 'font-style': 'italic', 'font-weight': '600',
      'font-family': 'Georgia, serif', fill: 'currentColor', opacity: '0.72'
    }, String(sm.fromM)));

    // Accolade / crochet choral gravé (ligne + empattements courbes haut et bas)
    svg.appendChild(svgEl('line', {
      x1: 28, y1: topStaffTop, x2: 28, y2: lastStaffBottom,
      stroke: 'currentColor', 'stroke-width': 2.0
    }));
    svg.appendChild(svgEl('path', {
      d: `M 25.5 ${topStaffTop - 1} L 28 ${topStaffTop - 1} Q 33 ${topStaffTop - 1.5} 36.5 ${topStaffTop - 6}`,
      fill: 'none', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round'
    }));
    svg.appendChild(svgEl('path', {
      d: `M 25.5 ${lastStaffBottom + 1} L 28 ${lastStaffBottom + 1} Q 33 ${lastStaffBottom + 1.5} 36.5 ${lastStaffBottom + 6}`,
      fill: 'none', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round'
    }));

    // Barres de mesure continues + double barre finale
    for (let mi = 1; mi <= sm.mCount; mi++) {
      const bx = sm.contentStartX + mi * sm.measW;
      const isFinalBar = mi === sm.mCount && sm.toM === totalMeasures;
      if (mi < sm.mCount) {
        svg.appendChild(svgEl('text', {
          x: bx + 3, y: 14, 'font-size': 9.2, 'font-style': 'italic',
          'font-family': 'Georgia, serif', fill: 'currentColor', opacity: '0.50'
        }, String(sm.fromM + mi)));
      }
      if (isFinalBar) {
        svg.appendChild(svgEl('line', {
          x1: bx - 3.6, y1: topStaffTop, x2: bx - 3.6, y2: lastStaffBottom,
          stroke: 'currentColor', 'stroke-opacity': '0.72', 'stroke-width': 1.15
        }));
      }
      svg.appendChild(svgEl('line', {
        x1: bx, y1: topStaffTop, x2: bx, y2: lastStaffBottom,
        stroke: 'currentColor',
        'stroke-opacity': isFinalBar ? '0.92' : '0.32',
        'stroke-width': isFinalBar ? 2.5 : 1.0
      }));
    }

    const playhead = svgEl('line', {
      x1: sm.contentStartX + 13, y1: topStaffTop - 5, x2: sm.contentStartX + 13, y2: lastStaffBottom + 6,
      class: 'poly-playhead'
    });
    sm.playhead = playhead;

    const sysNotes = [];
    const sysVoiceGroups = [];

    voices.forEach((v, vIdx) => {
      const stTop = topPad + vIdx * voicePitchSpacing + 8;
      const stBottom = stTop + 4 * staffGap;
      const midLineY = stTop + 2 * staffGap;
      const vg = svgEl('g', { class: 'poly-voice-group', 'data-voice-id': v.id });
      if (currentFocusVoiceId) {
        vg.classList.toggle('is-voice-focus', v.id === currentFocusVoiceId);
        vg.classList.toggle('is-voice-dim', v.id !== currentFocusVoiceId);
      }
      sysVoiceGroups.push({ voiceId: v.id, el: vg });

      // Libellé de pupitre à gauche de l'accolade
      vg.appendChild(svgEl('text', {
        x: 23, y: stTop + 17, 'text-anchor': 'end',
        'font-size': v.id.length > 2 ? 9.0 : 10.6, 'font-weight': '700',
        'font-family': 'system-ui, sans-serif', fill: 'currentColor'
      }, v.id));

      // 5 lignes de portée
      for (let l = 0; l < 5; l++) {
        const y = stTop + l * staffGap;
        vg.appendChild(svgEl('line', {
          x1: 28, y1: y, x2: sm.sysEndX, y2: y,
          stroke: 'currentColor', 'stroke-opacity': '0.34', 'stroke-width': 0.9
        }));
      }

      // Clé vectorielle
      drawVectorClef(vg, 31, stTop, staffGap, v.clef);

      // Armure exacte
      if (keySig !== 0) {
        const ksG = svgEl('g', { class: 'chant-keysig-el' });
        const stepsArr = keySig > 0
          ? (v.clef === 'F' ? SHARP_STEPS_F : SHARP_STEPS_G)
          : (v.clef === 'F' ? FLAT_STEPS_F : FLAT_STEPS_G);
        const accKind = keySig > 0 ? 1 : -1;
        const countAcc = Math.abs(keySig);
        for (let ai = 0; ai < countAcc; ai++) {
          const ax = 53 + ai * 7.0;
          const ay = stBottom - stepsArr[ai] * (staffGap / 2);
          drawAccidentalGlyph(ksG, ax, ay, accKind);
        }
        vg.appendChild(ksG);
      }

      // Chiffrage (avec symboles classiques C pour 4/4 et ₵ alla breve pour 2/2)
      if (sm.isFirstSys) {
        const tx = baseLeftMargin + 9;
        if (timeSigNum === 4 && timeSigDen === 4) {
          vg.appendChild(svgEl('text', {
            class: 'chant-timesig-el', x: tx, y: stTop + staffGap * 2.85, 'text-anchor': 'middle',
            'font-size': 17, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
          }, 'C'));
        } else if (timeSigNum === 2 && timeSigDen === 2) {
          vg.appendChild(svgEl('text', {
            class: 'chant-timesig-el', x: tx, y: stTop + staffGap * 2.85, 'text-anchor': 'middle',
            'font-size': 17, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
          }, 'C'));
          vg.appendChild(svgEl('line', {
            x1: tx, y1: stTop + staffGap * 0.8, x2: tx, y2: stTop + staffGap * 3.3,
            stroke: 'currentColor', 'stroke-width': 1.25
          }));
        } else {
          vg.appendChild(svgEl('text', {
            class: 'chant-timesig-el', x: tx, y: stTop + staffGap * 1.85, 'text-anchor': 'middle',
            'font-size': 12.5, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
          }, String(timeSigNum)));
          vg.appendChild(svgEl('text', {
            class: 'chant-timesig-el', x: tx, y: stTop + staffGap * 3.85, 'text-anchor': 'middle',
            'font-size': 12.5, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
          }, String(timeSigDen)));
        }
      }

      // Suivi des altérations par (diaIdx, octave) + altérations de précaution d'une mesure à l'autre
      const vm = voiceMeasuresList[vIdx];
      let sysMinStep = 0;
      for (let mi = 0; mi < sm.mCount; mi++) {
        const bkt = vm[sm.fromM - 1 + mi];
        for (const sn of bkt?.notes || []) {
          const sp = spellMidiForKey(sn.midi, v.clef, keySig, minorTonicPc);
          if (sp.step < sysMinStep) sysMinStep = sp.step;
        }
      }
      const sylDrop = sysMinStep <= -2 ? Math.min(11, Math.abs(sysMinStep + 1) * (staffGap / 2)) : 0;
      const sysSylY = stBottom + 27 + sylDrop;
      let prevMeasAlteredKeys = new Set();
      let lastSylRightX = -999;
      let lastSylRow2RightX = -999;
      let prevSylInfo = null; // { x, rightX, y, endsHyphen, isMelismaHost }

      for (let mi = 0; mi < sm.mCount; mi++) {
        const mAbsIdx = sm.fromM - 1 + mi;
        const bucket = vm[mAbsIdx] || { notes: [], rests: [] };
        const mStart = mAbsIdx * beatsPerMeasure;
        const measAlter = new Map();
        const curMeasAlteredKeys = new Set();

        // 1. Dessiner tous les silences exacts de la mesure
        for (const rs of bucket.rests) {
          const rx = rs.whole
            ? (sm.contentStartX + (mi + 0.5) * sm.measW)
            : sm.beatToX(rs.st);
          drawVectorRest(vg, rx, stTop, staffGap, rs.dur, rs.whole);
        }

        // 2. Préparer les notes de la mesure (coordonnées + groupement de ligatures par temps)
        const prepared = bucket.notes.map((sn) => {
          const nx = sm.beatToX(sn.st);
          const { step, diaIdx, alter, oct } = spellMidiForKey(sn.midi, v.clef, keySig, minorTonicPc);
          const clampedStep = Math.max(-6, Math.min(14, step));
          const ny = stBottom - clampedStep * (staffGap / 2);
          const beatSlot = Math.floor(((sn.st - mStart) + 0.001) / beatGroupSize);
          return {
            sn,
            nx,
            ny,
            step: clampedStep,
            diaIdx,
            alter,
            oct,
            beatSlot,
            beamable: sn.dur <= 0.62 && sn.dur >= 0.10
          };
        });

        // Identifier les groupes ligaturés (beaming >= 2 croches/doubles croches consécutives dans le même temps)
        const beamGroupOf = new Map();
        const beamGroups = [];
        let gi = 0;
        while (gi < prepared.length) {
          if (!prepared[gi].beamable) { gi += 1; continue; }
          let gj = gi;
          while (
            gj + 1 < prepared.length &&
            prepared[gj + 1].beamable &&
            prepared[gj + 1].beatSlot === prepared[gj].beatSlot &&
            (prepared[gj + 1].sn.st - prepared[gj].sn.end) < 0.06
          ) {
            gj += 1;
          }
          if (gj > gi) {
            const grp = prepared.slice(gi, gj + 1);
            // Direction de hampe unifiée selon l'écart maximal à la ligne médiane (step 4)
            let maxDist = 0;
            let stemDown = false;
            for (const p of grp) {
              const dist = Math.abs(p.step - 4);
              if (dist >= maxDist) {
                maxDist = dist;
                stemDown = p.step >= 4;
              }
            }
            const first = grp[0];
            const last = grp[grp.length - 1];
            const rawSlope = (last.ny - first.ny) / Math.max(1, last.nx - first.nx);
            const slope = Math.max(-0.22, Math.min(0.22, rawSlope));
            const baseStemLen = 18;
            let beamY0 = stemDown ? (first.ny + baseStemLen) : (first.ny - baseStemLen);
            // Garantir une longueur de hampe minimale >= 13px sur chaque note du groupe
            for (const p of grp) {
              const yAtP = beamY0 + slope * (p.nx - first.nx);
              if (stemDown && yAtP < p.ny + 13) beamY0 += (p.ny + 13 - yAtP);
              if (!stemDown && yAtP > p.ny - 13) beamY0 -= (yAtP - (p.ny - 13));
            }
            const gObj = { grp, stemDown, first, last, beamY0, slope };
            beamGroups.push(gObj);
            for (const p of grp) beamGroupOf.set(p, gObj);
          }
          gi = gj + 1;
        }

        // 3. Dessiner chaque note, ses altérations (incl. précaution), liaisons et paroles
        for (let pi = 0; pi < prepared.length; pi++) {
          const p = prepared[pi];
          const { sn, nx, ny, step: clampedStep, diaIdx, alter, oct } = p;

          // Lignes supplémentaires
          if (clampedStep <= -2) {
            for (let ls = -2; ls >= clampedStep; ls -= 2) {
              const ly = stBottom - ls * (staffGap / 2);
              vg.appendChild(svgEl('line', { x1: nx - 5.8, y1: ly, x2: nx + 5.8, y2: ly, stroke: 'currentColor', 'stroke-width': 0.9 }));
            }
          } else if (clampedStep >= 10) {
            for (let ls = 10; ls <= clampedStep; ls += 2) {
              const ly = stBottom - ls * (staffGap / 2);
              vg.appendChild(svgEl('line', { x1: nx - 5.8, y1: ly, x2: nx + 5.8, y2: ly, stroke: 'currentColor', 'stroke-width': 0.9 }));
            }
          }

          // Altérations par (diaIdx, octave) + altération de précaution entre parenthèses sur la mesure suivante
          const pitchKey = `${diaIdx}:${oct}`;
          const activeAlter = measAlter.has(pitchKey) ? measAlter.get(pitchKey) : keyAlterMap[diaIdx];
          if (!sn.tieFromPrev) {
            if (alter !== activeAlter) {
              drawAccidentalGlyph(vg, nx - 8.5, ny, alter, false);
              measAlter.set(pitchKey, alter);
              if (alter !== keyAlterMap[diaIdx]) curMeasAlteredKeys.add(pitchKey);
            } else if (prevMeasAlteredKeys.has(pitchKey) && !measAlter.has(pitchKey)) {
              drawAccidentalGlyph(vg, nx - 9.2, ny, alter, true);
              measAlter.set(pitchKey, alter);
            }
          }

          const noteG = svgEl('g', { class: 'chant-note-el poly-note-el' });
          noteG.appendChild(svgEl('circle', { cx: nx, cy: ny, r: 7.8, class: 'chant-note-halo' }));

          const isHollow = sn.dur >= 1.9;
          noteG.appendChild(svgEl('ellipse', {
            cx: nx, cy: ny, rx: 3.85, ry: 2.7,
            transform: `rotate(-18 ${nx} ${ny})`,
            class: isHollow ? 'chant-note-head-hollow' : 'chant-note-head'
          }));

          // Point d'augmentation
          if (isDottedDuration(sn.dur)) {
            const dotY = (clampedStep % 2 === 0) ? ny - 2.2 : ny;
            noteG.appendChild(svgEl('circle', { cx: nx + 6.2, cy: dotY, r: 1.4, class: 'chant-note-head' }));
          }

          // Hampe (ligaturée ou isolée avec étirement vers la ligne médiane sur lignes supplémentaires)
          const bGrp = beamGroupOf.get(p);
          const stemDown = bGrp ? bGrp.stemDown : (clampedStep >= 4);
          if (sn.dur < 3.8) {
            const sx = stemDown ? nx - 3.4 : nx + 3.4;
            let sy2;
            if (bGrp) {
              sy2 = bGrp.beamY0 + bGrp.slope * (nx - bGrp.first.nx);
            } else {
              const rawSy2 = stemDown ? ny + 17.5 : ny - 17.5;
              // Étendre jusqu'à la ligne médiane si la note est très haute ou très basse
              sy2 = stemDown ? Math.max(rawSy2, midLineY) : Math.min(rawSy2, midLineY);
            }
            noteG.appendChild(svgEl('line', { x1: sx, y1: ny, x2: sx, y2: sy2, stroke: 'currentColor', 'stroke-width': 1.15 }));

            // Crochets uniquement si note non ligaturée
            if (!bGrp && sn.dur <= 0.62) {
              noteG.appendChild(svgEl('path', {
                d: stemDown ? `M ${sx} ${sy2} q 4.0 -3 4.8 -7.2` : `M ${sx} ${sy2} q 4.0 3 4.8 7.2`,
                fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25
              }));
              if (sn.dur <= 0.32) {
                const sy3 = stemDown ? sy2 - 4.0 : sy2 + 4.0;
                noteG.appendChild(svgEl('path', {
                  d: stemDown ? `M ${sx} ${sy3} q 4.0 -3 4.8 -7.2` : `M ${sx} ${sy3} q 4.0 3 4.8 7.2`,
                  fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2
                }));
              }
            }
          }

          // Point d'orgue (fermata) sur l'accord final tenu de la dernière mesure
          if (mAbsIdx === totalMeasures - 1 && pi === prepared.length - 1 && sn.dur >= 1.9 && sn.end >= maxNoteEnd - 0.5) {
            drawFermataGlyph(noteG, nx, Math.min(stTop - 5, ny - 8));
          }

          // Vraies liaisons de prolongation courbes (orientées à l'opposé de la hampe !)
          const tieDir = stemDown ? -1 : 1;
          if (sn.tieFromPrev && mi === 0) {
            noteG.appendChild(svgEl('path', {
              d: `M ${nx - 11} ${ny + tieDir * 3.4} Q ${nx - 6} ${ny + tieDir * 7.8} ${nx - 1.5} ${ny + tieDir * 3.4}`,
              fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, opacity: '0.85'
            }));
          }
          if (sn.tieToNext) {
            const nextM = mi + 1 < sm.mCount ? vm[mAbsIdx + 1] : null;
            const nextLinked = nextM?.notes?.[0];
            const tieEndX = (nextLinked && nextLinked.tieFromPrev)
              ? sm.beatToX(nextLinked.st) - 2
              : Math.min(sm.sysEndX, nx + 14);
            noteG.appendChild(svgEl('path', {
              d: `M ${nx + 3} ${ny + tieDir * 3.4} Q ${(nx + tieEndX) / 2} ${ny + tieDir * 8.2} ${tieEndX} ${ny + tieDir * 3.4}`,
              fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, opacity: '0.85'
            }));
          }

          // Paroles de qualité édition : centrées, traits d'union équilibrés et lignes d'extension de mélisme ___
          const sylY = sysSylY;
          if (sn.syl && !sn.tieFromPrev) {
            const endsHyphen = sn.syl.endsWith('-');
            const cleanTxt = endsHyphen ? sn.syl.slice(0, -1) : sn.syl;
            const approxW = Math.max(10, cleanTxt.length * 5.6);
            const sylLeft = nx - approxW / 2;
            let placedY = sylY;
            let placedX = nx;

            if (sylLeft >= lastSylRightX + 2.5) {
              lastSylRightX = nx + approxW / 2;
            } else {
              placedY = sylY + 10.5;
              placedX = Math.max(nx, lastSylRow2RightX + approxW / 2 + 2.5);
              lastSylRow2RightX = placedX + approxW / 2;
            }

            if (placedX + approxW / 2 <= sm.sysEndX + 4) {
              // Trait d'union centré entre la syllabe précédente (avec '-') et celle-ci si distantes
              if (prevSylInfo?.endsHyphen && prevSylInfo.y === placedY && (placedX - approxW / 2) - prevSylInfo.rightX > 6) {
                const hyX = (prevSylInfo.rightX + (placedX - approxW / 2)) / 2;
                vg.appendChild(svgEl('text', {
                  x: hyX, y: placedY, 'text-anchor': 'middle',
                  'font-size': 10, 'font-family': 'Georgia, serif', fill: 'currentColor', opacity: '0.8'
                }, '–'));
              } else if (prevSylInfo?.endsHyphen && prevSylInfo.y === placedY) {
                // Syllabes proches : afficher le tiret juste après la syllabe précédente
                vg.appendChild(svgEl('text', {
                  x: prevSylInfo.rightX + 2.2, y: placedY, 'text-anchor': 'start',
                  'font-size': 10, 'font-family': 'Georgia, serif', fill: 'currentColor'
                }, '-'));
              }

              noteG.appendChild(svgEl('text', {
                x: placedX, y: placedY, 'text-anchor': 'middle',
                'font-size': placedY > sylY ? 9.2 : 10.2,
                'font-family': 'Georgia, serif', fill: 'currentColor', class: 'chant-syl-text'
              }, cleanTxt));

              prevSylInfo = {
                x: placedX,
                rightX: placedX + approxW / 2,
                y: placedY,
                endsHyphen,
                melismaEndX: placedX + approxW / 2
              };
            }
          } else if (prevSylInfo && !prevSylInfo.endsHyphen && nx > prevSylInfo.melismaEndX + 4) {
            // Ligne d'extension de mélisme (_____) sous les notes sans syllabe prolongeant la dernière syllabe !
            const lineStart = prevSylInfo.melismaEndX + 2.5;
            const lineEnd = nx + 3.5;
            if (lineEnd - lineStart >= 4) {
              vg.appendChild(svgEl('line', {
                x1: lineStart, y1: prevSylInfo.y + 1.5, x2: lineEnd, y2: prevSylInfo.y + 1.5,
                stroke: 'currentColor', 'stroke-width': 0.85, opacity: '0.62'
              }));
              prevSylInfo.melismaEndX = lineEnd;
              if (prevSylInfo.y === sylY) lastSylRightX = Math.max(lastSylRightX, lineEnd);
            }
          }

          vg.appendChild(noteG);
          sysNotes.push({ start: sn.origStart, end: sn.origEnd, el: noteG, voiceId: v.id });
        }

        // 4. Dessiner les barres de ligature (beaming) des groupes de croches / doubles-croches
        for (const bg of beamGroups) {
          const sx1 = bg.stemDown ? bg.first.nx - 3.4 : bg.first.nx + 3.4;
          const sx2 = bg.stemDown ? bg.last.nx - 3.4 : bg.last.nx + 3.4;
          const by1 = bg.beamY0;
          const by2 = bg.beamY0 + bg.slope * (bg.last.nx - bg.first.nx);
          vg.appendChild(svgEl('line', {
            x1: sx1 - 0.5, y1: by1, x2: sx2 + 0.5, y2: by2,
            stroke: 'currentColor', 'stroke-width': 2.8, 'stroke-linecap': 'butt'
          }));
          // Seconde barre de ligature (doubles croches <= 0.32)
          const secOff = bg.stemDown ? -4.2 : 4.2;
          for (let k = 0; k < bg.grp.length; k++) {
            if (bg.grp[k].sn.dur > 0.32) continue;
            const curN = bg.grp[k];
            const curSx = bg.stemDown ? curN.nx - 3.4 : curN.nx + 3.4;
            const curBy = bg.beamY0 + bg.slope * (curN.nx - bg.first.nx) + secOff;
            if (k + 1 < bg.grp.length && bg.grp[k + 1].sn.dur <= 0.32) {
              const nxtN = bg.grp[k + 1];
              const nxtSx = bg.stemDown ? nxtN.nx - 3.4 : nxtN.nx + 3.4;
              const nxtBy = bg.beamY0 + bg.slope * (nxtN.nx - bg.first.nx) + secOff;
              vg.appendChild(svgEl('line', {
                x1: curSx, y1: curBy, x2: nxtSx, y2: nxtBy,
                stroke: 'currentColor', 'stroke-width': 2.2
              }));
            } else if (!(k > 0 && bg.grp[k - 1].sn.dur <= 0.32)) {
              const stubDir = k === 0 ? 1 : -1;
              const stubX = curSx + stubDir * 5.2;
              const stubY = curBy + bg.slope * (stubDir * 5.2);
              vg.appendChild(svgEl('line', {
                x1: curSx, y1: curBy, x2: stubX, y2: stubY,
                stroke: 'currentColor', 'stroke-width': 2.2
              }));
            }
          }
        }

        prevMeasAlteredKeys = curMeasAlteredKeys;
      }

      // Si la dernière syllabe du système se termine par un tiret sans suite sur cette portée, l'afficher proprement
      if (prevSylInfo?.endsHyphen) {
        vg.appendChild(svgEl('text', {
          x: prevSylInfo.rightX + 2.2, y: prevSylInfo.y, 'text-anchor': 'start',
          'font-size': 10, 'font-family': 'Georgia, serif', fill: 'currentColor'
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
        options.onSeek(sm.xToBeat(relX));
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
          const idx = Number(ent.target.dataset.sysIdx);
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

    // Locate current system (O(1) math lookup!)
    const targetIdx = Math.max(0, Math.min(systemMeta.length - 1, Math.floor(curBeat / (measuresPerSystem * beatsPerMeasure))));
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
    getRenderedSystemCount: () => renderedCount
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
      for (const action of ['play', 'pause', 'stop', 'seekbackward', 'seekforward']) {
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
