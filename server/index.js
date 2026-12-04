import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildClearCookieHeader,
  buildSetCookieHeader,
  checkLoginRateLimit,
  clearFailedLogin,
  createSessionToken,
  getConfiguredPins,
  recordFailedLogin,
  verifyPin,
  verifySessionFromRequest,
} from './auth.js';
import {
  appendAuditEntry,
  DB_PATH,
  getAuditLog,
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

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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

function summarizeDiff(prev, next) {
  const parts = [];
  if (prev.transactions.length !== next.transactions.length) {
    const delta = next.transactions.length - prev.transactions.length;
    parts.push(delta > 0 ? `+${delta} payment(s)` : `${delta} payment(s)`);
  }
  if (prev.expenses.length !== next.expenses.length) {
    const delta = next.expenses.length - prev.expenses.length;
    parts.push(delta > 0 ? `+${delta} expense(s)` : `${delta} expense(s)`);
  }
  if ((prev.personalExpenses?.length ?? 0) !== (next.personalExpenses?.length ?? 0)) {
    const delta = (next.personalExpenses?.length ?? 0) - (prev.personalExpenses?.length ?? 0);
    parts.push(delta > 0 ? `+${delta} personal expense(s)` : `${delta} personal expense(s)`);
  }
  const prevTxSum = prev.transactions.reduce((s, t) => s + Number(t.amount || 0), 0);
  const nextTxSum = next.transactions.reduce((s, t) => s + Number(t.amount || 0), 0);
  if (prevTxSum !== nextTxSum) {
    parts.push(`Collections ₹${prevTxSum} → ₹${nextTxSum}`);
  }
  const prevExpSum = prev.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const nextExpSum = next.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  if (prevExpSum !== nextExpSum) {
    parts.push(`Expenses ₹${prevExpSum} → ₹${nextExpSum}`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Updated trip details or member names';
}

const PORT = Number(process.env.PORT || (process.env.API_ONLY ? 3001 : 3000));

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, getHealthStats());
  }

  if (urlPath === '/api/audit' && req.method === 'GET') {
    return sendJson(res, 200, { entries: getAuditLog(60) });
  }

  // Auth Endpoints
  if (urlPath === '/api/auth/me' && req.method === 'GET') {
    const session = verifySessionFromRequest(req);
    const pins = getConfiguredPins();
    return sendJson(res, 200, {
      authenticated: Boolean(session),
      manager: session?.manager ?? null,
      managerLabel: session?.label ?? null,
      saptarsiConfigured: pins.saptarsiConfigured,
      krisanuConfigured: pins.krisanuConfigured,
      pinsConfigured: pins.anyConfigured,
    });
  }

  if (urlPath === '/api/auth/login' && req.method === 'POST') {
    const ip = getClientIp(req);
    const limit = checkLoginRateLimit(ip);
    if (!limit.allowed) {
      return sendJson(res, 429, {
        error: `Too many failed attempts. Try again in ${limit.retryAfterSec}s.`,
      });
    }

    try {
      const body = await readJsonBody(req);
      const manager = body?.manager;
      const pin = body?.pin;
      const pins = getConfiguredPins();

      if (manager !== 'saptarsi' && manager !== 'krisanu') {
        return sendJson(res, 400, { error: 'Please select Saptarsi or Krisanu.' });
      }
      if (
        (manager === 'saptarsi' && !pins.saptarsiConfigured) ||
        (manager === 'krisanu' && !pins.krisanuConfigured)
      ) {
        return sendJson(res, 503, {
          error: `${manager === 'saptarsi' ? 'SAPTARSI_PIN' : 'KRISANU_PIN'} is not configured on the server environment yet.`,
        });
      }
      if (!verifyPin(manager, pin)) {
        recordFailedLogin(ip);
        return sendJson(res, 401, { error: 'Incorrect PIN. Please try again.' });
      }

      clearFailedLogin(ip);
      const token = createSessionToken(manager);
      const label = manager === 'saptarsi' ? 'Saptarsi' : 'Krisanu';
      return sendJson(
        res,
        200,
        { authenticated: true, manager, managerLabel: label },
        { 'Set-Cookie': buildSetCookieHeader(token, req) },
      );
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid login request' });
    }
  }

  if (urlPath === '/api/auth/logout' && req.method === 'POST') {
    return sendJson(
      res,
      200,
      { authenticated: false, manager: null, managerLabel: null },
      { 'Set-Cookie': buildClearCookieHeader(req) },
    );
  }

  // Read-only state & backup
  if (urlPath === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, getFullState());
  }

  if (urlPath === '/api/backup' && req.method === 'GET') {
    const state = getFullState();
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="friends-trip-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
    return res.end(JSON.stringify(state, null, 2));
  }

  // Protected mutations (ONLY Saptarsi or Krisanu)
  if (urlPath === '/api/state' && req.method === 'PUT') {
    const session = verifySessionFromRequest(req);
    if (!session) {
      return sendJson(res, 401, {
        error: 'Manager sign-in required (Only Saptarsi or Krisanu can modify data).',
      });
    }
    try {
      const body = await readJsonBody(req);
      if (!isValidState(body)) {
        return sendJson(res, 400, { error: 'Invalid trip state payload' });
      }
      const prev = getFullState();
      const saved = saveFullState({
        ...body,
        lastEditedBy: session.label,
      });
      appendAuditEntry(session.label, 'UPDATE_STATE', summarizeDiff(prev, saved), {
        txCount: saved.transactions.length,
        expCount: saved.expenses.length,
      });
      return sendJson(res, 200, saved);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid JSON' });
    }
  }

  if (urlPath === '/api/restore' && req.method === 'POST') {
    const session = verifySessionFromRequest(req);
    if (!session) {
      return sendJson(res, 401, {
        error: 'Manager sign-in required (Only Saptarsi or Krisanu can restore backups).',
      });
    }
    try {
      const body = await readJsonBody(req);
      if (!isValidState(body)) {
        return sendJson(res, 400, { error: 'Invalid backup file format' });
      }
      const saved = saveFullState({
        ...body,
        lastEditedBy: session.label,
      });
      appendAuditEntry(session.label, 'RESTORE_BACKUP', 'Restored trip data from JSON backup', {
        txCount: saved.transactions.length,
        expCount: saved.expenses.length,
      });
      return sendJson(res, 200, saved);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid JSON backup' });
    }
  }

  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  const stats = getHealthStats();
  const pins = getConfiguredPins();
  console.log(`[server] Friends Trip Expense Manager running on http://localhost:${PORT}`);
  console.log(`[server] SQLite3 (${stats.sqliteVersion}) connected: ${DB_PATH}`);
  console.log(
    `[server] Manager PINs configured: Saptarsi=${pins.saptarsiConfigured}, Krisanu=${pins.krisanuConfigured}`,
  );
});
