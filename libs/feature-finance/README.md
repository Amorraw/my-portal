# Personal Finance

The finance app (apps/server, apps/web, apps/ml) is shared across spaces:

- **Lifestyle › Personal Finance:** the full app, plus its snapshot, budget, bills and goals widgets.
- **Home:** budget and upcoming bills. **Dreams & Goals:** savings goals. **Education:** learning spending. **Careers:** income and savings rate.
- **Projects:** listed as a portfolio entry.

Every widget reads the same finance API (session cookie, same origin), so you sign in once. Which space shows which widget is set in `SPACES[].finance` in `@my-portal/core`.
