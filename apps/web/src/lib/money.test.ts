import { lpaToPaise } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { formatInr, formatLpa, formatStipend } from './money';

describe('money formatting', () => {
  it.each([
    ['12.4', '₹ 12.4 LPA', '₹ 12,40,000'],
    ['6', '₹ 6 LPA', '₹ 6,00,000'],
    ['45.75', '₹ 45.75 LPA', '₹ 45,75,000'],
    ['120', '₹ 120 LPA', '₹ 1,20,00,000'],
    ['0.5', '₹ 0.5 LPA', '₹ 50,000'],
  ])('%s LPA', (lpa, inLpa, inRupees) => {
    const paise = lpaToPaise(lpa) ?? -1;
    expect(formatLpa(paise)).toBe(inLpa);
    expect(formatInr(paise)).toBe(inRupees);
  });

  it('formats a monthly stipend', () => {
    expect(formatStipend(2_500_000)).toBe('₹ 25,000 a month');
  });
});
