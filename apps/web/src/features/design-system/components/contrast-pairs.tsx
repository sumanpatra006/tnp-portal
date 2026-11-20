'use client';

import { cn } from '@tnp/ui';
import { useEffect, useRef, useState } from 'react';

// Token pairs that carry text (4.5:1) or mark a control's boundary (3:1).
const PAIRS = [
  { fg: 'text-ink', bg: 'bg-surface', label: 'ink on surface', min: 4.5 },
  { fg: 'text-ink', bg: 'bg-surface-raised', label: 'ink on surface-raised', min: 4.5 },
  { fg: 'text-ink-muted', bg: 'bg-surface', label: 'ink-muted on surface', min: 4.5 },
  { fg: 'text-ink-muted', bg: 'bg-surface-raised', label: 'ink-muted on surface-raised', min: 4.5 },
  { fg: 'text-danger', bg: 'bg-surface', label: 'danger on surface', min: 4.5 },
  { fg: 'text-success', bg: 'bg-surface', label: 'success on surface', min: 4.5 },
  { fg: 'text-warning', bg: 'bg-surface', label: 'warning on surface', min: 4.5 },
  { fg: 'text-action-ink', bg: 'bg-action', label: 'action-ink on action', min: 4.5 },
  { fg: 'text-action-ink', bg: 'bg-stage', label: 'action-ink on stage', min: 4.5 },
  { fg: 'text-secondary-foreground', bg: 'bg-secondary', label: 'secondary', min: 4.5 },
  { fg: 'text-ink', bg: 'bg-selected', label: 'ink on selected row', min: 4.5 },
  { fg: 'text-stroke', bg: 'bg-surface', label: 'stroke vs surface (control edge)', min: 3 },
  { fg: 'text-focus', bg: 'bg-surface', label: 'focus vs surface', min: 3 },
] as const;

/** Reads a CSS colour as sRGB by painting it on a 1px canvas over the panel ground. */
function rgbOf(ctx: CanvasRenderingContext2D, ground: string, color: string) {
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
}

/** Background of the nearest ancestor that paints one, so translucent tints compose correctly. */
function opaqueGround(start: Element | null) {
  for (let el = start; el; el = el.parentElement) {
    const bg = getComputedStyle(el).backgroundColor;
    if (bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) return bg;
  }
  return 'white';
}

function luminance(rgb: number[]) {
  const [r = 0, g = 0, b = 0] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function Pair({ fg, bg, label, min }: (typeof PAIRS)[number]) {
  const row = useRef<HTMLDivElement>(null);
  const sample = useRef<HTMLSpanElement>(null);
  const [ratio, setRatio] = useState<number>();
  // Non-text pairs (3:1) show their colour on a swatch; the label stays readable ink.
  const isText = min >= 4.5;

  useEffect(() => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!row.current || !sample.current || !ctx) return;
    const back = rgbOf(
      ctx,
      opaqueGround(row.current.parentElement),
      getComputedStyle(row.current).backgroundColor,
    );
    const front = rgbOf(ctx, `rgb(${back.join(',')})`, getComputedStyle(sample.current).color);
    const [a, b] = [luminance(back), luminance(front)];
    setRatio((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
  }, []);

  const pass = ratio !== undefined && ratio >= min;
  return (
    <div
      ref={row}
      className={cn(
        'flex items-center justify-between gap-3 rounded-control px-3 py-2',
        isText ? fg : 'text-ink',
        bg,
      )}
    >
      <span className="flex items-center gap-2 type-body-dense">
        {isText ? (
          <span ref={sample}>{label}</span>
        ) : (
          <>
            <span ref={sample} aria-hidden className={cn('size-4 rounded-tag bg-current', fg)} />
            {label}
          </>
        )}
      </span>
      <span className="type-figure whitespace-nowrap">
        {ratio === undefined ? '…' : `${ratio.toFixed(2)}:1 ${pass ? 'pass' : `below ${min}:1`}`}
      </span>
    </div>
  );
}

export function ContrastPairs() {
  return (
    <div className="flex flex-col gap-1">
      {PAIRS.map((p) => (
        <Pair key={p.label} {...p} />
      ))}
    </div>
  );
}
