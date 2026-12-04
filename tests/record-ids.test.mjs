// New record ids are random, so two people creating at the same moment never get the same id.
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { newRecordId } = await server.ssrLoadModule('/src/utils/recordId.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

check('an appointment id keeps its "a" prefix and has 32 random hex characters', /^a[0-9a-f]{32}$/.test(newRecordId('a')), true);
check('order, host and note ids keep their prefixes', ['o', 'e', 'c'].map((p) => newRecordId(p)[0]), ['o', 'e', 'c']);
const many = new Set(Array.from({ length: 20000 }, () => newRecordId('a')));
check('20,000 new ids are all different', many.size, 20000);

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
