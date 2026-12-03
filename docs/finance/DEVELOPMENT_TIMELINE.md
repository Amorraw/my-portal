# Development Timeline — Canadian Personal Finance App

A chronological record of how the **My_PersFin_App** project evolved from its
first commit (March 6, 2026) to its current state (September 23, 2026), based
on the project's Git history (129 commits before the Sep 24 cleanup, 124 after). The work spans roughly 6.5 months
across 19 development phases (0–18).

**Tech stack (current):** React 19 + TypeScript + Vite (web), Node.js +
Express 5 + TypeScript + MongoDB/Mongoose (server), Python + FastAPI/uvicorn
(ML microservice), Passport.js session auth, Recharts, deployed to Render
(two services: app + ML).

> **Reading guide.** Phases 0–8 (Mar–Jun) cover building the app and getting it
> deployed and hardened. Phases 9–14 (Jun–Sep) cover what happened *after* it
> was "done": wiring features to shared live data, a correctness audit that
> found the same class of bug several times, a navigation and visual redesign,
> a public site with an admin area, resilience fixes, and a final
> evaluation-driven hardening pass, closed by a repository privacy cleanup.
>
> **About the commit hashes.** History was rewritten on Sep 24, 2026 (Phase 15),
> so every hash in this document refers to the rewritten history. A few commits
> that touched only generated or ignored files (build output, logs) were dropped
> as empty and are marked as such rather than given a hash.

---

## Timeline Overview

| Phase | Date(s) | Theme | Key Commits |
|---|---|---|---|
| 0 | Mar 6–7, 2026 | Project bootstrap & CSV import | `e88bb2e9`, `aefffa3a` |
| 1 | Mar 15–Apr 30, 2026 | Core financial features | `cbe4b116`, `a6efe08d`, `6a9683b5` |
| 2 | May 1, 2026 | UI/UX overhaul & navigation | `930186e5`, `e5860242`, `e156e75d`, `062ad158` |
| 3 | May 2–3, 2026 | AI/ML insights & demo data | `6be13565`, `ef182655`, `09e323ac`, `08916d37` |
| 4 | May 7, 2026 | CSS consistency, PDF import, first Render deploy | `0af24bec` → `13129e47` (12 commits) |
| 5 | May 10, 2026 | Data integrity & registered account tracking | `e3605200`, `1e5f3562` |
| 6 | May 17, 2026 | Demo profile overhaul & bug squashing | `f979fc31` → `11cfe0b2` |
| 7 | Jun 8, 2026 | ML model improvements, refactor & testing | `01bcc858` → `90ed4d26` (7 commits) |
| 8 | Jun 9, 2026 | Production hardening & security review | `19873073` → `083f9437` (12 commits) |
| 9 | Jun 12 – Aug 10, 2026 | Docs, shared live data & Path Forward | `6acd5e92`, `daa1950c`, `e8f7b37c` |
| 10 | Sep 19, 2026 | Correctness audit (changes #1–#11) | `ae805323` → `6eefb6c0` |
| 11 | Sep 19–22, 2026 | Guided navigation & visual redesign | `e71e71ea`, `d97d08ed`, `f9a8469d` |
| 12 | Sep 22, 2026 | Public site, admin role & contact form | `59166d94`, `97e3def0`, `086c5c52` |
| 13 | Sep 23, 2026 | Resilience & net-worth fixes | `a741a16f`, `52c69af7`, `4b5e1be6` |
| 14 | Sep 23, 2026 | Evaluation-driven hardening | `cf751111`, `fe28d946`, `019be07e`, `448843b8`, `19cfa5a2` |
| 15 | Sep 24, 2026 | Repository privacy cleanup & history rewrite | (all hashes changed) |
| 16 | Sep 24, 2026 | Admin portal polish & contact-form fix | `20a7bf3`, `dd211c4`, `83c827c`, `531947a` |
| 17 | Sep 24, 2026 | Admin account controls & login hardening | `87650bb`, `a008e13`, `45a74c5`, `96b7c8e` |
| 18 | Sep 24, 2026 | Contact inbox redesign | `f235387`, `45460f3` |
| 19 | Sep 24, 2026 | Mandatory names & province | `d2a1ccb`, `695f946`, `17d24a2` |
| 20 | Sep 25, 2026 | Admin list polish & scroll fix | `bcc6b7c`, `14722a8`, `964d10f`, `39cbefa` |
| 21 | Sep 27, 2026 | Investment projection windows | `f18af72`, `09e5719`, `6f7bdd7` |
| 22 | Sep 27, 2026 | Logout redirect race | `a9cc9e7`, `7bb2d9a` |
| 23 | Sep 27, 2026 | Rebalancing tax-note class collision | `66b6244`, `17d184c` |
| 24 | Sep 27, 2026 | Landing page: collapsible carousel, reloadable brand | `710c4ea`, `f0484f4` |
| 25 | Sep 27, 2026 | Notification badge didn't clear | `473c106`, `d7d0570` |
| 26 | Oct 8, 2026 | Canadian tax-rule corrections | `59068e6`, `5254fa5` |
| 27 | Oct 18–20, 2026 | Desktop app brought up to date | `7beca2b`, `dec8128`, `589a4e9`, `dc73b5a`, `b7bf855` |
| 28 | Oct 20, 2026 | Analytics roadmap: 14 features, 6 bug fixes | `df87b7f` → `9e76fa7` (16 commits) |

---

## Phase 0 — Project Bootstrap & CSV Import (Mar 6–7, 2026)

**What happened**
- `e88bb2e9` — *First Commit of Enhanced Starter Code.* Initial scaffold:
  Express/TypeScript server, React/Vite frontend, MongoDB models, session
  auth, base routes for accounts, transactions, budgets, debts, analytics.
- `aefffa3a` — *Implemented CSV file upload*, except credit-card statement
  formats. Added auto-categorization logic for imported transactions.

**Issues & lessons**
- The initial commit included the entire `node_modules` tree (13,042 files),
  which would later force a large history clean-up (see Phase 8). **Lesson:**
  set up `.gitignore` *before* the first commit, not after.
- Credit-card statement CSVs were deferred because their column layouts
  differ significantly from chequing/savings exports — an early sign that
  bank-statement parsing would need a flexible, format-detecting importer
  rather than a single fixed schema.

---

## Phase 1 — Core Financial Features (Mar 15 – Apr 30, 2026)

**What happened**
- `cbe4b116` (Mar 15) — Implemented Debt management, Budget management,
  Investment tracking, Tax Strategy, and Financial Planning modules (93 files,
  ~28K lines). This was the single largest "feature batch" commit of the
  early project.
- `a6efe08d` (Apr 26) — Further financial implementation/refinement (804
  lines).
- `6a9683b5` (Apr 30) — Added "Forgot Password" / "Logout" flows and other
  account-related enhancements.

**Issues & lessons**
- A 6-week gap between `cbe4b116` and `a6efe08d` suggests the financial
  domain logic (avalanche/snowball debt payoff, tax strategy calculations)
  required significant design/research time before implementation could
  continue — Canadian-specific tax rules (RRSP/TFSA/FHSA, etc.) are not
  "standard" finance-app boilerplate and needed careful modeling.
- Bundling five major feature areas (Debt, Budget, Investment, Tax, Planning)
  into one commit made it hard to isolate regressions later. **Lesson carried
  forward:** later phases still tend toward large multi-feature commits, but
  the project increasingly relies on small, targeted fix commits once issues
  surface (see Phases 4, 6, 8).

---

## Phase 2 — UI/UX Overhaul & Navigation (May 1, 2026)

**What happened** — four commits on a single day, evolving the UI rapidly:
- `930186e5` — Implemented display styles for several features, added
  "Forgot Password" UI/functions, and reworked header content/placement.
- `e5860242` — Reorganized pages into financially-meaningful groupings and
  added a collapsible left sidebar (collapsed by default).
- `e156e75d` — Added graphs, charts, and visual summary cards across groups
  and dashboards (Recharts-based).
- `062ad158` — "Phase A": predictive/analytic forecasting features that do
  **not** rely on ML (rule-based projections), laying groundwork before the
  ML insights phase.

**Issues & lessons**
- `930186e5` touched 376 files and added ~278K lines — almost certainly
  another instance of build artifacts or `node_modules` changes being swept
  into a feature commit, reinforcing the need for the later `.gitignore`
  clean-up.
- Doing navigation restructuring (`e5860242`) *before* finishing chart/visual
  work (`e156e75d`) on the same day shows an iterative "structure first, then
  populate" approach — grouping pages first made it easier to decide where
  new dashboards/charts belonged.
- Building non-ML predictive features first (`062ad158`) gave the app a
  working forecasting baseline that the ML phase could later be compared
  against / fall back to.

---

## Phase 3 — AI/ML Insights & Demo Data (May 2–3, 2026)

**What happened**
- `6be13565` — Implemented the AI/ML Insights module (introduced the
  Python ML microservice referenced later in `render.yaml`/`python-ml`).
- `ef182655` — Added "Everyday Accounts" setup under the Accounts tab.
- `09e323ac` — Built a demo-data population feature generating **10 distinct
  Canadian personal-finance profiles** (e.g., young professional, family,
  retiree-type archetypes) for demo/testing purposes.
- `08916d37` — Added automatic detection/reload of transactions and
  detection of debts, bills, recurring charges, etc., surfaced via a
  dashboard "Run All Analysis" button.

**Issues & lessons**
- Introducing a separate Python ML service alongside the Node/Express API
  established a **two-service architecture** early — a decision that later
  required its own deployment config, CORS rules, and a "trailing slash"
  routing fix (Phase 8).
- Creating 10 hand-built demo profiles was valuable for showcasing the app,
  but it created a maintenance burden: every later schema change (new
  account types, FHSA/RESP/TFSA pages, 3-year history, etc.) had to be
  re-applied to all profiles. This complexity is exactly what Phase 6 later
  collapsed down to a single demo account.
- "Run All Analysis" centralizing recurring/debt/bill detection into one
  action was a good UX simplification, but it also meant analysis bugs would
  now surface app-wide from a single entry point — increasing the blast
  radius of any detection-logic bug (relevant to the NaN issues fixed later).

---

## Phase 4 — CSS Consistency, PDF Import & First Render Deploy (May 7, 2026)

**What happened** — 13 commits on one day; this was the first attempt to get
the app **deployed to Render**.

- `0af24bec` — Worked toward a consistent overall CSS theme; began PDF
  upload support and fixed account/transaction reading correctness (952
  files, ~309K lines — again indicates repository bloat from build output).
- `57b53f1f` — Added Render deployment config (`render.yaml`).
- `6e3d296f` → `13129e47` (11 commits) — A rapid-fire sequence of build and
  runtime fixes required to get the app actually running on Render:
  - `6e3d296f` — Render's build needed devDependencies installed for
    `tsc`/`vite` compilation.
  - `116f044b` — Multiple TypeScript build errors: disabled
    `noUnusedLocals`/`noUnusedParameters`, fixed Recharts v3 `Formatter`
    types (`v`/`name` now allow `undefined`), fixed chart data prop types,
    added a missing `EmployerPensionMonthly` field, removed a `RadialBar`
    `data` prop that no longer exists in Recharts v3.
  - `fd141101`, `92cf5866`, `fcddbd07` — More chart-data type casts
    (`ComparisonBarChart`, Dashboard chart data, eventually a double
    `as unknown as` cast) to satisfy strict TS on Render's build.
  - `f0f7ee9d` — Fixed an `ObjectId`/`string` type mismatch in
    `clearDemoUsers`.
  - `f5268775` — **Express 5** upgraded `path-to-regexp` to v8, breaking the
    SPA catch-all route (`*` → `/{*splat}`).
  - `3bc4ee7e` — Static files were returning 500s because they were
    registered *after* the error handler; reordered middleware to
    `static → CORS → session/passport → API routes → SPA fallback → error
    handler`.
  - `af5701d8` — `fetch()` with `credentials: include` sends an `Origin`
    header even for same-origin requests; allowed the app's own Render URL
    in CORS via `RENDER_EXTERNAL_URL`.
  - `bf973182`, `13129e47` — Added a temporary `/api/setup/seed-demo`
    endpoint to populate demo users directly in MongoDB Atlas; had to fix it
    because `main()` was auto-executing on dynamic import (disconnecting
    Mongoose and killing the live server) and `PROFILES` wasn't exported.

**Issues & lessons** (the most concentrated debugging session of the
project)
- **Local dev ≠ production build.** Most of these 11 fix commits stem from
  the gap between a working `vite dev`/`ts-node` setup and a strict
  production `tsc` + `vite build`. Library major-version differences
  (Recharts v3, Express 5) only surfaced under the production build/runtime.
- **Library upgrades have hidden breaking changes.** Recharts v3 changed
  `Formatter` typings and removed `RadialBar`'s `data` prop; Express 5
  changed wildcard route syntax via `path-to-regexp` v8. Both required
  source-level fixes, not just config tweaks.
- **Middleware ordering matters in Express.** Static file serving must
  precede session/error-handling middleware, or unrelated session-store
  issues cascade into 500s on completely static assets.
- **CORS + same-origin cookies is subtle.** `credentials: 'include'` sends
  `Origin` even for same-origin calls, so the deployed app must allow-list
  *its own* URL — solved cleanly using Render's auto-injected
  `RENDER_EXTERNAL_URL`.
- **One-off seed/admin endpoints are dangerous if not guarded.** The seed
  endpoint's module had a top-level `main()` that ran `mongoose.disconnect()`
  on *any* import — including being imported by the running server —
  killing the DB connection. **Lesson:** scripts meant to run standalone must
  guard their entry point (`if (require.main === module)`), especially if a
  route handler might dynamically import them.
- This phase's commit messages explicitly flag `Co-Authored-By: Claude
  Sonnet 4.6`, marking the point where AI-assisted debugging became a
  routine part of the workflow for build/deploy issues.

---

## Phase 5 — Data Integrity & Registered Account Tracking (May 10, 2026)

**What happened**
- `e3605200` — Fixed data-propagation bugs throughout the app; standardized
  amount rendering to red/green with explicit +/− signs; added new
  investment/tax tracking pages: **FHSA, RESP, TFSA, and RRSP** trackers
  under their appropriate categories (35 files, ~3.2K lines).
- `1e5f3562` — Fixed a TypeScript error in `RESPTracker` by widening a
  `planType` string literal to a union type for the Render build.

**Issues & lessons**
- Adding four new Canadian-specific account/tax tracking pages (FHSA, RESP,
  TFSA, RRSP) in one pass shows the financial domain model maturing toward
  full Canadian tax-advantaged account coverage — a key differentiator for a
  "Canadian" personal finance app vs. generic templates.
- The recurring pattern of "feature commit → immediately followed by a
  narrow TS-build-fix commit" (seen again here with `1e5f3562`) suggests
  Render's stricter TS compilation continued to catch issues that local dev
  didn't. **Lesson reinforced:** run the production `tsc` build locally
  before pushing, to catch literal-type/union issues earlier.

---

## Phase 6 — Demo Profile Overhaul & Bug Squashing (May 17, 2026)

**What happened** — 9 commits on one day, consolidating and debugging the
demo system and several UI rendering issues:
- `f979fc31` — Extended seed history from 24 to 36 months (3 years) for all
  10 demo profiles; added `DemoSnapshot` model + `demoProfileIndex` on
  `User`; new endpoints `/api/demo/activate`, `/regenerate`, `/reset`,
  `/clear` letting **any logged-in user** load/reset a demo financial
  profile; added a red "DEMO ONLY" header bar.
- `a0055f9e` — Simplified demo login down to a **single shared account**
  (`user_test@demo.com` / `Demo1234!`), replacing the 10 separate demo
  logins; cleaned up legacy `user_test1-10` accounts.
- *(commit dropped in the Sep 24 cleanup)* — a 23-file batch that touched only generated or ignored files.
- `1366e40a` — Fixed a Recharts v3 `ResponsiveContainer` bug where it
  reports `width(-1)/height(-1)` inside flex parents without
  `min-width: 0`; wrapped every `ResponsiveContainer` app-wide in a
  `{ width: '100%', minWidth: 0 }` div; fixed `MiniSparkline` similarly.
- Card-layout fixes *(the commit itself only touched generated files and was dropped in the cleanup)*.
- Seeding for the new `user_test@demo.com` credentials *(commit dropped in the cleanup)*.
- `5ee38516` — Fixed a **`$NaN`** display bug: `netWorthTrend` was returning
  an array of snapshots instead of a scalar delta (JS coerces a multi-element
  array to `NaN`). Fixed to compute `newest - previous`; added `isFinite`
  guards to all four `ChartTheme` formatters (`fmtCAD`, `fmtMoney`,
  `fmtCADShort`, `fmtPct`) plus `.toFixed()` calls for savings rate, debt
  ratio, and emergency-fund months.
- Fixed remaining NaN-value renderings app-wide *(hash unavailable after the cleanup)*.
- `382cc159` — Reworked the Accounts page to a fixed 6-column card grid
  (1280px container, responsive breakpoints at 1100/768/480px), shortening
  the "Delete" button to "Del" to avoid overflow.
- `11cfe0b2` — Fixed Passport's `deserializeUser`: when a
  session held a stale user ID no longer in the DB, calling
  `done(null, undefined)` threw "Failed to deserialize user out of session";
  changed to `done(null, false)` so Passport silently clears the session
  instead of erroring.

**Issues & lessons**
- **Demo-data complexity reduction.** Maintaining 10 separate demo profiles
  (introduced in Phase 3) became unsustainable; consolidating to one
  account with a "load any profile" mechanism (`/api/demo/activate`)
  preserved the showcase value while drastically cutting maintenance
  overhead. **Lesson:** prefer *one account, many loadable templates* over
  *many hardcoded accounts*.
- **`NaN` propagation is a systemic risk in financial UIs.** A single
  function returning the wrong shape (`array` vs `scalar`) silently became
  `$NaN` in the UI due to JS type coercion. The fix wasn't just the one bug —
  it was adding **`isFinite` guards to all shared formatters**, turning a
  one-off bug fix into a defensive app-wide invariant ("never display NaN to
  a user, ever").
- **Third-party chart libraries need defensive wrappers.** The Recharts
  `ResponsiveContainer` -1/-1 sizing bug inside flex layouts had to be fixed
  *everywhere* the component was used — a good case for a shared wrapper
  component going forward rather than per-page fixes.
- **Auth edge cases need explicit handling.** Stale session cookies pointing
  to deleted users are inevitable with a demo-reset feature (`/api/demo/clear`
  removes users that may still have active sessions). Passport's
  `done(null, false)` contract for "no such user" must be honored, not
  `undefined`.

---

## Phase 7 — ML Model Improvements, Refactor & Testing (Jun 8, 2026)

**What happened**
- `01bcc858` — ML/AI insight changes: adjusted financial input data, extended
  prediction horizon, improved the underlying model and its plotting/output
  for usefulness (net **-6,737 lines**, i.e., significant simplification/
  cleanup of the ML pipeline).
- Added ML service log files *(commit dropped in the cleanup; the logs were later untracked)*.
- `4311d52f` — Refactored code and commented out dead/experimental code
  (117 files).
- Committed staged changes (752 lines, 2 files) *(commit dropped in the cleanup)*.
- `e6a54bee` — Merged branch `feature/refrag` into `main`.
- `61a4fb19` — Implemented unit testing: **Jest + ts-jest** for the server
  (with a mock DB) and **Vitest** for the web frontend.
- `90ed4d26` — Merged branch `feature/implement_test_code` into `main`.

**Issues & lessons**
- This is the first phase to use **feature branches and merge commits**
  (`feature/refrag`, `feature/implement_test_code`), marking a shift from
  direct-to-`main` commits toward a slightly more structured workflow as the
  codebase matured.
- Reducing the ML insight code by ~6,700 lines while *improving* prediction
  length and model quality suggests the original ML implementation was
  over-engineered or contained significant dead code — **simplifying often
  improves both maintainability and output quality simultaneously.**
- Introducing a test suite (Jest/ts-jest + Vitest) this late (after ~50
  commits) meant tests were retrofitted onto an already-large codebase rather
  than grown alongside it. A mock-DB approach for server tests was chosen to
  avoid requiring a live MongoDB instance in CI — a sensible call but one
  that needs the mocks kept in sync with real schema changes going forward.
- `61a4fb19`/`90ed4d26` both show **9,030 files changed / ~937K insertions**,
  almost certainly `node_modules` again — directly motivating the `.gitignore`
  clean-up that follows immediately in Phase 8.

---

## Phase 8 — Production Hardening & Security Review (Jun 9, 2026)

**What happened** — 12 commits, the final push to production-readiness:
- `19873073` — Added root `.gitignore` to stop committing
  `.env`/`node_modules`/logs; **removed `server/.env` from git tracking**
  (kept locally, never pushed again); fixed `render.yaml` env-var names
  (code read `SMTP_*` but `render.yaml` had `EMAIL_USER`/`EMAIL_PASS`); split
  config into non-secret static values vs. `sync: false` secrets
  (SMTP, Plaid).
- `34b908ab` — Prepared additional online parameters and general deployment
  readiness troubleshooting.
- `7821299f` — Removed a dead `noUnusedLocals` TS flag line causing
  declared-but-unused binding errors.
- `bdccf756` — Excluded the test directory from the production `tsc` build.
- `e7af3b38` — Fixed an ML service **trailing-slash routing** issue.
- `dfbc2ac8` — First round of production-review fixes (**851 files / -288K
  lines** — the big history clean-up from removing tracked
  `node_modules`/build artifacts).
- `fd728c9d` — Second round of production-review fixes.
- `e69baeb5`, `87dfaf24` — Extensive troubleshooting of the **PDF upload →
  "Preview Transactions"** flow specifically for **TD Canada Trust** bank
  statement PDFs, following an earlier PDF-parsing library upgrade.
- `8cd9a2f6` — Added an **Edit button** to the "Preview Transactions" list so
  users can correct parsed transactions before import.
- `92dd819b` — Pass over responsive-design CSS for all common screens.
- `083f9437` (final commit) — **Cybersecurity and threat-vulnerability
  remediation:**
  - Added `express-rate-limit` (rate limiting on sensitive endpoints).
  - Added `server/src/utils/crypto.ts` and
    `server/src/scripts/encryptPlaidTokens.ts` — encrypting stored Plaid
    access tokens at rest.
  - Hardened `auth.ts` (61-line change), `passport.ts`, `User.ts`,
    `BankConnection.ts`, `plaid.ts`, `import.ts`, `notifications.ts`,
    `recurring.ts`, `reports.ts`, `accountTypes.ts`.
  - Frontend tweaks to `Login.tsx`, `Reports.tsx`, `ResetPassword.tsx`
    (likely input validation / error-message hardening).

**Issues & lessons**
- **Secrets management was reactive, not proactive.** `.env` was tracked in
  git until `19873073` (commit #51 of 58) — a real risk if the repo had a
  remote origin earlier. **Lesson:** `.gitignore` for secrets/build output
  must be the *first* commit of any project, not a late clean-up.
- **Config drift between code and infrastructure.** `render.yaml` had used
  `EMAIL_USER`/`EMAIL_PASS` while the code read `SMTP_*` — a mismatch that
  would only fail at runtime in production, not at build time. **Lesson:**
  env-var names should be defined once (e.g., a shared schema/zod config
  validator) and referenced by both app code and IaC.
- **Repository bloat compounds.** By Phase 8 the repo had accumulated
  multiple full `node_modules` commits (Phases 0, 2, 4, 7). The `dfbc2ac8`
  clean-up removing ~288K lines shows how expensive it is to retrofit a
  `.gitignore` after the fact (history remains bloated even if `HEAD` is
  clean, unless history is rewritten).
- **Real-world PDF parsing is hard and bank-specific.** Two dedicated
  commits were needed just for **TD Canada Trust** PDF statements after a
  PDF-parsing library upgrade — a reminder that "PDF import" really means
  "many small per-bank parsers," and an Edit step in "Preview Transactions"
  is essential as a safety net for parser mistakes.
- **Security review as a final gate.** Rate limiting and encryption-at-rest
  for Plaid tokens were added only in the *last* commit. This worked here
  because the app hadn't gone live with real user data yet, but for any app
  handling real financial credentials, **encryption-at-rest and rate
  limiting should be part of the initial auth/integration design**, not a
  pre-launch checklist item.
- Ending the project on a security-hardening commit is a strong practice —
  it signals the codebase was treated as "launch candidate" by the final
  commit, not just "feature complete."

---

## Phase 9 — Docs, Shared Live Data & Path Forward (Jun 12 – Aug 10, 2026)

**What happened**
- `21e92153`, `870ee222` (Jun 12–17) — Added this devlog and a `USER_GUIDE.md`.
- `6acd5e92` (Aug 9) — Introduced a shared `FinancialDataContext` so the
  Dashboard, Net Worth, Debt Optimization, Investment Recommendations, Goals
  and Insurance pages read one live net-worth / cash-flow / debt source
  instead of each fetching their own. Demo seeding grew to a configurable
  1/3/5/7-year history covering every feature, and ML forecasts gained a
  data-adequacy gate plus a Monte Carlo 25th–75th percentile band.
- `41a81f8d`, `0a8e9051` (Aug 9) — Reconciled a diverged fork across 15
  shared files and merged it back.
- `daa1950c` (Aug 10) — **Path Forward**: a financial-health tier
  (Crisis → Thriving) and a month-by-month recovery simulator with three
  paths (current trajectory, rule-based plan, aggressive plan).
- `e8f7b37c`, `7afb0379` (Aug 10) — Production hardening: the in-memory
  MongoDB fallback and local-Mongo candidate are now skipped in production so
  a bad `MONGO_URI` fails loudly instead of silently running on data that
  vanishes at restart; `ML_SERVICE_URL` trailing slashes are stripped;
  `SETUP_SECRET` and `ENCRYPTION_KEY` documented in `render.yaml`.

**Issues & lessons**
- **`debtOptimizer` produced `NaN` against live data.** Spreading a Mongoose
  document (`{...doc}`) doesn't copy its schema fields, so unit tests on plain
  objects passed while real documents broke. Convert with `.toObject()` /
  `.lean()` at the boundary.
- **First recurrence of the double-count bug.** `calcNetWorth()` counted debt
  twice for any liability that existed as both an `Account` and a linked
  `Debt` (every demo profile). This is the first of three appearances of the
  same class of bug — see Phases 10 and 13.
- **A dev-only fallback is a production hazard.** The embedded database was
  added to make the sandbox work and had no environment guard; a misconfigured
  production URI would have degraded silently to ephemeral storage.

---

## Phase 10 — Correctness Audit (Sep 19, 2026)

Eleven small, focused changes, originally reviewed as pull requests #1–#11.
Each was written up with the observed symptom, the root cause and the
regression test, and that write-up is preserved in the commit message. The
`(#N)` markers below match the commit titles; the pull-request pages
themselves did not survive the repository being recreated in Phase 15.
Highlights:

- `ae805323` (#1) — **Deep links bounced to the Dashboard.** The router
  ignored the auth `loading` flag, so on a hard load `/goals` redirected to
  `/login` before the session check finished, then to `/`. Fixed with a
  loading state, a preserved `state.from`, and `authRedirect.ts`, which
  refuses auth-only and off-site redirect targets.
- `a5797ad6` (#2) — Signed balances derived from the *amount*, not the account
  type (an overdrawn account rendered as `+-$2,700`).
- `d63d3718` (#3) — The Accounts page reported **$635,009 of liabilities where
  Net Worth reported $317,504** for the same data — each debt counted twice
  (second appearance of the double-count bug). Fixed by sharing one matching
  rule between server and client.
- `d6f7a151` (#6) and `43ff18e6` (#7) — A shared snapshot went stale, and the
  *real* cause was server-side: `Account.balance` is a cache, the seeder
  wrote `0`, and only `GET /accounts` repaired it, so every other reader saw
  account assets missing. `utils/accountBalances.ts` is now the single source
  of truth and the seeder recalculates at the end of every bulk write.
- `1fe53b9c` (#10) — **Stopped leaking SMTP errors to users.** The global
  error handler returned `err.message` for 500s, so a failed mail login
  showed Gmail's rejection (naming the sending account) in the browser. 5xx
  responses now return a generic message and log the detail; forgot-password
  fails gracefully with a 503.
- `ee1f7427` (#9), `6eefb6c0` (#11) — The sidebar was reorganized from software
  domains into the financial *order of operations*, then merged from eleven
  stages into six sections.

**Issues & lessons**
- **A cached/derived value needs one owner.** The balance bug survived because
  five readers each trusted the cache and one route quietly repaired it.
- **Fix the cause, not the symptom.** #6 (client re-fetching) was correct but
  could never have fixed #7 (the server answering wrongly at the moment it
  was asked). Reproducing against the deployed app showed which was which.
- **Test payloads captured from the real API** (used in #3) catch shape
  mismatches that hand-written fixtures don't.

---

## Phase 11 — Guided Navigation & Visual Redesign (Sep 19–22, 2026)

**What happened**
- `e71e71ea` — Six section overview pages (`/guide/:sectionId`) with
  educational copy and per-page cards showing the user's own figures, plus a
  `PageNav` bar that walks the whole app in order and Cmd+K search entries.
- Emoji and symbol glyphs replaced with Lucide line icons (`5e0f65f1`,
  `97f63398`); sidebar sections became an accordion (`ec214d0a`); a day/night
  palette rebuilt around one brand colour (`f9a8469d`).
- `d97d08ed` — **Avalanche and snowball produced identical results.** The
  simulator gave the whole budget to array index 0 and never moved on to the
  next unpaid debt. Each month now pays every open debt its minimum, then rolls
  the surplus to the first unpaid debt in strategy order.
- `5498c42c` — Select All / Clear All and stale-result handling in Debt
  Optimization.

**Issues & lessons**
- A strategy comparison whose two arms give the same answer is a red flag that
  the arms aren't actually different code paths.
- Roughly twenty consecutive commits were colour and spacing tweaks. A design
  token file agreed up front would have collapsed most of them.

---

## Phase 12 — Public Site, Admin Role & Contact Form (Sep 22, 2026)

**What happened**
- `59166d94` — `User.role` (`user` / `admin`), settable only by a
  `make-admin` script (no signup path can grant it); `requireAdmin`
  middleware; an `/api/admin` router with a contact inbox and user/role
  management. The public contact form is protected by three self-hosted
  checks needing no third-party account: an **Altcha** proof-of-work widget, a
  honeypot field and a submission-timing check. The honeypot and timing checks
  fake a 200 so a bot learns nothing about which to defeat.
- `97e3def0`, `086c5c52` — Landing, About, Contact, Privacy and Terms pages
  with their own layout; the landing pitch is generated from the in-app
  section guides so it cannot drift from what the app does. `App.tsx` split
  into public / signed-out / admin / app surfaces.

**Issues & lessons**
- `altcha-lib`'s default export moved to a newer protocol incompatible with the
  classic API used here (fixed by importing `altcha-lib/v1`), and `ts-node`
  doesn't pick up an ambient `.d.ts` the way `tsc` does without
  `"ts-node": { "files": true }`. Both surfaced only by verifying end to end
  against a live, isolated database.
- Role escalation was designed out (no API sets `admin`) rather than guarded.

---

## Phase 13 — Resilience & Net-Worth Fixes (Sep 23, 2026)

**What happened**
- `a741a16f` — **Transient 429s from the ML service.** `persfin-ml` runs on
  Render's free plan and sleeps after 15 idle minutes. The Dashboard fired three
  ML requests at once; the first woke the service and the others hit Render's
  edge mid cold-start and got 429. `proxyML` now retries twice (3 s, 6 s), the
  real upstream status is forwarded instead of a generic 422, and the three
  calls run sequentially.
- `52c69af7` — **Negative net worth crashed "Run Smart Analysis".**
  `NetWorthSnapshot.totalAssets` had `min: 0`, but assets can legitimately be
  negative (an overdrawn chequing account with nothing to offset it). The
  resulting Mongoose `ValidationError` surfaced as an opaque 500. The invalid
  constraint was removed and `ValidationError` now maps to a 400 with a safe
  message.
- `4b5e1be6` — **Credit-card and line-of-credit debts vanished from the
  liability breakdown** (third appearance of the two-representations bug).
  Once a liability was tracked as a `Debt`, the breakdown still summed only
  untracked account balances, and the `Debt` model has no `line-of-credit` type
  so it was stored as `other`. On the demo profile the breakdown showed
  `$0` for both while `totalLiabilities` was `$37,709` — a $20,509 gap. Fixed
  by recovering the true category from the originating account.
- `47c05415` — Added a 7–10 minute video walkthrough script.

**Issues & lessons**
- **The same bug three times is a design signal, not bad luck.** Modelling a
  liability as both an `Account` and a `Debt` produced double-counting (Aug 10,
  Sep 19) and dropped categories (Sep 23). The durable fix is one
  representation or one shared reconciliation function, with a test asserting
  *the breakdown sums to the total*.
- **Free-tier infrastructure is part of the design.** Cold starts and edge
  rate-limits are normal weather, and callers should absorb them.
- **Environment incident:** the system drive filled to 0 bytes mid-session,
  which crashed the embedded MongoDB (`fassert` failure) and failed `npm`.
  Causes were leftover in-memory-Mongo data directories (~4 GB) and dev caches.
  `npm cache clean --force` does **not** clear npx's `_npx` cache (635 MB), which
  needs deleting separately.

---

## Phase 14 — Evaluation-Driven Hardening (Sep 23, 2026)

A structured review against six criteria (architecture, code quality, library
use, testing, devlog, deployment) produced a prioritized fix list. This phase
works through it.

**Dependencies**
- `npm audit`: server 11 → 0 and web 2 → 0 production vulnerabilities,
  including `csv-parse`, whose advisory concerned the `columns` option the
  upload route uses on user-supplied files.
- Removed `react-router-dom` and `recharts`, which the server never imported.
- **`npm audit fix` broke the build.** It bumped Mongoose 9.2.4 → 9.10.2, whose
  stricter query-filter typings failed `tsc` in six places (the original tree
  compiled). Mongoose 9.2.4 itself carried a prototype-pollution advisory, so
  pinning back wasn't an option; it was moved to the lowest patched release
  (9.7.2) and the six call sites got proper types (`IAccount["type"][]`,
  `ContactMessageStatus`, typed seed casts). Lesson: run `tsc` immediately
  after `npm audit fix`.

**Security**
- The ML service had a public URL and **no authentication**. Its three POST
  endpoints now require a shared secret in `X-ML-Key` (constant-time compare);
  `/health` stays open for Render. `render.yaml` generates the key once and
  hands it to the app via `fromService`, so nothing is pasted by hand. Verified
  end to end: correct key accepted, wrong or missing key rejected with 401.
- Stray `ml.log` / `ml.err` untracked (they were committed before being
  gitignored).

**Performance**
- Every page was imported eagerly into one bundle. All 50 page and layout
  components (everything except Login, Landing and the public layout, which
  are first paint) are now `React.lazy` behind `Suspense`; the entry chunk fell from **1,433 kB
  (401 kB gzip) to 328 kB (107 kB gzip)**, about 77 % less JavaScript on first
  load. A headless-browser smoke test drove 20 routes signed in and out with no
  console errors or 5xx responses.

**Testing**
- Server tests 230 → 257 (14 suites). New **HTTP-level** tests run the real
  routers against an in-memory MongoDB and cover authentication gates, balance
  side-effects (asset vs. liability sign, transfers, delete, cross-account
  moves) and **tenant isolation** — one user cannot read, edit, delete, post
  into or bulk-delete another's data. A mutation check (removing an ownership
  filter) confirmed the suite fails when it should.
- `proxyML` tests cover the auth header and the 429 retry budget.
- The ML service went from **0 to 16 tests** (`pytest`).

---

## Phase 15 — Repository Privacy Cleanup & History Rewrite (Sep 24, 2026)

A pre-submission review of the public repositories found three kinds of content
that should never have been in git history:

- **Personal financial test data** — seven bank-export CSVs in `data/`
  (about 3,300 transaction rows), committed Mar 15 and never used by any code.
- **Live credentials** — `server/.env` was committed repeatedly between Mar 6
  and Jun 8 (database, SMTP, Plaid and session secrets), and was *still present
  at the tips* of four remote branches. The devlog's Phase 8 had noted the file
  being untracked, but untracking does not remove it from earlier commits.
- **Generated bulk** — `node_modules`, build output, log files and a 765 MB
  Electron installer tree scattered across branches (642 MB repository).

**What was done, in order**
1. Both repositories were made private, and every credential that had appeared
   in history (database user, mail password, Plaid secret, session secret) was
   **rotated first** — a history rewrite cannot recall copies that already
   exist, so the secrets had to be treated as compromised.
2. A full backup bundle and a checksummed copy of the CSVs were taken outside
   the repository.
3. History was rewritten with `git filter-repo` on a separate clone,
   removing those paths from all 22 refs (642 MB → 27 MB). Commit hashes in
   this document were remapped through filter-repo's commit map.
4. The rewritten history was force-pushed to both remotes using per-branch
   lease checks. Both remotes' branches then scanned clean.
5. A fresh mirror clone of the main repository still contained the old data,
   but only behind GitHub's hidden pull-request refs (`refs/pull/1…11/head`,
   84 commits). No push can remove those refs, so the repository was **deleted
   and recreated under the same name** and the cleaned branches were pushed to
   it. This kept every commit hash valid, at the cost of the pull-request pages
   and the repository settings (re-applied by hand).
6. GitHub's secret scanning and push protection are unavailable on a free
   private repository, so a `.pre-commit-config.yaml` was added instead:
   gitleaks (credentials), a 1 MB large-file check, and a hook that refuses
   `.env`, CSV/statement and `data/` files. It was tested against a staged fake
   token and a staged CSV (both blocked), and gitleaks independently scanned all
   188 commits of the rewritten history with no findings (a positive control
   showed it detects planted fake credentials). Two quirks were handled in the
   config: pre-commit's own Go build of gitleaks yields no binary on Windows,
   and upstream's system hook omits `pass_filenames: false`.

**How the rewrite was verified (rather than trusted)**
- Every object in the rewritten repository was scanned for every historical
  secret value and every CSV row, with a positive control proving the scanner
  detects them when present: **zero matches** (the only hits were the harmless
  `mongodb://localhost` default, and a coincidental digit run inside a bundled
  MongoDB executable).
- No path from any removed category exists in any commit of any ref.
- For all 22 refs, the remaining file tree is blob-for-blob identical to the
  original, so nothing legitimate was lost.

**Issues & lessons**
- `git filter-repo` run on a *mirror* clone silently merged remote-tracking
  branches into local ones, which would have pushed the wrong lineage. Refs
  were re-imported under explicit `local/`, `origin/` and `personal/`
  namespaces before rewriting.
- The devlog's hashes came from a *different lineage* than the repository being
  submitted (58 of 88 did not exist in it), so they were remapped by matching
  author timestamp and subject, not just through the commit map.
- Two lineages of the same project had been pushed to two GitHub accounts after
  an earlier clean-up rewrote one of them. Rewriting history twice is how
  duplicate, divergent histories happen; decide the canonical repository first.
- **A force-push cannot clear GitHub's pull-request refs.** Merged pull
  requests keep their head commits reachable at `refs/pull/N/head` (and by
  SHA), and pushes to those refs are rejected. They are invisible in the web
  UI but appear in a `git clone --mirror`, which is how the leftover was
  found. Only GitHub Support or deleting the repository removes them. The
  first verification script wrongly assumed a mirror clone could not see them;
  the check was corrected and repeated.

---

## Phase 16 — Admin Portal Polish & Contact-Form Fix (Sep 24, 2026)

**What happened**
- `20a7bf3` — **The contact form rejected a verified widget.** Ticking the Altcha
  checkbox showed "Verified", but *Send message* still said "Please complete
  the verification" and sent nothing. The page kept the solution only when the
  widget's `statechange` event had `detail.verified && detail.payload`, but
  altcha 3.x dispatches `{ payload, state }` and has no `verified` field, so the
  check was always false. Reproduced first in a real browser (widget verified,
  zero requests sent), fixed with a small pure `payloadFromStateChange()`, and
  confirmed the message is actually stored.
- `dd211c4` — The admin **Users list is paged**: 15 per page from the server
  (`?page=&limit=`, newest first with `_id` as a tie-break, out-of-range pages
  clamped, size capped), with Previous / Next on the one page.
- `6569721` — An **"Admin portal" button** at the top right of the main app for
  admins, mirroring the portal's "Back to app" link.
- `83c827c`, `531947a` — The Users list and the Contact inbox share one
  **bordered card** (the app's card colours and a 2px border matching the rule
  under the column headings) with the paging bar as the card's footer, through a
  shared `AdminPager`. The inbox is paged too, with its All / New / Read /
  Replied tabs filtering on the server.

**Issues & lessons**
- **A third-party widget's real event shape beats its documentation in your
  head.** Unit tests passed while the actual event differed; only driving the
  real widget in a browser caught it. Test the integration point, not just the
  code around it.
- **Know which server you are talking to.** My first browser test went to a dev
  server that was already running on port 3000 (Vite proxies `/api` there), not
  the one I had started. Nothing touched a real database, but test stacks now run
  on their own ports and their own embedded database, with a temporary Vite
  config that is deleted afterwards.
- **CSS traps found by screenshots, not tests:** browsers ignore `min-width` on a
  table *cell* (put it on the table); clipping a card's corners with
  `overflow: hidden` hid the last columns on a phone until the table got its own
  scroll container; and rewriting a block of CSS silently dropped a neighbouring
  rule. Looking at phone-width and dark-theme screenshots caught all three.
- Repeated test runs tripped the login rate limiter, which was the limiter
  working as designed.

---

## Phase 17 — Admin Account Controls & Login Hardening (Sep 24, 2026)

**Why.** Asked what would make the admin role "complete and functional", a review
of the code showed real gaps: login throttling was per IP only (10 attempts per
15 minutes, shared by login, register and reset), there was **no change-password**
for a signed-in user, password reset depended on an SMTP setup that had already
failed once in production, and an admin could change a role but not suspend or
help a user.

**What was built** (`87650bb`, `a008e13`, `45a74c5`, `96b7c8e`)
- **Temporary lockout.** 5 wrong passwords lock *that account* for 15 minutes.
  The lock is timed (a permanent one would let anyone lock out a known email
  address), stored on the user document (so it survives restarts and multiple
  instances), and counted atomically. A locked account refuses even the right
  password until it expires, an admin unlocks it, or a password reset clears it.
  The shared public demo login is exempt, otherwise anyone could lock reviewers
  out. The per-IP limiter still applies underneath.
- **Disable / enable.** A disabled account cannot log in, and — because Passport
  already reloads the user on every request — `deserializeUser` now returns no
  user for a disabled account, so an **already-open session ends on its next
  request**. The "disabled" message is shown only after the correct password, so a
  stranger guessing emails learns nothing.
- **One-time reset links instead of temporary passwords.** An admin creates a
  link (valid 24 hours) to hand to the user. It works when email is down, no
  password ever exists in transit, only the token's hash is stored, the link is
  shown once, and using it also clears a lockout.
- **Change password** (new endpoint) with the current password, its own rate
  limit, and refusal for the demo account. **Password history:** a new password
  may not match the current one or the 4 before it (the last 5), stored as bcrypt
  hashes that are never returned.
- **Admin UI:** search, Status and Last-login columns, and a **Manage dialog**
  (role, disable/enable, unlock, create reset link) rather than four buttons per
  row, which keeps the 15-row card compact and gives destructive actions a
  deliberate click. A **Reply** button on each contact message opens the admin's
  own mail app (`mailto:`, so it needs no SMTP) and an **unread badge** on the
  inbox tab stays in sync.

**Testing.** 21 HTTP tests use *real* sessions and the real Passport strategy
(lockout at 5 with the right password still refused, counter reset, expiry,
unknown-email uniformity, the demo exemption, a disabled user's live session
dying, non-leaking messages, reset-link single use with history and lockout
clearing, the 5-password window sliding), plus 9 policy unit tests and 9 web
helper tests. A 47-check browser run covered every flow end to end, including a
signed-out browser using a reset link, dark theme and 390px width. The
per-IP limiter has a skip that applies only when `NODE_ENV` is `"test"`; it was
verified separately that with the flag unset login still returns 429 after 10
attempts.

**Issues & lessons**
- **Design the lock so it can't be turned into an attack.** Timed, per-account,
  exempting the public demo, and no automatic emails on failure (which would let
  anyone spam a user's inbox by typing wrong passwords).
- **Prefer a reset link to a temporary password.** A link creates no password
  that can be intercepted, logged or reused.
- **Password history is policy, not modern guidance.** NIST advises against forced
  expiry; remembering the last 5 was added because it is a common requirement and
  cheap once change-password existed.
- A test bug worth noting: `text-transform: uppercase` changes what `innerText`
  returns, so an assertion for "Disabled" failed against "DISABLED".
- Found while wiring Settings: the existing `isDemoUser()` helper only matches
  legacy `user_test1@demo.com`-style emails, not the real shared demo login, so
  the new code uses an exact-email helper and the older Demo Data section never
  shows for the current demo account.

---

## Phase 18 — Contact Inbox Redesign (Sep 24, 2026)

**What was asked.** The inbox should behave like a mail client: messages that
collapse and expand, a title on each, bold until read, room to read a long
message, and Reply / Forward with Cc and Bcc. Separately, the paging and search
controls on the admin pages were to be rearranged and widened.

**What was built** (`f235387`, `45460f3`)
- **Collapsible messages.** Each row expands in place into a wide reading area
  with the whole message and its line breaks. One message is open at a time.
  Opening a message **marks it read** (it un-bolds and the unread badge drops);
  "Mark as unread" undoes that. Mark replied and Delete moved into the open
  message.
- **Titles.** The public form gained an optional *Subject*. The list shows the
  subject, or — when there is none, and for every older message — the first 40
  characters of the message; anything longer than 40 characters ends in "...".
  A subject is stored only when non-blank, is limited to 150 characters, and must
  be text (an object such as `{"$ne": ""}` is refused).
- **Reply and Forward** open a compose panel with To, Cc and Bcc (validated and
  de-duplicated), a subject and a body with the original quoted; Forward adds a
  From / Date / Subject header. **"Open in my email app"** hands over to the
  admin's own mail program through a `mailto:` link, so it needs no SMTP and the
  mail goes out from their normal mailbox. (Sending from the server was offered
  and declined: it depends on SMTP credentials that had already failed once.)
- **Search** across name, email, title and message, on the server, combined with
  the status tabs and paging.
- **Layout, shared with the Users list.** "Showing x–y of n" moved to the top
  right; the search box is centred above the card and about three times wider
  (768px, was 256px); Previous / Page x of y / Next are centred in the card's
  footer and about three times wider.
  *Later revision:* the search box was cut back to a third of that width (256px
  again) and moved into the title row, centred exactly between the title and
  "Showing x–y of n"; on phones it drops to its own full-width line below.
  A list with nothing to show keeps its table and headings, with one row saying
  so ("No emails in this Admin Inbox") under the first heading. The Users list
  gained the same style of tabs (All / Active / Disabled / Locked; the server
  filters on the same derived status the list displays, and it combines with
  search and paging), so the title-to-card distance is identical on both pages.
  **Scrolling bug found afterwards:** the admin area could not scroll at all, so an
  open message's Reply panel (and the last rows) sat below the screen edge, out of
  reach. `#root` is `overflow: hidden` by design; the main app and the public site
  each have their own scroll container, but the admin shell had only
  `min-height: 100vh`. It now scrolls like the others, and the Reply / Forward panel
  scrolls itself into view when opened.

**Testing.** 18 unit tests for the title, address, and draft helpers; 6 HTTP tests
for search and 4 for the public form's subject. A 50-check browser run on a
separate database covered every behaviour above, a real submission through the
public form (including solving the anti-spam widget), dark theme and 390px width,
and the earlier admin-tools browser test was re-run against the new layout.

**Issues & lessons**
- **A `mailto:` link can't be observed, and can't carry a long message.** To test
  it, the app now opens the link by clicking a temporary anchor (identical for a
  user), which lets the test capture the exact URL. Quoted text is shortened at
  1,200 characters and a warning appears past about 1,900 characters in the URL,
  because mail programs silently cut longer links.
- **Responsive tables are a trap; use a different layout, not more CSS.** Three
  attempts to make the table fit a phone failed for a real reason: hiding columns
  with `display: none` leaves a `colSpan` cell spanning columns that no longer
  exist, so the browser invents phantom ones and widens the table. The fix was to
  stop using table layout on phones: each row is a small stacked card.
- Measuring beat guessing. Printing the width of each element at 390px found the
  cause in minutes after several plausible-looking fixes had not worked.
- Two of my own test bugs (a wait that matched the *previous* search's result, and
  `getByRole("button", { name: "Cc" })` also matching "Bcc") were worth fixing
  rather than working around, since both would have hidden real failures later.

---

## Phase 19 — Mandatory Names & Province (Sep 24, 2026)

**What was asked.** The admin should always see at least a first name and a last
name in the users list and the contact inbox. So: registration requires a first
name (1+ characters) and a last name (2+); new users are sent to Profile &
Settings to choose a province, which is mandatory too; existing users are sent
there too if a mandatory field is missing; and the contact form requires the same
name plus a subject and a message of at least 3 characters each.

**What was built**
- **One set of rules on both sides** (`server/src/utils/profile.ts`,
  `web/src/utils/profile.ts`): first name ≥ 1, last name ≥ 2 (after trimming and
  collapsing spaces), province one of the 13 codes, subject and message ≥ 3.
  The browser checks for a fast answer; the server checks again and is the authority.
- **Registration** validates and saves the names. The server returns one
  canonical user (`toClientUser`) with `profileComplete` and a `missing` list, from
  login, /me, register and profile save.
- **Forced redirect.** While the profile is incomplete, every page except
  Profile & Settings redirects there, remembering where the user was heading.
  Settings shows a banner naming what is missing, marks required fields, shows
  per-field errors, and starts the province empty. After a successful save the
  user goes on to the page they first asked for (or the admin area for an admin).
- **Existing users** are covered by the same check on every load, so no
  migration was needed.
- **Contact form:** first and last name replace the single Name field; Subject is
  now required. The server stores `name` as "First Last", so the inbox and its
  search work unchanged and older messages still display.
- **The shared demo account** is exempt (it has no personal name, and forcing
  visitors to fill in a profile would defeat a demo).

**Testing.** Server 315 → 349 tests (rules, register/login/profile flows with real
sessions, legacy users, demo exemption, contact minimums exactly at and just
below the limits, injection-shaped input). Web 250 → 260. A 30-check browser run
on a separate database covered blank and one-character names, the forced
redirect and the bounce-back from other pages, saving without a province, the
return to the original page, users with no names, a one-character last name, an
already complete user, the demo account, an admin (who must stay an admin after
saving) and the contact form's messages.

**Issues & lessons**
- **Names had never been saved.** The registration form had first- and last-name
  boxes, but the server ignored them, so no user has ever had a name. Testing the
  rule surfaced this; existing users therefore all pass through the new redirect once.
- **The profile save dropped `role`.** It returned a reduced user object, so an
  admin who saved their profile would have lost the admin menu until the next
  reload. Every route now returns the same `toClientUser` shape.
- **Province cannot be "unsubmitted" for existing users.** The old model defaulted
  every account to "ON", so for accounts that existed before this change there is
  no telling a chosen Ontario from a default. They are redirected only for missing
  or too-short names. New accounts get no default, so their province is really
  unset until chosen. (The API still reports "ON" to the tax tools as a fallback.)
- A test that expects a fixed landing page is wrong when the design says "return
  where you were going"; the browser test was corrected, not the feature.
- The contact form's anti-spam check meant an end-to-end submit could not be
  scripted without solving it; the HTTP tests cover the accepted and rejected
  submissions directly.

---

## Phase 20 — Admin List Polish & Scroll Fix (Sep 25, 2026)

Four small follow-ups to the Users list and Contact inbox, each requested after
seeing the previous one in the browser:

- **Search box.** Cut from three times its original width back down to a third
  of that (256px) and moved into the title row, centred exactly between the
  page title and "Showing x–y of n", rather than sitting on its own line.
- **Empty state.** An empty list now keeps its table and column headings
  instead of replacing them with plain text; one row reads "No emails in this
  Admin Inbox" (or the equivalent for Users) directly under the first heading,
  in the same position a real row's first cell would be.
- **Users list gained status tabs.** All / Active / Disabled / Locked, styled
  like the inbox's All / New / Read / Replied, and backed by a new `status`
  filter on `GET /admin/users` that mirrors the same derived status
  (`disabled` beats `locked`; an expired lock counts as `active`) the list
  already displayed. This also gave the Users page the same title-to-card
  spacing as the inbox, which the tabs' row height had been standing in for.
- **Scroll fix.** The admin area could not scroll at all — `#root` is
  `overflow: hidden` by design (the main app and the public site each scroll
  inside their own container), and the admin shell had only
  `min-height: 100vh` instead of a scroll container of its own. An open
  message's Reply / Forward panel, or simply the last rows of a long list,
  sat below the screen edge and out of reach. The admin shell now scrolls like
  the other two areas, and opening Reply or Forward scrolls that panel into view.

**Testing.** Server 349 → 351 tests (the new status filter, combined with
search and paging, and a `status[$ne]` injection attempt). Web stayed at 260.
Each change was checked in the browser against a separate database — tab
counts and highlighting, the empty-row position under the right heading, and,
for the scroll fix, a long message on a short (600px) window and a phone-size
one, confirming the Reply panel and its buttons were reachable by scrolling.

---

## Phase 21 — Investment Projection Windows (Sep 27, 2026)

**What was asked.** Build & Grow › Grow › Recommendations projects portfolio
growth year by year out to a chosen target ("end") year. The request was to
make the chart fit that end year, with 5-year gridlines that still land on the
actual end year even when the last stretch is under 5 years, and to be able to
see every year, not only the first 10 — by paging through the whole span in
10-year windows with a breadcrumb, rather than drawing the full length at once
and highlighting a window on top of it (the two options discussed beforehand;
the windowed approach needed no change to the shared chart component other
pages also use, so it was the one built).

**What was built**
- **A real bug, found while scoping this:** `POST /investment-recommendations/analyze`
  cut the projection down to its first 10 entries before ever sending it to the
  browser (`recommendation.projections.slice(0, 10)`). A goal more than 10 years
  out could never be seen past its early years — the chart and the table both
  stopped at year 10 regardless of how far the actual goal was. The route now
  sends the full span, one entry per year.
- **`buildWindows` / `fiveYearTicks` / `windowLabel`**
  (`web/src/utils/projectionWindows.ts`): pure helpers that split the full
  projection into consecutive 10-year windows (the last one shorter if the
  total doesn't divide evenly), and compute 5-year gridlines for whichever
  window is on screen — always ending on that window's own last year even
  when the final gap is under 5 years.
- **A breadcrumb** above the table lists every window (e.g. "2026–2035 ›
  2036–2045 › 2046–2053"); the active one is highlighted, and clicking any
  other jumps straight to it — both the chart above and the line-by-line table
  below change together. A goal of 10 years or less needs only one window, so
  the breadcrumb doesn't appear at all.
- **`TrendAreaChart` gained an optional `xTicks` prop** (used only here; every
  other page that uses this shared chart keeps recharts' own automatic ticks
  by simply not passing it).
- The projection's "year" field from the server is relative (0, 1, 2, …, not a
  calendar year); the chart and table now show the real calendar year
  (captured when "Generate Recommendation" is clicked) instead of that raw
  offset, which the 5-year gridlines needed to mean anything.

**Testing.** 13 new unit tests for the windowing and tick-mark helpers
(exact division, a shorter final window, a single window, ticks that already
land on the 5-year grid vs. ones that need an extra tick for a short last
segment). 3 new server tests confirm `/analyze` returns every year of a
27-year horizon (not just 10) and still works for a short one. A 13-check
browser run against a separate database drove a 27-year goal end to end:
three windows with the right labels, the right row counts (10, 10, 8),
correct calendar years in the table, 3 tick marks in both the full first
window and the short 8-year final one, jumping to the last window and back,
and confirming no breadcrumb appears for a 6-year goal.

**Issues & lessons**
- Playwright's `innerText`/`textContent` on the chart library's SVG tick
  labels came back empty under headless Chromium (a text-layout quirk that
  also affects this app's *other* charts, with or without a custom `ticks`
  prop — not something this change caused). The number of rendered tick
  marks could still be counted reliably, and an actual screenshot of the
  chart confirmed the labels themselves were correct.
- Deciding between the two designs before writing any code, rather than
  building one and reworking it, was worth doing here: the windowed approach
  needed zero changes to the four other pages sharing `TrendAreaChart`,
  where a highlighted-region overlay would have added new, riskier surface
  to a component several pages depend on.
- This paging is specific to the Recommendations page for now; other
  multi-year projection tables in the app (e.g. debt payoff) still show only
  a fixed number of rows.

---
## Phase 22 — Logout Redirect Race (Sep 27, 2026)

**What was asked.** Logging out sometimes left the browser on the login form
instead of the landing page, and it seemed to depend on which page Logout was
clicked from.

**What was found.** It didn't just seem that way — a 5-page browser check
confirmed logging out from anywhere except the dashboard itself landed on
`/login`, every time. The cause was a race between two things that both react
to signing out: `AuthContext`'s `user` flips to `null`, which makes the root
layout re-render into its signed-out route set — and that route set doesn't
recognize whatever page you were actually on (`/transactions`, `/settings`,
…), so its own catch-all fired a redirect to `/login` before the Logout
button's own `navigate("/")` call landed. Only `/` itself survived the race,
because there was nothing to redirect away from.

**The fix.** Logout now does a real browser reload to `/`
(`window.location.replace("/")`) instead of a client-side `navigate()`. That
sidesteps the race entirely — there is no in-between render to be caught by
— and, as a side benefit, guarantees a fully clean slate for whoever signs in
next in that tab, rather than trusting every context to have reset its own
state on `user` becoming `null`.

**Testing.** A browser check logs out from the dashboard, Settings,
Investment Recommendations, Transactions and Goals against a separate
database, confirming each one now lands on `/` immediately — before the fix,
all but the dashboard landed on `/login` instead, and stayed there.

---
## Phase 23 — Rebalancing Tax-Note Class Collision (Sep 27, 2026)

**What was asked.** On the Portfolio Rebalancing page, the "Tax-Efficient
Rebalancing Order" list that appears after Calculate Rebalancing showed
several light-blue "bubbles" of text overlapping each other, leaving only
the last one readable.

**What was found.** A page-local `<span className="note">` collided with an
unrelated, app-wide `.note` style in `App.css` — a light-blue callout-box
look (background, padding, rounded corners) meant for a block-level notice
elsewhere in the app, never intended for this inline span. Padding on an
inline element paints outside its own line without pushing neighbouring
lines apart, so each note's background bled into the row above and below
it; with several stacked close together, whichever rendered last (Canadian
Bonds, in the reproduction) painted over the rest.

**The fix.** Renamed the span to its own class, `tax-note`, so it no longer
reaches the shared `.note` rule at all — chosen over overriding the clashing
properties in place, since a rename can't be undone by some future change to
the shared style, and a plain text label needed no visual redesign.

**Testing.** Reproduced first (a single equity holding against the default
targets drifts every asset class, producing four stacked notes) and
confirmed the overlap in a screenshot; after the fix, a script measuring
each row's position confirmed none overlap, and a second screenshot shows
all four lines fully readable.

---
## Phase 24 — Landing Page: Collapsible Carousel, Reloadable Brand (Sep 27, 2026)

**What was asked.** "See how it works" only ever opened the six-stage
carousel; a second click should collapse it again, back to exactly the
first-load state. The header's brand name ("My Personal Finance Web App")
should do the same from anywhere — reload the landing page, collapsing the
carousel if it was open.

**What was built**
- **`toggleFeatures`** (`Landing.tsx`) replaces the old reveal-only handler:
  a second click hides the carousel, resets the active stage back to the
  first one, and clears the measured card height, so revealing it again
  starts completely fresh rather than resuming where it left off.
- **The header brand link** (`PublicLayout.tsx`, shared by the landing page,
  About, Contact, Privacy and Terms) still navigates normally from any other
  public page — landing on a freshly-mounted Landing component is already a
  clean slate. Only when already on "/" itself, where a same-route
  `<Link>` click is normally a no-op, does it now force a real page reload,
  which is the one case that actually needed it.

**Testing.** No page-level component tests exist for this app (see Known
gaps), so this was checked with an 11-point browser run: the carousel is
absent on first load, appears on click, collapsing it removes the whole
section (not just hides it), re-revealing it lands back on stage 1 even
after having moved to stage 2, the brand link reloads and collapses the
carousel from "/", and from `/about` it still lands on a fresh landing page.

---
## Phase 25 — Notification Badge Didn't Clear (Sep 27, 2026)

**What was asked.** The red unread count on the header's bell icon stayed
up after reading, marking all read, or dismissing notifications on the
Notifications page.

**What was found.** The header and the Notifications page each kept their
own, separate `unreadCount`. The Notifications page updated its own count
correctly the moment you acted, but the header's copy — the one actually
on screen everywhere — only ever refreshed on its own 5-minute poll, since
`Header` stays mounted across route changes rather than remounting per
page, so nothing told it anything had changed. Read, mark-all-read and
dismiss all worked; the header simply never heard about it until its next
poll tick.

**The fix.** Follows the same pattern already used for the admin inbox's
unread badge: the Notifications page now fires a `"notifications:changed"`
event after reading, marking all read, dismissing (when the dismissed one
was unread), dismissing all, or refreshing (which can create new unread
alerts); the header listens for it and re-checks its count immediately. The
5-minute poll stays as a fallback, for alerts that appear on their own via
the scheduled alert engine.

**Testing.** A browser check seeded three unread notifications directly in
the database (the alert engine's own conditions — low RRSP room, an
over-contributed TFSA, and so on — aren't easy to script), confirmed the
header showed "3", then confirmed it dropped to "2" immediately after
reading one notification and disappeared immediately after Mark All Read —
with no wait and no page reload.

---
## Phase 26 — Canadian Tax-Rule Corrections (Oct 8, 2026)

**What was asked.** A review of every Canadian source behind the app (CRA,
Service Canada, Statistics Canada, the Bank of Canada Valet API and others)
flagged three figures that were wrong, and these were to be corrected.

**What was found.**
- *Two tax calculators, two sets of brackets.* The paycheck calculator
  (`routes/income.ts`) kept its own copy of the brackets, separate from the tax
  planner (`utils/taxPlanner.ts`). Its third and fourth federal thresholds were
  $154,906 / $220,000 instead of the 2024 CRA values of $173,205 / $246,752,
  and Yukon had the same error. Checking all 13 jurisdictions against the CRA's
  "all years" table found more: BC, Manitoba, New Brunswick and Saskatchewan
  were still on 2023 brackets in *both* files (BC also had 14.29% for 14.7%),
  and Newfoundland and Labrador was missing its 21.3% and 21.8% top brackets.
- *A cancelled tax change still applied.* Capital gains used the June 2024
  budget proposal: 50% inclusion on the first $250K, two-thirds above that.
  That proposal was cancelled in March 2025 and never took effect.
- *EI sickness was stored as 15 weeks.* The maximum has been 26 weeks since
  December 18, 2022. Only the Insurance Planner's timeline labels used the
  value, not the calculated coverage gap.

**The fix.** `taxPlanner.ts` holds the corrected 2024 tables, and
`income.ts` now builds its brackets from them instead of keeping its own
copy, so the two calculators cannot drift apart again. Capital gains use a
flat 50% inclusion everywhere. The Tax Planning page no longer has the
prior-gains slider or the $250K warning. The Insurance Planner timeline reads
the 26-week maximum from the server and no longer has a duplicate React key.

**Testing.** A new `taxBrackets.test.ts` pins the CRA's 2024 values and
checks that both calculators produce the same brackets for every
jurisdiction. The capital-gains tests were rewritten for 50% inclusion. The
server and web type checks pass, and all web tests pass. One server suite,
`accountBalances.test.ts`, fails to compile (TS2769 on `Account.create`). It
fails the same way on `main` without these changes.

**Lessons.**
- **One rule, one table.** A rate copied into two files will eventually
  disagree. Here the copies had drifted by a full tax year.
- **Check the whole table, not just the line that looked wrong.** One bad
  federal threshold led to errors in five provinces.
- **Proposals aren't law.** Budget measures can be withdrawn. Record each
  rule's status and source with its value.

---
## Phase 27 — Desktop App Brought Up to Date (Oct 18–20, 2026)

**Background.** On Aug 12 a standalone Windows desktop version was built: an
Electron shell that runs the Express server and a PyInstaller-packaged ML
service as child processes, backed by a persistent embedded MongoDB, packaged
as an NSIS installer that works offline. That work (two commits) lived only on
a local `install_version` branch that was never pushed, on top of the
pre-rewrite history. By October it was about 100 commits behind `main` and had
no copy on GitHub.

**What was asked.** Bring the desktop version up to date with everything the
web app has gained, and keep it that way.

**What was done.**
- The two desktop commits were cherry-picked onto current `main` as
  `feature/desktop-app`. The only conflict was in `.gitignore`, where both
  sides were kept. The old branch was saved as a local git bundle rather than
  pushed, because its 52 pre-rewrite commits would have put the history that
  Phase 15 removed back on GitHub. Its history was checked first: it held no
  `.env`, CSV or `node_modules` files.
- **The desktop app could no longer start.** The Electron shell runs the
  server with `NODE_ENV=production`. Since the contact form (Phase 12), the
  server refuses to start in production without `ALTCHA_HMAC_KEY`, and the
  shell never set it. `electron/main.js` now generates it along with an
  `ML_API_KEY`, which it passes to both the server and the ML service, the
  same way the two Render services are connected. A `secrets.json` from an
  older install keeps its values and only gains the keys it lacks, so
  existing sessions and encrypted Plaid tokens stay valid.
- **The ML service exited silently.** The `--onefile` ML exe unpacks itself to
  `%TEMP%` on every launch. On this machine Trend Micro Maximum Security
  stopped that unpacked copy, and the exe exited with code 0 after about
  20 seconds without ever listening. The same code built `--onedir` started
  normally, so the build now uses `--onedir`. It also starts in about 2 seconds
  instead of unpacking about 130 MB on each launch.
- **Antivirus blocked MongoDB and the installer.** A byte-identical
  `mongod.exe` ran from its long-standing download cache, but was stopped
  silently after about 20 seconds when run from any new folder. Trend Micro
  also removed the NSIS uninstaller stub while the installer was being built,
  and locked files during packaging inside the project folder. None of this
  could be fixed in code. Exceptions were added in Trend Micro for the build
  output and install folders, after which both the app and the installer
  built and ran.
- `main` (including the Phase 26 tax corrections) was merged into the branch,
  the installer was rebuilt and installed over the August install, and the
  branch was then fast-forwarded into `main`.

**Effect on the web app.** None at runtime. The server changes take effect
only when `DESKTOP_DB_PATH` is set, which only the Electron shell does. The
ML change is an `if __name__ == "__main__"` entry point, which Render's
`uvicorn main:app` never runs. One shared line adds `APP_URL` to the CORS
allow-list. Render sets `APP_URL` to the site's own address, which a site can
always call anyway.

**Testing.** The packaged app was tested through its HTTP API:
- register, logout, login and session state;
- a 3-year demo profile (1,487 transactions) loaded;
- ML forecasts (15 categories), anomaly detection (511 transactions scanned,
  36 flagged) and budget suggestions (13);
- net worth, the paycheck calculator and live Bank of Canada CPI;
- a clean close (no orphaned MongoDB, ML or server processes), then a
  relaunch with the account and its data intact.

The installed app was checked again after the tax merge: federal marginal rate
26% at $160K in Ontario, BC 40.7% combined at $140K, Newfoundland and Labrador
54.8% at $1.2M, and EI sickness 26 weeks. Server tests: 347 pass. The one
failing suite is the `accountBalances.test.ts` compile error that predates
this phase. Web tests: 273 pass.

**Lessons.**
- **A branch that exists on only one machine is not backed up.** The desktop
  work had no remote copy for two months.
- **Merge a long-lived branch forward early.** One new required secret
  (Phase 12) silently broke the desktop build, and nothing ran it to notice.
  With the desktop code on `main`, every change now reaches both builds.
- **Antivirus is part of the runtime on Windows.** An unsigned app that runs
  local servers is a common target. Silent exits with code 0 were the
  symptom. Comparing an identical binary in two locations proved the cause.
  Code-signing is the lasting fix for other users' machines.
- **Watch for environment leaks.** VS Code's extension host sets
  `ELECTRON_RUN_AS_NODE=1`, and a packaged Electron app launched from that
  environment runs as plain Node and exits. It had to be unset for testing.

---
## Phase 28 — Analytics Roadmap: Understanding, ML and Simulations (Oct 20, 2026)

**What was asked.** Add analytics that make the app's numbers easier to
understand and act on: interactive diagrams, machine-learning insights and
"what if" simulations, plus a shareable roadmap tracking them.

**What was built (14 features, branch `feature/analytics-roadmap`).** Every
calculation is a pure function in `server/src/utils/insights/` with its own
test suite, served from one authenticated router, `/api/insights`.

| Feature | Where | Method |
|---|---|---|
| Money Flow | See the truth (new page) | Sankey of income → spending groups → categories; optional gross-pay layer (tax, CPP, EI) |
| Explain this number | Most new features, Dashboard, Paycheck | Formula, the user's inputs, CRA/Canada.ca source links |
| Tax-bracket staircase | Tax Planning | Federal + provincial steps, average-rate curve, RRSP saving |
| Net-worth bridge | Net Worth | Waterfall of signed changes that reconcile exactly |
| Payoff race | Debt Payoff Plan | Animated avalanche vs snowball from the existing simulations |
| Cash-Flow Forecast | See the truth (new page) | Recurring items + bootstrap Monte Carlo of everyday spending (1,000 runs) |
| Learned categories | Transactions → Smart Categories | TF-IDF (words + character n-grams) + logistic regression, trained per request |
| Why spending changed | ML Insights | Exact frequency × size decomposition; lasting-shift dating |
| Forecast accuracy | ML Insights | Six-month holdout backtest (WAPE) vs a recent-average benchmark |
| Goal odds | Goals | Monte Carlo with bootstrapped monthly surplus; extra needed for 90% |
| Price creep | Recurring | Sustained price rises on recurring bills, cost per year |
| Mortgage Renewal | Kill debt (new page) | Semi-annual compounding; live Bank of Canada Valet rates; stress test |
| Emergency Runway | Build goals (new page) | Savings drawdown with/without EI (55%, $668/week cap, one-week wait) |
| What-If Sandbox | Project (new page) | Two households through the payroll and CCB maths; ten-year savings |

**Correctness bugs found while building.** Each was fixed in its own commit
with a regression test:
- **Paycheck counted CPP and EI twice** (deducted from income *and*
  credited), under-stating income tax by roughly $800–1,500 a year; the
  Canada Employment Amount was also missing (`5715c4e`).
- **The CCB used a single phase-out rate and mixed benefit years**, wiping
  out the benefit for many middle-income families (one child, $100K: ~$0
  instead of ~$4,485). Now the CRA's two-step July 2026 – June 2027 table
  (`19296ee`).
- **Credit-card payments were counted as spending on top of the purchases
  they pay for** in Money Flow and the surplus history; a two-sided match
  now treats them as transfers (`806e8cb`).
- **Month labels were one month early** in every chart using `fmtMonth`
  ("2026-09" parsed as midnight UTC is still Aug 31 in Canada) (`26ce4f0`).
- **The waterfall chart drew wrongly with a negative total** (`9d481b8`).
- The paycheck page's rate card still listed the pre-Phase-26 federal
  brackets (`9e76fa7`).

**Testing.** 484 server tests (Jest; the one failing suite is the
pre-existing `accountBalances.test.ts` compile error), 284 web tests
(Vitest) and 26 ML tests (pytest) pass. New HTTP tests cover
authentication on every insights endpoint, tenant isolation on the one
endpoint that writes (accepting a category), and the fallbacks. Every page
was checked in a headless browser against a throwaway database (light and
dark modes, live Bank of Canada data, the ML service running locally).

**Lessons.**
- **Build the feature, then test the data it rests on.** Four of the six
  bugs above lived in existing code and only showed once a new feature put
  its numbers side by side with something else.
- **Two sides of a transfer need one owner.** Card payments, savings
  contributions and debt payments are each recorded twice; every analytic
  must decide which side counts, and the rule needs a test.
- **Check a confident assumption against the code.** A test asserting that
  moving from BC to Alberta lowers tax at $110K failed, correctly: BC is
  about $1,700 cheaper at that income.
- **Demo data shapes the demo.** Several demo profiles pay out more than
  they earn every month, so forecasts, goal odds and runways look bleak.
  The pages now say why, but the generator needs rebalancing.
- **Watch the disk.** Parallel in-memory MongoDB test instances plus build
  output filled the drive mid-run (the Phase 13 problem again); clearing
  regenerable build output fixed it.

---
## Phase 29 — One Ledger for Every Balance, and Believable Demo Data (Oct 20–25, 2026)

**What was asked.** Act on two items from Phase 28: rebalance the demo
profiles so their money behaves as each persona is described, and stop
account balances drifting away from the transactions behind them.

**Demo profiles (`9b6b3c3`).** Pay now comes from each persona's stated
salary through the real payroll rules, plus the benefits they would get
(CCB, GST/HST credit below its phase-out, an RRSP-driven refund, CESG) and
persona income such as child support or business revenue. Cards charge
interest and are paid down; loan and mortgage payments split into interest
and principal; people short of cash trim extras and skip savings. This
fixed Jennifer's mortgage being charged twice, her TFSA transfer landing in
savings, contributions over the TFSA/RRSP limits, and most chequing accounts
sitting deeply overdrawn.

**Atomic ledger (`c31a1e3`).** Every path that writes transactions —
create, edit, delete, CSV import, both PDF imports, posting a recurring
item and Plaid sync — now goes through `server/src/utils/ledger.ts`, which
commits the rows and the balance changes in one MongoDB transaction and
moves balances with `$inc`. Before, each route saved the transaction and
then read-modified-saved the account, so a failure in between left the
balance wrong and two requests at once overwrote each other. Bugs this
surfaced:
- PDF imports, recurring posts and Plaid sync **never moved balances**.
- Plaid stored expenses as negative amounts, moving balances the wrong way.
- An edit with a missing or non-numeric amount stored **NaN as the balance**.

Transactions need a replica set. Atlas is one; the embedded MongoDB
(desktop app and dev fallback) now starts as a one-member set, rewriting
the member address to each launch's port and converting an existing
standalone data directory in place. On a standalone server the ledger falls
back to `$inc` and recalculates the affected balances if a write fails
part-way.

**Retries and the nightly check (`6e228bf`).** Imported rows and recurring
posts carry an idempotency key, unique per user (file fingerprint plus row
position; recurring item plus due date), so a double click or a retry is
refused with 409 instead of recording twice. Manual transactions and rows
deliberately re-imported as duplicates get no key. `reconcileAccount`
compares a cached balance with its transactions and repairs it inside the
same transaction (or with a compare-and-set on a standalone server); the
account list's old read-repair had exactly the race the ledger removed and
now uses it. A daily job checks every account before the alerts run and
logs any drift beyond rounding.

**Testing.** 564 server tests (Jest), 284 web tests (Vitest) and 26 ML
tests (pytest) pass, and `tsc` is clean. The new ledger suite runs on both
a replica set and a standalone server: 40 simultaneous posts, concurrent
edits, an injected failure in each write path, duplicate imports and posts
racing each other, a repair racing ledger writes, and a randomized sequence
of creates, edits and deletes that must never let a balance drift. The
long-standing `accountBalances.test.ts` compile error (a test helper typed
too loosely for Mongoose 9) is fixed (`b613988`).

**Lessons.**
- **A cached number needs one writer.** Seven routes each kept the balance
  in step their own way, and three never did; routing them all through one
  module fixed bugs nobody had reported.
- **Test the race, not just the result.** Sequential tests passed before
  the change; only firing requests at once showed the lost updates.
- **Retries are the client's normal behaviour.** Without a key tied to what
  the user saw (the file, the due date shown), a retry after success
  silently posts the next occurrence.

---
## Cross-Cutting Lessons Learned (Summary)

1. **`.gitignore` first, always.** Four separate phases (0, 2, 4, 7)
   accidentally committed `node_modules`/build output, requiring a dedicated
   history clean-up (Phase 8) — entirely avoidable with a `.gitignore` in the
   first commit.
2. **Production builds catch what dev builds miss.** A large fraction of all
   "fix" commits (Phases 4, 5, 8) exist purely because Render's strict `tsc`
   + production `vite build` surfaced type errors and library-version
   incompatibilities (Recharts v3, Express 5) that local `npm run dev` never
   hit. Run the exact production build command locally before deploying.
3. **Defensive formatting beats one-off fixes.** The `$NaN` bug (Phase 6)
   was fixed once at the root cause *and* once defensively across all shared
   formatters — a pattern worth repeating for any "renders garbage to the
   user" class of bug.
4. **Demo/test data should be minimal and centralized.** Going from 10
   hardcoded demo accounts to 1 account + loadable profile templates (Phase
   6) cut maintenance cost without losing functionality — a good default for
   future demo-data design.
5. **Security and secrets hygiene belongs at the start, not the end.**
   `.env` tracking, encryption-at-rest for third-party tokens (Plaid), and
   rate limiting were all retrofitted in the final commits. They worked out
   here, but represent the highest-risk "technical debt" category if a
   project ever skips the final hardening pass.
6. **Bank statement parsing (CSV and PDF) is an ongoing, bank-specific
   effort.** From the very first commit (CSV, "except CC files") to the very
   last days (TD Canada Trust PDF parsing + manual Edit step), import
   fidelity required continuous, incremental, bank-by-bank investment.
7. **Feature branches arrived late but helped.** The two merge commits in
   Phase 7 (`feature/refrag`, `feature/implement_test_code`) were the first
   use of branches — introducing them earlier could have made the large,
   risky refactor/testing changes easier to review in isolation.
8. **One fact, one representation.** Modelling a liability as both an
   `Account` and a `Debt` caused double-counting (Phases 9 and 10) and a
   dropped category (Phase 13). Cached or derived values (`Account.balance`)
   need a single owner, and an invariant test ("the breakdown sums to the
   total") catches this whole bug class.
9. **Fix the layer where the wrong answer originates.** Client re-fetching
   (#6) couldn't fix a server that answered wrongly at the moment it was asked
   (#7). Reproduce against the deployed app before choosing where to fix.
10. **Internal services need authentication even when "only the app calls
    them".** The ML service's public URL meant anyone could spend its compute;
    a shared secret closed that in a few lines.
11. **Test isolation between users, not just correctness.** HTTP-level tests
    with two users and a mutation check (deleting an ownership filter and
    watching a test fail) prove multi-tenant safety in a way unit tests on
    pure functions can't.
12. **Run the compiler after `npm audit fix`.** It can pull in a newer minor
    release with stricter types and break the build while fixing the advisory.
13. **Free tiers have weather.** Cold starts, edge 429s and full disks are
    normal; absorb them with retries and clear messages rather than surfacing
    raw errors.
14. **Rotate first, rewrite second.** Anything that touched a public repository
    is compromised for good; deleting it later removes future exposure only.
    Verify a rewrite by scanning for the actual secret values with a positive
    control, not by trusting the tool, and check a `--mirror` clone, which
    exposes the hidden pull-request refs that a normal clone hides.
15. **Test with synthetic data.** The app already generates realistic demo
    profiles; real statement exports are never needed as fixtures.
16. **Test the real integration point in a browser.** A third-party widget's
    actual event differed from what the code assumed while every unit test
    passed; driving the real widget found it.
17. **Know what your tests are talking to.** Give a test stack its own ports and
    database; a shared proxy quietly sent requests to another dev server.
18. **Design a lockout so it can't be weaponised:** timed, per account, exempt
    the public demo login, and never email automatically on failure.
19. **Prefer a one-time reset link to a temporary password:** nothing to
    intercept, log or reuse.
20. **When a layout fights you, change the layout.** Hiding table columns leaves
    a `colSpan` cell pointing at columns that no longer exist; on a phone a stacked
    card list was simpler and sturdier than more table CSS.
21. **Measure before fixing.** Printing each element's width found in minutes what
    several plausible guesses had missed.

---

## Architecture Snapshot (current)

- **Web** (`web/`): React 19 + TypeScript + Vite, React Router 7 (all pages
  code-split with `React.lazy`), Recharts, Lucide icons, date-fns. Six guided
  sections following the financial order of operations, a public marketing
  site, an admin area, and shared live data through `FinancialDataContext`.
  Vitest (284 tests).
- **Server** (`server/`): Node.js + Express 5 + TypeScript + MongoDB/Mongoose
  (33 models), Passport.js session auth (Mongo-backed sessions, `httpOnly` /
  `sameSite` cookies), helmet, `express-rate-limit`, Multer + csv-parse + PDF
  parsing for imports, Plaid (tokens encrypted at rest), role-based admin API,
  an in-process scheduler for alerts and a nightly balance check. Every
  transaction write goes through one ledger (`utils/ledger.ts`) that updates
  rows and balances in a single MongoDB transaction. Jest + ts-jest + supertest with an
  in-memory MongoDB (564 tests, including HTTP-level tenant-isolation tests and real-session account-control tests).
- **ML service** (`python-ml/`): Python + FastAPI/uvicorn — Holt-Winters
  forecasts with a Monte Carlo band, IsolationForest anomaly detection and
  percentile-based budget suggestions. POST endpoints require a shared
  `X-ML-Key`; pytest (26 tests).
- **Deployment** (`render.yaml`): Two Render services — `persfin-app`
  (builds web + server, serves the React build as static files from
  Express, so cookies and `/api` share one origin) and `persfin-ml`. Secrets
  (Mongo URI, SMTP, Plaid, session, encryption and ML keys) live in Render env
  vars; the ML key is generated once and shared via `fromService`. Both
  services run on the free plan and cold-start after 15 idle minutes.
- **Desktop** (`electron/`): a Windows NSIS installer built with
  `npm run dist:win`. An Electron shell runs the same server build plus a
  PyInstaller `--onedir` ML service as child processes, with a persistent
  embedded MongoDB (bundled `mongod`) under `%APPDATA%\persfin-desktop`.
  Secrets are generated per install and kept in `secrets.json`. The app works
  offline and is not code-signed.

### Known gaps (honest list)

- No CI pipeline; tests run locally only.
- No component-level tests for the React pages (utilities and navigation are
  covered).
- ~180 `no-explicit-any` ESLint errors, mostly `(req.user as any).id`
  on the server and loosely typed API payloads on the web.
- Content-Security-Policy is disabled (it would block Plaid Link without
  tuning).
- Several route handlers still return `err.message` in their own 500
  responses, bypassing the global handler's redaction.
- `Account.balance` is still a cache. The ledger keeps it in step and a
  nightly job repairs drift, but a database edited by hand can disagree
  until that job runs.
- The scheduler runs in-process, so it does not fire while the free-plan
  service is asleep.
- The pre-commit guard only protects clones that install it
  (`pre-commit install`); nothing enforces it server-side on a free private repo.
- The original pull-request discussions (#1–#11) were lost when the repository
  was recreated; only the commit messages remain. About nine commit titles
  still carry the `(#N)` markers, which cannot be edited without rewriting
  history a second time.
- The lockout message confirms that an account exists (only for locked accounts);
  hiding that fully would need throttling by email address for unknown addresses too.
- Changing a password does not sign out the user's other sessions.
- There is no audit log of admin actions (who disabled or promoted whom).
- Existing accounts carry the old default province "ON", so the province rule
  cannot tell whether they ever chose it; only names trigger their redirect.
- Accounts made by the make-admin script have no name until their owner fills in
  the profile (they are redirected like anyone else). Contact messages received
  before this change keep a single `name` string, which may be one word.
- An admin-issued reset link takes its host from `APP_URL`; keep it equal to the
  deployed URL or the link will point at the wrong site.
- Settings' older `isDemoUser()` only matches legacy `user_test1@demo.com`-style
  emails, not the real shared demo login, so its Demo Data section never appears
  for that account.
- Reply and Forward open the admin's own email program, so the site cannot tell
  whether a reply was actually sent; "Mark replied" is manual. A `mailto:` link also
  has a practical length limit, so long quoted messages are shortened.
- Only one inbox message can be open at a time, and there is no bulk select, archive
  or delete-many.
