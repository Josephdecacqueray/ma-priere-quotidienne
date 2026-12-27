/* =========================================================
   ANNONCES DE NOUVEAUTÉS & COMPTEUR DE VISITES RGPD (v17)
   - Affiche automatiquement la dernière nouveauté publiée depuis /admin
     une seule fois par mise à jour (mémorisée en local + synchro cloud)
   - Consultable à tout moment dans Paramètres > Nouveautés
   - 100 % DOM pur (zéro innerHTML)
   ========================================================= */

import { getApiBaseUrl } from './config.js';
import { getLocaleCode, t, L } from './i18n.js';
import { localTodayIso } from './liturgy.js';

export const LAST_SEEN_ANNOUNCEMENT_KEY = 'mpq_last_seen_announcement';
const DAILY_TOKEN_KEY = 'mpq_visit_daily_token';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

export function getLastSeenAnnouncementId() {
  try {
    return localStorage.getItem(LAST_SEEN_ANNOUNCEMENT_KEY) || '';
  } catch {
    return '';
  }
}

export function markAnnouncementSeen(id) {
  if (!id) return;
  try {
    localStorage.setItem(LAST_SEEN_ANNOUNCEMENT_KEY, String(id));
    localStorage.setItem('mpq_settings_updated_at', String(Date.now()));
  } catch { /* ignoré */ }
}

export async function trackDailyVisitOnce() {
  try {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const base = getApiBaseUrl();
    if (!base) return;
    const today = localTodayIso();
    let stored = null;
    try {
      stored = JSON.parse(sessionStorage.getItem(DAILY_TOKEN_KEY) || 'null');
    } catch { stored = null; }
    if (stored && stored.day === today && stored.sent) return;

    const dailyToken = stored?.token || `${today}_${Math.random().toString(36).slice(2, 12)}`;
    const resp = await fetch(`${base}/api/analytics/visit`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dailyToken })
    }).catch(() => null);
    if (resp) {
      await resp.text().catch(() => {});
      if (resp.ok) {
        try {
          sessionStorage.setItem(DAILY_TOKEN_KEY, JSON.stringify({ day: today, token: dailyToken, sent: true }));
        } catch { /* ignoré */ }
      }
    }
  } catch { /* ignoré */ }
}

export async function fetchPublishedAnnouncements() {
  const base = getApiBaseUrl();
  if (!base || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { latest: null, items: [], offline: true };
  }
  try {
    const resp = await fetch(`${base}/api/announcements/latest`, { method: 'GET' });
    if (!resp.ok) return { latest: null, items: [] };
    const data = await resp.json();
    return {
      latest: data?.latest || null,
      items: Array.isArray(data?.items) ? data.items : []
    };
  } catch {
    return { latest: null, items: [], offline: true };
  }
}

function renderFormattedBody(container, rawText) {
  const blocks = String(rawText || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  for (const blk of blocks) {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const isList = lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));
    if (isList) {
      const ul = el('ul', 'announcement-body-list');
      for (const l of lines) {
        ul.appendChild(el('li', '', l.replace(/^[-•*]\s+/, '')));
      }
      container.appendChild(ul);
    } else {
      const p = el('p', 'announcement-body-para');
      lines.forEach((l, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(l));
      });
      container.appendChild(p);
    }
  }
}

export function renderAnnouncementsSheet(container, { items = [], highlightLatest = false, onAcknowledge }) {
  if (!container) return;
  const frag = document.createDocumentFragment();

  if (!items.length) {
    const empty = el('div', 'info-block');
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    empty.appendChild(
      el(
        'p',
        'field-help',
        isOffline
          ? L(
              'Connexion Internet requise pour consulter les dernières nouveautés.',
              'An Internet connection is required to view the latest announcements.',
              'Se requiere conexión a Internet para consultar las últimas novedades.'
            )
          : t('whatsnew.empty')
      )
    );
    frag.appendChild(empty);
    container.replaceChildren(frag);
    return;
  }

  const locale = getLocaleCode();
  items.forEach((ann, idx) => {
    const card = el('article', `info-block announcement-card${idx === 0 && highlightLatest ? ' is-latest' : ''}`);
    const head = el('div', 'announcement-card-head');
    if (ann.versionLabel) {
      head.appendChild(el('span', 'missal-badge-pill', ann.versionLabel));
    }
    if (ann.publishedAt) {
      try {
        const dt = new Date(ann.publishedAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
        head.appendChild(el('span', 'announcement-date', dt));
      } catch { /* ignoré */ }
    }
    if (head.childElementCount > 0) card.appendChild(head);
    card.appendChild(el('h3', 'announcement-title', ann.title));
    const bodyWrap = el('div', 'announcement-body');
    renderFormattedBody(bodyWrap, ann.body);
    card.appendChild(bodyWrap);

    if (idx === 0 && typeof onAcknowledge === 'function') {
      const btn = el('button', 'btn-primary-ios announcement-ack-btn', t('whatsnew.gotIt'));
      btn.type = 'button';
      btn.id = 'btn-announcement-ack';
      btn.addEventListener('click', () => onAcknowledge(ann.id));
      card.appendChild(btn);
    }
    frag.appendChild(card);
  });

  container.replaceChildren(frag);
}
