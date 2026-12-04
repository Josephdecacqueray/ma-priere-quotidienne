/* =========================================================
   MOTEUR VECTORIEL SVG & AUDIO LITURGIQUE (v12)
   - Parseur GABC + Rendu SVG neumes carrés (4 lignes Solesmes)
   - Lecteur mélodique grégorien Web Audio (timbre doux vocal/orgue)
   - Rendu SVG partitions polyphoniques multi-portées (SATB / SSATB)
   - Mixeur de répétition SATB temps réel (Tutti, Solo, Ma voix en avant,
     sliders par pupitre, tempo, boucle, diapason, prêt pour stems MP3 R2)
   - 100 % DOM / SVG pur (zéro innerHTML, zéro CDN, 100 % hors ligne)
   ========================================================= */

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
   1. PARSEUR GABC -> TOKENS (POUR SVG & AUDIO GRÉGORIEN)
   ========================================================= */
// Hauteur diatonique GABC : 'a' = 0 (sous 1re ligne) .. 'm' = 12 (au-dessus 4e ligne)
// Lignes de la portée : b=1 (ligne 1), d=3 (ligne 2), f=5 (ligne 3), h=7 (ligne 4), j=9 (ligne 5 / espace haut)
// En réalité en GABC standard :
//   a = espace sous ligne 1 (step 0)
//   b = ligne 1 (step 1) -- wait: standard Gregorio GABC:
//   a = sous ligne 1 (ledger below), b = espace sous ligne 1, c = ligne 1, d = espace 1-2,
//   e = ligne 2, f = espace 2-3, g = ligne 3, h = espace 3-4, i = ligne 4, j = espace au-dessus ligne 4,
//   k = ligne sup 1, l = au-dessus, m = ligne sup 2!
// Vérification : c4 => Do sur ligne 4 ('i'), c3 => Do sur ligne 3 ('g'), c2 => Do sur ligne 2 ('e'), f3 => Fa sur ligne 3 ('g'), f4 => Fa sur ligne 4 ('i')!
const GABC_STEP = {
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7, i: 8, j: 9, k: 10, l: 11, m: 12
};
// Diatonic scale intervals from C (C, D, E, F, G, A, B)
const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

function diatonicStepToMidi(step, clefType, clefLine, bFlatActive) {
  // clefLine 1..4 corresponds to GABC step: 1->2('c'), 2->4('e'), 3->6('g'), 4->8('i')
  const clefStep = clefLine * 2;
  // Base diatonic degree relative to C4 (MIDI 60):
  // c clef = C4 (degree 0), f clef = F3 (degree -4)
  const clefDegree = clefType === 'f' ? -4 : 0;
  const degFromC4 = clefDegree + (step - clefStep);
  const octShift = Math.floor(degFromC4 / 7);
  const scaleIdx = ((degFromC4 % 7) + 7) % 7; // 0=C, 1=D, 2=E, 3=F, 4=G, 5=A, 6=B
  let midi = 60 + octShift * 12 + MAJOR_SEMITONES[scaleIdx];
  if (scaleIdx === 6 && bFlatActive) midi -= 1; // Si bémol
  // Keep Gregorian voice in comfortable liturgical baritone/mezzo range (D3..G4, ~50..67)
  if (clefType === 'c' && midi > 69) midi -= 12;
  return midi;
}

function cleanSyllableText(raw) {
  return String(raw || '')
    .replace(/<sp>V\/<\/sp>/gi, '℣.')
    .replace(/<sp>R\/<\/sp>/gi, '℟.')
    .replace(/<sp>A\/<\/sp>/gi, 'Ant.')
    .replace(/<sp>ae<\/sp>/gi, 'æ')
    .replace(/<sp>oe<\/sp>/gi, 'œ')
    .replace(/<sp>'ae<\/sp>/gi, 'ǽ')
    .replace(/<[^>]+>/g, '')
    .replace(/\{|\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseGabc(gabcBody) {
  const body = String(gabcBody || '').includes('%%')
    ? String(gabcBody).split('%%')[1]
    : String(gabcBody || '');

  const tokens = [];
  let clefType = 'c';
  let clefLine = 4;
  let globalBFlat = false;
  let localBFlat = false;

  // Match syllable_text(neume_code) pairs
  const re = /([^(]*)\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const rawText = m[1] || '';
    const code = (m[2] || '').trim();
    const hadWordBreak = /^\s/.test(rawText) || /\s$/.test(rawText);
    const syl = cleanSyllableText(rawText);

    if (!code) {
      if (syl) tokens.push({ type: 'text', syl, notes: [] });
      continue;
    }

    // Check clef change (e.g. c4, c3, cb3, f4, c2)
    const clefMatch = code.match(/^([cf])(b)?([1-4])$/);
    if (clefMatch) {
      clefType = clefMatch[1];
      globalBFlat = Boolean(clefMatch[2]);
      localBFlat = globalBFlat;
      clefLine = Number(clefMatch[3]);
      tokens.push({ type: 'clef', clefType, clefLine, bFlat: globalBFlat, syl });
      continue;
    }

    // Line break markers
    if (/^[zZ][+-]?$/.test(code)) {
      if (syl) tokens.push({ type: 'syllable', syl, notes: [], wordStart: hadWordBreak });
      continue;
    }

    // Pure barlines (`,`, `;`, `:`, `::`)
    if (/^[,;:]+$/.test(code)) {
      localBFlat = globalBFlat;
      tokens.push({ type: 'bar', bar: code, syl });
      continue;
    }

    // Parse notes inside neume code
    const notes = [];
    let barAfter = '';
    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      if (ch === ',' || ch === ';' || ch === ':') {
        barAfter += ch;
        localBFlat = globalBFlat;
        continue;
      }
      if (ch === 'z' || ch === 'Z') {
        if (i + 1 < code.length && (code[i + 1] === '+' || code[i + 1] === '-')) i += 1;
        continue;
      }
      const lower = ch.toLowerCase();
      if (lower >= 'a' && lower <= 'm') {
        const step = GABC_STEP[lower];
        const isInclinatum = ch >= 'A' && ch <= 'M';
        let flat = false;
        let nat = false;
        let dot = false;
        let episema = false;
        let quilisma = false;
        let virga = false;

        // Inspect modifiers following this pitch letter
        while (i + 1 < code.length) {
          const nxt = code[i + 1];
          if (nxt === 'x') { flat = true; localBFlat = true; i += 1; }
          else if (nxt === 'y') { nat = true; localBFlat = false; i += 1; }
          else if (nxt === '#') { i += 1; }
          else if (nxt === '.') { dot = true; i += 1; }
          else if (nxt === '_') { episema = true; i += 1; }
          else if (nxt === 'w') { quilisma = true; i += 1; }
          else if (nxt === 'v' || nxt === 'V') { virga = true; i += 1; }
          else if (nxt === '\'' || nxt === '~' || nxt === '<' || nxt === '>' || nxt === 'o' || nxt === 'O' || nxt === 's' || nxt === 'r' || nxt === 'R' || (nxt >= '0' && nxt <= '9')) {
            i += 1;
          } else {
            break;
          }
        }
        // Standalone flat marker before note (e.g. ix) doesn't produce an audible pitch if followed immediately by same step, still record accidental
        if (flat || nat) {
          notes.push({ kind: flat ? 'flat' : 'nat', step });
          continue;
        }
        const midi = diatonicStepToMidi(step, clefType, clefLine, localBFlat);
        notes.push({
          kind: 'note',
          step,
          midi,
          inclinatum: isInclinatum,
          dot,
          episema,
          quilisma,
          virga
        });
      }
    }

    if (notes.length > 0 || syl) {
      tokens.push({
        type: 'syllable',
        syl,
        notes,
        clefType,
        clefLine,
        bFlat: globalBFlat,
        wordStart: hadWordBreak
      });
    }
    if (barAfter) {
      tokens.push({ type: 'bar', bar: barAfter, syl: '' });
    }
  }

  return { tokens, initialClef: { clefType, clefLine, bFlat: globalBFlat } };
}

export function gabcToAudioSequence(gabcBody) {
  const { tokens } = parseGabc(gabcBody);
  const seq = [];
  let beat = 0;
  for (const tk of tokens) {
    if (tk.type === 'syllable') {
      for (const n of tk.notes || []) {
        if (n.kind !== 'note') continue;
        const dur = n.dot ? 1.75 : (n.episema ? 1.25 : 0.85);
        seq.push([beat, dur, n.midi]);
        beat += dur;
      }
    } else if (tk.type === 'bar') {
      const pause = tk.bar === '::' ? 1.4 : tk.bar === ':' ? 0.95 : tk.bar === ';' ? 0.65 : 0.35;
      beat += pause;
    }
  }
  return { notes: seq, totalBeats: beat };
}

/* =========================================================
   2. RENDU SVG NEUMES CARRÉS (GRÉGORIEN SOLESMES)
   ========================================================= */
export function renderGabcScoreSvg(gabcBody, options = {}) {
  const { tokens } = parseGabc(gabcBody);
  const maxWidth = options.width || 680;
  const lineGap = 9; // pixels between the 4 staff lines
  const stepPx = lineGap / 2; // 4.5 px per diatonic step
  const systemHeight = 82;
  const leftPad = 14;
  const rightPad = 16;
  const clefAreaW = 40;

  // Estimate width of each token
  const measured = tokens.map((tk) => {
    if (tk.type === 'clef') return { tk, w: 28 };
    if (tk.type === 'bar') return { tk, w: tk.bar === '::' ? 18 : 14 };
    const noteCount = (tk.notes || []).length;
    const notesW = Math.max(14, noteCount * 10 + 6);
    const textW = Math.max(12, (tk.syl || '').length * 7.2 + 8);
    return { tk, w: Math.max(notesW, textW) + (tk.wordStart ? 6 : 2) };
  });

  // Break into systems
  const systems = [];
  let curSys = [];
  let curX = leftPad + clefAreaW;
  let curClef = { clefType: 'c', clefLine: 4, bFlat: false };

  for (const item of measured) {
    if (item.tk.type === 'clef') {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
      if (curSys.length === 0) continue; // already drawn at start of system
    }
    if (curX + item.w > maxWidth - rightPad && curSys.length > 0) {
      systems.push({ clef: { ...curClef }, items: curSys });
      curSys = [];
      curX = leftPad + clefAreaW;
    }
    if (curSys.length === 0 && item.tk.clefType) {
      curClef = { clefType: item.tk.clefType, clefLine: item.tk.clefLine, bFlat: item.tk.bFlat };
    }
    curSys.push({ ...item, x: curX });
    curX += item.w;
  }
  if (curSys.length > 0) {
    systems.push({ clef: { ...curClef }, items: curSys });
  }
  if (systems.length === 0) {
    systems.push({ clef: curClef, items: [] });
  }

  const totalH = Math.max(96, systems.length * systemHeight + 18);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${maxWidth} ${totalH}`,
    role: 'img',
    'aria-label': options.ariaLabel || 'Partition grégorienne en neumes carrés'
  });

  // Helper: map GABC step (2=line1, 4=line2, 6=line3, 8=line4) to Y
  const stepToY = (staffBottomY, step) => staffBottomY - (step - 2) * stepPx;

  function drawClef(group, x, staffBottomY, clef) {
    const cy = stepToY(staffBottomY, clef.clefLine * 2);
    if (clef.clefType === 'c') {
      // Traditional square C-clef
      group.appendChild(svgEl('rect', { x: x, y: cy - 7, width: 3.5, height: 14, fill: 'currentColor' }));
      group.appendChild(svgEl('rect', { x: x + 3, y: cy - 7, width: 7, height: 4, fill: 'currentColor' }));
      group.appendChild(svgEl('rect', { x: x + 3, y: cy + 3, width: 7, height: 4, fill: 'currentColor' }));
    } else {
      // Traditional square F-clef
      group.appendChild(svgEl('rect', { x: x, y: cy - 3, width: 5.5, height: 6, fill: 'currentColor' }));
      group.appendChild(svgEl('rect', { x: x + 7.5, y: cy - 7, width: 4.5, height: 4.5, fill: 'currentColor' }));
      group.appendChild(svgEl('rect', { x: x + 7.5, y: cy + 2.5, width: 4.5, height: 4.5, fill: 'currentColor' }));
      group.appendChild(svgEl('line', { x1: x + 6.5, y1: cy - 6, x2: x + 6.5, y2: cy + 12, stroke: 'currentColor', 'stroke-width': 1.4 }));
    }
    if (clef.bFlat) {
      const bStep = clef.clefLine * 2 - 1;
      const by = stepToY(staffBottomY, bStep);
      group.appendChild(svgEl('text', { x: x + 15, y: by + 4, 'font-size': 13, 'font-family': 'Georgia, serif', fill: 'currentColor' }, '♭'));
    }
  }

  systems.forEach((sys, sIdx) => {
    const g = svgEl('g', { transform: `translate(0, ${sIdx * systemHeight + 12})` });
    const staffTopY = 14;
    const staffBottomY = staffTopY + 3 * lineGap; // 4 lines: 0, 1, 2, 3

    // 4-line staff
    for (let ln = 0; ln < 4; ln++) {
      const y = staffTopY + ln * lineGap;
      g.appendChild(svgEl('line', {
        x1: leftPad,
        y1: y,
        x2: maxWidth - rightPad,
        y2: y,
        stroke: 'currentColor',
        'stroke-opacity': '0.38',
        'stroke-width': '1'
      }));
    }

    drawClef(g, leftPad + 4, staffBottomY, sys.clef);

    for (const item of sys.items) {
      const tk = item.tk;
      const x0 = item.x;

      if (tk.type === 'clef') {
        drawClef(g, x0 + 4, staffBottomY, tk);
        continue;
      }

      if (tk.type === 'bar') {
        const bx = x0 + 6;
        if (tk.bar === ',') {
          // Divisio minima (top line)
          g.appendChild(svgEl('line', { x1: bx, y1: staffTopY - 3, x2: bx, y2: staffTopY + 5, stroke: 'currentColor', 'stroke-width': 1.3 }));
        } else if (tk.bar === ';') {
          // Divisio minor (middle 2 lines)
          g.appendChild(svgEl('line', { x1: bx, y1: staffTopY + lineGap - 1, x2: bx, y2: staffTopY + 2 * lineGap + 1, stroke: 'currentColor', 'stroke-width': 1.4 }));
        } else if (tk.bar === ':') {
          // Divisio major (full 4 lines)
          g.appendChild(svgEl('line', { x1: bx, y1: staffTopY, x2: bx, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.5 }));
        } else {
          // Divisio finalis (double bar)
          g.appendChild(svgEl('line', { x1: bx - 2, y1: staffTopY, x2: bx - 2, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 1.5 }));
          g.appendChild(svgEl('line', { x1: bx + 2.5, y1: staffTopY, x2: bx + 2.5, y2: staffBottomY, stroke: 'currentColor', 'stroke-width': 2.2 }));
        }
        continue;
      }

      // Draw neume notes
      const notes = tk.notes || [];
      let nx = x0 + 4;
      let prevNote = null;
      for (const n of notes) {
        const ny = stepToY(staffBottomY, n.step);
        if (n.kind === 'flat' || n.kind === 'nat') {
          g.appendChild(svgEl('text', {
            x: nx - 1,
            y: ny + 4,
            'font-size': 12,
            'font-family': 'Georgia, serif',
            fill: 'currentColor'
          }, n.kind === 'flat' ? '♭' : '♮'));
          nx += 9;
          continue;
        }

        // Ledger line if above line 4 (step >= 10) or below line 1 (step <= 0)
        if (n.step <= 0 || n.step >= 10) {
          const ly = stepToY(staffBottomY, n.step <= 0 ? 0 : 10);
          g.appendChild(svgEl('line', { x1: nx - 2, y1: ly, x2: nx + 9, y2: ly, stroke: 'currentColor', 'stroke-opacity': '0.5', 'stroke-width': 1 }));
        }

        // Vertical connector between consecutive notes of same neume
        if (prevNote && Math.abs(prevNote.step - n.step) >= 1) {
          const py = stepToY(staffBottomY, prevNote.step);
          const connX = n.step > prevNote.step ? nx : nx + 0.6;
          g.appendChild(svgEl('line', {
            x1: connX,
            y1: Math.min(py, ny),
            x2: connX,
            y2: Math.max(py, ny),
            stroke: 'currentColor',
            'stroke-width': 1.2
          }));
        }

        if (n.inclinatum) {
          // Diamond punctum inclinatum
          g.appendChild(svgEl('polygon', {
            points: `${nx + 3.5},${ny - 3.6} ${nx + 7.2},${ny} ${nx + 3.5},${ny + 3.6} ${nx - 0.2},${ny}`,
            fill: 'currentColor'
          }));
        } else {
          // Square punctum
          g.appendChild(svgEl('rect', {
            x: nx,
            y: ny - 3.2,
            width: 7,
            height: 6.4,
            rx: 0.7,
            fill: 'currentColor'
          }));
          if (n.virga) {
            g.appendChild(svgEl('line', { x1: nx + 6.5, y1: ny, x2: nx + 6.5, y2: ny + 13, stroke: 'currentColor', 'stroke-width': 1.2 }));
          }
        }
        if (n.episema) {
          g.appendChild(svgEl('line', { x1: nx - 0.5, y1: ny - 6, x2: nx + 7.5, y2: ny - 6, stroke: 'currentColor', 'stroke-width': 1.4 }));
        }
        if (n.dot) {
          g.appendChild(svgEl('circle', { cx: nx + 10, cy: ny, r: 1.7, fill: 'currentColor' }));
          nx += 3;
        }
        prevNote = n;
        nx += 8.5;
      }

      // Draw Latin syllable text under staff
      if (tk.syl) {
        const textAnchorX = x0 + Math.max(4, Math.min(item.w - 4, (nx - x0) / 2));
        g.appendChild(svgEl('text', {
          x: textAnchorX,
          y: staffBottomY + 22,
          'text-anchor': 'middle',
          'font-family': 'Georgia, "Times New Roman", serif',
          'font-size': 12.5,
          fill: 'currentColor'
        }, tk.syl));
      }
    }
    svg.appendChild(g);
  });

  return svg;
}

/* =========================================================
   3. RENDU SVG PARTITION POLYPHONIQUE MULTI-PORTÉES (SATB)
   ========================================================= */
const MIDI_TO_DIATONIC_IDX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; // C,C#,D,D#,E,F,F#,G,G#,A,A#,B
const MIDI_IS_BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];

function midiToStaffStepsFromBottomLine(midi, clef) {
  // Diatonic index where C4 = 28 (4 * 7 + 0)
  const oct = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  const dia = oct * 7 + MIDI_TO_DIATONIC_IDX[pc];
  // Treble G clef: bottom line = E4 (dia 30)
  // Tenor G8 clef: bottom line = E3 (dia 23)
  // Bass F clef: bottom line = G2 (dia 18)
  const bottomDia = clef === 'F' ? 18 : (clef === 'G8' ? 23 : 30);
  return { step: dia - bottomDia, accidental: MIDI_IS_BLACK[pc] };
}

export function renderPolyphonyScoreSvg(work, options = {}) {
  const voices = work.voices || [];
  const startMeasure = Math.max(1, options.startMeasure || 1);
  const measuresPerPage = options.measuresPerPage || 8;
  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const totalMeasures = Math.max(1, Math.ceil((work.totalBeats || 16) / beatsPerMeasure));
  const endMeasure = Math.min(totalMeasures, startMeasure + measuresPerPage - 1);
  const focusVoiceId = options.focusVoiceId || '';

  const width = 700;
  const leftMargin = 54;
  const rightMargin = 16;
  const measuresPerSystem = 4;
  const staffGap = 6.5; // 5-line staff height = 26 px
  const voicePitchSpacing = 54; // vertical distance between voices
  const systemPadBottom = 26;
  const systemHeight = voices.length * voicePitchSpacing + systemPadBottom;

  const systems = [];
  for (let m = startMeasure; m <= endMeasure; m += measuresPerSystem) {
    systems.push({ fromM: m, toM: Math.min(endMeasure, m + measuresPerSystem - 1) });
  }

  const totalH = Math.max(140, systems.length * systemHeight + 24);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${totalH}`,
    role: 'img',
    'aria-label': `Partition polyphonique ${work.title} (mesures ${startMeasure} à ${endMeasure})`
  });

  systems.forEach((sys, sIdx) => {
    const sysG = svgEl('g', { transform: `translate(0, ${sIdx * systemHeight + 16})` });
    const mCount = sys.toM - sys.fromM + 1;
    const sysStartBeat = (sys.fromM - 1) * beatsPerMeasure;
    const sysEndBeat = sys.toM * beatsPerMeasure;
    const usableW = width - leftMargin - rightMargin;
    const measW = usableW / mCount;

    // Measure number above top staff
    sysG.appendChild(svgEl('text', {
      x: leftMargin,
      y: -4,
      'font-size': 10.5,
      'font-family': 'system-ui, sans-serif',
      fill: 'currentColor',
      opacity: '0.62'
    }, `Mes. ${sys.fromM}–${sys.toM}`));

    // Left system brace line connecting all voices
    const topStaffTop = 8;
    const lastStaffBottom = (voices.length - 1) * voicePitchSpacing + 8 + 4 * staffGap;
    sysG.appendChild(svgEl('line', {
      x1: leftMargin,
      y1: topStaffTop,
      x2: leftMargin,
      y2: lastStaffBottom,
      stroke: 'currentColor',
      'stroke-width': 2
    }));

    // Vertical barlines across all voices
    for (let mi = 1; mi <= mCount; mi++) {
      const bx = leftMargin + mi * measW;
      sysG.appendChild(svgEl('line', {
        x1: bx,
        y1: topStaffTop,
        x2: bx,
        y2: lastStaffBottom,
        stroke: 'currentColor',
        'stroke-opacity': mi === mCount && sys.toM === totalMeasures ? '0.85' : '0.32',
        'stroke-width': mi === mCount && sys.toM === totalMeasures ? 2.2 : 1
      }));
    }

    voices.forEach((v, vIdx) => {
      const isFocused = !focusVoiceId || focusVoiceId === v.id;
      const voiceColor = focusVoiceId && focusVoiceId === v.id ? '#9a7844' : 'currentColor';
      const voiceOpacity = isFocused ? '1' : '0.36';
      const stTop = vIdx * voicePitchSpacing + 8;
      const stBottom = stTop + 4 * staffGap;
      const vg = svgEl('g', { opacity: voiceOpacity, color: voiceColor });

      // Voice label (S, A, T, B)
      vg.appendChild(svgEl('text', {
        x: 6,
        y: stTop + 17,
        'font-size': 11.5,
        'font-weight': '700',
        'font-family': 'system-ui, sans-serif',
        fill: voiceColor
      }, v.id));

      // Clef hint glyph
      vg.appendChild(svgEl('text', {
        x: 28,
        y: stTop + (v.clef === 'F' ? 19 : 21),
        'font-size': v.clef === 'F' ? 18 : 22,
        'font-family': 'Georgia, serif',
        fill: voiceColor
      }, v.clef === 'F' ? '𝄢' : '𝄞'));
      if (v.clef === 'G8') {
        vg.appendChild(svgEl('text', { x: 35, y: stBottom + 7, 'font-size': 8.5, fill: voiceColor }, '8'));
      }

      // 5 staff lines
      for (let l = 0; l < 5; l++) {
        const y = stTop + l * staffGap;
        vg.appendChild(svgEl('line', {
          x1: leftMargin,
          y1: y,
          x2: width - rightMargin,
          y2: y,
          stroke: 'currentColor',
          'stroke-opacity': '0.32',
          'stroke-width': 0.9
        }));
      }

      // Notes falling inside this system's beat window
      const inRange = (v.notes || []).filter((n) => n[0] >= sysStartBeat - 0.01 && n[0] < sysEndBeat - 0.01);
      for (const n of inRange) {
        const [stBeat, dur, midi, syl] = n;
        const relBeat = stBeat - sysStartBeat;
        const nx = leftMargin + 10 + (relBeat / (mCount * beatsPerMeasure)) * (usableW - 18);
        const { step, accidental } = midiToStaffStepsFromBottomLine(midi, v.clef);
        const clampedStep = Math.max(-4, Math.min(12, step));
        const ny = stBottom - clampedStep * (staffGap / 2);

        // Ledger lines if below step 0 or above step 8
        if (clampedStep <= -2) {
          for (let ls = -2; ls >= clampedStep; ls -= 2) {
            const ly = stBottom - ls * (staffGap / 2);
            vg.appendChild(svgEl('line', { x1: nx - 5.5, y1: ly, x2: nx + 5.5, y2: ly, stroke: voiceColor, 'stroke-width': 0.9 }));
          }
        } else if (clampedStep >= 10) {
          for (let ls = 10; ls <= clampedStep; ls += 2) {
            const ly = stBottom - ls * (staffGap / 2);
            vg.appendChild(svgEl('line', { x1: nx - 5.5, y1: ly, x2: nx + 5.5, y2: ly, stroke: voiceColor, 'stroke-width': 0.9 }));
          }
        }

        // Accidental hint if outside C major (simple visual cue)
        if (accidental && work.keySig === 0) {
          vg.appendChild(svgEl('text', { x: nx - 10, y: ny + 3, 'font-size': 9.5, fill: voiceColor }, '♯'));
        }

        const isHollow = dur >= 1.9;
        vg.appendChild(svgEl('ellipse', {
          cx: nx,
          cy: ny,
          rx: 3.6,
          ry: 2.6,
          transform: `rotate(-18 ${nx} ${ny})`,
          fill: isHollow ? 'none' : voiceColor,
          stroke: voiceColor,
          'stroke-width': isHollow ? 1.4 : 0.6
        }));

        // Stem (omit on whole notes >= 3.8 beats)
        if (dur < 3.8) {
          const stemDown = clampedStep >= 4;
          const sx = stemDown ? nx - 3.3 : nx + 3.3;
          const sy2 = stemDown ? ny + 18 : ny - 18;
          vg.appendChild(svgEl('line', { x1: sx, y1: ny, x2: sx, y2: sy2, stroke: voiceColor, 'stroke-width': 1.1 }));
          if (dur <= 0.6) {
            // Eighth-note flag
            vg.appendChild(svgEl('path', {
              d: stemDown ? `M ${sx} ${sy2} q 4 -3 5 -8` : `M ${sx} ${sy2} q 4 3 5 8`,
              fill: 'none',
              stroke: voiceColor,
              'stroke-width': 1.2
            }));
          }
        }

        // Syllable lyric beneath staff
        if (syl) {
          vg.appendChild(svgEl('text', {
            x: nx,
            y: stBottom + 14,
            'text-anchor': 'middle',
            'font-size': 9.5,
            'font-family': 'Georgia, serif',
            fill: voiceColor
          }, syl));
        }
      }

      sysG.appendChild(vg);
    });

    svg.appendChild(sysG);
  });

  return { svg, totalMeasures, startMeasure, endMeasure };
}

/* =========================================================
   4. LECTEUR WEB AUDIO LITURGIQUE & MIXEUR SATB TEMPS RÉEL
   ========================================================= */
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChantAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.voiceGains = new Map(); // voiceId -> GainNode
    this.voiceVolumes = new Map(); // voiceId -> 0..1
    this.isPlaying = false;
    this.timerId = null;
    this.rafId = null;
    this.tracks = []; // [{ id, notes: [[startBeat, dur, midi], ...] }]
    this.totalBeats = 0;
    this.baseTempo = 84;
    this.tempoMultiplier = 1.0;
    this.currentBeat = 0;
    this.loopEnabled = false;
    this.loopStartBeat = 0;
    this.loopEndBeat = 0;
    this.nextNoteIndex = [];
    this.lastTickTime = 0;
    this.onProgress = null;
    this.onStateChange = null;
    this.activeOscs = new Set();
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Audio Web indisponible sur ce navigateur.');
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.55;
      // Warm gentle lowpass for liturgical pipe-organ / vocal choir tone
      this.warmFilter = this.ctx.createBiquadFilter();
      this.warmFilter.type = 'lowpass';
      this.warmFilter.frequency.value = 1650;
      this.warmFilter.Q.value = 0.7;
      this.masterGain.connect(this.warmFilter);
      this.warmFilter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  load(tracks, totalBeats, baseTempo = 84) {
    this.stop();
    this.tracks = (tracks || []).map((t) => ({
      id: t.id,
      notes: (t.notes || []).slice().sort((a, b) => a[0] - b[0])
    }));
    this.totalBeats = Math.max(1, Number(totalBeats) || 1);
    this.baseTempo = Math.max(40, Math.min(160, Number(baseTempo) || 84));
    this.currentBeat = 0;
    this.loopStartBeat = 0;
    this.loopEndBeat = this.totalBeats;
    this.voiceVolumes.clear();
    for (const t of this.tracks) {
      this.voiceVolumes.set(t.id, 1.0);
    }
  }

  getVoiceGainNode(voiceId) {
    const ctx = this.ensureContext();
    if (!this.voiceGains.has(voiceId)) {
      const g = ctx.createGain();
      g.gain.value = this.voiceVolumes.get(voiceId) ?? 1.0;
      g.connect(this.masterGain);
      this.voiceGains.set(voiceId, g);
    }
    return this.voiceGains.get(voiceId);
  }

  setVoiceVolume(voiceId, vol) {
    const v = Math.max(0, Math.min(1, Number(vol)));
    this.voiceVolumes.set(voiceId, v);
    const node = this.voiceGains.get(voiceId);
    if (node && this.ctx) {
      node.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
    }
  }

  setAllVolumes(mapObj) {
    for (const [id, val] of Object.entries(mapObj)) {
      this.setVoiceVolume(id, val);
    }
  }

  setTempoMultiplier(mult) {
    this.tempoMultiplier = Math.max(0.55, Math.min(1.35, Number(mult) || 1.0));
  }

  setLoop(enabled, startBeat = 0, endBeat = null) {
    this.loopEnabled = Boolean(enabled);
    this.loopStartBeat = Math.max(0, Number(startBeat) || 0);
    this.loopEndBeat = endBeat && endBeat > this.loopStartBeat ? Math.min(this.totalBeats, endBeat) : this.totalBeats;
  }

  playPitchReference(midi, voiceId) {
    try {
      const ctx = this.ensureContext();
      const now = ctx.currentTime;
      this.scheduleNote(voiceId || this.tracks[0]?.id || 'V', midi, now + 0.02, 1.4, 0.35);
    } catch {
      // Ignoré
    }
  }

  scheduleNote(voiceId, midi, startTime, durationSec, amp = 0.22) {
    const ctx = this.ensureContext();
    const dest = this.getVoiceGainNode(voiceId);
    const freq = midiToFreq(midi);
    const dur = Math.max(0.08, Math.min(8.0, durationSec));

    // Blended warm organ/choir voice: fundamental triangle + soft 2nd harmonic sine
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const env = ctx.createGain();
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    const voiceScale = amp / Math.sqrt(Math.max(1, this.tracks.length));
    const attack = Math.min(0.045, dur * 0.25);
    const release = Math.min(0.11, dur * 0.35);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(voiceScale, startTime + attack);
    env.gain.setValueAtTime(voiceScale * 0.88, Math.max(startTime + attack, startTime + dur - release));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + 0.04);

    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    env.connect(dest);

    this.activeOscs.add(osc1);
    this.activeOscs.add(osc2);
    osc1.onended = () => {
      this.activeOscs.delete(osc1);
      this.activeOscs.delete(osc2);
      try { osc1.disconnect(); osc2.disconnect(); g2.disconnect(); env.disconnect(); } catch {}
    };

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.06);
    osc2.stop(startTime + dur + 0.06);
  }

  resetIndicesToBeat(beat) {
    this.nextNoteIndex = this.tracks.map((tr) => {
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

  play() {
    if (!this.tracks.length) return;
    const ctx = this.ensureContext();
    // Refresh voice gains for current tracks
    for (const t of this.tracks) {
      this.getVoiceGainNode(t.id);
    }
    if (this.currentBeat >= this.totalBeats - 0.05) {
      this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    }
    this.resetIndicesToBeat(this.currentBeat);
    this.isPlaying = true;
    this.lastTickTime = ctx.currentTime;
    this.onStateChange?.(true);

    const scheduleLoop = () => {
      if (!this.isPlaying) return;
      const now = ctx.currentTime;
      const dt = Math.max(0, now - this.lastTickTime);
      this.lastTickTime = now;

      const beatsPerSec = (this.baseTempo * this.tempoMultiplier) / 60;
      this.currentBeat += dt * beatsPerSec;

      const endLimit = this.loopEnabled ? this.loopEndBeat : this.totalBeats;
      if (this.currentBeat >= endLimit) {
        if (this.loopEnabled) {
          this.currentBeat = this.loopStartBeat;
          this.resetIndicesToBeat(this.currentBeat);
        } else {
          this.stop();
          return;
        }
      }

      const lookAheadBeats = 0.25 * beatsPerSec;
      const horizon = Math.min(endLimit, this.currentBeat + lookAheadBeats);

      this.tracks.forEach((tr, ti) => {
        let idx = this.nextNoteIndex[ti];
        while (idx < tr.notes.length && tr.notes[idx][0] <= horizon) {
          const [nb, ndur, midi] = tr.notes[idx];
          const delaySec = Math.max(0, (nb - this.currentBeat) / beatsPerSec);
          const durSec = Math.max(0.08, ndur / beatsPerSec);
          this.scheduleNote(tr.id, midi, now + delaySec, durSec);
          idx += 1;
        }
        this.nextNoteIndex[ti] = idx;
      });

      this.onProgress?.(this.currentBeat, this.totalBeats);
    };

    scheduleLoop();
    this.timerId = setInterval(scheduleLoop, 60);
  }

  pause() {
    this.isPlaying = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const osc of this.activeOscs) {
      try { osc.stop(); } catch {}
    }
    this.activeOscs.clear();
    this.onStateChange?.(false);
  }

  stop() {
    this.pause();
    this.currentBeat = 0;
    this.onProgress?.(0, this.totalBeats);
  }

  seek(beat) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.pause();
    this.currentBeat = Math.max(0, Math.min(this.totalBeats, Number(beat) || 0));
    this.onProgress?.(this.currentBeat, this.totalBeats);
    if (wasPlaying) this.play();
  }
}
