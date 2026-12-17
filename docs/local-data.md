# Your data

My Portal keeps two kinds of things apart:

- **The code** (this repository) is general-purpose. It knows *kinds* of source, such as "course library folder", "learning platform", "feeds", "media service" or "code host". It never names a school, course provider, service or person.
- **Your data** stays on your computer, in a folder outside the repository: `MyPortalData` in your home folder (for example `C:UsersyouMyPortalData`), or the folder in `PORTAL_DATA_DIR`. Because it is outside the repo, nothing in it can be committed by accident. It holds which sources you use, your portfolio entries, your research ideas and the Personal Finance database.

A multi-user or SaaS version works the same way: each person adds their own sources and signs in to their own paid services. The code ships no one's course material and no provider's name.

## Two ways to run it

```
npm run dev          # your version: everything in your data folder
npm run dev:public   # the published version, as a new user sees it: sample data only
```

Both run the same code, so every feature you see in your version is in the published one too, with sample data instead of yours. `dev:public` copies `local.example/` to `.public-preview/` (git-ignored) on every start and shows a **Public preview** badge; changes made there are thrown away on the next start.

Use the first to check that the portal has what you want. Use the second to check that nothing personal shows.

## The files

| File | What it holds | Shape |
|---|---|---|
| `portal.json` | Your sources, the address of the full finance app, an optional display name. Edited in **Sources & settings**. | `PortalSettings` in [`libs/core/src/local.ts`](../libs/core/src/local.ts) |
| `projects.json` | Your portfolio entries. Edited in **Projects → Portfolio**. | `Project[]` in [`libs/core/src/projects.ts`](../libs/core/src/projects.ts) |
| `ideas.json` | Your research board. Edited in **Projects → Research**. | `Idea[]` in the same file |
| `finance.db` | The Personal Finance database (SQLite) for local development | made by the finance server |
| `neutral-denylist.txt` | Words that must never be committed: schools, providers, services, your names and handles | one per line, `#` for comments |

[`local.example/`](../local.example) has a generic copy of the first three. Missing files are fine: the portal starts empty (or with the built-in starter ideas), and the first change you save creates the file.

## How the portal reads and writes them

- **Development:** the portal's Vite server serves `/local/<name>.json` from your data folder. It answers only on `127.0.0.1`, only for the names above, only same-origin writes, and only JSON under 2 MB.
- **Desktop (later):** the Electron app keeps the same files in its user-data folder, encrypted with the operating system's key store (`@my-portal/security`).
- **Cloud (later):** one store per signed-in user. Nothing is shared between users.

Course videos, PDFs and slides are never copied into your data folder or the repo. The Education space reads them where they already are, from your course library folder.

## Keeping the repo neutral

```
npm run check:neutral           # files git tracks now
npm run check:neutral:history   # every commit and commit author (run before a first push)
```

Every commit runs the same check on the staged changes, together with a secrets scan (gitleaks), a 1000 KB size limit and a block on bank exports, `.env` and database files. The hook is `tools/git-hooks/pre-commit`, turned on by `npm install` at the repo root; `npm run check:commit` runs it by hand. It needs gitleaks: `winget install Gitleaks.Gitleaks`. The words come from `neutral-denylist.txt` in your data folder; without that file the check has nothing to look for and says so.
