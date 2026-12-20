/* =========================================================
   GÉNÉRATEUR PDF 1.4 PUR JAVASCRIPT (100 % HORS CONNEXION)
   - Zéro dépendance externe, 100 % compatible CSP stricte
   - Mise en page éditoriale A4 soignée (accents français WinAnsi)
   - Gère 1 prière ou plusieurs prières dans un seul PDF multipage
   ========================================================= */

import { L, t, getLocaleCode } from './i18n.js';

const WINANSI_MAP = new Map([
  [0x20AC, 0x80], // €
  [0x201A, 0x82], // ‚
  [0x0192, 0x83], // ƒ
  [0x201E, 0x84], // „
  [0x2026, 0x85], // …
  [0x2020, 0x86], // †
  [0x2021, 0x87], // ‡
  [0x02C6, 0x88], // ˆ
  [0x2030, 0x89], // ‰
  [0x0160, 0x8A], // Š
  [0x2039, 0x8B], // ‹
  [0x0152, 0x8C], // Œ
  [0x017D, 0x8E], // Ž
  [0x2018, 0x91], // ‘
  [0x2019, 0x92], // ’
  [0x201C, 0x93], // “
  [0x201D, 0x94], // ”
  [0x2022, 0x95], // •
  [0x2013, 0x96], // –
  [0x2014, 0x97], // —
  [0x02DC, 0x98], // ˜
  [0x2122, 0x99], // ™
  [0x0161, 0x9A], // š
  [0x203A, 0x9B], // ›
  [0x0153, 0x9C], // œ
  [0x017E, 0x9E], // ž
  [0x0178, 0x9F]  // Ÿ
]);

function encodePdfText(str) {
  let out = '';
  const clean = String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00A0|\u202F|\u2009/g, ' ')
    .replace(/℣\.?/g, 'V/.')
    .replace(/℟\.?/g, 'R/.')
    .replace(/[✝✟✠]/g, '+')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/−/g, '-');
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i);
    let byte = 0x3F; // '?'
    if (code >= 0x20 && code <= 0x7E) {
      byte = code;
    } else if (code >= 0xA0 && code <= 0xFF) {
      byte = code;
    } else if (WINANSI_MAP.has(code)) {
      byte = WINANSI_MAP.get(code);
    } else if (code === 0x09) {
      byte = 0x20;
    } else {
      continue;
    }
    if (byte === 0x28 || byte === 0x29 || byte === 0x5C) {
      out += `\\${String.fromCharCode(byte)}`;
    } else if (byte >= 0x20 && byte <= 0x7E) {
      out += String.fromCharCode(byte);
    } else {
      out += `\\${byte.toString(8).padStart(3, '0')}`;
    }
  }
  return out;
}

function estimateCharWidth(ch, fontSize, isBold) {
  const narrow = 'ijlI1.,;:!\'’‘|()[] ';
  const wide = 'mwMWŒœÆæ@#%';
  let factor = 0.48;
  if (narrow.includes(ch)) factor = 0.27;
  else if (wide.includes(ch)) factor = 0.72;
  else if (ch >= 'A' && ch <= 'Z') factor = 0.62;
  return fontSize * factor * (isBold ? 1.06 : 1.0);
}

function estimateTextWidth(str, fontSize, isBold) {
  let w = 0;
  for (const ch of String(str || '')) {
    w += estimateCharWidth(ch, fontSize, isBold);
  }
  return w;
}

function breakLongToken(word, maxWidthPt, fontSize, isBold) {
  const parts = [];
  let chunk = '';
  for (const ch of word) {
    if (chunk && estimateTextWidth(chunk + ch, fontSize, isBold) > maxWidthPt) {
      parts.push(chunk);
      chunk = ch;
    } else {
      chunk += ch;
    }
  }
  if (chunk) parts.push(chunk);
  return parts.length ? parts : [word];
}

function wrapLine(text, maxWidthPt, fontSize, isBold = false) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [''];
  const rawWords = trimmed.split(/\s+/);
  const words = [];
  for (const w of rawWords) {
    if (estimateTextWidth(w, fontSize, isBold) > maxWidthPt) {
      words.push(...breakLongToken(w, maxWidthPt, fontSize, isBold));
    } else {
      words.push(w);
    }
  }
  const lines = [];
  let cur = '';
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word;
    if (estimateTextWidth(candidate, fontSize, isBold) <= maxWidthPt || !cur) {
      cur = candidate;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Génère un Blob PDF A4 soigné pour une ou plusieurs prières.
 * @param {Array<{title: string, content: string, subtitle?: string, author?: string, folder?: string}>} prayers
 */
export function generatePrayersPdfBlob(prayers) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  if (list.length === 0) {
    throw new Error(L('Aucune prière à exporter.', 'No prayer to export.', 'No hay ninguna oración para exportar.'));
  }

  const PAGE_W = 595.28; // A4 pt
  const PAGE_H = 841.89;
  const MARGIN_X = 62;
  const MARGIN_TOP = 68;
  const MARGIN_BOTTOM = 64;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;

  const pages = [];
  let cmds = [];
  let y = PAGE_H - MARGIN_TOP;

  const startNewPage = () => {
    if (cmds.length > 0) pages.push(cmds);
    cmds = [];
    y = PAGE_H - MARGIN_TOP;
  };

  const ensureSpace = (neededPt) => {
    if (y - neededPt < MARGIN_BOTTOM) {
      startNewPage();
    }
  };

  const drawText = (text, x, yPos, { font = 'F1', size = 11.5, rgb = '0.12 0.14 0.18' } = {}) => {
    cmds.push(`BT ${rgb} rg /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${encodePdfText(text)}) Tj ET`);
  };

  const drawRule = (yPos, rgb = '0.62 0.14 0.22', width = 0.8) => {
    cmds.push(`q ${rgb} RG ${width} w ${MARGIN_X} ${yPos.toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${yPos.toFixed(2)} l S Q`);
  };

  list.forEach((prayer, idx) => {
    if (idx > 0) {
      // Séparer nettement chaque prière (saut de page si moins de 38 % de page disponible)
      if (y < PAGE_H * 0.42) {
        startNewPage();
      } else {
        y -= 18;
        drawRule(y, '0.78 0.72 0.62', 0.6);
        y -= 26;
      }
    }

    const title = String(prayer.title || L('Prière sans titre', 'Untitled Prayer', 'Oración sin título')).trim();
    const metaParts = [];
    if (prayer.author) metaParts.push(prayer.author);
    if (prayer.subtitle) metaParts.push(prayer.subtitle);
    else if (prayer.folder) {
      metaParts.push(L(`Dossier : ${prayer.folder}`, `Folder: ${prayer.folder}`, `Carpeta: ${prayer.folder}`));
    }
    const metaLine = metaParts.join(' · ');

    // Titre principal
    const titleLines = wrapLine(title, CONTENT_W, 17, true);
    ensureSpace(titleLines.length * 22 + 30);
    for (const tl of titleLines) {
      drawText(tl, MARGIN_X, y, { font: 'F2', size: 17, rgb: '0.09 0.13 0.24' });
      y -= 22;
    }

    // Sous-titre / auteur
    if (metaLine) {
      const subLines = wrapLine(metaLine, CONTENT_W, 10, false);
      for (const sl of subLines) {
        ensureSpace(14);
        drawText(sl, MARGIN_X, y, { font: 'F3', size: 10, rgb: '0.42 0.44 0.49' });
        y -= 14;
      }
    }

    y -= 4;
    drawRule(y, '0.62 0.16 0.24', 0.9);
    y -= 20;

    // Corps de la prière
    const rawLines = String(prayer.content || '').replace(/\r\n/g, '\n').split('\n');
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        y -= 8;
        continue;
      }

      if (trimmed.startsWith('### ')) {
        const txt = trimmed.slice(4).trim();
        const wrapped = wrapLine(txt, CONTENT_W, 11.5, true);
        ensureSpace(wrapped.length * 16 + 10);
        y -= 4;
        for (const l of wrapped) {
          drawText(l, MARGIN_X, y, { font: 'F3', size: 11.5, rgb: '0.18 0.42 0.28' });
          y -= 16;
        }
        continue;
      }

      if (trimmed.startsWith('## ')) {
        const txt = trimmed.slice(3).trim();
        const wrapped = wrapLine(txt, CONTENT_W, 12.5, true);
        ensureSpace(wrapped.length * 17 + 14);
        y -= 6;
        for (const l of wrapped) {
          drawText(l, MARGIN_X, y, { font: 'F2', size: 12.5, rgb: '0.16 0.39 0.27' });
          y -= 17;
        }
        continue;
      }

      if (trimmed.startsWith('# ')) {
        const txt = trimmed.slice(2).trim();
        const wrapped = wrapLine(txt, CONTENT_W, 13.5, true);
        ensureSpace(wrapped.length * 19 + 16);
        y -= 10;
        for (const l of wrapped) {
          drawText(l, MARGIN_X, y, { font: 'F2', size: 13.5, rgb: '0.58 0.15 0.20' });
          y -= 19;
        }
        continue;
      }

      const wrapped = wrapLine(trimmed, CONTENT_W, 11.5, false);
      for (const l of wrapped) {
        ensureSpace(17);
        drawText(l, MARGIN_X, y, { font: 'F1', size: 11.5, rgb: '0.14 0.16 0.20' });
        y -= 16.5;
      }
      y -= 3;
    }
  });

  if (cmds.length > 0 || pages.length === 0) {
    pages.push(cmds);
  }

  // Ajouter pied de page discret et pagination sur chaque page
  const totalPages = pages.length;
  const dateStr = new Date().toLocaleDateString(getLocaleCode(), { day: 'numeric', month: 'long', year: 'numeric' });
  const footerLeft = `${t('app.title')} · ${dateStr}`;
  pages.forEach((pCmds, idx) => {
    pCmds.push(`q 0.82 0.78 0.72 RG 0.5 w ${MARGIN_X} 44 m ${(PAGE_W - MARGIN_X).toFixed(2)} 44 l S Q`);
    pCmds.push(
      `BT 0.48 0.50 0.54 rg /F4 8.5 Tf 1 0 0 1 ${MARGIN_X} 30 Tm (${encodePdfText(footerLeft)}) Tj ET`
    );
    const pgTxt = L(`Page ${idx + 1} / ${totalPages}`, `Page ${idx + 1} / ${totalPages}`, `Página ${idx + 1} / ${totalPages}`);
    const pgW = estimateTextWidth(pgTxt, 8.5, false);
    pCmds.push(
      `BT 0.48 0.50 0.54 rg /F4 8.5 Tf 1 0 0 1 ${(PAGE_W - MARGIN_X - pgW).toFixed(2)} 30 Tm (${encodePdfText(pgTxt)}) Tj ET`
    );
  });

  // Assemblage PDF 1.4 binaire propre
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const f1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const f2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>');
  const f3 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>');
  const f4 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const pageObjNums = [];
  const pagesObjPlaceholder = addObj(''); // Rempli après création des pages

  for (const pCmds of pages) {
    const stream = pCmds.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjPlaceholder} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
      `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R >> >> ` +
      `/Contents ${contentId} 0 R >>`
    );
    pageObjNums.push(pageId);
  }

  objects[pagesObjPlaceholder - 1] =
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesObjPlaceholder} 0 R >>`);

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xFF;
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

export function buildPdfFileName(prayers) {
  const list = Array.isArray(prayers) ? prayers : [prayers];
  const defaultWord = L('priere', 'prayer', 'oracion');
  const base = list.length === 1
    ? (list[0]?.title || defaultWord)
    : L(`recueil-${list.length}-prieres`, `collection-${list.length}-prayers`, `coleccion-${list.length}-oraciones`);
  const slug = String(base)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || defaultWord;
  return `${slug}.pdf`;
}
