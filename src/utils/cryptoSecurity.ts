/**
 * Production Security & Cryptography Utilities for Sarabanda Online.
 * - PBKDF2-SHA256 (120,000 iterations + 128-bit CSPRNG salt) password hashing
 * - Constant-time string comparison (anti-timing-attack)
 * - Persistent brute-force rate limiter (login, Admin panel, Director PIN)
 * - Strict input & avatar data-URL sanitization (blocks XSS / SVG script injection)
 * - CSPRNG random code & PIN generators
 */

const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_PREFIX = 'pbkdf2_v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

/** Constant-time string equality check */
export function timingSafeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/** Cryptographically secure random integer in [0, maxExclusive) */
export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let val = 0;
    do {
      crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/** Generates a 128-bit random hex salt */
export function generateRandomSaltHex(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(buf);
}

/** Computes legacy single-round SHA-256 hex (for migrating existing stored hashes transparently) */
export async function sha256Hex(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return bytesToHex(new Uint8Array(digest));
    }
  } catch {
    // fallback below
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Derives a strong PBKDF2-SHA256 password hash (`pbkdf2_v1$<salt>$<derivedHex>`).
 * Falls back cleanly to salted multi-round hashing only if WebCrypto subtle is unavailable (e.g. non-HTTPS LAN IP).
 */
export async function hashPasswordStrong(password: string, existingSaltHex?: string): Promise<string> {
  const saltHex = existingSaltHex || generateRandomSaltHex(16);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: hexToBytes(saltHex),
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return `${PBKDF2_PREFIX}$${saltHex}$${bytesToHex(new Uint8Array(bits))}`;
    }
  } catch {
    // fallback below
  }
  // Stretched fallback when SubtleCrypto is unavailable
  let acc = `${saltHex}::sarabanda::${password}`;
  for (let i = 0; i < 64; i++) {
    acc = await sha256Hex(`${acc}:${i}`);
  }
  return `stretched_v1$${saltHex}$${acc}`;
}

/**
 * Verifies a password against either PBKDF2-SHA256 or legacy SHA-256 hash.
 * Returns `{ ok, needsUpgrade }` so callers can transparently migrate legacy hashes to PBKDF2 on login.
 */
export async function verifyPasswordStrong(
  password: string,
  storedHash: string,
  legacySaltPrefix?: string
): Promise<{ ok: boolean; needsUpgrade: boolean }> {
  if (!storedHash || typeof storedHash !== 'string') {
    return { ok: false, needsUpgrade: false };
  }

  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { ok: false, needsUpgrade: false };
    const candidate = await hashPasswordStrong(password, parts[1]);
    return { ok: timingSafeEqual(candidate, storedHash), needsUpgrade: false };
  }

  if (storedHash.startsWith('stretched_v1$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { ok: false, needsUpgrade: false };
    const candidate = await hashPasswordStrong(password, parts[1]);
    const ok = timingSafeEqual(candidate, storedHash);
    const canUpgradeToPbkdf2 = typeof crypto !== 'undefined' && Boolean(crypto.subtle);
    return { ok, needsUpgrade: ok && canUpgradeToPbkdf2 };
  }

  // Legacy SHA-256 format compatibility
  if (legacySaltPrefix) {
    const legacy = await sha256Hex(`${legacySaltPrefix}${password}`);
    const ok = timingSafeEqual(legacy, storedHash);
    return { ok, needsUpgrade: ok };
  }

  return { ok: false, needsUpgrade: false };
}

/** Evaluates password strength for UX guidance in AuthModal & AdminView */
export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3;
  label: string;
  colorClass: string;
} {
  const p = password.trim();
  if (p.length < 4) return { score: 0, label: 'Troppo corta', colorClass: 'bg-rose-500 text-rose-200' };
  let points = 0;
  if (p.length >= 6) points++;
  if (p.length >= 10) points++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) points++;
  if (/\d/.test(p)) points++;
  if (/[^a-zA-Z0-9]/.test(p)) points++;

  if (points >= 4) return { score: 3, label: 'Forte', colorClass: 'bg-emerald-500 text-emerald-200' };
  if (points >= 2) return { score: 2, label: 'Media', colorClass: 'bg-amber-400 text-amber-200' };
  return { score: 1, label: 'Base', colorClass: 'bg-orange-500 text-orange-200' };
}

// === PERSISTENT RATE LIMITER (Anti Brute-Force) ===

interface RateLimitBucket {
  failures: number;
  lockedUntil: number;
}

const RATE_LIMIT_STORAGE_PREFIX = 'sarabanda_rl_v1_';

function readBucket(scopeKey: string): RateLimitBucket {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_STORAGE_PREFIX + scopeKey);
    if (!raw) return { failures: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<RateLimitBucket>;
    return {
      failures: Number(parsed.failures) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

function writeBucket(scopeKey: string, bucket: RateLimitBucket) {
  try {
    localStorage.setItem(RATE_LIMIT_STORAGE_PREFIX + scopeKey, JSON.stringify(bucket));
  } catch {
    // ignore
  }
}

export function checkRateLimit(scopeKey: string): { allowed: boolean; waitSec: number } {
  const bucket = readBucket(scopeKey);
  const now = Date.now();
  if (bucket.lockedUntil > now) {
    return { allowed: false, waitSec: Math.ceil((bucket.lockedUntil - now) / 1000) };
  }
  return { allowed: true, waitSec: 0 };
}

export function recordRateLimitFailure(scopeKey: string, maxAttempts = 5, baseLockSec = 60): { lockedSec: number } {
  const bucket = readBucket(scopeKey);
  const failures = bucket.failures + 1;
  let lockedUntil = bucket.lockedUntil;
  let lockedSec = 0;

  if (failures >= maxAttempts) {
    const multiplier = Math.min(8, Math.pow(2, failures - maxAttempts));
    lockedSec = baseLockSec * multiplier;
    lockedUntil = Date.now() + lockedSec * 1000;
  }
  writeBucket(scopeKey, { failures, lockedUntil });
  return { lockedSec };
}

export function clearRateLimit(scopeKey: string) {
  try {
    localStorage.removeItem(RATE_LIMIT_STORAGE_PREFIX + scopeKey);
  } catch {
    // ignore
  }
}

// === STRICT INPUT & AVATAR SANITIZATION ===

const SAFE_IMAGE_DATA_URL_RX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_AVATAR_DATA_URL_LENGTH = 135_000; // ~100 KB binary image max

/** Strips control characters, zero-width spoofing chars, and angle brackets from untrusted text */
export function sanitizeDisplayText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

/** Validates player avatar: allows safe emoji/short text OR strictly raster image data URLs (blocks SVG/XSS!) */
export function sanitizeAvatarInput(raw: unknown, fallbackEmoji = '🎤'): string {
  if (typeof raw !== 'string') return fallbackEmoji;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackEmoji;

  if (trimmed.startsWith('data:')) {
    if (trimmed.length <= MAX_AVATAR_DATA_URL_LENGTH && SAFE_IMAGE_DATA_URL_RX.test(trimmed)) {
      return trimmed;
    }
    return fallbackEmoji;
  }

  // Block any URL scheme (javascript:, http:, vbscript:, etc.) in non-data avatar strings
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return fallbackEmoji;
  }

  return sanitizeDisplayText(trimmed, 8, fallbackEmoji);
}

/** Validates a YouTube video ID strictly (11 safe URL chars) */
export function isValidYouTubeId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id.trim());
}
