import { describe, expect, it } from 'vitest';
import {
  isEmailLocalPart,
  PASSWORD_MAX_LENGTH,
  passwordLength,
  passwordSchema,
  STAFF_PASSWORD_MIN_LENGTH,
  usesStaffPasswordPolicy,
} from './password.js';
import { ROLES } from '../permissions.js';

const ok = (schema: ReturnType<typeof passwordSchema>, value: string) =>
  schema.safeParse(value).success;

describe('passwordSchema', () => {
  it.each([
    ['7 characters', 'a'.repeat(7), false],
    ['8 characters', 'a'.repeat(8), true],
    ['128 characters', 'a'.repeat(PASSWORD_MAX_LENGTH), true],
    ['129 characters', 'a'.repeat(PASSWORD_MAX_LENGTH + 1), false],
  ])('students: %s', (_, value, expected) => {
    expect(ok(passwordSchema(), value)).toBe(expected);
  });

  it.each([
    ['11 characters', 'a'.repeat(STAFF_PASSWORD_MIN_LENGTH - 1), false],
    ['12 characters', 'a'.repeat(STAFF_PASSWORD_MIN_LENGTH), true],
  ])('staff: %s', (_, value, expected) => {
    expect(ok(passwordSchema({ staff: true }), value)).toBe(expected);
  });

  it('counts code points, not UTF-16 units', () => {
    expect(passwordLength('🙂🙂🙂🙂🙂🙂🙂🙂')).toBe(8);
    expect(ok(passwordSchema(), '🙂'.repeat(8))).toBe(true);
    expect(ok(passwordSchema(), '🙂'.repeat(4))).toBe(false);
  });

  it('has no composition rules: spaces and a single character class are fine', () => {
    expect(ok(passwordSchema(), 'correct horse battery')).toBe(true);
  });

  it('rejects the email local part, ignoring case', () => {
    const schema = passwordSchema({ email: 'Priya.Sharma2026@college.edu' });
    expect(ok(schema, 'priya.sharma2026')).toBe(false);
    expect(ok(schema, 'priya.sharma2026!')).toBe(true);
    expect(isEmailLocalPart('ABCDEFGH', 'abcdefgh@x.in')).toBe(true);
  });

  it('rejects common passwords when a check is supplied', () => {
    const schema = passwordSchema({ isCommon: (p) => p === 'iloveyou123' });
    expect(ok(schema, 'iloveyou123')).toBe(false);
    expect(ok(schema, 'iloveyou124')).toBe(true);
    expect(ok(passwordSchema(), 'iloveyou123')).toBe(true);
  });

  it('reports every failed rule', () => {
    const result = passwordSchema({ email: 'abc@x.in', isCommon: () => true }).safeParse('abc');
    expect(result.error?.issues).toHaveLength(3);
  });
});

describe('usesStaffPasswordPolicy', () => {
  it.each(ROLES)('%s', (role) => {
    expect(usesStaffPasswordPolicy(role)).toBe(role !== 'STUDENT');
  });
});
