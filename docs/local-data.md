# Your local data

My Portal keeps two kinds of things apart:

- **The code** (this repository) is general-purpose. It knows *kinds* of source, such as "course library folder", "learning platform", "feeds", "media service" or "code host". It never names a school, course provider, service or person.
- **Your data** stays on your computer, in `local/` at the repo root. Git ignores that folder. It holds which sources you use, your portfolio entries and your research ideas.

A future multi-user or SaaS version works the same way: each person adds their own connectors and signs in to their own paid services. The code ships no one's course material and no provider's name.

## The files

| File | What it holds | Shape |
|---|---|---|
| `local/portal.json` | Your connectors (sources), the address of the full finance app, an optional display name | `PortalSettings` in [`libs/core/src/local.ts`](../libs/core/src/local.ts) |
| `local/projects.json` | Your portfolio entries | `Project[]` in [`libs/core/src/projects.ts`](../libs/core/src/projects.ts) |
| `local/ideas.json` | Your research board | `Idea[]` in the same file |
| `local/neutral-denylist.txt` | Words that must never be committed: schools, providers, services, your names and handles | one per line, `#` for comments |

[`local.example/`](../local.example) has a generic copy of each file. Copy it to `local/` to start.

Missing files are fine. The portal then starts empty (or with the built-in starter ideas), and the first change you save creates the file.

## How the portal reads and writes them

- **Development:** the portal's Vite dev server serves `/local/<name>.json` from `local/`. It answers only on `127.0.0.1`, only for the names above, and only JSON under 2 MB. Set `PORTAL_LOCAL_DIR` to use another folder.
- **Desktop (later):** the Electron app keeps the same files in its user-data folder, encrypted with the operating system's key store (`@my-portal/security`).
- **Cloud (later):** one store per signed-in user. Nothing is shared between users.

Course videos, PDFs and slides are never copied into `local/` or the repo. The Education space reads them where they already are, from your course library folder.

## Keeping the repo neutral

```
npm run check:neutral           # files git tracks now
npm run check:neutral:history   # every commit and commit author (run before a first push)
```

The pre-commit hook runs the same check on staged changes (see `.pre-commit-config.yaml`). The history check also reports commit author names. Before the repository is ever published, it should get a fresh history, or authors rewritten, so that those names don't travel with it.
