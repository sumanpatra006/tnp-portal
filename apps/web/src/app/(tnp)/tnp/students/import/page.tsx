import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudentImport } from '@/features/imports/components/student-import';

export const metadata: Metadata = { title: 'Import students' };

export default function ImportStudentsPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Import students</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Upload the official student list. Only students on it can register. Every row is checked
          first, and nothing changes until you confirm.
        </p>
      </header>
      <Suspense>
        <StudentImport />
      </Suspense>
    </div>
  );
}
