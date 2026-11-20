import { z } from 'zod';

// NEXT_PUBLIC_* values are inlined at build time, so each must be referenced by its full name.
const parsed = z
  .object({
    NEXT_PUBLIC_API_URL: z.url(),
    NEXT_PUBLIC_SHOWCASE: z.enum(['true', 'false']).default('false'),
  })
  .safeParse({
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_SHOWCASE: process.env.NEXT_PUBLIC_SHOWCASE,
  });

if (!parsed.success) {
  throw new Error(
    `Invalid web environment: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`,
  );
}

export const env = parsed.data;
