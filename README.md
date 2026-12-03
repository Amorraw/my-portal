# My Portal

One place for the important parts of everyday life, built as an Nx monorepo so the same TypeScript core runs on desktop, web, cloud, mobile, TV and Raspberry Pi.

| Space | What it holds | Source today |
|---|---|---|
| **Home** | Today across every space: what to study, budget status, goal progress, habits, headlines | All spaces |
| **Wellbeing** | Check-ins, habits, sleep and activity, journal, health records | Your own entries, devices |
| **Education** | Programs, Mathematics, bookshelf, captures, notes | A course library folder (packs and media, read in place) and learning platforms you use |
| **Careers** | Career paths, certification prep, applications, résumé and portfolio | Learning-platform connectors and your own records |
| **Projects** | Your portfolio of projects and a research board for deciding which tool to build next | Your projects; code-host links |
| **Dreams & Goals** | Dreams → goals → milestones, linked to items in any space | Finance goals; links across spaces |
| **Lifestyle** | **Personal Finance** (the full app), routines, home, food and recipes, travel, hobbies, people and events, shopping lists | The finance app (apps/server, apps/web, apps/ml); your own entries |
| **News & Entertainment** | Headlines from feeds you choose, reading list, watchlist, music and podcasts | RSS/Atom feeds and links (articles stay with their publishers) |

The list of spaces lives in one place: [`libs/core/src/spaces.ts`](libs/core/src/spaces.ts).

## Layout

```
my-portal/
├── apps/
│   ├── portal/     React 19 + Vite: the My Portal shell (spaces, Home, Projects, finance widgets, search)
│   ├── server/     Express 5 + Mongoose API (from My_PersFin_App)      → cloud/SaaS and the desktop's local server
│   ├── web/        React 19 + Vite web app (from My_PersFin_App)        → browser, desktop window, TV/Pi kiosk builds
│   ├── desktop/    Electron wrapper: runs server + ML + bundled MongoDB  (from My_PersFin_App "electron")
│   ├── ml/         Python FastAPI ML service                            (from My_PersFin_App "python-ml")
│   └── mobile-finance-stub/   empty Expo stub carried over; the real apps/mobile comes later
├── libs/
│   ├── core/       spaces, levels, shared types and pure calculations (no DOM, no Node APIs)
│   ├── data/       repository interfaces; MongoDB adapter now, encrypted SQLite (local-first) per space next
│   ├── security/   secrets and encryption per platform (Electron safeStorage, Keychain/Keystore, Pi key file)
│   ├── ui-tokens/  design tokens from Course Library (light and dark), as CSS and TypeScript
│   ├── ai/         the shared assistant
│   └── feature-*/  home · wellbeing · education · careers · projects · finance · goals · lifestyle · news
├── docs/finance/   My_PersFin_App's README, user guide, devlog and video script
├── local.example/  sample data: what `npm run dev:public` shows, and the shape of your own data files
└── tools/dev/      start scripts and portal-shell.cmd
```

Planned apps: `mobile` (Expo React Native), `tv` (React Native tvOS: Apple TV, Android TV, Fire TV; Samsung and LG TVs use the web build), `pi-agent` (Node service on Raspberry Pi for sensors over MQTT; the Pi screen runs the web build as a kiosk).

## Getting started (Windows)

My Portal uses **Node 24**, kept inside the repo so the system Node that Course Library builds with is not changed:

1. Download the Windows x64 zip of the current Node 24 LTS from nodejs.org, check it against `SHASUMS256.txt`, and unzip it to `.tools\node` (ignored by git).
2. Open `tools\dev\portal-shell.cmd`: a terminal with that Node first on the PATH.
3. In that terminal:

```
npm install                 # Nx and TypeScript (root)
npx nx run-many -t install  # each app's own dependencies (npm ci per app; ml uses pip)
npx nx run-many -t build -p server web portal
npx nx run-many -t test  -p server web portal ml
npx nx run-many -t typecheck          # shared libraries
npx nx graph                          # see how the projects connect
```

**Python (the finance ML service)** uses [uv](https://docs.astral.sh/uv/), also kept inside the repo: download the Windows x64 zip from uv's GitHub releases, check it against its `.sha256` file, and unzip it to `.tools\uv`. Then `npx nx run ml:install` puts a private Python 3.14 in `.tools\python`, makes `apps/ml/.venv`, and installs the exact versions in `apps/ml/requirements.lock`. `ml:test`, `ml:dev` and `ml:build` use that environment, and `ml:lock` refreshes the lock file after `requirements*.txt` change. The system Python is not used. The environment is created with Python's own `venv` module because its launcher is signed: some security software blocks unsigned programs, including uv's launcher. For the same reason `ml:build` does not make an exe: it copies the signed Python into `apps/ml/dist/persfin-ml` with the service's packages, and the desktop app starts the service with it.

**Run it:** open a terminal with `toolsdevportal-shell.cmd` (it puts the repo's Node 24 first) and run `npm run dev`. That starts the finance API (:3000), the finance app (:5173) and the portal (**http://localhost:5174**) on your data folder. `npm run dev:public` runs the same code on sample data, as a new user of the published version sees it. Set `PORTAL_PORT`, `FINANCE_WEB_PORT` or `FINANCE_API_PORT` first to use other ports.

**Signing in:** there is one sign-in for all of My Portal. On your computer the finance API runs as a **local demo**: the portal signs you in to a demo account by itself, the account is filled with a generated demo profile, and sign-up is switched off. The portal, every space and the finance app share that one session. The hosted version shows a sign-in and sign-up page instead, once, for everything.

**Finance data:** SQLite locally (`finance.db` in your data folder) and in the desktop app, using the `node:sqlite` module built into Node, so there is no database server to install. The hosted web version uses MongoDB: set `MONGO_URI`. The same models and routes run on both (`apps/server/src/sqlite` plugs in below Mongoose), and the server tests run on both: `npm test` (SQLite) and `npm run test:mongo` in `apps/server`. See `docs/finance/README.md` for environment variables and the ML service.

## How the pieces are combined

- **My_PersFin_App** was merged with its full git history (`git log --follow apps/server/...` shows the original commits). Its four parts keep their positions relative to each other, so their links to each other still work; each keeps its own `package-lock.json` for now, and Nx runs their existing npm scripts.
- **Course Library** is not changed. Education will read its program packs and media in place, from the folder set in your local data.
- **Your data** (settings, sources, portfolio entries, ideas) stays in a folder outside the repo, `MyPortalData` in your home folder by default, so it cannot be committed. The code only knows generic connector kinds such as "learning platform" or "course library folder", so no school, provider or personal names are committed. `npm run check:neutral` checks this. See [docs/local-data.md](docs/local-data.md).
- **Data:** finance runs on SQLite locally and in the desktop app, and on MongoDB for the hosted version. Each new space gets encrypted local SQLite behind `@my-portal/data` interfaces when it is built, so screens do not change when storage does.

## Roadmap

1. **Scaffold** (done): monorepo, finance app imported, spaces defined, builds and tests running from the new layout.
2. **Shell** (done): `apps/portal` with the spaces sidebar, Home, global search, light and dark themes, Personal Finance under Lifestyle (widgets plus the full app) with widgets on Home, Goals, Education and Careers, and Projects as a portfolio, research board and "Up next" ranking. Your data stays outside the repo; the repo stays neutral. Sources are edited in Sources & settings.
3. **Education:** Course Library rebuilt as `feature-education`.
4. **Goals, Careers, Wellbeing, Lifestyle, News & Entertainment:** data layer and encrypted SQLite.
5. **Devices:** mobile, TV, Raspberry Pi, then cloud/SaaS (multi-user, sign-in, separate data per user).
