// Saves that refer to a record created in the same action (an appointment pointing at a new QMS
// Host) must wait for that record, or D1 rejects them with "FOREIGN KEY constraint failed".
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { saveAfter } = await server.ssrLoadModule('/src/utils/saveAfter.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};
const deferred = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

// The appointment save starts only after the host is stored.
{
  const order = [];
  const host = deferred();
  const done = saveAfter(host.promise, async () => { order.push('appointment'); }, () => order.push('error'));
  await tick();
  order.push('host stored');
  host.resolve();
  await done;
  check('the appointment is saved after the new host, not before', order, ['host stored', 'appointment']);
}

// If the host could not be stored, the appointment save is skipped (it would only fail again).
{
  const calls = [];
  await saveAfter(Promise.reject(new Error('host failed')), async () => { calls.push('appointment'); }, (e) => calls.push('reported: ' + e.message));
  check('a failed host skips the appointment save without a second warning', calls, []);
}

// A failing appointment save is reported.
{
  const calls = [];
  await saveAfter(Promise.resolve(), async () => { throw new Error('save failed'); }, (e) => calls.push('reported: ' + e.message));
  check('a failed appointment save is reported', calls, ['reported: save failed']);
}

// With no new host, the save goes ahead at once.
{
  const calls = [];
  await saveAfter(Promise.resolve(), async () => { calls.push('appointment'); }, () => calls.push('error'));
  check('with nothing to wait for, the save runs', calls, ['appointment']);
}

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
