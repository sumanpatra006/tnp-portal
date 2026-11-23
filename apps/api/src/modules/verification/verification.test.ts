import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { StudentProfileDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createVerificationRepository } from './verification.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const departments = new Map<string, string>();

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const dept = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'Computer Science' },
    });
    departments.set(college.id, dept.id);
  }
});

type College = { id: string; slug: string };

async function signedIn(college: College, role: 'STUDENT' | 'TNP_STAFF' | 'RECRUITER') {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/** A signed-in student whose profile meets every requirement, in `status`. */
async function completeStudent(
  college: College,
  status: 'DRAFT' | 'SUBMITTED' | 'VERIFIED' | 'CHANGES_REQUESTED' = 'DRAFT',
  docStatus: 'PENDING' | 'REJECTED' = 'PENDING',
) {
  const s = await signedIn(college, 'STUDENT');
  const institutionId = college.id;
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId,
      userId: s.user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: departments.get(college.id) ?? '',
      graduationYear: 2027,
      cgpa: '8.20',
      photoKey: `${institutionId}/profile-photo/c${randomUUID().slice(0, 12)}`,
      verificationStatus: status,
      submittedAt: status === 'DRAFT' ? null : new Date(),
      academics: {
        create: [
          {
            institutionId,
            level: 'TENTH',
            scoreType: 'PERCENTAGE',
            score: '90',
            passingYear: 2021,
          },
          {
            institutionId,
            level: 'TWELFTH',
            scoreType: 'PERCENTAGE',
            score: '85',
            passingYear: 2023,
          },
          {
            institutionId,
            level: 'UG_SEMESTER',
            semester: 1,
            scoreType: 'SGPA',
            score: '8.2',
            passingYear: 2024,
          },
        ],
      },
      documents: {
        create: (['TENTH_MARKSHEET', 'TWELFTH_MARKSHEET'] as const).map((type, i) => ({
          institutionId,
          type,
          storageKey: `${institutionId}/student-document/c${randomUUID().slice(0, 12)}`,
          fileName: `${type}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: 100,
          status: i === 1 ? docStatus : 'PENDING',
        })),
      },
    },
    include: { documents: true },
  });
  return { ...s, profile };
}

const staffOf = (college: College) => signedIn(college, 'TNP_STAFF');
const status = (id: string) =>
  unscopedPrisma.studentProfile
    .findUniqueOrThrow({ where: { id } })
    .then((p) => p.verificationStatus);
const auditActions = async (entityId: string) =>
  (
    await unscopedPrisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' } })
  ).map((a) => a.action);

describe('the full flow', () => {
  it('submit → request changes → resubmit → verify, with history and audit', async () => {
    const student = await completeStudent(collegeA);
    const { browser: staff } = await staffOf(collegeA);
    const id = student.profile.id;

    let res = await student.browser.send('post', '/api/v1/me/profile/submit');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verificationStatus: 'SUBMITTED' });

    res = await staff.send('post', `/api/v1/students/${id}/request-changes`, {
      comment: 'Upload a clearer 12th marksheet.',
    });
    expect(res.body).toMatchObject({ verificationStatus: 'CHANGES_REQUESTED' });
    const page = (await student.browser.send('get', '/api/v1/me/profile')).body as {
      profile: StudentProfileDto;
    };
    expect(page.profile.reviewComment).toBe('Upload a clearer 12th marksheet.');

    expect((await student.browser.send('post', '/api/v1/me/profile/submit')).status).toBe(200);
    res = await staff.send('post', `/api/v1/students/${id}/verify`);
    expect(res.status).toBe(200);
    expect(await status(id)).toBe('VERIFIED');

    // Verifying the profile verified its documents too.
    const docs = await unscopedPrisma.document.findMany({ where: { studentId: id } });
    expect(docs.every((d) => d.status === 'VERIFIED')).toBe(true);

    const events = await unscopedPrisma.verificationEvent.findMany({
      where: { studentId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => `${e.fromStatus}>${e.toStatus}`)).toEqual([
      'DRAFT>SUBMITTED',
      'SUBMITTED>CHANGES_REQUESTED',
      'CHANGES_REQUESTED>SUBMITTED',
      'SUBMITTED>VERIFIED',
    ]);
    expect(await auditActions(id)).toEqual(['student.request_changes', 'student.verify']);

    // The student is told of each outcome through the outbox, in the same transaction.
    const outbox = await unscopedPrisma.outboxEvent.findMany({
      where: {
        institutionId: collegeA.id,
        type: { in: ['PROFILE_VERIFIED', 'PROFILE_CHANGES_REQUESTED'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    const mine = outbox.filter((e) => (e.payload as { userId: string }).userId === student.user.id);
    expect(mine.map((e) => e.type)).toEqual(['PROFILE_CHANGES_REQUESTED', 'PROFILE_VERIFIED']);
  });
});

describe('forbidden transitions', () => {
  it('refuses to submit an incomplete profile and names what is missing', async () => {
    const s = await completeStudent(collegeA);
    await unscopedPrisma.studentProfile.update({
      where: { id: s.profile.id },
      data: { cgpa: null },
    });
    const res = await s.browser.send('post', '/api/v1/me/profile/submit');
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('PROFILE_INCOMPLETE');
    expect((res.body as { error: { details: unknown } }).error.details).toEqual({
      missing: ['CGPA'],
    });
  });

  it.each([
    ['submit a submitted profile', 'SUBMITTED', 'student', 'submit'],
    ['submit a verified profile', 'VERIFIED', 'student', 'submit'],
    ['verify a draft', 'DRAFT', 'staff', 'verify'],
    ['verify a profile sent back', 'CHANGES_REQUESTED', 'staff', 'verify'],
    ['verify it twice', 'VERIFIED', 'staff', 'verify'],
    ['send back a draft', 'DRAFT', 'staff', 'request-changes'],
    ['send back a verified profile', 'VERIFIED', 'staff', 'request-changes'],
  ] as const)('cannot %s', async (_label, from, who, action) => {
    const s = await completeStudent(collegeA, from);
    const { browser: staff } = await staffOf(collegeA);
    const res =
      who === 'student'
        ? await s.browser.send('post', '/api/v1/me/profile/submit')
        : await staff.send(
            'post',
            `/api/v1/students/${s.profile.id}/${action}`,
            action === 'request-changes' ? { comment: 'x' } : undefined,
          );
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('INVALID_TRANSITION');
    expect(await status(s.profile.id)).toBe(from);
  });

  it('will not verify a profile with a rejected document', async () => {
    const s = await completeStudent(collegeA, 'SUBMITTED', 'REJECTED');
    const { browser: staff } = await staffOf(collegeA);
    const res = await staff.send('post', `/api/v1/students/${s.profile.id}/verify`);
    expect(res.status).toBe(409);
    expect(await status(s.profile.id)).toBe('SUBMITTED');
  });

  it('keeps students, recruiters and other colleges out of staff actions', async () => {
    const s = await completeStudent(collegeA, 'SUBMITTED');
    const path = `/api/v1/students/${s.profile.id}/verify`;
    expect((await s.browser.send('post', path)).status).toBe(403);
    expect((await (await signedIn(collegeA, 'RECRUITER')).browser.send('post', path)).status).toBe(
      403,
    );
    expect((await (await staffOf(collegeB)).browser.send('post', path)).status).toBe(404);
    expect(await status(s.profile.id)).toBe('SUBMITTED');
  });
});

describe('documents', () => {
  it('verifies or rejects a pending document once, with the reason shown to the student', async () => {
    const s = await completeStudent(collegeA, 'SUBMITTED');
    const { browser: staff } = await staffOf(collegeA);
    const [tenth, twelfth] = s.profile.documents;
    const base = `/api/v1/students/${s.profile.id}/documents`;

    expect((await staff.send('post', `${base}/${tenth?.id}/verify`)).body).toEqual({
      id: tenth?.id,
      status: 'VERIFIED',
    });
    expect((await staff.send('post', `${base}/${twelfth?.id}/reject`, {})).status).toBe(400);
    const res = await staff.send('post', `${base}/${twelfth?.id}/reject`, {
      reason: 'The scan is cut off.',
    });
    expect(res.body).toMatchObject({ status: 'REJECTED' });
    expect((await staff.send('post', `${base}/${tenth?.id}/reject`, { reason: 'x' })).status).toBe(
      409,
    );

    const page = (await s.browser.send('get', '/api/v1/me/profile')).body as {
      profile: StudentProfileDto;
    };
    expect(page.profile.documents.find((d) => d.id === twelfth?.id)?.rejectionReason).toBe(
      'The scan is cut off.',
    );
    expect(await auditActions(twelfth?.id ?? '')).toEqual(['document.reject']);
  });

  it("does not reach another student's document through the wrong student id", async () => {
    const owner = await completeStudent(collegeA, 'SUBMITTED');
    const other = await completeStudent(collegeA, 'SUBMITTED');
    const { browser: staff } = await staffOf(collegeA);
    const res = await staff.send(
      'post',
      `/api/v1/students/${other.profile.id}/documents/${owner.profile.documents[0]?.id}/verify`,
    );
    expect(res.status).toBe(404);
  });
});

describe('bulk verify', () => {
  it('verifies what it can and says why it skipped the rest', async () => {
    const ok = [
      await completeStudent(collegeA, 'SUBMITTED'),
      await completeStudent(collegeA, 'SUBMITTED'),
    ];
    const draft = await completeStudent(collegeA, 'DRAFT');
    const foreign = await completeStudent(collegeB, 'SUBMITTED');
    const { browser: staff } = await staffOf(collegeA);

    const res = await staff.send('post', '/api/v1/students/verify/bulk', {
      studentIds: [...ok.map((s) => s.profile.id), draft.profile.id, foreign.profile.id],
    });
    expect(res.status).toBe(200);
    const body = res.body as { verified: string[]; skipped: { id: string }[] };
    expect(body.verified.sort()).toEqual(ok.map((s) => s.profile.id).sort());
    expect(body.skipped.map((s) => s.id)).toEqual([draft.profile.id, foreign.profile.id]);
    expect(await status(foreign.profile.id)).toBe('SUBMITTED');
  });
});

describe('change requests', () => {
  it('applies an approved change and sends the profile back for checking', async () => {
    const s = await completeStudent(collegeA, 'VERIFIED');
    const { browser: staff } = await staffOf(collegeA);

    let res = await s.browser.send('post', '/api/v1/me/change-requests', {
      changes: { cgpa: 8.45 },
      reason: 'Revaluation result.',
    });
    expect(res.status).toBe(201);
    const cr = (res.body as { changeRequest: { id: string; changes: unknown } }).changeRequest;
    expect(cr.changes).toEqual({ cgpa: { from: 8.2, to: 8.45 } });

    // One request waits at a time.
    res = await s.browser.send('post', '/api/v1/me/change-requests', {
      changes: { gapYears: 1 },
      reason: 'Another.',
    });
    expect(res.status).toBe(409);

    const queue = await staff.send('get', '/api/v1/verification/change-requests');
    expect((queue.body as { data: { id: string }[] }).data.map((r) => r.id)).toContain(cr.id);

    res = await staff.send('post', `/api/v1/change-requests/${cr.id}/approve`, {});
    expect(res.status).toBe(200);
    const profile = await unscopedPrisma.studentProfile.findUniqueOrThrow({
      where: { id: s.profile.id },
    });
    expect(profile.cgpa?.toString()).toBe('8.45');
    expect(profile.verificationStatus).toBe('SUBMITTED');
    expect(profile.verifiedAt).toBeNull();
    expect((await staff.send('post', `/api/v1/change-requests/${cr.id}/reject`, {})).status).toBe(
      409,
    );
    expect(await auditActions(cr.id)).toEqual(['change_request.approve']);
  });

  it('leaves the profile alone when a change is rejected', async () => {
    const s = await completeStudent(collegeA, 'VERIFIED');
    const { browser: staff } = await staffOf(collegeA);
    const res = await s.browser.send('post', '/api/v1/me/change-requests', {
      changes: { gender: 'FEMALE' },
      reason: 'Entered wrongly.',
    });
    const { id } = (res.body as { changeRequest: { id: string } }).changeRequest;
    await staff.send('post', `/api/v1/change-requests/${id}/reject`, {
      note: 'Matches the ID card.',
    });

    const page = (await s.browser.send('get', '/api/v1/me/profile')).body as {
      profile: StudentProfileDto;
    };
    expect(page.profile.verificationStatus).toBe('VERIFIED');
    expect(page.profile.gender).toBeNull();
    expect(page.profile.changeRequests[0]).toMatchObject({
      status: 'REJECTED',
      reviewNote: 'Matches the ID card.',
    });
  });

  it('is only for verified profiles and locked fields', async () => {
    const s = await completeStudent(collegeA, 'SUBMITTED');
    let res = await s.browser.send('post', '/api/v1/me/change-requests', {
      changes: { cgpa: 9 },
      reason: 'x',
    });
    expect(res.status).toBe(409);
    res = await s.browser.send('post', '/api/v1/me/change-requests', {
      changes: { skills: ['Go'] },
      reason: 'x',
    });
    expect(res.status).toBe(400);
  });
});

describe('queue', () => {
  it('lists submitted profiles oldest first, filtered, with pending counts', async () => {
    // A batch no other test uses, so other tests' profiles stay out of these pages.
    const batch = 2031;
    const older = await completeStudent(collegeB, 'SUBMITTED');
    const newer = await completeStudent(collegeB, 'SUBMITTED');
    const draft = await completeStudent(collegeB, 'DRAFT');
    for (const [s, submittedAt] of [
      [older, new Date('2026-01-01')],
      [newer, new Date('2026-02-01')],
      [draft, null],
    ] as const) {
      await unscopedPrisma.studentProfile.update({
        where: { id: s.profile.id },
        data: { graduationYear: batch, submittedAt },
      });
    }
    const { browser: staff } = await staffOf(collegeB);
    const filters = `departmentId=${departments.get(collegeB.id)}&graduationYear=${batch}`;

    const res = await staff.send('get', `/api/v1/verification/queue?${filters}&limit=1`);
    const first = res.body as {
      data: { id: string; pendingDocuments: number }[];
      nextCursor: string;
    };
    expect(first.data).toEqual([
      expect.objectContaining({ id: older.profile.id, pendingDocuments: 2 }),
    ]);
    const second = await staff.send(
      'get',
      `/api/v1/verification/queue?${filters}&limit=1&cursor=${first.nextCursor}`,
    );
    expect(second.body).toEqual({
      data: [expect.objectContaining({ id: newer.profile.id })],
      nextCursor: null,
    });

    const drafts = await staff.send('get', `/api/v1/verification/queue?${filters}&status=DRAFT`);
    expect((drafts.body as { data: { id: string }[] }).data.map((r) => r.id)).toEqual([
      draft.profile.id,
    ]);
  });

  it('shows staff a student profile, but not one from another college', async () => {
    const s = await completeStudent(collegeA, 'SUBMITTED');
    expect(
      (await (await staffOf(collegeA)).browser.send('get', `/api/v1/students/${s.profile.id}`))
        .status,
    ).toBe(200);
    expect(
      (await (await staffOf(collegeB)).browser.send('get', `/api/v1/students/${s.profile.id}`))
        .status,
    ).toBe(404);
    expect((await s.browser.send('get', `/api/v1/students/${s.profile.id}`)).status).toBe(403);
  });
});

describe('verification repository', () => {
  it('is tenant-isolated', () =>
    expectTenantIsolation((db) => ({
      create: async () => {
        const dept = await db.department.create({
          data: { code: 'IT', name: 'IT' } as Prisma.DepartmentUncheckedCreateInput,
        });
        const user = await db.user.create({
          data: { email: `${randomUUID()}@example.test`, name: 'S', role: 'STUDENT' },
        });
        const profile = await db.studentProfile.create({
          data: {
            userId: user.id,
            regNo: 'IT-1',
            departmentId: dept.id,
            graduationYear: 2027,
          } as Prisma.StudentProfileUncheckedCreateInput,
        });
        return createVerificationRepository(db).createChangeRequest({
          studentId: profile.id,
          changes: { cgpa: { from: null, to: 8 } },
          reason: 'r',
        });
      },
      read: (id) => db.changeRequest.findFirst({ where: { id } }),
      update: (id) => db.changeRequest.update({ where: { id }, data: { reason: 'changed' } }),
      remove: (id) => db.changeRequest.delete({ where: { id } }),
    })));
});
