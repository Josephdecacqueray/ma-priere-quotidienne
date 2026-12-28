/* =========================================================
   PARTAGE & EXPORT DE PRIÈRES (PDF + LIEN DIRECT SUR LE SITE)
   - Permet de partager 1 ou plusieurs prières :
     1) En PDF soigné (téléchargement ou partage natif iOS/Android)
     2) Par lien direct vers le site (#share=z:... compressé deflate-raw)
   - À l'ouverture d'un lien partagé : lecture immédiate sur le site,
     téléchargement PDF ou ajout en 1 clic dans son propre Carnet.
   ========================================================= */

import { generatePrayersPdfBlob, buildPdfFileName } from './prayer-pdf.js';
import { L, t } from './i18n.js';

function bytesToBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u) {
  const norm = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressUtf8(str) {
  const rawBytes = new TextEncoder().encode(str);
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `z:${bytesToBase64Url(new Uint8Array(buf))}`;
    } catch {
      // Fallback non compressé
    }
  }
  return `u:${bytesToBase64Url(rawBytes)}`;
}

async function decompressUtf8(token) {
  const s = String(token || '').trim();
  if (!s || s.length > 60000) {
    throw new Error(L(
      'Lien de partage trop volumineux ou vide.',
      'Share link is empty or too large.',
      'El enlace compartido está vacío o es demasiado grande.'
    ));
  }
  if (s.startsWith('z:')) {
    const bytes = base64UrlToBytes(s.slice(2));
    if (typeof DecompressionStream !== 'function') {
      throw new Error(L(
        'Navigateur trop ancien pour décompresser ce lien.',
        'Your browser is too old to open this compressed link.',
        'Tu navegador es demasiado antiguo para descomprimir este enlace.'
      ));
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const writePromise = writer.write(bytes).then(() => writer.close()).catch(() => {});
    const reader = ds.readable.getReader();
    const MAX_BYTES = 150000;
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
          total += value.byteLength;
          if (total > MAX_BYTES) {
            try { await reader.cancel(); } catch {}
            try { await writer.abort(); } catch {}
            throw new Error(L(
              'Contenu partagé trop volumineux.',
              'Shared content is too large.',
              'El contenido compartido es demasiado grande.'
            ));
          }
          chunks.push(value);
        }
      }
    } finally {
      await writePromise;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return new TextDecoder().decode(merged);
  }
  if (s.startsWith('u:')) {
    const bytes = base64UrlToBytes(s.slice(2));
    if (bytes.byteLength > 150000) {
      throw new Error(L(
        'Contenu partagé trop volumineux.',
        'Shared content is too large.',
        'El contenido compartido es demasiado grande.'
      ));
    }
    return new TextDecoder().decode(bytes);
  }
  throw new Error(L(
    'Format de lien de partage non reconnu.',
    'Unrecognized share link format.',
    'Formato de enlace compartido no reconocido.'
  ));
}

function normalizeShareablePrayer(p) {
  return {
    t: String(p?.title || L('Prière', 'Prayer', 'Oración')).slice(0, 180).trim(),
    c: String(p?.content || '').slice(0, 30000),
    ...(p?.author ? { a: String(p.author).slice(0, 140) } : {}),
    ...(p?.subtitle ? { s: String(p.subtitle).slice(0, 180) } : {}),
    ...(p?.folder ? { f: String(p.folder).slice(0, 60) } : {})
  };
}

export async function buildSharePrayerUrl(prayers) {
  const clean = (Array.isArray(prayers) ? prayers : [prayers])
    .filter((p) => p && (p.content || p.title))
    .slice(0, 20)
    .map(normalizeShareablePrayer);
  if (clean.length === 0) {
    throw new Error(L(
      'Seules les prières texte peuvent être partagées par lien.',
      'Only text prayers can be shared via link.',
      'Solo las oraciones de texto pueden compartirse mediante enlace.'
    ));
  }
  const payload = JSON.stringify({ v: 1, p: clean });
  const encoded = await compressUtf8(payload);
  if (encoded.length > 60000) {
    throw new Error(L(
      'Ce partage est trop volumineux pour un lien URL. Sélectionnez moins de prières ou exportez en PDF.',
      'This share is too large for a URL link. Select fewer prayers or export as PDF.',
      'Este enlace es demasiado grande. Selecciona menos oraciones o exporta en PDF.'
    ));
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#share=${encoded}`;
}

export async function parseSharedPrayersFromLocation() {
  const hash = window.location.hash || '';
  const qs = new URLSearchParams(window.location.search || '');
  let token = '';
  if (hash.startsWith('#share=')) {
    try {
      token = decodeURIComponent(hash.slice('#share='.length));
    } catch {
      throw new Error(L(
        'Ce lien de partage est incomplet ou endommagé.',
        'This shared link is incomplete or damaged.',
        'Este enlace compartido está incompleto o dañado.'
      ));
    }
  } else if (qs.get('share')) {
    token = qs.get('share');
  }
  if (!token) return null;

  let parsed;
  try {
    const jsonStr = await decompressUtf8(token);
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error(L(
      'Impossible de lire ce lien de partage (lien tronqué ou corrompu).',
      'Unable to read this shared link (truncated or corrupted).',
      'No se pudo leer este enlace compartido (truncado o dañado).'
    ));
  }
  const validItems = Array.isArray(parsed?.p)
    ? parsed.p.filter((item) => item && typeof item === 'object')
    : [];
  if (validItems.length === 0) {
    throw new Error(L(
      'Aucune prière valide dans ce lien.',
      'No valid prayer found in this link.',
      'No hay ninguna oración válida en este enlace.'
    ));
  }
  return validItems.slice(0, 20).map((item) => ({
    title: String(item.t || t('share.readerTitle')).slice(0, 180),
    content: String(item.c || '').slice(0, 30000),
    author: String(item.a || '').slice(0, 140),
    subtitle: String(item.s || '').slice(0, 180),
    folder: String(item.f || '').slice(0, 60)
  }));
}

export function triggerBlobDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportPrayersToPdf(prayers, { shareIfSupported = false, showToast = null } = {}) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  const textOnes = list.filter((p) => !p.type || p.type === 'text');
  if (textOnes.length === 0) {
    showToast?.(L(
      'Seules les prières texte peuvent être exportées en PDF formaté.',
      'Only text prayers can be exported as a formatted PDF.',
      'Solo las oraciones de texto pueden exportarse en PDF con formato.'
    ));
    return false;
  }
  const blob = generatePrayersPdfBlob(textOnes);
  const fileName = buildPdfFileName(textOnes);

  if (shareIfSupported && navigator.share && typeof File === 'function') {
    try {
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: textOnes.length === 1
            ? textOnes[0].title
            : L(`${textOnes.length} prières`, `${textOnes.length} prayers`, `${textOnes.length} oraciones`),
          files: [file]
        });
        return true;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }

  triggerBlobDownload(blob, fileName);
  showToast?.(L(
    `PDF téléchargé : ${fileName}`,
    `PDF downloaded: ${fileName}`,
    `PDF descargado: ${fileName}`
  ));
  return true;
}

export function renderSharePrayerSheet({ container, titleEl, prayers, showToast, onClose }) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  const textList = list.filter((p) => !p.type || p.type === 'text');
  if (titleEl) {
    titleEl.textContent = list.length > 1
      ? L(`Partager ${list.length} prières`, `Share ${list.length} prayers`, `Compartir ${list.length} oraciones`)
      : t('share.sheetTitle');
  }
  container.replaceChildren();

  const summary = document.createElement('div');
  summary.className = 'info-block';
  const h3 = document.createElement('h3');
  h3.textContent = list.length === 1
    ? (list[0].title || L('Prière', 'Prayer', 'Oración'))
    : L(`${list.length} prières sélectionnées`, `${list.length} prayers selected`, `${list.length} oraciones seleccionadas`);
  const p = document.createElement('p');
  p.className = 'field-help';
  if (textList.length < list.length) {
    p.textContent = L(
      `${textList.length} prière(s) texte prête(s) pour l’export PDF et le partage par lien (les fichiers PDF/photo déjà importés ne sont pas inclus dans un lien web).`,
      `${textList.length} text prayer(s) ready for PDF export and link sharing (imported PDF/photo files are not included in a web link).`,
      `${textList.length} oración(es) de texto lista(s) para exportar en PDF y compartir por enlace (los archivos PDF/foto importados no se incluyen en un enlace web).`
    );
  } else {
    p.textContent = L(
      'Votre destinataire pourra lire ces prières en PDF soigné ou les ouvrir directement sur le site et les ajouter à son carnet.',
      'Your recipient can read these prayers as a clean PDF or open them directly on the site and save them to their notebook.',
      'El destinatario podrá leer estas oraciones en un PDF cuidado o abrirlas directamente en el sitio y guardarlas en su cuaderno.'
    );
  }
  summary.append(h3, p);
  container.appendChild(summary);

  if (textList.length === 0) {
    return;
  }

  // Bloc 1 : Export / Partage PDF
  const pdfBlock = document.createElement('div');
  pdfBlock.className = 'info-block';
  const pdfH = document.createElement('h3');
  pdfH.textContent = L(
    'Format PDF (mise en page soignée)',
    'PDF format (clean print layout)',
    'Formato PDF (diseño cuidado)'
  );
  const pdfDesc = document.createElement('p');
  pdfDesc.className = 'field-help';
  pdfDesc.textContent = L(
    'Crée un beau document A4 imprimable, sans connexion requise.',
    'Creates a clean printable A4 document, completely offline.',
    'Crea un documento A4 imprimible, sin conexión requerida.'
  );
  const pdfStack = document.createElement('div');
  pdfStack.className = 'info-btn-stack';

  const btnDlPdf = document.createElement('button');
  btnDlPdf.type = 'button';
  btnDlPdf.className = 'btn-primary-ios';
  btnDlPdf.textContent = L('Télécharger en PDF', 'Download PDF', 'Descargar en PDF');
  btnDlPdf.addEventListener('click', () => {
    exportPrayersToPdf(textList, { shareIfSupported: false, showToast });
  });
  pdfStack.appendChild(btnDlPdf);

  if (navigator.share) {
    const btnSharePdf = document.createElement('button');
    btnSharePdf.type = 'button';
    btnSharePdf.className = 'btn-secondary-ios';
    btnSharePdf.textContent = L(
      'Envoyer le PDF (WhatsApp, Mail, AirDrop…)',
      'Send PDF (WhatsApp, Mail, AirDrop…)',
      'Enviar PDF (WhatsApp, Correo, AirDrop…)'
    );
    btnSharePdf.addEventListener('click', () => {
      exportPrayersToPdf(textList, { shareIfSupported: true, showToast });
    });
    pdfStack.appendChild(btnSharePdf);
  }
  pdfBlock.append(pdfH, pdfDesc, pdfStack);
  container.appendChild(pdfBlock);

  // Bloc 2 : Lien direct vers le site
  const linkBlock = document.createElement('div');
  linkBlock.className = 'info-block';
  const linkH = document.createElement('h3');
  linkH.textContent = L('Lien direct sur le site', 'Direct web link', 'Enlace directo al sitio');
  const linkDesc = document.createElement('p');
  linkDesc.className = 'field-help';
  const appTitle = t('app.title');
  linkDesc.textContent = L(
    `En ouvrant ce lien, votre destinataire lira directement la prière sur ${appTitle} et pourra l’enregistrer dans son carnet ou en PDF.`,
    `Opening this link lets your recipient read the prayer directly on ${appTitle} and save it to their notebook or as a PDF.`,
    `Al abrir este enlace, el destinatario leerá la oración directamente en ${appTitle} y podrá guardarla en su cuaderno o en PDF.`
  );
  const linkStack = document.createElement('div');
  linkStack.className = 'info-btn-stack';

  const btnCopyLink = document.createElement('button');
  btnCopyLink.type = 'button';
  btnCopyLink.className = 'btn-secondary-ios';
  btnCopyLink.textContent = L('Copier le lien de partage', 'Copy share link', 'Copiar enlace para compartir');
  btnCopyLink.addEventListener('click', async () => {
    try {
      const url = await buildSharePrayerUrl(textList);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast?.(L('Lien de partage copié ✓', 'Share link copied ✓', 'Enlace copiado ✓'));
      } else {
        showToast?.(L(
          'Lien prêt : sélectionnez-le ci-dessous',
          'Link ready: select it below',
          'Enlace listo: selecciónalo abajo'
        ));
      }
      linkPreview.value = url;
      linkPreview.classList.remove('hidden');
    } catch (err) {
      showToast?.(err?.message || L(
        'Impossible de générer le lien.',
        'Unable to generate the share link.',
        'No se pudo generar el enlace.'
      ));
    }
  });

  const btnNativeLink = document.createElement('button');
  btnNativeLink.type = 'button';
  btnNativeLink.className = 'btn-outline-ios';
  btnNativeLink.textContent = L(
    'Partager le lien via une application…',
    'Share link via an app…',
    'Compartir enlace con una aplicación…'
  );
  btnNativeLink.addEventListener('click', async () => {
    try {
      const url = await buildSharePrayerUrl(textList);
      const shareTitle = textList.length === 1
        ? L(`Prière : ${textList[0].title}`, `Prayer: ${textList[0].title}`, `Oración: ${textList[0].title}`)
        : L(`${textList.length} prières partagées`, `${textList.length} shared prayers`, `${textList.length} oraciones compartidas`);
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: `${shareTitle} — ${t('app.title')}`, url });
        onClose?.();
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast?.(L('Lien de partage copié ✓', 'Share link copied ✓', 'Enlace copiado ✓'));
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast?.(L(
          'Impossible de partager le lien.',
          'Unable to share the link.',
          'No se pudo compartir el enlace.'
        ));
      }
    }
  });

  const linkPreview = document.createElement('input');
  linkPreview.type = 'text';
  linkPreview.readOnly = true;
  linkPreview.className = 'ios-input hidden';
  linkPreview.setAttribute('aria-label', L(
    'Lien de partage généré',
    'Generated share link',
    'Enlace compartido generado'
  ));
  linkPreview.addEventListener('focus', () => linkPreview.select());

  linkStack.append(btnCopyLink, btnNativeLink, linkPreview);
  linkBlock.append(linkH, linkDesc, linkStack);
  container.appendChild(linkBlock);
}

export function renderSharedReaderSheet({ container, titleEl, prayers, onImportAll, showToast }) {
  const list = Array.isArray(prayers) ? prayers : [];
  if (titleEl) {
    titleEl.textContent = list.length > 1
      ? L(`${list.length} prières partagées`, `${list.length} shared prayers`, `${list.length} oraciones compartidas`)
      : (list[0]?.title || t('share.readerTitle'));
  }
  container.replaceChildren();

  const actionsBlock = document.createElement('div');
  actionsBlock.className = 'info-block';
  const stack = document.createElement('div');
  stack.className = 'info-btn-stack';

  const btnAdd = document.createElement('button');
  btnAdd.type = 'button';
  btnAdd.className = 'btn-primary-ios';
  btnAdd.textContent = list.length > 1
    ? L(
      `+ Ajouter les ${list.length} prières à mon carnet`,
      `+ Save all ${list.length} prayers to my notebook`,
      `+ Añadir las ${list.length} oraciones a mi cuaderno`
    )
    : L(
      '+ Ajouter cette prière à mon carnet',
      '+ Save this prayer to my notebook',
      '+ Añadir esta oración a mi cuaderno'
    );
  btnAdd.addEventListener('click', async () => {
    if (btnAdd.disabled) return;
    btnAdd.disabled = true;
    try {
      await onImportAll?.(list);
      btnAdd.textContent = list.length > 1
        ? L('Ajoutées au carnet ✓', 'Saved to notebook ✓', 'Añadidas al cuaderno ✓')
        : L('Ajoutée au carnet ✓', 'Saved to notebook ✓', 'Añadida al cuaderno ✓');
    } catch {
      btnAdd.disabled = false;
      showToast?.(L(
        'Impossible d’ajouter au carnet pour le moment.',
        'Unable to save to your notebook right now.',
        'No se pudo añadir al cuaderno en este momento.'
      ));
    }
  });

  const btnPdf = document.createElement('button');
  btnPdf.type = 'button';
  btnPdf.className = 'btn-secondary-ios';
  btnPdf.textContent = L('Télécharger en PDF', 'Download PDF', 'Descargar en PDF');
  btnPdf.addEventListener('click', () => {
    exportPrayersToPdf(list, { shareIfSupported: false, showToast });
  });

  stack.append(btnAdd, btnPdf);
  actionsBlock.appendChild(stack);
  container.appendChild(actionsBlock);

  for (const pr of list) {
    const card = document.createElement('article');
    card.className = 'info-block shared-prayer-card';
    const h = document.createElement('h3');
    h.textContent = pr.title;
    card.appendChild(h);
    if (pr.author || pr.subtitle) {
      const sub = document.createElement('p');
      sub.className = 'field-help';
      sub.textContent = [pr.author, pr.subtitle].filter(Boolean).join(' · ');
      card.appendChild(sub);
    }
    const body = document.createElement('div');
    body.className = 'shared-prayer-body';
    for (const para of String(pr.content || '').split(/\n\s*\n/)) {
      const pEl = document.createElement('p');
      pEl.textContent = para.trim();
      if (pEl.textContent) body.appendChild(pEl);
    }
    card.appendChild(body);
    container.appendChild(card);
  }
}
