// Notes on an appointment day show who wrote them and when (src/utils/noteMeta.ts).
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const { noteInitials, formatNoteTime } = await server.ssrLoadModule('/src/utils/noteMeta.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

check('initials come from the first two words of the name', noteInitials('Jordan Lee'), 'JL');
check('a one-word name gives one letter', noteInitials('Somchai'), 'S');
check('initials are capitals', noteInitials('ana de souza'), 'AD');
check('an empty name gives "?"', noteInitials('  '), '?');

const at = new Date(2026, 11, 4, 14, 5); // 4 Dec 2026, 14:05 local time
check('a stored time shows as date and local time', formatNoteTime(at.toISOString()), '04 Dec 2026 14:05');
check('notes written before the change keep "just now"', formatNoteTime('just now'), 'just now');
check('an empty time stays empty', formatNoteTime(''), '');

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
