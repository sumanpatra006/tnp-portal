import { forTenant, type Upload } from '@tnp/db';
import {
  FILE_JOB_NAMES,
  fileJobPayloadSchema,
  incomingKey,
  sniffMimeType,
  UPLOAD_MAX_BYTES,
} from '@tnp/shared';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import sharp from 'sharp';
import type { Storage } from '../storage.js';

/** Enough for any phone photo or a 600 dpi scan; a small file claiming more is a decompression bomb. */
const MAX_IMAGE_PIXELS = 100_000_000;

type Checked = { ok: true; body: Buffer } | { ok: false; reason: string };

const TYPE_NAMES: Record<string, string> = {
  'application/pdf': 'a PDF',
  'image/jpeg': 'a JPG image',
  'image/png': 'a PNG image',
};

async function check(body: Buffer | null, upload: Upload): Promise<Checked> {
  if (!body) return { ok: false, reason: 'The file was never uploaded.' };
  if (body.length > UPLOAD_MAX_BYTES || body.length !== upload.sizeBytes) {
    return { ok: false, reason: 'The file is not the size that was declared.' };
  }
  // The declared type and the extension came from the browser; the first bytes cannot lie.
  if (sniffMimeType(body) !== upload.mimeType) {
    const name = TYPE_NAMES[upload.mimeType] ?? 'an accepted file';
    return { ok: false, reason: `The file is not really ${name}.` };
  }
  if (!upload.mimeType.startsWith('image/')) return { ok: true, body };
  try {
    // Re-encoding drops EXIF (location, camera, owner); rotate() first keeps the photo upright.
    const image = sharp(body, { limitInputPixels: MAX_IMAGE_PIXELS }).rotate();
    return { ok: true, body: await image.toBuffer() };
  } catch {
    return { ok: false, reason: 'The image could not be read.' };
  }
}

/** The `pdf` queue: checks each confirmed upload and only then puts it where it can be viewed. */
export function createFileProcessor(deps: { storage: Storage; logger: Logger }) {
  return async (job: Job) => {
    if (job.name !== FILE_JOB_NAMES.verifyUpload) {
      deps.logger.warn({ jobName: job.name }, 'unknown pdf-queue job');
      return;
    }
    const { uploadId, institutionId } = fileJobPayloadSchema.parse(job.data);
    const db = forTenant(institutionId);
    const upload = await db.upload.findFirst({ where: { id: uploadId } });
    if (!upload || upload.status !== 'PENDING') return;

    const incoming = incomingKey(upload.storageKey);
    const result = await check(await deps.storage.getIfExists(incoming), upload);
    if (result.ok) {
      await deps.storage.put(upload.storageKey, result.body, upload.mimeType);
      await db.upload.updateMany({
        where: { id: uploadId, status: 'PENDING' },
        data: { status: 'READY', sizeBytes: result.body.length },
      });
    } else {
      await db.upload.updateMany({
        where: { id: uploadId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: result.reason },
      });
      deps.logger.info({ uploadId, reason: result.reason }, 'upload failed its checks');
    }
    await deps.storage.delete(incoming);
  };
}
