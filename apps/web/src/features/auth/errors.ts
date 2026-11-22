import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/lib/api';

/** Plain-language messages for the API's error codes, for the auth screens. */
const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'The email, password or college code is not correct.',
  RATE_LIMITED: 'Too many attempts. Wait 15 minutes, then try again.',
  REGISTRATION_NOT_ALLOWED:
    'These details do not match your college’s student list. Check your registration number and college email, or ask your T&P cell.',
  EMAIL_NOT_VERIFIED:
    'Verify your email address first. We have sent you a new link: open it, then sign in.',
  INVALID_TOKEN: 'This link has expired or was already used. Ask for a new one.',
  INVALID_TWO_FACTOR_CODE:
    'That code is not correct. Enter the newest code from your app, or an unused recovery code.',
  UNAUTHENTICATED: 'Your sign-in has expired. Start again.',
  TWO_FACTOR_SETUP_REQUIRED: 'Turn on two-factor sign-in to continue.',
  SUBSCRIPTION_READ_ONLY:
    'Your college’s plan is read-only, so nothing can be changed. An admin can renew it under Billing.',
  FEATURE_NOT_IN_PLAN: 'Your college’s plan does not include this.',
  CONFLICT: 'This has already been done. Reload the page to see the latest state.',
  CSRF_TOKEN_INVALID: 'The page is out of date. Reload it and try again.',
  VALIDATION_FAILED: 'Some details are not valid. Check the highlighted fields.',
  FIELD_LOCKED: 'This is verified. Use “Request change” to ask T&P to change it.',
  PROFILE_INCOMPLETE: 'Your profile is not complete yet. Finish the missing items first.',
  INVALID_TRANSITION: 'This changed meanwhile. Reload the page to see the latest state.',
  DRIVE_INCOMPLETE: 'The drive is not ready to publish yet. Finish the items listed.',
  DRIVE_NOT_EDITABLE: 'Once a drive is published, only its registration dates can change.',
  FILE_INVALID: 'That file cannot be used. Upload it again as a PDF, JPG or PNG.',
  NOT_FOUND: 'This no longer exists. Reload the page.',
};

const FALLBACK = 'Something went wrong on our side. Try again in a moment.';
const OFFLINE = 'Could not reach the server. Check your connection and try again.';

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return MESSAGES[error.code] ?? FALLBACK;
  // fetch() rejects with a TypeError when the network is down.
  if (error instanceof TypeError) return OFFLINE;
  return FALLBACK;
}

type Detail = { path: string; message: string };
const isDetails = (v: unknown): v is Detail[] =>
  Array.isArray(v) && v.every((d) => typeof (d as Detail)?.path === 'string');

/**
 * Puts the API's field errors on the matching form fields. Returns the message for the form-level
 * alert, or undefined when every problem was shown next to its field.
 */
export function applyServerError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | undefined {
  if (error instanceof ApiError && error.code === 'VALIDATION_FAILED' && isDetails(error.details)) {
    const known = error.details.filter((d) => (fields as readonly string[]).includes(d.path));
    for (const d of known) setError(d.path as Path<T>, { message: d.message });
    if (known.length === error.details.length) return undefined;
  }
  return errorMessage(error);
}
