'use client';

import type { VerificationQueueItem } from '@tnp/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  toast,
} from '@tnp/ui';
import { ShieldCheckIcon } from 'lucide-react';
import { errorMessage } from '@/features/auth/errors';
import { useBulkVerify } from '../api';

const count = (n: number) => n.toLocaleString('en-IN');

export function BulkVerify({ rows, clear }: { rows: VerificationQueueItem[]; clear: () => void }) {
  const bulk = useBulkVerify();
  const ready = rows.filter((r) => r.verificationStatus === 'SUBMITTED');
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="secondary" icon={ShieldCheckIcon} disabled={ready.length === 0}>
          Verify selected
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Verify {count(ready.length)} profiles?</AlertDialogTitle>
          <AlertDialogDescription>
            Each profile and its documents waiting for review are marked verified, and the students
            can no longer change their academic details without a change request. Profiles that are
            incomplete or have a rejected document are skipped.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              bulk.mutate(
                ready.map((r) => r.id),
                {
                  onSuccess: ({ verified, skipped }) => {
                    clear();
                    toast.success(`Verified ${count(verified.length)} profiles.`, {
                      description:
                        skipped.length > 0
                          ? `Skipped ${count(skipped.length)}: ${skipped[0]?.reason ?? ''}`
                          : undefined,
                    });
                  },
                  onError: (error) => toast.error(errorMessage(error)),
                },
              )
            }
          >
            Verify
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
