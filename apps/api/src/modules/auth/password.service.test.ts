import { passwordSchema } from '@tnp/shared';
import argon2 from 'argon2';
import { describe, expect, it } from 'vitest';
import { isCommonPassword } from '../../assets/common-passwords.js';
import { passwordService } from './password.service.js';

describe('passwordService', () => {
  it('hashes with Argon2id m=19456, t=2, p=1', async () => {
    const hash = await passwordService.hash('a long passphrase');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hash).not.toContain('a long passphrase');
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await passwordService.hash('a long passphrase');
    expect(await passwordService.verify(hash, 'a long passphrase')).toBe(true);
    expect(await passwordService.verify(hash, 'a long passphrasE')).toBe(false);
  });

  it('treats NFC and NFD spellings of a password as the same', async () => {
    const hash = await passwordService.hash('café au lait');
    expect(await passwordService.verify(hash, 'café au lait')).toBe(true);
  });

  it('flags hashes made with other parameters or variants for rehash', async () => {
    expect(passwordService.needsRehash(await passwordService.hash('x'))).toBe(false);
    const weaker = await argon2.hash('x', { type: argon2.argon2id, memoryCost: 4096 });
    expect(passwordService.needsRehash(weaker)).toBe(true);
    const argon2i = await argon2.hash('x', {
      type: argon2.argon2i,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    expect(passwordService.needsRehash(argon2i)).toBe(true);
  });
});

describe('isCommonPassword', () => {
  it('finds listed passwords regardless of case', () => {
    expect(isCommonPassword('password1')).toBe(true);
    expect(isCommonPassword('QwertyUIOP')).toBe(true);
    expect(isCommonPassword('correct horse battery')).toBe(false);
  });

  it('plugs into the shared policy', () => {
    const schema = passwordSchema({ isCommon: isCommonPassword });
    expect(schema.safeParse('baseball').success).toBe(false);
    expect(schema.safeParse('baseball in the rain').success).toBe(true);
  });
});
