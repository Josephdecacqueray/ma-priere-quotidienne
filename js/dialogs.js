/* =========================================================
   MODALES LIQUID GLASS NATIVES (REMPLACE confirm / prompt)
   + TOAST UNDO 5 SECONDES + RACCOURCI CLAVIER ÉCHAP
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { L, t } from './i18n.js';

let undoTimer = null;
let activeDialogClose = null;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

export function uiConfirm({
  title = L('Confirmation', 'Confirmation', 'Confirmación'),
  message = '',
  confirmLabel = L('Confirmer', 'Confirm', 'Confirmar'),
  cancelLabel = t('common.cancel'),
  danger = false
} = {}) {
  const resolvedTitle = title || L('Confirmation', 'Confirmation', 'Confirmación');
  const resolvedConfirm = confirmLabel || L('Confirmer', 'Confirm', 'Confirmar');
  const resolvedCancel = cancelLabel || t('common.cancel');
  return new Promise((resolve) => {
    if (typeof activeDialogClose === 'function') {
      activeDialogClose();
    }
    const existing = document.getElementById('mpq-dialog-overlay');
    if (existing) existing.remove();

    const overlay = el('div', 'tour-overlay mpq-dialog-overlay');
    overlay.id = 'mpq-dialog-overlay';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', resolvedTitle);

    const card = el('div', 'tour-card mpq-dialog-card');
    card.appendChild(el('h2', 'tour-title', resolvedTitle));
    if (message) card.appendChild(el('p', 'tour-body', message));

    const actions = el('div', 'tour-actions');
    const cancelBtn = el('button', 'btn-outline-ios', resolvedCancel);
    cancelBtn.id = 'btn-dialog-cancel';
    cancelBtn.type = 'button';

    const okBtn = el('button', danger ? 'btn-danger-ios' : 'btn-primary-ios', resolvedConfirm);
    okBtn.id = 'btn-dialog-confirm';
    okBtn.type = 'button';

    const prevFocused = document.activeElement;
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      if (activeDialogClose === closeCancel) activeDialogClose = null;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (prevFocused && prevFocused !== document.body && prevFocused.isConnected && !document.querySelector('body > .tour-overlay')) {
        requestAnimationFrame(() => {
          try { /** @type {HTMLElement} */ (prevFocused).focus({ preventScroll: true }); } catch { /* ignoré */ }
        });
      }
      resolve(val);
    };
    const closeCancel = () => finish(false);
    activeDialogClose = closeCancel;

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };

    cancelBtn.addEventListener('click', () => finish(false));
    okBtn.addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(false);
    });
    document.addEventListener('keydown', onKey);

    actions.append(cancelBtn, okBtn);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    // Sécurité UX : sur une action destructive (danger), placer le focus initial sur Annuler
    requestAnimationFrame(() => (danger ? cancelBtn : okBtn).focus());
  });
}

export function uiPrompt({
  title = L('Saisir un texte', 'Enter text', 'Escribir texto'),
  message = '',
  placeholder = '',
  initialValue = '',
  confirmLabel = t('common.save'),
  cancelLabel = t('common.cancel'),
  maxLength = 240,
  multiline = false
} = {}) {
  const resolvedTitle = title || L('Saisir un texte', 'Enter text', 'Escribir texto');
  const resolvedConfirm = confirmLabel || t('common.save');
  const resolvedCancel = cancelLabel || t('common.cancel');
  return new Promise((resolve) => {
    if (typeof activeDialogClose === 'function') {
      activeDialogClose();
    }
    const existing = document.getElementById('mpq-dialog-overlay');
    if (existing) existing.remove();

    const overlay = el('div', 'tour-overlay mpq-dialog-overlay');
    overlay.id = 'mpq-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', resolvedTitle);

    const card = el('div', 'tour-card mpq-dialog-card');
    card.appendChild(el('h2', 'tour-title', resolvedTitle));
    if (message) card.appendChild(el('p', 'tour-body', message));

    const form = el('form', 'mpq-dialog-form');
    let input;
    if (multiline) {
      input = document.createElement('textarea');
      input.rows = 3;
    } else {
      input = document.createElement('input');
      input.type = 'text';
    }
    input.id = 'mpq-dialog-input';
    input.className = 'ios-input';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', resolvedTitle || placeholder || L('Texte', 'Text', 'Texto'));
    input.maxLength = maxLength;
    input.value = initialValue || '';
    form.appendChild(input);

    const actions = el('div', 'tour-actions');
    const cancelBtn = el('button', 'btn-outline-ios', resolvedCancel);
    cancelBtn.id = 'btn-dialog-cancel';
    cancelBtn.type = 'button';

    const okBtn = el('button', 'btn-primary-ios', resolvedConfirm);
    okBtn.id = 'btn-dialog-confirm';
    okBtn.type = 'submit';

    const prevFocused = document.activeElement;
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      if (activeDialogClose === closeCancel) activeDialogClose = null;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (prevFocused && prevFocused !== document.body && prevFocused.isConnected && !document.querySelector('body > .tour-overlay')) {
        requestAnimationFrame(() => {
          try { /** @type {HTMLElement} */ (prevFocused).focus({ preventScroll: true }); } catch { /* ignoré */ }
        });
      }
      resolve(val);
    };
    const closeCancel = () => finish(null);
    activeDialogClose = closeCancel;

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    };

    cancelBtn.addEventListener('click', () => finish(null));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      finish(input.value);
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(null);
    });
    document.addEventListener('keydown', onKey);

    actions.append(cancelBtn, okBtn);
    form.appendChild(actions);
    card.appendChild(form);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => {
      input.focus();
      if (!multiline) input.select();
    });
  });
}

export function showUndoToast({
  message = '',
  undoLabel = L('Annuler', 'Undo', 'Deshacer'),
  onUndo = null,
  durationMs = 5200
} = {}) {
  const prev = document.getElementById('undo-toast-bar');
  if (prev) prev.remove();
  clearTimeout(undoTimer);

  const bar = el('div', 'undo-toast-bar');
  bar.id = 'undo-toast-bar';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');

  const msgSpan = el('span', 'undo-toast-msg', message || L('Supprimé', 'Deleted', 'Eliminado'));
  const btn = el('button', 'undo-toast-btn', undoLabel || L('Annuler', 'Undo', 'Deshacer'));
  btn.id = 'btn-undo-action';
  btn.type = 'button';

  const close = () => {
    clearTimeout(undoTimer);
    bar.remove();
  };

  btn.addEventListener('click', async () => {
    close();
    try {
      await onUndo?.();
    } catch {
      // Ignoré
    }
  });

  bar.append(msgSpan, btn);
  document.body.appendChild(bar);
  undoTimer = setTimeout(close, durationMs);
}

let overlayObserverBound = false;
let lastFocusedBeforeOverlay = null;
let hadActiveOverlay = false;

function syncOverlayInertState() {
  const appEl = document.getElementById('app');
  if (!appEl) return;
  const activeOverlays = document.querySelectorAll('body > .tour-overlay');
  const hasOverlay = activeOverlays.length > 0;
  document.body.classList.toggle('is-overlay-open', hasOverlay);

  if (hasOverlay && !hadActiveOverlay) {
    const cur = document.activeElement;
    if (cur && cur !== document.body && appEl.contains(cur)) {
      lastFocusedBeforeOverlay = cur;
    }
    appEl.inert = true;
    appEl.setAttribute('inert', '');
    appEl.setAttribute('aria-hidden', 'true');
    hadActiveOverlay = true;
  } else if (!hasOverlay && hadActiveOverlay) {
    appEl.inert = false;
    appEl.removeAttribute('inert');
    appEl.removeAttribute('aria-hidden');
    hadActiveOverlay = false;
    const backdropOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
    if (!backdropOpen && lastFocusedBeforeOverlay && typeof lastFocusedBeforeOverlay.focus === 'function') {
      const target = lastFocusedBeforeOverlay;
      lastFocusedBeforeOverlay = null;
      requestAnimationFrame(() => {
        try { target.focus({ preventScroll: true }); } catch { /* ignoré */ }
      });
    }
  }

  if (hasOverlay) {
    const topOverlay = activeOverlays[activeOverlays.length - 1];
    activeOverlays.forEach((ov) => {
      const isTop = ov === topOverlay;
      /** @type {HTMLElement} */ (ov).inert = !isTop;
      if (isTop) {
        ov.removeAttribute('inert');
        ov.removeAttribute('aria-hidden');
      } else {
        ov.setAttribute('inert', '');
        ov.setAttribute('aria-hidden', 'true');
      }
    });
    requestAnimationFrame(() => {
      if (!topOverlay.isConnected) return;
      if (topOverlay.contains(document.activeElement)) return;
      const firstFocusable = topOverlay.querySelector(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]'
      );
      /** @type {HTMLElement | null} */ (firstFocusable)?.focus?.({ preventScroll: true });
    });
  }
}

let globalEscapeBound = false;

export function bindGlobalEscapeHandler(closeSheetsFn) {
  if (!overlayObserverBound && typeof MutationObserver === 'function' && document.body) {
    overlayObserverBound = true;
    const obs = new MutationObserver(() => syncOverlayInertState());
    obs.observe(document.body, { childList: true });
    syncOverlayInertState();
  }

  if (globalEscapeBound) return;
  globalEscapeBound = true;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Priorité aux modales / overlays au-dessus des sheets
    const dialog = document.getElementById('mpq-dialog-overlay');
    if (dialog) return; // Géré par son propre listener

    const tour = document.getElementById('guided-tour-overlay');
    if (tour) {
      const btn = /** @type {HTMLElement | null} */ (tour.querySelector('#btn-tour-skip, .tour-skip-btn'));
      if (btn) btn.click();
      else {
        try { localStorage.setItem('mpq_tour_seen_v1', '1'); } catch { /* ignoré */ }
        tour.remove();
      }
      return;
    }

    const timer = document.getElementById('prayer-timer-overlay');
    if (timer) {
      const btn = /** @type {HTMLElement | null} */ (timer.querySelector('#btn-timer-close'));
      if (btn) btn.click();
      else timer.remove();
      return;
    }

    const classics = document.getElementById('classic-prayers-overlay');
    if (classics) {
      const btn = /** @type {HTMLElement | null} */ (classics.querySelector('#btn-classics-close, .tour-skip-btn'));
      if (btn) btn.click();
      else classics.remove();
      return;
    }

    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop && !backdrop.classList.contains('hidden')) {
      closeSheetsFn?.();
    }
  });
}
