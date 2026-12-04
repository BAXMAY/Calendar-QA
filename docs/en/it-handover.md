# IT Handover

Everything UTAC IT needs to take over UTAC QA Calendar (QMS-CASS): what to verify, who should own what, the security findings and what is still open, the known issues, and how to release, migrate, recover, and respond to incidents. For how the code works, see the [Developer Guide](developer-guide.md).

> [!IMPORTANT]
> Reviewed against the repository on 4 December 2026. The live Cloudflare account, URL, deployed version, and database have **not** been verified from the repository. Confirm them before treating this as a production runbook.

## 1. System at a glance

- **What it is:** a shared web app for planning Customer Audits (CA) and Internal Audits (IA) across 3 main UTAC sites (including sub-sites: `UTL1`, `UTL2`, `UTL2A`, `UTL2B`, `UTL3`, `UTL3A`, `UTL3T`), replacing spreadsheets. The app calls itself "Calendar Auditor".
- **Stack:** React 19, TypeScript, Vite; one Cloudflare Worker serving static assets and the `/api/*` API; Cloudflare D1 (SQLite).
- **Users:** QMS Department, using Microsoft Edge or Google Chrome.
- **Data in D1:** audit schedules, customer names, QMS Host names, results, notes, holiday rules, the shared History (`history_log`), the server change log (`change_log`), user accounts, sessions, and counts of failed sign-ins (`login_attempts`).
- **Data in each browser (`localStorage`):** a copy of the schedule (`calendar_qa_snapshot`, which also holds option lists and any History entries that could not be saved to the server), notes (`calendar_qa_comments`), and the remembered user (`calendar_qa_session_user`). `calendar_qa_users` holds accounts only in local development; in production it holds at most the server's copy of an account, never a password or hash.

![Architecture: browser, Worker, D1, and the local snapshot cache.](../images/architecture.svg "System architecture")

## 2. Configuration to verify

These values come from the repository. Confirm each one in the company's Cloudflare and GitHub accounts.

| Item | Repository value | Notes |
|---|---|---|
| Worker name | `utac-qa-calendar` | `wrangler.toml` |
| Worker entry | `worker/index.ts` | Handles `/api/*` and serves the built app |
| Static assets | `dist`, binding `ASSETS` | Produced by `npm run build` |
| D1 binding | `DB` → `calendar-qa-db` | Database ID `11c524c4-b02e-4d38-840e-ee98294f2118` |
| Compatibility date | `2025-04-01` | |
| Secret | `REGISTRATION_CODE` | Self sign-up is disabled in `Login.tsx`; this secret still gates `/api/auth/register` if called directly (unset refuses all calls). Never store its value in Git, tickets, or documents. |
| Session lifetime | 30 days with Remember me; otherwise until the browser closes, at most 12 hours | Constants in `worker/index.ts` |
| Passwords | PBKDF2-SHA-256 with 100,000 iterations; at least 8 characters; 5 wrong passwords in a row lock the User ID for 15 minutes | Constants at the top of `worker/auth.ts` |
| Logging | `[observability] enabled = true` in `wrangler.toml` | Workers Logs keeps the Worker's errors. Confirm retention and who can read the logs on the current plan |
| Source | GitHub remote `origin` | Ownership not confirmed |

**Pending schema changes:** these migrations may not be applied in production yet: `0020_assignment_audit_type.sql` adds and backfills `assignments.audit_type`, `0021_history_log.sql` creates the `history_log` table for the shared History, `0022_login_attempts.sql` creates the table that counts failed sign-ins, and `0023_change_log.sql` creates the server change log. The next `npm run deploy` applies whichever are pending (see [5.2](#52-d1-schema-migration)). All four only add, so the live Worker keeps working while they run. Until 0022 and 0023 are applied, the new code still runs, but without the sign-in lock and without the change log (it logs an error instead). Before that first release, check that the column does not already exist (an earlier test build added it at runtime): `npx wrangler d1 execute calendar-qa-db --remote --command "PRAGMA table_info(assignments)"`. If `audit_type` is listed, ask the maintainer how to mark 0020 as applied instead of running it.

**Not declared in the repository:** a staging environment, custom domain, Cloudflare account ID, CI/CD workflow, or monitoring alerts. That does not prove they do not exist; check the dashboards. A Git push alone does not deploy anything; deployment is `npm run deploy`.

## 3. Ownership and takeover

### 3.1 Proposed owners

Replace each role with a named person and escalation contact during the formal handover.

| Area | Proposed owner | Responsibilities |
|---|---|---|
| Cloudflare account and Worker | UTAC IT Cloud / Platform Operations | Account ownership, least-privilege access, Worker settings, deploy control, domain and routes, account recovery |
| D1 and data protection | IT Data / Platform Operations with the QA data owner | Migration approval, backup and restore policy, access, retention, recovery exercises, export decisions |
| QA process and data quality | QA / QMS process owner | Audit definitions, required fields, statuses, QMS Host roster, holiday rules, user acceptance |
| Source code and releases | Named IT application maintainer with a QA change approver | Repository access, code review, release process, change log, defect triage |
| Identity and security | UTAC IT Identity / Security | Registration policy, admin lifecycle, authentication review, incident response, any SSO / MFA / role-based access work |

### 3.2 Takeover checklist

1. Assign a Cloudflare account owner and at least two company-controlled administrators. Remove individual-only ownership and review user and token access.
2. Confirm the production Worker, URL or custom domain, D1 database, deployed version, Cloudflare account, and GitHub repository ownership. Record them in the company's service register, not in a public document.
3. Confirm that self-registration remains disabled (`REGISTRATION_CODE` unset unless `/api/auth/register` is intentionally needed) and verify the Admin account creation/password-reset workflow.
4. Create IT-owned secrets and API access. Do not reuse a developer's personal Cloudflare credentials.
5. Review the [security findings](#4-security-findings) and [known issues](#7-known-application-issues) with IT Security and the QA data owner; assign an owner and decision to each.
6. Name the release approver, rollback decision-maker, support contact, data classification, retention, RPO / RTO, and escalation path.
7. Check D1 recovery coverage on the current Cloudflare plan and rehearse a recovery outside production.
8. Agree what proves a release succeeded: tests, lint and build, sign-in and sign-out, create / edit / delete, Excel download, D1 persistence seen from a second browser, and a clean Worker error log.

## 4. Security findings

The review of November 2026 found eight issues. Five are now fixed in the code, one is partly fixed, one was kept on purpose (the browser copy of the calendar), and one needs a policy decision (admin governance). The table gives the status of each one.

| # | Finding | Status | What is still open |
|---|---|---|---|
| 1 | **Admin-only actions were checked only in the browser.** A signed-in `user` could call the QMS Host, site, holiday and option APIs directly. | **Fixed.** The Worker now refuses (403) a non-admin request that edits or removes a QMS Host, removes a site from the site list, changes plants, changes holiday rules or the order of an option list, manages accounts, or reads the change log. Removing a QMS Host who still has appointments is refused for everyone (409); before, it silently deleted all of that host's appointments. Adding a QMS Host or an option value, and removing a value from other option lists, stay open to every signed-in user, because the appointment form does that while booking. The change log records who did it. | Nothing, unless IT also wants option lists to be admin-only. Then only an admin could add a new customer or purpose while booking. |
| 2 | **Admin governance.** Admins create accounts, promote a `user` to `admin`, reset passwords, and delete `user` accounts in **Manage → User & Role**. Admins cannot delete another admin from the app. The Worker promotes the oldest account to admin whenever no admin exists. | **Open (policy).** No code change. | Agree an account lifecycle and admin governance process, or move to company SSO. |
| 3 | **Weak password storage and no protection against guessing.** Passwords used fast salted SHA-256 with a 4-character minimum, there was no lockout, error messages showed whether an account existed, and the hash comparison was not constant-time. | **Fixed, except SSO / MFA.** Passwords are stored with PBKDF2-SHA-256 (100,000 iterations, the most Cloudflare Workers allows, with a random salt per password). Older passwords are stored again in the new form the next time each person signs in. New passwords need at least 8 characters. After 5 wrong passwords in a row, that User ID is locked for 15 minutes; sign-in and **Change password** count together, and an admin password reset lifts the lock. An unknown User ID gets the same message and takes the same time as a wrong password, and hashes are compared in constant time. | SSO and MFA are still a decision for IT Security. Accounts whose owner never signs in again keep the old SHA-256 hash; reset those passwords if that matters. Anyone who knows a User ID can lock that account for 15 minutes. |
| 4 | **Business data stays in the browser after sign-out.** The copy of the schedule, option lists, notes and History entries not yet saved remain in `localStorage` (see section 1). | **Kept by decision.** The copy stays so the app opens quickly and keeps working through short outages. Two related problems are fixed: when the server reports that the session has ended, the app now returns to the sign-in screen instead of showing the cached calendar, and changing a password no longer stores a password hash in the browser. | Shared or unmanaged computers must be covered by IT device policy, for example one Windows account per person, or clearing browser data on shared PCs. |
| 5 | **History was not proof of what changed.** The browser wrote each History entry, so a change was recorded only if the browser sent it, and QMS Host roster changes were not recorded. | **Fixed.** The Worker now writes its own change log (`change_log`, migration `0023`). It records every successful change made through the API: the signed-in account, the server time, the method and path, the request, and, for an edit or a deletion, the record as it was just before. Passwords, password hashes, salts, tokens and codes are removed before saving. No API route edits or deletes these rows. Admins download it from **History → Download change log** as a CSV file. The History page stays as the readable summary. | Decide how long to keep the change log; it grows with every change and nothing deletes old rows. Limit who can open D1 in Cloudflare, because anyone with D1 access can still change the table directly. |
| 6 | **The Worker trusts the browser.** Ids were made by a counter in each browser, so two people creating at the same moment could get the same id, which failed a save or merged two appointments. Required fields and holiday rules are checked only in the browser, and edits are last-write-wins. | **Partly fixed.** New ids for appointments, orders, QMS Hosts and notes are now random 128-bit values, so they no longer collide. | Required fields and holiday rules are still checked only in the browser, and the last save wins. Add server-side checks if the data must be protected against direct API use. The change log shows who wrote what. |
| 7 | **Server errors showed internal details and were not logged.** | **Fixed.** A 500 response now shows only a general message with an 8-character reference. The Worker writes the full error, with that reference, the method and the path, to its log, and `wrangler.toml` turns on Workers Logs. | Set up an alert on Worker errors if IT wants one. |
| 8 | **An unused dependency with security advisories (`xlsx@0.18.5`).** | **Fixed.** `xlsx` is removed. `npm audit --omit=dev` reports no known vulnerabilities on 4 December 2026. | Run `npm audit --omit=dev` at every release ([5.1](#51-code-release)). |

Other controls already in place: sessions are random tokens stored only as hashes in D1 and sent in an HttpOnly, `SameSite=Lax` cookie (`Secure` over HTTPS); changing or resetting a password ends all of that account's sessions; the Worker rejects cross-origin requests; all SQL uses bound parameters.

## 5. Release and database runbook

The repository has one Wrangler configuration and no staging environment. Run production commands only from an IT-controlled checkout after confirming the target account and database.

### 5.1 Code release

1. Review the approved commit and confirm the branch and production target.
2. Install exact dependencies: `npm ci`.
3. Run `npm test`, `npm run lint`, `npm run build` and `npm audit --omit=dev`; fix any failure before continuing.
4. In the Cloudflare dashboard, check the current deployed version and Worker logs. Confirm bindings and secrets exist without printing secret values.
5. If the release contains a new file in `migrations/`, complete the checks in [5.2](#52-d1-schema-migration) first.
6. Deploy: `npm run deploy` (`scripts/deploy.mjs`). It builds, lists any pending D1 migrations and asks you to confirm, prints a D1 Time Travel restore point for the change record, applies the migrations, then deploys the Worker. Answering anything but `y`, or a failed migration, stops the release before the code is deployed. In CI or with `-- --yes` it does not ask.
7. Smoke-check: sign in, the current month's Schedule loads, create and edit an appointment, a holiday rule blocks as expected, Table filters and exports. Reload in a second browser and confirm the change is there and listed in **History** under your name. As an admin, select **History → Download change log** and confirm the change is in the file. Check Worker errors.
8. Record the commit, deploy time, operator, outcome, migrations applied, the restore point, and the change reference.

### 5.2 D1 schema migration

Migrations run as part of `npm run deploy`, just before the new code goes live. Only migrations that have not run yet are applied, so a release without a new migration changes nothing in the database. Before a release that **does** contain one:

1. Read the new SQL in `migrations/` and judge rollback impact. Never release an unreviewed destructive migration.
2. Check it works with the Worker that is live now, because the database changes a moment before the new code deploys. Adding tables or columns is safe, unless the same column is also created by the Worker's `ensure*()` functions (the migration would then fail with "duplicate column name"). Dropping or renaming a column the live code still uses must wait for a later release.
3. See what will run: `npx wrangler d1 migrations list calendar-qa-db --remote`. Optionally rehearse locally with `npm run deploy -- --local`.
4. Get QA data-owner approval and follow the company change process. Wrangler takes no backup of its own; D1 Time Travel is the recovery point, and the release prints it.
5. Release with `npm run deploy` ([5.1](#51-code-release)) and confirm the migration list when asked.
6. Afterwards, re-run the list command; it should report nothing pending.

To apply migrations without deploying code (for example, to run a large backfill on its own), use `npm run migrate:remote`. Note that Wrangler's own prompt treats "No" as success, so only use it when you intend to apply.

### 5.3 Rollback and recovery

- Rolling back Worker code and restoring D1 data are separate actions. A code rollback does not undo a migration or bring back deleted rows. Check code and schema compatibility before rolling back either.
- A Worker version rollback takes effect immediately. Confirm the target version and approval, and record it.
- To recover data: limit writes, find the right point in time (the restore point printed by the release, or `npx wrangler d1 time-travel info calendar-qa-db`), keep evidence, and follow the company-approved D1 recovery process, tested outside production where possible. Cloudflare currently documents D1 Time Travel windows of 7 days (Workers Free) and 30 days (Workers Paid); confirm the plan before relying on them.
- Any recovery that touches production records needs QA data-owner approval and an incident or change record.

## 6. Monitoring and incidents

1. Read the `utac-qa-calendar` Worker logs in the Cloudflare dashboard (Workers Logs), or stream live requests from an authorized checkout with `npx wrangler tail`. A server error shows the user a message ending in "give IT this reference: 1a2b3c4d". Search the logs for that reference: the log entry has the method, path, error and stack.
2. Classify the failure: static assets, Worker API or authentication, D1 query or migration, or client connectivity. A 401 points to the session; a 403 to an action that needs an admin, or to a cross-origin request; a 409 to a refused change (for example removing a QMS Host who still has appointments); a 429 to a sign-in locked after 5 wrong passwords; a 5xx to the Worker or database.
3. For missing or stale data, check Worker errors, D1 persistence from a second browser, and the app's save warning before asking users to repeat edits. A user whose session has ended is sent back to the sign-in screen at the next request to the server. To see exactly what changed, who changed it and what the record was before, an admin downloads the change log from **History**.
4. A user locked out after 5 wrong passwords can wait 15 minutes, or an admin can set a new password in **Manage → User & Role**, which also lifts the lock.
5. Record the time and time zone, affected user and site, request path (without credentials), the error reference, deployed version, and impact. Never record passwords, cookies, registration codes, or session tokens.
6. Escalate suspected data loss or unauthorized access to UTAC IT Security and the QA data owner under the company incident procedure.

## 7. Known application issues

Behaviour confirmed in the current code that users and support should know about. Each is a candidate for a fix.

| Issue | Effect |
|---|---|
| Results saved as all zeros before the fix | Older audits with zero findings stay amber until someone opens **Audit Results** and selects **Save Results** again. |
| QMS Host drag order is not saved | It resets on reload and other users never see it. |
| Notes have no author or time | Every note shows "You" and "just now". |
| Drag-move ignores day rules | Dragging, duplicating or copying a week can place an appointment on a blocked day. |
| Possible foreign-key failures on create | The browser sends the new order, host and appointment days without waiting for each other; a create can occasionally fail with "FOREIGN KEY constraint failed". |
| Lunar public holidays are defined only for 2026–2028 | Later years need updating in `src/holidays.ts`. |

## 8. Handover acceptance

Complete jointly, with an owner and evidence for each line.

- [ ] Company ownership of the source repository and Cloudflare account confirmed.
- [ ] Live Worker, URL or domain, D1 database, secrets, and deployed version recorded in an approved internal location.
- [ ] Production migration state inspected (including `0022` and `0023`); database recovery rehearsed outside production.
- [ ] An admin has downloaded the change log from **History**, and a test lockout was cleared by an admin password reset.
- [ ] Registration, admin lifecycle, and role-enforcement findings reviewed by IT Security and QA.
- [ ] Browser cache, audit-trail, and data-retention findings addressed or formally accepted by the data owner.
- [ ] Known application issues triaged, each with an owner or an accepted risk.
- [ ] Release, rollback, monitoring, support, RPO / RTO, and escalation owners assigned.
- [ ] QA users have validated the agreed audit workflows and exports.

## References

Cloudflare documentation (check for changes before each operation): [Workers deploy and rollback](https://developers.cloudflare.com/workers/wrangler/commands/workers/) · [D1 migrations](https://developers.cloudflare.com/d1/wrangler-commands/) · [D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Worker logs](https://developers.cloudflare.com/workers/observability/logs/) · [Workers roles and permissions](https://developers.cloudflare.com/workers/authorization/workers/)
