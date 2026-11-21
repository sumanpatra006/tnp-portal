'use client';

import { ArrowRightIcon } from 'lucide-react';
import { StudentImport } from '@/features/imports/components/student-import';
import { StepActions, type StepProps } from '../step-actions';

/** The same import as T&P's Students page; it can be done later from there. */
export function ImportStep({ next, skip, moving }: StepProps) {
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-measure type-body text-ink-muted">
        Upload the official student list. Only students on it can register. You can also do this
        later from Students, Import students.
      </p>
      <StudentImport />
      <StepActions
        icon={ArrowRightIcon}
        skip={skip}
        moving={moving}
        label="Continue"
        onContinue={() => void next()}
      />
    </div>
  );
}
