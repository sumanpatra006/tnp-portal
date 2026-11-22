import { z } from 'zod';
import { idSchema } from './common.js';

/** The pdf-queue job that renders one ResumeFile. */
export const RESUME_JOB_NAME = 'resume';
export const resumeJobPayloadSchema = z.object({
  institutionId: idSchema,
  resumeFileId: idSchema,
});
export type ResumeJobPayload = z.infer<typeof resumeJobPayloadSchema>;

export const resumeQuery = z.object({
  /** A link that downloads the file instead of showing it. */
  download: z.stringbool().optional(),
  /** Render again after a failure. */
  retry: z.stringbool().optional(),
});
export type ResumeQuery = z.infer<typeof resumeQuery>;

export const RESUME_STATES = ['READY', 'RENDERING', 'FAILED'] as const;

export const resumeSchema = z.object({
  status: z.enum(RESUME_STATES),
  /** A signed link, valid for 10 minutes, once READY. */
  url: z.string().nullable(),
  /** The section titles the resume has, in order. */
  sections: z.array(z.string()),
});
export type ResumeDto = z.infer<typeof resumeSchema>;
