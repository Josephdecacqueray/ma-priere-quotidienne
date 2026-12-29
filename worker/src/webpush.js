/* =========================================================
   WEB PUSH MULTI-UTILISATEURS (RFC 8291 aes128gcm + VAPID ES256 — V23)
   - Réservé aux comptes vérifiés (B07)
   - Isolation stricte des abonnements par user_id (anti-vol d'endpoint — B15)
   - Corps de notification générique par défaut (zéro fuite d'intention sur écran verrouillé — B16)
   - Cron déterministe (ORDER BY), pré-réservation atomique anti-doublon, TTL 2 h (B28)
   - Purge automatique (sessions tournées 7 j, comptes jamais vérifiés > 7 j, analytics > aujourd'hui)
   ========================================================= */

import { b64uEncode, b64uDecode, randomBytes, sha256Hex } from './crypto.js';
import { readJsonBounded, jsonResponse, sanitizeString, checkRateLimit } from './security.js';

const encoder = new TextEncoder();

function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.byteLength;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.byteLength;
  }
  return out;
}

async function hkdfExtract(salt, ikm) {
  const key = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikm));
}

async function hkdfExpand(prk, info, length) {
  const key = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const input = concatBytes(info, new Uint8Array([1]));
  const full = new Uint8Array(await crypto.subtle.sign('HMAC', key, input));
  return full.slice(0, length);
}

export async function encryptWebPushPayload(payloadStr, p256dhB64u, authB64u) {
  const uaPublicBytes = b64uDecode(p256dhB64u);
  const authSecret = b64uDecode(authB64u);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 4 || authSecret.length < 16) {
    throw new Error('INVALID_PUSH_KEYS');
  }

  const uaPubKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPubKey }, asKeyPair.privateKey, 256)
  );

  const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), uaPublicBytes, asPublicBytes);
  const prkKey = await hkdfExtract(authSecret, sharedSecret);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const salt = randomBytes(16);
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, encoder.encode('Content-Encoding: nonce\0'), 12);

  const plainBytes = concatBytes(encoder.encode(payloadStr), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, plainBytes)
  );

  const rsBytes = new Uint8Array([0, 0, 16, 0]);
  const header = concatBytes(salt, rsBytes, new Uint8Array([asPublicBytes.length]), asPublicBytes);
  return concatBytes(header, ciphertext);
}

export async function buildVapidAuthHeader(endpoint, env) {
  const pubB64u = String(env.VAPID_PUBLIC_KEY || '').trim();
  const privB64u = String(env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(env.VAPID_SUBJECT || 'mailto:noreply@ma-priere-quotidienne.app').trim();
  if (!pubB64u || !privB64u) {
    throw new Error('VAPID_NOT_CONFIGURED');
  }

  const pubBytes = b64uDecode(pubB64u);
  if (pubBytes.length !== 65 || pubBytes[0] !== 4) {
    throw new Error('INVALID_VAPID_PUBLIC_KEY');
  }

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: b64uEncode(pubBytes.slice(1, 33)),
    y: b64uEncode(pubBytes.slice(33, 65)),
    d: privB64u
  };

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const headerB64 = b64uEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claimsB64 = b64uEncode(encoder.encode(JSON.stringify({ aud, exp, sub: subject })));
  const signingInput = `${headerB64}.${claimsB64}`;

  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, encoder.encode(signingInput))
  );
  const jwt = `${signingInput}.${b64uEncode(sig)}`;
  return `vapid t=${jwt}, k=${pubB64u}`;
}

export async function sendEncryptedPush(sub, payloadObj, env, fetchImpl = fetch, { ttlSec = 7200 } = {}) {
  const encryptedBody = await encryptWebPushPayload(JSON.stringify(payloadObj), sub.p256dh, sub.auth);
  const authorization = await buildVapidAuthHeader(sub.endpoint, env);

  const resp = await fetchImpl(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      TTL: String(Math.max(300, Math.min(7200, Number(ttlSec) || 7200))), // 2 h max (B28)
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      Urgency: 'normal'
    },
    body: encryptedBody
  });

  return { ok: resp.ok, status: resp.status };
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  '.mtalk.google.com',
  '.notify.windows.com',
  'push.apple.com',
  '.push.apple.com'
];

export function normalizePushKeyB64u(raw) {
  return String(raw || '')
    .trim()
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function isValidPushEndpoint(endpoint, env = {}) {
  try {
    const u = new URL(String(endpoint || ''));
    if (u.protocol !== 'https:' || u.username || u.password || u.port !== '') return false;
    if (u.href.length > 2000) return false;
    const host = u.hostname.toLowerCase();
    if (env?.ENVIRONMENT === 'development' && (host.endsWith('.example') || host.endsWith('.example.com') || host.endsWith('.invalid'))) {
      return true;
    }
    return ALLOWED_PUSH_HOST_SUFFIXES.some((sfx) =>
      sfx.startsWith('.') ? host.endsWith(sfx) : host === sfx
    );
  } catch {
    return false;
  }
}

export async function handlePushSubscribe(request, env, origin, auth) {
  if (!auth.emailVerified) {
    return jsonResponse(
      { code: 'EMAIL_NOT_VERIFIED', error: 'Veuillez confirmer votre adresse e-mail avant d’activer les notifications.' },
      403,
      origin
    );
  }
  const rl = await checkRateLimit(env.DB, `psub:${auth.userId}`, 20, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de requêtes Push. Réessayez plus tard.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 16384);
  const sub = body.subscription;
  const p256dhNorm = normalizePushKeyB64u(sub?.keys?.p256dh);
  const authNorm = normalizePushKeyB64u(sub?.keys?.auth);
  if (!sub || !isValidPushEndpoint(sub.endpoint, env) || !p256dhNorm || !authNorm) {
    return jsonResponse({ error: 'Abonnement Push invalide.' }, 400, origin);
  }

  try {
    const p256 = b64uDecode(p256dhNorm);
    const authB = b64uDecode(authNorm);
    if (p256.length !== 65 || p256[0] !== 4 || authB.length < 16) {
      return jsonResponse({ error: 'Clés d’abonnement Push invalides.' }, 400, origin);
    }
  } catch {
    return jsonResponse({ error: 'Clés d’abonnement Push mal formées.' }, 400, origin);
  }

  // Isolation stricte anti-vol d'abonnement (B15) : ne JAMAIS supprimer l'abonnement d'un autre compte !
  const existingOwner = await env.DB
    .prepare('SELECT user_id FROM push_subscriptions WHERE endpoint = ?')
    .bind(sub.endpoint)
    .first();
  if (existingOwner && existingOwner.user_id !== auth.userId) {
    return jsonResponse(
      {
        code: 'PUSH_ENDPOINT_IN_USE',
        error: 'Cet appareil est déjà associé aux notifications d’un autre compte. Déconnectez d’abord le compte précédent sur cet appareil.'
      },
      409,
      origin
    );
  }

  const subId = (await sha256Hex(`${auth.userId}|${sub.endpoint}`)).slice(0, 40);
  const rawTz = Number(body.tzOffsetMinutes);
  const tzOffset = Math.max(-840, Math.min(840, Math.floor(Number.isFinite(rawTz) ? rawTz : -60)));
  const timezone = sanitizeString(body.timezone || 'Europe/Paris', 64);
  const now = Date.now();

  await env.DB.batch([
    env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').bind(sub.endpoint, auth.userId),
    env.DB
      .prepare(
        'INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, timezone, tz_offset_minutes, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(subId, auth.userId, sub.endpoint, p256dhNorm, authNorm, timezone, tzOffset, now, now),
    env.DB
      .prepare(
        'DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN (' +
        'SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10)'
      )
      .bind(auth.userId, auth.userId)
  ]);

  return jsonResponse({ ok: true, id: subId }, 200, origin);
}

export async function handlePushUnsubscribe(request, env, origin, auth) {
  const body = await readJsonBounded(request, 8192);
  const endpoint = String(body.endpoint || '');
  if (endpoint) {
    await env.DB
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
      .bind(endpoint, auth.userId)
      .run();
  }
  return jsonResponse({ ok: true }, 200, origin);
}

export async function handlePushTest(request, env, origin, auth, fetchImpl = fetch) {
  if (!auth.emailVerified) {
    return jsonResponse(
      { code: 'EMAIL_NOT_VERIFIED', error: 'Veuillez confirmer votre adresse e-mail avant de tester les notifications.' },
      403,
      origin
    );
  }
  const rl = await checkRateLimit(env.DB, `ptest:${auth.userId}`, 5, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tests Push récents. Réessayez dans une heure.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return jsonResponse(
      { ok: false, error: 'Les clés VAPID ne sont pas encore configurées sur le serveur.' },
      503,
      origin
    );
  }

  const rows = await env.DB
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5')
    .bind(auth.userId)
    .all();

  let sent = 0;
  let removed = 0;
  const appUrl = env.APP_URL || 'https://ma-priere-quotidienne.pages.dev/';

  for (const sub of rows.results || []) {
    try {
      const res = await sendEncryptedPush(
        sub,
        {
          title: 'Ma prière quotidienne',
          body: 'Les notifications Push sont actives pour vos neuvaines.',
          url: appUrl,
          tag: 'mpq-test'
        },
        env,
        fetchImpl
      );
      if (res.ok) sent += 1;
      else if (res.status === 404 || res.status === 410) {
        await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id).run();
        removed += 1;
      }
    } catch {
      // Ne jamais faire planter l'endpoint sur un échec de passerelle push
    }
  }

  return jsonResponse({ ok: true, sent, removed }, 200, origin);
}

function getLocalDateAndMinutes(utcMs, timezone, tzOffsetMinutes) {
  if (timezone && typeof timezone === 'string') {
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      });
      const parts = {};
      for (const p of fmt.formatToParts(new Date(utcMs))) {
        parts[p.type] = p.value;
      }
      if (parts.year && parts.month && parts.day && parts.hour !== undefined && parts.minute !== undefined) {
        return {
          localDate: `${parts.year}-${parts.month}-${parts.day}`,
          localMinutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute)
        };
      }
    } catch {
      // Repli sur tzOffsetMinutes
    }
  }
  const localMs = utcMs - (Number(tzOffsetMinutes) || 0) * 60000;
  const d = new Date(localMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return {
    localDate: `${y}-${m}-${day}`,
    localMinutes: d.getUTCHours() * 60 + d.getUTCMinutes()
  };
}

function computeDayIndex(startDateStr, localDateStr) {
  const start = Date.parse(`${startDateStr}T00:00:00Z`);
  const cur = Date.parse(`${localDateStr}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(cur)) return 0;
  return Math.floor((cur - start) / 86400000) + 1;
}

export async function runDueRemindersCron(env, { nowUtc = Date.now(), fetchImpl = fetch } = {}) {
  const maxBatch = Math.max(1, Math.min(40, Number(env.MAX_PUSH_PER_CRON) || 40));
  const nowSec = Math.floor(nowUtc / 1000);
  const todayIso = new Date(nowUtc).toISOString().slice(0, 10);
  const sevenDaysAgoIso = new Date(nowUtc - 7 * 86400000).toISOString().slice(0, 10);
  const sevenDaysAgoMs = nowUtc - 7 * 86400000;
  const thirtyDaysAgoMs = nowUtc - 30 * 86400000;
  const oneEightyDaysAgoMs = nowUtc - 180 * 86400000;
  const oneYearAgoMs = nowUtc - 365 * 86400000;

  // Maintenance indépendante de VAPID (B07, B12, B14, B17, B29)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(nowSec),
    env.DB.prepare('DELETE FROM push_sent_log WHERE local_date < ?').bind(sevenDaysAgoIso),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE expires_at <= ?').bind(nowUtc),
    // Conservation 7 jours des sessions tournées pour détection de rejeu renforcée (B29)
    env.DB.prepare(
      'DELETE FROM sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at < ?) OR (rotated_at IS NOT NULL AND rotated_at < ?)'
    ).bind(nowUtc, thirtyDaysAgoMs, sevenDaysAgoMs),
    // Purge automatique des comptes jamais vérifiés après 7 jours (anti-épuisement MAX_USERS — B07)
    env.DB.prepare("DELETE FROM users WHERE email_verified = 0 AND role = 'user' AND created_at < ?").bind(sevenDaysAgoMs),
    // Purge tombstones > 180 j (les IDs restent dans sync_deleted_registry sans PII — B14)
    env.DB.prepare('DELETE FROM prayers WHERE deleted_at > 0 AND deleted_at < ?').bind(oneEightyDaysAgoMs),
    env.DB.prepare('DELETE FROM novenas WHERE deleted_at > 0 AND deleted_at < ?').bind(oneEightyDaysAgoMs),
    env.DB.prepare('DELETE FROM intentions WHERE deleted_at > 0 AND deleted_at < ?').bind(oneEightyDaysAgoMs),
    env.DB.prepare('DELETE FROM feedback_messages WHERE created_at < ?').bind(oneYearAgoMs),
    // Purge quotidienne immédiate des empreintes analytics des jours précédents (non pseudonyme — B17)
    env.DB.prepare('DELETE FROM site_visitors_daily WHERE day_iso < ?').bind(todayIso),
    env.DB.prepare('DELETE FROM broadcast_idempotency WHERE created_at < ?').bind(sevenDaysAgoMs)
  ]);

  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return { ok: true, skipped: 'VAPID_NOT_CONFIGURED', sent: 0, remainingDue: 0, subrequests: 0 };
  }

  // Requête triée par échéance pour éviter la famine (B28) + uniquement comptes vérifiés (B07)
  const candidates = await env.DB
    .prepare(
      'SELECT n.id AS novena_id, n.user_id, n.total_days, n.start_date, ' +
      'n.completed_days_json, n.reminder_time, ' +
      's.id AS sub_id, s.endpoint, s.p256dh, s.auth, s.timezone, s.tz_offset_minutes ' +
      'FROM novenas n ' +
      'INNER JOIN users u ON u.id = n.user_id AND u.email_verified = 1 ' +
      'INNER JOIN push_subscriptions s ON s.user_id = n.user_id ' +
      'WHERE n.reminder_enabled = 1 AND n.deleted_at = 0 ' +
      'ORDER BY n.reminder_time ASC, n.updated_at ASC, n.id ASC LIMIT 2000'
    )
    .all();

  const due = [];
  for (const row of candidates.results || []) {
    const { localDate, localMinutes } = getLocalDateAndMinutes(nowUtc, row.timezone, row.tz_offset_minutes);

    const [hh, mm] = String(row.reminder_time || '08:00').split(':');
    const hhNum = /^\d{1,2}$/.test(hh || '') ? Math.max(0, Math.min(23, Number(hh))) : 8;
    const mmNum = /^\d{1,2}$/.test(mm || '') ? Math.max(0, Math.min(59, Number(mm))) : 0;
    const remMinutes = hhNum * 60 + mmNum;
    const diffMin = (localMinutes - remMinutes + 1440) % 1440;
    if (diffMin < 0 || diffMin >= 45) continue;

    const effectiveLocalDate = localMinutes < remMinutes
      ? getLocalDateAndMinutes(nowUtc - 6 * 3600 * 1000, row.timezone, row.tz_offset_minutes).localDate
      : localDate;

    const totalDays = Math.max(1, Number(row.total_days) || 9);
    const dayIdx = computeDayIndex(row.start_date, effectiveLocalDate);
    if (dayIdx < 1 || dayIdx > totalDays) continue;

    let completed = [];
    try { completed = JSON.parse(row.completed_days_json || '[]'); } catch { completed = []; }
    if (completed.includes(dayIdx)) continue;

    due.push({ ...row, localDate: effectiveLocalDate, dayIdx, totalDays });
  }

  if (due.length === 0) {
    return { ok: true, sent: 0, removed: 0, remainingDue: 0, subrequests: 0 };
  }

  const uniqueDates = [...new Set(due.map((d) => d.localDate))];
  const sentKeys = new Set();
  for (const dStr of uniqueDates) {
    const sentRows = await env.DB
      .prepare('SELECT sub_id, novena_id, local_date FROM push_sent_log WHERE local_date = ?')
      .bind(dStr)
      .all();
    for (const r of sentRows.results || []) {
      sentKeys.add(`${r.sub_id}|${r.novena_id}|${r.localDate || r.local_date}`);
    }
  }

  const pending = due.filter((d) => !sentKeys.has(`${d.sub_id}|${d.novena_id}|${d.localDate}`));
  const byUser = new Map();
  for (const item of pending) {
    if (!byUser.has(item.user_id)) byUser.set(item.user_id, []);
    if (byUser.get(item.user_id).length < 4) byUser.get(item.user_id).push(item);
  }
  const fairOrder = [];
  let round = 0;
  let addedInRound = true;
  while (fairOrder.length < maxBatch && addedInRound) {
    addedInRound = false;
    for (const list of byUser.values()) {
      if (round < list.length && fairOrder.length < maxBatch) {
        fairOrder.push(list[round]);
        addedInRound = true;
      }
    }
    round += 1;
  }
  const batchToSend = fairOrder;
  const remainingDue = Math.max(0, pending.length - batchToSend.length);

  const appUrl = env.APP_URL || 'https://ma-priere-quotidienne.pages.dev/';
  let sent = 0;
  let removed = 0;
  let subrequests = 0;

  for (const item of batchToSend) {
    // Pré-réservation atomique AVANT l'envoi Push (anti-doublon sur crons concurrents — B28)
    const claim = await env.DB
      .prepare('INSERT OR IGNORE INTO push_sent_log (sub_id, novena_id, local_date, sent_at) VALUES (?, ?, ?, ?)')
      .bind(item.sub_id, item.novena_id, item.localDate, nowUtc)
      .run();
    if (!claim?.meta?.changes) continue;

    // Corps strictement générique sans intention personnelle sur écran verrouillé (B16)
    const deepLinkUrl = `${appUrl.replace(/\/$/, '')}/?open=novena&id=${encodeURIComponent(item.novena_id)}`;
    try {
      subrequests += 1;
      const res = await sendEncryptedPush(
        item,
        {
          title: 'Ma prière quotidienne',
          body: `Jour ${item.dayIdx}/${item.totalDays} — Votre moment de prière vous attend.`,
          url: deepLinkUrl,
          tag: `novena-${item.novena_id}-${item.localDate}`
        },
        env,
        fetchImpl,
        { ttlSec: 7200 }
      );

      if (res.ok) {
        sent += 1;
        const notifKey = `${item.novena_id}:${item.localDate}`;
        await env.DB
          .prepare('UPDATE push_subscriptions SET last_notified_key = ?, updated_at = ? WHERE id = ?')
          .bind(notifKey, nowUtc, item.sub_id)
          .run();
      } else if (res.status === 404 || res.status === 410) {
        removed += 1;
        await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(item.sub_id).run();
      } else {
        // Échec transitoire : libérer le créneau pour nouvelle tentative au tick suivant
        await env.DB
          .prepare('DELETE FROM push_sent_log WHERE sub_id = ? AND novena_id = ? AND local_date = ?')
          .bind(item.sub_id, item.novena_id, item.localDate)
          .run();
      }
    } catch {
      await env.DB
        .prepare('DELETE FROM push_sent_log WHERE sub_id = ? AND novena_id = ? AND local_date = ?')
        .bind(item.sub_id, item.novena_id, item.localDate)
        .run()
        .catch(() => {});
    }
  }

  return { ok: true, sent, removed, remainingDue, subrequests };
}
