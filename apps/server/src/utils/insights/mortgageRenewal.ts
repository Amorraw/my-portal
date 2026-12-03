// Mortgage renewal shock: what happens to the payment when the mortgage renews
// at a new rate. Canadian fixed-rate mortgages compound semi-annually (Interest
// Act), so the monthly rate is (1 + r/2)^(1/6) − 1, not r/12.

export interface RenewalInput {
  balance: number;          // owed today
  currentRate: number;      // annual %, today's contract rate
  amortMonths: number;      // months left to pay it off, as of today
  monthsToRenewal: number;  // until the current term ends
  renewalRate: number;      // annual %, the rate at renewal
  termMonths?: number;      // length of the new term (default 5 years)
  monthlySurplus?: number | null;
}

export interface RenewalResult {
  currentPayment: number;
  balanceAtRenewal: number;
  amortAtRenewalMonths: number;
  newPayment: number;
  change: number;                 // per month
  changePct: number;
  interestNextTermCurrent: number; // interest over the new term if the rate didn't change
  interestNextTermNew: number;
  surplusAfter: number | null;
  stressRate: number;             // the B-20 / qualifying rate: max(5.25%, rate + 2)
  stressPayment: number;
  curve: { rate: number; payment: number }[];
  keepPaymentAmortMonths: number | null; // amortization needed to keep today's payment, if possible
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Monthly rate for a Canadian fixed mortgage quoted at `annualPct`, compounded semi-annually. */
export function monthlyRate(annualPct: number): number {
  return Math.pow(1 + annualPct / 200, 1 / 6) - 1;
}

export function payment(principal: number, annualPct: number, months: number): number {
  if (months <= 0) return principal;
  const i = monthlyRate(annualPct);
  return i === 0 ? principal / months : (principal * i) / (1 - Math.pow(1 + i, -months));
}

export function balanceAfter(principal: number, annualPct: number, pmt: number, months: number): number {
  const i = monthlyRate(annualPct);
  let bal = principal;
  for (let m = 0; m < months && bal > 0; m++) bal = bal * (1 + i) - pmt;
  return Math.max(0, bal);
}

function interestOver(principal: number, annualPct: number, pmt: number, months: number): number {
  const i = monthlyRate(annualPct);
  let bal = principal, interest = 0;
  for (let m = 0; m < months && bal > 0; m++) {
    const int = bal * i;
    interest += int;
    bal = bal + int - pmt;
  }
  return interest;
}

/** Months to pay off `principal` at `pmt`; null if the payment doesn't cover the interest. */
export function amortizationMonths(principal: number, annualPct: number, pmt: number): number | null {
  const i = monthlyRate(annualPct);
  if (pmt <= principal * i) return null;
  // The tolerance stops floating-point noise (240.0000001) rounding up a whole month.
  return Math.ceil(-Math.log(1 - (principal * i) / pmt) / Math.log(1 + i) - 1e-6);
}

export function buildRenewal(input: RenewalInput): RenewalResult {
  const { balance, currentRate, amortMonths, monthsToRenewal, renewalRate, termMonths = 60, monthlySurplus = null } = input;
  const currentPayment = payment(balance, currentRate, amortMonths);
  const toRenewal = Math.min(monthsToRenewal, amortMonths);
  const balanceAtRenewal = balanceAfter(balance, currentRate, currentPayment, toRenewal);
  const amortAtRenewal = Math.max(1, amortMonths - toRenewal);
  const newPayment = payment(balanceAtRenewal, renewalRate, amortAtRenewal);
  const term = Math.min(termMonths, amortAtRenewal);
  const stressRate = Math.max(5.25, renewalRate + 2);
  const change = newPayment - currentPayment;

  const curve: { rate: number; payment: number }[] = [];
  for (let r = 1; r <= 9.0001; r += 0.25) curve.push({ rate: round2(r), payment: round2(payment(balanceAtRenewal, r, amortAtRenewal)) });

  return {
    currentPayment: round2(currentPayment),
    balanceAtRenewal: round2(balanceAtRenewal),
    amortAtRenewalMonths: amortAtRenewal,
    newPayment: round2(newPayment),
    change: round2(change),
    changePct: currentPayment > 0 ? round2((change / currentPayment) * 100) : 0,
    interestNextTermCurrent: round2(interestOver(balanceAtRenewal, currentRate, payment(balanceAtRenewal, currentRate, amortAtRenewal), term)),
    interestNextTermNew: round2(interestOver(balanceAtRenewal, renewalRate, newPayment, term)),
    surplusAfter: monthlySurplus === null ? null : round2(monthlySurplus - change),
    stressRate: round2(stressRate),
    stressPayment: round2(payment(balanceAtRenewal, stressRate, amortAtRenewal)),
    curve,
    keepPaymentAmortMonths: change > 0 ? amortizationMonths(balanceAtRenewal, renewalRate, currentPayment) : null,
  };
}
