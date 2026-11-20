import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { REDACT_PATHS } from './logger.js';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { logger: pino({ redact: { paths: REDACT_PATHS, censor: '[redacted]' } }, stream), lines };
}

describe('logger redaction', () => {
  it('never writes a plaintext password, top level or one level down', () => {
    const { logger, lines } = capture();
    logger.info({ password: 'hunter2-top' }, 'login');
    logger.info({ body: { password: 'hunter2-body', newPassword: 'n3w', currentPassword: 'c0r' } });
    logger.info({ user: { passwordHash: '$argon2id$secret', totpSecret: 'JBSWY3DP' } });
    const out = lines.join('');
    for (const secret of [
      'hunter2-top',
      'hunter2-body',
      'n3w',
      'c0r',
      '$argon2id$secret',
      'JBSWY3DP',
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('[redacted]');
  });
});
