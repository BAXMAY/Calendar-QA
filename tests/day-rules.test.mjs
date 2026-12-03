// Day rules (Public Holiday, No Customer Audits, Shutdown Plant) decide which days can be booked.
// They never apply to days an appointment already holds, so a rule set after booking cannot trap it.
// Shutdown Plant does not block Customer Audits; it only keeps Internal Audits off the shut sites.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const H = await server.ssrLoadModule('/src/holidays.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

// Tue 17 - Thu 19 Nov 2026 are ordinary weekdays; Sat 21 Nov is a weekend.
const noCs = { '2026-11-18': { date: '2026-11-18', type: 'NO_CUSTOMER_AUDITS' } };
const shut = { '2026-11-18': { date: '2026-11-18', type: 'SHUTDOWN_PLANT', lockedSites: ['UTL2'] } };
const pub = { '2026-11-18': { date: '2026-11-18', type: 'PUBLIC_HOLIDAY', note: 'Test' } };
const hol = (map) => H.getHolidayForDate(new Date(2026, 10, 18), map);

check('No Customer Audits restricts a day to Internal Audits', H.isDateRestrictedToInternalAuditOnly(hol(noCs)), true);
check('Shutdown Plant no longer restricts a day to Internal Audits', H.isDateRestrictedToInternalAuditOnly(hol(shut)), false);

check('new Customer Audit across a No Customer Audits day is refused on that day',
  H.customerAuditClosedDays('2026-11-17', '2026-11-19', [], noCs), ['2026-11-18']);
check('a Customer Audit already on that day keeps it',
  H.customerAuditClosedDays('2026-11-17', '2026-11-19', ['2026-11-17', '2026-11-18', '2026-11-19'], noCs), []);
check('an existing Customer Audit cannot be moved onto a different restricted day',
  H.customerAuditClosedDays('2026-11-18', '2026-11-18', ['2026-11-17'], noCs), ['2026-11-18']);
check('Shutdown Plant day is open to Customer Audits',
  H.customerAuditClosedDays('2026-11-17', '2026-11-19', [], shut), []);

check('new Internal Audit at a shut site is refused',
  H.getShutdownSitesForRange('2026-11-17', '2026-11-19', shut).sites, ['UTL2']);
check('an Internal Audit already on the shutdown day keeps its site',
  H.getShutdownSitesForRange('2026-11-17', '2026-11-19', shut, ['2026-11-18']).sites, []);

check('bookable days skip a public holiday and the weekend',
  H.bookableDates('2026-11-17', '2026-11-21', [], pub), ['2026-11-17', '2026-11-19', '2026-11-20']);
check('an appointment keeps a day that became a public holiday after booking',
  H.bookableDates('2026-11-18', '2026-11-18', ['2026-11-18'], pub), ['2026-11-18']);
check('but cannot move onto a public holiday it does not hold',
  H.bookableDates('2026-11-18', '2026-11-18', ['2026-11-17'], pub), []);

// The date picker asks the same question for one day.
const tue18 = new Date(2026, 10, 18), sat21 = new Date(2026, 10, 21);
check('picker: Customer Audit can pick a Shutdown Plant day', H.isDayOpenFor(tue18, 'customer', [], shut), true);
check('picker: Customer Audit cannot pick a No Customer Audits day', H.isDayOpenFor(tue18, 'customer', [], noCs), false);
check('picker: Internal Audit can pick a No Customer Audits day', H.isDayOpenFor(tue18, 'internal', [], noCs), true);
check('picker: Internal Audit can pick a Shutdown Plant day', H.isDayOpenFor(tue18, 'internal', [], shut), true);
check('picker: nobody can pick a public holiday', H.isDayOpenFor(tue18, 'internal', [], pub), false);
check('picker: the appointment can keep its own day after it became a holiday', H.isDayOpenFor(tue18, 'customer', ['2026-11-18'], pub), true);
check('picker: the appointment can keep its own day after it became No Customer Audits', H.isDayOpenFor(tue18, 'customer', ['2026-11-18'], noCs), true);
check('picker: weekends stay closed', H.isDayOpenFor(sat21, 'internal', [], {}), false);

await server.close();
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
