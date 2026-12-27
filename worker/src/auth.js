/* =========================================================
   AUTHENTIFICATION DURCIE & SESSIONS BORNÉES (V23 — OWASP)
   - PBKDF2-SHA256 100 000 itérations (plafond workerd) + format versionné v2 + pepper HMAC optionnel
   - Refresh token en cookie HttpOnly; Secure; SameSite=None; Partitioned (zéro stockage client JS)
   - Durée glissante 30 j / plafond absolu de famille 60 j / max 10 familles actives par compte
   - Anti-Pre-ATO complet (purge 100 % des données non vérifiées sur prise de contrôle Google/reset)
   - Verrouillage par couple (compte, IP) + limite globale anti-DoS (jamais de verrouillage victime)
   - Codes 6 chiffres HMAC-SHA256 salés + TTL 1 h + compteur atomique 5 essais
   - Liaison Google sub + nonce, MAX_USERS atomique, régénération clé secours au changement MDP
   - Tombstones RGPD comptes supprimés (deleted_accounts_tombstones)
   - Opt-in marketing explicite (default 0) + réauthentification admin step-up
   ========================================================= */

import {
  hashPassword,
  verifyPassword,
  needsPasswordRehash,
  dummyPasswordWork,
  generateRecoveryKey,
  normalizeRecoveryKey,
  sha256Hex,
  hmacSha256Hex,
  randomToken,
  signJwt,
  verifyJwt,
  timingSafeEqual,
  parseCookie
} from './crypto.js';
import {
  normalizeEmail,
  validatePasswordStrength,
  readJsonBounded,
  jsonResponse,
  hashClientIp,
  getClientIp,
  checkRateLimit,
  maybePruneExpiredRateLimits,
  verifyTurnstile,
  sanitizeString
} from './security.js';

const ACCESS_TTL_SEC = 30 * 60; // 30 minutes
const SESSION_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours d'inactivité max
const SESSION_FAMILY_MAX_MS = 60 * 24 * 60 * 60 * 1000; // 60 jours durée absolue max (non glissante — B03/B29)
const MAX_ACTIVE_FAMILIES = 10; // Plafond de familles actives par compte (B29)
const LAST_SEEN_SAMPLE_MS = 5 * 60 * 1000; // Mise à jour échantillonnée de last_seen_at (B29)
const VERIFY_CODE_TTL_MS = 60 * 60 * 1000; // 1 heure (B11)
export const REFRESH_COOKIE_NAME = 'mpq_rt';

function makeId(prefix) {
  return `${prefix}_${randomToken(12)}`;
}

export function getJwtSecret(env) {
  if (env.JWT_SIGNING_KEY && env.JWT_SIGNING_KEY.length >= 32) {
    return env.JWT_SIGNING_KEY;
  }
  if (env.ENVIRONMENT === 'development') {
    return 'local-dev-only-jwt-signing-key-never-use-in-prod-v23-32chars';
  }
  throw new Error('JWT_SECRET_MISSING');
}

function getPasswordPepper(env) {
  return String(env.PASSWORD_PEPPER || '').trim();
}

export function buildRefreshCookie(token, request, env, maxAgeSec = Math.floor(SESSION_REFRESH_TTL_MS / 1000)) {
  const isHttps = (() => {
    try { return new URL(request.url).protocol === 'https:'; } catch { return env?.ENVIRONMENT !== 'development'; }
  })();
  const cleanTok = String(token || '').replace(/[^A-Za-z0-9_-]/g, '');
  const age = Math.max(0, Math.floor(Number(maxAgeSec) || 0));
  if (isHttps && env?.ENVIRONMENT !== 'development') {
    return `${REFRESH_COOKIE_NAME}=${cleanTok}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/auth; Max-Age=${age}`;
  }
  return `${REFRESH_COOKIE_NAME}=${cleanTok}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=${age}`;
}

export function clearRefreshCookie(request, env) {
  return buildRefreshCookie('', request, env, 0);
}

/**
 * Génère un jeton de désinscription signé HMAC-SHA256 sans jamais stocker le jeton porteur en clair en D1 (B36).
 */
export async function makeSignedUnsubToken(userId, unsubNonce, env) {
  const secret = getJwtSecret(env);
  const sig = (await hmacSha256Hex(secret, `unsub:${userId}:${unsubNonce}`)).slice(0, 32);
  return `v2.${userId}.${unsubNonce}.${sig}`;
}

export async function verifySignedUnsubToken(rawToken, env) {
  const raw = String(rawToken || '').trim();
  if (!raw.startsWith('v2.')) return null;
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  const [, userId, nonce, sig] = parts;
  if (!userId || !nonce || !sig || sig.length !== 32) return null;
  try {
    const expected = (await hmacSha256Hex(getJwtSecret(env), `unsub:${userId}:${nonce}`)).slice(0, 32);
    if (!timingSafeEqual(sig, expected)) return null;
    return { userId, nonce };
  } catch {
    return null;
  }
}

async function createSessionPair(db, env, userId, deviceLabel, existingFamilyId = null, existingFamilyCreatedAt = 0) {
  const now = Date.now();
  const sessionId = makeId('ses');
  const familyId = existingFamilyId || makeId('fam');
  const familyCreatedAt = existingFamilyId && existingFamilyCreatedAt > 0 ? existingFamilyCreatedAt : now;
  const hardCeiling = familyCreatedAt + SESSION_FAMILY_MAX_MS;
  const expiresAt = Math.min(now + SESSION_REFRESH_TTL_MS, hardCeiling);
  if (expiresAt <= now) {
    return null;
  }

  const refreshToken = randomToken(32);
  const refreshHash = await sha256Hex(refreshToken);
  const cleanDevice = sanitizeString(deviceLabel || 'Appareil', 80).trim() || 'Appareil';

  // Plafond strict de 10 familles actives par compte (B29) : révoque les plus anciennes lors d'une nouvelle connexion
  if (!existingFamilyId) {
    const activeRows = await db
      .prepare(
        'SELECT family_id, MAX(last_seen_at) AS seen FROM sessions ' +
        'WHERE user_id = ? AND revoked_at IS NULL AND rotated_at IS NULL AND expires_at > ? ' +
        'GROUP BY family_id ORDER BY seen DESC'
      )
      .bind(userId, now)
      .all();
    const families = activeRows.results || [];
    if (families.length >= MAX_ACTIVE_FAMILIES) {
      const toRevoke = families.slice(MAX_ACTIVE_FAMILIES - 1);
      const revokes = toRevoke.map((f) =>
        db
          .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL')
          .bind(now, f.family_id, userId)
      );
      if (revokes.length) await db.batch(revokes);
    }
  }

  await db
    .prepare(
      'INSERT INTO sessions (id, user_id, family_id, refresh_token_hash, device_label, created_at, last_seen_at, expires_at, family_created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(sessionId, userId, familyId, refreshHash, cleanDevice, now, now, expiresAt, familyCreatedAt)
    .run();

  const accessToken = await signJwt(
    { sub: userId, sid: sessionId, fid: familyId },
    getJwtSecret(env),
    ACCESS_TTL_SEC
  );

  return {
    sessionId,
    familyId,
    accessToken,
    refreshToken,
    expiresIn: ACCESS_TTL_SEC,
    refreshExpiresAt: expiresAt,
    maxAgeSec: Math.max(60, Math.floor((expiresAt - now) / 1000))
  };
}

/**
 * Purge complète de toutes les données potentiellement plantées avant la première vérification d'e-mail (B01).
 */
async function purgeUnverifiedAccountData(db, userId, now) {
  await db.batch([
    db.prepare('DELETE FROM prayers WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM novenas WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM intentions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM rosary_state WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM settings WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM sync_deleted_registry WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(userId),
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, userId),
    db.prepare('UPDATE users SET text_bytes_used = 0 WHERE id = ?').bind(userId)
  ]);
}

export async function requireAuth(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  let secret;
  try {
    secret = getJwtSecret(env);
  } catch {
    return null;
  }

  const payload = await verifyJwt(token, secret);
  if (!payload) return null;

  const now = Date.now();
  const session = await env.DB
    .prepare(
      'SELECT s.id, s.user_id, s.family_id, s.last_seen_at, u.email_verified ' +
      'FROM sessions s INNER JOIN users u ON u.id = s.user_id ' +
      'WHERE s.id = ? AND s.user_id = ? AND s.revoked_at IS NULL AND s.rotated_at IS NULL AND s.expires_at > ?'
    )
    .bind(payload.sid, payload.sub, now)
    .first();

  if (!session) return null;

  // Mise à jour échantillonnée de last_seen_at (max 1 écriture / 5 min — B29)
  if (now - (Number(session.last_seen_at) || 0) >= LAST_SEEN_SAMPLE_MS) {
    env.DB
      .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
      .bind(now, session.id)
      .run()
      .catch(() => {});
  }

  return {
    userId: session.user_id,
    sessionId: session.id,
    familyId: session.family_id,
    emailVerified: session.email_verified !== 0
  };
}

export async function handleRegister(request, env, origin) {
  await maybePruneExpiredRateLimits(env.DB);
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `reg:${ipHash}`, 8, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Trop de tentatives d’inscription. Réessayez plus tard.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }
  // Limite globale anti-création de masse (B12)
  const rlGlobal = await checkRateLimit(env.DB, 'reg:global', 120, 3600);
  if (!rlGlobal.allowed) {
    return jsonResponse(
      { error: 'Service d’inscription temporairement très sollicité. Réessayez plus tard.' },
      429,
      origin,
      { 'Retry-After': rlGlobal.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, 8192);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);
  const marketingOptIn = body.marketingOptIn === true ? 1 : 0; // Opt-in explicite uniquement (B06)

  if (!email) {
    return jsonResponse({ error: 'Veuillez indiquer une adresse e-mail valide.' }, 400, origin);
  }

  const pwError = validatePasswordStrength(password, email);
  if (pwError) {
    return jsonResponse({ error: pwError }, 400, origin);
  }

  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request, env), env);
  if (!tsOk) {
    return jsonResponse({ error: 'Vérification anti-robot échouée. Réessayez.' }, 403, origin);
  }

  // Anti-flood par adresse e-mail cible (B12)
  const emailHash = (await sha256Hex(email)).slice(0, 24);
  const rlEmail = await checkRateLimit(env.DB, `rege:${emailHash}`, 4, 3600);
  if (!rlEmail.allowed) {
    return jsonResponse(
      { error: 'Trop de tentatives pour cette adresse. Patientez avant de réessayer.' },
      429,
      origin,
      { 'Retry-After': rlEmail.retryAfterSec }
    );
  }

  const maxUsers = Math.max(1, Number(env.MAX_USERS) || 1000);
  const existing = await env.DB
    .prepare('SELECT id FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();
  if (existing) {
    await dummyPasswordWork();
    // Anti-énumération (B10) : pas de 409 distinguant l'existence du compte ; notice discrète envoyée au propriétaire
    await sendTransactionalEmail(env, {
      toEmail: email,
      subject: 'Tentative d’inscription — Ma prière quotidienne',
      textBody: [
        'Bonjour,',
        '',
        'Une tentative de création de compte a été effectuée avec cette adresse e-mail, qui possède déjà un compte sur Ma prière quotidienne.',
        'Si c’était vous, connectez-vous simplement ou utilisez « Mot de passe oublié ».',
        'Sinon, vous pouvez ignorer cet e-mail : votre compte n’a pas été modifié.'
      ].join('\n')
    }).catch(() => false);
    return jsonResponse(
      {
        ok: false,
        code: 'CHECK_EMAIL_OR_LOGIN',
        error: 'Si cette adresse possède déjà un compte, connectez-vous ou utilisez « Mot de passe oublié ».'
      },
      200,
      origin
    );
  }

  const { salt, hash } = await hashPassword(password, null, { pepper: getPasswordPepper(env) });
  const recoveryKey = generateRecoveryKey();
  const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
  const userId = makeId('usr');
  const now = Date.now();
  const verifyCode = generateSixDigitCode();
  const verifyHash = await hmacSha256Hex(getJwtSecret(env), `verify:${userId}:${verifyCode}`);
  const verifyExpires = now + VERIFY_CODE_TTL_MS; // 1 heure (B11)
  const unsubNonce = randomToken(12);

  // OWNER_MIGRATION_CODE strictement lié à ADMIN_EMAIL si défini, et utilisable UNIQUEMENT s'il n'existe aucun owner (B25)
  let isOwner = false;
  if (env.OWNER_MIGRATION_CODE && body.ownerCode && timingSafeEqual(String(body.ownerCode), String(env.OWNER_MIGRATION_CODE))) {
    const envAdmin = env.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : null;
    const emailMatchesAdmin = !envAdmin || email === envAdmin;
    if (emailMatchesAdmin) {
      const ownerCountRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'").first();
      isOwner = Number(ownerCountRow?.cnt || 0) === 0;
    }
  }

  // Insertion atomique respectant MAX_USERS sans race condition (B30)
  try {
    const ins = await env.DB
      .prepare(
        'INSERT INTO users (id, email_normalized, password_hash, password_salt, recovery_key_hash, role, email_verified, email_verify_code_hash, email_verify_expires_at, email_verify_attempts, marketing_opt_in, marketing_consent_at, marketing_opt_out, unsubscribe_token, unsubscribe_token_hash, last_reauth_at, created_at, updated_at) ' +
        'SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, \'\', ?, ?, ?, ? ' +
        'WHERE (SELECT COUNT(*) FROM users) < ?'
      )
      .bind(
        userId, email, hash, salt, recoveryHash,
        isOwner ? 'owner' : 'user',
        isOwner ? 1 : 0,
        isOwner ? '' : verifyHash,
        isOwner ? 0 : verifyExpires,
        marketingOptIn,
        marketingOptIn ? now : 0,
        marketingOptIn ? 0 : 1,
        unsubNonce,
        now,
        now,
        now,
        maxUsers
      )
      .run();

    if (!ins?.meta?.changes) {
      return jsonResponse(
        {
          code: 'MAX_USERS_REACHED',
          error: 'Le nombre maximal de comptes gratuits (1 000) est actuellement atteint. L’application reste entièrement utilisable hors connexion en mode local.'
        },
        403,
        origin
      );
    }
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('unique')) {
      return jsonResponse(
        {
          ok: false,
          code: 'CHECK_EMAIL_OR_LOGIN',
          error: 'Si cette adresse possède déjà un compte, connectez-vous ou utilisez « Mot de passe oublié ».'
        },
        200,
        origin
      );
    }
    throw err;
  }

  let verificationSent = false;
  if (!isOwner) {
    verificationSent = await sendTransactionalEmail(env, {
      toEmail: email,
      subject: 'Confirmez votre adresse e-mail — Ma prière quotidienne',
      textBody: [
        'Bonjour,',
        '',
        'Bienvenue sur Ma prière quotidienne !',
        'Voici votre code de confirmation à 6 chiffres pour activer la synchronisation de votre compte :',
        '',
        `    ${verifyCode}`,
        '',
        'Ce code est valable 1 heure (5 essais maximum).',
        'Si vous n’êtes pas à l’origine de cette inscription, vous pouvez ignorer cet e-mail.'
      ].join('\n')
    }).catch(() => false);
  }

  const tokens = await createSessionPair(env.DB, env, userId, deviceLabel);
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);

  return jsonResponse(
    {
      ok: true,
      user: {
        id: userId,
        email,
        role: isOwner ? 'owner' : 'user',
        emailVerified: isOwner,
        marketingOptIn: Boolean(marketingOptIn)
      },
      recoveryKey,
      verificationSent,
      ...(env.ENVIRONMENT === 'development' && !isOwner ? { devVerifyCode: verifyCode } : {}),
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    201,
    origin,
    {},
    [cookie]
  );
}

export async function handleLogin(request, env, origin) {
  await maybePruneExpiredRateLimits(env.DB);
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `login:${ipHash}`, 20, 900);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Trop de tentatives de connexion. Patientez quelques minutes.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, 8192);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);

  if (!email || !password) {
    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  const user = await env.DB
    .prepare(
      'SELECT id, email_normalized, password_hash, password_salt, role, email_verified, failed_login_count, locked_until, last_failed_login_at ' +
      'FROM users WHERE email_normalized = ?'
    )
    .bind(email)
    .first();

  const now = Date.now();
  const nowSec = Math.floor(now / 1000);

  // Turnstile déclenché sur échecs IP OU attaque distribuée sur un compte (B09/B12)
  const ipFailKey = `lfail:${ipHash}`;
  const acctAllFailKey = user ? `luall:${user.id}` : '';
  if (env.TURNSTILE_SECRET_KEY) {
    const ipFailsRow = await env.DB.prepare('SELECT count, expires_at FROM rate_limits WHERE bucket_key = ?').bind(ipFailKey).first();
    const ipFailCount = (ipFailsRow && ipFailsRow.expires_at > nowSec) ? ipFailsRow.count : 0;
    let acctFailCount = 0;
    if (acctAllFailKey) {
      const afRow = await env.DB.prepare('SELECT count, expires_at FROM rate_limits WHERE bucket_key = ?').bind(acctAllFailKey).first();
      acctFailCount = (afRow && afRow.expires_at > nowSec) ? afRow.count : 0;
    }
    if (ipFailCount >= 3 || acctFailCount >= 8) {
      const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request, env), env);
      if (!tsOk) {
        return jsonResponse(
          {
            code: 'TURNSTILE_REQUIRED',
            error: 'Vérification anti-robot requise pour continuer.'
          },
          403,
          origin
        );
      }
    }
  }

  if (!user) {
    await dummyPasswordWork();
    await checkRateLimit(env.DB, ipFailKey, 100, 900);
    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  // Verrouillage par couple (compte, IP) — empêche un attaquant distant de bloquer la vraie victime (B09)
  const pairFailKey = `lufail:${user.id}:${ipHash}`;
  const pairLockKey = `lulock:${user.id}:${ipHash}`;
  const lockRow = await env.DB.prepare('SELECT expires_at FROM rate_limits WHERE bucket_key = ?').bind(pairLockKey).first();
  if (lockRow && Number(lockRow.expires_at) > nowSec) {
    await dummyPasswordWork();
    await checkRateLimit(env.DB, ipFailKey, 100, 900);
    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  const pepper = getPasswordPepper(env);
  const valid = await verifyPassword(password, user.password_salt, user.password_hash, { pepper });
  if (!valid) {
    const pairRow = await env.DB.prepare('SELECT count, expires_at FROM rate_limits WHERE bucket_key = ?').bind(pairFailKey).first();
    const prevPairFails = (pairRow && Number(pairRow.expires_at) > nowSec) ? Number(pairRow.count) : 0;
    const nextPairFails = prevPairFails + 1;
    let lockDurationSec = 0;
    if (nextPairFails >= 10) lockDurationSec = 3600;
    else if (nextPairFails >= 7) lockDurationSec = 900;
    else if (nextPairFails >= 5) lockDurationSec = 120;

    const ops = [
      // Ne touche PAS users.updated_at (découplé via last_failed_login_at — B30)
      env.DB.prepare('UPDATE users SET last_failed_login_at = ? WHERE id = ?').bind(now, user.id)
    ];
    if (lockDurationSec > 0) {
      ops.push(
        env.DB
          .prepare('INSERT INTO rate_limits (bucket_key, count, window_start, expires_at) VALUES (?, 1, ?, ?) ON CONFLICT(bucket_key) DO UPDATE SET expires_at = excluded.expires_at, window_start = excluded.window_start')
          .bind(pairLockKey, nowSec, nowSec + lockDurationSec)
      );
    }
    await Promise.all([
      env.DB.batch(ops),
      checkRateLimit(env.DB, pairFailKey, 1000, 86400),
      checkRateLimit(env.DB, ipFailKey, 100, 900),
      checkRateLimit(env.DB, acctAllFailKey, 1000, 3600)
    ]);

    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  // Connexion réussie : nettoie le verrou de cette IP, enregistre last_reauth_at et re-hache progressivement si format v1 (B08)
  const postLoginOps = [
    env.DB.prepare('DELETE FROM rate_limits WHERE bucket_key IN (?, ?)').bind(pairFailKey, pairLockKey),
    env.DB.prepare('UPDATE users SET failed_login_count = 0, locked_until = 0, last_reauth_at = ? WHERE id = ?').bind(now, user.id)
  ];
  if (needsPasswordRehash(user.password_hash, { pepper })) {
    const upgraded = await hashPassword(password, null, { pepper });
    postLoginOps.push(
      env.DB.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').bind(upgraded.hash, upgraded.salt, user.id)
    );
  }
  await env.DB.batch(postLoginOps);

  const effectiveRole = resolveEffectiveRole(user, env);
  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);

  return jsonResponse(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email_normalized,
        role: effectiveRole,
        emailVerified: user.email_verified !== 0
      },
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    200,
    origin,
    {},
    [cookie]
  );
}

export async function handleRefresh(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `refresh:${ipHash}`, 60, 900);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de requêtes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 4096);
  // Priorité au cookie HttpOnly mpq_rt (B03/F-01) ; fallback corps JSON uniquement pour API/CLI
  const cookieToken = parseCookie(request.headers.get('Cookie'), REFRESH_COOKIE_NAME);
  const refreshToken = String(cookieToken || body.refreshToken || '').trim();
  const deviceLabel = sanitizeString(body.deviceLabel || '', 80);

  if (!refreshToken || refreshToken.length < 20) {
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Jeton de session invalide.' }, 401, origin, {}, [clearRefreshCookie(request, env)]);
  }

  const tokenHash = await sha256Hex(refreshToken);
  const session = await env.DB
    .prepare(
      'SELECT id, user_id, family_id, device_label, created_at, family_created_at, expires_at, rotated_at, revoked_at ' +
      'FROM sessions WHERE refresh_token_hash = ?'
    )
    .bind(tokenHash)
    .first();

  if (!session) {
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Session expirée ou invalide.' }, 401, origin, {}, [clearRefreshCookie(request, env)]);
  }

  const now = Date.now();
  const familyCreatedAt = Number(session.family_created_at) || Number(session.created_at) || now;

  // DÉTECTION DE REJEU / VOL DE REFRESH TOKEN (avec fenêtre de grâce réseau/multi-onglets de 15 s)
  if (session.rotated_at || session.revoked_at) {
    if (session.rotated_at && !session.revoked_at && now - session.rotated_at <= 15000) {
      return jsonResponse(
        { code: 'REFRESH_RACE', error: 'Renouvellement déjà en cours.' },
        409,
        origin
      );
    }
    await env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
      .bind(now, session.family_id)
      .run();
    return jsonResponse(
      {
        code: 'TOKEN_REVOKED',
        error: 'Activité suspecte détectée (jeton déjà utilisé). La session a été fermée par sécurité.'
      },
      401,
      origin,
      {},
      [clearRefreshCookie(request, env)]
    );
  }

  // Plafond absolu de 60 jours sur la famille de session (B03/B29 — jamais infini)
  if (session.expires_at <= now || now >= familyCreatedAt + SESSION_FAMILY_MAX_MS) {
    await env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
      .bind(now, session.family_id)
      .run();
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Session expirée. Veuillez vous reconnecter.' }, 401, origin, {}, [clearRefreshCookie(request, env)]);
  }

  // Rotation strictement atomique (CAS)
  const rotRes = await env.DB
    .prepare(
      'UPDATE sessions SET rotated_at = ?, last_seen_at = ? ' +
      'WHERE id = ? AND rotated_at IS NULL AND revoked_at IS NULL AND expires_at > ?'
    )
    .bind(now, now, session.id, now)
    .run();

  if (!rotRes?.meta?.changes) {
    const fresh = await env.DB
      .prepare('SELECT rotated_at, revoked_at FROM sessions WHERE id = ?')
      .bind(session.id)
      .first();
    if (fresh?.rotated_at && !fresh?.revoked_at && now - fresh.rotated_at <= 15000) {
      return jsonResponse({ code: 'REFRESH_RACE', error: 'Renouvellement déjà en cours.' }, 409, origin);
    }
    await env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
      .bind(now, session.family_id)
      .run();
    return jsonResponse(
      {
        code: 'TOKEN_REVOKED',
        error: 'Activité suspecte détectée (jeton déjà utilisé). La session a été fermée par sécurité.'
      },
      401,
      origin,
      {},
      [clearRefreshCookie(request, env)]
    );
  }

  const tokens = await createSessionPair(
    env.DB,
    env,
    session.user_id,
    deviceLabel || session.device_label,
    session.family_id,
    familyCreatedAt
  );
  if (!tokens) {
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Session expirée.' }, 401, origin, {}, [clearRefreshCookie(request, env)]);
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE id = ?')
    .bind(session.user_id)
    .first();

  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);

  return jsonResponse(
    {
      ok: true,
      user: user
        ? { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: user.email_verified !== 0 }
        : null,
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    200,
    origin,
    {},
    [cookie]
  );
}

export async function handleRecover(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `recover:${ipHash}`, 5, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Réessayez plus tard.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 8192);
  const email = normalizeEmail(body.email);
  const recoveryKeyRaw = normalizeRecoveryKey(body.recoveryKey);
  const newPassword = String(body.newPassword || '');
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);

  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request, env), env);
  if (!tsOk) {
    return jsonResponse({ error: 'Vérification anti-robot échouée.' }, 403, origin);
  }

  if (!email || recoveryKeyRaw.length < 16) {
    await dummyPasswordWork();
    return jsonResponse({ error: 'Impossible de réinitialiser le mot de passe avec ces informations.' }, 400, origin);
  }

  const pwErr = validatePasswordStrength(newPassword, email);
  if (pwErr) {
    return jsonResponse({ error: pwErr }, 400, origin);
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized, recovery_key_hash, role, email_verified FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();

  const providedHash = await sha256Hex(recoveryKeyRaw);
  if (!user || !timingSafeEqual(providedHash, user.recovery_key_hash)) {
    await dummyPasswordWork();
    return jsonResponse({ error: 'Impossible de réinitialiser le mot de passe avec ces informations.' }, 400, origin);
  }

  const { salt, hash } = await hashPassword(newPassword, null, { pepper: getPasswordPepper(env) });
  const nextRecoveryKey = generateRecoveryKey();
  const nextRecoveryHash = await sha256Hex(normalizeRecoveryKey(nextRecoveryKey));
  const now = Date.now();

  await env.DB.batch([
    env.DB
      .prepare(
        'UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, ' +
        'failed_login_count = 0, locked_until = 0, last_reauth_at = ?, updated_at = ? WHERE id = ?'
      )
      .bind(hash, salt, nextRecoveryHash, now, now, user.id),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, user.id),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(user.id)
  ]);

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);
  return jsonResponse(
    {
      ok: true,
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: user.email_verified !== 0 },
      recoveryKey: nextRecoveryKey,
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    200,
    origin,
    {},
    [cookie]
  );
}

export async function handleChangePassword(request, env, origin, auth) {
  const rl = await checkRateLimit(env.DB, `cpw:${auth.userId}`, 8, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Réessayez plus tard.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const body = await readJsonBounded(request, 8192);
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  const user = await env.DB
    .prepare('SELECT id, email_normalized, password_hash, password_salt FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) {
    return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  }

  const pepper = getPasswordPepper(env);
  const ok = await verifyPassword(currentPassword, user.password_salt, user.password_hash, { pepper });
  if (!ok) {
    return jsonResponse({ error: 'Mot de passe actuel incorrect.' }, 401, origin);
  }

  const pwErr = validatePasswordStrength(newPassword, user.email_normalized);
  if (pwErr) {
    return jsonResponse({ error: pwErr }, 400, origin);
  }

  // Régénération systématique de la clé de secours lors du changement de mot de passe (B30)
  const { salt, hash } = await hashPassword(newPassword, null, { pepper });
  const nextRecoveryKey = generateRecoveryKey();
  const nextRecoveryHash = await sha256Hex(normalizeRecoveryKey(nextRecoveryKey));
  const now = Date.now();
  await env.DB.batch([
    env.DB
      .prepare('UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, last_reauth_at = ?, updated_at = ? WHERE id = ?')
      .bind(hash, salt, nextRecoveryHash, now, now, auth.userId),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, auth.userId),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(auth.userId)
  ]);

  const tokens = await createSessionPair(env.DB, env, auth.userId, body.deviceLabel || 'Cet appareil');
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);
  return jsonResponse(
    {
      ok: true,
      recoveryKey: nextRecoveryKey,
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    200,
    origin,
    {},
    [cookie]
  );
}

export async function handleListSessions(request, env, origin, auth) {
  const now = Date.now();
  const rows = await env.DB
    .prepare(
      'SELECT id, device_label, created_at, last_seen_at, expires_at FROM sessions ' +
      'WHERE user_id = ? AND revoked_at IS NULL AND rotated_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC'
    )
    .bind(auth.userId, now)
    .all();

  const sessions = (rows.results || []).map((r) => ({
    id: r.id,
    deviceLabel: r.device_label,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    expiresAt: r.expires_at,
    isCurrent: r.id === auth.sessionId
  }));

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified, text_bytes_used, created_at FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();

  return jsonResponse(
    {
      ok: true,
      user: user
        ? {
            id: user.id,
            email: user.email_normalized,
            role: resolveEffectiveRole(user, env),
            emailVerified: user.email_verified !== 0,
            textBytesUsed: user.text_bytes_used || 0,
            maxTextBytes: Number(env.MAX_USER_TEXT_BYTES) || 2097152,
            createdAt: user.created_at
          }
        : null,
      sessions
    },
    200,
    origin
  );
}

export async function handleRevokeSession(request, env, origin, auth, targetSessionId) {
  const now = Date.now();
  const target = await env.DB
    .prepare('SELECT id, family_id FROM sessions WHERE id = ? AND user_id = ?')
    .bind(targetSessionId, auth.userId)
    .first();

  if (!target) {
    return jsonResponse({ error: 'Session introuvable.' }, 404, origin);
  }

  await env.DB
    .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL')
    .bind(now, target.family_id, auth.userId)
    .run();

  const clearCookies = targetSessionId === auth.sessionId ? [clearRefreshCookie(request, env)] : [];
  return jsonResponse({ ok: true }, 200, origin, {}, clearCookies);
}

export async function handleLogout(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `logout:${ipHash}`, 30, 900);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de requêtes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const now = Date.now();
  let body = {};
  try {
    body = await readJsonBounded(request, 4096);
  } catch {
    body = {};
  }
  const pushEndpoint = typeof body.pushEndpoint === 'string' ? body.pushEndpoint.trim() : '';
  const clearCookie = clearRefreshCookie(request, env);

  const auth = await requireAuth(request, env);
  if (auth) {
    const batch = [
      env.DB
        .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL')
        .bind(now, auth.familyId, auth.userId)
    ];
    if (pushEndpoint) {
      batch.push(
        env.DB
          .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
          .bind(pushEndpoint, auth.userId)
      );
    }
    await env.DB.batch(batch);
    return jsonResponse({ ok: true }, 200, origin, {}, [clearCookie]);
  }

  try {
    const rawRt = parseCookie(request.headers.get('Cookie'), REFRESH_COOKIE_NAME) || body.refreshToken || '';
    if (rawRt) {
      const h = await sha256Hex(String(rawRt));
      const row = await env.DB
        .prepare('SELECT family_id, user_id, revoked_at, expires_at FROM sessions WHERE refresh_token_hash = ?')
        .bind(h)
        .first();
      if (row && !row.revoked_at && row.expires_at > now) {
        const batch = [
          env.DB
            .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
            .bind(now, row.family_id)
        ];
        if (pushEndpoint && row.user_id) {
          batch.push(
            env.DB
              .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
              .bind(pushEndpoint, row.user_id)
          );
        }
        await env.DB.batch(batch);
      }
    }
  } catch {
    // Ignoré
  }
  return jsonResponse({ ok: true }, 200, origin, {}, [clearCookie]);
}

/**
 * Droit à l'effacement (RGPD) : suppression définitive du compte + enregistrement dans deleted_accounts_tombstones (B02).
 */
export async function handleDeleteAccount(request, env, origin, auth) {
  const rl = await checkRateLimit(env.DB, `del:${auth.userId}`, 5, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Réessayez plus tard.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const body = await readJsonBounded(request, 4096);
  const password = String(body.password || '');
  const recoveryKeyRaw = normalizeRecoveryKey(body.recoveryKey || '');
  if (!password && !recoveryKeyRaw) {
    return jsonResponse({ error: 'Saisissez votre mot de passe actuel (ou votre clé de secours) pour confirmer la suppression.' }, 400, origin);
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized, password_hash, password_salt, recovery_key_hash FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) {
    return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  }

  let ok = false;
  if (password) {
    ok = await verifyPassword(password, user.password_salt, user.password_hash, { pepper: getPasswordPepper(env) });
  }
  if (!ok && recoveryKeyRaw && user.recovery_key_hash) {
    const providedHash = await sha256Hex(recoveryKeyRaw);
    ok = timingSafeEqual(providedHash, user.recovery_key_hash);
  }
  if (!ok) {
    return jsonResponse({ error: 'Mot de passe ou clé de secours incorrect.' }, 401, origin);
  }

  const now = Date.now();
  const emailHash = await sha256Hex(user.email_normalized);

  await env.DB.batch([
    env.DB
      .prepare('INSERT OR REPLACE INTO deleted_accounts_tombstones (user_id, email_hash, deleted_at) VALUES (?, ?, ?)')
      .bind(auth.userId, emailHash, now),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM prayers WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM novenas WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM intentions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM rosary_state WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM settings WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM sync_deleted_registry WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare("UPDATE feedback_messages SET user_id = NULL, reply_contact = '' WHERE user_id = ?").bind(auth.userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(auth.userId)
  ]);

  return jsonResponse({ ok: true }, 200, origin, {}, [clearRefreshCookie(request, env)]);
}

function generateSixDigitCode() {
  const arr = new Uint32Array(1);
  do {
    crypto.getRandomValues(arr);
  } while (arr[0] >= 4294000000);
  return String(arr[0] % 1000000).padStart(6, '0');
}

export async function sendTransactionalEmail(env, { toEmail, subject, textBody, htmlBody = '', headers = null }, fetchImpl = fetch) {
  const relayKey = String(env.EMAIL_RELAY_KEY || '').trim();
  const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();
  if (!relayKey || !toEmail) return false;

  if (provider === 'resend') {
    const payload = {
      from: env.EMAIL_FROM || 'Ma priere quotidienne <onboarding@resend.dev>',
      to: [toEmail],
      subject,
      text: textBody
    };
    if (htmlBody) payload.html = htmlBody;
    if (headers && typeof headers === 'object') payload.headers = headers;
    const resp = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${relayKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    return resp.ok;
  }

  if (provider === 'brevo') {
    const fromRaw = String(env.EMAIL_FROM || '').trim();
    const match = fromRaw.match(/^(.*?)<([^>]+)>$/);
    const senderEmail = (match ? match[2] : fromRaw || env.CONTACT_TARGET_EMAIL || '').trim();
    const senderName = (match ? match[1] : 'Ma prière quotidienne').trim() || 'Ma prière quotidienne';
    if (!senderEmail) return false;
    const payload = {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: toEmail }],
      subject,
      textContent: textBody
    };
    if (htmlBody) payload.htmlContent = htmlBody;
    if (headers && typeof headers === 'object') payload.headers = headers;
    const resp = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': relayKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(payload)
    });
    return resp.ok;
  }

  return false;
}

async function sendResetEmailViaRelay(env, toEmail, code, fetchImpl = fetch) {
  const subject = 'Code de réinitialisation — Ma prière quotidienne';
  const textBody = [
    'Bonjour,',
    '',
    'Voici votre code temporaire pour réinitialiser le mot de passe de votre compte Ma prière quotidienne :',
    '',
    `    ${code}`,
    '',
    'Ce code est valable 15 minutes et ne peut être utilisé qu’une seule fois.',
    'Si vous n’êtes pas à l’origine de cette demande, vous pouvez simplement ignorer cet e-mail.'
  ].join('\n');
  return sendTransactionalEmail(env, { toEmail, subject, textBody }, fetchImpl);
}

export async function handleForgotEmail(request, env, origin, fetchImpl = fetch) {
  const startedAt = Date.now();
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `fge:${ipHash}`, 5, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Trop de demandes récentes. Merci de patienter une heure.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, 8192);
  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request, env), env, fetchImpl);
  if (!tsOk) {
    return jsonResponse({ error: 'Vérification anti-robot échouée.' }, 403, origin);
  }

  const email = normalizeEmail(body.email);
  const genericOk = {
    ok: true,
    message: 'Si un compte correspond à cette adresse, un code à 6 chiffres vient d’être envoyé (valable 15 minutes).'
  };

  // Homogénéisation temporelle anti-énumération sur toutes les branches (B10)
  const finishConstantTime = async () => {
    const elapsed = Date.now() - startedAt;
    if (elapsed < 220) {
      await new Promise((r) => setTimeout(r, 220 - elapsed));
    }
    return jsonResponse(genericOk, 200, origin);
  };

  if (!email) {
    await dummyPasswordWork();
    return finishConstantTime();
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();

  if (!user) {
    await dummyPasswordWork();
    return finishConstantTime();
  }

  const emailRl = await checkRateLimit(env.DB, `fgeu:${user.id}`, 3, 3600);
  if (!emailRl.allowed) {
    await dummyPasswordWork();
    return finishConstantTime();
  }

  const code = generateSixDigitCode();
  const codeHash = await hmacSha256Hex(getJwtSecret(env), `reset:${user.id}:${code}`);
  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000;

  await env.DB.batch([
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(user.id),
    env.DB
      .prepare('INSERT INTO password_reset_codes (id, user_id, code_hash, attempts, expires_at, created_at) VALUES (?, ?, ?, 0, ?, ?)')
      .bind(makeId('rst'), user.id, codeHash, expiresAt, now)
  ]);

  const sent = await sendResetEmailViaRelay(env, user.email_normalized, code, fetchImpl).catch(() => false);
  if (!sent && env.ENVIRONMENT !== 'development') {
    console.error('Password reset email relay failed');
  }
  return finishConstantTime();
}

export async function handleResetEmail(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `rse:${ipHash}`, 10, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Trop de tentatives. Patientez avant de réessayer.' },
      429,
      origin,
      { 'Retry-After': rl.retryAfterSec }
    );
  }

  const body = await readJsonBounded(request, 8192);
  const email = normalizeEmail(body.email);
  const code = String(body.code || '').replace(/\s+/g, '');
  const newPassword = String(body.newPassword || '');
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);

  if (!email || !/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Saisissez votre adresse e-mail et le code à 6 chiffres.' }, 400, origin);
  }

  const pwErr = validatePasswordStrength(newPassword, email);
  if (pwErr) {
    return jsonResponse({ error: pwErr }, 400, origin);
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();

  const now = Date.now();
  const row = user
    ? await env.DB
        .prepare('SELECT id, code_hash, attempts, expires_at, used_at FROM password_reset_codes WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
        .bind(user.id)
        .first()
    : null;

  const genericInvalidMsg = 'Code invalide ou expiré. Demandez un nouveau code.';
  if (!user || !row || row.used_at || row.expires_at < now || row.attempts >= 5) {
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  const attRes = await env.DB
    .prepare(
      'UPDATE password_reset_codes SET attempts = attempts + 1 ' +
      'WHERE id = ? AND used_at IS NULL AND expires_at >= ? AND attempts < 5'
    )
    .bind(row.id, now)
    .run();
  if (!attRes?.meta?.changes) {
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  // Vérification HMAC-SHA256 salée (avec repli transitoire SHA-256 pour un code généré avant la bascule V23)
  const expectedHmac = await hmacSha256Hex(getJwtSecret(env), `reset:${user.id}:${code}`);
  const expectedLegacy = await sha256Hex(`${user.id}:${code}`);
  if (!timingSafeEqual(expectedHmac, row.code_hash) && !timingSafeEqual(expectedLegacy, row.code_hash)) {
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  const useRes = await env.DB
    .prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(now, row.id)
    .run();
  if (!useRes?.meta?.changes) {
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  // Protection anti-Pre-ATO complète (B01) : si le compte n'avait JAMAIS été vérifié, purge 100 % des données plantées !
  const wasUnverified = user.email_verified === 0;
  if (wasUnverified) {
    await purgeUnverifiedAccountData(env.DB, user.id, now);
  }

  const { salt, hash } = await hashPassword(newPassword, null, { pepper: getPasswordPepper(env) });
  const nextRecoveryKey = generateRecoveryKey();
  const nextRecoveryHash = await sha256Hex(normalizeRecoveryKey(nextRecoveryKey));

  await env.DB.batch([
    env.DB
      .prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, email_verify_attempts = 0, failed_login_count = 0, locked_until = 0, last_reauth_at = ?, updated_at = ? WHERE id = ?"
      )
      .bind(hash, salt, nextRecoveryHash, now, now, user.id),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, user.id),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id)
  ]);

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);
  const verifiedUser = { ...user, email_verified: 1 };
  return jsonResponse(
    {
      ok: true,
      preAtoPurged: wasUnverified,
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(verifiedUser, env), emailVerified: true },
      recoveryKey: nextRecoveryKey,
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    200,
    origin,
    {},
    [cookie]
  );
}

export async function handleVerifyEmail(request, env, origin, auth) {
  const rl = await checkRateLimit(env.DB, `vem:${auth.userId}`, 10, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Réessayez plus tard.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const body = await readJsonBounded(request, 2048);
  const code = String(body.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Saisissez le code de confirmation à 6 chiffres.' }, 400, origin);
  }
  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified, email_verify_code_hash, email_verify_expires_at, email_verify_attempts FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  if (user.email_verified === 1) {
    return jsonResponse({ ok: true, alreadyVerified: true, role: resolveEffectiveRole(user, env) }, 200, origin);
  }

  const now = Date.now();
  if (!user.email_verify_code_hash || user.email_verify_expires_at < now || (Number(user.email_verify_attempts) || 0) >= 5) {
    return jsonResponse({ error: 'Code de confirmation invalide ou expiré. Demandez un nouveau code.' }, 400, origin);
  }

  // Incrément atomique anti-TOCTOU (max 5 essais sur un code de vérification — B11)
  const attRes = await env.DB
    .prepare(
      'UPDATE users SET email_verify_attempts = email_verify_attempts + 1 ' +
      'WHERE id = ? AND email_verified = 0 AND email_verify_attempts < 5 AND email_verify_expires_at >= ?'
    )
    .bind(user.id, now)
    .run();
  if (!attRes?.meta?.changes) {
    return jsonResponse({ error: 'Code de confirmation expiré ou bloqué après 5 essais. Demandez un nouveau code.' }, 400, origin);
  }

  const expectedHmac = await hmacSha256Hex(getJwtSecret(env), `verify:${user.id}:${code}`);
  const expectedLegacy = await sha256Hex(`verify:${user.id}:${code}`);
  const matched = timingSafeEqual(expectedHmac, user.email_verify_code_hash) || timingSafeEqual(expectedLegacy, user.email_verify_code_hash);
  if (!matched) {
    // Invalidation immédiate au 5e échec
    if ((Number(user.email_verify_attempts) || 0) + 1 >= 5) {
      await env.DB
        .prepare("UPDATE users SET email_verify_code_hash = '', email_verify_expires_at = 0 WHERE id = ?")
        .bind(user.id)
        .run();
    }
    return jsonResponse({ error: 'Code de confirmation invalide ou expiré.' }, 400, origin);
  }

  await env.DB
    .prepare("UPDATE users SET email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, email_verify_attempts = 0, updated_at = ? WHERE id = ?")
    .bind(now, user.id)
    .run();

  const verifiedUser = { ...user, email_verified: 1 };
  return jsonResponse({ ok: true, emailVerified: true, role: resolveEffectiveRole(verifiedUser, env) }, 200, origin);
}

export async function handleResendVerify(request, env, origin, auth) {
  const rl = await checkRateLimit(env.DB, `rve:${auth.userId}`, 4, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de demandes. Patientez quelques minutes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const user = await env.DB
    .prepare('SELECT id, email_normalized, email_verified FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  if (user.email_verified === 1) return jsonResponse({ ok: true, alreadyVerified: true }, 200, origin);

  const now = Date.now();
  const code = generateSixDigitCode();
  const hash = await hmacSha256Hex(getJwtSecret(env), `verify:${user.id}:${code}`);
  await env.DB
    .prepare('UPDATE users SET email_verify_code_hash = ?, email_verify_expires_at = ?, email_verify_attempts = 0, updated_at = ? WHERE id = ?')
    .bind(hash, now + VERIFY_CODE_TTL_MS, now, user.id)
    .run();

  const sent = await sendTransactionalEmail(env, {
    toEmail: user.email_normalized,
    subject: 'Votre code de confirmation — Ma prière quotidienne',
    textBody: `Bonjour,\n\nVoici votre nouveau code de confirmation à 6 chiffres :\n\n    ${code}\n\nCe code est valable 1 heure (5 essais maximum).`
  }).catch(() => false);

  return jsonResponse(
    {
      ok: true,
      sent,
      ...(env.ENVIRONMENT === 'development' ? { devVerifyCode: code } : {})
    },
    200,
    origin
  );
}

const DEV_GOOGLE_AUD = '1074191293598-vmenhjkdjmnpjb57nad3gdfpkh22ere9.apps.googleusercontent.com';
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let cachedGoogleJwks = null;
let cachedGoogleJwksExpiresAt = 0;

function decodeB64UrlBytes(b64u) {
  const norm = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function fetchGoogleJwks(fetchImpl, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleJwks && now < cachedGoogleJwksExpiresAt) {
    return cachedGoogleJwks;
  }
  const resp = await fetchImpl(GOOGLE_JWKS_URL, { method: 'GET' });
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => null);
  if (!data || !Array.isArray(data.keys)) return null;
  const cc = String(resp.headers.get('Cache-Control') || '');
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(300, Math.min(21600, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleJwks = data.keys;
  cachedGoogleJwksExpiresAt = now + ttlSec * 1000;
  return cachedGoogleJwks;
}

async function verifyGoogleIdTokenLocal(idToken, expectedAud, expectedNonce, fetchImpl) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeB64UrlBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(decodeB64UrlBytes(parts[1])));
  } catch {
    return null;
  }
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const validIss = payload && (payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com');
  const validAud = payload && (payload.aud === expectedAud || (Array.isArray(payload.aud) && payload.aud.includes(expectedAud)));
  const validExp = payload && Number(payload.exp) > nowSec - 30;
  const validNbf = !payload?.nbf || Number(payload.nbf) <= nowSec + 60;
  const validEmail = payload && (payload.email_verified === true || payload.email_verified === 'true');
  const validSub = payload && typeof payload.sub === 'string' && payload.sub.length >= 6;
  if (!validIss || !validAud || !validExp || !validNbf || !validEmail || !payload.email || !validSub) {
    return null;
  }
  if (expectedNonce && (!payload.nonce || !timingSafeEqual(String(payload.nonce), String(expectedNonce)))) {
    return null;
  }

  let keys = await fetchGoogleJwks(fetchImpl, false);
  let jwk = keys?.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) {
    keys = await fetchGoogleJwks(fetchImpl, true);
    jwk = keys?.find((k) => k.kid === header.kid && k.kty === 'RSA');
  }
  if (!jwk) return null;

  try {
    const pubKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = decodeB64UrlBytes(parts[2]);
    const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pubKey, sigBytes, dataBytes);
    return ok ? payload : null;
  } catch {
    return null;
  }
}

export function resolveEffectiveRole(user, env) {
  if (!user) return 'user';
  if (user.role === 'owner' || user.role === 'admin') {
    return user.email_verified !== 0 ? user.role : 'user';
  }
  const envAdmin = env?.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : null;
  if (envAdmin && user.email_verified !== 0 && user.email_normalized === envAdmin) {
    return 'owner';
  }
  return 'user';
}

export async function handleGoogleAuth(request, env, origin, fetchImpl = fetch) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `gauth:${ipHash}`, 20, 900);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Patientez quelques minutes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 8192);
  const idToken = String(body.idToken || '').trim();
  const expectedNonce = sanitizeString(body.nonce || '', 128).trim();
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);
  if (!idToken || idToken.length < 40) {
    return jsonResponse({ error: 'Jeton Google invalide.' }, 400, origin);
  }

  // En production, exige explicitement GOOGLE_CLIENT_ID (aucun repli codé en dur — B24)
  const expectedAud = String(env.GOOGLE_CLIENT_ID || (env.ENVIRONMENT === 'development' ? DEV_GOOGLE_AUD : '')).trim();
  if (!expectedAud) {
    return jsonResponse({ error: 'Connexion Google non configurée sur le serveur.' }, 503, origin);
  }

  const info = await verifyGoogleIdTokenLocal(idToken, expectedAud, expectedNonce, fetchImpl);
  if (!info) {
    return jsonResponse({ error: 'Jeton Google non autorisé, expiré ou e-mail non vérifié.' }, 401, origin);
  }

  const email = normalizeEmail(info.email);
  const googleSub = String(info.sub).slice(0, 120);
  if (!email) return jsonResponse({ error: 'Adresse e-mail Google invalide.' }, 400, origin);

  let user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified, google_sub FROM users WHERE google_sub = ? OR email_normalized = ?')
    .bind(googleSub, email)
    .first();

  let isNew = false;
  let recoveryKey = '';
  const now = Date.now();
  const pepper = getPasswordPepper(env);

  if (!user) {
    const maxUsers = Math.max(1, Number(env.MAX_USERS) || 1000);
    const { salt, hash } = await hashPassword(randomToken(32), null, { pepper });
    recoveryKey = generateRecoveryKey();
    const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
    const userId = makeId('usr');
    const unsubNonce = randomToken(12);
    const role = env.ADMIN_EMAIL && email === normalizeEmail(env.ADMIN_EMAIL) ? 'owner' : 'user';
    const ins = await env.DB
      .prepare(
        'INSERT INTO users (id, email_normalized, password_hash, password_salt, recovery_key_hash, role, email_verified, marketing_opt_in, marketing_consent_at, marketing_opt_out, unsubscribe_token, unsubscribe_token_hash, google_sub, last_reauth_at, created_at, updated_at) ' +
        'SELECT ?, ?, ?, ?, ?, ?, 1, 0, 0, 1, \'\', ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM users) < ?'
      )
      .bind(userId, email, hash, salt, recoveryHash, role, unsubNonce, googleSub, now, now, now, maxUsers)
      .run();
    if (!ins?.meta?.changes) {
      return jsonResponse({ code: 'MAX_USERS_REACHED', error: 'Le nombre maximal de comptes gratuits est atteint.' }, 403, origin);
    }
    user = { id: userId, email_normalized: email, role, email_verified: 1, google_sub: googleSub };
    isNew = true;
  } else if (user.email_verified === 0) {
    // Protection anti-Pre-ATO complète (B01) : purge TOUTES les données plantées + secrets + sessions !
    await purgeUnverifiedAccountData(env.DB, user.id, now);
    const { salt, hash } = await hashPassword(randomToken(32), null, { pepper });
    recoveryKey = generateRecoveryKey();
    const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
    await env.DB
      .prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, email_verify_attempts = 0, google_sub = ?, failed_login_count = 0, locked_until = 0, last_reauth_at = ?, updated_at = ? WHERE id = ?"
      )
      .bind(hash, salt, recoveryHash, googleSub, now, now, user.id)
      .run();
    user = { ...user, email_verified: 1, google_sub: googleSub };
  } else {
    // Vérification liaison Google sub (B24) : protège contre la réattribution d'une adresse e-mail Workspace
    if (user.google_sub && user.google_sub !== googleSub) {
      return jsonResponse(
        { code: 'GOOGLE_SUB_MISMATCH', error: 'Ce compte est déjà lié à une autre identité Google.' },
        403,
        origin
      );
    }
    await env.DB
      .prepare('UPDATE users SET google_sub = ?, last_reauth_at = ? WHERE id = ?')
      .bind(googleSub, now, user.id)
      .run();
  }

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  const cookie = buildRefreshCookie(tokens.refreshToken, request, env, tokens.maxAgeSec);
  return jsonResponse(
    {
      ok: true,
      isNew,
      ...(recoveryKey ? { recoveryKey } : {}),
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: true },
      sessionId: tokens.sessionId,
      familyId: tokens.familyId,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      refreshExpiresAt: tokens.refreshExpiresAt
    },
    isNew ? 201 : 200,
    origin,
    {},
    [cookie]
  );
}
