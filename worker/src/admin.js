/* =========================================================
   ESPACE ADMINISTRATION SÉCURISÉ, NOUVEAUTÉS, BOÎTE DE RÉCEPTION,
   STATISTIQUES RGPD & ENVOI D'E-MAILS DE MASSE (V23)
   - Contrôle d'accès administrateur STRICT côté serveur (requireAdmin)
   - Réauthentification récente (< 10 min) pour broadcasts & suppressions (B05)
   - Journal d'audit admin (admin_audit_log — B05)
   - Opt-in marketing explicite (marketing_opt_in = 1 — B06)
   - Idempotence des campagnes (X-Idempotency-Key — B22) + zéro lien sans token Brevo
   - Jeton de désinscription signé HMAC + rotation après usage + GET neutre (B36)
   - 404 réel sur suppression ID absent + pagination limit/offset (B36)
   - Analytics non pseudonymes à sel journalier éphémère & plafond anti-abus (B17)
   ========================================================= */

import { randomToken, hmacSha256Hex, sha256Hex, verifyPassword } from './crypto.js';
import {
  normalizeEmail,
  readJsonBounded,
  jsonResponse,
  hashClientIp,
  checkRateLimit,
  sanitizeString
} from './security.js';
import {
  requireAuth,
  sendTransactionalEmail,
  getJwtSecret,
  makeSignedUnsubToken,
  verifySignedUnsubToken
} from './auth.js';

const REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes (B05)
const MAX_DAILY_ANALYTICS_ROWS = 50000; // Plafond anti-gonflement D1 (B17)

function makeId(prefix) {
  return `${prefix}_${randomToken(10)}`;
}

function utcDayIso(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBroadcastHtml(subject, bodyText, unsubscribeUrl) {
  const safeSubj = escapeHtml(subject);
  const blocks = String(bodyText || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const renderedBlocks = blocks.map((blk) => {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const isList = lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));
    if (isList) {
      const items = lines
        .map((l) => `<li style="margin:6px 0;color:#23201c;">${escapeHtml(l.replace(/^[-•*]\s+/, ''))}</li>`)
        .join('');
      return `<ul style="padding-left:20px;margin:12px 0;">${items}</ul>`;
    }
    const htmlLines = lines.map((l) => escapeHtml(l)).join('<br>');
    return `<p style="margin:0 0 14px;line-height:1.6;color:#23201c;">${htmlLines}</p>`;
  }).join('\n');

  const safeUnsub = escapeHtml(unsubscribeUrl);
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>${safeSubj}</title></head>
<body style="margin:0;padding:24px;background:#F3EDE1;font-family:Georgia,'Times New Roman',serif;color:#18161A;">
  <div style="max-width:580px;margin:0 auto;background:#FCF9F2;border:1px solid #E2D9C8;border-radius:18px;overflow:hidden;">
    <div style="background:#0C122A;padding:24px 28px;text-align:center;">
      <div style="font-size:24px;color:#F6F0E4;font-style:italic;letter-spacing:0.02em;">Ma prière quotidienne</div>
      <div style="width:56px;height:2px;background:#C86C54;margin:8px auto 0;border-radius:2px;"></div>
    </div>
    <div style="padding:26px 28px;font-size:15.5px;">
      <h1 style="margin:0 0 16px;font-size:21px;color:#2E3E82;font-weight:600;">${safeSubj}</h1>
      ${renderedBlocks}
    </div>
    <div style="padding:16px 28px;background:#F3EDE1;border-top:1px solid #E5DCCB;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:12px;color:#6E655B;text-align:center;">
      <p style="margin:0 0 6px;">Vous recevez cet e-mail car vous avez consenti aux actualités de Ma prière quotidienne.</p>
      <p style="margin:0;"><a href="${safeUnsub}" style="color:#2E3E82;text-decoration:underline;">Se désinscrire des e-mails d’actualités</a></p>
    </div>
  </div>
</body>
</html>`;
}

async function logAdminAudit(db, admin, action, targetId = '', details = {}) {
  try {
    await db
      .prepare(
        'INSERT INTO admin_audit_log (id, admin_user_id, admin_email, action, target_id, details_json, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        makeId('aud'),
        admin.userId,
        admin.email,
        String(action || ''),
        String(targetId || '').slice(0, 120),
        JSON.stringify(details || {}).slice(0, 2000),
        Date.now()
      )
      .run();
  } catch {
    // Ne jamais bloquer une réponse sur le journal secondaire si table absente en test minimal
  }
}

function isReauthFresh(admin) {
  return Date.now() - (Number(admin?.lastReauthAt) || 0) <= REAUTH_WINDOW_MS;
}

export async function requireAdmin(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth) return null;

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified, last_reauth_at FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user || user.email_verified === 0) return null;

  const envAdmin = env.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : null;
  const isAllowed = user.role === 'owner' || user.role === 'admin' || (envAdmin && user.email_normalized === envAdmin);
  if (!isAllowed) return null;

  return {
    ...auth,
    email: user.email_normalized,
    role: user.role === 'owner' || (envAdmin && user.email_normalized === envAdmin) ? 'owner' : user.role,
    lastReauthAt: Number(user.last_reauth_at) || 0
  };
}

/**
 * Step-up réauthentification admin (B05) : valide le mot de passe avant broadcast/suppression sensible.
 */
export async function handleAdminReauth(request, env, origin, admin) {
  const rl = await checkRateLimit(env.DB, `areauth:${admin.userId}`, 10, 900);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de tentatives. Patientez quelques minutes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const body = await readJsonBounded(request, 2048);
  const password = String(body.password || '');
  if (!password) {
    return jsonResponse({ error: 'Mot de passe requis.' }, 400, origin);
  }
  const user = await env.DB
    .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
    .bind(admin.userId)
    .first();
  const pepper = String(env.PASSWORD_PEPPER || '').trim();
  const ok = user && (await verifyPassword(password, user.password_salt, user.password_hash, { pepper }));
  if (!ok) {
    return jsonResponse({ error: 'Mot de passe incorrect.' }, 401, origin);
  }
  const now = Date.now();
  await env.DB.prepare('UPDATE users SET last_reauth_at = ? WHERE id = ?').bind(now, admin.userId).run();
  await logAdminAudit(env.DB, admin, 'admin_reauth', admin.userId, {});
  return jsonResponse({ ok: true, reauthUntil: now + REAUTH_WINDOW_MS }, 200, origin);
}

/* =========================================================
   ROUTES PUBLIQUES : NOUVEAUTÉS, ANALYTICS RGPD & DÉSINSCRIPTION
   ========================================================= */
export async function handleGetLatestAnnouncements(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `annpub:${ipHash}`, 120, 600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Trop de requêtes.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }
  const rows = await env.DB
    .prepare(
      "SELECT id, title, version_label, body_md, published_at, updated_at FROM announcements " +
      "WHERE status = 'published' ORDER BY published_at DESC LIMIT 12"
    )
    .all();
  const items = (rows.results || []).map((r) => ({
    id: r.id,
    title: r.title,
    versionLabel: r.version_label || '',
    body: r.body_md,
    publishedAt: r.published_at || r.updated_at
  }));
  return jsonResponse(
    { ok: true, latest: items[0] || null, items },
    200,
    origin,
    { 'Cache-Control': 'public, max-age=120' }
  );
}

export async function handleTrackVisit(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `vis:${ipHash}`, 60, 3600);
  if (!rl.allowed) {
    return jsonResponse({ ok: true, throttled: true }, 200, origin);
  }

  try {
    await readJsonBounded(request, 1024);
  } catch {
    // Corps vide accepté
  }

  const now = Date.now();
  const dayIso = utcDayIso(now);
  const ua = sanitizeString(request.headers.get('User-Agent') || '', 120);
  // Empreinte journalière HMAC non corrélable d'un jour à l'autre, purgée dès minuit UTC (B17)
  const visitorHash = (await hmacSha256Hex(getJwtSecret(env), `visit-v2|${dayIso}|${ipHash}|${ua}`)).slice(0, 32);

  try {
    // Borne anti-gonflement D1 par jour (B17) : pas d'insertion au-delà de MAX_DAILY_ANALYTICS_ROWS
    const dayRow = await env.DB
      .prepare('SELECT unique_visitors FROM site_visits_daily WHERE day_iso = ?')
      .bind(dayIso)
      .first();
    const underCap = (Number(dayRow?.unique_visitors) || 0) < MAX_DAILY_ANALYTICS_ROWS;

    let isNewUnique = false;
    if (underCap) {
      // Aucun suivi de visits_count/first_seen_at/last_seen_at sur 7 jours (simple présence binaire du jour — B17)
      const insRes = await env.DB
        .prepare('INSERT OR IGNORE INTO site_visitors_daily (day_iso, visitor_hash, visits_count, first_seen_at, last_seen_at) VALUES (?, ?, 1, 0, 0)')
        .bind(dayIso, visitorHash)
        .run();
      isNewUnique = Boolean(insRes?.meta?.changes);
    }

    await env.DB
      .prepare(
        'INSERT INTO site_visits_daily (day_iso, page_views, unique_visitors, updated_at) VALUES (?, 1, ?, ?) ' +
        'ON CONFLICT(day_iso) DO UPDATE SET page_views = page_views + 1, unique_visitors = unique_visitors + excluded.unique_visitors, updated_at = excluded.updated_at'
      )
      .bind(dayIso, isNewUnique ? 1 : 0, now)
      .run();
  } catch {
    // Pas de double comptage silencieux sur retry partiel (B36)
    return jsonResponse({ ok: false, dayIso }, 503, origin);
  }

  return jsonResponse({ ok: true, dayIso }, 200, origin);
}

export async function handleUnsubscribe(request, env) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `unsub:${ipHash}`, 30, 3600);
  if (!rl.allowed) {
    return new Response('Trop de requêtes. Réessayez plus tard.', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': String(rl.retryAfterSec) }
    });
  }

  const url = new URL(request.url);
  const token = String(url.searchParams.get('token') || '').trim();
  const isValidFormat = token.length >= 16 && token.length <= 200;

  let title = 'Lien de désinscription invalide';
  let msg = 'Ce lien de désinscription est invalide ou a déjà expiré.';
  let showConfirmForm = false;
  let status = 400;

  if (isValidFormat) {
    if (request.method === 'POST') {
      const nextNonce = randomToken(12);
      const now = Date.now();
      let changed = 0;

      const parsedV2 = await verifySignedUnsubToken(token, env);
      if (parsedV2) {
        const res = await env.DB
          .prepare(
            "UPDATE users SET marketing_opt_in = 0, marketing_opt_out = 1, unsubscribe_token = '', unsubscribe_token_hash = ?, updated_at = ? " +
            'WHERE id = ? AND unsubscribe_token_hash = ?'
          )
          .bind(nextNonce, now, parsedV2.userId, parsedV2.nonce)
          .run();
        changed = Number(res?.meta?.changes) || 0;
      } else {
        // Rétro-compatibilité avec les anciens e-mails pré-V23 (rotation immédiate vers un nonce hashé — B36)
        const res = await env.DB
          .prepare(
            "UPDATE users SET marketing_opt_in = 0, marketing_opt_out = 1, unsubscribe_token = '', unsubscribe_token_hash = ?, updated_at = ? " +
            'WHERE unsubscribe_token = ?'
          )
          .bind(nextNonce, now, token)
          .run();
        changed = Number(res?.meta?.changes) || 0;
      }

      if (changed > 0) {
        status = 200;
        title = 'Désinscription confirmée';
        msg = 'Vous ne recevrez plus les e-mails d’actualités et de nouveautés de Ma prière quotidienne. Votre compte et vos prières restent intacts.';
      }
    } else {
      // GET strictement neutre : ne révèle JAMAIS l'état d'abonnement (B36) et ne modifie rien (anti-scanner)
      status = 200;
      title = 'Se désinscrire des actualités';
      msg = 'Cliquez sur le bouton ci-dessous pour confirmer en un clic que vous ne souhaitez plus recevoir les e-mails d’actualités. Votre compte et vos prières resteront intacts.';
      showConfirmForm = true;
    }
  }

  const formHtml = showConfirmForm
    ? `<form method="POST" action="${escapeHtml(url.pathname + '?token=' + encodeURIComponent(token))}" style="margin:0 0 18px;">
         <button type="submit" style="display:inline-block;padding:11px 22px;background:#A63A24;color:#fff;border:none;border-radius:999px;font-family:-apple-system,sans-serif;font-size:14px;font-weight:600;cursor:pointer;">Confirmer la désinscription</button>
       </form>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>${title} — Ma prière quotidienne</title>
</head>
<body style="margin:0;padding:32px 16px;background:#F3EDE1;font-family:Georgia,serif;color:#18161A;">
  <main style="max-width:480px;margin:40px auto;background:#FCF9F2;border:1px solid #DFD5C3;border-radius:20px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 12px;font-size:22px;color:#2E3E82;">${title}</h1>
    <p style="margin:0 0 20px;line-height:1.6;color:#4E473F;">${msg}</p>
    ${formHtml}
    <a href="${escapeHtml(env.APP_URL || '/')}" rel="noreferrer noopener" style="display:inline-block;padding:10px 20px;background:#2E3E82;color:#fff;text-decoration:none;border-radius:999px;font-family:-apple-system,sans-serif;font-size:14px;">Retourner sur Ma prière quotidienne</a>
  </main>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
      'Cache-Control': 'no-store'
    }
  });
}

/* =========================================================
   ROUTES ADMIN STRICTEMENT PROTÉGÉES (/api/admin/*)
   ========================================================= */
export async function handleAdminMe(env, origin, admin) {
  const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();
  const relayConfigured = Boolean(env.EMAIL_RELAY_KEY && (provider === 'brevo' || provider === 'resend'));
  return jsonResponse(
    {
      ok: true,
      admin: { id: admin.userId, email: admin.email, role: admin.role, reauthFresh: isReauthFresh(admin) },
      emailRelay: {
        configured: relayConfigured,
        provider: relayConfigured ? provider : 'dev-preview'
      }
    },
    200,
    origin
  );
}

export async function handleAdminStats(env, origin) {
  const now = Date.now();
  const todayIso = utcDayIso(now);
  const startOfTodayUtc = Date.parse(`${todayIso}T00:00:00.000Z`);
  const sevenDaysAgo = now - 7 * 86400000;
  const thirtyDaysAgo = now - 30 * 86400000;

  const [
    userTotals,
    recentUsersRes,
    dailyVisitsRes,
    feedbackTotals,
    annCount
  ] = await Promise.all([
    env.DB.prepare(
      'SELECT COUNT(*) AS total, ' +
      'SUM(CASE WHEN email_verified = 1 THEN 1 ELSE 0 END) AS verified, ' +
      'SUM(CASE WHEN marketing_opt_in = 1 AND marketing_opt_out = 0 AND email_verified = 1 THEN 1 ELSE 0 END) AS subscribed, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today_new, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last7_new, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last30_new ' +
      'FROM users'
    ).bind(startOfTodayUtc, sevenDaysAgo, thirtyDaysAgo).first(),
    env.DB.prepare(
      'SELECT id, email_normalized, role, email_verified, marketing_opt_in, marketing_opt_out, created_at ' +
      'FROM users ORDER BY created_at DESC LIMIT 20'
    ).all(),
    env.DB.prepare(
      'SELECT day_iso, page_views, unique_visitors FROM site_visits_daily ORDER BY day_iso DESC LIMIT 14'
    ).all(),
    env.DB.prepare(
      "SELECT COUNT(*) AS total, " +
      "SUM(CASE WHEN admin_status = 'unread' THEN 1 ELSE 0 END) AS unread, " +
      "SUM(CASE WHEN admin_status = 'handled' THEN 1 ELSE 0 END) AS handled " +
      'FROM feedback_messages'
    ).first(),
    env.DB.prepare("SELECT COUNT(*) AS published FROM announcements WHERE status = 'published'").first()
  ]);

  const byDay = new Map();
  for (const r of dailyVisitsRes.results || []) {
    byDay.set(r.day_iso, {
      dayIso: r.day_iso,
      pageViews: Number(r.page_views) || 0,
      uniqueVisitors: Number(r.unique_visitors) || 0
    });
  }
  const dailySeries = [];
  for (let i = 13; i >= 0; i--) {
    const dIso = utcDayIso(now - i * 86400000);
    dailySeries.push(byDay.get(dIso) || { dayIso: dIso, pageViews: 0, uniqueVisitors: 0 });
  }
  const todayStats = byDay.get(todayIso) || { dayIso: todayIso, pageViews: 0, uniqueVisitors: 0 };

  return jsonResponse(
    {
      ok: true,
      generatedAt: now,
      accounts: {
        total: Number(userTotals?.total) || 0,
        verified: Number(userTotals?.verified) || 0,
        subscribed: Number(userTotals?.subscribed) || 0,
        newToday: Number(userTotals?.today_new) || 0,
        newLast7Days: Number(userTotals?.last7_new) || 0,
        newLast30Days: Number(userTotals?.last30_new) || 0
      },
      visitors: {
        todayIso,
        todayUnique: todayStats.uniqueVisitors,
        todayPageViews: todayStats.pageViews,
        dailySeries
      },
      inbox: {
        total: Number(feedbackTotals?.total) || 0,
        unread: Number(feedbackTotals?.unread) || 0,
        handled: Number(feedbackTotals?.handled) || 0
      },
      announcements: {
        published: Number(annCount?.published) || 0
      },
      recentUsers: (recentUsersRes.results || []).map((u) => ({
        id: u.id,
        email: u.email_normalized,
        role: u.role,
        emailVerified: u.email_verified !== 0,
        marketingOptIn: u.marketing_opt_in === 1 && u.marketing_opt_out === 0,
        marketingOptOut: u.marketing_opt_in !== 1 || u.marketing_opt_out === 1,
        createdAt: u.created_at
      }))
    },
    200,
    origin
  );
}

function readPagination(request, defaultLimit = 50, maxLimit = 200) {
  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(maxLimit, Math.floor(Number(url.searchParams.get('limit')) || defaultLimit)));
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0));
  return { limit, offset };
}

/* --- 1. GESTION DES NOUVEAUTÉS --- */
export async function handleAdminListAnnouncements(request, env, origin) {
  const { limit, offset } = readPagination(request, 100, 200);
  const [rows, totalRow] = await Promise.all([
    env.DB
      .prepare('SELECT id, title, version_label, body_md, status, published_at, created_at, updated_at, created_by FROM announcements ORDER BY updated_at DESC LIMIT ? OFFSET ?')
      .bind(limit, offset)
      .all(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM announcements').first()
  ]);
  return jsonResponse(
    {
      ok: true,
      total: Number(totalRow?.cnt) || 0,
      limit,
      offset,
      items: (rows.results || []).map((r) => ({
        id: r.id,
        title: r.title,
        versionLabel: r.version_label || '',
        body: r.body_md,
        status: r.status,
        publishedAt: r.published_at || 0,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        createdBy: r.created_by
      }))
    },
    200,
    origin
  );
}

export async function handleAdminCreateAnnouncement(request, env, origin, admin) {
  const body = await readJsonBounded(request, 32768);
  const title = sanitizeString(body.title || '', 160).trim();
  const versionLabel = sanitizeString(body.versionLabel || '', 40).trim();
  const bodyMd = sanitizeString(body.body || '', 8000).trim();
  const status = ['draft', 'published', 'archived'].includes(body.status) ? body.status : 'draft';

  if (!title || !bodyMd) {
    return jsonResponse({ error: 'Le titre et le message de nouveauté sont obligatoires.' }, 400, origin);
  }
  const id = makeId('ann');
  const now = Date.now();
  const publishedAt = status === 'published' ? now : 0;

  await env.DB
    .prepare(
      'INSERT INTO announcements (id, title, version_label, body_md, status, published_at, created_at, updated_at, created_by) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, title, versionLabel, bodyMd, status, publishedAt, now, now, admin.email)
    .run();
  if (status === 'published') {
    await env.DB
      .prepare("DELETE FROM announcements WHERE status = 'published' AND id != ?")
      .bind(id)
      .run();
  }
  await logAdminAudit(env.DB, admin, 'announcement_create', id, { status, title });

  return jsonResponse(
    { ok: true, item: { id, title, versionLabel, body: bodyMd, status, publishedAt, createdAt: now, updatedAt: now } },
    201,
    origin
  );
}

export async function handleAdminUpdateAnnouncement(request, env, origin, annId, admin) {
  const existing = await env.DB
    .prepare('SELECT id, title, version_label, body_md, status, published_at FROM announcements WHERE id = ?')
    .bind(annId)
    .first();
  if (!existing) return jsonResponse({ error: 'Annonce introuvable.' }, 404, origin);

  const body = await readJsonBounded(request, 32768);
  const title = body.title !== undefined ? sanitizeString(body.title, 160).trim() : existing.title;
  const versionLabel = body.versionLabel !== undefined ? sanitizeString(body.versionLabel, 40).trim() : existing.version_label;
  const bodyMd = body.body !== undefined ? sanitizeString(body.body, 8000).trim() : existing.body_md;
  const status = ['draft', 'published', 'archived'].includes(body.status) ? body.status : existing.status;

  if (!title || !bodyMd) {
    return jsonResponse({ error: 'Le titre et le message sont obligatoires.' }, 400, origin);
  }
  const now = Date.now();
  const publishedAt = status === 'published' ? (existing.published_at || now) : existing.published_at;

  await env.DB
    .prepare('UPDATE announcements SET title = ?, version_label = ?, body_md = ?, status = ?, published_at = ?, updated_at = ? WHERE id = ?')
    .bind(title, versionLabel, bodyMd, status, publishedAt, now, annId)
    .run();
  if (status === 'published') {
    await env.DB
      .prepare("DELETE FROM announcements WHERE status = 'published' AND id != ?")
      .bind(annId)
      .run();
  }
  await logAdminAudit(env.DB, admin, 'announcement_update', annId, { status });

  return jsonResponse(
    { ok: true, item: { id: annId, title, versionLabel, body: bodyMd, status, publishedAt, updatedAt: now } },
    200,
    origin
  );
}

export async function handleAdminDeleteAnnouncement(env, origin, annId, admin) {
  if (!isReauthFresh(admin)) {
    return jsonResponse(
      { code: 'REAUTH_REQUIRED', error: 'Réauthentification récente (< 10 min) requise pour supprimer une annonce.' },
      428,
      origin
    );
  }
  const res = await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(annId).run();
  if (!res?.meta?.changes) {
    return jsonResponse({ error: 'Annonce introuvable.' }, 404, origin);
  }
  await logAdminAudit(env.DB, admin, 'announcement_delete', annId, {});
  return jsonResponse({ ok: true }, 200, origin);
}

/* --- 2. BOÎTE DE RÉCEPTION SUGGESTIONS & REPROCHES --- */
export async function handleAdminListFeedback(request, env, origin) {
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get('status') || 'all';
  const catFilter = url.searchParams.get('category') || 'all';
  const { limit, offset } = readPagination(request, 100, 200);

  const conds = [];
  const binds = [];
  if (['unread', 'read', 'handled', 'archived'].includes(statusFilter)) {
    conds.push('admin_status = ?');
    binds.push(statusFilter);
  }
  if (['bug', 'suggestion', 'other'].includes(catFilter)) {
    conds.push('category = ?');
    binds.push(catFilter);
  }
  const whereSql = conds.length ? ` WHERE ${conds.join(' AND ')}` : '';
  const listSql =
    'SELECT id, user_id, category, message, reply_contact, app_context, status, admin_status, admin_note, handled_at, created_at ' +
    `FROM feedback_messages${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  const countSql = `SELECT COUNT(*) AS cnt FROM feedback_messages${whereSql}`;

  const [rows, totalRow] = await Promise.all([
    env.DB.prepare(listSql).bind(...binds, limit, offset).all(),
    binds.length ? env.DB.prepare(countSql).bind(...binds).first() : env.DB.prepare(countSql).first()
  ]);

  return jsonResponse(
    {
      ok: true,
      total: Number(totalRow?.cnt) || 0,
      limit,
      offset,
      items: (rows.results || []).map((r) => ({
        id: r.id,
        userId: r.user_id || '',
        category: r.category,
        message: r.message,
        replyContact: r.reply_contact || '',
        appContext: r.app_context || '',
        relayStatus: r.status || 'received',
        adminStatus: r.admin_status || 'unread',
        adminNote: r.admin_note || '',
        handledAt: r.handled_at || 0,
        createdAt: r.created_at
      }))
    },
    200,
    origin
  );
}

export async function handleAdminUpdateFeedback(request, env, origin, fbId, admin) {
  const existing = await env.DB.prepare('SELECT id, admin_status, admin_note FROM feedback_messages WHERE id = ?').bind(fbId).first();
  if (!existing) return jsonResponse({ error: 'Message introuvable.' }, 404, origin);

  const body = await readJsonBounded(request, 8192);
  const nextStatus = ['unread', 'read', 'handled', 'archived'].includes(body.adminStatus)
    ? body.adminStatus
    : existing.admin_status;
  const nextNote = body.adminNote !== undefined ? sanitizeString(body.adminNote, 2000) : existing.admin_note;
  const handledAt = nextStatus === 'handled' ? Date.now() : 0;

  await env.DB
    .prepare('UPDATE feedback_messages SET admin_status = ?, admin_note = ?, handled_at = ? WHERE id = ?')
    .bind(nextStatus, nextNote, handledAt, fbId)
    .run();
  await logAdminAudit(env.DB, admin, 'feedback_update', fbId, { adminStatus: nextStatus });

  return jsonResponse({ ok: true, id: fbId, adminStatus: nextStatus, adminNote: nextNote, handledAt }, 200, origin);
}

export async function handleAdminDeleteFeedback(env, origin, fbId, admin) {
  if (!isReauthFresh(admin)) {
    return jsonResponse(
      { code: 'REAUTH_REQUIRED', error: 'Réauthentification récente (< 10 min) requise pour supprimer un message.' },
      428,
      origin
    );
  }
  const res = await env.DB.prepare('DELETE FROM feedback_messages WHERE id = ?').bind(fbId).run();
  if (!res?.meta?.changes) {
    return jsonResponse({ error: 'Message introuvable.' }, 404, origin);
  }
  await logAdminAudit(env.DB, admin, 'feedback_delete', fbId, {});
  return jsonResponse({ ok: true }, 200, origin);
}

/* --- 3. ENVOI D'E-MAILS DE MASSE & E-MAIL DE TEST --- */
export async function handleAdminListBroadcasts(request, env, origin) {
  const { limit, offset } = readPagination(request, 30, 100);
  const [rows, totalRow, subRow] = await Promise.all([
    env.DB
      .prepare('SELECT id, subject, body_text, recipient_count, sent_count, failed_count, is_test, provider, created_by, created_at FROM email_broadcasts ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .bind(limit, offset)
      .all(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM email_broadcasts').first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM users WHERE marketing_opt_in = 1 AND marketing_opt_out = 0 AND email_verified = 1').first()
  ]);
  return jsonResponse(
    {
      ok: true,
      total: Number(totalRow?.cnt) || 0,
      limit,
      offset,
      eligibleRecipients: Number(subRow?.cnt) || 0,
      items: (rows.results || []).map((r) => ({
        id: r.id,
        subject: r.subject,
        body: r.body_text,
        recipientCount: r.recipient_count,
        sentCount: r.sent_count,
        failedCount: r.failed_count,
        isTest: r.is_test === 1,
        provider: r.provider,
        createdBy: r.created_by,
        createdAt: r.created_at
      }))
    },
    200,
    origin
  );
}

export async function handleAdminSendBroadcast(request, env, origin, admin, { isTest = false } = {}) {
  // Réauthentification récente (< 10 min) exigée pour tout envoi de masse (B05)
  if (!isTest && !isReauthFresh(admin)) {
    return jsonResponse(
      { code: 'REAUTH_REQUIRED', error: 'Réauthentification récente (< 10 min) requise avant l’envoi d’une campagne.' },
      428,
      origin
    );
  }

  // Idempotence de campagne (B22) : empêche les doubles envois sur clic/retry réseau
  const idemRaw = String(request.headers.get('X-Idempotency-Key') || '').trim();
  const idemKey = /^[a-zA-Z0-9_-]{8,80}$/.test(idemRaw) ? idemRaw : '';
  if (idemKey) {
    const prevIdem = await env.DB
      .prepare('SELECT response_json FROM broadcast_idempotency WHERE idempotency_key = ?')
      .bind(idemKey)
      .first();
    if (prevIdem?.response_json) {
      try {
        const cached = JSON.parse(prevIdem.response_json);
        return jsonResponse({ ...cached, idempotentReplay: true }, 200, origin);
      } catch {
        // Poursuivre si JSON corrompu
      }
    }
  }

  // Plafond abaissé : 2 campagnes/heure max (B05)
  const rlKey = isTest ? `bcast-test:${admin.userId}` : `bcast-send:${admin.userId}`;
  const rl = await checkRateLimit(env.DB, rlKey, isTest ? 10 : 2, 3600);
  if (!rl.allowed) {
    return jsonResponse({ error: 'Limite d’envoi atteinte. Patientez avant le prochain envoi.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  const body = await readJsonBounded(request, 32768);
  const subject = sanitizeString(body.subject || '', 180).replace(/[\r\n]+/g, ' ').trim();
  const bodyText = sanitizeString(body.body || '', 12000).trim();
  if (!subject || !bodyText) {
    return jsonResponse({ error: 'L’objet et le contenu de l’e-mail sont obligatoires.' }, 400, origin);
  }

  const reqUrl = new URL(request.url);
  const apiPublicOrigin = env.ENVIRONMENT === 'development'
    ? (origin || reqUrl.origin)
    : reqUrl.origin;

  let recipients = [];
  if (isTest) {
    const me = await env.DB
      .prepare('SELECT id, email_normalized, unsubscribe_token_hash FROM users WHERE id = ?')
      .bind(admin.userId)
      .first();
    if (me) recipients = [me];
  } else {
    // Opt-in explicite requis (marketing_opt_in = 1 AND marketing_opt_out = 0 — B06)
    const res = await env.DB
      .prepare(
        'SELECT id, email_normalized, unsubscribe_token_hash FROM users ' +
        'WHERE marketing_opt_in = 1 AND marketing_opt_out = 0 AND email_verified = 1 ' +
        'ORDER BY created_at ASC LIMIT 2000'
      )
      .all();
    recipients = res.results || [];
  }

  const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();
  const relayActive = Boolean(env.EMAIL_RELAY_KEY && (provider === 'brevo' || provider === 'resend'));
  if (!relayActive && env.ENVIRONMENT !== 'development') {
    return jsonResponse(
      { error: 'Relais e-mail non configuré en production (EMAIL_RELAY_KEY manquante).' },
      503,
      origin
    );
  }

  const nonceUpdates = [];
  const preparedRecipients = [];
  for (const r of recipients) {
    let nonce = r.unsubscribe_token_hash;
    if (!nonce) {
      nonce = randomToken(12);
      nonceUpdates.push(env.DB.prepare('UPDATE users SET unsubscribe_token_hash = ? WHERE id = ?').bind(nonce, r.id));
    }
    const signedTok = await makeSignedUnsubToken(r.id, nonce, env);
    const unsubUrl = `${apiPublicOrigin}/api/unsubscribe?token=${encodeURIComponent(signedTok)}`;
    preparedRecipients.push({ ...r, unsubUrl });
  }
  if (nonceUpdates.length > 0) {
    for (let i = 0; i < nonceUpdates.length; i += 80) {
      await env.DB.batch(nonceUpdates.slice(i, i + 80));
    }
  }

  // Enregistrer la campagne AVANT l'envoi pour éviter toute campagne fantôme sur timeout (B22)
  const id = makeId('bcast');
  const now = Date.now();
  const usedProvider = relayActive ? provider : 'dev-preview';
  await env.DB
    .prepare(
      'INSERT INTO email_broadcasts (id, subject, body_text, recipient_count, sent_count, failed_count, is_test, provider, created_by, created_at) ' +
      'VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, ?)'
    )
    .bind(id, subject, bodyText, recipients.length, isTest ? 1 : 0, usedProvider, admin.email, now)
    .run();

  const finalSubject = isTest ? `[TEST] ${subject}` : subject;
  let sentCount = 0;
  let failedCount = 0;

  if (!relayActive) {
    sentCount = preparedRecipients.length;
  } else if (provider === 'brevo' && preparedRecipients.length > 1) {
    const fromRaw = String(env.EMAIL_FROM || '').trim();
    const m = fromRaw.match(/^(.*?)<([^>]+)>$/);
    const senderEmail = (m ? m[2] : fromRaw || env.CONTACT_TARGET_EMAIL || '').trim();
    const senderName = (m ? m[1] : 'Ma prière quotidienne').trim() || 'Ma prière quotidienne';
    if (!senderEmail) {
      return jsonResponse({ error: 'Adresse expéditrice EMAIL_FROM non configurée.' }, 503, origin);
    }
    const CHUNK = 50;
    for (let i = 0; i < preparedRecipients.length; i += CHUNK) {
      const slice = preparedRecipients.slice(i, i + CHUNK);
      const messageVersions = slice.map((r) => ({
        to: [{ email: r.email_normalized }],
        subject: finalSubject,
        textContent: `${bodyText}\n\n---\nSe désinscrire des actualités : ${r.unsubUrl}`,
        htmlContent: formatBroadcastHtml(finalSubject, bodyText, r.unsubUrl),
        headers: {
          'List-Unsubscribe': `<${r.unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      }));
      // Zéro lien /api/unsubscribe sans jeton dans le payload racine Brevo (B22)
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': String(env.EMAIL_RELAY_KEY).trim(),
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          subject: finalSubject,
          htmlContent: formatBroadcastHtml(finalSubject, bodyText, slice[0].unsubUrl),
          textContent: bodyText,
          messageVersions
        })
      }).catch(() => null);
      if (resp && resp.ok) {
        const resJson = await resp.json().catch(() => ({}));
        const accepted = Array.isArray(resJson?.messageIds) ? resJson.messageIds.length : slice.length;
        sentCount += Math.min(slice.length, accepted);
        failedCount += Math.max(0, slice.length - accepted);
      } else {
        failedCount += slice.length;
      }
    }
  } else if (provider === 'resend' && preparedRecipients.length > 1) {
    const fromAddr = env.EMAIL_FROM || 'Ma priere quotidienne <onboarding@resend.dev>';
    const CHUNK = 100;
    for (let i = 0; i < preparedRecipients.length; i += CHUNK) {
      const slice = preparedRecipients.slice(i, i + CHUNK);
      const batchPayload = slice.map((r) => ({
        from: fromAddr,
        to: [r.email_normalized],
        subject: finalSubject,
        text: `${bodyText}\n\n---\nSe désinscrire des actualités : ${r.unsubUrl}`,
        html: formatBroadcastHtml(finalSubject, bodyText, r.unsubUrl),
        headers: {
          'List-Unsubscribe': `<${r.unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      }));
      const resp = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${String(env.EMAIL_RELAY_KEY).trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(batchPayload)
      }).catch(() => null);
      if (resp && resp.ok) {
        const resJson = await resp.json().catch(() => ({}));
        const accepted = Array.isArray(resJson?.data) ? resJson.data.filter((x) => x && x.id).length : slice.length;
        sentCount += Math.min(slice.length, accepted);
        failedCount += Math.max(0, slice.length - accepted);
      } else {
        failedCount += slice.length;
      }
    }
  } else {
    const capped = preparedRecipients.slice(0, 40);
    for (const r of capped) {
      const fullText = `${bodyText}\n\n---\nSe désinscrire des actualités : ${r.unsubUrl}`;
      const fullHtml = formatBroadcastHtml(finalSubject, bodyText, r.unsubUrl);
      const ok = await sendTransactionalEmail(env, {
        toEmail: r.email_normalized,
        subject: finalSubject,
        textBody: fullText,
        htmlBody: fullHtml,
        headers: {
          'List-Unsubscribe': `<${r.unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      }).catch(() => false);
      if (ok) sentCount += 1;
      else failedCount += 1;
    }
    if (preparedRecipients.length > capped.length) {
      failedCount += preparedRecipients.length - capped.length;
    }
  }

  await env.DB
    .prepare('UPDATE email_broadcasts SET sent_count = ?, failed_count = ? WHERE id = ?')
    .bind(sentCount, failedCount, id)
    .run();
  await logAdminAudit(env.DB, admin, isTest ? 'broadcast_test' : 'broadcast_send', id, {
    subject,
    recipientCount: recipients.length,
    sentCount,
    failedCount
  });

  const relayFailedCompletely = relayActive && recipients.length > 0 && sentCount === 0;
  const responsePayload = {
    ok: !relayFailedCompletely,
    id,
    isTest,
    provider: usedProvider,
    relayActive,
    recipientCount: recipients.length,
    sentCount,
    failedCount,
    ...(relayFailedCompletely ? { error: 'Le relais e-mail a refusé la totalité des envois. Vérifiez EMAIL_RELAY_KEY et EMAIL_FROM.' } : {}),
    message: relayFailedCompletely
      ? 'Échec total de l’envoi via le relais e-mail.'
      : (relayActive
          ? (isTest ? `E-mail de test envoyé à ${admin.email} ✓` : `Campagne envoyée : ${sentCount}/${recipients.length} destinataires ✓`)
          : (isTest
              ? `Simulation locale réussie pour ${admin.email} (ajoutez EMAIL_RELAY_KEY dans worker/.dev.vars pour un envoi réel via Brevo/Resend).`
              : `Simulation locale réussie (${sentCount} destinataires éligibles). En production, Brevo/Resend enverra les e-mails réels.`))
  };

  if (idemKey && !relayFailedCompletely) {
    await env.DB
      .prepare('INSERT OR IGNORE INTO broadcast_idempotency (idempotency_key, broadcast_id, response_json, created_at) VALUES (?, ?, ?, ?)')
      .bind(idemKey, id, JSON.stringify(responsePayload), now)
      .run();
  }

  return jsonResponse(responsePayload, relayFailedCompletely ? 502 : 200, origin);
}

/* =========================================================
   4. ALERTES TECHNIQUES ANONYMES CÔTÉ CLIENT (ZÉRO PII)
   - Aucune prière, aucun e-mail, aucune IP brute, aucun User-Agent brut
   - Regroupement par empreinte SHA-256 + plafond 200 entrées / 30 jours
   ========================================================= */
const CLIENT_ERROR_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CLIENT_ERROR_MAX_ROWS = 200;

function scrubTelemetryText(raw, maxLen = 200) {
  let s = String(raw || '');
  // Supprime caractères de contrôle
  s = s.replace(/[\u0000-\u001F\u007F]+/g, ' ');
  // Masque adresses e-mail
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g, '[email]');
  // Masque fragments #share=...
  s = s.replace(/#share=[^\s"'<>)]+/gi, '#share=[redacted]');
  // Masque paramètres URL (?token=..., etc.)
  s = s.replace(/\?[^\s"'<>)]+/g, '?[redacted]');
  // Masque JWT / jetons longs >= 36 caractères
  s = s.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[redacted]');
  s = s.replace(/\b[A-Za-z0-9_-]{36,}\b/g, '[redacted]');
  return s.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function classifyUaFamily(uaRaw) {
  const ua = String(uaRaw || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari';
  if (/Android/i.test(ua)) return /Firefox/i.test(ua) ? 'Android Firefox' : 'Android Chrome';
  if (/Edg\//i.test(ua)) return 'Desktop Edge';
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Desktop Chrome';
  if (/Safari\//i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'Desktop Safari';
  if (/Firefox\//i.test(ua)) return 'Desktop Firefox';
  return 'Other';
}

export async function handleReportClientError(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `cerr:${ipHash}`, 15, 60);
  if (!rl.allowed) {
    return jsonResponse({ ok: false, error: 'Trop de signalements.' }, 429, origin, { 'Retry-After': rl.retryAfterSec });
  }

  let body;
  try {
    body = await readJsonBounded(request, 2048);
  } catch (err) {
    return jsonResponse({ error: err?.message === 'PAYLOAD_TOO_LARGE' ? 'Charge trop volumineuse.' : 'Format invalide.' }, err?.status || 400, origin);
  }

  const scope = scrubTelemetryText(body?.scope || '', 64);
  const message = scrubTelemetryText(body?.message || '', 220);
  if (!scope || !message) {
    return jsonResponse({ error: 'Champs requis manquants.' }, 400, origin);
  }

  const appVersion = scrubTelemetryText(body?.version || '', 24);
  const viewName = scrubTelemetryText(body?.view || '', 48);
  const uaFamily = classifyUaFamily(request.headers.get('User-Agent') || '');
  const fingerprint = (await sha256Hex(`${appVersion}|${scope}|${message.slice(0, 120)}|${viewName}`)).slice(0, 32);
  const now = Date.now();

  await env.DB
    .prepare(
      'INSERT INTO client_errors (fingerprint, app_version, scope, message, view_name, ua_family, occurrences, first_seen_at, last_seen_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?) ' +
      'ON CONFLICT(fingerprint) DO UPDATE SET ' +
      'occurrences = occurrences + 1, ' +
      'last_seen_at = excluded.last_seen_at, ' +
      'ua_family = excluded.ua_family, ' +
      'app_version = excluded.app_version'
    )
    .bind(fingerprint, appVersion, scope, message, viewName, uaFamily, now, now)
    .run();

  // Purge glissante 30 jours + plafond 200 empreintes (anti-gonflement D1)
  try {
    await env.DB.prepare('DELETE FROM client_errors WHERE last_seen_at < ?').bind(now - CLIENT_ERROR_MAX_AGE_MS).run();
    await env.DB
      .prepare(
        'DELETE FROM client_errors WHERE fingerprint NOT IN (' +
        'SELECT fingerprint FROM client_errors ORDER BY last_seen_at DESC LIMIT ?' +
        ')'
      )
      .bind(CLIENT_ERROR_MAX_ROWS)
      .run();
  } catch {
    // Purge secondaire best-effort
  }

  return jsonResponse({ ok: true }, 200, origin);
}

export async function handleAdminListClientErrors(request, env, origin) {
  const { limit, offset } = readPagination(request, 50, 200);
  const now = Date.now();
  const cutoff24h = now - 24 * 60 * 60 * 1000;
  const cutoff7d = now - 7 * 24 * 60 * 60 * 1000;

  const [rows, totalsRow, r24Row, r7Row] = await Promise.all([
    env.DB
      .prepare(
        'SELECT fingerprint, app_version, scope, message, view_name, ua_family, occurrences, first_seen_at, last_seen_at ' +
        'FROM client_errors ORDER BY last_seen_at DESC LIMIT ? OFFSET ?'
      )
      .bind(limit, offset)
      .all(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM client_errors').first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM client_errors WHERE last_seen_at >= ?').bind(cutoff24h).first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(occurrences), 0) AS occ FROM client_errors WHERE last_seen_at >= ?').bind(cutoff7d).first()
  ]);

  return jsonResponse(
    {
      ok: true,
      total: Number(totalsRow?.cnt) || 0,
      recentCount24h: Number(r24Row?.cnt) || 0,
      recentCount7d: Number(r7Row?.cnt) || 0,
      totalOccurrences7d: Number(r7Row?.occ) || 0,
      limit,
      offset,
      items: (rows.results || []).map((r) => ({
        fingerprint: r.fingerprint,
        appVersion: r.app_version || '',
        scope: r.scope,
        message: r.message,
        viewName: r.view_name || '',
        uaFamily: r.ua_family || '',
        occurrences: Number(r.occurrences) || 1,
        firstSeenAt: r.first_seen_at,
        lastSeenAt: r.last_seen_at
      }))
    },
    200,
    origin
  );
}

export async function handleAdminDeleteClientError(env, origin, fingerprint, admin) {
  const res = await env.DB.prepare('DELETE FROM client_errors WHERE fingerprint = ?').bind(fingerprint).run();
  if (!res?.meta?.changes) {
    return jsonResponse({ error: 'Alerte introuvable.' }, 404, origin);
  }
  await logAdminAudit(env.DB, admin, 'client_error_delete', fingerprint, {});
  return jsonResponse({ ok: true }, 200, origin);
}

export async function handleAdminClearClientErrors(env, origin, admin) {
  const res = await env.DB.prepare('DELETE FROM client_errors').run();
  const deleted = Number(res?.meta?.changes) || 0;
  await logAdminAudit(env.DB, admin, 'client_errors_clear', '*', { deleted });
  return jsonResponse({ ok: true, deleted }, 200, origin);
}
