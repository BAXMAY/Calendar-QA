// One Customer Audit per site per day; Internal Audits may share a site and day with anything.
// The date picker, the Create/Edit submit checks, and the Worker all use this module, so the
// browser and the server always agree on what is taken. Its only import is free of browser
// code, so the Worker can bundle it.
import { isInternalAssignment } from './auditKind';

/** Week 0, day 0 of the scheduling grid: Monday 29 June 2026. `day` is 0 (Monday) to 6 (Sunday). */
export interface SiteSlot {
  week: number;
  day: number;
}

export interface SiteBooking extends SiteSlot {
  id: string;
  order?: string;
  site?: string;
  site1?: string;
  site2?: string;
}

/** Same rules as normalizeSite in src/types.ts and the Worker: strip `$`, map u1/utl2a to UTL1/UTL2A. */
function siteCode(raw: string): string {
  const s = raw.replace(/^\$+/, '').trim();
  const m = s.match(/^(?:u|utl)(1|2|3|2a|2b|3a|3t)$/i);
  return (m ? 'UTL' + m[1] : s).toUpperCase();
}

/** The distinct site codes in a slash- or comma-separated site string. */
export function siteTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return Array.from(new Set(raw.split(/[/,]/).map(siteCode).filter(Boolean)));
}

function bookingSites(b: Omit<SiteBooking, 'id' | 'week' | 'day'>): string[] {
  return siteTokens(b.site || b.site1 || b.site2);
}

/** Whether the appointment takes at least one of the sites in `site`. */
export function sharesSite(b: Omit<SiteBooking, 'id' | 'week' | 'day'>, site: string | null | undefined): boolean {
  const wanted = siteTokens(site);
  return bookingSites(b).some((s) => wanted.includes(s));
}

/** 'YYYY-MM-DD' for a grid slot, the same in every time zone. */
export function slotISO(week: number, day: number): string {
  return new Date(Date.UTC(2026, 5, 29 + week * 7 + day)).toISOString().slice(0, 10);
}

/** Whether the appointment is a Customer Audit, the only kind that takes a site for the day. */
export function holdsSiteForDay(b: object): boolean {
  return !isInternalAssignment(b);
}

/**
 * Customer Audits that already hold one of `site`'s sites on one of `slots`, for a new
 * Customer Audit. A new Internal Audit (`internal: true`) is never blocked. Days of the
 * appointment being edited (`ignoreOrder`) never count, and neither do appointments without a site.
 */
export function findSiteConflicts<T extends SiteBooking>(
  existing: readonly T[],
  site: string | null | undefined,
  slots: readonly SiteSlot[],
  opts: { ignoreOrder?: string; internal?: boolean } = {},
): T[] {
  if (opts.internal || siteTokens(site).length === 0 || slots.length === 0) return [];
  const slotKeys = new Set(slots.map((s) => `${s.week}:${s.day}`));
  return existing.filter(
    (b) =>
      slotKeys.has(`${b.week}:${b.day}`) &&
      !(opts.ignoreOrder && b.order === opts.ignoreOrder) &&
      sharesSite(b, site) &&
      holdsSiteForDay(b),
  );
}

/** "UTL1 is already booked on 2026-12-04. Choose another day." with one sentence per clashing site. */
export function siteConflictMessage(conflicts: readonly SiteBooking[], site: string | null | undefined): string {
  const wanted = siteTokens(site);
  const datesBySite = new Map<string, Set<string>>();
  for (const b of conflicts) {
    for (const s of bookingSites(b)) {
      if (!wanted.includes(s)) continue;
      const dates = datesBySite.get(s) || new Set<string>();
      dates.add(slotISO(b.week, b.day));
      datesBySite.set(s, dates);
    }
  }
  const sentences = wanted
    .filter((s) => datesBySite.has(s))
    .map((s) => `${s} is already booked on ${Array.from(datesBySite.get(s)!).sort().join(', ')}.`);
  return [...sentences, 'Choose another day.'].join(' ');
}
