/* =========================================================
   LOGIQUE ESPACE ADMINISTRATEUR PARALLÈLE (/admin) — 100 % DOM PUR
   - Authentification vérifiée côté serveur (/api/auth/login + /api/admin/me)
   - Module 1 : Statistiques temps réel (comptes, visiteurs du jour, courbe 14j)
   - Module 2 : Gestion des nouveautés (rédaction, prévisualisation, publication)
   - Module 3 : Boîte de réception Suggestions & Reproches (filtres, statut, réponse)
   - Module 4 : Envoi d'e-mail à tous les inscrits (test + campagne + désinscription)
   ========================================================= */

import { getApiBaseUrl, fetchServerConfig } from '../js/config.js';

const ADMIN_TOKEN_KEY = 'mpq_admin_session_v1';
const $ = (id) => document.getElementById(id);

let session = null; // { accessToken, refreshToken, email, role } — strictement isolé en sessionStorage
let activeTab = 'stats';
let toastTimer = null;
let activeRefreshPromise = null;
let turnstileScriptPromise = null;
let adminTurnstileToken = '';
let statsSeq = 0;
let announcementsSeq = 0;
let inboxSeq = 0;
let broadcastsSeq = 0;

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
    return new Date(ts).toLocaleDateString('fr-FR', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  } catch { return '—'; }
}

function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(ADMIN_TOKEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.accessToken) return parsed;
    }
  } catch { /* ignoré */ }
  return null;
}

let sessionEpoch = 0;

function saveSession(next) {
  session = next || null;
  if (!session) sessionEpoch += 1;
  try {
    if (session) sessionStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch { /* ignoré */ }
}

async function revokeSessionOnServer(sess) {
  if (!sess?.accessToken && !sess?.refreshToken) return;
  try {
    const base = getApiBaseUrl();
    const headers = { 'Content-Type': 'application/json' };
    if (sess.accessToken) headers.Authorization = `Bearer ${sess.accessToken}`;
    await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ refreshToken: sess.refreshToken || '' })
    });
  } catch { /* ignoré si hors ligne */ }
}

async function refreshAdminTokenOnce() {
  if (activeRefreshPromise) return activeRefreshPromise;
  if (!session?.refreshToken) return false;
  const epochAtStart = sessionEpoch;
  const base = getApiBaseUrl();
  activeRefreshPromise = fetch(`${base}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken, deviceLabel: 'Espace Admin' })
  })
    .then(async (r) => {
      if (!r.ok || epochAtStart !== sessionEpoch || !session) return false;
      const refData = await r.json().catch(() => null);
      if (!refData?.accessToken || epochAtStart !== sessionEpoch || !session) return false;
      saveSession({
        ...session,
        accessToken: refData.accessToken,
        refreshToken: refData.refreshToken || session.refreshToken
      });
      return true;
    })
    .catch(() => false)
    .finally(() => {
      activeRefreshPromise = null;
    });
  return activeRefreshPromise;
}

async function apiFetch(path, options = {}) {
  const base = getApiBaseUrl();
  const headers = new Headers(options.headers || {});
  if (session?.accessToken) headers.set('Authorization', `Bearer ${session.accessToken}`);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let resp = await fetch(`${base}${path}`, { ...options, headers });

  if (resp.status === 401 && session?.refreshToken) {
    const refreshed = await refreshAdminTokenOnce();
    if (refreshed && session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
      resp = await fetch(`${base}${path}`, { ...options, headers });
    }
  }

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if ((resp.status === 401 || resp.status === 403) && path !== '/api/admin/me') {
      saveSession(null);
      showLoginScreen(data?.error || 'Votre session administrateur a expiré. Veuillez vous reconnecter.');
    }
    const err = new Error(data?.error || `Erreur HTTP ${resp.status}`);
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
        reject(new Error('Turnstile load failed'));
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
    callback: (tok) => assignTok(tok || ''),
    'expired-callback': () => assignTok('')
  });
  adminWidgetByContainer.set(containerId, wid);
}

function renderFormattedBlocks(container, text) {
  const blocks = String(text || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (!blocks.length) {
    container.appendChild(el('p', 'muted', 'Commencez à rédiger pour voir l’aperçu…'));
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
  svg.setAttribute('aria-label', 'Courbe des visiteurs et visites sur 14 jours');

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
  $('stats-updated-at').textContent = `Mis à jour : ${formatDate(data.generatedAt)}`;
  $('kpi-users-total').textContent = String(data.accounts.total);
  $('kpi-users-sub').textContent = `+${data.accounts.newToday} aujourd’hui · +${data.accounts.newLast7Days} (7 j) · +${data.accounts.newLast30Days} (30 j)`;
  $('kpi-visitors-today').textContent = String(data.visitors.todayUnique);
  $('kpi-views-today').textContent = `${data.visitors.todayPageViews} visites totales aujourd’hui (${data.visitors.todayIso})`;
  $('kpi-inbox-unread').textContent = String(data.inbox.unread);
  $('kpi-inbox-total').textContent = `${data.inbox.total} au total · ${data.inbox.handled} traités`;
  $('kpi-users-subscribed').textContent = String(data.accounts.subscribed);
  $('kpi-ann-published').textContent = `${data.announcements.published} nouveauté(s) publiée(s)`;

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
  ['Adresse e-mail', 'Rôle', 'E-mail vérifié', 'Actualités', 'Inscription'].forEach((h) => hr.appendChild(el('th', '', h)));
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const u of data.recentUsers || []) {
    const tr = document.createElement('tr');
    tr.appendChild(el('td', '', u.email));
    tr.appendChild(el('td', '', u.role));
    const tdV = document.createElement('td');
    tdV.appendChild(el('span', `pill ${u.emailVerified ? 'pill-green' : 'pill-muted'}`, u.emailVerified ? 'Confirmé' : 'En attente'));
    tr.appendChild(tdV);
    const tdM = document.createElement('td');
    tdM.appendChild(el('span', `pill ${u.marketingOptOut ? 'pill-red' : 'pill-blue'}`, u.marketingOptOut ? 'Désinscrit' : 'Abonné'));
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
  const title = $('ann-title').value.trim() || 'Titre de votre annonce';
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
  $('ann-form-heading').textContent = 'Rédiger une annonce';
  $('btn-ann-save').textContent = 'Enregistrer & Publier';
  updateAnnouncementPreview();
}

async function loadAnnouncements() {
  const seq = ++announcementsSeq;
  const data = await apiFetch('/api/admin/announcements');
  if (seq !== announcementsSeq) return;
  const wrap = $('ann-list-wrap');
  wrap.replaceChildren();
  if (!data.items?.length) {
    wrap.appendChild(el('p', 'muted', 'Aucune annonce créée pour le moment.'));
    return;
  }
  for (const ann of data.items) {
    const card = el('div', 'item-card');
    const head = el('div', 'item-card-head');
    const left = el('div', 'item-meta');
    const pillCls = ann.status === 'published' ? 'pill-green' : ann.status === 'draft' ? 'pill-blue' : 'pill-muted';
    const statusLbl = ann.status === 'published' ? 'Publiée' : ann.status === 'draft' ? 'Brouillon' : 'Archivée';
    left.appendChild(el('span', `pill ${pillCls}`, statusLbl));
    if (ann.versionLabel) left.appendChild(el('span', 'pill pill-muted', ann.versionLabel));
    left.appendChild(el('strong', '', ann.title));
    left.appendChild(el('span', '', formatDate(ann.publishedAt || ann.updatedAt)));

    const actions = el('div', 'btn-row');
    const editBtn = el('button', 'btn-outline btn-sm', 'Modifier');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => {
      $('ann-edit-id').value = ann.id;
      $('ann-title').value = ann.title;
      $('ann-version').value = ann.versionLabel || '';
      $('ann-body').value = ann.body;
      $('ann-status').value = ann.status;
      $('ann-form-heading').textContent = 'Modifier l’annonce';
      $('btn-ann-save').textContent = 'Mettre à jour';
      updateAnnouncementPreview();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const delBtn = el('button', 'btn-danger btn-sm', 'Supprimer');
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(`Supprimer définitivement l’annonce « ${ann.title} » ?`)) return;
      delBtn.disabled = true;
      try {
        await apiFetch(`/api/admin/announcements/${encodeURIComponent(ann.id)}`, { method: 'DELETE' });
        showToast('Annonce supprimée');
        await Promise.allSettled([loadAnnouncements(), loadStats()]);
      } catch (err) {
        showToast(err?.message || 'Erreur lors de la suppression.');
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
    wrap.appendChild(el('div', 'admin-card', 'Aucun message dans cette vue.'));
    return;
  }

  const catLabels = { bug: 'Bug', suggestion: 'Suggestion', other: 'Remarque / Reproche' };
  for (const item of data.items) {
    const isUnread = item.adminStatus === 'unread';
    const card = el('article', `item-card${isUnread ? ' is-unread' : ''}`);
    const head = el('div', 'item-card-head');
    const meta = el('div', 'item-meta');
    meta.appendChild(el('span', `pill ${item.category === 'bug' ? 'pill-red' : 'pill-blue'}`, catLabels[item.category] || item.category));
    meta.appendChild(el('span', `pill ${item.adminStatus === 'handled' ? 'pill-green' : 'pill-muted'}`, item.adminStatus === 'handled' ? 'Traité' : 'Non lu'));
    meta.appendChild(el('span', '', formatDate(item.createdAt)));
    if (item.replyContact) {
      meta.appendChild(el('strong', '', `Contact : ${item.replyContact}`));
    }

    const actions = el('div', 'btn-row');
    const cleanReplyEmail = String(item.replyContact || '').trim();
    if (/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(cleanReplyEmail) && !/[?&#\r\n]/.test(cleanReplyEmail)) {
      const mailLink = el('a', 'btn-outline btn-sm', 'Répondre');
      mailLink.href = `mailto:${encodeURIComponent(cleanReplyEmail)}?subject=${encodeURIComponent('Re : Ma prière quotidienne')}`;
      actions.appendChild(mailLink);
    }
    const toggleBtn = el('button', 'btn-outline btn-sm', item.adminStatus === 'handled' ? 'Marquer non lu' : 'Marquer traité');
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', async () => {
      toggleBtn.disabled = true;
      try {
        const next = item.adminStatus === 'handled' ? 'unread' : 'handled';
        await apiFetch(`/api/admin/feedback/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ adminStatus: next })
        });
        showToast(next === 'handled' ? 'Message marqué comme traité ✓' : 'Message remis en non lu');
        await Promise.allSettled([loadInbox(), loadStats()]);
      } catch (err) {
        showToast(err?.message || 'Erreur de mise à jour.');
      } finally {
        toggleBtn.disabled = false;
      }
    });

    const delBtn = el('button', 'btn-danger btn-sm', 'Supprimer');
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm('Supprimer définitivement ce message ?')) return;
      delBtn.disabled = true;
      try {
        await apiFetch(`/api/admin/feedback/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        showToast('Message supprimé');
        await Promise.allSettled([loadInbox(), loadStats()]);
      } catch (err) {
        showToast(err?.message || 'Erreur lors de la suppression.');
      } finally {
        delBtn.disabled = false;
      }
    });

    actions.append(toggleBtn, delBtn);
    head.append(meta, actions);
    card.appendChild(head);
    card.appendChild(el('p', 'item-message', item.message));
    if (item.appContext) {
      card.appendChild(el('span', 'muted small-note', `Contexte technique : ${item.appContext}`));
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
  box.appendChild(el('div', 'email-preview-banner', 'Ma prière quotidienne'));
  box.appendChild(el('h3', '', $('bcast-subject').value.trim() || 'Objet de votre e-mail'));
  renderFormattedBlocks(box, $('bcast-body').value.trim());
  const foot = el('div', 'email-preview-footer', 'Vous recevez cet e-mail car vous avez un compte sur Ma prière quotidienne · Se désinscrire en 1 clic');
  box.appendChild(foot);
}

async function loadBroadcasts() {
  const seq = ++broadcastsSeq;
  const [me, data] = await Promise.all([apiFetch('/api/admin/me'), apiFetch('/api/admin/broadcasts')]);
  if (seq !== broadcastsSeq) return;
  const relayTxt = me.emailRelay?.configured
    ? `Relais actif : ${me.emailRelay.provider.toUpperCase()}`
    : 'Mode simulation locale (ajoutez EMAIL_RELAY_KEY dans worker/.dev.vars pour un envoi SMTP réel)';
  $('broadcast-meta-line').textContent = `${data.eligibleRecipients} utilisateur(s) abonné(s) éligible(s) · ${relayTxt}`;

  const wrap = $('bcast-history-wrap');
  if (!data.items?.length) {
    wrap.replaceChildren(el('p', 'muted', 'Aucun envoi effectué pour le moment.'));
    return;
  }
  const tbl = el('table', 'admin-table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  ['Date', 'Type', 'Objet', 'Envoyés', 'Fournisseur'].forEach((h) => hr.appendChild(el('th', '', h)));
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const b of data.items) {
    const tr = document.createElement('tr');
    tr.appendChild(el('td', '', formatDate(b.createdAt)));
    const tdT = document.createElement('td');
    tdT.appendChild(el('span', `pill ${b.isTest ? 'pill-muted' : 'pill-green'}`, b.isTest ? 'Test' : 'Campagne'));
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
   NAVIGATION & INITIALISATION
   ========================================================= */
function switchAdminTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.admin-tab').forEach((b) => {
    const act = b.dataset.adminTab === tab;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });
  document.querySelectorAll('[data-admin-panel]').forEach((p) => {
    p.classList.toggle('hidden', p.dataset.adminPanel !== tab);
  });
  const onTabErr = (err) => showToast(err?.message || 'Erreur de chargement.');
  if (tab === 'stats') loadStats().catch(onTabErr);
  else if (tab === 'announcements') loadAnnouncements().catch(onTabErr);
  else if (tab === 'inbox') loadInbox().catch(onTabErr);
  else if (tab === 'broadcast') loadBroadcasts().catch(onTabErr);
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
  await Promise.allSettled([loadStats(), loadAnnouncements(), loadInbox(), loadBroadcasts()]);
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
  document.querySelectorAll('.admin-tab').forEach((b) => {
    b.addEventListener('click', () => switchAdminTab(b.dataset.adminTab));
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('admin-email').value.trim(),
          password: $('admin-password').value,
          deviceLabel: 'Espace Admin',
          ...(adminTurnstileToken ? { turnstileToken: adminTurnstileToken } : {})
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.code === 'TURNSTILE_REQUIRED') {
          await mountAdminTurnstileIfNeeded();
        }
        throw new Error(data?.error || 'Identifiants invalides.');
      }

      candidateSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        email: data.user?.email || '',
        role: data.user?.role || 'user'
      };
      saveSession(candidateSession);

      const me = await apiFetch('/api/admin/me');
      $('admin-password').value = '';
      adminTurnstileToken = '';
      await enterDashboard(me);
      showToast('Connecté à l’espace Administrateur ✓');
    } catch (err) {
      if (candidateSession) {
        await revokeSessionOnServer(candidateSession);
      }
      saveSession(null);
      showLoginScreen(err?.message || 'Accès refusé.');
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
      if (!resp.ok) throw new Error(data?.error || 'Impossible d’envoyer le code.');
      msgEl.textContent = data.message || 'Code envoyé par e-mail (valable 15 minutes).';
      msgEl.classList.remove('hidden');
      $('admin-forgot-reset-form')?.classList.remove('hidden');
    } catch (err) {
      errEl.textContent = err?.message || 'Erreur lors de la demande.';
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: $('admin-forgot-email').value.trim(),
          code: $('admin-forgot-code').value.trim(),
          newPassword: $('admin-forgot-newpw').value,
          deviceLabel: 'Espace Admin'
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Impossible de réinitialiser le mot de passe.');
      candidateSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        email: data.user?.email || '',
        role: data.user?.role || 'user'
      };
      saveSession(candidateSession);
      const me = await apiFetch('/api/admin/me');
      $('admin-forgot-newpw').value = '';
      $('admin-forgot-panel')?.classList.add('hidden');
      msgEl.classList.add('hidden');
      await enterDashboard(me);
      showToast('Mot de passe mis à jour & connecté ✓');
    } catch (err) {
      if (candidateSession) await revokeSessionOnServer(candidateSession);
      saveSession(null);
      errEl.textContent = err?.message || 'Erreur lors de la réinitialisation.';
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
    showToast('Déconnecté (session révoquée) ✓');
  });

  $('btn-refresh-stats').addEventListener('click', () => loadStats().then(() => showToast('Statistiques actualisées ✓')).catch((e) => showToast(e?.message || 'Erreur')));
  $('btn-refresh-inbox').addEventListener('click', () => loadInbox().then(() => showToast('Boîte actualisée ✓')).catch((e) => showToast(e?.message || 'Erreur')));
  $('inbox-filter-status').addEventListener('change', () => loadInbox().catch((e) => showToast(e?.message || 'Erreur')));
  $('inbox-filter-cat').addEventListener('change', () => loadInbox().catch((e) => showToast(e?.message || 'Erreur')));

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
        msgBox.textContent = 'Annonce mise à jour ✓';
      } else {
        await apiFetch('/api/admin/announcements', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        msgBox.textContent = payload.status === 'published'
          ? 'Annonce publiée sur le site principal ✓'
          : 'Brouillon enregistré ✓';
      }
      msgBox.classList.remove('hidden');
      resetAnnouncementForm();
      await Promise.allSettled([loadAnnouncements(), loadStats()]);
    } catch (err) {
      showToast(err?.message || 'Erreur lors de l’enregistrement.');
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
      showToast('Veuillez remplir l’objet et le contenu.');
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
      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ subject, body })
      });
      msgBox.textContent = res.message || 'Envoi terminé ✓';
      msgBox.classList.remove('hidden');
      showToast(res.message || 'Terminé ✓');
      await loadBroadcasts();
    } catch (err) {
      showToast(err?.message || 'Erreur d’envoi.');
    } finally {
      broadcastSending = false;
      testBtn.disabled = false;
      sendBtn.disabled = false;
    }
  };

  $('btn-bcast-test').addEventListener('click', () => sendBroadcast(true));
  $('broadcast-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!window.confirm('Confirmer l’envoi de cet e-mail à tous les utilisateurs abonnés ?')) return;
    await sendBroadcast(false);
  });

  // Tentative de reprise automatique de session admin existante
  session = loadSavedSession();
  if (session?.accessToken) {
    try {
      const me = await apiFetch('/api/admin/me');
      await enterDashboard(me);
      return;
    } catch {
      saveSession(null);
    }
  }
  showLoginScreen();
}

boot();
