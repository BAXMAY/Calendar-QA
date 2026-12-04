import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { isDemoDevMode } from './demoData';
import type {
  ActionType,
  ActivityLog,
  Assignment,
  CreateDraft,
  Department,
  EditDraft,
  Engineer,
  EngineerForm,
  EntityType,
  Order,
  SiteAuditResult,
  State,
  SubDepartment,
} from './types';
import {
  STATUS_COLOR_MAP,
  STATUS_COLOR_LIST,
  calculateAuditStats,
  formatApptDisplayTitle,
  formatApptLogRef,
  formatAreaString,
  formatCardSubtitle,
  formatDMY,
  formatDateRange,
  getAppointmentQmsHost,
  getAssignmentDateFormatted,
  getAssignmentDateRange,
  getMissingFields,
  getSeriesSiblings,
  isAppointmentFormFullyFilled,
  isAppointmentFormIncomplete,
  isAppointmentIncomplete,
  isIncompleteAssignment,
  isInternalAssignment,
  resolveAuditStatus,
  isTodayWithinAssignmentRange,
  normalizeSite,
  normalizeSites,
  normalizeAuditResults,
  normalizeAssignment,
  parseTimestamp,
  sortSites,
  setConfiguredSiteOrder,
} from './types';
import {
  getHolidayForDate,
  getHolidayStyle,
  isBuiltinPublicHoliday,
  isDateCompletelyBlocked,
  isDateRestrictedToInternalAuditOnly,
  getShutdownSitesForRange,
  bookableDates,
  customerAuditClosedDays,
  SHUTDOWN_SITE_OPTIONS,
  setCustomHolidays,
  type HolidayInfo,
  type CustomHolidayType,
  type CustomHoliday,
} from './holidays';
import {
  dayLabels,
  dayNames,
  initialCustomerDepartmentOptions,
  initialInternalDepartmentOptions,
  initialPurposeOptions,
  initialSiteCodeOptions,
  initialSiteColors,
  initialState,
  getCurrentCalendarDefaults,
} from './data';
import { api, type ApiState } from './api';
import { authClient } from './utils/authClient';
import { getActiveDropdownOptions } from './utils/auditOptionsHelper';
import { findSiteConflicts, siteConflictMessage, slotISO } from './utils/siteBooking';

/** The days (yyyy-mm-dd) an appointment's whole series already holds. Day rules set after the
 *  booking do not apply to them, so the appointment can still be edited in place or moved away. */
const heldDatesOf = (all: Assignment[], a: Assignment): string[] =>
  getSeriesSiblings(all, a).map((x) => slotISO(x.week, x.day));

/** Identity tag that supplies a contextual CSSProperties type to a style literal. */
const sx = (o: CSSProperties): CSSProperties => o;

const splitPurposeValues = (value?: string): string[] =>
  Array.from(new Set(String(value || '').split(/[,/]/).map((part) => part.trim()).filter(Boolean)));

const parseDateToISO = (str?: string) => {
  if (!str) return '';
  const clean = str.trim();
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3 && parts[2].length === 4) {
      const dd = parts[0].padStart(2, '0');
      const mm = parts[1].padStart(2, '0');
      const yyyy = parts[2];
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return clean;
};

export const siteColorsOfAssignment = (a: Assignment, siteColors: Record<string, string>): string[] => {
  const siteStr = a.site1 || a.site2 || '';
  const sites = sortSites(siteStr.split(/[/,]/).map((s) => s.trim()).filter(Boolean));
  if (sites.length === 0) return ['#999999'];
  return sites.map((s) => siteColors[s] || siteColors[normalizeSite(s)] || '#999999');
};

export const getAccentBackground = (colors: string[]): string => {
  if (!colors || colors.length === 0) return '#999999';
  if (colors.length === 1) return colors[0];
  const stops = colors
    .map((c, i) => {
      const startPct = Math.round((i / colors.length) * 100);
      const endPct = Math.round(((i + 1) / colors.length) * 100);
      return `${c} ${startPct}%, ${c} ${endPct}%`;
    })
    .join(', ');
  return `linear-gradient(180deg, ${stops})`;
};

export const getAccentStyle = (colors: string[], borderPx = 3): CSSProperties => {
  if (!colors || colors.length === 0) return { borderLeft: `${borderPx}px solid #999999` };
  if (colors.length === 1) return { borderLeft: `${borderPx}px solid ${colors[0]}` };
  const stops = colors
    .map((c, i) => {
      const startPct = Math.round((i / colors.length) * 100);
      const endPct = Math.round(((i + 1) / colors.length) * 100);
      return `${c} ${startPct}%, ${c} ${endPct}%`;
    })
    .join(', ');
  return {
    borderLeft: `${borderPx}px solid transparent`,
    borderImage: `linear-gradient(180deg, ${stops}) 1`,
  };
};

export const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000; // 259,200,000 ms
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000; // 604,800,000 ms

export function isNewlyCreated(item?: { createdAt?: string | number }, nowMs: number = Date.now()): boolean {
  if (!item || !item.createdAt) return false;
  const t = parseTimestamp(item.createdAt);
  if (t <= 0) return false;
  return nowMs - t <= SEVEN_DAYS_MS && nowMs >= t;
}

export function isRecentlyUpdated(item?: { updatedAt?: string | number }, nowMs: number = Date.now()): boolean {
  if (!item || !item.updatedAt) return false;
  const t = parseTimestamp(item.updatedAt);
  if (t <= 0) return false;
  return nowMs - t <= THREE_DAYS_MS && nowMs >= t;
}

export type ApptPriority = 'incomplete' | 'recently_created' | 'recently_updated' | 'pending_result' | 'default';

export interface ApptCardColors {
  priority: ApptPriority;
  barBg: string;
  cardBorder: string;
  accentBg: string;
  titleColor: string;
  purposeColor: string;
  overrideCodeColor?: string;
}

/**
 * The month (an offset from June 2026) the Month view opens on. Month and Year views keep the
 * month they show. From Week view it is the current month when the current week is shown, and
 * otherwise the month that holds most of the week's working days (the month of its Wednesday).
 */
export function monthOffsetWhenOpeningMonth(
  from: State['timeScale'],
  weekOffset: number,
  monthOffset: number,
  todayWeekOffset: number,
  todayMonthOffset: number,
): number {
  if (from === 'month' || from === 'year') return monthOffset;
  if (weekOffset === todayWeekOffset) return todayMonthOffset;
  const wednesday = new Date(2026, 5, 29 + weekOffset * 7 + 2);
  return (wednesday.getFullYear() - 2026) * 12 + (wednesday.getMonth() - 5);
}

/**
 * A stored appointment ready for getApptCardColors: its type, and the date range of its whole
 * multi-day series, so every day of an appointment that has started is judged the same way the
 * Schedule cards judge it. Use for raw rows (Table rows, phone month dots).
 */
export function seriesCardInput<T extends Assignment>(a: T, all: readonly Assignment[]) {
  const { fromDate, toDate } = getAssignmentDateRange(a, all as Assignment[]);
  return { ...a, isInternal: isInternalAssignment(a), fromDate, toDate };
}

export function getApptCardColors(
  chip: {
    isIncomplete?: boolean;
    createdAt?: string | number;
    updatedAt?: string | number;
    isAuditDate?: boolean;
    fromDate?: Date | string;
    toDate?: Date | string;
    results?: Record<string, SiteAuditResult>;
    isInternal?: boolean;
    colors?: string[];
    color?: string;
    [key: string]: any;
  },
  nowMs: number = Date.now(),
  isChipView: boolean = false
): ApptCardColors {
  const status = resolveAuditStatus(chip, nowMs);

  // Title text: a Customer Audit is red until it is confirmed (records saved before the Confirm box
  // existed count as tentative, as in the Table and the Edit form); confirmed and Internal Audits are ink.
  const isInternal = typeof chip.isInternal === 'boolean' ? chip.isInternal : isInternalAssignment(chip);
  const textColorOverride = !isInternal && chip.confirmationStatus !== 'confirm' ? '#dc2626' : '#15191e';
  const defaultTitleColor = textColorOverride;
  const defaultPurposeColor = textColorOverride;
  // Priority 1: INCOMPLETE FORM (Soft Red)
  if (status === 'INCOMPLETE_DATA') {
    return {
      priority: 'incomplete',
      barBg: STATUS_COLOR_MAP.incomplete.bg,
      cardBorder: '1px solid ' + STATUS_COLOR_MAP.incomplete.border,
      accentBg: STATUS_COLOR_MAP.incomplete.color, // '#dc2626'
      titleColor: defaultTitleColor,
      purposeColor: defaultPurposeColor,
      overrideCodeColor: textColorOverride,
    };
  }

  // Priority 2: RECENTLY CREATED (Light Purple - 7 Days)
  if (status === 'NEW_DATA') {
    return {
      priority: 'recently_created',
      barBg: isChipView ? '#ede9fe' : STATUS_COLOR_MAP.new.bg,
      cardBorder: '1px solid ' + STATUS_COLOR_MAP.new.border,
      accentBg: STATUS_COLOR_MAP.new.color, // '#7c3aed'
      titleColor: defaultTitleColor, // PRESERVE typography colors
      purposeColor: defaultPurposeColor, // PRESERVE subtitle colors
      overrideCodeColor: textColorOverride,
    };
  }

  // Priority 3: RECENTLY UPDATED (Light Blue - 3 Days)
  if (status === 'UPDATED_DATA') {
    return {
      priority: 'recently_updated',
      barBg: isChipView ? '#e0f2fe' : '#f0f9ff', // soft light blue (bg-sky-50 / bg-blue-100)
      cardBorder: '1px solid #bae6fd',
      accentBg: STATUS_COLOR_MAP.updated.color, // '#0284c7'
      titleColor: defaultTitleColor, // PRESERVE typography colors
      purposeColor: defaultPurposeColor, // PRESERVE subtitle colors
      overrideCodeColor: textColorOverride,
    };
  }

  // Priority 4: PENDING AUDIT RESULT ON AUDIT DATE (Soft Yellow Warning State)
  if (status === 'PENDING_RESULT') {
    return {
      priority: 'pending_result',
      barBg: isChipView ? '#fef9c3' : '#fffbeb', // soft yellow (bg-yellow-100 / bg-amber-50)
      cardBorder: '1px solid #fde047', // border accent (border-amber-300 / #fde047)
      accentBg: STATUS_COLOR_MAP.pending.color, // '#d97706'
      titleColor: defaultTitleColor, // PRESERVE typography colors
      purposeColor: textColorOverride || '#78350f', // subtle warm amber/brown text accent
      overrideCodeColor: textColorOverride,
    };
  }

  // Priority 5: Complete Data (Green): audit results are saved
  return {
    priority: 'default',
    barBg: isChipView ? '#d1fae5' : STATUS_COLOR_MAP.complete.bg,
    cardBorder: '1px solid ' + STATUS_COLOR_MAP.complete.border,
    accentBg: STATUS_COLOR_MAP.complete.color, // '#059669'
    titleColor: defaultTitleColor,
    purposeColor: defaultPurposeColor,
    overrideCodeColor: textColorOverride,
  };
}

interface MonthChip {
  id?: string;
  code: string;
  purpose: string;
  rawPurpose?: string;
  qmsHost?: string;
  auditor?: string;
  engName: string;
  color?: string;
  colors?: string[];
  countTxt: string;
  dotStyle: CSSProperties;
  style: CSSProperties;
  isInternal: boolean;
  isIncomplete?: boolean;
  createdAt?: string | number;
  updatedAt?: string;
  isAuditDate?: boolean;
  fromDate?: Date | string;
  toDate?: Date | string;
  results?: Record<string, SiteAuditResult>;
  major?: number;
  minor?: number;
  ofi?: number;
  obs?: number;
  findings?: number;
  status?: string;
  confirmationStatus?: 'tentative' | 'confirm' | '';
  isCompleted?: boolean;
  resultSummary?: string;
  result?: any;
  onClick?: () => void;
}
interface MonthCell {
  blank: boolean;
  style: CSSProperties;
  dateNum?: string;
  dateISO?: string;
  holiday?: HolidayInfo | null;
  countTxt?: string;
  numStyle?: CSSProperties;
  countDotStyle?: CSSProperties;
  chips?: MonthChip[];
  more?: number;
  moreTxt?: string;
  onClick?: () => void;
  // Phone month grid: one status-colored dot per appointment (first 3), and a select that never opens a dialog.
  dots?: string[];
  count?: number;
  isToday?: boolean;
  isWeekend?: boolean;
  isAgendaDay?: boolean;
  onSelect?: () => void;
}

/** History entries that exist only in this browser (never stored on the server). Only these are cached locally. */
const unsyncedLogs = (logs?: ActivityLog[]): ActivityLog[] => (logs || []).filter((l) => !l.synced);

/** Server History entries carry only the user's name; add the initials the History table shows. */
const withInitials = (l: ActivityLog): ActivityLog => {
  const name = l.user?.name || 'Unknown user';
  const initials = name.split(/\s+/).filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase() || '?';
  return { ...l, user: { ...l.user, name, avatarInitials: l.user?.avatarInitials || initials } };
};

/** The appointment data from /api/state, shaped the way the app keeps it. */
const serverBookings = (data: ApiState) => ({
  engineers: (data.engineers || []).map((e) => ({ ...e, department: (e.department ? normalizeSite(e.department) : 'UTL1') as Department })),
  orders: (data.orders || []).map((o) => ({ ...o, plant: o.plant ? normalizeSites(o.plant) : o.plant })),
  assignments: (data.assignments || []).map(normalizeAssignment),
  comments: data.comments || {},
});

const idNumber = (id: string): number => {
  const m = /(\d+)$/.exec(id || '');
  return m ? parseInt(m[1], 10) : 0;
};

export function useScheduler() {
  const [state, setRaw] = useState<State>(initialState);
  const [saveError, setSaveError] = useState<string | null>(null);
  const handleUnauthorized = useCallback(() => {
    authClient.clearSession();
    setSaveError(null);
    setRaw((s) => (s.authed ? { ...s, authed: false, currentUser: { id: '', username: '', name: '', role: 'user' } } : s));
  }, []);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.addEventListener('calendar:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('calendar:unauthorized', handleUnauthorized);
  }, [handleUnauthorized]);
  // Set further down, once refreshBookings exists.
  const refreshBookingsRef = useRef<() => void>(() => {});
  const reportSaveFailure = (error: unknown) => {
    const status = (error as { status?: number } | null)?.status;
    const msg = error instanceof Error ? error.message : String(error);
    if (status === 401 || /authentication required/i.test(msg)) {
      handleUnauthorized();
      return;
    }
    if (status === 409) {
      // Someone else booked that site and day first. Show the calendar as the server has it.
      setSaveError(`This change was not saved: ${msg} The calendar now shows the latest bookings.`);
      refreshBookingsRef.current();
      return;
    }
    setSaveError(`A change could not be saved to the shared calendar. Check your connection and reload before continuing. (${msg})`);
  };
  // Periodic timer (every 15 seconds) to smoothly expire 7-day timers for newly created/updated appointments
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(Date.now());
    }, 15000);
    return () => clearInterval(timer);
  }, []);
  const [loading, setLoading] = useState(true);
  const ids = useRef({ id: 100 });

  const updateMaxId = useCallback((stateObj: State) => {
    const allIds: string[] = [
      ...stateObj.assignments.map((a) => a.id),
      ...stateObj.orders.map((o) => o.id),
      ...stateObj.engineers.map((e) => e.id),
      ...Object.values(stateObj.comments || {}).flat().map((c: any) => c?.id || ''),
    ];
    const maxIdNum = allIds.reduce((max, id) => Math.max(max, idNumber(id)), 0);
    if (maxIdNum >= ids.current.id) {
      ids.current.id = maxIdNum + 1;
    }
  }, []);

  useEffect(() => {
    updateMaxId(state);
  }, []);

  const setState = useCallback(
    (patch: Partial<State> | ((s: State) => Partial<State>)) => {
      setRaw((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
    },
    [],
  );

  const historyOnServerRef = useRef(false);
  const [historyLoadingOlder, setHistoryLoadingOlder] = useState(false);

  const logActivity = useCallback((
    actionType: ActionType,
    entityType: EntityType,
    description: string,
    metadata?: Record<string, any>
  ) => {
    // ISO (UTC) so History can sort, filter by date, and show the viewer's local time.
    const timestamp = new Date().toISOString();
    const localId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

    setRaw((prev) => {
      const uName = prev.currentUser?.name || prev.currentUser?.username || 'Unknown user';
      const uEmail = prev.currentUser?.email || undefined;
      const uInitials =
        prev.currentUser?.avatarInitials ||
        uName
          .split(' ')
          .map((n: string) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase() ||
        '?';

      const newLog: ActivityLog = {
        id: localId,
        timestamp,
        user: {
          name: uName,
          email: uEmail,
          avatarInitials: uInitials,
        },
        actionType,
        entityType,
        description,
        metadata,
      };

      const updatedLogs = [newLog, ...(prev.activityLogs || [])];
      try {
        const snap = localStorage.getItem('calendar_qa_snapshot');
        const parsed = snap ? JSON.parse(snap) : {};
        parsed.activityLogs = unsyncedLogs(updatedLogs);
        localStorage.setItem('calendar_qa_snapshot', JSON.stringify(parsed));
      } catch {}
      return { ...prev, activityLogs: updatedLogs };
    });

    // Store it in the shared History; the server's copy (real user and time) replaces the local one.
    api.addHistory({ actionType, entityType, description, metadata })
      .then((saved) => {
        setRaw((prev) => ({
          ...prev,
          activityLogs: (prev.activityLogs || []).map((l) => (l.id === localId ? withInitials({ ...saved, synced: true }) : l)),
        }));
      })
      .catch((err) => {
        // Before the server has History (or in frontend-only mode) the entry simply stays in this browser.
        if (historyOnServerRef.current) {
          setSaveError(`A History entry could not be saved to the server, so it is kept only in this browser. (${String(err)})`);
        }
      });
  }, []);

  useEffect(() => {
    const onResize = () => setRaw((s) => ({ ...s, vw: window.innerWidth }));
    window.addEventListener('resize', onResize);
    setRaw((s) => ({ ...s, vw: window.innerWidth }));
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (isDemoDevMode()) {
      setLoading(false);
      return;
    }
    authClient.getSession()
      .then((session) => {
        if (!session?.user) {
          authClient.clearSession();
          setRaw((s) => ({ ...s, authed: false, currentUser: { id: '', username: '', name: '', role: 'user' } }));
          return null;
        }
        setRaw((s) => ({ ...s, authed: true, currentUser: session.user }));
        return api.fetchState();
      })
      .then((data) => {
        if (!data) return;
        setRaw((s) => {
          const customerOptions = data.customerOptions || [];
          const endCustomerOptions = data.endCustomerOptions || [];

          // Once the authenticated API responds, D1 is the source of truth.
          // Do not merge stale optimistic snapshots back over server updates/deletes.
          const bookings = serverBookings(data);

          const auditorOptions = data.auditorOptions || [];
          const purposeOptions = data.purposeOptions || initialPurposeOptions;
          const customerDepartmentOptions = data.customerDepartmentOptions || initialCustomerDepartmentOptions;
          const internalDepartmentOptions = data.internalDepartmentOptions || initialInternalDepartmentOptions;
          const rawSiteCodes = data.siteCodeOptions || initialSiteCodeOptions;
          const siteCodeOptions: string[] = Array.from(new Set(rawSiteCodes.map((s: string) => normalizeSite(s))));
          const siteColors = (() => {
            const base: Record<string, string> = { ...initialSiteColors, ...(data.siteColors || {}) };
            for (const [k, v] of Object.entries(base)) {
              const norm = normalizeSite(k);
              if (!base[norm]) base[norm] = v;
            }
            return base;
          })();
          const targetPackageOptions = data.targetPackageOptions || [];
          const customerNameOptions = data.customerNameOptions || [];
          const auditCategoryOptions = data.auditCategoryOptions || [];

          // Customer values are master data: keep every value D1 returns, even if no appointment uses it yet.
          const nextCustomerOptions = customerOptions;
          const nextRemovedOptions: string[] = [];
          const nextFilterCompany = s.filterCompany || [];
          const nextMasterCreated = { ...(s.masterCreatedOptions || {}) };

          // History: the server's entries, plus any entry this browser could not store there (kept, marked as local).
          const serverHistory = Array.isArray(data.activityLogs) ? data.activityLogs.map((l) => withInitials({ ...l, synced: true })) : null;
          historyOnServerRef.current = serverHistory !== null;
          const nextActivityLogs = serverHistory
            ? (() => {
                const ids = new Set(serverHistory.map((l) => l.id));
                const localOnly = unsyncedLogs(s.activityLogs || []).filter((l) => !ids.has(l.id));
                return [...serverHistory, ...localOnly].sort((x, y) => String(y.timestamp).localeCompare(String(x.timestamp)));
              })()
            : (s.activityLogs || []);

          const customHolidaysMap: Record<string, CustomHoliday> = {};
          if (data.customHolidays && Array.isArray(data.customHolidays)) {
            for (const ch of data.customHolidays) {
              if (ch && ch.date) customHolidaysMap[ch.date] = ch;
            }
          }
          setCustomHolidays(customHolidaysMap);

          const mergedState = {
            ...s,
            ...bookings,
            plants: data.plants && data.plants.length ? data.plants : s.plants,
            activePlants: { ...s.activePlants, ...(data.activePlants || {}) },
            activity: data.activity || [],
            activityLogs: nextActivityLogs,
            historyOnServer: serverHistory !== null,
            historyHasMore: serverHistory !== null && Boolean(data.historyHasMore),
            purposeOptions,
            auditorOptions,
            customerDepartmentOptions,
            internalDepartmentOptions,
            siteCodeOptions,
            siteColors,
            customerOptions: nextCustomerOptions,
            endCustomerOptions,
            targetPackageOptions,
            customerNameOptions,
            auditCategoryOptions,
            removedOptions: nextRemovedOptions,
            filterCompany: nextFilterCompany,
            masterCreatedOptions: nextMasterCreated,
            customHolidays: customHolidaysMap,
          };

          try {
            localStorage.setItem('calendar_qa_snapshot', JSON.stringify({
              engineers: mergedState.engineers,
              orders: mergedState.orders,
              assignments: mergedState.assignments,
              comments: mergedState.comments,
              activity: mergedState.activity,
              activityLogs: unsyncedLogs(mergedState.activityLogs),
              purposeOptions: mergedState.purposeOptions,
              auditorOptions: mergedState.auditorOptions,
              targetPackageOptions: mergedState.targetPackageOptions,
              customerNameOptions: mergedState.customerNameOptions,
              auditCategoryOptions: mergedState.auditCategoryOptions,
              customerDepartmentOptions: mergedState.customerDepartmentOptions,
              internalDepartmentOptions: mergedState.internalDepartmentOptions,
              siteCodeOptions: mergedState.siteCodeOptions,
              siteColors: mergedState.siteColors,
              customerOptions: mergedState.customerOptions,
              endCustomerOptions: mergedState.endCustomerOptions,
              removedOptions: mergedState.removedOptions,
              masterCreatedOptions: mergedState.masterCreatedOptions,
              activePlants: mergedState.activePlants,
              plants: mergedState.plants,
            }));
          } catch {}

          const allIds: string[] = [
            ...mergedState.assignments.map((a: Assignment) => a.id),
            ...mergedState.orders.map((o) => o.id),
            ...mergedState.engineers.map((e) => e.id),
            ...Object.values(mergedState.comments).flat().map((c: any) => c.id),
          ];

          const maxIdNum = allIds.reduce((max, id) => Math.max(max, idNumber(id)), 0);

          if (maxIdNum >= ids.current.id) {
            ids.current.id = maxIdNum + 1;
          }

          return mergedState;
        });
      })
      .catch((err) => {
        console.warn('API load failed, using local data:', err);
        setSaveError(`Could not load the shared calendar from the server. The displayed data may be stale. (${String(err)})`);
      })
      .finally(() => setLoading(false));
  }, []);

  // Save local state snapshot to localStorage whenever persistent state changes
  useEffect(() => {
    if (loading) return;
    try {
      const snapshot = {
        engineers: state.engineers,
        orders: state.orders,
        assignments: state.assignments,
        comments: state.comments,
        activity: state.activity,
        // Only entries not yet on the server; the shared History is loaded from D1 on startup.
        activityLogs: unsyncedLogs(state.activityLogs),
        purposeOptions: state.purposeOptions,
        customerDepartmentOptions: state.customerDepartmentOptions,
        internalDepartmentOptions: state.internalDepartmentOptions,
        departmentOptions: state.departmentOptions,
        siteCodeOptions: state.siteCodeOptions,
        siteColors: state.siteColors,
        customerOptions: state.customerOptions,
        endCustomerOptions: state.endCustomerOptions,
        auditorOptions: state.auditorOptions,
        targetPackageOptions: state.targetPackageOptions,
        customerNameOptions: state.customerNameOptions,
        auditCategoryOptions: state.auditCategoryOptions,
        removedOptions: state.removedOptions,
        activePlants: state.activePlants,
        plants: state.plants,
        customHolidays: state.customHolidays,
      };
      localStorage.setItem('calendar_qa_snapshot', JSON.stringify(snapshot));
    } catch (e) {
      console.warn('Failed to save state snapshot:', e);
    }
  }, [
    loading,
    state.engineers,
    state.orders,
    state.assignments,
    state.comments,
    state.activity,
    state.activityLogs,
    state.purposeOptions,
    state.customerDepartmentOptions,
    state.internalDepartmentOptions,
    state.departmentOptions,
    state.siteCodeOptions,
    state.siteColors,
    state.customerOptions,
    state.endCustomerOptions,
    state.auditorOptions,
    state.targetPackageOptions,
    state.customerNameOptions,
    state.auditCategoryOptions,
    state.removedOptions,
    state.activePlants,
    state.plants,
    state.customHolidays,
  ]);

  const S = state;

  // ---- keep bookings current ----
  // Appointments are loaded once at startup, so without this a page left open for hours
  // would not know about bookings other people made since, and the date picker would offer
  // days that are already taken. Reload them when the Create or Edit dialog opens and when
  // the tab is shown again. A reload never overwrites a change still being saved.
  const refreshRetry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefreshAt = useRef(0);
  const refreshBookings = useCallback((attempt = 0) => {
    if (isDemoDevMode()) return;
    if (refreshRetry.current) clearTimeout(refreshRetry.current);
    refreshRetry.current = null;
    lastRefreshAt.current = Date.now();
    api.fetchFreshState()
      .then((data) => {
        if (!data) {
          if (attempt < 5) refreshRetry.current = setTimeout(() => refreshBookings(attempt + 1), 1000);
          return;
        }
        setRaw((s) => {
          const next = { ...s, ...serverBookings(data) };
          updateMaxId(next);
          return next;
        });
      })
      // Keep what is on screen; a 401 already signs the user out through calendar:unauthorized.
      .catch((err) => console.warn('Could not refresh bookings:', err));
  }, [updateMaxId]);
  refreshBookingsRef.current = refreshBookings;

  const bookingDialogOpen = S.createOpen || S.editOpen;
  useEffect(() => {
    if (S.authed && bookingDialogOpen) refreshBookings();
  }, [S.authed, bookingDialogOpen, refreshBookings]);

  useEffect(() => {
    if (!S.authed) return;
    const onShow = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshAt.current > 5000) refreshBookings();
    };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
      if (refreshRetry.current) clearTimeout(refreshRetry.current);
    };
  }, [S.authed, refreshBookings]);

  // ---- pure-ish helpers ----
  const hexA = (h: string, a: number) => {
    const n = parseInt(h.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const engById = (id: string) => S.engineers.find((e) => e.id === id);
  const orderById = (id: string) => S.orders.find((o) => o.id === id);
  const plantById = (id: string) => S.plants.find((p) => p.id === id) || { id: '', name: id || 'Unknown', loc: '', code: (id || '?').slice(0, 3).toUpperCase(), color: S.siteColors[id] || '#999', active: true };
  const initials = (name: string) =>
    name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const siteToSiteCode = (site: string): string => (site.startsWith('UTL3') || site.startsWith('U3') ? 'UTL3' : site.startsWith('UTL2') || site.startsWith('U2') ? 'UTL2' : 'UTL1');
  /** "CA" for Customer appointments, "IA" for Internal Audit. */
  const apptAbbr = (a: Assignment) => (isInternalAssignment(a) ? 'IA' : 'CA');
  /** Returns Customer name with CA prefix for Customer Audit or Area/topic with IA prefix for Internal Audit. */
  const apptTitle = (a: Assignment) => formatApptDisplayTitle(a, orderById(a.order));
  const fmtDate = (d: Date) => {
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
    return m + ' ' + d.getDate();
  };
  const fmtISO = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const weekAssignments = () => S.assignments.filter((a) => {
    if (a.week !== S.weekOffset) return false;
    if (!orderById(a.order) || !engById(a.eng)) return false;
    return true;
  });
  const monthBaseDate = () => new Date(2026, 5 + (S.monthOffset || 0), 1);
  /** Map an absolute date onto the seeded scheduling grid (week offset + weekday index). */
  const dateSlot = (d: Date) => {
    const base = new Date(2026, 5, 29);
    const diff = Math.round((d.getTime() - base.getTime()) / 86400000);
    return { weekOffset: Math.floor(diff / 7), wd: (d.getDay() + 6) % 7 };
  };
  const today = new Date();
  const todayWeekOffset = dateSlot(today).weekOffset;
  const todayMonthOffset = (today.getFullYear() - 2026) * 12 + (today.getMonth() - 5);
  const todayStr = today.getFullYear() + '-' + today.getMonth() + '-' + today.getDate();
  // Single predicate shared by the week calendar, month grid, and the dimming used in the
  // Person/Plant/Site/Timetable chip builders, so every surface honors the sidebar filters
  // identically. Reads the assignment's own site/customer/department where it has one
  // (matching the denormalized model), falling back to the order's for older/incomplete data.
  const matchesFilters = (a: Assignment, o: Order) => {
    if (S.filterEmp.length > 0) {
      const e = engById(a.eng);
      const apptAuditorStr = [a.auditor1 || '', a.auditor2 || '', e ? e.name : '', a.eng || ''].join(',');
      const apptAuditors = apptAuditorStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesEmp = S.filterEmp.some((filterVal) => {
        const f = filterVal.toLowerCase();
        const matchingEng = S.engineers.find((eng) => eng.id === filterVal);
        const engName = matchingEng ? matchingEng.name.toLowerCase() : '';
        return apptAuditors.includes(f) || (engName && apptAuditors.includes(engName));
      });
      if (!matchesEmp) return false;
    }

    if (S.filterCompany.length > 0) {
      const apptCustomerStr = a.customer || o.customer || '';
      const apptCustomers = apptCustomerStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesCompany = S.filterCompany.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return apptCustomers.includes(f) || apptCustomerStr.toLowerCase() === f;
      });
      if (!matchesCompany) return false;
    }

    if (S.filterSite.length > 0) {
      const apptSiteStr = a.site1 || a.site2 || o.plant || '';
      const apptSites = apptSiteStr.split('/').map((s) => normalizeSite(s.trim()).toLowerCase()).filter(Boolean);
      const matchesSite = S.filterSite.some((filterVal) => {
        const f = normalizeSite(filterVal.trim()).toLowerCase();
        return apptSites.includes(f);
      });
      if (!matchesSite) return false;
    }

    if (S.filterAuditTopic.length > 0) {
      const deptStr = a.department1 || a.department2 || '';
      const depts = deptStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesTopic = S.filterAuditTopic.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return depts.includes(f) || deptStr.toLowerCase() === f;
      });
      if (!matchesTopic) return false;
    }

    if (S.filterAuditType.length > 0) {
      const purposeStr = a.purpose || o.purpose || '';
      const purposes = splitPurposeValues(purposeStr).map((s) => s.toLowerCase());
      const matchesType = S.filterAuditType.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return purposes.includes(f) || purposeStr.toLowerCase() === f;
      });
      if (!matchesType) return false;
    }

    if (S.filterTargetPackage && S.filterTargetPackage.length > 0) {
      const pkgStr = a.targetPackage || '';
      const pkgs = pkgStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesPkg = S.filterTargetPackage.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return pkgs.includes(f) || pkgStr.toLowerCase() === f;
      });
      if (!matchesPkg) return false;
    }

    if (S.filterCustomerName && S.filterCustomerName.length > 0) {
      const cnStr = a.customerNames || '';
      const cns = cnStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesCn = S.filterCustomerName.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return cns.includes(f) || cnStr.toLowerCase() === f;
      });
      if (!matchesCn) return false;
    }

    if (S.filterAuditCategory && S.filterAuditCategory.length > 0) {
      const catStr = a.auditCategory || '';
      const cats = catStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchesCat = S.filterAuditCategory.some((filterVal) => {
        const f = filterVal.toLowerCase();
        return cats.includes(f) || catStr.toLowerCase() === f;
      });
      if (!matchesCat) return false;
    }

    if (S.filterApptType.length > 0 && !S.filterApptType.includes(apptAbbr(a))) return false;
    return true;
  };
  const chipDimmed = (a: Assignment) => {
    const o = orderById(a.order);
    if (!o) return false;
    if (!S.activePlants[o.plant]) return true;
    return !matchesFilters(a, o);
  };

  /** Group consecutive-day/multi-day audits into single campaigns; return CS, IA, and reconciled total */
  const summaryCounts = (assignments: Assignment[]) => {
    const stats = calculateAuditStats(assignments, orderById);
    return { cs: stats.customerAudits, ia: stats.internalAudits, total: stats.totalAudits };
  };
  /** Assignments (respecting sidebar filters) whose date falls within [start, end]. */
  const assignmentsInRange = (start: Date, end: Date) => {
    const out: Assignment[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const slot = dateSlot(d);
      if (slot.wd > 4) continue;
      for (const a of S.assignments) {
        if (a.week !== slot.weekOffset || a.day !== slot.wd) continue;
        const o = orderById(a.order);
        if (o && matchesFilters(a, o)) out.push(a);
      }
    }
    return out;
  };

  const uniqueActivityId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `act_${crypto.randomUUID()}`
      : `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const log = (who: string, text: string, color: string) => {
    api.logActivity({ id: uniqueActivityId(), who, text, ago: 'just now', color }).catch(reportSaveFailure);
    setState((s) => ({
      activity: [{ who, text, ago: 'just now', color }].concat(s.activity).slice(0, 9),
    }));
  };

  // ---- auth / nav ----
  const onAuthSuccess = (user?: { id: string; username: string; name?: string; role?: string }, _rememberMe = false) => {
    const sessionUser = user || { id: '', username: '', name: '', role: 'user' };
    const currentCalendar = getCurrentCalendarDefaults(new Date());
    authClient.persistSession(sessionUser);
    setState({
      authed: true,
      currentUser: sessionUser,
      page: 'schedule',
      timeScale: 'month',
      summaryYear: currentCalendar.year,
      weekOffset: currentCalendar.weekOffset,
      monthOffset: currentCalendar.monthOffset,
    });
  };
  const signIn = (user?: { id: string; username: string; name?: string; role?: string }) => onAuthSuccess(user);
  const loadOlderHistory = () => {
    const oldest = (S.activityLogs || []).filter((l) => l.synced).at(-1);
    if (!oldest || historyLoadingOlder) return;
    setHistoryLoadingOlder(true);
    api.fetchHistory({ timestamp: oldest.timestamp, id: oldest.id })
      .then((page) => {
        setRaw((prev) => {
          const have = new Set((prev.activityLogs || []).map((l) => l.id));
          const older = page.entries.filter((l) => !have.has(l.id)).map((l) => withInitials({ ...l, synced: true }));
          const all = [...(prev.activityLogs || []), ...older].sort((x, y) => String(y.timestamp).localeCompare(String(x.timestamp)));
          return { ...prev, activityLogs: all, historyHasMore: page.hasMore };
        });
      })
      .catch((err) => setSaveError(`Could not load older History from the server. (${String(err)})`))
      .finally(() => setHistoryLoadingOlder(false));
  };

  const signOut = async () => {
    try {
      await authClient.logout();
      setState({ authed: false, userMenuOpen: false, selected: null });
    } catch (err) {
      setSaveError(`Sign out could not reach the server. Your current session is still active. (${String(err)})`);
    }
  };
  const isAdminRole = (S.currentUser?.role || 'user').toLowerCase() === 'admin';
  useEffect(() => {
    if (!isAdminRole && S.page === 'admin') {
      setRaw((s) => (s.page === 'admin' ? { ...s, page: 'schedule' } : s));
    }
  }, [isAdminRole, S.page]);

  const goSchedule = () => setState({ page: 'schedule', userMenuOpen: false });
  const goTable = () => setState({ page: 'table', userMenuOpen: false, selected: null, sidebarOpen: false });
  const goAdmin = () => {
    if (!isAdminRole) return;
    setState({ page: 'admin', userMenuOpen: false, selected: null });
  };
  const goProfile = () => setState({ page: 'profile', userMenuOpen: false, selected: null, sidebarOpen: false });
  const goSummary = () => setState({ page: 'summary', userMenuOpen: false, selected: null, sidebarOpen: false });
  const goHistory = () => setState({ page: 'history', userMenuOpen: false, selected: null, sidebarOpen: false });
  const setScale = (sc: State['timeScale']) =>
    setState((s) => {
      const patch: Partial<State> = { timeScale: sc, selected: null, sidebarOpen: false };
      if (sc === 'month') {
        patch.monthOffset = monthOffsetWhenOpeningMonth(s.timeScale, s.weekOffset, s.monthOffset || 0, todayWeekOffset, todayMonthOffset);
      } else if (sc === 'week') {
        if (s.monthSelectedDate) {
          // a specific date was clicked in Month view — jump to its week
          patch.weekOffset = s.monthSelectedDate.weekOffset;
          patch.selectedDay = Math.min(4, s.monthSelectedDate.day);
        } else if ((s.monthOffset || 0) === todayMonthOffset) {
          // no date selected in the current month — open this week (the phone month view shows today's list)
          patch.weekOffset = todayWeekOffset;
          patch.selectedDay = Math.min(4, dateSlot(today).wd);
        } else {
          // no date selected — jump to the week containing the first day of the month currently being viewed
          const monthFirst = new Date(2026, 5 + (s.monthOffset || 0), 1);
          const base = new Date(2026, 5, 29);
          const diff = Math.round((monthFirst.getTime() - base.getTime()) / 86400000);
          patch.weekOffset = Math.floor(diff / 7);
        }
      }
      return patch;
    });
  const togglePlant = (pid: string) => {
    api.togglePlant(pid).catch(reportSaveFailure);
    setState((s) => ({ activePlants: { ...s.activePlants, [pid]: !s.activePlants[pid] } }));
  };
  const shiftWeek = (n: number) => setState((s) => ({ weekOffset: s.weekOffset + n, selected: null }));
  const shiftMonth = (n: number) => setState((s) => ({ monthOffset: (s.monthOffset || 0) + n, selected: null }));
  const setSelectedDay = (i: number) => setState({ selectedDay: i });
  const toggleSidebar = () => setState((s) => ({ sidebarOpen: !s.sidebarOpen }));
  const closeSidebar = () => setState({ sidebarOpen: false });
  const toggleFilterValue = (field: 'filterEmp' | 'filterSite' | 'filterCompany' | 'filterAuditType' | 'filterAuditTopic' | 'filterTargetPackage' | 'filterCustomerName' | 'filterAuditCategory' | 'adminFilterSite' | 'adminFilterDept', value: string) =>
    setState((s) => {
      const arr = s[field] as unknown as string[];
      const matchIdx = arr.findIndex(
        (v) =>
          v.toLowerCase().trim() === value.toLowerCase().trim() ||
          v.replace(/\s+/g, '').toLowerCase() === value.replace(/\s+/g, '').toLowerCase()
      );
      const nextArr = matchIdx !== -1
        ? arr.filter((_, idx) => idx !== matchIdx)
        : [...arr, value];
      if (field === 'filterAuditTopic') {
        const hasEHS = nextArr.includes('EHS');
        const legacyEhsSites = ['UTL1', 'UTL2', 'UTL3', 'U1', 'U2', 'U3'];
        const hasLegacySites = (s.siteCodeOptions || []).some((site) => legacyEhsSites.includes(normalizeSite(site)));
        const validSites = hasEHS && hasLegacySites ? legacyEhsSites : s.siteCodeOptions;
        return { filterAuditTopic: nextArr, filterSite: s.filterSite.filter((site) => validSites.includes(site) || validSites.includes(normalizeSite(site))) };
      }
      return { [field]: nextArr };
    });
  // narrowing the Type filter dynamically hides certain filters (Customer, Purpose, Target Package, Customer Name for IA;
  // Audit Category for CS). Drop any selected values of hidden filters so they don't silently narrow results.
  const toggleFilterApptType = (value: string) =>
    setState((s) => {
      const next = s.filterApptType.includes(value) ? s.filterApptType.filter((v) => v !== value) : [...s.filterApptType, value];
      const nextIsCS = next.length === 1 && next[0] === 'CA';
      const nextIsIA = next.length === 1 && next[0] === 'IA';

      let nextAuditTopic = s.filterAuditTopic;
      let nextAuditCategory = s.filterAuditCategory || [];
      let nextCompany = s.filterCompany;
      let nextAuditType = s.filterAuditType;
      let nextTargetPackage = s.filterTargetPackage || [];
      let nextCustomerName = s.filterCustomerName || [];

      if (nextIsCS) {
        // Hide Audit Category -> clear filterAuditCategory
        nextAuditCategory = [];
        // Keep only standards that belong to Customer Audit
        const csDepts = new Set([
          ...(s.customerDepartmentOptions || []).map((d) => d.toLowerCase()),
          ...s.assignments.flatMap((a) => (a.department1 || '').split(',').map((x) => x.trim().toLowerCase())).filter(Boolean),
        ]);
        nextAuditTopic = nextAuditTopic.filter((v) => csDepts.has(v.toLowerCase()));
      } else if (nextIsIA) {
        // Hide Customer, Purpose, Target Package, Customer Name -> clear them
        nextCompany = [];
        nextAuditType = [];
        nextTargetPackage = [];
        nextCustomerName = [];
        // Keep only standards that belong to Internal Audit
        const iaDepts = new Set([
          ...(s.internalDepartmentOptions || []).map((d) => d.toLowerCase()),
          ...s.assignments.flatMap((a) => (a.department2 || '').split(',').map((x) => x.trim().toLowerCase())).filter(Boolean),
        ]);
        nextAuditTopic = nextAuditTopic.filter((v) => iaDepts.has(v.toLowerCase()));
      }

      return {
        filterApptType: next,
        filterAuditTopic: nextAuditTopic,
        filterAuditCategory: nextAuditCategory,
        filterCompany: nextCompany,
        filterAuditType: nextAuditType,
        filterTargetPackage: nextTargetPackage,
        filterCustomerName: nextCustomerName,
      };
    });
  const openTimetable = (engId: string) => setState({ timetableOpenEng: engId, selected: null });
  const closeTimetable = () => setState({ timetableOpenEng: null });
  const clearFilters = () =>
    setState({ filterEmp: [], filterSite: [], filterCompany: [], filterAuditType: [], filterAuditTopic: [], filterTargetPackage: [], filterCustomerName: [], filterAuditCategory: [], filterApptType: [], activePlants: Object.fromEntries(S.plants.map((p) => [p.id, true])) });
  const openDayDialog = (weekOffset: number, day: number) => {
    const baseDate = new Date(2026, 5, 29);
    const targetDate = new Date(baseDate);
    targetDate.setDate(baseDate.getDate() + weekOffset * 7 + day);
    // A holiday stays closed, unless appointments were booked there before it became one:
    // they must still open so they can be edited or moved away.
    const hasAppointments = S.assignments.some((a) => a.week === weekOffset && a.day === day);
    if (isDateCompletelyBlocked(getHolidayForDate(targetDate, S.customHolidays)) && !hasAppointments) return;
    setState({ dayDialog: { weekOffset, day }, monthSelectedDate: { weekOffset, day } });
  };
  const closeDayDialog = () => setState({ dayDialog: null });
  /** Phone month view: show a day's appointments under the grid (any day, including weekends and holidays). */
  const selectMonthDay = (weekOffset: number, day: number) => setState({ monthSelectedDate: { weekOffset, day } });

  const copyWeek = () => {
    const off = S.weekOffset;
    const clones = S.assignments
      .filter((a) => a.week === todayWeekOffset)
      .map((a) => ({ ...a, id: 'a' + ids.current.id++, week: off }));
    clones.forEach((c) => api.createAssignment(c).catch(reportSaveFailure));
    setState((s) => ({ assignments: s.assignments.concat(clones) }));
    log('You', 'copied current week\'s plan', '#2756d6');
  };



  // ---- schedule mutations ----
  const select = (aid: string) => setState({ selected: aid, draft: '' });
  const createAssign = (orderId: string, engId: string, day: number) => {
    const id = 'a' + ids.current.id++;
    const week = S.weekOffset;
    const now = Date.now();
    const newA: Assignment = { id, eng: engId, order: orderId, day, week, createdAt: now };
    api.createAssignment(newA).catch(reportSaveFailure);
    setState((s) => ({
      assignments: s.assignments.concat([{ id, eng: engId, order: orderId, day, week: s.weekOffset, createdAt: now }]),
      selected: id,
    }));
    const ord = orderById(orderId);
    const eng = engById(engId);
    const a = S.assignments.find((x) => x.order === orderId && x.eng === engId && x.day === day);
    const name = a ? apptTitle(a) : (ord ? ord.customer || ord.product : 'appointment');
    if (eng) log('You', `staffed ${name} → ${eng.name.split(' ')[0]}, ${dayLabels[day]}`, '#2756d6');
  };
  const moveAssign = (aid: string, engId: string, day: number) => {
    const a = S.assignments.find((x) => x.id === aid);
    const nowIso = new Date().toISOString();
    api.updateAssignment(aid, { eng: engId, day, week: S.weekOffset, updatedAt: nowIso }).catch(reportSaveFailure);
    setState((s) => ({
      assignments: s.assignments.map((x) => (x.id === aid ? { ...x, eng: engId, day, week: s.weekOffset, updatedAt: nowIso } : x)),
      selected: aid,
    }));
    if (a) {
      const eng = engById(engId);
      if (eng) {
        log('You', `moved ${apptTitle(a)} → ${eng.name.split(' ')[0]}, ${dayLabels[day]}`, '#2756d6');
        const oldEng = engById(a.eng);
        const oldDate = new Date(2026, 5, 29 + a.week * 7 + a.day);
        const newDate = new Date(2026, 5, 29 + S.weekOffset * 7 + day);
        const oldDateStr = formatDMY(oldDate);
        const newDateStr = formatDMY(newDate);
        const isCust = a.sectionType !== 'internal';
        const ord = orderById(a.order);
        const apptRef = formatApptLogRef({
          isCustomer: isCust,
          customer: a.customer || ord?.customer,
          site: a.site1 || a.site2 || ord?.plant,
          standard: isCust ? (a.department1 || a.department2) : (a.department2 || a.department1),
          area: a.area,
          dateStr: oldDateStr,
        });
        if (oldDateStr !== newDateStr && oldEng?.name !== eng.name) {
          logActivity('UPDATE', 'APPOINTMENT', `Updated appointment "${apptRef}": changed [Date] to "${newDateStr}", [QMS Host] to "${eng.name}"`, { targetId: aid, dateRange: oldDateStr });
        } else if (oldDateStr !== newDateStr) {
          logActivity('UPDATE', 'APPOINTMENT', `Updated [Date] from "${oldDateStr}" to "${newDateStr}" in appointment "${apptRef}"`, { targetId: aid, dateRange: oldDateStr });
        } else if (oldEng?.name !== eng.name) {
          logActivity('UPDATE', 'APPOINTMENT', `Updated [QMS Host] from "${oldEng?.name || 'Unassigned'}" to "${eng.name}" in appointment "${apptRef}"`, { targetId: aid, dateRange: oldDateStr });
        }
      }
    }
  };
  const removeAssign = (aid: string, scope: 'day' | 'all' = 'all') => {
    const a = S.assignments.find((x) => x.id === aid);
    if (!a) return;

    if (scope === 'day') {
      api.deleteAssignment(aid).catch(reportSaveFailure);
      const targetDate = new Date(2026, 5, 29 + a.week * 7 + a.day);
      const targetDateStr = formatDMY(fmtISO(targetDate));
      const isCust = a.sectionType !== 'internal';
      const ord = orderById(a.order);
      const apptRef = formatApptLogRef({
        isCustomer: isCust,
        customer: a.customer || ord?.customer,
        site: a.site1 || a.site2 || ord?.plant,
        standard: isCust ? (a.department1 || a.department2) : (a.department2 || a.department1),
        area: a.area,
        dateStr: targetDateStr,
      });

      setState((s) => {
        const remaining = s.assignments.filter((x) => x.id !== aid);
        const comments = Object.fromEntries(Object.entries(s.comments).filter(([cid]) => cid !== aid));

        const targetCust = (a.customer || '').trim();
        const custLower = targetCust.toLowerCase();
        let nextRemovedOptions = s.removedOptions || [];
        let nextMasterCreated = { ...(s.masterCreatedOptions || {}) };

        const nextCustomerOptions = getActiveDropdownOptions(remaining, 'customer');
        const nextPurposeOptions = getActiveDropdownOptions(remaining, 'purpose');
        const nextTargetPackageOptions = getActiveDropdownOptions(remaining, 'targetPackage');
        const nextCustomerNameOptions = getActiveDropdownOptions(remaining, 'customerNames');
        const nextAuditCategoryOptions = getActiveDropdownOptions(remaining, 'auditCategory');
        const nextEndCustomerOptions = getActiveDropdownOptions(remaining, 'endCustomer');
        const nextCustomerDepartmentOptions = getActiveDropdownOptions(remaining.filter((x) => x.sectionType !== 'internal'), 'department1');
        const nextInternalDepartmentOptions = getActiveDropdownOptions(remaining.filter((x) => x.sectionType === 'internal'), 'department2');

        if (targetCust && !remaining.some((x) => (x.customer || '').trim().toLowerCase() === custLower)) {
          if (!nextRemovedOptions.some((r) => r.toLowerCase() === custLower)) {
            nextRemovedOptions = [...nextRemovedOptions, targetCust];
          }
          delete nextMasterCreated['customerOptions:' + custLower];
          api.deleteOption('customer_name', targetCust).catch(reportSaveFailure);
        }

        const nextFilterCompany = (s.filterCompany || []).filter((f) => nextCustomerOptions.some((c) => c.toLowerCase() === f.toLowerCase()));
        const nextFilterAuditType = (s.filterAuditType || []).filter((f) => nextPurposeOptions.some((p) => p.toLowerCase() === f.toLowerCase()));
        const nextFilterTargetPackage = (s.filterTargetPackage || []).filter((f) => nextTargetPackageOptions.some((p) => p.toLowerCase() === f.toLowerCase()));
        const nextFilterCustomerName = (s.filterCustomerName || []).filter((f) => nextCustomerNameOptions.some((n) => n.toLowerCase() === f.toLowerCase()));
        const nextFilterAuditCategory = (s.filterAuditCategory || []).filter((f) => nextAuditCategoryOptions.some((c) => c.toLowerCase() === f.toLowerCase()));
        const nextFilterAuditTopic = (s.filterAuditTopic || []).filter((f) => [...nextCustomerDepartmentOptions, ...nextInternalDepartmentOptions].some((t) => t.toLowerCase() === f.toLowerCase()));
        const nextAdminFilterDept = (s.adminFilterDept || []).filter((f) => [...nextCustomerDepartmentOptions, ...nextInternalDepartmentOptions].some((t) => t.toLowerCase() === f.toLowerCase()));

        const targetOrder = a.order;
        const isOrderStillUsed = Boolean(targetOrder && remaining.some((x) => x.order === targetOrder));
        if (targetOrder && !isOrderStillUsed) {
          api.deleteOrder(targetOrder).catch(reportSaveFailure);
        }
        const remainingOrders = (targetOrder && !isOrderStillUsed) ? s.orders.filter((o) => o.id !== targetOrder) : s.orders;

        try {
          localStorage.setItem('calendar_qa_comments', JSON.stringify(comments));
          const snapshot = {
            engineers: s.engineers,
            orders: remainingOrders,
            assignments: remaining,
            comments,
            activity: s.activity,
            customerOptions: nextCustomerOptions,
            auditCategoryOptions: nextAuditCategoryOptions,
            endCustomerOptions: nextEndCustomerOptions,
            purposeOptions: nextPurposeOptions,
            targetPackageOptions: nextTargetPackageOptions,
            customerNameOptions: nextCustomerNameOptions,
            customerDepartmentOptions: nextCustomerDepartmentOptions,
            internalDepartmentOptions: nextInternalDepartmentOptions,
            removedOptions: nextRemovedOptions,
            masterCreatedOptions: nextMasterCreated,
          };
          localStorage.setItem('calendar_qa_snapshot', JSON.stringify(snapshot));
        } catch {}

        return {
          assignments: remaining,
          orders: remainingOrders,
          comments,
          customerOptions: nextCustomerOptions,
          auditCategoryOptions: nextAuditCategoryOptions,
          endCustomerOptions: nextEndCustomerOptions,
          purposeOptions: nextPurposeOptions,
          targetPackageOptions: nextTargetPackageOptions,
          customerNameOptions: nextCustomerNameOptions,
          customerDepartmentOptions: nextCustomerDepartmentOptions,
          internalDepartmentOptions: nextInternalDepartmentOptions,
          removedOptions: nextRemovedOptions,
          filterCompany: nextFilterCompany,
          filterAuditType: nextFilterAuditType,
          filterTargetPackage: nextFilterTargetPackage,
          filterCustomerName: nextFilterCustomerName,
          filterAuditCategory: nextFilterAuditCategory,
          filterAuditTopic: nextFilterAuditTopic,
          adminFilterDept: nextAdminFilterDept,
          masterCreatedOptions: nextMasterCreated,
          selected: s.selected === aid ? null : s.selected,
          editOpen: s.editOpen && s.editDraft?.targetId === aid ? false : s.editOpen,
        };
      });

      log('You', `removed ${apptTitle(a)} date (${targetDateStr})`, '#d9534f');
      logActivity('DELETE', 'APPOINTMENT', `Deleted single day (${targetDateStr}) from appointment "${apptRef}"`, {
        targetId: aid,
        dateStr: targetDateStr,
        isDayOnly: true,
      });
      return;
    }

    // A multi-day appointment is several sibling assignments (same order + eng,
    // one per day) — remove the whole span, not just the single day clicked.
    const targetOrder = a.order;
    const targetSeries = a.seriesId;
    const targetGroup = a.groupId;
    const siblings = S.assignments.filter((x) =>
      x.id === aid ||
      (targetOrder && x.order === targetOrder) ||
      (targetSeries && x.seriesId === targetSeries) ||
      (targetGroup && x.groupId === targetGroup) ||
      (x.eng === a.eng && x.order === a.order)
    );
    const siblingIds = siblings.map((x) => x.id);

    // Delete assignments from database via API
    siblingIds.forEach((id) => api.deleteAssignment(id).catch(reportSaveFailure));
    if (targetOrder) {
      api.deleteOrder(targetOrder).catch(reportSaveFailure);
    }

    const deletedCustomers = Array.from(new Set(siblings.map((x) => (x.customer || '').trim()).filter(Boolean)));
    const deletedAuditCategories = Array.from(new Set(siblings.map((x) => (x.auditCategory || '').trim()).filter(Boolean)));
    const deletedEndCustomers = Array.from(new Set(siblings.map((x) => (x.endCustomer || '').trim()).filter(Boolean)));
    const deletedPurposes = Array.from(new Set(siblings.map((x) => (x.purpose || '').trim()).filter(Boolean)));
    const deletedDept1 = Array.from(
      new Set(
        siblings
          .flatMap((x) => (x.department1 || '').split(',').map((s) => s.trim()))
          .filter(Boolean)
      )
    );
    const deletedDept2 = Array.from(
      new Set(
        siblings
          .flatMap((x) => (x.department2 || '').split(',').map((s) => s.trim()))
          .filter(Boolean)
      )
    );
    const deletedTargetPackages = Array.from(
      new Set(
        siblings
          .flatMap((x) => (x.targetPackage || '').split(',').map((s) => s.trim()))
          .filter(Boolean)
      )
    );
    const deletedCustomerNames = Array.from(
      new Set(
        siblings
          .flatMap((x) => (x.customerNames || '').split(',').map((s) => s.trim()))
          .filter(Boolean)
      )
    );
    const deletedSites = Array.from(
      new Set(
        siblings.flatMap((x) => [
          ...(x.site1 || '').split('/').map((s) => s.trim()),
          ...(x.site2 || '').split('/').map((s) => s.trim()),
        ]).filter(Boolean)
      )
    );
    const deletedAuditors = Array.from(
      new Set(
        siblings.flatMap((x) => [
          ...(x.auditor1 || '').split(',').map((s) => s.trim()),
          ...(x.auditor2 || '').split(',').map((s) => s.trim()),
        ]).filter(Boolean)
      )
    );

    setState((s) => {
      const siblingSet = new Set(siblingIds);
      const remainingAssignments = s.assignments.filter((x) => !siblingSet.has(x.id));
      const remainingOrders = targetOrder ? s.orders.filter((o) => o.id !== targetOrder) : s.orders;
      const comments = Object.fromEntries(Object.entries(s.comments).filter(([cid]) => !siblingSet.has(cid)));
      let nextMasterCreatedOptions = { ...(s.masterCreatedOptions || {}) };

      const nextCustomerOptions = getActiveDropdownOptions(remainingAssignments, 'customer');
      const nextAuditCategoryOptions = getActiveDropdownOptions(remainingAssignments, 'auditCategory');
      const nextEndCustomerOptions = getActiveDropdownOptions(remainingAssignments, 'endCustomer');
      const nextPurposeOptions = getActiveDropdownOptions(remainingAssignments, 'purpose');
      const nextTargetPackageOptions = getActiveDropdownOptions(remainingAssignments, 'targetPackage');
      const nextCustomerNameOptions = getActiveDropdownOptions(remainingAssignments, 'customerNames');
      const nextCustomerDepartmentOptions = getActiveDropdownOptions(remainingAssignments.filter((x) => x.sectionType !== 'internal'), 'department1');
      const nextInternalDepartmentOptions = getActiveDropdownOptions(remainingAssignments.filter((x) => x.sectionType === 'internal'), 'department2');
      let nextRemovedOptions = s.removedOptions || [];

      for (const cat of deletedAuditCategories) {
        const catLower = cat.toLowerCase();
        const isStillUsed = remainingAssignments.some(
          (x) => (x.auditCategory || '').trim().toLowerCase() === catLower
        );
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['auditCategoryOptions:' + catLower];
          api.deleteOption('audit_category', cat).catch(reportSaveFailure);
        }
      }

      // Manage Options Cleanup: Prune customer if only referenced in deleted appointment
      for (const cust of deletedCustomers) {
        const custLower = cust.toLowerCase();
        const isCustStillUsed = remainingAssignments.some(
          (x) => (x.customer || '').trim().toLowerCase() === custLower
        );
        if (!isCustStillUsed) {
          if (!nextRemovedOptions.some((r) => r.toLowerCase() === custLower)) {
            nextRemovedOptions = [...nextRemovedOptions, cust];
          }
          delete nextMasterCreatedOptions['customerOptions:' + custLower];
          api.deleteOption('customer_name', cust).catch(reportSaveFailure);
        }
      }

      for (const endCust of deletedEndCustomers) {
        const endCustLower = endCust.toLowerCase();
        const isStillUsed = remainingAssignments.some(
          (x) => (x.endCustomer || '').trim().toLowerCase() === endCustLower
        );
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['endCustomerOptions:' + endCustLower];
          api.deleteOption('end_customer', endCust).catch(reportSaveFailure);
        }
      }

      for (const purp of deletedPurposes) {
        const purpLower = purp.toLowerCase();
        const isPurpStillUsed = remainingAssignments.some(
          (x) => (x.purpose || '').trim().toLowerCase() === purpLower
        );
        if (!isPurpStillUsed) {
          delete nextMasterCreatedOptions['purposeOptions:' + purpLower];
          api.deleteOption('purpose', purp).catch(reportSaveFailure);
        }
      }

      let nextSiteCodeOptions = s.siteCodeOptions || [];
      let nextFilterSite = s.filterSite || [];
      for (const site of deletedSites) {
        const siteLower = site.toLowerCase();
        const isSiteStillUsed = remainingAssignments.some((x) => {
          const s1 = (x.site1 || '').split('/').map((s) => s.trim().toLowerCase());
          const s2 = (x.site2 || '').split('/').map((s) => s.trim().toLowerCase());
          return s1.includes(siteLower) || s2.includes(siteLower);
        });
        if (!isSiteStillUsed) {
          const isMaster = (s.masterCreatedOptions && s.masterCreatedOptions['siteCodeOptions:' + siteLower]) ||
            initialSiteCodeOptions.some((init) => init.toLowerCase() === siteLower);
          if (!isMaster) {
            nextSiteCodeOptions = nextSiteCodeOptions.filter((s) => s.trim().toLowerCase() !== siteLower);
            nextFilterSite = nextFilterSite.filter((f) => f.trim().toLowerCase() !== siteLower);
            api.deleteOption('site_code', site).catch(reportSaveFailure);
          }
        }
      }

      let nextAuditorOptions = s.auditorOptions || [];
      let nextEngineers = s.engineers;
      let nextFilterEmp = s.filterEmp || [];

      // Protected master records from Manage page
      const masterAuditorSet = new Set(
        s.engineers
          .filter((e) => e.isMaster !== false)
          .map((e) => e.name.trim().toLowerCase())
      );

      for (const aud of deletedAuditors) {
        const audLower = aud.toLowerCase();
        const isAudStillUsed = remainingAssignments.some((x) => {
          const list1 = (x.auditor1 || '').split(',').map((s) => s.trim().toLowerCase());
          const list2 = (x.auditor2 || '').split(',').map((s) => s.trim().toLowerCase());
          return list1.includes(audLower) || list2.includes(audLower);
        });

        if (!isAudStillUsed) {
          const isMaster = masterAuditorSet.has(audLower) || !!(s.masterCreatedOptions && s.masterCreatedOptions['auditorOptions:' + audLower]);
          if (!isMaster) {
            nextAuditorOptions = nextAuditorOptions.filter((a) => a.toLowerCase() !== audLower);
            api.deleteOption('auditor', aud).catch(reportSaveFailure);

            const adhocEng = nextEngineers.find((e) => e.name.toLowerCase() === audLower && e.isMaster === false);
            if (adhocEng) {
              const engUsedInRemaining = remainingAssignments.some((x) => x.eng === adhocEng.id);
              if (!engUsedInRemaining) {
                nextEngineers = nextEngineers.filter((e) => e.id !== adhocEng.id);
                api.deleteEngineer(adhocEng.id).catch(reportSaveFailure);
              }
            }
            nextFilterEmp = nextFilterEmp.filter((f) => f.toLowerCase() !== audLower);
          }
        }
      }

      for (const dept of deletedDept1) {
        const deptLower = dept.toLowerCase();
        const isStillUsed = remainingAssignments.some((x) => {
          const depts = (x.department1 || '').split(',').map((s) => s.trim().toLowerCase());
          return depts.includes(deptLower);
        });
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['customerDepartmentOptions:' + deptLower];
          api.deleteOption('customer_department', dept).catch(reportSaveFailure);
        }
      }

      for (const dept of deletedDept2) {
        const deptLower = dept.toLowerCase();
        const isStillUsed = remainingAssignments.some((x) => {
          const depts = (x.department2 || '').split(',').map((s) => s.trim().toLowerCase());
          return depts.includes(deptLower);
        });
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['internalDepartmentOptions:' + deptLower];
          api.deleteOption('internal_department', dept).catch(reportSaveFailure);
        }
      }

      for (const pkg of deletedTargetPackages) {
        const pkgLower = pkg.toLowerCase();
        const isStillUsed = remainingAssignments.some((x) => {
          const pkgs = (x.targetPackage || '').split(',').map((s) => s.trim().toLowerCase());
          return pkgs.includes(pkgLower);
        });
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['targetPackageOptions:' + pkgLower];
          api.deleteOption('target_package', pkg).catch(reportSaveFailure);
        }
      }

      for (const cn of deletedCustomerNames) {
        const cnLower = cn.toLowerCase();
        const isStillUsed = remainingAssignments.some((x) => {
          const cns = (x.customerNames || '').split(',').map((s) => s.trim().toLowerCase());
          return cns.includes(cnLower);
        });
        if (!isStillUsed) {
          delete nextMasterCreatedOptions['customerNameOptions:' + cnLower];
          api.deleteOption('customer_names', cn).catch(reportSaveFailure);
        }
      }

      const nextFilterCompany = (s.filterCompany || []).filter((f) => nextCustomerOptions.some((c) => c.toLowerCase() === f.toLowerCase()));
      const nextFilterAuditType = (s.filterAuditType || []).filter((f) => nextPurposeOptions.some((p) => p.toLowerCase() === f.toLowerCase()));
      const nextFilterTargetPackage = (s.filterTargetPackage || []).filter((f) => nextTargetPackageOptions.some((p) => p.toLowerCase() === f.toLowerCase()));
      const nextFilterCustomerName = (s.filterCustomerName || []).filter((f) => nextCustomerNameOptions.some((n) => n.toLowerCase() === f.toLowerCase()));
      const nextFilterAuditCategory = (s.filterAuditCategory || []).filter((f) => nextAuditCategoryOptions.some((c) => c.toLowerCase() === f.toLowerCase()));
      const nextFilterAuditTopic = (s.filterAuditTopic || []).filter((f) => [...nextCustomerDepartmentOptions, ...nextInternalDepartmentOptions].some((t) => t.toLowerCase() === f.toLowerCase()));
      const nextAdminFilterDept = (s.adminFilterDept || []).filter((f) => [...nextCustomerDepartmentOptions, ...nextInternalDepartmentOptions].some((t) => t.toLowerCase() === f.toLowerCase()));

      // Sync local storage snapshots so fresh reloads reflect state changes immediately
      try {
        localStorage.setItem('calendar_qa_comments', JSON.stringify(comments));
        const snapshot = {
          engineers: nextEngineers,
          orders: remainingOrders,
          assignments: remainingAssignments,
          comments,
          activity: s.activity,
          customerOptions: nextCustomerOptions,
          auditCategoryOptions: nextAuditCategoryOptions,
          endCustomerOptions: nextEndCustomerOptions,
          purposeOptions: nextPurposeOptions,
          targetPackageOptions: nextTargetPackageOptions,
          customerNameOptions: nextCustomerNameOptions,
          siteCodeOptions: nextSiteCodeOptions,
          auditorOptions: nextAuditorOptions,
          customerDepartmentOptions: nextCustomerDepartmentOptions,
          internalDepartmentOptions: nextInternalDepartmentOptions,
          removedOptions: nextRemovedOptions,
          masterCreatedOptions: nextMasterCreatedOptions,
        };
        localStorage.setItem('calendar_qa_snapshot', JSON.stringify(snapshot));
      } catch {}

      return {
        assignments: remainingAssignments,
        orders: remainingOrders,
        comments,
        engineers: nextEngineers,
        customerOptions: nextCustomerOptions,
        auditCategoryOptions: nextAuditCategoryOptions,
        endCustomerOptions: nextEndCustomerOptions,
        purposeOptions: nextPurposeOptions,
        targetPackageOptions: nextTargetPackageOptions,
        customerNameOptions: nextCustomerNameOptions,
        siteCodeOptions: nextSiteCodeOptions,
        auditorOptions: nextAuditorOptions,
        customerDepartmentOptions: nextCustomerDepartmentOptions,
        internalDepartmentOptions: nextInternalDepartmentOptions,
        removedOptions: nextRemovedOptions,
        masterCreatedOptions: nextMasterCreatedOptions,
        filterCompany: nextFilterCompany,
        filterSite: nextFilterSite,
        filterAuditType: nextFilterAuditType,
        filterTargetPackage: nextFilterTargetPackage,
        filterCustomerName: nextFilterCustomerName,
        filterAuditCategory: nextFilterAuditCategory,
        filterAuditTopic: nextFilterAuditTopic,
        adminFilterDept: nextAdminFilterDept,
        filterEmp: nextFilterEmp,
        selected: s.selected && siblingSet.has(s.selected) ? null : s.selected,
        editOpen: s.editOpen && s.editDraft?.targetId && siblingSet.has(s.editDraft.targetId) ? false : s.editOpen,
      };
    });
    log('You', `removed ${apptTitle(a)} appointment`, '#d9534f');
    const dateFormatted = getAssignmentDateFormatted(a, S.assignments);
    const isCust = a.sectionType !== 'internal';
    const ord = orderById(a.order);
    const apptRef = formatApptLogRef({
      isCustomer: isCust,
      customer: a.customer || ord?.customer,
      site: a.site1 || a.site2 || ord?.plant,
      standard: isCust ? (a.department1 || a.department2) : (a.department2 || a.department1),
      area: a.area,
      dateStr: dateFormatted,
    });
    logActivity('DELETE', 'APPOINTMENT', `Deleted appointment "${apptRef}"`, {
      targetId: aid,
      apptName: apptRef,
      dateRange: dateFormatted,
    });
  };
  const duplicate = (aid: string) => {
    const a = S.assignments.find((x) => x.id === aid);
    if (!a) return;
    const nd = a.day < 4 ? a.day + 1 : a.day - 1;
    const id = 'a' + ids.current.id++;
    const clone = { ...a, id, day: nd, createdAt: new Date().toISOString(), updatedAt: undefined };
    api.createAssignment(clone).catch(reportSaveFailure);
    setState((s) => ({ assignments: s.assignments.concat([clone]), selected: id }));
    log('You', `duplicated ${apptTitle(a)} → ${dayLabels[nd]}`, '#2756d6');
    const isCust = clone.sectionType !== 'internal';
    const ord = orderById(clone.order);
    const cloneDate = new Date(2026, 5, 29 + clone.week * 7 + clone.day);
    const cloneDateStr = formatDMY(cloneDate);
    const apptRef = formatApptLogRef({
      isCustomer: isCust,
      customer: clone.customer || ord?.customer,
      site: clone.site1 || clone.site2 || ord?.plant,
      standard: isCust ? (clone.department1 || clone.department2) : (clone.department2 || clone.department1),
      area: clone.area,
      dateStr: cloneDateStr,
    });
    logActivity('CREATE', 'APPOINTMENT', `Created appointment "${apptRef}" (duplicated)`, {
      targetId: id,
      apptName: apptRef,
      dateRange: cloneDateStr,
    });
  };
  const addComment = () => {
    const aid = S.selected;
    const t = S.draft.trim();
    if (!aid || !t) return;
    const comment = { id: 'c' + ids.current.id++, who: 'You', initials: 'YO', text: t, ago: 'just now', color: '#2756d6' };
    api.createComment(aid, comment).catch(reportSaveFailure);
    setState((s) => {
      const list = (s.comments[aid] || []).concat([comment]);
      const nextComments = { ...s.comments, [aid]: list };
      try {
        localStorage.setItem('calendar_qa_comments', JSON.stringify(nextComments));
      } catch {}
      return { comments: nextComments, draft: '' };
    });
    const a = S.assignments.find((x) => x.id === aid);
    if (a) {
      log('You', `noted on ${apptTitle(a)}`, '#2756d6');
    }
  };
  const removeComment = (aid: string, commentId: string) => {
    api.deleteComment(commentId).catch(reportSaveFailure);
    setState((s) => {
      const nextComments = {
        ...s.comments,
        [aid]: (s.comments[aid] || []).filter((c) => c.id !== commentId),
      };
      try {
        localStorage.setItem('calendar_qa_comments', JSON.stringify(nextComments));
      } catch {}
      return { comments: nextComments };
    });
  };

  // ---- create modal ----
  const openCreate = () => {
    setState({
      createOpen: true,
      userMenuOpen: false,
      sidebarOpen: false,
      createDraft: { order: '', eng: '', day: 0, dateFrom: '', dateTo: '', sectionType: 'customer', purpose: '', standard: '', department1: '', site: '', site1: '', customer: '', endCustomer: '', targetPackage: '', customerNames: '', auditCategory: '', auditor: '', auditor1: '', department2: '', site2: '', area: '', auditor2: '', qmsHost: '', department: undefined },
    });
  };
  const openCreateAt = (engId: string, day: number) => {
    const baseDate = new Date(2026, 5, 29);
    const targetDate = new Date(baseDate);
    targetDate.setDate(baseDate.getDate() + S.weekOffset * 7 + day);
    const hol = getHolidayForDate(targetDate, S.customHolidays);
    if (isDateCompletelyBlocked(hol)) return;
    const isInternalOnly = isDateRestrictedToInternalAuditOnly(hol);
    const targetISO = fmtISO(targetDate);
    setState({
      createOpen: true,
      userMenuOpen: false,
      createDraft: {
        order: '',
        eng: engId,
        day,
        dateFrom: targetISO,
        dateTo: targetISO,
        sectionType: isInternalOnly ? 'internal' : 'customer',
        purpose: '',
        standard: '',
        department1: '',
        site: '',
        site1: '',
        customer: '',
        endCustomer: '',
        targetPackage: '',
        customerNames: '',
        auditCategory: '',
        auditor: '',
        auditor1: '',
        department2: '',
        site2: '',
        area: '',
        auditor2: '',
        qmsHost: '',
        department: undefined,
      },
    });
  };
  const openCreateWithDate = (dateIso?: string) => {
    const d = dateIso || '';
    let isInternalOnly = false;
    if (d) {
      const parsed = new Date(d + 'T00:00:00');
      const hol = getHolidayForDate(parsed, S.customHolidays);
      if (isDateCompletelyBlocked(hol)) return;
      isInternalOnly = isDateRestrictedToInternalAuditOnly(hol);
    }
    setState({
      createOpen: true,
      userMenuOpen: false,
      dayDialog: null,
      createDraft: {
        order: '', eng: '', day: 0,
        dateFrom: d, dateTo: d,
        sectionType: isInternalOnly ? 'internal' : 'customer',
        purpose: '', standard: '', department1: '', site: '', site1: '', customer: '', endCustomer: '', targetPackage: '', customerNames: '', auditCategory: '', auditor: '', auditor1: '', department2: '', site2: '', area: '', auditor2: '', qmsHost: '', department: undefined
      },
    });
  };
  const closeCreate = () => setState({ createOpen: false });
  const setDraft = (patch: Partial<CreateDraft>) =>
    setState((s) => ({ createDraft: { ...s.createDraft, warn: false, warnText: '', ...patch } }));
  const submitCreate = () => {
    const d = S.createDraft;
    const isInternal = d.sectionType === 'internal';
    const hasIdentifier = isInternal
      ? Boolean(d.auditCategory?.trim() || d.area?.trim() || d.department2?.trim() || d.site2?.trim() || d.auditor2?.trim())
      : Boolean(d.customer?.trim() || d.department1?.trim() || d.site1?.trim() || d.customerNames?.trim() || d.purpose?.trim() || d.auditor1?.trim());

    if (!hasIdentifier) {
      setState((s) => ({
        createDraft: {
          ...s.createDraft,
          warn: true,
          warnText: isInternal
            ? 'Please enter at least an Audit Category, Standard, or Area.'
            : 'Please enter at least a Customer or Department.',
        },
      }));
      return;
    }

    if (d.dateFrom && d.dateTo && d.dateFrom > d.dateTo) {
      setState((s) => ({
        createDraft: {
          ...s.createDraft,
          warn: true,
          warnText: 'Date From cannot be after Date To',
        },
      }));
      return;
    }

    const todayISO = fmtISO(new Date());
    const dateFrom = d.dateFrom || todayISO;
    const dateTo = d.dateTo || dateFrom;

    const cleanStr = (s?: string) => (s || '').replace(/^\$+/, '').trim();
    // Multi-auditor: parse comma-separated; use primary name for engineer record
    const auditorRaw = (d.sectionType === 'customer' ? d.auditor1 : d.auditor2) || '';
    const auditorPrimary = cleanStr(auditorRaw.split(',')[0]) || 'Unassigned';
    const existingEng = S.engineers.find((e) => e.name.toLowerCase() === auditorPrimary.toLowerCase());
    const engId = existingEng ? existingEng.id : 'e' + ids.current.id++;
    const hostDept: Department | undefined = existingEng?.department === 'Non-QA' ? 'Non-QA' : (existingEng?.department === 'QA' ? 'QA' : undefined);
    const newAssignments: Assignment[] = [];
    const orderId = 'o' + ids.current.id++;
    const seriesId = 's_' + orderId;
    const start = new Date(dateFrom + 'T00:00:00');
    const end = new Date(dateTo + 'T00:00:00');

    if (d.sectionType === 'customer') {
      const closed = customerAuditClosedDays(dateFrom, dateTo, [], S.customHolidays);
      if (closed.length > 0) {
        setState((s) => ({
          createDraft: {
            ...s.createDraft,
            warn: true,
            warnText: `Customer Audits are not permitted on ${closed.join(', ')} (No Customer Audits restriction). Please choose another day or select Internal Audit.`,
          },
        }));
        return;
      }
    }

    if (d.sectionType === 'internal') {
      const { sites: shutdownSites, dateMap } = getShutdownSitesForRange(dateFrom, dateTo, S.customHolidays);
      if (shutdownSites.length > 0 && d.site2) {
        const selectedSites = d.site2.split(/[/,]/).map((s) => normalizeSite(s).toUpperCase()).filter(Boolean);
        const conflictingSites = selectedSites.filter((s) => shutdownSites.includes(s));
        if (conflictingSites.length > 0) {
          const conflictEntries = Object.entries(dateMap).filter(([_, sList]) =>
            sList.some((s) => conflictingSites.includes(s))
          );
          const dateStr = conflictEntries.map(([dt]) => dt).join(', ') || dateFrom;
          setState((s) => ({
            createDraft: {
              ...s.createDraft,
              warn: true,
              warnText: `Site ${conflictingSites.join(', ')} is marked as Shutdown Plant on ${dateStr}. Please uncheck shutdown sites or select an active site.`,
            },
          }));
          return;
        }
      }
    }

    for (let cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
      const slot = dateSlot(cur);
      const hol = getHolidayForDate(cur, S.customHolidays);
      if (slot.wd < 5 && !isDateCompletelyBlocked(hol)) {
        const stdVal = cleanStr(d.standard || (d.sectionType === 'customer' ? d.department1 : d.department2));
        const audVal = cleanStr(d.auditor || (d.sectionType === 'customer' ? d.auditor1 : d.auditor2));
        newAssignments.push({
          id: 'a' + ids.current.id++,
          eng: engId, order: orderId,
          seriesId, groupId: seriesId,
          day: slot.wd, week: slot.weekOffset,
          type: d.sectionType,
          auditType: d.sectionType === 'internal' ? 'Internal Audit' : 'Customer Audit',
          sectionType: d.sectionType,
          site: normalizeSites(cleanStr(d.site || (d.sectionType === 'internal' ? d.site2 : d.site1))),
          site1: normalizeSites(cleanStr(d.site || d.site1)),
          customer: d.sectionType === 'customer' ? cleanStr(d.customer) : '',
          endCustomer: d.sectionType === 'customer' ? cleanStr(d.endCustomer) : '',
          targetPackage: d.sectionType === 'customer' ? cleanStr(d.targetPackage) : '',
          customerNames: d.sectionType === 'customer' ? cleanStr(d.customerNames) : '',
          auditCategory: d.sectionType === 'internal' ? cleanStr(d.auditCategory) : '',
          auditor: audVal,
          auditor1: d.sectionType === 'customer' ? audVal : '',
          qmsHost: audVal,
          purpose: cleanStr(d.purpose),
          site2: normalizeSites(cleanStr(d.site || d.site2)),
          area: d.sectionType === 'internal' ? formatAreaString(d.area) : '',
          auditor2: d.sectionType === 'internal' ? audVal : '',
          standard: stdVal,
          department1: d.sectionType === 'customer' ? stdVal : '',
          department2: d.sectionType === 'internal' ? stdVal : '',
          department: hostDept,
          confirmationStatus: d.sectionType === 'internal' ? 'confirm' : (d.confirmationStatus === 'confirm' ? 'confirm' : 'tentative'),
          createdBy: S.currentUser?.name || S.currentUser?.username || '',
          createdAt: new Date().toISOString(),
        });
      }
    }
    if (newAssignments.length === 0) {
      setState((s) => ({
        createDraft: {
          ...s.createDraft,
          warn: true,
          warnText: 'Selected date range falls entirely on holidays, weekend, or plant shutdown days.',
        },
      }));
      return;
    }
    // One Customer Audit per site per day; Internal Audits may share a site and day.
    const bookedSite = newAssignments[0].site || '';
    const siteClashes = findSiteConflicts(S.assignments, bookedSite, newAssignments, { internal: d.sectionType === 'internal' });
    if (siteClashes.length > 0) {
      setState((s) => ({ createDraft: { ...s.createDraft, warn: true, warnText: siteConflictMessage(siteClashes, bookedSite) } }));
      return;
    }
    const newOrder = {
      id: orderId, code: 'NEW-' + String(S.orders.length + 1).padStart(3, '0'),
      customer: d.customer ? cleanStr(d.customer) : '', product: d.endCustomer ? cleanStr(d.endCustomer) : (d.area ? formatAreaString(d.area) : ''),
      plant: d.sectionType === 'internal' ? (cleanStr(d.department2) || normalizeSites(cleanStr(d.site2)) || '') : (normalizeSites(cleanStr(d.site1)) || ''), purpose: cleanStr(d.purpose),
    };
    const newEngineer = { id: engId, name: auditorPrimary, role: 'QA', site: siteToSiteCode(d.sectionType === 'internal' ? d.site2 : d.site1), department: (d.department || 'QA') as Department, subDepartments: [], isMaster: false };
    const newCustomer = d.sectionType === 'customer' && d.customer ? cleanStr(d.customer) : '';
    const newAuditCategory = d.sectionType === 'internal' && d.auditCategory ? cleanStr(d.auditCategory) : '';
    const newEndCustomer = d.sectionType === 'customer' && d.endCustomer ? cleanStr(d.endCustomer) : '';
    const newPurpose = cleanStr(d.purpose);
    const newTargetPackages = d.sectionType === 'customer' && d.targetPackage
      ? d.targetPackage.split(',').map((s) => cleanStr(s)).filter(Boolean)
      : [];
    const newCustomerNames = d.sectionType === 'customer' && d.customerNames
      ? d.customerNames.split(',').map((s) => cleanStr(s)).filter(Boolean)
      : [];
    const newDept1 = d.sectionType === 'customer' && d.department1 ? cleanStr(d.department1) : '';
    const newDept2 = d.sectionType === 'internal' && d.department2 ? cleanStr(d.department2) : '';
    const newSite = normalizeSites((d.sectionType === 'internal' ? d.site2 : d.site1) || '');
    const existingMasterSet = new Set(
      (S.auditorOptions || [])
        .concat(S.engineers.map((e) => e.name))
        .map((n) => n.trim().toLowerCase())
    );
    // Only single unique custom names that do NOT yet exist in the database trigger creation of a new entry
    const newAuditorNames = auditorRaw
      .split(',')
      .map((n) => n.trim())
      .filter((n) => Boolean(n) && n !== 'Unassigned' && !existingMasterSet.has(n.toLowerCase()));

    if (newCustomer) api.saveOption('customer_name', newCustomer).catch(reportSaveFailure);
    if (newEndCustomer) api.saveOption('end_customer', newEndCustomer).catch(reportSaveFailure);
    if (newAuditCategory) api.saveOption('audit_category', newAuditCategory).catch(reportSaveFailure);
    splitPurposeValues(newPurpose).forEach((purpose) => api.saveOption('purpose', purpose).catch(reportSaveFailure));
    newTargetPackages.forEach((pkg) => api.saveOption('target_package', pkg).catch(reportSaveFailure));
    newCustomerNames.forEach((cn) => api.saveOption('customer_names', cn).catch(reportSaveFailure));
    if (newDept1) {
      newDept1.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
        api.saveOption('customer_department', s).catch(reportSaveFailure);
      });
    }
    if (newDept2) {
      newDept2.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
        api.saveOption('internal_department', s).catch(reportSaveFailure);
      });
    }
    if (newSite) {
      newSite.split('/').map((s: string) => s.trim()).filter(Boolean).forEach((s: string) => {
        api.saveOption('site_code', s).catch(reportSaveFailure);
      });
    }
    newAuditorNames.forEach((n) => { api.saveOption('auditor', n).catch(reportSaveFailure); });
    Promise.all([
      api.createOrder(newOrder),
      !existingEng ? api.createEngineer(newEngineer) : Promise.resolve(),
    ])
      .then(() => Promise.all(newAssignments.map((a) => api.createAssignment(a))))
      .catch(reportSaveFailure);

    setState((s) => {
      const cleanCust = newCustomer.trim();
      let nextCustOpts = s.customerOptions || [];
      let nextRemovedOpts = s.removedOptions || [];

      const unblacklist = (val: string) => {
        if (!val) return;
        const vLower = val.trim().toLowerCase();
        nextRemovedOpts = nextRemovedOpts.filter((r) => r.trim().toLowerCase() !== vLower);
      };

      if (cleanCust) {
        if (!nextCustOpts.some((c) => c.trim().toLowerCase() === cleanCust.toLowerCase())) {
          nextCustOpts = [...nextCustOpts, cleanCust];
        }
        unblacklist(cleanCust);
      }
      if (newEndCustomer) unblacklist(newEndCustomer);
      splitPurposeValues(newPurpose).forEach(unblacklist);
      if (newAuditCategory) unblacklist(newAuditCategory);
      newTargetPackages.forEach(unblacklist);
      newCustomerNames.forEach(unblacklist);

      let nextTargetPackageOpts = s.targetPackageOptions || [];
      for (const p of newTargetPackages) {
        if (!nextTargetPackageOpts.some((pkg) => pkg.toLowerCase() === p.toLowerCase())) {
          nextTargetPackageOpts = [...nextTargetPackageOpts, p];
        }
      }

      let nextCustomerNameOpts = s.customerNameOptions || [];
      for (const n of newCustomerNames) {
        if (!nextCustomerNameOpts.some((cn) => cn.toLowerCase() === n.toLowerCase())) {
          nextCustomerNameOpts = [...nextCustomerNameOpts, n];
        }
      }

      let nextAuditCategoryOpts = s.auditCategoryOptions || [];
      if (newAuditCategory && !nextAuditCategoryOpts.some((c) => c.toLowerCase() === newAuditCategory.toLowerCase())) {
        nextAuditCategoryOpts = [...nextAuditCategoryOpts, newAuditCategory];
      }
      if (newDept1) newDept1.split(',').map((s) => s.trim()).filter(Boolean).forEach(unblacklist);
      if (newDept2) newDept2.split(',').map((s) => s.trim()).filter(Boolean).forEach(unblacklist);
      if (newSite) newSite.split('/').map((s: string) => s.trim()).filter(Boolean).forEach(unblacklist);
      newAuditorNames.forEach(unblacklist);

      let nextSiteOpts = s.siteCodeOptions || [];
      if (newSite) {
        const parts = newSite.split('/').map((s: string) => normalizeSite(s.trim())).filter(Boolean);
        for (const p of parts) {
          if (!nextSiteOpts.some((s) => s.toLowerCase() === p.toLowerCase())) {
            nextSiteOpts = [...nextSiteOpts, p];
          }
        }
      }

      let nextCustDeptOpts = s.customerDepartmentOptions || [];
      if (newDept1) {
        const parts = newDept1.split(',').map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!nextCustDeptOpts.some((d) => d.toLowerCase() === p.toLowerCase())) {
            nextCustDeptOpts = [...nextCustDeptOpts, p];
          }
        }
      }

      let nextInternalDeptOpts = s.internalDepartmentOptions || [];
      if (newDept2) {
        const parts = newDept2.split(',').map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!nextInternalDeptOpts.some((d) => d.toLowerCase() === p.toLowerCase())) {
            nextInternalDeptOpts = [...nextInternalDeptOpts, p];
          }
        }
      }

      return {
        orders: s.orders.concat([newOrder]),
        engineers: existingEng ? s.engineers : s.engineers.concat([newEngineer]),
        assignments: s.assignments.concat(newAssignments),
        customerOptions: nextCustOpts,
        removedOptions: nextRemovedOpts,
        endCustomerOptions: newEndCustomer && !(s.endCustomerOptions || []).includes(newEndCustomer) ? [...(s.endCustomerOptions || []), newEndCustomer] : (s.endCustomerOptions || []),
        purposeOptions: Array.from(new Set([...(s.purposeOptions || []), ...splitPurposeValues(newPurpose)])),
        siteCodeOptions: nextSiteOpts,
        targetPackageOptions: nextTargetPackageOpts,
        customerNameOptions: nextCustomerNameOpts,
        auditCategoryOptions: nextAuditCategoryOpts,
        customerDepartmentOptions: nextCustDeptOpts,
        internalDepartmentOptions: nextInternalDeptOpts,
        auditorOptions: (() => {
          let opts = s.auditorOptions || [];
          for (const n of newAuditorNames) {
            if (!opts.includes(n)) opts = [...opts, n];
          }
          return opts;
        })(),
        selected: newAssignments[newAssignments.length - 1].id,
        createOpen: false,
      };
    });
    const prefix = d.sectionType === 'internal' ? 'IA' : 'CA';
    const name = d.sectionType === 'internal' ? (d.area || 'Internal Audit') : (d.customer || 'Customer Audit');
    log('You', `created ${prefix} · ${name}`, '#2756d6');
    const isCust = d.sectionType === 'customer';
    const createDateFormatted = formatDateRange(d.dateFrom, d.dateTo);
    const createSite = isCust ? d.site1 : d.site2;
    const createStd = isCust ? d.department1 : d.department2;
    const apptRef = formatApptLogRef({
      isCustomer: isCust,
      customer: d.customer,
      site: createSite,
      standard: createStd,
      area: d.area,
      dateStr: createDateFormatted,
    });
    logActivity('CREATE', 'APPOINTMENT', `Created appointment "${apptRef}"`, {
      customer: d.customer,
      site: createSite,
      standard: createStd,
      dateRange: createDateFormatted,
    });
  };

  // ---- edit modal ----
  const openEdit = (aid: string, forceScope?: 'day' | 'all') => {
    const a = S.assignments.find((x) => x.id === aid);
    if (!a) return;
    const isInternal = isInternalAssignment(a);
    const seriesKey = a.seriesId || a.groupId || a.order;
    const siblings = S.assignments.filter(
      (x) =>
        (x.seriesId && x.seriesId === seriesKey) ||
        (x.groupId && x.groupId === seriesKey) ||
        (x.eng === a.eng && x.order === a.order) ||
        x.id === aid
    );

    const targetDate = new Date(2026, 5, 29 + a.week * 7 + a.day);
    const singleDateISO = fmtISO(targetDate);
    const singleDateStr = formatDMY(singleDateISO);
    const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
    const fullRangeStr = formatDateRange(fromDate, toDate);

    // If multi-day visit and no scope forced yet, show scope prompt choice
    if (!forceScope && siblings.length > 1) {
      const ord = orderById(a.order);
      const title = formatApptDisplayTitle(a, ord);
      const site = normalizeSites((isInternal ? a.site2 : a.site1) || '');
      setState({
        editScopePrompt: {
          open: true,
          targetId: aid,
          singleDateStr,
          singleDateISO,
          fullRangeStr,
          title,
          site,
          totalDays: siblings.length,
        },
      });
      return;
    }

    const scope = forceScope || 'all';
    const canonicalAuditor = (a.auditor || (isInternal ? a.auditor2 : a.auditor1) || '').trim();
    const canonicalStd = (typeof a.standard === 'string' ? a.standard : (isInternal ? a.department2 : a.department1) || '').trim();
    const canonicalSite = normalizeSites(a.site || (isInternal ? a.site2 : a.site1) || '');
    setState({
      editScopePrompt: null,
      editOpen: true,
      editDraft: {
        targetId: aid,
        sectionType: isInternal ? 'internal' : 'customer',
        dateFrom: scope === 'day' ? singleDateISO : fmtISO(fromDate),
        dateTo: scope === 'day' ? singleDateISO : fmtISO(toDate),
        site: canonicalSite,
        site1: canonicalSite,
        customer: a.customer || '',
        endCustomer: a.endCustomer || '',
        purpose: a.purpose || '',
        confirmationStatus: isInternal ? 'confirm' : (a.confirmationStatus === 'confirm' ? 'confirm' : 'tentative'),
        auditor: canonicalAuditor,
        auditor1: canonicalAuditor,
        standard: canonicalStd,
        department1: canonicalStd,
        site2: canonicalSite,
        area: a.area || '',
        auditor2: canonicalAuditor,
        department2: canonicalStd,
        qmsHost: canonicalAuditor,
        targetPackage: a.targetPackage || '',
        customerNames: a.customerNames || '',
        auditCategory: a.auditCategory || '',
        department: a.department || undefined,
        editScope: scope,
        scopeDateStr: singleDateStr,
      },
    });
  };
  const closeEdit = () => setState({ editOpen: false });
  const closeEditScopePrompt = () => setState({ editScopePrompt: null });
  const chooseEditScope = (scope: 'day' | 'all') => {
    const prompt = S.editScopePrompt;
    if (!prompt) return;
    const targetId = prompt.targetId;
    setState({ editScopePrompt: null });
    openEdit(targetId, scope);
  };

  const openResultsModal = (aid: string) => {
    setState({ resultsModalOpen: true, resultsTargetId: aid });
  };
  const closeResultsModal = () => {
    setState({ resultsModalOpen: false, resultsTargetId: null });
  };
  const saveResults = (aid: string, newResults: Record<string, SiteAuditResult>) => {
    const a = S.assignments.find((x) => x.id === aid);
    if (!a) return;
    const seriesKey = a.seriesId || a.groupId || a.order;
    const siblings = S.assignments.filter(
      (x) =>
        (x.seriesId && x.seriesId === seriesKey) ||
        (x.groupId && x.groupId === seriesKey) ||
        (x.eng === a.eng && x.order === a.order) ||
        x.id === aid
    );
    const targetIds = new Set(siblings.map((x) => x.id));

    const normalizedResults = normalizeAuditResults(newResults);
    const nowIso = new Date().toISOString();

    let totalMajor = 0, totalMinor = 0, totalOfi = 0, totalObs = 0, totalFindings = 0;
    for (const siteRes of Object.values(normalizedResults)) {
      if (!siteRes) continue;
      totalMajor += Number(siteRes.major) || 0;
      totalMinor += Number(siteRes.minor) || 0;
      totalOfi += Number(siteRes.ofi) || 0;
      totalObs += Number(siteRes.obs) || 0;
      totalFindings += Number(siteRes.findings) || 0;
    }

    setState((s) => ({
      assignments: s.assignments.map((item) =>
        targetIds.has(item.id)
          ? {
              ...item,
              results: normalizedResults,
              major: totalMajor,
              minor: totalMinor,
              ofi: totalOfi,
              obs: totalObs,
              findings: totalFindings,
              updatedAt: nowIso,
            }
          : item
      ),
      resultsModalOpen: false,
      resultsTargetId: null,
    }));

    targetIds.forEach((id) => {
      api.updateAssignment(id, {
        results: normalizedResults,
        major: totalMajor,
        minor: totalMinor,
        ofi: totalOfi,
        updatedAt: nowIso,
      }).catch(reportSaveFailure);
    });

    const dateFormatted = getAssignmentDateFormatted(a, S.assignments);
    const isCust = a.sectionType !== 'internal';
    const ord = orderById(a.order);
    const apptRef = formatApptLogRef({
      isCustomer: isCust,
      customer: a.customer || ord?.customer,
      site: a.site1 || a.site2 || ord?.plant,
      standard: isCust ? (a.department1 || a.department2) : (a.department2 || a.department1),
      area: a.area,
      dateStr: dateFormatted,
    });
    logActivity('UPDATE', 'APPOINTMENT', `Updated Audit Results for appointment "${apptRef}"`, {
      targetId: aid,
      apptName: apptRef,
      results: newResults,
    });
  };
  const setEditDraft = (patch: Partial<EditDraft>) =>
    setState((s) => ({ editDraft: { ...s.editDraft, warn: false, warnText: '', ...patch } }));
  const submitEdit = () => {
    const d = S.editDraft;
    const target = S.assignments.find((x) => x.id === d.targetId);
    if (!target) return;
    if (d.dateFrom && d.dateTo && d.dateFrom > d.dateTo) {
      setState((s) => ({
        editDraft: {
          ...s.editDraft,
          warn: true,
          warnText: 'Date From cannot be after Date To',
        },
      }));
      return;
    }
    const dateFrom = d.dateFrom || fmtISO(new Date());
    const dateTo = d.dateTo || dateFrom;
    const start = new Date(dateFrom + 'T00:00:00');
    const end = new Date(dateTo + 'T00:00:00');
    // Day rules set after this appointment was booked do not apply to the days it already holds.
    const heldDates = heldDatesOf(S.assignments, target);

    if (d.sectionType === 'customer') {
      const closed = customerAuditClosedDays(dateFrom, dateTo, heldDates, S.customHolidays);
      if (closed.length > 0) {
        setState((s) => ({
          editDraft: {
            ...s.editDraft,
            warn: true,
            warnText: `Customer Audits are not permitted on ${closed.join(', ')} (No Customer Audits restriction). Please choose another day or select Internal Audit.`,
          },
        }));
        return;
      }
    }

    if (d.sectionType === 'internal') {
      const { sites: shutdownSites, dateMap } = getShutdownSitesForRange(dateFrom, dateTo, S.customHolidays, heldDates);
      if (shutdownSites.length > 0 && d.site2) {
        const selectedSites = d.site2.split(/[/,]/).map((s) => normalizeSite(s).toUpperCase()).filter(Boolean);
        const conflictingSites = selectedSites.filter((s) => shutdownSites.includes(s));
        if (conflictingSites.length > 0) {
          const conflictEntries = Object.entries(dateMap).filter(([_, sList]) =>
            sList.some((s) => conflictingSites.includes(s))
          );
          const dateStr = conflictEntries.map(([dt]) => dt).join(', ') || dateFrom;
          setState((s) => ({
            editDraft: {
              ...s.editDraft,
              warn: true,
              warnText: `Site ${conflictingSites.join(', ')} is marked as Shutdown Plant on ${dateStr}. Please uncheck shutdown sites or select an active site.`,
            },
          }));
          return;
        }
      }
    }

    const bookable = new Set(bookableDates(dateFrom, dateTo, heldDates, S.customHolidays));
    const slots: { weekOffset: number; wd: number }[] = [];
    for (let cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
      if (bookable.has(fmtISO(cur))) slots.push(dateSlot(cur));
    }
    if (slots.length === 0) {
      setState((s) => ({
        editDraft: {
          ...s.editDraft,
          warn: true,
          warnText: 'Selected date range falls entirely on holidays, weekend, or plant shutdown days.',
        },
      }));
      return;
    }
    // One Customer Audit per site per day; Internal Audits may share a site and day.
    // The appointment's own days (same order) do not count.
    const editedSite = d.site || (d.sectionType === 'internal' ? d.site2 : d.site1) || '';
    const editClashes = findSiteConflicts(
      S.assignments,
      editedSite,
      slots.map((slot) => ({ week: slot.weekOffset, day: slot.wd })),
      { ignoreOrder: target.order, internal: d.sectionType === 'internal' },
    );
    if (editClashes.length > 0) {
      setState((s) => ({ editDraft: { ...s.editDraft, warn: true, warnText: siteConflictMessage(editClashes, editedSite) } }));
      return;
    }
    const oldAuditors = Array.from(new Set([
      ...(target.auditor1 || '').split(',').map((s) => s.trim()),
      ...(target.auditor2 || '').split(',').map((s) => s.trim()),
    ].filter(Boolean)));
    const newAuditorRaw = ((d.sectionType === 'customer' ? d.auditor1 : d.auditor2) || '').trim();
    const newAuditors = Array.from(new Set(newAuditorRaw.split(',').map((s) => s.trim()).filter(Boolean)));
    const newAuditorPrimary = newAuditors[0] || 'Unassigned';
    let finalEngId = target.eng;
    let updatedEngineers = S.engineers;

    if (newAuditorPrimary && newAuditorPrimary !== 'Unassigned') {
      const existingMatchingEng = S.engineers.find((e) => e.name.toLowerCase() === newAuditorPrimary.toLowerCase());
      if (existingMatchingEng) {
        finalEngId = existingMatchingEng.id;
      } else {
        const currentEng = S.engineers.find((e) => e.id === target.eng);
        const otherApptsUsingCurrentEng = S.assignments.filter(
          (a) => a.id !== d.targetId && (a.eng === target.eng || (a.auditor1 || '').toLowerCase().includes(currentEng?.name.toLowerCase() || '') || (a.auditor2 || '').toLowerCase().includes(currentEng?.name.toLowerCase() || ''))
        );

        if (currentEng && currentEng.isMaster === false && currentEng.name !== newAuditorPrimary && otherApptsUsingCurrentEng.length === 0) {
          const updatedEng = { ...currentEng, name: newAuditorPrimary };
          api.updateEngineer(target.eng, updatedEng).catch(reportSaveFailure);
          updatedEngineers = S.engineers.map((e) => (e.id === target.eng ? updatedEng : e));
        } else {
          const newEngId = 'e' + ids.current.id++;
          const newEng = {
            id: newEngId,
            name: newAuditorPrimary,
            role: 'QA',
            site: siteToSiteCode(d.sectionType === 'internal' ? d.site2 : d.site1),
            department: 'QA' as Department,
            subDepartments: [],
            isMaster: false,
          };
          api.createEngineer(newEng).catch(reportSaveFailure);
          finalEngId = newEngId;
          updatedEngineers = S.engineers.concat([newEng]);
        }
      }
    }

    const matchedEng = updatedEngineers.find((e) => e.id === finalEngId) || updatedEngineers.find((e) => e.name.toLowerCase() === newAuditorPrimary.toLowerCase());
    const hostDept: Department | undefined = matchedEng?.department === 'Non-QA' ? 'Non-QA' : (matchedEng?.department === 'QA' ? 'QA' : undefined);

    // replace every sibling assignment (same order + eng, i.e. the days that make up
    // this appointment's span) with one entry per slot in the new date range, instead
    // of leaving the old day-records in place and piling new ones on top of them.
    const seriesKey = target.seriesId || target.groupId || target.order;
    const siblings = S.assignments
      .filter(
        (x) =>
          (x.seriesId && x.seriesId === seriesKey) ||
          (x.groupId && x.groupId === seriesKey) ||
          (x.eng === target.eng && x.order === target.order) ||
          x.id === target.id
      )
      .sort((a, b) => (a.week - b.week) || (a.day - b.day));

    const newSiteRaw = (d.sectionType === 'customer' ? d.site1 : d.site2) || '';
    const newSites = Array.from(new Set(newSiteRaw.split(/[/,]/).map((s) => normalizeSite(s.trim())).filter(Boolean)));
    const existingRawResults = target.results || siblings.find((x) => x.results && Object.keys(x.results).length > 0)?.results || {};
    const existingResults = normalizeAuditResults(existingRawResults);

    // Compute the union of sites across the appointment series:
    // When editing a single day ('day'), the series retains sites scheduled on the other sibling days.
    // When editing the entire appointment ('all'), the series union is newSites.
    const seriesSitesSet = new Set<string>(newSites);
    if (d.editScope === 'day') {
      const otherSiblings = siblings.filter((x) => x.id !== target.id);
      for (const sib of otherSiblings) {
        const sRaw = (sib.sectionType === 'internal' ? sib.site2 : sib.site1) || '';
        sRaw
          .split(/[/,]/)
          .map((s) => normalizeSite(s.trim()))
          .filter(Boolean)
          .forEach((s) => seriesSitesSet.add(s));
      }
    }
    const seriesUnionSites = Array.from(seriesSitesSet);

    // State Preservation Logic (Keyed by Site Name):
    // - Adding a new Site: keep all previously entered numbers strictly intact, initialize new site with 0.
    // - Removing a Site: only delete the key and data if the site is removed from ALL days across the series.
    // - All remaining sites in the series union retain their previously entered numbers without alteration.
    const reconciledResults: Record<string, SiteAuditResult> = {};
    for (const s of seriesUnionSites) {
      const prev = existingResults[s] || existingResults[s.replace(/^UTL/, 'U')];
      if (prev) {
        reconciledResults[s] = {
          major: Number(prev.major) || 0,
          minor: Number(prev.minor) || 0,
          ofi: Number(prev.ofi) || 0,
          obs: Number(prev.obs) || 0,
          findings: Number(prev.findings) || 0,
          ...(prev.recorded ? { recorded: true } : {}),
        };
      } else {
        reconciledResults[s] = { major: 0, minor: 0, ofi: 0, obs: 0, findings: 0 };
      }
    }

    const cleanStr = (s?: string) => (s || '').replace(/^\$+/, '').trim();
    const stdVal = cleanStr(d.standard || (d.sectionType === 'customer' ? d.department1 : d.department2));
    const audVal = cleanStr(d.auditor || (d.sectionType === 'customer' ? d.auditor1 : d.auditor2));
    const fields = {
      type: d.sectionType,
      auditType: d.sectionType === 'internal' ? 'Internal Audit' : 'Customer Audit',
      sectionType: d.sectionType,
      site: normalizeSites(cleanStr(d.site || (d.sectionType === 'internal' ? d.site2 : d.site1))),
      site1: normalizeSites(cleanStr(d.site || d.site1)),
      customer: d.sectionType === 'customer' ? cleanStr(d.customer) : '',
      endCustomer: d.sectionType === 'customer' ? cleanStr(d.endCustomer) : '',
      targetPackage: d.sectionType === 'customer' ? cleanStr(d.targetPackage) : '',
      customerNames: d.sectionType === 'customer' ? cleanStr(d.customerNames) : '',
      auditCategory: d.sectionType === 'internal' ? cleanStr(d.auditCategory) : '',
      auditor: audVal,
      auditor1: d.sectionType === 'customer' ? audVal : '',
      qmsHost: audVal,
      purpose: cleanStr(d.purpose),
      site2: normalizeSites(cleanStr(d.site || d.site2)),
      area: d.sectionType === 'internal' ? formatAreaString(d.area) : '',
      auditor2: d.sectionType === 'internal' ? audVal : '',
      standard: stdVal,
      department1: d.sectionType === 'customer' ? stdVal : '',
      department2: d.sectionType === 'internal' ? stdVal : '',
      department: hostDept,
      confirmationStatus: (d.sectionType === 'internal' ? 'confirm' : (d.confirmationStatus === 'confirm' ? 'confirm' : 'tentative')) as 'confirm' | 'tentative',
      results: reconciledResults,
    };
    const minWeek = Math.min(...siblings.map((x) => x.week));
    const maxWeek = Math.max(...siblings.map((x) => x.week));
    const minDay = Math.min(...siblings.filter((x) => x.week === minWeek).map((x) => x.day));
    const maxDay = Math.max(...siblings.filter((x) => x.week === maxWeek).map((x) => x.day));
    const oldFromDate = new Date(2026, 5, 29 + minWeek * 7 + minDay);
    const oldToDate = new Date(2026, 5, 29 + maxWeek * 7 + maxDay);
    const oldDateFromStr = fmtISO(oldFromDate);
    const oldDateToStr = fmtISO(oldToDate);

    const formatDMY = (isoStr: string) => {
      if (!isoStr) return '';
      const parts = isoStr.split('-');
      if (parts.length === 3) return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      return isoStr;
    };

    const oldDateFormatted = oldDateFromStr === oldDateToStr
      ? formatDMY(oldDateFromStr)
      : `${formatDMY(oldDateFromStr)} - ${formatDMY(oldDateToStr)}`;
    const newDateFormatted = dateFrom === dateTo
      ? formatDMY(dateFrom)
      : `${formatDMY(dateFrom)} - ${formatDMY(dateTo)}`;
    const isDateChanged = oldDateFromStr !== dateFrom || oldDateToStr !== dateTo;

    const isCustomer = d.sectionType === 'customer';
    const wasCustomer = target.sectionType !== 'internal';
    const isAuditTypeChanged = wasCustomer !== isCustomer;

    const oldCustomer = (target.customer || '').trim();
    const newCustomer = isCustomer && d.customer ? d.customer.trim() : '';
    const isCustomerChanged = isCustomer && oldCustomer !== newCustomer;

    const oldEndCustomer = (target.endCustomer || '').trim();
    const newEndCustomer = isCustomer && d.endCustomer ? d.endCustomer.trim() : '';
    const isEndCustomerChanged = isCustomer && oldEndCustomer !== newEndCustomer;

    const oldArea = formatAreaString(target.area);
    const newArea = !isCustomer && d.area ? formatAreaString(d.area) : '';
    const isAreaChanged = !isCustomer && oldArea !== newArea;

    const oldDept1 = (target.department1 || '').trim();
    const newDept1 = isCustomer && d.department1 ? d.department1.trim() : '';
    const oldDept2 = (target.department2 || '').trim();
    const newDept2 = !isCustomer && d.department2 ? d.department2.trim() : '';

    const oldStandard = ((wasCustomer ? target.department1 : target.department2) || '').trim();
    const newStandard = ((isCustomer ? d.department1 : d.department2) || '').trim();
    const isStandardChanged = oldStandard !== newStandard;

    const oldSite = ((wasCustomer ? target.site1 : target.site2) || '').trim();
    const newSite = ((isCustomer ? d.site1 : d.site2) || '').trim();
    const isSiteChanged = oldSite !== newSite;

    const oldPurpose = (target.purpose || '').trim();
    const newPurpose = d.purpose ? d.purpose.trim() : '';
    const isPurposeChanged = oldPurpose !== newPurpose;

    const oldTargetPkg = (target.targetPackage || '').trim();
    const newTargetPkg = isCustomer && d.targetPackage ? d.targetPackage.trim() : '';
    const isTargetPkgChanged = isCustomer && oldTargetPkg !== newTargetPkg;

    const oldCustNames = (target.customerNames || '').trim();
    const newCustNames = isCustomer && d.customerNames ? d.customerNames.trim() : '';
    const isCustNamesChanged = isCustomer && oldCustNames !== newCustNames;

    const oldAuditor = ((wasCustomer ? target.auditor1 : target.auditor2) || '').trim();
    const newAuditor = ((isCustomer ? d.auditor1 : d.auditor2) || '').trim();
    const isAuditorChanged = oldAuditor !== newAuditor;

    const changes: { name: string; oldVal: string; newVal: string }[] = [];

    if (isDateChanged) {
      changes.push({ name: 'Date', oldVal: oldDateFormatted, newVal: newDateFormatted });
    }
    if (isAuditTypeChanged) {
      changes.push({
        name: 'Audit Type',
        oldVal: wasCustomer ? 'Customer Audit' : 'Internal Audit',
        newVal: isCustomer ? 'Customer Audit' : 'Internal Audit',
      });
    }
    if (isCustomer && isCustomerChanged) {
      changes.push({ name: 'Customer', oldVal: oldCustomer, newVal: newCustomer });
    }
    if (isCustomer && isEndCustomerChanged) {
      changes.push({ name: 'End Customer', oldVal: oldEndCustomer, newVal: newEndCustomer });
    }
    if (!isCustomer && isAreaChanged) {
      changes.push({ name: 'Area', oldVal: oldArea, newVal: newArea });
    }
    if (isStandardChanged) {
      changes.push({ name: 'Standard', oldVal: oldStandard, newVal: newStandard });
    }
    if (isSiteChanged) {
      changes.push({ name: 'Site', oldVal: oldSite, newVal: newSite });
    }
    if (isPurposeChanged) {
      changes.push({ name: 'Purpose', oldVal: oldPurpose, newVal: newPurpose });
    }
    if (isCustomer && isTargetPkgChanged) {
      changes.push({ name: 'Target Package', oldVal: oldTargetPkg, newVal: newTargetPkg });
    }
    if (isCustomer && isCustNamesChanged) {
      changes.push({ name: 'Customer Name', oldVal: oldCustNames, newVal: newCustNames });
    }
    if (isAuditorChanged) {
      changes.push({ name: 'QMS Host', oldVal: oldAuditor, newVal: newAuditor });
    }
    const oldDepartment = target.department || '';
    const newDepartment = hostDept || '';
    if (oldDepartment !== newDepartment) {
      if (oldDepartment && newDepartment) {
        changes.push({ name: 'Department', oldVal: oldDepartment, newVal: newDepartment });
      } else if (newDepartment) {
        changes.push({ name: 'Department', oldVal: '', newVal: newDepartment });
      } else {
        changes.push({ name: 'Department', oldVal: oldDepartment, newVal: 'None' });
      }
    }

    const apptRef = formatApptLogRef({
      isCustomer: wasCustomer,
      customer: target.customer || (isCustomer ? d.customer : '') || oldCustomer || newCustomer,
      site: newSite || oldSite,
      standard: (wasCustomer ? target.department1 : target.department2) || oldStandard || newStandard,
      area: target.area || oldArea || newArea,
      dateStr: oldDateFormatted,
      isSiteChanged,
      isStandardChanged,
      isAreaChanged,
    });

    let logDesc = `Updated appointment details for "${apptRef}"`;
    if (changes.length === 1) {
      const c = changes[0];
      if (c.oldVal && c.newVal) {
        logDesc = `Updated [${c.name}] from "${c.oldVal}" to "${c.newVal}" in appointment "${apptRef}"`;
      } else if (!c.oldVal && c.newVal) {
        logDesc = `Updated [${c.name}] to "${c.newVal}" in appointment "${apptRef}"`;
      } else {
        logDesc = `Cleared [${c.name}] (was "${c.oldVal}") in appointment "${apptRef}"`;
      }
    } else if (changes.length > 1) {
      const changeList = changes
        .map((c) => {
          if (c.oldVal && c.newVal) {
            return `[${c.name}] to "${c.newVal}"`;
          } else if (!c.oldVal && c.newVal) {
            return `[${c.name}] to "${c.newVal}"`;
          } else {
            return `cleared [${c.name}]`;
          }
        })
        .join(', ');
      logDesc = `Updated appointment "${apptRef}": changed ${changeList}`;
    }

    if (d.editScope === 'day') {
      const nowIso = new Date().toISOString();
      const seriesId = target.seriesId || target.groupId || ('s_' + target.order);
      const updatedTarget: Assignment = {
        ...target,
        seriesId,
        groupId: seriesId,
        isDaySplit: true,
        eng: finalEngId,
        updatedAt: nowIso,
        ...fields,
        results: reconciledResults,
      };

      api.updateAssignment(target.id, {
        eng: finalEngId,
        seriesId,
        groupId: seriesId,
        isDaySplit: true,
        updatedAt: nowIso,
        ...fields,
        department: hostDept || '',
        results: reconciledResults,
      }).catch(reportSaveFailure);

      // Synchronize seriesId, groupId, and reconciledResults to all sibling days across the series
      const otherSiblings = siblings.filter((x) => x.id !== target.id);
      otherSiblings.forEach((sib) => {
        api.updateAssignment(sib.id, {
          seriesId,
          groupId: seriesId,
          results: reconciledResults,
          updatedAt: nowIso,
        }).catch(reportSaveFailure);
      });

      if (newCustomer) api.saveOption('customer_name', newCustomer).catch(reportSaveFailure);
      if (newEndCustomer) api.saveOption('end_customer', newEndCustomer).catch(reportSaveFailure);
      splitPurposeValues(newPurpose).forEach((purpose) => api.saveOption('purpose', purpose).catch(reportSaveFailure));
      if (newDept1) {
        newDept1.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
          api.saveOption('customer_department', s).catch(reportSaveFailure);
        });
      }
      if (newDept2) {
        newDept2.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
          api.saveOption('internal_department', s).catch(reportSaveFailure);
        });
      }
      if (newSite) {
        newSite.split('/').map((s) => s.trim()).filter(Boolean).forEach((s) => {
          api.saveOption('site_code', s).catch(reportSaveFailure);
        });
      }

      const targetDate = new Date(2026, 5, 29 + target.week * 7 + target.day);
      const targetDateStr = formatDMY(fmtISO(targetDate));

      const apptRefDay = formatApptLogRef({
        isCustomer: wasCustomer,
        customer: target.customer || (isCustomer ? d.customer : '') || oldCustomer || newCustomer,
        site: newSite || oldSite,
        standard: (wasCustomer ? target.department1 : target.department2) || oldStandard || newStandard,
        area: target.area || oldArea || newArea,
        dateStr: targetDateStr,
        isSiteChanged,
        isStandardChanged,
        isAreaChanged,
      });

      logActivity('UPDATE', 'APPOINTMENT', `Updated details for ${targetDateStr} in appointment "${apptRefDay}"`, {
        targetId: target.id,
        dateStr: targetDateStr,
        isDaySplit: true,
      });

      const siblingIds = new Set(siblings.map((x) => x.id));
      setState((s) => ({
        assignments: s.assignments.map((x) => {
          if (x.id === target.id) return updatedTarget;
          if (siblingIds.has(x.id)) {
            return {
              ...x,
              seriesId,
              groupId: seriesId,
              results: reconciledResults,
              updatedAt: nowIso,
            };
          }
          return x;
        }),
        engineers: updatedEngineers,
        editOpen: false,
      }));
      return;
    }

    const siblingIds = new Set(siblings.map((x) => x.id));
    const others = S.assignments.filter((x) => !siblingIds.has(x.id));
    const reuseIds = [d.targetId, ...siblings.filter((x) => x.id !== d.targetId).map((x) => x.id)];
    const nowIso = new Date().toISOString();
    const rawCreatedAt = target.createdAt || siblings.find((x) => x.createdAt)?.createdAt || nowIso;
    const originalCreatedAt = typeof rawCreatedAt === 'number' ? new Date(rawCreatedAt).toISOString() : rawCreatedAt;
    const seriesId = target.seriesId || target.groupId || ('s_' + target.order);
    const updated: Assignment[] = slots.map((slot, i) => ({
      id: reuseIds[i] || 'a' + ids.current.id++,
      eng: finalEngId, order: target.order,
      seriesId,
      groupId: seriesId,
      day: slot.wd, week: slot.weekOffset,
      createdAt: originalCreatedAt,
      updatedAt: nowIso,
      ...fields,
    }));
    const droppedIds = reuseIds.slice(slots.length);

    updated.forEach((a, i) => {
      if (i < siblings.length) api.updateAssignment(a.id, { eng: a.eng, day: a.day, week: a.week, seriesId: a.seriesId, groupId: a.groupId, createdAt: a.createdAt, updatedAt: a.updatedAt, ...fields, department: hostDept || '' }).catch(reportSaveFailure);
      else api.createAssignment(a).catch(reportSaveFailure);
    });
    droppedIds.forEach((id: string) => api.deleteAssignment(id).catch(reportSaveFailure));

    
    if (newCustomer) api.saveOption('customer_name', newCustomer).catch(reportSaveFailure);
    if (newEndCustomer) api.saveOption('end_customer', newEndCustomer).catch(reportSaveFailure);
    splitPurposeValues(newPurpose).forEach((purpose) => api.saveOption('purpose', purpose).catch(reportSaveFailure));
    if (newDept1) {
      newDept1.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
        api.saveOption('customer_department', s).catch(reportSaveFailure);
      });
    }
    if (newDept2) {
      newDept2.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
        api.saveOption('internal_department', s).catch(reportSaveFailure);
      });
    }
    if (newSite) {
      newSite.split('/').map((s) => s.trim()).filter(Boolean).forEach((s) => {
        api.saveOption('site_code', s).catch(reportSaveFailure);
      });
    }

    const droppedSet = new Set(droppedIds);
    setState((s) => {
      const comments = droppedSet.size
        ? Object.fromEntries(Object.entries(s.comments).filter(([aid]) => !droppedSet.has(aid)))
        : s.comments;

      const nextAssignments = others.concat(updated);

      let nextCustomerOptions = s.customerOptions || [];
      let nextEndCustomerOptions = s.endCustomerOptions || [];
      let nextPurposeOptions = s.purposeOptions || [];
      let nextCustomerDepartmentOptions = s.customerDepartmentOptions || [];
      let nextInternalDepartmentOptions = s.internalDepartmentOptions || [];
      let nextTargetPackageOptions = s.targetPackageOptions || [];
      let nextCustomerNameOptions = s.customerNameOptions || [];
      let nextFilterTargetPackage = s.filterTargetPackage || [];
      let nextFilterCustomerName = s.filterCustomerName || [];
      let nextSiteCodeOptions = s.siteCodeOptions || [];
      let nextAuditorOptions = s.auditorOptions || [];
      let nextRemovedOptions = s.removedOptions || [];
      let nextFilterCompany = s.filterCompany || [];
      let nextFilterSite = s.filterSite || [];
      let nextFilterAuditType = s.filterAuditType || [];
      let nextFilterEmp = s.filterEmp || [];

      const unblacklist = (val: string) => {
        if (!val) return;
        const vLower = val.trim().toLowerCase();
        nextRemovedOptions = nextRemovedOptions.filter((r) => r.trim().toLowerCase() !== vLower);
      };

      if (newCustomer) {
        if (!nextCustomerOptions.some((c) => c.trim().toLowerCase() === newCustomer.toLowerCase())) {
          nextCustomerOptions = [...nextCustomerOptions, newCustomer];
        }
        unblacklist(newCustomer);
      }
      if (newEndCustomer) unblacklist(newEndCustomer);
      for (const purpose of splitPurposeValues(newPurpose)) {
        if (!nextPurposeOptions.some((item) => item.toLowerCase() === purpose.toLowerCase())) {
          nextPurposeOptions = [...nextPurposeOptions, purpose];
        }
        unblacklist(purpose);
      }
      if (newDept1) {
        const parts = newDept1.split(',').map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!nextCustomerDepartmentOptions.some((d) => d.toLowerCase() === p.toLowerCase())) {
            nextCustomerDepartmentOptions = [...nextCustomerDepartmentOptions, p];
          }
          unblacklist(p);
        }
      }
      if (newDept2) {
        const parts = newDept2.split(',').map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!nextInternalDepartmentOptions.some((d) => d.toLowerCase() === p.toLowerCase())) {
            nextInternalDepartmentOptions = [...nextInternalDepartmentOptions, p];
          }
          unblacklist(p);
        }
      }
      if (newSite) newSite.split('/').map((s) => s.trim()).filter(Boolean).forEach(unblacklist);
      newAuditors.forEach(unblacklist);

      // Prune old customer if no longer used
      if (oldCustomer && oldCustomer.toLowerCase() !== newCustomer.toLowerCase()) {
        const isOldCustomerStillUsed = nextAssignments.some(
          (a) => (a.customer || '').trim().toLowerCase() === oldCustomer.toLowerCase()
        );
        if (!isOldCustomerStillUsed) {
          nextCustomerOptions = nextCustomerOptions.filter((c) => c.trim().toLowerCase() !== oldCustomer.toLowerCase());
          if (!nextRemovedOptions.some((r) => r.toLowerCase() === oldCustomer.toLowerCase())) {
            nextRemovedOptions = [...nextRemovedOptions, oldCustomer];
          }
          nextFilterCompany = nextFilterCompany.filter((f) => f.trim().toLowerCase() !== oldCustomer.toLowerCase());
          api.deleteOption('customer_name', oldCustomer).catch(reportSaveFailure);
        }
      }

      // Prune old endCustomer if no longer used and not a master item
      if (oldEndCustomer && oldEndCustomer.toLowerCase() !== newEndCustomer.toLowerCase()) {
        const isOldEndCustStillUsed = nextAssignments.some(
          (a) => (a.endCustomer || '').trim().toLowerCase() === oldEndCustomer.toLowerCase()
        );
        if (!isOldEndCustStillUsed) {
          const isMaster = !!(s.masterCreatedOptions && s.masterCreatedOptions['endCustomerOptions:' + oldEndCustomer.toLowerCase()]);
          if (!isMaster) {
            nextEndCustomerOptions = nextEndCustomerOptions.filter((c) => c.trim().toLowerCase() !== oldEndCustomer.toLowerCase());
            api.deleteOption('end_customer', oldEndCustomer).catch(reportSaveFailure);
          }
        }
      }

      // Prune old targetPackage if no longer used and not a master item
      if (oldTargetPkg && oldTargetPkg.toLowerCase() !== newTargetPkg.toLowerCase()) {
        const oldPkgs = oldTargetPkg.split(',').map((s) => s.trim()).filter(Boolean);
        for (const op of oldPkgs) {
          const opLower = op.toLowerCase();
          const isStillUsed = nextAssignments.some((a) => {
            const pkgs = (a.targetPackage || '').split(',').map((s) => s.trim().toLowerCase());
            return pkgs.includes(opLower);
          });
          if (!isStillUsed) {
            const isMaster = !!(s.masterCreatedOptions && s.masterCreatedOptions['targetPackageOptions:' + opLower]);
            if (!isMaster) {
              nextTargetPackageOptions = nextTargetPackageOptions.filter((pkg) => pkg.trim().toLowerCase() !== opLower);
              nextFilterTargetPackage = nextFilterTargetPackage.filter((f) => f.trim().toLowerCase() !== opLower);
              api.deleteOption('target_package', op).catch(reportSaveFailure);
            }
          }
        }
      }

      // Prune old customerNames if no longer used and not a master item
      if (oldCustNames && oldCustNames.toLowerCase() !== newCustNames.toLowerCase()) {
        const oldCns = oldCustNames.split(',').map((s) => s.trim()).filter(Boolean);
        for (const oc of oldCns) {
          const ocLower = oc.toLowerCase();
          const isStillUsed = nextAssignments.some((a) => {
            const cns = (a.customerNames || '').split(',').map((s) => s.trim().toLowerCase());
            return cns.includes(ocLower);
          });
          if (!isStillUsed) {
            const isMaster = !!(s.masterCreatedOptions && s.masterCreatedOptions['customerNameOptions:' + ocLower]);
            if (!isMaster) {
              nextCustomerNameOptions = nextCustomerNameOptions.filter((cn) => cn.trim().toLowerCase() !== ocLower);
              nextFilterCustomerName = nextFilterCustomerName.filter((f) => f.trim().toLowerCase() !== ocLower);
              api.deleteOption('customer_names', oc).catch(reportSaveFailure);
            }
          }
        }
      }

      // Prune old purpose if no longer used and not a master item
      const newPurposeSet = new Set(splitPurposeValues(newPurpose).map((purpose) => purpose.toLowerCase()));
      for (const oldItem of splitPurposeValues(oldPurpose)) {
        const oldItemLower = oldItem.toLowerCase();
        if (newPurposeSet.has(oldItemLower)) continue;
        const isOldPurposeStillUsed = nextAssignments.some((a) =>
          splitPurposeValues(a.purpose).some((purpose) => purpose.toLowerCase() === oldItemLower)
        );
        if (!isOldPurposeStillUsed) {
          const isMaster = (s.masterCreatedOptions && s.masterCreatedOptions['purposeOptions:' + oldItemLower]) ||
            initialPurposeOptions.some((init) => init.toLowerCase() === oldItemLower);
          if (!isMaster) {
            nextPurposeOptions = nextPurposeOptions.filter((p) => p.trim().toLowerCase() !== oldItemLower);
            nextFilterAuditType = nextFilterAuditType.filter((f) => f.trim().toLowerCase() !== oldItemLower);
            api.deleteOption('purpose', oldItem).catch(reportSaveFailure);
          }
        }
      }

      // Prune old site if no longer used and not a master item
      if (oldSite && oldSite.toLowerCase() !== newSite.toLowerCase()) {
        const oldSites = oldSite.split('/').map((s) => s.trim()).filter(Boolean);
        for (const os of oldSites) {
          const osLower = os.toLowerCase();
          const isOldSiteStillUsed = nextAssignments.some((a) => {
            const s1 = (a.site1 || '').split('/').map((s) => s.trim().toLowerCase());
            const s2 = (a.site2 || '').split('/').map((s) => s.trim().toLowerCase());
            return s1.includes(osLower) || s2.includes(osLower);
          });
          if (!isOldSiteStillUsed) {
            const isMaster = (s.masterCreatedOptions && s.masterCreatedOptions['siteCodeOptions:' + osLower]) ||
              initialSiteCodeOptions.some((init) => init.toLowerCase() === osLower);
            if (!isMaster) {
              nextSiteCodeOptions = nextSiteCodeOptions.filter((s) => s.trim().toLowerCase() !== osLower);
              nextFilterSite = nextFilterSite.filter((f) => f.trim().toLowerCase() !== osLower);
              api.deleteOption('site_code', os).catch(reportSaveFailure);
            }
          }
        }
      }

      // Prune old Dept1
      if (oldDept1 && oldDept1.toLowerCase() !== newDept1.toLowerCase()) {
        const oldDepts = oldDept1.split(',').map((s) => s.trim()).filter(Boolean);
        for (const od of oldDepts) {
          const odLower = od.toLowerCase();
          const isOldDept1StillUsed = nextAssignments.some((a) => {
            const depts = (a.department1 || '').split(',').map((s) => s.trim().toLowerCase());
            return depts.includes(odLower);
          });
          if (!isOldDept1StillUsed) {
            const isMaster = (s.masterCreatedOptions && s.masterCreatedOptions['customerDepartmentOptions:' + odLower]) ||
              initialCustomerDepartmentOptions.some((init) => init.toLowerCase() === odLower);
            if (!isMaster) {
              nextCustomerDepartmentOptions = nextCustomerDepartmentOptions.filter((d) => d.trim().toLowerCase() !== odLower);
              api.deleteOption('customer_department', od).catch(reportSaveFailure);
            }
          }
        }
      }

      // Prune old Dept2
      if (oldDept2 && oldDept2.toLowerCase() !== newDept2.toLowerCase()) {
        const oldDepts = oldDept2.split(',').map((s) => s.trim()).filter(Boolean);
        for (const od of oldDepts) {
          const odLower = od.toLowerCase();
          const isOldDept2StillUsed = nextAssignments.some((a) => {
            const depts = (a.department2 || '').split(',').map((s) => s.trim().toLowerCase());
            return depts.includes(odLower);
          });
          if (!isOldDept2StillUsed) {
            const isMaster = (s.masterCreatedOptions && s.masterCreatedOptions['internalDepartmentOptions:' + odLower]) ||
              initialInternalDepartmentOptions.some((init) => init.toLowerCase() === odLower);
            if (!isMaster) {
              nextInternalDepartmentOptions = nextInternalDepartmentOptions.filter((d) => d.trim().toLowerCase() !== odLower);
              api.deleteOption('internal_department', od).catch(reportSaveFailure);
            }
          }
        }
      }

      const masterAuditorSet = new Set(
        updatedEngineers
          .filter((e) => e.isMaster !== false)
          .map((e) => e.name.trim().toLowerCase())
      );

      // Register newly added auditors
      const addedAuditors = newAuditors.filter(
        (n) => !oldAuditors.some((o) => o.toLowerCase() === n.toLowerCase()) && n !== 'Unassigned'
      );
      for (const n of addedAuditors) {
        if (!nextAuditorOptions.some((opt) => opt.toLowerCase() === n.toLowerCase())) {
          nextAuditorOptions = [...nextAuditorOptions, n];
          api.saveOption('auditor', n).catch(reportSaveFailure);
        }
      }

      // Prune auditors removed from this appointment if no longer used anywhere and not protected master records
      const removedAuditors = oldAuditors.filter(
        (o) => !newAuditors.some((n) => n.toLowerCase() === o.toLowerCase())
      );

      for (const aud of removedAuditors) {
        const audLower = aud.toLowerCase();
        const isStillUsed = nextAssignments.some((a) => {
          const list1 = (a.auditor1 || '').split(',').map((x) => x.trim().toLowerCase());
          const list2 = (a.auditor2 || '').split(',').map((x) => x.trim().toLowerCase());
          return list1.includes(audLower) || list2.includes(audLower);
        });

        if (!isStillUsed) {
          const isMaster = masterAuditorSet.has(audLower) || !!(s.masterCreatedOptions && s.masterCreatedOptions['auditorOptions:' + audLower]);
          if (!isMaster) {
            nextAuditorOptions = nextAuditorOptions.filter((a) => a.toLowerCase() !== audLower);
            api.deleteOption('auditor', aud).catch(reportSaveFailure);

            const oldEng = updatedEngineers.find((e) => e.name.toLowerCase() === audLower && e.isMaster === false);
            if (oldEng && oldEng.id !== finalEngId) {
              const hasOtherAppts = nextAssignments.some((a) => a.eng === oldEng.id);
              if (!hasOtherAppts) {
                updatedEngineers = updatedEngineers.filter((e) => e.id !== oldEng.id);
                api.deleteEngineer(oldEng.id).catch(reportSaveFailure);
              }
            }
            nextFilterEmp = nextFilterEmp.filter((f) => f.toLowerCase() !== audLower);
          }
        }
      }

      return {
        assignments: nextAssignments,
        comments,
        engineers: updatedEngineers,
        customerOptions: nextCustomerOptions,
        removedOptions: nextRemovedOptions,
        filterCompany: nextFilterCompany,
        endCustomerOptions: nextEndCustomerOptions,
        purposeOptions: nextPurposeOptions,
        siteCodeOptions: nextSiteCodeOptions,
        auditorOptions: nextAuditorOptions,
        customerDepartmentOptions: nextCustomerDepartmentOptions,
        internalDepartmentOptions: nextInternalDepartmentOptions,
        filterSite: nextFilterSite,
        filterAuditType: nextFilterAuditType,
        filterEmp: nextFilterEmp,
      };
    });
    log('You', logDesc, '#2756d6');
    logActivity('UPDATE', 'APPOINTMENT', logDesc, {
      targetId: d.targetId,
      apptName: apptRef,
      changedFields: changes.map((c) => c.name),
      changes,
      dateRange: oldDateFormatted,
      customer: isCustomer ? newCustomer || oldCustomer : undefined,
      site: newSite || oldSite,
      standard: newStandard || oldStandard,
    });
    setState({ editOpen: false });
  };

  // ---- admin ----
  const toggleUserMenu = () => setState((s) => ({ userMenuOpen: !s.userMenuOpen }));
  const setAdminTab = (t: State['adminTab']) => {
    if (!isAdminRole) return;
    setState({ adminTab: t });
  };

  // ---- holidays & restrictions ----
  const saveHolidayRule = async (
    date: string,
    type: CustomHolidayType,
    note?: string,
    options?: { skipLog?: boolean; customDesc?: string; actionType?: ActionType; lockedSites?: string[] }
  ) => {
    if (!isAdminRole) return;
    const cleanDate = date.trim();
    if (!cleanDate) return;
    const cleanNote = (note || '').trim();
    const lockedSites = options?.lockedSites;
    const item: CustomHoliday = { date: cleanDate, type, note: cleanNote, lockedSites };
    setState((s) => {
      const next = { ...s.customHolidays, [cleanDate]: item };
      setCustomHolidays(next);
      return { customHolidays: next };
    });

    let desc = options?.customDesc;
    let actType: ActionType = options?.actionType || 'CREATE';
    let dotColor = '#0f9d8c';

    if (!desc) {
      if (type === 'PUBLIC_HOLIDAY') {
        desc = `Added Public Holiday "${cleanNote || 'Public Holiday'}" on ${cleanDate}`;
        dotColor = '#b45309';
      } else if (type === 'SHUTDOWN_PLANT') {
        const sites = lockedSites && lockedSites.length > 0 ? (lockedSites.length >= SHUTDOWN_SITE_OPTIONS.length ? 'All Sites' : lockedSites.join(', ')) : 'All Sites';
        desc = `Set Shutdown Plant (${sites}) on ${cleanDate}`;
        dotColor = '#dc2626';
      } else if (type === 'NO_CUSTOMER_AUDITS') {
        desc = `Set No Customer Audits on ${cleanDate}`;
        dotColor = '#d97706';
      } else if (type === 'WORKING_DAY') {
        desc = `Removed Public Holiday on ${cleanDate}`;
        actType = 'DELETE';
        dotColor = '#64748b';
      } else {
        desc = `Updated calendar rule on ${cleanDate}`;
      }
    }

    if (!options?.skipLog && desc) {
      logActivity(actType, 'HOLIDAY', desc, { date: cleanDate, type, note: cleanNote, lockedSites });
      log('You', desc, dotColor);
    }

    try {
      await api.saveHoliday({
        date: cleanDate,
        type,
        note: cleanNote,
        lockedSites,
        actor: S.currentUser?.name,
        description: desc,
        actionType: actType,
      });
    } catch (err) {
      console.error('Failed to save holiday to D1:', err);
    }
  };

  const deleteHolidayRule = async (date: string, options?: { skipLog?: boolean }) => {
    if (!isAdminRole) return;
    const cleanDate = date.trim();
    if (!cleanDate) return;

    const parts = cleanDate.split('-');
    const dt = parts.length === 3 ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) : new Date(cleanDate + 'T00:00:00');
    const builtin = isBuiltinPublicHoliday(dt);
    const isBuiltin = builtin.isBuiltin;
    const current = (S.customHolidays || {})[cleanDate];

    // If it's a built-in holiday that has not already been marked as WORKING_DAY:
    // Mark as WORKING_DAY so it becomes a normal working day in the calendar.
    if (isBuiltin && (!current || current.type !== 'WORKING_DAY')) {
      const item: CustomHoliday = { date: cleanDate, type: 'WORKING_DAY', note: '' };
      const holidayName = builtin.name || 'Public Holiday';
      const desc = `Removed Public Holiday "${holidayName}" on ${cleanDate}`;

      if (!options?.skipLog) {
        logActivity('DELETE', 'HOLIDAY', desc, { date: cleanDate, type: 'WORKING_DAY', holidayName });
        log('You', desc, '#d9534f');
      }

      setState((s) => {
        const next = { ...s.customHolidays, [cleanDate]: item };
        setCustomHolidays(next);
        return { customHolidays: next };
      });
      try {
        await api.saveHoliday({
          ...item,
          actor: S.currentUser?.name,
          description: desc,
          actionType: 'DELETE',
        });
      } catch (err) {
        console.error('Failed to override built-in holiday to working day in D1:', err);
      }
      return;
    }

    // Normal deletion from customHolidays and D1
    let desc = `Removed restriction on ${cleanDate}`;
    if (current) {
      if (current.type === 'PUBLIC_HOLIDAY') {
        const hName = current.note || builtin.name || 'Public Holiday';
        desc = `Removed Public Holiday "${hName}" on ${cleanDate}`;
      } else if (current.type === 'SHUTDOWN_PLANT') {
        const sites = current.lockedSites && current.lockedSites.length > 0 ? (current.lockedSites.length >= SHUTDOWN_SITE_OPTIONS.length ? 'All Sites' : current.lockedSites.join(', ')) : '';
        const sitesSuffix = sites ? ` (${sites})` : '';
        desc = `Removed Shutdown Plant${sitesSuffix} restriction on ${cleanDate}`;
      } else if (current.type === 'NO_CUSTOMER_AUDITS') {
        desc = `Removed No Customer Audits restriction on ${cleanDate}`;
      } else if (current.type === 'WORKING_DAY') {
        const hName = builtin.name || 'Public Holiday';
        desc = `Restored default Public Holiday "${hName}" on ${cleanDate}`;
      }
    }

    if (!options?.skipLog) {
      logActivity('DELETE', 'HOLIDAY', desc, { date: cleanDate, previousType: current?.type });
      log('You', desc, '#d9534f');
    }

    setState((s) => {
      const next = { ...s.customHolidays };
      delete next[cleanDate];
      setCustomHolidays(next);
      return { customHolidays: next };
    });
    try {
      await api.deleteHoliday(cleanDate, {
        actor: S.currentUser?.name,
        description: desc,
        actionType: 'DELETE',
      });
    } catch (err) {
      console.error('Failed to delete holiday from D1:', err);
    }
  };

  const updatePublicHoliday = async (oldDate: string, newDate: string, newName: string) => {
    if (!isAdminRole) return;
    const cleanOld = oldDate.trim();
    const cleanNew = newDate.trim();
    const cleanName = newName.trim();
    if (!cleanNew) return;

    const desc = cleanOld && cleanOld !== cleanNew
      ? `Updated Public Holiday on ${cleanOld} to "${cleanName}" (${cleanNew})`
      : `Updated Public Holiday on ${cleanNew} to "${cleanName}"`;

    logActivity('UPDATE', 'HOLIDAY', desc, { oldDate: cleanOld, newDate: cleanNew, name: cleanName });
    log('You', desc, '#2756d6');

    if (cleanOld && cleanOld !== cleanNew) {
      // Date was moved: delete or override old date without duplicate log
      await deleteHolidayRule(cleanOld, { skipLog: true });
    }

    await saveHolidayRule(cleanNew, 'PUBLIC_HOLIDAY', cleanName, {
      skipLog: true,
      customDesc: desc,
      actionType: 'UPDATE',
    });
  };

  const resetYearPublicHolidays = async (year: number) => {
    if (!isAdminRole) return;
    const prefix = `${year}-`;
    const datesToDelete: string[] = [];
    for (const [d, item] of Object.entries(S.customHolidays || {})) {
      if (d.startsWith(prefix) && (item.type === 'PUBLIC_HOLIDAY' || item.type === 'WORKING_DAY')) {
        datesToDelete.push(d);
      }
    }
    if (datesToDelete.length === 0) return;

    const desc = `Reset Public Holidays to default reference list (${year})`;
    logActivity('RESET', 'HOLIDAY', desc, { year, datesCount: datesToDelete.length });
    log('You', desc, '#b45309');

    setState((s) => {
      const next = { ...s.customHolidays };
      for (const d of datesToDelete) {
        delete next[d];
      }
      setCustomHolidays(next);
      return { customHolidays: next };
    });

    try {
      await api.resetHolidays(year, {
        actor: S.currentUser?.name,
        description: desc,
      });
    } catch (err) {
      console.error('Failed to reset year public holidays in D1:', err);
    }
  };

  const saveHolidayRangeRules = async (
    dates: string[],
    type: CustomHolidayType,
    note?: string,
    options?: { lockedSites?: string[] }
  ) => {
    if (!isAdminRole) return;
    if (!dates || dates.length === 0) return;
    const cleanNote = (note || '').trim();
    const lockedSites = options?.lockedSites;
    const sortedDates = [...dates].sort();
    const rangeStr = sortedDates.length > 1
      ? `${sortedDates[0]} to ${sortedDates[sortedDates.length - 1]}`
      : sortedDates[0];

    let desc = '';
    let dotColor = '#0f9d8c';
    if (type === 'SHUTDOWN_PLANT') {
      const sites = lockedSites && lockedSites.length > 0 ? (lockedSites.length >= SHUTDOWN_SITE_OPTIONS.length ? 'All Sites' : lockedSites.join(', ')) : 'All Sites';
      desc = sortedDates.length > 1 ? `Set Shutdown Plant (${sites}) on ${rangeStr}` : `Set Shutdown Plant (${sites}) on ${sortedDates[0]}`;
      dotColor = '#dc2626';
    } else if (type === 'NO_CUSTOMER_AUDITS') {
      desc = sortedDates.length > 1 ? `Set No Customer Audits on ${rangeStr}` : `Set No Customer Audits on ${sortedDates[0]}`;
      dotColor = '#d97706';
    } else if (type === 'PUBLIC_HOLIDAY') {
      desc = sortedDates.length > 1
        ? `Added Public Holiday "${cleanNote || 'Public Holiday'}" on ${rangeStr}`
        : `Added Public Holiday "${cleanNote || 'Public Holiday'}" on ${sortedDates[0]}`;
      dotColor = '#b45309';
    } else {
      desc = `Updated calendar rules on ${rangeStr}`;
    }

    logActivity('CREATE', 'HOLIDAY', desc, { dates, type, note: cleanNote, range: rangeStr, lockedSites });
    log('You', desc, dotColor);

    const items = dates.map((d) => ({ date: d.trim(), type, note: cleanNote, lockedSites }));
    setState((s) => {
      const next = { ...s.customHolidays };
      for (const item of items) {
        if (item.date) next[item.date] = item;
      }
      setCustomHolidays(next);
      return { customHolidays: next };
    });
    try {
      await api.saveHoliday({
        items,
        actor: S.currentUser?.name,
        description: desc,
        actionType: 'CREATE',
      });
    } catch (err) {
      console.error('Failed to save holiday range to D1:', err);
    }
  };

  const deleteHolidayRangeRules = async (dates: string[]) => {
    if (!isAdminRole) return;
    if (!dates || dates.length === 0) return;
    const sortedDates = [...dates].sort();
    const rangeStr = sortedDates.length > 1
      ? `${sortedDates[0]} to ${sortedDates[sortedDates.length - 1]}`
      : sortedDates[0];
    const desc = `Removed calendar restrictions on ${rangeStr}`;

    logActivity('DELETE', 'HOLIDAY', desc, { dates, range: rangeStr });
    log('You', desc, '#d9534f');

    setState((s) => {
      const next = { ...s.customHolidays };
      for (const d of dates) {
        delete next[d.trim()];
      }
      setCustomHolidays(next);
      return { customHolidays: next };
    });
    try {
      await api.deleteHolidays(dates, {
        actor: S.currentUser?.name,
        description: desc,
        actionType: 'DELETE',
      });
    } catch (err) {
      console.error('Failed to delete holiday range from D1:', err);
    }
  };
  // ---- create-engineer modal ----
  const openEngForm = () =>
    setState({
      engFormOpen: true,
      engEditingId: null,
      userMenuOpen: false,
      sidebarOpen: false,
      engForm: {
        name: '',
        role: '',
        site: S.siteCodeOptions[0] ? normalizeSite(S.siteCodeOptions[0]) : 'UTL1',
        department: undefined,
        subDepartments: [],
      },
    });
  const openEditEngForm = (id: string) => {
    const e = S.engineers.find((eng) => eng.id === id);
    if (!e) return;
    setState({
      engFormOpen: true,
      engEditingId: id,
      userMenuOpen: false,
      sidebarOpen: false,
      engForm: {
        name: e.name,
        role: e.role || '',
        site: e.site ? normalizeSite(e.site) : (e.department && e.department !== 'QA' && e.department !== 'Non-QA' ? normalizeSite(e.department) : 'UTL1'),
        department: (e.department === 'Non-QA' ? 'Non-QA' : e.department === 'QA' ? 'QA' : undefined),
        subDepartments: [...e.subDepartments],
      },
    });
  };
  const closeEngForm = () => setState({ engFormOpen: false, engEditingId: null });
  const setEngForm = (patch: Partial<EngineerForm>) => setState((s) => ({ engForm: { ...s.engForm, ...patch } }));
  const toggleEngSubDept = (c: SubDepartment) =>
    setState((s) => {
      const has = s.engForm.subDepartments.includes(c);
      return { engForm: { ...s.engForm, subDepartments: has ? s.engForm.subDepartments.filter((x) => x !== c) : s.engForm.subDepartments.concat([c]) } };
    });
  const submitEngForm = () => {
    const f = S.engForm;
    const newName = f.name.trim();
    if (!newName) return;
    const dept: Department | '' = f.department === 'Non-QA' ? 'Non-QA' : f.department === 'QA' ? 'QA' : '';
    const site = f.site || (S.siteCodeOptions[0] ? normalizeSite(S.siteCodeOptions[0]) : 'UTL1');
    if (S.engEditingId) {
      const id = S.engEditingId;
      const existing = S.engineers.find((e) => e.id === id);
      const oldName = existing?.name || '';
      const oldDept = existing?.department || '';
      const isDeptChanged = oldDept !== dept;
      const isNameChanged = oldName && oldName !== newName;
      const updatedEng: Engineer = {
        id,
        name: newName,
        role: existing?.role || 'QA Engineer',
        site,
        department: dept,
        subDepartments: f.subDepartments.slice(),
      };
      api.updateEngineer(id, updatedEng).catch(reportSaveFailure);

      if (oldName && oldName !== newName) {
        api.saveOption('auditor', newName).catch(reportSaveFailure);
        api.deleteOption('auditor', oldName).catch(reportSaveFailure);
      }

      setState((s) => {
        const nextAssignments = (isNameChanged || isDeptChanged)
          ? s.assignments.map((a) => {
              const matchesHost = a.eng === id || a.auditor1 === oldName || a.auditor2 === oldName || a.auditor1 === newName || a.auditor2 === newName;
              if (matchesHost) {
                const patch: Partial<Assignment> = {};
                if (isNameChanged) {
                  if (a.auditor1 === oldName) patch.auditor1 = newName;
                  if (a.auditor2 === oldName) patch.auditor2 = newName;
                }
                if (isDeptChanged) {
                  patch.department = dept || undefined;
                }
                api.updateAssignment(a.id, {
                  ...(patch.auditor1 !== undefined ? { auditor1: patch.auditor1 } : {}),
                  ...(patch.auditor2 !== undefined ? { auditor2: patch.auditor2 } : {}),
                  ...(isDeptChanged ? { department: dept || '' } : {}),
                }).catch(reportSaveFailure);
                return { ...a, ...patch };
              }
              return a;
            })
          : s.assignments;

        let nextAuditorOptions = s.auditorOptions || [];
        if (!nextAuditorOptions.includes(newName)) {
          nextAuditorOptions = [...nextAuditorOptions, newName];
        }
        if (oldName && oldName !== newName) {
          nextAuditorOptions = nextAuditorOptions.filter((a) => a !== oldName);
        }

        return {
          engineers: s.engineers.map((e) => (e.id === id ? { ...e, ...updatedEng } : e)),
          assignments: nextAssignments,
          auditorOptions: nextAuditorOptions,
          engFormOpen: false,
          engEditingId: null,
        };
      });
      log('You', `updated QMS host ${newName.split(' ')[0]}`, '#2756d6');
    } else {
      const id = 'e' + ids.current.id++;
      const newEng: Engineer = {
        id,
        name: newName,
        role: 'QA Engineer',
        site,
        department: dept,
        subDepartments: f.subDepartments.slice(),
        isMaster: true,
      };
      api.createEngineer(newEng).catch(reportSaveFailure);
      api.saveOption('auditor', newName).catch(reportSaveFailure);
      setState((s) => ({
        engineers: s.engineers.concat([newEng]),
        auditorOptions: !(s.auditorOptions || []).includes(newName) ? [...(s.auditorOptions || []), newName] : (s.auditorOptions || []),
        engFormOpen: false,
        engEditingId: null,
      }));
      log('You', `added ${newName.split(' ')[0]}`, '#2756d6');
    }
  };
  const createEngineerQuick = (input: { name: string; site: string; department: Department | '' }): Engineer | null => {
    if (!isAdminRole) return null;
    const newName = input.name.trim();
    const dept: Department | '' = input.department === 'Non-QA' ? 'Non-QA' : input.department === 'QA' ? 'QA' : '';
    const site = input.site || (S.siteCodeOptions[0] ? normalizeSite(S.siteCodeOptions[0]) : 'UTL1');
    const id = 'e' + ids.current.id++;
    const newEng: Engineer = {
      id,
      name: newName,
      role: 'QA Engineer',
      site,
      department: dept,
      subDepartments: [],
      isMaster: true,
    };
    api.createEngineer(newEng).catch(reportSaveFailure);
    api.saveOption('auditor', newName).catch(reportSaveFailure);
    setState((s) => ({
      engineers: s.engineers.concat([newEng]),
      auditorOptions: !(s.auditorOptions || []).includes(newName) ? [...(s.auditorOptions || []), newName] : (s.auditorOptions || []),
    }));
    log('You', `added ${newName.split(' ')[0]}`, '#2756d6');
    return newEng;
  };
  const updateEngineerQuick = (id: string, input: { name: string; site: string; department: Department | '' }) => {
    if (!isAdminRole) return;
    const newName = input.name.trim();
    if (!newName) return;
    const existing = S.engineers.find((e) => e.id === id);
    if (!existing) return;
    const dept: Department | '' = input.department === 'Non-QA' ? 'Non-QA' : input.department === 'QA' ? 'QA' : '';
    const site = input.site || existing.site || 'UTL1';
    const oldName = existing.name || '';
    const oldDept = existing.department || '';
    const isNameChanged = oldName && oldName !== newName;
    const isDeptChanged = oldDept !== dept;
    const updatedEng: Engineer = {
      ...existing,
      name: newName,
      site,
      department: dept,
    };
    api.updateEngineer(id, updatedEng).catch(reportSaveFailure);
    if (isNameChanged) {
      api.saveOption('auditor', newName).catch(reportSaveFailure);
      api.deleteOption('auditor', oldName).catch(reportSaveFailure);
    }
    setState((s) => {
      const nextAssignments = (isNameChanged || isDeptChanged)
        ? s.assignments.map((a) => {
            const matchesHost = a.eng === id || a.auditor1 === oldName || a.auditor2 === oldName || a.auditor1 === newName || a.auditor2 === newName;
            if (!matchesHost) return a;
            const patch: Partial<Assignment> = {};
            if (isNameChanged) {
              if (a.auditor1 === oldName) patch.auditor1 = newName;
              if (a.auditor2 === oldName) patch.auditor2 = newName;
            }
            if (isDeptChanged) {
              patch.department = dept || undefined;
            }
            api.updateAssignment(a.id, {
              ...(patch.auditor1 !== undefined ? { auditor1: patch.auditor1 } : {}),
              ...(patch.auditor2 !== undefined ? { auditor2: patch.auditor2 } : {}),
              ...(isDeptChanged ? { department: dept || '' } : {}),
            }).catch(reportSaveFailure);
            return { ...a, ...patch };
          })
        : s.assignments;

      let nextAuditorOptions = s.auditorOptions || [];
      if (!nextAuditorOptions.includes(newName)) nextAuditorOptions = [...nextAuditorOptions, newName];
      if (isNameChanged) nextAuditorOptions = nextAuditorOptions.filter((a) => a !== oldName);

      return {
        engineers: s.engineers.map((e) => (e.id === id ? updatedEng : e)),
        assignments: nextAssignments,
        auditorOptions: nextAuditorOptions,
      };
    });
    log('You', `updated QMS host ${newName.split(' ')[0]}`, '#2756d6');
  };
  const removeEngineer = (id: string) => {
    if (!isAdminRole) return;
    const eng = S.engineers.find((e) => e.id === id);
    if (!eng) return;
    const engLower = eng.name.trim().toLowerCase();
    const linkedAppts = S.assignments.filter((a) => {
      const list1 = (a.auditor1 || '').split(',').map((s) => s.trim().toLowerCase());
      const list2 = (a.auditor2 || '').split(',').map((s) => s.trim().toLowerCase());
      return a.eng === id || list1.includes(engLower) || list2.includes(engLower);
    });
    if (linkedAppts.length > 0) {
      alert(`Cannot remove QMS host "${eng.name}" because they are currently assigned to ${linkedAppts.length} active appointment(s). Please reassign or update those appointments first.`);
      return;
    }
    api.deleteEngineer(id).catch(reportSaveFailure);
    api.deleteOption('auditor', eng.name).catch(reportSaveFailure);
    setState((s) => ({
      engineers: s.engineers.filter((e) => e.id !== id),
      auditorOptions: (s.auditorOptions || []).filter((a) => a.toLowerCase() !== engLower),
      removedOptions: (s.removedOptions || []).includes(eng.name) ? (s.removedOptions || []) : [...(s.removedOptions || []), eng.name],
    }));
  };

  // ---- appointment option lists (Purpose / Department / Site) ----
  type OptionListField = 'purposeOptions' | 'customerDepartmentOptions' | 'internalDepartmentOptions' | 'departmentOptions' | 'siteCodeOptions' | 'customerOptions' | 'endCustomerOptions' | 'auditorOptions' | 'targetPackageOptions' | 'customerNameOptions' | 'auditCategoryOptions';
  const fieldToCategory: Record<OptionListField, string> = {
    purposeOptions: 'purpose',
    customerDepartmentOptions: 'customer_department',
    internalDepartmentOptions: 'internal_department',
    departmentOptions: 'department',
    siteCodeOptions: 'site_code',
    customerOptions: 'customer_name',
    endCustomerOptions: 'end_customer',
    auditorOptions: 'auditor',
    targetPackageOptions: 'target_package',
    customerNameOptions: 'customer_names',
    auditCategoryOptions: 'audit_category',
  };

  const entityTypeMap: Record<OptionListField, EntityType> = {
    siteCodeOptions: 'SITE',
    customerOptions: 'CUSTOMER',
    endCustomerOptions: 'END_CUSTOMER',
    auditorOptions: 'QMS_HOST',
    customerDepartmentOptions: 'STANDARD',
    internalDepartmentOptions: 'STANDARD',
    departmentOptions: 'DEPARTMENT',
    purposeOptions: 'PURPOSE',
    targetPackageOptions: 'TARGET_PACKAGE',
    customerNameOptions: 'CUSTOMER_NAME',
    auditCategoryOptions: 'AUDIT_CATEGORY',
  };

  const entityNameMap: Record<OptionListField, string> = {
    siteCodeOptions: 'Site',
    customerOptions: 'Customer',
    endCustomerOptions: 'End Customer',
    auditorOptions: 'QMS Host',
    customerDepartmentOptions: 'Customer Audit Standard',
    internalDepartmentOptions: 'Internal Standard',
    departmentOptions: 'Department',
    purposeOptions: 'Purpose',
    targetPackageOptions: 'Target Package',
    customerNameOptions: 'Customer Name',
    auditCategoryOptions: 'Audit Category',
  };

  const addOption = (field: OptionListField, value: string, meta = '') => {
    if (!isAdminRole) return;
    const v = value.replace(/^\$+/, '').trim();
    if (!v) return;
    const category = fieldToCategory[field];
    if (category) api.saveOption(category, v, meta).catch(reportSaveFailure);
    logActivity('CREATE', entityTypeMap[field] || 'OTHER', `Added ${entityNameMap[field] || 'option'} tag "${v}"`);
    setState((s) => {
      const fieldList = s[field] || [];
      const exists = fieldList.some((x) => x.trim().toLowerCase() === v.toLowerCase());
      const nextField = exists ? fieldList : [...fieldList, v];
      const nextRemoved = (s.removedOptions || []).filter((r) => r.trim().toLowerCase() !== v.toLowerCase());
      const nextMasterCreated = {
        ...(s.masterCreatedOptions || {}),
        [`${field}:${v.toLowerCase()}`]: true,
      };
      return {
        [field]: nextField,
        removedOptions: nextRemoved,
        masterCreatedOptions: nextMasterCreated,
      };
    });
  };

  const reorderOptions = (field: OptionListField, list: string[]) => {
    if (!isAdminRole) return;
    logActivity('REORDER', entityTypeMap[field] || 'OTHER', `Reordered ${entityNameMap[field] || 'option'} tags`);
    if (field === 'siteCodeOptions') {
      setConfiguredSiteOrder(list);
    }
    const category = fieldToCategory[field];
    if (category) {
      api.saveOptionOrder(category, list).catch(reportSaveFailure);
    }
    setState({ [field]: list });
  };

  const reorderEngineers = (list: any[]) => {
    if (!isAdminRole) return;
    setState({ engineers: list });
  };

  const removeOption = (field: OptionListField, value: string, force = false): boolean => {
    if (!isAdminRole) return false;
    const v = value.trim();
    if (!v) return false;

    if (!force) {
      let linkedCount = 0;
      const vLower = v.toLowerCase();
      if (field === 'customerOptions') {
        linkedCount = S.assignments.filter((a) => (a.customer || '').trim().toLowerCase() === vLower).length;
      } else if (field === 'endCustomerOptions') {
        linkedCount = S.assignments.filter((a) => (a.endCustomer || '').trim().toLowerCase() === vLower).length;
      } else if (field === 'purposeOptions') {
        linkedCount = S.assignments.filter((a) => (a.purpose || '').trim().toLowerCase() === vLower).length;
      } else if (field === 'auditorOptions') {
        linkedCount = S.assignments.filter((a) => {
          const list = (a.auditor || a.auditor1 || a.auditor2 || '').split(',').map((s) => s.trim().toLowerCase());
          const eng = engById(a.eng);
          return list.includes(vLower) || (eng && eng.name.toLowerCase() === vLower);
        }).length;
      } else if (field === 'customerDepartmentOptions') {
        linkedCount = S.assignments.filter((a) => {
          if (isInternalAssignment(a)) return false;
          const rawStd = a.standard ?? a.department1 ?? '';
          const std = Array.isArray(rawStd) ? rawStd.join(',') : rawStd;
          const depts = std.split(',').map((s) => s.trim().toLowerCase());
          return depts.includes(vLower) || std.trim().toLowerCase() === vLower;
        }).length;
      } else if (field === 'internalDepartmentOptions') {
        linkedCount = S.assignments.filter((a) => {
          if (!isInternalAssignment(a)) return false;
          const rawStd = a.standard ?? a.department2 ?? '';
          const std = Array.isArray(rawStd) ? rawStd.join(',') : rawStd;
          const depts = std.split(',').map((s) => s.trim().toLowerCase());
          return depts.includes(vLower) || std.trim().toLowerCase() === vLower;
        }).length;
      } else if (field === 'departmentOptions') {
        linkedCount = S.assignments.filter((a) => (a.department || 'QA').trim().toLowerCase() === vLower).length;
      } else if (field === 'siteCodeOptions') {
        linkedCount = S.assignments.filter((a) => {
          const raw = a.site || a.site1 || a.site2 || '';
          const sites = raw.split(/[/,]/).map((x) => x.trim().toLowerCase());
          return sites.includes(vLower);
        }).length;
      } else if (field === 'targetPackageOptions') {
        linkedCount = S.assignments.filter((a) => {
          const list = (a.targetPackage || '').split(',').map((s) => s.trim().toLowerCase());
          return list.includes(vLower);
        }).length;
      } else if (field === 'customerNameOptions') {
        linkedCount = S.assignments.filter((a) => {
          const list = (a.customerNames || '').split(',').map((s) => s.trim().toLowerCase());
          return list.includes(vLower);
        }).length;
      }

      if (linkedCount > 0) {
        alert(`Cannot remove option "${v}" because it is currently linked to ${linkedCount} active appointment(s). Please update or delete those appointments first.`);
        return false;
      }
    }

    const category = fieldToCategory[field];
    if (category) api.deleteOption(category, v).catch(reportSaveFailure);
    logActivity('DELETE', entityTypeMap[field] || 'OTHER', `Deleted ${entityNameMap[field] || 'option'} tag "${v}"`);
    setState((s) => {
      const fieldList = (s[field] || []).filter((x) => x.trim().toLowerCase() !== v.toLowerCase());
      const removedOptions = (s.removedOptions || []).some((r) => r.toLowerCase() === v.toLowerCase())
        ? (s.removedOptions || [])
        : [...(s.removedOptions || []), v];
      const nextMasterCreated = { ...(s.masterCreatedOptions || {}) };
      delete nextMasterCreated[`${field}:${v.toLowerCase()}`];
      return {
        [field]: fieldList,
        removedOptions,
        masterCreatedOptions: nextMasterCreated,
      };
    });
    return true;
  };

  const removeGenericOption = (value: string) => {
    const v = value.trim();
    if (!v) return;
    api.deleteOption('customer_name', v).catch(reportSaveFailure);
    api.deleteOption('end_customer', v).catch(reportSaveFailure);
    api.deleteOption('purpose', v).catch(reportSaveFailure);
    api.deleteOption('auditor', v).catch(reportSaveFailure);
    api.deleteOption('customer_department', v).catch(reportSaveFailure);
    api.deleteOption('internal_department', v).catch(reportSaveFailure);
    api.deleteOption('target_package', v).catch(reportSaveFailure);
    api.deleteOption('customer_names', v).catch(reportSaveFailure);
    setState((s) => {
      const removedOptions = (s.removedOptions || []).includes(v) ? (s.removedOptions || []) : [...(s.removedOptions || []), v];
      return {
        customerOptions: (s.customerOptions || []).filter((x) => x !== v),
        endCustomerOptions: (s.endCustomerOptions || []).filter((x) => x !== v),
        purposeOptions: (s.purposeOptions || []).filter((x) => x !== v),
        auditorOptions: (s.auditorOptions || []).filter((x) => x !== v),
        customerDepartmentOptions: (s.customerDepartmentOptions || []).filter((x) => x !== v),
        internalDepartmentOptions: (s.internalDepartmentOptions || []).filter((x) => x !== v),
        siteCodeOptions: (s.siteCodeOptions || []).filter((x) => x !== v),
        removedOptions,
      };
    });
  };
  const setSiteColor = (site: string, color: string) => {
    if (!isAdminRole) return;
    const norm = normalizeSite(site);
    api.saveOption('site_code', norm, color).catch(reportSaveFailure);
    setState((s) => ({ siteColors: { ...s.siteColors, [site]: color, [norm]: color } }));
  };

  const removeSiteCodeOption = (v: string) => {
    const removed = removeOption('siteCodeOptions', v);
    if (!removed) return;
    const norm = normalizeSite(v);
    if (norm !== v) removeOption('siteCodeOptions', norm, true);
    setState((s) => {
      const siteColors = { ...s.siteColors };
      delete siteColors[v];
      delete siteColors[norm];
      return { siteColors };
    });
  };

  // ---- chip builders ----
  const buildChip = (a: Assignment) => {
    const dim = chipDimmed(a);
    const sel = S.selected === a.id;
    const colors = siteColorsOfAssignment(a, S.siteColors);
    const accentStyle = getAccentStyle(colors, 4);
    const isInternal = isInternalAssignment(a);
    const isIncomplete = isIncompleteAssignment(a);
    const auditorName = getAppointmentQmsHost(a);
    const mainName = isInternal ? (a.area || '') : (a.customer || '');
    const site = normalizeSites((isInternal ? a.site2 : a.site1) || '');
    const nameWithSite = site ? (mainName ? `${mainName} - ${site}` : site) : mainName;
    const rawPurpose = (a.purpose || a.apptPurpose || '').trim();
    const chipPurpose = formatCardSubtitle(rawPurpose, auditorName, true);
    const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
    const isAuditDate = isTodayWithinAssignmentRange(fromDate, toDate, today);
    const cardColors = getApptCardColors({
      ...a,
      isIncomplete,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      isAuditDate,
      results: a.results,
      isInternal,
      colors,
      fromDate,
      toDate,
    }, nowTick, false);
    const barBg = cardColors.barBg;
    const borderStyle = cardColors.cardBorder;
    const base: CSSProperties = {
      display: 'block', padding: '7px 9px', borderRadius: '6px', background: barBg, cursor: 'grab', position: 'relative',
      border: borderStyle, ...accentStyle,
      boxShadow: sel ? '0 0 0 2px ' + hexA(colors[0] || '#999', 0.55) : '0 1px 1px rgba(20,25,30,.05)',
      opacity: dim ? 0.32 : 1, filter: dim ? 'grayscale(.5)' : 'none', transition: 'box-shadow .12s',
      color: undefined,
    };
    return {
      aid: a.id, code: apptAbbr(a) + (nameWithSite ? ' · ' + nameWithSite : ''), purpose: chipPurpose, style: base,
      isIncomplete,
      rawPurpose, qmsHost: auditorName, auditor: auditorName,
      onClick: () => select(a.id),
      onDragStart: (e: React.DragEvent) => { e.stopPropagation(); setState({ drag: { kind: 'assign', id: a.id } }); },
      onDragEnd: () => setState({ drag: null, overCell: null }),
    };
  };

  const buildPersonChip = (a: Assignment, accent?: string) => {
    const e = engById(a.eng);
    const ord = orderById(a.order);
    const pl = ord ? plantById(ord.plant) : null;
    const dim = chipDimmed(a);
    const colors = accent ? [accent] : siteColorsOfAssignment(a, S.siteColors);
    const accentStyle = getAccentStyle(colors, 4);
    const isInternal = isInternalAssignment(a);
    const isIncomplete = isIncompleteAssignment(a);
    const auditorName = getAppointmentQmsHost(a);
    const mainName = isInternal ? (a.area || '') : (a.customer || '');
    const site = normalizeSites((isInternal ? a.site2 : a.site1) || '');
    const nameWithSite = site ? (mainName ? `${mainName} - ${site}` : site) : mainName;
    const rawPurpose = (a.purpose || a.apptPurpose || '').trim();
    const chipPurpose = formatCardSubtitle(rawPurpose, auditorName, true);
    const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
    const isAuditDate = isTodayWithinAssignmentRange(fromDate, toDate, today);
    const cardColors = getApptCardColors({
      ...a,
      isIncomplete,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      isAuditDate,
      results: a.results,
      isInternal,
      colors,
      fromDate,
      toDate,
    }, nowTick, false);
    const barBg = cardColors.barBg;
    const borderStyle = cardColors.cardBorder;
    return {
      aid: a.id, name: e ? e.name : '?', initials: e ? initials(e.name) : '??', code: apptAbbr(a) + (nameWithSite ? ' · ' + nameWithSite : ''), purpose: chipPurpose, plantCode: pl ? pl.code : '?',
      isIncomplete,
      rawPurpose, qmsHost: auditorName, auditor: auditorName,
      style: sx({ display: 'flex', alignItems: 'center', gap: '7px', padding: '5px 7px', background: barBg, border: borderStyle, ...accentStyle, borderRadius: '6px', cursor: 'pointer', opacity: dim ? 0.32 : 1, filter: dim ? 'grayscale(.5)' : 'none' }),
      avatarStyle: sx({ width: '22px', height: '22px', borderRadius: '6px', background: '#f1f3ee', color: '#5c625c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'IBM Plex Mono',monospace", fontSize: '9px', fontWeight: 600, flexShrink: 0 }),
      onClick: () => select(a.id),
    };
  };

  const weekDayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  // ======================= VIEW MODEL =======================
  const isMobile = (S.vw || 1440) < 860;
  const selDay = S.selectedDay || 0;

  const tabOn = sx({ padding: '6px 13px', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 600, fontFamily: "'Archivo',sans-serif", background: '#15191e', color: '#fff', whiteSpace: 'nowrap' });
  const tabOff = sx({ padding: '6px 13px', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 600, fontFamily: "'Archivo',sans-serif", background: 'transparent', color: '#5c625c', whiteSpace: 'nowrap' });

  const wk = weekAssignments();
  const poolOrders = S.orders.filter((o) => !wk.some((a) => a.order === o.id));
  const baseDate = new Date(2026, 5, 29);
  const days = weekDayLabels.map((lbl, i) => {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + S.weekOffset * 7 + i);
    const holiday = getHolidayForDate(d);
    return {
      label: lbl,
      date: fmtDate(d),
      dateISO: fmtISO(d),
      holiday,
    };
  });
  const weekLabel = days[0].date + ' – ' + days[4].date;
  const weekTag = S.weekOffset === todayWeekOffset ? 'CURRENT WEEK' : S.weekOffset > todayWeekOffset ? '+' + (S.weekOffset - todayWeekOffset) + ' WK AHEAD' : Math.abs(S.weekOffset - todayWeekOffset) + ' WK BACK';
  const gridCols = '220px repeat(5, minmax(168px, 1fr))';

  // ======================= MONTH & YEAR SCALE =======================
  const isMonth = S.timeScale === 'month';
  const isYear = S.timeScale === 'year';
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const mb = monthBaseDate();
  const mYear = mb.getFullYear();
  const mMon = mb.getMonth();
  const monthName = monthNames[mMon] + ' ' + mYear;
  const firstWd = mb.getDay();
  const daysInMonth = new Date(mYear, mMon + 1, 0).getDate();
  const monthWeekdayHeads = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const blankCellStyle = (): CSSProperties => ({ background: '#f8f9f6', borderRight: '1px solid #e6e9e2', borderTop: '1px solid #e6e9e2', minHeight: isMobile ? '52px' : '112px' });
  const monthCells: MonthCell[] = [];
  for (let i = 0; i < firstWd; i++) monthCells.push({ blank: true, style: blankCellStyle() });
  const slotDate = (weekOffset: number, day: number) => new Date(2026, 5, 29 + weekOffset * 7 + day);
  const inShownMonth = (sl: { weekOffset: number; day: number }) => {
    const d = slotDate(sl.weekOffset, sl.day);
    return d.getFullYear() === mYear && d.getMonth() === mMon;
  };
  const todaySlot = { weekOffset: dateSlot(today).weekOffset, day: dateSlot(today).wd };
  const agendaSlot = S.monthSelectedDate && inShownMonth(S.monthSelectedDate)
    ? S.monthSelectedDate
    : inShownMonth(todaySlot) ? todaySlot : null;
  const monthOrderAgg: Record<string, { appointments: number; days: Record<number, 1>; engs: Record<string, 1> }> = {};
  for (let dn = 1; dn <= daysInMonth; dn++) {
    const date = new Date(mYear, mMon, dn);
    const slot = dateSlot(date);
    const weekend = slot.wd > 4;
    const all = weekend ? [] : S.assignments.filter((a) => a.week === slot.weekOffset && a.day === slot.wd);
    const appointments = all.filter((a) => {
      const o = orderById(a.order);
      return !!o && matchesFilters(a, o);
    });

    appointments.sort((a, b) => {
      const aInc = isIncompleteAssignment(a);
      const bInc = isIncompleteAssignment(b);
      if (aInc && !bInc) return -1;
      if (!aInc && bInc) return 1;
      return 0;
    });

    all.forEach((a) => {
      const o = orderById(a.order);
      if (!o || !matchesFilters(a, o)) return;
      const g = monthOrderAgg[o.id] || (monthOrderAgg[o.id] = { appointments: 0, days: {}, engs: {} });
      g.appointments++;
      g.days[dn] = 1;
      g.engs[a.eng] = 1;
    });
    const chips: MonthChip[] = appointments.slice(0, 3).map((a) => {
      const o = orderById(a.order)!;
      const pl = plantById(o.plant);
      const isInternal = isInternalAssignment(a);
      const isIncomplete = isIncompleteAssignment(a);
      const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
      const isAuditDate = isTodayWithinAssignmentRange(fromDate, toDate, today);
      const auditorName = getAppointmentQmsHost(a);
      const rawPurpose = (a.purpose || a.apptPurpose || '').trim();
      const chipPurpose = formatCardSubtitle(rawPurpose, auditorName, true);
      const colors = siteColorsOfAssignment(a, S.siteColors);
      const color = colors[0] || (pl ? pl.color : '#999');
      return {
        id: a.id,
        code: formatApptDisplayTitle(a, o),
        purpose: chipPurpose,
        rawPurpose,
        qmsHost: auditorName,
        auditor: auditorName,
        engName: auditorName,
        color, colors,
        isInternal,
        isIncomplete,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        results: a.results || {},
        major: a.major,
        minor: a.minor,
        ofi: a.ofi,
        obs: a.obs,
        findings: a.findings,
        status: a.status,
        confirmationStatus: a.confirmationStatus,
        isCompleted: a.isCompleted,
        resultSummary: a.resultSummary,
        result: a.result,
        isAuditDate,
        fromDate,
        toDate,
        countTxt: '',
        dotStyle: sx({ width: '3px', height: '14px', borderRadius: '2px', background: isIncomplete ? '#dc2626' : color, flexShrink: 0 }),
        style: sx({ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10.5px', color: '#23282a', fontWeight: 600, minHeight: '18px', lineHeight: '1.2', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
        onClick: () => openDayDialog(slot.weekOffset, slot.wd),
      };
    });
    const more = appointments.length - chips.length;
    const isToday = mYear + '-' + mMon + '-' + dn === todayStr;
    const isSelected = !weekend && !!S.dayDialog && S.dayDialog.weekOffset === slot.weekOffset && S.dayDialog.day === slot.wd;
    const holiday = getHolidayForDate(date);
    const holStyle = holiday ? getHolidayStyle(holiday) : null;
    const isHolidayOrWeekend = weekend || isDateCompletelyBlocked(holiday);
    // Appointments booked before the day became a holiday must still open.
    const isClosed = isHolidayOrWeekend && appointments.length === 0;
    monthCells.push({
      blank: false,
      dots: appointments.slice(0, 3).map((a) => getApptCardColors(seriesCardInput(a, S.assignments), nowTick, true).accentBg),
      count: appointments.length,
      isToday,
      isWeekend: weekend,
      isAgendaDay: !!agendaSlot && agendaSlot.weekOffset === slot.weekOffset && agendaSlot.day === slot.wd,
      onSelect: () => selectMonthDay(slot.weekOffset, slot.wd),
      dateNum: String(dn),
      dateISO: fmtISO(date),
      holiday,
      countTxt: appointments.length ? String(appointments.length) : '',
      chips,
      more,
      moreTxt: more > 0 ? '+' + more + ' more' : '',
      onClick: isClosed ? () => {} : () => openDayDialog(slot.weekOffset, slot.wd),
      style: sx({
        position: 'relative',
        background: isSelected
          ? '#D1E3FF'
          : holStyle
          ? holStyle.bg
          : weekend
          ? '#f8f9f6'
          : '#fff',
        borderRight: '1px solid ' + (holStyle ? holStyle.borderColor : '#e6e9e2'),
        borderTop: '1px solid ' + (holStyle ? holStyle.borderColor : '#e6e9e2'),
        minHeight: isMobile ? '52px' : '112px',
        padding: isMobile ? '5px' : '6px 8px',
        cursor: isClosed ? 'default' : 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: isMobile ? '2px' : '4px',
        overflow: 'hidden',
        transition: 'background .15s ease',
      }),
      numStyle: sx({
        fontFamily: "'IBM Plex Mono',monospace",
        fontSize: isMobile ? '11px' : '12px',
        fontWeight: isToday || holiday ? 700 : 600,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: isMobile ? '20px' : '24px',
        height: isMobile ? '20px' : '24px',
        borderRadius: '50%',
        background: isToday ? '#15191e' : 'transparent',
        color: isToday ? '#fff' : holStyle ? holStyle.textColor : '#9aa097',
      }),
      countDotStyle: sx({ display: 'none' }),
    });
  }
  while (monthCells.length % 7 !== 0) monthCells.push({ blank: true, style: blankCellStyle() });
  const monthOrders = S.orders
    .filter((o) => {
      if (S.filterCompany.length > 0 && !S.filterCompany.includes(o.customer)) return false;
      if (S.filterSite.length > 0 && !S.filterSite.includes(o.plant)) return false;
      if (S.filterAuditTopic.length > 0 && !S.assignments.some((a) => {
        if (a.order !== o.id) return false;
        const depts = ((a.department1 || '') + ',' + (a.department2 || '')).split(',').map((s) => s.trim()).filter(Boolean);
        return depts.some((d) => S.filterAuditTopic.includes(d));
      })) return false;
      if (S.filterAuditType.length > 0 && !splitPurposeValues(o.purpose).some((purpose) => S.filterAuditType.includes(purpose))) return false;
      return true;
    })
    .map((o) => {
      const pl = plantById(o.plant)!;
      const g = monthOrderAgg[o.id];
      const appointments = g ? g.appointments : 0;
      const days = g ? Object.keys(g.days).length : 0;
      const engs = g ? Object.keys(g.engs).length : 0;
      return {
        orderId: o.id, code: o.code, product: o.product, customer: o.customer, plantCode: pl.code,
        scheduled: appointments > 0, appointments, days, engs,
        appointmentsTxt: appointments + (appointments === 1 ? ' appointment' : ' appointments'), daysTxt: days + (days === 1 ? ' day' : ' days'),
        statusLabel: appointments > 0 ? 'Scheduled' : 'Not scheduled',
        statusStyle: sx({ fontFamily: "'Archivo',sans-serif", fontSize: '10px', fontWeight: 600, color: appointments > 0 ? '#1f8a5b' : '#9a7a3a', background: appointments > 0 ? '#e3f5ea' : '#fff3df', border: '1px solid ' + (appointments > 0 ? '#c4e6d2' : '#f1dcb0'), borderRadius: '20px', padding: '2px 9px' }),
        cardStyle: sx({ background: '#fff', border: '1px solid ' + (appointments > 0 ? '#e4e7e0' : '#eceee8'), borderRadius: '11px', padding: '13px 14px', opacity: appointments > 0 ? 1 : 0.66 }),
      };
    })
    .sort((a, b) => Number(b.scheduled) - Number(a.scheduled) || b.appointments - a.appointments);
  const monthScheduledCount = monthOrders.filter((o) => o.scheduled).length;

  // Jump to specific Month View from Year View
  const jumpToMonth = (targetYear: number, monthIndex: number) => {
    const targetMonthOffset = (targetYear - 2026) * 12 + (monthIndex - 5);
    setState({
      monthOffset: targetMonthOffset,
      timeScale: 'month',
      selected: null,
      sidebarOpen: false,
    });
  };

  // Compute 12-month data for Year View
  const yearMonths = useMemo(() => {
    const monthsData = [];
    const year = mYear;

    for (let m = 0; m < 12; m++) {
      const firstDay = new Date(year, m, 1);
      const daysCount = new Date(year, m + 1, 0).getDate();
      const firstWd = (firstDay.getDay() + 6) % 7; // Mon = 0, Sun = 6

      const days = [];

      for (let i = 0; i < firstWd; i++) {
        days.push({ blank: true });
      }

      for (let dn = 1; dn <= daysCount; dn++) {
        const date = new Date(year, m, dn);
        const slot = dateSlot(date);
        const weekend = slot.wd > 4;

        const matchingAppts = weekend ? [] : S.assignments.filter((a) => {
          if (a.week !== slot.weekOffset || a.day !== slot.wd) return false;
          const o = orderById(a.order);
          return !!o && matchesFilters(a, o);
        });

        let custCountOnDay = 0;
        let intCountOnDay = 0;

        for (const a of matchingAppts) {
          if (apptAbbr(a) === 'IA') {
            intCountOnDay++;
          } else {
            custCountOnDay++;
          }
        }

        const isToday = year + '-' + m + '-' + dn === todayStr;

        const holiday = getHolidayForDate(date);

        days.push({
          blank: false,
          dayNum: dn,
          dateISO: fmtISO(date),
          holiday,
          isToday,
          isWeekend: weekend,
          hasAppts: matchingAppts.length > 0,
          customerApptsCount: custCountOnDay,
          internalApptsCount: intCountOnDay,
          totalApptsCount: matchingAppts.length,
          colors: matchingAppts.flatMap((a) => siteColorsOfAssignment(a, S.siteColors)).slice(0, 3),
        });
      }

      const mSummary = summaryCounts(assignmentsInRange(new Date(year, m, 1), new Date(year, m + 1, 0)));
      const customerAppts = mSummary.cs;
      const internalAppts = mSummary.ia;
      const totalAppts = mSummary.total;

      monthsData.push({
        monthIndex: m,
        monthName: monthNames[m],
        year,
        totalAppts,
        customerAppts,
        internalAppts,
        days,
      });
    }

    return monthsData;
  }, [mYear, S.assignments, S.siteColors, S.filterEmp, S.filterSite, S.filterCompany, S.filterAuditType, S.filterAuditTopic, S.filterApptType]);

  const periodLabel = isYear ? `Year ${mYear}` : isMonth ? monthName : weekLabel;
  const periodTag = isYear
    ? (mYear === today.getFullYear() ? 'THIS YEAR' : (mYear - today.getFullYear() > 0 ? '+' : '') + (mYear - today.getFullYear()) + ' YR')
    : isMonth
    ? ((S.monthOffset || 0) === todayMonthOffset ? 'THIS MONTH' : (S.monthOffset - todayMonthOffset > 0 ? '+' : '') + (S.monthOffset - todayMonthOffset) + ' MO')
    : weekTag;

  const daySel = days.map((d, i) => {
    const isTodayChip = d.dateISO === fmtISO(today);
    return {
      label: d.label, date: isTodayChip ? 'Today' : d.date, isToday: isTodayChip,
      style: sx({ position: 'relative', flex: 1, minWidth: 0, padding: '6px 3px', borderRadius: '8px', border: '1px solid ' + (selDay === i ? '#15191e' : '#e2e5de'), background: selDay === i ? '#15191e' : '#fff', cursor: 'pointer', textAlign: 'center', fontFamily: "'Archivo',sans-serif" }),
      labelStyle: sx({ fontSize: '13px', fontWeight: 700, color: selDay === i ? '#fff' : '#23282a' }),
      dateStyle: sx({ fontFamily: "'IBM Plex Mono',monospace", fontSize: '11px', fontWeight: isTodayChip ? 700 : 500, color: selDay === i ? '#c9cfdb' : isTodayChip ? '#15191e' : '#6a706a', marginTop: '2px' }),
      onClick: () => setSelectedDay(i),
    };
  });

  const weekSummary = summaryCounts(wk.filter((a) => {
    const o = orderById(a.order);
    return o ? matchesFilters(a, o) : false;
  }));
  const monthSummary = summaryCounts(assignmentsInRange(new Date(mYear, mMon, 1), new Date(mYear, mMon + 1, 0)));
  const yearSummary = summaryCounts(assignmentsInRange(new Date(mYear, 0, 1), new Date(mYear, 11, 31)));
  const weekCustomers = weekSummary.cs;
  const weekInternals = weekSummary.ia;
  const monthCustomers = monthSummary.cs;
  const monthInternals = monthSummary.ia;
  const yearCustomers = yearSummary.cs;
  const yearInternals = yearSummary.ia;

  const isSearch = S.timeScale === 'search';
  const setSearchQuery = (q: string) => setState({ searchQuery: q });
  const setSearchScale = () => setState({ timeScale: 'search', selected: null, sidebarOpen: false, dayDialog: null });

  // ---- shared appointment chip fields (used by Day popup and Search results) ----
  const apptChipFields = (a: Assignment) => {
    const o = orderById(a.order)!;
    const pl = plantById(o.plant);
    const isInternal = isInternalAssignment(a);
    const site = normalizeSites((isInternal ? a.site2 : a.site1) || '');
    const auditorName = getAppointmentQmsHost(a);
    const rawPurpose = (a.purpose || a.apptPurpose || '').trim();
    const chipPurpose = formatCardSubtitle(rawPurpose, auditorName, true);
    const colors = siteColorsOfAssignment(a, S.siteColors);
    const color = colors[0] || (pl ? pl.color : '#999');
    const notesList = (S.comments[a.id] || []).map((m) => ({
      id: m.id,
      who: m.who,
      initials: m.initials,
      text: m.text,
      ago: m.ago,
      color: m.color,
      avatarStyle: sx({ width: '22px', height: '22px', borderRadius: '50%', background: m.color || '#2756d6', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9.5px', fontWeight: 600, flexShrink: 0 }),
      onDelete: () => removeComment(a.id, m.id),
    }));
    const onAddNote = (text: string) => {
      if (!text.trim()) return;
      const comment = { id: 'c' + ids.current.id++, who: 'You', initials: 'YO', text: text.trim(), ago: 'just now', color: '#2756d6' };
      api.createComment(a.id, comment).catch(reportSaveFailure);
      setState((s) => {
        const list = (s.comments[a.id] || []).concat([comment]);
        const nextComments = { ...s.comments, [a.id]: list };
        try {
          localStorage.setItem('calendar_qa_comments', JSON.stringify(nextComments));
        } catch {}
        return { comments: nextComments };
      });
    };
    const isIncomplete = isIncompleteAssignment(a);
    const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
    const isAuditDate = isTodayWithinAssignmentRange(fromDate, toDate, today);
    const seriesKey = a.seriesId || a.groupId || a.order;
    const siblings = S.assignments.filter(
      (x) =>
        (x.seriesId && x.seriesId === seriesKey) ||
        (x.groupId && x.groupId === seriesKey) ||
        (x.eng === a.eng && x.order === a.order) ||
        x.id === a.id
    );
    const isMultiDay = siblings.length > 1;
    const targetDate = new Date(2026, 5, 29 + a.week * 7 + a.day);
    const singleDateISO = fmtISO(targetDate);
    const singleDateStr = formatDMY(singleDateISO);
    const dateRangeStr = formatDateRange(fromDate, toDate);
    return {
      ...a,
      id: a.id,
      code: formatApptDisplayTitle(a, o),
      purpose: chipPurpose,
      rawPurpose,
      qmsHost: auditorName,
      engName: auditorName,
      color, colors, isInternal, isIncomplete,
      site,
      customer: a.customer || '',
      endCustomer: a.endCustomer || '',
      area: a.area || '',
      auditor: auditorName,
      auditor1: a.auditor1 || '',
      auditor2: a.auditor2 || '',
      department: (isInternal ? a.department2 : a.department1) || '',
      department1: a.department1 || '',
      department2: a.department2 || '',
      apptPurpose: a.purpose || '',
      targetPackage: a.targetPackage || '',
      customerNames: a.customerNames || '',
      auditCategory: a.auditCategory || '',
      results: a.results || {},
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      isAuditDate,
      fromDate,
      toDate,
      isMultiDay,
      singleDateStr,
      singleDateISO,
      dateRangeStr,
      onDeleteDay: () => removeAssign(a.id, 'day'),
      onDeleteAll: () => removeAssign(a.id, 'all'),
      major: a.major,
      minor: a.minor,
      ofi: a.ofi,
      obs: a.obs,
      findings: a.findings,
      status: a.status,
      isCompleted: a.isCompleted,
      resultSummary: a.resultSummary,
      result: a.result,
      request: a.request,
      utl1: a.utl1,
      utl2: a.utl2,
      utl3: a.utl3,
      notes: notesList,
      onAddNote,
    };
  };

  // ---- search results (chronological, grouped by date) ----
  const searchResults = useMemo(() => {
    const q = (S.searchQuery || '').toLowerCase().trim();
    type SearchGroup = {
      dateLabel: string;
      dateISO: string;
      items: (ReturnType<typeof apptChipFields> & { weekOffset: number; day: number; onView: () => void; onResults: () => void; onEdit: () => void; onDelete: () => void })[];
    };
    const groups: SearchGroup[] = [];
    const grouped: Record<string, SearchGroup> = {};

    const fromISO = parseDateToISO(S.searchDateFrom);
    const toISO = parseDateToISO(S.searchDateTo);

    const allFiltered = S.assignments.filter((a) => {
      const o = orderById(a.order);
      if (!o) return false;
      if (!matchesFilters(a, o)) return false;

      const base = new Date(2026, 5, 29 + a.week * 7);
      base.setDate(base.getDate() + a.day);
      const aISO = fmtISO(base);

      if (fromISO && aISO < fromISO) return false;
      if (toISO && aISO > toISO) return false;

      if (!q) return true;
      const e = engById(a.eng);
      const isInternal = isInternalAssignment(a);
      const haystack = [
        isInternal ? 'IA' : 'CA',
        a.customer || o.customer || '',
        a.endCustomer || '',
        a.area || '',
        a.purpose || o.purpose || '',
        a.site1 || a.site2 || o.plant || '',
        normalizeSites(a.site1 || a.site2 || o.plant || ''),
        a.auditor1 || '', a.auditor2 || '',
        e ? e.name : '',
        a.department1 || '', a.department2 || '',
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });

    // Sort by date: 'oldest' (default) -> past to future; 'newest' -> future to past
    const isNewest = S.searchSort === 'newest';
    const sorted = [...allFiltered].sort((a, b) => {
      const da = a.week * 5 + a.day;
      const db = b.week * 5 + b.day;
      return isNewest ? db - da : da - db;
    });

    for (const a of sorted) {
      const base = new Date(2026, 5, 29 + a.week * 7);
      base.setDate(base.getDate() + a.day);
      const iso = fmtISO(base);
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const label = `${base.getDate()} ${months[base.getMonth()]} ${base.getFullYear()}`;

      if (!grouped[iso]) {
        grouped[iso] = { dateLabel: label, dateISO: iso, items: [] };
        groups.push(grouped[iso]);
      }
      grouped[iso].items.push({
        ...apptChipFields(a),
        weekOffset: a.week, day: a.day,
        onView: () => select(a.id),
        onResults: () => openResultsModal(a.id),
        onEdit: () => openEdit(a.id),
        onDelete: () => removeAssign(a.id),
      });
    }
    return groups;
  }, [S.assignments, S.searchQuery, S.searchSort, S.searchDateFrom, S.searchDateTo, S.comments, S.filterEmp, S.filterSite, S.filterCompany, S.filterAuditType, S.filterAuditTopic, S.filterApptType, S.siteColors]);



  const plantsVm = S.plants.map((p) => {
    const cnt = wk.filter((a) => {
      const o = orderById(a.order);
      return o && o.plant === p.id;
    }).length;
    const on = S.activePlants[p.id];
    return {
      id: p.id, name: p.name, loc: p.loc, count: cnt,
      rowStyle: sx({ display: 'flex', alignItems: 'center', gap: '9px', padding: '7px 8px', borderRadius: '7px', cursor: 'pointer', background: on ? '#fff' : 'transparent', border: '1px solid ' + (on ? '#e6e9e2' : 'transparent'), opacity: on ? 1 : 0.5, transition: 'opacity .12s' }),
      swatchStyle: sx({ width: '11px', height: '11px', borderRadius: '3px', background: p.color, flexShrink: 0, boxShadow: on ? 'none' : 'inset 0 0 0 2px #fff, inset 0 0 0 3px ' + p.color }),
      toggle: () => togglePlant(p.id),
    };
  });

  const personRows = S.engineers.map((e) => {
    const cells = [0, 1, 2, 3, 4].map((day) => {
      const cellDate = new Date(baseDate);
      cellDate.setDate(baseDate.getDate() + S.weekOffset * 7 + day);
      const holiday = getHolidayForDate(cellDate);
      const holStyle = holiday ? getHolidayStyle(holiday) : null;
      const isHol = Boolean(holiday);
      const isBlocked = isDateCompletelyBlocked(holiday);

      const cellId = e.id + '-' + day;
      const chips = wk.filter((a) => {
        if (a.eng !== e.id || a.day !== day) return false;
        const o = orderById(a.order);
        return !!o && matchesFilters(a, o);
      }).sort((a, b) => {
        const aInc = isIncompleteAssignment(a);
        const bInc = isIncompleteAssignment(b);
        if (aInc && !bInc) return -1;
        if (!aInc && bInc) return 1;
        return 0;
      }).map((a) => buildChip(a));
      const over = !isBlocked && S.overCell === cellId;
      return {
        cellId, chips, empty: chips.length === 0,
        holiday, isHoliday: isHol,
        style: sx({
          borderBottom: '1px solid ' + (holStyle ? holStyle.borderColor : '#e2e5de'),
          borderRight: '1px solid ' + (holStyle ? holStyle.borderColor : '#e2e5de'),
          padding: '7px', minHeight: '78px', display: 'flex', flexDirection: 'column', gap: '5px',
          background: over ? '#e7efff' : holStyle ? holStyle.bg : '#fbfcfa',
          boxShadow: over ? 'inset 0 0 0 2px #9bb0e8' : 'none',
          transition: 'background .1s',
          cursor: isBlocked ? 'default' : 'pointer',
        }),
        hintStyle: sx({
          flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: isHol ? holStyle?.textColor : over ? '#5b7fd6' : '#cdd2c9',
          fontSize: isHol ? '11px' : '15px', fontWeight: isHol ? 600 : 400,
          border: '1px dashed ' + (holStyle ? holStyle.borderColor : over ? '#9bb0e8' : '#e2e5de'),
          borderRadius: '6px', minHeight: '40px',
          cursor: isBlocked ? 'default' : 'pointer', transition: 'all .12s',
          background: holStyle ? holStyle.bg : 'transparent',
          opacity: isHol ? 0.85 : 1,
        }),
        onHintClick: isBlocked ? () => {} : () => openCreateAt(e.id, day),
        onDragOver: (ev: React.DragEvent) => {
          if (isBlocked) return;
          ev.preventDefault();
          if (S.overCell !== cellId) setState({ overCell: cellId });
        },
        onDragLeave: () => { if (state.overCell === cellId) setState({ overCell: null }); },
        onDrop: (ev: React.DragEvent) => {
          if (isBlocked) return;
          ev.preventDefault();
          const d = state.drag;
          if (d) {
            if (d.kind === 'order') createAssign(d.id, e.id, day);
            else moveAssign(d.id, e.id, day);
          }
          setState({ drag: null, overCell: null });
        },
      };
    });
    return {
      engId: e.id, name: e.name, role: e.role, department: e.department, subDepartments: e.subDepartments, initials: initials(e.name),
      avatarStyle: sx({ width: '30px', height: '30px', borderRadius: '8px', background: '#f1f3ee', color: '#5c625c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'IBM Plex Mono',monospace", fontSize: '11px', fontWeight: 600, flexShrink: 0 }),
      nameCellStyle: sx({ borderBottom: '1px solid #e2e5de', borderRight: '1px solid #e2e5de', padding: '11px 13px', background: '#fff', position: 'sticky', left: 0, zIndex: 2, cursor: 'pointer' }),
      onNameClick: () => openTimetable(e.id),
      cells,
    };
  });

  const cellShell = sx({ borderBottom: '1px solid #e2e5de', borderRight: '1px solid #e2e5de', padding: '8px', minHeight: '78px', display: 'flex', flexDirection: 'column', gap: '5px', background: '#fbfcfa' });
  const getGridCellProps = (day: number) => {
    const cellDate = new Date(baseDate);
    cellDate.setDate(baseDate.getDate() + S.weekOffset * 7 + day);
    const holiday = getHolidayForDate(cellDate);
    const holStyle = holiday ? getHolidayStyle(holiday) : null;
    const isBlocked = isDateCompletelyBlocked(holiday);
    if (holStyle) {
      return {
        holiday,
        isHoliday: true,
        style: sx({
          borderBottom: '1px solid ' + holStyle.borderColor,
          borderRight: '1px solid ' + holStyle.borderColor,
          padding: '8px', minHeight: '78px', display: 'flex', flexDirection: 'column', gap: '5px',
          background: holStyle.bg, cursor: isBlocked ? 'default' : 'pointer',
        }),
      };
    }
    return { holiday: null, isHoliday: false, style: cellShell };
  };

  const customerAuditTopics = ['ESD Audit', 'QS Audit'] as const;
  const customerAuditRows = customerAuditTopics.map((topic) => {
    const cells = [0, 1, 2, 3, 4].map((day) => {
      const extraProps = getGridCellProps(day);
      const chips = wk
        .filter((a) => {
          const o = orderById(a.order);
          return !!o && o.customer === topic && a.day === day && matchesFilters(a, o);
        })
        .sort((a, b) => {
          const aInc = isIncompleteAssignment(a);
          const bInc = isIncompleteAssignment(b);
          if (aInc && !bInc) return -1;
          if (!aInc && bInc) return 1;
          return 0;
        })
        .map((a) => buildPersonChip(a));
      return { chips, empty: chips.length === 0, ...extraProps };
    });
    return { name: topic, loc: '', cells };
  });
  const plantRows = [...S.plants.map((p) => {
    const cells = [0, 1, 2, 3, 4].map((day) => {
      const extraProps = getGridCellProps(day);
      const chips = wk
        .filter((a) => {
          const o = orderById(a.order);
          return !!o && o.plant === p.id && a.day === day && matchesFilters(a, o);
        })
        .sort((a, b) => {
          const aInc = isIncompleteAssignment(a);
          const bInc = isIncompleteAssignment(b);
          if (aInc && !bInc) return -1;
          if (!aInc && bInc) return 1;
          return 0;
        })
        .map((a) => buildPersonChip(a, p.color));
      return { chips, empty: chips.length === 0, ...extraProps };
    });
    return { name: p.name, loc: p.loc, cells };
  }), ...customerAuditRows];

  const rawSiteNames = Array.from(new Set(S.engineers.map((e) => e.site || (e.department && e.department !== 'QA' && e.department !== 'Non-QA' ? e.department : 'UTL1')).filter((s): s is string => Boolean(s))));
  const siteNames = sortSites(rawSiteNames, S.siteCodeOptions);
  const siteRows = siteNames.map((dn) => {
    const engs = S.engineers.filter((e) => (e.site || (e.department && e.department !== 'QA' && e.department !== 'Non-QA' ? e.department : 'UTL1')) === dn);
    const cells = [0, 1, 2, 3, 4].map((day) => {
      const extraProps = getGridCellProps(day);
      const chips = wk.filter((a) => {
        if (!engs.some((e) => e.id === a.eng) || a.day !== day) return false;
        const o = orderById(a.order);
        return !!o && matchesFilters(a, o);
      }).sort((a, b) => {
        const aInc = isIncompleteAssignment(a);
        const bInc = isIncompleteAssignment(b);
        if (aInc && !bInc) return -1;
        if (!aInc && bInc) return 1;
        return 0;
      }).map((a) => buildPersonChip(a, S.siteColors[dn]));
      return { chips, empty: chips.length === 0, ...extraProps };
    });
    return {
      name: dn, engCount: engs.length, engNames: engs.map((e) => e.name.split(' ')[0]),
      color: S.siteColors[dn] || '#999', cells,
    };
  });

  const mobilePersonRows = personRows.map((r) => ({ engId: r.engId, name: r.name, role: r.role, department: r.department, subDepartments: r.subDepartments, initials: r.initials, avatarStyle: r.avatarStyle, onNameClick: r.onNameClick, cell: r.cells[selDay] }));
  const mobileSiteRows = plantRows.map((r) => ({ name: r.name, loc: r.loc, cell: r.cells[selDay] }));
  const mobileSiteDeptRows = siteRows.map((r) => ({ name: r.name, engCount: r.engCount, color: r.color, cell: r.cells[selDay] }));

  // ---- week calendar (all-day events per day column) ----
  const weekFiltered = wk.filter((a) => {
    const o = orderById(a.order);
    return !!o && matchesFilters(a, o);
  });
  const weekCalendarChips = weekFiltered.map((a) => {
    const ord = orderById(a.order);
    const eng = engById(a.eng);
    const pl = ord ? plantById(ord.plant) : null;
    const sel = S.selected === a.id;
    const colors = siteColorsOfAssignment(a, S.siteColors);
    const color = colors[0] || (pl ? pl.color : '#999');
    const isInternal = isInternalAssignment(a);
    const isIncomplete = isIncompleteAssignment(a);
    const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
    const isAuditDate = isTodayWithinAssignmentRange(fromDate, toDate, today);
    const auditorName = getAppointmentQmsHost(a);
    const rawPurpose = (a.purpose || a.apptPurpose || '').trim();
    const chipPurpose = formatCardSubtitle(rawPurpose, auditorName, true);
    return {
      ...a,
      _customer: formatApptDisplayTitle(a, ord),
      _purpose: chipPurpose,
      _rawPurpose: rawPurpose,
      _auditor: auditorName,
      _qa: eng ? eng.name : '',
      _color: color,
      _colors: colors,
      _sel: sel,
      _onClick: () => openDayDialog(a.week, a.day),
      _ord: ord,
      _eng: eng,
      _isInternal: isInternal,
      _isIncomplete: isIncomplete,
      _isAuditDate: isAuditDate,
      _fromDate: fromDate,
      _toDate: toDate,
    };
  });
  // group consecutive same-order same-eng assignments into merged spans
  const sorted = [...weekCalendarChips].sort((a, b) => {
    const aInc = a._isIncomplete;
    const bInc = b._isIncomplete;
    if (aInc && !bInc) return -1;
    if (!aInc && bInc) return 1;
    if (a.order !== b.order) return a.order < b.order ? -1 : 1;
    if (a.eng !== b.eng) return a.eng < b.eng ? -1 : 1;
    return a.day - b.day;
  });
  const groups: { ids: string[]; startDay: number; endDay: number; chip: typeof weekCalendarChips[number] }[] = [];
  let current: typeof groups[number] | null = null;
  for (const c of sorted) {
    const sameSeries = current && c.order === current.chip.order && c.eng === current.chip.eng;
    const sameSite = current && (c.site1 || '') === (current.chip.site1 || '') && (c.site2 || '') === (current.chip.site2 || '');
    if (current && sameSeries && sameSite && c.day === current.endDay + 1) {
      current.ids.push(c.id);
      current.endDay = c.day;
    } else {
      current = { ids: [c.id], startDay: c.day, endDay: c.day, chip: c };
      groups.push(current);
    }
  }
  // assign grid rows greedily to avoid overlap
  const colNextRow = [0, 0, 0, 0, 0];
  const weekMergedSpans = groups.map((g) => {
    const row = Math.max(...Array.from({ length: g.endDay - g.startDay + 1 }, (_, i) => colNextRow[g.startDay + i]));
    for (let d = g.startDay; d <= g.endDay; d++) colNextRow[d] = row + 1;
    const c = g.chip;
    const sel = S.selected === c.id || g.ids.some((id) => S.selected === id);
    return {
      ...c,
      ids: g.ids, startDay: g.startDay, span: g.endDay - g.startDay + 1, gridRow: row,
      id: c.id, site1: c.site1 || '', customer: c._customer, purpose: c._purpose,
      rawPurpose: c._rawPurpose, qmsHost: c._auditor, auditor: c._auditor,
      auditor1: c._auditor, color: c._color, colors: c._colors, selected: sel,
      area: c.area || '', auditor2: c.auditor2 || '', isInternal: c._isInternal,
      isIncomplete: c._isIncomplete,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      results: c.results || {},
      major: c.major,
      minor: c.minor,
      ofi: c.ofi,
      obs: c.obs,
      findings: c.findings,
      status: c.status,
      isCompleted: c.isCompleted,
      resultSummary: c.resultSummary,
      result: c.result,
      isAuditDate: c._isAuditDate,
      fromDate: c._fromDate,
      toDate: c._toDate,
      onClick: () => openDayDialog(c.week, c.day),
    };
  });
  const weekCalendarDays = [0, 1, 2, 3, 4].map((day) => {
    const mergedIds = new Set(weekMergedSpans.flatMap((s) => s.ids));
    const chips = weekCalendarChips.filter((c) => c.day === day && !mergedIds.has(c.id)).map((c) => ({
      ...c,
      id: c.id, site1: c.site1 || '', customer: c._customer, purpose: c._purpose,
      rawPurpose: c._rawPurpose, qmsHost: c._auditor, auditor: c._auditor,
      auditor1: c._auditor, qa: c._qa, color: c._color, colors: c._colors, onClick: c._onClick, selected: c._sel,
      area: c.area || '', auditor2: c.auditor2 || '', isInternal: c._isInternal,
      isIncomplete: c._isIncomplete,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      results: c.results || {},
      major: c.major,
      minor: c.minor,
      ofi: c.ofi,
      obs: c.obs,
      findings: c.findings,
      status: c.status,
      isCompleted: c.isCompleted,
      resultSummary: c.resultSummary,
      result: c.result,
      isAuditDate: c._isAuditDate,
      fromDate: c._fromDate,
      toDate: c._toDate,
    }));
    chips.sort((a, b) => {
      if (a.isIncomplete && !b.isIncomplete) return -1;
      if (!a.isIncomplete && b.isIncomplete) return 1;
      return 0;
    });
    return { day, chips, count: chips.length };
  });

  // ---- timetable (per-employee calendar view, opened by clicking a name) ----
  const timeSlots: { id: string; label: string; hours: string; min: string; max: string }[] = [];
  for (let h = 0; h < 24; h += 2) {
    const from = String(h).padStart(2, '0') + ':00';
    const to = String(h + 2).padStart(2, '0') + ':00';
    timeSlots.push({ id: from, label: from + ' – ' + to, hours: from + ' – ' + to, min: from, max: to });
  }

  const timetableOpenEngId = S.timetableOpenEng;
  const timetableEng = timetableOpenEngId ? engById(timetableOpenEngId) : null;
  const showTimetable = !!timetableOpenEngId && !!timetableEng;
  const timetableRows = timeSlots.map((sl) => {
    const cells = [0, 1, 2, 3, 4].map((day) => {
      const extraProps = getGridCellProps(day);
      const chips = timetableOpenEngId ? wk
        .filter((a) => {
          if (a.eng !== timetableOpenEngId || a.day !== day) return false;
          const o = orderById(a.order);
          return !!o && matchesFilters(a, o);
        })
        .map((a) => buildChip(a)) : [];
      return { chips, empty: chips.length === 0, ...extraProps };
    });
    return { slotId: sl.id, label: sl.label, hours: sl.hours, cells };
  });
  const timetableGridCols = '200px repeat(5, minmax(168px, 1fr))';
  const mobileTimetableRows = timetableRows.map((r) => ({ slotId: r.slotId, label: r.label, hours: r.hours, cell: r.cells[selDay] }));

  const activity = S.activity.map((a) => ({
    who: a.who, text: a.text.replace(/NEW-\d+/g, 'appointment'), ago: a.ago,
    dotStyle: sx({ width: '7px', height: '7px', borderRadius: '50%', background: a.color, marginTop: '4px', flexShrink: 0 }),
  }));

  // ---- detail panel ----
  let detail: ReturnType<typeof buildDetail> | null = null;
  function buildDetail(selA: Assignment) {
    const ord = orderById(selA.order)!;
    const pl = plantById(ord.plant)!;
    const eng = engById(selA.eng)!;
    const comments = (S.comments[selA.id] || []).map((m) => ({
      who: m.who, initials: m.initials, text: m.text, ago: m.ago,
      avatarStyle: sx({ width: '24px', height: '24px', borderRadius: '7px', background: '#f1f3ee', color: '#5c625c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'IBM Plex Mono',monospace", fontSize: '9px', fontWeight: 600, flexShrink: 0 }),
      onDelete: () => removeComment(selA.id, m.id),
    }));
    const isInternal = isInternalAssignment(selA);
    const siblings = S.assignments.filter((x) => x.eng === selA.eng && x.order === selA.order);
    const minWeek = Math.min(...siblings.map((x) => x.week));
    const maxWeek = Math.max(...siblings.map((x) => x.week));
    const minDay = Math.min(...siblings.filter((x) => x.week === minWeek).map((x) => x.day));
    const maxDay = Math.max(...siblings.filter((x) => x.week === maxWeek).map((x) => x.day));
    const fromDate = new Date(2026, 5, 29 + minWeek * 7 + minDay);
    const toDate = new Date(2026, 5, 29 + maxWeek * 7 + maxDay);
    const dateFromStr = fmtDate(fromDate);
    const dateToStr = fmtDate(toDate);
    const durationDays = siblings.length;
    const dateRangeLabel = dateFromStr === dateToStr
      ? `${dateFromStr} (${durationDays} ${durationDays === 1 ? 'day' : 'days'})`
      : `${dateFromStr} - ${dateToStr} (${durationDays} ${durationDays === 1 ? 'day' : 'days'})`;

    return {
      aid: selA.id, isInternal, orderCode: ord?.code || '', product: selA.endCustomer || selA.area || '', customer: selA.customer || '', plantName: pl ? pl.name + ' - ' + pl.loc : '',
      engName: eng ? eng.name : '', engRole: eng ? eng.role : '', engInitials: eng ? initials(eng.name) : '', dayName: dayNames[selA.day],
      avatarStyle: sx({ width: '34px', height: '34px', borderRadius: '9px', background: '#f1f3ee', color: '#5c625c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'IBM Plex Mono',monospace", fontSize: '12px', fontWeight: 600, flexShrink: 0 }),
      department: eng ? eng.department : '', subDepartments: eng ? eng.subDepartments : [],
      comments, commentCount: comments.length, noComments: comments.length === 0, draft: S.draft,
      onDraft: (e: React.ChangeEvent<HTMLInputElement>) => setState({ draft: e.target.value }),
      onKey: (e: React.KeyboardEvent) => { if (e.key === 'Enter') addComment(); },
      addComment: () => addComment(), remove: () => removeAssign(selA.id), duplicate: () => duplicate(selA.id), close: () => setState({ selected: null }),
      onEdit: () => { closeSidebar(); openEdit(selA.id); },
      site1: selA.site1 || '', endCustomer: selA.endCustomer || '',
      auditor1: selA.auditor1 || '', site2: selA.site2 || '', area: selA.area || '', auditor2: selA.auditor2 || '',
      department1: selA.department1 || '', department2: selA.department2 || '',
      purpose: selA.purpose || '',
      targetPackage: selA.targetPackage || '',
      customerNames: selA.customerNames || '',
      auditCategory: selA.auditCategory || '',
      dateRangeLabel, durationDays,
      major: selA.major ?? 0, minor: selA.minor ?? 0, ofi: selA.ofi ?? 0, request: selA.request ?? 0,
      results: selA.results,
    };
  }
  const selA = S.assignments.find((a) => a.id === S.selected);
  if (selA) detail = buildDetail(selA);

  // ---- create modal VM ----
  const cd = S.createDraft;
  const isInternalCreate = cd.sectionType === 'internal';
  const hasMinimalCreate = isInternalCreate
    ? Boolean(cd.auditCategory?.trim() || cd.area?.trim() || cd.department2?.trim() || cd.site2?.trim() || cd.auditor2?.trim())
    : Boolean(cd.customer?.trim() || cd.department1?.trim() || cd.site1?.trim() || cd.customerNames?.trim() || cd.purpose?.trim() || cd.auditor1?.trim());
  const canCreate = hasMinimalCreate;
  const createMissing = getMissingFields(cd);
  const create = {
    sectionType: cd.sectionType,
    site: cd.site,
    standard: cd.standard,
    auditor: cd.auditor,
    qmsHost: cd.qmsHost,
    purpose: cd.purpose, department1: cd.department1, site1: cd.site1, customer: cd.customer, endCustomer: cd.endCustomer, auditor1: cd.auditor1,
    department2: cd.department2, site2: cd.site2, area: cd.area, auditor2: cd.auditor2,
    targetPackage: cd.targetPackage, customerNames: cd.customerNames, auditCategory: cd.auditCategory,
    department: cd.department || undefined,
    confirmationStatus: cd.confirmationStatus || ('' as const),
    dateFrom: cd.dateFrom ?? '', dateTo: cd.dateTo ?? '',
    onChange: setDraft,
    canSubmit: canCreate,
    warn: Boolean(cd.warn),
    warnText: cd.warnText || '',
    missingFields: createMissing,
    submit: () => submitCreate(),
    submitStyle: sx({
      background: canCreate ? '#15191e' : '#cbd0c7',
      color: canCreate ? '#fff' : '#686f66',
      border: 'none',
      borderRadius: '8px',
      padding: '9px 18px',
      fontSize: '12.5px',
      fontWeight: 600,
      cursor: canCreate ? 'pointer' : 'not-allowed',
      fontFamily: "'Archivo',sans-serif",
      opacity: canCreate ? 1 : 0.7,
      transition: 'all .15s ease',
    }),
  };

  // ---- edit modal validation VM ----
  const ed = S.editDraft;
  const editMissing = ed ? getMissingFields(ed) : [];
  const canEdit = true;
  const editSubmitStyle = sx({
    background: '#15191e',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    padding: '9px 16px',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: "'Archivo',sans-serif",
    opacity: 1,
    transition: 'all .15s ease',
  });

  // ---- profile VM ----
  const myWeekAppointments = S.assignments.filter((a) => a.week === todayWeekOffset).length;
  const profileName = S.currentUser?.name || S.currentUser?.username || 'Signed-in user';
  const profileSites: string[] = (S.siteCodeOptions && S.siteCodeOptions.length ? S.siteCodeOptions : initialSiteCodeOptions);
  const profile = {
    name: profileName,
    initials: (profileName.split(/\s+/).map((w: string) => w[0]).join('').slice(0, 2) || '?').toUpperCase(),
    role: S.currentUser?.role === 'admin' ? 'QA Admin' : 'QA Planner',
    userId: S.currentUser?.username || '',
    stats: [
      { label: 'APPOINTMENTS', value: String(myWeekAppointments), sub: 'scheduled days this week' },
      { label: 'INCOMPLETE', value: String(S.assignments.filter((a) => isAppointmentFormIncomplete(a)).length), sub: 'appointment days missing data' },
      { label: 'SITES', value: String(profileSites.length), sub: 'on the calendar' },
    ],
    sites: profileSites.map((code) => ({ name: code, code: '', swatchStyle: sx({ width: '10px', height: '10px', borderRadius: '3px', background: (S.siteColors && S.siteColors[code]) || '#8a9088', flexShrink: 0 }) })),
    activity: S.activity.slice(0, 5).map((a) => ({ who: a.who, text: a.text, ago: a.ago, dotStyle: sx({ width: '7px', height: '7px', borderRadius: '50%', background: a.color, marginTop: '4px', flexShrink: 0 }) })),
  };

  // ---- shared modal styles ----
  const segMd = (on: boolean) => sx({ padding: '7px 13px', borderRadius: '7px', border: '1px solid ' + (on ? '#15191e' : '#dde0d9'), cursor: 'pointer', fontSize: '12px', fontWeight: 600, fontFamily: "'Archivo',sans-serif", background: on ? '#15191e' : '#fff', color: on ? '#fff' : '#5c625c', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none' });
  const ofInStyle = sx({ width: '100%', border: '1px solid #dde0d9', borderRadius: '9px', padding: '10px 12px', fontSize: '13px', fontFamily: "'Archivo',sans-serif", color: '#23282a', outline: 'none', background: '#fff' });

  // ---- create-engineer modal VM ----
  const ef = S.engForm;
  const certPick = (on: boolean) => ({
    style: sx({ display: 'flex', alignItems: 'center', gap: '7px', padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid ' + (on ? '#60a5fa' : '#e4e4e7'), background: on ? '#eff6ff' : '#ffffff', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none' }),
    boxStyle: sx({ width: '15px', height: '15px', borderRadius: '4px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', color: '#ffffff', background: on ? '#2563eb' : '#ffffff', border: '1px solid ' + (on ? '#2563eb' : '#d4d4d8'), userSelect: 'none', WebkitUserSelect: 'none', cursor: 'pointer' }),
    check: on ? '✓' : '',
  });
  const engForm = {
    name: ef.name, role: ef.role, site: ef.site || 'UTL1', department: ef.department || undefined, subDepartments: ef.subDepartments, inStyle: ofInStyle,
    onName: (e: React.ChangeEvent<HTMLInputElement>) => setEngForm({ name: e.target.value }),
    onRole: (e: React.ChangeEvent<HTMLInputElement>) => setEngForm({ role: e.target.value }),
    onDepartment: (dept?: Department) => setEngForm({ department: dept || '' }),
    onSite: (site: string) => setEngForm({ site }),
    sites: S.siteCodeOptions.map((d) => ({ label: d, onClick: () => setEngForm({ site: d }), style: segMd((ef.site || ef.department) === d) })),
    departments: S.siteCodeOptions.map((d) => ({ label: d, onClick: () => setEngForm({ site: d }), style: segMd((ef.site || ef.department) === d) })),
    subDepartmentOptions: [
      ...S.internalDepartmentOptions.map((c) => ({ code: c, name: c, group: 'Internal Audit' as const, selected: ef.subDepartments.includes(c as SubDepartment), onClick: () => toggleEngSubDept(c as SubDepartment), ...certPick(ef.subDepartments.includes(c as SubDepartment)) })),
      ...S.customerDepartmentOptions.map((c) => ({ code: c, name: c, group: 'Customer Audit' as const, selected: ef.subDepartments.includes(c as SubDepartment), onClick: () => toggleEngSubDept(c as SubDepartment), ...certPick(ef.subDepartments.includes(c as SubDepartment)) })),
    ],
    canSubmit: !!ef.name.trim(),
    submit: () => submitEngForm(),
    submitStyle: sx({ background: ef.name.trim() ? '#15191e' : '#c4c9bf', color: '#fff', border: 'none', borderRadius: '9px', padding: '10px 20px', fontSize: '13px', fontWeight: 600, cursor: ef.name.trim() ? 'pointer' : 'default', fontFamily: "'Archivo',sans-serif" }),
  };

  // ---- summary data ----
  const mondayNearJune29 = (year: number) => {
    const d = new Date(year, 5, 29);
    const day = d.getDay();
    const monOffset = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + monOffset);
    return d;
  };
  const baseDateSummary = mondayNearJune29(S.summaryYear);
  const monthByWeekDay = (week: number, day: number) => {
    const d = new Date(baseDateSummary);
    d.setDate(baseDateSummary.getDate() + week * 7 + day);
    return d;
  };
  const monthlySums: { major: number; minor: number; ofi: number; total: number; utl1: number; utl2: number; utl3: number; utlTotal: number }[] = Array.from({ length: 12 }, () => ({ major: 0, minor: 0, ofi: 0, total: 0, utl1: 0, utl2: 0, utl3: 0, utlTotal: 0 }));
  for (const a of S.assignments) {
    const d = monthByWeekDay(a.week, a.day);
    if (d.getFullYear() !== S.summaryYear) continue;
    monthlySums[d.getMonth()].major += a.major || 0;
    monthlySums[d.getMonth()].minor += a.minor || 0;
    monthlySums[d.getMonth()].ofi += a.ofi || 0;
    monthlySums[d.getMonth()].total += (a.major || 0) + (a.minor || 0) + (a.ofi || 0) + (a.request || 0);
    if (a.results) {
      for (const [siteKey, r] of Object.entries(a.results)) {
        if (!r) continue;
        const norm = normalizeSite(siteKey);
        const fCount = Number(r.findings) || (Number(r.major || 0) + Number(r.minor || 0) + Number(r.ofi || 0) + Number(r.obs || 0));
        if (norm === 'UTL1') monthlySums[d.getMonth()].utl1 += fCount;
        else if (norm === 'UTL2') monthlySums[d.getMonth()].utl2 += fCount;
        else if (norm === 'UTL3') monthlySums[d.getMonth()].utl3 += fCount;
        monthlySums[d.getMonth()].utlTotal += fCount;
      }
    }
  }
  const sumMonths = (indices: number[]) => indices.reduce((s, i) => ({ major: s.major + monthlySums[i].major, minor: s.minor + monthlySums[i].minor, ofi: s.ofi + monthlySums[i].ofi, total: s.total + monthlySums[i].total }), { major: 0, minor: 0, ofi: 0, total: 0 });
  const sumUtlMonths = (indices: number[]) => indices.reduce((s, i) => ({ utl1: s.utl1 + monthlySums[i].utl1, utl2: s.utl2 + monthlySums[i].utl2, utl3: s.utl3 + monthlySums[i].utl3, total: s.total + monthlySums[i].utlTotal }), { utl1: 0, utl2: 0, utl3: 0, total: 0 });
  const summaryPeriods: { key: string; label: string; indices: number[] }[] = [
    { key: 'jan', label: 'Jan', indices: [0] },
    { key: 'feb', label: 'Feb', indices: [1] },
    { key: 'mar', label: 'Mar', indices: [2] },
    { key: 'apr', label: 'Apr', indices: [3] },
    { key: 'may', label: 'May', indices: [4] },
    { key: 'jun', label: 'Jun', indices: [5] },
    { key: 'jul', label: 'Jul', indices: [6] },
    { key: 'aug', label: 'Aug', indices: [7] },
    { key: 'sep', label: 'Sep', indices: [8] },
    { key: 'oct', label: 'Oct', indices: [9] },
    { key: 'nov', label: 'Nov', indices: [10] },
    { key: 'dec', label: 'Dec', indices: [11] },
  ];
  const summaryRows = ['Major', 'Minor', 'OFI', 'Total'] as const;
  const summaryCells = summaryPeriods.map((p) => sumMonths(p.indices));
  const utlRows = ['UTL1', 'UTL2', 'UTL3', 'Total'] as const;
  const utlCells = summaryPeriods.map((p) => sumUtlMonths(p.indices));

  // ---- filters & options VMs ----
  const removedSet = useMemo(() => new Set(S.removedOptions || []), [S.removedOptions]);

  const computedSiteCodeOptions = useMemo(() => {
    const removedSetLower = new Set(Array.from(removedSet).map((r) => r.toLowerCase()));
    const active = S.assignments.flatMap((a) => {
      const sites: string[] = [];
      if (a.site1) sites.push(...a.site1.split('/').map((s) => normalizeSite(s.trim())).filter(Boolean));
      if (a.site2) sites.push(...a.site2.split('/').map((s) => normalizeSite(s.trim())).filter(Boolean));
      return sites;
    }).filter((s) => !removedSetLower.has(s.toLowerCase()));

    const baseList = (S.siteCodeOptions || [])
      .map((s) => normalizeSite(s.trim()))
      .filter((s) => Boolean(s) && !removedSetLower.has(s.toLowerCase()));

    const uniqueMap = new Map<string, string>();
    for (const s of [...baseList, ...active]) {
      const key = s.toLowerCase();
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, s);
      }
    }
    return Array.from(uniqueMap.values());
  }, [S.assignments, S.siteCodeOptions, removedSet]);

  useEffect(() => {
    if (computedSiteCodeOptions && computedSiteCodeOptions.length > 0) {
      setConfiguredSiteOrder(computedSiteCodeOptions);
    }
  }, [computedSiteCodeOptions]);

  const computedCustomerDepartmentOptions = useMemo(() => {
    const active = getActiveDropdownOptions(
      S.assignments.filter((a) => !isInternalAssignment(a)),
      'department1'
    );
    return Array.from(new Set([...(S.customerDepartmentOptions || []), ...active]))
      .filter((d) => !removedSet.has(d))
      .sort((a, b) => a.localeCompare(b));
  }, [S.assignments, S.customerDepartmentOptions, removedSet]);

  const computedInternalDepartmentOptions = useMemo(() => {
    const active = getActiveDropdownOptions(
      S.assignments.filter((a) => isInternalAssignment(a)),
      'department2'
    );
    return Array.from(new Set([...(S.internalDepartmentOptions || []), ...active]))
      .filter((d) => !removedSet.has(d))
      .sort((a, b) => a.localeCompare(b));
  }, [S.assignments, S.internalDepartmentOptions, removedSet]);

  const computedDepartmentOptions = useMemo(() => {
    const active = S.assignments
      .map((a) => (a.department || 'QA').trim())
      .filter((d) => Boolean(d) && !removedSet.has(d));
    const baseList = (S.departmentOptions && S.departmentOptions.length > 0 ? S.departmentOptions : ['QA', 'Non-QA'])
      .map((d) => d.trim())
      .filter((d) => Boolean(d) && !removedSet.has(d));

    const uniqueMap = new Map<string, string>();
    for (const d of [...baseList, ...active]) {
      const key = d.toLowerCase();
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, d);
      }
    }
    return Array.from(uniqueMap.values());
  }, [S.assignments, S.departmentOptions, removedSet]);

  const removedSetLower = useMemo(
    () => new Set(Array.from(removedSet).map((r) => r.trim().toLowerCase())),
    [removedSet]
  );

  const mergeManagedOptions = (managed: string[] | undefined, active: string[]): string[] => {
    const uniqueMap = new Map<string, string>();
    for (const raw of [...(managed || []), ...active]) {
      const clean = (raw || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!removedSetLower.has(key) && !uniqueMap.has(key)) {
        uniqueMap.set(key, clean);
      }
    }
    return Array.from(uniqueMap.values());
  };

  const computedCustomerOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'customer');
    return mergeManagedOptions(S.customerOptions, active);
  }, [S.assignments, S.customerOptions, removedSetLower]);

  const computedEndCustomerOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'endCustomer');
    return mergeManagedOptions(S.endCustomerOptions, active);
  }, [S.assignments, S.endCustomerOptions, removedSetLower]);

  const computedPurposeOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'purpose');
    return mergeManagedOptions(S.purposeOptions, active);
  }, [S.assignments, S.purposeOptions, removedSetLower]);

  const computedTargetPackageOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'targetPackage');
    return mergeManagedOptions(S.targetPackageOptions, active);
  }, [S.assignments, S.targetPackageOptions, removedSetLower]);

  const computedCustomerNameOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'customerNames');
    return mergeManagedOptions(S.customerNameOptions, active);
  }, [S.assignments, S.customerNameOptions, removedSetLower]);

  const computedAuditCategoryOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'auditCategory');
    return mergeManagedOptions(S.auditCategoryOptions, active);
  }, [S.assignments, S.auditCategoryOptions, removedSetLower]);

  const masterAuditorOptions = useMemo(() => {
    const engNames = S.engineers
      .filter((e) => e.isMaster !== false)
      .map((e) => e.name.trim())
      .filter(Boolean);
    const opts = (S.auditorOptions || []).map((s) => s.trim()).filter(Boolean);
    const uniqueMap = new Map<string, string>();
    for (const name of [...engNames, ...opts]) {
      const key = name.toLowerCase();
      if (!removedSetLower.has(key) && !uniqueMap.has(key)) {
        uniqueMap.set(key, name);
      }
    }
    return Array.from(uniqueMap.values());
  }, [S.engineers, S.auditorOptions, removedSetLower]);

  const computedAuditorOptions = useMemo(() => {
    const active = getActiveDropdownOptions(S.assignments, 'qmsHost');
    return mergeManagedOptions(masterAuditorOptions, active);
  }, [S.assignments, masterAuditorOptions, removedSetLower]);

  // ---- admin VMs ----
  const adminEngineers = useMemo(() => {
    const engMap = new Map<string, (typeof S.engineers)[0]>();
    for (const e of S.engineers) {
      engMap.set(e.name.toLowerCase().trim(), e);
    }

    const allNames = Array.from(
      new Set([
        ...computedAuditorOptions,
        ...S.engineers.filter((e) => e.isMaster !== false).map((e) => e.name.trim()).filter(Boolean),
      ])
    );

    const fullList = allNames.map((name) => {
      const existing = engMap.get(name.toLowerCase());
      if (existing) return existing;
      return {
        id: 'aud-' + encodeURIComponent(name.toLowerCase()),
        name,
        role: 'QMS Host',
        site: computedSiteCodeOptions[0] ? normalizeSite(computedSiteCodeOptions[0]) : 'UTL1',
        department: '' as Department,
        subDepartments: [] as SubDepartment[],
        isMaster: false,
      };
    });

    return fullList
      .filter((e) => {
        const engSite = normalizeSite(e.site || (e.department && e.department !== 'QA' && e.department !== 'Non-QA' ? e.department : 'UTL1'));
        if (S.adminFilterSite.length > 0 && !S.adminFilterSite.some((s) => normalizeSite(s) === engSite)) return false;
        if (S.adminFilterDept.length > 0) {
          const matchesDept = e.subDepartments.some((d) =>
            S.adminFilterDept.some(
              (f) =>
                f.toLowerCase().trim() === d.toLowerCase().trim() ||
                f.replace(/\s+/g, '').toLowerCase() === d.replace(/\s+/g, '').toLowerCase()
            )
          );
          if (!matchesDept) return false;
        }
        return true;
      })
      .map((e) => {
        const eLower = e.name.toLowerCase().trim();
        const apptCount = wk.filter((a) => {
          const eng = engById(a.eng);
          const list1 = (a.auditor1 || '').split(',').map((s) => s.trim().toLowerCase());
          const list2 = (a.auditor2 || '').split(',').map((s) => s.trim().toLowerCase());
          return a.eng === e.id || list1.includes(eLower) || list2.includes(eLower) || (eng && eng.name.toLowerCase() === eLower);
        }).length;

        const engSite = e.site || (e.department && e.department !== 'QA' && e.department !== 'Non-QA' ? e.department : 'UTL1');
        const engDept = (e.department === 'Non-QA' ? 'Non-QA' : e.department === 'QA' ? 'QA' : '') as Department;

        return {
          id: e.id,
          name: e.name,
          role: e.role,
          site: engSite,
          department: engDept,
          subDepartments: e.subDepartments,
          initials: initials(e.name),
          avatarStyle: sx({
            width: '30px',
            height: '30px',
            borderRadius: '8px',
            background: '#f1f3ee',
            color: '#5c625c',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'IBM Plex Mono',monospace",
            fontSize: '11px',
            fontWeight: 600,
            flexShrink: 0,
          }),
          appointments: apptCount,
          onDelete: () => {
            if (e.id.startsWith('aud-')) {
              removeOption('auditorOptions', e.name);
            } else {
              removeEngineer(e.id);
            }
          },
        };
      });
  }, [S.engineers, computedAuditorOptions, S.adminFilterSite, S.adminFilterDept, wk, computedSiteCodeOptions]);

  const activeSites = S.plants.filter((p) => S.activePlants[p.id]).length;
  const adminStats = [
    { label: 'QA', value: String(adminEngineers.length), sub: adminEngineers.length + ' total' },
    { label: 'INTERNAL', value: activeSites + '/' + S.plants.length, sub: 'visible on grid' },
    { label: 'OPEN ORDERS', value: String(poolOrders.length), sub: 'awaiting staffing' },
    { label: 'WEEK APPOINTMENTS', value: String(wk.length), sub: 'this week' },
  ];
  const adminDeptOptions = useMemo(() => {
    return getActiveDropdownOptions(S.assignments, 'standard').filter((s) => !removedSet.has(s));
  }, [S.assignments, removedSet]);
  const toggleAdminFilterSite = (v: string) => toggleFilterValue('adminFilterSite', v);
  const toggleAdminFilterDept = (v: string) => toggleFilterValue('adminFilterDept', v);
  const clearAdminFilters = useCallback(() => {
    setState({ adminFilterSite: [], adminFilterDept: [] });
  }, [setState]);
  const clearAdminFilterSite = useCallback(() => {
    setState({ adminFilterSite: [] });
  }, [setState]);
  const clearAdminFilterDept = useCallback(() => {
    setState({ adminFilterDept: [] });
  }, [setState]);

  const employeeOptions = useMemo(() => {
    const filterOptions = S.engineers
      .filter((e) => !['unassigned', '111', 'ant', 'bird'].includes(e.name.toLowerCase()))
      .map((e) => ({ value: e.id, label: e.name }));
    const engNames = new Set(S.engineers.map((e) => e.name));
    const extraAuditors = computedAuditorOptions
      .filter((name) => !engNames.has(name))
      .map((name) => ({ value: name, label: name }));
    return [{ value: '', label: 'All employees' }, ...filterOptions, ...extraAuditors];
  }, [S.engineers, computedAuditorOptions]);

  const legacyEhsSites = ['UTL1', 'UTL2', 'UTL3', 'U1', 'U2', 'U3'];
  const hasLegacyEhsSites = computedSiteCodeOptions.some((s) => legacyEhsSites.includes(s));
  const availableSiteCodes = S.filterAuditTopic.includes('EHS') && hasLegacyEhsSites
    ? computedSiteCodeOptions.filter((s) => legacyEhsSites.includes(s))
    : computedSiteCodeOptions;
  const siteOptions = [{ value: '', label: 'All sites' }, ...availableSiteCodes.map((s) => ({ value: s, label: s }))];
  const siteColorList = computedSiteCodeOptions.map((s) => ({ site: s, color: S.siteColors[s] || '#999' }));
  // filter dropdowns share the same admin-managed lists as the appointment form
  // (Manage > Options), so adding/removing an option there updates both. When the
  // Type filter narrows to just one type, the Department/Purpose dropdowns narrow
  // to match (Purpose has no internal-audit equivalent, so it empties for IA-only).
  const typeIsCS = S.filterApptType.length === 1 && S.filterApptType[0] === 'CA';
  const typeIsIA = S.filterApptType.length === 1 && S.filterApptType[0] === 'IA';
  const isFilterCS = typeIsCS;
  const isFilterIA = typeIsIA;
  const isFilterAll = !typeIsCS && !typeIsIA;

  const standardFilterOptions = useMemo(() => {
    if (isFilterCS) return computedCustomerDepartmentOptions;
    if (isFilterIA) return computedInternalDepartmentOptions;
    const active = getActiveDropdownOptions(S.assignments, 'standard');
    return Array.from(
      new Set([
        ...computedCustomerDepartmentOptions,
        ...computedInternalDepartmentOptions,
        ...active,
      ])
    )
      .filter((s) => !removedSet.has(s))
      .sort((a, b) => a.localeCompare(b));
  }, [isFilterCS, isFilterIA, computedCustomerDepartmentOptions, computedInternalDepartmentOptions, S.assignments, removedSet]);

  const customerTopicOptions = typeIsIA ? [] : computedCustomerDepartmentOptions;
  const internalTopicOptions = typeIsCS ? [] : computedInternalDepartmentOptions;

  const companyNames = computedCustomerOptions;

  useEffect(() => {
    if (S.filterCompany.length > 0) {
      const validCompanyNames = new Set(companyNames.map((c) => c.toLowerCase()));
      const cleaned = S.filterCompany.filter((f) => validCompanyNames.has(f.toLowerCase()));
      if (cleaned.length !== S.filterCompany.length) {
        setState({ filterCompany: cleaned });
      }
    }
  }, [companyNames, S.filterCompany, setState]);

  useEffect(() => {
    if (S.filterAuditType.length > 0) {
      const validPurposes = new Set(computedPurposeOptions.map((p) => p.toLowerCase()));
      const cleaned = S.filterAuditType.filter((f) => validPurposes.has(f.toLowerCase()));
      if (cleaned.length !== S.filterAuditType.length) {
        setState({ filterAuditType: cleaned });
      }
    }
  }, [computedPurposeOptions, S.filterAuditType, setState]);

  useEffect(() => {
    if (S.filterAuditTopic.length > 0) {
      const validTopics = new Set(standardFilterOptions.map((t) => t.toLowerCase()));
      const cleaned = S.filterAuditTopic.filter((f) => validTopics.has(f.toLowerCase()));
      if (cleaned.length !== S.filterAuditTopic.length) {
        setState({ filterAuditTopic: cleaned });
      }
    }
  }, [standardFilterOptions, S.filterAuditTopic, setState]);

  useEffect(() => {
    if (S.filterTargetPackage && S.filterTargetPackage.length > 0) {
      const validPkgs = new Set(computedTargetPackageOptions.map((p) => p.toLowerCase()));
      const cleaned = S.filterTargetPackage.filter((f) => validPkgs.has(f.toLowerCase()));
      if (cleaned.length !== S.filterTargetPackage.length) {
        setState({ filterTargetPackage: cleaned });
      }
    }
  }, [computedTargetPackageOptions, S.filterTargetPackage, setState]);

  useEffect(() => {
    if (S.filterCustomerName && S.filterCustomerName.length > 0) {
      const validNames = new Set(computedCustomerNameOptions.map((n) => n.toLowerCase()));
      const cleaned = S.filterCustomerName.filter((f) => validNames.has(f.toLowerCase()));
      if (cleaned.length !== S.filterCustomerName.length) {
        setState({ filterCustomerName: cleaned });
      }
    }
  }, [computedCustomerNameOptions, S.filterCustomerName, setState]);

  useEffect(() => {
    if (S.filterAuditCategory && S.filterAuditCategory.length > 0) {
      const validCats = new Set(computedAuditCategoryOptions.map((c) => c.toLowerCase()));
      const cleaned = S.filterAuditCategory.filter((f) => validCats.has(f.toLowerCase()));
      if (cleaned.length !== S.filterAuditCategory.length) {
        setState({ filterAuditCategory: cleaned });
      }
    }
  }, [computedAuditCategoryOptions, S.filterAuditCategory, setState]);

  useEffect(() => {
    if (S.adminFilterDept.length > 0) {
      if (adminDeptOptions.length === 0) {
        if (S.assignments.length > 0) {
          setState({ adminFilterDept: [] });
        }
        return;
      }
      const normalizedDepts: string[] = [];
      for (const f of S.adminFilterDept) {
        const match = adminDeptOptions.find(
          (opt) =>
            opt.toLowerCase().trim() === f.toLowerCase().trim() ||
            opt.replace(/\s+/g, '').toLowerCase() === f.replace(/\s+/g, '').toLowerCase()
        );
        if (match && !normalizedDepts.includes(match)) {
          normalizedDepts.push(match);
        }
      }
      const isDifferent =
        normalizedDepts.length !== S.adminFilterDept.length ||
        normalizedDepts.some((v, i) => v !== S.adminFilterDept[i]);

      if (isDifferent) {
        setState({ adminFilterDept: normalizedDepts });
      }
    }
  }, [adminDeptOptions, S.adminFilterDept, S.assignments.length, setState]);
  const auditTypes = typeIsIA ? [] : computedPurposeOptions;
  const apptTypeOptions = [{ value: 'CA', label: 'Customer Audit (CA)' }, { value: 'IA', label: 'Internal Audit (IA)' }];
  const hasFilters = !!(
    S.filterEmp.length ||
    S.filterSite.length ||
    S.filterCompany.length ||
    S.filterAuditType.length ||
    S.filterAuditTopic.length ||
    (S.filterTargetPackage && S.filterTargetPackage.length) ||
    (S.filterCustomerName && S.filterCustomerName.length) ||
    (S.filterAuditCategory && S.filterAuditCategory.length) ||
    S.filterApptType.length
  ) || S.plants.some((p) => !S.activePlants[p.id]);

  // ---- day dialog VM ----
  const dayDialogOpen = S.dayDialog !== null;
  const dayDialogDateISO = dayDialogOpen
    ? (() => {
        const base = new Date(2026, 5, 29 + S.dayDialog!.weekOffset * 7);
        base.setDate(base.getDate() + S.dayDialog!.day);
        return fmtISO(base);
      })()
    : '';
  // A holiday can open (to reach appointments booked before it became one) but takes no new ones.
  const dayDialogCanCreate = !!dayDialogDateISO &&
    !isDateCompletelyBlocked(getHolidayForDate(new Date(dayDialogDateISO + 'T00:00:00'), S.customHolidays));
  const dayDialogDate = dayDialogOpen
    ? (() => {
        const base = new Date(2026, 5, 29 + S.dayDialog!.weekOffset * 7);
        base.setDate(base.getDate() + S.dayDialog!.day);
        return fmtDate(base);
      })()
    : '';
  const chipsForDay = (weekOffset: number, day: number) => {
    const list = S.assignments.filter((a) => {
      if (a.week !== weekOffset || a.day !== day) return false;
      const o = orderById(a.order);
      return !!o && matchesFilters(a, o);
    });
    list.sort((a, b) => {
      const aInc = isIncompleteAssignment(a);
      const bInc = isIncompleteAssignment(b);
      if (aInc && !bInc) return -1;
      if (!aInc && bInc) return 1;
      return 0;
    });
    return list.map((a) => {
      const e = engById(a.eng);
      if (!e) return null;
      return {
        ...apptChipFields(a),
        onResults: () => openResultsModal(a.id),
        onEdit: () => { closeDayDialog(); openEdit(a.id); },
        onDelete: () => removeAssign(a.id),
      };
    }).filter(Boolean) as (ReturnType<typeof apptChipFields> & {
      onResults: () => void;
      onEdit: () => void;
      onDelete: () => void;
    })[];
  };
  const dayDialogChips = dayDialogOpen ? chipsForDay(S.dayDialog!.weekOffset, S.dayDialog!.day) : [];

  // Phone month view: the chosen day's appointments, listed under the grid.
  const monthAgenda = isMonth && isMobile && agendaSlot
    ? (() => {
        const d = slotDate(agendaSlot.weekOffset, agendaSlot.day);
        const holiday = getHolidayForDate(d);
        const blocked = agendaSlot.day > 4 || isDateCompletelyBlocked(holiday);
        return {
          title: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
          iso: fmtISO(d),
          isToday: agendaSlot.weekOffset === todaySlot.weekOffset && agendaSlot.day === todaySlot.day,
          holiday,
          isWeekend: agendaSlot.day > 4,
          canCreate: !blocked,
          chips: chipsForDay(agendaSlot.weekOffset, agendaSlot.day),
        };
      })()
    : null;
  /** Phone period bar: back to the current week (today's day selected), month (today's list) or year. */
  const goToday = () =>
    setState(
      S.timeScale === 'week'
        ? { weekOffset: todayWeekOffset, selectedDay: Math.min(4, todaySlot.day), selected: null }
        : S.timeScale === 'month'
        ? { monthOffset: todayMonthOffset, monthSelectedDate: todaySlot }
        : { monthOffset: todayMonthOffset }
    );
  // The week label has no year ("Nov 23 – Nov 27"); the phone bar adds it.
  const periodYear = S.timeScale === 'week' ? String(new Date(2026, 5, 29 + S.weekOffset * 7).getFullYear()) : '';

  const dayDialogInfo = dayDialogOpen
    ? { label: S.dayDialog!.day >= 0 && S.dayDialog!.day < 5 ? dayNames[S.dayDialog!.day] : '', date: dayDialogDate }
    : null;

  // ---- incomplete appointments VM ----
  const incompleteAppointments = useMemo(() => {
    const seen = new Set<string>();
    const items: {
      id: string;
      code: string;
      dateStr: string;
      creatorName: string;
      isInternal: boolean;
      onClick: () => void;
    }[] = [];

    for (const a of S.assignments) {
      if (!isAppointmentIncomplete(a)) continue;
      const groupKey = (a.order || a.id) + '_' + (a.eng || '');
      if (seen.has(groupKey)) continue;
      seen.add(groupKey);

      const isInternal = isInternalAssignment(a);
      const code = formatApptDisplayTitle(a, orderById(a.order));
      // The Worker does not store a creator; show one only when this session recorded it.
      const creatorName = a.createdBy || '';

      // Compute multi-date range across all sibling slots for this appointment
      const siblings = S.assignments.filter((x) => x.order === a.order && x.eng === a.eng);
      const slotDates = (siblings.length > 0 ? siblings : [a]).map((x) => {
        const d = new Date(2026, 5, 29 + x.week * 7);
        d.setDate(d.getDate() + x.day);
        return d;
      }).sort((d1, d2) => d1.getTime() - d2.getTime());

      const minDate = slotDates[0];
      const maxDate = slotDates[slotDates.length - 1];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      let dateRangeStr = '';
      if (minDate.toDateString() === maxDate.toDateString()) {
        dateRangeStr = months[minDate.getMonth()] + ' ' + minDate.getDate();
      } else if (minDate.getMonth() === maxDate.getMonth() && minDate.getFullYear() === maxDate.getFullYear()) {
        dateRangeStr = months[minDate.getMonth()] + ' ' + minDate.getDate() + '–' + maxDate.getDate();
      } else {
        dateRangeStr = months[minDate.getMonth()] + ' ' + minDate.getDate() + '–' + months[maxDate.getMonth()] + ' ' + maxDate.getDate();
      }

      // Compute specific missing required fields
      const missingFields = getMissingFields(a);
      const missingStr = missingFields.length > 0
        ? 'Missing: ' + missingFields.join(', ')
        : 'Missing required fields';

      const fullDateLine = dateRangeStr + ' · ' + missingStr;

      items.push({
        id: a.id,
        code,
        dateStr: fullDateLine,
        creatorName,
        isInternal,
        onClick: () => {
          closeSidebar();
          openEdit(a.id);
        },
      });
    }

    return items;
  }, [S.assignments, S.siteColors, S.orders, S.engineers, profile.name]);

  // Days the appointment open in the Edit form already holds (day rules do not apply to them).
  const editTargetId = S.editOpen ? S.editDraft.targetId : '';
  const editHeldDates = useMemo(() => {
    const target = S.assignments.find((x) => x.id === editTargetId);
    return target ? heldDatesOf(S.assignments, target) : [];
  }, [S.assignments, editTargetId]);

  // ---- pending result appointments VM ----
  const pendingResultAppointments = useMemo(() => {
    const seen = new Set<string>();
    const items: {
      id: string;
      code: string;
      dateStr: string;
      creatorName: string;
      isInternal: boolean;
      onClick: () => void;
    }[] = [];

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (const a of S.assignments) {
      const { fromDate, toDate } = getAssignmentDateRange(a, S.assignments);
      // Only audits whose day has arrived: results cannot be entered before the audit, even though
      // an upcoming appointment with no result is also yellow.
      if (resolveAuditStatus({ ...a, fromDate, toDate }, nowTick) !== 'PENDING_RESULT') continue;
      if (!isTodayWithinAssignmentRange(fromDate, toDate, new Date(nowTick))) continue;

      const groupKey = (a.order || a.id) + '_' + (a.eng || '');
      if (seen.has(groupKey)) continue;
      seen.add(groupKey);

      const isInternal = isInternalAssignment(a);
      const code = formatApptDisplayTitle(a, orderById(a.order));
      const hostName = getAppointmentQmsHost(a);

      let dateRangeStr = '';
      if (fromDate.toDateString() === toDate.toDateString()) {
        dateRangeStr = months[fromDate.getMonth()] + ' ' + fromDate.getDate();
      } else if (fromDate.getMonth() === toDate.getMonth() && fromDate.getFullYear() === toDate.getFullYear()) {
        dateRangeStr = months[fromDate.getMonth()] + ' ' + fromDate.getDate() + '–' + toDate.getDate();
      } else {
        dateRangeStr = months[fromDate.getMonth()] + ' ' + fromDate.getDate() + '–' + months[toDate.getMonth()] + ' ' + toDate.getDate();
      }

      const fullDateLine = dateRangeStr + ' · Pending audit results';

      items.push({
        id: a.id,
        code,
        dateStr: fullDateLine,
        creatorName: hostName,
        isInternal,
        onClick: () => {
          closeSidebar();
          openResultsModal(a.id);
        },
      });
    }

    return items;
  }, [S.assignments, S.siteColors, S.orders, S.engineers, nowTick]);

  // ---- responsive styles ----
  const sidebarStyle: CSSProperties = isMobile
    ? { position: 'fixed', top: 0, left: 0, bottom: 0, width: '86%', maxWidth: '320px', zIndex: 80, background: '#fbfcfa', borderRight: '1px solid #d8dcd4', display: 'flex', flexDirection: 'column', boxShadow: '0 0 44px rgba(20,25,30,.28)', transform: S.sidebarOpen ? 'translateX(0)' : 'translateX(-104%)', transition: 'transform .22s ease', overflowY: 'auto' }
    : { width: '280px', flexShrink: 0, background: '#fbfcfa', borderRight: '1px solid #d8dcd4', display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto' };
  const toolbarStyle: CSSProperties = isMobile
    ? { flexShrink: 0, display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 11px', background: '#fff', borderBottom: '1px solid #e2e5de', flexWrap: 'wrap' }
    : { height: '46px', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '12px', padding: '0 16px', background: '#fff', borderBottom: '1px solid #e2e5de' };
  const detailAsideStyle: CSSProperties = isMobile
    ? { position: 'fixed', inset: 0, zIndex: 90, background: '#fff', display: 'flex', flexDirection: 'column', animation: 'fadeIn .18s ease' }
    : { width: '344px', flexShrink: 0, background: '#fff', borderLeft: '1px solid #d8dcd4', display: 'flex', flexDirection: 'column', minHeight: 0, animation: 'slideIn .18s ease' };
  const modalOverlayStyle: CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(20,25,30,.45)', zIndex: 60, display: 'flex', alignItems: isMobile ? 'stretch' : 'center', justifyContent: 'center', padding: isMobile ? '0' : '30px', animation: 'fadeIn .14s ease' };
  const modalCardStyle: CSSProperties = isMobile
    ? { width: '100%', height: '100%', maxHeight: '100%', background: '#fff', borderRadius: '0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }
    : { width: '680px', maxWidth: '100%', maxHeight: '90vh', background: '#fff', borderRadius: '15px', boxShadow: '0 24px 60px rgba(20,25,30,.32)', display: 'flex', flexDirection: 'column', overflow: 'hidden', animation: 'fadeUp .2s ease' };
  const modalColsStyle: CSSProperties = isMobile
    ? { display: 'flex', flexDirection: 'column', overflowY: 'auto', flex: 1, minHeight: 0 }
    : { display: 'flex', gap: 0, overflow: 'hidden', flex: 1, minHeight: 0 };
  const modalColLeftStyle: CSSProperties = isMobile
    ? { borderBottom: '1px solid #eef1ea', display: 'flex', flexDirection: 'column' }
    : { flex: 1, borderRight: '1px solid #eef1ea', display: 'flex', flexDirection: 'column', minHeight: 0 };
  const modalColRightStyle: CSSProperties = isMobile
    ? { display: 'flex', flexDirection: 'column' }
    : { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 };
  const adminMainStyle = sx({ flex: 1, overflow: 'auto', background: '#eef0ea', minHeight: 0 });
  const adminWrapStyle = sx({ maxWidth: '1080px', margin: '0 auto', padding: isMobile ? '16px 12px 28px' : '26px 28px 60px', minWidth: 0 });
  const adminStatGridStyle = sx({ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px', marginBottom: '22px' });
  const loginWrapStyle: CSSProperties = isMobile
    ? { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto' }
    : { flex: 1, display: 'flex', minHeight: 0 };
  const loginBrandStyle: CSSProperties = isMobile
    ? { background: '#15191e', color: '#fff', padding: '22px 22px', position: 'relative', overflow: 'hidden', flexShrink: 0 }
    : { width: '46%', background: '#15191e', color: '#fff', padding: '46px 48px', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' };
  const loginFormWrapStyle: CSSProperties = isMobile
    ? { flex: 1, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '28px 22px 40px', background: '#f4f6f1' }
    : { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px', background: '#f4f6f1' };

  return {
    saveError, dismissSaveError: () => setSaveError(null),
    loading,
    currentUser: S.currentUser,
    isMobile, showLogin: !S.authed, showApp: S.authed, showPresence: !isMobile, showStats: !isMobile, showLoginExtras: !isMobile,
    loginEmail: S.loginEmail, loginPass: S.loginPass,
    setLoginEmail: (val: string) => setState({ loginEmail: val }),
    setLoginPass: (val: string) => setState({ loginPass: val }),
    onEmail: (e: React.ChangeEvent<HTMLInputElement>) => setState({ loginEmail: e.target.value }),
    onPass: (e: React.ChangeEvent<HTMLInputElement>) => setState({ loginPass: e.target.value }),
    onLoginKey: (e: React.KeyboardEvent) => { if (e.key === 'Enter') signIn(); },
    signIn, signOut, onAuthSuccess,
    canManage: isAdminRole,
    isSchedule: S.page === 'schedule', isTable: S.page === 'table', isAdmin: S.page === 'admin' && isAdminRole, isProfile: S.page === 'profile', isSummary: S.page === 'summary', isHistory: S.page === 'history',
    goSchedule, goTable, goAdmin, goProfile, goSummary, goHistory,
    navSchedStyle: S.page === 'schedule' ? tabOn : tabOff, navTableStyle: S.page === 'table' ? tabOn : tabOff, navAdminStyle: S.page === 'admin' ? tabOn : tabOff, navSummaryStyle: S.page === 'summary' ? tabOn : tabOff, navHistoryStyle: S.page === 'history' ? tabOn : tabOff,
    activityLogs: S.activityLogs || [],
    historyOnServer: Boolean(S.historyOnServer),
    historyHasMore: Boolean(S.historyHasMore),
    historyLoadingOlder,
    loadOlderHistory,
    userMenuOpen: S.userMenuOpen, toggleUserMenu,
    isPerson: S.view === 'person', isPlant: S.view === 'plant', isSiteDept: S.view === 'site',
    isMonth, isYear,
    timeScale: S.timeScale,
    weekScaleStyle: S.timeScale === 'week' ? tabOn : tabOff,
    monthScaleStyle: S.timeScale === 'month' ? tabOn : tabOff,
    yearScaleStyle: S.timeScale === 'year' ? tabOn : tabOff,
    setWeekScale: () => setScale('week'),
    setMonthScale: () => setScale('month'),
    setYearScale: () => setScale('year'),
    jumpToMonth,
    yearMonths,
    yearYear: mYear,
    monthDesktop: isMonth && !isMobile, monthMobile: isMonth && isMobile,
    monthCells, monthWeekdayHeads, monthName, monthOrders, monthScheduledCount, monthOrderCount: monthOrders.length,
    isSearch, searchQuery: S.searchQuery, setSearchQuery, setSearchScale, searchResults,
    searchSort: S.searchSort || 'oldest', setSearchSort: (sort: 'oldest' | 'newest') => setState({ searchSort: sort }),
    searchDateFrom: S.searchDateFrom || '', searchDateTo: S.searchDateTo || '',
    setSearchDateRange: (from: string, to: string) => setState({ searchDateFrom: from, searchDateTo: to }),
    searchScaleStyle: S.timeScale === 'search' ? tabOn : tabOff,
    gridPerson: S.view === 'person' && !isMobile && S.timeScale === 'week',
    gridPlant: S.view === 'plant' && !isMobile && S.timeScale === 'week',
    gridSiteDept: S.view === 'site' && !isMobile && S.timeScale === 'week',
    showWeekCalendar: !isMobile && S.timeScale === 'week',
    mobilePerson: isMobile && S.view === 'person' && S.timeScale === 'week',
    mobileSite: isMobile && S.view === 'plant' && S.timeScale === 'week',
    mobileSiteDept: isMobile && S.view === 'site' && S.timeScale === 'week',
    showDayStrip: isMobile && S.timeScale === 'week',
    weekLabel, weekTag, periodLabel, periodTag, gridCols, days, daySel,
    prevWeek: () => (S.timeScale === 'year' ? shiftMonth(-12) : S.timeScale === 'month' ? shiftMonth(-1) : shiftWeek(-1)),
    nextWeek: () => (S.timeScale === 'year' ? shiftMonth(12) : S.timeScale === 'month' ? shiftMonth(1) : shiftWeek(1)),
    profile,
    engForm, engFormOpen: S.engFormOpen, engEditingId: S.engEditingId, openEngForm, openEditEngineer: openEditEngForm, closeEngForm,
    nowTick, assignments: S.assignments, engineers: S.engineers, orders: S.orders, orderById,
    stats: {
      assignments: isYear ? yearSummary.total : isMonth ? monthSummary.total : weekSummary.total,
      weekCustomers,
      monthCustomers,
      yearCustomers,
      weekInternals,
      monthInternals,
      yearInternals,
      yearCustomerAuditsTotal: yearMonths.reduce((acc: number, m: any) => acc + m.customerAppts, 0),
      yearInternalAuditsTotal: yearMonths.reduce((acc: number, m: any) => acc + m.internalAppts, 0),
    },
    plants: plantsVm,
    personRows, plantRows, siteRows, mobilePersonRows, mobileSiteRows, mobileSiteDeptRows,
    weekCalendarDays, weekMergedSpans,
    showTimetable, timetableRows, timetableGridCols, timetableEngName: timetableEng?.name || '',
    closeTimetable, mobileTimetableRows,
    activity, detail, incompleteAppointments, pendingResultAppointments,
    emptyWeek: S.timeScale === 'week' && S.weekOffset !== todayWeekOffset && wk.length === 0, copyWeek,
    toggleSidebar, closeSidebar, showSidebarBackdrop: isMobile && S.sidebarOpen,
    sidebarStyle, toolbarStyle, detailAsideStyle, modalOverlayStyle, modalCardStyle, modalColsStyle, modalColLeftStyle, modalColRightStyle,
    adminMainStyle, adminWrapStyle, adminStatGridStyle, loginWrapStyle, loginBrandStyle, loginFormWrapStyle,
    filterEmp: S.filterEmp, filterSite: S.filterSite, filterCompany: S.filterCompany, filterAuditType: S.filterAuditType, filterAuditTopic: S.filterAuditTopic, filterApptType: S.filterApptType,
    employeeOptions, siteOptions, customerTopicOptions, internalTopicOptions, companyNames, auditTypes, apptTypeOptions, hasFilters,
    isFilterCS, isFilterIA, isFilterAll, standardFilterOptions,
    toggleFilterEmp: (v: string) => toggleFilterValue('filterEmp', v),
    toggleFilterSite: (v: string) => toggleFilterValue('filterSite', v),
    toggleFilterCompany: (v: string) => toggleFilterValue('filterCompany', v),
    toggleFilterAuditType: (v: string) => toggleFilterValue('filterAuditType', v),
    toggleFilterAuditTopic: (v: string) => toggleFilterValue('filterAuditTopic', v),
    toggleFilterApptType,
    clearFilters,
    dayDialogOpen, dayDialogDate, dayDialogDateISO, dayDialogCanCreate, dayDialogChips, dayDialogInfo, closeDayDialog,
    monthAgenda, goToday, periodYear,
    openCreate, openCreateWithDate, closeCreate, createOpen: S.createOpen, create, stop: (e: React.MouseEvent) => e.stopPropagation(),
    editOpen: S.editOpen, editDraft: S.editDraft, editHeldDates, setEditDraft, closeEdit, submitEdit, canEdit, editMissing, editSubmitStyle,
    editScopePrompt: S.editScopePrompt, chooseEditScope, closeEditScopePrompt,
    openEdit: (aid: string, forceScope?: 'day' | 'all') => openEdit(aid, forceScope),
    removeAssign: (aid: string, scope?: 'day' | 'all') => removeAssign(aid, scope),
    resultsModalOpen: S.resultsModalOpen, resultsTargetId: S.resultsTargetId, openResultsModal, closeResultsModal,
    saveResults: (aid: string, newResults: Record<string, SiteAuditResult>) => saveResults(aid, newResults),
    adminStats,
    tabEngineers: S.adminTab === 'engineers', tabOptions: S.adminTab === 'options',
    tabHolidays: S.adminTab === 'holidays', tabUsers: S.adminTab === 'users',
    setTabEng: () => setAdminTab('engineers'), setTabOptions: () => setAdminTab('options'),
    setTabHolidays: () => setAdminTab('holidays'), setTabUsers: () => setAdminTab('users'),
    tabEngStyle: S.adminTab === 'engineers' ? tabOn : tabOff,
    tabOptionsStyle: S.adminTab === 'options' ? tabOn : tabOff,
    tabHolidaysStyle: S.adminTab === 'holidays' ? tabOn : tabOff,
    tabUsersStyle: S.adminTab === 'users' ? tabOn : tabOff,
    customHolidays: S.customHolidays || {},
    saveHolidayRule,
    deleteHolidayRule,
    saveHolidayRangeRules,
    deleteHolidayRangeRules,
    updatePublicHoliday,
    resetYearPublicHolidays,
    adminEngineers, engCount: adminEngineers.length,
    adminFilterSite: S.adminFilterSite, adminFilterDept: S.adminFilterDept, adminDeptOptions,
    toggleAdminFilterSite, toggleAdminFilterDept,
    clearAdminFilters, clearAdminFilterSite, clearAdminFilterDept,
    addEngineer: openEngForm,
    createEngineerQuick,
    updateEngineerQuick,
    summaryPeriods, summaryRows, summaryCells, utlRows, utlCells, summaryYear: S.summaryYear,
    setSummaryYear: (y: number) => setState({ summaryYear: y }),
    purposeOptions: computedPurposeOptions,
    masterPurposeOptions: S.purposeOptions,
    customerDepartmentOptions: computedCustomerDepartmentOptions,
    masterCustomerDepartmentOptions: S.customerDepartmentOptions,
    internalDepartmentOptions: computedInternalDepartmentOptions,
    masterInternalDepartmentOptions: S.internalDepartmentOptions,
    departmentOptions: computedDepartmentOptions,
    masterDepartmentOptions: S.departmentOptions,
    addPurposeOption: (v: string) => addOption('purposeOptions', v),
    removePurposeOption: (v: string) => removeOption('purposeOptions', v),
    addCustomerDepartmentOption: (v: string) => addOption('customerDepartmentOptions', v),
    removeCustomerDepartmentOption: (v: string) => removeOption('customerDepartmentOptions', v),
    addInternalDepartmentOption: (v: string) => addOption('internalDepartmentOptions', v),
    removeInternalDepartmentOption: (v: string) => removeOption('internalDepartmentOptions', v),
    addDepartmentOption: (v: string) => addOption('departmentOptions', v),
    removeDepartmentOption: (v: string) => removeOption('departmentOptions', v),
    reorderDepartmentOptions: (list: string[]) => reorderOptions('departmentOptions', list),
    siteCodeOptions: computedSiteCodeOptions,
    masterSiteCodeOptions: S.siteCodeOptions,
    customerOptions: computedCustomerOptions,
    masterCustomerOptions: S.customerOptions,
    endCustomerOptions: computedEndCustomerOptions,
    masterEndCustomerOptions: S.endCustomerOptions || [],
    auditorOptions: computedAuditorOptions,
    masterAuditorOptions,
    addAuditorOption: (v: string) => addOption('auditorOptions', v),
    removeAuditorOption: (v: string) => removeOption('auditorOptions', v),
    siteColorList, siteColors: S.siteColors, setSiteColor,
    statusColorList: STATUS_COLOR_LIST, statusColorMap: STATUS_COLOR_MAP,
    addSiteCodeOption: (v: string) => addOption('siteCodeOptions', v),
    removeSiteCodeOption,
    addCustomerOption: (v: string) => addOption('customerOptions', v),
    removeCustomerOption: (v: string) => removeOption('customerOptions', v),
    addEndCustomerOption: (v: string) => addOption('endCustomerOptions', v),
    removeEndCustomerOption: (v: string) => removeOption('endCustomerOptions', v),
    reorderSiteCodeOptions: (list: string[]) => reorderOptions('siteCodeOptions', list),
    reorderCustomerDepartmentOptions: (list: string[]) => reorderOptions('customerDepartmentOptions', list),
    reorderInternalDepartmentOptions: (list: string[]) => reorderOptions('internalDepartmentOptions', list),
    reorderCustomerOptions: (list: string[]) => reorderOptions('customerOptions', list),
    reorderEndCustomerOptions: (list: string[]) => reorderOptions('endCustomerOptions', list),
    reorderPurposeOptions: (list: string[]) => reorderOptions('purposeOptions', list),
    targetPackageOptions: computedTargetPackageOptions,
    masterTargetPackageOptions: S.targetPackageOptions,
    addTargetPackageOption: (v: string) => addOption('targetPackageOptions', v),
    removeTargetPackageOption: (v: string) => removeOption('targetPackageOptions', v),
    reorderTargetPackageOptions: (list: string[]) => reorderOptions('targetPackageOptions', list),

    customerNameOptions: computedCustomerNameOptions,
    masterCustomerNameOptions: S.customerNameOptions,
    addCustomerNameOption: (v: string) => addOption('customerNameOptions', v),
    removeCustomerNameOption: (v: string) => removeOption('customerNameOptions', v),
    reorderCustomerNameOptions: (list: string[]) => reorderOptions('customerNameOptions', list),

    auditCategoryOptions: computedAuditCategoryOptions,
    masterAuditCategoryOptions: S.auditCategoryOptions,
    addAuditCategoryOption: (v: string) => addOption('auditCategoryOptions', v),
    removeAuditCategoryOption: (v: string) => removeOption('auditCategoryOptions', v),
    reorderAuditCategoryOptions: (list: string[]) => reorderOptions('auditCategoryOptions', list),

    filterTargetPackage: S.filterTargetPackage || [],
    filterCustomerName: S.filterCustomerName || [],
    filterAuditCategory: S.filterAuditCategory,
    toggleFilterTargetPackage: (v: string) => toggleFilterValue('filterTargetPackage', v),
    toggleFilterCustomerName: (v: string) => toggleFilterValue('filterCustomerName', v),
    toggleFilterAuditCategory: (v: string) => toggleFilterValue('filterAuditCategory', v),
    targetPackageFilterOptions: computedTargetPackageOptions,
    customerNameFilterOptions: computedCustomerNameOptions,
    auditCategoryFilterOptions: computedAuditCategoryOptions,

    reorderEngineers,
    removedOptions: S.removedOptions || [], removeGenericOption,
  };
}

export type VM = ReturnType<typeof useScheduler>;

export {
  isAppointmentFormFullyFilled,
  isAppointmentFormIncomplete,
  isAppointmentIncomplete,
  isIncompleteAssignment,
  getMissingFields,
};
