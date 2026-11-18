import { describe, expect, it } from 'vitest';
import { cursorPaginationQuery, emailSchema, idSchema } from './common.js';

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  Asha.Rao@College.EDU ')).toBe('asha.rao@college.edu');
  });

  it('rejects invalid emails', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(emailSchema.safeParse('').success).toBe(false);
  });
});

describe('cursorPaginationQuery', () => {
  it('defaults limit to 20', () => {
    expect(cursorPaginationQuery.parse({})).toEqual({ limit: 20 });
  });

  it('coerces query-string numbers', () => {
    expect(cursorPaginationQuery.parse({ limit: '50', cursor: 'abc' })).toEqual({
      limit: 50,
      cursor: 'abc',
    });
  });

  it.each(['0', '101', '2.5', 'ten'])('rejects limit %s', (limit) => {
    expect(cursorPaginationQuery.safeParse({ limit }).success).toBe(false);
  });
});

describe('idSchema', () => {
  it('accepts a cuid and rejects other strings', () => {
    expect(idSchema.safeParse('cmwlylsbg0000wc08m5nk2c4y').success).toBe(true);
    expect(idSchema.safeParse('not a cuid!').success).toBe(false);
  });
});
