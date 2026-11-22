import { RESUME_JOB_NAME } from '@tnp/shared';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import type { Storage } from '../storage.js';
import { createFileProcessor } from './files.js';
import { createResumeProcessor } from './resume.js';

/** The pdf queue carries upload checks and resume renders; each goes to its own processor. */
export function createPdfProcessor(deps: { storage: Storage; logger: Logger }) {
  const files = createFileProcessor(deps);
  const resume = createResumeProcessor(deps);
  return (job: Job) => (job.name === RESUME_JOB_NAME ? resume(job) : files(job));
}
