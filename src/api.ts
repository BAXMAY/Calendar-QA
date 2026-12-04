import type { Activity, ActivityLog, Assignment, Comment, Engineer, Order, Plant } from './types';
import { authClient, type AuthResult, type UserRecord } from './utils/authClient';

const BASE = '/api';

export interface ApiState {
  engineers: Engineer[];
  plants: Plant[];
  activePlants: Record<string, boolean>;
  orders: Order[];
  assignments: Assignment[];
  comments: Record<string, Comment[]>;
  activity: Activity[];
  activityLogs?: ActivityLog[];
  historyHasMore?: boolean;
  purposeOptions?: string[];
  customerDepartmentOptions?: string[];
  internalDepartmentOptions?: string[];
  departmentOptions?: string[];
  siteCodeOptions?: string[];
  siteColors?: Record<string, string>;
  customerOptions?: string[];
  endCustomerOptions?: string[];
  auditorOptions?: string[];
  targetPackageOptions?: string[];
  customerNameOptions?: string[];
  auditCategoryOptions?: string[];
  customHolidays?: CustomHolidayRecord[];
}

export type CustomHolidayType = 'PUBLIC_HOLIDAY' | 'SHUTDOWN_PLANT' | 'NO_CUSTOMER_AUDITS' | 'WORKING_DAY';

export interface CustomHolidayRecord {
  date: string; // 'YYYY-MM-DD'
  type: CustomHolidayType;
  note?: string;
  lockedSites?: string[];
  created_at?: string;
  updated_at?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Saves (any request that is not a GET) still waiting for the server, and how many have
// started in total. fetchFreshState uses them so a reload never undoes an unsaved change.
let pendingWrites = 0;
let writesStarted = 0;

async function req<T>(url: string, opts?: RequestInit): Promise<T> {
  const isWrite = (opts?.method || 'GET').toUpperCase() !== 'GET';
  if (!isWrite) return send<T>(url, opts);
  pendingWrites++;
  writesStarted++;
  try {
    return await send<T>(url, opts);
  } finally {
    pendingWrites--;
  }
}

async function send<T>(url: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(BASE + url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) {
    const raw = await res.text();
    let msg = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        msg = parsed.error.trim();
      }
    } catch {}
    if (res.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('calendar:unauthorized'));
    }
    throw new ApiError(res.status, msg || `Request failed (${res.status})`);
  }
  return res.json();
}

/** A row of the server change log (worker/changeLog.ts). */
export interface ChangeLogEntry {
  id: string;
  timestamp: string;
  user: { id: string; name: string };
  method: string;
  path: string;
  status: number;
  before: unknown;
  request: unknown;
}

export const api = {
  fetchState: () => req<ApiState>('/state'),
  /**
   * The server's current data, or null when a save was running before or during the request:
   * that save's change is already on screen and the server's answer may not include it yet.
   */
  fetchFreshState: async (): Promise<ApiState | null> => {
    if (pendingWrites > 0) return null;
    const startedBefore = writesStarted;
    const data = await req<ApiState>('/state');
    return pendingWrites > 0 || writesStarted !== startedBefore ? null : data;
  },

  // Shared History. The server records who made the change and when.
  addHistory: (entry: Pick<ActivityLog, 'actionType' | 'entityType' | 'description' | 'metadata'>) =>
    req<ActivityLog>('/history', { method: 'POST', body: JSON.stringify(entry) }),
  /** One page of the server change log (admins only), newest first. */
  fetchChangeLog: (limit: number, before?: { timestamp: string; id: string }) =>
    req<{ entries: ChangeLogEntry[]; hasMore: boolean }>(
      '/change-log?limit=' + limit +
        (before ? '&before=' + encodeURIComponent(before.timestamp) + '&beforeId=' + encodeURIComponent(before.id) : '')
    ),

  fetchHistory: (before: { timestamp: string; id: string }) =>
    req<{ entries: ActivityLog[]; hasMore: boolean }>(
      '/history?before=' + encodeURIComponent(before.timestamp) + '&beforeId=' + encodeURIComponent(before.id)
    ),

  createEngineer: (data: { id: string; name: string; role: string; site?: string; department?: string; subDepartments: string[] }) =>
    req('/engineers', { method: 'POST', body: JSON.stringify(data) }),
  updateEngineer: (id: string, data: { name: string; role: string; site?: string; department?: string; subDepartments: string[] }) =>
    req('/engineers/' + id, { method: 'PUT', body: JSON.stringify(data) }),
  deleteEngineer: (id: string) => req('/engineers/' + id, { method: 'DELETE' }),

  togglePlant: (id: string) => req('/plants/' + id + '/toggle', { method: 'POST' }),

  createOrder: (data: { id: string; code: string; customer: string; product: string; plant: string; purpose: string }) =>
    req('/orders', { method: 'POST', body: JSON.stringify(data) }),
  deleteOrder: (id: string) => req('/orders/' + id, { method: 'DELETE' }),

  createAssignment: (data: Partial<Assignment> & { id: string; eng: string; order: string }) =>
    req('/assignments', { method: 'POST', body: JSON.stringify(data) }),
  updateAssignment: (id: string, data: Partial<Assignment>) =>
    req('/assignments/' + id, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAssignment: (id: string) => req('/assignments/' + id, { method: 'DELETE' }),

  createComment: (assignmentId: string, data: Comment) =>
    req('/comments', { method: 'POST', body: JSON.stringify({ ...data, assignmentId }) }),
  deleteComment: (id: string) => req('/comments/' + id, { method: 'DELETE' }),

  logActivity: (data: { id: string; who: string; text: string; ago: string; color: string }) =>
    req('/activity', { method: 'POST', body: JSON.stringify(data) }),

  saveOption: (category: string, value: string, meta?: string) =>
    req('/options', { method: 'POST', body: JSON.stringify({ category, value, meta }) }),
  deleteOption: (category: string, value: string) =>
    req('/options', { method: 'DELETE', body: JSON.stringify({ category, value }) }),
  saveOptionOrder: (category: string, values: string[]) =>
    req('/options/reorder', { method: 'PUT', body: JSON.stringify({ category, values }) }),

  getHolidays: () => req<CustomHolidayRecord[]>('/holidays'),
  saveHoliday: (data: {
    date?: string;
    type?: CustomHolidayType;
    note?: string;
    lockedSites?: string[];
    items?: Array<{ date: string; type: CustomHolidayType; note?: string; lockedSites?: string[] }>;
    actor?: string;
    description?: string;
    actionType?: string;
  }) =>
    req<{ ok: boolean; activity?: Activity }>('/holidays', { method: 'POST', body: JSON.stringify(data) }),
  deleteHoliday: (date: string, meta?: { actor?: string; description?: string; actionType?: string }) =>
    req<{ ok: boolean; activity?: Activity }>('/holidays/' + encodeURIComponent(date), {
      method: 'DELETE',
      body: meta ? JSON.stringify(meta) : undefined,
    }),
  deleteHolidays: (dates: string[], meta?: { actor?: string; description?: string; actionType?: string }) =>
    req<{ ok: boolean; activity?: Activity }>('/holidays', {
      method: 'DELETE',
      body: JSON.stringify({ dates, ...meta }),
    }),
  resetHolidays: (year: number, meta?: { actor?: string; description?: string }) =>
    req<{ ok: boolean; activity?: Activity }>('/holidays/reset', {
      method: 'POST',
      body: JSON.stringify({ year, ...meta }),
    }),

  register: (userId: string, password: string, name?: string, registrationCode?: string): Promise<AuthResult> =>
    authClient.register(userId, password, name, registrationCode),
  login: (userId: string, password: string, rememberMe?: boolean): Promise<AuthResult> =>
    authClient.login(userId, password, rememberMe),
  resetPassword: (userId: string, currentPassword: string, newPassword: string): Promise<{ ok: boolean; message: string }> =>
    authClient.resetPassword(userId, currentPassword, newPassword),
};

export type { UserRecord, AuthResult };
