const CACHE_NAME = 'ma-priere-v22-5';

// App Shell léger au démarrage ('./' sert l'HTML racine sans redirection 308 sur Cloudflare Pages ni GitHub Pages)
const PRECACHE_URLS = [
  './',
  './manifest.webmanifest',
  './img/vierge-en-priere.webp',
  './css/styles.css',
  './js/theme-init.js',
  './js/app.js',
  './js/audio-prefs.js',
  './js/config.js',
  './js/auth.js',
  './js/db.js',
  './js/dialogs.js',
  './js/formatter.js',
  './js/ics.js',
  './js/liturgy.js',
  './js/pdf-viewer.js',
  './js/push.js',
  './js/rosary.js',
  './js/sync.js',
  './js/account-ui.js',
  './js/drive-sync.js',
  './js/feedback.js',
  './js/la-priere.js',
  './js/modules/meditation-companion.js',
  './js/modules/bible.js',
  './js/modules/app-icons.js',
  './js/modules/cache-utils.js',
  './js/modules/breviary.js',
  './js/modules/breviary-tutoiement.js',
  './js/modules/catechism.js',
  './js/modules/chant-glyphs.js',
  './js/modules/chant-audio-svg.js',
  './js/modules/chants.js',
  './js/modules/imitation.js',
  './js/modules/missal-library.js',
  './js/modules/missal-continuous.js',
  './js/modules/missal-paper-mode.js',
  './data/ordinaire/ordo-1970.json',
  './data/missel-complet/items/ordo.json',
  './data/chants/gregorian/psalm-tones.json',
  './js/modules/summa.js',
  './data/missel-complet/index.json',
  './js/collapsible-ui.js',
  './js/bookmarks.js',
  './js/i18n.js',
  './js/i18n-fr.js',
  './js/i18n-en.js',
  './js/i18n-es.js',
  './js/static-page-i18n.js',
  './js/ios-settings.js',
  './js/announcements.js',
  './js/global-search.js',
  './js/prayer-pdf.js',
  './js/prayer-share.js',
  './js/missal.js',
  './js/modules.js',
  './js/personalization.js',
  './js/classic-prayers.js',
  './data/recueil/saints-prayers.json',
  './js/tour.js',
  './js/timer.js',
  './icons/favicon-64.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-192-maskable.png'
];

// Ressources lourdes (lecteur PDF + 66 textes + 10 guides) précachées silencieusement après load/idle
const OFFLINE_EXTRA_ASSETS = [
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './data/la-priere/index.json',
  './data/la-priere/guides.json',
  './data/search/core.json'
];

let corpusPrecacheRunning = false;

self.addEventListener('install', (event) => {
  // Ne pas appeler skipWaiting() aveuglément : laisse la bannière de mise à jour (SKIP_WAITING) éviter tout décalage de version en cours de session
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && !k.startsWith('ma-priere-missal-offline-'))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function broadcastToClients(msg) {
  const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clientsList) {
    client.postMessage(msg);
  }
}

async function computeCorpusStatus() {
  const cache = await caches.open(CACHE_NAME);
  const idxResp = await cache.match('./data/la-priere/index.json');
  if (!idxResp) {
    return { ready: false, cached: 0, total: 68 };
  }
  try {
    const idx = await idxResp.clone().json();
    const urls = [
      ...OFFLINE_EXTRA_ASSETS,
      ...(idx.texts || []).map((t) => `./data/la-priere/texts/${encodeURIComponent(t.id)}.json`)
    ];
    let cached = 0;
    for (const u of urls) {
      if (await cache.match(u)) cached += 1;
    }
    return {
      ready: cached >= urls.length && urls.length > 0,
      cached,
      total: urls.length,
      textsCount: (idx.texts || []).length,
      guidesCount: (idx.guides || []).length
    };
  } catch {
    return { ready: false, cached: 0, total: 68 };
  }
}

async function precacheOfflineCorpus() {
  if (corpusPrecacheRunning) return;
  corpusPrecacheRunning = true;
  try {
    const cache = await caches.open(CACHE_NAME);

    // 1. Récupérer index.json pour connaître l'ensemble des 66 textes
    let idxResp = await cache.match('./data/la-priere/index.json');
    if (!idxResp) {
      const fetched = await fetch('./data/la-priere/index.json');
      if (fetched && fetched.ok) {
        await cache.put('./data/la-priere/index.json', fetched.clone());
        idxResp = fetched;
      }
    }
    if (!idxResp) {
      await broadcastToClients({ type: 'OFFLINE_CORPUS_STATUS', ready: false, cached: 0, total: 68 });
      return;
    }

    const idx = await idxResp.clone().json();
    const nowDate = new Date();
    const curYear = nowDate.getFullYear();
    const yearsToCache = [];
    if (curYear >= 2025 && curYear <= 2035) yearsToCache.push(curYear);
    // En décembre, précharger aussi l'année suivante pour éviter toute rupture hors-ligne au 1er janvier
    if (nowDate.getMonth() === 11 && curYear + 1 <= 2035) yearsToCache.push(curYear + 1);
    const missalYearUrl = yearsToCache.flatMap((y) => [
      `./data/missel-1962/cal/${y}.json`,
      `./data/ordinaire/cal/${y}.json`
    ]);
    // Index légers uniquement (les 4,5 Mo d'index polyphonie sont mis en cache à la demande lors de la visite de Chants)
    const optionalModuleIndexes = [
      './data/bible/index.json',
      './data/imitation/index.json',
      './data/cec/index.json',
      './data/summa/index.json',
      './data/chants/gregorian/index.json'
    ];
    const allUrls = [
      ...OFFLINE_EXTRA_ASSETS,
      ...missalYearUrl,
      ...optionalModuleIndexes,
      ...(idx.texts || []).map((t) => `./data/la-priere/texts/${encodeURIComponent(t.id)}.json`)
    ];

    const missing = [];
    for (const u of allUrls) {
      if (!(await cache.match(u))) {
        missing.push(u);
      }
    }

    // Téléchargement doux par petits lots de 6 pour ne jamais saturer le réseau/CPU mobile
    const batchSize = 6;
    for (let i = 0; i < missing.length; i += batchSize) {
      const slice = missing.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (u) => {
          try {
            const resp = await fetch(u);
            if (resp && resp.ok) {
              await cache.put(u, resp);
            }
          } catch {
            // Hors-ligne en cours de téléchargement : repris au prochain retour en ligne
          }
        })
      );
    }

    const status = await computeCorpusStatus();
    await broadcastToClients({ type: 'OFFLINE_CORPUS_STATUS', ...status });
  } catch {
    // Ignoré si hors-ligne
  } finally {
    corpusPrecacheRunning = false;
  }
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'PRECACHE_OFFLINE_CORPUS') {
    event.waitUntil(precacheOfflineCorpus());
  } else if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        for (const rawUrl of data.urls.slice(0, 150)) {
          try {
            const parsed = new URL(String(rawUrl || ''), self.location.origin);
            if (parsed.origin !== self.location.origin) continue;
            if (!/^\/(?:data|js|css|img|icons|vendor)\//.test(parsed.pathname)) continue;
            const hit = await cache.match(parsed.href);
            if (!hit) {
              const resp = await fetch(parsed.href);
              if (resp && resp.ok && resp.type === 'basic') await cache.put(parsed.href, resp.clone());
            }
          } catch {
            // Hors-ligne
          }
        }
      })()
    );
  } else if (data.type === 'GET_OFFLINE_CORPUS_STATUS') {
    event.waitUntil(
      computeCorpusStatus().then((status) => {
        if (event.source && 'postMessage' in event.source) {
          event.source.postMessage({ type: 'OFFLINE_CORPUS_STATUS', ...status });
        } else {
          return broadcastToClients({ type: 'OFFLINE_CORPUS_STATUS', ...status });
        }
        return undefined;
      })
    );
  }
});

function cleanRedirectedResponse(resp) {
  if (!resp || !resp.redirected) return resp;
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: new Headers(resp.headers)
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Ne jamais intercepter ni mettre en cache les appels API, santé, admin (y compris sous sous-chemin GitHub Pages) ou externes
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  const relPath = url.pathname.startsWith(scopePath)
    ? `/${url.pathname.slice(scopePath.length)}`
    : url.pathname;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/health' ||
    url.pathname === '/admin' ||
    url.pathname.startsWith('/admin/') ||
    relPath === '/admin' ||
    relPath.startsWith('/admin/')
  ) return;

  if (req.mode === 'navigate') {
    const isRootShell =
      url.pathname === scopePath ||
      url.pathname === scopePath.replace(/\/$/, '') ||
      url.pathname === `${scopePath}index.html` ||
      url.pathname === `${scopePath}index`;

    // Pages autonomes (privacy.html / privacy, terms.html / terms, 404.html) : réseau normal (suit les 308 proprement) + cache hors-ligne dédié
    if (!isRootShell) {
      event.respondWith(
        fetch(req.url, { redirect: 'follow' })
          .then((rawResp) => {
            const resp = cleanRedirectedResponse(rawResp);
            if (resp && resp.ok && (resp.headers.get('Content-Type') || '').includes('text/html')) {
              const copy = resp.clone();
              event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req.url, copy)));
            }
            return resp;
          })
          .catch(() => caches.match(req.url).then((m) => m || new Response('Page indisponible hors connexion.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          })))
      );
      return;
    }

    event.respondWith(
      caches.match('./').then((cached) => {
        const safeCached = cleanRedirectedResponse(cached);
        const networkFetch = fetch(req.url, { redirect: 'follow' }).then((rawResp) => {
          const resp = cleanRedirectedResponse(rawResp);
          if (resp && resp.ok && (resp.headers.get('Content-Type') || '').includes('text/html')) {
            const copy = resp.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('./', copy)));
          }
          return resp;
        }).catch(() => safeCached || caches.match('./').then((m) => m || new Response('Application hors connexion.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })));
        if (safeCached) {
          event.waitUntil(networkFetch.catch(() => {}));
          return safeCached;
        }
        return networkFetch;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const ctype = (resp.headers.get('Content-Type') || '').toLowerCase();
          const expectsJson = url.pathname.endsWith('.json') || url.pathname.endsWith('.webmanifest');
          const expectsJs = url.pathname.endsWith('.js') || url.pathname.endsWith('.mjs');
          const expectsCss = url.pathname.endsWith('.css');
          // Empêche la mise en cache d'un fallback HTML SPA sous une clé .json/.js/.css
          const validMime =
            (!expectsJson || ctype.includes('json')) &&
            (!expectsJs || ctype.includes('javascript') || ctype.includes('ecmascript')) &&
            (!expectsCss || ctype.includes('text/css'));
          if (validMime) {
            const copy = resp.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)));
          }
        }
        return resp;
      }).catch(() => new Response('Ressource indisponible hors connexion.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      }));
    })
  );
});

/* Notifications Web Push iOS & Android */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Ma prière quotidienne',
    body: 'Moment de prière pour votre neuvaine.',
    url: './'
  };
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/favicon-64.png',
      tag: payload.tag || 'ma-priere-push',
      data: { url: payload.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTargetUrl = String(event.notification.data?.url || './');
  let safeTargetUrl = './';
  let parsedOpen = '';
  let parsedId = '';
  try {
    const u = new URL(rawTargetUrl, self.location.origin);
    if (u.origin === self.location.origin) {
      safeTargetUrl = u.href;
      parsedOpen = (u.searchParams.get('open') || '').trim();
      parsedId = (u.searchParams.get('id') || '').trim();
    }
  } catch {
    safeTargetUrl = './';
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'OPEN_DEEP_LINK',
            open: parsedOpen,
            id: parsedId,
            url: safeTargetUrl
          });
          return client;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(safeTargetUrl);
      return undefined;
    })
  );
});
