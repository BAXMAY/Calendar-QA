// Which month the Month button opens. Month and Year views keep the month they show; from Week
// view it is the current month for the current week, otherwise the month holding most of the
// week's working days.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { monthOffsetWhenOpeningMonth } = await server.ssrLoadModule('/src/useScheduler.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

// Offsets count from the week of Mon 29 Jun 2026 and from June 2026, as in the app.
const weekOf = (y, m, d) => Math.round((new Date(y, m, d) - new Date(2026, 5, 29)) / (7 * 86400000));
const monthOf = (y, m) => (y - 2026) * 12 + (m - 5);
// "Today" is Fri 4 Dec 2026; its week starts on Mon 30 Nov.
const today = { week: weekOf(2026, 10, 30), month: monthOf(2026, 11) };
const open = (from, week, month) => monthOffsetWhenOpeningMonth(from, week, month, today.week, today.month);

check('Month view stays on December when Month is pressed again', open('month', today.week, monthOf(2026, 11)), monthOf(2026, 11));
check('Month view stays on a month browsed to, whatever week was last shown', open('month', today.week, monthOf(2027, 2)), monthOf(2027, 2));
check('Year view keeps its year and month', open('year', today.week, monthOf(2027, 6)), monthOf(2027, 6));
check('current week (30 Nov - 4 Dec) opens the current month, December', open('week', today.week, monthOf(2026, 10)), monthOf(2026, 11));
check('another week opens the month with most of its working days (29 Mar - 2 Apr 2027 is March)', open('week', weekOf(2027, 2, 29), 0), monthOf(2027, 2));
check('another week opens the month with most of its working days (31 Aug - 4 Sep 2026 is September)', open('week', weekOf(2026, 7, 31), 0), monthOf(2026, 8));

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
