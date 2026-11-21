import { cn } from '@tnp/ui/lib/utils';
import type { CSSProperties } from 'react';
import { COLUMNS, GATES, LANES, stageAt, TRAVEL } from '../procession';
import { ProcessionMotion } from './procession-motion';
import 'lenis/dist/lenis.css';
import './procession.css';

// Arch-topped column in a 12×28 box, as in the app's stole mark.
const ARCH = 'M0 6 A6 6 0 0 1 12 6 V28 H0 Z';

const DESCRIPTION = `Students walking through five gates: ${GATES.map((g) => g.label).join(', ')}. Each stripe on a column is a gate passed; a fully coloured column is placed.`;

// Skips the start state when the visitor asks for less motion; the walk then stays at its end.
const START_STATE = `if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.dataset.procession='start'`;

const centred = 'absolute left-1/2 -translate-x-1/2';

/** Server-rendered at the walk's end, so it reads without JavaScript; ProcessionMotion scrubs it with the scroll. */
export function Procession({ className }: { className?: string }) {
  return (
    <figure className={cn('flex flex-col gap-3', className)}>
      <script dangerouslySetInnerHTML={{ __html: START_STATE }} />
      <div
        id="procession"
        data-procession
        role="img"
        aria-label={DESCRIPTION}
        className="relative flex-1 overflow-hidden"
      >
        {GATES.map(({ label, x }, i) => (
          <div key={label} className="absolute inset-y-0" style={{ left: `${x * 100}%` }}>
            {/* Below 640px the labels alternate top and bottom so neighbours never touch. */}
            <span
              className={cn(
                centred,
                'type-label whitespace-nowrap text-ink-muted',
                i % 2 ? 'max-sm:bottom-0 sm:top-0' : 'top-0',
              )}
            >
              {label}
            </span>
            <div
              className={cn(
                centred,
                'top-7 bottom-7 w-[clamp(24px,3.6vw,52px)] rounded-arch bg-surface-raised sm:bottom-0',
              )}
            />
          </div>
        ))}

        <div data-lanes className="absolute inset-x-0 top-10 bottom-7 sm:top-14 sm:bottom-2">
          {Array.from({ length: LANES }, (_, lane) => (
            <div
              key={lane}
              className="absolute inset-x-0 border-b border-line"
              style={{ bottom: `${(lane / LANES) * 100}%` }}
            />
          ))}
          {COLUMNS.map(({ lane, x }, i) => (
            <svg
              key={i}
              data-col
              data-x={x}
              data-stage={stageAt(x)}
              data-spare={Math.floor(i / LANES) % 2 === 1 || undefined}
              viewBox="0 0 12 28"
              className="absolute overflow-visible"
              style={
                {
                  left: `${x * 100}%`,
                  bottom: `${(lane / LANES) * 100}%`,
                  '--d': TRAVEL,
                } as CSSProperties
              }
            >
              <path d={ARCH} />
              <rect y={10} width={12} height={3} />
              <rect y={15} width={12} height={3} />
              <rect y={20} width={12} height={3} />
            </svg>
          ))}
        </div>
      </div>
      <figcaption className="mx-auto w-full max-w-7xl px-4 type-body-dense text-ink-muted sm:px-6">
        Sample data: a synthetic batch of students
      </figcaption>
      <ProcessionMotion />
    </figure>
  );
}
