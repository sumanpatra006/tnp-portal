import type { TenantPrisma } from '@tnp/db';
import {
  matchesAudience,
  type AnnouncementDto,
  type AnnouncementsQuery,
  type Audience,
  type CreateAnnouncementInput,
  type MyAnnouncementDto,
  type Paginated,
  type UpdateAnnouncementInput,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import { addOutbox } from '../../utils/outbox.js';
import type { AuditService } from '../audit/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { toAnnouncement, toMyAnnouncement } from './announcements.dto.js';
import { createAnnouncementsRepository } from './announcements.repository.js';

type Actor = { id: string; institutionId: string | null };

const notFound = () => new AppError('NOT_FOUND', 404, 'Announcement not found.');

/** T&P's announcements to students: who they are for, what students see, and the email fan-out. */
export function createAnnouncementsService(deps: {
  audit: Pick<AuditService, 'record'>;
  settings: Pick<SettingsService, 'departments'>;
  students: Pick<StudentsService, 'audienceUserIds' | 'eligibilityOf'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createAnnouncementsRepository;
  const record = (actor: Actor, action: string, entityId: string, after?: unknown) =>
    deps.audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType: 'Announcement',
      entityId,
      after,
    });

  /** A department that is not this college's is refused, so an audience cannot be empty by typo. */
  const checkDepartments = async (db: TenantPrisma, audience: Audience) => {
    if (!audience.departmentIds?.length) return;
    const known = new Set((await deps.settings.departments(db)).map((d) => d.id));
    if (audience.departmentIds.some((id) => !known.has(id))) {
      const message = 'Choose departments of your college.';
      throw new AppError('VALIDATION_FAILED', 400, message, [
        { path: 'audience.departmentIds', message },
      ]);
    }
  };

  const checkExpiry = (expiresAt: string | null | undefined) => {
    if (expiresAt && new Date(expiresAt) <= now()) {
      const message = 'Choose an expiry in the future.';
      throw new AppError('VALIDATION_FAILED', 400, message, [{ path: 'expiresAt', message }]);
    }
  };

  const load = async (db: TenantPrisma, id: string) => {
    const row = await repo(db).find(id);
    if (!row) throw notFound();
    return row;
  };

  return {
    /**
     * Posts the announcement and tells each student in its audience (in the app, and by email if
     * asked), in one transaction. `recipients` is how many students that is.
     */
    async create(db: TenantPrisma, actor: Actor, input: CreateAnnouncementInput) {
      await checkDepartments(db, input.audience);
      checkExpiry(input.expiresAt);
      const userIds = await deps.students.audienceUserIds(db, input.audience);
      const announcement = await db.$transaction(async (tx) => {
        const created = await repo(tx).create({
          title: input.title,
          body: input.body,
          audience: input.audience,
          emailed: input.sendEmail,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          createdById: actor.id,
        });
        await addOutbox(
          tx,
          userIds.map((userId) => ({
            type: 'ANNOUNCEMENT' as const,
            payload: { announcementId: created.id, userId, email: input.sendEmail },
            dedupeKey: `announcement:${created.id}:${userId}`,
          })),
        );
        await repo(tx).audit(
          record(actor, 'announcement.create', created.id, {
            ...input,
            recipients: userIds.length,
          }),
        );
        return created;
      });
      return { announcement: toAnnouncement(announcement), recipients: userIds.length };
    },

    async list(db: TenantPrisma, query: AnnouncementsQuery): Promise<Paginated<AnnouncementDto>> {
      const rows = await repo(db).list(query);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toAnnouncement),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    async get(db: TenantPrisma, id: string) {
      return toAnnouncement(await load(db, id));
    },

    /** Wording, audience and expiry; students already told are not told again. */
    async update(db: TenantPrisma, actor: Actor, id: string, input: UpdateAnnouncementInput) {
      await load(db, id);
      if (input.audience) await checkDepartments(db, input.audience);
      checkExpiry(input.expiresAt);
      await db.$transaction(async (tx) => {
        await repo(tx).update(id, {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.audience !== undefined ? { audience: input.audience } : {}),
          ...(input.expiresAt !== undefined
            ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
            : {}),
        });
        await repo(tx).audit(record(actor, 'announcement.update', id, input));
      });
      return toAnnouncement(await load(db, id));
    },

    async remove(db: TenantPrisma, actor: Actor, id: string) {
      await load(db, id);
      await db.$transaction(async (tx) => {
        await repo(tx).remove(id);
        await repo(tx).audit(record(actor, 'announcement.delete', id));
      });
    },

    /** The current announcements meant for this student, newest first. */
    async mine(db: TenantPrisma, actor: Actor): Promise<MyAnnouncementDto[]> {
      const student = await deps.students.eligibilityOf(db, actor.id);
      if (!student) throw new AppError('NOT_FOUND', 404, 'Student profile not found.');
      const rows = await repo(db).current(now());
      return rows
        .filter((a) => matchesAudience(a.audience as Audience, student.profile))
        .map(toMyAnnouncement);
    },
  };
}

export type AnnouncementsService = ReturnType<typeof createAnnouncementsService>;
