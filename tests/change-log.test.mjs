// Server change log (worker/changeLog.ts): which requests are recorded, and what is kept.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const L = await server.ssrLoadModule('/worker/changeLog.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

// --- which requests are recorded ---
check('creating an appointment is recorded', L.isTrackedWrite('POST', 'assignments'), true);
check('editing and deleting are recorded', [L.isTrackedWrite('PUT', 'assignments/a1'), L.isTrackedWrite('DELETE', 'orders/o1')], [true, true]);
check('QMS Host roster changes are recorded', [L.isTrackedWrite('POST', 'engineers'), L.isTrackedWrite('PUT', 'engineers/e1'), L.isTrackedWrite('DELETE', 'engineers/e1')], [true, true, true]);
check('user management is recorded', [L.isTrackedWrite('POST', 'users'), L.isTrackedWrite('PATCH', 'users/u1/password')], [true, true]);
check('holiday and option changes are recorded', [L.isTrackedWrite('POST', 'holidays'), L.isTrackedWrite('DELETE', 'options'), L.isTrackedWrite('PUT', 'options/reorder')], [true, true, true]);
check('reads are not recorded', [L.isTrackedWrite('GET', 'state'), L.isTrackedWrite('GET', 'change-log')], [false, false]);
check('sign-in and sign-out are not recorded', [L.isTrackedWrite('POST', 'auth/login'), L.isTrackedWrite('POST', 'auth/logout')], [false, false]);
check('the browser-written History and activity feed are not recorded again', [L.isTrackedWrite('POST', 'history'), L.isTrackedWrite('POST', 'activity')], [false, false]);

// --- what the "before" lookup reads ---
check('an appointment edit reads that appointment', L.beforeTarget('PUT', 'assignments/a17', null), { kind: 'assignment', id: 'a17' });
check('an order delete reads the order and its appointment days', L.beforeTarget('DELETE', 'orders/o9', null), { kind: 'order', id: 'o9' });
check('a role change reads the account', L.beforeTarget('PATCH', 'users/usr_1/role', null), { kind: 'user', id: 'usr_1' });
check('a holiday save reads the days it overwrites', L.beforeTarget('POST', 'holidays', { items: [{ date: '2026-12-10' }, { date: '2026-12-11' }] }), { kind: 'holidays', dates: ['2026-12-10', '2026-12-11'] });
check('a holiday range delete reads those days', L.beforeTarget('DELETE', 'holidays', { dates: ['2026-12-10'] }), { kind: 'holidays', dates: ['2026-12-10'] });
check('a holiday reset reads that year', L.beforeTarget('POST', 'holidays/reset', { year: 2027 }), { kind: 'holidayYear', year: 2027 });
check('an option delete reads the option', L.beforeTarget('DELETE', 'options', { category: 'purpose', value: 'Audit' }), { kind: 'option', category: 'purpose', value: 'Audit' });
check('creating a new appointment has nothing to read', L.beforeTarget('POST', 'assignments', { id: 'a1' }), null);

// --- what is stored ---
check('passwords and codes never reach the log, at any depth',
  L.redact({ userId: 'jlee', password: 'x', newPassword: 'y', nested: { currentPassword: 'z', registrationCode: 'r' }, list: [{ token: 't' }] }),
  { userId: 'jlee', password: '[removed]', newPassword: '[removed]', nested: { currentPassword: '[removed]', registrationCode: '[removed]' }, list: [{ token: '[removed]' }] });
check('a stored password hash is removed too', L.redact({ password_hash: 'abc', salt: 's', name: 'A' }), { password_hash: '[removed]', salt: '[removed]', name: 'A' });
check('small values are stored as JSON', L.toStoredJson({ a: 1 }), '{"a":1}');
check('nothing is stored as an empty string', L.toStoredJson(null), '');
const big = L.toStoredJson({ text: 'x'.repeat(L.MAX_STORED_CHARS + 10) });
check('very large values are cut down and marked', [JSON.parse(big).truncated, big.length < L.MAX_STORED_CHARS], [true, true]);

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
