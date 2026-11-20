import { BRAND_DESCRIPTION, BRAND_NAME } from '@/config/brand';
import { env } from '@/lib/env';

// No ratings, prices or logo: none exist yet, and structured data must not invent them.
const GRAPH = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', name: BRAND_NAME, url: env.NEXT_PUBLIC_SITE_URL },
    {
      '@type': 'SoftwareApplication',
      name: BRAND_NAME,
      description: BRAND_DESCRIPTION,
      url: env.NEXT_PUBLIC_SITE_URL,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
    },
  ],
};

export function JsonLd() {
  return (
    <script
      type="application/ld+json"
      // `<` escaped so the JSON can never close the script element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(GRAPH).replaceAll('<', '\\u003c') }}
    />
  );
}
