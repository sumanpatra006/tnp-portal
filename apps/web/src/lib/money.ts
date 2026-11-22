// Display only: amounts stay integer paise everywhere else. Kept free of @tnp/shared so list
// pages do not load zod.
const PAISE_PER_LPA = 10_000_000;

const indian = (value: number, digits = 2) =>
  value.toLocaleString('en-IN', { maximumFractionDigits: digits });

/** Annual CTC: 12,40,00,000 paise → "₹ 12.4 LPA". */
export const formatLpa = (paise: number) => `₹ ${indian(paise / PAISE_PER_LPA)} LPA`;

/** Rupees with Indian grouping: 12,40,00,000 paise → "₹ 12,40,000". */
export const formatInr = (paise: number) => `₹ ${indian(paise / 100)}`;

/** A monthly stipend: "₹ 25,000 a month". */
export const formatStipend = (paise: number) => `${formatInr(paise)} a month`;
