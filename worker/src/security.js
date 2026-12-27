/* =========================================================
   SÉCURITÉ & VALIDATION (OWASP, CORS strict, Rate-Limit D1, Turnstile)
   ========================================================= */

import { sha256Hex } from './crypto.js';

export const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const EMAIL_RE = /^[^\s@<>,"'\\]{1,64}@[^\s@<>,"'\\]{1,189}\.[a-zA-Z]{2,24}$/;

const COMMON_WEAK_PASSWORDS = new Set([
  '1234567890', '0123456789', '12345678901', 'password123', 'password1234',
  'motdepasse', 'motdepasse1', 'motdepasse123', 'azerty1234', 'azertyuiop',
  'qwerty1234', 'qwertyuiop', 'admin12345', 'welcome123', 'bonjour123',
  'mapriere123', 'jesuschrist', 'saintjoseph', 'alleluia123', 'priere1234',
  '123456789012', 'abcdefghij', 'qwerty12345', 'azerty12345', 'letmein123',
  'iloveyou123', 'catholique1', 'avemaria123', 'notredame12', 'sanctus123'
]);

export function normalizeEmail(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean.length < 5 || clean.length > 254 || !EMAIL_RE.test(clean)) {
    return null;
  }
  return clean;
}

export function validatePasswordStrength(password, emailNormalized = '') {
  const pw = String(password || '');
  if (pw.length < 10) {
    return 'Le mot de passe doit contenir au moins 10 caractères.';
  }
  if (pw.length > 128) {
    return 'Le mot de passe ne doit pas dépasser 128 caractères.';
  }
  const low = pw.toLowerCase().replace(/\s+/g, '');
  if (COMMON_WEAK_PASSWORDS.has(low)) {
    return 'Ce mot de passe est trop courant. Choisissez une phrase secrète plus personnelle.';
  }
  if (/^(.)\1+$/.test(pw)) {
    return 'Le mot de passe ne peut pas être composé d’un seul caractère répété.';
  }
  const localPart = String(emailNormalized).split('@')[0] || '';
  if (localPart.length >= 4 && low.includes(localPart)) {
    return 'Le mot de passe ne doit pas contenir votre adresse e-mail.';
  }
  return null;
}

/**
 * Contrôle fail-closed de la configuration de production (B35).
 */
export function checkProdConfig(env) {
  if (env?.ENVIRONMENT === 'development') return { ok: true, missing: [] };
  const missing = [];
  const jwtKey = String(env?.JWT_SIGNING_KEY || '').trim();
  if (jwtKey.length < 32 || /^(change_me|changeme|local-dev|test|default)/i.test(jwtKey)) {
    missing.push('JWT_SIGNING_KEY (>=32 chars)');
  }
  const ipPepper = String(env?.IP_HASH_PEPPER || jwtKey).trim();
  if (ipPepper.length < 32) {
    missing.push('IP_HASH_PEPPER');
  }
  return { ok: missing.length === 0, missing };
}

export function getAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;

  // Origine canonique unique par défaut (Cloudflare Pages avec CSP/HSTS complets — B31/B33)
  const allowedList = String(
    env.APP_ORIGIN || 'https://ma-priere-quotidienne.pages.dev'
  )
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (allowedList.includes(origin)) return origin;

  // Origines locales autorisées UNIQUEMENT en mode développement local
  if (env.ENVIRONMENT === 'development') {
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?$/.test(origin)) {
      return origin;
    }
  }
  return null;
}

export function buildSecurityHeaders(allowedOrigin) {
  const headers = new Headers({
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Vary': 'Origin'
  });
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Idempotency-Key');
    headers.set('Access-Control-Max-Age', '600');
  }
  return headers;
}

export function jsonResponse(data, status, allowedOrigin, extraHeaders = {}, setCookies = []) {
  const headers = buildSecurityHeaders(allowedOrigin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, String(v));
  }
  if (Array.isArray(setCookies)) {
    for (const c of setCookies) {
      if (c) headers.append('Set-Cookie', String(c));
    }
  } else if (typeof setCookies === 'string' && setCookies) {
    headers.append('Set-Cookie', setCookies);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export async function readJsonBounded(request, maxBytes) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > maxBytes) {
    const err = new Error('PAYLOAD_TOO_LARGE');
    err.status = 413;
    throw err;
  }

  if (!request.body) return {};
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignoré */ }
      const err = new Error('PAYLOAD_TOO_LARGE');
      err.status = 413;
      throw err;
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }

  const text = new TextDecoder().decode(merged).trim();
  if (!text) return {};

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const err = new Error('INVALID_JSON');
      err.status = 400;
      throw err;
    }
    return parsed;
  } catch {
    const err = new Error('INVALID_JSON');
    err.status = 400;
    throw err;
  }
}

export function getClientIp(request, env = {}) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  // En production Cloudflare, ne jamais faire confiance à un en-tête X-Forwarded-For forgeable (B12)
  if (env?.ENVIRONMENT === 'development') {
    const xff = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
    if (xff) return xff;
  }
  return '0.0.0.0';
}

export async function hashClientIp(request, env) {
  const ip = getClientIp(request, env);
  const pepper = env.IP_HASH_PEPPER || env.JWT_SIGNING_KEY || (env.ENVIRONMENT === 'development' ? 'local-dev-pepper-32-chars-minimum' : '');
  if (!pepper) throw new Error('IP_HASH_PEPPER_MISSING');
  const digest = await sha256Hex(`${ip}|mpq-ip-v11|${pepper}`);
  return digest.slice(0, 32);
}

export async function checkRateLimit(db, bucketKey, maxCount, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const nextExpires = now + windowSec;

  const row = await db
    .prepare(
      'INSERT INTO rate_limits (bucket_key, count, window_start, expires_at) VALUES (?, 1, ?, ?) ' +
      'ON CONFLICT(bucket_key) DO UPDATE SET ' +
      'count = CASE WHEN rate_limits.expires_at <= excluded.window_start THEN 1 ELSE rate_limits.count + 1 END, ' +
      'window_start = CASE WHEN rate_limits.expires_at <= excluded.window_start THEN excluded.window_start ELSE rate_limits.window_start END, ' +
      'expires_at = CASE WHEN rate_limits.expires_at <= excluded.window_start THEN excluded.expires_at ELSE rate_limits.expires_at END ' +
      'RETURNING count, expires_at'
    )
    .bind(bucketKey, now, nextExpires)
    .first();

  const count = Number(row?.count) || 1;
  const expiresAt = Number(row?.expires_at) || nextExpires;
  if (count > maxCount) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, expiresAt - now)
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxCount - count),
    retryAfterSec: 0
  };
}

/**
 * Purge opportuniste indépendante du cron Push (B12) : évite l'accumulation
 * de compteurs rate_limits / codes expirés si le cron VAPID ne tourne pas.
 */
export async function maybePruneExpiredRateLimits(db) {
  if (Math.random() > 0.02) return; // ~2 % des requêtes auth
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    await db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(nowSec).run();
  } catch {
    // Meilleur effort sans bloquer la requête
  }
}

export async function verifyTurnstile(token, ip, env, fetchImpl = fetch) {
  const secret = String(env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    if (env.ENVIRONMENT === 'development') {
      return token !== 'FORCE_TURNSTILE_FAIL';
    }
    return false;
  }

  if (!token || typeof token !== 'string' || token.length > 2048) {
    return false;
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (ip && ip !== '0.0.0.0') form.set('remoteip', ip);

    const resp = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    if (!resp.ok) return false;
    const data = await resp.json();
    if (!data?.success) return false;
    if (env.ENVIRONMENT !== 'development' && data.hostname) {
      const host = String(data.hostname).toLowerCase();
      const allowedHosts = new Set(['ma-priere-quotidienne.pages.dev']);
      for (const raw of String(env.APP_ORIGIN || '').split(',')) {
        try { allowedHosts.add(new URL(raw.trim()).hostname.toLowerCase()); } catch {}
      }
      if (!allowedHosts.has(host) && !host.endsWith('.ma-priere-quotidienne.pages.dev')) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeString(val, maxLen) {
  return String(val ?? '').slice(0, maxLen);
}
