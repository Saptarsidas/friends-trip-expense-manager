import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env file if present (local .env or Render Secret File /etc/secrets/.env) without overriding env vars
export function loadLocalEnv() {
  const candidates = [path.join(ROOT_DIR, '.env'), '/etc/secrets/.env'];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!(key in process.env)) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore malformed .env
    }
  }
}

loadLocalEnv();

const SESSION_COOKIE = 'trip_mgr_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret() {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export function getConfiguredPins() {
  const saptarsi = (process.env.SAPTARSI_PIN ?? '').trim();
  const krisanu = (process.env.KRISANU_PIN ?? '').trim();
  return {
    saptarsi,
    krisanu,
    saptarsiConfigured: saptarsi.length > 0,
    krisanuConfigured: krisanu.length > 0,
    anyConfigured: saptarsi.length > 0 || krisanu.length > 0,
  };
}

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest();
}

export function verifyPin(manager, candidatePin) {
  if (typeof candidatePin !== 'string' || !candidatePin) return false;
  const pins = getConfiguredPins();
  const expected =
    manager === 'saptarsi'
      ? pins.saptarsi
      : manager === 'krisanu'
        ? pins.krisanu
        : '';
  if (!expected) return false;
  return crypto.timingSafeEqual(sha256(candidatePin.trim()), sha256(expected));
}

function signPayload(payloadB64) {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
}

export function createSessionToken(manager) {
  const label = manager === 'saptarsi' ? 'Saptarsi' : 'Krisanu';
  const payload = {
    manager,
    label,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function parseCookies(cookieHeader) {
  const map = new Map();
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    map.set(key, decodeURIComponent(val));
  }
  return map;
}

export function verifySessionFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.get(SESSION_COOKIE);
  if (!token) return null;

  const dot = token.indexOf('.');
  if (dot <= 0) return null;

  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = signPayload(payloadB64);

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !parsed ||
      (parsed.manager !== 'saptarsi' && parsed.manager !== 'krisanu') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      manager: parsed.manager,
      label: parsed.label,
    };
  } catch {
    return null;
  }
}

export function buildSetCookieHeader(token, req) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.socket?.encrypted);
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearCookieHeader(req) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.socket?.encrypted);
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

// Simple per-IP login attempt rate limiting
const attempts = new Map();
const MAX_ATTEMPTS = 6;
const LOCK_MS = 60 * 1000;

export function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry) return { allowed: true };
  if (entry.lockUntil && entry.lockUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.lockUntil - now) / 1000),
    };
  }
  if (entry.lockUntil && entry.lockUntil <= now) {
    attempts.delete(ip);
  }
  return { allowed: true };
}

export function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = attempts.get(ip) ?? { count: 0, lockUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockUntil = now + LOCK_MS;
  }
  attempts.set(ip, entry);
}

export function clearFailedLogin(ip) {
  attempts.delete(ip);
}
