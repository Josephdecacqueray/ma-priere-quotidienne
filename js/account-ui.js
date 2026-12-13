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
import { t } from './i18n.js';
import { getLocalStorageStats, getBackupWitness, requestPersistentStorage } from './db.js';
import { uiConfirm } from './dialogs.js';
import {
  isDriveSyncEnabled,
  isDriveConfigured,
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
  onSynced: async () => {},
  onStatusChange: () => {},
  showToast: () => {},
  closeSheet: () => {}
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function formatSize(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} o`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} Ko`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function formatDateTime(ts) {
  if (!ts) return 'jamais';
  try {
    return new Date(ts).toLocaleDateString('fr-FR', {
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
          reject(new Error('Turnstile indisponible'));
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
        reject(new Error('Turnstile indisponible'));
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
  const waitHint = el('span', 'field-help', 'Vérification de sécurité en cours…');
  slotEl.replaceChildren(waitHint);

  try {
    const ts = await loadTurnstileScript();
    if (seq !== turnstileMountSeq || !slotEl.isConnected) return;

    slotEl.replaceChildren();
    turnstileWidgetId = ts.render(slotEl, {
      sitekey: cfg.turnstileSiteKey,
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
      size: 'flexible',
      language: 'fr',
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
      el('span', 'field-help', 'Module anti-robot bloqué par votre réseau ou bloqueur. Autorisez challenges.cloudflare.com puis réessayez.')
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

    card.appendChild(el('h3', '', 'Mot de passe oublié'));
    if (emailResetReady) {
      const mTabs = el('div', 'segmented-control account-tabs-two');
      mTabs.setAttribute('role', 'tablist');
      [
        { id: 'email', label: 'Par e-mail' },
        { id: 'key', label: 'Par clé' }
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
              ? `Un code à 6 chiffres a été envoyé à ${forgotEmailSentTo} (valable 15 minutes).`
              : 'Saisissez votre adresse e-mail pour recevoir un code de réinitialisation à 6 chiffres.')
          : 'Saisissez votre adresse e-mail, la clé de récupération fournie lors de la création de votre compte, puis choisissez un nouveau mot de passe.'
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
  const emailLabel = el('label', 'field-label', 'Adresse e-mail');
  emailLabel.htmlFor = 'acc-email-input';
  const emailInput = el('input', 'ios-input');
  emailInput.id = 'acc-email-input';
  emailInput.name = 'username';
  emailInput.type = 'email';
  emailInput.required = true;
  emailInput.autocomplete = 'username';
  emailInput.inputMode = 'email';
  emailInput.placeholder = 'prenom@exemple.fr';
  if (isForgotEmailStep2) emailInput.value = forgotEmailSentTo;
  emailField.append(emailLabel, emailInput);
  form.appendChild(emailField);

  let recoveryInput = null;
  let codeInput = null;
  if (activeMode === 'forgot' && !isForgotEmailStep1 && !isForgotEmailStep2) {
    const recField = el('div', 'form-field');
    const recLabel = el('label', 'field-label', 'Clé de récupération');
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
    const codeLabel = el('label', 'field-label', 'Code à 6 chiffres reçu par e-mail');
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
      activeMode === 'forgot' ? 'Nouveau mot de passe (10 caractères min.)' : 'Mot de passe'
    );
    pwLabel.htmlFor = 'acc-password-input';
    pwInput = el('input', 'ios-input');
    pwInput.id = 'acc-password-input';
    pwInput.name = 'password';
    pwInput.type = 'password';
    pwInput.required = true;
    pwInput.minLength = activeMode === 'login' ? 1 : 10;
    pwInput.autocomplete = activeMode === 'login' ? 'current-password' : 'new-password';
    pwInput.placeholder = activeMode === 'login' ? 'Votre mot de passe' : 'Au moins 10 caractères';
    pwField.append(pwLabel, pwInput);
    if (activeMode !== 'login') {
      pwField.appendChild(
        el('p', 'field-help', 'Choisissez au moins 10 caractères. Votre appareil pourra enregistrer ce mot de passe automatiquement.')
      );
    }
    form.appendChild(pwField);
  }

  const tsSlot = el('div', 'turnstile-slot hidden');
  form.appendChild(tsSlot);
  form.appendChild(errBox);

  const submitBtn = el(
    'button',
    'btn-primary-ios',
    activeMode === 'login'
      ? 'Se connecter'
      : activeMode === 'register'
        ? 'Créer mon compte gratuit'
        : isForgotEmailStep1
          ? 'Envoyer le code par e-mail'
          : 'Réinitialiser mon mot de passe'
  );
  submitBtn.id = 'btn-account-submit';
  submitBtn.type = 'submit';
  if (!apiUrl) submitBtn.disabled = true;
  form.appendChild(submitBtn);

  if (activeMode === 'login') {
    const forgotBtn = el('button', 'account-forgot-link', 'Mot de passe oublié ?');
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
        'Votre carnet reste toujours accessible localement sur cet appareil : vous pouvez aussi exporter une sauvegarde (.json) depuis les informations.'
      )
    );
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    errBox.textContent = '';

    if (!navigator.onLine) {
      errBox.textContent = 'Connexion Internet requise pour se connecter ou créer un compte.';
      errBox.classList.remove('hidden');
      return;
    }

    if (turnstileRequired && !turnstileToken) {
      errBox.textContent = 'Patientez une seconde ou validez la case de vérification anti-robot ci-dessus, puis réessayez.';
      errBox.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = 'Traitement en cours…';

    try {
      if (activeMode === 'login') {
        await loginAccount({
          email: emailInput.value.trim(),
          password: pwInput.value,
          turnstileToken
        });
        hostCallbacks.showToast('Connecté ✓ Synchronisation en cours…');
      } else if (activeMode === 'register') {
        const res = await registerAccount({
          email: emailInput.value.trim(),
          password: pwInput.value,
          turnstileToken
        });
        pendingRecoveryKey = res.recoveryKey || '';
        pendingDevVerifyCode = res.devVerifyCode || '';
        hostCallbacks.showToast(
          res.verificationSent
            ? 'Compte créé ✓ Un code de confirmation a été envoyé par e-mail.'
            : 'Compte créé ✓ Notez votre clé de récupération !'
        );
      } else if (isForgotEmailStep1) {
        const emailVal = emailInput.value.trim();
        await requestEmailResetCode({ email: emailVal, turnstileToken });
        forgotEmailSentTo = emailVal;
        cleanupTurnstileWidget();
        hostCallbacks.showToast('Code envoyé par e-mail (valable 15 min) ✓');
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
        hostCallbacks.showToast('Mot de passe réinitialisé ✓');
      } else {
        const res = await recoverAccount({
          email: emailInput.value.trim(),
          recoveryKey: recoveryInput.value.trim(),
          newPassword: pwInput.value,
          turnstileToken
        });
        pendingRecoveryKey = res.recoveryKey || '';
        activeMode = 'login';
        hostCallbacks.showToast('Mot de passe réinitialisé ✓');
      }

      cleanupTurnstileWidget();
      await requestPersistentStorage();
      await hostCallbacks.onSynced();
      await renderAccountSheet();
    } catch (err) {
      errBox.textContent = err?.message || 'Erreur d’authentification.';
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
    divider.appendChild(el('span', '', 'ou'));
    card.appendChild(divider);

    const gSlot = el('div', 'account-google-slot');
    const gBtn = el('button', 'btn-outline-ios account-google-btn', t('account.googleBtn'));
    gBtn.id = 'btn-google-signin';
    gBtn.type = 'button';
    gBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        errBox.textContent = 'Connexion Internet requise pour se connecter avec Google.';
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
                reject(new Error('Google Sign-In indisponible sur ce réseau.'));
              };
              document.head.appendChild(s);
            });
          }
          await gisIdScriptPromise;
        }
        if (!window.google?.accounts?.id) {
          throw new Error('Google Sign-In indisponible.');
        }
        window.google.accounts.id.initialize({
          client_id: gClientId,
          callback: async (resp) => {
            try {
              if (!resp?.credential) throw new Error('Jeton Google manquant.');
              const out = await loginWithGoogleIdToken({ idToken: resp.credential });
              if (out.recoveryKey) pendingRecoveryKey = out.recoveryKey;
              await requestPersistentStorage();
              await hostCallbacks.onSynced();
              hostCallbacks.showToast('Connecté avec Google ✓');
              await renderAccountSheet();
            } catch (e2) {
              errBox.textContent = e2?.message || 'Connexion Google échouée.';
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
                width: 280
              });
            } catch {
              gBtn.disabled = false;
            }
          }
        });
        setTimeout(() => { gBtn.disabled = false; }, 1800);
      } catch (gErr) {
        errBox.textContent = gErr?.message || 'Connexion Google indisponible. Utilisez votre e-mail et mot de passe ci-dessus.';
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
  driveCard.appendChild(el('h3', '', 'PDF, Photos & Sauvegarde'));

  driveCard.appendChild(
    el(
      'p',
      'field-help',
      `Stockage local : ${stats.mediaCount} fichier${stats.mediaCount > 1 ? 's' : ''} (${formatSize(stats.mediaBytes)}) conservé${stats.mediaCount > 1 ? 's' : ''} hors connexion sur cet appareil${stats.persisted ? ' · stockage persistant activé ✓' : ''}.`
    )
  );

  if (stats.quotaBytes > 0) {
    const pct = Math.min(100, Math.round((stats.usageBytes / stats.quotaBytes) * 100));
    const barWrap = el('div', 'storage-bar-wrap');
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${Math.max(2, pct)}%`;
    track.appendChild(fill);
    const capLabel = el('span', 'storage-bar-label', `${formatSize(stats.usageBytes)} / ${formatSize(stats.quotaBytes)} disponibles sur cet appareil`);
    barWrap.append(track, capLabel);
    driveCard.appendChild(barWrap);
  }

  const witnessLines = [];
  if (witness.lastSyncAt) witnessLines.push(`Synchro cloud : ${formatDateTime(witness.lastSyncAt)}`);
  if (witness.lastDriveSyncAt) witnessLines.push(`Google Drive : ${formatDateTime(witness.lastDriveSyncAt)}`);
  witnessLines.push(`Export .json : ${formatDateTime(witness.lastBackupExportAt)}`);
  driveCard.appendChild(el('p', 'field-help backup-witness-inline', witnessLines.join(' · ')));

  if (isDriveConfigured()) {
    const driveEnabled = isDriveSyncEnabled();
    const stack = el('div', 'info-btn-stack');

    const toggleDriveBtn = el(
      'button',
      driveEnabled ? 'btn-secondary-ios' : 'btn-primary-ios',
      driveEnabled
        ? `Google Drive personnel relié (${stats.driveSyncedCount}/${stats.mediaCount} synchronisés)`
        : 'Synchroniser mes PDF sur mon Google Drive personnel'
    );
    toggleDriveBtn.id = 'btn-drive-connect';
    toggleDriveBtn.type = 'button';
    toggleDriveBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        hostCallbacks.showToast('Connexion Internet requise pour relier Google Drive.');
        return;
      }
      toggleDriveBtn.disabled = true;
      try {
        await connectGoogleDrive({ prompt: driveEnabled ? '' : 'consent' });
        const res = await syncAllMediaWithDrive();
        await hostCallbacks.onSynced();
        const parts = [];
        if (res.uploaded > 0) parts.push(`${res.uploaded} envoyé${res.uploaded > 1 ? 's' : ''}`);
        if (res.downloaded > 0) parts.push(`${res.downloaded} récupéré${res.downloaded > 1 ? 's' : ''}`);
        hostCallbacks.showToast(
          parts.length > 0
            ? `Google Drive : ${parts.join(', ')} ✓`
            : 'Google Drive personnel synchronisé ✓'
        );
        await renderAccountSheet();
      } catch (err) {
        hostCallbacks.showToast(err?.message || 'Connexion Google Drive annulée.');
        toggleDriveBtn.disabled = false;
      }
    });
    stack.appendChild(toggleDriveBtn);

    if (driveEnabled) {
      const disconnectBtn = el('button', 'btn-outline-ios', 'Déconnecter Google Drive');
      disconnectBtn.id = 'btn-drive-disconnect';
      disconnectBtn.type = 'button';
      disconnectBtn.addEventListener('click', async () => {
        disconnectGoogleDrive();
        await hostCallbacks.onSynced();
        hostCallbacks.showToast('Synchronisation Google Drive désactivée');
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
      vCard.appendChild(el('p', 'field-help', `Code de test local : ${pendingDevVerifyCode}`));
    }
    const vForm = el('form', 'account-form');
    const vErr = el('p', 'account-error-msg hidden');
    const vInput = el('input', 'ios-input account-mono-input');
    vInput.id = 'acc-verify-code-input';
    vInput.type = 'text';
    vInput.inputMode = 'numeric';
    vInput.maxLength = 6;
    vInput.placeholder = '000000';
    vInput.setAttribute('aria-label', 'Code de confirmation à 6 chiffres');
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
        hostCallbacks.showToast('Nouveau code envoyé ✓');
        await renderAccountSheet();
      } catch (err) {
        vErr.textContent = err?.message || 'Impossible de renvoyer le code.';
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
        hostCallbacks.showToast('Adresse e-mail confirmée ✓');
        await renderAccountSheet();
      } catch (err) {
        vErr.textContent = err?.message || 'Code invalide ou expiré.';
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
    keyCard.appendChild(el('strong', 'recovery-key-title', 'Clé de récupération (affichée une seule fois)'));
    keyCard.appendChild(
      el(
        'p',
        'field-help',
        'Conservez cette clé en lieu sûr (ex. gestionnaire de mots de passe ou note sécurisée) : elle sert en cas de mot de passe oublié.'
      )
    );
    const codeEl = el('code', 'recovery-key-code', pendingRecoveryKey);
    codeEl.id = 'recovery-key-value';
    keyCard.appendChild(codeEl);

    const actions = el('div', 'recovery-key-actions');
    const copyBtn = el('button', 'btn-primary-ios', 'Copier la clé');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pendingRecoveryKey);
        hostCallbacks.showToast('Clé copiée ✓');
      } catch {
        hostCallbacks.showToast('Sélectionnez et copiez la clé manuellement.');
      }
    });
    const dismissBtn = el('button', 'btn-outline-ios', 'Je l’ai bien notée');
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
  profileMeta.appendChild(el('h3', '', 'Mon compte'));
  profileMeta.appendChild(el('p', 'account-email-line', authState.user?.email || 'Compte connecté'));
  profileHead.append(avatarWrap, profileMeta);
  profileCard.appendChild(profileHead);
  profileCard.appendChild(
    el(
      'p',
      'field-help',
      `Session persistante active jusqu’au ${formatDateTime(authState.refreshExpiresAt)} (renouvelée automatiquement).`
    )
  );

  const quotaSlot = el('div', 'storage-bar-wrap hidden');
  quotaSlot.id = 'account-text-quota-wrap';
  profileCard.appendChild(quotaSlot);

  const btnStack = el('div', 'info-btn-stack');
  const syncNowBtn = el('button', 'btn-primary-ios', 'Synchroniser maintenant');
  syncNowBtn.id = 'btn-account-sync-now';
  syncNowBtn.type = 'button';
  syncNowBtn.addEventListener('click', async () => {
    if (!navigator.onLine) {
      hostCallbacks.showToast('Hors connexion : vos modifications partiront dès le retour d’Internet.');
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
      hostCallbacks.showToast('Carnet synchronisé ✓');
    } else if (res?.quotaExceeded) {
      hostCallbacks.showToast('Plafond 2 Mo de texte atteint. Utilisez Google Drive pour vos PDF.');
    } else if (res?.rateLimited) {
      hostCallbacks.showToast('Trop de synchronisations rapprochées. Réessayez dans un instant.');
    } else if (res?.offline) {
      hostCallbacks.showToast('Hors connexion : vos modifications partiront dès le retour d’Internet.');
    } else {
      hostCallbacks.showToast('Synchronisation impossible pour le moment. Vos données locales restent sauves.');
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
      let unsyncedMediaCount = 0;
      try {
        const stats = await getLocalStorageStats();
        unsyncedMediaCount = Math.max(0, (stats.mediaCount || 0) - (stats.driveSyncedCount || 0));
      } catch {
        unsyncedMediaCount = 0;
      }

      const mediaWarning = unsyncedMediaCount > 0
        ? `\n\nAttention : ${unsyncedMediaCount} document${unsyncedMediaCount > 1 ? 's' : ''} (PDF/photo) n’est pas encore sauvegardé sur Google Drive. Effacer l’appareil les supprimerait définitivement.`
        : '';

      const ok = await uiConfirm({
        title: switchAccount ? 'Changer de compte ?' : 'Se déconnecter ?',
        message: online
          ? `Vos textes sont synchronisés dans votre compte en ligne et resteront intacts.${mediaWarning}`
          : 'Vous êtes actuellement hors connexion. La déconnexion fermera votre session sur cet appareil tout en conservant vos prières locales jusqu’à la prochaine connexion.',
        confirmLabel: switchAccount ? 'Changer de compte' : 'Se déconnecter',
        danger: !switchAccount || unsyncedMediaCount > 0
      });
      if (!ok) return;

      let syncOk = false;
      if (online) {
        try {
          const syncRes = await hostCallbacks.onSynced({ force: true });
          syncOk = Boolean(syncRes?.ok);
        } catch {
          syncOk = false;
        }
      }

      let shouldClearLocal = online && syncOk && unsyncedMediaCount === 0;
      if (online && (!syncOk || unsyncedMediaCount > 0)) {
        const reason = !syncOk
          ? 'La synchronisation finale avec le serveur a échoué : des modifications récentes ne sont peut-être pas encore enregistrées en ligne.'
          : `${unsyncedMediaCount} PDF ou photo${unsyncedMediaCount > 1 ? 's' : ''} se trouve${unsyncedMediaCount > 1 ? 'nt' : ''} uniquement sur cet appareil (non envoyé${unsyncedMediaCount > 1 ? 's' : ''} sur Google Drive).`;
        const wipeAnyway = await uiConfirm({
          title: 'Effacer quand même les données locales ?',
          message: `${reason}\n\nSouhaitez-vous tout de même vider le carnet sur cet appareil ? Choisissez « Annuler » pour vous déconnecter tout en conservant vos fichiers en sécurité sur l’appareil.`,
          confirmLabel: 'Vider cet appareil',
          cancelLabel: 'Conserver sur l’appareil',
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
          ? (switchAccount ? 'Prêt pour la connexion à un autre compte' : 'Déconnecté proprement')
          : 'Déconnecté (données locales conservées sur l’appareil)'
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

  const switchBtn = el('button', 'btn-secondary-ios', 'Changer de compte');
  switchBtn.id = 'btn-account-switch';
  switchBtn.type = 'button';
  switchBtn.addEventListener('click', () => performCleanSignOut({ switchAccount: true }));

  const logoutBtn = el('button', 'btn-outline-ios btn-danger-outline', 'Se déconnecter de cet appareil');
  logoutBtn.id = 'btn-account-logout';
  logoutBtn.type = 'button';
  logoutBtn.addEventListener('click', () => performCleanSignOut({ switchAccount: false }));

  btnStack.append(syncNowBtn, switchBtn, logoutBtn);
  profileCard.appendChild(btnStack);
  frag.appendChild(profileCard);

  await appendStorageAndDriveCard(frag);
  if (seq !== accountRenderSeq) return;

  const sessionsCard = el('div', 'info-block');
  sessionsCard.appendChild(el('h3', '', 'Appareils connectés'));
  const sessionsList = el('div', 'sessions-list');
  sessionsList.appendChild(
    el('p', 'field-help', navigator.onLine ? 'Chargement des appareils actifs…' : 'Consultable dès le retour en ligne.')
  );
  sessionsCard.appendChild(sessionsList);
  frag.appendChild(sessionsCard);

  const pwDetails = el('details', 'account-advanced-details');
  pwDetails.appendChild(el('summary', 'account-advanced-summary', 'Changer mon mot de passe'));
  const pwForm = el('form', 'account-advanced-body');
  const curPw = el('input', 'ios-input');
  curPw.type = 'password';
  curPw.required = true;
  curPw.autocomplete = 'current-password';
  curPw.placeholder = 'Mot de passe actuel';
  const nextPw = el('input', 'ios-input');
  nextPw.type = 'password';
  nextPw.required = true;
  nextPw.minLength = 10;
  nextPw.autocomplete = 'new-password';
  nextPw.placeholder = 'Nouveau mot de passe (10 caractères min.)';
  const pwSubmit = el('button', 'btn-secondary-ios', 'Mettre à jour le mot de passe');
  pwSubmit.type = 'submit';
  pwForm.append(curPw, nextPw, pwSubmit);
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    pwSubmit.disabled = true;
    try {
      await changePassword({ currentPassword: curPw.value, newPassword: nextPw.value });
      curPw.value = '';
      nextPw.value = '';
      hostCallbacks.showToast('Mot de passe mis à jour (autres appareils déconnectés) ✓');
      await renderAccountSheet();
    } catch (err) {
      hostCallbacks.showToast(err?.message || 'Modification impossible.');
      pwSubmit.disabled = false;
    }
  });
  pwDetails.appendChild(pwForm);
  frag.appendChild(pwDetails);

  // Droit à l'effacement (RGPD) : suppression définitive du compte et de toutes les données
  const delDetails = el('details', 'account-advanced-details account-danger-details');
  delDetails.appendChild(el('summary', 'account-advanced-summary account-danger-summary', 'Supprimer définitivement mon compte'));
  const delForm = el('form', 'account-advanced-body');
  delForm.appendChild(
    el(
      'p',
      'field-help',
      'Cette action efface définitivement votre compte, vos prières, vos neuvaines et vos intentions du serveur et de cet appareil. Pensez à exporter une sauvegarde (.json) avant si besoin.'
    )
  );
  const delPw = el('input', 'ios-input');
  delPw.id = 'acc-delete-password-input';
  delPw.type = 'password';
  delPw.required = true;
  delPw.autocomplete = 'current-password';
  delPw.placeholder = 'Confirmez votre mot de passe actuel';
  const delSubmit = el('button', 'btn-danger-ios', 'Supprimer mon compte');
  delSubmit.id = 'btn-account-delete-submit';
  delSubmit.type = 'submit';
  delForm.append(delPw, delSubmit);
  delForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!navigator.onLine) {
      hostCallbacks.showToast('Connexion Internet requise pour supprimer votre compte.');
      return;
    }
    const confirmed = await uiConfirm({
      title: 'Supprimer définitivement votre compte ?',
      message: 'Toutes vos données synchronisées et locales seront effacées de façon irréversible.',
      confirmLabel: 'Supprimer définitivement',
      danger: true
    });
    if (!confirmed) return;
    delSubmit.disabled = true;
    try {
      try { await unsubscribeFromPush(); } catch { /* ignoré */ }
      disconnectGoogleDrive({ persistSetting: false });
      await deleteAccount({ password: delPw.value });
      pendingRecoveryKey = '';
      pendingDevVerifyCode = '';
      activeMode = 'login';
      hostCallbacks.onStatusChange('local');
      if (hostCallbacks.onLoggedOut) await hostCallbacks.onLoggedOut();
      hostCallbacks.showToast('Compte et données supprimés ✓');
      await renderAccountSheet();
    } catch (err) {
      hostCallbacks.showToast(err?.message || 'Suppression impossible.');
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
        quotaSlot.append(track, el('span', 'storage-bar-label', `Cloud texte : ${formatSize(used)} / ${formatSize(max)}`));
      }

      sessionsList.replaceChildren();
      const rows = data?.sessions || [];
      if (rows.length === 0) {
        sessionsList.appendChild(el('p', 'field-help', 'Aucune autre session active.'));
      } else {
        for (const s of rows) {
          const item = el('div', 'session-row');
          const info = el('div', 'session-row-info');
          const title = el('strong', '', s.deviceLabel || 'Appareil');
          if (s.isCurrent) {
            const pill = el('span', 'badge-novena', 'Cet appareil');
            const titleLine = el('div', 'session-title-line');
            titleLine.append(title, pill);
            info.appendChild(titleLine);
          } else {
            info.appendChild(title);
          }
          info.appendChild(el('span', 'session-meta', `Vu le ${formatDateTime(s.lastSeenAt)}`));
          item.appendChild(info);

          if (!s.isCurrent) {
            const revBtn = el('button', 'btn-outline-ios session-revoke-btn', 'Révoquer');
            revBtn.type = 'button';
            revBtn.addEventListener('click', async () => {
              revBtn.disabled = true;
              try {
                await revokeSession(s.id);
                hostCallbacks.showToast('Appareil déconnecté ✓');
                await renderAccountSheet();
              } catch {
                hostCallbacks.showToast('Impossible de révoquer cette session.');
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
        el('p', 'field-help', 'Impossible de charger la liste des appareils (mode hors connexion).')
      );
    }
  }
}

export async function renderAccountSheet() {
  const body = $('account-sheet-body');
  if (!body) return;
  const seq = ++accountRenderSeq;
  cleanupTurnstileWidget();
  body.replaceChildren();

  const authState = getAuthState();
  const titleEl = $('sheet-account-title');
  if (titleEl) {
    titleEl.textContent = authState.signedIn ? 'Mon compte & Synchro' : 'Compte';
  }

  if (authState.signedIn) {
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
