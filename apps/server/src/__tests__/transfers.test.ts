import { revolvingPaymentIds, dropRevolvingPayments } from "../utils/insights/transfers";

const types = new Map([["chq", "chequing"], ["visa", "credit-card"], ["car", "auto-loan"], ["loc", "line-of-credit"]]);
const t = (id: string, type: string, accountId: string, amount: number, day: number, category = "x") =>
  ({ _id: id, type, accountId, amount, date: new Date(2026, 7, day), category });

describe("revolvingPaymentIds", () => {
  const txns = [
    t("groceries", "expense", "visa", 596, 10, "Groceries"),   // purchase on the card
    t("pay-visa", "expense", "chq", 500, 27, "Debt Payment"),   // payment from chequing…
    t("visa-recv", "income", "visa", 500, 27, "Debt Payment"),  // …lands on the card
    t("pay-car", "expense", "chq", 350, 27, "Debt Payment"),    // loan payment
    t("car-recv", "income", "car", 350, 27, "Debt Payment"),
    t("rent", "expense", "chq", 500, 1, "Rent"),                // same amount, far from the payment date
  ];

  it("marks only the card payment, not the loan payment or a same-sized bill", () => {
    expect([...revolvingPaymentIds(txns, types)]).toEqual(["pay-visa"]);
  });

  it("leaves a card alone when its purchases aren't recorded (the payment is the only record of spending)", () => {
    const noPurchases = txns.filter(x => x._id !== "groceries");
    expect(revolvingPaymentIds(noPurchases, types).size).toBe(0);
  });

  it("matches within three days and uses each expense once", () => {
    const two = [
      t("buy", "expense", "loc", 50, 1),
      t("p1", "expense", "chq", 200, 10), t("r1", "income", "loc", 200, 12),
      t("p2", "expense", "chq", 200, 20), t("r2", "income", "loc", 200, 26), // 6 days apart: no match
    ];
    expect([...revolvingPaymentIds(two, types)]).toEqual(["p1"]);
  });

  it("dropRevolvingPayments removes just those expenses", () => {
    expect(dropRevolvingPayments(txns, types).map(x => x._id)).not.toContain("pay-visa");
    expect(dropRevolvingPayments(txns, types)).toHaveLength(txns.length - 1);
  });
});
