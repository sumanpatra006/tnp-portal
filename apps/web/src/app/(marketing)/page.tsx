import { Hero } from '@/features/marketing/components/hero';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({ path: '/' });

export default function MarketingPage() {
  return <Hero />;
}
