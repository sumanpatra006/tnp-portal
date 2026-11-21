// NEXT_PUBLIC_* values are inlined at build time, so each must be referenced by its full name.
// Checked by hand rather than with zod: this module is in every page, and zod would ship with it.

const problems: string[] = [];

function url(name: string, value: string | undefined, fallback?: string) {
  const v = value || fallback || '';
  try {
    // Not URL.canParse: older phone browsers lack it, and this runs on every page.
    new URL(v);
    return v;
  } catch {
    problems.push(`${name} must be a URL`);
    return '';
  }
}

function oneOf<T extends string>(
  name: string,
  value: string | undefined,
  options: T[],
  fallback: T,
) {
  if (!value) return fallback;
  if (!(options as string[]).includes(value))
    problems.push(`${name} must be ${options.join(' or ')}`);
  return value as T;
}

const values = {
  NEXT_PUBLIC_API_URL: url('NEXT_PUBLIC_API_URL', process.env.NEXT_PUBLIC_API_URL),
  // The public origin, for canonical URLs, the sitemap and Open Graph links.
  NEXT_PUBLIC_SITE_URL: url(
    'NEXT_PUBLIC_SITE_URL',
    process.env.NEXT_PUBLIC_SITE_URL,
    'http://localhost:3000',
  ),
  NEXT_PUBLIC_SHOWCASE: oneOf(
    'NEXT_PUBLIC_SHOWCASE',
    process.env.NEXT_PUBLIC_SHOWCASE,
    ['true', 'false'],
    'false',
  ),
  // Cloudflare's always-pass test key; the API refuses its matching test secret in production.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY:
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
  // Unset turns website analytics off; it still runs only after cookie consent.
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined,
  NEXT_PUBLIC_POSTHOG_HOST: url(
    'NEXT_PUBLIC_POSTHOG_HOST',
    process.env.NEXT_PUBLIC_POSTHOG_HOST,
    'https://us.i.posthog.com',
  ),
};

if (problems.length > 0) {
  throw new Error(`Invalid web environment: ${problems.join(', ')}`);
}

export const env = values;
