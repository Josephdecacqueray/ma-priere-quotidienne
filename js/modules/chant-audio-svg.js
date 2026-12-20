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
  const clefStep = clefLine * 2;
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
  if (barStr === '::') return 1.35;
  if (barStr === ':') return 0.95;
  if (barStr === ';') return 0.65;
  return 0.35;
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
    const code = (m[2] || '').trim();
    const startsNewWord = !prevWasSyllable || /^\s/.test(rawText) || /^[*†℣℟]/.test(rawText.trim());
    const syl = cleanSyllableText(rawText);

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

    if (/^[zZ][+-]?$/.test(code)) {
      if (syl) {
        tokens.push({ type: 'syllable', syl, notes: [], clefType, clefLine, bFlat: globalBFlat, wordStart: startsNewWord, beatStart: beat, beatEnd: beat });
      }
      prevWasSyllable = false;
      continue;
    }

    if (/^[,;:]+$/.test(code)) {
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
      if (ch === ',' || ch === ';' || ch === ':') {
        let barStr = ch;
        while (i + 1 < code.length && (code[i + 1] === ',' || code[i + 1] === ';' || code[i + 1] === ':')) {
          barStr += code[i + 1];
          i += 1;
        }
        flushSegment();
        localBFlat = globalBFlat;
        const pause = barPauseBeats(barStr);
        tokens.push({ type: 'bar', bar: barStr, syl: '', beatStart: beat, beatEnd: beat + pause });
        beat += pause;
        segStartBeat = beat;
        prevWasSyllable = false;
        continue;
      }
      if (ch === 'z' || ch === 'Z') {
        if (i + 1 < code.length && (code[i + 1] === '+' || code[i + 1] === '-' || code[i + 1] === '0')) i += 1;
        continue;
      }
      // Changement de clé inline (ex. "(z0::c3)", "(e+::c4)", "(::cb3)")
      const inlineClef = code.slice(i).match(/^([cf])(b)?([1-4])/);
      if (inlineClef && (i === 0 || /[,;:zZ0+-]/.test(code[i - 1]))) {
        flushSegment();
        clefType = inlineClef[1];
        globalBFlat = Boolean(inlineClef[2]);
        localBFlat = globalBFlat;
        clefLine = Number(inlineClef[3]);
        tokens.push({ type: 'clef', clefType, clefLine, bFlat: globalBFlat, syl: '' });
        i += inlineClef[0].length - 1;
        continue;
      }
      const lower = ch.toLowerCase();
      if (lower >= 'a' && lower <= 'm') {
        const step = GABC_STEP[lower];
        const isInclinatum = ch >= 'A' && ch <= 'M';
        let flat = false;
        let nat = false;
        let custos = false;
        let dot = false;
        let episema = false;
        let quilisma = false;
        let virga = false;

        while (i + 1 < code.length) {
          const nxt = code[i + 1];
          if (nxt === 'x') { flat = true; localBFlat = true; i += 1; }
          else if (nxt === 'y') { nat = true; localBFlat = false; i += 1; }
          else if (nxt === '+') { custos = true; i += 1; }
          else if (nxt === '#') { i += 1; }
          else if (nxt === '.') { dot = true; i += 1; }
          else if (nxt === '_') { episema = true; i += 1; }
          else if (nxt === 'w') { quilisma = true; i += 1; }
          else if (nxt === 'v' || nxt === 'V') { virga = true; i += 1; }
          else if (nxt === '\'' || nxt === '~' || nxt === '<' || nxt === '>' || nxt === 'o' || nxt === 'O' || nxt === 's' || nxt === 'r' || nxt === 'R' || nxt === '!' || nxt === '/' || (nxt >= '0' && nxt <= '9')) {
            i += 1;
          } else {
            break;
          }
        }
        if (flat || nat) {
          curNotes.push({ kind: flat ? 'flat' : 'nat', step });
          continue;
        }
        if (custos) {
          // GABC guide note (custos): visual cue only, never sung in audio!
          curNotes.push({ kind: 'custos', step });
          continue;
        }
        const midi = diatonicStepToMidiRaw(step, clefType, clefLine, localBFlat);
        const dur = dot ? 1.7 : (episema ? 1.2 : 0.85);
        curNotes.push({
          kind: 'note',
          step,
          midi,
          inclinatum: isInclinatum,
          dot,
          episema,
          quilisma,
          virga,
          beatStart: beat,
          beatEnd: beat + dur,
          dur
        });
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
   2. RENDU GRÉGORIEN MULTI-SYSTÈMES (AUTO-SCROLL + NOTE GLOW)
   ========================================================= */
export function renderGregorianInteractiveScore(gabcBody, options = {}) {
  const parsed = options.parsed || parseGabc(gabcBody);
  const { tokens } = parsed;
  const maxWidth = options.width || 620;
  const lineGap = 10;
  const stepPx = lineGap / 2;
  const leftPad = 10;
  const rightPad = 12;
  const clefAreaW = 42;
  const staffTopY = 20;
  const staffBottomY = staffTopY + 3 * lineGap;
  const sysH = 82;
  const maxContentW = maxWidth - leftPad - clefAreaW - rightPad;

  // Split ultra-long melismas (> 36 notes on one syllable) into chunks so they never clip off the right edge
  const expandedTokens = [];
  for (const tk of tokens) {
    if (tk.type === 'syllable' && (tk.notes || []).length > 36) {
      const notes = tk.notes;
      const chunkSize = 32;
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
    if (tk.type === 'clef') return { tk, w: 30, leadGap: 0 };
    if (tk.type === 'bar') return { tk, w: tk.bar === '::' ? 20 : 15, leadGap: 0 };
    const noteCount = (tk.notes || []).length;
    const notesW = Math.max(18, noteCount * 10.6 + 8);
    const label = tk.displaySyl || tk.syl || '';
    const textW = label ? Math.max(18, label.length * 8.1 + 10) : 14;
    const leadGap = tk.wordStart ? 9 : 2;
    return { tk, w: Math.min(maxContentW, Math.max(notesW, textW) + leadGap), leadGap };
  });

  const systems = [];
  let curSys = [];
  let curX = leftPad + clefAreaW;
  let curClef = { clefType: 'c', clefLine: 4, bFlat: false };

  for (const item of measured) {
    if (item.tk.type === 'clef') {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      if (curSys.length === 0) continue;
    }
    if (curX + item.w > maxWidth - rightPad && curSys.length > 0) {
      systems.push({ clef: { ...curClef }, items: curSys });
      curSys = [];
      curX = leftPad + clefAreaW;
    }
    if (curSys.length === 0 && item.tk.clefType) {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
    }
    curSys.push({ ...item, x: curX + (curSys.length === 0 ? 0 : (item.leadGap || 0)) });
    curX += item.w;
  }
  if (curSys.length > 0) systems.push({ clef: { ...curClef }, items: curSys });
  if (systems.length === 0) systems.push({ clef: curClef, items: [] });

  const stepToY = (step) => staffBottomY - (step - 2) * stepPx;

  function drawClef(svg, x, clef) {
    const cy = stepToY(clef.clefLine * 2);
    if (clef.clefType === 'c') {
      svg.appendChild(svgEl('rect', { x, y: cy - 7.5, width: 3.5, height: 15, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 3, y: cy - 7.5, width: 7.5, height: 4.2, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 3, y: cy + 3.3, width: 7.5, height: 4.2, fill: 'currentColor' }));
    } else {
      svg.appendChild(svgEl('rect', { x, y: cy - 3.2, width: 6, height: 6.4, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 8, y: cy - 7.5, width: 4.8, height: 4.8, fill: 'currentColor' }));
      svg.appendChild(svgEl('rect', { x: x + 8, y: cy + 2.7, width: 4.8, height: 4.8, fill: 'currentColor' }));
      svg.appendChild(svgEl('line', { x1: x + 7, y1: cy - 6.5, x2: x + 7, y2: cy + 13, stroke: 'currentColor', 'stroke-width': 1.5 }));
    }
    if (clef.bFlat) {
      const by = stepToY(clef.clefLine * 2 - 1);
      svg.appendChild(svgEl('text', { x: x + 16, y: by + 4.5, 'font-size': 13.5, 'font-family': 'Georgia, serif', fill: 'currentColor' }, '♭'));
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

    for (let ln = 0; ln < 4; ln++) {
      const y = staffTopY + ln * lineGap;
      svg.appendChild(svgEl('line', {
        x1: leftPad, y1: y, x2: maxWidth - rightPad, y2: y,
        stroke: 'currentColor', 'stroke-opacity': '0.35', 'stroke-width': '1'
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
        if (tk.bar === ',') {
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY - 3, x2: bx, y2: staffTopY + 6, stroke: 'currentColor', 'stroke-width': 1.4 }));
        } else if (tk.bar === ';') {
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY + lineGap - 1, x2: bx, y2: staffTopY + 2 * lineGap + 1, stroke: 'currentColor', 'stroke-width': 1.5 }));
        } else if (tk.bar === ':') {
          svg.appendChild(svgEl('line', { x1: bx, y1: staffTopY, x2: bx, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.6 }));
        } else {
          svg.appendChild(svgEl('line', { x1: bx - 2.2, y1: staffTopY, x2: bx - 2.2, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.5 }));
          svg.appendChild(svgEl('line', { x1: bx + 2.6, y1: staffTopY, x2: bx + 2.6, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 2.3 }));
        }
        continue;
      }

      const notes = tk.notes || [];
      const label = tk.displaySyl || tk.syl || '';
      const slotW = item.w - (item.leadGap || 0);
      const notesTotalW = Math.max(8, notes.length * 9.5);
      let nx = x0 + Math.max(3, (slotW - notesTotalW) / 2);

      let sylEl = null;
      if (label) {
        sylEl = svgEl('text', {
          x: x0 + slotW / 2,
          y: staffBottomY + 24,
          'text-anchor': 'middle',
          'font-family': 'Georgia, "Times New Roman", serif',
          'font-size': 13.5,
          class: 'chant-syl-text',
          fill: 'currentColor'
        }, label);
        if (options.onSeek && Number.isFinite(tk.beatStart)) {
          sylEl.style.cursor = 'pointer';
          sylEl.addEventListener('click', () => options.onSeek(tk.beatStart));
        }
        svg.appendChild(sylEl);
      }

      let prevNote = null;
      for (const n of notes) {
        const ny = stepToY(n.step);
        if (n.kind === 'flat' || n.kind === 'nat') {
          svg.appendChild(svgEl('text', {
            x: nx - 1, y: ny + 4.2, 'font-size': 12.5, 'font-family': 'Georgia, serif', fill: 'currentColor'
          }, n.kind === 'flat' ? '♭' : '♮'));
          nx += 9.5;
          continue;
        }
        if (n.kind === 'custos') {
          svg.appendChild(svgEl('path', {
            d: `M ${nx} ${ny - 3} L ${nx + 5} ${ny - 1} L ${nx + 5} ${ny + 2} L ${nx} ${ny + 1} Z M ${nx + 4.8} ${ny - 1} L ${nx + 4.8} ${ny - 9}`,
            fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1, opacity: '0.65'
          }));
          nx += 8;
          prevNote = null;
          continue;
        }

        if (n.step <= 0 || n.step >= 10) {
          const ly = stepToY(n.step <= 0 ? 0 : 10);
          svg.appendChild(svgEl('line', { x1: nx - 2.5, y1: ly, x2: nx + 10, y2: ly, stroke: 'currentColor', 'stroke-opacity': '0.5', 'stroke-width': 1 }));
        }

        if (prevNote && Math.abs(prevNote.step - n.step) >= 1) {
          const py = stepToY(prevNote.step);
          const connX = n.step > prevNote.step ? nx : nx + 0.6;
          svg.appendChild(svgEl('line', {
            x1: connX, y1: Math.min(py, ny), x2: connX, y2: Math.max(py, ny),
            stroke: 'currentColor', 'stroke-width': 1.25
          }));
        }

        const noteG = svgEl('g', { class: 'chant-note-el' });
        noteG.appendChild(svgEl('circle', { cx: nx + 3.8, cy: ny, r: 9.5, class: 'chant-note-halo' }));

        if (n.inclinatum) {
          noteG.appendChild(svgEl('polygon', {
            points: `${nx + 3.8},${ny - 4} ${nx + 7.8},${ny} ${nx + 3.8},${ny + 4} ${nx - 0.2},${ny}`,
            class: 'chant-note-head'
          }));
        } else {
          noteG.appendChild(svgEl('rect', {
            x: nx, y: ny - 3.5, width: 7.6, height: 7, rx: 0.9,
            class: 'chant-note-head'
          }));
          if (n.virga) {
            noteG.appendChild(svgEl('line', { x1: nx + 7, y1: ny, x2: nx + 7, y2: ny + 14, stroke: 'currentColor', 'stroke-width': 1.3 }));
          }
        }
        if (n.episema) {
          noteG.appendChild(svgEl('line', { x1: nx - 0.5, y1: ny - 6.5, x2: nx + 8, y2: ny - 6.5, stroke: 'currentColor', 'stroke-width': 1.5 }));
        }
        if (n.dot) {
          noteG.appendChild(svgEl('circle', { cx: nx + 10.6, cy: ny, r: 1.8, class: 'chant-note-head' }));
          nx += 3;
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

        prevNote = n;
        nx += 9.2;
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

function spellMidiForKey(midi, clef, keySig) {
  const oct = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  const useFlat = (Number(keySig) || 0) < 0;
  const diaIdx = useFlat ? FLAT_DIATONIC_IDX[pc] : SHARP_DIATONIC_IDX[pc];
  const alter = useFlat ? FLAT_ALTER[pc] : SHARP_ALTER[pc];
  const diaAbs = oct * 7 + diaIdx;
  const bottomDia = clef === 'F' ? 18 : (clef === 'G8' ? 23 : 30);
  return { step: diaAbs - bottomDia, diaIdx, alter };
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
function drawAccidentalGlyph(parent, x, y, kind) {
  const g = svgEl('g', { stroke: 'currentColor', fill: 'none', 'stroke-linecap': 'round' });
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

  // Compute true musical end across all voices so no trailing notes are ever clipped
  let maxNoteEnd = Number(work.totalBeats) || 16;
  for (const v of voices) {
    for (const n of v.notes || []) {
      const end = (Number(n[0]) || 0) + (Number(n[1]) || 0);
      if (end > maxNoteEnd) maxNoteEnd = end;
    }
  }
  const totalMeasures = Math.max(1, Math.ceil(maxNoteEnd / beatsPerMeasure));

  // Responsive system density: 2 measures on compact mobile (legible lyrics!), 3 on mid, 4 on desktop
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const measuresPerSystem = options.measuresPerSystem || (vw < 480 ? 2 : (vw < 720 ? 3 : 4));

  const width = vw < 480 ? 520 : 660;
  const keySigW = Math.abs(keySig) * 7.2 + (keySig !== 0 ? 6 : 0);
  const baseLeftMargin = 54 + keySigW;
  const rightMargin = 14;
  const staffGap = 6.6;
  const voicePitchSpacing = 74; // Generous vertical clearance: 0 stem/ledger/lyric collisions
  const topPad = 20;
  const sysH = topPad + voices.length * voicePitchSpacing + 18;

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow';

  const systemMeta = [];
  let currentFocusVoiceId = '';
  let renderedCount = 0;

  // Build lightweight system metadata & placeholder DOM first; hydrate visible systems lazily (zero main-thread freeze!)
  let sIdx = 0;
  for (let fromM = 1; fromM <= totalMeasures; fromM += measuresPerSystem) {
    const toM = Math.min(totalMeasures, fromM + measuresPerSystem - 1);
    const mCount = toM - fromM + 1;
    const fromBeat = (fromM - 1) * beatsPerMeasure;
    const toBeat = toM * beatsPerMeasure;
    const isFirstSys = sIdx === 0;
    const timeSigW = isFirstSys ? 18 : 0;
    const contentStartX = baseLeftMargin + timeSigW;
    const usableW = Math.max(180, width - contentStartX - rightMargin);
    // Keep last system proportional instead of stretching 1 measure across the entire width
    const effectiveMeasureSlots = (mCount < measuresPerSystem && totalMeasures > measuresPerSystem)
      ? Math.max(mCount, Math.min(measuresPerSystem, mCount + 0.6))
      : mCount;
    const measW = usableW / effectiveMeasureSlots;
    const measPadL = 11;
    const measPadR = 8;
    const sysEndX = contentStartX + mCount * measW;

    // Single exact piecewise coordinate mapper for barlines, notes, playhead & click-to-seek!
    const beatToX = (beatVal) => {
      const clampedRel = Math.max(0, Math.min(mCount * beatsPerMeasure, beatVal - fromBeat));
      const mIdx = Math.min(mCount - 1, Math.floor(clampedRel / beatsPerMeasure));
      const beatInM = clampedRel - mIdx * beatsPerMeasure;
      const frac = Math.max(0, Math.min(1, beatInM / beatsPerMeasure));
      return contentStartX + mIdx * measW + measPadL + frac * Math.max(12, measW - measPadL - measPadR);
    };

    const xToBeat = (relX) => {
      const xIn = Math.max(0, Math.min(mCount * measW - 0.01, relX - contentStartX));
      const mIdx = Math.min(mCount - 1, Math.floor(xIn / measW));
      const xInM = xIn - mIdx * measW;
      const frac = Math.max(0, Math.min(1, (xInM - measPadL) / Math.max(12, measW - measPadL - measPadR)));
      return fromBeat + (mIdx + frac) * beatsPerMeasure;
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

    svg.appendChild(svgEl('text', {
      x: sm.contentStartX, y: 13, 'font-size': 10.5, 'font-family': 'system-ui, sans-serif',
      fill: 'currentColor', opacity: '0.62'
    }, L(`Mes. ${sm.fromM}–${sm.toM}`, `m. ${sm.fromM}–${sm.toM}`, `c. ${sm.fromM}–${sm.toM}`)));

    const topStaffTop = topPad + 8;
    const lastStaffBottom = topPad + (voices.length - 1) * voicePitchSpacing + 8 + 4 * staffGap;

    // System left brace line
    svg.appendChild(svgEl('line', {
      x1: 28, y1: topStaffTop, x2: 28, y2: lastStaffBottom,
      stroke: 'currentColor', 'stroke-width': 1.8
    }));

    // Measure barlines aligned strictly to contentStartX + mi * measW
    for (let mi = 1; mi <= sm.mCount; mi++) {
      const bx = sm.contentStartX + mi * sm.measW;
      const isFinalBar = mi === sm.mCount && sm.toM === totalMeasures;
      if (isFinalBar) {
        svg.appendChild(svgEl('line', {
          x1: bx - 3.5, y1: topStaffTop, x2: bx - 3.5, y2: lastStaffBottom,
          stroke: 'currentColor', 'stroke-opacity': '0.7', 'stroke-width': 1.1
        }));
      }
      svg.appendChild(svgEl('line', {
        x1: bx, y1: topStaffTop, x2: bx, y2: lastStaffBottom,
        stroke: 'currentColor',
        'stroke-opacity': isFinalBar ? '0.9' : '0.32',
        'stroke-width': isFinalBar ? 2.4 : 1
      }));
    }

    const playhead = svgEl('line', {
      x1: sm.contentStartX + 11, y1: topStaffTop - 5, x2: sm.contentStartX + 11, y2: lastStaffBottom + 6,
      class: 'poly-playhead'
    });
    sm.playhead = playhead;

    const sysNotes = [];
    const sysVoiceGroups = [];

    voices.forEach((v, vIdx) => {
      const stTop = topPad + vIdx * voicePitchSpacing + 8;
      const stBottom = stTop + 4 * staffGap;
      const vg = svgEl('g', { class: 'poly-voice-group', 'data-voice-id': v.id });
      if (currentFocusVoiceId) {
        vg.classList.toggle('is-voice-focus', v.id === currentFocusVoiceId);
        vg.classList.toggle('is-voice-dim', v.id !== currentFocusVoiceId);
      }
      sysVoiceGroups.push({ voiceId: v.id, el: vg });

      // Compact voice label left of brace (fits S1, V10 cleanly with zero clef collision)
      vg.appendChild(svgEl('text', {
        x: 24, y: stTop + 17, 'text-anchor': 'end',
        'font-size': v.id.length > 2 ? 9.2 : 10.8, 'font-weight': '700',
        'font-family': 'system-ui, sans-serif', fill: 'currentColor'
      }, v.id));

      // 5 staff lines
      for (let l = 0; l < 5; l++) {
        const y = stTop + l * staffGap;
        vg.appendChild(svgEl('line', {
          x1: 28, y1: y, x2: sm.sysEndX, y2: y,
          stroke: 'currentColor', 'stroke-opacity': '0.33', 'stroke-width': 0.9
        }));
      }

      // Vector clef (pure SVG paths)
      drawVectorClef(vg, 31, stTop, staffGap, v.clef);

      // Key signature accidentals at canonical staff positions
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

      // Time signature on first system
      if (sm.isFirstSys) {
        const tx = baseLeftMargin + 8;
        vg.appendChild(svgEl('text', {
          class: 'chant-timesig-el',
          x: tx, y: stTop + staffGap * 1.85, 'text-anchor': 'middle',
          'font-size': 12.5, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
        }, String(timeSigNum)));
        vg.appendChild(svgEl('text', {
          class: 'chant-timesig-el',
          x: tx, y: stTop + staffGap * 3.85, 'text-anchor': 'middle',
          'font-size': 12.5, 'font-weight': '700', 'font-family': 'Georgia, serif', fill: 'currentColor'
        }, String(timeSigDen)));
      }

      // Per-measure accidental tracker (reset at each barline to keyAlterMap)
      let activeMeasureIdx = -1;
      let measAlter = keyAlterMap.slice();
      let lastSylRightX = -999;
      let lastSylRow2RightX = -999;

      // Include notes starting in this system OR tied across from the previous system
      const allVNotes = v.notes || [];
      for (const n of allVNotes) {
        const stBeat = Number(n[0]);
        const dur = Number(n[1]);
        const midi = Number(n[2]);
        const syl = n[3] || '';
        if (!Number.isFinite(stBeat) || !Number.isFinite(dur) || !Number.isFinite(midi) || midi <= 0) continue;
        const endBeat = stBeat + dur;
        if (endBeat <= sm.fromBeat + 0.01) continue;
        if (stBeat >= sm.toBeat - 0.01) break;

        const isCarryOver = stBeat < sm.fromBeat - 0.01;
        const drawBeat = isCarryOver ? sm.fromBeat : stBeat;
        const drawDur = isCarryOver ? Math.min(endBeat - sm.fromBeat, sm.toBeat - sm.fromBeat) : dur;
        const mIdx = Math.min(sm.mCount - 1, Math.floor((drawBeat - sm.fromBeat + 0.001) / beatsPerMeasure));
        if (mIdx !== activeMeasureIdx) {
          activeMeasureIdx = mIdx;
          measAlter = keyAlterMap.slice();
        }

        const nx = sm.beatToX(drawBeat);
        const { step, diaIdx, alter } = spellMidiForKey(midi, v.clef, keySig);
        const clampedStep = Math.max(-6, Math.min(14, step));
        const ny = stBottom - clampedStep * (staffGap / 2);

        // Ledger lines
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

        // Draw accidental whenever pitch alteration differs from active key/measure state
        if (!isCarryOver && alter !== measAlter[diaIdx]) {
          drawAccidentalGlyph(vg, nx - 8.5, ny, alter);
          measAlter[diaIdx] = alter;
        }

        const noteG = svgEl('g', { class: 'chant-note-el poly-note-el' });
        noteG.appendChild(svgEl('circle', { cx: nx, cy: ny, r: 8, class: 'chant-note-halo' }));

        const isHollow = drawDur >= 1.9;
        noteG.appendChild(svgEl('ellipse', {
          cx: nx, cy: ny, rx: 3.9, ry: 2.75,
          transform: `rotate(-18 ${nx} ${ny})`,
          class: isHollow ? 'chant-note-head-hollow' : 'chant-note-head'
        }));

        // Augmentation dot on dotted notes
        if (isDottedDuration(drawDur)) {
          const dotY = (clampedStep % 2 === 0) ? ny - 2.2 : ny;
          noteG.appendChild(svgEl('circle', { cx: nx + 6.4, cy: dotY, r: 1.45, class: 'chant-note-head' }));
        }

        // Stem + 8th / 16th flags
        if (drawDur < 3.8) {
          const stemDown = clampedStep >= 4;
          const sx = stemDown ? nx - 3.5 : nx + 3.5;
          const stemLen = 17.5;
          const sy2 = stemDown ? ny + stemLen : ny - stemLen;
          noteG.appendChild(svgEl('line', { x1: sx, y1: ny, x2: sx, y2: sy2, stroke: 'currentColor', 'stroke-width': 1.15 }));
          if (drawDur <= 0.62) {
            noteG.appendChild(svgEl('path', {
              d: stemDown ? `M ${sx} ${sy2} q 4.2 -3 5 -7.5` : `M ${sx} ${sy2} q 4.2 3 5 7.5`,
              fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25
            }));
            if (drawDur <= 0.32) {
              const sy3 = stemDown ? sy2 - 4.2 : sy2 + 4.2;
              noteG.appendChild(svgEl('path', {
                d: stemDown ? `M ${sx} ${sy3} q 4.2 -3 5 -7.5` : `M ${sx} ${sy3} q 4.2 3 5 7.5`,
                fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2
              }));
            }
          }
        }

        // Subtle curved tie indicator when a note sustains across a barline or carries over from previous system
        if (isCarryOver) {
          noteG.appendChild(svgEl('path', {
            d: `M ${nx - 10} ${ny + 3.5} Q ${nx - 5} ${ny + 7.5} ${nx - 1} ${ny + 3.5}`,
            fill: 'none', stroke: 'currentColor', 'stroke-width': 1.0, opacity: '0.75'
          }));
        } else {
          const nextBarBeat = sm.fromBeat + (mIdx + 1) * beatsPerMeasure;
          if (endBeat > nextBarBeat + 0.05) {
            const tieEndX = endBeat < sm.toBeat - 0.01
              ? Math.min(sm.sysEndX, sm.beatToX(Math.min(endBeat, nextBarBeat + 0.25)))
              : Math.min(sm.sysEndX, nx + 14);
            noteG.appendChild(svgEl('path', {
              d: `M ${nx + 3} ${ny + 3.5} Q ${(nx + tieEndX) / 2} ${ny + 8} ${tieEndX} ${ny + 3.5}`,
              fill: 'none', stroke: 'currentColor', 'stroke-width': 1.0, opacity: '0.75'
            }));
          }
        }

        // Lyrics with horizontal anti-collision clearance well below stems/ledgers
        if (syl && !isCarryOver) {
          const approxW = Math.max(12, syl.length * 5.6);
          const sylLeft = nx - approxW / 2;
          const sylY = stBottom + 26;
          if (sylLeft >= lastSylRightX + 2.5) {
            noteG.appendChild(svgEl('text', {
              x: nx, y: sylY, 'text-anchor': 'middle',
              'font-size': 10.2, 'font-family': 'Georgia, serif', fill: 'currentColor', class: 'chant-syl-text'
            }, syl));
            lastSylRightX = nx + approxW / 2;
          } else {
            // Secondary subtle staggered row when rapid syllables collide horizontally (avec suivi anti-collision propre)
            const shiftedX = Math.max(nx, lastSylRow2RightX + approxW / 2 + 2.5);
            if (shiftedX + approxW / 2 <= sm.sysEndX + 2) {
              noteG.appendChild(svgEl('text', {
                x: shiftedX, y: sylY + 10.5, 'text-anchor': 'middle',
                'font-size': 9.2, 'font-family': 'Georgia, serif', fill: 'currentColor', opacity: '0.88', class: 'chant-syl-text'
              }, syl));
              lastSylRow2RightX = shiftedX + approxW / 2;
            }
          }
        }

        vg.appendChild(noteG);
        sysNotes.push({ start: stBeat, end: endBeat, el: noteG, voiceId: v.id });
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

  return {
    element: wrapper,
    totalMeasures,
    effectiveTotalBeats: maxNoteEnd,
    setFocusVoice,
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
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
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
  if (p <= 0) return 'Muet';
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

function scheduleSacredNote(ctx, graph, destNode, { midi, startTime, durSec, amp, timbre = 'organ', activeList = null }) {
  if (!midi || midi < 24 || midi > 108 || durSec <= 0.015) return;
  const freq = midiToFreq(midi);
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

    this.schedulerTimer = null;
    this.rafId = null;

    this.mediaInfo = { title: L('Chant sacré', 'Sacred Chant', 'Canto sagrado'), artist: t('app.title') };
    this.onProgress = null;
    this.onVisualFrame = null;
    this.onStateChange = null;
    this._boundVisibility = () => {
      if (!document.hidden && this.isPlaying) {
        if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
          this.ctx.resume().then(() => {
            if (!this.isPlaying || !this.ctx) return;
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
      if (!AudioCtx) throw new Error('Web Audio API indisponible sur ce navigateur.');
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
        h.cleanupTimer = setTimeout(() => {
          h.cleanupTimer = null;
          for (const osc of h.oscs || []) {
            try { osc.disconnect(); } catch {}
          }
          for (const nd of h.nodesToDisconnect || []) {
            try { nd.disconnect(); } catch {}
          }
        }, msDisconnect);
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
      this.resetCursorsForBeat(liveBeat);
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
          midi,
          startTime: now + 0.015,
          durSec: Math.max(0.06, Math.min(8.0, remBeats * secPerBeat)),
          amp: perNoteAmp,
          timbre: this.timbre,
          activeList: this.activeNotes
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
            midi,
            startTime: actualStart,
            durSec: clampedDur,
            amp: perNoteAmp,
            timbre: this.timbre,
            activeList: this.activeNotes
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
      const fire = () => {
        if (!this.ctx || !this.graph) return;
        const now = this.ctx.currentTime;
        scheduleSacredNote(this.ctx, this.graph, this.graph.voiceMixBus, {
          midi,
          startTime: now + 0.012,
          durSec: 1.25,
          amp: 0.34,
          timbre: this.timbre,
          activeList: this.activeNotes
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
      // Initiate resume() synchronously inside user gesture (critical for iOS Safari unlock!)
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
