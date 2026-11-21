import { z } from 'zod';

// NEXT_PUBLIC_* values are inlined at build time, so each must be referenced by its full name.
const parsed = z
  .object({
    NEXT_PUBLIC_API_URL: z.url(),
    // The public origin, for canonical URLs, the sitemap and Open Graph links.
    NEXT_PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
    NEXT_PUBLIC_SHOWCASE: z.enum(['true', 'false']).default('false'),
    // Cloudflare's always-pass test key; the API refuses its matching test secret in production.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1).default('1x00000000000000000000AA'),
    // Unset turns website analytics off; it still runs only after cookie consent.
    NEXT_PUBLIC_POSTHOG_KEY: z.string().min(1).optional(),
    NEXT_PUBLIC_POSTHOG_HOST: z.url().default('https://us.i.posthog.com'),
  })
  .safeParse({
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SHOWCASE: process.env.NEXT_PUBLIC_SHOWCASE,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  });

if (!parsed.success) {
  throw new Error(
    `Invalid web environment: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`,
  );
}

export const env = parsed.data;
