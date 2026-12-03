# Video Walkthrough Script — My Personal Finance Web App

A recording script for an **8:30–8:55** feature walkthrough (fits the 7–10
minute target with room to breathe). It follows the app's own built-in
"order of operations" — the same six sections in the sidebar, in the same
sequence — so the video doubles as a demonstration of *why* the app is laid
out the way it is, not just *what* each page does.

**Demo data:** the walkthrough uses the built-in **"Average Canadian"** demo
profile (Demo Profiles → profile 5 — *Ana Garcia, Calgary, AB*) with **3
years of history** loaded. It's a realistic single-earner household: City of
Calgary payroll, a mortgage, an auto loan, one credit card, TFSA + RRSP
already started, and a couple of live savings goals — good, mid-of-the-road
numbers that make every calculation in the video mean something, instead of
narrating over an empty account.

---

## 1. Video Description (copy-paste ready)

> A complete tour of **My Personal Finance Web App** — a Canadian personal
> finance platform that takes you from "I don't know where my money goes" to
> a fully costed retirement plan, in the order that actually makes financial
> sense: see the truth → stop the leaks → kill high-interest debt → fund
> goals → invest the surplus → shelter it from tax → protect it → project it
> forward → automate the upkeep.
>
> Walked through using the app's built-in "Average Canadian" demo profile —
> a realistic household budget with a mortgage, an auto loan, a credit card,
> and existing TFSA/RRSP savings — so every chart and recommendation you see
> is reacting to real (synthetic) transaction history, not an empty
> dashboard.
>
> **What's covered:**
> - Linking accounts and importing transactions (CSV/PDF, auto-categorized)
> - The Dashboard, Net Worth tracker, Spending Heatmap, and exportable Reports
> - Budgets, Bills, Recurring subscriptions, and AI-assisted forecasting &
>   anomaly detection
> - Avalanche vs. Snowball debt payoff planning
> - Goals, investment recommendations, ETF model portfolios, and rebalancing
> - Canadian tax-sheltered accounts: RRSP vs. TFSA, FHSA, RESP, and a live
>   tax-planning estimator
> - Insurance planning, retirement projection (CPP/OAS-aware), and
>   inflation-adjusted long-range planning
> - Bank connection sync and proactive notifications — keeping the plan
>   current without re-entering anything by hand
>
> ⏱️ Timestamps in the pinned comment / chapter list below.
> 🧪 All figures shown are synthetic demo data, not a real household.

---

## 2. Chapter Markers (copy-paste ready)

```
0:00 Welcome & the "Average Canadian" demo profile
0:40 1. Set Up & Get Data In — accounts, transactions, import
2:00 2. See the Truth — dashboard, net worth, spending, reports
3:15 3. Fix Leaks & Kill Debt — budgets, bills, ML insights, debt payoff
4:50 4. Build & Grow — goals, investing, ETFs, rebalancing
6:05 5. Shelter & Protect — tax, RRSP/TFSA/FHSA/RESP, insurance
7:20 6. Project & Automate — retirement, bank sync, notifications
8:35 Wrap-up
```

---

## 3. Pre-recording checklist

- [ ] `web` and `server` both running (`npm run dev` in each), plus the
      Python ML service (`cd python-ml && uvicorn main:app --port 8000`) so
      the forecast/anomaly/budget-suggestion calls in Chapter 3 don't error.
- [ ] Log in as the shared **`user_test@demo.com`** demo login, then **Demo
      Profiles → "The Average Canadian" → 3 years of history → Activate**.
      Reload once so every page's cache picks up the new data. Use this
      login specifically, not a fresh throwaway account: a first name, last
      name and province are now mandatory on every account, and a new or
      incomplete one is sent straight to Profile & Settings to fill them in
      before it can reach anything else, including Demo Profiles — the demo
      login alone is exempt from that.
- [ ] Light mode looks closest to the landing/marketing pages shown in the
      cold open — switch to it before recording if the last session left
      dark mode on (moon/sun toggle, top-right).
- [ ] Clear the browser's notification badge count once by visiting
      Notifications and reading or dismissing whatever's there — the header
      badge now updates the instant you do, so there's no lingering red
      number left to distract on camera.
- [ ] 1440×900 (or similar 16:10/16:9 desktop) window size reads cleanly at
      1080p; avoid an ultrawide or a narrow laptop window, both stretch the
      sidebar oddly on screen capture.

---

## 4. Full script

Each block: **on-screen actions** (what to click, in order) then **say**
(narration). Timestamps assume brisk but unhurried clicking/talking — pad or
trim to your own pace; the chapter *order* matters more than hitting the
timestamp to the second.

### 0:00 — Welcome & the "Average Canadian" demo profile *(0:00–0:40)*

**On screen:** Land on the public marketing homepage (signed out) → click
**See how it works** to reveal the six-stage carousel, let it sit for 2–3
seconds *(optional: click it again to show it collapsing back down — same
button toggles it either way)* → click **Log in** → **Demo Profiles** →
activate **"The Average Canadian"** at 3 years of history (or skip the
activation click if it's pre-loaded, and just show the resulting Dashboard).

**Say:**
> "This is a Canadian personal finance web app — it takes you from 'I don't
> know where my money goes' all the way to a costed retirement plan, in the
> order that actually makes financial sense. To make every number mean
> something, I'm using the app's built-in 'Average Canadian' demo profile —
> a realistic household with a mortgage, a car loan, one credit card, and
> some savings already started. Three years of transaction history, so the
> forecasts and trends you'll see are reacting to real patterns, not an
> empty dashboard."

---

### 0:40 — 1. Set Up & Get Data In *(0:40–2:00)*

**On screen:** **Accounts** (show the 7 linked accounts — chequing, savings,
TFSA, RRSP, credit card, auto loan, mortgage) → **Transactions** (scroll the
categorized list, point out a couple of auto-categorized rows) → **Import**
(open the CSV/PDF uploader, point at the bank-picker dropdown without
necessarily uploading anything live).

**Say:**
> "Step one is always the same in real life: know what you actually have.
> Accounts holds everything — bank, savings, registered accounts, the credit
> card, the auto loan, the mortgage. Transactions is where the real detail
> lives, auto-categorized as they come in. And if you're bringing in
> history from your bank, Import reads a CSV or even a PDF statement
> directly — no manual re-typing three years of spending."

---

### 2:00 — 2. See the Truth *(2:00–3:15)*

**On screen:** **Dashboard** (point at the KPI cards, the cash-flow chart,
the allocation donut) → click **Run Smart Analysis** if time allows (shows
net worth snapshot + debt detection + forecast + anomalies + budget
suggestions running as one checklist) → **Net Worth** (assets vs.
liabilities trend line) → **Spending Heatmap** (calendar view of daily
spend) → **Reports & Export** (show the CSV/PDF export options).

**Say:**
> "Before any decision, you need the truth. The Dashboard is the one-glance
> summary — income vs. expenses, where the money's allocated, and a 'Run
> Smart Analysis' button that refreshes net worth, re-scans for debts you
> haven't logged yet, and kicks off the forecasting you'll see in a moment.
> Net Worth tracks assets against liabilities over time — for this
> household, that's the mortgage and auto loan working against the TFSA and
> RRSP balances. The Spending Heatmap turns three years of transactions into
> a calendar you can actually read at a glance. And Reports exports
> everything as a CSV or PDF — handy for an accountant, or just your own
> records."

---

### 3:15 — 3. Fix Leaks & Kill Debt *(3:15–4:50)*

**On screen:** **Budgets** (category limits vs. actual, e.g. Groceries
$700/mo) → **Bills** (upcoming due dates) → **Recurring** (detected
subscriptions) → **ML Insights** (Forecast tab — 3-month spending forecast
by category; Anomalies tab — flagged unusual transactions) → **Debts**
(the three liabilities: mortgage, auto loan, credit card) → **Debt Payoff
Plan** (select the credit card + auto loan, compare Avalanche vs. Snowball
side by side).

**Say:**
> "Before investing a single dollar, stop the bleeding. Budgets catches
> overspending by category — Groceries is capped at $700 a month here, and
> you can see instantly whether that's being held. Bills keeps due dates
> from becoming late fees, and Recurring surfaces subscriptions you might've
> forgotten you're paying for. ML Insights is where it gets genuinely
> useful: a statistical forecast of next quarter's spending per category,
> and an anomaly scan that flags transactions that don't match your normal
> pattern — a $400 grocery run instead of the usual $150, say.
>
> Then, debt. This household is carrying a mortgage, an auto loan, and a
> credit card balance. The Debt Payoff Plan runs both the Avalanche strategy
> — highest interest rate first, mathematically optimal — and Snowball —
> smallest balance first, for the psychological win — and shows you the
> real interest saved and months shaved off each way. Paying down debt at
> 20%+ interest is a guaranteed return no investment can match, which is
> exactly why this comes before Build & Grow, not after."

---

### 4:50 — 4. Build & Grow *(4:50–6:05)*

**On screen:** **Goals** (the three live goals: Family Vacation, RRSP
Top-Up, Pay Off Auto Loan — progress bars) → **Annual Review** (year-over-year
summary) → **Recommendations** (risk-based investment suggestions; set a
target year 15–20+ years out to show the projection paging through it in
10-year windows — the breadcrumb above the table, e.g. "2026–2035 ›
2036–2045", switches the chart, its 5-year gridlines and the year-by-year
table together) → **ETF Portfolios** (a model couch-potato portfolio) →
**Rebalancing** (enter a holding, click Calculate, and scroll to the
"Tax-Efficient Rebalancing Order" list at the bottom — each line reads
cleanly now, no longer overlapping) → *(mention, don't dwell:* Investment
Performance, GIC Tracker, Properties*)*.

**Say:**
> "Once the leaks are fixed and the high-interest debt has a plan, the
> surplus goes to work. Goals tracks specific targets — here, a family
> vacation, topping up the RRSP toward its contribution room, and finishing
> off the auto loan — each with a target date and a progress bar. Annual
> Review rolls the whole year up into one checkup. Recommendations suggests
> an asset allocation based on risk tolerance and time horizon, and for a
> longer goal it pages the year-by-year projection in 10-year windows, so a
> 25 or 30-year retirement horizon is just as readable as a 5-year one. ETF
> Portfolios shows model couch-potato portfolios you can copy directly, and
> Rebalancing compares actual holdings against target and lays out the exact
> trades — buy this, sell that — plus the tax-smart order to make them in.
> Past that, Performance tracks real returns against a benchmark, the GIC
> Tracker handles guaranteed-rate deposits and their maturity dates, and
> Properties covers real estate as part of net worth."

---

### 6:05 — 5. Shelter & Protect *(6:05–7:20)*

**On screen:** **Tax Planning** (Alberta bracket estimate, deductions) →
**RRSP vs. TFSA** (the decision-comparison tool) → *(quick pass:* TFSA Room
Calculator, TFSA Tracker, RRSP Tracker, FHSA Tracker, RESP Tracker, Income
Types*)* → **Insurance Planning** (life/disability coverage gap check).

**Say:**
> "A dollar saved from tax is a guaranteed return — that's what this whole
> section is about. Tax Planning estimates the actual bracket and refund
> picture for this Alberta household, and RRSP vs. TFSA answers the question
> everyone actually has: which one, and how much. Behind it sit dedicated
> trackers for TFSA contribution room, RRSP deduction room, the FHSA for a
> first home, and RESP grants for a child's education — each one tracking
> contribution limits so you never over-contribute and trigger a CRA
> penalty. Income Types breaks down how dividends, capital gains, and
> interest are each taxed differently.
>
> And then Protect: Insurance Planning checks life and disability coverage
> against income and dependents, because one bad year — an accident, a
> death, a disability — shouldn't undo everything built up to this point."

---

### 7:20 — 6. Project & Automate *(7:20–8:35)*

**On screen:** **Retirement Projector** (CPP/OAS-aware projection to a target
retirement age) → **Path Forward** (the app's own "what should I do next"
recommendation) → *(mention:* Financial Planning, Inflation Tracker*)* →
**Bank Connections** (Plaid-style account linking) → **Notifications**
(proactive alerts).

**Say:**
> "Finally: does today's plan actually reach retirement? The Retirement
> Projector factors in CPP and OAS alongside personal savings to model
> retirement age and income. Path Forward is the app closing the loop on
> itself — it looks at everything you've entered and tells you the single
> next best action. Financial Planning extends that into long-range
> scenario modelling, and the Inflation Tracker keeps every projection
> honest against the real cost of living, not today's dollars pretending to
> be tomorrow's.
>
> Last piece: automation. Bank Connections links accounts directly so
> transactions and balances update themselves instead of needing another
> CSV import next month, and Notifications proactively flags things like
> an upcoming bill, a budget about to be blown, or a big anomaly — so
> staying on top of your finances doesn't mean checking in every day, it
> means the app tells you when something actually needs your attention."

---

### 8:35 — Wrap-up *(8:35–8:55)*

**On screen:** Back to Dashboard, brief final overview shot.

**Say:**
> "That's the full loop — see the truth, fix leaks, kill debt, build and
> grow, shelter and protect, then project and automate — the same order
> that makes sense with real money, not just software menus. Thanks for
> watching."

---

## 5. Timing summary

| Chapter | Start | Duration |
|---|---|---|
| Welcome & demo profile | 0:00 | 0:40 |
| 1. Set Up & Get Data In | 0:40 | 1:20 |
| 2. See the Truth | 2:00 | 1:15 |
| 3. Fix Leaks & Kill Debt | 3:15 | 1:35 |
| 4. Build & Grow | 4:50 | 1:15 |
| 5. Shelter & Protect | 6:05 | 1:15 |
| 6. Project & Automate | 7:20 | 1:15 |
| Wrap-up | 8:35 | 0:20 |
| **Total** | | **≈ 8:55** |

---

## 6. Notes on what's condensed

Eleven stages and ~40 pages don't fit in 8–10 minutes at any real depth, so
this script deliberately dwells on the two or three flagship pages per
section (the ones with the most visual payoff — charts, comparisons, live
numbers) and only *names* the rest while the cursor passes over them
(Investment Performance, GIC Tracker, Properties, the individual
TFSA/RRSP/FHSA/RESP trackers, Financial Planning, Inflation Tracker). If a
longer cut is ever useful — a 15–20 minute "deep dive" version — each of
those named-but-not-shown pages is a natural place to insert its own
30–45 second beat without changing the overall structure.

**The admin portal (`/admin`) is left out entirely**, by design, not by time
pressure: it's a separate, role-gated surface for whoever runs the site —
a searchable, filterable list of every account (role, status, last login,
one-time password-reset links) and a mail-style inbox for messages sent
through the public Contact form (reply/forward, read/unread, search). None
of it is part of a customer's own experience of managing their finances,
which is what this walkthrough promises, so it has no natural place in the
six-stage order of operations above. A separate short "for site operators"
cut would be the right place for it, not a beat bolted onto this one.
