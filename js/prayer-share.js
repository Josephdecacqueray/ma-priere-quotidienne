/* =========================================================
   PARTAGE & EXPORT DE PRIÈRES (PDF + LIEN DIRECT SUR LE SITE)
   - Permet de partager 1 ou plusieurs prières :
     1) En PDF soigné (téléchargement ou partage natif iOS/Android)
     2) Par lien direct vers le site (#share=z:... compressé deflate-raw)
   - À l'ouverture d'un lien partagé : lecture immédiate sur le site,
     téléchargement PDF ou ajout en 1 clic dans son propre Carnet.
   ========================================================= */

import { generatePrayersPdfBlob, buildPdfFileName } from './prayer-pdf.js';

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
  if (!s || s.length > 60000) throw new Error('Lien de partage trop volumineux ou vide.');
  if (s.startsWith('z:')) {
    const bytes = base64UrlToBytes(s.slice(2));
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Navigateur trop ancien pour décompresser ce lien.');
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
            throw new Error('Contenu partagé trop volumineux.');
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
    if (bytes.byteLength > 150000) throw new Error('Contenu partagé trop volumineux.');
    return new TextDecoder().decode(bytes);
  }
  throw new Error('Format de lien de partage non reconnu.');
}

function normalizeShareablePrayer(p) {
  return {
    t: String(p?.title || 'Prière').slice(0, 180).trim(),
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
    throw new Error('Seules les prières texte peuvent être partagées par lien.');
  }
  const payload = JSON.stringify({ v: 1, p: clean });
  const encoded = await compressUtf8(payload);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#share=${encoded}`;
}

export async function parseSharedPrayersFromLocation() {
  const hash = window.location.hash || '';
  const qs = new URLSearchParams(window.location.search || '');
  let token = '';
  if (hash.startsWith('#share=')) {
    token = decodeURIComponent(hash.slice('#share='.length));
  } else if (qs.get('share')) {
    token = qs.get('share');
  }
  if (!token) return null;

  const jsonStr = await decompressUtf8(token);
  const parsed = JSON.parse(jsonStr);
  if (!parsed || !Array.isArray(parsed.p) || parsed.p.length === 0) {
    throw new Error('Aucune prière valide dans ce lien.');
  }
  return parsed.p.slice(0, 20).map((item) => ({
    title: String(item.t || 'Prière partagée').slice(0, 180),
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

export async function exportPrayersToPdf(prayers, { shareIfSupported = false, showToast } = {}) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  const textOnes = list.filter((p) => !p.type || p.type === 'text');
  if (textOnes.length === 0) {
    showToast?.('Seules les prières texte peuvent être exportées en PDF formaté.');
    return false;
  }
  const blob = generatePrayersPdfBlob(textOnes);
  const fileName = buildPdfFileName(textOnes);

  if (shareIfSupported && navigator.share && typeof File === 'function') {
    try {
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: textOnes.length === 1 ? textOnes[0].title : `${textOnes.length} prières`,
          files: [file]
        });
        return true;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }

  triggerBlobDownload(blob, fileName);
  showToast?.(`PDF téléchargé : ${fileName}`);
  return true;
}

export function renderSharePrayerSheet({ container, titleEl, prayers, showToast, onClose }) {
  const list = (Array.isArray(prayers) ? prayers : [prayers]).filter(Boolean);
  const textList = list.filter((p) => !p.type || p.type === 'text');
  if (titleEl) {
    titleEl.textContent = list.length > 1
      ? `Partager ${list.length} prières`
      : 'Exporter ou partager';
  }
  container.replaceChildren();

  const summary = document.createElement('div');
  summary.className = 'info-block';
  const h3 = document.createElement('h3');
  h3.textContent = list.length === 1 ? (list[0].title || 'Prière') : `${list.length} prières sélectionnées`;
  const p = document.createElement('p');
  p.className = 'field-help';
  if (textList.length < list.length) {
    p.textContent = `${textList.length} prière(s) texte prête(s) pour l’export PDF et le partage par lien (les fichiers PDF/photo déjà importés ne sont pas inclus dans un lien web).`;
  } else {
    p.textContent = 'Votre destinataire pourra lire ces prières en PDF soigné ou les ouvrir directement sur le site et les ajouter à son carnet.';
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
  pdfH.textContent = 'Format PDF (mise en page soignée)';
  const pdfDesc = document.createElement('p');
  pdfDesc.className = 'field-help';
  pdfDesc.textContent = 'Crée un beau document A4 imprimable, sans connexion requise.';
  const pdfStack = document.createElement('div');
  pdfStack.className = 'info-btn-stack';

  const btnDlPdf = document.createElement('button');
  btnDlPdf.type = 'button';
  btnDlPdf.className = 'btn-primary-ios';
  btnDlPdf.textContent = 'Télécharger en PDF';
  btnDlPdf.addEventListener('click', () => {
    exportPrayersToPdf(textList, { shareIfSupported: false, showToast });
  });
  pdfStack.appendChild(btnDlPdf);

  if (navigator.share) {
    const btnSharePdf = document.createElement('button');
    btnSharePdf.type = 'button';
    btnSharePdf.className = 'btn-secondary-ios';
    btnSharePdf.textContent = 'Envoyer le PDF (WhatsApp, Mail, AirDrop…)';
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
  linkH.textContent = 'Lien direct sur le site';
  const linkDesc = document.createElement('p');
  linkDesc.className = 'field-help';
  linkDesc.textContent = 'En ouvrant ce lien, votre destinataire lira directement la prière sur Ma prière quotidienne et pourra l’enregistrer dans son carnet ou en PDF.';
  const linkStack = document.createElement('div');
  linkStack.className = 'info-btn-stack';

  const btnCopyLink = document.createElement('button');
  btnCopyLink.type = 'button';
  btnCopyLink.className = 'btn-secondary-ios';
  btnCopyLink.textContent = 'Copier le lien de partage';
  btnCopyLink.addEventListener('click', async () => {
    try {
      const url = await buildSharePrayerUrl(textList);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast?.('Lien de partage copié ✓');
      } else {
        showToast?.('Lien prêt : sélectionnez-le ci-dessous');
      }
      linkPreview.value = url;
      linkPreview.classList.remove('hidden');
    } catch (err) {
      showToast?.(err?.message || 'Impossible de générer le lien.');
    }
  });

  const btnNativeLink = document.createElement('button');
  btnNativeLink.type = 'button';
  btnNativeLink.className = 'btn-outline-ios';
  btnNativeLink.textContent = 'Partager le lien via une application…';
  btnNativeLink.addEventListener('click', async () => {
    try {
      const url = await buildSharePrayerUrl(textList);
      const shareTitle = textList.length === 1
        ? `Prière : ${textList[0].title}`
        : `${textList.length} prières partagées`;
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: `${shareTitle} — Ma prière quotidienne`, url });
        onClose?.();
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast?.('Lien de partage copié ✓');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') showToast?.('Impossible de partager le lien.');
    }
  });

  const linkPreview = document.createElement('input');
  linkPreview.type = 'text';
  linkPreview.readOnly = true;
  linkPreview.className = 'ios-input hidden';
  linkPreview.setAttribute('aria-label', 'Lien de partage généré');
  linkPreview.addEventListener('focus', () => linkPreview.select());

  linkStack.append(btnCopyLink, btnNativeLink, linkPreview);
  linkBlock.append(linkH, linkDesc, linkStack);
  container.appendChild(linkBlock);
}

export function renderSharedReaderSheet({ container, titleEl, prayers, onImportAll, showToast }) {
  const list = Array.isArray(prayers) ? prayers : [];
  if (titleEl) {
    titleEl.textContent = list.length > 1
      ? `${list.length} prières partagées`
      : (list[0]?.title || 'Prière partagée');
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
    ? `+ Ajouter les ${list.length} prières à mon carnet`
    : '+ Ajouter cette prière à mon carnet';
  btnAdd.addEventListener('click', async () => {
    if (btnAdd.disabled) return;
    btnAdd.disabled = true;
    try {
      await onImportAll?.(list);
      btnAdd.textContent = 'Ajoutée au carnet ✓';
    } catch {
      btnAdd.disabled = false;
      showToast?.('Impossible d’ajouter au carnet pour le moment.');
    }
  });

  const btnPdf = document.createElement('button');
  btnPdf.type = 'button';
  btnPdf.className = 'btn-secondary-ios';
  btnPdf.textContent = 'Télécharger en PDF';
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
