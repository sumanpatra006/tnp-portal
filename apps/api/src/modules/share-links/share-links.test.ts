import { randomInt, randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { CreatedShareLinkDto, PublicShareDto, ShareLinkDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createShareLinksRepository } from './share-links.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

type College = { id: string; slug: string };
const ids = { dept: new Map<string, string>(), company: new Map<string, string>() };
const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

/** A fresh client address each time, so no test shares another's share-link rate limit. */
const visitor = () => new Browser(app, `203.0.113.${randomInt(1, 254)}`);

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'CSE' },
    });
    ids.dept.set(college.id, d.id);
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Share Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

async function officer(college: College) {
  const user = await makeUser(college.id, { role: 'TNP_OFFICER', twoFactor: true });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/**
 * A drive in progress with two rounds and two applicants: the first qualified the coding test and
 * waits on the interview, the second still waits on the coding test.
 */
async function drive(college: College) {
  const d = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: ids.company.get(college.id) ?? '',
      title: `Share drive ${randomUUID().slice(0, 6)}`,
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      location: 'Bengaluru',
      status: 'IN_PROGRESS',
      createdById: 'seed',
      jobProfiles: { create: [{ institutionId: college.id, title: 'Engineer' }] },
      rounds: {
        create: ['Coding test', 'HR interview'].map((name, i) => ({
          institutionId: college.id,
          sequence: i + 1,
          name,
          type: 'TECHNICAL' as const,
          isFinal: i === 1,
        })),
      },
    },
    include: { jobProfiles: true, rounds: { orderBy: { sequence: 'asc' } } },
  });

  const students: { name: string; regNo: string; applicationId: string }[] = [];
  for (const [i, name] of ['Asha Rao', 'Vikram Shetty'].entries()) {
    const user = await makeUser(college.id, { role: 'STUDENT' });
    const regNo = `SH-${randomUUID().slice(0, 8)}`;
    const profile = await unscopedPrisma.studentProfile.create({
      data: {
        institutionId: college.id,
        userId: user.id,
        regNo,
        departmentId: ids.dept.get(college.id) ?? '',
        graduationYear: 2027,
        cgpa: '8.50',
      },
    });
    await unscopedPrisma.user.update({ where: { id: user.id }, data: { name } });
    const application = await unscopedPrisma.application.create({
      data: {
        institutionId: college.id,
        studentId: profile.id,
        driveId: d.id,
        jobProfileId: d.jobProfiles[0]?.id ?? '',
        status: i === 0 ? 'SHORTLISTED' : 'APPLIED',
      },
    });
    students.push({ name, regNo, applicationId: application.id });
  }

  await unscopedPrisma.roundResult.create({
    data: {
      institutionId: college.id,
      roundId: d.rounds[0]?.id ?? '',
      applicationId: students[0]?.applicationId ?? '',
      outcome: 'QUALIFIED',
      recordedById: 'seed',
    },
  });
  return { id: d.id, students };
}

const created = (res: { body: unknown }) => res.body as CreatedShareLinkDto;
const view = (res: { body: unknown }) => res.body as PublicShareDto;

const makeLink = async (browser: Browser, driveId: string, body: object = {}) =>
  browser.send('post', `/api/v1/drives/${driveId}/share-links`, {
    expiresAt: inDays(7),
    ...body,
  });

const open = (token: string) => visitor().send('get', `/api/v1/public/share/${token}`);

describe('share links', () => {
  it('makes a link, returns its token once, and stores only the hash', async () => {
    const { browser, user } = await officer(collegeA);
    const d = await drive(collegeA);

    const res = await makeLink(browser, d.id);
    expect(res.status).toBe(201);
    const { shareLink, token, url } = created(res);
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(url).toContain(`/share/${token}`);
    expect(shareLink.maskedFields).toEqual(['name', 'regNo']);

    const row = await unscopedPrisma.shareLink.findUniqueOrThrow({ where: { id: shareLink.id } });
    expect(row.tokenHash).not.toContain(token);
    expect(row.tokenHash).toHaveLength(64);
    expect(row.createdById).toBe(user.id);

    // The list repeats the link without its token.
    const list = await browser.send('get', `/api/v1/drives/${d.id}/share-links`);
    const { data } = list.body as { data: ShareLinkDto[] };
    expect(data.map((l) => l.id)).toEqual([shareLink.id]);
    expect(JSON.stringify(data)).not.toContain(token);

    const entry = await unscopedPrisma.auditLog.findFirst({
      where: { entityType: 'ShareLink', entityId: shareLink.id, action: 'sharelink.create' },
    });
    expect(entry?.actorId).toBe(user.id);
    // The audit log never keeps the hash either.
    expect(JSON.stringify(entry?.after)).not.toContain(row.tokenHash);
  });

  it('shows the drive, its round counts and its applicants to a viewer with the token', async () => {
    const { browser } = await officer(collegeA);
    const d = await drive(collegeA);
    const { token, shareLink } = created(await makeLink(browser, d.id));

    const res = await open(token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = view(res);
    expect(body.drive).toMatchObject({
      companyName: 'Share Co',
      status: 'IN_PROGRESS',
      location: 'Bengaluru',
    });
    expect(body.total).toBe(2);
    expect(body.rounds).toEqual([
      { sequence: 1, name: 'Coding test', waiting: 1, qualified: 1, out: 0 },
      { sequence: 2, name: 'HR interview', waiting: 1, qualified: 0, out: 0 },
    ]);
    expect(body.applicants).toHaveLength(2);
    expect(body.applicants.map((a) => a.currentRound).sort()).toEqual([
      'Coding test',
      'HR interview',
    ]);
    expect(body.applicants.every((a) => a.departmentCode === 'CSE')).toBe(true);

    // Viewing is recorded, so T&P can see whether the company opened the link.
    const row = await unscopedPrisma.shareLink.findUniqueOrThrow({ where: { id: shareLink.id } });
    expect(row.lastViewedAt).not.toBeNull();
  });

  it('never sends a masked field, and sends an unmasked one', async () => {
    const { browser } = await officer(collegeA);
    const d = await drive(collegeA);
    const names = d.students.map((s) => s.name);
    const regNos = d.students.map((s) => s.regNo);

    // Names and registration numbers are masked by default; CGPA is not.
    const masked = await open(created(await makeLink(browser, d.id)).token);
    const maskedJson = JSON.stringify(masked.body);
    for (const value of [...names, ...regNos]) expect(maskedJson).not.toContain(value);
    expect(view(masked).applicants.every((a) => a.name === null && a.regNo === null)).toBe(true);
    expect(view(masked).applicants.every((a) => a.cgpa === 8.5)).toBe(true);

    // Masking the marks instead: now the names come through and the CGPA does not.
    const opted = await makeLink(browser, d.id, { maskedFields: ['cgpa'] });
    const shown = await open(created(opted).token);
    const shownJson = JSON.stringify(shown.body);
    expect(view(shown).maskedFields).toEqual(['cgpa']);
    expect(view(shown).applicants.every((a) => a.cgpa === null)).toBe(true);
    expect(shownJson).not.toContain('8.5');
    for (const value of names) expect(shownJson).toContain(value);
  });

  it('answers 404 for an unknown, revoked or expired token', async () => {
    const { browser, user } = await officer(collegeA);
    const d = await drive(collegeA);

    expect((await open('not-a-real-share-token')).status).toBe(404);

    const live = created(await makeLink(browser, d.id));
    expect((await open(live.token)).status).toBe(200);
    const revoked = await browser.send(
      'post',
      `/api/v1/drives/${d.id}/share-links/${live.shareLink.id}/revoke`,
    );
    expect(revoked.status).toBe(200);
    expect((revoked.body as { shareLink: ShareLinkDto }).shareLink.revokedAt).not.toBeNull();
    const after = await open(live.token);
    expect(after.status).toBe(404);
    expect(errorCode(after)).toBe('NOT_FOUND');

    // Revoking is recorded and is safe to repeat.
    expect(
      await unscopedPrisma.auditLog.count({
        where: { entityId: live.shareLink.id, action: 'sharelink.revoke', actorId: user.id },
      }),
    ).toBe(1);
    expect(
      (await browser.send('post', `/api/v1/drives/${d.id}/share-links/${live.shareLink.id}/revoke`))
        .status,
    ).toBe(200);

    const expiring = created(await makeLink(browser, d.id));
    await unscopedPrisma.shareLink.update({
      where: { id: expiring.shareLink.id },
      data: { expiresAt: new Date(Date.now() - DAY) },
    });
    expect((await open(expiring.token)).status).toBe(404);
  });

  it('refuses an expiry further out than 30 days', async () => {
    const { browser } = await officer(collegeA);
    const d = await drive(collegeA);

    const res = await makeLink(browser, d.id, { expiresAt: inDays(31) });
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
    expect(await unscopedPrisma.shareLink.count({ where: { driveId: d.id } })).toBe(0);
  });

  it('needs the share-link permission', async () => {
    const user = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(user, collegeA.slug);
    const d = await drive(collegeA);

    const res = await makeLink(browser, d.id);
    expect(res.status).toBe(403);
    expect((await browser.send('get', `/api/v1/drives/${d.id}/share-links`)).status).toBe(403);
  });

  it('keeps another college out of a drive’s share links', async () => {
    const a = await officer(collegeA);
    const b = await officer(collegeB);
    const d = await drive(collegeA);
    const link = created(await makeLink(a.browser, d.id));

    expect((await makeLink(b.browser, d.id)).status).toBe(404);
    expect((await b.browser.send('get', `/api/v1/drives/${d.id}/share-links`)).status).toBe(404);
    expect(
      (
        await b.browser.send(
          'post',
          `/api/v1/drives/${d.id}/share-links/${link.shareLink.id}/revoke`,
        )
      ).status,
    ).toBe(404);
    // Still usable: the other college changed nothing.
    expect((await open(link.token)).status).toBe(200);
  });

  it('scopes the repository to one institution', () => {
    // Set by the owning tenant's create, so the other tenant looks for the row where it really is.
    let driveId = '';
    return expectTenantIsolation((db) => {
      const repo = createShareLinksRepository(db);
      return {
        create: async () => {
          const company = await db.company.create({
            data: { name: 'Iso', createdById: 't' } as Prisma.CompanyUncheckedCreateInput,
          });
          const d = await db.drive.create({
            data: {
              companyId: company.id,
              title: 'Iso',
              type: 'FULL_TIME',
              mode: 'ON_CAMPUS',
              createdById: 't',
            } as Prisma.DriveUncheckedCreateInput,
          });
          driveId = d.id;
          return repo.create({
            driveId: d.id,
            tokenHash: `hash-${randomUUID()}`,
            maskedFields: ['name'],
            expiresAt: new Date(Date.now() + DAY),
            createdById: 't',
          });
        },
        read: (id) => repo.find(driveId, id),
        update: (id) => repo.revoke(driveId, id, new Date()),
      };
    });
  });
});
