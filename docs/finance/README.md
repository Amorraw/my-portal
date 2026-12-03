# My Personal Finance Web App

A Canadian personal-finance platform that takes you from "where does my money go?" to a costed retirement plan, in the order that actually makes financial sense: **see the truth → stop the leaks → kill high-interest debt → fund goals → invest the surplus → shelter it from tax → protect it → project it.**

- **Live app:** https://persfin-app.onrender.com (Render free plan — the first request after 15 idle minutes takes ~30 s to wake the service)
- **Demo login:** `user_test@demo.com` / `Demo1234!` — a shared, resettable demo account; open **Demo Profiles** to load any of 10 realistic Canadian households with up to 7 years of history
- **Docs:** [User guide](USER_GUIDE.md) · [Development timeline / devlog](DEVELOPMENT_TIMELINE.md) · [Video walkthrough script](VIDEO_WALKTHROUGH.md)

## What it does

The sidebar follows the financial order of operations, grouped into six sections, each with an overview page and a guided Previous/Next tour.

| Section | Highlights |
|---|---|
| **Set up & get data in** | Accounts (chequing, savings, credit, LOC, loans, mortgage, investment); manual entry; **CSV and PDF statement import** with auto-categorization and an edit-before-import preview; **smart categories** learned from your own labels; optional **Plaid** bank connections |
| **See the truth** | Dashboard, net worth with asset/liability breakdown, history and a **month-over-month bridge**, **Money Flow** (Sankey of where each dollar goes), **Cash-Flow Forecast** (chequing balance range and overdraft risk), spending heatmap, reports |
| **Fix leaks & kill debt** | Budgets with alerts, bills, recurring-charge detection with **price-increase alerts**, paycheque calculator, **ML insights** (forecasts with a tested accuracy, anomalies, budget suggestions, why spending changed), debt tracking with an animated avalanche vs. snowball **payoff race**, a **Credit Score Optimizer** (utilization-aware paydown plans with pay-by dates and an estimated score), **Mortgage Renewal** shock with live Bank of Canada rates |
| **Build & grow** | Goals with the **chance of reaching each on time**, **Emergency Runway** (with and without EI), annual review, investment recommendations, ETF model portfolios, rebalancing, GICs, properties |
| **Shelter & protect** | Tax planning with an interactive **tax-bracket staircase**, **RRSP / TFSA / FHSA / RESP** trackers and RRSP-vs-TFSA comparison, Canadian income types, insurance planning |
| **Project & automate** | Retirement projector, **Path Forward** recovery simulator with a financial-health tier, financial planning, **What-If Sandbox** (raise, move, new child, RRSP), inflation tracker, notifications |

Key figures carry an **"explain this number"** button: the formula, your own inputs, and a link to the CRA or Canada.ca page behind any rate or limit.

Also included: a public marketing site (landing, about, contact, privacy, terms), a spam-resistant contact form, and an admin area (contact inbox, user roles).

## Architecture

```
                 ┌─────────────────────────── Render: persfin-app ───────────────────────────┐
 Browser  ─────▶ │  Express 5 API  (/api/*)   +   built React SPA served as static files     │
 (React 19 SPA)  │  Passport sessions · helmet · rate limiting · Plaid · CSV/PDF import      │
                 └───────────────┬───────────────────────────────────────┬───────────────────┘
                                 │ Mongoose                              │ HTTPS + X-ML-Key
                                 ▼                                       ▼
                          MongoDB Atlas                   Render: persfin-ml (FastAPI)
                    (data + session store)          Holt-Winters forecasts + backtests ·
                                                    IsolationForest anomalies · budget
                                                    suggestions · learned categories
```

Serving the SPA from the API keeps everything on one origin, so session cookies and `/api` calls need no cross-site configuration. The ML service is a separate deployable because its dependencies (pandas, scikit-learn, statsmodels) are heavy and Python-native; it requires a shared secret so only the API can call it.

| Layer | Stack |
|---|---|
| Web (`web/`) | React 19, TypeScript, Vite 7, React Router 7 (all pages code-split with `React.lazy`), Recharts, Lucide icons, date-fns |
| Server (`server/`) | Node.js, Express 5, TypeScript (strict), Mongoose 9, Passport (local strategy), connect-mongo, helmet, express-rate-limit, Multer, csv-parse, pdfjs-dist, Plaid, Nodemailer, Altcha |
| ML (`python-ml/`) | Python, FastAPI, pandas, scikit-learn, statsmodels |
| Data | MongoDB (33 models); sessions stored in MongoDB |
| Hosting | Render (two services, defined in [`render.yaml`](render.yaml)) |

```
My_PersFin_App/
├── server/src/
│   ├── routes/        # one router per feature area, mounted under /api
│   ├── models/        # Mongoose schemas
│   ├── utils/         # pure calculation logic (tax, debt payoff, balances, PDF parsing…)
│   ├── middleware/    # requireLogin / requireAdmin
│   ├── jobs/          # alert engine + scheduler
│   ├── scripts/       # demo seeding, make-admin, token encryption
│   └── __tests__/     # Jest suites
├── web/src/
│   ├── pages/         # route-level screens (public/, admin/ subfolders)
│   ├── components/    # shared UI
│   ├── contexts/      # auth, theme, toast, shared financial data
│   ├── nav/           # section/stage structure and guide copy
│   └── __tests__/     # Vitest suites
├── python-ml/         # FastAPI service + pytest tests
└── render.yaml        # deployment blueprint
```

## Running locally

**Prerequisites:** Node.js 20.19+ (required by Vite 7), Python 3 for the ML service. No database server is needed locally: without `MONGO_URI` the server keeps its data in a SQLite file (Node's built-in `node:sqlite`, Node 22.13 or later). The hosted version sets `MONGO_URI` and uses MongoDB; a production server with neither refuses to start. On SQLite and on a standalone MongoDB the ledger uses its repair path instead of multi-document transactions, which need a MongoDB replica set (Atlas is one).

```bash
# 1. API  → http://localhost:3000
cd server
cp .env.example .env        # then edit; see the table below
npm install
npm run dev

# 2. Web  → http://localhost:5173  (Vite proxies /api to :3000)
cd web
npm install
npm run dev

# 3. ML service (optional — only the ML Insights page needs it) → http://localhost:8000
cd python-ml
py -m pip install -r requirements.txt      # `python` / `pip` on macOS/Linux
py -m uvicorn main:app --port 8000 --reload
```

On Windows, `start-backend.bat`, `start-web.bat` and `start-ml-service.bat` do the same. Open http://localhost:5173, register, and either add data or load a profile from **Demo Profiles**.

### Environment variables (`server/.env`)

| Variable | Required in production | Purpose |
|---|---|---|
| `MONGO_URI` | for the hosted version | MongoDB connection string. Unset: SQLite |
| `DB_KIND` | no | `sqlite` or `mongo`, to override the choice |
| `FINANCE_DB_PATH` | no | The SQLite file (default `finance.db` in the portal's data folder) |
| `LOCAL_DEMO` | no | `1` on your own computer: demo data only, automatic sign-in to the demo account, sign-up off. Refused in production |
| `SESSION_SECRET` | yes | Signs session cookies (server refuses to start without it) |
| `ENCRYPTION_KEY` | yes | 32-byte base64 key for AES-256-GCM encryption of Plaid tokens: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `ALTCHA_HMAC_KEY` | yes | Signs the contact form's proof-of-work challenge |
| `SETUP_SECRET` | for seeding | Guards `POST /api/setup/seed-demo` |
| `ML_SERVICE_URL` | for ML | Base URL of the ML service (default `http://localhost:8000`) |
| `ANTHROPIC_API_KEY` | for the assistant | Anthropic API key for the in-app assistant; without it the assistant shows "not set up". Each question is billed to this key |
| `ASSISTANT_MODEL` | no | Model for the assistant (default `claude-opus-5-5`) |
| `ASSISTANT_DAILY_LIMIT` | no | Assistant questions per user per 24 hours (default `40`; the shared demo account counts as one user) |
| `ML_API_KEY` | for ML | Shared secret sent as `X-ML-Key`; **set the same value on the ML service**. Unset locally = no auth |
| `APP_URL` | for reset emails | Public URL used in password-reset links |
| `SMTP_HOST` `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASS` `EMAIL_FROM` | for email | Gmail needs a 16-character App Password |
| `PLAID_CLIENT_ID` `PLAID_SECRET` `PLAID_ENV` | for bank sync | Plaid credentials (`sandbox` by default) |
| `FRONTEND_URL` | optional | Extra allowed CORS origin |

To grant admin rights, see [Admin area](#admin-area).

## Admin area

Sign in as an admin and open `/admin` (admins also get an **Admin portal** button at the top right of the main app). The first admin is created from the command line, because no signup path can grant it: register normally, then `cd server && npm run make-admin -- you@example.com`. Further admins are promoted from the Users tab.

- **Contact inbox** — a mail-style list, 15 per page, with All / New / Read / Replied tabs, search (name, email, title or message) and an unread badge. Each row shows a title (the visitor's optional subject, or the first 40 characters of the message followed by `...`) and stays **bold until read**. Click a row to expand it into a wide reading area, which also marks it read. **Reply** and **Forward** open a compose panel with To, Cc and Bcc that opens your own email program (`mailto:`), so it needs no server email setup and works even when the app's own email is down.
- **Users** — search by name or email, 15 per page, each account's status (Active / Disabled / Locked) and last login. **Manage** opens a dialog to make or remove an admin, **disable / enable** an account (an already-open session ends immediately), **unlock** a locked one, or **create a one-time password-reset link** to give the user (valid 24 hours, works without email, shown once).
- **Required profile** — registration asks for a first name (1+ characters) and last name (2+); new accounts are then sent to Profile & Settings to choose a province. Existing users are sent there too whenever a required field is missing. The contact form requires the same name plus a subject and message of at least 3 characters. This keeps the admin's users list and contact inbox readable. The shared demo login is exempt.
- **Account security** — 5 wrong passwords lock that account for 15 minutes (never permanently, and no automatic emails). Signed-in users can change their password in Profile & Settings and can't reuse their last 5 passwords. The shared demo login is exempt from lockout and password changes.

## Testing

```bash
cd server    && npm test                       # Jest — 564 tests
cd web       && npm test                       # Vitest — 284 tests
cd python-ml && py -m pip install -r requirements-dev.txt && py -m pytest -q   # 26 tests
```

- **Server:** pure-logic suites (tax, debt payoff, account rules, categorization, PDF text extraction, email, auth guards) plus **HTTP-level tests** that run the real routers against an in-memory SQLite database (`npm test`) or a throwaway MongoDB (`npm run test:mongo`) — authentication gates, balance side-effects, and **tenant isolation** (one user can never read, edit, delete or post into another's data).
- **Ledger:** every transaction write (manual, CSV/PDF import, recurring post, Plaid) updates rows and balances in one MongoDB transaction; tests fire concurrent posts and edits, inject a failure into each write path, race duplicate imports and recurring posts (idempotency keys), and run on both a replica set and a standalone server.
- **Real-session tests** (Passport + express-session, only the per-IP limiter off): lockout after 5 wrong passwords, disabling a user's live session, one-time reset links, change-password and the last-5-passwords rule.
- **Web:** formatters, navigation structure, redirect safety, chart theming and regression tests for past bugs.
- **ML:** shared-secret auth on every endpoint, forecast horizon and band ordering, anomaly detection, budget suggestions, learned categories (unseen store numbers, reasons, held-out accuracy) and forecast backtests.
- **Analytics:** each insight is a pure function in `server/src/utils/insights/` with its own suite — money flow (every node balances), cash-flow forecast, goal odds, spending-change split, price creep, mortgage maths (checked against the published $400K / 5% / 25-year payment), EI runway, CCB, what-if, and the card-payment double-count guard.

There is no CI pipeline yet; run the three commands above before pushing. Type-check with `npx tsc --noEmit` (server) and `npx tsc -b` (web).

## Deployment

[`render.yaml`](render.yaml) defines both services. `persfin-app` builds the web and server and serves the SPA from Express; `persfin-ml` runs uvicorn. Secrets marked `sync: false` are entered once in the Render dashboard; `SESSION_SECRET`, `SETUP_SECRET`, `ALTCHA_HMAC_KEY` and the ML key are generated by Render, and the ML key is shared between the two services automatically.

## Security notes

- Passwords hashed with bcrypt; sessions are `httpOnly`, `sameSite=lax`, `secure` in production, stored in MongoDB with a 7-day TTL.
- Every data query is scoped to the signed-in user; covered by the isolation tests above.
- Login hardening: a timed per-account lockout (5 wrong passwords -> 15 minutes), admin-disabled accounts whose sessions end immediately, one-time admin reset links instead of temporary passwords, and a last-5-passwords rule (bcrypt hashes, never returned).
- Rate limiting on login, registration, password reset and the contact form; helmet security headers; 5xx responses return a generic message and log the detail.
- Plaid access tokens are encrypted at rest; the production server refuses to start without its secrets.
- The ML service requires a shared secret; `/health` stays open for Render's health check.
- Commits are guarded by [gitleaks](https://github.com/gitleaks/gitleaks) through `pre-commit` (see [`.pre-commit-config.yaml`](.pre-commit-config.yaml)): it blocks hard-coded credentials, files over 1 MB, and any `.env`, CSV/statement or `data/` file. One-time setup per clone: `winget install Gitleaks.Gitleaks`, `py -m pip install pre-commit`, `pre-commit install`. Test with demo profiles or synthetic data, never real statements.
- Not yet done: a Content-Security-Policy (it would block Plaid Link without tuning) and CSRF tokens (mitigated by `sameSite=lax`). See the known-gaps list in [DEVELOPMENT_TIMELINE.md](DEVELOPMENT_TIMELINE.md).

## License

No `LICENSE` file is included yet (`server/package.json` declares ISC). Add one before redistributing.
