import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { forTenant } from '@tnp/db';
import { resumeJobPayloadSchema, type ResumeData } from '@tnp/shared';
import { registerResumeFonts, renderResume } from '@tnp/ui/resume';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import type { Storage } from '../storage.js';

/** The CMU Serif files that ship with @tnp/ui. */
export const RESUME_FONTS_DIR = `${dirname(
  createRequire(import.meta.url).resolve('@tnp/ui/package.json'),
)}/src/resume/fonts`;

/**
 * Renders a PENDING resume file to PDF, stores it and marks it READY. A file that is gone or
 * already rendered is skipped, so a repeated job does nothing. After the last retry fails the
 * file is marked FAILED and the student can ask again.
 */
export function createResumeProcessor(deps: { storage: Pick<Storage, 'put'>; logger: Logger }) {
  registerResumeFonts(RESUME_FONTS_DIR);
  return async (job: Job) => {
    const { institutionId, resumeFileId: id } = resumeJobPayloadSchema.parse(job.data);
    const db = forTenant(institutionId);
    const file = await db.resumeFile.findFirst({ where: { id } });
    if (!file || file.status !== 'PENDING') return;

    const started = performance.now();
    try {
      // Written by the API from toResumeData, so it has the ResumeData shape.
      const pdf = await renderResume(file.data as ResumeData);
      const storageKey = `${institutionId}/resume/${id}`;
      await deps.storage.put(storageKey, pdf, 'application/pdf');
      const renderMs = Math.round(performance.now() - started);
      await db.resumeFile.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'READY', storageKey, renderMs },
      });
      deps.logger.info({ resumeFileId: id, renderMs }, 'resume rendered');
    } catch (err) {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await db.resumeFile.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
      }
      throw err;
    }
  };
}
