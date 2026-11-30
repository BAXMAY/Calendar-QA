# UTAC QA Calendar (QMS-CASS) — Developer Guide

Technical guide for developing, validating, and handing over **UTAC QA Calendar (QMS-CASS)**. It consolidates architecture, local setup, data contracts, business rules, release workflow, security boundaries, and troubleshooting.

> **Source of truth:** Facts below describe the checked-in repository (`src/`, `worker/`, `migrations/`, `wrangler.toml`, and `package.json`). They do **not** verify the state of a live Cloudflare account or production deployment.
>
> **Operational boundary:** `wrangler.toml` configures a Worker with static assets and a D1 binding. There is no Cloudflare Pages configuration and no CI/CD pipeline declared in this repository. A Git push does not run `wrangler deploy`.

## Contents

1. [Architecture at a glance](#1-architecture-at-a-glance)
2. [Repository map](#2-repository-map)
3. [Local development](#3-local-development)
4. [Startup and data lifecycle](#4-startup-and-data-lifecycle)
5. [Database and API contracts](#5-database-and-api-contracts)
6. [Business rules](#6-business-rules)
7. [Making changes](#7-making-changes)
8. [Validation, migrations, and release](#8-validation-migrations-and-release)
9. [Security and data boundaries](#9-security-and-data-boundaries)
10. [Troubleshooting](#10-troubleshooting)
11. [Code-reading map](#11-code-reading-map)
12. [Related documentation](#12-related-documentation)

---

## 1. Architecture at a glance

QMS-CASS is a browser-based audit planning and tracking tool for `UTL1`, `UTL2`, `UTL2A`, `UTL2B`, `UTL3`, `UTL3A`, and `UTL3T`. It covers Schedule planning, appointment records, audit results, a searchable Table, Summary dashboards, Manage views, holidays/restrictions, and History.

| Layer | Implementation |
|---|---|
| Client | React 19 + TypeScript, bundled by Vite. Main state and scheduling actions live in `src/useScheduler.ts`. |
| Runtime | Cloudflare Worker entry `worker/index.ts`; serves built assets from `dist` and handles same-origin `/api/*`. |
| Storage | Cloudflare D1 binding `DB`; schema changes are tracked in `migrations/`. |
| Browser cache | `localStorage` snapshot for fast client-side hydration; not a source of truth after a successful API load. |

```mermaid
flowchart LR
  Browser[React UI] --> Hook[useScheduler: state, rules, actions]
  Hook --> Client[src/api.ts]
  Client --> Worker[Cloudflare Worker: worker/index.ts]
  Worker --> D1[(Cloudflare D1)]
  Worker --> Assets[dist static assets]
  Browser --> Cache[localStorage snapshot]
```

Runtime traffic is the solid path: browser → Worker → D1. Developer/source synchronization and deployment are separate paths and are not automatic on Git push.

## 2. Repository map

| Path | Purpose |
|---|---|
| `src/main.tsx`, `src/App.tsx` | Mount the SPA and choose Login or main app views. |
| `src/useScheduler.ts` | Central hook: state, navigation, filters, validation, mutations, and ViewModel (`VM`) callbacks. |
| `src/types.ts` | Domain types, normalization, required-field validation, status derivation, and metric helpers. |
| `src/data.ts`, `src/holidays.ts` | Defaults/initial state and calendar restriction rules. |
| `src/api.ts` | Frontend API client and payload types. |
| `src/utils/authClient.ts` | Sign-in, session restore/logout, sign-up, password change. |
| `src/components/` | Schedule, Table, Summary, Manage, History, and shared form/modal components. |
| `worker/index.ts` | Session/auth endpoints, `/api/*` routing, D1 SQL, static asset fallback, origin checks. |
| `migrations/*.sql` | Ordered D1 migrations. Current files run from `0001_init.sql` through `0019_remove_demo_users.sql`. |
| `wrangler.toml` | Worker name, `ASSETS` binding for `dist`, and `DB` binding for `calendar-qa-db`. |
| `scripts/` | Repository helper scripts. |
| `docs/` | User, developer, and IT handover documentation. |
| `dist/` | Vite build output served by the Worker. |

## 3. Local development

### 3.1 Install and choose a mode

Use a Node.js version compatible with `package-lock.json`. From the repository root:

```bash
npm ci
```

`package.json` currently provides these scripts:

| Script | Command | Use |
|---|---|---|
| `npm run dev` | `vite` | Fast frontend/layout work. Does **not** exercise the Worker or D1 API. |
| `npm run dev:worker` | `npm run build && wrangler dev` | End-to-end local Worker + local D1 development. |
| `npm run migrate:local` | `wrangler d1 migrations apply calendar-qa-db --local` | Apply ordered migrations to local D1. |
| `npm run migrate:remote` | `wrangler d1 migrations apply calendar-qa-db --remote` | Apply migrations to the remote D1 configured in Wrangler; requires approval. |
| `npm run lint` | `oxlint` | Static checks. |
| `npm run build` | `tsc -b && vite build` | Type-check and produce `dist/`. |
| `npm run deploy` | `npm run build && wrangler deploy` | Build and deploy Worker + assets; does **not** apply migrations. |

There is no `test` script in the current package; validation is lint, build, and manual local checks.

### 3.2 Frontend-only mode

```bash
npm run dev
```

Use this for component and layout changes. Do not use it to verify authentication, `/api/state`, or persistence: the Vite-only auth fallback emulates users in browser storage when the Worker API is unavailable.

### 3.3 Worker + local D1 mode

1. Check `wrangler.toml` bindings and avoid `--remote` for local work.
2. Apply local migrations:

   ```bash
   npm run migrate:local
   ```

3. If testing registration locally, create an uncommitted `.dev.vars` at the repository root:

   ```dotenv
   REGISTRATION_CODE=test-only-code
   ```

4. Start the Worker dev server:

   ```bash
   npm run dev:worker
   ```

`dev:worker` builds first and then starts `wrangler dev`; Wrangler prints the actual local URL/port.

> Never put a production registration code, Cloudflare token, customer data, or real credentials in `.dev.vars`, source code, logs, or screenshots that will be committed.

## 4. Startup and data lifecycle

1. `src/main.tsx` mounts `<App />` into `#root`.
2. `src/App.tsx` calls `useScheduler()` and selects Login or the main app based on `loading`, `showLogin`, `showApp`, and the active tab.
3. `initialState()` in `src/data.ts` loads defaults and the browser snapshot; month/year default to the current date via `getCurrentCalendarDefaults(new Date())`.
4. `useScheduler()` checks `authClient.getSession()`. In Worker mode the session is validated against the HttpOnly cookie and D1.
5. Once the session is valid, `api.fetchState()` calls `GET /api/state`.
6. The Worker reads engineers, plants, orders, assignments, comments, activity, options, and holidays from D1 and returns JSON.
7. The frontend normalizes data with helpers such as `normalizeAssignment()` and `normalizeSite()` before updating state/ViewModel.
8. The browser snapshot helps hydrate the UI, but after a successful `/api/state` load, D1 is the source of truth.

If the page opens with empty or stale data, check whether Vite-only or Worker+D1 mode is running, confirm sign-in, and inspect Network/Console responses for `/api/auth/session` and `/api/state`.

## 5. Database and API contracts

### 5.1 Tables

Migrations are the schema source of truth. Current tables are:

| Table | Primary key | Purpose / links |
|---|---|---|
| `assignments` | `id` | Daily appointment/audit rows; links `engineers.id` via `eng` and `orders.id` via `order_id`. Stores site, customer, purpose, audit/result data, and timestamps. Multi-day records are multiple rows. |
| `orders` | `id` | Shared customer/product/order data linked from assignments. |
| `engineers` | `id` | People/hosts with role, department, and sub-departments. |
| `comments` | `id` | Comments linked to `assignments.id` via `assignment_id`. |
| `plants` | `id` | Department/site master records. |
| `active_plants` | `plant_id` | Active toggle per plant. |
| `options` | `(category, value)` | Configurable dropdown values and site-color metadata. |
| `custom_holidays` | `date` | Holidays, shutdowns, no-customer-audit rules, working-day overrides, and locked sites. |
| `activity` | `id` | Activity timeline records with action/entity/date/note/timestamp metadata. |
| `users` | `id` | Username, password hash/salt, display name, role. |
| `sessions` | `token_hash` | Server-side sessions referencing a user ID (logical relation; no FK declared in migration). |

Older names such as `appointments`, `qms_hosts`, `company_holidays`, and `activity_logs` are **not** current tables.

Read `migrations/` in numeric order. Later migrations add audit purpose/results/timestamps, options, users/sessions, holiday locks, site normalization, and legacy-column cleanup. **Never edit an already-applied migration**; add the next numbered file (after `0019`, for example `0020_...sql`) for forward changes.

### 5.2 API routes

The frontend calls same-origin routes from `src/api.ts`; `worker/index.ts` routes `/api/*`.

| Route family | Methods / purpose | Authorization |
|---|---|---|
| `/api/auth/*` | Session lookup, login, logout, registration, password reset. | Login/register/reset are public POST routes; session/logout use the session cookie; registration requires `REGISTRATION_CODE`. |
| `/api/state` | GET aggregate startup state. | Authenticated. |
| `/api/assignments` | GET/POST; item PUT/DELETE. | Authenticated. |
| `/api/orders`, `/api/engineers` | Read/create/update/delete master records as implemented. | Authenticated. |
| `/api/comments`, `/api/activity` | Create comments/activity; delete comments. | Authenticated. |
| `/api/options` | Create/delete option; reorder route uses PUT. | Authenticated. |
| `/api/holidays` | GET/POST/DELETE; bulk delete and year reset routes. | Authenticated. |
| `/api/plants` | Read/update active state and related master actions. | Authenticated. |

Persistence flow: **UI action → client state/API helper → same-origin Worker handler → D1 prepared statement → activity event where implemented → refreshed UI state**. Check the specific handler before assuming every mutation has identical validation or logging. Use `DB.prepare(...).bind(...)` for request values; never concatenate user input into SQL.

## 6. Business rules

### 6.1 Sites and appointment data

- The seven primary sites are `UTL1`, `UTL2`, `UTL2A`, `UTL2B`, `UTL3`, `UTL3A`, and `UTL3T`. Use `normalizeSite()` / `normalizeSites()` for legacy values.
- CS (Customer Audit) and IA (Internal Audit) have different required fields. Check `isAppointmentFormIncomplete()` and `getMissingFields()` in `src/types.ts` before changing validation.
- A multi-day appointment is usually several `assignments` rows linked by `seriesId` / `groupId`. Editing or deleting must handle single-day and whole-series scope.
- Some multi-value dropdown fields store values with ` / `; preserve compatibility with single-value legacy data.
- An optimistic UI update does not prove that D1 persisted the write. Check save warnings, Network responses, Worker logs, and the database.

### 6.2 Derived status and color

| Derived state | Color | Rule summary |
|---|---|---|
| Incomplete Data | Red | Required data is incomplete. |
| New Data | Purple | Complete data within the new-record age window. |
| Updated Data | Blue | Recently edited complete data, prioritized by resolver logic. |
| Pending Result | Amber | Past appointment whose result is still pending after the age threshold. |
| Complete Data | Green | Complete data outside the new/updated/pending conditions. |

Status is derived by `resolveAuditStatus()` and related helpers in `src/types.ts`. Card background uses a soft status tint; the left strip is the **site** color, configurable through `options`. Keep legend, Schedule, Table, compact/mobile cards, and documentation consistent. Treat the resolver code as authoritative when a card looks wrong.

### 6.3 Calendar restrictions

Rules live in `custom_holidays` and are interpreted in `src/holidays.ts`:

- **Public Holiday:** blocks CS and IA for the day.
- **No Customer Audits:** blocks CS; IA remains allowed.
- **Shutdown Plant:** blocks CS; IA is allowed only for sites not locked by that rule.
- **Working Day:** overrides a built-in holiday so scheduling is allowed.

Holiday administration changes the rule record; it does not convert existing appointments into holiday records. This build has no Excel/CSV holiday import in the UI. XLSX export follows the currently filtered Table view.

## 7. Making changes

### 7.1 Adjust an existing screen

1. Locate the screen in `src/App.tsx` and identify the rendering component.
2. Check which `VM` props and callbacks it uses, and where those callbacks are declared in `useScheduler()`.
3. Change markup/interaction in the component; state/actions in the hook; shared rules in domain helpers.
4. Check desktop and narrow layouts, loading/empty/error states, keyboard/focus behavior, and cursor feedback.

### 7.2 Add a field to an appointment

Work vertically through every layer:

1. Add the field and meaning to `Assignment` / `CreateDraft` / `EditDraft` in `src/types.ts`.
2. Add defaults and hydration in `src/data.ts` and `src/useScheduler.ts`.
3. Add the control in `AppointmentFormFields.tsx` for both CS and IA and for create and edit.
4. Add validation/normalization in the shared domain layer and decide whether missing data changes the incomplete status.
5. Add serialization/deserialization in `src/api.ts` and `worker/index.ts`.
6. Add a new SQL migration with the next available number; test it against local D1 with existing data.
7. Propagate the field to card/detail, filters, Table, Summary/export, and History where relevant.
8. Update user and developer documentation if the workflow or data contract changes.

Do not add a form field without updating the API and database. Do not rewrite an old migration or make old rows unreadable when the new field is empty.

### 7.3 Add an API endpoint

1. Define request/response types and add the client method in `src/api.ts`.
2. Add the route in `handleApi()` in `worker/index.ts`, checking method, payload, session, ownership/authorization, and errors.
3. Use prepared statements with bound values.
4. If the schema changes, add a new migration and test locally first.

### 7.4 Change status colors

- Status conditions and `STATUS_COLOR_MAP` belong in `src/types.ts`.
- Card tint/layout helpers belong in `src/useScheduler.ts`.
- The left strip represents the site, not the audit status.
- Update Schedule, Table, compact/mobile cards, legends, and docs together.

### 7.5 Change holidays or Excel export

- For holidays, update Manage/`HolidaysPanel.tsx`, `src/holidays.ts`, create/edit validation in `useScheduler.ts`, and the Worker/D1 `custom_holidays` handler together.
- For export, work in `TableView.tsx` and `SummaryDashboard.tsx`. XLSX packages are loaded lazily. Verify the current filters, year range, site count, column order, and that the downloaded file opens correctly.

## 8. Validation, migrations, and release

### 8.1 Before submitting work

```bash
npm run lint
npm run build
```

Then manually verify the affected area on local Worker + D1:

- Login, refresh, logout, and session behavior if auth changed.
- Create/edit/delete CS and IA appointments.
- Required fields, incomplete drafts, multi-day/series behavior, and holiday restrictions.
- QMS hosts/engineers, filters, Schedule/Table consistency, Summary, History, and exports as affected.
- Network/Console responses and that data survives reload in local D1.

Describe changed files, affected rules, any new migration, validation steps, and residual risks in the change/PR. Do not attach secrets or production customer data.

### 8.2 Migration and release flow

1. Use the next migration number and a descriptive filename; write SQL that tolerates existing data.
2. Apply with `npm run migrate:local`, inspect data before/after, and exercise CRUD on `npm run dev:worker`.
3. Get code review and approval from QA/Data Owner for schema changes.
4. Keep remote migration separate from code deployment. Apply remote changes with `npm run migrate:remote` only in the approved change window, after backup.
5. IT operator confirms the Cloudflare account/Worker target and runs `npm run deploy`.
6. Verify Worker logs, login, `/api/state`, save flows, holiday behavior, Table filters/export, and History after deployment. Record commit/version and results.
7. On failure, stop data changes and follow the handover rollback/recovery procedure. Roll back Worker code and handle D1 with a forward fix or restore **separately**; rolling back JavaScript does not reverse a migration.

No staging environment is declared in `wrangler.toml`. Local testing is not staging, and production D1 must not be used for experiments.

## 9. Security and data boundaries

- Non-public API routes require a valid session. Authentication uses the HttpOnly `qa_session` cookie and server-side token hashes in `sessions`; 12 hours by default, 30 days with Remember Me.
- The browser does not store the production server session token in localStorage. The Vite-only fallback uses browser storage to emulate users and must not be treated as production authentication.
- Passwords are hashed with per-user salt in Worker auth handlers; password reset removes that user's server sessions.
- Public registration requires `REGISTRATION_CODE`, stored as a Cloudflare secret. Never commit it or ship it in the browser bundle.
- An API route authenticates sessions; a hidden UI tab is not an authorization rule. Confirm server-side checks before relying on role-based access.
- The Worker rejects cross-origin requests using Origin and Fetch Metadata checks. Re-check behavior when changing origins or proxy topology.
- Outstanding IT review items include server-side role enforcement, account lifecycle/registration handling, password strength/storage, and the `calendar_qa_snapshot` localStorage data that is not cleared on sign-out in the current code.
- Do not log credentials, cookies, session tokens, registration codes, or unnecessary customer data.

## 10. Troubleshooting

| Symptom | Check / fix |
|---|---|
| Page opens but data is empty or stale | Confirm `npm run dev` vs `npm run dev:worker`; Vite-only does not use Worker/D1 like production. |
| Login succeeds but API returns 401 | Check session cookie, origin, expiration, Worker session lookup, and system clock. |
| Save succeeds visually but data disappears after reload | Check save warning banner, Network response, Worker logs, and local D1; optimistic UI is not proof of persistence. |
| Dropdown has no options or stale values | Check dynamic option derivation and assignments still using old values; localStorage snapshot is not authoritative after API load. |
| Cannot schedule on a date or some sites are blocked | Open Manage → Holidays and inspect the rule; also check existing assignment conflicts and date validation. |
| Card status color is unexpected | Inspect `resolveAuditStatus()`, required fields, created/updated timestamps, appointment date, result fields, and the D1 payload. |
| Holiday import is missing or errors | Holiday CSV/XLSX import is not in this build. Add/edit through Manage → Holidays or `/api/holidays`; do not bulk-edit production D1 without a reviewed plan and backup. |
| Worker reports missing D1 binding, migration, or table | Verify `DB` binding, database name/ID, migration status, and ordered migrations on the correct Wrangler environment. |
| XLSX export does not download | Allow downloads for the app origin, check the browser download panel, reduce filters, and inspect console/XLSX code. Export follows the filtered Table view. |
| TypeScript build fails | Read the first diagnostic from `npm run build`; align domain types, `VM` inference, and API payloads. |
| Static page loads but API data fails | Inspect `/api/state`, session status, Worker logs, and D1 binding; 401 means auth/session, 5xx suggests Worker/database errors. |

## 11. Code-reading map

| To understand or change | Start with |
|---|---|
| App rendering and navigation | `src/App.tsx`, `src/components/Header.tsx` |
| Initial state, login, hydration | `src/data.ts`, `src/useScheduler.ts`, `src/utils/authClient.ts` |
| Create/edit/delete appointment | `AppointmentFormFields.tsx`, `CreateModal.tsx`, `EditModal.tsx`, `EditScopeModal.tsx`, `useScheduler.ts`, `api.ts`, `worker/index.ts` |
| Holiday rules | `src/holidays.ts`, `HolidaysPanel.tsx`, `Admin.tsx`, `useScheduler.ts`, `worker/index.ts` |
| Status and site colors | `src/types.ts`, `src/useScheduler.ts`, `Schedule.tsx`, `TableView.tsx` |
| Excel export | `TableView.tsx`, `SummaryDashboard.tsx` |
| D1 schema | `migrations/` in numeric order |
| Production operations and ownership | [IT Engineering Handover](./HANDOVER.md) |

## 12. Related documentation

- [Bilingual architecture & developer guide (HTML)](./developer-guide.html)
- [Thai developer guide (Markdown)](./developer-guide-th.md)
- [Thai developer workflow](./Developer-workflows.md) and [illustrated HTML](./Developer-workflows.html)
- [Bilingual user manual](./User-manual.md)
- [Thai user workflows](./User-workflows.md)
- [IT engineering handover](./HANDOVER.md)
- [Documentation index](./index.md)

**Revision:** 2026-11-27 · Compiled from the checked-in HTML developer guide, Thai developer workflow, IT handover, and current repository configuration. Live Cloudflare deployment settings and operational ownership were not independently verified.
