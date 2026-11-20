import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/**
 * SecLists 10k-most-common (MIT, Daniel Miessler), lowercased and limited to entries the length
 * rule does not already reject. The build copies this folder next to dist/server.js.
 */
const COMMON = new Set<string>(
  JSON.parse(
    gunzipSync(readFileSync(new URL('./common-passwords.json.gz', import.meta.url))).toString(),
  ) as string[],
);

export const isCommonPassword = (password: string) =>
  COMMON.has(password.normalize('NFKC').toLowerCase());
