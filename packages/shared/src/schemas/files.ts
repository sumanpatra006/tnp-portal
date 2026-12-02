import { z } from 'zod';
import type { Permission } from '../permissions.js';

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
/** How long a pre-signed upload URL works. */
export const UPLOAD_URL_SECONDS = 300;

export const UPLOAD_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type UploadMimeType = (typeof UPLOAD_MIME_TYPES)[number];

const EXTENSIONS: Record<UploadMimeType, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

export const UPLOAD_PURPOSES = ['STUDENT_DOCUMENT', 'PROFILE_PHOTO', 'OFFER_LETTER'] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/**
 * What each purpose accepts, who may upload it, and who besides the uploader may read it.
 * Any one of the listed permissions is enough.
 */
export const UPLOAD_RULES: Record<
  UploadPurpose,
  { types: readonly UploadMimeType[]; upload: readonly Permission[]; read: readonly Permission[] }
> = {
  STUDENT_DOCUMENT: { types: UPLOAD_MIME_TYPES, upload: ['profile:self'], read: ['student:read'] },
  PROFILE_PHOTO: {
    types: ['image/jpeg', 'image/png'],
    upload: ['profile:self'],
    read: ['student:read'],
  },
  // A company uploads its own letter with an offer submission; T&P releases it to the student,
  // who reads it through the offer and never through the files routes.
  OFFER_LETTER: {
    types: ['application/pdf'],
    upload: ['offer:manage', 'recruiter:drive'],
    read: ['offer:manage'],
  },
};

/**
 * Where the browser PUTs a file. Only the worker writes to the storage key itself, after the
 * checks, so a pre-signed URL that is still valid cannot replace a checked file.
 */
export const incomingKey = (storageKey: string) => `incoming/${storageKey}`;

/** The storage path segment for a purpose, e.g. student-document. */
export const purposeSegment = (purpose: UploadPurpose) => purpose.toLowerCase().replace('_', '-');

export const UPLOAD_STATUSES = ['PENDING', 'READY', 'FAILED'] as const;

/** {institutionId}/{purpose}/{id}; anything else is never a key this API issued. */
export const storageKeySchema = z
  .string()
  .max(120)
  .regex(/^c[a-z0-9]{8,40}\/[a-z-]{3,30}\/c[a-z0-9]{8,40}$/, 'Not a file key.');

export const uploadUrlRequestSchema = z
  .object({
    purpose: z.enum(UPLOAD_PURPOSES),
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.enum(UPLOAD_MIME_TYPES, 'Upload a PDF, JPG or PNG file.'),
    sizeBytes: z.number().int().positive().max(UPLOAD_MAX_BYTES, 'The file is larger than 5 MB.'),
  })
  .superRefine(({ purpose, fileName, mimeType }, ctx) => {
    const name = fileName.toLowerCase();
    if (!EXTENSIONS[mimeType].some((ext) => name.endsWith(ext))) {
      ctx.addIssue({
        code: 'custom',
        path: ['fileName'],
        message: 'The file extension does not match its type.',
      });
    }
    if (!UPLOAD_RULES[purpose].types.includes(mimeType)) {
      ctx.addIssue({
        code: 'custom',
        path: ['mimeType'],
        message: 'This kind of file cannot be uploaded here.',
      });
    }
  });
export type UploadUrlRequest = z.infer<typeof uploadUrlRequestSchema>;

export const uploadUrlResponseSchema = z.object({
  /** PUT the file here, with exactly these headers. */
  uploadUrl: z.url(),
  headers: z.record(z.string(), z.string()),
  storageKey: z.string(),
  expiresAt: z.iso.datetime(),
});

export const confirmUploadSchema = z.object({ storageKey: storageKeySchema });

export const uploadSchema = z.object({
  storageKey: z.string(),
  purpose: z.enum(UPLOAD_PURPOSES),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  status: z.enum(UPLOAD_STATUSES),
  failureReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type UploadDto = z.infer<typeof uploadSchema>;

export const FILE_JOB_NAMES = { verifyUpload: 'verify-upload' } as const;

/** What the API puts on the pdf queue to check an upload; the worker validates it again. */
export const fileJobPayloadSchema = z.object({
  uploadId: z.string().min(1),
  institutionId: z.string().min(1),
});
export type FileJobPayload = z.infer<typeof fileJobPayloadSchema>;

/** The type a file really is, from its first bytes; null when it is none of the accepted ones. */
export function sniffMimeType(bytes: Uint8Array): UploadMimeType | null {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  return null;
}
