/* =========================================================
   MOTEUR VECTORIEL SVG & AUDIO LITURGIQUE (v12.1)
   - Parseur GABC Solesmes propre (mots/syllabes, traits d'union, zéro chevauchement)
   - Rendu SVG par systèmes indépendants (défilement automatique fluide)
   - Illumination en temps réel (60 fps) de chaque note & syllabe jouée
   - Rendu SVG polyphonique multi-portées continu + curseur de lecture + glow SATB
   - Lecteur Web Audio liturgique (timbre orgue/chœur doux, mixeur SATB temps réel)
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
   1. PARSEUR GABC -> TOKENS HORODATÉS (SVG + AUDIO SYNCHRONISÉS)
   ========================================================= */
const GABC_STEP = {
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7, i: 8, j: 9, k: 10, l: 11, m: 12
};
const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

function diatonicStepToMidi(step, clefType, clefLine, bFlatActive) {
  const clefStep = clefLine * 2;
  const clefDegree = clefType === 'f' ? -4 : 0;
  const degFromC4 = clefDegree + (step - clefStep);
  const octShift = Math.floor(degFromC4 / 7);
  const scaleIdx = ((degFromC4 % 7) + 7) % 7;
  let midi = 60 + octShift * 12 + MAJOR_SEMITONES[scaleIdx];
  if (scaleIdx === 6 && bFlatActive) midi -= 1;
  if (clefType === 'c' && midi > 69) midi -= 12;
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

export function parseGabc(gabcBody) {
  const body = String(gabcBody || '').includes('%%')
    ? String(gabcBody).split('%%')[1]
    : String(gabcBody || '');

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
      const pause = code === '::' ? 1.35 : code === ':' ? 0.95 : code === ';' ? 0.65 : 0.35;
      tokens.push({ type: 'bar', bar: code, syl, beatStart: beat, beatEnd: beat + pause });
      beat += pause;
      prevWasSyllable = false;
      continue;
    }

    const notes = [];
    let barAfter = '';
    const sylStartBeat = beat;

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

        while (i + 1 < code.length) {
          const nxt = code[i + 1];
          if (nxt === 'x') { flat = true; localBFlat = true; i += 1; }
          else if (nxt === 'y') { nat = true; localBFlat = false; i += 1; }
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
          notes.push({ kind: flat ? 'flat' : 'nat', step });
          continue;
        }
        const midi = diatonicStepToMidi(step, clefType, clefLine, localBFlat);
        const dur = dot ? 1.7 : (episema ? 1.2 : 0.85);
        notes.push({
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

    if (notes.length > 0 || syl) {
      tokens.push({
        type: 'syllable',
        syl,
        notes,
        clefType,
        clefLine,
        bFlat: globalBFlat,
        wordStart: startsNewWord,
        beatStart: sylStartBeat,
        beatEnd: beat
      });
      // Mark hyphen on previous syllable if this continues the same word!
      prevWasSyllable = Boolean(syl) && !/[,;:.?!*†:]$/.test(syl);
    }
    if (barAfter) {
      const pause = barAfter === '::' ? 1.35 : barAfter === ':' ? 0.95 : barAfter === ';' ? 0.65 : 0.35;
      tokens.push({ type: 'bar', bar: barAfter, syl: '', beatStart: beat, beatEnd: beat + pause });
      beat += pause;
      prevWasSyllable = false;
    }
  }

  // Mark hyphen flag cleanly on syllables that are immediately followed by a continuation of the same word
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

  const measured = tokens.map((tk) => {
    if (tk.type === 'clef') return { tk, w: 30 };
    if (tk.type === 'bar') return { tk, w: tk.bar === '::' ? 20 : 15 };
    const noteCount = (tk.notes || []).length;
    const notesW = Math.max(18, noteCount * 11 + 8);
    const label = tk.displaySyl || tk.syl || '';
    const textW = label ? Math.max(18, label.length * 8.2 + 10) : 14;
    const leadGap = tk.wordStart ? 9 : 2;
    return { tk, w: Math.max(notesW, textW) + leadGap, leadGap };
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

  const noteHandles = []; // { start, end, el, halo, sylEl, sysIdx, sysEl }
  const systemEls = [];

  systems.forEach((sys, sIdx) => {
    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row';
    sysDiv.dataset.sysIdx = String(sIdx);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${maxWidth} ${sysH}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': `Portée grégorienne ligne ${sIdx + 1}`
    });

    // 4-line liturgical staff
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
        // Soft glow halo (hidden until active)
        const halo = svgEl('circle', { cx: nx + 3.8, cy: ny, r: 9.5, class: 'chant-note-halo' });
        noteG.appendChild(halo);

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

  // Live highlight + smooth auto-scroll controller
  let lastActiveSys = -1;
  const activeNotesSet = new Set();
  const activeSylsSet = new Set();

  function updatePlaybackVisual(curBeat, isPlaying) {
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
        if (isPlaying) {
          targetSys.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }

  return { element: wrapper, updatePlaybackVisual, systemCount: systems.length };
}

/* =========================================================
   3. RENDU POLYPHONIE MULTI-SYSTÈMES CONTINU (AUTO-SCROLL + GLOW SATB + PLAYHEAD)
   ========================================================= */
const MIDI_TO_DIATONIC_IDX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const MIDI_IS_BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];

function midiToStaffStepsFromBottomLine(midi, clef) {
  const oct = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  const dia = oct * 7 + MIDI_TO_DIATONIC_IDX[pc];
  const bottomDia = clef === 'F' ? 18 : (clef === 'G8' ? 23 : 30);
  return { step: dia - bottomDia, accidental: MIDI_IS_BLACK[pc] };
}

export function renderPolyphonyInteractiveScore(work, options = {}) {
  const voices = work.voices || [];
  const beatsPerMeasure = (work.timeSig?.[0] || 4) * (4 / (work.timeSig?.[1] || 4));
  const totalMeasures = Math.max(1, Math.ceil((work.totalBeats || 16) / beatsPerMeasure));
  const measuresPerSystem = options.measuresPerSystem || (window.innerWidth < 460 ? 3 : 4);

  const width = 660;
  const leftMargin = 50;
  const rightMargin = 14;
  const usableW = width - leftMargin - rightMargin;
  const staffGap = 6.5;
  const voicePitchSpacing = 58;
  const topPad = 18;
  const sysH = topPad + voices.length * voicePitchSpacing + 18;

  const wrapper = document.createElement('div');
  wrapper.className = 'chant-systems-flow';

  const systemMeta = []; // { sIdx, el, playhead, fromBeat, toBeat, noteHandles: [{start,end,el,voiceId}] }
  const voiceGroups = []; // { voiceId, el }

  let sIdx = 0;
  for (let fromM = 1; fromM <= totalMeasures; fromM += measuresPerSystem) {
    const toM = Math.min(totalMeasures, fromM + measuresPerSystem - 1);
    const mCount = toM - fromM + 1;
    const fromBeat = (fromM - 1) * beatsPerMeasure;
    const toBeat = toM * beatsPerMeasure;
    const measW = usableW / mCount;

    const sysDiv = document.createElement('div');
    sysDiv.className = 'chant-system-row poly-system-row';
    sysDiv.dataset.sysIdx = String(sIdx);
    sysDiv.dataset.fromM = String(fromM);
    sysDiv.dataset.toM = String(toM);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${sysH}`,
      class: 'chant-sys-svg',
      role: 'img',
      'aria-label': `Partition ${work.title}, mesures ${fromM} à ${toM}`
    });

    // Measure numbers label
    svg.appendChild(svgEl('text', {
      x: leftMargin, y: 12, 'font-size': 10.5, 'font-family': 'system-ui, sans-serif',
      fill: 'currentColor', opacity: '0.62'
    }, `Mes. ${fromM}–${toM}`));

    const topStaffTop = topPad + 6;
    const lastStaffBottom = topPad + (voices.length - 1) * voicePitchSpacing + 6 + 4 * staffGap;

    // System left brace line
    svg.appendChild(svgEl('line', {
      x1: leftMargin, y1: topStaffTop, x2: leftMargin, y2: lastStaffBottom,
      stroke: 'currentColor', 'stroke-width': 2
    }));

    // Measure barlines
    for (let mi = 1; mi <= mCount; mi++) {
      const bx = leftMargin + mi * measW;
      svg.appendChild(svgEl('line', {
        x1: bx, y1: topStaffTop, x2: bx, y2: lastStaffBottom,
        stroke: 'currentColor',
        'stroke-opacity': mi === mCount && toM === totalMeasures ? '0.85' : '0.3',
        'stroke-width': mi === mCount && toM === totalMeasures ? 2.2 : 1
      }));
    }

    // Playhead vertical cursor (hidden until active system)
    const playhead = svgEl('line', {
      x1: leftMargin + 10, y1: topStaffTop - 4, x2: leftMargin + 10, y2: lastStaffBottom + 6,
      class: 'poly-playhead'
    });

    const sysNotes = [];

    voices.forEach((v, vIdx) => {
      const stTop = topPad + vIdx * voicePitchSpacing + 6;
      const stBottom = stTop + 4 * staffGap;
      const vg = svgEl('g', { class: 'poly-voice-group', 'data-voice-id': v.id });
      voiceGroups.push({ voiceId: v.id, el: vg });

      vg.appendChild(svgEl('text', {
        x: 6, y: stTop + 17, 'font-size': 11.5, 'font-weight': '700',
        'font-family': 'system-ui, sans-serif', fill: 'currentColor'
      }, v.id));

      vg.appendChild(svgEl('text', {
        x: 26, y: stTop + (v.clef === 'F' ? 19 : 21),
        'font-size': v.clef === 'F' ? 18 : 22, 'font-family': 'Georgia, serif', fill: 'currentColor'
      }, v.clef === 'F' ? '𝄢' : '𝄞'));
      if (v.clef === 'G8') {
        vg.appendChild(svgEl('text', { x: 33, y: stBottom + 7, 'font-size': 8.5, fill: 'currentColor' }, '8'));
      }

      for (let l = 0; l < 5; l++) {
        const y = stTop + l * staffGap;
        vg.appendChild(svgEl('line', {
          x1: leftMargin, y1: y, x2: width - rightMargin, y2: y,
          stroke: 'currentColor', 'stroke-opacity': '0.32', 'stroke-width': 0.9
        }));
      }

      const inRange = (v.notes || []).filter((n) => n[0] >= fromBeat - 0.01 && n[0] < toBeat - 0.01);
      for (const n of inRange) {
        const [stBeat, dur, midi, syl] = n;
        const relBeat = stBeat - fromBeat;
        const nx = leftMargin + 10 + (relBeat / (mCount * beatsPerMeasure)) * (usableW - 18);
        const { step, accidental } = midiToStaffStepsFromBottomLine(midi, v.clef);
        const clampedStep = Math.max(-4, Math.min(12, step));
        const ny = stBottom - clampedStep * (staffGap / 2);

        if (clampedStep <= -2) {
          for (let ls = -2; ls >= clampedStep; ls -= 2) {
            const ly = stBottom - ls * (staffGap / 2);
            vg.appendChild(svgEl('line', { x1: nx - 5.5, y1: ly, x2: nx + 5.5, y2: ly, stroke: 'currentColor', 'stroke-width': 0.9 }));
          }
        } else if (clampedStep >= 10) {
          for (let ls = 10; ls <= clampedStep; ls += 2) {
            const ly = stBottom - ls * (staffGap / 2);
            vg.appendChild(svgEl('line', { x1: nx - 5.5, y1: ly, x2: nx + 5.5, y2: ly, stroke: 'currentColor', 'stroke-width': 0.9 }));
          }
        }

        if (accidental && work.keySig === 0) {
          vg.appendChild(svgEl('text', { x: nx - 10, y: ny + 3, 'font-size': 9.5, fill: 'currentColor' }, '♯'));
        }

        const noteG = svgEl('g', { class: 'chant-note-el poly-note-el' });
        noteG.appendChild(svgEl('circle', { cx: nx, cy: ny, r: 8, class: 'chant-note-halo' }));

        const isHollow = dur >= 1.9;
        noteG.appendChild(svgEl('ellipse', {
          cx: nx, cy: ny, rx: 3.8, ry: 2.7,
          transform: `rotate(-18 ${nx} ${ny})`,
          class: isHollow ? 'chant-note-head-hollow' : 'chant-note-head'
        }));

        if (dur < 3.8) {
          const stemDown = clampedStep >= 4;
          const sx = stemDown ? nx - 3.4 : nx + 3.4;
          const sy2 = stemDown ? ny + 18 : ny - 18;
          noteG.appendChild(svgEl('line', { x1: sx, y1: ny, x2: sx, y2: sy2, stroke: 'currentColor', 'stroke-width': 1.15 }));
          if (dur <= 0.6) {
            noteG.appendChild(svgEl('path', {
              d: stemDown ? `M ${sx} ${sy2} q 4 -3 5 -8` : `M ${sx} ${sy2} q 4 3 5 8`,
              fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2
            }));
          }
        }

        if (syl) {
          noteG.appendChild(svgEl('text', {
            x: nx, y: stBottom + 18, 'text-anchor': 'middle',
            'font-size': 9.8, 'font-family': 'Georgia, serif', fill: 'currentColor', class: 'chant-syl-text'
          }, syl));
        }

        vg.appendChild(noteG);
        sysNotes.push({ start: stBeat, end: stBeat + dur, el: noteG, voiceId: v.id });
      }

      svg.appendChild(vg);
    });

    svg.appendChild(playhead);

    // Click anywhere on a system to jump playback to that beat
    if (options.onSeek) {
      svg.style.cursor = 'pointer';
      svg.addEventListener('click', (e) => {
        const rect = svg.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * width;
        const ratio = Math.max(0, Math.min(1, (relX - (leftMargin + 10)) / Math.max(1, usableW - 18)));
        options.onSeek(fromBeat + ratio * (toBeat - fromBeat));
      });
    }

    sysDiv.appendChild(svg);
    wrapper.appendChild(sysDiv);
    systemMeta.push({ sIdx, el: sysDiv, playhead, fromBeat, toBeat, mCount, notes: sysNotes });
    sIdx += 1;
  }

  function setFocusVoice(focusVoiceId) {
    for (const vg of voiceGroups) {
      vg.el.classList.toggle('is-voice-focus', Boolean(focusVoiceId && vg.voiceId === focusVoiceId));
      vg.el.classList.toggle('is-voice-dim', Boolean(focusVoiceId && vg.voiceId !== focusVoiceId));
    }
  }

  let lastActiveSys = -1;
  const activeNotesSet = new Set();

  function updatePlaybackVisual(curBeat, isPlaying) {
    if (!isPlaying && curBeat <= 0.01) {
      for (const n of activeNotesSet) n.classList.remove('is-note-active');
      activeNotesSet.clear();
      if (lastActiveSys >= 0 && systemMeta[lastActiveSys]) {
        systemMeta[lastActiveSys].el.classList.remove('is-sys-active');
        systemMeta[lastActiveSys].playhead.classList.remove('is-visible');
      }
      lastActiveSys = -1;
      return;
    }

    // Locate current system
    let curSys = null;
    for (const sm of systemMeta) {
      if (curBeat >= sm.fromBeat - 0.02 && curBeat < sm.toBeat + 0.02) {
        curSys = sm;
        break;
      }
    }
    if (!curSys && systemMeta.length > 0) curSys = systemMeta[systemMeta.length - 1];
    if (!curSys) return;

    // Move playhead smoothly across active system
    const ratio = Math.max(0, Math.min(1, (curBeat - curSys.fromBeat) / Math.max(0.01, curSys.toBeat - curSys.fromBeat)));
    const px = leftMargin + 10 + ratio * (usableW - 18);
    curSys.playhead.setAttribute('x1', String(px));
    curSys.playhead.setAttribute('x2', String(px));
    curSys.playhead.classList.add('is-visible');

    // Highlight every active note across all voices in this system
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
        systemMeta[lastActiveSys].playhead.classList.remove('is-visible');
      }
      lastActiveSys = curSys.sIdx;
      curSys.el.classList.add('is-sys-active');
      if (isPlaying) {
        curSys.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  return { element: wrapper, totalMeasures, setFocusVoice, updatePlaybackVisual };
}

/* =========================================================
   4. LECTEUR WEB AUDIO LITURGIQUE & MIXEUR SATB TEMPS RÉEL (60 FPS SYNC)
   ========================================================= */
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChantAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.voiceGains = new Map();
    this.voiceVolumes = new Map();
    this.isPlaying = false;
    this.timerId = null;
    this.rafId = null;
    this.tracks = [];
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
    this.onVisualFrame = null;
    this.onStateChange = null;
    this.activeOscs = new Set();
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Audio Web indisponible sur ce navigateur.');
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.56;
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
    for (const t of this.tracks) this.voiceVolumes.set(t.id, 1.0);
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
    for (const [id, val] of Object.entries(mapObj)) this.setVoiceVolume(id, val);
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
      this.scheduleNote(voiceId || this.tracks[0]?.id || 'V', midi, ctx.currentTime + 0.02, 1.35, 0.36);
    } catch {
      // Ignoré
    }
  }

  scheduleNote(voiceId, midi, startTime, durationSec, amp = 0.22) {
    const ctx = this.ensureContext();
    const dest = this.getVoiceGainNode(voiceId);
    const freq = midiToFreq(midi);
    const dur = Math.max(0.08, Math.min(8.0, durationSec));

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

  getLiveBeat() {
    if (!this.isPlaying || !this.ctx) return this.currentBeat;
    const dt = Math.max(0, this.ctx.currentTime - this.lastTickTime);
    const bps = (this.baseTempo * this.tempoMultiplier) / 60;
    return Math.min(this.totalBeats, this.currentBeat + dt * bps);
  }

  startVisualLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const step = () => {
      if (!this.isPlaying) return;
      const liveB = this.getLiveBeat();
      this.onVisualFrame?.(liveB, true);
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  play() {
    if (!this.tracks.length) return;
    const ctx = this.ensureContext();
    for (const t of this.tracks) this.getVoiceGainNode(t.id);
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

      const lookAheadBeats = 0.24 * beatsPerSec;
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
    this.timerId = setInterval(scheduleLoop, 55);
    this.startVisualLoop();
  }

  pause() {
    if (this.isPlaying && this.ctx) {
      this.currentBeat = this.getLiveBeat();
    }
    this.isPlaying = false;
    if (this.timerId) { clearInterval(this.timerId); this.timerId = null; }
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
    for (const osc of this.activeOscs) {
      try { osc.stop(); } catch {}
    }
    this.activeOscs.clear();
    this.onVisualFrame?.(this.currentBeat, false);
    this.onStateChange?.(false);
  }

  stop() {
    this.pause();
    this.currentBeat = 0;
    this.onProgress?.(0, this.totalBeats);
    this.onVisualFrame?.(0, false);
  }

  seek(beat) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.pause();
    this.currentBeat = Math.max(0, Math.min(this.totalBeats, Number(beat) || 0));
    this.onProgress?.(this.currentBeat, this.totalBeats);
    this.onVisualFrame?.(this.currentBeat, wasPlaying);
    if (wasPlaying) this.play();
  }
}
