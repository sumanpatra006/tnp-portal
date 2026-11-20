import { PASSWORD_HASH_PARAMS } from '@tnp/shared';
import argon2 from 'argon2';

const OPTIONS = { type: argon2.argon2id, ...PASSWORD_HASH_PARAMS } as const;

// NFKC so the same password typed on different keyboards or OSes hashes the same.
const normalize = (password: string) => password.normalize('NFKC');

export const passwordService = {
  hash: (password: string) => argon2.hash(normalize(password), OPTIONS),

  verify: (hash: string, password: string) => argon2.verify(hash, normalize(password)),

  /** True when the hash was made with other parameters or another Argon2 variant. */
  needsRehash: (hash: string) =>
    !hash.startsWith('$argon2id$') || argon2.needsRehash(hash, OPTIONS),
};
