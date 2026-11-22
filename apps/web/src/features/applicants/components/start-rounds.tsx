'use client';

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
import { errorMessage } from '@/features/auth/errors';
import { useStartRounds } from '../mutations';

export function StartRounds({ driveId }: { driveId: string }) {
  const start = useStartRounds(driveId);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button>Start rounds</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Start the rounds?</AlertDialogTitle>
          <AlertDialogDescription>
            Results can then be recorded. The drive can no longer be cancelled.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Not now</AlertDialogCancel>
          <AlertDialogAction
            // This button goes once the rounds start, so the result is awaited, not called back.
            onClick={() =>
              void start
                .mutateAsync()
                .then(() => toast.success('Rounds started.'))
                .catch((error: unknown) => toast.error(errorMessage(error)))
            }
          >
            Start rounds
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
