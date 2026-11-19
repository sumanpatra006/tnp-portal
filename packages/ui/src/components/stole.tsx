import type { Stage } from '@tnp/shared';
import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { Tag } from '@tnp/ui/components/tag';

const STRIPES: Partial<Record<Stage, number>> = {
  verified: 1,
  applied: 2,
  shortlisted: 3,
  selected: 4,
};

// Arch-topped column in a 12×28 box: semicircle top (r = 6) on a straight body.
const ARCH = 'M0.5 6.5 A5.5 5.5 0 0 1 11.5 6.5 V27.5 H0.5 Z';

/** The bare mark; callers supply the accessible text. */
function StoleGlyph({ stage, className }: { stage: Stage; className?: string }) {
  const outlined = stage === 'draft' || stage === 'withdrawn';
  const stripes = STRIPES[stage] ?? 0;
  return (
    <svg viewBox="0 0 12 28" aria-hidden className={cn('shrink-0 overflow-visible', className)}>
      <path
        d={ARCH}
        vectorEffect="non-scaling-stroke"
        strokeWidth={1}
        strokeDasharray={stage === 'withdrawn' ? '2 2' : undefined}
        className={cn(
          outlined ? 'fill-none stroke-ink-muted' : 'stroke-stroke',
          !outlined && (stage === 'placed' ? 'fill-warm-highlight' : 'fill-creator-navy'),
        )}
      />
      {Array.from({ length: stripes }, (_, i) => (
        <rect key={i} x={1} y={10 + i * 4} width={10} height={2} className="fill-warm-highlight" />
      ))}
      {stage === 'not_selected' && (
        <line
          x1={1.5}
          y1={26.5}
          x2={10.5}
          y2={9}
          strokeWidth={1.5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-warm-highlight"
        />
      )}
    </svg>
  );
}

type StoleStatusColumnProps = {
  stage: Stage;
  className?: string;
  /** Accessible name, e.g. "Shortlisted". Rounds are appended when given. */
  label: string;
  round?: number;
  ofRounds?: number;
  size?: 'sm' | 'lg';
};

function StoleStatusColumn({
  stage,
  label,
  round,
  ofRounds,
  size = 'sm',
  className,
}: StoleStatusColumnProps) {
  const name = round && ofRounds ? `${label}, round ${round} of ${ofRounds}` : label;
  return (
    <span role="img" aria-label={name} data-slot="stole" data-stage={stage} className="inline-flex">
      <StoleGlyph stage={stage} className={cn(size === 'sm' ? 'h-7 w-3' : 'h-14 w-6', className)} />
    </span>
  );
}

/** Status text with the stole mark beside it, so meaning never rests on colour alone. */
function StatusTag({
  stage,
  children,
  className,
  ...props
}: ComponentProps<'span'> & { stage: Stage }) {
  return (
    <Tag data-stage={stage} className={cn('gap-1.5', className)} {...props}>
      <StoleGlyph stage={stage} className="h-3.5 w-1.5" />
      {children}
    </Tag>
  );
}

export { StatusTag, StoleStatusColumn, type StoleStatusColumnProps };
