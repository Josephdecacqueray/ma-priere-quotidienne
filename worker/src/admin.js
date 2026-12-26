/* =========================================================
   ESPACE ADMINISTRATION SÉCURISÉ, NOUVEAUTÉS, BOÎTE DE RÉCEPTION,
   STATISTIQUES RGPD & ENVOI D'E-MAILS DE MASSE (v17)
   - Contrôle d'accès administrateur STRICT côté serveur (requireAdmin)
   - Aucune confiance dans le client : JWT + session D1 + rôle owner/admin
   - Statistiques anonymes sans cookie tiers (hachage journalier)
   - Diffusion e-mail avec test préalable et lien de désinscription 1-clic
   ========================================================= */

import { randomToken, sha256Hex } from './crypto.js';
import {
  normalizeEmail,
  readJsonBounded,
  jsonResponse,
  hashClientIp,
  checkRateLimit,
  sanitizeString
} from './security.js';
import { requireAuth, sendTransactionalEmail } from './auth.js';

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
      <p style="margin:0 0 6px;">Vous recevez cet e-mail car vous avez créé un compte sur Ma prière quotidienne.</p>
      <p style="margin:0;"><a href="${safeUnsub}" style="color:#2E3E82;text-decoration:underline;">Se désinscrire des e-mails d’actualités</a></p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Contrôle d'accès administrateur STRICT côté serveur :
 * Vérifie le JWT, la session active non révoquée et le rôle en base D1.
 */
export async function requireAdmin(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth) return null;

  const user = await env.DB
    .prepare('SELECT id, email_normalized, role, email_verified FROM users WHERE id = ?')
    .bind(auth.userId)
    .first();
  if (!user || user.email_verified === 0) return null;

  const envAdmin = env.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : null;
  const isAllowed = user.role === 'owner' || user.role === 'admin' || (envAdmin && user.email_normalized === envAdmin);
  if (!isAllowed) return null;

  return {
    ...auth,
    email: user.email_normalized,
    role: user.role === 'owner' || (envAdmin && user.email_normalized === envAdmin) ? 'owner' : user.role
  };
}

/* =========================================================
   ROUTES PUBLIQUES : NOUVEAUTÉS, ANALYTICS RGPD & DÉSINSCRIPTION
   ========================================================= */
export async function handleGetLatestAnnouncements(request, env, origin) {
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
  return jsonResponse({ ok: true, latest: items[0] || null, items }, 200, origin);
}

export async function handleTrackVisit(request, env, origin) {
  const ipHash = await hashClientIp(request, env);
  const rl = await checkRateLimit(env.DB, `vis:${ipHash}`, 120, 3600);
  if (!rl.allowed) {
    return jsonResponse({ ok: true, throttled: true }, 200, origin);
  }

  let body = {};
  try {
    body = await readJsonBounded(request, 2048);
  } catch {
    body = {};
  }

  const now = Date.now();
  const dayIso = utcDayIso(now);
  const ua = sanitizeString(request.headers.get('User-Agent') || '', 120);
  // Hachage anonyme 100 % côté serveur (sans cookie ni jeton client manipulable)
  const visitorHash = (await sha256Hex(`${dayIso}|${ipHash}|${ua}`)).slice(0, 32);

  const recordVisit = async () => {
    // Insertion atomique anti-race condition : unique_visitors n'est incrémenté que sur réelle création
    const insRes = await env.DB
      .prepare('INSERT OR IGNORE INTO site_visitors_daily (day_iso, visitor_hash, visits_count, first_seen_at, last_seen_at) VALUES (?, ?, 1, ?, ?)')
      .bind(dayIso, visitorHash, now, now)
      .run();
    const isNewUnique = Boolean(insRes?.meta?.changes);

    if (isNewUnique) {
      await env.DB
        .prepare(
          'INSERT INTO site_visits_daily (day_iso, page_views, unique_visitors, updated_at) VALUES (?, 1, 1, ?) ' +
          'ON CONFLICT(day_iso) DO UPDATE SET page_views = page_views + 1, unique_visitors = unique_visitors + 1, updated_at = excluded.updated_at'
        )
        .bind(dayIso, now)
        .run();
    } else {
      await env.DB.batch([
        env.DB
          .prepare('UPDATE site_visitors_daily SET visits_count = visits_count + 1, last_seen_at = ? WHERE day_iso = ? AND visitor_hash = ?')
          .bind(now, dayIso, visitorHash),
        env.DB
          .prepare(
            'INSERT INTO site_visits_daily (day_iso, page_views, unique_visitors, updated_at) VALUES (?, 1, 0, ?) ' +
            'ON CONFLICT(day_iso) DO UPDATE SET page_views = page_views + 1, updated_at = excluded.updated_at'
          )
          .bind(dayIso, now)
      ]);
    }
  };

  try {
    await recordVisit();
  } catch {
    // Résilience SQLite/D1 en cas de verrou transitoire concurrent : 1 nouvelle tentative courte sans jamais renvoyer de 5xx
    await new Promise((r) => setTimeout(r, 60));
    try {
      await recordVisit();
    } catch {
      return jsonResponse({ ok: true, dayIso, deferred: true }, 200, origin);
    }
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
  const isValidFormat = token.length >= 16 && token.length <= 120;

  let title = 'Lien de désinscription invalide';
  let msg = 'Ce lien de désinscription est invalide ou a déjà expiré.';
  let showConfirmForm = false;
  let status = 400;

  if (isValidFormat) {
    if (request.method === 'POST') {
      // RFC 8058 One-Click (Gmail / Apple Mail / Yahoo) ou validation explicite du bouton
      const res = await env.DB
        .prepare('UPDATE users SET marketing_opt_out = 1, updated_at = ? WHERE unsubscribe_token = ?')
        .bind(Date.now(), token)
        .run();
      if (res?.meta?.changes) {
        status = 200;
        title = 'Désinscription confirmée';
        msg = 'Vous ne recevrez plus les e-mails d’actualités et de nouveautés de Ma prière quotidienne. Votre compte et vos prières restent intacts.';
      }
    } else {
      // GET : vérifie sans modifier la base (protège contre le pré-chargement automatique des scanners antivirus)
      const user = await env.DB
        .prepare('SELECT id, marketing_opt_out FROM users WHERE unsubscribe_token = ?')
        .bind(token)
        .first();
      if (user) {
        status = 200;
        if (user.marketing_opt_out === 1) {
          title = 'Déjà désinscrit';
          msg = 'Votre adresse e-mail est déjà désinscrite des actualités de Ma prière quotidienne.';
        } else {
          title = 'Se désinscrire des actualités';
          msg = 'Cliquez sur le bouton ci-dessous pour confirmer en un clic que vous ne souhaitez plus recevoir les e-mails d’actualités. Votre compte et vos prières resteront intacts.';
          showConfirmForm = true;
        }
      }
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
      admin: { id: admin.userId, email: admin.email, role: admin.role },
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
      'SUM(CASE WHEN marketing_opt_out = 0 AND email_verified = 1 THEN 1 ELSE 0 END) AS subscribed, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today_new, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last7_new, ' +
      'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last30_new ' +
      'FROM users'
    ).bind(startOfTodayUtc, sevenDaysAgo, thirtyDaysAgo).first(),
    env.DB.prepare(
      'SELECT id, email_normalized, role, email_verified, marketing_opt_out, created_at ' +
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

  // Construire série continue des 14 derniers jours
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
        marketingOptOut: u.marketing_opt_out === 1,
        createdAt: u.created_at
      }))
    },
    200,
    origin
  );
}

/* --- 1. GESTION DES NOUVEAUTÉS --- */
export async function handleAdminListAnnouncements(env, origin) {
  const rows = await env.DB
    .prepare('SELECT id, title, version_label, body_md, status, published_at, created_at, updated_at, created_by FROM announcements ORDER BY updated_at DESC LIMIT 100')
    .all();
  return jsonResponse(
    {
      ok: true,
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

  return jsonResponse(
    { ok: true, item: { id, title, versionLabel, body: bodyMd, status, publishedAt, createdAt: now, updatedAt: now } },
    201,
    origin
  );
}

export async function handleAdminUpdateAnnouncement(request, env, origin, annId) {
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

  return jsonResponse(
    { ok: true, item: { id: annId, title, versionLabel, body: bodyMd, status, publishedAt, updatedAt: now } },
    200,
    origin
  );
}

export async function handleAdminDeleteAnnouncement(env, origin, annId) {
  await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(annId).run();
  return jsonResponse({ ok: true }, 200, origin);
}

/* --- 2. BOÎTE DE RÉCEPTION SUGGESTIONS & REPROCHES --- */
export async function handleAdminListFeedback(request, env, origin) {
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get('status') || 'all';
  const catFilter = url.searchParams.get('category') || 'all';

  let sql = 'SELECT id, user_id, category, message, reply_contact, app_context, status, admin_status, admin_note, handled_at, created_at FROM feedback_messages';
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
  if (conds.length) sql += ` WHERE ${conds.join(' AND ')}`;
  sql += ' ORDER BY created_at DESC LIMIT 200';

  const stmt = env.DB.prepare(sql);
  const rows = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

  return jsonResponse(
    {
      ok: true,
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

export async function handleAdminUpdateFeedback(request, env, origin, fbId) {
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

  return jsonResponse({ ok: true, id: fbId, adminStatus: nextStatus, adminNote: nextNote, handledAt }, 200, origin);
}

export async function handleAdminDeleteFeedback(env, origin, fbId) {
  await env.DB.prepare('DELETE FROM feedback_messages WHERE id = ?').bind(fbId).run();
  return jsonResponse({ ok: true }, 200, origin);
}

/* --- 3. ENVOI D'E-MAILS DE MASSE & E-MAIL DE TEST --- */
export async function handleAdminListBroadcasts(env, origin) {
  const [rows, subRow] = await Promise.all([
    env.DB.prepare('SELECT id, subject, body_text, recipient_count, sent_count, failed_count, is_test, provider, created_by, created_at FROM email_broadcasts ORDER BY created_at DESC LIMIT 30').all(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM users WHERE marketing_opt_out = 0 AND email_verified = 1').first()
  ]);
  return jsonResponse(
    {
      ok: true,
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
  const rlKey = isTest ? `bcast-test:${admin.userId}` : `bcast-send:${admin.userId}`;
  const rl = await checkRateLimit(env.DB, rlKey, isTest ? 20 : 5, 3600);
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
      .prepare('SELECT id, email_normalized, unsubscribe_token FROM users WHERE id = ?')
      .bind(admin.userId)
      .first();
    if (me) recipients = [me];
  } else {
    const res = await env.DB
      .prepare('SELECT id, email_normalized, unsubscribe_token FROM users WHERE marketing_opt_out = 0 AND email_verified = 1 ORDER BY created_at ASC')
      .all();
    recipients = res.results || [];
  }

  const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();
  const relayActive = Boolean(env.EMAIL_RELAY_KEY && (provider === 'brevo' || provider === 'resend'));
  // En production, ne jamais simuler silencieusement un envoi si le relais SMTP n'est pas configuré
  if (!relayActive && env.ENVIRONMENT !== 'development') {
    return jsonResponse(
      { error: 'Relais e-mail non configuré en production (EMAIL_RELAY_KEY manquante).' },
      503,
      origin
    );
  }

  // Génère en 1 lot D1 les éventuels jetons de désinscription manquants (comptes créés avant V17)
  const tokenUpdates = [];
  const preparedRecipients = recipients.map((r) => {
    let tok = r.unsubscribe_token;
    if (!tok) {
      tok = randomToken(24);
      tokenUpdates.push(env.DB.prepare('UPDATE users SET unsubscribe_token = ? WHERE id = ?').bind(tok, r.id));
    }
    const unsubUrl = `${apiPublicOrigin}/api/unsubscribe?token=${encodeURIComponent(tok)}`;
    return { ...r, tok, unsubUrl };
  });
  if (tokenUpdates.length > 0) {
    for (let i = 0; i < tokenUpdates.length; i += 80) {
      await env.DB.batch(tokenUpdates.slice(i, i + 80));
    }
  }

  const finalSubject = isTest ? `[TEST] ${subject}` : subject;
  let sentCount = 0;
  let failedCount = 0;

  if (!relayActive) {
    sentCount = preparedRecipients.length;
  } else if (provider === 'brevo' && preparedRecipients.length > 1) {
    // Envoi groupé Brevo messageVersions (jusqu'à 50 destinataires personnalisés par appel HTTP -> respecte la limite Cloudflare 50 subrequests)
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
          htmlContent: formatBroadcastHtml(finalSubject, bodyText, `${apiPublicOrigin}/api/unsubscribe`),
          textContent: bodyText,
          messageVersions
        })
      }).catch(() => null);
      if (resp && resp.ok) sentCount += slice.length;
      else failedCount += slice.length;
    }
  } else if (provider === 'resend' && preparedRecipients.length > 1) {
    // Envoi groupé Resend /emails/batch (jusqu'à 100 destinataires par appel HTTP -> respecte la limite Cloudflare 50 subrequests)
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
      if (resp && resp.ok) sentCount += slice.length;
      else failedCount += slice.length;
    }
  } else {
    // Envoi unitaire (test ou destinataire unique)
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

  const id = makeId('bcast');
  const now = Date.now();
  const usedProvider = relayActive ? provider : 'dev-preview';

  await env.DB
    .prepare(
      'INSERT INTO email_broadcasts (id, subject, body_text, recipient_count, sent_count, failed_count, is_test, provider, created_by, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(id, subject, bodyText, recipients.length, sentCount, failedCount, isTest ? 1 : 0, usedProvider, admin.email, now)
    .run();

  const relayFailedCompletely = relayActive && recipients.length > 0 && sentCount === 0;
  return jsonResponse(
    {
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
    },
    relayFailedCompletely ? 502 : 200,
    origin
  );
}
