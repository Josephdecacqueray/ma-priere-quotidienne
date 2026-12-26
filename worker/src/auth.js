/* =========================================================
   AUTHENTIFICATION DURCIE & SESSIONS PERSISTANTES (180 JOURS)
   - PBKDF2-SHA256 100 000 itérations
   - Anti-énumération (erreurs & temps homogénéisés)
   - Verrouillage progressif anti-brute-force + Turnstile
   - Refresh Token Reuse Detection (révocation totale de famille)
   - Gestion multi-appareils & clé de récupération 160 bits
   ========================================================= */

import {
  hashPassword,
  verifyPassword,
  dummyPasswordWork,
  generateRecoveryKey,
  normalizeRecoveryKey,
  sha256Hex,
  randomToken,
  signJwt,
  verifyJwt,
  timingSafeEqual
} from './crypto.js';
import {
  normalizeEmail,
  validatePasswordStrength,
  readJsonBounded,
  jsonResponse,
  hashClientIp,
  getClientIp,
  checkRateLimit,
  verifyTurnstile,
  sanitizeString
} from './security.js';

const ACCESS_TTL_SEC = 30 * 60; // 30 minutes
const REFRESH_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 jours (connexion persistante PWA)

function makeId(prefix) {
  return `${prefix}_${randomToken(12)}`;
}

function getJwtSecret(env) {
  if (env.JWT_SIGNING_KEY && env.JWT_SIGNING_KEY.length >= 16) {
    return env.JWT_SIGNING_KEY;
  }
  if (env.ENVIRONMENT === 'development') {
    return 'local-dev-only-jwt-signing-key-never-use-in-prod-v8';
  }
  throw new Error('JWT_SECRET_MISSING');
}

async function createSessionPair(db, env, userId, deviceLabel, existingFamilyId = null) {
  const now = Date.now();
  const sessionId = makeId('ses');
  const familyId = existingFamilyId || makeId('fam');
  const refreshToken = randomToken(32);
  const refreshHash = await sha256Hex(refreshToken);
  const expiresAt = now + REFRESH_TTL_MS;
  const cleanDevice = sanitizeString(deviceLabel || 'Appareil', 80).trim() || 'Appareil';

  await db
    .prepare(
      'INSERT INTO sessions (id, user_id, family_id, refresh_token_hash, device_label, created_at, last_seen_at, expires_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(sessionId, userId, familyId, refreshHash, cleanDevice, now, now, expiresAt)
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
    refreshExpiresAt: expiresAt
  };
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
      'SELECT id, user_id, family_id FROM sessions ' +
      'WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND rotated_at IS NULL AND expires_at > ?'
    )
    .bind(payload.sid, payload.sub, now)
    .first();

  if (!session) return null;
  return {
    userId: session.user_id,
    sessionId: session.id,
    familyId: session.family_id
  };
}

export async function handleRegister(request, env, origin) {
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

  const body = await readJsonBounded(request, 8192);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);

  if (!email) {
    return jsonResponse({ error: 'Veuillez indiquer une adresse e-mail valide.' }, 400, origin);
  }

  const pwError = validatePasswordStrength(password, email);
  if (pwError) {
    return jsonResponse({ error: pwError }, 400, origin);
  }

  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request), env);
  if (!tsOk) {
    return jsonResponse({ error: 'Vérification anti-robot échouée. Réessayez.' }, 403, origin);
  }

  // Plafond strict anti-crash (1 000 comptes par défaut)
  const maxUsers = Math.max(1, Number(env.MAX_USERS) || 1000);
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first();
  if ((countRow?.total || 0) >= maxUsers) {
    return jsonResponse(
      {
        code: 'MAX_USERS_REACHED',
        error: 'Le nombre maximal de comptes gratuits (1 000) est actuellement atteint. L’application reste entièrement utilisable hors connexion en mode local.'
      },
      403,
      origin
    );
  }

  // Anti-énumération douce : message neutre si le compte existe déjà
  const existing = await env.DB
    .prepare('SELECT id FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();
  if (existing) {
    await dummyPasswordWork();
    return jsonResponse(
      {
        code: 'REGISTRATION_UNAVAILABLE',
        error: 'Impossible de créer ce compte avec ces informations. Si vous possédez déjà un compte, connectez-vous.'
      },
      409,
      origin
    );
  }

  const { salt, hash } = await hashPassword(password);
  const recoveryKey = generateRecoveryKey();
  const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
  const userId = makeId('usr');
  const now = Date.now();
  const verifyCode = generateSixDigitCode();
  const verifyHash = await sha256Hex(`verify:${userId}:${verifyCode}`);
  const verifyExpires = now + 24 * 60 * 60 * 1000;
  const unsubToken = randomToken(24);
  // Sécurité stricte : jamais d'élévation automatique sur ADMIN_EMAIL sans preuve e-mail !
  // OWNER_MIGRATION_CODE n'est accepté que s'il n'existe encore aucun compte owner en base.
  let isOwner = false;
  if (env.OWNER_MIGRATION_CODE && body.ownerCode && timingSafeEqual(String(body.ownerCode), String(env.OWNER_MIGRATION_CODE))) {
    const ownerCountRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'").first();
    isOwner = Number(ownerCountRow?.cnt || 0) === 0;
  }

  try {
    await env.DB
      .prepare(
        'INSERT INTO users (id, email_normalized, password_hash, password_salt, recovery_key_hash, role, email_verified, email_verify_code_hash, email_verify_expires_at, marketing_opt_out, unsubscribe_token, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)'
      )
      .bind(
        userId, email, hash, salt, recoveryHash,
        isOwner ? 'owner' : 'user',
        isOwner ? 1 : 0,
        verifyHash, verifyExpires, unsubToken, now, now
      )
      .run();
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('unique')) {
      return jsonResponse(
        {
          code: 'REGISTRATION_UNAVAILABLE',
          error: 'Impossible de créer ce compte avec ces informations. Si vous possédez déjà un compte, connectez-vous.'
        },
        409,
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
        'Voici votre code de confirmation à 6 chiffres pour sécuriser votre compte :',
        '',
        `    ${verifyCode}`,
        '',
        'Ce code est valable 24 heures.',
        'Si vous n’êtes pas à l’origine de cette inscription, vous pouvez ignorer cet e-mail.'
      ].join('\n')
    }).catch(() => false);
  }

  const tokens = await createSessionPair(env.DB, env, userId, deviceLabel);

  return jsonResponse(
    {
      ok: true,
      user: { id: userId, email, role: isOwner ? 'owner' : 'user', emailVerified: isOwner },
      recoveryKey,
      verificationSent,
      ...(env.ENVIRONMENT === 'development' && !isOwner ? { devVerifyCode: verifyCode } : {}),
      ...tokens
    },
    201,
    origin
  );
}

export async function handleLogin(request, env, origin) {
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
      'SELECT id, email_normalized, password_hash, password_salt, role, email_verified, failed_login_count, locked_until, updated_at ' +
      'FROM users WHERE email_normalized = ?'
    )
    .bind(email)
    .first();

  const now = Date.now();

  // Anti-énumération : exige Turnstile sur un compteur d'échecs lié à l'IP (et non à l'existence du compte)
  const ipFailKey = `lfail:${ipHash}`;
  if (env.TURNSTILE_SECRET_KEY) {
    const ipFailsRow = await env.DB.prepare('SELECT count, expires_at FROM rate_limits WHERE bucket_key = ?').bind(ipFailKey).first();
    const ipFailCount = (ipFailsRow && ipFailsRow.expires_at > Math.floor(now / 1000)) ? ipFailsRow.count : 0;
    if (ipFailCount >= 3) {
      const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request), env);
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
    // Coût cryptographique homogénéisé anti-énumération
    await dummyPasswordWork();
    await checkRateLimit(env.DB, ipFailKey, 100, 900);
    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  if (user.locked_until && user.locked_until > now) {
    // Anti-énumération : délai homogénéisé + même réponse 401 que mauvais mot de passe
    await dummyPasswordWork();
    await checkRateLimit(env.DB, ipFailKey, 100, 900);
    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  // Conserver l'escalade progressive 5 → 7 → 10 échecs sur 24 h (réinitialisé uniquement après 24 h sans échec ou connexion réussie)
  const staleWindowMs = 24 * 60 * 60 * 1000;
  const baseFails = (user.updated_at && now - user.updated_at > staleWindowMs) ? 0 : (user.failed_login_count || 0);

  const valid = await verifyPassword(password, user.password_salt, user.password_hash);
  if (!valid) {
    const nextFails = baseFails + 1;
    let lockDurationMs = 0;
    if (nextFails >= 10) lockDurationMs = 60 * 60 * 1000;
    else if (nextFails >= 7) lockDurationMs = 15 * 60 * 1000;
    else if (nextFails >= 5) lockDurationMs = 2 * 60 * 1000;

    await Promise.all([
      env.DB
        .prepare('UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?')
        .bind(nextFails, lockDurationMs > 0 ? now + lockDurationMs : 0, now, user.id)
        .run(),
      checkRateLimit(env.DB, ipFailKey, 100, 900)
    ]);

    return jsonResponse({ error: 'Identifiants invalides.' }, 401, origin);
  }

  if (user.failed_login_count > 0 || user.locked_until > 0) {
    await env.DB
      .prepare('UPDATE users SET failed_login_count = 0, locked_until = 0, updated_at = ? WHERE id = ?')
      .bind(now, user.id)
      .run();
  }

  const effectiveRole = resolveEffectiveRole(user, env);
  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  return jsonResponse(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email_normalized,
        role: effectiveRole,
        emailVerified: user.email_verified !== 0
      },
      ...tokens
    },
    200,
    origin
  );
}

export async function handleRefresh(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `refresh:${ipHash}`, 60, 900);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de requêtes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 4096);
  const refreshToken = String(body.refreshToken || '').trim();
  const deviceLabel = sanitizeString(body.deviceLabel || '', 80);

  if (!refreshToken || refreshToken.length < 20) {
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Jeton de session invalide.' }, 401, origin);
  }

  const tokenHash = await sha256Hex(refreshToken);
  const session = await env.DB
    .prepare(
      'SELECT id, user_id, family_id, device_label, expires_at, rotated_at, revoked_at ' +
      'FROM sessions WHERE refresh_token_hash = ?'
    )
    .bind(tokenHash)
    .first();

  if (!session) {
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Session expirée ou invalide.' }, 401, origin);
  }

  const now = Date.now();

  // DÉTECTION DE REJEU / VOL DE REFRESH TOKEN (avec fenêtre de grâce réseau/multi-onglets de 15 s) :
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
      origin
    );
  }

  if (session.expires_at <= now) {
    await env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .bind(now, session.id)
      .run();
    return jsonResponse({ code: 'TOKEN_REVOKED', error: 'Session expirée.' }, 401, origin);
  }

  // Rotation strictement atomique (CAS) : garantit qu'un jeton ne peut jamais être tourné deux fois en parallèle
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
      origin
    );
  }

  const tokens = await createSessionPair(
    env.DB,
    env,
    session.user_id,
    deviceLabel || session.device_label,
    session.family_id
  );

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE id = ?')
    .bind(session.user_id)
    .first();

  return jsonResponse(
    {
      ok: true,
      user: user
        ? { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: user.email_verified !== 0 }
        : null,
      ...tokens
    },
    200,
    origin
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

  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request), env);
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

  const { salt, hash } = await hashPassword(newPassword);
  const nextRecoveryKey = generateRecoveryKey();
  const nextRecoveryHash = await sha256Hex(normalizeRecoveryKey(nextRecoveryKey));
  const now = Date.now();

  // Changement de mot de passe + révocation immédiate de TOUTES les sessions et codes de reset existants
  await env.DB.batch([
    env.DB
      .prepare(
        'UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, ' +
        'failed_login_count = 0, locked_until = 0, updated_at = ? WHERE id = ?'
      )
      .bind(hash, salt, nextRecoveryHash, now, user.id),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, user.id),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(user.id)
  ]);

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  return jsonResponse(
    {
      ok: true,
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: user.email_verified !== 0 },
      recoveryKey: nextRecoveryKey,
      ...tokens
    },
    200,
    origin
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

  const ok = await verifyPassword(currentPassword, user.password_salt, user.password_hash);
  if (!ok) {
    return jsonResponse({ error: 'Mot de passe actuel incorrect.' }, 401, origin);
  }

  const pwErr = validatePasswordStrength(newPassword, user.email_normalized);
  if (pwErr) {
    return jsonResponse({ error: pwErr }, 400, origin);
  }

  const { salt, hash } = await hashPassword(newPassword);
  const now = Date.now();
  await env.DB.batch([
    env.DB
      .prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?')
      .bind(hash, salt, now, auth.userId),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, auth.userId),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(auth.userId)
  ]);

  const tokens = await createSessionPair(env.DB, env, auth.userId, body.deviceLabel || 'Cet appareil');
  return jsonResponse({ ok: true, ...tokens }, 200, origin);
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
  // Isolation stricte : WHERE id = ? AND user_id = ? (anti-IDOR)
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

  return jsonResponse({ ok: true }, 200, origin);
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
    return jsonResponse({ ok: true }, 200, origin);
  }

  try {
    if (body.refreshToken) {
      const h = await sha256Hex(String(body.refreshToken));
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
  return jsonResponse({ ok: true }, 200, origin);
}

/**
 * Droit à l'effacement (RGPD) : suppression définitive du compte et de toutes les données associées.
 * Exige authentification + vérification du mot de passe actuel.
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
    .prepare('SELECT id, password_hash, password_salt, recovery_key_hash FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) {
    return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  }

  let ok = false;
  if (password) {
    ok = await verifyPassword(password, user.password_salt, user.password_hash);
  }
  if (!ok && recoveryKeyRaw && user.recovery_key_hash) {
    const providedHash = await sha256Hex(recoveryKeyRaw);
    ok = timingSafeEqual(providedHash, user.recovery_key_hash);
  }
  if (!ok) {
    return jsonResponse({ error: 'Mot de passe ou clé de secours incorrect.' }, 401, origin);
  }

  // Nettoyage explicite de toutes les tables liées (en plus des FK ON DELETE CASCADE)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM prayers WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM novenas WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM intentions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM rosary_state WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM settings WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(auth.userId),
    env.DB.prepare("UPDATE feedback_messages SET user_id = NULL, reply_contact = '' WHERE user_id = ?").bind(auth.userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(auth.userId)
  ]);

  return jsonResponse({ ok: true }, 200, origin);
}

function generateSixDigitCode() {
  const arr = new Uint32Array(1);
  // Échantillonnage par rejet sans biais modulo (4 294 000 000 est un multiple exact de 1 000 000)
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
  const tsOk = await verifyTurnstile(body.turnstileToken, getClientIp(request), env, fetchImpl);
  if (!tsOk) {
    return jsonResponse({ error: 'Vérification anti-robot échouée.' }, 403, origin);
  }

  const email = normalizeEmail(body.email);
  const genericOk = {
    ok: true,
    message: 'Si un compte correspond à cette adresse, un code à 6 chiffres vient d’être envoyé (valable 15 minutes).'
  };
  if (!email) {
    return jsonResponse(genericOk, 200, origin);
  }

  const user = await env.DB
    .prepare('SELECT id, email_normalized FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();

  if (!user) {
    await dummyPasswordWork();
    return jsonResponse(genericOk, 200, origin);
  }

  // Rate-limit par compte cible (anti-flood d'e-mails via plusieurs IP)
  const emailRl = await checkRateLimit(env.DB, `fgeu:${user.id}`, 3, 3600);
  if (!emailRl.allowed) {
    await dummyPasswordWork();
    return jsonResponse(genericOk, 200, origin);
  }

  const code = generateSixDigitCode();
  const codeHash = await sha256Hex(`${user.id}:${code}`);
  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000;

  await env.DB.batch([
    env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(user.id),
    env.DB
      .prepare('INSERT INTO password_reset_codes (id, user_id, code_hash, attempts, expires_at, created_at) VALUES (?, ?, ?, 0, ?, ?)')
      .bind(makeId('rst'), user.id, codeHash, expiresAt, now)
  ]);

  const sent = await sendResetEmailViaRelay(env, user.email_normalized, code, fetchImpl).catch(() => false);
  if (!sent) {
    console.error('Password reset email relay failed (check quota or provider key)');
  }
  return jsonResponse(genericOk, 200, origin);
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
    .prepare('SELECT id, email_normalized, role FROM users WHERE email_normalized = ?')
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

  // Incrément atomique anti-TOCTOU (garantit strictement <= 5 tentatives même en requêtes concurrentes)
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

  const expectedHash = await sha256Hex(`${user.id}:${code}`);
  if (!timingSafeEqual(expectedHash, row.code_hash)) {
    // Délai et message unifiés anti-énumération (empêche de distinguer compte existant avec code actif)
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  // Consommation atomique unique du code avant modification du mot de passe
  const useRes = await env.DB
    .prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(now, row.id)
    .run();
  if (!useRes?.meta?.changes) {
    await dummyPasswordWork();
    return jsonResponse({ error: genericInvalidMsg }, 400, origin);
  }

  const { salt, hash } = await hashPassword(newPassword);
  const nextRecoveryKey = generateRecoveryKey();
  const nextRecoveryHash = await sha256Hex(normalizeRecoveryKey(nextRecoveryKey));

  await env.DB.batch([
    env.DB
      .prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, failed_login_count = 0, locked_until = 0, updated_at = ? WHERE id = ?"
      )
      .bind(hash, salt, nextRecoveryHash, now, user.id),
    env.DB
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, user.id),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id)
  ]);

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  const verifiedUser = { ...user, email_verified: 1 };
  return jsonResponse(
    {
      ok: true,
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(verifiedUser, env), emailVerified: true },
      recoveryKey: nextRecoveryKey,
      ...tokens
    },
    200,
    origin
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
    .prepare('SELECT id, email_normalized, role, email_verified, email_verify_code_hash, email_verify_expires_at FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user) return jsonResponse({ error: 'Compte introuvable.' }, 404, origin);
  if (user.email_verified === 1) {
    return jsonResponse({ ok: true, alreadyVerified: true, role: resolveEffectiveRole(user, env) }, 200, origin);
  }

  const now = Date.now();
  const expected = await sha256Hex(`verify:${user.id}:${code}`);
  if (!user.email_verify_code_hash || user.email_verify_expires_at < now || !timingSafeEqual(expected, user.email_verify_code_hash)) {
    return jsonResponse({ error: 'Code de confirmation invalide ou expiré.' }, 400, origin);
  }

  await env.DB
    .prepare("UPDATE users SET email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, updated_at = ? WHERE id = ?")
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
  const hash = await sha256Hex(`verify:${user.id}:${code}`);
  await env.DB
    .prepare('UPDATE users SET email_verify_code_hash = ?, email_verify_expires_at = ?, updated_at = ? WHERE id = ?')
    .bind(hash, now + 24 * 60 * 60 * 1000, now, user.id)
    .run();

  const sent = await sendTransactionalEmail(env, {
    toEmail: user.email_normalized,
    subject: 'Votre code de confirmation — Ma prière quotidienne',
    textBody: `Bonjour,\n\nVoici votre nouveau code de confirmation à 6 chiffres :\n\n    ${code}\n\nCe code est valable 24 heures.`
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

const DEFAULT_GOOGLE_AUD = '1074191293598-vmenhjkdjmnpjb57nad3gdfpkh22ere9.apps.googleusercontent.com';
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

/**
 * Vérification cryptographique locale RS256 d'un Google ID Token via les clés JWKS officielles.
 * Ne transmet jamais le jeton porteur dans une URL de requête HTTP.
 */
async function verifyGoogleIdTokenLocal(idToken, expectedAud, fetchImpl) {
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
  if (!validIss || !validAud || !validExp || !validNbf || !validEmail || !payload.email) {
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
  const deviceLabel = sanitizeString(body.deviceLabel || 'Appareil', 80);
  if (!idToken || idToken.length < 40) {
    return jsonResponse({ error: 'Jeton Google invalide.' }, 400, origin);
  }

  const expectedAud = String(env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_AUD).trim();
  const info = await verifyGoogleIdTokenLocal(idToken, expectedAud, fetchImpl);
  if (!info) {
    return jsonResponse({ error: 'Jeton Google non autorisé, expiré ou e-mail non vérifié.' }, 401, origin);
  }

  const email = normalizeEmail(info.email);
  if (!email) return jsonResponse({ error: 'Adresse e-mail Google invalide.' }, 400, origin);

  let user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE email_normalized = ?')
    .bind(email)
    .first();

  let isNew = false;
  let recoveryKey = '';
  const now = Date.now();

  if (!user) {
    const maxUsers = Math.max(1, Number(env.MAX_USERS) || 1000);
    const countRow = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first();
    if ((countRow?.total || 0) >= maxUsers) {
      return jsonResponse({ code: 'MAX_USERS_REACHED', error: 'Le nombre maximal de comptes gratuits est atteint.' }, 403, origin);
    }
    const { salt, hash } = await hashPassword(randomToken(32));
    recoveryKey = generateRecoveryKey();
    const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
    const userId = makeId('usr');
    const unsubToken = randomToken(24);
    const role = env.ADMIN_EMAIL && email === normalizeEmail(env.ADMIN_EMAIL) ? 'owner' : 'user';
    await env.DB
      .prepare(
        'INSERT INTO users (id, email_normalized, password_hash, password_salt, recovery_key_hash, role, email_verified, marketing_opt_out, unsubscribe_token, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)'
      )
      .bind(userId, email, hash, salt, recoveryHash, role, unsubToken, now, now)
      .run();
    user = { id: userId, email_normalized: email, role, email_verified: 1 };
    isNew = true;
  } else if (user.email_verified === 0) {
    // Protection anti Pre-ATO : si un tiers avait pré-créé ce compte sans vérifier l'e-mail,
    // on invalide son mot de passe, sa clé de secours, ses codes et TOUTES ses sessions actives.
    const { salt, hash } = await hashPassword(randomToken(32));
    recoveryKey = generateRecoveryKey();
    const recoveryHash = await sha256Hex(normalizeRecoveryKey(recoveryKey));
    await env.DB.batch([
      env.DB
        .prepare(
          "UPDATE users SET password_hash = ?, password_salt = ?, recovery_key_hash = ?, email_verified = 1, email_verify_code_hash = '', email_verify_expires_at = 0, failed_login_count = 0, locked_until = 0, updated_at = ? WHERE id = ?"
        )
        .bind(hash, salt, recoveryHash, now, user.id),
      env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, user.id),
      env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').bind(user.id)
    ]);
    user = { ...user, email_verified: 1 };
  }

  const tokens = await createSessionPair(env.DB, env, user.id, deviceLabel);
  return jsonResponse(
    {
      ok: true,
      isNew,
      ...(recoveryKey ? { recoveryKey } : {}),
      user: { id: user.id, email: user.email_normalized, role: resolveEffectiveRole(user, env), emailVerified: true },
      ...tokens
    },
    isNew ? 201 : 200,
    origin
  );
}
