/**
 * Education copy for the six section landing pages.
 *
 * Deliberately general: no figures, limits, rates, dates or rules appear here,
 * because those change year to year and this file is not the place that would
 * be kept up to date. Where a topic depends on current rules, the copy says so
 * and points the reader to official sources instead. A test enforces the
 * shape (1-3 paragraphs of 3-7 sentences, no digits) so edits stay in bounds.
 */

export interface GuideParagraph {
  /** Short label so a reader can scan: why it matters / how to use it / watch for. */
  title: string;
  text: string;
}

export interface GuidePage {
  /** Route of the page this card describes. Must be an item in the section. */
  to: string;
  /** One line: what you do on this page. */
  blurb: string;
  /** A snapshot of what the page contains. */
  features: string[];
}

export interface SectionGuide {
  sectionId: string;
  paragraphs: GuideParagraph[];
  pages: GuidePage[];
}

export const SECTION_GUIDES: SectionGuide[] = [
  {
    sectionId: "start",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "Every number this app shows you is only as good as the information behind it. " +
          "Accounts tell it what you own and owe, and transactions tell it where your money actually goes. " +
          "Without both, the dashboard, budgets and projections are guesses rather than facts. " +
          "Spending a little time here makes everything that follows more accurate.",
      },
      {
        title: "How to use it best",
        text:
          "Start by adding every account you hold, including credit cards, loans and savings, so your full picture is represented. " +
          "Then bring in your transactions, either by entering them, importing a statement, or connecting a bank later in the tour. " +
          "Review categories as you go, because consistent categories are what make budgets and reports meaningful. " +
          "Revisit this section regularly rather than once, since stale data quietly undermines every later stage.",
      },
      {
        title: "What to watch for",
        text:
          "Balances that do not match your real statements are the most common source of confusing results. " +
          "If something looks off later, come back here first and compare against your bank's own figures. " +
          "Duplicate imports and uncategorised transactions are the next things to check.",
      },
    ],
    pages: [
      {
        to: "/accounts",
        blurb: "Record what you own and what you owe.",
        features: [
          "Chequing, savings, credit card and loan accounts",
          "Current balances gathered in one place",
          "The foundation every other page builds on",
        ],
      },
      {
        to: "/transactions",
        blurb: "Review the day-to-day movement of your money.",
        features: [
          "A searchable history of income and spending",
          "Categories you can review and correct",
          "Column filters to find exactly what you need",
        ],
      },
      {
        to: "/import",
        blurb: "Bring in history without retyping it.",
        features: [
          "Upload statement files such as CSV or PDF",
          "Saves entering past transactions by hand",
          "Feeds your transactions, budgets and reports",
        ],
      },
    ],
  },
  {
    sectionId: "truth",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "Once your data is in, this section turns it into a picture you can read at a glance. " +
          "Most people have a rough feeling about their finances but not an accurate one, and the gap between the two is where poor decisions hide. " +
          "Seeing your real position, without judgement, is the starting point for every improvement. " +
          "It also gives you a baseline to measure future progress against.",
      },
      {
        title: "How to use it best",
        text:
          "Begin with the dashboard for a quick health check, then look at net worth to see what you own minus what you owe. " +
          "Use the spending heatmap to spot patterns in when and how you spend, which often reveals habits that a monthly total hides. " +
          "When you need to share information with an accountant or keep your own records, the reports tools export what you have. " +
          "Check in on a regular schedule so that changes show up as trends rather than surprises.",
      },
      {
        title: "What to watch for",
        text:
          "Net worth can move for reasons that have little to do with your behaviour, such as market swings or property values. " +
          "Focus on the direction over months and years rather than any single day. " +
          "Treat this section as a mirror, not a scorecard.",
      },
    ],
    pages: [
      {
        to: "/",
        blurb: "A quick health check of your overall finances.",
        features: [
          "A snapshot of your financial position",
          "Key totals visible at a glance",
          "A jumping-off point to the rest of the app",
        ],
      },
      {
        to: "/net-worth",
        blurb: "See what you own compared with what you owe.",
        features: [
          "Assets and liabilities broken out",
          "One number to track your progress",
          "Shows which side is driving the change",
        ],
      },
      {
        to: "/money-flow",
        blurb: "See where each dollar goes in one picture.",
        features: [
          "Income flowing into bills, spending and savings",
          "Optional gross-pay view with tax, CPP and EI",
          "Your savings rate, with how it's calculated",
        ],
      },
      {
        to: "/cash-flow-forecast",
        blurb: "See your chequing balance weeks ahead.",
        features: [
          "Paydays and bills placed on their next dates",
          "A likely range from many simulated futures",
          "The chance of an overdraft, and what causes it",
        ],
      },
      {
        to: "/spending-heatmap",
        blurb: "Spot spending patterns across time.",
        features: [
          "A calendar view of your daily spending",
          "Habits that monthly totals hide",
          "Heavy-spending days stand out quickly",
        ],
      },
      {
        to: "/reports",
        blurb: "Take your data with you.",
        features: [
          "Downloadable reports of your finances",
          "Formats suited to an accountant or your own records",
          "A clean way to keep a history",
        ],
      },
    ],
  },
  {
    sectionId: "stop-the-bleeding",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "Before you try to grow money, it pays to stop it leaking away. " +
          "Small recurring costs, missed bills and unplanned spending quietly consume income that could be working for you. " +
          "Debt is the other big drain, because interest is a cost you pay for certain, while investment returns are never guaranteed. " +
          "Clearing costly debt is often one of the most reliable improvements available.",
      },
      {
        title: "How to use it best",
        text:
          "Set budgets for the categories where you spend most, and keep your bills and recurring charges visible so nothing surprises you. " +
          "Use the paycheck calculator to understand what you actually take home, and the insights page to flag unusual activity worth a second look. " +
          "Then record every debt with its balance, rate and minimum payment. " +
          "The payoff plan lets you compare strategies and choose one you will really stick with.",
      },
      {
        title: "What to watch for",
        text:
          "A plan you can follow beats a perfect plan you abandon. " +
          "The avalanche approach usually minimises interest, while the snowball approach offers earlier wins, and either is far better than drifting. " +
          "Review your budget when your life changes, since a budget that no longer fits is usually ignored.",
      },
    ],
    pages: [
      {
        to: "/budgets",
        blurb: "Set spending limits before the money is gone.",
        features: [
          "Limits by spending category",
          "See where you are over or under",
          "Adjust as your life changes",
        ],
      },
      {
        to: "/bills",
        blurb: "Keep upcoming payments in view.",
        features: [
          "Due dates for rent, utilities and other essentials",
          "Auto-pay marking for bills that pay themselves",
          "Helps you avoid late fees",
        ],
      },
      {
        to: "/recurring",
        blurb: "Find the charges that repeat.",
        features: [
          "Subscriptions and regular payments in one list",
          "Easy to spot ones you no longer use",
          "Shows your fixed monthly commitments",
        ],
      },
      {
        to: "/paycheck-calculator",
        blurb: "Understand what you actually take home.",
        features: [
          "Estimate net pay from a salary",
          "See how deductions add up",
          "Plan around real income, not the headline figure",
        ],
      },
      {
        to: "/ml-insights",
        blurb: "Let the app point out what looks unusual.",
        features: [
          "Automated detection of unusual transactions",
          "Spending forecasts",
          "Prompts for a closer look",
        ],
      },
      {
        to: "/debts",
        blurb: "List everything you owe in one place.",
        features: [
          "Balance, interest rate and minimum payment for each debt",
          "Your total owed at a glance",
          "A payoff planner comparing avalanche and snowball",
        ],
      },
      {
        to: "/debt-optimization",
        blurb: "Choose a payoff strategy and test it.",
        features: [
          "Avalanche, snowball or a blend of the two",
          "Compare total interest and time to payoff",
          "Tools for lump sums, mortgages and consolidation",
        ],
      },
      {
        to: "/credit-score-optimizer",
        blurb: "Plan paydowns that lift your credit score.",
        features: [
          "Lower cards, lines of credit or loans by dollars or % of limit",
          "Pay-by dates before each statement, a quarter at a time",
          "An estimated score and utilization chart for each strategy",
        ],
      },
      {
        to: "/mortgage-renewal",
        blurb: "See your payment when your mortgage renews.",
        features: [
          "Today's Bank of Canada rates as a starting point",
          "The effect on your monthly surplus",
          "The stress-test rate and a longer-amortization option",
        ],
      },
    ],
  },
  {
    sectionId: "build",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "With spending under control and costly debt handled, surplus money can start building your future. " +
          "Goals give that money a purpose, whether it is an emergency fund, a home or something further away. " +
          "Investing then lets time and compounding work in your favour. " +
          "Having a clear reason for each dollar also makes it easier to stay calm when markets are volatile.",
      },
      {
        title: "How to use it best",
        text:
          "Begin by defining goals and putting an emergency cushion first, because it stops setbacks from forcing you to sell investments at a bad time. " +
          "Use the recommendation and model portfolio tools to understand the choices and how risk and diversification fit together. " +
          "Track performance and rebalance occasionally to keep your mix aligned with your intentions. " +
          "Guaranteed investment certificates and property sit alongside these as different ways to hold value.",
      },
      {
        title: "What to watch for",
        text:
          "The annual review is a good moment to step back and ask whether your goals and risk level still fit your life. " +
          "Investing carries risk, and past results do not guarantee future ones. " +
          "The tools here are educational aids, so consider professional advice for decisions with large consequences.",
      },
    ],
    pages: [
      {
        to: "/goals",
        blurb: "Give your savings a purpose.",
        features: [
          "Targets such as an emergency fund or a down payment",
          "Progress toward each goal",
          "Keeps saving deliberate rather than accidental",
        ],
      },
      {
        to: "/emergency-runway",
        blurb: "See how long savings would last without income.",
        features: [
          "Current spending or essentials only",
          "With and without Employment Insurance",
          "Whether to count your TFSA as a backstop",
        ],
      },
      {
        to: "/annual-review",
        blurb: "A yearly checkup on your whole plan.",
        features: [
          "A checklist you can work through by category",
          "Progress summaries",
          "A prompt to adjust goals as life changes",
        ],
      },
      {
        to: "/investment-recommendations",
        blurb: "Learn what suits your situation.",
        features: [
          "Suggestions shaped by your profile and risk comfort",
          "Guidance on how allocation and risk relate",
          "An educational starting point, not a promise",
        ],
      },
      {
        to: "/etf-portfolios",
        blurb: "Explore ready-made portfolio mixes.",
        features: [
          "Model portfolios built from index funds",
          "Compare mixes by risk level",
          "Ideas for placing holdings across accounts",
        ],
      },
      {
        to: "/portfolio-rebalancing",
        blurb: "Keep your mix on target.",
        features: [
          "Compare holdings with your target allocation",
          "See how far things have drifted",
          "Work out adjustments to get back on track",
        ],
      },
      {
        to: "/investment-performance",
        blurb: "See how your investments have done.",
        features: [
          "Returns, gains and losses",
          "Comparison against benchmarks",
          "Performance viewed over time",
        ],
      },
      {
        to: "/gic-tracker",
        blurb: "Keep track of guaranteed deposits.",
        features: [
          "Term, rate and maturity for each certificate",
          "Interest you can expect to earn",
          "Know when each one comes due",
        ],
      },
      {
        to: "/properties",
        blurb: "Include real estate in the picture.",
        features: [
          "The properties you own",
          "Home value shown alongside your other assets",
          "Useful for rental or long-term holdings",
        ],
      },
    ],
  },
  {
    sectionId: "keep",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "How much you keep matters as much as how much you earn or grow. " +
          "Canada offers registered accounts designed to reduce or defer tax on savings for retirement, education, home ownership and more. " +
          "Different kinds of investment income are also taxed differently, so where you hold things can change your result. " +
          "Insurance completes the picture by protecting your plan from events you cannot predict.",
      },
      {
        title: "How to use it best",
        text:
          "Use the comparison and room tools to understand which account suits a given goal, and the trackers to keep contributions organised. " +
          "Learn how income types are treated so you can place investments sensibly. " +
          "Government limits and rules in this area are set by the authorities and change over time, so always confirm current details with official sources before acting. " +
          "Insurance planning helps you think through what would happen to your household if income stopped or a serious event occurred.",
      },
      {
        title: "What to watch for",
        text:
          "Over-contributing or misreading eligibility can be costly, so accurate records are worth the effort. " +
          "Tax planning is most valuable when done before a deadline rather than after it. " +
          "When your situation is complex, a qualified tax professional is well worth consulting.",
      },
    ],
    pages: [
      {
        to: "/tax-planning",
        blurb: "Plan your taxes before filing time.",
        features: [
          "Estimates that show how tax builds up",
          "Deductions and possible refunds",
          "Lets you act before a deadline, not after",
        ],
      },
      {
        to: "/rrsp-vs-tfsa",
        blurb: "Compare two popular accounts side by side.",
        features: [
          "A direct comparison of the two options",
          "Helps match the account to your situation",
          "Shows the trade-offs behind each choice",
        ],
      },
      {
        to: "/tfsa-room",
        blurb: "Work out how much room you may have.",
        features: [
          "A calculator for contribution room",
          "Helps you avoid over-contributing",
          "Built from your own history",
        ],
      },
      {
        to: "/tfsa-tracker",
        blurb: "Keep a record of TFSA activity.",
        features: [
          "Contributions and withdrawals in one place",
          "A clear running history",
          "Supports accurate room calculations",
        ],
      },
      {
        to: "/rrsp-tracker",
        blurb: "Keep a record of RRSP activity.",
        features: [
          "Contributions tracked over time",
          "Deduction planning support",
          "A clean record for tax season",
        ],
      },
      {
        to: "/fhsa-tracker",
        blurb: "Track savings meant for a first home.",
        features: [
          "Contributions toward a home purchase",
          "Progress against your down payment goal",
          "A tidy record of activity",
        ],
      },
      {
        to: "/resp-tracker",
        blurb: "Track savings for a child's education.",
        features: [
          "Contributions for a beneficiary",
          "Government education grants in view",
          "Progress toward school costs",
        ],
      },
      {
        to: "/income-types",
        blurb: "Learn how different income is treated.",
        features: [
          "Interest, dividends and capital gains explained",
          "Why each kind is taxed differently",
          "Guidance on common tax slips",
        ],
      },
      {
        to: "/insurance-planning",
        blurb: "Think through what needs protecting.",
        features: [
          "Life, disability and critical illness cover",
          "Estimate how much protection you may need",
          "Spot gaps in your current coverage",
        ],
      },
    ],
  },
  {
    sectionId: "forward",
    paragraphs: [
      {
        title: "Why it matters",
        text:
          "The final section asks whether today's decisions actually reach the future you want. " +
          "Projections turn habits into outcomes, showing where you are likely to land if you keep going as you are. " +
          "They also reveal how much small changes matter over long periods. " +
          "Automation then makes good behaviour the default rather than something you must remember.",
      },
      {
        title: "How to use it best",
        text:
          "Use the retirement projector and financial planning tools to test different scenarios, such as saving more or retiring later. " +
          "The path forward view helps you decide what to do next, and the inflation tracker reminds you that purchasing power changes over time. " +
          "Connect your bank accounts so that new transactions flow in without manual effort. " +
          "Revisit your assumptions regularly, because a projection is only as good as the inputs you give it.",
      },
      {
        title: "What to watch for",
        text:
          "Projections are estimates, not promises, so treat them as a range of possibilities. " +
          "Automation saves time but still deserves an occasional check that everything is syncing correctly. " +
          "Financial planning is a cycle, so returning to the earlier sections whenever your life changes is part of doing it well.",
      },
    ],
    pages: [
      {
        to: "/retirement",
        blurb: "Test whether your savings reach retirement.",
        features: [
          "Projected savings and retirement income",
          "Public pension and benefit estimates",
          "Scenarios for different retirement ages",
        ],
      },
      {
        to: "/path-forward",
        blurb: "See what to do next.",
        features: [
          "Suggested next steps from your data",
          "Priorities in a sensible order",
          "Turns analysis into action",
        ],
      },
      {
        to: "/financial-planning",
        blurb: "Look at the long-term picture.",
        features: [
          "Long-range scenarios and a roadmap",
          "What-if planning for big decisions",
          "Brings the earlier sections together",
        ],
      },
      {
        to: "/what-if",
        blurb: "Try a big change before you make it.",
        features: [
          "A raise, a move, a new child or a bigger RRSP",
          "Take-home pay, tax and the Canada Child Benefit side by side",
          "What the change does to your savings over time",
        ],
      },
      {
        to: "/inflation-tracker",
        blurb: "See how rising prices affect your plans.",
        features: [
          "Cost-of-living changes over time",
          "Purchasing power put into context",
          "Helps you adjust long-term assumptions",
        ],
      },
      {
        to: "/bank-connections",
        blurb: "Let your data arrive on its own.",
        features: [
          "Link a bank through a hosted sign-in flow",
          "Transactions sync without manual entry",
          "Keeps every other page current",
        ],
      },
    ],
  },
];

/** Guide for a section id, or undefined for an unknown id. */
export function guideFor(sectionId: string): SectionGuide | undefined {
  return SECTION_GUIDES.find(g => g.sectionId === sectionId);
}
