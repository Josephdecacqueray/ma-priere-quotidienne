/* =========================================================
   SERVEUR DE TEST LOCAL (SITE + /admin + PROXY API WORKER)
   - Zéro dépendance externe (Node.js pur)
   - Site principal : http://127.0.0.1:4173/
   - Espace Admin   : http://127.0.0.1:4173/admin/
   - Proxy transparent /api/* & /health -> Worker local (127.0.0.1:8787)
   - Bloque /worker/*, /.git, /.env, /.dev.vars (comme en production)
   ========================================================= */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PORT = Number(process.env.MPQ_PORT || 4173);
const HOST = process.env.MPQ_HOST || '127.0.0.1';
const API_HOST = process.env.MPQ_API_HOST || '127.0.0.1';
const API_PORT = Number(process.env.MPQ_API_PORT || 8787);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

const MAX_PROXY_BODY_BYTES = 10 * 1024 * 1024; // 10 Mo max

function isBlockedPath(pathname) {
  const low = pathname.toLowerCase();
  return (
    low.startsWith('/worker/') ||
    low === '/worker' ||
    low.startsWith('/.git') ||
    low.startsWith('/.github/') ||
    low === '/.github' ||
    low.startsWith('/.env') ||
    low.includes('/.dev.vars') ||
    low.startsWith('/scripts/') ||
    low === '/scripts' ||
    low.startsWith('/backups/') ||
    low === '/backups' ||
    low.startsWith('/tests/') ||
    low === '/tests' ||
    low === '/_headers' ||
    low === '/readme.md' ||
    low === '/audit_100_tracker.md' ||
    low === '/agents.md' ||
    low === '/recovery_guide.md' ||
    low === '/package.json' ||
    low === '/package-lock.json' ||
    low.startsWith('/playwright.') ||
    low.endsWith('.ps1') ||
    low.endsWith('.bat') ||
    low.endsWith('.mpqbak.enc')
  );
}

function proxyToWorker(req, res) {
  const reqHeaders = { ...req.headers, host: `${API_HOST}:${API_PORT}` };
  delete reqHeaders.connection;
  delete reqHeaders['keep-alive'];
  delete reqHeaders['transfer-encoding'];

  const chunks = [];
  let totalBytes = 0;
  let aborted = false;
  req.on('aborted', () => {
    aborted = true;
  });
  req.on('data', (c) => {
    if (aborted) return;
    totalBytes += c.length;
    if (totalBytes > MAX_PROXY_BODY_BYTES) {
      aborted = true;
      if (!res.headersSent) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      if (!res.writableEnded) res.end(JSON.stringify({ error: 'Payload too large' }));
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', () => {
    if (aborted || res.writableEnded) return;
    const bodyBuf = Buffer.concat(chunks);
    if (bodyBuf.length > 0) {
      reqHeaders['content-length'] = String(bodyBuf.length);
    } else {
      delete reqHeaders['content-length'];
    }

    const attemptProxy = (attempt) => {
      if (aborted || res.writableEnded) return;
      const proxyReq = http.request(
        {
          hostname: API_HOST,
          port: API_PORT,
          path: req.url,
          method: req.method,
          headers: reqHeaders
        },
        (proxyRes) => {
          const resChunks = [];
          proxyRes.on('data', (c) => resChunks.push(c));
          proxyRes.on('end', () => {
            if (aborted || res.writableEnded) return;
            const outBuf = Buffer.concat(resChunks);
            const outHeaders = { ...proxyRes.headers };
            delete outHeaders['transfer-encoding'];
            delete outHeaders.connection;
            delete outHeaders['keep-alive'];
            outHeaders['content-length'] = String(outBuf.length);
            if (!res.headersSent) {
              res.writeHead(proxyRes.statusCode || 502, outHeaders);
            }
            res.end(outBuf);
          });
        }
      );
      proxyReq.on('error', (err) => {
        if (aborted || res.writableEnded) return;
        const transient = err && (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET');
        if (transient && attempt < 2) {
          setTimeout(() => attemptProxy(attempt + 1), 150);
          return;
        }
        if (!res.headersSent) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        }
        res.end(JSON.stringify({ error: `API Worker locale non démarrée sur le port ${API_PORT}.` }));
      });
      if (bodyBuf.length > 0) proxyReq.write(bodyBuf);
      proxyReq.end();
    };

    attemptProxy(0);
  });
}

const server = http.createServer((req, res) => {
  const rawReqUrl = String(req.url || '/');
  if (rawReqUrl.startsWith('//')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }
  let url;
  let pathname;
  try {
    url = new URL(rawReqUrl, `http://${HOST}:${PORT}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (pathname.startsWith('/api/') || pathname === '/health') {
    proxyToWorker(req, res);
    return;
  }

  if (pathname === '/admin') {
    res.writeHead(301, { Location: `/admin/${url.search || ''}` });
    res.end();
    return;
  }

  // Normaliser et résoudre AVANT isBlockedPath pour empêcher tout contournement (ex. /css/../.env, //package.json, ..%5cworker%5c.dev.vars)
  const safeUrlPath = pathname.replace(/\\/g, '/');
  const targetPath = safeUrlPath.endsWith('/') ? `${safeUrlPath}index.html` : safeUrlPath;
  const rel = targetPath.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT, rel);

  if (fullPath !== ROOT && !fullPath.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const canonPosix = `/${path.relative(ROOT, fullPath).replace(/\\/g, '/')}`;
  if (isBlockedPath(canonPosix) || isBlockedPath(safeUrlPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  fs.stat(fullPath, (err, st) => {
    if (err || !st.isFile()) {
      const reqExt = path.extname(pathname).toLowerCase();
      const notFoundHtml = path.join(ROOT, '404.html');
      if ((!reqExt || reqExt === '.html') && fs.existsSync(notFoundHtml)) {
        res.writeHead(404, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff'
        });
        fs.createReadStream(notFoundHtml).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    const cacheCtrl = ext === '.html' || rel === 'sw.js' ? 'no-cache' : 'public, max-age=60';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': cacheCtrl,
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(fullPath).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`========================================================`);
  console.log(` Ma priere quotidienne — Serveur de test local pret !`);
  console.log(` Site principal : http://${HOST}:${PORT}/`);
  console.log(` Espace Admin   : http://${HOST}:${PORT}/admin/`);
  console.log(` Proxy API      : http://${API_HOST}:${API_PORT}`);
  console.log(`========================================================`);
});
