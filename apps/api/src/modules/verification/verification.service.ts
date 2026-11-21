import type { ChangeRequest, Prisma, TenantPrisma, VerificationStatus } from '@tnp/db';
import {
  profileCompleteness,
  transition,
  type ChangeRequestDto,
  type CreateChangeRequestInput,
  type VerificationEventName,
  type VerificationQueueQuery,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import {
  createVerificationRepository,
  MovedOnError,
  type ProfileForReview,
} from './verification.repository.js';

type Actor = { id: string; institutionId: string | null };
type Db = TenantPrisma;
/** Stand-in until the notification service exists: who to tell, and what about. */
export type Notify = (n: { userId: string; type: string }) => void;

const notFound = (what: string) => new AppError('NOT_FOUND', 404, `${what} not found.`);
const movedOn = () =>
  new AppError('INVALID_TRANSITION', 409, 'This changed meanwhile. Reload and try again.');

/** The next status for `event`, or a 409 naming why it is not allowed now. */
function step(from: VerificationStatus, event: VerificationEventName) {
  const to = transition(from, event);
  if (!to) {
    throw new AppError(
      'INVALID_TRANSITION',
      409,
      `A profile that is ${from.toLowerCase().replace('_', ' ')} cannot be changed this way.`,
      { from, event },
    );
  }
  return to;
}

function assertComplete(profile: ProfileForReview) {
  const { missing } = profileCompleteness(profile);
  if (missing.length > 0) {
    throw new AppError('PROFILE_INCOMPLETE', 409, 'The profile is not complete yet.', { missing });
  }
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
export const toChangeRequest = (cr: ChangeRequest): ChangeRequestDto => ({
  id: cr.id,
  changes: cr.changes as ChangeRequestDto['changes'],
  reason: cr.reason,
  status: cr.status,
  reviewNote: cr.reviewNote,
  createdAt: cr.createdAt.toISOString(),
  reviewedAt: iso(cr.reviewedAt),
});

/** A locked field's current value in the form the API sends it. */
function current(profile: ProfileForReview, field: keyof CreateChangeRequestInput['changes']) {
  const value = profile[field];
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (field === 'cgpa') return value === null ? null : Number(value);
  return value;
}

/** Change-request values as Prisma stores them. */
function toColumns(changes: Record<string, { to: unknown }>) {
  const data: Record<string, unknown> = {};
  for (const [field, { to }] of Object.entries(changes)) {
    if (field === 'dateOfBirth')
      data[field] = typeof to === 'string' ? new Date(`${to}T00:00:00Z`) : null;
    else if (field === 'cgpa') data[field] = typeof to === 'number' ? to.toFixed(2) : null;
    else data[field] = to;
  }
  return data as Prisma.StudentProfileUncheckedUpdateManyInput;
}

export function createVerificationService(deps: {
  audit: Pick<AuditService, 'record'>;
  settings: Pick<SettingsService, 'institution'>;
  notify: Notify;
}) {
  const repo = createVerificationRepository;
  const record = (
    actor: Actor,
    action: string,
    entityType: string,
    entityId: string,
    before?: unknown,
    after?: unknown,
  ) =>
    deps.audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType,
      entityId,
      before,
      after,
    });

  const profile = async (db: Db, id: string) => {
    const p = await repo(db).profileById(id);
    if (!p) throw notFound('Student');
    return p;
  };

  const verifyOne = async (db: Db, actor: Actor, id: string) => {
    const p = await profile(db, id);
    const to = step(p.verificationStatus, 'VERIFY');
    assertComplete(p);
    if (p.documents.some((d) => d.status === 'REJECTED')) {
      throw new AppError(
        'INVALID_TRANSITION',
        409,
        'A document was rejected. Request changes instead.',
      );
    }
    const from = p.verificationStatus;
    const ok = await repo(db).verify(
      {
        studentId: id,
        from,
        to,
        actorId: actor.id,
        data: { verifiedById: actor.id, verifiedAt: new Date() },
        audit: record(
          actor,
          'student.verify',
          'StudentProfile',
          id,
          { status: from },
          { status: to },
        ),
      },
      (docId) => record(actor, 'document.verify', 'Document', docId),
    );
    if (!ok) throw movedOn();
    deps.notify({ userId: p.userId, type: 'PROFILE_VERIFIED' });
    return { id, verificationStatus: to };
  };

  const reviewDocument = async (
    db: Db,
    actor: Actor,
    studentId: string,
    docId: string,
    rejectionReason: string | null,
  ) => {
    const p = await profile(db, studentId);
    const doc = await repo(db).document(studentId, docId);
    if (!doc || doc.deletedAt) throw notFound('Document');
    if (doc.status !== 'PENDING') {
      throw new AppError('INVALID_TRANSITION', 409, 'This document was already reviewed.');
    }
    const status = rejectionReason ? 'REJECTED' : 'VERIFIED';
    const ok = await repo(db).reviewDocument(
      docId,
      { status, rejectionReason, verifiedById: actor.id },
      record(
        actor,
        rejectionReason ? 'document.reject' : 'document.verify',
        'Document',
        docId,
        { status: doc.status },
        { status, rejectionReason },
      ),
    );
    if (!ok) throw movedOn();
    deps.notify({ userId: p.userId, type: `DOCUMENT_${status}` });
    return { id: docId, status };
  };

  const reviewChangeRequest = async (
    db: Db,
    actor: Actor,
    id: string,
    approve: boolean,
    note: string | undefined,
  ) => {
    const cr = await repo(db).changeRequest(id);
    if (!cr) throw notFound('Change request');
    if (cr.status !== 'PENDING') {
      throw new AppError('INVALID_TRANSITION', 409, 'This change request was already reviewed.');
    }
    const status = approve ? 'APPROVED' : 'REJECTED';
    const from = cr.student.verificationStatus;
    const apply = approve
      ? {
          studentId: cr.studentId,
          from,
          to: step(from, 'APPROVE_CHANGE'),
          actorId: actor.id,
          note: note ?? 'Change request approved.',
          data: {
            ...toColumns(cr.changes as Record<string, { to: unknown }>),
            submittedAt: new Date(),
            verifiedById: null,
            verifiedAt: null,
          },
        }
      : undefined;
    try {
      const ok = await repo(db).reviewChangeRequest(
        id,
        { status, reviewNote: note ?? null, reviewedById: actor.id },
        record(
          actor,
          `change_request.${approve ? 'approve' : 'reject'}`,
          'ChangeRequest',
          id,
          {
            status: 'PENDING',
          },
          { status, changes: cr.changes },
        ),
        apply,
      );
      if (!ok) throw movedOn();
    } catch (err) {
      if (err instanceof MovedOnError) throw movedOn();
      throw err;
    }
    const student = await profile(db, cr.studentId);
    deps.notify({ userId: student.userId, type: `CHANGE_REQUEST_${status}` });
    return { id, status };
  };

  return {
    // ───────── Student ─────────

    /** Submits (or resubmits) the signed-in student's complete profile for verification. */
    async submit(db: Db, actor: Actor) {
      const p = await repo(db).profileByUser(actor.id);
      if (!p) throw notFound('Student profile');
      const from = p.verificationStatus;
      const to = step(from, 'SUBMIT');
      assertComplete(p);
      const ok = await repo(db).move({
        studentId: p.id,
        from,
        to,
        actorId: actor.id,
        data: { submittedAt: new Date(), profileCompleted: true },
      });
      if (!ok) throw movedOn();
      return { verificationStatus: to };
    },

    /** Asks T&P to change locked fields of a verified profile; one request may wait at a time. */
    async requestChange(db: Db, actor: Actor, input: CreateChangeRequestInput) {
      const p = await repo(db).profileByUser(actor.id);
      if (!p) throw notFound('Student profile');
      if (p.verificationStatus !== 'VERIFIED') {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'Only a verified profile needs a change request. Edit the field instead.',
        );
      }
      if (await repo(db).hasPendingChangeRequest(p.id)) {
        throw new AppError('CONFLICT', 409, 'You already have a change request waiting.');
      }
      const { changes } = input;
      if (changes.cgpa != null) {
        const scale = Number((await deps.settings.institution(db)).cgpaScale);
        if (changes.cgpa > scale) {
          throw new AppError(
            'VALIDATION_FAILED',
            400,
            `A grade point is at most ${scale} at your college.`,
          );
        }
      }
      if (
        (changes.activeBacklogs ?? p.activeBacklogs) > (changes.totalBacklogs ?? p.totalBacklogs)
      ) {
        throw new AppError(
          'VALIDATION_FAILED',
          400,
          'Active backlogs cannot be more than total backlogs.',
        );
      }
      const diff = Object.fromEntries(
        (Object.keys(changes) as (keyof typeof changes)[]).map((field) => [
          field,
          { from: current(p, field), to: changes[field] },
        ]),
      );
      return toChangeRequest(
        await repo(db).createChangeRequest({
          studentId: p.id,
          changes: diff,
          reason: input.reason,
        }),
      );
    },

    /** What the student's own profile page shows about review: the comment and their requests. */
    async summary(db: Db, studentId: string, status: VerificationStatus) {
      const [comment, requests] = await Promise.all([
        status === 'CHANGES_REQUESTED' ? repo(db).latestComment(studentId) : null,
        repo(db).changeRequestsOf(studentId),
      ]);
      return {
        reviewComment: comment?.note ?? null,
        changeRequests: requests.map(toChangeRequest),
      };
    },

    // ───────── Staff ─────────

    async queue(db: Db, query: VerificationQueueQuery) {
      const rows = await repo(db).queue(query);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map((r) => ({
          id: r.id,
          regNo: r.regNo,
          name: r.user.name,
          department: r.department,
          graduationYear: r.graduationYear,
          verificationStatus: r.verificationStatus,
          profileCompleted: r.profileCompleted,
          submittedAt: iso(r.submittedAt),
          pendingDocuments: r._count.documents,
          pendingChangeRequests: r._count.changeRequests,
        })),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    verify: verifyOne,

    /** Verifies each student it can; the rest are listed with the reason. */
    async bulkVerify(db: Db, actor: Actor, studentIds: string[]) {
      const verified: string[] = [];
      const skipped: { id: string; reason: string }[] = [];
      for (const id of new Set(studentIds)) {
        try {
          await verifyOne(db, actor, id);
          verified.push(id);
        } catch (err) {
          if (!(err instanceof AppError)) throw err;
          skipped.push({ id, reason: err.message });
        }
      }
      return { verified, skipped };
    },

    async requestChanges(db: Db, actor: Actor, id: string, comment: string) {
      const p = await profile(db, id);
      const from = p.verificationStatus;
      const to = step(from, 'REQUEST_CHANGES');
      const ok = await repo(db).move({
        studentId: id,
        from,
        to,
        actorId: actor.id,
        note: comment,
        audit: record(
          actor,
          'student.request_changes',
          'StudentProfile',
          id,
          { status: from },
          {
            status: to,
            comment,
          },
        ),
      });
      if (!ok) throw movedOn();
      deps.notify({ userId: p.userId, type: 'PROFILE_CHANGES_REQUESTED' });
      return { id, verificationStatus: to };
    },

    verifyDocument: (db: Db, actor: Actor, studentId: string, docId: string) =>
      reviewDocument(db, actor, studentId, docId, null),
    rejectDocument: (db: Db, actor: Actor, studentId: string, docId: string, reason: string) =>
      reviewDocument(db, actor, studentId, docId, reason),

    async changeRequests(
      db: Db,
      query: { status: 'PENDING' | 'APPROVED' | 'REJECTED'; cursor?: string; limit: number },
    ) {
      const rows = await repo(db).changeRequestQueue(query.status, query.cursor, query.limit);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map((cr) => ({
          ...toChangeRequest(cr),
          student: {
            id: cr.student.id,
            regNo: cr.student.regNo,
            name: cr.student.user.name,
            departmentCode: cr.student.department.code,
          },
        })),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    approveChangeRequest: (db: Db, actor: Actor, id: string, note?: string) =>
      reviewChangeRequest(db, actor, id, true, note),
    rejectChangeRequest: (db: Db, actor: Actor, id: string, note?: string) =>
      reviewChangeRequest(db, actor, id, false, note),
  };
}

export type VerificationService = ReturnType<typeof createVerificationService>;
