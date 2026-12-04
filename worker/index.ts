import { isInternalAssignment } from '../src/utils/auditKind';
import { findSiteConflicts, siteConflictMessage, siteTokens } from '../src/utils/siteBooking';
import {
  burnPasswordCheck,
  clearFailedAttempts,
  hashPassword,
  lockedMessage,
  lockedMinutes,
  passwordProblem,
  recordFailedAttempt,
  verifyPassword,
} from './auth';
import { beforeTarget, isTrackedWrite, readBefore, readChangeLog, recordChange } from './changeLog';

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  REGISTRATION_CODE?: string;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const SESSION_COOKIE = 'qa_session';
const SESSION_LENGTH_MS = 12 * 60 * 60 * 1000;
const REMEMBERED_SESSION_LENGTH_MS = 30 * 24 * 60 * 60 * 1000;

function cookieValue(request: Request, name: string): string | null {
  const cookies = request.headers.get('Cookie') || '';
  const entry = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  return entry ? entry.slice(name.length + 1) : null;
}

async function tokenHash(token: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sessionCookie(request: Request, token: string, maxAge?: number): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure}${maxAge ? `; Max-Age=${maxAge}` : ''}`;
}

async function findSessionUser(DB: D1Database, request: Request): Promise<any | null> {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  const hash = await tokenHash(token);
  const row = await DB.prepare(`
    SELECT users.id, users.username, users.name, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).bind(hash, new Date().toISOString()).first<any>();
  return row || null;
}


function normalizeSite(site: string): string {
  if (!site) return '';
  const s = site.trim();
  const match = s.match(/^u(1|2|3|2a|2b|3a|3t)$/i);
  if (match) return 'UTL' + match[1].toUpperCase();
  const utlMatch = s.match(/^utl(1|2|3|2a|2b|3a|3t)$/i);
  if (utlMatch) return 'UTL' + utlMatch[1].toUpperCase();
  return s;
}

// --- History (shared audit log, table history_log from migration 0021) ---
const HISTORY_PAGE = 200;
const HISTORY_ACTIONS = new Set(['CREATE', 'UPDATE', 'DELETE', 'REORDER', 'MANAGE_ITEM', 'RESET', 'OTHER']);
const HISTORY_ENTITIES = new Set([
  'APPOINTMENT', 'CUSTOMER', 'END_CUSTOMER', 'AUDITOR', 'QMS_HOST', 'SITE', 'STANDARD', 'DEPARTMENT',
  'PURPOSE', 'TARGET_PACKAGE', 'CUSTOMER_NAME', 'AUDIT_CATEGORY', 'HOLIDAY',
]);

function historyOut(r: any) {
  let metadata: any;
  try { metadata = r.metadata ? JSON.parse(r.metadata) : undefined; } catch { metadata = undefined; }
  return {
    id: r.id,
    timestamp: r.created_at,
    user: { name: r.user_name || 'Unknown user' },
    actionType: r.action_type,
    entityType: r.entity_type,
    description: r.description,
    ...(metadata && Object.keys(metadata).length ? { metadata } : {}),
    synced: true,
  };
}

/** Newest-first page of History, optionally before a (timestamp, id) cursor. Null when the table does not exist yet. */
async function readHistory(DB: D1Database, limit: number, before?: { timestamp: string; id: string }) {
  try {
    const stmt = before && before.timestamp
      ? DB.prepare('SELECT * FROM history_log WHERE created_at < ? OR (created_at = ? AND id < ?) ORDER BY created_at DESC, id DESC LIMIT ?')
          .bind(before.timestamp, before.timestamp, before.id || '', limit + 1)
      : DB.prepare('SELECT * FROM history_log ORDER BY created_at DESC, id DESC LIMIT ?').bind(limit + 1);
    const rows = ((await stmt.all()).results as any[]) || [];
    return { entries: rows.slice(0, limit).map(historyOut), hasMore: rows.length > limit };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}

const SITE_ORDER = [
  'UTL1',
  'UTL2',
  'UTL2A',
  'UTL2B',
  'UTL3',
  'UTL3A',
  'UTL3T',
] as const;

function getSiteOrderIndex(site: string): number {
  if (!site) return 999;
  const norm = normalizeSite(site).toUpperCase();
  const idx = (SITE_ORDER as readonly string[]).indexOf(norm);
  return idx !== -1 ? idx : 999;
}

function sortSites(sites: string[]): string[] {
  if (!sites || sites.length <= 1) return sites ? [...sites] : [];
  return [...sites].sort((a, b) => {
    const idxA = getSiteOrderIndex(a);
    const idxB = getSiteOrderIndex(b);
    if (idxA !== idxB) {
      return idxA - idxB;
    }
    return normalizeSite(a).localeCompare(normalizeSite(b));
  });
}

function normalizeSites(raw: string): string {
  if (!raw) return '';
  const parts = raw
    .split(/[/,]/)
    .map((s) => normalizeSite(s.trim()))
    .filter(Boolean);
  if (parts.length === 0) return '';
  const uniqueSites = Array.from(new Set(parts));
  const sorted = sortSites(uniqueSites);
  return sorted.join('/');
}

/** A stored row in the shape isInternalAssignment and the booking rule read. */
function rowAsBooking(r: any) {
  return {
    id: r.id, order: r.order_id, week: Number(r.week), day: Number(r.day), site: r.site || '',
    type: r.audit_type || undefined,
    customer: r.customer, endCustomer: r.end_customer, targetPackage: r.target_package, customerNames: r.customer_names,
    area: r.area, auditCategory: r.audit_category,
  };
}

/**
 * One Customer Audit per site per day; Internal Audits may share a site and day with anything.
 * Returns the error to send back when a new Customer Audit would share one of `site`'s sites
 * with another Customer Audit on this day, otherwise null. Other days of the same appointment
 * (same order) do not count, so editing or extending an appointment still works.
 */
async function siteBookingClash(
  DB: D1Database,
  site: string,
  week: number,
  day: number,
  ignore: { id: string; order: string },
  internal: boolean,
): Promise<string | null> {
  if (internal || siteTokens(site).length === 0) return null;
  // SELECT *: audit_type exists only after migration 0020; older rows are classified by content.
  const { results } = await DB.prepare('SELECT * FROM assignments WHERE week = ? AND day = ? AND id <> ?')
    .bind(week, day, ignore.id || '')
    .all<any>();
  const conflicts = findSiteConflicts(results.map(rowAsBooking), site, [{ week, day }], { ignoreOrder: ignore.order });
  return conflicts.length > 0 ? siteConflictMessage(conflicts, site) : null;
}

function normalizeAuditResults(results: any): Record<string, any> {
  if (!results || typeof results !== 'object') return {};
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(results)) {
    if (!val) continue;
    const normKey = normalizeSite(key);
    if (!out[normKey]) {
      out[normKey] = val;
    } else {
      out[normKey] = {
        major: (Number((out[normKey] as any).major) || 0) + (Number((val as any).major) || 0),
        minor: (Number((out[normKey] as any).minor) || 0) + (Number((val as any).minor) || 0),
        ofi: (Number((out[normKey] as any).ofi) || 0) + (Number((val as any).ofi) || 0),
        obs: (Number((out[normKey] as any).obs) || 0) + (Number((val as any).obs) || 0),
        findings: (Number((out[normKey] as any).findings) || 0) + (Number((val as any).findings) || 0),
        ...(((out[normKey] as any).recorded || (val as any).recorded) ? { recorded: true } : {}),
      };
    }
  }
  return out;
}

function parseLockedSites(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return [];
    if (s.startsWith('[') && s.endsWith(']')) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) return arr.map((x) => String(x).trim()).filter(Boolean);
      } catch {}
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

function makeUniqueActivityId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `act_${crypto.randomUUID()}`
    : `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function insertActivityLog(
  DB: D1Database,
  entry: {
    id?: string;
    who: string;
    text: string;
    ago?: string;
    color?: string;
    actionType?: string;
    entityType?: string;
    date?: string;
    note?: string;
    timestamp?: string;
  }
) {
  const actId = entry.id || makeUniqueActivityId();
  const ts = entry.timestamp || new Date().toISOString();
  const who = entry.who || 'Unknown user';
  const text = entry.text || '';
  const ago = entry.ago || 'just now';
  const color = entry.color || '#0f9d8c';
  const actionType = entry.actionType || 'CREATE';
  const entityType = entry.entityType || 'HOLIDAY';
  const date = entry.date || '';
  const note = entry.note || '';

  try {
    await DB.prepare(
      'INSERT INTO activity (id, who, text, ago, color, action_type, entity_type, date, note, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(actId, who, text, ago, color, actionType, entityType, date, note, ts).run();
  } catch {
    try {
      await DB.prepare(
        'INSERT INTO activity (id, who, text, ago, color) VALUES (?, ?, ?, ?, ?)'
      ).bind(actId, who, text, ago, color).run();
    } catch (e2) {
      console.error('Failed to insert activity:', e2);
    }
  }

  return {
    id: actId,
    who,
    text,
    ago,
    color,
    actionType,
    entityType,
    date,
    note,
    timestamp: ts,
  };
}

function engineerOut(r: any) {
  const dept = (r.host_department === 'Non-QA' || r.department === 'Non-QA')
    ? 'Non-QA'
    : ((r.host_department === 'QA' || r.department === 'QA') ? 'QA' : undefined);
  const site = r.site || (r.department && r.department !== 'QA' && r.department !== 'Non-QA' ? r.department : 'UTL1');
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    site,
    department: dept,
    subDepartments: JSON.parse(r.sub_departments || '[]'),
  };
}

/** 'customer' | 'internal' from the client's type/sectionType/auditType fields, or '' when absent. */
function auditTypeIn(d: any): '' | 'customer' | 'internal' {
  const t = String(d?.type || d?.sectionType || d?.auditType || '').trim().toLowerCase();
  if (t === 'internal' || t === 'internal audit' || t === 'ia') return 'internal';
  if (t === 'customer' || t === 'customer audit' || t === 'cs' || t === 'ca') return 'customer';
  return '';
}

function assignmentOut(r: any) {
  let parsedResults = {};
  if (r.results) {
    try {
      parsedResults = typeof r.results === 'string' ? JSON.parse(r.results) : r.results;
    } catch {}
  }
  // Migrate legacy utl1, utl2, utl3 if results JSON is empty
  if (Object.keys(parsedResults).length === 0 && (r.utl1 || r.utl2 || r.utl3)) {
    const legacyRes: any = {};
    if (r.utl1) legacyRes.UTL1 = { findings: r.utl1, major: 0, minor: 0, ofi: 0, obs: 0 };
    if (r.utl2) legacyRes.UTL2 = { findings: r.utl2, major: 0, minor: 0, ofi: 0, obs: 0 };
    if (r.utl3) legacyRes.UTL3 = { findings: r.utl3, major: 0, minor: 0, ofi: 0, obs: 0 };
    parsedResults = legacyRes;
  }
  const site = normalizeSites(r.site || r.site1 || r.site2 || '');
  const auditor = (r.auditor || r.auditor1 || r.auditor2 || '').trim();
  const standard = (r.standard || r.department1 || r.department2 || '').trim();
  return {
    id: r.id, eng: r.eng, order: r.order_id, day: r.day, week: r.week,
    site,
    site1: site,
    site2: site,
    customer: r.customer, endCustomer: r.end_customer,
    auditor,
    auditor1: auditor,
    auditor2: auditor,
    qmsHost: auditor,
    purpose: r.purpose,
    targetPackage: r.target_package || '', customerNames: r.customer_names || '', auditCategory: r.audit_category || '',
    area: r.area,
    standard,
    department1: standard,
    department2: standard,
    department: (r.department === 'Non-QA' ? 'Non-QA' : r.department === 'QA' ? 'QA' : undefined) as any,
    major: r.major, minor: r.minor, ofi: r.ofi, request: r.request,
    results: normalizeAuditResults(parsedResults),
    confirmationStatus: r.confirmation_status === 'tentative' ? 'tentative' : r.confirmation_status === 'confirm' ? 'confirm' : undefined,
    createdAt: r.created_at || (r.created_at_num ? String(r.created_at_num) : undefined),
    updatedAt: r.updated_at || undefined,
    ...(r.audit_type === 'customer' || r.audit_type === 'internal'
      ? { type: r.audit_type, sectionType: r.audit_type, auditType: r.audit_type === 'internal' ? 'Internal Audit' : 'Customer Audit' }
      : {}),
  };
}

let migrationChecked = false;
// assignments.audit_type is created only by migration 0020. The Worker never adds it itself, so a
// migration and a runtime ALTER can never collide ("duplicate column name"); until the column
// exists the Worker simply does not write it, and the client infers the type from content.
let hasAuditTypeColumn = false;
async function refreshAuditTypeColumn(DB: D1Database) {
  try {
    const cols = await DB.prepare('PRAGMA table_info(assignments)').all();
    hasAuditTypeColumn = ((cols.results as any[]) || []).some((c) => c.name === 'audit_type');
  } catch {
    hasAuditTypeColumn = false;
  }
}
async function ensureAssignmentColumns(DB: D1Database) {
  if (migrationChecked) return;
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN site TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN auditor TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN standard TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN target_package TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN customer_names TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN audit_category TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN department TEXT NOT NULL DEFAULT "QA"').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN results TEXT NOT NULL DEFAULT "{}"').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN created_at TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN updated_at TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE assignments ADD COLUMN confirmation_status TEXT NOT NULL DEFAULT ""').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE engineers ADD COLUMN site TEXT NOT NULL DEFAULT "UTL1"').run();
  } catch {}
  try {
    await DB.prepare('ALTER TABLE engineers ADD COLUMN host_department TEXT NOT NULL DEFAULT "QA"').run();
  } catch {}
  try {
    await DB.prepare("UPDATE options SET value = 'UTL1' WHERE category = 'site_code' AND value = 'U1'").run();
    await DB.prepare("UPDATE options SET value = 'UTL2' WHERE category = 'site_code' AND value = 'U2'").run();
    await DB.prepare("UPDATE options SET value = 'UTL2A' WHERE category = 'site_code' AND value = 'U2A'").run();
    await DB.prepare("UPDATE options SET value = 'UTL2B' WHERE category = 'site_code' AND value = 'U2B'").run();
    await DB.prepare("UPDATE options SET value = 'UTL3' WHERE category = 'site_code' AND value = 'U3'").run();
    await DB.prepare("UPDATE options SET value = 'UTL3A' WHERE category = 'site_code' AND value = 'U3A'").run();
    await DB.prepare("UPDATE options SET value = 'UTL3T' WHERE category = 'site_code' AND value = 'U3T'").run();
  } catch {}
  migrationChecked = true;
}

let usersTableChecked = false;
async function ensureUsersTable(DB: D1Database) {
  if (usersTableChecked) return;
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT 'user',
        engineer_id TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();
    await DB.prepare("ALTER TABLE users ADD COLUMN engineer_id TEXT DEFAULT ''").run().catch(() => {});
  } catch {}
  usersTableChecked = true;
}

let sessionsTableChecked = false;
async function ensureSessionsTable(DB: D1Database) {
  if (sessionsTableChecked) return;
  await DB.prepare(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  await DB.prepare("DELETE FROM sessions WHERE user_id IN ('usr_jordan', 'usr_100234')").run();
  await DB.prepare("DELETE FROM users WHERE id IN ('usr_jordan', 'usr_100234')").run();
  await DB.prepare(`
    UPDATE users SET role = 'admin'
    WHERE id = (SELECT id FROM users ORDER BY created_at, id LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
  `).run();
  sessionsTableChecked = true;
}

let customHolidaysTableChecked = false;
async function ensureCustomHolidaysTable(DB: D1Database) {
  if (customHolidaysTableChecked) return;
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS custom_holidays (
        date TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        locked_sites TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();
    try {
      await DB.prepare("ALTER TABLE custom_holidays ADD COLUMN locked_sites TEXT NOT NULL DEFAULT ''").run();
    } catch {}
  } catch {}
  customHolidaysTableChecked = true;
}

/** Filled in by routeApi once it knows who is signed in. */
interface RouteContext {
  user: { id: string; name: string } | null;
}

/**
 * Every API request. A change made by a signed-in user is also written to the server change log
 * (worker/changeLog.ts), with the record as it was just before the change.
 */
async function handleApi(request: Request, env: Env, path: string): Promise<Response> {
  const method = request.method.toUpperCase();
  const ctx: RouteContext = { user: null };
  if (!isTrackedWrite(method, path) || !cookieValue(request, SESSION_COOKIE)) return routeApi(request, env, path, ctx);

  const sent = await request.clone().json().catch(() => null);
  const before = await readBefore(env.DB, beforeTarget(method, path, sent), method).catch((e) => {
    console.error(JSON.stringify({ level: 'error', where: 'change_log before', method, path, error: String(e) }));
    return null;
  });
  const response = await routeApi(request, env, path, ctx);
  if (ctx.user && response.status < 400) {
    await recordChange(env.DB, { user: ctx.user, method, path, status: response.status, before, request: sent });
  }
  return response;
}

async function routeApi(request: Request, env: Env, path: string, ctx: RouteContext): Promise<Response> {
  const method = request.method.toUpperCase();
  const DB = env.DB;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const origin = request.headers.get('Origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return json({ error: 'Cross-origin request denied.' }, 403);
  }

  const body = method === 'GET' || method === 'HEAD' ? null : await request.json().catch(() => null);

  try {
    await ensureAssignmentColumns(DB);
    await ensureUsersTable(DB);
    await ensureSessionsTable(DB);
    await ensureCustomHolidaysTable(DB);

    if (method === 'GET' && path === 'auth/session') {
      const user = await findSessionUser(DB, request);
      if (!user) return json({ error: 'Not signed in.' }, 401);
      return json({ ok: true, user });
    }

    if (method === 'POST' && path === 'auth/logout') {
      const token = cookieValue(request, SESSION_COOKIE);
      if (token) await DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await tokenHash(token)).run();
      const response = json({ ok: true });
      response.headers.set('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`);
      return response;
    }

    const publicAuthRoute = method === 'POST' && (
      path === 'auth/register' || path === 'auth/signup' || path === 'auth/login' || path === 'auth/signin' || path === 'auth/reset-password' || path === 'auth/reset'
    );
    let sessionUser: any = null;
    if (!publicAuthRoute) {
      sessionUser = await findSessionUser(DB, request);
      if (!sessionUser) return json({ error: 'Authentication required.' }, 401);
      ctx.user = { id: String(sessionUser.id || ''), name: String(sessionUser.name || sessionUser.username || 'Unknown user') };
    }
    // Audit entries are attributed to the server-verified account, never to a name sent by the browser.
    const actorName = String(sessionUser?.name || sessionUser?.username || 'Unknown user').trim();
    const isAdmin = String(sessionUser?.role || 'user').toLowerCase() === 'admin';
    const requireAdmin = () => (isAdmin ? null : json({ error: 'Admin access required.' }, 403));

    // --- auth: register / signup ---
    if (method === 'POST' && (path === 'auth/register' || path === 'auth/signup')) {
      const { userId, username, password, name, registrationCode } = body || {};
      if (!env.REGISTRATION_CODE || String(registrationCode || '') !== env.REGISTRATION_CODE) {
        return json({ error: 'A valid staff registration code is required.' }, 403);
      }
      const rawUser = String(userId || username || '').trim();
      const rawPass = String(password || '');

      if (!rawUser) {
        return json({ error: 'User ID is required.' }, 400);
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(rawUser)) {
        return json({ error: 'User ID may only contain letters, numbers, dashes, or dots.' }, 400);
      }
      const registerProblem = passwordProblem(rawPass);
      if (registerProblem) return json({ error: registerProblem }, 400);

      const existing = await DB.prepare('SELECT id, username FROM users WHERE LOWER(username) = LOWER(?)').bind(rawUser).first();
      if (existing) {
        return json({ error: 'User ID is already registered.' }, 409);
      }

      const { hash: passwordHash, salt } = await hashPassword(rawPass);
      const newUserId = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const displayName = String(name || rawUser).trim();
      await DB.prepare(
        `INSERT INTO users (id, username, password_hash, salt, name, role)
         SELECT ?, ?, ?, ?, ?, CASE WHEN NOT EXISTS (SELECT 1 FROM users LIMIT 1) THEN 'admin' ELSE 'user' END`
      ).bind(newUserId, rawUser, passwordHash, salt, displayName).run();
      const createdUser = await DB.prepare('SELECT role FROM users WHERE id = ?').bind(newUserId).first<{ role: string }>();
      const role = createdUser?.role || 'user';

      return json({
        ok: true,
        user: {
          id: newUserId,
          username: rawUser,
          name: displayName,
          role,
        },
      }, 201);
    }

    // --- auth: login / signin ---
    if (method === 'POST' && (path === 'auth/login' || path === 'auth/signin')) {
      const { userId, username, password, rememberMe } = body || {};
      const rawUser = String(userId || username || '').trim();
      const rawPass = String(password || '');

      if (!rawUser) {
        return json({ error: 'Please enter your User ID.' }, 400);
      }
      if (!rawPass) {
        return json({ error: 'Please enter your password.' }, 400);
      }

      const lockedFor = await lockedMinutes(DB, rawUser);
      if (lockedFor > 0) return json({ error: lockedMessage(lockedFor) }, 429);

      // One message for an unknown User ID and a wrong password, so the answer does not reveal
      // which accounts exist; an unknown User ID also takes as long to check.
      const user = await DB.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').bind(rawUser).first<any>();
      let passwordCheck = { ok: false, upgrade: false };
      if (user) passwordCheck = await verifyPassword(rawPass, user.password_hash || '', user.salt || '');
      else await burnPasswordCheck(rawPass);
      if (!user || !passwordCheck.ok) {
        await recordFailedAttempt(DB, rawUser);
        return json({ error: 'User ID or password is incorrect.' }, 401);
      }
      await clearFailedAttempts(DB, rawUser);
      if (passwordCheck.upgrade) {
        // Re-store a password saved with the old SHA-256 scheme as PBKDF2.
        const upgraded = await hashPassword(rawPass);
        await DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').bind(upgraded.hash, upgraded.salt, user.id).run();
      }

      const token = crypto.randomUUID() + crypto.randomUUID();
      const sessionLength = rememberMe ? REMEMBERED_SESSION_LENGTH_MS : SESSION_LENGTH_MS;
      const expiresAt = new Date(Date.now() + sessionLength).toISOString();
      await DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
        .bind(await tokenHash(token), user.id, expiresAt).run();
      const response = json({
        ok: true,
        user: {
          id: user.id,
          username: user.username,
          name: user.name || user.username,
          role: user.role || 'user',
        },
      });
      if (rememberMe) response.headers.set('Set-Cookie', sessionCookie(request, token, Math.floor(sessionLength / 1000)));
      else response.headers.set('Set-Cookie', sessionCookie(request, token));
      return response;
    }

    // --- auth: reset password ---
    if (method === 'POST' && (path === 'auth/reset-password' || path === 'auth/reset')) {
      const { userId, username, currentPassword, newPassword, password } = body || {};
      const rawUser = String(userId || username || '').trim();
      const rawPass = String(newPassword || password || '');
      const oldPass = String(currentPassword || '');

      if (!rawUser) {
        return json({ error: 'User ID is required.' }, 400);
      }
      const newProblem = passwordProblem(rawPass);
      if (newProblem) return json({ error: 'New ' + newProblem.charAt(0).toLowerCase() + newProblem.slice(1) }, 400);
      if (!oldPass) return json({ error: 'Current password is required.' }, 400);

      // Shares the sign-in lockout and its single message for an unknown User ID or a wrong password.
      const lockedFor = await lockedMinutes(DB, rawUser);
      if (lockedFor > 0) return json({ error: lockedMessage(lockedFor) }, 429);
      const user = await DB.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').bind(rawUser).first<any>();
      let currentCheck = { ok: false, upgrade: false };
      if (user) currentCheck = await verifyPassword(oldPass, user.password_hash || '', user.salt || '');
      else await burnPasswordCheck(oldPass);
      if (!user || !currentCheck.ok) {
        await recordFailedAttempt(DB, rawUser);
        return json({ error: 'User ID or current password is incorrect.' }, 401);
      }
      await clearFailedAttempts(DB, rawUser);

      const { hash: passwordHash, salt } = await hashPassword(rawPass);

      await DB.prepare(
        'UPDATE users SET password_hash = ?, salt = ? WHERE id = ?'
      ).bind(passwordHash, salt, user.id).run();
      await DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();

      return json({
        ok: true,
        message: 'Password updated successfully.',
      });
    }

    // --- GET /api/state (full data dump for initial load) ---
    if (method === 'GET' && path === 'state') {
      const [engineers, plants, activePlantsRows, orders, assignments, comments, activity, optionsRows, holidaysRows, history] = await Promise.all([
        DB.prepare('SELECT * FROM engineers').all(),
        DB.prepare('SELECT * FROM plants').all(),
        DB.prepare('SELECT * FROM active_plants').all(),
        DB.prepare('SELECT * FROM orders').all(),
        DB.prepare('SELECT * FROM assignments').all(),
        DB.prepare('SELECT * FROM comments').all(),
        DB.prepare('SELECT * FROM activity ORDER BY rowid DESC LIMIT 50').all(),
        DB.prepare('SELECT * FROM options').all(),
        DB.prepare('SELECT date, type, note, locked_sites, created_at, updated_at FROM custom_holidays ORDER BY date ASC').all().catch(() => ({ results: [] })),
        readHistory(DB, HISTORY_PAGE),
      ]);

      const activePlants: Record<string, boolean> = {};
      for (const row of activePlantsRows.results as any[]) activePlants[row.plant_id] = !!row.active;

      const purposeOptions: string[] = [];
      const customerDepartmentOptions: string[] = [];
      const internalDepartmentOptions: string[] = [];
      const departmentOptions: string[] = [];
      const siteCodeOptions: string[] = [];
      const siteColors: Record<string, string> = {};
      const customerOptions: string[] = [];
      const endCustomerOptions: string[] = [];
      const auditorOptions: string[] = [];
      const targetPackageOptions: string[] = [];
      const customerNameOptions: string[] = [];
      const auditCategoryOptions: string[] = [];
      const orderMap: Record<string, string[]> = {};

      for (const row of (optionsRows.results as any[] || [])) {
        if (row.category && row.category.startsWith('_order_')) {
          try {
            orderMap[row.category.replace('_order_', '')] = JSON.parse(row.value);
          } catch {}
          continue;
        }
        if (row.category === 'purpose') purposeOptions.push(row.value);
        else if (row.category === 'customer_department') customerDepartmentOptions.push(row.value);
        else if (row.category === 'internal_department') internalDepartmentOptions.push(row.value);
        else if (row.category === 'department') departmentOptions.push(row.value);
        else if (row.category === 'site_code') {
          const norm = normalizeSite(row.value);
          if (!siteCodeOptions.includes(norm)) siteCodeOptions.push(norm);
          if (row.meta) {
            siteColors[norm] = row.meta;
            siteColors[row.value] = row.meta;
          }
        } else if (row.category === 'customer_name') {
          customerOptions.push(row.value);
        } else if (row.category === 'end_customer') {
          endCustomerOptions.push(row.value);
        } else if (row.category === 'auditor') {
          auditorOptions.push(row.value);
        } else if (row.category === 'target_package') {
          targetPackageOptions.push(row.value);
        } else if (row.category === 'customer_names' || row.category === 'customer_name_item') {
          customerNameOptions.push(row.value);
        } else if (row.category === 'audit_category') {
          auditCategoryOptions.push(row.value);
        }
      }

      const applyOrder = (list: string[], cat: string) => {
        const customOrder = orderMap[cat];
        if (!customOrder || customOrder.length === 0) return list;
        const indexMap = new Map<string, number>();
        customOrder.forEach((val, idx) => indexMap.set(val.trim().toLowerCase(), idx));
        return [...list].sort((a, b) => {
          const idxA = indexMap.has(a.trim().toLowerCase()) ? indexMap.get(a.trim().toLowerCase())! : 9999;
          const idxB = indexMap.has(b.trim().toLowerCase()) ? indexMap.get(b.trim().toLowerCase())! : 9999;
          if (idxA !== idxB) return idxA - idxB;
          return 0;
        });
      };

      return json({
        engineers: (engineers.results as any[]).map(engineerOut),
        plants: plants.results,
        activePlants,
        orders: orders.results,
        assignments: (assignments.results as any[]).map(assignmentOut),
        comments: (comments.results as any[]).reduce((acc, r) => {
          (acc[r.assignment_id] ||= []).push({ id: r.id, who: r.who, initials: r.initials, text: r.text, ago: r.ago, color: r.color });
          return acc;
        }, {} as Record<string, any[]>),
        activity: activity.results,
        // Omitted until migration 0021 has run, so the browser keeps its own History meanwhile.
        ...(history ? { activityLogs: history.entries, historyHasMore: history.hasMore } : {}),
        purposeOptions: applyOrder(purposeOptions, 'purpose'),
        customerDepartmentOptions: applyOrder(customerDepartmentOptions, 'customer_department'),
        internalDepartmentOptions: applyOrder(internalDepartmentOptions, 'internal_department'),
        departmentOptions: applyOrder(departmentOptions.length > 0 ? departmentOptions : ['QA', 'Non-QA'], 'department'),
        siteCodeOptions: applyOrder(siteCodeOptions, 'site_code'),
        siteColors,
        customerOptions: applyOrder(customerOptions, 'customer_name'),
        endCustomerOptions: applyOrder(endCustomerOptions, 'end_customer'),
        auditorOptions: applyOrder(auditorOptions, 'auditor'),
        targetPackageOptions: applyOrder(targetPackageOptions, 'target_package'),
        customerNameOptions: applyOrder(customerNameOptions, 'customer_names'),
        auditCategoryOptions: applyOrder(auditCategoryOptions, 'audit_category'),
        customHolidays: ((holidaysRows.results as any[]) || []).map((r) => ({
          date: r.date,
          type: r.type,
          note: r.note || '',
          lockedSites: parseLockedSites(r.locked_sites),
          created_at: r.created_at,
          updated_at: r.updated_at,
        })),
      });
    }

    // --- users (admin only) ---
    if (method === 'GET' && path === 'users') {
      const denied = requireAdmin();
      if (denied) return denied;
      const { results } = await DB.prepare(
        'SELECT id, username, name, role, engineer_id, created_at FROM users ORDER BY created_at ASC, id ASC'
      ).all();
      return json({
        users: (results as any[]).map((u) => ({
          id: u.id,
          username: u.username,
          name: u.name || u.username,
          role: (u.role || 'user').toLowerCase(),
          engineerId: u.engineer_id || '',
          createdAt: u.created_at,
        })),
      });
    }
    if (method === 'POST' && path === 'users') {
      const denied = requireAdmin();
      if (denied) return denied;
      const { userId, username, password, name, engineerId, role: requestedRole } = body || {};
      const nextRole = String(requestedRole || 'user').toLowerCase() === 'admin' ? 'admin' : 'user';
      const rawUser = String(userId || username || '').trim();
      const rawPass = String(password || '');
      if (!rawUser) return json({ error: 'User ID is required.' }, 400);
      if (!/^[a-zA-Z0-9._-]+$/.test(rawUser) || rawUser.length < 3) {
        return json({ error: 'User ID must be at least 3 characters and contain only letters, numbers, dots, underscores, or dashes.' }, 400);
      }
      const createProblem = passwordProblem(rawPass);
      if (createProblem) return json({ error: createProblem }, 400);
      const existing = await DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').bind(rawUser).first();
      if (existing) {
        return json({ error: 'User ID is already registered.' }, 409);
      }
      const { hash: passwordHash, salt } = await hashPassword(rawPass);
      const newUserId = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const displayName = String(name || rawUser).trim();
      const linkedEngId = String(engineerId || '').trim();
      await DB.prepare(
        'INSERT INTO users (id, username, password_hash, salt, name, role, engineer_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(newUserId, rawUser, passwordHash, salt, displayName, nextRole, linkedEngId).run();
      return json({
        ok: true,
        user: {
          id: newUserId,
          username: rawUser,
          name: displayName,
          role: nextRole,
          engineerId: linkedEngId,
        },
      }, 201);
    }
    const userRoleMatch = path.match(/^users\/([^/]+)\/role$/);
    if (userRoleMatch && (method === 'PATCH' || method === 'PUT')) {
      const denied = requireAdmin();
      if (denied) return denied;
      const targetId = decodeURIComponent(userRoleMatch[1]);
      const nextRole = String(body?.role || '').toLowerCase();
      if (nextRole !== 'admin') {
        return json({ error: 'Only granting admin role is supported.' }, 400);
      }
      const target = await DB.prepare('SELECT id, username, name, role FROM users WHERE id = ?').bind(targetId).first<any>();
      if (!target) return json({ error: 'User not found.' }, 404);
      if (String(target.role || 'user').toLowerCase() === 'admin') {
        return json({ error: 'User is already an admin.' }, 400);
      }
      await DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind('admin', targetId).run();
      return json({
        ok: true,
        user: {
          id: target.id,
          username: target.username,
          name: target.name || target.username,
          role: 'admin',
        },
      });
    }
    const userPassMatch = path.match(/^users\/([^/]+)\/password$/);
    if (userPassMatch && (method === 'PATCH' || method === 'PUT')) {
      const denied = requireAdmin();
      if (denied) return denied;
      const targetId = decodeURIComponent(userPassMatch[1]);
      const rawPass = String(body?.newPassword || body?.password || '');
      const resetProblem = passwordProblem(rawPass);
      if (resetProblem) return json({ error: 'New ' + resetProblem.charAt(0).toLowerCase() + resetProblem.slice(1) }, 400);
      const target = await DB.prepare('SELECT id, username FROM users WHERE id = ?').bind(targetId).first<any>();
      if (!target) return json({ error: 'User not found.' }, 404);
      const { hash: passwordHash, salt } = await hashPassword(rawPass);
      await DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
        .bind(passwordHash, salt, targetId).run();
      await DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
      // A reset also lifts a sign-in lock on that account.
      await clearFailedAttempts(DB, String(target.username || ''));
      return json({ ok: true });
    }
    const userDeleteMatch = path.match(/^users\/([^/]+)$/);
    if (userDeleteMatch && method === 'DELETE') {
      const denied = requireAdmin();
      if (denied) return denied;
      const targetId = decodeURIComponent(userDeleteMatch[1]);
      const target = await DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(targetId).first<any>();
      if (!target) return json({ error: 'User not found.' }, 404);
      if (String(target.role || 'user').toLowerCase() === 'admin') {
        return json({ error: 'Admins cannot delete admin accounts.' }, 403);
      }
      await DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
      await DB.prepare('DELETE FROM users WHERE id = ?').bind(targetId).run();
      return json({ ok: true });
    }

    // --- engineers ---
    if (method === 'GET' && path === 'engineers') {
      const { results } = await DB.prepare('SELECT * FROM engineers').all();
      return json((results as any[]).map(engineerOut));
    }
    if (method === 'POST' && path === 'engineers') {
      const { id, name, role, site, department, subDepartments } = body || {};
      const sd = JSON.stringify(subDepartments || []);
      const hostDept = department === 'Non-QA' ? 'Non-QA' : (department === 'QA' ? 'QA' : '');
      const engSite = site || 'UTL1';
      await DB.prepare('INSERT INTO engineers (id, name, role, department, site, host_department, sub_departments) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, name || '', role || '', hostDept, engSite, hostDept, sd).run();
      return json({ id, name, role, site: engSite, department: hostDept || undefined, subDepartments: subDepartments || [] }, 201);
    }
    // Creating a QMS Host stays open: saving an appointment with a new host name adds one.
    // Changing or removing the roster is admin-only.
    const engMatch = path.match(/^engineers\/(.+)$/);
    if (engMatch && method === 'PUT') {
      const denied = requireAdmin();
      if (denied) return denied;
      const { name, role, site, department, subDepartments } = body || {};
      const hostDept = department === 'Non-QA' ? 'Non-QA' : (department === 'QA' ? 'QA' : '');
      const engSite = site || 'UTL1';
      await DB.prepare('UPDATE engineers SET name = ?, role = ?, department = ?, site = ?, host_department = ?, sub_departments = ? WHERE id = ?')
        .bind(name || '', role || '', hostDept, engSite, hostDept, JSON.stringify(subDepartments || []), engMatch[1]).run();
      return json({ ok: true });
    }
    if (engMatch && method === 'DELETE') {
      const denied = requireAdmin();
      if (denied) return denied;
      const id = engMatch[1];
      // Never take appointments down with their host: they must be moved to someone else first.
      const inUse = await DB.prepare('SELECT 1 AS used FROM assignments WHERE eng = ? LIMIT 1').bind(id).first();
      if (inUse) {
        return json({ error: 'This QMS Host still has appointments. Move them to another host before removing this one.' }, 409);
      }
      await DB.prepare('DELETE FROM engineers WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }

    // --- plants ---
    if (method === 'GET' && path === 'plants') {
      const { results } = await DB.prepare('SELECT * FROM plants').all();
      return json(results);
    }
    if (method === 'POST' && path === 'plants') {
      const denied = requireAdmin();
      if (denied) return denied;
      const { id, name, loc, code, color } = body || {};
      const pid = id || name;
      await DB.prepare('INSERT INTO plants (id, name, loc, code, color) VALUES (?, ?, ?, ?, ?)')
        .bind(pid, name || '', loc || '', code || '', color || '#2f6df0').run();
      await DB.prepare('INSERT OR IGNORE INTO active_plants (plant_id, active) VALUES (?, 1)').bind(pid).run();
      return json({ id: pid, name, loc, code, color: color || '#2f6df0' }, 201);
    }
    const plantToggleMatch = path.match(/^plants\/(.+)\/toggle$/);
    if (plantToggleMatch && method === 'POST') {
      const denied = requireAdmin();
      if (denied) return denied;
      const pid = plantToggleMatch[1];
      const existing = await DB.prepare('SELECT active FROM active_plants WHERE plant_id = ?').bind(pid).first<{ active: number }>();
      const nowActive = existing ? !existing.active : true;
      if (existing) {
        await DB.prepare('UPDATE active_plants SET active = ? WHERE plant_id = ?').bind(nowActive ? 1 : 0, pid).run();
      } else {
        await DB.prepare('INSERT INTO active_plants (plant_id, active) VALUES (?, ?)').bind(pid, nowActive ? 1 : 0).run();
      }
      return json({ plant_id: pid, active: nowActive });
    }
    const plantMatch = path.match(/^plants\/([^/]+)$/);
    if (plantMatch && method === 'DELETE') {
      const denied = requireAdmin();
      if (denied) return denied;
      await DB.prepare('DELETE FROM active_plants WHERE plant_id = ?').bind(plantMatch[1]).run();
      await DB.prepare('DELETE FROM plants WHERE id = ?').bind(plantMatch[1]).run();
      return json({ ok: true });
    }

    // --- orders ---
    if (method === 'GET' && path === 'orders') {
      const { results } = await DB.prepare('SELECT * FROM orders').all();
      return json(results);
    }
    if (method === 'POST' && path === 'orders') {
      const { id, code, customer, product, plant, purpose } = body || {};
      await DB.prepare('INSERT INTO orders (id, code, customer, product, plant, purpose) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, code || '', customer || '', product || '', plant || '', purpose || '').run();
      return json({ id, code, customer, product, plant, purpose }, 201);
    }
    const orderMatch = path.match(/^orders\/(.+)$/);
    if (orderMatch && method === 'PUT') {
      const { code, customer, product, plant, purpose } = body || {};
      await DB.prepare('UPDATE orders SET code = ?, customer = ?, product = ?, plant = ?, purpose = ? WHERE id = ?')
        .bind(code || '', customer || '', product || '', plant || '', purpose || '', orderMatch[1]).run();
      return json({ ok: true });
    }
    if (orderMatch && method === 'DELETE') {
      const id = orderMatch[1];
      await DB.prepare('DELETE FROM comments WHERE assignment_id IN (SELECT id FROM assignments WHERE order_id = ?)').bind(id).run();
      await DB.prepare('DELETE FROM assignments WHERE order_id = ?').bind(id).run();
      await DB.prepare('DELETE FROM orders WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }

    // --- assignments ---
    if (method === 'GET' && path === 'assignments') {
      const { results } = await DB.prepare('SELECT * FROM assignments').all();
      return json((results as any[]).map(assignmentOut));
    }
    if (method === 'POST' && path === 'assignments') {
      await ensureAssignmentColumns(DB);
      if (!hasAuditTypeColumn) await refreshAuditTypeColumn(DB);
      const d = body || {};
      const dept = d.department === 'Non-QA' ? 'Non-QA' : d.department === 'QA' ? 'QA' : '';
      const resolvedSite = normalizeSites(d.site || (d.sectionType === 'internal' ? d.site2 : d.site1) || '');
      const resolvedAuditor = (
        d.auditor ||
        (Array.isArray(d.qmsHost) ? d.qmsHost.join(', ') : d.qmsHost) ||
        (d.sectionType === 'internal' ? d.auditor2 : d.auditor1) ||
        d.auditor1 ||
        d.auditor2 ||
        ''
      ).trim();
      const resolvedStandard = (
        (Array.isArray(d.standard) ? d.standard.join('/') : d.standard) ||
        (d.sectionType === 'internal' ? d.department2 : d.department1) ||
        d.department1 ||
        d.department2 ||
        ''
      ).trim();

      const confStatus = d.sectionType === 'internal'
        ? 'confirm'
        : (d.confirmationStatus === 'tentative' || d.confirmationStatus === 'confirm' ? d.confirmationStatus : '');

      const clash = await siteBookingClash(DB, resolvedSite, Number(d.week ?? 0), Number(d.day ?? 0), { id: d.id || '', order: d.order || '' }, isInternalAssignment(d));
      if (clash) return json({ error: clash }, 409);

      await DB.prepare(
        `INSERT INTO assignments (id, eng, order_id, day, week, site, customer, end_customer, auditor, purpose, target_package, customer_names, audit_category, area, standard, department, results, confirmation_status, created_at, updated_at${hasAuditTypeColumn ? ', audit_type' : ''})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${hasAuditTypeColumn ? ', ?' : ''})`,
      ).bind(
        d.id, d.eng || '', d.order || '', d.day ?? 0, d.week ?? 0,
        resolvedSite,
        d.customer || '', d.endCustomer || '', resolvedAuditor, d.purpose || '',
        d.targetPackage || '', d.customerNames || '', d.auditCategory || '',
        d.area || '', resolvedStandard,
        dept,
        typeof d.results === 'string' ? d.results : JSON.stringify(d.results || {}),
        confStatus,
        d.createdAt ? String(d.createdAt) : '',
        d.updatedAt ? String(d.updatedAt) : '',
        ...(hasAuditTypeColumn ? [auditTypeIn(d)] : []),
      ).run();
      return json({ id: d.id }, 201);
    }
    const assignMatch = path.match(/^assignments\/(.+)$/);
    if (assignMatch && method === 'PUT') {
      // partial update: callers like moveAssign only send {eng, day, week},
      // submitEdit sends the full field set — merge onto the existing row
      // rather than overwriting untouched columns with blanks.
      const d = body || {};
      const existing = await DB.prepare('SELECT * FROM assignments WHERE id = ?').bind(assignMatch[1]).first<any>();
      if (!existing) return json({ error: 'not found' }, 404);
      await ensureAssignmentColumns(DB);
      if (!hasAuditTypeColumn) await refreshAuditTypeColumn(DB);
      const resolvedSite = d.site !== undefined ? normalizeSites(d.site) : (d.site1 !== undefined || d.site2 !== undefined ? normalizeSites(d.site1 || d.site2 || '') : undefined);
      const resolvedAuditor = d.auditor !== undefined
        ? String(d.auditor).trim()
        : (d.qmsHost !== undefined
            ? (Array.isArray(d.qmsHost) ? d.qmsHost.join(', ') : String(d.qmsHost)).trim()
            : (d.auditor1 !== undefined || d.auditor2 !== undefined
                ? (d.auditor1 || d.auditor2 || '').trim()
                : undefined));

      const resolvedStandard = d.standard !== undefined
        ? (Array.isArray(d.standard) ? d.standard.join('/') : String(d.standard)).trim()
        : (d.department1 !== undefined || d.department2 !== undefined
            ? (d.department1 || d.department2 || '').trim()
            : undefined);

      const confStatus = d.sectionType === 'internal'
        ? 'confirm'
        : (d.confirmationStatus !== undefined ? (d.confirmationStatus || '') : (existing.confirmation_status ?? ''));

      // Only a change of day or site, or turning an Internal Audit into a Customer Audit, can
      // create a double booking; saving results or notes never does.
      const nextWeek = Number(d.week ?? existing.week);
      const nextDay = Number(d.day ?? existing.day);
      const nextSite = resolvedSite ?? existing.site ?? '';
      const wasInternal = isInternalAssignment(rowAsBooking(existing));
      const nextInternal = auditTypeIn(d) ? auditTypeIn(d) === 'internal' : wasInternal;
      const movesSlot = nextWeek !== Number(existing.week) || nextDay !== Number(existing.day) || normalizeSites(nextSite) !== normalizeSites(existing.site || '');
      if (movesSlot || (wasInternal && !nextInternal)) {
        const clash = await siteBookingClash(DB, nextSite, nextWeek, nextDay, { id: assignMatch[1], order: d.order ?? existing.order_id ?? '' }, nextInternal);
        if (clash) return json({ error: clash }, 409);
      }

      await DB.prepare(
        `UPDATE assignments SET eng = ?, order_id = ?, day = ?, week = ?, site = ?, customer = ?, end_customer = ?, auditor = ?, purpose = ?,
           target_package = ?, customer_names = ?, audit_category = ?, area = ?, standard = ?, department = ?, results = ?,
           confirmation_status = ?, created_at = ?, updated_at = ?${hasAuditTypeColumn ? ', audit_type = ?' : ''} WHERE id = ?`,
      ).bind(
        d.eng ?? existing.eng, d.order ?? existing.order_id, d.day ?? existing.day, d.week ?? existing.week,
        resolvedSite ?? existing.site ?? '',
        d.customer ?? existing.customer, d.endCustomer ?? existing.end_customer,
        resolvedAuditor ?? existing.auditor ?? existing.auditor1 ?? existing.auditor2 ?? '',
        d.purpose ?? existing.purpose,
        d.targetPackage ?? existing.target_package ?? '', d.customerNames ?? existing.customer_names ?? '', d.auditCategory ?? existing.audit_category ?? '',
        d.area ?? existing.area,
        resolvedStandard ?? existing.standard ?? existing.department1 ?? existing.department2 ?? '',
        d.department !== undefined ? (d.department || '') : (existing.department ?? ''),
        d.results !== undefined ? (typeof d.results === 'string' ? d.results : JSON.stringify(d.results)) : (existing.results ?? '{}'),
        confStatus,
        d.createdAt !== undefined ? String(d.createdAt) : (existing.created_at ?? ''),
        d.updatedAt !== undefined ? String(d.updatedAt) : (existing.updated_at ?? ''),
        ...(hasAuditTypeColumn ? [auditTypeIn(d) || existing.audit_type || ''] : []),
        assignMatch[1],
      ).run();
      return json({ ok: true });
    }
    if (assignMatch && method === 'DELETE') {
      await DB.prepare('DELETE FROM comments WHERE assignment_id = ?').bind(assignMatch[1]).run();
      await DB.prepare('DELETE FROM assignments WHERE id = ?').bind(assignMatch[1]).run();
      return json({ ok: true });
    }

    // --- comments ---
    // Notes: the author comes from the session and the time (`ago`, ISO) from the server clock.
    if (method === 'POST' && path === 'comments') {
      const { id, assignmentId, text, color } = body || {};
      const who = String(sessionUser?.name || sessionUser?.username || 'Unknown user');
      const initials = who.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
      const ago = new Date().toISOString();
      await DB.prepare('INSERT INTO comments (id, assignment_id, who, initials, text, ago, color) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, assignmentId, who, initials, text || '', ago, color || '#0f9d8c').run();
      return json({ id, who, initials, ago }, 201);
    }
    const commentMatch = path.match(/^comments\/(.+)$/);
    if (commentMatch && method === 'DELETE') {
      await DB.prepare('DELETE FROM comments WHERE id = ?').bind(commentMatch[1]).run();
      return json({ ok: true });
    }

    // --- History: who and when come from the session and the server clock ---
    if (method === 'GET' && path === 'history') {
      const params = new URL(request.url).searchParams;
      const limit = Math.min(Math.max(Math.floor(Number(params.get('limit'))) || HISTORY_PAGE, 1), 500);
      const page = await readHistory(DB, limit, { timestamp: String(params.get('before') || ''), id: String(params.get('beforeId') || '') });
      if (!page) return json({ error: 'History is not available yet: apply the pending D1 migrations.' }, 503);
      return json(page);
    }

    // --- server change log (admin only): newest first, `limit` at a time ---
    if (method === 'GET' && path === 'change-log') {
      const denied = requireAdmin();
      if (denied) return denied;
      const params = new URL(request.url).searchParams;
      const limit = Math.min(Math.max(Math.floor(Number(params.get('limit'))) || 500, 1), 5000);
      const page = await readChangeLog(DB, limit, { timestamp: String(params.get('before') || ''), id: String(params.get('beforeId') || '') });
      if (!page) return json({ error: 'The change log is not available yet: apply the pending D1 migrations.' }, 503);
      return json(page);
    }

    if (method === 'POST' && path === 'history') {
      const actionType = String(body?.actionType || '').toUpperCase();
      const entityType = String(body?.entityType || '').toUpperCase();
      const description = String(body?.description || '').trim().slice(0, 2000);
      if (!HISTORY_ACTIONS.has(actionType) || !HISTORY_ENTITIES.has(entityType) || !description) {
        return json({ error: 'Invalid history entry.' }, 400);
      }
      let metadata = '{}';
      if (body?.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)) {
        const text = JSON.stringify(body.metadata);
        metadata = text.length <= 16000 ? text : JSON.stringify({ truncated: true });
      }
      const row = {
        id: 'hist_' + crypto.randomUUID(),
        created_at: new Date().toISOString(),
        user_id: String(sessionUser?.id || ''),
        user_name: actorName,
        action_type: actionType,
        entity_type: entityType,
        description,
        metadata,
      };
      try {
        await DB.prepare(
          'INSERT INTO history_log (id, created_at, user_id, user_name, action_type, entity_type, description, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(row.id, row.created_at, row.user_id, row.user_name, row.action_type, row.entity_type, row.description, row.metadata).run();
      } catch (e) {
        if (/no such table/i.test(String(e))) return json({ error: 'History is not available yet: apply the pending D1 migrations.' }, 503);
        throw e;
      }
      return json(historyOut(row), 201);
    }

    // --- activity ---
    if (method === 'POST' && path === 'activity') {
      const { id, who, text, ago, color } = body || {};
      let actId = typeof id === 'string' && id.trim() ? id.trim() : makeUniqueActivityId();
      try {
        await DB.prepare('INSERT INTO activity (id, who, text, ago, color) VALUES (?, ?, ?, ?, ?)')
          .bind(actId, who || '', text || '', ago || '', color || '#0f9d8c').run();
      } catch {
        actId = makeUniqueActivityId();
        await DB.prepare('INSERT OR IGNORE INTO activity (id, who, text, ago, color) VALUES (?, ?, ?, ?, ?)')
          .bind(actId, who || '', text || '', ago || '', color || '#0f9d8c').run();
      }
      return json({ id: actId }, 201);
    }

    // --- options ---
    if (method === 'POST' && path === 'options') {
      const { category, value, meta } = body || {};
      if (category && value) {
        await DB.prepare('INSERT OR REPLACE INTO options (category, value, meta) VALUES (?, ?, ?)')
          .bind(category, value, meta || '').run();
      }
      return json({ ok: true });
    }
    if (method === 'DELETE' && path === 'options') {
      const { category, value } = body || {};
      // Option lists are shared suggestions everyone maintains from the forms, except the site
      // list, which only an admin may change.
      if (category === 'site_code') {
        const denied = requireAdmin();
        if (denied) return denied;
      }
      if (category && value) {
        await DB.prepare('DELETE FROM options WHERE category = ? AND (value = ? OR LOWER(value) = LOWER(?))')
          .bind(category, value, value).run();
      }
      return json({ ok: true });
    }
    if (method === 'PUT' && path === 'options/reorder') {
      const denied = requireAdmin();
      if (denied) return denied;
      const { category, values } = body || {};
      if (category && Array.isArray(values)) {
        await DB.prepare("INSERT OR REPLACE INTO options (category, value, meta) VALUES (?, ?, '')")
          .bind('_order_' + category, JSON.stringify(values)).run();
      }
      return json({ ok: true });
    }

    // --- holidays (custom holidays & plant restrictions) ---
    if (method === 'GET' && path === 'holidays') {
      const { results } = await DB.prepare('SELECT date, type, note, locked_sites, created_at, updated_at FROM custom_holidays ORDER BY date ASC').all();
      return json((results as any[]).map((r) => ({
        date: r.date,
        type: r.type,
        note: r.note || '',
        lockedSites: parseLockedSites(r.locked_sites),
        created_at: r.created_at,
        updated_at: r.updated_at,
      })));
    }
    if (method === 'POST' && path === 'holidays/reset') {
      const denied = requireAdmin();
      if (denied) return denied;
      const year = Number(body?.year) || new Date().getFullYear();
      const prefix = `${year}-%`;
      await DB.prepare("DELETE FROM custom_holidays WHERE date LIKE ? AND type IN ('PUBLIC_HOLIDAY', 'WORKING_DAY')").bind(prefix).run();

      const actor = actorName;
      const desc = String(body?.description || `Reset Public Holidays to default reference list (${year})`).trim();

      const activity = await insertActivityLog(DB, {
        who: actor,
        text: desc,
        actionType: 'RESET',
        entityType: 'HOLIDAY',
        color: '#b45309',
        date: String(year),
      });

      return json({ ok: true, activity });
    }
    if (method === 'POST' && path === 'holidays') {
      const denied = requireAdmin();
      if (denied) return denied;
      const items = Array.isArray(body?.items) ? body.items : (body ? [body] : []);
      if (items.length === 0) {
        return json({ error: 'No holiday payload provided' }, 400);
      }
      for (const item of items) {
        const d = String(item.date || '').trim();
        const t = String(item.type || '').trim().toUpperCase();
        const note = String(item.note || '').trim();
        if (!d || !['PUBLIC_HOLIDAY', 'SHUTDOWN_PLANT', 'NO_CUSTOMER_AUDITS', 'WORKING_DAY'].includes(t)) {
          continue;
        }
        const lockedSitesList = parseLockedSites(item.lockedSites !== undefined ? item.lockedSites : item.locked_sites);
        const lockedSitesJson = lockedSitesList.length > 0 ? JSON.stringify(lockedSitesList) : '';

        await DB.prepare(
          `INSERT INTO custom_holidays (date, type, note, locked_sites, updated_at)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(date) DO UPDATE SET type = excluded.type, note = excluded.note, locked_sites = excluded.locked_sites, updated_at = CURRENT_TIMESTAMP`
        ).bind(d, t, note, lockedSitesJson).run();
      }

      // Log activity into D1
      const actor = actorName;
      let actionType = String(body?.actionType || 'CREATE').toUpperCase();
      let desc = String(body?.description || '').trim();
      let color = '#0f9d8c';

      if (!desc) {
        if (items.length === 1) {
          const it = items[0];
          const d = String(it.date || '').trim();
          const t = String(it.type || '').trim().toUpperCase();
          const n = String(it.note || '').trim();
          if (t === 'PUBLIC_HOLIDAY') {
            desc = `Added Public Holiday "${n || 'Public Holiday'}" on ${d}`;
            color = '#b45309';
          } else if (t === 'SHUTDOWN_PLANT') {
            const sites = parseLockedSites(it.lockedSites !== undefined ? it.lockedSites : it.locked_sites);
            const sitesStr = sites.length > 0 ? (sites.length >= SITE_ORDER.length ? 'All Sites' : sites.join(', ')) : 'All Sites';
            desc = `Set Shutdown Plant (${sitesStr}) on ${d}`;
            color = '#dc2626';
          } else if (t === 'NO_CUSTOMER_AUDITS') {
            desc = `Set No Customer Audits on ${d}`;
            color = '#d97706';
          } else if (t === 'WORKING_DAY') {
            desc = `Removed Public Holiday on ${d}`;
            actionType = 'DELETE';
            color = '#64748b';
          }
        } else {
          const first = items[0];
          const last = items[items.length - 1];
          const t = String(first.type || '').trim().toUpperCase();
          if (t === 'SHUTDOWN_PLANT') {
            const sites = parseLockedSites(first.lockedSites !== undefined ? first.lockedSites : first.locked_sites);
            const sitesStr = sites.length > 0 ? (sites.length >= SITE_ORDER.length ? 'All Sites' : sites.join(', ')) : 'All Sites';
            desc = `Set Shutdown Plant (${sitesStr}) on ${first.date} to ${last.date}`;
            color = '#dc2626';
          } else {
            const typeLabel = t === 'NO_CUSTOMER_AUDITS' ? 'No Customer Audits' : 'Public Holiday';
            desc = `Set ${typeLabel} on ${first.date} to ${last.date}`;
            color = t === 'NO_CUSTOMER_AUDITS' ? '#d97706' : '#b45309';
          }
        }
      }

      const activity = await insertActivityLog(DB, {
        who: actor,
        text: desc,
        actionType,
        entityType: 'HOLIDAY',
        color,
        date: items[0]?.date || '',
        note: items[0]?.note || '',
      });

      return json({ ok: true, activity });
    }
    const holidayDateMatch = path.match(/^holidays\/(.+)$/);
    if (holidayDateMatch && method === 'DELETE') {
      const denied = requireAdmin();
      if (denied) return denied;
      const dateKey = decodeURIComponent(holidayDateMatch[1]).trim();
      const existing = await DB.prepare('SELECT type, note, locked_sites FROM custom_holidays WHERE date = ?').bind(dateKey).first() as { type?: string; note?: string; locked_sites?: string } | null;
      await DB.prepare('DELETE FROM custom_holidays WHERE date = ?').bind(dateKey).run();

      const actor = actorName;
      let desc = String(body?.description || '').trim();
      if (!desc) {
        if (existing?.type === 'PUBLIC_HOLIDAY') {
          desc = `Removed Public Holiday "${existing.note || 'Public Holiday'}" on ${dateKey}`;
        } else if (existing?.type === 'SHUTDOWN_PLANT') {
          const sites = parseLockedSites(existing.locked_sites);
          const sitesSuffix = sites.length > 0 ? ` (${sites.length >= SITE_ORDER.length ? 'All Sites' : sites.join(', ')})` : '';
          desc = `Removed Shutdown Plant${sitesSuffix} restriction on ${dateKey}`;
        } else if (existing?.type === 'NO_CUSTOMER_AUDITS') {
          desc = `Removed No Customer Audits restriction on ${dateKey}`;
        } else {
          desc = `Removed restriction on ${dateKey}`;
        }
      }

      const activity = await insertActivityLog(DB, {
        who: actor,
        text: desc,
        actionType: 'DELETE',
        entityType: 'HOLIDAY',
        color: '#d9534f',
        date: dateKey,
        note: existing?.note || '',
      });

      return json({ ok: true, activity });
    }
    if (method === 'DELETE' && path === 'holidays') {
      const denied = requireAdmin();
      if (denied) return denied;
      const dates = Array.isArray(body?.dates) ? body.dates : (body?.date ? [body.date] : []);
      for (const d of dates) {
        const dateKey = String(d || '').trim();
        if (dateKey) {
          await DB.prepare('DELETE FROM custom_holidays WHERE date = ?').bind(dateKey).run();
        }
      }

      const actor = actorName;
      let desc = String(body?.description || '').trim();
      const actionType = String(body?.actionType || 'DELETE').toUpperCase();
      if (!desc) {
        desc = dates.length > 1
          ? `Removed calendar restrictions on ${dates[0]} to ${dates[dates.length - 1]}`
          : `Removed calendar restriction on ${dates[0] || 'date'}`;
      }

      const activity = await insertActivityLog(DB, {
        who: actor,
        text: desc,
        actionType,
        entityType: 'HOLIDAY',
        color: '#d9534f',
        date: dates[0] || '',
      });

      return json({ ok: true, activity });
    }

    return json({ error: 'not found', path, method }, 404);
  } catch (err) {
    // The details go to the Worker log only; the browser gets a reference to quote to IT.
    const reference = crypto.randomUUID().slice(0, 8);
    console.error(JSON.stringify({
      level: 'error',
      reference,
      method,
      path,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    }));
    return json({ error: `Something went wrong on the server. Please try again, or give IT this reference: ${reference}.` }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const path = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
      return handleApi(request, env, path);
    }
    return env.ASSETS.fetch(request);
  },
};
