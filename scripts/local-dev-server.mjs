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

function isBlockedPath(pathname) {
  const low = pathname.toLowerCase();
  return (
    low.startsWith('/worker/') ||
    low === '/worker' ||
    low.startsWith('/.git') ||
    low.startsWith('/.env') ||
    low.includes('/.dev.vars') ||
    low.startsWith('/scripts/') ||
    low.endsWith('.ps1') ||
    low.endsWith('.bat')
  );
}

function proxyToWorker(req, res) {
  const reqHeaders = { ...req.headers, host: `${API_HOST}:${API_PORT}` };
  delete reqHeaders.connection;
  delete reqHeaders['keep-alive'];
  delete reqHeaders['transfer-encoding'];

  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const bodyBuf = Buffer.concat(chunks);
    if (bodyBuf.length > 0) {
      reqHeaders['content-length'] = String(bodyBuf.length);
    } else {
      delete reqHeaders['content-length'];
    }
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
          const outBuf = Buffer.concat(resChunks);
          const outHeaders = { ...proxyRes.headers };
          delete outHeaders['transfer-encoding'];
          delete outHeaders.connection;
          delete outHeaders['keep-alive'];
          outHeaders['content-length'] = String(outBuf.length);
          res.writeHead(proxyRes.statusCode || 502, outHeaders);
          res.end(outBuf);
        });
      }
    );
    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: 'API Worker locale non démarrée sur le port 8787.' }));
    });
    if (bodyBuf.length > 0) proxyReq.write(bodyBuf);
    proxyReq.end();
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  let pathname = decodeURIComponent(url.pathname);

  if (pathname.startsWith('/api/') || pathname === '/health') {
    proxyToWorker(req, res);
    return;
  }

  if (pathname === '/admin') {
    res.writeHead(301, { Location: '/admin/' });
    res.end();
    return;
  }

  if (isBlockedPath(pathname)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  if (pathname.endsWith('/')) pathname += 'index.html';
  const rel = pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT, rel);

  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, st) => {
    if (err || !st.isFile()) {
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
