/* =========================================================
   CONTACT BUG & SUGGESTION (REDIRECTION PRIVÉE ANTI-SPAM — V23)
   - Turnstile exigé pour les visiteurs anonymes ET comptes non vérifiés (B21)
   - Rejet explicite HTTP 400 si message > 3 000 car. (zéro troncature silencieuse — B21)
   - Validation stricte de replyContact (e-mail ou téléphone valide uniquement — B21)
   ========================================================= */

import { randomToken, sha256Hex } from './crypto.js';
import {
  normalizeEmail,
  readJsonBounded,
  jsonResponse,
  hashClientIp,
  getClientIp,
  checkRateLimit,
  verifyTurnstile,
  sanitizeString
} from './security.js';
import { requireAuth } from './auth.js';

const ALLOWED_CATEGORIES = new Set(['bug', 'suggestion', 'other']);
const CATEGORY_LABELS = {
  bug: 'Signalement de bug',
  suggestion: 'Suggestion d’amélioration',
  other: 'Autre question'
};
const PHONE_RE = /^\+?[0-9][0-9\s().-]{6,22}$/;

function sanitizeContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return '';
  const safe = {
    appVersion: sanitizeString(ctx.appVersion || '', 24),
    viewport: sanitizeString(ctx.viewport || '', 32),
    standalone: Boolean(ctx.standalone),
    online: Boolean(ctx.online),
    platform: sanitizeString(ctx.platform || '', 60),
    userAgent: sanitizeString(ctx.userAgent || '', 220)
  };
  return JSON.stringify(safe);
}

function validateReplyContact(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: true, value: '' };
  if (s.length > 180) return { ok: false };
  const asEmail = normalizeEmail(s);
  if (asEmail) return { ok: true, value: asEmail };
  if (PHONE_RE.test(s)) return { ok: true, value: s };
  return { ok: false };
}

export async function forwardFeedbackEmail(env, record, fetchImpl = fetch) {
  const targetEmail = String(env.CONTACT_TARGET_EMAIL || '').trim();
  const relayKey = String(env.EMAIL_RELAY_KEY || '').trim();
  const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();

  if (!targetEmail || !relayKey) {
    return { forwarded: false, status: 'stored_only' };
  }

  const subject = `[Ma prière quotidienne] ${CATEGORY_LABELS[record.category] || 'Contact'} (#${record.id.slice(-6)})`;
  const lines = [
    `Catégorie : ${CATEGORY_LABELS[record.category] || record.category}`,
    `Référence : ${record.id}`,
    `Date (UTC) : ${new Date(record.createdAt).toISOString()}`,
    record.replyContact ? `Contact expéditeur : ${record.replyContact}` : 'Contact expéditeur : (non renseigné)',
    '',
    '--- Message ---',
    record.message
  ];
  if (record.appContext) {
    lines.push('', '--- Contexte technique (opt-in) ---', record.appContext);
  }
  const bodyText = lines.join('\n');

  try {
    if (provider === 'resend') {
      const resp = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${relayKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM || 'Ma priere quotidienne <onboarding@resend.dev>',
          to: [targetEmail],
          subject,
          text: bodyText
        })
      });
      return { forwarded: resp.ok, status: resp.ok ? 'sent' : 'relay_error' };
    }

    if (provider === 'brevo') {
      const fromRaw = String(env.EMAIL_FROM || '').trim();
      const match = fromRaw.match(/^(.*?)<([^>]+)>$/);
      const senderEmail = (match ? match[2] : fromRaw || targetEmail).trim();
      const senderName = (match ? match[1] : 'Ma prière quotidienne').trim() || 'Ma prière quotidienne';
      const resp = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': relayKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: targetEmail }],
          subject,
          textContent: bodyText
        })
      });
      return { forwarded: resp.ok, status: resp.ok ? 'sent' : 'relay_error' };
    }

    if (provider === 'web3forms') {
      const resp = await fetchImpl('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Ma-Priere-Quotidienne/23.0'
        },
        body: JSON.stringify({
          access_key: relayKey,
          subject,
          from_name: 'Ma prière quotidienne',
          message: bodyText
        })
      });
      const data = await resp.json().catch(() => ({}));
      const ok = resp.ok && data?.success !== false;
      return { forwarded: ok, status: ok ? 'sent' : 'relay_error' };
    }

    if (provider === 'webhook' && env.EMAIL_RELAY_WEBHOOK_URL) {
      const resp = await fetchImpl(env.EMAIL_RELAY_WEBHOOK_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${relayKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          to: targetEmail,
          subject,
          text: bodyText,
          category: record.category,
          id: record.id
        })
      });
      return { forwarded: resp.ok, status: resp.ok ? 'sent' : 'relay_error' };
    }

    return { forwarded: false, status: 'stored_only' };
  } catch {
    return { forwarded: false, status: 'relay_error' };
  }
}

export async function handleFeedback(request, env, origin, fetchImpl = fetch) {
  const ipHash = await hashClientIp(request, env);
  const auth = await requireAuth(request, env);

  const rlFlood = await checkRateLimit(env.DB, `fbflood:${ipHash}`, 30, 3600);
  if (!rlFlood.allowed) {
    return jsonResponse(
      { error: 'Trop de requêtes. Merci de réessayer plus tard.' },
      429,
      origin,
      { 'Retry-After': rlFlood.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, 16384);

  if (String(body.website || '').trim() !== '' || String(body.hp || '').trim() !== '') {
    return jsonResponse({ error: 'Requête rejetée par le filtre anti-spam.' }, 400, origin);
  }

  const elapsedMs = Number(body.elapsedMs);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 1500) {
    return jsonResponse({ error: 'Merci de prendre un instant pour rédiger votre message avant l’envoi.' }, 400, origin);
  }

  // Turnstile obligatoire pour les visiteurs anonymes ET comptes non vérifiés (B07/B21)
  if (!auth?.userId || !auth.emailVerified) {
    const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request, env), env, fetchImpl);
    if (!tsOk) {
      return jsonResponse({ error: 'Vérification anti-spam échouée. Réessayez.' }, 403, origin);
    }
  }

  const category = ALLOWED_CATEGORIES.has(body.category) ? body.category : null;
  if (!category) {
    return jsonResponse({ error: 'Catégorie de message invalide.' }, 400, origin);
  }

  // Rejet explicite si > 3 000 caractères (zéro troncature silencieuse — B21)
  const rawMessage = String(body.message || '').trim();
  if (rawMessage.length > 3000) {
    return jsonResponse({ error: 'Votre message dépasse la limite de 3 000 caractères.' }, 400, origin);
  }
  if (rawMessage.length < 10) {
    return jsonResponse({ error: 'Merci de détailler votre message (au moins 10 caractères).' }, 400, origin);
  }

  // Validation stricte du contact de réponse (e-mail ou numéro de téléphone valide — B21)
  const contactCheck = validateReplyContact(body.replyContact);
  if (!contactCheck.ok) {
    return jsonResponse({ error: 'Veuillez indiquer une adresse e-mail ou un numéro de téléphone valide (ou laissez le champ vide).' }, 400, origin);
  }

  const rl = await checkRateLimit(env.DB, `fb:${ipHash}`, 3, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Vous avez déjà envoyé plusieurs messages récemment. Merci de réessayer dans une heure.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }
  if (auth?.userId) {
    const rlUser = await checkRateLimit(env.DB, `fbu:${auth.userId}`, 3, 3600);
    if (!rlUser.allowed) {
      return jsonResponse(
        { error: 'Vous avez déjà envoyé plusieurs messages récemment. Merci de réessayer dans une heure.' },
        429,
        origin,
        { 'Retry-After': rlUser.retryAfterSec }
      );
    }
  }

  const replyContact = contactCheck.value;
  const appContext = body.includeContext ? sanitizeContext(body.appContext) : '';
  const id = `fb_${randomToken(10)}`;
  const now = Date.now();
  const dayBucket = new Date(now).toISOString().slice(0, 10);
  const dailyIpHash = (await sha256Hex(`${ipHash}|fb-day|${dayBucket}`)).slice(0, 32);

  await env.DB
    .prepare(
      'INSERT INTO feedback_messages (id, user_id, category, message, reply_contact, app_context, ip_hash, status, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, auth?.userId || null, category, rawMessage, replyContact, appContext, dailyIpHash, 'received', now)
    .run();

  const relayRes = await forwardFeedbackEmail(
    env,
    { id, category, message: rawMessage, replyContact, appContext, createdAt: now },
    fetchImpl
  );

  await env.DB
    .prepare('UPDATE feedback_messages SET status = ? WHERE id = ?')
    .bind(relayRes.status, id)
    .run();

  return jsonResponse(
    {
      ok: true,
      id,
      message: 'Merci ! Votre message a bien été transmis.'
    },
    201,
    origin
  );
}
