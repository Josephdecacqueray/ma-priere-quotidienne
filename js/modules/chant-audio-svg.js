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
   4. LECTEUR AUDIO LITURGIQUE HTML5 WAV + MEDIASESSION (v12.2)
   - Synthèse PCM wavetable chœur/orgue de cathédrale -> Blob WAV réel
   - Joué via <audio playsinline> :
       * Fonctionne sur iPhone MÊME avec le bouton silencieux activé
       * Continue de jouer ÉCRAN ÉTEINT / VERROUILLÉ et en arrière-plan
       * Contrôles natifs sur l'écran verrouillé iPhone (MediaSession API)
   - Courbe de volume perceptuelle logarithmique équilibrée sur 0–100 %
   - Synchronisation 60 ips exacte (audio.currentTime) sans dérive
   ========================================================= */
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Courbe de volume perceptuelle logarithmique en décibels (fader audio pro · 6.2).
 * Progression parfaitement régulière à l'oreille de 0 % à 100 % (+4,8 dB par palier de 10 %),
 * sans tassement dans les 5–10 premiers pourcents.
 * 0 % -> 0 (-∞ dB) | 25 % -> -36 dB | 50 % -> -24 dB | 75 % -> -12 dB | 100 % -> 0 dB
 */
export function sliderPctToGain(pct) {
  const x = Math.max(0, Math.min(1, Number(pct) / 100));
  if (x <= 0.005) return 0;
  const db = (x - 1) * 48; // -48 dB .. 0 dB linéaire en dB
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

const WT_SIZE = 2048;
const WT_MASK = WT_SIZE - 1;
const CHORAL_WAVETABLE = (() => {
  const tbl = new Float32Array(WT_SIZE);
  let peak = 0;
  for (let i = 0; i < WT_SIZE; i++) {
    const p = (i / WT_SIZE) * Math.PI * 2;
    // Timbre doux chœur / principal d'orgue d'église (riche, chaud, jamais agressif)
    const v =
      0.64 * Math.sin(p) +
      0.24 * Math.sin(2 * p) +
      0.09 * Math.sin(3 * p) +
      0.03 * Math.sin(4 * p);
    tbl[i] = v;
    if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  if (peak > 0) {
    for (let i = 0; i < WT_SIZE; i++) tbl[i] /= peak;
  }
  return tbl;
})();

function encodeMonoWavBlob(pcm16, sampleRate) {
  const dataBytes = pcm16.byteLength;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  new Uint8Array(buf, 44).set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
  return new Blob([buf], { type: 'audio/wav' });
}

function synthesizePitchWavBlob(midi, durationSec = 1.35, sampleRate = 22050) {
  const n = Math.floor(durationSec * sampleRate);
  const pcm = new Int16Array(n);
  const freq = midiToFreq(midi);
  const phaseInc = (freq * WT_SIZE) / sampleRate;
  const att = Math.max(1, Math.floor(0.035 * sampleRate));
  const rel = Math.max(1, Math.floor(0.28 * sampleRate));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    let env = 1.0;
    if (i < att) env = i / att;
    else if (i > n - rel) env = (n - i) / rel;
    const sample = CHORAL_WAVETABLE[phase & WT_MASK] * env * 0.52;
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    phase += phaseInc;
  }
  return encodeMonoWavBlob(pcm, sampleRate);
}

export class ChantAudioEngine {
  constructor() {
    this.audioEl = null;
    this.pitchEl = null;
    this.currentBlobUrl = null;
    this.pitchBlobUrl = null;
    this.voiceSliders = new Map(); // 0..100
    this.voiceStems = new Map(); // voiceId -> Float32Array
    this.stemsRendered = false;
    this.mixDirty = true;
    this.sampleRate = 22050;
    this.totalSamples = 0;
    this.isPlaying = false;
    this.rafId = null;
    this.remixTimer = null;
    this.tracks = [];
    this.totalBeats = 0;
    this.baseTempo = 84;
    this.tempoMultiplier = 1.0;
    this.currentBeat = 0;
    this.loopEnabled = false;
    this.loopStartBeat = 0;
    this.loopEndBeat = 0;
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

  ensureAudioElements() {
    if (!this.audioEl && typeof document !== 'undefined') {
      const a = document.createElement('audio');
      a.className = 'sr-only-audio';
      a.setAttribute('playsinline', '');
      a.setAttribute('webkit-playsinline', '');
      a.preload = 'auto';
      a.preservesPitch = true;
      a.webkitPreservesPitch = true;
      a.mozPreservesPitch = true;
      a.addEventListener('play', () => {
        this.isPlaying = true;
        this.onStateChange?.(true);
        this.updateMediaSessionState('playing');
        this.startVisualLoop();
      });
      a.addEventListener('pause', () => {
        if (!this._swappingSrc) {
          this.currentBeat = this.getLiveBeat();
          this.isPlaying = false;
          if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
          this.onVisualFrame?.(this.currentBeat, false);
          this.onStateChange?.(false);
          this.updateMediaSessionState('paused');
        }
      });
      a.addEventListener('ended', () => {
        if (this.loopEnabled) return;
        this.isPlaying = false;
        if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
        this.currentBeat = 0;
        this.onProgress?.(0, this.totalBeats);
        this.onVisualFrame?.(0, false);
        this.onStateChange?.(false);
        this.updateMediaSessionState('none');
      });
      document.body.appendChild(a);
      this.audioEl = a;
    }
    if (!this.pitchEl && typeof document !== 'undefined') {
      const p = document.createElement('audio');
      p.className = 'sr-only-audio';
      p.setAttribute('playsinline', '');
      p.setAttribute('webkit-playsinline', '');
      p.preload = 'auto';
      document.body.appendChild(p);
      this.pitchEl = p;
    }
    return this.audioEl;
  }

  revokeBlobUrl() {
    if (this.currentBlobUrl) {
      try { URL.revokeObjectURL(this.currentBlobUrl); } catch {}
      this.currentBlobUrl = null;
    }
    if (this.pitchBlobUrl) {
      try { URL.revokeObjectURL(this.pitchBlobUrl); } catch {}
      this.pitchBlobUrl = null;
    }
  }

  releaseResources() {
    this.stop();
    if (this.pitchEl) {
      try { this.pitchEl.pause(); this.pitchEl.removeAttribute('src'); } catch {}
    }
    if (this.audioEl) {
      try { this.audioEl.removeAttribute('src'); } catch {}
    }
    this.revokeBlobUrl();
    this.voiceStems.clear();
    this.stemsRendered = false;
    this.mixDirty = true;
  }

  load(tracks, totalBeats, baseTempo = 84, mediaInfo = null) {
    this.stop();
    this.revokeBlobUrl();
    this.voiceStems.clear();
    this.stemsRendered = false;
    this.mixDirty = true;

    this.tracks = (tracks || []).map((t) => ({
      id: t.id,
      notes: (t.notes || []).slice().sort((a, b) => a[0] - b[0])
    }));
    this.totalBeats = Math.max(1, Number(totalBeats) || 1);
    this.baseTempo = Math.max(40, Math.min(160, Number(baseTempo) || 84));
    this.currentBeat = 0;
    this.loopStartBeat = 0;
    this.loopEndBeat = this.totalBeats;
    if (mediaInfo && typeof mediaInfo === 'object') {
      this.mediaInfo = {
        title: String(mediaInfo.title || 'Chant sacré'),
        artist: String(mediaInfo.artist || 'Ma prière quotidienne')
      };
    }

    const baseDurSec = (this.totalBeats * 60) / this.baseTempo;
    // Choix intelligent de la fréquence pour rester véloce et léger même sur un Miserere de 18 min
    this.sampleRate = baseDurSec > 260 ? 16000 : 22050;
    // Plafond de sécurité 18 min pour éviter toute saturation mémoire mobile
    const cappedSec = Math.min(1140, baseDurSec + 0.6);
    this.totalSamples = Math.max(this.sampleRate, Math.ceil(cappedSec * this.sampleRate));

    this.voiceSliders.clear();
    for (const t of this.tracks) this.voiceSliders.set(t.id, 100);

    // Pré-rendu doux en arrière-plan afin que l'élément <audio> soit déjà prêt (readyState=4)
    // au moment exact du toucher « Lecture » sur iPhone (latence 0 ms, déverrouillage garanti).
    if (this._prewarmTimer) clearTimeout(this._prewarmTimer);
    this._prewarmTimer = setTimeout(() => {
      this._prewarmTimer = null;
      if (!this.tracks.length || this.isPlaying) return;
      try {
        const a = this.ensureAudioElements();
        const url = this.buildMixedBlobUrl();
        this._swappingSrc = true;
        a.src = url;
        a.loop = this.loopEnabled;
        a.playbackRate = this.tempoMultiplier;
        a.load();
        this._swappingSrc = false;
      } catch {
        this._swappingSrc = false;
      }
    }, 60);
  }

  ensureVoiceStems() {
    if (this.stemsRendered) return;
    const sr = this.sampleRate;
    const secPerBeat = 60 / this.baseTempo;
    const totalLen = this.totalSamples;

    for (const tr of this.tracks) {
      const buf = new Float32Array(totalLen);
      for (let ni = 0; ni < tr.notes.length; ni++) {
        const [nb, ndur, midi] = tr.notes[ni];
        if (!midi || midi < 24 || midi > 108) continue;
        const startSec = Math.max(0, nb * secPerBeat);
        const durSec = Math.max(0.06, Math.min(12.0, ndur * secPerBeat));
        const s0 = Math.floor(startSec * sr);
        if (s0 >= totalLen) continue;
        // Légère résonance legato de cathédrale (+35 ms)
        const noteLen = Math.min(totalLen - s0, Math.max(16, Math.floor((durSec + 0.035) * sr)));
        const freq = midiToFreq(midi);
        const phaseInc = (freq * WT_SIZE) / sr;
        const att = Math.max(8, Math.min(Math.floor(0.028 * sr), Math.floor(noteLen * 0.25)));
        const rel = Math.max(12, Math.min(Math.floor(0.085 * sr), Math.floor(noteLen * 0.35)));
        const relStart = noteLen - rel;

        let phase = 0;
        for (let k = 0; k < noteLen; k++) {
          let env = 0.90;
          if (k < att) env = 0.90 * (k / att);
          else if (k >= relStart) env = 0.90 * ((noteLen - k) / rel);
          buf[s0 + k] += CHORAL_WAVETABLE[phase & WT_MASK] * env;
          phase += phaseInc;
        }
      }
      this.voiceStems.set(tr.id, buf);
    }
    this.stemsRendered = true;
  }

  buildMixedBlobUrl() {
    this.ensureVoiceStems();
    const n = this.totalSamples;
    const pcm = new Int16Array(n);
    const activeStems = [];
    for (const tr of this.tracks) {
      const pct = this.voiceSliders.get(tr.id) ?? 100;
      const g = sliderPctToGain(pct);
      const stem = this.voiceStems.get(tr.id);
      if (stem && g > 0.0001) {
        activeStems.push([stem, g]);
      }
    }

    // Normalisation douce fidèle à la loi perceptuelle en dB (sans compresser les bas niveaux)
    const normScale = 0.72 / Math.sqrt(Math.max(1, this.tracks.length));
    const stemCount = activeStems.length;

    if (stemCount > 0) {
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < stemCount; j++) {
          sum += activeStems[j][0][i] * activeStems[j][1];
        }
        const scaled = sum * normScale;
        // Protection douce uniquement au-delà de 0,85 pour préserver 100 % la courbe logarithmique
        const shaped = Math.abs(scaled) <= 0.85
          ? scaled
          : Math.sign(scaled) * (0.85 + 0.12 * Math.tanh((Math.abs(scaled) - 0.85) * 3));
        pcm[i] = Math.max(-32767, Math.min(32767, Math.round(shaped * 32767)));
      }
    }

    const blob = encodeMonoWavBlob(pcm, this.sampleRate);
    const prevUrl = this.currentBlobUrl;
    this.currentBlobUrl = URL.createObjectURL(blob);
    this.mixDirty = false;
    if (prevUrl) {
      setTimeout(() => { try { URL.revokeObjectURL(prevUrl); } catch {} }, 1500);
    }
    return this.currentBlobUrl;
  }

  /**
   * Définit le volume d'une voix à partir d'une valeur de curseur 0..100 (ou 0..1 rétrocompatible)
   * en appliquant la courbe perceptuelle équilibrée.
   */
  setVoiceSlider(voiceId, sliderPct, { immediate = false } = {}) {
    const pct = Math.max(0, Math.min(100, Number(sliderPct)));
    this.voiceSliders.set(voiceId, pct);
    this.mixDirty = true;
    if (this.isPlaying) {
      this.scheduleRemix(immediate);
    }
  }

  setVoiceVolume(voiceId, vol01) {
    // Rétrocompatibilité : convertit 0..1 en pourcentage 0..100
    const pct = Math.max(0, Math.min(100, Number(vol01) * 100));
    this.setVoiceSlider(voiceId, pct);
  }

  setAllVoiceSliders(mapObj, { immediate = true } = {}) {
    for (const [id, pct] of Object.entries(mapObj)) {
      this.voiceSliders.set(id, Math.max(0, Math.min(100, Number(pct))));
    }
    this.mixDirty = true;
    if (this.isPlaying) {
      this.scheduleRemix(immediate);
    }
  }

  setAllVolumes(mapObj) {
    const pctMap = {};
    for (const [id, val] of Object.entries(mapObj)) {
      pctMap[id] = Number(val) <= 1 ? Number(val) * 100 : Number(val);
    }
    this.setAllVoiceSliders(pctMap, { immediate: true });
  }

  scheduleRemix(immediate = false) {
    if (this.remixTimer) { clearTimeout(this.remixTimer); this.remixTimer = null; }
    if (immediate) {
      this.applyLiveRemix();
    } else {
      this.remixTimer = setTimeout(() => {
        this.remixTimer = null;
        this.applyLiveRemix();
      }, 95);
    }
  }

  applyLiveRemix() {
    if (!this.audioEl || !this.isPlaying || !this.mixDirty) return;
    const a = this.audioEl;
    const resumeSec = Number.isFinite(a.currentTime) ? a.currentTime : 0;
    const url = this.buildMixedBlobUrl();
    this._swappingSrc = true;
    a.src = url;
    a.loop = this.loopEnabled;
    a.playbackRate = this.tempoMultiplier;
    const resumeAtPos = () => {
      if (!this.isPlaying) {
        this._swappingSrc = false;
        return;
      }
      try {
        const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : resumeSec + 1;
        a.currentTime = Math.max(0, Math.min(resumeSec, Math.max(0, dur - 0.05)));
      } catch {}
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      setTimeout(() => { this._swappingSrc = false; }, 120);
    };
    if (a.readyState >= 1) {
      resumeAtPos();
    } else {
      a.addEventListener('loadedmetadata', resumeAtPos, { once: true });
      a.load();
    }
  }

  setTempoMultiplier(mult) {
    this.tempoMultiplier = Math.max(0.55, Math.min(1.35, Number(mult) || 1.0));
    if (this.audioEl) {
      this.audioEl.preservesPitch = true;
      this.audioEl.webkitPreservesPitch = true;
      this.audioEl.playbackRate = this.tempoMultiplier;
      this.updateMediaSessionPosition();
    }
  }

  setLoop(enabled, startBeat = 0, endBeat = null) {
    this.loopEnabled = Boolean(enabled);
    this.loopStartBeat = Math.max(0, Number(startBeat) || 0);
    this.loopEndBeat = endBeat && endBeat > this.loopStartBeat ? Math.min(this.totalBeats, endBeat) : this.totalBeats;
    if (this.audioEl) {
      this.audioEl.loop = this.loopEnabled;
    }
  }

  playPitchReference(midi) {
    try {
      this.ensureAudioElements();
      const blob = synthesizePitchWavBlob(midi, 1.35, 22050);
      const prev = this.pitchBlobUrl;
      this.pitchBlobUrl = URL.createObjectURL(blob);
      this.pitchEl.src = this.pitchBlobUrl;
      this.pitchEl.currentTime = 0;
      const p = this.pitchEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      if (prev) setTimeout(() => { try { URL.revokeObjectURL(prev); } catch {} }, 2500);
    } catch {
      // Ignoré
    }
  }

  setupMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const iconUrl = new URL('./icons/icon-512.png', window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.mediaInfo.title || 'Chant sacré',
        artist: this.mediaInfo.artist || 'Ma prière quotidienne',
        album: 'Ma prière quotidienne — Chants sacrés',
        artwork: [
          { src: iconUrl, sizes: '512x512', type: 'image/png' }
        ]
      });
      const safeSet = (action, fn) => {
        try { navigator.mediaSession.setActionHandler(action, fn); } catch {}
      };
      safeSet('play', () => this.play());
      safeSet('pause', () => this.pause());
      safeSet('stop', () => this.stop());
      safeSet('seekbackward', (d) => {
        const stepSec = d?.seekOffset || 10;
        const curSec = this.audioEl ? this.audioEl.currentTime : 0;
        this.seek(Math.max(0, (curSec - stepSec) * (this.baseTempo / 60)));
      });
      safeSet('seekforward', (d) => {
        const stepSec = d?.seekOffset || 10;
        const curSec = this.audioEl ? this.audioEl.currentTime : 0;
        this.seek((curSec + stepSec) * (this.baseTempo / 60));
      });
      safeSet('seekto', (d) => {
        if (d && typeof d.seekTime === 'number') {
          this.seek(d.seekTime * (this.baseTempo / 60));
        }
      });
    } catch {
      // Ignoré
    }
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
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !this.audioEl) return;
      const dur = Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0
        ? this.audioEl.duration
        : (this.totalBeats * 60) / this.baseTempo;
      const pos = Math.max(0, Math.min(dur, this.audioEl.currentTime || 0));
      if (typeof navigator.mediaSession.setPositionState === 'function') {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: this.tempoMultiplier,
          position: pos
        });
      }
    } catch {}
  }

  getLiveBeat() {
    if (this.audioEl && this.currentBlobUrl) {
      const tSec = Number(this.audioEl.currentTime) || 0;
      return Math.max(0, Math.min(this.totalBeats, tSec * (this.baseTempo / 60)));
    }
    return this.currentBeat;
  }

  startVisualLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    let lastProgAt = 0;
    const step = (ts) => {
      if (!this.isPlaying) return;
      let liveB = this.getLiveBeat();
      if (this.loopEnabled && this.loopEndBeat < this.totalBeats - 0.1 && liveB >= this.loopEndBeat) {
        this.seek(this.loopStartBeat);
        liveB = this.loopStartBeat;
      }
      this.currentBeat = liveB;
      this.onVisualFrame?.(liveB, true);
      if (ts - lastProgAt >= 120) {
        lastProgAt = ts;
        this.onProgress?.(liveB, this.totalBeats);
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  play() {
    if (!this.tracks.length) return;
    if (this._prewarmTimer) { clearTimeout(this._prewarmTimer); this._prewarmTimer = null; }
    const a = this.ensureAudioElements();
    if (this.currentBeat >= this.totalBeats - 0.05) {
      this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    }

    const needSrc = this.mixDirty || !this.currentBlobUrl || a.src !== this.currentBlobUrl;
    if (needSrc) {
      const url = this.buildMixedBlobUrl();
      this._swappingSrc = true;
      a.src = url;
    }
    a.loop = this.loopEnabled;
    a.preservesPitch = true;
    a.webkitPreservesPitch = true;
    a.playbackRate = this.tempoMultiplier;

    const targetSec = Math.max(0, (this.currentBeat * 60) / this.baseTempo);
    const applySeek = () => {
      try {
        if (Math.abs((a.currentTime || 0) - targetSec) > 0.08) {
          a.currentTime = targetSec;
        }
      } catch {}
    };
    if (a.readyState >= 1) applySeek();
    else a.addEventListener('loadedmetadata', applySeek, { once: true });

    this.setupMediaSession();
    this.isPlaying = true;
    this.onStateChange?.(true);

    // Appel synchrone DANS le geste utilisateur (indispensable sur iOS Safari & PWA)
    const playPromise = a.play();
    this._swappingSrc = false;
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(() => {
        this.updateMediaSessionState('playing');
      }).catch(() => {
        // Ne pas figer l'état si l'autoplay est bloqué sans geste
        if (a.paused) {
          this.isPlaying = false;
          this.onStateChange?.(false);
        }
      });
    }
    this.startVisualLoop();
  }

  pause() {
    if (this.remixTimer) { clearTimeout(this.remixTimer); this.remixTimer = null; }
    if (this.audioEl) {
      this.currentBeat = this.getLiveBeat();
      try { this.audioEl.pause(); } catch {}
    }
    this.isPlaying = false;
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
    this.onVisualFrame?.(this.currentBeat, false);
    this.onStateChange?.(false);
    this.updateMediaSessionState('paused');
  }

  stop() {
    if (this._prewarmTimer) { clearTimeout(this._prewarmTimer); this._prewarmTimer = null; }
    this.pause();
    this.currentBeat = 0;
    if (this.audioEl) {
      try { this.audioEl.currentTime = 0; } catch {}
    }
    this.onProgress?.(0, this.totalBeats);
    this.onVisualFrame?.(0, false);
    this.updateMediaSessionState('none');
  }

  seek(beat) {
    const b = Math.max(0, Math.min(this.totalBeats, Number(beat) || 0));
    this.currentBeat = b;
    if (this.audioEl && this.currentBlobUrl) {
      const targetSec = (b * 60) / this.baseTempo;
      try {
        if (this.audioEl.readyState >= 1) {
          this.audioEl.currentTime = targetSec;
        } else {
          this.audioEl.addEventListener('loadedmetadata', () => {
            try { this.audioEl.currentTime = targetSec; } catch {}
          }, { once: true });
        }
      } catch {}
    }
    this.onProgress?.(b, this.totalBeats);
    this.onVisualFrame?.(b, this.isPlaying);
    this.updateMediaSessionPosition();
  }
}
