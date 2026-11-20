import { pino, type Logger } from 'pino';

// pino matches these keys at the top level and one level down; it has no recursive wildcard,
// so never log a whole request body or a nested object that may hold them.
const SECRET_KEYS = [
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'token',
  'totpSecret',
  'email',
  'phone',
];

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SECRET_KEYS,
  ...SECRET_KEYS.map((key) => `*.${key}`),
];

export function createLogger(level: string, pretty: boolean): Logger {
  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    ...(pretty ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
  });
}

/** Tokens that travel in a URL path (invite links) are masked before the URL is logged. */
export const redactUrl = (url: string) => url.replace(/(\/invites\/)[^/?#]+/g, '$1[redacted]');
