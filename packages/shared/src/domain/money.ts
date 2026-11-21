/** 1 LPA = 1,00,000 rupees = 1,00,00,000 paise. */
const PAISE_PER_LPA = 10_000_000;

/**
 * "12.5" (LPA, as typed) to paise, using string digits so 0.1 + 0.2 style float error never
 * reaches the stored value. Null for anything that is not a plain number with up to 2 decimals.
 */
export function lpaToPaise(lpa: string): number | null {
  const match = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(lpa.trim());
  if (!match) return null;
  const [, whole = '0', fraction = ''] = match;
  return Number(whole) * PAISE_PER_LPA + Number(fraction.padEnd(2, '0')) * (PAISE_PER_LPA / 100);
}

/** Paise to an LPA string with at most 2 decimals and no trailing zeros, like "12.5". */
export function paiseToLpa(paise: number): string {
  const hundredths = Math.round(paise / (PAISE_PER_LPA / 100));
  const whole = Math.floor(hundredths / 100);
  const fraction = String(hundredths % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}
