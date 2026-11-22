'use client';

import { Button, Field, Input, toast } from '@tnp/ui';
import { DownloadIcon, UploadIcon } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import {
  resultsErrorReport,
  useConfirmResults,
  useRefreshApplicants,
  useResultsImport,
  useUploadResults,
} from '../mutations';

const problem = (error: unknown) =>
  error instanceof ApiError ? error.message : errorMessage(error);

function Preview({ roundId, id, driveId }: { roundId: string; id: string; driveId: string }) {
  const refresh = useRefreshApplicants(driveId);
  const job = useResultsImport(roundId, id, () => void refresh());
  const confirm = useConfirmResults(roundId, id);
  const j = job.data;

  if (job.isError) return <FormAlert>{problem(job.error)}</FormAlert>;
  if (!j || j.status === 'UPLOADED' || j.status === 'VALIDATING') {
    return (
      <p role="status" className="type-body-dense text-ink-muted">
        Checking the file…
      </p>
    );
  }
  if (j.status === 'IMPORTING') {
    return (
      <p role="status" className="type-body-dense text-ink-muted">
        Recording results…
      </p>
    );
  }
  if (j.status === 'DONE') {
    return (
      <p role="status" className="type-body text-ink">
        Recorded <span className="tabular-nums">{j.validRows}</span> results.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3" role="status">
      {j.status === 'PREVIEW_READY' && (
        <p className="type-body text-ink tabular-nums">
          {j.validRows} of {j.totalRows} rows are ready to record
          {j.errorRows ? `; ${j.errorRows} have problems and will be left out.` : '.'}
        </p>
      )}
      {j.errors.length > 0 && (
        <ul className="flex flex-col gap-1 type-body-dense text-ink">
          {j.errors.slice(0, 10).map((e) => (
            <li key={`${e.line}-${e.field}-${e.message}`}>
              <span className="tabular-nums text-ink-muted">Line {e.line}:</span> {e.message}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {j.status === 'PREVIEW_READY' && Boolean(j.validRows) && (
          <Button
            variant="secondary"
            loading={confirm.isPending}
            icon={UploadIcon}
            onClick={() => confirm.mutate()}
          >
            Record {j.validRows} results
          </Button>
        )}
        {j.hasErrorReport && (
          <Button
            variant="ghost"
            icon={DownloadIcon}
            onClick={() =>
              void resultsErrorReport(roundId, id)
                .then((url) => window.location.assign(url))
                .catch((error: unknown) => toast.error(problem(error)))
            }
          >
            Download the rows with problems
          </Button>
        )}
      </div>
      {confirm.isError && <FormAlert>{problem(confirm.error)}</FormAlert>}
    </div>
  );
}

/** Upload a round's results as CSV (reg_no, outcome, remarks), check, then record. */
export function ResultsImport({ roundId, driveId }: { roundId: string; driveId: string }) {
  const upload = useUploadResults(roundId);
  const [file, setFile] = useState<File>();
  const [jobId, setJobId] = useState<string | null>(null);

  return (
    <details className="rounded-sheet border border-line bg-surface p-4">
      <summary className="min-h-11 cursor-pointer type-label text-ink">
        Upload results as CSV
      </summary>
      <div className="flex flex-col gap-4 pt-2">
        <p className="type-body-dense text-ink-muted">
          One row per applicant with the columns reg_no, outcome (QUALIFIED, REJECTED or ABSENT)
          and, if you like, remarks. Nothing is recorded until you confirm.
        </p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!file) return;
            setJobId(null);
            upload.mutate(file, { onSuccess: (job) => setJobId(job.id) });
          }}
        >
          <Field label="CSV file" className="w-full sm:w-auto">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </Field>
          <Button
            type="submit"
            variant="secondary"
            icon={UploadIcon}
            loading={upload.isPending}
            disabled={!file}
          >
            Check the file
          </Button>
        </form>
        {upload.isError && <FormAlert>{problem(upload.error)}</FormAlert>}
        {jobId && <Preview roundId={roundId} id={jobId} driveId={driveId} />}
      </div>
    </details>
  );
}
