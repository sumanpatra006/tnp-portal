'use client';

import { IMPORT_ERROR_PREVIEW, IMPORT_MAX_BYTES, type ImportJobDto } from '@tnp/shared';
import { Button, ErrorState, Spinner } from '@tnp/ui';
import { DownloadIcon, FileUpIcon, UploadIcon } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useId, useState, type DragEvent } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { TEMPLATE_URL, useConfirmImport, useErrorReport, useImport, useUploadImport } from '../api';

const count = (n: number | null) => (n ?? 0).toLocaleString('en-IN');
const plural = (n: number | null, one: string, many: string) =>
  `${count(n)} ${n === 1 ? one : many}`;

function Dropzone({
  onUpload,
  pending,
}: {
  onUpload: (file: File) => Promise<unknown>;
  pending: boolean;
}) {
  const inputId = useId();
  const [file, setFile] = useState<File>();
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string>();

  const choose = (next: File | undefined) => {
    setProblem(undefined);
    if (!next) return;
    if (!next.name.toLowerCase().endsWith('.csv')) {
      setProblem('Choose a .csv file. In Excel, use Save As and pick CSV.');
    } else if (next.size > IMPORT_MAX_BYTES) {
      setProblem('The file is larger than 5 MB. Split the list into smaller files.');
    } else setFile(next);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    choose(event.dataTransfer.files[0]);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return setProblem('Choose the student list first.');
        void onUpload(file).catch((error: unknown) =>
          setProblem(error instanceof ApiError ? error.message : errorMessage(error)),
        );
      }}
    >
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-sheet border border-dashed px-6 py-10 text-center transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
          over ? 'border-ink bg-muted' : 'border-line bg-surface hover:bg-muted'
        }`}
      >
        <FileUpIcon aria-hidden className="size-6 text-ink-muted" />
        <span className="type-label text-ink">
          {file ? file.name : 'Drop the student list here, or choose a file'}
        </span>
        <span className="type-body-dense text-ink-muted">CSV, at most 5 MB</span>
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </label>
      {problem && <FormAlert>{problem}</FormAlert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon={UploadIcon} loading={pending}>
          Upload and check
        </Button>
        <Button asChild variant="ghost">
          <a href={TEMPLATE_URL} download>
            <DownloadIcon aria-hidden />
            Download the template
          </a>
        </Button>
      </div>
    </form>
  );
}

function Preview({ job, onRestart }: { job: ImportJobDto; onRestart: () => void }) {
  const confirm = useConfirmImport(job.id);
  const report = useErrorReport(job.id);
  const shown = job.errors.length;

  return (
    <div className="flex flex-col gap-6">
      <dl className="flex flex-wrap gap-x-8 gap-y-2 type-body">
        <div className="flex gap-2">
          <dt className="text-ink-muted">Rows in the file</dt>
          <dd className="font-semibold text-ink tabular-nums">{count(job.totalRows)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-ink-muted">Ready to import</dt>
          <dd className="font-semibold text-ink tabular-nums">{count(job.validRows)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-ink-muted">With problems</dt>
          <dd className="font-semibold text-ink tabular-nums">{count(job.errorRows)}</dd>
        </div>
      </dl>

      {shown > 0 && (
        <section aria-labelledby="import-errors" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="import-errors" className="type-title text-ink">
              Rows that will be skipped
            </h2>
            {job.hasErrorReport && (
              <Button
                variant="ghost"
                icon={DownloadIcon}
                loading={report.isPending}
                onClick={() => void report.mutateAsync().then((url) => window.location.assign(url))}
              >
                Download every problem (CSV)
              </Button>
            )}
          </div>
          <div className="overflow-x-auto rounded-sheet border border-line">
            <table className="w-full type-body-dense">
              <caption className="sr-only">Problems found in the file</caption>
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="h-10 px-3 type-label text-right">
                    Line
                  </th>
                  <th scope="col" className="h-10 px-3 type-label">
                    Column
                  </th>
                  <th scope="col" className="h-10 px-3 type-label">
                    Problem
                  </th>
                </tr>
              </thead>
              <tbody>
                {job.errors.map((e, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="h-10 px-3 text-right tabular-nums">{e.line}</td>
                    <td className="h-10 px-3 font-mono">{e.field}</td>
                    <td className="h-10 px-3 text-ink-muted">{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="type-body-dense text-ink-muted">
            {shown === IMPORT_ERROR_PREVIEW
              ? `Showing the first ${count(shown)} problems; the CSV has them all. `
              : ''}
            Fix the rows in the file and upload it again, or import the other rows now.
          </p>
        </section>
      )}

      {confirm.isError && <FormAlert>{errorMessage(confirm.error)}</FormAlert>}
      <div className="flex flex-wrap gap-3">
        <Button
          icon={UploadIcon}
          loading={confirm.isPending}
          disabled={!job.validRows}
          onClick={() => confirm.mutate()}
        >
          Import {plural(job.validRows, 'student', 'students')}
        </Button>
        <Button variant="secondary" onClick={onRestart}>
          Upload a different file
        </Button>
      </div>
    </div>
  );
}

/** Upload → the worker checks every row → preview → confirm. The import id lives in the URL. */
export function StudentImport() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const id = params.get('id');
  const job = useImport(id);
  const upload = useUploadImport();
  // Other query params (the setup wizard's step) stay as they are.
  const show = (next: string | null) => {
    const query = new URLSearchParams(params);
    if (next) query.set('id', next);
    else query.delete('id');
    const search = query.toString();
    router.replace(search ? `${pathname}?${search}` : pathname);
  };

  if (!id) {
    return (
      <Dropzone
        pending={upload.isPending}
        onUpload={async (file) => show((await upload.mutateAsync(file)).id)}
      />
    );
  }
  if (job.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
        <Spinner /> Loading the import…
      </p>
    );
  }
  if (job.isError) {
    return (
      <ErrorState
        title="This import could not be loaded"
        description={errorMessage(job.error)}
        action={
          <Button variant="secondary" onClick={() => show(null)}>
            Start a new import
          </Button>
        }
      />
    );
  }

  const data = job.data;
  switch (data.status) {
    case 'UPLOADED':
    case 'VALIDATING':
    case 'IMPORTING':
      return (
        <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
          <Spinner />
          {data.status === 'IMPORTING'
            ? `Importing ${plural(data.validRows, 'student', 'students')}…`
            : 'Checking every row of the file…'}
        </p>
      );
    case 'PREVIEW_READY':
      return <Preview job={data} onRestart={() => show(null)} />;
    case 'DONE':
      return (
        <div className="flex flex-col gap-4">
          <FormAlert tone="success">
            Imported {plural(data.validRows, 'student', 'students')}. They can now register with
            their registration number and email.
          </FormAlert>
          <Button variant="secondary" className="self-start" onClick={() => show(null)}>
            Import another file
          </Button>
        </div>
      );
    case 'FAILED':
      return (
        <div className="flex flex-col gap-4">
          <FormAlert>
            {data.errors[0]?.message ?? 'The file could not be checked. Upload it again.'}
          </FormAlert>
          <Button variant="secondary" className="self-start" onClick={() => show(null)}>
            Upload a different file
          </Button>
        </div>
      );
  }
}
