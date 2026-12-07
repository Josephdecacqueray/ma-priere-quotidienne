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
          const r = targetSys.getBoundingClientRect();
          if (r.top < 78 || r.bottom > window.innerHeight - 120) {
            targetSys.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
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
        const r = curSys.el.getBoundingClientRect();
        if (r.top < 78 || r.bottom > window.innerHeight - 120) {
          curSys.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }

  return { element: wrapper, totalMeasures, setFocusVoice, updatePlaybackVisual };
}

/* =========================================================
   4. MOTEUR AUDIO SACRÉ WEB AUDIO HAUTE FIDÉLITÉ (v17)
   - Synthèse temps réel Web Audio 44,1 / 48 kHz sans aliasing (PeriodicWave)
   - 3 timbres sacrés chaleureux : Orgue doux · Chœur sacré · Piano feutré
   - Réverbération cathédrale veloutée (ConvolverNode stéréo hors ligne)
   - Enveloppes ADSR douces + rampes de volume sans clic ni pop numérique
   - Gain staging strict par pupitre + Compresseur / Limiteur Master double étage
     (DynamicsCompressorNode) : 0 saturation, 0 grésillement même en Tutti 8 voix
   - Ordonnanceur haute précision (Lookahead 220 ms) : tempo BPM libre 30–220 BPM
     sans aucun artefact de time-stretching ni dégradation de hauteur
   ========================================================= */
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const AUDIO_TIMBRE_KEY = 'mpq_audio_timbre';
export const AUDIO_TIMBRES = [
  { id: 'organ', label: 'Orgue doux' },
  { id: 'choir', label: 'Chœur sacré' },
  { id: 'piano', label: 'Piano feutré' }
];

export function getSavedAudioTimbre() {
  try {
    const v = localStorage.getItem(AUDIO_TIMBRE_KEY);
    if (v === 'organ' || v === 'choir' || v === 'piano') return v;
  } catch { /* ignoré */ }
  return 'organ';
}

export function saveAudioTimbre(timbreId) {
  const clean = (timbreId === 'choir' || timbreId === 'piano') ? timbreId : 'organ';
  try { localStorage.setItem(AUDIO_TIMBRE_KEY, clean); } catch { /* ignoré */ }
  return clean;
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

// Profils harmoniques strictement limités en bande (PeriodicWave Fourier)
const TIMBRE_HARMONICS = {
  // Flûte 8' + doux Bourdon + léger Principal 4' : chaleureux, pur, jamais agressif
  organ: [0, 1.0, 0.38, 0.14, 0.06, 0.024, 0.009],
  // Chœur sacré « Oo / Ah » doux, riche en fondamentales et 2e/3e harmoniques
  choir: [0, 1.0, 0.52, 0.28, 0.13, 0.055, 0.02, 0.008],
  // Piano feutré de répétition : attaque précise et décroissance veloutée
  piano: [0, 1.0, 0.44, 0.20, 0.095, 0.042, 0.018, 0.007]
};

function createBandLimitedWave(ctx, timbreId) {
  const coeffs = TIMBRE_HARMONICS[timbreId] || TIMBRE_HARMONICS.organ;
  const real = new Float32Array(coeffs.length);
  const imag = new Float32Array(coeffs.length);
  for (let i = 1; i < coeffs.length; i++) {
    imag[i] = coeffs[i];
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createCathedralImpulseBuffer(ctx, durationSec = 1.55) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1024, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(2, len, sr);
  const preDelay = Math.floor(sr * 0.022);
  // Générateur pseudo-aléatoire déterministe pour une réverbération soyeuse sans pic brusque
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
      if (i < preDelay) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelay) / Math.max(1, len - preDelay);
      // Enveloppe douce d'attaque (25 ms) + décroissance exponentielle de nef
      const fadeIn = Math.min(1, (i - preDelay) / Math.max(1, sr * 0.025));
      const decay = Math.pow(1 - t, 2.75) * Math.exp(-3.1 * t);
      const raw = nextRand();
      // Double filtre passe-bas doux : élimine tout souffle/sifflement haute fréquence
      lp = lpAlpha * lp + (1 - lpAlpha) * raw;
      lp2 = lpAlpha * lp2 + (1 - lpAlpha) * lp;
      const sample = lp2 * decay * fadeIn;
      data[i] = sample;
      sumSq += sample * sample;
    }
    // Normalisation par énergie L2 totale (gain unitaire exact en convolution DSP -> zéro saturation)
    const energy = Math.sqrt(sumSq);
    const targetEnergy = 0.62;
    if (energy > 1e-6) {
      const gain = targetEnergy / energy;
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
    // Linéaire transparent sous 0.72, arrondissement doux au-dessus -> plafond mathématique strict <= 0.90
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

  // Léger filtre coupe-bas sub-sonique (35 Hz) : évite tout rumble / offset DC
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 35;
  highpass.Q.value = 0.707;

  // Filtre de chaleur global (coupe-haut velouté à 4 800 Hz)
  const warmLowpass = ctx.createBiquadFilter();
  warmLowpass.type = 'lowpass';
  warmLowpass.frequency.value = 4800;
  warmLowpass.Q.value = 0.65;

  // Chemin Dry / Wet réverbération cathédrale (halo velouté calibré à énergie unitaire)
  const dryGain = ctx.createGain();
  dryGain.gain.value = 0.86;

  const wetGain = ctx.createGain();
  wetGain.gain.value = 0.36;

  const convolver = ctx.createConvolver();
  convolver.normalize = false;
  convolver.buffer = createCathedralImpulseBuffer(ctx, 1.6);

  const preCompSum = ctx.createGain();
  preCompSum.gain.value = 1.0;

  // Étage 1 : Compresseur musical doux (équilibre naturel en Tutti)
  const busComp = ctx.createDynamicsCompressor();
  busComp.threshold.value = -14;
  busComp.knee.value = 18;
  busComp.ratio.value = 2.6;
  busComp.attack.value = 0.008;
  busComp.release.value = 0.18;

  // Étage 2 : Limiteur de sécurité Master
  const brickLimiter = ctx.createDynamicsCompressor();
  brickLimiter.threshold.value = -2.8;
  brickLimiter.knee.value = 3;
  brickLimiter.ratio.value = 20;
  brickLimiter.attack.value = 0.001;
  brickLimiter.release.value = 0.08;

  // Étage 3 : Soft-shaper analogique transparent (garantie mathématique zéro clipping >= 0.90)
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
  const t0 = Math.max(ctx.currentTime + 0.003, startTime);
  const wave = graph.waves[timbre] || graph.waves.organ;

  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.0001, t0);

  // Filtre par note pour une couleur chaleureuse (et dynamique pour le piano feutré)
  const noteFilter = ctx.createBiquadFilter();
  noteFilter.type = 'lowpass';
  noteFilter.Q.value = timbre === 'choir' ? 0.9 : 0.65;

  const osc1 = ctx.createOscillator();
  osc1.setPeriodicWave(wave);
  osc1.frequency.setValueAtTime(freq, t0);

  let osc2 = null;
  let osc2Gain = null;
  let formantFilter = null;

  let attackSec = 0.038;
  let releaseSec = 0.125;
  const peakAmp = Math.max(0.0005, Math.min(0.45, amp));

  if (timbre === 'choir') {
    attackSec = Math.min(0.068, Math.max(0.025, durSec * 0.28));
    releaseSec = Math.min(0.175, Math.max(0.065, durSec * 0.35));
    const cutoff = Math.min(2400, Math.max(1150, freq * 3.2));
    noteFilter.frequency.setValueAtTime(cutoff, t0);

    // Léger formant vocal doux (« Oo/Ah »)
    formantFilter = ctx.createBiquadFilter();
    formantFilter.type = 'peaking';
    formantFilter.frequency.setValueAtTime(Math.min(920, Math.max(460, freq * 1.45)), t0);
    formantFilter.Q.setValueAtTime(1.5, t0);
    formantFilter.gain.setValueAtTime(2.6, t0);

    // Chœur doublé légèrement désaccordé (±3.2 cents) pour la chaleur naturelle
    osc2 = ctx.createOscillator();
    osc2.setPeriodicWave(wave);
    osc2.frequency.setValueAtTime(freq, t0);
    osc2.detune.setValueAtTime(3.2, t0);
    osc1.detune.setValueAtTime(-3.2, t0);
    osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.42, t0);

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

    const stopAt = holdEnd + releaseSec + 0.025;
    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(stopAt);
    osc2.stop(stopAt);

    if (activeList) {
      const handle = { oscs: [osc1, osc2], envGain, stopAt };
      activeList.add(handle);
      osc1.onended = () => {
        activeList.delete(handle);
        try { envGain.disconnect(); noteFilter.disconnect(); formantFilter.disconnect(); osc2Gain.disconnect(); } catch {}
      };
    }
    return;
  }

  if (timbre === 'piano') {
    attackSec = 0.014;
    releaseSec = Math.min(0.18, Math.max(0.08, durSec * 0.35));
    const startCut = Math.min(3600, Math.max(1600, freq * 5.0));
    const endCut = Math.min(1400, Math.max(680, freq * 1.9));
    noteFilter.frequency.setValueAtTime(startCut, t0);
    noteFilter.frequency.exponentialRampToValueAtTime(endCut, t0 + Math.min(1.4, durSec + 0.2));

    const holdEnd = t0 + Math.max(attackSec + 0.02, durSec);
    const maxDecay = Math.max(0.015, holdEnd - (t0 + attackSec));
    const decayTime = Math.min(1.6, maxDecay);
    envGain.gain.linearRampToValueAtTime(peakAmp * 1.02, t0 + attackSec);
    envGain.gain.exponentialRampToValueAtTime(Math.max(0.002, peakAmp * 0.38), t0 + attackSec + decayTime);
    envGain.gain.setTargetAtTime(0.0001, holdEnd, releaseSec * 0.32);

    osc1.connect(noteFilter);
    noteFilter.connect(envGain);
    envGain.connect(destNode);

    const stopAt = holdEnd + releaseSec + 0.04;
    osc1.start(t0);
    osc1.stop(stopAt);

    if (activeList) {
      const handle = { oscs: [osc1], envGain, stopAt };
      activeList.add(handle);
      osc1.onended = () => {
        activeList.delete(handle);
        try { envGain.disconnect(); noteFilter.disconnect(); } catch {}
      };
    }
    return;
  }

  // Défaut : Orgue doux d'église (Flûte 8' + léger air d'orgue décalé +2 cents)
  attackSec = Math.min(0.042, Math.max(0.018, durSec * 0.22));
  releaseSec = Math.min(0.135, Math.max(0.055, durSec * 0.30));
  const cutoff = Math.min(3100, Math.max(1350, freq * 3.8));
  noteFilter.frequency.setValueAtTime(cutoff, t0);

  osc2 = ctx.createOscillator();
  osc2.setPeriodicWave(wave);
  osc2.frequency.setValueAtTime(freq, t0);
  osc2.detune.setValueAtTime(2.2, t0);
  osc2Gain = ctx.createGain();
  osc2Gain.gain.setValueAtTime(0.26, t0);

  const holdEnd = t0 + Math.max(attackSec + 0.01, durSec);
  envGain.gain.linearRampToValueAtTime(peakAmp * 0.90, t0 + attackSec);
  envGain.gain.setValueAtTime(peakAmp * 0.88, holdEnd);
  envGain.gain.exponentialRampToValueAtTime(0.0001, holdEnd + releaseSec);

  osc1.connect(noteFilter);
  osc2.connect(osc2Gain);
  osc2Gain.connect(noteFilter);
  noteFilter.connect(envGain);
  envGain.connect(destNode);

  const stopAt = holdEnd + releaseSec + 0.025;
  osc1.start(t0);
  osc2.start(t0);
  osc1.stop(stopAt);
  osc2.stop(stopAt);

  if (activeList) {
    const handle = { oscs: [osc1, osc2], envGain, stopAt };
    activeList.add(handle);
    osc1.onended = () => {
      activeList.delete(handle);
      try { envGain.disconnect(); noteFilter.disconnect(); osc2Gain.disconnect(); } catch {}
    };
  }
}

export class ChantAudioEngine {
  constructor() {
    this.ctx = null;
    this.graph = null;
    this.voiceBuses = new Map(); // voiceId -> { gain, panner }
    this.activeNotes = new Set();
    this.voiceSliders = new Map(); // voiceId -> 0..100
    this.timbre = getSavedAudioTimbre();

    this.tracks = [];
    this.trackCursors = [];
    this.totalBeats = 0;
    this.baseTempo = 84;
    this.currentBpm = 84;
    this.tempoMultiplier = 1.0;

    this.isPlaying = false;
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.anchorTime = 0;

    this.loopEnabled = false;
    this.loopStartBeat = 0;
    this.loopEndBeat = 0;

    this.schedulerTimer = null;
    this.rafId = null;

    this.mediaInfo = { title: 'Chant sacré', artist: 'Ma prière quotidienne' };
    this.onProgress = null;
    this.onVisualFrame = null;
    this.onStateChange = null;
    this._boundVisibility = () => {
      if (!document.hidden && this.isPlaying) {
        this.startVisualLoop();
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
      this.graph = createMasterAudioGraph(this.ctx);
      this.rebuildVoiceBuses();
    }
    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
      this.ctx.resume().catch(() => {});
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
        const normPos = count === 1 ? 0 : (idx / (count - 1)) * 2 - 1; // -1 .. +1
        panner.pan.value = normPos * 0.24; // Stéréo chorale discrète et naturelle
        gain.connect(panner);
        panner.connect(this.graph.voiceMixBus);
      } else {
        gain.connect(this.graph.voiceMixBus);
      }
      this.voiceBuses.set(tr.id, { gain, panner });
    });
  }

  fadeAndClearActiveNotes(fadeSec = 0.028) {
    if (!this.ctx) {
      this.activeNotes.clear();
      return;
    }
    const now = this.ctx.currentTime;
    const stopAt = now + fadeSec + 0.01;
    for (const h of Array.from(this.activeNotes)) {
      try {
        h.envGain.gain.cancelScheduledValues(now);
        h.envGain.gain.setTargetAtTime(0.0001, now, Math.max(0.005, fadeSec * 0.35));
        for (const osc of h.oscs) {
          try { osc.stop(stopAt); } catch {}
        }
      } catch {}
    }
    this.activeNotes.clear();
  }

  releaseResources() {
    this.stop();
    this.fadeAndClearActiveNotes(0.02);
    for (const bus of this.voiceBuses.values()) {
      try { bus.gain.disconnect(); } catch {}
      try { bus.panner?.disconnect(); } catch {}
    }
    this.voiceBuses.clear();
    if (this.ctx) {
      try { this.ctx.close(); } catch {}
      this.ctx = null;
      this.graph = null;
    }
  }

  load(tracks, totalBeats, baseTempo = 84, mediaInfo = null) {
    this.stop();
    this.tracks = (tracks || []).map((t) => ({
      id: t.id,
      notes: (t.notes || []).slice().sort((a, b) => a[0] - b[0])
    }));
    this.totalBeats = Math.max(1, Number(totalBeats) || 1);
    this.baseTempo = Math.max(36, Math.min(180, Math.round(Number(baseTempo) || 84)));
    this.currentBpm = this.baseTempo;
    this.tempoMultiplier = 1.0;
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.loopStartBeat = 0;
    this.loopEndBeat = this.totalBeats;
    this.timbre = getSavedAudioTimbre();

    if (mediaInfo && typeof mediaInfo === 'object') {
      this.mediaInfo = {
        title: String(mediaInfo.title || 'Chant sacré'),
        artist: String(mediaInfo.artist || 'Ma prière quotidienne')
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

  setVoiceSlider(voiceId, sliderPct) {
    const pct = Math.max(0, Math.min(100, Number(sliderPct)));
    this.voiceSliders.set(voiceId, pct);
    const bus = this.voiceBuses.get(voiceId);
    if (bus && this.ctx) {
      const now = this.ctx.currentTime;
      const g = sliderPctToGain(pct);
      bus.gain.gain.cancelScheduledValues(now);
      bus.gain.gain.setTargetAtTime(g, now, 0.025);
    }
  }

  setVoiceVolume(voiceId, vol01) {
    const pct = Math.max(0, Math.min(100, Number(vol01) * 100));
    this.setVoiceSlider(voiceId, pct);
  }

  setAllVoiceSliders(mapObj) {
    for (const [id, pct] of Object.entries(mapObj || {})) {
      this.setVoiceSlider(id, pct);
    }
  }

  setAllVolumes(mapObj) {
    const pctMap = {};
    for (const [id, val] of Object.entries(mapObj || {})) {
      pctMap[id] = Number(val) <= 1 ? Number(val) * 100 : Number(val);
    }
    this.setAllVoiceSliders(pctMap);
  }

  getEffectiveBpm() {
    return Math.max(30, Math.min(220, Math.round(this.currentBpm || this.baseTempo)));
  }

  setTempoBpm(bpm) {
    const nextBpm = Math.max(30, Math.min(220, Math.round(Number(bpm) || this.baseTempo)));
    if (this.isPlaying && this.ctx) {
      const liveBeat = this.getLiveBeat();
      // Évite le double déclenchement des notes déjà planifiées dans la fenêtre lookahead 220 ms
      this.fadeAndClearActiveNotes(0.018);
      this.anchorBeat = liveBeat;
      this.anchorTime = this.ctx.currentTime + 0.02;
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

  scheduleAhead() {
    if (!this.isPlaying || !this.ctx || !this.graph) return;
    const now = this.ctx.currentTime;
    const horizonTime = now + 0.22; // Lookahead 220 ms anti-craquement
    const secPerBeat = 60 / this.getEffectiveBpm();
    const voiceCount = Math.max(1, this.tracks.length);
    // Gain staging rigoureux : empêche toute saturation même en Tutti 8 voix
    const perNoteAmp = 0.42 / Math.max(1.25, Math.sqrt(voiceCount * 1.55));
    const endLimit = this.loopEnabled ? this.loopEndBeat : this.totalBeats;

    for (let ti = 0; ti < this.tracks.length; ti++) {
      const tr = this.tracks[ti];
      const bus = this.voiceBuses.get(tr.id);
      if (!bus) continue;
      let idx = this.trackCursors[ti] || 0;
      while (idx < tr.notes.length) {
        const [nb, ndur, midi] = tr.notes[idx];
        if (nb >= endLimit) break;
        const tNote = this.beatToContextTime(nb);
        if (tNote > horizonTime) break;
        if (tNote + ndur * secPerBeat > now - 0.02) {
          const clampedDur = Math.max(0.045, Math.min(10.0, ndur * secPerBeat));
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

    // Fin de partition ou rebouclage fluide
    const liveBeat = this.getLiveBeat();
    if (liveBeat >= endLimit - 0.02) {
      if (this.loopEnabled) {
        this.anchorBeat = this.loopStartBeat;
        this.anchorTime = now + 0.04;
        this.currentBeat = this.loopStartBeat;
        this.resetCursorsForBeat(this.loopStartBeat);
      } else if (this.activeNotes.size === 0 || liveBeat >= this.totalBeats) {
        this.stop();
      }
    }
  }

  playPitchReference(midi) {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.graph) return;
      const now = ctx.currentTime;
      scheduleSacredNote(ctx, this.graph, this.graph.voiceMixBus, {
        midi,
        startTime: now + 0.01,
        durSec: 1.25,
        amp: 0.34,
        timbre: this.timbre,
        activeList: this.activeNotes
      });
    } catch { /* ignoré */ }
  }

  /**
   * Rendu hors-ligne (OfflineAudioContext) identique au graphe temps réel,
   * utilisé par la suite de validation DSP pour prouver 0 saturation et 0 clic.
   */
  async auditRenderOffline({ durationSec = 4.0, tempoBpm = null } = {}) {
    const OffCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OffCtx) throw new Error('OfflineAudioContext indisponible');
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
        title: this.mediaInfo.title || 'Chant sacré',
        artist: this.mediaInfo.artist || 'Ma prière quotidienne',
        album: 'Ma prière quotidienne — Chants sacrés',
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
    if (!this.tracks.length) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.graph) return;
    if (this.voiceBuses.size !== this.tracks.length) {
      this.rebuildVoiceBuses();
    }
    if (this.currentBeat >= this.totalBeats - 0.05) {
      this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    }

    const now = ctx.currentTime;
    this.graph.masterGain.gain.cancelScheduledValues(now);
    this.graph.masterGain.gain.setValueAtTime(Math.max(0.0001, this.graph.masterGain.gain.value), now);
    this.graph.masterGain.gain.linearRampToValueAtTime(0.88, now + 0.025);

    this.anchorBeat = this.currentBeat;
    this.anchorTime = now + 0.015;
    this.resetCursorsForBeat(this.currentBeat);
    this.isPlaying = true;
    this.setupMediaSession();
    this.onStateChange?.(true);
    this.updateMediaSessionState('playing');

    this.scheduleAhead();
    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    this.schedulerTimer = setInterval(() => this.scheduleAhead(), 25);
    this.startVisualLoop();
  }

  pause() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.isPlaying) {
      this.currentBeat = this.getLiveBeat();
    }
    this.isPlaying = false;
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
    if (wasPlaying && this.ctx) {
      this.fadeAndClearActiveNotes(0.02);
      this.anchorBeat = b;
      this.anchorTime = this.ctx.currentTime + 0.025;
      this.resetCursorsForBeat(b);
      this.scheduleAhead();
    }
    this.onProgress?.(b, this.totalBeats);
    this.onVisualFrame?.(b, this.isPlaying);
    this.updateMediaSessionPosition();
  }
}
