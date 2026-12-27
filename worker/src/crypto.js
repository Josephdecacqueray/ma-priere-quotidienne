/* =========================================================
   CRYPTOGRAPHIE DURCIE (100 % Web Crypto natif Cloudflare Workers)
   - PBKDF2-SHA256 à 100 000 itérations (plafond natif WebCrypto workerd)
     + format versionné (v2:<iters>:<pepperFlag>:<hash>) + pepper HMAC-SHA256 optionnel
     + rétro-compatibilité transparente avec les hachages V8..V22 existants
   - HMAC-SHA256 pour codes 6 chiffres, jetons de désinscription & empreintes
   - Comparaison en temps constant
   - JWT HS256 strict (rejet alg: none, vérification iss/aud, secret >= 32 car.)
   - Clés de récupération haute entropie (>= 160 bits)
   ========================================================= */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Plafond technique WebCrypto de Cloudflare Workers (workerd rejette > 100 000 itérations)
export const PBKDF2_ITERATIONS = 100000;
export const JWT_ISSUER = 'ma-priere-api';
export const JWT_AUDIENCE = 'ma-priere-app';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function b64uEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i += 1) {
    bin += String.fromCharCode(arr[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function b64uDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new Error('INVALID_B64U');
  }
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function randomBytes(len) {
  const out = new Uint8Array(len);
  crypto.getRandomValues(out);
  return out;
}

export function randomToken(byteLen = 32) {
  return b64uEncode(randomBytes(byteLen));
}

export function timingSafeEqual(a, b) {
  const ba = typeof a === 'string' ? encoder.encode(a) : new Uint8Array(a);
  const bb = typeof b === 'string' ? encoder.encode(b) : new Uint8Array(b);
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (ba[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0;
}

export async function sha256Hex(input) {
  const data = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  let hex = '';
  for (let i = 0; i < digest.length; i += 1) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function hmacSha256Hex(secret, input) {
  const keyMat = String(secret || '');
  if (keyMat.length < 16) {
    throw new Error('HMAC_SECRET_TOO_SHORT');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(keyMat),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const data = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
  let hex = '';
  for (let i = 0; i < sig.length; i += 1) {
    hex += sig[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function derivePbkdf2B64u(secretMaterial, saltBytes, iterations = PBKDF2_ITERATIONS) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    typeof secretMaterial === 'string' ? encoder.encode(secretMaterial) : secretMaterial,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256'
    },
    keyMat,
    256
  );
  return b64uEncode(new Uint8Array(derived));
}

export async function hashPassword(password, existingSaltB64u = null, { pepper = '', iterations = PBKDF2_ITERATIONS } = {}) {
  const salt = existingSaltB64u ? b64uDecode(existingSaltB64u) : randomBytes(16);
  const cleanPepper = String(pepper || '').trim();
  const pwStr = String(password);
  const material = cleanPepper ? await hmacSha256Hex(cleanPepper, `pw:${pwStr}`) : pwStr;
  const rawHash = await derivePbkdf2B64u(material, salt, iterations);
  const versionedHash = `v2:${iterations}:${cleanPepper ? 'p' : 'n'}:${rawHash}`;
  return {
    salt: b64uEncode(salt),
    hash: versionedHash
  };
}

export async function verifyPassword(password, saltB64u, expectedHash, { pepper = '' } = {}) {
  try {
    const exp = String(expectedHash || '');
    const salt = b64uDecode(saltB64u);
    const pwStr = String(password);
    const m = exp.match(/^v2:(\d+):([pn]):([A-Za-z0-9_-]+)$/);
    if (m) {
      const iters = Math.max(10000, Math.min(100000, Number(m[1]) || PBKDF2_ITERATIONS));
      const usesPepper = m[2] === 'p';
      const targetB64u = m[3];
      if (usesPepper && !String(pepper || '').trim()) return false;
      const material = usesPepper ? await hmacSha256Hex(String(pepper).trim(), `pw:${pwStr}`) : pwStr;
      const computed = await derivePbkdf2B64u(material, salt, iters);
      return timingSafeEqual(computed, targetB64u);
    }
    // Rétro-compatibilité transparente avec les comptes existants V8..V22 (hachage PBKDF2-SHA256 100k sans préfixe)
    const legacyComputed = await derivePbkdf2B64u(pwStr, salt, PBKDF2_ITERATIONS);
    return timingSafeEqual(legacyComputed, exp);
  } catch {
    return false;
  }
}

export function needsPasswordRehash(storedHash, { pepper = '' } = {}) {
  const s = String(storedHash || '');
  const wantPepper = Boolean(String(pepper || '').trim());
  const expectedPrefix = `v2:${PBKDF2_ITERATIONS}:${wantPepper ? 'p' : 'n'}:`;
  return !s.startsWith(expectedPrefix);
}

// Homogénéisation temporelle anti-énumération (exécute le même coût PBKDF2 quand le compte est absent)
export async function dummyPasswordWork() {
  const fakeSalt = b64uEncode(new Uint8Array(16).fill(7));
  await hashPassword('dummy-timing-shield-v23', fakeSalt);
}

// Clé de récupération 160 bits (32 caractères Base32 non ambigus -> 8 blocs de 4)
export function generateRecoveryKey() {
  const bytes = randomBytes(32);
  let chars = '';
  for (let i = 0; i < 32; i += 1) {
    chars += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return chars.match(/.{1,4}/g).join('-');
}

export function normalizeRecoveryKey(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

async function importHmacKey(secret, usage) {
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET_NOT_CONFIGURED');
  }
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

export async function signJwt(payload, secret, ttlSec = 1800) {
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = b64uEncode(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const bodyObj = {
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    ...payload,
    iat: now,
    exp: now + ttlSec
  };
  const bodyB64 = b64uEncode(encoder.encode(JSON.stringify(bodyObj)));
  const signingInput = `${headerB64}.${bodyB64}`;
  const key = await importHmacKey(secret, 'sign');
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput)));
  return `${signingInput}.${b64uEncode(sig)}`;
}

export async function verifyJwt(token, secret) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts;
  if (!headerB64 || !bodyB64 || !sigB64) return null;

  let header;
  let body;
  let sigBytes;
  try {
    header = JSON.parse(decoder.decode(b64uDecode(headerB64)));
    body = JSON.parse(decoder.decode(b64uDecode(bodyB64)));
    sigBytes = b64uDecode(sigB64);
  } catch {
    return null;
  }

  // Rejet explicite de alg: none et de tout algorithme autre que HS256
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    return null;
  }

  try {
    const key = await importHmacKey(secret, 'verify');
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(`${headerB64}.${bodyB64}`));
    if (!ok) return null;
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (!body || typeof body.exp !== 'number' || body.exp <= now) return null;
  if (typeof body.sub !== 'string' || typeof body.sid !== 'string') return null;
  if (body.iss && body.iss !== JWT_ISSUER) return null;
  if (body.aud && body.aud !== JWT_AUDIENCE) return null;

  return body;
}

export function parseCookie(cookieHeader, name) {
  const raw = String(cookieHeader || '');
  if (!raw || !name) return '';
  const parts = raw.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return '';
}
