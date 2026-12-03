// Card colours: a multi-day appointment is judged on its whole date range everywhere (Schedule,
// Table rows, phone month dots), and a Customer Audit's title is red unless it is confirmed.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { getApptCardColors, seriesCardInput } = await server.ssrLoadModule('/src/useScheduler.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

// "Now" = Friday 4 Dec 2026, 10:00. Week 22 day 4 = Fri 4 Dec; week 23 day 0/1 = Mon 7 / Tue 8 Dec.
const now = new Date(2026, 11, 4, 10).getTime();
const old = new Date(2026, 9, 1).toISOString();
const ca = {
  eng: 'e1', order: 'o1', sectionType: 'customer', customer: 'X', endCustomer: 'Y', site1: 'UTL1', department1: 'ISO9001',
  purpose: 'P', targetPackage: 'QFN', customerNames: 'N', auditor1: 'Host', createdAt: old, updatedAt: old, confirmationStatus: 'confirm',
};
const series = [{ id: 'd1', week: 22, day: 4 }, { id: 'd2', week: 23, day: 0 }, { id: 'd3', week: 23, day: 1 }].map((d) => ({ ...ca, ...d }));
const colorOf = (a) => getApptCardColors(seriesCardInput(a, series), now, false).priority;

check('started 3-day appointment: first day is Pending Result', colorOf(series[0]), 'pending_result');
check('started 3-day appointment: later day is Pending Result too', colorOf(series[1]), 'pending_result');
check('started 3-day appointment: last day is Pending Result too', colorOf(series[2]), 'pending_result');
const fresh = series.map((a) => ({ ...a, createdAt: new Date(now - 86400000).toISOString(), updatedAt: '' }));
check('a new appointment that has started is still Pending Result on every day',
  fresh.map((a) => getApptCardColors(seriesCardInput(a, fresh), now, false).priority),
  ['pending_result', 'pending_result', 'pending_result']);
const other = { ...ca, id: 'x1', order: 'o9', week: 23, day: 0, createdAt: new Date(now - 86400000).toISOString(), updatedAt: '' };
check('a different, upcoming appointment on the same day is not dragged in',
  getApptCardColors(seriesCardInput(other, [...series, other]), now, false).priority, 'recently_created');

const RED = '#dc2626', INK = '#15191e';
const title = (a) => getApptCardColors(a, now, false).titleColor;
check('Customer Audit, confirmed: ink title', title({ ...series[1], isInternal: false }), INK);
check('Customer Audit, tentative: red title', title({ ...series[1], isInternal: false, confirmationStatus: 'tentative' }), RED);
check('Customer Audit saved before the Confirm box (empty): red title', title({ ...series[1], isInternal: false, confirmationStatus: '' }), RED);
check('Customer Audit with no Confirm value at all: red title', title({ ...series[1], isInternal: false, confirmationStatus: undefined }), RED);
const ia = { ...series[1], sectionType: 'internal', customer: '', endCustomer: '', targetPackage: '', customerNames: '', auditCategory: 'Process', area: 'QMS', confirmationStatus: '' };
check('Internal Audit: ink title', title({ ...ia, isInternal: true }), INK);
check('Internal Audit without the isInternal flag: ink title', title(ia), INK);

await server.close();
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
