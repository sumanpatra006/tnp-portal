import type { ExportFormat, ExportJobDto, ExportType } from '@tnp/shared';
import type { ExportRow } from './exports.repository.js';

export const toExportJob = (row: ExportRow): ExportJobDto => ({
  id: row.id,
  type: row.type.toLowerCase() as ExportType,
  format: row.format.toLowerCase() as ExportFormat,
  status: row.status,
  columns: row.columns,
  includePii: row.includePii,
  driveTitle: row.drive?.title ?? null,
  rowCount: row.rowCount,
  fileName: row.fileName,
  failureReason: row.failureReason,
  createdAt: row.createdAt.toISOString(),
});
