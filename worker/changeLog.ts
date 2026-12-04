// Server change log: the Worker records every change made through the API itself, in table
// change_log (migration 0023). Each row keeps who made the change and when (from the session and
// the server clock), the request that made it, and the record as it was just before. Passwords,
// password hashes and codes are removed first. The API has no route that edits or deletes rows.
//
// The History page stays the readable summary that the browser writes; this log is the record to
// rely on when it matters what actually changed.

/** Longest JSON kept for one value; larger values keep a short preview. */
export const MAX_STORED_CHARS = 20000;

/** Whether a request changes data and so belongs in the change log. */
export function isTrackedWrite(method: string, path: string): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return false;
  // Sign-in, sign-out and password changes by the account holder are not data changes; the
  // browser-written History and legacy activity feed are themselves logs.
  return !path.startsWith('auth/') && path !== 'history' && path !== 'activity';
}

export type BeforeTarget =
  | { kind: 'assignment' | 'order' | 'engineer' | 'comment' | 'plant' | 'user'; id: string }
  | { kind: 'holidays'; dates: string[] }
  | { kind: 'holidayYear'; year: number }
  | { kind: 'option'; category: string; value: string }
  | { kind: 'optionOrder'; category: string };

const dateList = (raw: unknown[]): string[] =>
  raw.map((d) => String(d || '').trim()).filter(Boolean).slice(0, 400);

/** Which stored record a change replaces or removes, so it can be read before the change. */
export function beforeTarget(method: string, path: string, body: any): BeforeTarget | null {
  const m = (re: RegExp) => path.match(re);
  let r: RegExpMatchArray | null;
  if ((method === 'PUT' || method === 'DELETE') && (r = m(/^assignments\/(.+)$/))) return { kind: 'assignment', id: r[1] };
  if ((method === 'PUT' || method === 'DELETE') && (r = m(/^orders\/(.+)$/))) return { kind: 'order', id: r[1] };
  if ((method === 'PUT' || method === 'DELETE') && (r = m(/^engineers\/(.+)$/))) return { kind: 'engineer', id: r[1] };
  if (method === 'DELETE' && (r = m(/^comments\/(.+)$/))) return { kind: 'comment', id: r[1] };
  if ((r = m(/^plants\/([^/]+)(\/toggle)?$/))) return { kind: 'plant', id: r[1] };
  if ((r = m(/^users\/([^/]+)(\/role|\/password)?$/))) return { kind: 'user', id: decodeURIComponent(r[1]) };
  if (method === 'DELETE' && (r = m(/^holidays\/(.+)$/))) return { kind: 'holidays', dates: dateList([decodeURIComponent(r[1])]) };
  if (method === 'POST' && path === 'holidays/reset') return { kind: 'holidayYear', year: Number(body?.year) || new Date().getFullYear() };
  if (method === 'POST' && path === 'holidays') {
    const items = Array.isArray(body?.items) ? body.items : body ? [body] : [];
    return { kind: 'holidays', dates: dateList(items.map((i: any) => i?.date)) };
  }
  if (method === 'DELETE' && path === 'holidays') {
    return { kind: 'holidays', dates: dateList(Array.isArray(body?.dates) ? body.dates : [body?.date]) };
  }
  if ((method === 'POST' || method === 'DELETE') && path === 'options' && body?.category && body?.value) {
    return { kind: 'option', category: String(body.category), value: String(body.value) };
  }
  if (method === 'PUT' && path === 'options/reorder' && body?.category) return { kind: 'optionOrder', category: '_order_' + String(body.category) };
  return null;
}

const rows = async (stmt: D1PreparedStatement) => ((await stmt.all()).results || []) as Record<string, unknown>[];

/** The record(s) a change is about to replace or remove; null for something new. */
export async function readBefore(DB: D1Database, target: BeforeTarget | null, method: string): Promise<unknown> {
  if (!target) return null;
  switch (target.kind) {
    case 'assignment':
      return DB.prepare('SELECT * FROM assignments WHERE id = ?').bind(target.id).first();
    case 'order': {
      const order = await DB.prepare('SELECT * FROM orders WHERE id = ?').bind(target.id).first();
      // Deleting an order also deletes its appointment days; keep them.
      return method === 'DELETE'
        ? { order, assignments: await rows(DB.prepare('SELECT * FROM assignments WHERE order_id = ?').bind(target.id)) }
        : order;
    }
    case 'engineer':
      return DB.prepare('SELECT * FROM engineers WHERE id = ?').bind(target.id).first();
    case 'comment':
      return DB.prepare('SELECT * FROM comments WHERE id = ?').bind(target.id).first();
    case 'plant':
      return {
        plant: await DB.prepare('SELECT * FROM plants WHERE id = ?').bind(target.id).first(),
        active: await DB.prepare('SELECT * FROM active_plants WHERE plant_id = ?').bind(target.id).first(),
      };
    case 'user':
      return DB.prepare('SELECT id, username, name, role, engineer_id, created_at FROM users WHERE id = ?').bind(target.id).first();
    case 'holidays':
      if (target.dates.length === 0) return [];
      return rows(DB.prepare(`SELECT * FROM custom_holidays WHERE date IN (${target.dates.map(() => '?').join(', ')})`).bind(...target.dates));
    case 'holidayYear':
      return rows(DB.prepare("SELECT * FROM custom_holidays WHERE date LIKE ? AND type IN ('PUBLIC_HOLIDAY', 'WORKING_DAY')").bind(`${target.year}-%`));
    case 'option':
      return rows(DB.prepare('SELECT * FROM options WHERE category = ? AND LOWER(value) = LOWER(?)').bind(target.category, target.value));
    case 'optionOrder':
      return rows(DB.prepare('SELECT * FROM options WHERE category = ?').bind(target.category));
  }
}

const SECRET_KEY = /pass|salt|token|secret|registrationcode/i;

/** A copy with every password, password hash, salt, token and registration code replaced. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) ? '[removed]' : redact(v)]));
  }
  return value;
}

/** JSON for a change_log column ('' for nothing); very large values keep a short preview. */
export function toStoredJson(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = JSON.stringify(redact(value));
  if (text.length <= MAX_STORED_CHARS) return text;
  return JSON.stringify({ truncated: true, length: text.length, preview: text.slice(0, 2000) });
}

export interface ChangeEntry {
  user: { id: string; name: string };
  method: string;
  path: string;
  status: number;
  before: unknown;
  request: unknown;
}

/** Adds one row. A failure is logged and does not undo the change it describes. */
export async function recordChange(DB: D1Database, entry: ChangeEntry): Promise<void> {
  try {
    await DB.prepare(
      'INSERT INTO change_log (id, created_at, user_id, user_name, method, path, status, before_json, request_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      'chg_' + crypto.randomUUID(),
      new Date().toISOString(),
      entry.user.id,
      entry.user.name,
      entry.method,
      entry.path.slice(0, 500),
      entry.status,
      toStoredJson(entry.before),
      toStoredJson(entry.request),
    ).run();
  } catch (e) {
    console.error(JSON.stringify({ level: 'error', where: 'change_log write', method: entry.method, path: entry.path, error: String(e) }));
  }
}

const parseStored = (text: unknown) => {
  if (typeof text !== 'string' || !text) return null;
  try { return JSON.parse(text); } catch { return text; }
};

/** Newest first, `limit` at a time; `before` continues from the last entry of the previous page. */
export async function readChangeLog(DB: D1Database, limit: number, before?: { timestamp: string; id: string }) {
  try {
    const stmt = before?.timestamp
      ? DB.prepare('SELECT * FROM change_log WHERE created_at < ? OR (created_at = ? AND id < ?) ORDER BY created_at DESC, id DESC LIMIT ?')
        .bind(before.timestamp, before.timestamp, before.id || '', limit + 1)
      : DB.prepare('SELECT * FROM change_log ORDER BY created_at DESC, id DESC LIMIT ?').bind(limit + 1);
    const found = await rows(stmt);
    return {
      entries: found.slice(0, limit).map((r) => ({
        id: r.id,
        timestamp: r.created_at,
        user: { id: r.user_id, name: r.user_name },
        method: r.method,
        path: r.path,
        status: r.status,
        before: parseStored(r.before_json),
        request: parseStored(r.request_json),
      })),
      hasMore: found.length > limit,
    };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}
