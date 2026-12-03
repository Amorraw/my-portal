// Sorts a transaction category into one of a few plain-language groups, so the
// analytics pages can say "Home & utilities" instead of listing 120 categories.
//
// Categories come from three places: the budgeting catalog (data/categoryCatalog.ts),
// demo data ("Restaurants", "TFSA Contribution"), and whatever a user or a bank
// import typed. So the catalog is checked first, then keywords, then "other".
import { CATEGORY_CATALOG } from "../../data/categoryCatalog";

export type SpendingGroup =
  | "home"
  | "living"
  | "lifestyle"
  | "work"
  | "debt"
  | "savings"
  | "tax"
  | "other";

export const GROUP_LABELS: Record<SpendingGroup, string> = {
  home: "Home & utilities",
  living: "Everyday living",
  lifestyle: "Lifestyle",
  work: "Work & childcare",
  debt: "Debt payments",
  savings: "Savings & investing",
  tax: "Taxes",
  other: "Other",
};

// Display order, roughly from "must pay" to "chose to".
export const GROUP_ORDER: SpendingGroup[] = ["home", "living", "work", "debt", "tax", "lifestyle", "savings", "other"];

// Money that moves between your own accounts rather than leaving you. Checked
// before anything else: "Emergency Savings" and "RRSP / TFSA" live in the
// catalog's "payments" major, which also holds real debt payments.
// Every pattern matches whole words; a stem written as "grocer\w*" also matches
// "groceries", while plain "car" does not match "card".
const SAVINGS_RE = /\b(tfsa|rrsp|fhsa|resp|rdsp|invest\w*|savings?|emergency (fund|savings)|gics?)\b/i;
const DEBT_RE = /\b(debts?|loans?|line of credit|card payments?|payoff|money owed|owned to family|support payments?)\b/i;
const TAX_RE = /\b(income tax\w*|tax (repayment|payment)s?|cra)\b/i;

const KEYWORD_GROUPS: [RegExp, SpendingGroup][] = [
  [/\b(rent|mortgages?|hydro|power|utilit\w*|internet|phones?|cable|streaming|property tax\w*|strata|condo|home|water|heating|gas bill|natural gas|security|storage)\b/i, "home"],
  [/\b(daycare|child ?care|business expenses?|work\w*|professional)\b/i, "work"],
  [/\b(grocer\w*|transit|transport\w*|bus|taxi|fuel|gas|parking|vehicles?|cars?|auto|health\w*|medical|dental|prescriptions?|pharmac\w*|insurance|pets?|vet|bank fees?|personal care)\b/i, "living"],
  [/\b(restaurants?|dining|eating out|coffee|shopping|clothing|entertainment|travel\w*|vacations?|fitness|gym|subscriptions?|hobb\w*|gifts?|education|tuition|kids|activities|lessons|alcohol|lottery|books|donations?|charity|recreation)\b/i, "lifestyle"],
];

const MAJOR_TO_GROUP: Record<string, SpendingGroup> = {
  "housing-expenses": "home",
  "living-expenses": "living",
  "work-expenses": "work",
  "personal-expenses": "lifestyle",
};

const catalogMajorByName = new Map<string, string>();
for (const major of CATEGORY_CATALOG) {
  for (const sub of major.subcategories) catalogMajorByName.set(sub.name.toLowerCase(), major.key);
}

export function spendingGroup(category: string | undefined | null): SpendingGroup {
  const name = (category ?? "").trim();
  if (!name) return "other";
  // Normalise slugs such as "emergency-fund" and "debt-payoff" from the seed data.
  const words = name.replace(/[-_]/g, " ");
  if (SAVINGS_RE.test(words)) return "savings";
  if (DEBT_RE.test(words)) return "debt";
  if (TAX_RE.test(words)) return "tax";

  // The catalog's "Gas" is the natural-gas utility, but as a bare transaction
  // category it almost always means fuel ("Gas bill" or "Natural gas" still
  // reach the home group through the keywords below).
  if (name.toLowerCase() === "gas") return "living";

  const major = catalogMajorByName.get(name.toLowerCase());
  if (major && MAJOR_TO_GROUP[major]) return MAJOR_TO_GROUP[major];

  for (const [re, group] of KEYWORD_GROUPS) if (re.test(words)) return group;
  return "other";
}

/**
 * True when an "income" entry is really the receiving side of a transfer between
 * your own accounts (a TFSA contribution landing in the TFSA, a card payment
 * landing on the card). Those are recorded twice, once as an expense on the
 * paying account and once as income on the receiving one, so counting them as
 * income would double-count money you already had.
 */
export function isInternalTransferIncome(category: string | undefined | null): boolean {
  const g = spendingGroup(category);
  return g === "savings" || g === "debt";
}
