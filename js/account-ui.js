/* =========================================================
   INTERFACE COMPTE SIMPLE, MOT DE PASSE OUBLIÉ & APPAREILS
   - Création / Connexion ultra-simple : e-mail + mot de passe uniquement
   - Mode « Mot de passe oublié ? » intégré (clé de récupération 160 bits)
   - Aucune option technique serveur/OAuth exposée aux utilisateurs
   - Zéro innerHTML sur données utilisateur ou externes (DOM pur)
   ========================================================= */

import {
  getAuthState,
  registerAccount,
  loginAccount,
  recoverAccount,
  requestEmailResetCode,
  confirmEmailResetCode,
  verifyEmailCode,
  resendVerificationCode,
  loginWithGoogleIdToken,
  changePassword,
  deleteAccount,
  listSessions,
  revokeSession,
  logoutAccount
} from './auth.js';
import { getApiBaseUrl, getGoogleClientId, fetchServerConfig } from './config.js';
import { t, L, getLanguage, getLocaleCode, formatBytes, translateApiError } from './i18n.js';
import { getLocalStorageStats, getBackupWitness, requestPersistentStorage } from './db.js';
import { uiConfirm } from './dialogs.js';
import {
  isDriveSyncEnabled,
  isDriveConfigured,
  preloadGoogleIdentityServices,
  connectGoogleDrive,
  disconnectGoogleDrive,
  syncAllMediaWithDrive
} from './drive-sync.js';
import { getPushSubscription, unsubscribeFromPush } from './push.js';

let activeMode = 'login'; // 'login' | 'register' | 'forgot'
let forgotMethod = 'email'; // 'email' | 'key'
let forgotEmailSentTo = '';
let pendingRecoveryKey = '';
let pendingDevVerifyCode = '';
let gisIdScriptPromise = null;
let turnstileToken = '';
let turnstileRequired = false;
let turnstileWidgetId = null;
let turnstileScriptPromise = null;
let turnstileMountSeq = 0;
let accountRenderSeq = 0;
let signingOut = false;
let hostCallbacks = {
  onSynced: async (_opts = {}) => /** @type {Record<string, unknown>} */ ({ ok: false }),
  onStatusChange: (_st) => {},
  showToast: (_msg) => {},
  closeSheet: () => {}
};

/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function formatDateTime(ts) {
  if (!ts) return t('common.never');
  try {
    return new Date(ts).toLocaleDateString(getLocaleCode(), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '—';
  }
}

function cleanupTurnstileWidget() {
  if (window.turnstile && turnstileWidgetId !== null) {
    try {
      window.turnstile.remove(turnstileWidgetId);
    } catch {
      // Ignoré
    }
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
    const cbName = '__mpqTurnstileReady';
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
        if (!settled && window.turnstile) finish(true);
      }, 150);
    };
    s.onerror = () => {
      s.remove();
      finish(false);
    };
    document.head.appendChild(s);
  });
  return turnstileScriptPromise;
}

async function mountTurnstileIfNeeded(slotEl) {
  cleanupTurnstileWidget();
  const seq = ++turnstileMountSeq;
  if (!slotEl || !navigator.onLine) return;
  const cfg = await fetchServerConfig();
  if (seq !== turnstileMountSeq || !slotEl.isConnected) return;
  if (!cfg.turnstileSiteKey) return;

  turnstileRequired = true;
  slotEl.classList.remove('hidden');
  const waitHint = el('span', 'field-help', L('Vérification de sécurité en cours…', 'Running security verification…', 'Realizando verificación de seguridad…'));
  slotEl.replaceChildren(waitHint);

  try {
    const ts = await loadTurnstileScript();
    if (seq !== turnstileMountSeq || !slotEl.isConnected) return;

    slotEl.replaceChildren();
    turnstileWidgetId = ts.render(slotEl, {
      sitekey: cfg.turnstileSiteKey,
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
      size: 'flexible',
      language: getLanguage(),
      callback: (tok) => {
        turnstileToken = tok || '';
      },
      'expired-callback': () => {
        turnstileToken = '';
      },
      'timeout-callback': () => {
        turnstileToken = '';
      },
      'error-callback': () => {
        turnstileToken = '';
      }
    });
  } catch {
    slotEl.replaceChildren(
      el(
        'span',
        'field-help',
        L(
          'Module anti-robot bloqué par votre réseau ou bloqueur. Autorisez challenges.cloudflare.com puis réessayez.',
          'Security verification blocked by your network or ad blocker. Allow challenges.cloudflare.com and try again.',
          'Módulo antispam bloqueado por tu red o bloqueador. Permite challenges.cloudflare.com e inténtalo de nuevo.'
        )
      )
    );
  }
}

async function renderGuestView(body, seq) {
  const apiUrl = getApiBaseUrl();
  const frag = document.createDocumentFragment();

  if (activeMode !== 'forgot') {
    const intro = el('div', 'info-block');
    intro.appendChild(el('h3', '', t('account.freeTitle')));
    intro.appendChild(el('p', 'field-help', t('account.freeDesc')));
    intro.appendChild(el('p', 'field-help account-pwa-note', t('account.pwaNote')));
    frag.appendChild(intro);

    // 2 onglets simples : Connexion | Créer un compte
    const tabs = el('div', 'segmented-control account-tabs-two');
    tabs.setAttribute('role', 'tablist');
    [
      { id: 'login', label: t('account.tabLogin') },
      { id: 'register', label: t('account.tabRegister') }
    ].forEach((tOpt) => {
      const b = el('button', `segment-btn${activeMode === tOpt.id ? ' active' : ''}`, tOpt.label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(activeMode === tOpt.id));
      b.dataset.accountTab = tOpt.id;
      b.addEventListener('click', () => {
        activeMode = tOpt.id;
        renderAccountSheet();
      });
      tabs.appendChild(b);
    });
    frag.appendChild(tabs);
  } else {
    const backBtn = el('button', 'account-back-link', t('account.backLogin'));
    backBtn.id = 'btn-forgot-back';
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      activeMode = 'login';
      renderAccountSheet();
    });
    frag.appendChild(backBtn);
  }

  const card = el('div', 'info-block');
  let emailResetReady = false;
  if (activeMode === 'forgot') {
    const cfg = await fetchServerConfig();
    if (seq !== accountRenderSeq) return;
    emailResetReady = Boolean(cfg.emailResetAvailable);
    if (!emailResetReady) forgotMethod = 'key';

    card.appendChild(el('h3', '', L('Mot de passe oublié', 'Forgot password', '¿Olvidaste tu contraseña?')));
    if (emailResetReady) {
      const mTabs = el('div', 'segmented-control account-tabs-two');
      mTabs.setAttribute('role', 'tablist');
      [
        { id: 'email', label: L('Par e-mail', 'By email', 'Por correo') },
        { id: 'key', label: L('Par clé', 'By recovery key', 'Por clave') }
      ].forEach((opt) => {
        const mb = el('button', `segment-btn${forgotMethod === opt.id ? ' active' : ''}`, opt.label);
        mb.type = 'button';
        mb.setAttribute('role', 'tab');
        mb.setAttribute('aria-selected', String(forgotMethod === opt.id));
        mb.addEventListener('click', () => {
          forgotMethod = opt.id;
          forgotEmailSentTo = '';
          renderAccountSheet();
        });
        mTabs.appendChild(mb);
      });
      card.appendChild(mTabs);
    }
    card.appendChild(
      el(
        'p',
        'field-help',
        forgotMethod === 'email' && emailResetReady
          ? (forgotEmailSentTo
              ? L(
                  `Un code à 6 chiffres a été envoyé à ${forgotEmailSentTo} (valable 15 minutes).`,
                  `A 6-digit code was sent to ${forgotEmailSentTo} (valid for 15 minutes).`,
                  `Se ha enviado un código de 6 dígitos a ${forgotEmailSentTo} (válido 15 minutos).`
                )
              : L(
                  'Saisissez votre adresse e-mail pour recevoir un code de réinitialisation à 6 chiffres.',
                  'Enter your email address to receive a 6-digit reset code.',
                  'Introduce tu correo electrónico para recibir un código de restablecimiento de 6 dígitos.'
                ))
          : L(
              'Saisissez votre adresse e-mail, la clé de récupération fournie lors de la création de votre compte, puis choisissez un nouveau mot de passe.',
              'Enter your email address, the recovery key provided when you created your account, and choose a new password.',
              'Introduce tu correo electrónico, la clave de recuperación proporcionada al crear tu cuenta y elige una nueva contraseña.'
            )
      )
    );
  }

  const isForgotEmailStep1 = activeMode === 'forgot' && emailResetReady && forgotMethod === 'email' && !forgotEmailSentTo;
  const isForgotEmailStep2 = activeMode === 'forgot' && emailResetReady && forgotMethod === 'email' && Boolean(forgotEmailSentTo);

  const form = el('form', 'account-form');
  form.id = activeMode === 'forgot' ? 'account-form-recover' : `account-form-${activeMode}`;

  const errBox = el('p', 'account-error-msg hidden');
  errBox.id = 'account-error-msg';
  errBox.setAttribute('role', 'alert');

  const emailField = el('div', 'form-field');
  const emailLabel = el('label', 'field-label', t('account.emailLabel'));
  emailLabel.htmlFor = 'acc-email-input';
  const emailInput = el('input', 'ios-input');
  emailInput.id = 'acc-email-input';
  emailInput.name = 'username';
  emailInput.type = 'email';
  emailInput.required = true;
  emailInput.autocomplete = 'username';
  emailInput.inputMode = 'email';
  emailInput.placeholder = L('prenom@exemple.fr', 'name@example.com', 'nombre@ejemplo.es');
  if (isForgotEmailStep2) emailInput.value = forgotEmailSentTo;
  emailField.append(emailLabel, emailInput);
  form.appendChild(emailField);

  let recoveryInput = null;
  let codeInput = null;
  if (activeMode === 'forgot' && !isForgotEmailStep1 && !isForgotEmailStep2) {
    const recField = el('div', 'form-field');
    const recLabel = el('label', 'field-label', L('Clé de récupération', 'Recovery key', 'Clave de recuperación'));
    recLabel.htmlFor = 'acc-recovery-input';
    recoveryInput = el('input', 'ios-input account-mono-input');
    recoveryInput.id = 'acc-recovery-input';
    recoveryInput.type = 'text';
    recoveryInput.required = true;
    recoveryInput.autocomplete = 'off';
    recoveryInput.placeholder = 'XXXX-XXXX-XXXX-XXXX…';
    recField.append(recLabel, recoveryInput);
    form.appendChild(recField);
  } else if (isForgotEmailStep2) {
    const codeField = el('div', 'form-field');
    const codeLabel = el('label', 'field-label', L('Code à 6 chiffres reçu par e-mail', '6-digit code received by email', 'Código de 6 dígitos recibido por correo'));
    codeLabel.htmlFor = 'acc-code-input';
    codeInput = el('input', 'ios-input account-mono-input');
    codeInput.id = 'acc-code-input';
    codeInput.type = 'text';
    codeInput.inputMode = 'numeric';
    codeInput.maxLength = 6;
    codeInput.required = true;
    codeInput.autocomplete = 'one-time-code';
    codeInput.placeholder = '000000';
    codeField.append(codeLabel, codeInput);
    form.appendChild(codeField);
  }

  let pwInput = null;
  if (!isForgotEmailStep1) {
    const pwField = el('div', 'form-field');
    const pwLabel = el(
      'label',
      'field-label',
      activeMode === 'forgot' ? t('account.passwordNewLabel') : t('account.passwordLabel')
    );
    pwLabel.htmlFor = 'acc-password-input';
    pwInput = el('input', 'ios-input');
    pwInput.id = 'acc-password-input';
    pwInput.name = 'password';
    pwInput.type = 'password';
    pwInput.required = true;
    pwInput.minLength = activeMode === 'login' ? 1 : 10;
    pwInput.autocomplete = activeMode === 'login' ? 'current-password' : 'new-password';
    pwInput.placeholder = activeMode === 'login'
      ? L('Votre mot de passe', 'Your password', 'Tu contraseña')
      : L('Au moins 10 caractères', 'At least 10 characters', 'Al menos 10 caracteres');
    pwField.append(pwLabel, pwInput);
    if (activeMode !== 'login') {
      pwField.appendChild(
        el(
          'p',
          'field-help',
          L(
            'Choisissez au moins 10 caractères. Votre appareil pourra enregistrer ce mot de passe automatiquement.',
            'Choose at least 10 characters. Your device can save this password automatically.',
            'Elige al menos 10 caracteres. Tu dispositivo podrá guardar esta contraseña automáticamente.'
          )
        )
      );
    }
    form.appendChild(pwField);
  }

  let marketingOptInInput = null;
  if (activeMode === 'register') {
    const optWrap = el('label', 'checkbox-row');
    optWrap.htmlFor = 'acc-marketing-optin';
    marketingOptInInput = document.createElement('input');
    marketingOptInInput.type = 'checkbox';
    marketingOptInInput.id = 'acc-marketing-optin';
    marketingOptInInput.checked = false;
    optWrap.append(
      marketingOptInInput,
      el(
        'span',
        'field-help',
        L(
          'Recevoir les e-mails d’actualités et nouveautés (facultatif, désinscription en 1 clic).',
          'Receive news and update emails (optional, 1-click unsubscribe).',
          'Recibir correos de novedades y noticias (opcional, baja en 1 clic).'
        )
      )
    );
    form.appendChild(optWrap);
    form.appendChild(
      el(
        'p',
        'field-help',
        L(
          'En créant un compte, vous consentez explicitement à la synchronisation sécurisée de vos prières et intentions personnelles (données sensibles au sens de l’art. 9 du RGPD), supprimables à tout moment.',
          'By creating an account, you explicitly consent to the secure synchronization of your personal prayers and intentions (special-category data under GDPR Art. 9), deletable at any time.',
          'Al crear una cuenta, consientes explícitamente la sincronización segura de tus oraciones e intenciones personales (datos sensibles según el art. 9 del RGPD), eliminables en cualquier momento.'
        )
      )
    );
  }

  const tsSlot = el('div', 'turnstile-slot hidden');
  form.appendChild(tsSlot);
  form.appendChild(errBox);

  const submitBtn = el(
    'button',
    'btn-primary-ios',
    activeMode === 'login'
      ? t('account.loginBtn')
      : activeMode === 'register'
        ? t('account.registerBtn')
        : isForgotEmailStep1
          ? L('Envoyer le code par e-mail', 'Send code by email', 'Enviar código por correo')
          : L('Réinitialiser mon mot de passe', 'Reset my password', 'Restablecer mi contraseña')
  );
  submitBtn.id = 'btn-account-submit';
  submitBtn.type = 'submit';
  if (!apiUrl) submitBtn.disabled = true;
  form.appendChild(submitBtn);

  if (activeMode === 'login') {
    const forgotBtn = el('button', 'account-forgot-link', t('account.forgotLink'));
    forgotBtn.id = 'btn-open-forgot-password';
    forgotBtn.type = 'button';
    forgotBtn.addEventListener('click', () => {
      activeMode = 'forgot';
      forgotEmailSentTo = '';
      renderAccountSheet();
    });
    form.appendChild(forgotBtn);
  } else if (activeMode === 'forgot') {
    form.appendChild(
      el(
        'p',
        'field-help',
        L(
          'Votre carnet reste toujours accessible localement sur cet appareil : vous pouvez aussi exporter une sauvegarde (.json) depuis les informations.',
          'Your notebook always remains accessible locally on this device: you can also export a backup (.json) from Settings.',
          'Tu cuaderno siempre permanece accesible localmente en este dispositivo: también puedes exportar una copia de seguridad (.json) desde Ajustes.'
        )
      )
    );
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    errBox.textContent = '';

    if (!navigator.onLine) {
      errBox.textContent = L(
        'Connexion Internet requise pour se connecter ou créer un compte.',
        'An Internet connection is required to sign in or create an account.',
        'Se requiere conexión a Internet para iniciar sesión o crear una cuenta.'
      );
      errBox.classList.remove('hidden');
      return;
    }

    if (turnstileRequired && !turnstileToken) {
      errBox.textContent = L(
        'Patientez une seconde ou validez la case de vérification anti-robot ci-dessus, puis réessayez.',
        'Wait a moment or complete the security check above, then try again.',
        'Espera un segundo o completa la verificación de seguridad de arriba y vuelve a intentarlo.'
      );
      errBox.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = L('Traitement en cours…', 'Processing…', 'Procesando…');

    try {
      if (activeMode === 'login') {
        await loginAccount({
          email: emailInput.value.trim(),
          password: pwInput.value,
          turnstileToken
        });
        hostCallbacks.showToast(L('Connecté ✓ Synchronisation en cours…', 'Signed in ✓ Syncing…', 'Sesión iniciada ✓ Sincronizando…'));
      } else if (activeMode === 'register') {
        const res = await registerAccount({
          email: emailInput.value.trim(),
          password: pwInput.value,
          turnstileToken,
          marketingOptIn: Boolean(marketingOptInInput?.checked)
        });
        pendingRecoveryKey = res.recoveryKey || '';
        pendingDevVerifyCode = res.devVerifyCode || '';
        hostCallbacks.showToast(
          res.verificationSent
            ? L(
                'Compte créé ✓ Un code de confirmation a été envoyé par e-mail.',
                'Account created ✓ A confirmation code has been sent by email.',
                'Cuenta creada ✓ Se ha enviado un código de confirmación por correo.'
              )
            : L(
                'Compte créé ✓ Notez votre clé de récupération !',
                'Account created ✓ Save your recovery key!',
                'Cuenta creada ✓ ¡Guarda tu clave de recuperación!'
              )
        );
      } else if (isForgotEmailStep1) {
        const emailVal = emailInput.value.trim();
        await requestEmailResetCode({ email: emailVal, turnstileToken });
        forgotEmailSentTo = emailVal;
        cleanupTurnstileWidget();
        hostCallbacks.showToast(L('Code envoyé par e-mail (valable 15 min) ✓', 'Code sent by email (valid for 15 min) ✓', 'Código enviado por correo (válido 15 min) ✓'));
        await renderAccountSheet();
        return;
      } else if (isForgotEmailStep2) {
        const res = await confirmEmailResetCode({
          email: emailInput.value.trim(),
          code: codeInput.value.trim(),
          newPassword: pwInput.value
        });
        pendingRecoveryKey = res.recoveryKey || '';
        forgotEmailSentTo = '';
        activeMode = 'login';
        hostCallbacks.showToast(L('Mot de passe réinitialisé ✓', 'Password reset ✓', 'Contraseña restablecida ✓'));
      } else {
        const res = await recoverAccount({
          email: emailInput.value.trim(),
          recoveryKey: recoveryInput.value.trim(),
          newPassword: pwInput.value,
          turnstileToken
        });
        pendingRecoveryKey = res.recoveryKey || '';
        activeMode = 'login';
        hostCallbacks.showToast(L('Mot de passe réinitialisé ✓', 'Password reset ✓', 'Contraseña restablecida ✓'));
      }

      cleanupTurnstileWidget();
      await requestPersistentStorage();
      await hostCallbacks.onSynced();
      await renderAccountSheet();
    } catch (err) {
      errBox.textContent = translateApiError(err?.message) || L('Erreur d’authentification.', 'Authentication error.', 'Error de autenticación.');
      errBox.classList.remove('hidden');
      if (err?.code === 'TURNSTILE_REQUIRED' && !turnstileRequired) {
        await mountTurnstileIfNeeded(tsSlot);
      } else if (window.turnstile && turnstileWidgetId !== null) {
        try { window.turnstile.reset(turnstileWidgetId); } catch { /* ignoré */ }
        turnstileToken = '';
      }
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  card.appendChild(form);

  // Option Google OAuth facultative (zéro dépendance GitHub)
  const gClientId = getGoogleClientId();
  if (activeMode !== 'forgot' && gClientId) {
    const divider = el('div', 'account-oauth-divider');
    divider.appendChild(el('span', '', L('ou', 'or', 'o')));
    card.appendChild(divider);

    const gSlot = el('div', 'account-google-slot');
    const gBtn = el('button', 'btn-outline-ios account-google-btn', t('account.googleBtn'));
    gBtn.id = 'btn-google-signin';
    gBtn.type = 'button';
    gBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        errBox.textContent = L(
          'Connexion Internet requise pour se connecter avec Google.',
          'An Internet connection is required to sign in with Google.',
          'Se requiere conexión a Internet para iniciar sesión con Google.'
        );
        errBox.classList.remove('hidden');
        return;
      }
      gBtn.disabled = true;
      try {
        if (!window.google?.accounts?.id) {
          if (!gisIdScriptPromise) {
            gisIdScriptPromise = new Promise((resolve, reject) => {
              const s = document.createElement('script');
              s.src = 'https://accounts.google.com/gsi/client';
              s.async = true;
              s.defer = true;
              s.onload = () => resolve();
              s.onerror = () => {
                gisIdScriptPromise = null;
                reject(new Error(L('Google Sign-In indisponible sur ce réseau.', 'Google Sign-In is unavailable on this network.', 'Google Sign-In no está disponible en esta red.')));
              };
              document.head.appendChild(s);
            });
          }
          await gisIdScriptPromise;
        }
        if (!window.google?.accounts?.id) {
          throw new Error(L('Google Sign-In indisponible.', 'Google Sign-In is unavailable.', 'Google Sign-In no está disponible.'));
        }
        window.google.accounts.id.initialize({
          client_id: gClientId,
          callback: async (resp) => {
            try {
              if (!resp?.credential) throw new Error(L('Jeton Google manquant.', 'Missing Google token.', 'Falta el token de Google.'));
              const out = await loginWithGoogleIdToken({ idToken: resp.credential });
              if (out.recoveryKey) pendingRecoveryKey = out.recoveryKey;
              await requestPersistentStorage();
              await hostCallbacks.onSynced();
              hostCallbacks.showToast(L('Connecté avec Google ✓', 'Signed in with Google ✓', 'Sesión iniciada con Google ✓'));
              await renderAccountSheet();
            } catch (e2) {
              errBox.textContent = translateApiError(e2?.message) || L('Connexion Google échouée.', 'Google sign-in failed.', 'Error al iniciar sesión con Google.');
              errBox.classList.remove('hidden');
              gBtn.disabled = false;
            }
          }
        });
        window.google.accounts.id.prompt((notification) => {
          // Repli natif officiel pour iOS Safari, Firefox, PWA ou One Tap masqué
          if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
            const fallbackHost = el('div', 'account-google-fallback');
            fallbackHost.style.marginTop = '8px';
            fallbackHost.style.display = 'flex';
            fallbackHost.style.justifyContent = 'center';
            gSlot.replaceChildren(fallbackHost);
            try {
              window.google.accounts.id.renderButton(fallbackHost, {
                theme: 'outline',
                size: 'large',
                shape: 'pill',
                width: 280,
                locale: getLanguage()
              });
            } catch {
              gBtn.disabled = false;
            }
          }
        });
        setTimeout(() => { gBtn.disabled = false; }, 1800);
      } catch (gErr) {
        errBox.textContent = translateApiError(gErr?.message) || L(
          'Connexion Google indisponible. Utilisez votre e-mail et mot de passe ci-dessus.',
          'Google sign-in unavailable. Use your email and password above.',
          'Inicio de sesión con Google no disponible. Usa tu correo y contraseña arriba.'
        );
        errBox.classList.remove('hidden');
        gBtn.disabled = false;
      }
    });
    gSlot.appendChild(gBtn);
    card.appendChild(gSlot);
  }

  frag.appendChild(card);
  if (seq !== accountRenderSeq) return;
  body.replaceChildren(frag);

  if (activeMode !== 'login' && !isForgotEmailStep2 && apiUrl) {
    mountTurnstileIfNeeded(tsSlot);
  }
}

async function appendStorageAndDriveCard(body) {
  const [stats, witness] = await Promise.all([getLocalStorageStats(), getBackupWitness()]);
  const driveCard = el('div', 'info-block');
  driveCard.appendChild(el('h3', '', L('PDF, Photos & Sauvegarde', 'PDFs, Photos & Backup', 'PDF, Fotos y Copia de seguridad')));

  const persistedSuffix = stats.persisted
    ? L(' · stockage persistant activé ✓', ' · persistent storage enabled ✓', ' · almacenamiento persistente activado ✓')
    : '';
  driveCard.appendChild(
    el(
      'p',
      'field-help',
      L(
        `Stockage local : ${stats.mediaCount} fichier${stats.mediaCount > 1 ? 's' : ''} (${formatBytes(stats.mediaBytes)}) conservé${stats.mediaCount > 1 ? 's' : ''} hors connexion sur cet appareil${persistedSuffix}.`,
        `Local storage: ${stats.mediaCount} ${stats.mediaCount === 1 ? 'file' : 'files'} (${formatBytes(stats.mediaBytes)}) stored offline on this device${persistedSuffix}.`,
        `Almacenamiento local: ${stats.mediaCount} ${stats.mediaCount === 1 ? 'archivo' : 'archivos'} (${formatBytes(stats.mediaBytes)}) guardado${stats.mediaCount === 1 ? '' : 's'} sin conexión en este dispositivo${persistedSuffix}.`
      )
    )
  );

  if (stats.quotaBytes > 0) {
    const pct = Math.min(100, Math.round((stats.usageBytes / stats.quotaBytes) * 100));
    const barWrap = el('div', 'storage-bar-wrap');
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${Math.max(2, pct)}%`;
    track.appendChild(fill);
    const capLabel = el(
      'span',
      'storage-bar-label',
      L(
        `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)} disponibles sur cet appareil`,
        `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)} available on this device`,
        `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)} disponibles en este dispositivo`
      )
    );
    barWrap.append(track, capLabel);
    driveCard.appendChild(barWrap);
  }

  const witnessLines = [];
  if (witness.lastSyncAt) {
    witnessLines.push(L(`Synchro cloud : ${formatDateTime(witness.lastSyncAt)}`, `Cloud sync: ${formatDateTime(witness.lastSyncAt)}`, `Sincr. nube: ${formatDateTime(witness.lastSyncAt)}`));
  }
  if (witness.lastDriveSyncAt) {
    witnessLines.push(L(`Google Drive : ${formatDateTime(witness.lastDriveSyncAt)}`, `Google Drive: ${formatDateTime(witness.lastDriveSyncAt)}`, `Google Drive: ${formatDateTime(witness.lastDriveSyncAt)}`));
  }
  witnessLines.push(L(`Export .json : ${formatDateTime(witness.lastBackupExportAt)}`, `JSON export: ${formatDateTime(witness.lastBackupExportAt)}`, `Exportación .json: ${formatDateTime(witness.lastBackupExportAt)}`));
  driveCard.appendChild(el('p', 'field-help backup-witness-inline', witnessLines.join(' · ')));

  if (isDriveConfigured()) {
    const driveEnabled = isDriveSyncEnabled();
    const stack = el('div', 'info-btn-stack');

    const toggleDriveBtn = el(
      'button',
      driveEnabled ? 'btn-secondary-ios' : 'btn-primary-ios',
      driveEnabled
        ? L(
            `Google Drive personnel relié (${stats.driveSyncedCount}/${stats.mediaCount} synchronisés)`,
            `Personal Google Drive connected (${stats.driveSyncedCount}/${stats.mediaCount} synced)`,
            `Google Drive personal conectado (${stats.driveSyncedCount}/${stats.mediaCount} sincronizados)`
          )
        : L(
            'Synchroniser mes PDF sur mon Google Drive personnel',
            'Sync my PDFs to my personal Google Drive',
            'Sincronizar mis PDF en mi Google Drive personal'
          )
    );
    toggleDriveBtn.id = 'btn-drive-connect';
    toggleDriveBtn.type = 'button';
    toggleDriveBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        hostCallbacks.showToast(L('Connexion Internet requise pour relier Google Drive.', 'An Internet connection is required to connect Google Drive.', 'Se requiere conexión a Internet para conectar Google Drive.'));
        return;
      }
      toggleDriveBtn.disabled = true;
      try {
        await connectGoogleDrive({ prompt: driveEnabled ? '' : 'consent' });
        const res = await syncAllMediaWithDrive();
        await hostCallbacks.onSynced();
        const parts = [];
        if (res.uploaded > 0) {
          parts.push(L(`${res.uploaded} envoyé${res.uploaded > 1 ? 's' : ''}`, `${res.uploaded} uploaded`, `${res.uploaded} enviado${res.uploaded > 1 ? 's' : ''}`));
        }
        if (res.downloaded > 0) {
          parts.push(L(`${res.downloaded} récupéré${res.downloaded > 1 ? 's' : ''}`, `${res.downloaded} downloaded`, `${res.downloaded} descargado${res.downloaded > 1 ? 's' : ''}`));
        }
        hostCallbacks.showToast(
          parts.length > 0
            ? L(`Google Drive : ${parts.join(', ')} ✓`, `Google Drive: ${parts.join(', ')} ✓`, `Google Drive: ${parts.join(', ')} ✓`)
            : L('Google Drive personnel synchronisé ✓', 'Personal Google Drive synced ✓', 'Google Drive personal sincronizado ✓')
        );
        await renderAccountSheet();
      } catch (err) {
        hostCallbacks.showToast(translateApiError(err?.message) || L('Connexion Google Drive annulée.', 'Google Drive connection canceled.', 'Conexión con Google Drive cancelada.'));
        toggleDriveBtn.disabled = false;
      }
    });
    stack.appendChild(toggleDriveBtn);

    if (driveEnabled) {
      const disconnectBtn = el('button', 'btn-outline-ios', L('Déconnecter Google Drive', 'Disconnect Google Drive', 'Desconectar Google Drive'));
      disconnectBtn.id = 'btn-drive-disconnect';
      disconnectBtn.type = 'button';
      disconnectBtn.addEventListener('click', async () => {
        disconnectGoogleDrive();
        await hostCallbacks.onSynced();
        hostCallbacks.showToast(L('Synchronisation Google Drive désactivée', 'Google Drive sync disabled', 'Sincronización con Google Drive desactivada'));
        await renderAccountSheet();
      });
      stack.appendChild(disconnectBtn);
    }

    driveCard.appendChild(stack);
  }

  body.appendChild(driveCard);
}

async function renderSignedInView(body, authState, seq) {
  const frag = document.createDocumentFragment();
  if (authState.user && authState.user.emailVerified === false) {
    const vCard = el('div', 'info-block account-verify-card');
    vCard.id = 'account-verify-banner';
    vCard.appendChild(el('h3', '', t('account.verifyTitle')));
    vCard.appendChild(el('p', 'field-help', t('account.verifyDesc')));
    if (pendingDevVerifyCode) {
      vCard.appendChild(el('p', 'field-help', L(`Code de test local : ${pendingDevVerifyCode}`, `Local test code: ${pendingDevVerifyCode}`, `Código de prueba local: ${pendingDevVerifyCode}`)));
    }
    const vForm = el('form', 'account-form');
    const vErr = el('p', 'account-error-msg hidden');
    const vInput = el('input', 'ios-input account-mono-input');
    vInput.id = 'acc-verify-code-input';
    vInput.type = 'text';
    vInput.inputMode = 'numeric';
    vInput.maxLength = 6;
    vInput.placeholder = '000000';
    vInput.setAttribute('aria-label', L('Code de confirmation à 6 chiffres', '6-digit confirmation code', 'Código de confirmación de 6 dígitos'));
    const vRow = el('div', 'recovery-key-actions');
    const vSubmit = el('button', 'btn-primary-ios', t('account.verifyBtn'));
    vSubmit.id = 'btn-acc-verify-submit';
    vSubmit.type = 'submit';
    const vResend = el('button', 'btn-outline-ios', t('account.resendBtn'));
    vResend.id = 'btn-acc-resend-verify';
    vResend.type = 'button';
    vResend.addEventListener('click', async () => {
      vResend.disabled = true;
      try {
        const res = await resendVerificationCode();
        if (res?.devVerifyCode) pendingDevVerifyCode = res.devVerifyCode;
        hostCallbacks.showToast(L('Nouveau code envoyé ✓', 'New code sent ✓', 'Nuevo código enviado ✓'));
        await renderAccountSheet();
      } catch (err) {
        vErr.textContent = translateApiError(err?.message) || L('Impossible de renvoyer le code.', 'Unable to resend code.', 'No se pudo reenviar el código.');
        vErr.classList.remove('hidden');
        vResend.disabled = false;
      }
    });
    vForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (vSubmit.disabled) return;
      vErr.classList.add('hidden');
      vSubmit.disabled = true;
      try {
        await verifyEmailCode({ code: vInput.value.trim() });
        pendingDevVerifyCode = '';
        hostCallbacks.showToast(L('Adresse e-mail confirmée ✓', 'Email address verified ✓', 'Correo electrónico confirmado ✓'));
        await renderAccountSheet();
      } catch (err) {
        vErr.textContent = translateApiError(err?.message) || L('Code invalide ou expiré.', 'Invalid or expired code.', 'Código no válido o caducado.');
        vErr.classList.remove('hidden');
        vSubmit.disabled = false;
      }
    });
    vRow.append(vSubmit, vResend);
    vForm.append(vInput, vErr, vRow);
    vCard.appendChild(vForm);
    frag.appendChild(vCard);
  }

  if (pendingRecoveryKey) {
    const keyCard = el('div', 'recovery-key-card');
    keyCard.id = 'recovery-key-banner';
    keyCard.appendChild(el('strong', 'recovery-key-title', L('Clé de récupération (affichée une seule fois)', 'Recovery key (shown once)', 'Clave de recuperación (mostrada una sola vez)')));
    keyCard.appendChild(
      el(
        'p',
        'field-help',
        L(
          'Conservez cette clé en lieu sûr (ex. gestionnaire de mots de passe ou note sécurisée) : elle sert en cas de mot de passe oublié.',
          'Keep this key in a safe place (e.g. a password manager or secure note): you will need it if you forget your password.',
          'Guarda esta clave en un lugar seguro (p. ej., un gestor de contraseñas o nota segura): sirve en caso de olvidar la contraseña.'
        )
      )
    );
    const codeEl = el('code', 'recovery-key-code', pendingRecoveryKey);
    codeEl.id = 'recovery-key-value';
    keyCard.appendChild(codeEl);

    const actions = el('div', 'recovery-key-actions');
    const copyBtn = el('button', 'btn-primary-ios', L('Copier la clé', 'Copy key', 'Copiar clave'));
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pendingRecoveryKey);
        hostCallbacks.showToast(L('Clé copiée ✓', 'Key copied ✓', 'Clave copiada ✓'));
      } catch {
        hostCallbacks.showToast(L('Sélectionnez et copiez la clé manuellement.', 'Select and copy the key manually.', 'Selecciona y copia la clave manualmente.'));
      }
    });
    const dismissBtn = el('button', 'btn-outline-ios', L('Je l’ai bien notée', 'I have saved it', 'Ya la he guardado'));
    dismissBtn.type = 'button';
    dismissBtn.addEventListener('click', () => {
      pendingRecoveryKey = '';
      renderAccountSheet();
    });
    actions.append(copyBtn, dismissBtn);
    keyCard.appendChild(actions);
    frag.appendChild(keyCard);
  }

  const profileCard = el('div', 'info-block');
  const profileHead = el('div', 'account-profile-head');
  const avatarWrap = el('span', 'account-avatar-badge');
  avatarWrap.setAttribute('aria-hidden', 'true');
  const avatarSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  avatarSvg.setAttribute('width', '22');
  avatarSvg.setAttribute('height', '22');
  avatarSvg.setAttribute('viewBox', '0 0 24 24');
  avatarSvg.setAttribute('fill', 'none');
  avatarSvg.setAttribute('stroke', 'currentColor');
  avatarSvg.setAttribute('stroke-width', '1.9');
  avatarSvg.setAttribute('stroke-linecap', 'round');
  avatarSvg.setAttribute('stroke-linejoin', 'round');
  const pPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  pPath.setAttribute('d', 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2');
  const pCirc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  pCirc.setAttribute('cx', '12');
  pCirc.setAttribute('cy', '7');
  pCirc.setAttribute('r', '4');
  avatarSvg.append(pPath, pCirc);
  avatarWrap.appendChild(avatarSvg);
  const profileMeta = el('div', 'account-profile-meta');
  profileMeta.appendChild(el('h3', '', t('common.account')));
  profileMeta.appendChild(el('p', 'account-email-line', authState.user?.email || L('Compte connecté', 'Signed-in account', 'Cuenta conectada')));
  profileHead.append(avatarWrap, profileMeta);
  profileCard.appendChild(profileHead);
  profileCard.appendChild(
    el(
      'p',
      'field-help',
      L(
        `Session persistante active jusqu’au ${formatDateTime(authState.refreshExpiresAt)} (renouvelée automatiquement).`,
        `Persistent session active until ${formatDateTime(authState.refreshExpiresAt)} (auto-renewed).`,
        `Sesión persistente activa hasta el ${formatDateTime(authState.refreshExpiresAt)} (renovada automáticamente).`
      )
    )
  );

  const quotaSlot = el('div', 'storage-bar-wrap hidden');
  quotaSlot.id = 'account-text-quota-wrap';
  profileCard.appendChild(quotaSlot);

  const btnStack = el('div', 'info-btn-stack');
  const syncNowBtn = el('button', 'btn-primary-ios', t('account.syncNow'));
  syncNowBtn.id = 'btn-account-sync-now';
  syncNowBtn.type = 'button';
  syncNowBtn.addEventListener('click', async () => {
    if (!navigator.onLine) {
      hostCallbacks.showToast(
        L(
          'Hors connexion : vos modifications partiront dès le retour d’Internet.',
          'Offline: your changes will sync as soon as you are back online.',
          'Sin conexión: tus cambios se sincronizarán al recuperar Internet.'
        )
      );
      return;
    }
    syncNowBtn.disabled = true;
    let res = null;
    try {
      res = await hostCallbacks.onSynced({ force: true });
    } catch {
      res = { ok: false };
    } finally {
      syncNowBtn.disabled = false;
    }
    if (res?.ok) {
      hostCallbacks.showToast(L('Carnet synchronisé ✓', 'Notebook synced ✓', 'Cuaderno sincronizado ✓'));
    } else if (res?.quotaExceeded) {
      hostCallbacks.showToast(
        L(
          'Plafond 2 Mo de texte atteint. Utilisez Google Drive pour vos PDF.',
          '2 MB cloud text limit reached. Use Google Drive for your PDFs.',
          'Límite de 2 MB de texto alcanzado. Usa Google Drive para tus PDF.'
        )
      );
    } else if (res?.rateLimited) {
      hostCallbacks.showToast(
        L(
          'Trop de synchronisations rapprochées. Réessayez dans un instant.',
          'Too many sync requests in a short time. Try again shortly.',
          'Demasiadas sincronizaciones seguidas. Inténtalo en un momento.'
        )
      );
    } else if (res?.offline) {
      hostCallbacks.showToast(
        L(
          'Hors connexion : vos modifications partiront dès le retour d’Internet.',
          'Offline: your changes will sync as soon as you are back online.',
          'Sin conexión: tus cambios se sincronizarán al recuperar Internet.'
        )
      );
    } else if (res?.emailNotVerified) {
      hostCallbacks.showToast(
        L(
          'Confirmez d’abord votre adresse e-mail avec le code à 6 chiffres ci-dessus pour activer la synchronisation.',
          'Confirm your email address with the 6-digit code above first to enable cloud sync.',
          'Confirma primero tu correo electrónico con el código de 6 dígitos de arriba para activar la sincronización.'
        )
      );
    } else if (res?.validationFailed) {
      hostCallbacks.showToast(
        translateApiError(res.error) || L(
          'Un élément dépasse les limites de synchronisation (aucune donnée n’a été perdue localement).',
          'An item exceeds sync limits (no local data was lost).',
          'Un elemento supera los límites de sincronización (no se perdió ningún dato local).'
        )
      );
    } else {
      hostCallbacks.showToast(
        L(
          'Synchronisation impossible pour le moment. Vos données locales restent sauves.',
          'Sync unavailable right now. Your local data remains safe.',
          'No se puede sincronizar en este momento. Tus datos locales siguen a salvo.'
        )
      );
    }
    await renderAccountSheet();
  });

  const performCleanSignOut = async ({ switchAccount = false } = {}) => {
    if (signingOut) return;
    signingOut = true;
    switchBtn.disabled = true;
    logoutBtn.disabled = true;
    try {
      const online = navigator.onLine;
      const emailVerified = authState.user?.emailVerified !== false;
      let unsyncedMediaCount = 0;
      let localItemsCount = 0;
      try {
        const stats = await getLocalStorageStats();
        unsyncedMediaCount = Math.max(0, (stats.mediaCount || 0) - (stats.driveSyncedCount || 0));
        localItemsCount = (stats.prayersCount || 0) + (stats.novenasCount || 0) + (stats.intentionsCount || 0);
      } catch {
        unsyncedMediaCount = 0;
        localItemsCount = 0;
      }

      const mediaWarning = unsyncedMediaCount > 0
        ? L(
            `\n\nAttention : ${unsyncedMediaCount} document${unsyncedMediaCount > 1 ? 's' : ''} (PDF/photo) n’est pas encore sauvegardé sur Google Drive. Effacer l’appareil les supprimerait définitivement.`,
            `\n\nWarning: ${unsyncedMediaCount} ${unsyncedMediaCount === 1 ? 'file' : 'files'} (PDF/photo) ${unsyncedMediaCount === 1 ? 'is' : 'are'} not backed up to Google Drive yet. Clearing this device would permanently delete ${unsyncedMediaCount === 1 ? 'it' : 'them'}.`,
            `\n\nAtención: ${unsyncedMediaCount} ${unsyncedMediaCount === 1 ? 'documento' : 'documentos'} (PDF/foto) aún no ${unsyncedMediaCount === 1 ? 'está guardado' : 'están guardados'} en Google Drive. Borrar el dispositivo ${unsyncedMediaCount === 1 ? 'lo eliminaría' : 'los eliminaría'} permanentemente.`
          )
        : '';

      const ok = await uiConfirm({
        title: switchAccount
          ? L('Changer de compte ?', 'Switch account?', '¿Cambiar de cuenta?')
          : L('Se déconnecter ?', 'Sign out?', '¿Cerrar sesión?'),
        message: online
          ? L(
              `Vos textes sont synchronisés dans votre compte en ligne et resteront intacts.${mediaWarning}`,
              `Your text data is synced to your online account and will remain intact.${mediaWarning}`,
              `Tus textos están sincronizados en tu cuenta en línea y permanecerán intactos.${mediaWarning}`
            )
          : L(
              'Vous êtes actuellement hors connexion. La déconnexion fermera votre session sur cet appareil tout en conservant vos prières locales jusqu’à la prochaine connexion.',
              'You are currently offline. Signing out will close your session on this device while keeping your local prayers until you sign in again.',
              'Actualmente estás sin conexión. Cerrar sesión cerrará tu sesión en este dispositivo conservando tus oraciones locales hasta el próximo inicio de sesión.'
            ),
        confirmLabel: switchAccount ? L('Changer de compte', 'Switch account', 'Cambiar de cuenta') : t('account.logout'),
        danger: !switchAccount || unsyncedMediaCount > 0
      });
      if (!ok) return;

      let syncOk = false;
      if (online && emailVerified) {
        try {
          const syncRes = await hostCallbacks.onSynced({ force: true });
          syncOk = Boolean(syncRes?.ok);
        } catch {
          syncOk = false;
        }
      } else if (online && !emailVerified && localItemsCount === 0) {
        syncOk = true;
      }

      let shouldClearLocal = online && syncOk && unsyncedMediaCount === 0;
      if (online && (!syncOk || unsyncedMediaCount > 0)) {
        const reason = !emailVerified && localItemsCount > 0
          ? L(
              'Votre adresse e-mail n’a pas encore été confirmée : vos entrées locales n’ont pas été synchronisées en ligne.',
              'Your email address has not been confirmed yet: your local entries have not been synced online.',
              'Tu correo electrónico aún no ha sido confirmado: tus entradas locales no se han sincronizado en línea.'
            )
          : !syncOk
            ? L(
                'La synchronisation finale avec le serveur a échoué : des modifications récentes ne sont peut-être pas encore enregistrées en ligne.',
                'The final sync with the server failed: recent changes may not be saved online yet.',
                'La sincronización final con el servidor falló: es posible que los cambios recientes aún no se hayan guardado en línea.'
              )
            : L(
                `${unsyncedMediaCount} PDF ou photo${unsyncedMediaCount > 1 ? 's' : ''} se trouve${unsyncedMediaCount > 1 ? 'nt' : ''} uniquement sur cet appareil (non envoyé${unsyncedMediaCount > 1 ? 's' : ''} sur Google Drive).`,
                `${unsyncedMediaCount} PDF or ${unsyncedMediaCount === 1 ? 'photo exists' : 'photos exist'} only on this device (not uploaded to Google Drive).`,
                `${unsyncedMediaCount} PDF o ${unsyncedMediaCount === 1 ? 'foto solo se encuentra' : 'fotos solo se encuentran'} en este dispositivo (no ${unsyncedMediaCount === 1 ? 'subido' : 'subidos'} a Google Drive).`
              );
        const wipeAnyway = await uiConfirm({
          title: L('Effacer quand même les données locales ?', 'Clear local data anyway?', '¿Borrar los datos locales de todos modos?'),
          message: L(
            `${reason}\n\nSouhaitez-vous tout de même vider le carnet sur cet appareil ? Choisissez « Conserver sur l’appareil » pour vous déconnecter tout en conservant vos fichiers en sécurité sur l’appareil.`,
            `${reason}\n\nDo you still want to clear the notebook on this device? Choose “Keep on device” to sign out while keeping your files safely on this device.`,
            `${reason}\n\n¿Deseas vaciar de todos modos el cuaderno en este dispositivo? Elige «Conservar en el dispositivo» para cerrar sesión manteniendo tus archivos seguros en este dispositivo.`
          ),
          confirmLabel: L('Vider cet appareil', 'Clear this device', 'Vaciar este dispositivo'),
          cancelLabel: L('Conserver sur l’appareil', 'Keep on device', 'Conservar en el dispositivo'),
          danger: true
        });
        shouldClearLocal = Boolean(wipeAnyway);
      }

      let pushEndpoint = '';
      try {
        const sub = await getPushSubscription();
        pushEndpoint = sub?.endpoint || '';
        if (sub) await unsubscribeFromPush();
      } catch {
        // Ignoré
      }
      disconnectGoogleDrive({ persistSetting: false });
      pendingRecoveryKey = '';
      pendingDevVerifyCode = '';
      activeMode = 'login';
      await logoutAccount({ clearLocal: shouldClearLocal, pushEndpoint });
      hostCallbacks.onStatusChange('local');
      if (hostCallbacks.onLoggedOut) {
        await hostCallbacks.onLoggedOut();
      }
      hostCallbacks.showToast(
        shouldClearLocal
          ? (switchAccount
              ? L('Prêt pour la connexion à un autre compte', 'Ready to sign in to another account', 'Listo para iniciar sesión con otra cuenta')
              : L('Déconnecté proprement', 'Signed out cleanly', 'Sesión cerrada correctamente'))
          : L('Déconnecté (données locales conservées sur l’appareil)', 'Signed out (local data kept on this device)', 'Sesión cerrada (datos locales conservados en este dispositivo)')
      );
      await renderAccountSheet();
      if (switchAccount) {
        requestAnimationFrame(() => $('acc-email-input')?.focus());
      }
    } finally {
      signingOut = false;
      switchBtn.disabled = false;
      logoutBtn.disabled = false;
    }
  };

  const switchBtn = el('button', 'btn-secondary-ios', L('Changer de compte', 'Switch account', 'Cambiar de cuenta'));
  switchBtn.id = 'btn-account-switch';
  switchBtn.type = 'button';
  switchBtn.addEventListener('click', () => performCleanSignOut({ switchAccount: true }));

  const logoutBtn = el('button', 'btn-outline-ios btn-danger-outline', L('Se déconnecter de cet appareil', 'Sign out from this device', 'Cerrar sesión en este dispositivo'));
  logoutBtn.id = 'btn-account-logout';
  logoutBtn.type = 'button';
  logoutBtn.addEventListener('click', () => performCleanSignOut({ switchAccount: false }));

  btnStack.append(syncNowBtn, switchBtn, logoutBtn);
  profileCard.appendChild(btnStack);
  frag.appendChild(profileCard);

  await appendStorageAndDriveCard(frag);
  if (seq !== accountRenderSeq) return;

  const sessionsCard = el('div', 'info-block');
  sessionsCard.appendChild(el('h3', '', L('Appareils connectés', 'Connected devices', 'Dispositivos conectados')));
  const sessionsList = el('div', 'sessions-list');
  sessionsList.appendChild(
    el(
      'p',
      'field-help',
      navigator.onLine
        ? L('Chargement des appareils actifs…', 'Loading active devices…', 'Cargando dispositivos activos…')
        : L('Consultable dès le retour en ligne.', 'Available once back online.', 'Disponible al volver a conectarse.')
    )
  );
  sessionsCard.appendChild(sessionsList);
  frag.appendChild(sessionsCard);

  const pwDetails = el('details', 'account-advanced-details');
  pwDetails.appendChild(el('summary', 'account-advanced-summary', L('Changer mon mot de passe', 'Change my password', 'Cambiar mi contraseña')));
  const pwForm = el('form', 'account-advanced-body');
  const curPw = el('input', 'ios-input');
  curPw.type = 'password';
  curPw.required = true;
  curPw.autocomplete = 'current-password';
  curPw.placeholder = L('Mot de passe actuel', 'Current password', 'Contraseña actual');
  curPw.setAttribute('aria-label', curPw.placeholder);
  const nextPw = el('input', 'ios-input');
  nextPw.type = 'password';
  nextPw.required = true;
  nextPw.minLength = 10;
  nextPw.autocomplete = 'new-password';
  nextPw.placeholder = t('account.passwordNewLabel');
  nextPw.setAttribute('aria-label', nextPw.placeholder);
  const pwSubmit = el('button', 'btn-secondary-ios', L('Mettre à jour le mot de passe', 'Update password', 'Actualizar contraseña'));
  pwSubmit.type = 'submit';
  pwForm.append(curPw, nextPw, pwSubmit);
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    pwSubmit.disabled = true;
    try {
      const chRes = await changePassword({ currentPassword: curPw.value, newPassword: nextPw.value });
      curPw.value = '';
      nextPw.value = '';
      if (chRes?.recoveryKey) pendingRecoveryKey = chRes.recoveryKey;
      hostCallbacks.showToast(L('Mot de passe mis à jour + nouvelle clé de secours générée ✓', 'Password updated + new recovery key generated ✓', 'Contraseña actualizada + nueva clave de recuperación generada ✓'));
      await renderAccountSheet();
    } catch (err) {
      hostCallbacks.showToast(translateApiError(err?.message) || L('Modification impossible.', 'Unable to update password.', 'No se pudo cambiar la contraseña.'));
      pwSubmit.disabled = false;
    }
  });
  pwDetails.appendChild(pwForm);
  frag.appendChild(pwDetails);

  // Droit à l'effacement (RGPD) : suppression définitive du compte et de toutes les données
  const delDetails = el('details', 'account-advanced-details account-danger-details');
  delDetails.appendChild(el('summary', 'account-advanced-summary account-danger-summary', L('Supprimer définitivement mon compte', 'Permanently delete my account', 'Eliminar permanentemente mi cuenta')));
  const delForm = el('form', 'account-advanced-body');
  delForm.appendChild(
    el(
      'p',
      'field-help',
      L(
        'Cette action efface définitivement votre compte, vos prières, vos neuvaines et vos intentions du serveur et de cet appareil. Pensez à exporter une sauvegarde (.json) avant si besoin.',
        'This action permanently deletes your account, prayers, novenas, and intentions from both the server and this device. Remember to export a backup (.json) first if needed.',
        'Esta acción elimina permanentemente tu cuenta, oraciones, novenas e intenciones del servidor y de este dispositivo. Recuerda exportar una copia de seguridad (.json) antes si lo necesitas.'
      )
    )
  );
  const delPw = el('input', 'ios-input');
  delPw.id = 'acc-delete-password-input';
  delPw.type = 'password';
  delPw.required = true;
  delPw.autocomplete = 'current-password';
  delPw.placeholder = L(
    'Mot de passe actuel ou clé de secours (compte Google)',
    'Current password or recovery key (Google account)',
    'Contraseña actual o clave de recuperación (cuenta Google)'
  );
  delPw.setAttribute('aria-label', delPw.placeholder);
  const delSubmit = el('button', 'btn-danger-ios', L('Supprimer mon compte', 'Delete my account', 'Eliminar mi cuenta'));
  delSubmit.id = 'btn-account-delete-submit';
  delSubmit.type = 'submit';
  delForm.append(delPw, delSubmit);
  delForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!navigator.onLine) {
      hostCallbacks.showToast(L('Connexion Internet requise pour supprimer votre compte.', 'An Internet connection is required to delete your account.', 'Se requiere conexión a Internet para eliminar tu cuenta.'));
      return;
    }
    const confirmed = await uiConfirm({
      title: L('Supprimer définitivement votre compte ?', 'Permanently delete your account?', '¿Eliminar permanentemente tu cuenta?'),
      message: L('Toutes vos données synchronisées et locales seront effacées de façon irréversible.', 'All your synced and local data will be permanently erased.', 'Todos tus datos sincronizados y locales se borrarán de forma irreversible.'),
      confirmLabel: L('Supprimer définitivement', 'Delete permanently', 'Eliminar permanentemente'),
      danger: true
    });
    if (!confirmed) return;
    delSubmit.disabled = true;
    try {
      try { await unsubscribeFromPush(); } catch { /* ignoré */ }
      disconnectGoogleDrive({ persistSetting: false });
      const rawSecret = String(delPw.value || '').trim();
      const isRecoveryKey = /^[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3,}$/i.test(rawSecret);
      await deleteAccount(isRecoveryKey ? { recoveryKey: rawSecret } : { password: delPw.value });
      pendingRecoveryKey = '';
      pendingDevVerifyCode = '';
      activeMode = 'login';
      hostCallbacks.onStatusChange('local');
      if (hostCallbacks.onLoggedOut) await hostCallbacks.onLoggedOut();
      hostCallbacks.showToast(L('Compte et données supprimés ✓', 'Account and data deleted ✓', 'Cuenta y datos eliminados ✓'));
      await renderAccountSheet();
    } catch (err) {
      hostCallbacks.showToast(translateApiError(err?.message) || L('Suppression impossible.', 'Unable to delete account.', 'No se pudo eliminar la cuenta.'));
      delSubmit.disabled = false;
    }
  });
  delDetails.appendChild(delForm);
  frag.appendChild(delDetails);
  if (seq !== accountRenderSeq) return;
  body.replaceChildren(frag);

  if (navigator.onLine) {
    try {
      const data = await listSessions();
      if (seq !== accountRenderSeq) return;
      if (data?.user) {
        const used = Number(data.user.textBytesUsed) || 0;
        const max = Number(data.user.maxTextBytes) || 2097152;
        const pct = Math.min(100, Math.round((used / max) * 100));
        quotaSlot.classList.remove('hidden');
        quotaSlot.replaceChildren();
        const track = el('div', 'progress-track');
        const fill = el('div', 'progress-fill');
        fill.style.width = `${Math.max(2, pct)}%`;
        track.appendChild(fill);
        quotaSlot.append(
          track,
          el(
            'span',
            'storage-bar-label',
            L(
              `Cloud texte : ${formatBytes(used)} / ${formatBytes(max)}`,
              `Cloud text: ${formatBytes(used)} / ${formatBytes(max)}`,
              `Texto en la nube: ${formatBytes(used)} / ${formatBytes(max)}`
            )
          )
        );
      }

      sessionsList.replaceChildren();
      const rows = data?.sessions || [];
      if (rows.length === 0) {
        sessionsList.appendChild(el('p', 'field-help', L('Aucune autre session active.', 'No other active sessions.', 'No hay otras sesiones activas.')));
      } else {
        for (const s of rows) {
          const item = el('div', 'session-row');
          const info = el('div', 'session-row-info');
          const title = el('strong', '', s.deviceLabel || L('Appareil', 'Device', 'Dispositivo'));
          if (s.isCurrent) {
            const pill = el('span', 'badge-novena', L('Cet appareil', 'This device', 'Este dispositivo'));
            const titleLine = el('div', 'session-title-line');
            titleLine.append(title, pill);
            info.appendChild(titleLine);
          } else {
            info.appendChild(title);
          }
          info.appendChild(
            el(
              'span',
              'session-meta',
              L(
                `Vu le ${formatDateTime(s.lastSeenAt)}`,
                `Last seen ${formatDateTime(s.lastSeenAt)}`,
                `Último acceso: ${formatDateTime(s.lastSeenAt)}`
              )
            )
          );
          item.appendChild(info);

          if (!s.isCurrent) {
            const revBtn = el('button', 'btn-outline-ios session-revoke-btn', L('Révoquer', 'Revoke', 'Revocar'));
            revBtn.type = 'button';
            revBtn.addEventListener('click', async () => {
              revBtn.disabled = true;
              try {
                await revokeSession(s.id);
                hostCallbacks.showToast(L('Appareil déconnecté ✓', 'Device signed out ✓', 'Dispositivo desconectado ✓'));
                await renderAccountSheet();
              } catch {
                hostCallbacks.showToast(L('Impossible de révoquer cette session.', 'Unable to revoke this session.', 'No se pudo revocar esta sesión.'));
                revBtn.disabled = false;
              }
            });
            item.appendChild(revBtn);
          }
          sessionsList.appendChild(item);
        }
      }
    } catch {
      sessionsList.replaceChildren(
        el(
          'p',
          'field-help',
          L(
            'Impossible de charger la liste des appareils (mode hors connexion).',
            'Unable to load device list (offline mode).',
            'No se puede cargar la lista de dispositivos (modo sin conexión).'
          )
        )
      );
    }
  }
}

export async function renderAccountSheet() {
  const body = $('account-sheet-body');
  if (!body) return;
  const seq = ++accountRenderSeq;
  cleanupTurnstileWidget();

  const authState = getAuthState();
  const titleEl = $('sheet-account-title');
  if (titleEl) {
    titleEl.textContent = authState.signedIn
      ? L('Mon compte & Synchro', 'My Account & Sync', 'Mi cuenta y sincronización')
      : L('Compte', 'Account', 'Cuenta');
  }

  if (authState.signedIn) {
    preloadGoogleIdentityServices();
    await renderSignedInView(body, authState, seq);
  } else {
    await renderGuestView(body, seq);
  }
}

export async function openAccountSheet(callbacks = {}) {
  hostCallbacks = { ...hostCallbacks, ...callbacks };
  if (activeMode === 'forgot') activeMode = 'login';
  await renderAccountSheet();
}

if (typeof window !== 'undefined') {
  window.addEventListener('mpq:lang-changed', () => {
    const sheet = $('sheet-account');
    if (sheet && !sheet.classList.contains('hidden')) {
      renderAccountSheet();
    }
  });
}
