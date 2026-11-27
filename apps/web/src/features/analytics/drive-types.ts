import type { DriveType } from '@tnp/shared';

/**
 * How each kind of drive is named in the filter bar. Keyed by `DriveType`, so adding a kind to
 * the enum fails to compile here until it is given a name. The type import is erased at build,
 * which keeps the schema barrel, and zod with it, out of this route.
 */
export const DRIVE_TYPE_LABELS: Record<DriveType, string> = {
  FULL_TIME: 'Full time',
  INTERNSHIP: 'Internship',
  INTERNSHIP_WITH_PPO: 'Internship with PPO',
};
