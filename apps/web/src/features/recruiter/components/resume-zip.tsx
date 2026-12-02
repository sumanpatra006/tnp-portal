'use client';

import { Button, toast } from '@tnp/ui';
import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { exportDownloadUrl, useMyExport, useRequestResumeZip } from '../api';

/**
 * Every applicant's résumé as one ZIP. The worker builds it, so the button waits on the job and
 * then hands over a short-lived link.
 */
export function ResumeZip({ driveId }: { driveId: string }) {
  const request = useRequestResumeZip(driveId);
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useMyExport(jobId);
  const building = request.isPending || (jobId !== null && job.data?.status !== 'READY');

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : errorMessage(error));

  const start = async () => {
    try {
      setJobId((await request.mutateAsync()).id);
    } catch (error) {
      fail(error);
    }
  };

  const download = async () => {
    try {
      window.location.assign(await exportDownloadUrl(jobId ?? ''));
      setJobId(null);
    } catch (error) {
      fail(error);
    }
  };

  if (job.data?.status === 'FAILED') {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button variant="secondary" icon={DownloadIcon} onClick={() => void start()}>
          Try the ZIP again
        </Button>
        <p role="alert" className="type-body-dense text-danger">
          {job.data.failureReason ?? 'The ZIP could not be built.'}
        </p>
      </div>
    );
  }

  if (job.data?.status === 'READY') {
    return (
      <Button icon={DownloadIcon} onClick={() => void download()}>
        Download résumés ({job.data.rowCount ?? 0})
      </Button>
    );
  }

  return (
    <Button variant="secondary" icon={DownloadIcon} loading={building} onClick={() => void start()}>
      {building ? 'Building the ZIP…' : 'All résumés as ZIP'}
    </Button>
  );
}
