import type { Upload } from '@tnp/db';
import type { UploadDto } from '@tnp/shared';

export const toUploadDto = (u: Upload): UploadDto => ({
  storageKey: u.storageKey,
  purpose: u.purpose,
  fileName: u.fileName,
  mimeType: u.mimeType,
  sizeBytes: u.sizeBytes,
  status: u.status,
  failureReason: u.failureReason,
  createdAt: u.createdAt.toISOString(),
});
