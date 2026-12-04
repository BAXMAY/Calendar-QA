// Password storage and sign-in lockout (worker/auth.ts).
// Run: npm test
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';
const require = createRequire(process.cwd() + '/package.json');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, entries: [] } });
const A = await server.ssrLoadModule('/worker/auth.ts');

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${JSON.stringify(got)}${ok ? '' : ' want ' + JSON.stringify(want)}`);
};

// --- storage ---
const stored = await A.hashPassword('correct horse');
check('new hashes use PBKDF2 with the iteration count in the stored value', stored.hash.startsWith(`pbkdf2-sha256$${A.PBKDF2_ITERATIONS}$`), true);
check('each hash gets its own random salt', (await A.hashPassword('correct horse')).salt !== stored.salt, true);
check('the right password verifies and needs no upgrade', await A.verifyPassword('correct horse', stored.hash, stored.salt), { ok: true, upgrade: false });
check('a wrong password fails', (await A.verifyPassword('wrong horse', stored.hash, stored.salt)).ok, false);

// Accounts saved before this change: SHA-256 of "password:salt", as hex.
const legacySalt = 'abc123';
const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('old-pass:' + legacySalt));
const legacyHash = Buffer.from(digest).toString('hex');
check('an old SHA-256 password still verifies and asks to be re-stored', await A.verifyPassword('old-pass', legacyHash, legacySalt), { ok: true, upgrade: true });
check('a wrong old password fails without an upgrade', await A.verifyPassword('nope', legacyHash, legacySalt), { ok: false, upgrade: false });
check('an empty stored hash never verifies', (await A.verifyPassword('', '', '')).ok, false);

check('equal hex strings compare equal', A.timingSafeEqual('a1b2', 'a1b2'), true);
check('different hex strings compare unequal', A.timingSafeEqual('a1b2', 'a1b3'), false);
check('different lengths compare unequal', A.timingSafeEqual('a1b2', 'a1b2c3'), false);

// --- password rule ---
check('7 characters is too short', A.passwordProblem('1234567'), `Password must be at least ${A.MIN_PASSWORD_LENGTH} characters long.`);
check('8 characters is enough', A.passwordProblem('12345678'), null);

// --- lockout ---
const t0 = Date.parse('2026-12-04T10:00:00Z');
let row = null;
for (let i = 1; i <= 4; i++) row = A.afterFailedAttempt(row, t0 + i * 1000);
check('4 failures count up without a lock', [row.failures, row.lockedUntil], [4, '']);
check('not locked after 4 failures', A.minutesLocked(row, t0 + 5000), 0);
row = A.afterFailedAttempt(row, t0 + 5000);
check('the 5th failure locks for 15 minutes and resets the count', [row.failures, row.lockedUntil], [0, new Date(t0 + 5000 + 15 * 60000).toISOString()]);
check('locked right after: 15 minutes left', A.minutesLocked(row, t0 + 5000), 15);
check('locked 14m30s later: 1 minute left', A.minutesLocked(row, t0 + 5000 + 14.5 * 60000), 1);
check('unlocked after 15 minutes', A.minutesLocked(row, t0 + 5000 + 15 * 60000), 0);
check('no row means not locked', A.minutesLocked(null, t0), 0);
const stale = { failures: 3, lockedUntil: '', updatedAt: new Date(t0).toISOString() };
check('failures older than 15 minutes start again from 1', A.afterFailedAttempt(stale, t0 + 16 * 60000).failures, 1);

await server.close();
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('ALL PASS');
