// Official pages behind the app's Canadian figures, so an "explain this number"
// popover can link a rate or limit to where it comes from. Every URL was checked
// to resolve (October 2026).
export interface Source { label: string; url: string; }

export const SOURCES = {
  craTaxRates: {
    label: "CRA: Tax rates and income brackets (all years)",
    url: "https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/all-years.html",
  },
  craPayrollFormulas: {
    label: "CRA T4127: Payroll Deductions Formulas",
    url: "https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4127-payroll-deductions-formulas.html",
  },
  craCpp: {
    label: "CRA: CPP contribution rates and maximums",
    url: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html",
  },
  craEi: {
    label: "CRA: EI premium rates and maximums",
    url: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/employment-insurance-ei/ei-premium-rates-maximums.html",
  },
  craRrspLimits: {
    label: "CRA: RRSP, TFSA limits and YMPE",
    url: "https://www.canada.ca/en/revenue-agency/services/tax/registered-plans-administrators/pspa/mp-rrsp-dpsp-tfsa-limits-ympe.html",
  },
  eiSickness: {
    label: "Service Canada: EI sickness benefits",
    url: "https://www.canada.ca/en/services/benefits/ei/ei-sickness.html",
  },
  bankOfCanadaValet: {
    label: "Bank of Canada Valet API",
    url: "https://www.bankofcanada.ca/valet/docs",
  },
  fcac: {
    label: "Financial Consumer Agency of Canada",
    url: "https://www.canada.ca/en/financial-consumer-agency.html",
  },
} satisfies Record<string, Source>;

export type SourceKey = keyof typeof SOURCES;
