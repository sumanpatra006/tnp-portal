import type { TenantPrisma } from '@tnp/db';
import {
  RESUME_JOB_NAME,
  resumeHash,
  toResumeData,
  type ResumeDto,
  type ResumeQuery,
} from '@tnp/shared';
import type { ResumeQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createResumeRepository } from './resume.repository.js';

type Actor = Parameters<StudentsService['get']>[1];

const fileName = (name: string) =>
  `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'resume'}-resume.pdf`;

/**
 * The student's resume, built from their profile. A PDF is rendered by the worker once per
 * version of the data and reused until the profile changes.
 */
export function createResumeService(deps: {
  storage: Pick<Storage, 'viewUrl' | 'downloadUrl'>;
  resumeQueue: ResumeQueue;
  settings: Pick<SettingsService, 'institution'>;
  students: Pick<StudentsService, 'get'>;
}) {
  return {
    async get(db: TenantPrisma, actor: Actor, query: ResumeQuery): Promise<ResumeDto> {
      const [profile, institution] = await Promise.all([
        deps.students.get(db, actor),
        deps.settings.institution(db),
      ]);
      const data = toResumeData({
        ...profile,
        institution: { name: institution.name, cgpaScale: institution.cgpaScale },
      });
      const sections = data.sections.map((s) => s.title);
      const repo = createResumeRepository(db);
      let row = await repo.findOrCreate(profile.id, await resumeHash(data), data);

      if (row.status === 'READY' && row.storageKey) {
        const url = query.download
          ? await deps.storage.downloadUrl(row.storageKey, fileName(profile.name))
          : await deps.storage.viewUrl(row.storageKey, 'application/pdf');
        return { status: 'READY', url, sections };
      }
      if (row.status === 'FAILED') {
        if (!query.retry) return { status: 'FAILED', url: null, sections };
        row = await repo.retry(row.id);
      }
      // One job per try: polling while it renders adds nothing new.
      await deps.resumeQueue.add(
        RESUME_JOB_NAME,
        { institutionId: row.institutionId, resumeFileId: row.id },
        `resume-${row.id}-${row.updatedAt.getTime()}`,
      );
      return { status: 'RENDERING', url: null, sections };
    },
  };
}

export type ResumeService = ReturnType<typeof createResumeService>;
