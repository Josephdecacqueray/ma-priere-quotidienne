/* =========================================================
   POINT D'ENTRÉE CLOUDFLARE WORKER (ma-priere-api v17)
   - CORS strict liste blanche (jamais *)
   - En-têtes sécurité OWASP sur toutes les réponses
   - Authentification universelle, Confirmation e-mail, Google OAuth
   - Nouveautés, Statistiques RGPD, Boîte de réception & Espace Admin strict
   ========================================================= */

import { getAllowedOrigin, buildSecurityHeaders, jsonResponse } from './security.js';
import {
  requireAuth,
  handleRegister,
  handleLogin,
  handleRefresh,
  handleRecover,
  handleForgotEmail,
  handleResetEmail,
  handleVerifyEmail,
  handleResendVerify,
  handleGoogleAuth,
  handleChangePassword,
  handleDeleteAccount,
  handleListSessions,
  handleRevokeSession,
  handleLogout
} from './auth.js';
import { handleGetSync, handlePostSync } from './sync.js';
import {
  handlePushSubscribe,
  handlePushUnsubscribe,
  handlePushTest,
  runDueRemindersCron
} from './webpush.js';
import { handleFeedback } from './feedback.js';
import {
  requireAdmin,
  handleGetLatestAnnouncements,
  handleTrackVisit,
  handleUnsubscribe,
  handleAdminMe,
  handleAdminStats,
  handleAdminListAnnouncements,
  handleAdminCreateAnnouncement,
  handleAdminUpdateAnnouncement,
  handleAdminDeleteAnnouncement,
  handleAdminListFeedback,
  handleAdminUpdateFeedback,
  handleAdminDeleteFeedback,
  handleAdminListBroadcasts,
  handleAdminSendBroadcast
} from './admin.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method;
    const allowedOrigin = getAllowedOrigin(request, env);
    const reqOrigin = request.headers.get('Origin');

    // Route publique de désinscription (formulaire HTML sur le Worker ou RFC 8058 One-Click client mail)
    if ((method === 'GET' || method === 'POST') && pathname === '/api/unsubscribe') {
      if (reqOrigin && reqOrigin !== url.origin && !allowedOrigin) {
        return jsonResponse({ error: 'Origine non autorisée.' }, 403, null);
      }
      return await handleUnsubscribe(request, env);
    }

    // Rejet strict CORS si une origine tierce non autorisée tente un appel navigateur
    if (reqOrigin && !allowedOrigin) {
      return jsonResponse({ error: 'Origine non autorisée.' }, 403, null);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildSecurityHeaders(allowedOrigin) });
    }

    try {
      // Santé & configuration publique non sensible
      if (method === 'GET' && pathname === '/health') {
        return jsonResponse({ ok: true, version: '18.0.0' }, 200, allowedOrigin);
      }

      if (method === 'GET' && pathname === '/api/config') {
        const provider = String(env.EMAIL_RELAY_PROVIDER || 'brevo').trim().toLowerCase();
        return jsonResponse(
          {
            ok: true,
            version: '18.0.0',
            maxUsers: Number(env.MAX_USERS) || 1000,
            maxTextBytes: Number(env.MAX_USER_TEXT_BYTES) || 2097152,
            vapidPublicKey: env.VAPID_PUBLIC_KEY || '',
            turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
            emailResetAvailable: Boolean(env.EMAIL_RELAY_KEY && (provider === 'resend' || provider === 'brevo'))
          },
          200,
          allowedOrigin
        );
      }

      // Routes publiques : Nouveautés & Analytics RGPD
      if (method === 'GET' && pathname === '/api/announcements/latest') {
        return await handleGetLatestAnnouncements(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/analytics/visit') {
        return await handleTrackVisit(request, env, allowedOrigin);
      }

      // Authentification universelle & sessions persistantes
      if (method === 'POST' && pathname === '/api/auth/register') {
        return await handleRegister(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/login') {
        return await handleLogin(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/google') {
        return await handleGoogleAuth(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/refresh') {
        return await handleRefresh(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/recover') {
        return await handleRecover(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/forgot-email') {
        return await handleForgotEmail(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/reset-email') {
        return await handleResetEmail(request, env, allowedOrigin);
      }
      if (method === 'POST' && pathname === '/api/auth/logout') {
        return await handleLogout(request, env, allowedOrigin);
      }

      // Contact bug, suggestion & reproche (ouvert avec anti-spam strict)
      if (method === 'POST' && pathname === '/api/feedback') {
        return await handleFeedback(request, env, allowedOrigin);
      }

      // Clé publique VAPID
      if (method === 'GET' && pathname === '/api/push/vapid-public-key') {
        return jsonResponse({ publicKey: env.VAPID_PUBLIC_KEY || '' }, 200, allowedOrigin);
      }

      // Route de déclenchement manuel du Cron uniquement en développement local
      if (env.ENVIRONMENT === 'development' && method === 'POST' && pathname === '/api/dev/run-cron') {
        const result = await runDueRemindersCron(env);
        return jsonResponse(result, 200, allowedOrigin);
      }

      // === ROUTES ADMIN STRICTEMENT PROTÉGÉES (/api/admin/*) ===
      if (pathname.startsWith('/api/admin/')) {
        const admin = await requireAdmin(request, env);
        if (!admin) {
          const anyAuth = await requireAuth(request, env);
          return jsonResponse(
            {
              code: anyAuth ? 'FORBIDDEN_ADMIN' : 'UNAUTHORIZED',
              error: anyAuth ? 'Accès strictement réservé à l’administrateur.' : 'Authentification administrateur requise.'
            },
            anyAuth ? 403 : 401,
            allowedOrigin
          );
        }

        if (method === 'GET' && pathname === '/api/admin/me') {
          return await handleAdminMe(env, allowedOrigin, admin);
        }
        if (method === 'GET' && pathname === '/api/admin/stats') {
          return await handleAdminStats(env, allowedOrigin);
        }
        if (method === 'GET' && pathname === '/api/admin/announcements') {
          return await handleAdminListAnnouncements(env, allowedOrigin);
        }
        if (method === 'POST' && pathname === '/api/admin/announcements') {
          return await handleAdminCreateAnnouncement(request, env, allowedOrigin, admin);
        }
        const annMatch = pathname.match(/^\/api\/admin\/announcements\/([a-zA-Z0-9_-]{4,80})$/);
        if (annMatch && method === 'PUT') {
          return await handleAdminUpdateAnnouncement(request, env, allowedOrigin, annMatch[1]);
        }
        if (annMatch && method === 'DELETE') {
          return await handleAdminDeleteAnnouncement(env, allowedOrigin, annMatch[1]);
        }
        if (method === 'GET' && pathname === '/api/admin/feedback') {
          return await handleAdminListFeedback(request, env, allowedOrigin);
        }
        const fbMatch = pathname.match(/^\/api\/admin\/feedback\/([a-zA-Z0-9_-]{4,80})$/);
        if (fbMatch && method === 'PATCH') {
          return await handleAdminUpdateFeedback(request, env, allowedOrigin, fbMatch[1]);
        }
        if (fbMatch && method === 'DELETE') {
          return await handleAdminDeleteFeedback(env, allowedOrigin, fbMatch[1]);
        }
        if (method === 'GET' && pathname === '/api/admin/broadcasts') {
          return await handleAdminListBroadcasts(env, allowedOrigin);
        }
        if (method === 'POST' && pathname === '/api/admin/broadcasts/test') {
          return await handleAdminSendBroadcast(request, env, allowedOrigin, admin, { isTest: true });
        }
        if (method === 'POST' && pathname === '/api/admin/broadcasts/send') {
          return await handleAdminSendBroadcast(request, env, allowedOrigin, admin, { isTest: false });
        }
        return jsonResponse({ error: 'Route admin introuvable.' }, 404, allowedOrigin);
      }

      const sesMatch = pathname.match(/^\/api\/auth\/sessions\/([a-zA-Z0-9_-]{4,80})$/);
      const isProtectedRoute =
        (method === 'GET' && pathname === '/api/auth/sessions') ||
        (method === 'POST' && pathname === '/api/auth/verify-email') ||
        (method === 'POST' && pathname === '/api/auth/resend-verify') ||
        (method === 'POST' && pathname === '/api/auth/change-password') ||
        (method === 'DELETE' && pathname === '/api/auth/account') ||
        (method === 'DELETE' && Boolean(sesMatch)) ||
        ((method === 'GET' || method === 'POST') && pathname === '/api/sync') ||
        (method === 'POST' && (pathname === '/api/push/subscribe' || pathname === '/api/push/unsubscribe' || pathname === '/api/push/test'));

      if (!isProtectedRoute) {
        return jsonResponse({ error: 'Route introuvable.' }, 404, allowedOrigin);
      }

      // Routes protégées utilisateur : exigent un JWT HS256 valide + session active
      const auth = await requireAuth(request, env);
      if (!auth) {
        return jsonResponse({ code: 'UNAUTHORIZED', error: 'Authentification requise.' }, 401, allowedOrigin);
      }

      if (method === 'GET' && pathname === '/api/auth/sessions') {
        return await handleListSessions(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/auth/verify-email') {
        return await handleVerifyEmail(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/auth/resend-verify') {
        return await handleResendVerify(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/auth/change-password') {
        return await handleChangePassword(request, env, allowedOrigin, auth);
      }
      if (method === 'DELETE' && pathname === '/api/auth/account') {
        return await handleDeleteAccount(request, env, allowedOrigin, auth);
      }
      if (method === 'DELETE' && sesMatch) {
        return await handleRevokeSession(request, env, allowedOrigin, auth, sesMatch[1]);
      }

      // Synchronisation texte & métadonnées cloisonnée par user_id
      if (method === 'GET' && pathname === '/api/sync') {
        return await handleGetSync(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/sync') {
        return await handlePostSync(request, env, allowedOrigin, auth);
      }

      // Notifications Web Push scopées au compte connecté
      if (method === 'POST' && pathname === '/api/push/subscribe') {
        return await handlePushSubscribe(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/push/unsubscribe') {
        return await handlePushUnsubscribe(request, env, allowedOrigin, auth);
      }
      if (method === 'POST' && pathname === '/api/push/test') {
        return await handlePushTest(request, env, allowedOrigin, auth);
      }

      return jsonResponse({ error: 'Route introuvable.' }, 404, allowedOrigin);
    } catch (err) {
      if (err?.status === 413 || err?.message === 'PAYLOAD_TOO_LARGE') {
        return jsonResponse({ error: 'Requête trop volumineuse.' }, 413, allowedOrigin);
      }
      if (err?.status === 400 || err?.message === 'INVALID_JSON') {
        return jsonResponse({ error: 'Format de données invalide.' }, 400, allowedOrigin);
      }
      console.error('Worker unhandled error:', err?.message || 'INTERNAL');
      return jsonResponse({ error: 'Erreur interne temporaire.' }, 500, allowedOrigin);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runDueRemindersCron(env));
  }
};
