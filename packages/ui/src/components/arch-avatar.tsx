'use client';

import { Avatar as AvatarPrimitive } from 'radix-ui';
import { cn } from '@tnp/ui/lib/utils';

const SIZES = {
  24: 'size-6 type-label',
  32: 'size-8 type-label',
  48: 'size-12 type-label',
  96: 'size-24 type-title',
} as const;

const initials = (name: string) => {
  // Words that start with a letter, so "Student 01" gives "S", not "0".
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w));
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return (first + last).toUpperCase();
};

type ArchAvatarProps = {
  /** Person's name: the accessible name, and the source of the initials fallback. */
  name: string;
  src?: string;
  size?: keyof typeof SIZES;
  className?: string;
};

function ArchAvatar({ name, src, size = 32, className }: ArchAvatarProps) {
  return (
    <AvatarPrimitive.Root
      role="img"
      aria-label={name}
      data-slot="arch-avatar"
      className={cn(
        'relative inline-flex shrink-0 overflow-hidden rounded-arch bg-muted text-ink',
        SIZES[size],
        className,
      )}
    >
      {src && <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" />}
      <AvatarPrimitive.Fallback
        aria-hidden
        className="flex size-full items-end justify-center pb-[12%] leading-none font-semibold"
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export { ArchAvatar, type ArchAvatarProps };
