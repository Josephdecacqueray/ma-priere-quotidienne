/* =========================================================
   CONTACT BUG & SUGGESTION (REDIRECTION PRIVÉE ANTI-SPAM)
   - Chargé dynamiquement à la demande (zéro poids au démarrage)
   - Aucune adresse e-mail du propriétaire présente côté client
   - Anti-spam : honeypot + délai minimal >= 1,5 s + Turnstile + rate-limit serveur
   - Mode hors connexion : mis en file IndexedDB et envoyé automatiquement au retour réseau
   ========================================================= */

import { APP_VERSION, getApiBaseUrl, fetchServerConfig } from './config.js';
import { enqueueFeedback, generateId } from './db.js';
import { isSignedIn, authFetch } from './auth.js';
import { t, L, getLanguage, translateApiError } from './i18n.js';

let initialized = false;
let openedAtMs = 0;
let selectedCategory = 'bug';
let turnstileToken = '';
let turnstileRequired = false;
let turnstileWidgetId = null;
let turnstileScriptPromise = null;
let turnstileMountSeq = 0;
let hostCallbacks = {
  showToast: (_msg) => {},
  closeSheet: () => {}
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

function cleanupTurnstile() {
  if (window.turnstile && turnstileWidgetId !== null) {
    try { window.turnstile.remove(turnstileWidgetId); } catch { /* ignoré */ }
  }
  turnstileWidgetId = null;
  turnstileToken = '';
  turnstileRequired = false;
}

function loadTurnstileScript() {
  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-mpq-turnstile="1"]');
    if (existing) {
      let tries = 0;
      const waitReady = () => {
        if (window.turnstile && typeof window.turnstile.render === 'function') {
          resolve(window.turnstile);
        } else if (++tries > 120) {
          turnstileScriptPromise = null;
          reject(new Error(L('Turnstile indisponible', 'Turnstile unavailable', 'Turnstile no disponible')));
        } else {
          setTimeout(waitReady, 80);
        }
      };
      waitReady();
      return;
    }
    const cbName = '__mpqFeedbackTurnstileReady';
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try { delete window[cbName]; } catch { /* ignoré */ }
      if (ok && window.turnstile) resolve(window.turnstile);
      else {
        turnstileScriptPromise = null;
        reject(new Error(L('Turnstile indisponible', 'Turnstile unavailable', 'Turnstile no disponible')));
      }
    };
    window[cbName] = () => finish(true);
    const s = document.createElement('script');
    s.src = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=${cbName}`;
    s.async = true;
    s.defer = true;
    s.dataset.mpqTurnstile = '1';
    s.onload = () => {
      setTimeout(() => {
        if (!settled) finish(Boolean(window.turnstile));
      }, 250);
    };
    s.onerror = () => {
      s.remove();
      finish(false);
    };
    document.head.appendChild(s);
  });
  return turnstileScriptPromise;
}

async function mountTurnstile() {
  const slot = $('feedback-turnstile-slot');
  if (!slot) return;
  cleanupTurnstile();
  const seq = ++turnstileMountSeq;
  slot.replaceChildren();
  slot.classList.add('hidden');

  if (!navigator.onLine || !getApiBaseUrl() || isSignedIn()) return;
  const cfg = await fetchServerConfig();
  if (seq !== turnstileMountSeq || !cfg.turnstileSiteKey) return;

  turnstileRequired = true;
  slot.classList.remove('hidden');
  const waitSpan = document.createElement('span');
  waitSpan.className = 'field-help';
  waitSpan.textContent = L('Vérification anti-spam en cours…', 'Running anti-spam verification…', 'Realizando verificación antispam…');
  slot.replaceChildren(waitSpan);

  try {
    const ts = await loadTurnstileScript();
    if (seq !== turnstileMountSeq) return;
    slot.replaceChildren();
    turnstileWidgetId = ts.render(slot, {
      sitekey: cfg.turnstileSiteKey,
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
      size: 'flexible',
      language: getLanguage(),
      callback: (tok) => { turnstileToken = tok || ''; },
      'expired-callback': () => { turnstileToken = ''; },
      'timeout-callback': () => { turnstileToken = ''; },
      'error-callback': () => { turnstileToken = ''; }
    });
  } catch {
    turnstileRequired = false;
    const msg = document.createElement('span');
    msg.className = 'field-help';
    msg.textContent = L(
      'Vérification anti-spam bloquée par le navigateur. Désactivez temporairement votre bloqueur ou connectez-vous pour envoyer un message.',
      'Anti-spam verification was blocked by the browser. Temporarily disable your blocker or sign in to send a message.',
      'La verificación antispam fue bloqueada por el navegador. Desactiva temporalmente tu bloqueador o inicia sesión para enviar un mensaje.'
    );
    slot.replaceChildren(msg);
  }
}

function collectSafeTechnicalContext() {
  return {
    appVersion: APP_VERSION,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    standalone: Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone
    ),
    online: Boolean(navigator.onLine),
    platform: String(navigator.platform || '').slice(0, 60),
    userAgent: String(navigator.userAgent || '').slice(0, 220)
  };
}

function syncCategoryUi() {
  document.querySelectorAll('#feedback-category-group .pill-btn').forEach((b) => {
    const active = /** @type {HTMLElement} */ (b).dataset.fbCat === selectedCategory;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  const ctxCheck = $('feedback-include-context');
  if (ctxCheck && !ctxCheck.dataset.userTouched) {
    ctxCheck.checked = selectedCategory === 'bug';
  }
}

function updateCharCounter() {
  const ta = $('feedback-message-input');
  const counter = $('feedback-char-count');
  if (!ta || !counter) return;
  counter.textContent = L(
    `${ta.value.length} / 3 000`,
    `${ta.value.length} / 3,000`,
    `${ta.value.length} / 3.000`
  );
}

function showFeedbackStatus(text, isError = false) {
  const box = $('feedback-status-msg');
  if (!box) return;
  box.textContent = text;
  box.classList.toggle('is-error', Boolean(isError));
  box.classList.remove('hidden');
}

function clearFeedbackStatus() {
  const box = $('feedback-status-msg');
  if (!box) return;
  box.textContent = '';
  box.classList.add('hidden');
  box.classList.remove('is-error');
}

function bindOnce() {
  if (initialized) return;
  initialized = true;

  document.querySelectorAll('#feedback-category-group .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = /** @type {HTMLElement} */ (btn).dataset.fbCat || 'bug';
      syncCategoryUi();
    });
  });

  const ctxCheck = $('feedback-include-context');
  if (ctxCheck) {
    ctxCheck.addEventListener('change', () => {
      ctxCheck.dataset.userTouched = '1';
    });
  }

  const ta = $('feedback-message-input');
  if (ta) {
    ta.addEventListener('input', updateCharCounter);
  }

  const form = $('feedback-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFeedbackStatus();

      const msgEl = $('feedback-message-input');
      const replyEl = $('feedback-reply-input');
      const hpEl = $('feedback-hp-input');
      const submitBtn = $('btn-feedback-submit');
      const message = String(msgEl?.value || '').trim();

      if (message.length < 10) {
        showFeedbackStatus(
          L(
            'Merci de décrire votre bug ou suggestion en au moins 10 caractères.',
            'Please describe your bug or suggestion in at least 10 characters.',
            'Por favor, describe tu error o sugerencia en al menos 10 caracteres.'
          ),
          true
        );
        msgEl?.focus();
        return;
      }

      const elapsedMs = Math.max(0, Date.now() - openedAtMs);
      const includeContext = Boolean($('feedback-include-context')?.checked);
      const payload = {
        category: selectedCategory,
        message,
        replyContact: String(replyEl?.value || '').trim().slice(0, 180),
        includeContext,
        appContext: includeContext ? collectSafeTechnicalContext() : undefined,
        website: String(hpEl?.value || ''),
        elapsedMs,
        turnstileToken
      };

      const base = getApiBaseUrl();
      const signedIn = isSignedIn();

      // Mode hors connexion ou serveur non encore relié
      if (!navigator.onLine || !base) {
        if (navigator.onLine === false && base && !signedIn) {
          showFeedbackStatus(
            L(
              'Vous êtes hors connexion : reconnectez-vous à Internet (ou à votre compte) pour valider l’envoi anti-spam. Votre texte est conservé ici.',
              'You are offline: reconnect to the Internet (or sign in to your account) to complete anti-spam verification. Your message is safely kept here.',
              'Estás sin conexión: vuelve a conectarte a Internet (o inicia sesión en tu cuenta) para validar el envío antispam. Tu texto se conserva aquí.'
            ),
            true
          );
          return;
        }
        await enqueueFeedback({
          id: generateId('fbq'),
          createdAt: Date.now(),
          payload: { ...payload, elapsedMs: Math.max(2000, elapsedMs) }
        });
        if (msgEl) msgEl.value = '';
        if (replyEl) replyEl.value = '';
        updateCharCounter();
        const msg = !navigator.onLine
          ? L(
              'Hors connexion : votre message est enregistré et partira automatiquement via votre session dès le retour d’Internet.',
              'Offline: your message is saved and will be sent automatically via your session once you are back online.',
              'Sin conexión: tu mensaje se ha guardado y se enviará automáticamente a través de tu sesión al volver a tener Internet.'
            )
          : L(
              'Message enregistré localement. Il sera transmis dès que le serveur Cloudflare sera relié.',
              'Message saved locally. It will be delivered once the Cloudflare server is connected.',
              'Mensaje guardado localmente. Se enviará en cuanto el servidor Cloudflare esté conectado.'
            );
        showFeedbackStatus(msg, false);
        hostCallbacks.showToast(L('Message mis en file d’envoi ✓', 'Message queued for delivery ✓', 'Mensaje puesto en cola de envío ✓'));
        return;
      }

      if (navigator.onLine && base && !signedIn && turnstileRequired && !turnstileToken) {
        showFeedbackStatus(
          L(
            'Patientez une seconde ou validez la vérification anti-spam ci-dessus, puis réessayez.',
            'Wait a moment or complete the anti-spam check above, then try again.',
            'Espera un segundo o completa la verificación antispam de arriba y vuelve a intentarlo.'
          ),
          true
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = L('Envoi en cours…', 'Sending…', 'Enviando…');
      }

      try {
        const reqOpts = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        };
        const resp = signedIn
          ? await authFetch('/api/feedback', reqOpts)
          : await fetch(`${base}/api/feedback`, reqOpts);
        const data = await resp.json().catch(() => ({}));

        if (!resp.ok) {
          showFeedbackStatus(
            translateApiError(data?.error) || L(
              'Impossible d’envoyer votre message pour le moment.',
              'Unable to send your message right now.',
              'No se puede enviar tu mensaje en este momento.'
            ),
            true
          );
          turnstileToken = '';
          if (window.turnstile && turnstileWidgetId !== null) {
            try { window.turnstile.reset(turnstileWidgetId); } catch { /* ignoré */ }
          }
          return;
        }

        if (msgEl) msgEl.value = '';
        if (replyEl) replyEl.value = '';
        updateCharCounter();
        showFeedbackStatus(
          translateApiError(data?.message) || L(
            'Merci ! Votre message a bien été transmis.',
            'Thank you! Your message has been sent.',
            '¡Gracias! Tu mensaje ha sido enviado.'
          ),
          false
        );
        hostCallbacks.showToast(L('Message envoyé, merci ! ✓', 'Message sent, thank you! ✓', '¡Mensaje enviado, gracias! ✓'));
        setTimeout(() => {
          if (!$('sheet-feedback')?.classList.contains('hidden')) {
            hostCallbacks.closeSheet();
          }
        }, 1200);
      } catch {
        if (!signedIn) {
          showFeedbackStatus(
            L(
              'Connexion interrompue pendant l’envoi. Vérifiez votre accès Internet puis réessayez (votre message reste affiché ci-dessus).',
              'Connection lost while sending. Check your Internet access and try again (your message is still shown above).',
              'Conexión interrumpida durante el envío. Comprueba tu acceso a Internet e inténtalo de nuevo (tu mensaje sigue aquí arriba).'
            ),
            true
          );
          return;
        }
        // Utilisateur connecté : sauvegarde sans perte en file locale et envoi authentifié au retour réseau
        await enqueueFeedback({
          id: generateId('fbq'),
          createdAt: Date.now(),
          payload: { ...payload, elapsedMs: Math.max(2000, elapsedMs) }
        });
        if (msgEl) msgEl.value = '';
        if (replyEl) replyEl.value = '';
        updateCharCounter();
        showFeedbackStatus(
          L(
            'Connexion interrompue : message enregistré sur l’appareil, il partira automatiquement dès le retour d’Internet.',
            'Connection lost: message saved on this device and will be sent automatically once you are back online.',
            'Conexión interrumpida: mensaje guardado en este dispositivo, se enviará automáticamente al volver a tener Internet.'
          ),
          false
        );
        hostCallbacks.showToast(L('Enregistré hors connexion ✓', 'Saved offline ✓', 'Guardado sin conexión ✓'));
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = t('feedback.submit');
        }
      }
    });
  }
}

export async function prepareFeedbackSheet(callbacks = {}) {
  hostCallbacks = { ...hostCallbacks, ...callbacks };
  bindOnce();
  openedAtMs = Date.now();
  selectedCategory = 'bug';
  const ctxCheck = $('feedback-include-context');
  if (ctxCheck) {
    delete ctxCheck.dataset.userTouched;
    ctxCheck.checked = true;
  }
  const hpEl = $('feedback-hp-input');
  if (hpEl) hpEl.value = '';
  const submitBtn = $('btn-feedback-submit');
  if (submitBtn && !submitBtn.disabled) {
    submitBtn.textContent = t('feedback.submit');
  }
  syncCategoryUi();
  updateCharCounter();
  clearFeedbackStatus();
  await mountTurnstile();
}

if (typeof window !== 'undefined') {
  window.addEventListener('mpq:lang-changed', () => {
    const sheet = $('sheet-feedback');
    if (sheet && !sheet.classList.contains('hidden')) {
      updateCharCounter();
      const submitBtn = $('btn-feedback-submit');
      if (submitBtn && !submitBtn.disabled) {
        submitBtn.textContent = t('feedback.submit');
      }
    }
  });
}
