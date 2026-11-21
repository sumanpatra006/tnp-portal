'use client';

import { Button } from '@tnp/ui';
import type { LucideIcon } from 'lucide-react';

/** What every step gets: how to move on, and whether it may be skipped. */
export type StepProps = {
  /** Saves the progress and opens the next step (or finishes after the last). */
  next: () => Promise<void>;
  /** Steps 1 and 2 cannot be skipped. */
  skip?: () => Promise<void>;
  moving: boolean;
};

/** Continue and skip, the same at the foot of every step. */
export function StepActions({
  skip,
  moving,
  saving = false,
  label = 'Save and continue',
  onContinue,
  disabled = false,
  icon,
}: {
  skip?: () => Promise<void>;
  moving: boolean;
  saving?: boolean;
  label?: string;
  /** Omitted: the button submits the step's form. */
  onContinue?: () => void;
  disabled?: boolean;
  icon: LucideIcon;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
      <Button
        type={onContinue ? 'button' : 'submit'}
        icon={icon}
        loading={saving || moving}
        disabled={disabled}
        onClick={onContinue}
      >
        {label}
      </Button>
      {skip && (
        <Button type="button" variant="ghost" disabled={moving} onClick={() => void skip()}>
          Skip for now
        </Button>
      )}
    </div>
  );
}
