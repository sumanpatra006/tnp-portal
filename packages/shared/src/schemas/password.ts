import { z } from 'zod';
import type { Role } from '../permissions.js';

export const PASSWORD_MIN_LENGTH = 8;
export const STAFF_PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** Argon2id parameters (OWASP minimum). Changing them makes existing hashes rehash on next login. */
export const PASSWORD_HASH_PARAMS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export type PasswordPolicy = {
  /** Staff and admin accounts need a longer password. */
  staff?: boolean;
  /** The account's email: the password may not be its local part. */
  email?: string;
  /** Common-password check. The API supplies it; the list is too large to ship to the browser. */
  isCommon?: (password: string) => boolean;
};

/** Every account other than a student's is a staff account and needs the longer password. */
export const usesStaffPasswordPolicy = (role: Role) => role !== 'STUDENT';

/** Length is counted in Unicode code points after NFKC normalisation, as NIST 800-63B asks. */
export const passwordLength = (password: string) => [...password.normalize('NFKC')].length;

export const isEmailLocalPart = (password: string, email: string) =>
  password.toLowerCase() === (email.split('@')[0] ?? '').toLowerCase();

/** NIST 800-63B policy: length and blocklist only, no composition rules. */
export function passwordSchema({ staff = false, email, isCommon }: PasswordPolicy = {}) {
  const min = staff ? STAFF_PASSWORD_MIN_LENGTH : PASSWORD_MIN_LENGTH;
  return z
    .string()
    .refine((p) => passwordLength(p) >= min, `Use at least ${min} characters.`)
    .refine(
      (p) => passwordLength(p) <= PASSWORD_MAX_LENGTH,
      `Use at most ${PASSWORD_MAX_LENGTH} characters.`,
    )
    .refine(
      (p) => !email || !isEmailLocalPart(p, email),
      'Do not use your email name as the password.',
    )
    .refine((p) => !isCommon?.(p), 'This password is too common. Choose a different one.');
}
