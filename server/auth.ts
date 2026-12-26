import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

// Pre-computed salted scrypt hash for the single private hub account.
// Plaintext password is never stored in frontend or backend code.
const DEFAULT_USERNAME = 'Lenovo';
const DEFAULT_SALT = 'f317febfcf878714cf822edc6a427b4e';
const DEFAULT_HASH_HEX =
  'e330aa0b247e4f9c4d10f378c52b3b6abf8725bac1919a176a604371290193512dec814137f7b8b8e3c2d9ccca1efda343428f7c1c8a57587db8c98c70a3162c';

const MEDIA_SIGNING_KEY = process.env.SESSION_SECRET
  ? Buffer.from(process.env.SESSION_SECRET, 'utf8')
  : crypto.randomBytes(32);

interface SessionRecord {
  username: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, SessionRecord>();

interface LoginAttempt {
  count: number;
  resetAt: number;
}
const failedAttempts = new Map<string, LoginAttempt>();
const MAX_FAILED_ATTEMPTS = 12;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

function getExpectedUsername(): string {
  return process.env.HUB_USERNAME?.trim() || DEFAULT_USERNAME;
}

const HEX_128_RE = /^[0-9a-fA-F]{128}$/;
let cachedOverride: { raw: string; salt: string; hashHex: string } | null = null;

function getExpectedSaltAndHash(): { salt: string; hashHex: string } {
  const envHash = process.env.HUB_PASSWORD_HASH?.trim() || '';
  const envSalt = process.env.HUB_PASSWORD_SALT?.trim() || '';
  if (HEX_128_RE.test(envHash) && envSalt.length >= 16) {
    return { salt: envSalt, hashHex: envHash };
  }
  // If a plain secret string was entered into HUB_PASSWORD_HASH instead of a pre-computed hex hash,
  // derive a salted scrypt hash in memory so authentication remains hashed and functional.
  if (envHash.length > 0) {
    if (!cachedOverride || cachedOverride.raw !== envHash) {
      const runtimeSalt = crypto.randomBytes(16).toString('hex');
      const runtimeHash = crypto.scryptSync(envHash, runtimeSalt, 64).toString('hex');
      cachedOverride = { raw: envHash, salt: runtimeSalt, hashHex: runtimeHash };
    }
    return { salt: cachedOverride.salt, hashHex: cachedOverride.hashHex };
  }
  return { salt: DEFAULT_SALT, hashHex: DEFAULT_HASH_HEX };
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isRateLimited(ip: string): { limited: boolean; retryAfterSec: number } {
  const entry = failedAttempts.get(ip);
  if (!entry) return { limited: false, retryAfterSec: 0 };
  const now = Date.now();
  if (now >= entry.resetAt) {
    failedAttempts.delete(ip);
    return { limited: false, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return { limited: true, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { limited: false, retryAfterSec: 0 };
}

export function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedAttempts(ip: string): void {
  failedAttempts.delete(ip);
}

export function verifyCredentials(username: string, password: string): boolean {
  if (typeof username !== 'string' || typeof password !== 'string') return false;
  const expectedUser = getExpectedUsername();
  const { salt, hashHex } = getExpectedSaltAndHash();

  const userOk = safeEqualText(username.trim(), expectedUser);
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  const passOk = crypto.timingSafeEqual(derived, expectedBuf);
  return userOk && passOk;
}

export function createSession(username: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  sessions.set(token, { username, createdAt: now, expiresAt });
  return { token, expiresAt };
}

export function getSession(token: string | undefined): SessionRecord | null {
  if (!token) return null;
  const rec = sessions.get(token);
  if (!rec) return null;
  if (Date.now() >= rec.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return rec;
}

export function revokeSession(token: string | undefined): void {
  if (token) sessions.delete(token);
}

export function revokeAllSessions(): void {
  sessions.clear();
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  (req as Request & { hubUser?: string }).hubUser = session.username;
  next();
}

// Scoped HMAC token for media elements (<video>, <audio>, sandboxed game iframe)
export function signMediaToken(scope: 'video' | 'music' | 'game', id: string): string {
  const exp = Date.now() + 6 * 60 * 60 * 1000;
  const payload = `${scope}:${id}:${exp}`;
  const sig = crypto.createHmac('sha256', MEDIA_SIGNING_KEY).update(payload).digest('hex');
  return `${exp}.${sig}`;
}

export function verifyMediaToken(
  token: string | undefined,
  scope: 'video' | 'music' | 'game',
  id: string
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() >= exp) return false;
  const payload = `${scope}:${id}:${expStr}`;
  const expectedHex = crypto.createHmac('sha256', MEDIA_SIGNING_KEY).update(payload).digest('hex');
  return safeEqualText(sigHex, expectedHex);
}
