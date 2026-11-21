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
} from '@tnp/ui';
import { Trash2Icon } from 'lucide-react';

/** A remove button that asks first: on a phone a stray tap is easy. */
export function ConfirmRemove({
  name,
  onConfirm,
  disabled,
  showLabel = false,
  description = 'It is removed from your profile straight away.',
}: {
  /** What is removed, e.g. "Semester 3". */
  name: string;
  onConfirm: () => void;
  disabled?: boolean;
  showLabel?: boolean;
  description?: string;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="destructive"
          icon={Trash2Icon}
          disabled={disabled}
          aria-label={showLabel ? undefined : `Remove ${name}`}
        >
          {showLabel && (
            <>
              Remove<span className="sr-only"> {name}</span>
            </>
          )}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Remove</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
