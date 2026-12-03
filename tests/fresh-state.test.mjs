// Regression test: the app reloads bookings from the server (when a dialog opens or the tab is
// focused again), but a reload must never overwrite a change that is still being saved.
// api.fetchFreshState() returns null in that case. Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { api } = await server.ssrLoadModule('/src/api.ts');

// A fake server: every request waits until the test answers it.
const open = [];
globalThis.fetch = (url, opts = {}) =>
  new Promise((resolve) => {
    open.push({
      url,
      method: opts.method || 'GET',
      answer: (body) => resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })),
    });
  });
const answer = (method, path, body) => {
  const i = open.findIndex((r) => r.method === method && r.url === '/api' + path);
  if (i < 0) throw new Error(`no open ${method} ${path}`);
  open.splice(i, 1)[0].answer(body);
};
const tick = () => new Promise((r) => setTimeout(r, 0));

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};
const state = { assignments: [{ id: 'a1' }] };

// 1. Nothing being saved: the server's data comes back.
{
  const p = api.fetchFreshState();
  await tick();
  answer('GET', '/state', state);
  check('quiet: returns server state', await p, state);
}

// 2. A save is still in flight: do not even ask the server.
{
  const save = api.createAssignment({ id: 'a2', eng: 'e1', order: 'o1' });
  await tick();
  check('save in flight: returns null', await api.fetchFreshState(), null);
  check('save in flight: no /state request sent', open.filter((r) => r.url === '/api/state').length, 0);
  answer('POST', '/assignments', { id: 'a2' });
  await save;
}

// 3. A save starts while the reload is waiting: its answer is already out of date.
{
  const p = api.fetchFreshState();
  await tick();
  const save = api.deleteAssignment('a1');
  await tick();
  answer('GET', '/state', state);
  check('save started during reload: returns null', await p, null);
  answer('DELETE', '/assignments/a1', { ok: true });
  await save;
}

// 4. A failed save does not leave the app thinking a save is still running.
{
  globalThis.fetch = () => Promise.reject(new TypeError('offline'));
  await api.createAssignment({ id: 'a3', eng: 'e1', order: 'o1' }).catch(() => {});
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify(state), { status: 200 }));
  check('after a failed save: reload works again', await api.fetchFreshState(), state);
}

await server.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
