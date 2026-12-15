let workerConfigured = false;
let pdfLibPromise = null;
let activePdfDoc = null;
let activeLoadingTask = null;
const activeRenderTasks = new Set();
let activeRenderToken = 0;
let activePageObserver = null;
let activeScrollCleanup = null;

export const MAX_PDF_BYTES = 30 * 1024 * 1024; // 30 Mo max pour préserver la RAM mobile (iOS Safari / Android)
const EAGER_PAGES_COUNT = 3;

function loadPdfJsModule() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfLibPromise) return pdfLibPromise;

  pdfLibPromise = import('../vendor/pdf.min.js')
    .then((mod) => {
      const lib = mod?.default?.getDocument ? mod.default : mod;
      if (!lib || typeof lib.getDocument !== 'function') {
        pdfLibPromise = null;
        throw new Error('Le lecteur PDF ne s’est pas initialisé correctement.');
      }
      return lib;
    })
    .catch((err) => {
      pdfLibPromise = null;
      throw new Error(err?.message || 'Impossible de charger le module PDF hors-ligne.');
    });

  return pdfLibPromise;
}

async function ensurePdfJs() {
  const lib = await loadPdfJsModule();
  if (!workerConfigured) {
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.js', import.meta.url).toString();
    workerConfigured = true;
  }
  return lib;
}

function zeroOutCanvas(canvas) {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignoré
  }
}

/**
 * Libère proprement la mémoire Safari iPhone / Android (observateur, PDFDocumentProxy et bitmaps canvas).
 */
export function releasePdfResources(containerEl) {
  activeRenderToken += 1;

  if (activeScrollCleanup) {
    try {
      activeScrollCleanup();
    } catch {
      // Ignoré
    }
    activeScrollCleanup = null;
  }

  if (activePageObserver) {
    try {
      activePageObserver.disconnect();
    } catch {
      // Ignoré
    }
    activePageObserver = null;
  }

  for (const rt of activeRenderTasks) {
    try { rt.cancel?.(); } catch { /* ignoré */ }
  }
  activeRenderTasks.clear();

  if (activeLoadingTask) {
    const lt = activeLoadingTask;
    activeLoadingTask = null;
    try { lt.destroy?.(); } catch { /* ignoré */ }
  }

  if (activePdfDoc) {
    const doc = activePdfDoc;
    activePdfDoc = null;
    try {
      doc.cleanup?.();
      doc.destroy?.();
    } catch {
      // Ignoré
    }
  }

  if (containerEl) {
    const canvases = containerEl.querySelectorAll('canvas');
    for (const c of canvases) {
      zeroOutCanvas(c);
    }
    containerEl.replaceChildren();
    delete containerEl.dataset.pdfBaseWidth;
  }
}

async function paintPageCanvas(pdf, pageNum, availWidth, safeScale, dpr, myToken) {
  const page = await pdf.getPage(pageNum);
  if (myToken !== activeRenderToken) {
    page.cleanup?.();
    return null;
  }

  const unscaledViewport = page.getViewport({ scale: 1 });
  const baseScale = availWidth / unscaledViewport.width;
  const targetScale = baseScale * safeScale;
  const viewport = page.getViewport({ scale: targetScale });

  const cssWidth = Math.round(viewport.width);
  const cssHeight = Math.round(viewport.height);
  // Plafond mémoire canvas iOS Safari (<= 14 Mpx pour éviter les pages blanches / OOM sur fort zoom)
  const MAX_CANVAS_PIXELS = 14_000_000;
  let safeDpr = dpr;
  const rawPx = viewport.width * viewport.height * safeDpr * safeDpr;
  if (rawPx > MAX_CANVAS_PIXELS) {
    safeDpr = Math.max(0.75, Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height)));
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'pdf-page-canvas';
  canvas.width = Math.max(1, Math.round(viewport.width * safeDpr));
  canvas.height = Math.max(1, Math.round(viewport.height * safeDpr));
  // Ratio d'aspect strictement préservé à tous les niveaux de zoom (aucun max-width limitant)
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  canvas.style.minWidth = `${cssWidth}px`;
  canvas.style.aspectRatio = `${unscaledViewport.width} / ${unscaledViewport.height}`;
  canvas.dataset.expectedRatio = (unscaledViewport.width / unscaledViewport.height).toFixed(4);
  canvas.dataset.pageNum = String(pageNum);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);

  const renderTask = page.render({ canvasContext: ctx, viewport });
  activeRenderTasks.add(renderTask);
  try {
    await renderTask.promise;
  } finally {
    activeRenderTasks.delete(renderTask);
    page.cleanup?.();
  }

  if (myToken !== activeRenderToken) {
    zeroOutCanvas(canvas);
    return null;
  }

  return { canvas, cssWidth, cssHeight, ratio: unscaledViewport.width / unscaledViewport.height };
}

export function scrollToPdfPage(containerEl, pageNum) {
  if (!containerEl) return false;
  const targetNum = Math.max(1, Math.floor(Number(pageNum) || 1));
  const target =
    containerEl.querySelector(`.pdf-page-canvas[data-page-num="${targetNum}"]`) ||
    containerEl.querySelector(`.pdf-page-slot[data-page-num="${targetNum}"]`);
  if (!target) return false;
  target.scrollIntoView({ behavior: 'auto', block: 'start' });
  if (typeof containerEl._pdfForceRenderPage === 'function') {
    containerEl._pdfForceRenderPage(targetNum);
  }
  return true;
}

export async function renderPdfIntoContainer(
  pdfBlob,
  containerEl,
  { scale = 1, initialPage = 1, onPageCount, onCurrentPageChange } = {}
) {
  // Mémoriser la largeur utile de base (viewport du conteneur) avant tout débordement lié au zoom
  const measuredBase = Math.max(
    260,
    Math.min(containerEl.clientWidth || window.innerWidth || 360, window.innerWidth || 720) - 24
  );
  const existingBase = Number(containerEl.dataset.pdfBaseWidth) || 0;
  const availWidth = existingBase > 0 && Math.abs(existingBase - measuredBase) < 120 ? existingBase : measuredBase;

  releasePdfResources(containerEl);
  containerEl.dataset.pdfBaseWidth = String(availWidth);
  const myToken = activeRenderToken;

  if (pdfBlob && pdfBlob.size > MAX_PDF_BYTES * 1.2) {
    const warnP = document.createElement('p');
    warnP.className = 'empty-sub pdf-status-msg';
    warnP.textContent = 'Ce fichier PDF est très volumineux pour un affichage direct en mémoire mobile. Utilisez le bouton « Plein écran » pour l’ouvrir dans le lecteur système.';
    containerEl.replaceChildren(warnP);
    return;
  }

  const loadingP = document.createElement('p');
  loadingP.className = 'empty-sub pdf-status-msg';
  loadingP.textContent = 'Ouverture du document PDF…';
  containerEl.replaceChildren(loadingP);

  const lib = await ensurePdfJs();
  if (myToken !== activeRenderToken) return;

  const data = await pdfBlob.arrayBuffer();
  if (myToken !== activeRenderToken) return;

  // PDF.js 4.10.38 + défense en profondeur : désactive toute évaluation JS et formulaires XFA
  const loadingTask = lib.getDocument({
    data,
    isEvalSupported: false,
    enableXfa: false
  });
  activeLoadingTask = loadingTask;
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } finally {
    if (activeLoadingTask === loadingTask) activeLoadingTask = null;
  }

  if (myToken !== activeRenderToken) {
    pdf.destroy?.();
    return;
  }

  activePdfDoc = pdf;

  if (typeof onPageCount === 'function') {
    onPageCount(pdf.numPages);
  }

  containerEl.replaceChildren();
  const safeScale = Math.max(0.5, Math.min(3, Number(scale) || 1));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  const eagerMax = Math.min(pdf.numPages, EAGER_PAGES_COUNT);
  let fallbackWidth = Math.round(availWidth * safeScale);
  let fallbackHeight = Math.round(fallbackWidth * 1.4142);

  for (let pageNum = 1; pageNum <= eagerMax; pageNum += 1) {
    if (myToken !== activeRenderToken) return;
    const painted = await paintPageCanvas(pdf, pageNum, availWidth, safeScale, dpr, myToken);
    if (!painted || myToken !== activeRenderToken) return;
    if (pageNum === 1) {
      fallbackWidth = painted.cssWidth;
      fallbackHeight = painted.cssHeight;
    }
    containerEl.appendChild(painted.canvas);
  }

  // Suivi discret de la page courante lors du défilement (mémorisation dernière page lue)
  let scrollRaf = 0;
  let lastReportedPage = 0;
  const detectVisiblePage = () => {
    scrollRaf = 0;
    if (myToken !== activeRenderToken || !containerEl.isConnected) return;
    const children = containerEl.querySelectorAll('[data-page-num]');
    if (!children.length) return;
    const focusY = (window.innerHeight || 720) * 0.38;
    let bestPage = 1;
    let bestDist = Infinity;
    for (const child of children) {
      const rect = child.getBoundingClientRect();
      if (rect.top <= focusY && rect.bottom >= focusY) {
        bestPage = Number(child.dataset.pageNum) || 1;
        bestDist = 0;
        break;
      }
      const mid = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(mid - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = Number(child.dataset.pageNum) || 1;
      }
    }
    if (bestPage !== lastReportedPage) {
      lastReportedPage = bestPage;
      onCurrentPageChange?.(bestPage, pdf.numPages);
    }
  };
  const onAnyScroll = () => {
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(detectVisiblePage);
    }
  };
  containerEl.addEventListener('scroll', onAnyScroll, { passive: true });
  window.addEventListener('scroll', onAnyScroll, { passive: true });
  activeScrollCleanup = () => {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    containerEl.removeEventListener('scroll', onAnyScroll);
    window.removeEventListener('scroll', onAnyScroll);
    delete containerEl._pdfForceRenderPage;
  };

  if (pdf.numPages <= eagerMax) {
    if (initialPage > 1 && initialPage <= pdf.numPages) {
      requestAnimationFrame(() => {
        if (myToken !== activeRenderToken) return;
        scrollToPdfPage(containerEl, initialPage);
        onCurrentPageChange?.(initialPage, pdf.numPages);
      });
    } else {
      onCurrentPageChange?.(1, pdf.numPages);
    }
    return;
  }

  // Au-delà de 3 pages : rendu paresseux via IntersectionObserver pour éviter tout crash RAM sur gros missels/livrets
  const slotStates = new Map();
  const canObserve = typeof IntersectionObserver === 'function';

  const renderSlot = async (slot, pageNum) => {
    const st = slotStates.get(pageNum);
    if (!st || st.rendering || st.rendered || myToken !== activeRenderToken) return;
    st.rendering = true;
    try {
      const painted = await paintPageCanvas(pdf, pageNum, availWidth, safeScale, dpr, myToken);
      if (!painted || myToken !== activeRenderToken || !slot.isConnected) return;
      slot.style.width = `${painted.cssWidth}px`;
      slot.style.height = `${painted.cssHeight}px`;
      slot.style.minWidth = `${painted.cssWidth}px`;
      slot.replaceChildren(painted.canvas);
      st.rendered = true;

      // Si le document dépasse 12 pages, libérer les pages très éloignées pour plafonner la mémoire GPU
      if (pdf.numPages > 12) {
        for (const [otherPage, otherSt] of slotStates.entries()) {
          if (otherSt.rendered && Math.abs(otherPage - pageNum) > 6) {
            const oldCanvas = otherSt.slot.querySelector('canvas');
            if (oldCanvas) zeroOutCanvas(oldCanvas);
            otherSt.slot.replaceChildren();
            otherSt.rendered = false;
          }
        }
      }
    } finally {
      st.rendering = false;
    }
  };

  if (canObserve) {
    activePageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pageNum = Number(entry.target.dataset.pageNum);
          if (pageNum > 0) {
            renderSlot(entry.target, pageNum).catch(() => {});
          }
        }
      },
      { root: null, rootMargin: '900px 0px' }
    );
  }

  for (let pageNum = eagerMax + 1; pageNum <= pdf.numPages; pageNum += 1) {
    if (myToken !== activeRenderToken) return;
    const slot = document.createElement('div');
    slot.className = 'pdf-page-slot';
    slot.dataset.pageNum = String(pageNum);
    slot.style.width = `${fallbackWidth}px`;
    slot.style.height = `${fallbackHeight}px`;
    slot.style.minWidth = `${fallbackWidth}px`;
    slot.style.margin = '0 auto';
    slot.style.flexShrink = '0';
    containerEl.appendChild(slot);
    slotStates.set(pageNum, { slot, rendered: false, rendering: false });

    if (activePageObserver) {
      activePageObserver.observe(slot);
    } else {
      await renderSlot(slot, pageNum);
    }
  }

  containerEl._pdfForceRenderPage = (targetPage) => {
    for (let p = Math.max(1, targetPage - 1); p <= Math.min(pdf.numPages, targetPage + 1); p += 1) {
      const st = slotStates.get(p);
      if (st && !st.rendered && !st.rendering) {
        renderSlot(st.slot, p).catch(() => {});
      }
    }
  };

  if (initialPage > 1 && initialPage <= pdf.numPages) {
    requestAnimationFrame(() => {
      if (myToken !== activeRenderToken) return;
      scrollToPdfPage(containerEl, initialPage);
      onCurrentPageChange?.(initialPage, pdf.numPages);
    });
  } else {
    onCurrentPageChange?.(1, pdf.numPages);
  }
}

const SAFE_OPEN_MIMES = new Map([
  ['application/pdf', '.pdf'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif']
]);

export function openPdfNatively(blob, fileName = 'priere.pdf') {
  if (!blob) return;
  const rawMime = String(blob.type || '').trim().toLowerCase();
  const safeMime = SAFE_OPEN_MIMES.has(rawMime) ? rawMime : 'application/octet-stream';
  const expectedExt = SAFE_OPEN_MIMES.get(safeMime) || '';
  const safeBlob = new Blob([blob], { type: safeMime });
  const baseName =
    String(fileName || `priere${expectedExt || '.bin'}`)
      .replace(/[\u0000-\u001F\u007F/\\:*?"<>|]+/g, '_')
      .trim()
      .slice(0, 120) || `priere${expectedExt || '.bin'}`;
  const hasKnownExt = /\.(pdf|jpe?g|png|webp|gif)$/i.test(baseName);
  const downloadName = hasKnownExt || !expectedExt ? baseName : `${baseName}${expectedExt}`;

  const url = URL.createObjectURL(safeBlob);
  // N'ouvre dans un onglet natif que les types strictement autorisés (jamais HTML/SVG/JS)
  const win = safeMime !== 'application/octet-stream'
    ? window.open(url, '_blank', 'noopener,noreferrer')
    : null;
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
