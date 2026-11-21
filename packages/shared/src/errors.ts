// Every error code the API can return. Add codes here; never return ad-hoc strings.
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'INVALID_TOKEN',
  'REGISTRATION_NOT_ALLOWED',
  'EMAIL_NOT_VERIFIED',
  'SLUG_TAKEN',
  'TWO_FACTOR_SETUP_REQUIRED',
  'INVALID_TWO_FACTOR_CODE',
  'FORBIDDEN',
  'CSRF_TOKEN_INVALID',
  'BOT_CHECK_FAILED',
  'SUBMISSION_REJECTED',
  'SUBSCRIPTION_READ_ONLY',
  'IMPERSONATION_FORBIDDEN',
  'FEATURE_NOT_IN_PLAN',
  'PLAN_NOT_AVAILABLE',
  'BILLING_NOT_CONFIGURED',
  'WEBHOOK_SIGNATURE_INVALID',
  'FILE_INVALID',
  'FIELD_LOCKED',
  'INVALID_TRANSITION',
  'DRIVE_INCOMPLETE',
  'DRIVE_NOT_EDITABLE',
  'PROFILE_INCOMPLETE',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** The body of every non-2xx API response. */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}
