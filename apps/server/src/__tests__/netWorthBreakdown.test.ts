// Regression test for a real bug: a liability account tracked as a Debt
// (e.g. via Dashboard's "Run Smart Analysis" → "Liability Accounts → Debts")
// disappeared from the net worth breakdown's category totals entirely, even
// though its balance still counted toward totalLiabilities — because
// creditCard/lineOfCredit only ever summed liabAccounts (untracked
// Account balances), never debts (tracked Debt.currentBalance). A tracked
// line-of-credit was doubly affected: the Debt model has no "line-of-credit"
// type at all (routes/debts.ts maps it to "other" on import), so even a
// fix that checked `debts` by type alone would still miss it.
// See server/src/routes/netWorth.ts (calcNetWorth) and
// server/src/utils/debtMatching.ts (originatingAccountType).
import { calcNetWorth } from "../routes/netWorth";

const acct = (name: string, type: string, balance: number) => ({ name, type, balance });
const debt = (name: string, type: string, currentBalance: number) => ({ name, type, currentBalance });

describe("calcNetWorth liability breakdown", () => {
  it("shows an untracked line-of-credit account in the lineOfCredit bucket", () => {
    const accounts = [acct("Scotiabank Student LOC", "line-of-credit", 8500)];
    const { breakdown, totalLiabilities } = calcNetWorth(accounts, [], []);
    expect(breakdown.liabilities.lineOfCredit).toBe(8500);
    expect(breakdown.liabilities.otherLiabilities).toBe(0);
    expect(totalLiabilities).toBe(8500);
  });

  it("still shows a TRACKED line-of-credit (Debt.type collapsed to 'other') in lineOfCredit, not otherLiabilities", () => {
    // The account is gone from `accounts` in the sense that it's now
    // represented by the Debt — same real-world liability, tracked.
    const accounts = [acct("Scotiabank Student LOC", "line-of-credit", 0)];
    const debts = [debt("Scotiabank Student LOC", "other", 8500)];
    const { breakdown, totalLiabilities } = calcNetWorth(accounts, debts, []);

    expect(breakdown.liabilities.lineOfCredit).toBe(8500);
    expect(breakdown.liabilities.otherLiabilities).toBe(0);
    // The whole point of the bug: this must never be lost from the total either.
    expect(totalLiabilities).toBe(8500);
  });

  it("shows a TRACKED credit-card debt in creditCard, not silently dropped", () => {
    const accounts = [acct("RBC Cashback Visa", "credit-card", 0)];
    const debts = [debt("RBC Cashback Visa", "credit-card", 1800)];
    const { breakdown, totalLiabilities } = calcNetWorth(accounts, debts, []);

    expect(breakdown.liabilities.creditCard).toBe(1800);
    expect(totalLiabilities).toBe(1800);
  });

  it("still buckets a genuinely miscellaneous debt (no matching account) under otherLiabilities", () => {
    const debts = [debt("Loan from a friend", "other", 500)];
    const { breakdown, totalLiabilities } = calcNetWorth([], debts, []);

    expect(breakdown.liabilities.otherLiabilities).toBe(500);
    expect(breakdown.liabilities.lineOfCredit).toBe(0);
    expect(totalLiabilities).toBe(500);
  });

  it("every liability bucket sums back to totalLiabilities in a realistic mixed scenario", () => {
    // Mirrors "The Overwhelmed Graduate" demo profile's shape: an untracked
    // credit card, and a mortgage + line-of-credit + student loan all
    // tracked as Debts.
    const accounts = [
      acct("PC Financial Mastercard", "credit-card", 4200),
      acct("Scotiabank Student LOC", "line-of-credit", 0), // tracked below
    ];
    const debts = [
      debt("First Calgary Mortgage", "mortgage", 300000),
      debt("Scotiabank Student LOC", "other", 8500),
      debt("NSLSC Student Loan", "student-loan", 29800),
    ];
    const { breakdown, totalLiabilities } = calcNetWorth(accounts, debts, []);

    const sumOfBuckets = Object.values(breakdown.liabilities).reduce((s, v) => s + v, 0);
    expect(sumOfBuckets).toBeCloseTo(totalLiabilities, 6);

    expect(breakdown.liabilities.creditCard).toBe(4200);
    expect(breakdown.liabilities.lineOfCredit).toBe(8500);
    expect(breakdown.liabilities.mortgages).toBe(300000);
    expect(breakdown.liabilities.loans).toBe(29800);
    expect(breakdown.liabilities.otherLiabilities).toBe(0);
  });
});
