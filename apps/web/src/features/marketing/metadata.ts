import type { Metadata } from 'next';
import { BRAND_NAME } from '@/config/brand';

/** Next.js replaces a parent's openGraph object rather than merging it, so every page repeats these. */
export const OPEN_GRAPH = {
  type: 'website',
  siteName: BRAND_NAME,
  locale: 'en_IN',
  images: '/opengraph-image',
} satisfies Metadata['openGraph'];

/** Per-page metadata with its own canonical URL; a canonical set in a layout would leak to every child page. */
export function pageMetadata({
  title,
  description,
  path,
}: {
  title?: string;
  description?: string;
  path: string;
}): Metadata {
  return {
    ...(title && { title }),
    ...(description && { description }),
    alternates: { canonical: path },
    openGraph: {
      ...OPEN_GRAPH,
      url: path,
      ...(title && { title }),
      ...(description && { description }),
    },
  };
}
