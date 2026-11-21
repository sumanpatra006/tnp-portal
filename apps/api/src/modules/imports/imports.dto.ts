import type { ImportJob } from '@tnp/db';
import { importRowErrorSchema, type ImportJobDto } from '@tnp/shared';
import { z } from 'zod';

const previewSchema = z.array(importRowErrorSchema);

export const toImportJobDto = (job: ImportJob): ImportJobDto => ({
  id: job.id,
  status: job.status,
  totalRows: job.totalRows,
  validRows: job.validRows,
  errorRows: job.errorRows,
  errors: previewSchema.catch([]).parse(job.errorPreview),
  hasErrorReport: Boolean(job.errorReportKey),
  createdAt: job.createdAt.toISOString(),
});
