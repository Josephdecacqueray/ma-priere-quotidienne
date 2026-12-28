/* =========================================================
   LOGIQUE ESPACE ADMINISTRATEUR PARALLÈLE (/admin) — 100 % DOM PUR
   - Authentification vérifiée côté serveur (/api/auth/login + /api/admin/me)
   - Module 1 : Statistiques temps réel (comptes, visiteurs du jour, courbe 14j)
   - Module 2 : Gestion des nouveautés (rédaction, prévisualisation, publication)
   - Module 3 : Boîte de réception Suggestions & Reproches (filtres, statut, réponse)
   - Module 4 : Envoi d'e-mail à tous les inscrits (test + campagne + désinscription)
   ========================================================= */

import { getApiBaseUrl, fetchServerConfig } from '../js/config.js';
import { t, L, getLanguage, getLocaleCode, translateApiError, applyI18nToDom } from '../js/i18n.js';

const ADMIN_META_KEY = 'mpq_admin_meta_v2';
/** @returns {DomNode | null} */
const $ = (id) => document.getElementById(id);

// Sécurité B03 : accessToken en mémoire vive uniquement ; refresh token en cookie HttpOnly (ZÉRO jeton en sessionStorage/localStorage)
let session = null; // { accessToken, email, role }
let toastTimer = null;
let activeRefreshPromise = null;
let turnstileScriptPromise = null;
let adminTurnstileToken = '';
let statsSeq = 0;
let announcementsSeq = 0;
let inboxSeq = 0;
let broadcastsSeq = 0;
let errorsSeq = 0;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

function showToast(msg) {
  const box = $('admin-toast');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.add('hidden'), 3200);
}

function formatDate(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleDateString(getLocaleCode(), {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  } catch { return '—'; }
}

function loadSavedSessionMeta() {
  try {
    // Nettoie l'ancienne clé pré-V23 si présente
    sessionStorage.removeItem('mpq_admin_session_v1');
    const raw = sessionStorage.getItem(ADMIN_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.email) return { accessToken: '', email: parsed.email, role: parsed.role || 'admin' };
    }
  } catch { /* ignoré */ }
  return null;
}

let sessionEpoch = 0;

function saveSession(next) {
  session = next || null;
  if (!session) sessionEpoch += 1;
  try {
    sessionStorage.removeItem('mpq_admin_session_v1');
    if (session) {
      sessionStorage.setItem(ADMIN_META_KEY, JSON.stringify({ email: session.email || '', role: session.role || 'admin' }));
    } else {
      sessionStorage.removeItem(ADMIN_META_KEY);
    }
  } catch { /* ignoré */ }
}

async function revokeSessionOnServer(sess) {
  try {
    const base = getApiBaseUrl();
    const headers = { 'Content-Type': 'application/json' };
    if (sess?.accessToken) headers.Authorization = `Bearer ${sess.accessToken}`;
    await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({})
    });
  } catch { /* ignoré si hors ligne */ }
}

async function refreshAdminTokenOnce() {
  if (activeRefreshPromise) return activeRefreshPromise;
  const epochAtStart = sessionEpoch;
  const base = getApiBaseUrl();
  activeRefreshPromise = fetch(`${base}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceLabel: L('Espace Admin', 'Admin Portal', 'Panel de Admin') })
  })
    .then(async (r) => {
      if (!r.ok || epochAtStart !== sessionEpoch) return false;
      const refData = await r.json().catch(() => null);
      if (!refData?.accessToken || epochAtStart !== sessionEpoch) return false;
      saveSession({
        accessToken: refData.accessToken,
        email: refData.user?.email || session?.email || '',
        role: refData.user?.role || session?.role || 'admin'
      });
      return true;
    })
    .catch(() => false)
    .finally(() => {
      activeRefreshPromise = null;
    });
  return activeRefreshPromise;
}

async function performStepUpReauth() {
  const pw = window.prompt(
    L(
      'Confirmation de sécurité : saisissez votre mot de passe administrateur pour valider cette action sensible :',
      'Security confirmation: enter your administrator password to confirm this sensitive action:',
      'Confirmación de seguridad: introduce tu contraseña de administrador para confirmar esta acción sensible:'
    )
  );
  if (!pw) return false;
  const base = getApiBaseUrl();
  const headers = { 'Content-Type': 'application/json' };
  if (session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;
  const resp = await fetch(`${base}/api/admin/reauth`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ password: pw })
  });
  if (!resp.ok) {
    const d = await resp.json().catch(() => ({}));
    showToast(translateApiError(d?.error) || L('Mot de passe incorrect.', 'Incorrect password.', 'Contraseña incorrecta.'));
    return false;
  }
  return true;
}

async function apiFetch(path, options = {}, { allowReauthPrompt = true } = {}) {
  const base = getApiBaseUrl();
  const headers = new Headers(options.headers || {});
  if (session?.accessToken) headers.set('Authorization', `Bearer ${session.accessToken}`);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let resp = await fetch(`${base}${path}`, { credentials: 'include', ...options, headers });

  if (resp.status === 401) {
    const refreshed = await refreshAdminTokenOnce();
    if (refreshed && session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
      resp = await fetch(`${base}${path}`, { credentials: 'include', ...options, headers });
    }
  }

  const data = await resp.json().catch(() => ({}));
  // Step-up réauthentification admin (B05 — HTTP 428 REAUTH_REQUIRED)
  if (resp.status === 428 && data?.code === 'REAUTH_REQUIRED' && allowReauthPrompt) {
    const reauthed = await performStepUpReauth();
    if (reauthed) {
      return apiFetch(path, options, { allowReauthPrompt: false });
    }
  }

  if (!resp.ok) {
    const apiErrMsg = data?.error ? translateApiError(data.error) : '';
    if ((resp.status === 401 || resp.status === 403) && path !== '/api/admin/me') {
      saveSession(null);
      showLoginScreen(
        apiErrMsg || L(
          'Votre session administrateur a expiré. Veuillez vous reconnecter.',
          'Your administrator session has expired. Please sign in again.',
          'Tu sesión de administrador ha caducado. Vuelve a iniciar sesión.'
        )
      );
    }
    const err = new Error(apiErrMsg || L(`Erreur HTTP ${resp.status}`, `HTTP error ${resp.status}`, `Error HTTP ${resp.status}`));
    err.status = resp.status;
    err.code = data?.code || '';
    throw err;
  }
  return data;
}

let forgotTurnstileToken = '';
const adminWidgetByContainer = new Map();

async function mountAdminTurnstileIfNeeded(containerId = 'admin-turnstile-wrap', onToken = null) {
  const cfg = await fetchServerConfig().catch(() => ({}));
  const siteKey = cfg?.turnstileSiteKey || '';
  const wrap = $(containerId);
  if (!siteKey || !wrap) return;
  wrap.classList.remove('hidden');
  if (!turnstileScriptPromise) {
    turnstileScriptPromise = new Promise((resolve, reject) => {
      if (window.turnstile) { resolve(); return; }
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.onload = resolve;
      s.onerror = () => {
        s.remove();
        turnstileScriptPromise = null;
        reject(new Error(L('Échec du chargement de Turnstile', 'Turnstile load failed', 'Error al cargar Turnstile')));
      };
      document.head.appendChild(s);
    });
  }
  await turnstileScriptPromise.catch(() => {});
  if (!window.turnstile) return;
  const assignTok = onToken || ((tok) => { adminTurnstileToken = tok || ''; });
  if (adminWidgetByContainer.has(containerId)) {
    try { window.turnstile.reset(adminWidgetByContainer.get(containerId)); } catch {}
    assignTok('');
    return;
  }
  wrap.replaceChildren();
  const wid = window.turnstile.render(wrap, {
    sitekey: siteKey,
    theme: 'light',
    language: getLanguage(),
    callback: (tok) => assignTok(tok || ''),
    'expired-callback': () => assignTok('')
  });
  adminWidgetByContainer.set(containerId, wid);
}

function renderFormattedBlocks(container, text) {
  const blocks = String(text || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (!blocks.length) {
    container.appendChild(
      el('p', 'muted', L('Commencez à rédiger pour voir l’aperçu…', 'Start typing to see the preview…', 'Empieza a escribir para ver la vista previa…'))
    );
    return;
  }
  for (const blk of blocks) {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const isList = lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));
    if (isList) {
      const ul = document.createElement('ul');
      for (const l of lines) ul.appendChild(el('li', '', l.replace(/^[-•*]\s+/, '')));
      container.appendChild(ul);
    } else {
      const p = document.createElement('p');
      lines.forEach((l, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(l));
      });
      container.appendChild(p);
    }
  }
}

/* =========================================================
   MODULE 1 : STATISTIQUES
   ========================================================= */
function renderStatsChart(series) {
  const wrap = $('stats-chart-wrap');
  if (!wrap) return;
  const ns = 'http://www.w3.org/2000/svg';
  const w = 720;
  const h = 190;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const maxV = Math.max(4, ...series.map((d) => Math.max(d.pageViews, d.uniqueVisitors)));
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', L('Courbe des visiteurs et visites sur 14 jours', '14-day visitors and views chart', 'Gráfico de visitantes y visitas de los últimos 14 días'));

  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const stepX = plotW / Math.max(1, series.length);

  for (let i = 0; i <= 4; i++) {
    const y = padT + (plotH * i) / 4;
    const ln = document.createElementNS(ns, 'line');
    ln.setAttribute('x1', String(padL));
    ln.setAttribute('x2', String(w - padR));
    ln.setAttribute('y1', String(y));
    ln.setAttribute('y2', String(y));
    ln.setAttribute('stroke', 'rgba(24,22,26,0.09)');
    svg.appendChild(ln);
    const val = Math.round(maxV * (1 - i / 4));
    const tx = document.createElementNS(ns, 'text');
    tx.setAttribute('x', String(padL - 6));
    tx.setAttribute('y', String(y + 4));
    tx.setAttribute('text-anchor', 'end');
    tx.setAttribute('font-size', '10');
    tx.setAttribute('fill', '#655D54');
    tx.textContent = String(val);
    svg.appendChild(tx);
  }

  series.forEach((d, idx) => {
    const cx = padL + idx * stepX + stepX / 2;
    const barW = Math.min(18, stepX * 0.44);
    const hViews = (d.pageViews / maxV) * plotH;
    const hUniq = (d.uniqueVisitors / maxV) * plotH;

    const rViews = document.createElementNS(ns, 'rect');
    rViews.setAttribute('x', String(cx - barW / 2));
    rViews.setAttribute('y', String(padT + plotH - hViews));
    rViews.setAttribute('width', String(barW));
    rViews.setAttribute('height', String(Math.max(1, hViews)));
    rViews.setAttribute('rx', '4');
    rViews.setAttribute('fill', 'rgba(46, 62, 130, 0.28)');
    svg.appendChild(rViews);

    const rUniq = document.createElementNS(ns, 'rect');
    rUniq.setAttribute('x', String(cx - barW / 2));
    rUniq.setAttribute('y', String(padT + plotH - hUniq));
    rUniq.setAttribute('width', String(barW));
    rUniq.setAttribute('height', String(Math.max(1, hUniq)));
    rUniq.setAttribute('rx', '4');
    rUniq.setAttribute('fill', '#2E3E82');
    svg.appendChild(rUniq);

    if (idx % 2 === 0 || idx === series.length - 1) {
      const lbl = document.createElementNS(ns, 'text');
      lbl.setAttribute('x', String(cx));
      lbl.setAttribute('y', String(h - 10));
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('font-size', '10');
      lbl.setAttribute('fill', '#655D54');
      lbl.textContent = d.dayIso.slice(5);
      svg.appendChild(lbl);
    }
  });

  wrap.replaceChildren(svg);
}

async function loadStats() {
  const seq = ++statsSeq;
  const data = await apiFetch('/api/admin/stats');
  if (seq !== statsSeq) return;
  $('stats-updated-at').textContent = L(
    `Mis à jour : ${formatDate(data.generatedAt)}`,
    `Updated: ${formatDate(data.generatedAt)}`,
    `Actualizado: ${formatDate(data.generatedAt)}`
  );
  $('kpi-users-total').textContent = String(data.accounts.total);
  $('kpi-users-sub').textContent = L(
    `+${data.accounts.newToday} aujourd’hui · +${data.accounts.newLast7Days} (7 j) · +${data.accounts.newLast30Days} (30 j)`,
    `+${data.accounts.newToday} today · +${data.accounts.newLast7Days} (7d) · +${data.accounts.newLast30Days} (30d)`,
    `+${data.accounts.newToday} hoy · +${data.accounts.newLast7Days} (7 d) · +${data.accounts.newLast30Days} (30 d)`
  );
  $('kpi-visitors-today').textContent = String(data.visitors.todayUnique);
  $('kpi-views-today').textContent = L(
    `${data.visitors.todayPageViews} visites totales aujourd’hui (${data.visitors.todayIso})`,
    `${data.visitors.todayPageViews} total views today (${data.visitors.todayIso})`,
    `${data.visitors.todayPageViews} visitas totales hoy (${data.visitors.todayIso})`
  );
  $('kpi-inbox-unread').textContent = String(data.inbox.unread);
  $('kpi-inbox-total').textContent = L(
    `${data.inbox.total} au total · ${data.inbox.handled} traités`,
    `${data.inbox.total} total · ${data.inbox.handled} handled`,
    `${data.inbox.total} en total · ${data.inbox.handled} atendidos`
  );
  $('kpi-users-subscribed').textContent = String(data.accounts.subscribed);
  $('kpi-ann-published').textContent = L(
    `${data.announcements.published} nouveauté(s) publiée(s)`,
    `${data.announcements.published} published announcement(s)`,
    `${data.announcements.published} anuncio(s) publicado(s)`
  );

  const badge = $('admin-inbox-badge');
  if (badge) {
    badge.textContent = String(data.inbox.unread);
    badge.classList.toggle('hidden', data.inbox.unread === 0);
  }

  renderStatsChart(data.visitors.dailySeries || []);

  const usersWrap = $('stats-recent-users');
  const tbl = el('table', 'admin-table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  [
    L('Adresse e-mail', 'Email address', 'Correo electrónico'),
    L('Rôle', 'Role', 'Rol'),
    L('E-mail vérifié', 'Email verified', 'Correo verificado'),
    L('Actualités', 'Newsletter', 'Boletín'),
    L('Inscription', 'Sign-up date', 'Registro')
  ].forEach((h) => hr.appendChild(el('th', '', h)));
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const u of data.recentUsers || []) {
    const tr = document.createElement('tr');
    tr.appendChild(el('td', '', u.email));
    tr.appendChild(el('td', '', u.role));
    const tdV = document.createElement('td');
    tdV.appendChild(el('span', `pill ${u.emailVerified ? 'pill-green' : 'pill-muted'}`, u.emailVerified ? L('Confirmé', 'Verified', 'Verificado') : L('En attente', 'Pending', 'Pendiente')));
    tr.appendChild(tdV);
    const tdM = document.createElement('td');
    tdM.appendChild(el('span', `pill ${u.marketingOptOut ? 'pill-red' : 'pill-blue'}`, u.marketingOptOut ? L('Désinscrit', 'Unsubscribed', 'Dado de baja') : L('Abonné', 'Subscribed', 'Suscrito')));
    tr.appendChild(tdM);
    tr.appendChild(el('td', '', formatDate(u.createdAt)));
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  usersWrap.replaceChildren(tbl);
}

/* =========================================================
   MODULE 2 : NOUVEAUTÉS
   ========================================================= */
function updateAnnouncementPreview() {
  const box = $('ann-preview-box');
  if (!box) return;
  box.replaceChildren();
  const ver = $('ann-version').value.trim();
  const title = $('ann-title').value.trim() || L('Titre de votre annonce', 'Your announcement title', 'Título de tu anuncio');
  const body = $('ann-body').value.trim();
  if (ver) box.appendChild(el('span', 'pill pill-blue', ver));
  const h = el('h3', '', title);
  h.style.marginTop = '8px';
  box.appendChild(h);
  renderFormattedBlocks(box, body);
}

function resetAnnouncementForm() {
  $('ann-edit-id').value = '';
  $('ann-title').value = '';
  $('ann-version').value = '';
  $('ann-body').value = '';
  $('ann-status').value = 'published';
  $('ann-form-heading').textContent = t('admin.annFormHeading');
  $('btn-ann-save').textContent = t('admin.annSaveBtn');
  updateAnnouncementPreview();
}

async function loadAnnouncements() {
  const seq = ++announcementsSeq;
  const data = await apiFetch('/api/admin/announcements');
  if (seq !== announcementsSeq) return;
  const wrap = $('ann-list-wrap');
  wrap.replaceChildren();
  if (!data.items?.length) {
    wrap.appendChild(el('p', 'muted', L('Aucune annonce créée pour le moment.', 'No announcements created yet.', 'Aún no se ha creado ningún anuncio.')));
    return;
  }
  for (const ann of data.items) {
    const card = el('div', 'item-card');
    const head = el('div', 'item-card-head');
    const left = el('div', 'item-meta');
    const pillCls = ann.status === 'published' ? 'pill-green' : ann.status === 'draft' ? 'pill-blue' : 'pill-muted';
    const statusLbl = ann.status === 'published'
      ? L('Publiée', 'Published', 'Publicada')
      : ann.status === 'draft'
        ? L('Brouillon', 'Draft', 'Borrador')
        : L('Archivée', 'Archived', 'Archivada');
    left.appendChild(el('span', `pill ${pillCls}`, statusLbl));
    if (ann.versionLabel) left.appendChild(el('span', 'pill pill-muted', ann.versionLabel));
    left.appendChild(el('strong', '', ann.title));
    left.appendChild(el('span', '', formatDate(ann.publishedAt || ann.updatedAt)));

    const actions = el('div', 'btn-row');
    const editBtn = el('button', 'btn-outline btn-sm', t('common.edit'));
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => {
      $('ann-edit-id').value = ann.id;
      $('ann-title').value = ann.title;
      $('ann-version').value = ann.versionLabel || '';
      $('ann-body').value = ann.body;
      $('ann-status').value = ann.status;
      $('ann-form-heading').textContent = L('Modifier l’annonce', 'Edit announcement', 'Editar anuncio');
      $('btn-ann-save').textContent = L('Mettre à jour', 'Update', 'Actualizar');
      updateAnnouncementPreview();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const delBtn = el('button', 'btn-danger btn-sm', t('common.delete'));
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(L(`Supprimer définitivement l’annonce « ${ann.title} » ?`, `Permanently delete the announcement “${ann.title}”?`, `¿Eliminar permanentemente el anuncio «${ann.title}»?`))) return;
      delBtn.disabled = true;
      try {
        await apiFetch(`/api/admin/announcements/${encodeURIComponent(ann.id)}`, { method: 'DELETE' });
        if ($('ann-edit-id')?.value === ann.id) {
          resetAnnouncementForm();
        }
        showToast(L('Annonce supprimée', 'Announcement deleted', 'Anuncio eliminado'));
        await Promise.allSettled([loadAnnouncements(), loadStats()]);
      } catch (err) {
        showToast(translateApiError(err?.message) || L('Erreur lors de la suppression.', 'Error while deleting.', 'Error al eliminar.'));
      } finally {
        delBtn.disabled = false;
      }
    });

    actions.append(editBtn, delBtn);
    head.append(left, actions);
    card.appendChild(head);
    card.appendChild(el('p', 'item-message', ann.body));
    wrap.appendChild(card);
  }
}

/* =========================================================
   MODULE 3 : BOÎTE DE RÉCEPTION SUGGESTIONS & REPROCHES
   ========================================================= */
async function loadInbox() {
  const seq = ++inboxSeq;
  const st = $('inbox-filter-status').value || 'all';
  const cat = $('inbox-filter-cat').value || 'all';
  const data = await apiFetch(`/api/admin/feedback?status=${encodeURIComponent(st)}&category=${encodeURIComponent(cat)}`);
  if (seq !== inboxSeq) return;
  const wrap = $('inbox-list-wrap');
  wrap.replaceChildren();
  if (!data.items?.length) {
    wrap.appendChild(el('div', 'admin-card', L('Aucun message dans cette vue.', 'No messages in this view.', 'No hay mensajes en esta vista.')));
    return;
  }

  const catLabels = {
    bug: L('Bug', 'Bug', 'Error'),
    suggestion: L('Suggestion', 'Suggestion', 'Sugerencia'),
    other: L('Remarque / Reproche', 'Comment / Concern', 'Comentario / Queja')
  };
  for (const item of data.items) {
    const isUnread = item.adminStatus === 'unread';
    const card = el('article', `item-card${isUnread ? ' is-unread' : ''}`);
    const head = el('div', 'item-card-head');
    const meta = el('div', 'item-meta');
    meta.appendChild(el('span', `pill ${item.category === 'bug' ? 'pill-red' : 'pill-blue'}`, catLabels[item.category] || item.category));
    meta.appendChild(
      el(
        'span',
        `pill ${item.adminStatus === 'handled' ? 'pill-green' : 'pill-muted'}`,
        item.adminStatus === 'handled' ? L('Traité', 'Handled', 'Atendido') : L('Non lu', 'Unread', 'No leído')
      )
    );
    meta.appendChild(el('span', '', formatDate(item.createdAt)));
    if (item.replyContact) {
      meta.appendChild(el('strong', '', L(`Contact : ${item.replyContact}`, `Contact: ${item.replyContact}`, `Contacto: ${item.replyContact}`)));
    }

    const actions = el('div', 'btn-row');
    const cleanReplyEmail = String(item.replyContact || '').trim();
    if (/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(cleanReplyEmail) && !/[?&#\r\n]/.test(cleanReplyEmail)) {
      const mailLink = el('a', 'btn-outline btn-sm', L('Répondre', 'Reply', 'Responder'));
      const replySubject = L(`Re : ${t('app.title')}`, `Re: ${t('app.title')}`, `Re: ${t('app.title')}`);
      mailLink.href = `mailto:${encodeURIComponent(cleanReplyEmail)}?subject=${encodeURIComponent(replySubject)}`;
      actions.appendChild(mailLink);
    }
    const toggleBtn = el(
      'button',
      'btn-outline btn-sm',
      item.adminStatus === 'handled'
        ? L('Marquer non lu', 'Mark as unread', 'Marcar como no leído')
        : L('Marquer traité', 'Mark as handled', 'Marcar como atendido')
    );
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', async () => {
      toggleBtn.disabled = true;
      try {
        const next = item.adminStatus === 'handled' ? 'unread' : 'handled';
        await apiFetch(`/api/admin/feedback/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ adminStatus: next })
        });
        showToast(
          next === 'handled'
            ? L('Message marqué comme traité ✓', 'Message marked as handled ✓', 'Mensaje marcado como atendido ✓')
            : L('Message remis en non lu', 'Message marked as unread', 'Mensaje marcado como no leído')
        );
        await Promise.allSettled([loadInbox(), loadStats()]);
      } catch (err) {
        showToast(translateApiError(err?.message) || L('Erreur de mise à jour.', 'Update failed.', 'Error al actualizar.'));
      } finally {
        toggleBtn.disabled = false;
      }
    });

    const delBtn = el('button', 'btn-danger btn-sm', t('common.delete'));
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(L('Supprimer définitivement ce message ?', 'Permanently delete this message?', '¿Eliminar permanentemente este mensaje?'))) return;
      delBtn.disabled = true;
      try {
        await apiFetch(`/api/admin/feedback/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        showToast(L('Message supprimé', 'Message deleted', 'Mensaje eliminado'));
        await Promise.allSettled([loadInbox(), loadStats()]);
      } catch (err) {
        showToast(translateApiError(err?.message) || L('Erreur lors de la suppression.', 'Error while deleting.', 'Error al eliminar.'));
      } finally {
        delBtn.disabled = false;
      }
    });

    actions.append(toggleBtn, delBtn);
    head.append(meta, actions);
    card.appendChild(head);
    card.appendChild(el('p', 'item-message', item.message));
    if (item.appContext) {
      card.appendChild(el('span', 'muted small-note', L(`Contexte technique : ${item.appContext}`, `Technical context: ${item.appContext}`, `Contexto técnico: ${item.appContext}`)));
    }
    wrap.appendChild(card);
  }
}

/* =========================================================
   MODULE 4 : DIFFUSION D'E-MAILS DE MASSE
   ========================================================= */
function updateBroadcastPreview() {
  const box = $('bcast-preview-box');
  if (!box) return;
  box.replaceChildren();
  box.appendChild(el('div', 'email-preview-banner', t('app.title')));
  box.appendChild(el('h3', '', $('bcast-subject').value.trim() || L('Objet de votre e-mail', 'Your email subject', 'Asunto de tu correo')));
  renderFormattedBlocks(box, $('bcast-body').value.trim());
  const foot = el(
    'div',
    'email-preview-footer',
    L(
      'Vous recevez cet e-mail car vous avez un compte sur Ma prière quotidienne · Se désinscrire en 1 clic',
      'You are receiving this email because you have an account on My Daily Prayer · 1-click unsubscribe',
      'Recibes este correo porque tienes una cuenta en Mi Oración Diaria · Darse de baja en 1 clic'
    )
  );
  box.appendChild(foot);
}

async function loadBroadcasts() {
  const seq = ++broadcastsSeq;
  const [me, data] = await Promise.all([apiFetch('/api/admin/me'), apiFetch('/api/admin/broadcasts')]);
  if (seq !== broadcastsSeq) return;
  const relayTxt = me.emailRelay?.configured
    ? L(
        `Relais actif : ${me.emailRelay.provider.toUpperCase()}`,
        `Active relay: ${me.emailRelay.provider.toUpperCase()}`,
        `Servicio activo: ${me.emailRelay.provider.toUpperCase()}`
      )
    : L(
        'Mode simulation locale (ajoutez EMAIL_RELAY_KEY dans worker/.dev.vars pour un envoi SMTP réel)',
        'Local simulation mode (add EMAIL_RELAY_KEY in worker/.dev.vars for real SMTP delivery)',
        'Modo de simulación local (añade EMAIL_RELAY_KEY en worker/.dev.vars para envío SMTP real)'
      );
  $('broadcast-meta-line').textContent = L(
    `${data.eligibleRecipients} utilisateur(s) abonné(s) éligible(s) · ${relayTxt}`,
    `${data.eligibleRecipients} eligible subscribed user(s) · ${relayTxt}`,
    `${data.eligibleRecipients} usuario(s) suscrito(s) elegible(s) · ${relayTxt}`
  );

  const wrap = $('bcast-history-wrap');
  if (!data.items?.length) {
    wrap.replaceChildren(el('p', 'muted', L('Aucun envoi effectué pour le moment.', 'No emails sent yet.', 'Aún no se ha realizado ningún envío.')));
    return;
  }
  const tbl = el('table', 'admin-table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  [
    L('Date', 'Date', 'Fecha'),
    L('Type', 'Type', 'Tipo'),
    L('Objet', 'Subject', 'Asunto'),
    L('Envoyés', 'Sent', 'Enviados'),
    L('Fournisseur', 'Provider', 'Proveedor')
  ].forEach((h) => hr.appendChild(el('th', '', h)));
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const b of data.items) {
    const tr = document.createElement('tr');
    tr.appendChild(el('td', '', formatDate(b.createdAt)));
    const tdT = document.createElement('td');
    tdT.appendChild(el('span', `pill ${b.isTest ? 'pill-muted' : 'pill-green'}`, b.isTest ? L('Test', 'Test', 'Prueba') : L('Campagne', 'Campaign', 'Campaña')));
    tr.appendChild(tdT);
    tr.appendChild(el('td', '', b.subject));
    tr.appendChild(el('td', '', `${b.sentCount} / ${b.recipientCount}`));
    tr.appendChild(el('td', '', b.provider));
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  wrap.replaceChildren(tbl);
}

/* =========================================================
   MODULE 5 : ALERTES TECHNIQUES ANONYMES
   ========================================================= */
async function loadClientErrors() {
  const mySeq = ++errorsSeq;
  const data = await apiFetch('/api/admin/errors?limit=100');
  if (mySeq !== errorsSeq) return;
  const badge = $('admin-errors-badge');
  const recent7d = Number(data.recentCount7d) || 0;
  if (badge) {
    badge.textContent = String(recent7d);
    badge.classList.toggle('hidden', recent7d <= 0);
  }
  const summary = $('errors-summary-line');
  if (summary) {
    const total = Number(data.total) || 0;
    const occ7d = Number(data.totalOccurrences7d) || 0;
    summary.textContent = total === 0
      ? L('Aucune alerte technique enregistrée — tout fonctionne parfaitement.', 'No technical alerts recorded — everything looks healthy.', 'No hay alertas técnicas registradas — todo funciona correctamente.')
      : L(
          `${total} erreur(s) unique(s) · ${recent7d} sur les 7 derniers jours (${occ7d} occurrence(s)). Zéro donnée personnelle conservée.`,
          `${total} unique error(s) · ${recent7d} in the last 7 days (${occ7d} occurrence(s)). Zero personal data stored.`,
          `${total} error(es) único(s) · ${recent7d} en los últimos 7 días (${occ7d} ocurrencia(s)). Cero datos personales guardados.`
        );
  }
  const wrap = $('errors-list-wrap');
  if (!wrap) return;
  if (!data.items?.length) {
    wrap.replaceChildren(
      el('div', 'admin-card', L('Aucune erreur technique à signaler.', 'No technical errors to report.', 'No hay errores técnicos que informar.'))
    );
    return;
  }
  const frag = document.createDocumentFragment();
  for (const item of data.items) {
    const card = el('article', 'admin-card error-alert-card');
    const head = el('div', 'error-alert-head');
    const left = el('div', 'error-alert-meta');
    left.appendChild(el('span', 'pill pill-muted', item.scope || 'app'));
    if (item.appVersion) left.appendChild(el('span', 'pill pill-muted', `v${item.appVersion}`));
    if (item.viewName) left.appendChild(el('span', '', item.viewName));
    if (item.uaFamily) left.appendChild(el('span', '', item.uaFamily));
    left.appendChild(el('strong', '', `×${Number(item.occurrences) || 1}`));
    left.appendChild(el('span', '', formatDate(item.lastSeenAt)));

    const btnDel = el('button', 'btn-outline', L('Résolu', 'Resolve', 'Resuelto'));
    btnDel.type = 'button';
    btnDel.addEventListener('click', async () => {
      btnDel.disabled = true;
      try {
        await apiFetch(`/api/admin/errors/${encodeURIComponent(item.fingerprint)}`, { method: 'DELETE' });
        showToast(L('Alerte marquée résolue ✓', 'Alert marked resolved ✓', 'Alerta marcada como resuelta ✓'));
        await loadClientErrors();
      } catch (err) {
        btnDel.disabled = false;
        showToast(translateApiError(err?.message) || L('Erreur', 'Error', 'Error'));
      }
    });
    head.append(left, btnDel);
    card.appendChild(head);
    card.appendChild(el('p', 'error-alert-msg', item.message || ''));
    frag.appendChild(card);
  }
  wrap.replaceChildren(frag);
}

/* =========================================================
   NAVIGATION & INITIALISATION
   ========================================================= */
function switchAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach((b) => {
    const act = /** @type {HTMLElement} */ (b).dataset.adminTab === tab;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });
  document.querySelectorAll('[data-admin-panel]').forEach((p) => {
    p.classList.toggle('hidden', /** @type {HTMLElement} */ (p).dataset.adminPanel !== tab);
  });
  const onTabErr = (err) => showToast(translateApiError(err?.message) || L('Erreur de chargement.', 'Loading error.', 'Error de carga.'));
  if (tab === 'stats') loadStats().catch(onTabErr);
  else if (tab === 'announcements') loadAnnouncements().catch(onTabErr);
  else if (tab === 'inbox') loadInbox().catch(onTabErr);
  else if (tab === 'broadcast') loadBroadcasts().catch(onTabErr);
  else if (tab === 'errors') loadClientErrors().catch(onTabErr);
}

async function enterDashboard(meData) {
  $('admin-login-view').classList.add('hidden');
  $('admin-dashboard-view').classList.remove('hidden');
  $('btn-admin-logout').classList.remove('hidden');
  const pill = $('admin-user-pill');
  pill.textContent = `${meData.admin.email} (${meData.admin.role})`;
  pill.classList.remove('hidden');
  updateAnnouncementPreview();
  updateBroadcastPreview();
  await Promise.allSettled([loadStats(), loadAnnouncements(), loadInbox(), loadBroadcasts(), loadClientErrors()]);
}

function showLoginScreen(errMsg = '') {
  $('admin-dashboard-view').classList.add('hidden');
  $('admin-login-view').classList.remove('hidden');
  $('btn-admin-logout').classList.add('hidden');
  $('admin-user-pill').classList.add('hidden');
  const errBox = $('admin-login-error');
  if (errMsg) {
    errBox.textContent = errMsg;
    errBox.classList.remove('hidden');
  } else {
    errBox.classList.add('hidden');
  }
}

async function boot() {
  applyI18nToDom(document);

  window.addEventListener('storage', (ev) => {
    if (ev.key !== 'mpq_lang') return;
    applyI18nToDom(document);
    if ($('ann-edit-id')?.value?.trim()) {
      $('ann-form-heading').textContent = L('Modifier l’annonce', 'Edit announcement', 'Editar anuncio');
      $('btn-ann-save').textContent = L('Mettre à jour', 'Update', 'Actualizar');
    }
    updateAnnouncementPreview();
    updateBroadcastPreview();
    if (session?.accessToken && !$('admin-dashboard-view')?.classList.contains('hidden')) {
      Promise.allSettled([loadStats(), loadAnnouncements(), loadInbox(), loadBroadcasts(), loadClientErrors()]);
    }
  });

  document.querySelectorAll('.admin-tab').forEach((b) => {
    b.addEventListener('click', () => switchAdminTab(/** @type {HTMLElement} */ (b).dataset.adminTab));
  });

  $('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('admin-login-error');
    errBox.classList.add('hidden');
    const btn = $('btn-admin-login-submit');
    btn.disabled = true;
    let candidateSession = null;
    try {
      const base = getApiBaseUrl();
      const resp = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('admin-email').value.trim(),
          password: $('admin-password').value,
          deviceLabel: L('Espace Admin', 'Admin Portal', 'Panel de Admin'),
          ...(adminTurnstileToken ? { turnstileToken: adminTurnstileToken } : {})
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.code === 'TURNSTILE_REQUIRED') {
          await mountAdminTurnstileIfNeeded();
        } else if (adminWidgetByContainer.has('admin-turnstile-wrap') && window.turnstile) {
          try { window.turnstile.reset(adminWidgetByContainer.get('admin-turnstile-wrap')); } catch { /* ignoré */ }
          adminTurnstileToken = '';
        }
        throw new Error(translateApiError(data?.error) || L('Identifiants invalides.', 'Invalid credentials.', 'Credenciales no válidas.'));
      }

      candidateSession = {
        accessToken: data.accessToken,
        email: data.user?.email || '',
        role: data.user?.role || 'user'
      };
      saveSession(candidateSession);

      const me = await apiFetch('/api/admin/me');
      $('admin-password').value = '';
      adminTurnstileToken = '';
      await enterDashboard(me);
      showToast(L('Connecté à l’espace Administrateur ✓', 'Signed in to Admin Portal ✓', 'Sesión iniciada en el panel de Admin ✓'));
    } catch (err) {
      if (candidateSession) {
        await revokeSessionOnServer(candidateSession);
      }
      saveSession(null);
      showLoginScreen(translateApiError(err?.message) || L('Accès refusé.', 'Access denied.', 'Acceso denegado.'));
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-admin-forgot-toggle')?.addEventListener('click', () => {
    const panel = $('admin-forgot-panel');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      const em = $('admin-email')?.value?.trim();
      if (em && $('admin-forgot-email')) $('admin-forgot-email').value = em;
      mountAdminTurnstileIfNeeded('admin-forgot-turnstile-wrap', (tok) => { forgotTurnstileToken = tok; });
    }
  });

  $('admin-forgot-req-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('admin-forgot-err');
    const msgEl = $('admin-forgot-msg');
    const btn = $('btn-admin-forgot-send');
    errEl.classList.add('hidden');
    msgEl.classList.add('hidden');
    btn.disabled = true;
    try {
      const base = getApiBaseUrl();
      const resp = await fetch(`${base}/api/auth/forgot-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('admin-forgot-email').value.trim(),
          turnstileToken: forgotTurnstileToken || ''
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(translateApiError(data?.error) || L('Impossible d’envoyer le code.', 'Unable to send code.', 'No se pudo enviar el código.'));
      msgEl.textContent = translateApiError(data.message) || L('Code envoyé par e-mail (valable 15 minutes).', 'Code sent by email (valid for 15 minutes).', 'Código enviado por correo electrónico (válido 15 minutos).');
      msgEl.classList.remove('hidden');
      $('admin-forgot-reset-form')?.classList.remove('hidden');
    } catch (err) {
      errEl.textContent = translateApiError(err?.message) || L('Erreur lors de la demande.', 'Request failed.', 'Error durante la solicitud.');
      errEl.classList.remove('hidden');
      mountAdminTurnstileIfNeeded('admin-forgot-turnstile-wrap', (tok) => { forgotTurnstileToken = tok; });
    } finally {
      btn.disabled = false;
    }
  });

  $('admin-forgot-reset-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('admin-forgot-err');
    const msgEl = $('admin-forgot-msg');
    const btn = $('btn-admin-forgot-confirm');
    errEl.classList.add('hidden');
    btn.disabled = true;
    let candidateSession = null;
    try {
      const base = getApiBaseUrl();
      const resp = await fetch(`${base}/api/auth/reset-email`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('admin-forgot-email').value.trim(),
          code: $('admin-forgot-code').value.trim(),
          newPassword: $('admin-forgot-newpw').value,
          deviceLabel: L('Espace Admin', 'Admin Portal', 'Panel de Admin')
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(translateApiError(data?.error) || L('Impossible de réinitialiser le mot de passe.', 'Unable to reset password.', 'No se pudo restablecer la contraseña.'));
      candidateSession = {
        accessToken: data.accessToken,
        email: data.user?.email || '',
        role: data.user?.role || 'user'
      };
      saveSession(candidateSession);
      const me = await apiFetch('/api/admin/me');
      $('admin-forgot-newpw').value = '';
      $('admin-forgot-panel')?.classList.add('hidden');
      msgEl.classList.add('hidden');
      await enterDashboard(me);
      if (data.recoveryKey) {
        window.alert(L(
          `Mot de passe mis à jour.\n\nNouvelle clé de secours (notez-la en lieu sûr, elle remplace l’ancienne) :\n${data.recoveryKey}`,
          `Password updated.\n\nNew recovery key (save it safely, it replaces the previous one):\n${data.recoveryKey}`,
          `Contraseña actualizada.\n\nNueva clave de recuperación (guárdala en un lugar seguro, sustituye a la anterior):\n${data.recoveryKey}`
        ));
      }
      showToast(L('Mot de passe mis à jour & connecté ✓', 'Password updated & signed in ✓', 'Contraseña actualizada e inicio de sesión completado ✓'));
    } catch (err) {
      if (candidateSession) await revokeSessionOnServer(candidateSession);
      saveSession(null);
      errEl.textContent = translateApiError(err?.message) || L('Erreur lors de la réinitialisation.', 'Password reset failed.', 'Error al restablecer la contraseña.');
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-admin-logout').addEventListener('click', async () => {
    const prev = session;
    saveSession(null);
    $('admin-password').value = '';
    showLoginScreen();
    await revokeSessionOnServer(prev);
    showToast(L('Déconnecté (session révoquée) ✓', 'Signed out (session revoked) ✓', 'Sesión cerrada y revocada ✓'));
  });

  $('btn-refresh-stats').addEventListener('click', () => loadStats().then(() => showToast(L('Statistiques actualisées ✓', 'Statistics refreshed ✓', 'Estadísticas actualizadas ✓'))).catch((e) => showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'))));
  $('btn-refresh-inbox').addEventListener('click', () => loadInbox().then(() => showToast(L('Boîte actualisée ✓', 'Inbox refreshed ✓', 'Bandeja actualizada ✓'))).catch((e) => showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'))));
  $('btn-refresh-errors')?.addEventListener('click', () => loadClientErrors().then(() => showToast(L('Alertes actualisées ✓', 'Alerts refreshed ✓', 'Alertas actualizadas ✓'))).catch((e) => showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'))));
  $('btn-clear-errors')?.addEventListener('click', async () => {
    if (!window.confirm(L('Marquer toutes les alertes techniques comme résolues ?', 'Mark all technical alerts as resolved?', '¿Marcar todas las alertas técnicas como resueltas?'))) return;
    try {
      await apiFetch('/api/admin/errors', { method: 'DELETE' });
      await loadClientErrors();
      showToast(L('Toutes les alertes ont été effacées ✓', 'All alerts cleared ✓', 'Todas las alertas han sido borradas ✓'));
    } catch (e) {
      showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'));
    }
  });
  $('inbox-filter-status').addEventListener('change', () => loadInbox().catch((e) => showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'))));
  $('inbox-filter-cat').addEventListener('change', () => loadInbox().catch((e) => showToast(translateApiError(e?.message) || L('Erreur', 'Error', 'Error'))));

  ['ann-title', 'ann-version', 'ann-body'].forEach((id) => {
    $(id).addEventListener('input', updateAnnouncementPreview);
  });
  $('btn-ann-new').addEventListener('click', resetAnnouncementForm);
  $('btn-ann-reset').addEventListener('click', resetAnnouncementForm);
  $('ann-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = $('btn-ann-save');
    if (saveBtn.disabled) return;
    saveBtn.disabled = true;
    const editId = $('ann-edit-id').value.trim();
    const payload = {
      title: $('ann-title').value.trim(),
      versionLabel: $('ann-version').value.trim(),
      body: $('ann-body').value.trim(),
      status: $('ann-status').value
    };
    const msgBox = $('ann-status-msg');
    msgBox.classList.add('hidden');
    try {
      if (editId) {
        await apiFetch(`/api/admin/announcements/${encodeURIComponent(editId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        msgBox.textContent = L('Annonce mise à jour ✓', 'Announcement updated ✓', 'Anuncio actualizado ✓');
      } else {
        await apiFetch('/api/admin/announcements', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        msgBox.textContent = payload.status === 'published'
          ? L('Annonce publiée sur le site principal ✓', 'Announcement published on the main site ✓', 'Anuncio publicado en el sitio principal ✓')
          : L('Brouillon enregistré ✓', 'Draft saved ✓', 'Borrador guardado ✓');
      }
      msgBox.classList.remove('hidden');
      resetAnnouncementForm();
      await Promise.allSettled([loadAnnouncements(), loadStats()]);
    } catch (err) {
      showToast(translateApiError(err?.message) || L('Erreur lors de l’enregistrement.', 'Error while saving.', 'Error al guardar.'));
    } finally {
      saveBtn.disabled = false;
    }
  });

  ['bcast-subject', 'bcast-body'].forEach((id) => {
    $(id).addEventListener('input', updateBroadcastPreview);
  });

  let broadcastSending = false;
  const sendBroadcast = async (isTest) => {
    if (broadcastSending) return;
    const subject = $('bcast-subject').value.trim();
    const body = $('bcast-body').value.trim();
    if (!subject || !body) {
      showToast(L('Veuillez remplir l’objet et le contenu.', 'Please fill in both subject and body.', 'Rellena el asunto y el contenido.'));
      return;
    }
    const msgBox = $('bcast-status-msg');
    const testBtn = $('btn-bcast-test');
    const sendBtn = $('btn-bcast-send');
    msgBox.classList.add('hidden');
    broadcastSending = true;
    testBtn.disabled = true;
    sendBtn.disabled = true;
    try {
      const endpoint = isTest ? '/api/admin/broadcasts/test' : '/api/admin/broadcasts/send';
      const idemKey = `bcast_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: isTest ? {} : { 'X-Idempotency-Key': idemKey },
        body: JSON.stringify({ subject, body })
      });
      const resMsg = res.message ? translateApiError(res.message) : '';
      msgBox.textContent = resMsg || L('Envoi terminé ✓', 'Delivery complete ✓', 'Envío completado ✓');
      msgBox.classList.remove('hidden');
      showToast(resMsg || L('Terminé ✓', 'Done ✓', 'Completado ✓'));
      await loadBroadcasts();
    } catch (err) {
      showToast(translateApiError(err?.message) || L('Erreur d’envoi.', 'Sending failed.', 'Error de envío.'));
    } finally {
      broadcastSending = false;
      testBtn.disabled = false;
      sendBtn.disabled = false;
    }
  };

  $('btn-bcast-test').addEventListener('click', () => sendBroadcast(true));
  $('broadcast-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!window.confirm(L('Confirmer l’envoi de cet e-mail à tous les utilisateurs abonnés ?', 'Confirm sending this email to all subscribed users?', '¿Confirmar el envío de este correo a todos los usuarios suscritos?'))) return;
    await sendBroadcast(false);
  });

  // Tentative de reprise automatique de session admin via cookie HttpOnly (zéro jeton en sessionStorage — B03)
  session = loadSavedSessionMeta();
  if (session) {
    try {
      const ok = await refreshAdminTokenOnce();
      if (ok && session?.accessToken) {
        const me = await apiFetch('/api/admin/me');
        await enterDashboard(me);
        return;
      }
      saveSession(null);
    } catch {
      saveSession(null);
    }
  }
  showLoginScreen();
}

boot();
