import { StoleStatusColumn } from '@tnp/ui/components/stole';
import Link from 'next/link';
import { BRAND_NAME } from '@/config/brand';

/** No logo exists yet: a placed stole beside the name. */
export function BrandMark() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 type-title text-ink">
      <span aria-hidden className="inline-flex">
        <StoleStatusColumn stage="placed" label="" />
      </span>
      {BRAND_NAME}
    </Link>
  );
}
