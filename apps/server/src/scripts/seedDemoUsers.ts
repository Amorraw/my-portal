/**
 * Demo data seeder — creates 10 Canadian financial profiles with 1-7 years of
 * history (pass `years` in SeedOpts; defaults to 3), covering accounts,
 * transactions, budgets, bills, goals, debts, properties, recurring
 * transactions, investments, and TFSA/RRSP/FHSA/RESP tracker accounts.
 * Run: npm run seed:demo
 *
 * All demo accounts use password: Demo1234!
 * Emails: user_test1@demo.com … user_test10@demo.com
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { User } from "../models/User";
import { Account } from "../models/Account";
import { Transaction } from "../models/Transaction";
import { Budget } from "../models/Budget";
import { Bill, IBill } from "../models/Bill";
import { Goal, IGoal } from "../models/Goal";
import { NetWorthSnapshot } from "../models/NetWorthSnapshot";
import { Debt } from "../models/Debt";
import { Property } from "../models/Property";
import { RecurringTransaction } from "../models/RecurringTransaction";
import { TaxAccount } from "../models/TaxAccount";
import { Investment } from "../models/Investment";
import { TFSAAccount } from "../models/TFSAAccount";
import { RRSPAccount } from "../models/RRSPAccount";
import { FHSAAccount } from "../models/FHSAAccount";
import { RESPAccount } from "../models/RESPAccount";
import { DEBT_DEFAULTS, amortizedPayment } from "../routes/debts";
import { getRiskProfile, getETFRecommendations } from "../utils/investmentAdvisor";
import { computePaycheck } from "../utils/payroll";
import { calcCcb } from "../utils/ccb";

// ── Shared account-type sets ──────────────────────────────────────────────────

const LIABILITY_TYPES = new Set(["credit-card", "line-of-credit", "student-loan", "mortgage", "auto-loan", "personal-loan"]);
const TAX_WRAPPER_TYPES = new Set(["tfsa", "rrsp", "investment"]);

const PROVINCE_CITY: Record<string, string> = {
  ON: "Toronto", BC: "Vancouver", AB: "Calgary", QC: "Montreal", NS: "Halifax",
  MB: "Winnipeg", SK: "Regina", NB: "Saint John", NL: "St. John's",
  PE: "Charlottetown", YT: "Whitehorse", NT: "Yellowknife", NU: "Iqaluit",
};

// Illustrative CAD unit prices + assumed average annual return, per ETF symbol
// (matches the catalog in utils/investmentAdvisor.ts getETFRecommendations).
const ETF_MARKET: Record<string, { price: number; annualReturn: number }> = {
  VFV: { price: 145, annualReturn: 0.09 },
  VCN: { price: 45, annualReturn: 0.07 },
  VEF: { price: 28, annualReturn: 0.07 },
  VAB: { price: 25, annualReturn: 0.03 },
  VSB: { price: 24, annualReturn: 0.025 },
  VRE: { price: 18, annualReturn: 0.05 },
  XGB: { price: 22, annualReturn: 0.04 },
  VSP: { price: 50, annualReturn: 0.02 },
};

// Risk profile per persona (profileIndex 1-10) — used for ETF allocation on
// any tfsa/rrsp/investment account. Irrelevant for profiles with no such
// accounts (1, 2) but harmless to define.
const RISK_BY_PROFILE_INDEX: Array<"conservative" | "moderate" | "aggressive"> = [
  "conservative", "conservative", "moderate", "aggressive", "moderate",
  "moderate", "aggressive", "moderate", "conservative", "moderate",
];

// ── Seeded PRNG (Mulberry32) ──────────────────────────────────────────────────

export function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
// _rng and _now are set by seedProfile before each run so that "Reset" can use
// a deterministic seed (same data every time) while "Regenerate" uses Math.random.

let _rng: () => number = Math.random;
let _now: Date = new Date();

function rnd(min: number, max: number): number {
  return parseFloat((_rng() * (max - min) + min).toFixed(2));
}
function rndInt(min: number, max: number): number {
  return Math.floor(_rng() * (max - min + 1)) + min;
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(_rng() * arr.length)];
}
function txnDate(monthsAgo: number, day: number): Date {
  const d = new Date(_now);
  d.setDate(1);
  d.setHours(rndInt(8, 20), rndInt(0, 59), 0, 0);
  d.setMonth(d.getMonth() - monthsAgo);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, maxDay));
  return d;
}
/** Returns all bi-weekly pay dates going back `months` months. */
function payDates(months: number): Date[] {
  const anchor = new Date(_now);
  anchor.setMonth(anchor.getMonth() - months);
  anchor.setDate(1);
  const dates: Date[] = [];
  const cur = new Date(anchor);
  while (cur <= _now) {
    dates.push(new Date(cur));
    cur.setDate(cur.getDate() + 14);
  }
  return dates;
}

// ── Canadian content ──────────────────────────────────────────────────────────

const GROCERIES = ["Loblaw", "Metro", "No Frills", "Sobeys", "FreshCo", "Food Basics", "Real Canadian Superstore", "IGA", "Maxi", "Walmart Supercenter"];
const GAS = ["Petro-Canada", "Esso", "Shell Canada", "Pioneer", "Ultramar", "Fas Gas"];
const RESTAURANTS = ["Tim Hortons", "A&W Canada", "Harvey's", "Swiss Chalet", "Boston Pizza", "Montana's", "Kelsey's", "St-Hubert", "Mary Brown's Chicken", "Popeyes Canada", "Subway Canada"];
const COFFEE = ["Tim Hortons", "Second Cup", "Starbucks", "Williams Coffee Pub"];
const STREAMING = ["Netflix", "Crave TV", "Disney+", "Amazon Prime Video", "Spotify", "Apple TV+"];
const PHARMACIES = ["Shoppers Drug Mart", "Rexall", "Jean Coutu", "Pharmaprix"];
const CLOTHING = ["Winners", "H&M Canada", "Roots", "Banana Republic", "Reitmans", "Simons", "Hudson's Bay"];

// ── Profile types ─────────────────────────────────────────────────────────────

interface AcctDef {
  key: string;
  name: string;
  type: string;
  institution: string;
  openingBalance: number; // positive for both assets and liabilities
  /** Annual interest rate (%) on a liability, when it differs from DEBT_DEFAULTS. */
  interestRate?: number;
}
interface SpendRule {
  category: string;
  descriptions: string[];
  min: number;
  max: number;
  perMonth: number;    // average occurrences per month
  accountKey: string;
}
interface LiabilityPmt {
  accountKey: string;
  /** Installment loans and mortgages: the fixed monthly payment. */
  monthly?: number;
  /**
   * Credit cards and lines of credit: the payment covers the month's purchases
   * and interest plus this much. Positive pays the balance down; negative
   * leaves part of each month's spending on the card, so the balance grows.
   */
  paydown?: number;
  desc: string;
  sourceKey: string;
}
interface IncomeRule {
  category: string;
  descriptions: string[];
  min: number;
  max: number;
  perMonth: number;
  accountKey: string;
}
interface DemoProfile {
  email: string;
  firstName: string;
  lastName: string;
  province: string;
  accounts: AcctDef[];
  /** Salary as stated on the Demo Profiles page; take-home pay is derived from it. */
  grossAnnual: number;
  payDesc: string;
  payAccountKey: string;
  spending: SpendRule[];
  liabilityPayments: LiabilityPmt[];
  budgets: Array<{ category: string; amount: number }>;
  bills: Array<{ name: string; category: string; amount: number; dueDate: number }>;
  goals: Array<{ name: string; category: string; target: number; current: number; months: number; priority: string }>;
  savingsTransfers?: Array<{ category: string; desc: string; amount: number; accountKey: string; sourceKey: string }>;
  /** Children's ages today, for the Canada Child Benefit and GST/HST credit. */
  childAges?: number[];
  /** True for a single parent: the GST/HST credit gives the first child the adult amount. */
  singleParent?: boolean;
  /** Income other than salary and government benefits (child support, a partner's share, business revenue). */
  otherIncome?: IncomeRule[];
  /** Cash above `keep` in the pay account moves here at month end, as a saver would. */
  sweep?: { accountKey: string; keep: number; category: string; desc: string };
  /** Below this pay-account balance, discretionary spending is cut back. Default 500. */
  cashFloor?: number;
  /** First Home Savings Account — only set for pre-homeownership personas actively saving for a down payment. */
  hasFHSA?: boolean;
  /** RESP beneficiary — only set when the profile's existing accounts/goals already reference a named child/RESP. */
  respBeneficiary?: { name: string; birthYear: number };
}

// ── 10 Profiles ───────────────────────────────────────────────────────────────

export const PROFILES: DemoProfile[] = [

  // ── 1. The Overwhelmed Graduate ─────────────────────────────────────────────
  {
    email: "user_test1@demo.com",
    firstName: "Taylor",
    lastName: "Morrison",
    province: "ON",
    accounts: [
      { key: "chq",  name: "TD Everyday Chequing",      type: "chequing",      institution: "TD (TD Canada Trust)", openingBalance: 820 },
      { key: "cc1",  name: "PC Financial Mastercard",    type: "credit-card",   institution: "PC Financial",         openingBalance: 4200 },
      { key: "sol",  name: "Scotiabank Student LOC",     type: "line-of-credit",institution: "Scotiabank",            openingBalance: 8500 },
      // Integrated Canada-Ontario loan: the federal part has been interest-free
      // since April 1, 2023; Ontario's part (about 40%) charges prime + 1%.
      { key: "stl",  name: "NSLSC Student Loan",         type: "student-loan",  institution: "Other (specify)",       openingBalance: 29800, interestRate: 2.2 },
    ],
    grossAnnual: 38500, payDesc: "Payroll — Indigo Books & Music", payAccountKey: "chq",
    spending: [
      { category: "Rent",        descriptions: ["Interac e-Transfer – Landlord"],   min: 1250, max: 1250, perMonth: 1,   accountKey: "chq" },
      { category: "Groceries",   descriptions: GROCERIES,                            min: 75,   max: 110,  perMonth: 4,   accountKey: "cc1" },
      { category: "Transit",     descriptions: ["Presto Card Top-Up"],               min: 156,  max: 156,  perMonth: 1,   accountKey: "chq" },
      { category: "Restaurants", descriptions: RESTAURANTS,                          min: 12,   max: 45,   perMonth: 5,   accountKey: "cc1" },
      { category: "Coffee",      descriptions: COFFEE,                               min: 4,    max: 12,   perMonth: 6,   accountKey: "cc1" },
      { category: "Phone",       descriptions: ["Koodo Mobile"],                     min: 55,   max: 55,   perMonth: 1,   accountKey: "cc1" },
      { category: "Streaming",   descriptions: STREAMING,                            min: 14,   max: 22,   perMonth: 2,   accountKey: "cc1" },
      { category: "Shopping",    descriptions: ["Amazon.ca", "Dollarama"],           min: 20,   max: 80,   perMonth: 1,   accountKey: "cc1" },
      { category: "Healthcare",  descriptions: PHARMACIES,                           min: 15,   max: 55,   perMonth: 0.7, accountKey: "cc1" },
    ],
    liabilityPayments: [
      { accountKey: "cc1", paydown: -30, desc: "PC Financial Mastercard Payment", sourceKey: "chq" },
      { accountKey: "sol", paydown: 0,   desc: "Student Line Interest Payment",   sourceKey: "chq" },
      { accountKey: "stl", monthly: 300, desc: "NSLSC Loan Payment",              sourceKey: "chq" },
    ],
    cashFloor: 300,
    budgets: [
      { category: "Rent", amount: 1250 },
      { category: "Groceries", amount: 350 },
      { category: "Restaurants", amount: 200 },
      { category: "Transit", amount: 160 },
      { category: "Shopping", amount: 100 },
    ],
    bills: [
      { name: "Presto Monthly Pass", category: "transportation", amount: 156, dueDate: 1 },
      { name: "Koodo Mobile",        category: "phone",          amount: 55,  dueDate: 15 },
      { name: "Netflix",             category: "subscription",   amount: 18,  dueDate: 8 },
    ],
    goals: [
      { name: "Emergency Fund",       category: "emergency-fund", target: 3000,  current: 0,   months: 18, priority: "high" },
      { name: "Pay Off Credit Card",  category: "debt-payoff",    target: 4500,  current: 300, months: 24, priority: "high" },
    ],
  },

  // ── 2. The Over-Leveraged ────────────────────────────────────────────────────
  {
    email: "user_test2@demo.com",
    firstName: "Marcus",
    lastName: "Williams",
    province: "ON",
    accounts: [
      { key: "chq",  name: "BMO Performance Chequing",   type: "chequing",    institution: "BMO (Bank of Montreal)", openingBalance: 1200 },
      { key: "cc1",  name: "BMO World Elite Mastercard",  type: "credit-card", institution: "BMO (Bank of Montreal)", openingBalance: 8900 },
      { key: "cc2",  name: "Scotiabank Visa Infinite",    type: "credit-card", institution: "Scotiabank",             openingBalance: 6200 },
      { key: "auto", name: "Hyundai Financial Auto Loan", type: "auto-loan",   institution: "Other (specify)",        openingBalance: 21500 },
    ],
    grossAnnual: 57000, payDesc: "Payroll — Amazon Canada", payAccountKey: "chq",
    spending: [
      { category: "Rent",        descriptions: ["Interac e-Transfer – Landlord"],                  min: 1550, max: 1550, perMonth: 1,   accountKey: "chq" },
      { category: "Groceries",   descriptions: GROCERIES,                                           min: 85,   max: 130,  perMonth: 4,   accountKey: "cc1" },
      { category: "Gas",         descriptions: GAS,                                                 min: 50,   max: 80,   perMonth: 3,   accountKey: "cc1" },
      { category: "Restaurants", descriptions: RESTAURANTS,                                         min: 20,   max: 60,   perMonth: 4,   accountKey: "cc1" },
      { category: "Coffee",      descriptions: COFFEE,                                              min: 4,    max: 10,   perMonth: 6,   accountKey: "cc1" },
      { category: "Phone",       descriptions: ["Rogers Infinite Plan"],                            min: 65,   max: 65,   perMonth: 1,   accountKey: "cc2" },
      { category: "Internet",    descriptions: ["Rogers Ignite Internet"],                          min: 70,   max: 70,   perMonth: 1,   accountKey: "chq" },
      { category: "Shopping",    descriptions: [...CLOTHING, "Amazon.ca", "Best Buy Canada"],       min: 40,   max: 120,  perMonth: 1.5, accountKey: "cc2" },
      { category: "Entertainment",descriptions: ["Cineplex", "Ticketmaster CA", ...STREAMING],     min: 20,   max: 100,  perMonth: 1.5, accountKey: "cc2" },
      { category: "Insurance",   descriptions: ["Intact Auto Insurance"],                           min: 210,  max: 210,  perMonth: 1,   accountKey: "chq" },
    ],
    liabilityPayments: [
      { accountKey: "cc1", paydown: -50, desc: "BMO Mastercard Payment",   sourceKey: "chq" },
      { accountKey: "cc2", paydown: -50, desc: "Scotiabank Visa Payment",   sourceKey: "chq" },
      { accountKey: "auto", monthly: 446, desc: "Hyundai Auto Loan Payment", sourceKey: "chq" },
    ],
    budgets: [
      { category: "Rent", amount: 1550 },
      { category: "Groceries", amount: 700 },
      { category: "Restaurants", amount: 400 },
      { category: "Gas", amount: 300 },
      { category: "Shopping", amount: 300 },
    ],
    bills: [
      { name: "Rogers Infinite",   category: "phone",          amount: 65,  dueDate: 5 },
      { name: "Rogers Internet",   category: "internet",       amount: 70,  dueDate: 5 },
      { name: "Intact Auto Ins.",  category: "insurance",      amount: 210, dueDate: 20 },
    ],
    goals: [
      { name: "Pay Off BMO Card",  category: "debt-payoff", target: 9000, current: 1000, months: 30, priority: "high" },
      { name: "Emergency Fund",    category: "emergency-fund", target: 5000, current: 0, months: 24, priority: "medium" },
    ],
  },

  // ── 3. The Single Parent Surviving ──────────────────────────────────────────
  {
    email: "user_test3@demo.com",
    firstName: "Jennifer",
    lastName: "Nguyen",
    province: "BC",
    accounts: [
      { key: "chq",  name: "RBC Day to Day Chequing",    type: "chequing",    institution: "RBC (Royal Bank)", openingBalance: 4200 },
      { key: "sav",  name: "RBC High Interest eSavings",  type: "savings",     institution: "RBC (Royal Bank)", openingBalance: 6800 },
      { key: "cc1",  name: "RBC Avion Visa",              type: "credit-card", institution: "RBC (Royal Bank)", openingBalance: 2100 },
      { key: "tfsa", name: "EQ Bank TFSA Savings",        type: "tfsa",        institution: "EQ Bank",          openingBalance: 19500 },
      { key: "resp", name: "TD RESP",                     type: "investment",  institution: "TD (TD Canada Trust)", openingBalance: 11200 },
      { key: "mtg",  name: "CMHC Insured Mortgage",       type: "mortgage",    institution: "RBC (Royal Bank)", openingBalance: 492000 },
    ],
    grossAnnual: 68000, payDesc: "Payroll — BC Children's Hospital Foundation", payAccountKey: "chq",
    spending: [
      { category: "Childcare",   descriptions: ["YMCA Before & After School Care"],    min: 575,  max: 575,  perMonth: 1, accountKey: "chq" },
      { category: "Groceries",   descriptions: GROCERIES,                              min: 100,  max: 160,  perMonth: 4, accountKey: "cc1" },
      { category: "Gas",         descriptions: GAS,                                    min: 55,   max: 90,   perMonth: 2, accountKey: "cc1" },
      { category: "Restaurants", descriptions: RESTAURANTS,                            min: 25,   max: 70,   perMonth: 4, accountKey: "cc1" },
      { category: "Phone",       descriptions: ["Bell Mobility"],                      min: 85,   max: 85,   perMonth: 1, accountKey: "chq" },
      { category: "Internet",    descriptions: ["Shaw Internet"],                      min: 95,   max: 95,   perMonth: 1, accountKey: "chq" },
      { category: "Insurance",   descriptions: ["BCAA Home & Auto Insurance"],         min: 220,  max: 220,  perMonth: 1, accountKey: "chq" },
      { category: "Kids Activities", descriptions: ["Hockey Registration", "Soccer Club", "Swimming Lessons"], min: 80, max: 200, perMonth: 0.8, accountKey: "chq" },
      { category: "Healthcare",  descriptions: PHARMACIES,                             min: 20,   max: 80,   perMonth: 1, accountKey: "cc1" },
    ],
    liabilityPayments: [
      { accountKey: "cc1", paydown: 50,    desc: "RBC Visa Payment",    sourceKey: "chq" },
      // 30-year amortization at 5.25%, compounded semi-annually
      { accountKey: "mtg", monthly: 2700, desc: "RBC Mortgage Payment", sourceKey: "chq" },
    ],
    savingsTransfers: [
      { category: "TFSA Contribution",desc: "Transfer to EQ TFSA",  amount: 150, accountKey: "tfsa", sourceKey: "chq" },
      { category: "RESP Contribution",desc: "TD RESP Contribution",  amount: 200, accountKey: "resp", sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 600 },
      { category: "Restaurants", amount: 280 },
      { category: "Gas", amount: 180 },
      { category: "Healthcare", amount: 100 },
      { category: "Kids Activities", amount: 200 },
    ],
    bills: [
      { name: "Bell Mobility",          category: "phone",          amount: 85,  dueDate: 10 },
      { name: "Shaw Internet",          category: "internet",       amount: 95,  dueDate: 15 },
      { name: "BCAA Home & Auto Ins.",  category: "insurance",      amount: 220, dueDate: 1 },
    ],
    goals: [
      { name: "RESP for Emma", category: "education", target: 50000, current: 11200, months: 120, priority: "high" },
      { name: "Emergency Fund 3 Months", category: "emergency-fund", target: 12000, current: 6800, months: 18, priority: "high" },
      { name: "Vacation to Disneyland", category: "vacation", target: 4000, current: 500, months: 12, priority: "medium" },
    ],
    respBeneficiary: { name: "Emma", birthYear: new Date().getFullYear() - 8 },
    childAges: [8],
    singleParent: true,
    otherIncome: [
      // Federal Child Support Guidelines, BC table: one child, payor earning about $70K
      { category: "Child Support", descriptions: ["Child Support — FMEP BC"], min: 620, max: 620, perMonth: 1, accountKey: "chq" },
    ],
    sweep: { accountKey: "sav", keep: 3000, category: "Savings Transfer", desc: "Transfer to RBC eSavings" },
  },

  // ── 4. The Young Professional Building Wealth ─────────────────────────────
  {
    email: "user_test4@demo.com",
    firstName: "Ethan",
    lastName: "Park",
    province: "ON",
    accounts: [
      { key: "chq",  name: "Tangerine Chequing",          type: "chequing",  institution: "Tangerine",      openingBalance: 6800 },
      { key: "sav",  name: "Tangerine Savings",            type: "savings",   institution: "Tangerine",      openingBalance: 14500 },
      { key: "tfsa", name: "Wealthsimple TFSA",            type: "tfsa",      institution: "Wealthsimple Cash", openingBalance: 32000 },
      { key: "rrsp", name: "TD Waterhouse RRSP",           type: "rrsp",      institution: "TD (TD Canada Trust)", openingBalance: 18500 },
      { key: "auto", name: "Toyota Financial Auto Loan",   type: "auto-loan", institution: "Other (specify)", openingBalance: 14200 },
    ],
    grossAnnual: 87000, payDesc: "Payroll — Shopify Inc.", payAccountKey: "chq",
    spending: [
      { category: "Rent",        descriptions: ["Interac e-Transfer – Property Mgmt"],  min: 1950, max: 1950, perMonth: 1, accountKey: "chq" },
      { category: "Groceries",   descriptions: GROCERIES,                                min: 90,   max: 130,  perMonth: 4, accountKey: "chq" },
      { category: "Gas",         descriptions: GAS,                                      min: 50,   max: 90,   perMonth: 2, accountKey: "chq" },
      { category: "Restaurants", descriptions: RESTAURANTS,                              min: 25,   max: 75,   perMonth: 5, accountKey: "chq" },
      { category: "Coffee",      descriptions: COFFEE,                                   min: 5,    max: 15,   perMonth: 6, accountKey: "chq" },
      { category: "Phone",       descriptions: ["Fido Mobile"],                          min: 55,   max: 55,   perMonth: 1, accountKey: "chq" },
      { category: "Internet",    descriptions: ["Bell Fibe Internet"],                   min: 65,   max: 65,   perMonth: 1, accountKey: "chq" },
      { category: "Fitness",     descriptions: ["GoodLife Fitness"],                     min: 50,   max: 50,   perMonth: 1, accountKey: "chq" },
      { category: "Streaming",   descriptions: STREAMING,                                min: 14,   max: 30,   perMonth: 2, accountKey: "chq" },
      { category: "Insurance",   descriptions: ["Belairdirect Auto Insurance"],          min: 165,  max: 165,  perMonth: 1, accountKey: "chq" },
      { category: "Shopping",    descriptions: [...CLOTHING, "Amazon.ca"],               min: 50,   max: 200,  perMonth: 1.5, accountKey: "chq" },
    ],
    liabilityPayments: [
      { accountKey: "auto", monthly: 380, desc: "Toyota Financing Payment", sourceKey: "chq" },
    ],
    savingsTransfers: [
      { category: "TFSA Contribution",  desc: "Wealthsimple TFSA Deposit",  amount: 500, accountKey: "tfsa", sourceKey: "chq" },
      { category: "RRSP Contribution",  desc: "TD RRSP Contribution",        amount: 400, accountKey: "rrsp", sourceKey: "chq" },
      { category: "Savings Transfer",   desc: "Transfer to Savings",         amount: 300, accountKey: "sav",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Rent", amount: 1950 },
      { category: "Groceries", amount: 400 },
      { category: "Restaurants", amount: 350 },
      { category: "Gas", amount: 175 },
      { category: "Shopping", amount: 200 },
    ],
    bills: [
      { name: "Fido Mobile",      category: "phone",        amount: 55, dueDate: 12 },
      { name: "Bell Fibe",        category: "internet",     amount: 65, dueDate: 18 },
      { name: "GoodLife Fitness", category: "other",        amount: 50, dueDate: 1 },
    ],
    goals: [
      { name: "TFSA Max ($95K)",     category: "investment",     target: 95000, current: 32000, months: 36, priority: "high" },
      { name: "Down Payment Fund",   category: "home",           target: 80000, current: 14500, months: 36, priority: "high" },
      { name: "Pay Off Car Loan",    category: "debt-payoff",    target: 14200, current: 5000,  months: 20, priority: "medium" },
    ],
    hasFHSA: true,
    sweep: { accountKey: "sav", keep: 4000, category: "Savings Transfer", desc: "Transfer to Savings" },
  },

  // ── 5. The Average Canadian Family ──────────────────────────────────────────
  {
    email: "user_test5@demo.com",
    firstName: "Ana",
    lastName: "Garcia",
    province: "AB",
    accounts: [
      { key: "chq",  name: "Scotiabank Momentum Chequing", type: "chequing",    institution: "Scotiabank",     openingBalance: 3500 },
      { key: "sav",  name: "Scotiabank Savings Accelerator",type: "savings",     institution: "Scotiabank",     openingBalance: 9800 },
      { key: "tfsa", name: "Scotiabank iTrade TFSA",        type: "tfsa",        institution: "Scotiabank",     openingBalance: 28500 },
      { key: "rrsp", name: "Scotiabank RRSP",               type: "rrsp",        institution: "Scotiabank",     openingBalance: 62000 },
      { key: "cc1",  name: "RBC Cashback Visa",             type: "credit-card", institution: "RBC (Royal Bank)", openingBalance: 1800 },
      { key: "auto", name: "ATB Auto Loan",                 type: "auto-loan",   institution: "ATB Financial",   openingBalance: 12000 },
      { key: "mtg",  name: "First Calgary Mortgage",        type: "mortgage",    institution: "Other (specify)", openingBalance: 315000 },
    ],
    grossAnnual: 78000, payDesc: "Payroll — City of Calgary", payAccountKey: "chq",
    spending: [
      { category: "Groceries",   descriptions: GROCERIES,                                      min: 120,  max: 180,  perMonth: 4,   accountKey: "cc1" },
      { category: "Gas",         descriptions: GAS,                                             min: 70,   max: 120,  perMonth: 3,   accountKey: "cc1" },
      { category: "Restaurants", descriptions: RESTAURANTS,                                     min: 30,   max: 85,   perMonth: 5,   accountKey: "cc1" },
      { category: "Phone",       descriptions: ["Telus Mobility"],                              min: 75,   max: 75,   perMonth: 1,   accountKey: "chq" },
      { category: "Internet",    descriptions: ["Shaw Internet AB"],                            min: 80,   max: 80,   perMonth: 1,   accountKey: "chq" },
      { category: "Utilities",   descriptions: ["Enbridge Gas", "ENMAX Power"],                min: 90,   max: 220,  perMonth: 1,   accountKey: "chq" },
      { category: "Insurance",   descriptions: ["Co-operators Home & Auto"],                   min: 200,  max: 200,  perMonth: 1,   accountKey: "chq" },
      { category: "Shopping",    descriptions: [...CLOTHING, "Amazon.ca", "Costco"],           min: 80,   max: 300,  perMonth: 2,   accountKey: "cc1" },
      { category: "Healthcare",  descriptions: PHARMACIES,                                      min: 25,   max: 90,   perMonth: 1,   accountKey: "cc1" },
      { category: "Kids Activities", descriptions: ["Calgary Minor Hockey", "Dance Studio"],   min: 100,  max: 250,  perMonth: 1,   accountKey: "chq" },
    ],
    liabilityPayments: [
      { accountKey: "cc1",  paydown: 40,   desc: "RBC Visa Payment",        sourceKey: "chq" },
      { accountKey: "auto", monthly: 350,  desc: "ATB Auto Loan Payment",   sourceKey: "chq" },
      // 25-year amortization at 5.25%, compounded semi-annually
      { accountKey: "mtg",  monthly: 1880, desc: "First Calgary Mortgage",  sourceKey: "chq" },
    ],
    childAges: [9, 12],
    sweep: { accountKey: "sav", keep: 3500, category: "Savings Transfer", desc: "Transfer to Savings Accelerator" },
    savingsTransfers: [
      { category: "TFSA Contribution", desc: "Scotiabank TFSA Deposit", amount: 300, accountKey: "tfsa", sourceKey: "chq" },
      { category: "RRSP Contribution", desc: "Scotiabank RRSP Deposit",  amount: 300, accountKey: "rrsp", sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 700 },
      { category: "Gas", amount: 300 },
      { category: "Restaurants", amount: 400 },
      { category: "Utilities", amount: 200 },
      { category: "Shopping", amount: 400 },
    ],
    bills: [
      { name: "Telus Mobility",         category: "phone",        amount: 75,  dueDate: 8 },
      { name: "Shaw Internet",          category: "internet",     amount: 80,  dueDate: 15 },
      { name: "Enbridge Gas",           category: "utilities",    amount: 130, dueDate: 20 },
      { name: "Co-operators Insurance", category: "insurance",    amount: 200, dueDate: 1 },
    ],
    goals: [
      { name: "Family Vacation Mexico", category: "vacation",      target: 8000,  current: 1500, months: 10, priority: "medium" },
      { name: "RRSP Top-Up",            category: "investment",    target: 100000, current: 62000, months: 24, priority: "high" },
      { name: "Pay Off Auto Loan",      category: "debt-payoff",   target: 12000, current: 4000,  months: 18, priority: "medium" },
    ],
  },

  // ── 6. The Comfortable Professional ─────────────────────────────────────────
  {
    email: "user_test6@demo.com",
    firstName: "Michael",
    lastName: "Chen",
    province: "ON",
    accounts: [
      { key: "chq",  name: "TD All-Inclusive Banking",    type: "chequing",  institution: "TD (TD Canada Trust)", openingBalance: 15000 },
      { key: "sav",  name: "TD High Interest Savings",    type: "savings",   institution: "TD (TD Canada Trust)", openingBalance: 42000 },
      { key: "tfsa", name: "TD Direct Investing TFSA",    type: "tfsa",      institution: "TD (TD Canada Trust)", openingBalance: 68500 },
      { key: "rrsp", name: "TD Direct Investing RRSP",    type: "rrsp",      institution: "TD (TD Canada Trust)", openingBalance: 145000 },
      { key: "mtg",  name: "TD Mortgage",                 type: "mortgage",  institution: "TD (TD Canada Trust)", openingBalance: 285000 },
    ],
    grossAnnual: 112000, payDesc: "Payroll — CIBC Capital Markets", payAccountKey: "chq",
    spending: [
      { category: "Groceries",   descriptions: GROCERIES,                                  min: 130,  max: 200,  perMonth: 4, accountKey: "chq" },
      { category: "Gas",         descriptions: GAS,                                         min: 80,   max: 130,  perMonth: 2, accountKey: "chq" },
      { category: "Restaurants", descriptions: [...RESTAURANTS, "The Keg Steakhouse", "Earls Restaurant"], min: 45, max: 150, perMonth: 5, accountKey: "chq" },
      { category: "Phone",       descriptions: ["Rogers Premier Plan"],                    min: 85,   max: 85,   perMonth: 1, accountKey: "chq" },
      { category: "Internet",    descriptions: ["Rogers Gigabit Internet"],                min: 90,   max: 90,   perMonth: 1, accountKey: "chq" },
      { category: "Insurance",   descriptions: ["TD Insurance Home & Auto"],               min: 280,  max: 280,  perMonth: 1, accountKey: "chq" },
      { category: "Shopping",    descriptions: [...CLOTHING, "Apple Store", "Amazon.ca", "Costco"], min: 100, max: 500, perMonth: 2, accountKey: "chq" },
      { category: "Entertainment",descriptions: ["Cineplex VIP", "Ticketmaster", "CN Tower"], min: 50, max: 200, perMonth: 1.5, accountKey: "chq" },
      { category: "Healthcare",  descriptions: ["Dentalcorp", ...PHARMACIES],              min: 40,   max: 200,  perMonth: 1, accountKey: "chq" },
    ],
    liabilityPayments: [
      // 20-year remaining amortization at 5.25%, compounded semi-annually
      { accountKey: "mtg", monthly: 1910, desc: "TD Mortgage Payment", sourceKey: "chq" },
    ],
    sweep: { accountKey: "sav", keep: 6000, category: "Savings Transfer", desc: "Transfer to TD High Interest Savings" },
    savingsTransfers: [
      { category: "TFSA Contribution", desc: "TD TFSA Deposit",   amount: 583,  accountKey: "tfsa", sourceKey: "chq" },
      { category: "RRSP Contribution", desc: "TD RRSP Deposit",   amount: 1000, accountKey: "rrsp", sourceKey: "chq" },
      { category: "Savings Transfer",  desc: "Transfer to HISA",  amount: 500,  accountKey: "sav",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 800 },
      { category: "Restaurants", amount: 600 },
      { category: "Shopping", amount: 500 },
      { category: "Entertainment", amount: 300 },
      { category: "Gas", amount: 250 },
    ],
    bills: [
      { name: "Rogers Premier",   category: "phone",     amount: 85,  dueDate: 5 },
      { name: "Rogers Gigabit",   category: "internet",  amount: 90,  dueDate: 5 },
      { name: "TD Insurance",     category: "insurance", amount: 280, dueDate: 1 },
    ],
    goals: [
      { name: "Max RRSP ($200K)", category: "investment",     target: 200000, current: 145000, months: 30, priority: "high" },
      { name: "Cottage Fund",     category: "home",           target: 60000,  current: 20000,  months: 36, priority: "medium" },
      { name: "Europe Trip",      category: "vacation",       target: 15000,  current: 3000,   months: 14, priority: "medium" },
    ],
  },

  // ── 7. The Power Saver (DINK) ────────────────────────────────────────────────
  {
    email: "user_test7@demo.com",
    firstName: "Sophie",
    lastName: "Beaumont",
    province: "QC",
    accounts: [
      { key: "chq",  name: "Desjardins Chequing",          type: "chequing",   institution: "Desjardins",      openingBalance: 22000 },
      { key: "sav",  name: "EQ Bank Savings Plus",          type: "savings",    institution: "EQ Bank",         openingBalance: 58000 },
      { key: "tfsa", name: "Wealthsimple TFSA Invest",      type: "tfsa",       institution: "Wealthsimple Cash",openingBalance: 82000 },
      { key: "rrsp", name: "Desjardins RRSP",               type: "rrsp",       institution: "Desjardins",      openingBalance: 95000 },
      { key: "inv",  name: "Wealthsimple Non-Reg",          type: "investment", institution: "Wealthsimple Cash",openingBalance: 45000 },
      { key: "mtg",  name: "Desjardins Condo Mortgage",     type: "mortgage",   institution: "Desjardins",      openingBalance: 280000 },
    ],
    grossAnnual: 135000, payDesc: "Payroll — Ubisoft Montreal", payAccountKey: "chq",
    spending: [
      { category: "Groceries",    descriptions: ["IGA Montréal", "Maxi", "Provigo", "Metro QC"],   min: 110,  max: 170,  perMonth: 4, accountKey: "chq" },
      { category: "Transit",      descriptions: ["STM Mensuel", "OPUS Card"],                      min: 95,   max: 95,   perMonth: 1, accountKey: "chq" },
      { category: "Restaurants",  descriptions: [...RESTAURANTS, "L'Express", "Joe Beef", "Toqué!"], min: 40, max: 200, perMonth: 5, accountKey: "chq" },
      { category: "Phone",        descriptions: ["Videotron Mobile"],                              min: 65,   max: 65,   perMonth: 1, accountKey: "chq" },
      { category: "Internet",     descriptions: ["Videotron Internet"],                            min: 75,   max: 75,   perMonth: 1, accountKey: "chq" },
      { category: "Insurance",    descriptions: ["Desjardins Home Insurance"],                     min: 180,  max: 180,  perMonth: 1, accountKey: "chq" },
      { category: "Shopping",     descriptions: [...CLOTHING, "Simons", "Amazon.ca"],              min: 80,   max: 350,  perMonth: 2, accountKey: "chq" },
      { category: "Entertainment",descriptions: ["Cinéma Guzzo", "Théâtre du Rideau Vert", "OSM"], min: 40, max: 180, perMonth: 2, accountKey: "chq" },
    ],
    liabilityPayments: [
      // 25-year amortization at 5.25%; her partner sends half of the household costs
      { accountKey: "mtg", monthly: 1670, desc: "Desjardins Mortgage Payment", sourceKey: "chq" },
    ],
    otherIncome: [
      { category: "Household Contribution", descriptions: ["Interac e-Transfer – Partner (household share)"], min: 1100, max: 1100, perMonth: 1, accountKey: "chq" },
    ],
    sweep: { accountKey: "sav", keep: 6000, category: "Savings Transfer", desc: "Transfer to EQ Savings Plus" },
    savingsTransfers: [
      { category: "TFSA Contribution",      desc: "Wealthsimple TFSA Deposit",  amount: 583,  accountKey: "tfsa", sourceKey: "chq" },
      { category: "RRSP Contribution",      desc: "Desjardins RRSP Deposit",    amount: 2000, accountKey: "rrsp", sourceKey: "chq" },
      { category: "Investment Contribution",desc: "Wealthsimple Non-Reg Dep.",  amount: 1400, accountKey: "inv",  sourceKey: "chq" },
      { category: "Savings Transfer",       desc: "Transfer to EQ Bank",        amount: 500,  accountKey: "sav",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 700 },
      { category: "Restaurants", amount: 600 },
      { category: "Shopping", amount: 400 },
      { category: "Entertainment", amount: 300 },
      { category: "Transit", amount: 100 },
    ],
    bills: [
      { name: "Videotron Mobile",      category: "phone",     amount: 65,  dueDate: 10 },
      { name: "Videotron Internet",    category: "internet",  amount: 75,  dueDate: 10 },
      { name: "Desjardins Home Ins.",  category: "insurance", amount: 180, dueDate: 1 },
    ],
    goals: [
      { name: "TFSA Maximum ($95K)",      category: "investment", target: 95000, current: 82000,  months: 12, priority: "high" },
      { name: "RRSP $150K Milestone",     category: "investment", target: 150000,current: 95000,  months: 24, priority: "high" },
      { name: "Investment Portfolio $100K",category:"investment", target: 100000,current: 45000,  months: 30, priority: "medium" },
    ],
  },

  // ── 8. The Business Owner ────────────────────────────────────────────────────
  {
    email: "user_test8@demo.com",
    firstName: "Robert",
    lastName: "Tremblay",
    province: "ON",
    accounts: [
      { key: "biz",  name: "CIBC Business Operating",      type: "chequing",   institution: "CIBC",            openingBalance: 38000 },
      { key: "chq",  name: "CIBC Personal Chequing",        type: "chequing",   institution: "CIBC",            openingBalance: 12000 },
      { key: "sav",  name: "CIBC Personal Savings",         type: "savings",    institution: "CIBC",            openingBalance: 25000 },
      { key: "rrsp", name: "CIBC Investor's Edge RRSP",     type: "rrsp",       institution: "CIBC",            openingBalance: 285000 },
      { key: "tfsa", name: "CIBC Investor's Edge TFSA",     type: "tfsa",       institution: "CIBC",            openingBalance: 88000 },
      { key: "inv",  name: "CIBC Investor's Edge Non-Reg",  type: "investment", institution: "CIBC",            openingBalance: 125000 },
      { key: "bmtg", name: "CIBC Business Property Mortgage",type:"mortgage",   institution: "CIBC",            openingBalance: 380000 },
    ],
    grossAnnual: 125000, payDesc: "Payroll — Tremblay Consulting Inc.", payAccountKey: "chq",
    spending: [
      { category: "Business Expenses",descriptions: ["Staples Canada", "Business Meals", "Office Depot"], min: 200, max: 800, perMonth: 3, accountKey: "biz" },
      { category: "Groceries",   descriptions: GROCERIES,                                      min: 140,  max: 220,  perMonth: 4, accountKey: "chq" },
      { category: "Gas",         descriptions: GAS,                                             min: 100,  max: 180,  perMonth: 3, accountKey: "chq" },
      { category: "Restaurants", descriptions: [...RESTAURANTS, "The Keg", "Ruth's Chris"],   min: 50,   max: 250,  perMonth: 6, accountKey: "chq" },
      { category: "Phone",       descriptions: ["Bell Business Line"],                         min: 125,  max: 125,  perMonth: 1, accountKey: "biz" },
      { category: "Internet",    descriptions: ["Bell Fibe Business"],                         min: 95,   max: 95,   perMonth: 1, accountKey: "biz" },
      { category: "Insurance",   descriptions: ["Aviva Business Insurance", "TD Insurance Home"], min: 350, max: 350, perMonth: 1, accountKey: "chq" },
      { category: "Utilities",   descriptions: ["Alectra Utilities", "Enbridge Gas"],         min: 120,  max: 300,  perMonth: 1, accountKey: "chq" },
      { category: "Shopping",    descriptions: [...CLOTHING, "Apple Store", "Amazon.ca"],      min: 100,  max: 600,  perMonth: 2, accountKey: "chq" },
    ],
    liabilityPayments: [
      // 25-year amortization at 5.25%, paid from the business account
      { accountKey: "bmtg", monthly: 2265, desc: "CIBC Business Mortgage", sourceKey: "biz" },
    ],
    // Invoices paid into the business account cover its costs and mortgage;
    // the salary is run through a separate payroll account.
    otherIncome: [
      { category: "Business Income", descriptions: ["Client Payment — Hamilton Health Sciences", "Client Payment — ArcelorMittal Dofasco", "Client Payment — McMaster University", "Client Payment — City of Hamilton"], min: 2200, max: 5000, perMonth: 1.2, accountKey: "biz" },
    ],
    sweep: { accountKey: "sav", keep: 6000, category: "Savings Transfer", desc: "Transfer to CIBC Savings" },
    savingsTransfers: [
      { category: "RRSP Contribution", desc: "CIBC RRSP Deposit",    amount: 1875, accountKey: "rrsp", sourceKey: "chq" },
      { category: "TFSA Contribution", desc: "CIBC TFSA Deposit",    amount: 583,  accountKey: "tfsa", sourceKey: "chq" },
      { category: "Investment",        desc: "Non-Reg Portfolio Dep.",amount: 1000, accountKey: "inv",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 900 },
      { category: "Restaurants", amount: 800 },
      { category: "Gas", amount: 400 },
      { category: "Business Expenses", amount: 1500 },
      { category: "Shopping", amount: 600 },
    ],
    bills: [
      { name: "Bell Business",      category: "phone",     amount: 125, dueDate: 5 },
      { name: "Bell Fibe Business", category: "internet",  amount: 95,  dueDate: 5 },
      { name: "Aviva Business Ins.",category: "insurance", amount: 350, dueDate: 1 },
    ],
    goals: [
      { name: "RRSP Max ($350K)", category: "investment", target: 350000, current: 285000, months: 24, priority: "high" },
      { name: "Business Expansion Fund", category: "other", target: 50000, current: 15000, months: 18, priority: "high" },
      { name: "Retirement at 55",   category: "other",      target: 1500000, current: 498000, months: 72, priority: "high" },
    ],
  },

  // ── 9. The Pre-Retiree ───────────────────────────────────────────────────────
  {
    email: "user_test9@demo.com",
    firstName: "Linda",
    lastName: "MacPherson",
    province: "NS",
    accounts: [
      { key: "chq",  name: "RBC Day to Day Chequing",      type: "chequing",   institution: "RBC (Royal Bank)", openingBalance: 18000 },
      { key: "sav",  name: "RBC Enhanced Savings",          type: "savings",    institution: "RBC (Royal Bank)", openingBalance: 35000 },
      { key: "rrsp", name: "RBC Direct Investing RRSP",     type: "rrsp",       institution: "RBC (Royal Bank)", openingBalance: 648000 },
      { key: "tfsa", name: "RBC Direct Investing TFSA",     type: "tfsa",       institution: "RBC (Royal Bank)", openingBalance: 95000 },
      { key: "inv",  name: "RBC Non-Registered Portfolio",  type: "investment", institution: "RBC (Royal Bank)", openingBalance: 185000 },
      { key: "mtg",  name: "RBC Mortgage (Final Years)",    type: "mortgage",   institution: "RBC (Royal Bank)", openingBalance: 42000 },
    ],
    grossAnnual: 118000, payDesc: "Payroll — Nova Scotia Health Authority", payAccountKey: "chq",
    spending: [
      { category: "Groceries",    descriptions: GROCERIES,                                  min: 120,  max: 200,  perMonth: 3, accountKey: "chq" },
      { category: "Gas",          descriptions: GAS,                                         min: 70,   max: 130,  perMonth: 2, accountKey: "chq" },
      { category: "Restaurants",  descriptions: [...RESTAURANTS, "The Bicycle Thief", "Five Fishermen"], min: 50, max: 180, perMonth: 4, accountKey: "chq" },
      { category: "Phone",        descriptions: ["Eastlink Mobile"],                        min: 75,   max: 75,   perMonth: 1, accountKey: "chq" },
      { category: "Internet",     descriptions: ["Eastlink Internet"],                      min: 80,   max: 80,   perMonth: 1, accountKey: "chq" },
      { category: "Insurance",    descriptions: ["Intact Home & Auto NS"],                  min: 200,  max: 200,  perMonth: 1, accountKey: "chq" },
      { category: "Utilities",    descriptions: ["Nova Scotia Power", "Heritage Gas"],     min: 110,  max: 260,  perMonth: 1, accountKey: "chq" },
      { category: "Healthcare",   descriptions: ["Dentalcorp Halifax", ...PHARMACIES],      min: 50,   max: 250,  perMonth: 1.2, accountKey: "chq" },
      { category: "Shopping",     descriptions: [...CLOTHING, "Amazon.ca", "Costco"],       min: 80,   max: 400,  perMonth: 1.5, accountKey: "chq" },
      { category: "Travel",       descriptions: ["Air Canada", "WestJet", "Airbnb Canada"], min: 500, max: 2500,  perMonth: 0.4, accountKey: "chq" },
    ],
    liabilityPayments: [
      { accountKey: "mtg", monthly: 850, desc: "RBC Final Mortgage Payment", sourceKey: "chq" },
    ],
    sweep: { accountKey: "sav", keep: 5000, category: "Savings Transfer", desc: "Transfer to RBC Enhanced Savings" },
    savingsTransfers: [
      { category: "RRSP Contribution",  desc: "RBC RRSP Top-Up (Final Years)", amount: 1750, accountKey: "rrsp", sourceKey: "chq" },
      { category: "TFSA Contribution",  desc: "RBC TFSA Deposit",              amount: 583,  accountKey: "tfsa", sourceKey: "chq" },
      { category: "Investment",         desc: "RBC Non-Reg Deposit",           amount: 500,  accountKey: "inv",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 600 },
      { category: "Restaurants", amount: 500 },
      { category: "Healthcare", amount: 300 },
      { category: "Travel", amount: 1000 },
      { category: "Shopping", amount: 500 },
    ],
    bills: [
      { name: "Eastlink Mobile",   category: "phone",     amount: 75,  dueDate: 8 },
      { name: "Eastlink Internet", category: "internet",  amount: 80,  dueDate: 8 },
      { name: "Intact Insurance",  category: "insurance", amount: 200, dueDate: 1 },
    ],
    goals: [
      { name: "Retire at 60 — $1.2M Target", category: "other",     target: 1200000, current: 928000, months: 36, priority: "high" },
      { name: "Pay Off Mortgage",             category: "debt-payoff",target: 42000,  current: 30000,  months: 8,  priority: "high" },
      { name: "Europe Retirement Trip",       category: "vacation",   target: 25000,  current: 5000,   months: 30, priority: "medium" },
    ],
  },

  // ── 10. The High Net Worth Executive ────────────────────────────────────────
  {
    email: "user_test10@demo.com",
    firstName: "Christine",
    lastName: "Vandenberg",
    province: "ON",
    accounts: [
      { key: "chq",  name: "BMO Private Banking Chequing",  type: "chequing",   institution: "BMO (Bank of Montreal)", openingBalance: 85000 },
      { key: "rrsp", name: "BMO Nesbitt Burns RRSP",         type: "rrsp",       institution: "BMO (Bank of Montreal)", openingBalance: 820000 },
      { key: "tfsa", name: "BMO InvestorLine TFSA",          type: "tfsa",       institution: "BMO (Bank of Montreal)", openingBalance: 95000 },
      { key: "inv",  name: "BMO Non-Registered Portfolio",   type: "investment", institution: "BMO (Bank of Montreal)", openingBalance: 580000 },
      { key: "mtg",  name: "BMO Final-Year Mortgage",        type: "mortgage",   institution: "BMO (Bank of Montreal)", openingBalance: 95000 },
    ],
    grossAnnual: 275000, payDesc: "Payroll — TD Bank Group (SVP)", payAccountKey: "chq",
    spending: [
      { category: "Groceries",    descriptions: ["Pusateri's Fine Foods", "Whole Foods Toronto", "Summerhill Market"], min: 220, max: 400, perMonth: 4, accountKey: "chq" },
      { category: "Gas",          descriptions: GAS,                                                min: 110,  max: 200,  perMonth: 2, accountKey: "chq" },
      { category: "Restaurants",  descriptions: ["Canoe Restaurant", "Scaramouche", "The Chase", "Alo Restaurant", "Buca"], min: 150, max: 450, perMonth: 4, accountKey: "chq" },
      { category: "Phone",        descriptions: ["Rogers Rogers Executive Plan"],                   min: 120,  max: 120,  perMonth: 1, accountKey: "chq" },
      { category: "Internet",     descriptions: ["Rogers Gigabit Pro"],                             min: 130,  max: 130,  perMonth: 1, accountKey: "chq" },
      { category: "Insurance",    descriptions: ["Sun Life Private Client", "Aviva Premium"],       min: 500,  max: 500,  perMonth: 1, accountKey: "chq" },
      { category: "Shopping",     descriptions: ["Holt Renfrew", "Nordstrom Canada", "Roots", "Apple Store Canada", "Tiffany & Co."], min: 200, max: 1200, perMonth: 2, accountKey: "chq" },
      { category: "Travel",       descriptions: ["Air Canada Business", "WestJet Plus", "Marriott Bonvoy", "Four Seasons Hotels"], min: 1500, max: 6000, perMonth: 0.35, accountKey: "chq" },
      { category: "Healthcare",   descriptions: ["Medcan Health", "Bupa Private", "Rexall"],       min: 100,  max: 500,  perMonth: 1, accountKey: "chq" },
      { category: "Entertainment",descriptions: ["Raptors Season Tickets", "Toronto Symphony", "Roy Thomson Hall"], min: 150, max: 800, perMonth: 1, accountKey: "chq" },
    ],
    liabilityPayments: [
      { accountKey: "mtg", monthly: 1100, desc: "BMO Final Mortgage Payment", sourceKey: "chq" },
    ],
    sweep: { accountKey: "inv", keep: 15000, category: "Investment", desc: "Transfer to Non-Registered Portfolio" },
    savingsTransfers: [
      { category: "RRSP Contribution",  desc: "BMO RRSP (Maximizing)",         amount: 2600, accountKey: "rrsp", sourceKey: "chq" },
      { category: "TFSA Contribution",  desc: "BMO TFSA Deposit",              amount: 583,  accountKey: "tfsa", sourceKey: "chq" },
      { category: "Investment",         desc: "BMO Non-Reg Portfolio Top-Up",  amount: 1500, accountKey: "inv",  sourceKey: "chq" },
    ],
    budgets: [
      { category: "Groceries", amount: 1400 },
      { category: "Restaurants", amount: 1300 },
      { category: "Shopping", amount: 1500 },
      { category: "Travel", amount: 1500 },
      { category: "Entertainment", amount: 500 },
    ],
    bills: [
      { name: "Rogers Executive Plan", category: "phone",     amount: 120, dueDate: 5 },
      { name: "Rogers Gigabit Pro",    category: "internet",  amount: 130, dueDate: 5 },
      { name: "Sun Life Insurance",    category: "insurance", amount: 500, dueDate: 1 },
    ],
    goals: [
      { name: "RRSP Max ($1M Milestone)", category: "investment", target: 1000000, current: 820000, months: 18, priority: "high" },
      { name: "Investment Portfolio $750K",category:"investment", target: 750000, current: 580000, months: 24, priority: "high" },
      { name: "Family Estate Planning",   category: "other",      target: 2000000, current: 1600000, months: 120, priority: "medium" },
    ],
  },
];

// ── Transaction generator ─────────────────────────────────────────────────────

// Annual compounding rates applied backward in time so a long (e.g. 7-year)
// history shows income/spending actually growing year over year, instead of
// a flat repeat of the same 12-month pattern.
const ANNUAL_RAISE = 0.025;
const ANNUAL_INFLATION = 0.02;

// Realistic Canadian consumer credit limits — revolving-credit account types
// (unlike installment loans/mortgages) receive open-ended spending in this
// generator, so without a cap a long window compounds into an implausible
// balance no real issuer would extend (e.g. $57K on a starter credit card
// over 7 years). Once a card hits its limit, further spending routed to it
// is redirected to chequing instead — "declined, paid by debit" — which is
// also the more realistic behavior for an over-extended persona than an
// ever-climbing balance.
const CREDIT_LIMIT: Partial<Record<string, number>> = {
  "credit-card": 15000,
  "line-of-credit": 20000,
};

// ── Seasonal spending multipliers (per calendar month, 0=Jan … 11=Dec) ────────
// Reflects real Canadian seasonal patterns: heating in winter, travel & gas in
// summer, holiday shopping Nov-Dec. Applied to amounts so monthly totals vary
// realistically instead of hugging a flat average — this is also what lets the
// ML Insights forecast's seasonal-detection actually find something to detect.

const SEASONAL_FACTORS: Record<string, number[]> = {
  //                          Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec
  Groceries:           [1.05, 1.00, 0.98, 0.95, 0.95, 0.92, 0.90, 0.90, 0.95, 1.00, 1.05, 1.22],
  Gas:                 [0.82, 0.83, 0.93, 1.03, 1.12, 1.22, 1.28, 1.24, 1.10, 0.98, 0.88, 0.82],
  Restaurants:         [0.75, 0.78, 0.87, 0.93, 1.00, 1.12, 1.20, 1.20, 1.05, 0.98, 0.92, 1.22],
  Coffee:              [1.15, 1.12, 1.05, 1.00, 0.95, 0.87, 0.83, 0.83, 0.97, 1.05, 1.10, 1.15],
  Utilities:           [1.55, 1.48, 1.25, 0.90, 0.68, 0.58, 0.65, 0.72, 0.80, 1.00, 1.22, 1.45],
  Shopping:            [0.72, 0.72, 0.83, 0.90, 1.00, 0.93, 0.97, 1.05, 1.15, 1.12, 1.32, 1.65],
  Entertainment:       [0.78, 0.78, 0.87, 0.92, 1.00, 1.15, 1.28, 1.28, 1.05, 0.97, 0.90, 1.12],
  Travel:              [0.60, 0.60, 0.75, 0.88, 1.08, 1.38, 1.65, 1.70, 1.12, 0.82, 0.72, 1.32],
  Healthcare:          [1.28, 1.20, 1.08, 1.00, 0.90, 0.80, 0.78, 0.80, 0.97, 1.05, 1.18, 1.08],
  "Kids Activities":   [0.60, 0.72, 0.90, 1.05, 1.08, 0.22, 0.18, 0.22, 1.20, 1.28, 1.18, 0.75],
  "Business Expenses": [0.90, 0.95, 1.00, 1.05, 1.07, 0.88, 0.72, 0.78, 1.07, 1.12, 1.07, 0.93],
  Household:           [0.72, 0.78, 1.12, 1.28, 1.32, 1.05, 0.93, 0.88, 0.88, 0.93, 0.87, 0.82],
  Auto:                [0.93, 0.93, 1.12, 1.18, 1.12, 0.95, 0.88, 0.87, 1.00, 1.07, 1.02, 0.93],
  Gifts:               [0.88, 1.10, 0.90, 0.92, 1.08, 0.92, 0.90, 0.90, 0.90, 0.95, 1.10, 1.65],
};
const DEFAULT_SEASONAL = [0.90, 0.92, 0.96, 0.98, 1.01, 1.04, 1.06, 1.06, 1.02, 1.00, 0.98, 1.06];

function seasonalFactor(category: string, month: number): number {
  return (SEASONAL_FACTORS[category] ?? DEFAULT_SEASONAL)[month];
}

/** Calendar month (0-11) for a date `monthsAgo` months before _now. */
function calendarMonthOf(monthsAgo: number): number {
  const d = new Date(_now);
  d.setDate(1);
  d.setMonth(d.getMonth() - monthsAgo);
  return d.getMonth();
}

// ── Income, benefits and interest ─────────────────────────────────────────────

/** Biweekly take-home pay for the profile's stated salary, by the CRA payroll rules. */
export function netPayBiweekly(profile: DemoProfile): number {
  const p = computePaycheck({ grossAnnual: profile.grossAnnual, province: profile.province, payFrequency: 26 });
  return Math.round(p.netPeriod * 100) / 100;
}

/** RRSP contributions per year, capped at the 18%-of-income deduction limit. */
function annualRrsp(profile: DemoProfile): number {
  const contributed = (profile.savingsTransfers ?? [])
    .filter((st) => /rrsp/i.test(st.category))
    .reduce((s, st) => s + st.amount * 12, 0);
  return Math.min(contributed, profile.grossAnnual * 0.18);
}

/**
 * Income tax the RRSP contributions save. Payroll withholding doesn't know
 * about them, so this is what comes back as a refund each spring.
 */
function rrspTaxSaving(profile: DemoProfile): number {
  const rrsp = annualRrsp(profile);
  if (rrsp <= 0) return 0;
  const tax = (contribution: number) => {
    const p = computePaycheck({ grossAnnual: profile.grossAnnual, province: profile.province, rrspContribution: contribution });
    return p.fedTax + p.provTax;
  };
  return tax(0) - tax(rrsp);
}

/** Adjusted family net income, approximately: salary less RRSP deductions (one earner). */
function familyNetIncome(profile: DemoProfile): number {
  return profile.grossAnnual - annualRrsp(profile);
}

// GST/HST credit, July 2025 – June 2026 benefit year (CRA): $349 per adult,
// $184 per child and a single supplement of up to $184, reduced by 5% of
// family net income above $45,521. A single parent's first child gets the
// adult amount. Everyone here earns enough for the full single supplement.
const GST_CREDIT = { adult: 349, child: 184, singleSupplement: 184, threshold: 45521, rate: 0.05 };

function gstCreditAnnual(profile: DemoProfile): number {
  const kids = (profile.childAges ?? []).filter((a) => a < 19).length;
  const childAmounts = profile.singleParent && kids > 0
    ? GST_CREDIT.adult + (kids - 1) * GST_CREDIT.child
    : kids * GST_CREDIT.child;
  const max = GST_CREDIT.adult + childAmounts + GST_CREDIT.singleSupplement;
  const reduction = Math.max(0, familyNetIncome(profile) - GST_CREDIT.threshold) * GST_CREDIT.rate;
  return Math.max(0, max - reduction);
}

function annualInterestRate(acct: AcctDef): number {
  return acct.interestRate ?? DEBT_DEFAULTS[acct.type]?.interestRate ?? 0;
}

/** Monthly interest rate. Canadian fixed-rate mortgages compound semi-annually (Interest Act, s. 6). */
function monthlyRate(acct: AcctDef): number {
  const annual = annualInterestRate(acct) / 100;
  return acct.type === "mortgage" ? Math.pow(1 + annual / 2, 1 / 6) - 1 : annual / 12;
}

/** A mortgaged property's value `monthsAgo` months back: bought with 20% down, rising 3.5% a year. */
function propertyValueAt(mortgage: AcctDef, months: number, monthsAgo: number): number {
  const purchasePrice = Math.round(mortgage.openingBalance / 0.8);
  return Math.round(purchasePrice * Math.pow(1.035, (months - monthsAgo) / 12));
}

// Spending people cut back on first when money runs short.
const DISCRETIONARY = new Set(["Restaurants", "Coffee", "Shopping", "Entertainment", "Travel", "Gifts", "Household", "Education"]);

/** Whole months between `d` and _now (0 = this month). */
function monthsAgoOf(d: Date): number {
  return (_now.getFullYear() - d.getFullYear()) * 12 + (_now.getMonth() - d.getMonth());
}

/** Balance of every account (amount owed, for a liability), keyed by account key. */
type Balances = Record<string, number>;

/**
 * The profile's transactions over `months` months, generated month by month
 * from oldest to newest while every account's balance is kept, so that:
 *  - pay comes from the stated salary by the CRA payroll rules, plus the
 *    Canada Child Benefit, GST/HST credit and an RRSP-driven tax refund;
 *  - cards and lines of credit charge interest on the balance carried, and
 *    each month's payment covers that month's purchases and interest plus the
 *    profile's paydown, so balances move as the persona intends;
 *  - loan and mortgage payments split into interest and principal, and only
 *    the principal reduces what is owed;
 *  - when cash runs short, discretionary spending is cut back, savings
 *    transfers are skipped and cards get less (down to the minimum); a saver's
 *    spare cash pays off cards and is swept into savings, while someone living
 *    paycheque to paycheque spends it — as people actually do.
 * `history`, when given, receives each month-end's balances (index = months ago).
 */
function buildTransactions(
  userId: any,
  acctMap: Map<string, any>,
  profile: DemoProfile,
  months: number,
  history?: Balances[]
): any[] {
  const txns: any[] = [];
  const acctByKey = new Map(profile.accounts.map((a) => [a.key, a]));
  const typeOf = (key: string) => acctByKey.get(key)?.type ?? "";
  const payKey = profile.payAccountKey;
  const balance: Balances = Object.fromEntries(profile.accounts.map((a) => [a.key, 0]));

  const add = (
    type: "income" | "expense",
    amount: number,
    category: string,
    description: string,
    date: Date,
    accountKey: string
  ) => {
    const accountId = acctMap.get(accountKey);
    const amt = parseFloat(amount.toFixed(2));
    if (!accountId || amt <= 0 || date > _now) return; // nothing dated after today
    txns.push({ userId, accountId, type, amount: amt, category, description, date, source: "manual" });
    const delta = type === "income" ? amt : -amt;
    balance[accountKey] += LIABILITY_TYPES.has(typeOf(accountKey)) ? -delta : delta;
  };

  // Both sides of money moving between two of the profile's own accounts.
  const transfer = (amount: number, category: string, description: string, date: Date, fromKey: string, toKey: string) => {
    if (!acctMap.get(fromKey) || !acctMap.get(toKey)) return;
    add("expense", amount, category, description, date, fromKey);
    add("income", amount, category, description, date, toKey);
  };

  // A purchase on a card at its limit is declined and paid by debit instead.
  const purchases = new Map<string, number>(); // this month's purchases, per card
  const addCardExpense = (amount: number, category: string, description: string, date: Date, accountKey: string) => {
    const limit = CREDIT_LIMIT[typeOf(accountKey)];
    if (limit !== undefined && balance[accountKey] + amount > limit) {
      add("expense", amount, category, description, date, payKey);
      return;
    }
    add("expense", amount, category, description, date, accountKey);
    if (limit !== undefined && date <= _now) purchases.set(accountKey, (purchases.get(accountKey) ?? 0) + amount);
  };

  // ── Opening balances (`months` months ago) ────────────────────────────────────
  for (const acct of profile.accounts) {
    if (acct.openingBalance <= 0) continue;
    const isLiability = LIABILITY_TYPES.has(acct.type);
    add(isLiability ? "expense" : "income", acct.openingBalance,
      isLiability ? "Opening Balance (Debt)" : "Opening Balance",
      `Opening Balance — ${acct.name}`, txnDate(months, 1), acct.key);
  }
  if (history) history[months] = { ...balance };

  // ── Fixed per-profile amounts ─────────────────────────────────────────────────
  const netPay = netPayBiweekly(profile);
  const rrspRefund = rrspTaxSaving(profile);
  const gstQuarterly = gstCreditAnnual(profile) / 4;
  const afni = familyNetIncome(profile);
  const payByMonth = new Map<number, Date[]>();
  for (const d of payDates(months)) {
    const m = monthsAgoOf(d);
    payByMonth.set(m, [...(payByMonth.get(m) ?? []), d]);
  }

  // Each (yearIndex, category) pair gets a stable random multiplier in [0.88, 1.12]
  // so every year is slightly different from the next while staying recognisably
  // similar — layered with the seasonal factor and inflation discount below.
  const numYears = Math.ceil(months / 12) + 1;
  const oneOffCategories = ["Healthcare", "Auto", "Gifts", "Household", "Education"];
  const allSpendCats = [...new Set([...profile.spending.map((r) => r.category), ...oneOffCategories])];
  const yearChars = new Map<string, number[]>();
  for (const cat of allSpendCats) {
    yearChars.set(cat, Array.from({ length: numYears }, () => rnd(0.88, 1.12)));
  }

  for (let m = months - 1; m >= 0; m--) {
    const month = calendarMonthOf(m);
    const yearIndex = Math.floor(m / 12);
    // Prices and pay both grew over time, so earlier months are scaled down.
    const inflation = Math.pow(1 + ANNUAL_INFLATION, -(m / 12));
    const raise = Math.pow(1 + ANNUAL_RAISE, -(m / 12));
    purchases.clear();

    // ── Income ──────────────────────────────────────────────────────────────────
    for (const d of payByMonth.get(m) ?? []) {
      add("income", rnd(netPay * raise * 0.98, netPay * raise * 1.02), "Employment Income", profile.payDesc, d, payKey);
    }
    if (profile.childAges?.length) {
      // Children were younger then: under-6 months pay the higher rate.
      const ages = profile.childAges.map((a) => Math.floor(a - m / 12)).filter((a) => a >= 0);
      const ccb = calcCcb(afni * raise, ages).monthly * inflation;
      add("income", ccb, "Government Transfer", "Canada Child Benefit — CRA", txnDate(m, 20), payKey);
    }
    if ([0, 3, 6, 9].includes(month) && gstQuarterly > 0) {
      add("income", gstQuarterly * inflation, "Government Transfer", "GST/HST Credit — CRA", txnDate(m, 5), payKey);
    }
    if (month === 3) {
      add("income", rrspRefund * raise + rnd(150, 700), "Tax Refund", "CRA Tax Refund — Direct Deposit", txnDate(m, rndInt(10, 25)), payKey);
    }
    for (const rule of profile.otherIncome ?? []) {
      const count = Math.max(0, Math.round(rule.perMonth + rnd(-0.5, 0.5)));
      for (let i = 0; i < count; i++) {
        add("income", rnd(rule.min, rule.max) * raise, rule.category, pick(rule.descriptions), txnDate(m, rndInt(1, 28)), rule.accountKey);
      }
    }

    // Short of cash (as the month opens) → spend less on extras. Someone living
    // paycheque to paycheque (no savings to sweep into) spends a windfall instead.
    const cashAtStart = balance[payKey];
    const floor = profile.cashFloor ?? 500;
    const trim = cashAtStart < 0 ? 0.6
      : cashAtStart < floor ? 0.8
      : !profile.sweep && cashAtStart > floor * 4 ? 1.3
      : 1;

    // ── Spending — seasonal pattern + year character + inflation ────────────────
    for (const rule of profile.spending) {
      const seasonal = seasonalFactor(rule.category, month);
      const yearChar = yearChars.get(rule.category)?.[yearIndex] ?? 1.0;
      const scale = seasonal * yearChar * inflation * (DISCRETIONARY.has(rule.category) ? trim : 1);

      // Vary count slightly with season for high-frequency categories (e.g. more gas fill-ups in summer)
      const countScale = seasonal > 1.15 ? 1.2 : seasonal < 0.85 ? 0.8 : 1.0;
      const count = Math.max(0, Math.round(rule.perMonth * countScale + rnd(-0.5, 0.5)));
      for (let i = 0; i < count; i++) {
        const day = rndInt(1, 28);
        const amount = Math.max(1, rnd(rule.min, rule.max) * scale);
        addCardExpense(amount, rule.category, pick(rule.descriptions), txnDate(m, day), rule.accountKey);
      }
    }

    // ── Random one-off events (healthcare, car repairs, gifts, etc.) ──────────
    if (_rng() < 0.4) {
      const oneOffs = [
        { cat: "Healthcare", descs: ["Dental Cleaning — Dentalcorp", "Optometrist", "Physiotherapy"], min: 80, max: 350 },
        { cat: "Auto", descs: ["Canadian Tire Auto Service", "Speedy Auto Service", "Oil Change"], min: 60, max: 400 },
        { cat: "Gifts", descs: ["Amazon.ca Gift", "Indigo Books", "Mastermind Toys"], min: 30, max: 200 },
        { cat: "Household", descs: ["IKEA Canada", "Home Depot Canada", "Canadian Tire"], min: 40, max: 300 },
        { cat: "Education", descs: ["Udemy Course", "LinkedIn Learning", "Book Purchase"], min: 15, max: 150 },
      ];
      const ev = pick(oneOffs);
      const evSeasonal = seasonalFactor(ev.cat, month);
      const evYearChar = yearChars.get(ev.cat)?.[yearIndex] ?? 1.0;
      const evScale = evSeasonal * evYearChar * inflation * (DISCRETIONARY.has(ev.cat) ? trim : 1);
      add("expense", Math.max(1, rnd(ev.min, ev.max) * evScale), ev.cat, pick(ev.descs), txnDate(m, rndInt(1, 28)), payKey);
    }

    // ── Interest on what's owed ─────────────────────────────────────────────────
    const interest = new Map<string, number>();
    for (const acct of profile.accounts) {
      if (!LIABILITY_TYPES.has(acct.type)) continue;
      const revolving = CREDIT_LIMIT[acct.type] !== undefined;
      // Cards charge interest on the balance carried, not this month's purchases.
      const carried = Math.max(0, balance[acct.key] - (revolving ? purchases.get(acct.key) ?? 0 : 0));
      const amount = carried * monthlyRate(acct);
      interest.set(acct.key, amount);
      if (revolving) add("expense", amount, "Debt Interest", `Interest Charge — ${acct.name}`, txnDate(m, 25), acct.key);
    }

    // ── Debt payments ───────────────────────────────────────────────────────────
    for (const lp of profile.liabilityPayments) {
      const acct = acctByKey.get(lp.accountKey);
      if (!acct || !acctMap.get(lp.sourceKey)) continue;
      const owed = balance[lp.accountKey];
      if (owed < 0.01) continue; // paid off
      const date = txnDate(m, 27);
      const limit = CREDIT_LIMIT[acct.type];
      const due = interest.get(lp.accountKey) ?? 0;

      if (limit !== undefined) {
        // Pay this month's purchases and interest, plus the paydown. A negative
        // paydown (balance growing) is limited so the card stays under 90% of
        // its limit however long the history.
        let paydown = lp.paydown ?? 0;
        if (paydown < 0) paydown = -Math.min(-paydown, Math.max(0, (limit * 0.9 - acct.openingBalance) / months));
        const minimum = acct.type === "line-of-credit" ? due : Math.max(10, due + owed * 0.01);
        let payment = Math.min(owed, Math.max(minimum, (purchases.get(lp.accountKey) ?? 0) + due + paydown));
        // Short of cash: pay less (down to the minimum) while the card has room,
        // so the shortfall lands on the card instead of overdrawing chequing.
        const shortfall = payment - balance[lp.sourceKey];
        if (shortfall > 0 && owed < limit * 0.9) payment = Math.max(Math.min(owed, minimum), payment - shortfall);
        // A saver puts spare cash on the card rather than leaving it in chequing.
        if (profile.sweep && shortfall < 0) payment = Math.min(owed, payment + Math.max(0, -shortfall - profile.sweep.keep));
        transfer(payment, "Debt Payment", lp.desc, date, lp.sourceKey, lp.accountKey);
      } else {
        // The whole payment leaves the source account; only the principal
        // part reduces the loan (the interest part is the cost of borrowing).
        const payment = Math.min(lp.monthly ?? 0, owed + due);
        add("expense", payment, "Debt Payment", lp.desc, date, lp.sourceKey);
        add("income", payment - due, "Debt Payment", `${lp.desc} — principal`, date, lp.accountKey);
      }
    }

    // ── Savings transfers — growing with pay, made only when there's room ──────
    for (const st of profile.savingsTransfers ?? []) {
      const amount = Math.round(st.amount * raise);
      if (balance[st.sourceKey] - amount < (profile.cashFloor ?? 500)) continue;
      const date = txnDate(m, rndInt(1, 5));
      transfer(amount, st.category, st.desc, date, st.sourceKey, st.accountKey);
      // Canada Education Savings Grant: 20% of RESP contributions, up to $500 a year.
      if (/resp/i.test(st.category)) {
        add("income", Math.min(amount * 0.2, 500 / 12), "RESP Grant (CESG)", "Canada Education Savings Grant", date, st.accountKey);
      }
    }

    // ── Month-end sweep of spare cash into savings ──────────────────────────────
    if (profile.sweep) {
      const spare = Math.floor((balance[payKey] - profile.sweep.keep) / 100) * 100;
      if (spare > 0) transfer(spare, profile.sweep.category, profile.sweep.desc, txnDate(m, 28), payKey, profile.sweep.accountKey);
    }

    if (history) history[m] = { ...balance };
  }

  return txns;
}

// ── Net worth snapshot builder ────────────────────────────────────────────────

/**
 * Quarterly net worth snapshots from the generator's own month-end balances,
 * computed the way calcNetWorth (routes/netWorth.ts) computes today's: asset
 * accounts plus property values, less what's owed. So the history chart ends
 * where the live figure is.
 */
function buildSnapshots(userId: any, profile: DemoProfile, months: number, history: Balances[]): any[] {
  const snapshots: any[] = [];
  const sum = (b: Balances, types: string[]) =>
    profile.accounts.filter((a) => types.includes(a.type)).reduce((s, a) => s + (b[a.key] ?? 0), 0);

  for (let m = months; m >= 0; m -= 3) {
    const b = history[m];
    if (!b) continue;
    const cash = sum(b, ["chequing", "savings"]);
    const investments = sum(b, ["tfsa", "rrsp", "investment"]);
    const realEstate = profile.accounts
      .filter((a) => a.type === "mortgage")
      .reduce((s, a) => s + propertyValueAt(a, months, m), 0);
    const mortgages = Math.max(0, sum(b, ["mortgage"]));
    const creditCard = Math.max(0, sum(b, ["credit-card"]));
    const loans = Math.max(0, sum(b, ["auto-loan", "student-loan", "personal-loan"]));
    const otherLiabilities = Math.max(0, sum(b, ["line-of-credit"]));
    const totalAssets = Math.round(cash + investments + realEstate);
    const totalLiabilities = Math.round(mortgages + creditCard + loans + otherLiabilities);

    snapshots.push({
      userId,
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
      // Month-end balances, dated at month end (today, for this month).
      snapshotDate: m === months ? txnDate(m, 1) : new Date(Math.min(+txnDate(m, 28), +_now)),
      breakdown: {
        assets: { cash: Math.round(cash), investments: Math.round(investments), realEstate, otherAssets: 0 },
        liabilities: {
          mortgages: Math.round(mortgages), creditCard: Math.round(creditCard),
          loans: Math.round(loans), otherLiabilities: Math.round(otherLiabilities),
        },
      },
    });
  }
  return snapshots;
}

// ── Balance helper ────────────────────────────────────────────────────────────
// Replicates the exact formula the app itself uses when it recalculates
// Account.balance from transactions (see getBalanceDelta in
// server/src/utils/accountBalances.ts). Account docs are inserted here with
// balance: 0, so anything seeded that needs a "current balance" (Debt,
// Property, Investment) must compute it independently, the same way, to stay
// consistent with what the UI will show.
//
// The cached Account.balance fields are no longer left at 0: the demo routes
// call recalculateAllAccountBalances() after seeding, before responding.
// Relying on GET /api/accounts to repair them lazily meant net worth and the
// financial snapshot — which read the cached field — answered short until the
// user happened to open the Accounts page.

function computeFinalBalance(txns: any[], accountId: any, isLiability: boolean): number {
  return txns.reduce((sum, t) => {
    if (String(t.accountId) !== String(accountId)) return sum;
    const baseDelta = t.type === "income" ? t.amount : -t.amount;
    return sum + (isLiability ? -baseDelta : baseDelta);
  }, 0);
}

// ── Debts + Properties ────────────────────────────────────────────────────────

async function buildDebtsAndProperties(
  userId: any,
  acctMap: Map<string, any>,
  profile: DemoProfile,
  txns: any[],
  months: number
): Promise<void> {
  for (const acctDef of profile.accounts) {
    if (!LIABILITY_TYPES.has(acctDef.type)) continue;
    const accountId = acctMap.get(acctDef.key);
    if (!accountId) continue;

    const finalBalance = Math.max(0, Math.round(computeFinalBalance(txns, accountId, true) * 100) / 100);
    const defaults = DEBT_DEFAULTS[acctDef.type] ?? { debtType: "other" as const, interestRate: 10, termMonths: 60, label: acctDef.type };
    const matchingPayment = profile.liabilityPayments.find((lp) => lp.accountKey === acctDef.key);
    const interestRate = annualInterestRate(acctDef);
    // Cards: interest plus about 1% of the balance, at least $10.
    const minimumPayment = matchingPayment?.monthly
      ?? (CREDIT_LIMIT[acctDef.type] !== undefined
        ? Math.min(finalBalance, Math.max(10, Math.round(finalBalance * 0.03)))
        : amortizedPayment(finalBalance, interestRate, defaults.termMonths));

    const debt = await Debt.create({
      userId,
      name: acctDef.name,
      type: defaults.debtType,
      principal: acctDef.openingBalance,
      currentBalance: finalBalance,
      interestRate,
      minimumPayment,
      dueScheduleType: "monthly",
      lender: acctDef.institution,
    } as any);

    if (acctDef.type === "mortgage") {
      const isBusiness = /business/i.test(acctDef.name);
      const purchasePrice = propertyValueAt(acctDef, months, months);
      const currentEstimatedValue = propertyValueAt(acctDef, months, 0);
      await Property.create({
        userId,
        nickname: isBusiness ? "Business Property" : `${profile.lastName} Family Home`,
        type: isBusiness ? "commercial" : "primary-residence",
        city: PROVINCE_CITY[profile.province] ?? profile.province,
        province: profile.province,
        purchasePrice,
        purchaseDate: txnDate(months, 15),
        currentEstimatedValue,
        linkedMortgageDebtId: debt._id,
        annualPropertyTax: Math.round(currentEstimatedValue * 0.01),
      } as any);
    }
  }
}

// ── Recurring transactions ────────────────────────────────────────────────────

async function buildRecurringTransactions(
  userId: any,
  acctMap: Map<string, any>,
  profile: DemoProfile
): Promise<void> {
  const nextMonthly = (dayOfMonth: number): Date => {
    const d = new Date(_now);
    d.setDate(Math.min(dayOfMonth, 28));
    if (d <= _now) d.setMonth(d.getMonth() + 1);
    return d;
  };

  const payAccountId = acctMap.get(profile.payAccountKey);
  if (payAccountId) {
    const nextPay = new Date(_now);
    nextPay.setDate(nextPay.getDate() + 14);
    await RecurringTransaction.create({
      userId, name: profile.payDesc, amount: netPayBiweekly(profile),
      type: "income", category: "Employment Income", frequency: "biweekly",
      dayOfMonth: 1, nextDueDate: nextPay, accountId: payAccountId, isActive: true,
    } as any);
  }

  for (const bill of profile.bills) {
    if (!payAccountId) continue;
    await RecurringTransaction.create({
      userId, name: bill.name, amount: bill.amount, type: "expense",
      category: bill.category, frequency: "monthly", dayOfMonth: bill.dueDate,
      nextDueDate: nextMonthly(bill.dueDate), accountId: payAccountId, isActive: true,
    } as any);
  }

  for (const st of profile.savingsTransfers ?? []) {
    const accountId = acctMap.get(st.sourceKey);
    if (!accountId) continue;
    await RecurringTransaction.create({
      userId, name: st.desc, amount: st.amount, type: "expense",
      category: st.category, frequency: "monthly", dayOfMonth: 3,
      nextDueDate: nextMonthly(3), accountId, isActive: true,
    } as any);
  }
}

// ── Investments + tax-wrapper tracker accounts ───────────────────────────────

async function buildInvestmentsAndTrackers(
  userId: any,
  acctMap: Map<string, any>,
  profile: DemoProfile,
  txns: any[],
  months: number,
  riskProfile: "conservative" | "moderate" | "aggressive"
): Promise<void> {
  const allocation = getRiskProfile(riskProfile);
  const etfs = getETFRecommendations(allocation).filter((e) => e.allocation > 0);
  const yearsHeld = Math.max(1, months / 12);
  const currentYear = _now.getFullYear();

  for (const acctDef of profile.accounts) {
    if (!TAX_WRAPPER_TYPES.has(acctDef.type)) continue;
    const accountId = acctMap.get(acctDef.key);
    if (!accountId) continue;

    const finalBalance = Math.max(0, Math.round(computeFinalBalance(txns, accountId, false) * 100) / 100);
    if (finalBalance <= 0) continue;

    const accountType = acctDef.type === "investment" ? "non-registered" : (acctDef.type as "tfsa" | "rrsp");
    const totalCost = Math.round(finalBalance * 0.85 * 100) / 100; // assume ~15% unrealized gain
    const taxAccount = await TaxAccount.create({
      userId, accountType, accountName: acctDef.name, linkedAccountId: accountId,
      totalCost, currentValue: finalBalance, unrealizedGains: finalBalance - totalCost, realizedGains: 0,
      tfsaAnnualLimit: 7000, rrspContributionLimit: 31560,
    } as any);

    // Size holdings off the persona's risk allocation — same catalog the
    // Investment Recommendations page itself would suggest.
    const holdings: Array<{ symbol: string; name: string; type: string; quantity: number; purchasePrice: number; currentPrice: number; currentValue: number }> = [];
    for (const etf of etfs) {
      const market = ETF_MARKET[etf.symbol] ?? { price: 50, annualReturn: 0.05 };
      const currentValue = Math.round(finalBalance * (etf.allocation / 100) * 100) / 100;
      if (currentValue <= 0) continue;
      const quantity = Math.max(1, Math.round(currentValue / market.price));
      const purchasePrice = Math.round((market.price / Math.pow(1 + market.annualReturn, yearsHeld)) * 100) / 100;
      holdings.push({ symbol: etf.symbol, name: etf.name, type: etf.type, quantity, purchasePrice, currentPrice: market.price, currentValue });
    }

    for (const h of holdings) {
      const totalCostH = Math.round(h.quantity * h.purchasePrice * 100) / 100;
      await Investment.create({
        userId, taxAccountId: taxAccount._id, accountId,
        symbol: h.symbol, name: h.name, type: h.type === "cash" ? "cash" : "etf",
        purchaseDate: txnDate(months, 10), purchasePrice: h.purchasePrice, quantity: h.quantity, totalCost: totalCostH,
        currentPrice: h.currentPrice, currentValue: h.currentValue,
        unrealizedGain: Math.round((h.currentValue - totalCostH) * 100) / 100,
        unrealizedGainPercent: totalCostH > 0 ? Math.round(((h.currentValue - totalCostH) / totalCostH) * 1000) / 10 : 0,
        taxable: accountType === "non-registered", currency: "CAD",
      } as any);
    }

    if (acctDef.type === "tfsa" || acctDef.type === "rrsp") {
      const matchingContribution = profile.savingsTransfers?.find((st) => st.accountKey === acctDef.key)?.amount ?? Math.round(finalBalance * 0.05);
      const yearsOfContrib = Math.min(Math.ceil(yearsHeld), 6);
      const contributions = Array.from({ length: yearsOfContrib }, (_, i) => ({
        year: currentYear - i, amount: Math.round(matchingContribution * 12), date: new Date(currentYear - i, 2, 1),
      }));

      if (acctDef.type === "tfsa") {
        await TFSAAccount.create({
          userId, accountName: acctDef.name, institution: acctDef.institution, balance: finalBalance, currency: "CAD",
          contributions, withdrawals: [], lifetimeContributionRoom: Math.max(0, 95000 - finalBalance),
          annualLimit: 7000, currentYearUsed: contributions[0]?.amount ?? 0,
          investmentHoldings: holdings.map((h) => ({ symbol: h.symbol, quantity: h.quantity, purchasePrice: h.purchasePrice, currentValue: h.currentValue })),
        } as any);
      } else {
        await RRSPAccount.create({
          userId, accountName: acctDef.name, institution: acctDef.institution, balance: finalBalance, currency: "CAD",
          contributions, withdrawals: [], lifetimeContributionRoom: Math.max(0, 200000 - finalBalance),
          deductionLimit: 31560, annualContributionLimit: 31560, currentYearUsed: contributions[0]?.amount ?? 0,
          isAccountOwner: true,
          investmentHoldings: holdings.map((h) => ({ symbol: h.symbol, quantity: h.quantity, adjustedCostBase: h.purchasePrice, currentValue: h.currentValue })),
        } as any);
      }
    }
  }

  // ── FHSA (flagged profiles only) ────────────────────────────────────────────
  if (profile.hasFHSA) {
    const yearsContributed = Math.min(Math.ceil(yearsHeld), 3);
    const contributions = Array.from({ length: yearsContributed }, (_, i) => ({
      year: currentYear - i, amount: 8000, date: new Date(currentYear - i, 1, 1),
    }));
    const balance = Math.min(40000, contributions.reduce((s, c) => s + c.amount, 0));
    const conservativeAllocation = getRiskProfile("conservative");
    const fhsaEtfs = getETFRecommendations(conservativeAllocation).filter((e) => e.allocation > 0).slice(0, 2);
    const fhsaHoldings = fhsaEtfs.map((etf) => {
      const market = ETF_MARKET[etf.symbol] ?? { price: 50, annualReturn: 0.03 };
      const currentValue = Math.round(balance * (etf.allocation / 100));
      return { symbol: etf.symbol, quantity: Math.max(1, Math.round(currentValue / market.price)), purchasePrice: market.price, currentValue };
    });
    await FHSAAccount.create({
      userId, accountName: "FHSA — First Home Savings", balance, currency: "CAD",
      contributions, withdrawals: [], annualLimit: 8000, lifetimeLimit: 40000,
      currentYearUsed: contributions[0]?.amount ?? 0, lifetimeUsed: balance,
      firstTimeHomeBuyerStatus: true, homeWithdrawalEligible: false,
      investmentHoldings: fhsaHoldings,
    } as any);
  }

  // ── RESP (flagged profiles only) ─────────────────────────────────────────────
  if (profile.respBeneficiary) {
    const respAcctDef = profile.accounts.find((a) => a.type === "investment" && /resp/i.test(a.name));
    const respAccountId = respAcctDef ? acctMap.get(respAcctDef.key) : undefined;
    const balance = respAccountId
      ? Math.max(0, Math.round(computeFinalBalance(txns, respAccountId, false) * 100) / 100)
      : 0;
    const yearsOfContrib = Math.min(Math.ceil(yearsHeld), 10);
    const respContribution = profile.savingsTransfers?.find((st) => respAcctDef && st.accountKey === respAcctDef.key)?.amount ?? 200;
    const contributions = Array.from({ length: yearsOfContrib }, (_, i) => ({
      year: currentYear - i, amount: Math.round(respContribution * 12), date: new Date(currentYear - i, 5, 1),
    }));
    const grants = contributions.map((c) => ({ year: c.year, amount: Math.round(c.amount * 0.2), date: c.date, type: "CESG" as const }));
    await RESPAccount.create({
      userId, accountName: "RESP", beneficiaryName: profile.respBeneficiary.name,
      beneficiaryBirthDate: new Date(profile.respBeneficiary.birthYear, 5, 15),
      beneficiarySIN: "000-000-000", balance, currency: "CAD",
      contributions, grants, withdrawals: [],
      annualContributionAllowance: 50000, lifetimeContributionLimit: 50000,
      currentYearContribution: contributions[0]?.amount ?? 0,
      cumulativeGrantRoom: Math.max(0, 7200 - grants.reduce((s, g) => s + g.amount, 0)),
      investmentHoldings: [],
    } as any);
  }
}

// ── Seed options ──────────────────────────────────────────────────────────────

export interface SeedOpts {
  /** Custom PRNG — pass mulberry32(n) for deterministic data, omit for Math.random */
  rng?: () => number;
  /** Base date for transaction history — omit to use current date */
  baseDate?: Date;
  /** Years of history to generate — 1, 3, 5, or 7. Defaults to 3. */
  years?: 1 | 3 | 5 | 7;
}

/**
 * The transactions a profile would get, without touching a database. Account
 * ids are the profile's own account keys ("chq", "cc1"…). Used by tests and
 * by analysis of how each profile's money flows over time.
 */
export function generateDemoTransactions(profile: DemoProfile, opts?: SeedOpts): { txns: any[]; history: Balances[] } {
  _rng = opts?.rng ?? Math.random;
  _now = opts?.baseDate ?? new Date();
  const months = (opts?.years ?? 3) * 12;
  const acctMap = new Map<string, any>(profile.accounts.map(a => [a.key, a.key]));
  const history: Balances[] = [];
  const txns = buildTransactions("demo", acctMap, profile, months, history);
  return { txns, history };
}

export type { DemoProfile };

// ── Data-only seeder (for an EXISTING user — no User doc created) ─────────────

export async function seedDataForUser(userId: any, profile: DemoProfile, opts?: SeedOpts): Promise<{ transactionCount: number }> {
  _rng = opts?.rng ?? Math.random;
  _now = opts?.baseDate ?? new Date();
  const years = opts?.years ?? 3;
  const months = years * 12;

  const acctMap = new Map<string, any>();
  for (const def of profile.accounts) {
    const acct = await Account.create({
      userId, name: def.name, type: def.type,
      institution: def.institution, balance: 0, currency: "CAD",
    } as any);
    acctMap.set(def.key, acct._id);
  }

  const history: Balances[] = [];
  const txns = buildTransactions(userId, acctMap, profile, months, history);
  await Transaction.insertMany(txns);

  const now = new Date();
  for (const b of profile.budgets) {
    await Budget.create({
      userId, category: b.category, amount: b.amount,
      period: "monthly", isActive: true,
      startDate: new Date(now.getFullYear(), now.getMonth(), 1),
    });
  }
  for (const b of profile.bills) {
    await Bill.create({
      userId, name: b.name, category: b.category as IBill["category"],
      amount: b.amount, frequency: "monthly",
      dueDate: b.dueDate, status: "active", isAutoPay: true,
    });
  }
  for (const g of profile.goals) {
    const targetDate = new Date();
    targetDate.setMonth(targetDate.getMonth() + g.months);
    await Goal.create({
      userId, name: g.name, category: g.category as IGoal["category"],
      targetAmount: g.target, currentAmount: g.current,
      targetDate, priority: (g.priority || "medium") as IGoal["priority"], status: "active",
    });
  }
  const snapshots = buildSnapshots(userId, profile, months, history);
  await NetWorthSnapshot.insertMany(snapshots);

  // Full feature coverage: debts/properties, recurring transactions,
  // investments + the TFSA/RRSP/FHSA/RESP tracker models.
  await buildDebtsAndProperties(userId, acctMap, profile, txns, months);
  await buildRecurringTransactions(userId, acctMap, profile);
  const profileIdx = PROFILES.indexOf(profile);
  const riskProfile = RISK_BY_PROFILE_INDEX[profileIdx] ?? "moderate";
  await buildInvestmentsAndTrackers(userId, acctMap, profile, txns, months, riskProfile);

  return { transactionCount: txns.length };
}

// ── Seeder for a single profile ───────────────────────────────────────────────

export async function seedProfile(profile: DemoProfile, passwordHash: string, opts?: SeedOpts): Promise<void> {
  const existing = await User.findOne({ email: profile.email });
  if (existing) {
    console.log(`  ⏭  ${profile.email} already exists — skipping`);
    return;
  }

  const user = await User.create({
    email: profile.email,
    passwordHash,
    firstName: profile.firstName,
    lastName: profile.lastName,
    province: profile.province,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const userId = user._id as any;

  const { transactionCount } = await seedDataForUser(userId, profile, opts);
  console.log(`  ✓  ${profile.email} — ${transactionCount} transactions, ${profile.accounts.length} accounts`);
}

// ── Main ──────────────────────────────────────────────────────────────────────

const DEMO_EMAIL = "user_test@demo.com";
const DEFAULT_PROFILE_INDEX = 4; // The Young Professional — good neutral starter

async function main(): Promise<void> {
  await mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/persfin");
  console.log("Connected to MongoDB\n");

  try {
    await Transaction.collection.dropIndex("userId_1_plaidTransactionId_1");
  } catch { /* index may not exist yet */ }
  await Transaction.collection.createIndex(
    { userId: 1, plaidTransactionId: 1 },
    { unique: true, partialFilterExpression: { plaidTransactionId: { $type: "string" } } }
  );

  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    console.log(`${DEMO_EMAIL} already exists — skipping. Run clearDemoUsers first to recreate.`);
  } else {
    const passwordHash = await bcrypt.hash("Demo1234!", 10);
    const user = await User.create({
      email: DEMO_EMAIL,
      passwordHash,
      firstName: "Demo",
      lastName: "User",
      province: "ON",
      demoProfileIndex: DEFAULT_PROFILE_INDEX,
    });
    await seedDataForUser(user._id, PROFILES[DEFAULT_PROFILE_INDEX - 1]);
    console.log(`✓  ${DEMO_EMAIL} created with "${PROFILES[DEFAULT_PROFILE_INDEX - 1].firstName}'s" profile (default 3 years of history)`);
  }

  console.log(`\nDone!`);
  console.log(`Email:    ${DEMO_EMAIL}`);
  console.log(`Password: Demo1234!`);
}

// Only run when executed directly (not when imported as a module)
if (require.main === module) {
  main().catch(console.error).finally(() => mongoose.disconnect());
}
