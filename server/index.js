import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DB_PATH,
  getFullState,
  getHealthStats,
  isValidState,
  saveFullState,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function serveStatic(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Frontend not built yet. Run "npm run build" or "npm run dev".');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
  });
  fs.createReadStream(filePath).pipe(res);
}

const PORT = Number(process.env.PORT || (process.env.API_ONLY ? 3001 : 3000));

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, getHealthStats());
  }

  if (urlPath === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, getFullState());
  }

  if (urlPath === '/api/state' && req.method === 'PUT') {
    try {
      const body = await readJsonBody(req);
      if (!isValidState(body)) {
        return sendJson(res, 400, { error: 'Invalid trip state payload' });
      }
      const saved = saveFullState(body);
      return sendJson(res, 200, saved);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid JSON' });
    }
  }

  if (urlPath === '/api/backup' && req.method === 'GET') {
    const state = getFullState();
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="friends-trip-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
    return res.end(JSON.stringify(state, null, 2));
  }

  if (urlPath === '/api/restore' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (!isValidState(body)) {
        return sendJson(res, 400, { error: 'Invalid backup file format' });
      }
      const saved = saveFullState(body);
      return sendJson(res, 200, saved);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid JSON backup' });
    }
  }

  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  const stats = getHealthStats();
  console.log(`[server] Friends Trip Expense Manager running on http://localhost:${PORT}`);
  console.log(`[server] SQLite3 (${stats.sqliteVersion}) connected: ${DB_PATH}`);
});
