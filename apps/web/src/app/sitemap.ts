import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

// Public pages only; add each marketing page here as it ships.
const PATHS = ['/', '/pricing', '/security', '/about', '/contact'];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((path) => ({ url: new URL(path, env.NEXT_PUBLIC_SITE_URL).href }));
}
