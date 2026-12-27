/* =========================================================
   INTERNATIONALISATION COMPLÈTE FR / EN / ES (100 % HORS LIGNE)
   - Langues supportées : Français (fr), English (en), Español (es)
   - Persistance locale (mpq_lang) + synchro cloud (settings.lang)
   - Traduction instantanée sans rechargement de toute l'interface
   - Dictionnaires modulaires : i18n-fr.js, i18n-en.js, i18n-es.js
   ========================================================= */

import { DICT_FR } from './i18n-fr.js';
import { DICT_EN } from './i18n-en.js';
import { DICT_ES } from './i18n-es.js';

export const LANG_STORAGE_KEY = 'mpq_lang';
export const SUPPORTED_LANGS = [
  { code: 'fr', label: 'Français', native: 'Français', locale: 'fr-FR' },
  { code: 'en', label: 'English', native: 'English', locale: 'en-US' },
  { code: 'es', label: 'Español', native: 'Español', locale: 'es-ES' }
];

const DICT = {
  fr: DICT_FR,
  en: DICT_EN,
  es: DICT_ES
};

export function getI18nDictionaries() {
  return DICT;
}

const API_ERROR_MAP = {
  'Authentification requise.': {
    en: 'Authentication required.',
    es: 'Se requiere autenticación.'
  },
  'Authentification administrateur requise.': {
    en: 'Administrator authentication required.',
    es: 'Se requiere autenticación de administrador.'
  },
  'Accès strictement réservé à l’administrateur.': {
    en: 'Access strictly restricted to the administrator.',
    es: 'Acceso estrictamente reservado al administrador.'
  },
  'Format de données invalide.': {
    en: 'Invalid data format.',
    es: 'Formato de datos no válido.'
  },
  'Origine non autorisée.': {
    en: 'Unauthorized origin.',
    es: 'Origen no autorizado.'
  },
  'Requête trop volumineuse.': {
    en: 'Request payload too large.',
    es: 'Solicitud demasiado grande.'
  },
  'Route admin introuvable.': {
    en: 'Admin route not found.',
    es: 'Ruta de administración no encontrada.'
  },
  'Route introuvable.': {
    en: 'Route not found.',
    es: 'Ruta no encontrada.'
  },
  'Erreur interne temporaire.': {
    en: 'Temporary server error. Please try again.',
    es: 'Error interno temporal. Inténtalo de nuevo.'
  },
  'Identifiants invalides.': {
    en: 'Invalid email or password.',
    es: 'Credenciales no válidas.'
  },
  'Veuillez indiquer une adresse e-mail valide.': {
    en: 'Please enter a valid email address.',
    es: 'Introduce una dirección de correo electrónico válida.'
  },
  'Vérification anti-robot requise pour continuer.': {
    en: 'Security verification required to continue.',
    es: 'Se requiere verificación de seguridad para continuar.'
  },
  'Vérification anti-robot échouée.': {
    en: 'Security check failed.',
    es: 'Error en la verificación de seguridad.'
  },
  'Vérification anti-robot échouée. Réessayez.': {
    en: 'Security check failed. Please try again.',
    es: 'Error en la verificación de seguridad. Inténtalo de nuevo.'
  },
  'Vérification anti-spam échouée. Réessayez.': {
    en: 'Anti-spam check failed. Please try again.',
    es: 'Error en la verificación antispam. Inténtalo de nuevo.'
  },
  'Requête rejetée par le filtre anti-spam.': {
    en: 'Request rejected by the anti-spam filter.',
    es: 'Solicitud rechazada por el filtro antispam.'
  },
  'Impossible de créer ce compte avec ces informations. Si vous possédez déjà un compte, connectez-vous.': {
    en: 'Unable to create an account with those details. If you already have an account, please sign in.',
    es: 'No se pudo crear la cuenta con estos datos. Si ya tienes cuenta, inicia sesión.'
  },
  'Le nombre maximal de comptes gratuits est atteint.': {
    en: 'The maximum number of free accounts has been reached.',
    es: 'Se ha alcanzado el número máximo de cuentas gratuitas.'
  },
  'Le nombre maximal de comptes gratuits (1 000) est actuellement atteint. L’application reste entièrement utilisable hors connexion en mode local.': {
    en: 'The maximum number of free accounts (1,000) has been reached. The app remains fully usable offline in local mode.',
    es: 'Se ha alcanzado el número máximo de cuentas gratuitas (1.000). La aplicación sigue siendo completamente utilizable sin conexión en modo local.'
  },
  'Le plafond de 2 Mo de texte par compte est atteint. Les PDF lourds doivent être synchronisés via votre Google Drive personnel.': {
    en: 'The 2 MB cloud text limit has been reached. Large PDFs should be synced via your personal Google Drive.',
    es: 'Se ha alcanzado el límite de 2 MB de texto en la nube. Los PDF grandes deben sincronizarse mediante tu Google Drive personal.'
  },
  'Synchronisation temporairement limitée. Vos données restent sauvegardées sur l’appareil.': {
    en: 'Sync temporarily rate-limited. Your data remains safely saved on this device.',
    es: 'Sincronización temporalmente limitada. Tus datos siguen guardados en este dispositivo.'
  },
  'Activité suspecte détectée (jeton déjà utilisé). La session a été fermée par sécurité.': {
    en: 'Suspicious activity detected (token reuse). Your session was closed for security.',
    es: 'Actividad sospechosa detectada (token reutilizado). La sesión se cerró por seguridad.'
  },
  'Jeton de session invalide.': {
    en: 'Invalid session token.',
    es: 'Token de sesión no válido.'
  },
  'Session expirée ou invalide.': {
    en: 'Session expired or invalid.',
    es: 'Sesión caducada o no válida.'
  },
  'Session expirée.': {
    en: 'Session expired.',
    es: 'Sesión caducada.'
  },
  'Session introuvable.': {
    en: 'Session not found.',
    es: 'Sesión no encontrada.'
  },
  'Renouvellement déjà en cours.': {
    en: 'Token refresh already in progress.',
    es: 'Renovación de sesión ya en curso.'
  },
  'Compte introuvable.': {
    en: 'Account not found.',
    es: 'Cuenta no encontrada.'
  },
  'Mot de passe actuel incorrect.': {
    en: 'Current password is incorrect.',
    es: 'La contraseña actual es incorrecta.'
  },
  'Mot de passe ou clé de secours incorrect.': {
    en: 'Incorrect password or recovery key.',
    es: 'Contraseña o clave de recuperación incorrecta.'
  },
  'Saisissez votre mot de passe actuel (ou votre clé de secours) pour confirmer la suppression.': {
    en: 'Enter your current password (or recovery key) to confirm deletion.',
    es: 'Introduce tu contraseña actual (o tu clave de recuperación) para confirmar la eliminación.'
  },
  'Code de confirmation invalide ou expiré.': {
    en: 'Invalid or expired confirmation code.',
    es: 'Código de confirmación no válido o caducado.'
  },
  'Saisissez le code de confirmation à 6 chiffres.': {
    en: 'Enter the 6-digit confirmation code.',
    es: 'Introduce el código de confirmación de 6 dígitos.'
  },
  'Saisissez votre adresse e-mail et le code à 6 chiffres.': {
    en: 'Enter your email address and the 6-digit code.',
    es: 'Introduce tu correo electrónico y el código de 6 dígitos.'
  },
  'Impossible de réinitialiser le mot de passe avec ces informations.': {
    en: 'Unable to reset your password with those details.',
    es: 'No se pudo restablecer la contraseña con estos datos.'
  },
  'Adresse e-mail Google invalide.': {
    en: 'Invalid Google email address.',
    es: 'Dirección de correo de Google no válida.'
  },
  'Jeton Google invalide.': {
    en: 'Invalid Google token.',
    es: 'Token de Google no válido.'
  },
  'Jeton Google non autorisé, expiré ou e-mail non vérifié.': {
    en: 'Google token unauthorized, expired, or unverified email.',
    es: 'Token de Google no autorizado, caducado o correo no verificado.'
  },
  'Trop de requêtes.': {
    en: 'Too many requests.',
    es: 'Demasiadas solicitudes.'
  },
  'Trop de requêtes. Merci de réessayer plus tard.': {
    en: 'Too many requests. Please try again later.',
    es: 'Demasiadas solicitudes. Inténtalo más tarde.'
  },
  'Trop de demandes. Patientez quelques minutes.': {
    en: 'Too many requests. Please wait a few minutes.',
    es: 'Demasiadas solicitudes. Espera unos minutos.'
  },
  'Trop de demandes récentes. Merci de patienter une heure.': {
    en: 'Too many recent requests. Please wait an hour.',
    es: 'Demasiadas solicitudes recientes. Espera una hora.'
  },
  'Trop de tentatives. Patientez quelques minutes.': {
    en: 'Too many attempts. Please wait a few minutes.',
    es: 'Demasiados intentos. Espera unos minutos.'
  },
  'Trop de tentatives. Patientez avant de réessayer.': {
    en: 'Too many attempts. Please wait before trying again.',
    es: 'Demasiados intentos. Espera antes de volver a intentarlo.'
  },
  'Trop de tentatives. Réessayez plus tard.': {
    en: 'Too many attempts. Please try again later.',
    es: 'Demasiados intentos. Inténtalo más tarde.'
  },
  'Trop de tentatives d’inscription. Réessayez plus tard.': {
    en: 'Too many registration attempts. Please try again later.',
    es: 'Demasiados intentos de registro. Inténtalo más tarde.'
  },
  'Trop de tentatives de connexion. Patientez quelques minutes.': {
    en: 'Too many sign-in attempts. Please wait a few minutes.',
    es: 'Demasiados intentos de inicio de sesión. Espera unos minutos.'
  },
  'Trop de requêtes Push. Réessayez plus tard.': {
    en: 'Too many push notification requests. Try again later.',
    es: 'Demasiadas solicitudes de notificaciones Push. Inténtalo más tarde.'
  },
  'Trop de tests Push récents. Réessayez dans une heure.': {
    en: 'Too many recent push tests. Please try again in an hour.',
    es: 'Demasiadas pruebas Push recientes. Inténtalo en una hora.'
  },
  'Les clés VAPID ne sont pas encore configurées sur le serveur.': {
    en: 'Push notification keys are not configured on the server yet.',
    es: 'Las claves de notificaciones Push aún no están configuradas en el servidor.'
  },
  'Abonnement Push invalide.': {
    en: 'Invalid push subscription.',
    es: 'Suscripción Push no válida.'
  },
  'Clés d’abonnement Push invalides.': {
    en: 'Invalid push subscription keys.',
    es: 'Claves de suscripción Push no válidas.'
  },
  'Clés d’abonnement Push mal formées.': {
    en: 'Malformed push subscription keys.',
    es: 'Claves de suscripción Push mal formadas.'
  },
  'Catégorie de message invalide.': {
    en: 'Invalid message category.',
    es: 'Categoría de mensaje no válida.'
  },
  'Merci de détailler votre message (au moins 10 caractères).': {
    en: 'Please describe your message in more detail (at least 10 characters).',
    es: 'Por favor, detalla tu mensaje (al menos 10 caracteres).'
  },
  'Merci de prendre un instant pour rédiger votre message avant l’envoi.': {
    en: 'Please take a moment to write your message before sending.',
    es: 'Tómate un instante para escribir tu mensaje antes de enviarlo.'
  },
  'Vous avez déjà envoyé plusieurs messages récemment. Merci de réessayer dans une heure.': {
    en: 'You have already sent several messages recently. Please try again in an hour.',
    es: 'Ya has enviado varios mensajes recientemente. Inténtalo de nuevo en una hora.'
  },
  'Merci ! Votre message a bien été transmis.': {
    en: 'Thank you! Your message has been sent.',
    es: '¡Gracias! Tu mensaje ha sido enviado.'
  },
  'Si un compte correspond à cette adresse, un code à 6 chiffres vient d’être envoyé (valable 15 minutes).': {
    en: 'If an account matches this email, a 6-digit code has just been sent (valid for 15 minutes).',
    es: 'Si existe una cuenta con este correo, se ha enviado un código de 6 dígitos (válido 15 minutos).'
  },
  'Annonce introuvable.': {
    en: 'Announcement not found.',
    es: 'Anuncio no encontrado.'
  },
  'Message introuvable.': {
    en: 'Message not found.',
    es: 'Mensaje no encontrado.'
  },
  'L’objet et le contenu de l’e-mail sont obligatoires.': {
    en: 'Email subject and body are required.',
    es: 'El asunto y el contenido del correo son obligatorios.'
  },
  'Le titre et le message de nouveauté sont obligatoires.': {
    en: 'Announcement title and message are required.',
    es: 'El título y el mensaje del anuncio son obligatorios.'
  },
  'Le titre et le message sont obligatoires.': {
    en: 'Title and message are required.',
    es: 'El título y el mensaje son obligatorios.'
  },
  'Limite d’envoi atteinte. Patientez avant le prochain envoi.': {
    en: 'Sending limit reached. Please wait before sending again.',
    es: 'Límite de envío alcanzado. Espera antes del próximo envío.'
  },
  'Relais e-mail non configuré en production (EMAIL_RELAY_KEY manquante).': {
    en: 'Email relay not configured in production (EMAIL_RELAY_KEY missing).',
    es: 'Servicio de correo no configurado en producción (falta EMAIL_RELAY_KEY).'
  },
  'Adresse expéditrice EMAIL_FROM non configurée.': {
    en: 'Sender email address EMAIL_FROM not configured.',
    es: 'Dirección remitente EMAIL_FROM no configurada.'
  },
  'Le relais e-mail a refusé la totalité des envois. Vérifiez EMAIL_RELAY_KEY et EMAIL_FROM.': {
    en: 'The email relay rejected all deliveries. Check EMAIL_RELAY_KEY and EMAIL_FROM.',
    es: 'El servicio de correo rechazó todos los envíos. Verifica EMAIL_RELAY_KEY y EMAIL_FROM.'
  },
  'Veuillez confirmer votre adresse e-mail avant de synchroniser vos données.': {
    en: 'Please verify your email address before syncing your data.',
    es: 'Confirma tu dirección de correo antes de sincronizar tus datos.'
  },
  'Veuillez confirmer votre adresse e-mail avant d’activer les notifications Push.': {
    en: 'Please verify your email address before enabling Push notifications.',
    es: 'Confirma tu dirección de correo antes de activar las notificaciones Push.'
  },
  'Certaines données locales ont un format invalide et n’ont pas pu être synchronisées.': {
    en: 'Some local data has an invalid format and could not be synced.',
    es: 'Algunos datos locales tienen un formato no válido y no pudieron sincronizarse.'
  },
  'Confirmation du mot de passe administrateur requise pour cette action sensible.': {
    en: 'Administrator password confirmation is required for this sensitive action.',
    es: 'Se requiere confirmar la contraseña de administrador para esta acción sensible.'
  },
  'Cet appareil est déjà associé à un autre compte.': {
    en: 'This device is already associated with another account.',
    es: 'Este dispositivo ya está asociado a otra cuenta.'
  },
  'Votre message dépasse la limite de 3 000 caractères.': {
    en: 'Your message exceeds the 3,000-character limit.',
    es: 'Tu mensaje supera el límite de 3.000 caracteres.'
  },
  'Adresse e-mail de réponse invalide.': {
    en: 'Invalid reply email address.',
    es: 'Dirección de correo de respuesta no válida.'
  }
};

let currentLang = 'fr';
let langLoaded = false;

export function detectBrowserLanguage() {
  try {
    if (typeof navigator === 'undefined') return 'fr';
    const langs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    for (const raw of langs) {
      const code = String(raw || '').trim().toLowerCase().slice(0, 2);
      if (code === 'fr' || code === 'en' || code === 'es') return code;
    }
  } catch { /* ignoré */ }
  return 'fr';
}

export function getLanguage() {
  if (langLoaded) return currentLang;
  langLoaded = true;
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'fr' || saved === 'en' || saved === 'es') {
      currentLang = saved;
      return currentLang;
    }
  } catch { /* ignoré */ }
  currentLang = detectBrowserLanguage();
  return currentLang;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (ev) => {
    if (ev && ev.key === LANG_STORAGE_KEY) {
      const v = ev.newValue;
      currentLang = (v === 'en' || v === 'es') ? v : (v === 'fr' ? 'fr' : detectBrowserLanguage());
      langLoaded = true;
    }
  });
}

export function getLocaleCode(lang = getLanguage()) {
  const found = SUPPORTED_LANGS.find((l) => l.code === lang);
  return found ? found.locale : 'fr-FR';
}

export function getLanguageNativeLabel(lang = getLanguage()) {
  const found = SUPPORTED_LANGS.find((l) => l.code === lang);
  return found ? found.native : 'Français';
}

export function L(fr, en, es, lang = getLanguage()) {
  if (lang === 'en') return en;
  if (lang === 'es') return es;
  return fr;
}

export function formatBytes(bytes, lang = getLanguage()) {
  const b = Number(bytes) || 0;
  const units = lang === 'fr' ? ['o', 'Ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB'];
  if (b < 1024) return `${b} ${units[0]}`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} ${units[1]}`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} ${units[2]}`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} ${units[3]}`;
}

export function translateApiError(rawMsg, lang = getLanguage()) {
  const msg = String(rawMsg || '').trim();
  if (!msg || lang === 'fr') return msg;
  const normalized = msg.replace(/'/g, '’');
  const exact = API_ERROR_MAP[msg] || API_ERROR_MAP[normalized];
  if (exact && exact[lang]) return exact[lang];

  const httpMatch = msg.match(/^Erreur\s+(?:serveur\s*\()?HTTP\s+(\d+)\)?$/i);
  if (httpMatch) {
    return lang === 'en'
      ? `Server error (HTTP ${httpMatch[1]})`
      : `Error del servidor (HTTP ${httpMatch[1]})`;
  }
  const pwLen = msg.match(/au moins\s+(\d+)\s+caractères/i);
  if (pwLen) {
    return lang === 'en'
      ? `Password must be at least ${pwLen[1]} characters long.`
      : `La contraseña debe tener al menos ${pwLen[1]} caracteres.`;
  }
  return msg;
}

export function t(key, vars = null, lang = getLanguage()) {
  const pack = DICT[lang] || DICT.fr;
  let str = pack[key] ?? DICT.fr[key] ?? key;
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function setLanguage(lang, { notify = true } = {}) {
  const clean = (lang === 'en' || lang === 'es') ? lang : 'fr';
  const prev = currentLang;
  currentLang = clean;
  langLoaded = true;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, clean);
    if (prev !== clean) {
      localStorage.removeItem('mpq_today_liturgy_cache_v1');
    }
  } catch { /* ignoré */ }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = clean;
    applyI18nToDom(document);
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mpq:lang-changed', { detail: { lang: clean } }));
  }
  return clean;
}

export function applyI18nToDom(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const lang = getLanguage();
  if (root === document && document.documentElement) {
    document.documentElement.lang = lang;
    const docTitleKey = document.documentElement.getAttribute('data-i18n-doc-title');
    if (docTitleKey) {
      document.title = t(docTitleKey, null, lang);
    }
  }
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key, null, lang);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key, null, lang));
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key, null, lang));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key, null, lang));
  });
  root.querySelectorAll('[data-i18n-alt]').forEach((el) => {
    const key = el.getAttribute('data-i18n-alt');
    if (key) el.setAttribute('alt', t(key, null, lang));
  });
}
