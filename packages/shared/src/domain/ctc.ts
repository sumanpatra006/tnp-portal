/**
 * CTC constants, kept free of zod and of every schema, so a page that only needs the bands can
 * import `@tnp/shared/ctc` without pulling the whole schema barrel into its bundle.
 */

/** 1 LPA = 1,00,000 rupees = 1,00,00,000 paise. */
export const PAISE_PER_LPA = 10_000_000;

/**
 * The CTC bands the distribution chart counts placed students into. `fromPaise` is inclusive and
 * `toPaise` exclusive, and the top band is open-ended, so every CTC lands in exactly one band.
 * An offer that carries only a stipend has no CTC and so falls in none of them.
 */
export const CTC_BANDS = [
  { key: 'under-5', label: 'Under 5 LPA', fromPaise: 0, toPaise: 5 * PAISE_PER_LPA },
  { key: '5-10', label: '5 to 10 LPA', fromPaise: 5 * PAISE_PER_LPA, toPaise: 10 * PAISE_PER_LPA },
  {
    key: '10-20',
    label: '10 to 20 LPA',
    fromPaise: 10 * PAISE_PER_LPA,
    toPaise: 20 * PAISE_PER_LPA,
  },
  { key: '20-plus', label: '20 LPA and above', fromPaise: 20 * PAISE_PER_LPA, toPaise: null },
] as const;
