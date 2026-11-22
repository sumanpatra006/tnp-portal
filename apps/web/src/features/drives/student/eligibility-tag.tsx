import { Tag } from '@tnp/ui';
import { CheckIcon, XIcon } from 'lucide-react';

/** Eligible / Not eligible, in words and an icon, never colour alone. */
export function EligibilityTag({ eligible }: { eligible: boolean }) {
  const Icon = eligible ? CheckIcon : XIcon;
  return (
    <Tag className="gap-1">
      <Icon aria-hidden className="size-3.5" />
      {eligible ? 'Eligible' : 'Not eligible'}
    </Tag>
  );
}
