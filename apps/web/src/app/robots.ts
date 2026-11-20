import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Signed-in portals, public drive stats and one-time token pages.
      disallow: [
        '/student',
        '/tnp',
        '/recruiter',
        '/platform',
        '/onboarding',
        '/settings',
        '/share/',
        '/invite/',
        '/reset-password',
        '/verify-email',
        '/two-factor',
        '/design-system',
      ],
    },
    sitemap: new URL('/sitemap.xml', env.NEXT_PUBLIC_SITE_URL).href,
  };
}
