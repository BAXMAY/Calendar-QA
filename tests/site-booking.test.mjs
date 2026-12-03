// Regression test: a site that already has a Customer Audit on a day cannot get another Customer Audit
// that day; Internal Audits may share a site and day. The same rule runs in the date picker, in the
// Create/Edit submit checks, and in the Worker. Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { findSiteConflicts, sharesSite, siteConflictMessage, slotISO } = await server.ssrLoadModule('/src/utils/siteBooking.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};
const ids = (list) => list.map((a) => a.id);

// Week 22 day 4 is Friday 4 December 2026 (week 0 day 0 is Monday 29 June 2026).
const booked = [
  { id: 'a1', order: 'o1', week: 22, day: 4, site: 'UTL1', site1: 'UTL1', site2: 'UTL1' },
  { id: 'a2', order: 'o2', week: 22, day: 3, site: 'UTL2/UTL3', site1: 'UTL2/UTL3', site2: 'UTL2/UTL3' },
  { id: 'a3', order: 'o3', week: 22, day: 2, site: '', site1: '', site2: '' },
  { id: 'a4', order: 'o4', week: 22, day: 1, site2: 'UTL2A' }, // older local record: site only in site2
];
const fri = { week: 22, day: 4 };
const thu = { week: 22, day: 3 };

check('slot 0/0 is the epoch Monday', slotISO(0, 0), '2026-06-29');
check('slot 22/4 is Friday 4 Dec 2026', slotISO(22, 4), '2026-12-04');

check('same site, same day conflicts', ids(findSiteConflicts(booked, 'UTL1', [fri])), ['a1']);
check('same site, other day is free', ids(findSiteConflicts(booked, 'UTL1', [thu])), []);
check('other site, same day is free', ids(findSiteConflicts(booked, 'UTL2', [fri])), []);
check('one shared site in a multi-site booking conflicts', ids(findSiteConflicts(booked, 'UTL3', [thu])), ['a2']);
check('multi-site request conflicts on any shared site', ids(findSiteConflicts(booked, 'UTL1/UTL2', [fri, thu])), ['a1', 'a2']);
check('short and lower-case site codes match', ids(findSiteConflicts(booked, 'u1', [fri])), ['a1']);
check('site stored only in site2 still counts', ids(findSiteConflicts(booked, 'UTL2A', [{ week: 22, day: 1 }])), ['a4']);
check('no site chosen blocks nothing', ids(findSiteConflicts(booked, '', [fri])), []);
check('an appointment with no site blocks nothing', ids(findSiteConflicts(booked, 'UTL1', [{ week: 22, day: 2 }])), []);
check('the appointment being edited never blocks itself', ids(findSiteConflicts(booked, 'UTL1', [fri], { ignoreOrder: 'o1' })), []);

// Only Customer Audits take a site for the day. Internal Audits may share a site and day with anything.
const typed = [
  { id: 'c1', order: 'oc1', week: 23, day: 0, site: 'UTL1', sectionType: 'customer', customer: 'Infineon' },
  { id: 'i1', order: 'oi1', week: 23, day: 1, site: 'UTL1', sectionType: 'internal', auditCategory: 'Process Audit' },
  { id: 'l1', order: 'ol1', week: 23, day: 2, site: 'UTL1', area: 'EHS', auditCategory: 'Safety' }, // older row, no type stored
  { id: 'l2', order: 'ol2', week: 23, day: 3, site: 'UTL1', customer: 'NXP' }, // older row, no type stored
];
check('new Customer Audit is blocked by a Customer Audit', ids(findSiteConflicts(typed, 'UTL1', [{ week: 23, day: 0 }])), ['c1']);
check('new Customer Audit is not blocked by an Internal Audit', ids(findSiteConflicts(typed, 'UTL1', [{ week: 23, day: 1 }])), []);
check('new Internal Audit is never blocked', ids(findSiteConflicts(typed, 'UTL1', [{ week: 23, day: 0 }], { internal: true })), []);
check('older row with internal-audit data does not block', ids(findSiteConflicts(typed, 'UTL1', [{ week: 23, day: 2 }])), []);
check('older row with customer data blocks', ids(findSiteConflicts(typed, 'UTL1', [{ week: 23, day: 3 }])), ['l2']);

// The date picker colours every day an appointment holds one of the chosen sites.
check('sharesSite: shared site', sharesSite(booked[1], 'UTL3'), true);
check('sharesSite: other site', sharesSite(booked[0], 'UTL2'), false);
check('sharesSite: no site on the appointment', sharesSite(booked[2], 'UTL1'), false);

check(
  'message names the site and the date',
  siteConflictMessage(findSiteConflicts(booked, 'UTL1', [fri]), 'UTL1'),
  'UTL1 is already booked on 2026-12-04. Choose another day.'
);
check(
  'message names each clashing site with its own dates',
  siteConflictMessage(findSiteConflicts(booked, 'UTL1/UTL2', [fri, thu]), 'UTL1/UTL2'),
  'UTL1 is already booked on 2026-12-04. UTL2 is already booked on 2026-12-03. Choose another day.'
);

await server.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
