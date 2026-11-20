import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from './crypto.js';

const key = randomBytes(32);

describe('encrypt/decrypt', () => {
  it('round-trips and never repeats a ciphertext', () => {
    const a = encrypt(key, 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
    expect(a).not.toContain('JBSWY3DP');
    expect(encrypt(key, 'same')).not.toBe(encrypt(key, 'same'));
    expect(decrypt(key, a)).toBe('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
  });

  it('rejects a tampered payload or the wrong key', () => {
    const payload = encrypt(key, 'secret');
    const [v, iv, tag, data = ''] = payload.split('.');
    const flipped = `${data.slice(0, -1)}${data.endsWith('A') ? 'B' : 'A'}`;
    expect(() => decrypt(key, [v, iv, tag, flipped].join('.'))).toThrow();
    expect(() => decrypt(randomBytes(32), payload)).toThrow();
    expect(() => decrypt(key, 'garbage')).toThrow();
  });
});
