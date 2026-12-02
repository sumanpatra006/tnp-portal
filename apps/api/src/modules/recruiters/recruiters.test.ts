import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type {
  DriveApplicantsDto,
  ExportJobDto,
  OfferSubmissionDto,
  RecruiterDriveDto,
  UserSummary,
} from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createRecruitersRepository } from './recruiters.repository.js';

const { app, mailTo, exportJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

type College = { id: string; slug: string };
const ids = { dept: new Map<string, string>(), company: new Map<string, string>() };
const HOUR = 3_600_000;
const LPA = 100_000_000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'CSE' },
    });
    ids.dept.set(college.id, d.id);
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Recruiter Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

/** A signed-in T&P officer (offer:manage, drive:manage). */
async function officer(college: College) {
  const user = await makeUser(college.id, { role: 'TNP_OFFICER', twoFactor: true });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/** A signed-in company user of `companyId`. */
async function recruiter(college: College, companyId: string) {
  const user = await makeUser(college.id, { role: 'RECRUITER' });
  await unscopedPrisma.user.update({ where: { id: user.id }, data: { companyId } });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/** A company of its own, so one test's recruiters are not another's. */
async function company(college: College, name = `Co ${randomUUID().slice(0, 8)}`) {
  const row = await unscopedPrisma.company.create({
    data: { institutionId: college.id, name, createdById: 'seed' },
  });
  return row.id;
}

/** A drive in progress with one round and `n` applicants, each with a frozen résumé. */
async function drive(college: College, companyId: string, n = 2) {
  const d = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId,
      title: `Recruiter drive ${randomUUID().slice(0, 6)}`,
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status: 'IN_PROGRESS',
      createdById: 'seed',
      jobProfiles: { create: [{ institutionId: college.id, title: 'Engineer' }] },
      rounds: {
        create: [
          {
            institutionId: college.id,
            sequence: 1,
            name: 'Interview',
            type: 'TECHNICAL' as const,
            isFinal: true,
          },
        ],
      },
    },
    include: { jobProfiles: true, rounds: true },
  });

  const applications: { id: string; name: string; regNo: string }[] = [];
  for (let i = 0; i < n; i++) {
    const user = await makeUser(college.id, { role: 'STUDENT' });
    const name = `Applicant ${randomUUID().slice(0, 6)}`;
    await unscopedPrisma.user.update({ where: { id: user.id }, data: { name } });
    const regNo = `RC-${randomUUID().slice(0, 8)}`;
    const profile = await unscopedPrisma.studentProfile.create({
      data: {
        institutionId: college.id,
        userId: user.id,
        regNo,
        departmentId: ids.dept.get(college.id) ?? '',
        graduationYear: 2027,
        cgpa: '8.00',
      },
    });
    const application = await unscopedPrisma.application.create({
      data: {
        institutionId: college.id,
        studentId: profile.id,
        driveId: d.id,
        jobProfileId: d.jobProfiles[0]?.id ?? '',
      },
    });
    const resume = await unscopedPrisma.resumeFile.create({
      data: {
        institutionId: college.id,
        studentId: profile.id,
        dataHash: randomUUID(),
        data: { name },
        status: 'READY',
        storageKey: `${college.id}/resume/${randomUUID()}`,
      },
    });
    await unscopedPrisma.resumeSnapshot.create({
      data: {
        institutionId: college.id,
        applicationId: application.id,
        profileData: { name },
        resumeFileId: resume.id,
      },
    });
    applications.push({ id: application.id, name, regNo });
  }
  return { id: d.id, roundId: d.rounds[0]?.id ?? '', applications };
}

/** A checked OFFER_LETTER upload belonging to `userId`, as the file routes would leave it. */
async function letter(college: College, userId: string) {
  const id = `c${randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const storageKey = `${college.id}/offer-letter/${id}`;
  await unscopedPrisma.upload.create({
    data: {
      id,
      institutionId: college.id,
      storageKey,
      purpose: 'OFFER_LETTER',
      fileName: 'offer.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      status: 'READY',
      createdById: userId,
    },
  });
  return storageKey;
}

const assign = (browser: Browser, driveId: string, userIds: string[]) =>
  browser.send('put', `/api/v1/drives/${driveId}/recruiters`, { userIds });

const users = (res: { body: unknown }) => (res.body as { data: UserSummary[] }).data;
const drives = (res: { body: unknown }) => (res.body as { data: RecruiterDriveDto[] }).data;
const submission = (res: { body: unknown }) =>
  (res.body as { submission: OfferSubmissionDto }).submission;

describe('recruiter portal', () => {
  it('invites a company user, who sees nothing until a drive is assigned', async () => {
    const { browser, user: actor } = await officer(collegeA);
    const companyId = await company(collegeA);
    const email = `hr.${randomUUID()}@example.test`;

    const invited = await browser.send('post', `/api/v1/companies/${companyId}/recruiters`, {
      email,
      name: 'Company HR',
    });
    expect(invited.status).toBe(201);
    const invitedUser = (invited.body as { user: UserSummary }).user;
    expect(invitedUser).toMatchObject({ role: 'RECRUITER', status: 'INVITED' });
    const stored = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: invitedUser.id } });
    expect(stored.companyId).toBe(companyId);
    expect(stored.passwordHash).toBeNull();
    await expect.poll(() => mailTo(email)).toBeTruthy();
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'recruiter.invite', entityId: invitedUser.id, actorId: actor.id },
      }),
    ).toBe(1);

    // The same email cannot be invited twice.
    const again = await browser.send('post', `/api/v1/companies/${companyId}/recruiters`, {
      email,
      name: 'Company HR',
    });
    expect(again.status).toBe(409);

    // The company's users are listed for T&P.
    const listed = await browser.send('get', `/api/v1/companies/${companyId}/recruiters`);
    expect(users(listed).map((u) => u.id)).toEqual([invitedUser.id]);

    // A recruiter with no assignment sees no drives, and cannot open one by its id.
    const d = await drive(collegeA, companyId, 1);
    const hr = await recruiter(collegeA, companyId);
    expect(drives(await hr.browser.send('get', '/api/v1/recruiter/drives'))).toEqual([]);
    expect((await hr.browser.send('get', `/api/v1/recruiter/drives/${d.id}`)).status).toBe(404);
    expect(
      (await hr.browser.send('get', `/api/v1/recruiter/drives/${d.id}/applications`)).status,
    ).toBe(404);
    const first = d.applications[0]?.id ?? '';
    expect(
      (await hr.browser.send('get', `/api/v1/recruiter/applications/${first}/resume`)).status,
    ).toBe(404);
  });

  it('shows an assigned drive, its applicants and their frozen résumés', async () => {
    const tnp = await officer(collegeA);
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 2);
    const hr = await recruiter(collegeA, companyId);

    const assigned = await assign(tnp.browser, d.id, [hr.user.id]);
    expect(assigned.status).toBe(200);
    expect(users(assigned).map((u) => u.id)).toEqual([hr.user.id]);
    expect(users(await tnp.browser.send('get', `/api/v1/drives/${d.id}/recruiters`))).toHaveLength(
      1,
    );

    const mine = drives(await hr.browser.send('get', '/api/v1/recruiter/drives'));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: d.id, status: 'IN_PROGRESS', applicantCount: 2 });
    expect(mine[0]?.rounds.map((r) => r.name)).toEqual(['Interview']);

    const applicants = (
      await hr.browser.send('get', `/api/v1/recruiter/drives/${d.id}/applications`)
    ).body as DriveApplicantsDto;
    expect(applicants.total).toBe(2);
    expect(applicants.data.map((a) => a.student.regNo).sort()).toEqual(
      d.applications.map((a) => a.regNo).sort(),
    );

    const resume = await hr.browser.send(
      'get',
      `/api/v1/recruiter/applications/${d.applications[0]?.id}/resume`,
    );
    expect(resume.status).toBe(200);
    expect((resume.body as { url: string }).url).toContain('storage.test');
    // Handing a résumé to the company is a data release, so it is in the audit log.
    expect(
      await unscopedPrisma.auditLog.count({
        where: {
          action: 'recruiter.resume_view',
          entityId: d.applications[0]?.id,
          actorId: hr.user.id,
        },
      }),
    ).toBe(1);

    // Taking the assignment away closes the door again.
    expect(users(await assign(tnp.browser, d.id, [])).length).toBe(0);
    expect((await hr.browser.send('get', `/api/v1/recruiter/drives/${d.id}`)).status).toBe(404);
  });

  it('keeps a recruiter out of another company’s and another college’s drives', async () => {
    const tnp = await officer(collegeA);
    const ours = await company(collegeA);
    const theirs = await company(collegeA);
    const ourDrive = await drive(collegeA, ours, 1);
    const theirDrive = await drive(collegeA, theirs, 1);
    const hr = await recruiter(collegeA, ours);
    await assign(tnp.browser, ourDrive.id, [hr.user.id]);

    // Another company's drive, its applicants and its applicants' résumés: all missing.
    const other = theirDrive.applications[0]?.id ?? '';
    for (const path of [
      `/api/v1/recruiter/drives/${theirDrive.id}`,
      `/api/v1/recruiter/drives/${theirDrive.id}/applications`,
      `/api/v1/recruiter/applications/${other}/resume`,
    ]) {
      const res = await hr.browser.send('get', path);
      expect(res.status).toBe(404);
      expect(errorCode(res)).toBe('NOT_FOUND');
    }
    expect(
      (await hr.browser.send('post', `/api/v1/recruiter/applications/${other}/offer`, {})).status,
    ).toBe(404);
    expect(
      (
        await hr.browser.send('post', `/api/v1/recruiter/rounds/${theirDrive.roundId}/results`, {
          applicationIds: [other],
          outcome: 'QUALIFIED',
        })
      ).status,
    ).toBe(404);

    // Another college's drive is just as unreachable, and T&P there cannot assign our user.
    const elsewhere = await drive(collegeB, ids.company.get(collegeB.id) ?? '', 1);
    expect((await hr.browser.send('get', `/api/v1/recruiter/drives/${elsewhere.id}`)).status).toBe(
      404,
    );
    const theirTnp = await officer(collegeB);
    expect((await assign(theirTnp.browser, ourDrive.id, [hr.user.id])).status).toBe(404);

    // A user who is not a recruiter of the drive's company cannot be assigned to it.
    const outsider = await recruiter(collegeA, theirs);
    const refused = await assign(tnp.browser, ourDrive.id, [outsider.user.id]);
    expect(refused.status).toBe(400);
    expect(errorCode(refused)).toBe('VALIDATION_FAILED');
  });

  it('records round results for its own drive, under the same rules as T&P', async () => {
    const tnp = await officer(collegeA);
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 2);
    const hr = await recruiter(collegeA, companyId);
    await assign(tnp.browser, d.id, [hr.user.id]);
    const [a, b] = d.applications.map((x) => x.id) as [string, string];

    const res = await hr.browser.send('post', `/api/v1/recruiter/rounds/${d.roundId}/results`, {
      applicationIds: [a, b],
      outcome: 'QUALIFIED',
    });
    expect(res.status).toBe(200);
    expect((res.body as { recorded: string[] }).recorded.sort()).toEqual([a, b].sort());
    const after = await unscopedPrisma.application.findUniqueOrThrow({ where: { id: a } });
    expect(after.status).toBe('SELECTED');
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'round.results', entityId: d.roundId, actorId: hr.user.id },
      }),
    ).toBe(1);
  });

  it('sends offer paperwork that reaches the student only once T&P approves it', async () => {
    const tnp = await officer(collegeA);
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 1);
    const hr = await recruiter(collegeA, companyId);
    await assign(tnp.browser, d.id, [hr.user.id]);
    const applicationId = d.applications[0]?.id ?? '';
    const submit = (body: object) =>
      hr.browser.send('post', `/api/v1/recruiter/applications/${applicationId}/offer`, body);

    // Not selected yet.
    expect((await submit({})).status).toBe(409);
    await hr.browser.send('post', `/api/v1/recruiter/rounds/${d.roundId}/results`, {
      applicationIds: [applicationId],
      outcome: 'QUALIFIED',
    });

    // Nothing in the paperwork is required.
    const bare = await submit({});
    expect(bare.status).toBe(201);
    expect(submission(bare)).toMatchObject({
      status: 'PENDING',
      ctcPaise: null,
      stipendPaise: null,
      hasLetter: false,
      offerId: null,
    });
    // No offer exists yet, so the student has nothing to answer.
    expect(await unscopedPrisma.offer.count({ where: { applicationId } })).toBe(0);

    // Another company user's upload is not theirs to attach.
    const foreign = await letter(collegeA, tnp.user.id);
    expect(errorCode(await submit({ offerLetterKey: foreign }))).toBe('FILE_INVALID');

    // Sending it again replaces what T&P will see.
    const withLetter = await submit({
      ctcPaise: 9 * LPA,
      offerLetterKey: await letter(collegeA, hr.user.id),
      note: 'Joining in July.',
    });
    expect(submission(withLetter)).toMatchObject({
      id: submission(bare).id,
      status: 'PENDING',
      ctcPaise: 9 * LPA,
      hasLetter: true,
      note: 'Joining in July.',
    });

    // T&P sees it in the review queue and issues the offer from it.
    const queue = (
      await tnp.browser.send('get', `/api/v1/offer-submissions?driveId=${d.id}&status=PENDING`)
    ).body as { data: OfferSubmissionDto[] };
    expect(queue.data.map((s) => s.id)).toEqual([submission(bare).id]);

    const approved = await tnp.browser.send(
      'post',
      `/api/v1/offer-submissions/${submission(bare).id}/approve`,
      { acceptBy: inHours(48) },
    );
    expect(approved.status).toBe(200);
    expect(submission(approved).status).toBe('APPROVED');
    const offer = await unscopedPrisma.offer.findUniqueOrThrow({ where: { applicationId } });
    expect(Number(offer.ctcPaise)).toBe(9 * LPA);
    expect(offer.offerLetterKey).not.toBeNull();
    expect(submission(approved).offerId).toBe(offer.id);

    // Answered once and for all.
    const twice = await tnp.browser.send(
      'post',
      `/api/v1/offer-submissions/${submission(bare).id}/approve`,
      { acceptBy: inHours(48) },
    );
    expect(twice.status).toBe(409);
    expect((await submit({ ctcPaise: LPA })).status).toBe(409);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'offer_submission.approve', entityId: submission(bare).id },
      }),
    ).toBe(1);
  });

  it('needs terms to approve, and a rejected submission can be sent again', async () => {
    const tnp = await officer(collegeA);
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 1);
    const hr = await recruiter(collegeA, companyId);
    await assign(tnp.browser, d.id, [hr.user.id]);
    const applicationId = d.applications[0]?.id ?? '';
    await hr.browser.send('post', `/api/v1/recruiter/rounds/${d.roundId}/results`, {
      applicationIds: [applicationId],
      outcome: 'QUALIFIED',
    });
    const sent = submission(
      await hr.browser.send('post', `/api/v1/recruiter/applications/${applicationId}/offer`, {}),
    );

    // The company gave no terms, so T&P has to.
    const empty = await tnp.browser.send('post', `/api/v1/offer-submissions/${sent.id}/approve`, {
      acceptBy: inHours(24),
    });
    expect(empty.status).toBe(400);
    expect(errorCode(empty)).toBe('VALIDATION_FAILED');
    expect(await unscopedPrisma.offer.count({ where: { applicationId } })).toBe(0);

    const rejected = await tnp.browser.send('post', `/api/v1/offer-submissions/${sent.id}/reject`, {
      note: 'Send the signed letter.',
    });
    expect(submission(rejected)).toMatchObject({
      status: 'REJECTED',
      reviewNote: 'Send the signed letter.',
    });

    const again = await hr.browser.send(
      'post',
      `/api/v1/recruiter/applications/${applicationId}/offer`,
      { offerLetterKey: await letter(collegeA, hr.user.id) },
    );
    expect(submission(again)).toMatchObject({
      id: sent.id,
      status: 'PENDING',
      hasLetter: true,
      reviewNote: null,
      reviewedAt: null,
    });

    // The recruiter's own list shows it; another company's drive cannot be asked about.
    const own = (await hr.browser.send('get', '/api/v1/recruiter/offer-submissions')).body as {
      data: OfferSubmissionDto[];
    };
    expect(own.data.map((s) => s.id)).toEqual([sent.id]);
    const elsewhere = await drive(collegeA, await company(collegeA), 1);
    expect(
      (await hr.browser.send('get', `/api/v1/recruiter/offer-submissions?driveId=${elsewhere.id}`))
        .status,
    ).toBe(404);
  });

  it('asks for its own résumé ZIP and cannot read anyone else’s export', async () => {
    const tnp = await officer(collegeA);
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 1);
    const hr = await recruiter(collegeA, companyId);
    await assign(tnp.browser, d.id, [hr.user.id]);

    const asked = await hr.browser.send('post', `/api/v1/recruiter/drives/${d.id}/resume-zip`);
    expect(asked.status).toBe(202);
    const job = (asked.body as { export: ExportJobDto }).export;
    expect(job).toMatchObject({ type: 'applicants', format: 'zip', includePii: false });
    expect(exportJobs.some((j) => j.payload.exportJobId === job.id)).toBe(true);

    expect((await hr.browser.send('get', `/api/v1/recruiter/exports/${job.id}`)).status).toBe(200);
    // It is not ready, so there is no link yet.
    expect(
      (await hr.browser.send('get', `/api/v1/recruiter/exports/${job.id}/download`)).status,
    ).toBe(409);

    // Another company user cannot see it, and neither can they ask about this drive.
    const other = await recruiter(collegeA, companyId);
    expect((await other.browser.send('get', `/api/v1/recruiter/exports/${job.id}`)).status).toBe(
      404,
    );
    expect(
      (await other.browser.send('post', `/api/v1/recruiter/drives/${d.id}/resume-zip`)).status,
    ).toBe(404);
  });

  it('keeps each side to its own routes', async () => {
    const companyId = await company(collegeA);
    const d = await drive(collegeA, companyId, 1);
    const hr = await recruiter(collegeA, companyId);
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const staffBrowser = new Browser(app);
    await staffBrowser.signIn(staff, collegeA.slug);

    // A company user cannot invite, assign or review.
    expect((await assign(hr.browser, d.id, [hr.user.id])).status).toBe(403);
    expect(
      (
        await hr.browser.send('post', `/api/v1/companies/${companyId}/recruiters`, {
          email: `x.${randomUUID()}@example.test`,
          name: 'X',
        })
      ).status,
    ).toBe(403);
    expect((await hr.browser.send('get', '/api/v1/offer-submissions')).status).toBe(403);

    // T&P staff have no company portal, and cannot review offers either (that needs offer:manage).
    expect((await staffBrowser.send('get', '/api/v1/recruiter/drives')).status).toBe(403);
    expect((await staffBrowser.send('get', '/api/v1/offer-submissions')).status).toBe(403);
  });

  it('scopes the repository to one institution', () => {
    // Set by the owning tenant's create, so the other tenant looks for the row where it really is.
    let driveId = '';
    return expectTenantIsolation((db) => {
      const repo = createRecruitersRepository(db);
      return {
        create: async () => {
          const co = await db.company.create({
            data: { name: 'Iso', createdById: 't' } as Prisma.CompanyUncheckedCreateInput,
          });
          const d = await db.drive.create({
            data: {
              companyId: co.id,
              title: 'Iso',
              type: 'FULL_TIME',
              mode: 'ON_CAMPUS',
              createdById: 't',
            } as Prisma.DriveUncheckedCreateInput,
          });
          const user = await db.user.create({
            data: {
              email: `${randomUUID()}@x.test`,
              name: 'HR',
              role: 'RECRUITER',
              companyId: co.id,
            },
          });
          driveId = d.id;
          await repo.setForDrive(d.id, [user.id], 't');
          const [id] = await repo.recruiterIdsForDrive(d.id);
          // The row's own id is what the helper checks with; it is keyed by drive and user.
          return { id: id ?? '' };
        },
        read: async (userId) =>
          (await repo.isAssigned(driveId, userId)) ? { driveId, userId } : null,
        remove: () => repo.setForDrive(driveId, [], 't'),
      };
    });
  });
});
