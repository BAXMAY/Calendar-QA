// Password storage and the sign-in lockout used by worker/index.ts.
//
// Passwords are stored as PBKDF2-SHA-256 ("pbkdf2-sha256$<iterations>$<hex>") with a random
// 16-byte salt in the `salt` column. Accounts saved before this used one round of SHA-256 over
// "password:salt"; they still verify, and the caller re-stores them in the new form on the next
// successful sign-in or password change.

/** Cloudflare Workers allow at most 100,000 PBKDF2 iterations. */
export const PBKDF2_ITERATIONS = 100_000;
export const MIN_PASSWORD_LENGTH = 8;
/** Wrong passwords in a row (within LOCK_MINUTES of each other) before the User ID is locked. */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

const PREFIX = 'pbkdf2-sha256';
const encoder = new TextEncoder();

const toHex = (bytes: ArrayBuffer | Uint8Array): string =>
  Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');

/** Compares two strings in time that does not depend on where they first differ. */
export function timingSafeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function pbkdf2Hex(password: string, salt: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations }, key, 256);
  return toHex(bits);
}

async function legacySha256Hex(password: string, salt: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(password + ':' + salt)));
}

/** A new hash and salt for `password`, to store in users.password_hash and users.salt. */
export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  return { hash: `${PREFIX}$${PBKDF2_ITERATIONS}$${await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS)}`, salt };
}

/**
 * Whether `password` matches the stored hash. `upgrade` is true when it matched an old-style
 * hash (or fewer iterations than now), so the caller should store a new hash.
 */
export async function verifyPassword(password: string, storedHash: string, salt: string): Promise<{ ok: boolean; upgrade: boolean }> {
  if (!storedHash) return { ok: false, upgrade: false };
  const parts = storedHash.split('$');
  if (parts[0] === PREFIX && parts.length === 3) {
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) return { ok: false, upgrade: false };
    const ok = timingSafeEqual(await pbkdf2Hex(password, salt, iterations), parts[2]);
    return { ok, upgrade: ok && iterations < PBKDF2_ITERATIONS };
  }
  const ok = timingSafeEqual(await legacySha256Hex(password, salt), storedHash);
  return { ok, upgrade: ok };
}

/** Spends the same time as checking a real password, so an unknown User ID answers no faster. */
export async function burnPasswordCheck(password: string): Promise<void> {
  await pbkdf2Hex(password, 'no-such-user', PBKDF2_ITERATIONS);
}

/** Why a new password is not allowed, or null when it is. */
export function passwordProblem(password: string): string | null {
  return password.length < MIN_PASSWORD_LENGTH ? `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.` : null;
}

// ---- sign-in lockout (table login_attempts, keyed by the lower-case User ID as typed) ----

export interface AttemptRow {
  failures: number;
  /** ISO time the lock ends, or '' when not locked. */
  lockedUntil: string;
  /** ISO time of the last failure. */
  updatedAt: string;
}

/** Whole minutes (rounded up) until the User ID may try again; 0 when it is not locked. */
export function minutesLocked(row: AttemptRow | null, nowMs: number): number {
  const until = row?.lockedUntil ? Date.parse(row.lockedUntil) : NaN;
  return Number.isFinite(until) && until > nowMs ? Math.ceil((until - nowMs) / 60000) : 0;
}

/** The row after one more wrong password: the 5th in a row locks the User ID for 15 minutes. */
export function afterFailedAttempt(row: AttemptRow | null, nowMs: number): AttemptRow {
  const last = row?.updatedAt ? Date.parse(row.updatedAt) : NaN;
  const recent = Number.isFinite(last) && nowMs - last < LOCK_MINUTES * 60000;
  const failures = (row && recent ? row.failures : 0) + 1;
  const now = new Date(nowMs).toISOString();
  if (failures >= MAX_FAILED_ATTEMPTS) {
    return { failures: 0, lockedUntil: new Date(nowMs + LOCK_MINUTES * 60000).toISOString(), updatedAt: now };
  }
  return { failures, lockedUntil: '', updatedAt: now };
}

const lockKey = (userId: string) => userId.trim().toLowerCase().slice(0, 200);

async function readAttempts(DB: D1Database, userId: string): Promise<AttemptRow | null> {
  try {
    const r = await DB.prepare('SELECT failures, locked_until, updated_at FROM login_attempts WHERE username = ?')
      .bind(lockKey(userId)).first<{ failures: number; locked_until: string; updated_at: string }>();
    return r ? { failures: Number(r.failures) || 0, lockedUntil: r.locked_until || '', updatedAt: r.updated_at || '' } : null;
  } catch (e) {
    // Before migration 0022 runs there is no table; sign-in keeps working without a lockout.
    console.error(JSON.stringify({ level: 'error', where: 'login_attempts read', error: String(e) }));
    return null;
  }
}

/** Minutes the User ID is still locked for (0 when it may try). Unknown User IDs behave the same. */
export async function lockedMinutes(DB: D1Database, userId: string, nowMs = Date.now()): Promise<number> {
  return minutesLocked(await readAttempts(DB, userId), nowMs);
}

export async function recordFailedAttempt(DB: D1Database, userId: string, nowMs = Date.now()): Promise<void> {
  const next = afterFailedAttempt(await readAttempts(DB, userId), nowMs);
  try {
    await DB.prepare(
      `INSERT INTO login_attempts (username, failures, locked_until, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at`
    ).bind(lockKey(userId), next.failures, next.lockedUntil, next.updatedAt).run();
  } catch (e) {
    console.error(JSON.stringify({ level: 'error', where: 'login_attempts write', error: String(e) }));
  }
}

export async function clearFailedAttempts(DB: D1Database, userId: string): Promise<void> {
  try {
    await DB.prepare('DELETE FROM login_attempts WHERE username = ?').bind(lockKey(userId)).run();
  } catch {
    // No table yet: nothing to clear.
  }
}

export const lockedMessage = (minutes: number) =>
  `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or ask an administrator to reset your password.`;
