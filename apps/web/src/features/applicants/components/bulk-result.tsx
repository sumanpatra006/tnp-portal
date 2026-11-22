'use client';

import type { DriveApplicant, RoundOutcome } from '@tnp/shared';
import { Button, toast } from '@tnp/ui';
import { CheckIcon, UserXIcon, XIcon } from 'lucide-react';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useRecordResults } from '../mutations';
import { OUTCOME_LABEL } from '../labels';

/** Qualify, reject or mark absent everyone selected, in one request. */
export function BulkResult({
  driveId,
  roundId,
  rows,
  clear,
}: {
  driveId: string;
  roundId: string;
  rows: DriveApplicant[];
  clear: () => void;
}) {
  const record = useRecordResults(driveId);
  // The list refreshes when this succeeds, which clears the selection and unmounts these
  // buttons; awaiting the result (rather than per-call callbacks) still reports it.
  const run = async (outcome: RoundOutcome) => {
    try {
      const { recorded, skipped } = await record.mutateAsync({
        roundId,
        applicationIds: rows.map((r) => r.id),
        outcome,
      });
      toast.success(`${OUTCOME_LABEL[outcome]}: ${recorded.length} recorded.`);
      if (skipped.length > 0) {
        toast.warning(`${skipped.length} left as they were: ${skipped[0]?.reason ?? ''}`);
      }
      clear();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : errorMessage(error));
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        icon={CheckIcon}
        loading={record.isPending}
        onClick={() => void run('QUALIFIED')}
      >
        Qualify
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={XIcon}
        disabled={record.isPending}
        onClick={() => void run('REJECTED')}
      >
        Reject
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={UserXIcon}
        disabled={record.isPending}
        onClick={() => void run('ABSENT')}
      >
        Mark absent
      </Button>
    </div>
  );
}
