import { randomBytes } from 'node:crypto';
import type { TenantPrisma } from '@tnp/db';
import {
  FILE_JOB_NAMES,
  hasPermission,
  incomingKey,
  purposeSegment,
  UPLOAD_RULES,
  UPLOAD_URL_SECONDS,
  type Role,
  type UploadPurpose,
  type UploadUrlRequest,
} from '@tnp/shared';
import type { FileQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import { AppError } from '../../utils/AppError.js';
import { toUploadDto } from './files.dto.js';
import { createFilesRepository } from './files.repository.js';

type Actor = { id: string; role: Role; institutionId: string | null };

const VIEW_URL_SECONDS = 600;

/** A cuid-shaped id (c + 24 base-36 characters) with 120 random bits: keys cannot be guessed. */
const newId = () =>
  `c${BigInt(`0x${randomBytes(15).toString('hex')}`)
    .toString(36)
    .padStart(24, '0')}`;

// Another tenant's file, someone else's file and a missing one look the same.
const notFound = () => new AppError('NOT_FOUND', 404, 'File not found.');
const secondsFromNow = (s: number) => new Date(Date.now() + s * 1000).toISOString();

export function createFilesService(deps: { storage: Storage; queue: FileQueue }) {
  return {
    /** Records the upload and returns a URL the browser PUTs the file to, straight to storage. */
    async createUploadUrl(db: TenantPrisma, actor: Actor, input: UploadUrlRequest) {
      const mayUpload = UPLOAD_RULES[input.purpose].upload.some((p) =>
        hasPermission(actor.role, p),
      );
      if (!actor.institutionId || !mayUpload) {
        throw new AppError('FORBIDDEN', 403, 'You cannot upload this kind of file.');
      }
      const id = newId();
      const storageKey = `${actor.institutionId}/${purposeSegment(input.purpose)}/${id}`;
      await createFilesRepository(db).create({ id, storageKey, ...input, createdById: actor.id });
      return {
        uploadUrl: await deps.storage.uploadUrl(
          incomingKey(storageKey),
          input.mimeType,
          input.sizeBytes,
        ),
        headers: { 'Content-Type': input.mimeType },
        storageKey,
        expiresAt: secondsFromNow(UPLOAD_URL_SECONDS),
      };
    },

    /** Queues the checks on an uploaded file. Repeating it queues nothing new. */
    async confirm(db: TenantPrisma, actor: Actor, storageKey: string) {
      const upload = await createFilesRepository(db).findByKey(storageKey);
      if (!upload || upload.createdById !== actor.id) throw notFound();
      if (upload.status === 'PENDING') {
        await deps.queue.add(
          FILE_JOB_NAMES.verifyUpload,
          { uploadId: upload.id, institutionId: upload.institutionId },
          `verify-upload-${upload.id}`,
        );
      }
      return toUploadDto(upload);
    },

    /**
     * `ownerId`'s upload for `purpose`, once it has passed the checks; other modules use it
     * to attach files. Anything else is FILE_INVALID.
     */
    async ownReadyUpload(
      db: TenantPrisma,
      ownerId: string,
      storageKey: string,
      purpose: UploadPurpose,
    ) {
      const upload = await createFilesRepository(db).findByKey(storageKey);
      if (!upload || upload.createdById !== ownerId || upload.purpose !== purpose) {
        throw new AppError('FILE_INVALID', 400, 'Upload the file again.');
      }
      if (upload.status !== 'READY') {
        throw new AppError(
          'FILE_INVALID',
          400,
          upload.status === 'PENDING'
            ? 'The file is still being checked. Try again shortly.'
            : (upload.failureReason ?? 'The file did not pass the checks.'),
        );
      }
      return upload;
    },

    /** A 10-minute link for the uploader, or for staff whose role may read this purpose. */
    async viewUrl(db: TenantPrisma, actor: Actor, storageKey: string) {
      const upload = await createFilesRepository(db).findByKey(storageKey);
      const allowed =
        upload &&
        (upload.createdById === actor.id ||
          UPLOAD_RULES[upload.purpose].read.some((p) => hasPermission(actor.role, p)));
      if (!upload || !allowed || upload.status === 'FAILED') throw notFound();
      if (upload.status === 'PENDING') {
        throw new AppError('CONFLICT', 409, 'This file is still being checked. Try again shortly.');
      }
      return {
        url: await deps.storage.viewUrl(storageKey, upload.mimeType),
        expiresAt: secondsFromNow(VIEW_URL_SECONDS),
      };
    },
  };
}

export type FilesService = ReturnType<typeof createFilesService>;
