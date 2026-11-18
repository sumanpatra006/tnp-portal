// Codes move to @tnp/shared/errors in #9.
export type ErrorCode = 'VALIDATION_FAILED' | 'NOT_FOUND' | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
