import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type ApplicationStatus } from '@tnp/db';
import type { MyOfferDto, OfferDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const LPA = 10_000_000;
const HOUR = 3_600_000;

type College = { id: string; slug: string };
const ids = { dept: new Map<string, string>(), company: new Map<string, string>() };

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    await unscopedPrisma.placementPolicy.create({
      data: {
        institutionId: college.id,
        maxOffers: 2,
        tiers: [
          { name: 'Regular', minCtcPaise: 0 },
          { name: 'Dream', minCtcPaise: 10 * LPA },
        ],
        blockAfterAccept: true,
        allowUpgrade: true,
      },
    });
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'CSE' },
    });
    ids.dept.set(college.id, d.id);
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Offer Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

async function signedIn(college: College, role: 'TNP_OFFICER' | 'STUDENT') {
  const user = await makeUser(college.id, { role, twoFactor: role === 'TNP_OFFICER' });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/** A role in its own drive, paying `lpa`. */
async function role(college: College, lpa: number) {
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: ids.company.get(college.id) ?? '',
      title: `Offer drive ${randomUUID().slice(0, 6)}`,
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status: 'IN_PROGRESS',
      createdById: 'seed',
      jobProfiles: {
        create: [{ institutionId: college.id, title: 'Engineer', ctcPaise: lpa * LPA }],
      },
    },
    include: { jobProfiles: true },
  });
  return { driveId: drive.id, jobProfileId: drive.jobProfiles[0]?.id ?? '' };
}

async function student(college: College) {
  const { browser, user } = await signedIn(college, 'STUDENT');
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: ids.dept.get(college.id) ?? '',
      graduationYear: 2027,
    },
  });
  const applyTo = async (
    target: { driveId: string; jobProfileId: string },
    status: ApplicationStatus,
  ) =>
    (
      await unscopedPrisma.application.create({
        data: { institutionId: college.id, studentId: profile.id, ...target, status },
      })
    ).id;
  return { browser, profile, applyTo };
}

const offerOf = (res: { body: unknown }) => (res.body as { offer: OfferDto }).offer;
const myOffer = (res: { body: unknown }) => (res.body as { offer: MyOfferDto }).offer;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const statusOf = async (id: string) =>
  (await unscopedPrisma.application.findUniqueOrThrow({ where: { id } })).status;

describe('issuing offers', () => {
  it('makes a selected applicant one offer, audited', async () => {
    const { browser, user } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const applicationId = await s.applyTo(await role(collegeA, 8), 'SELECTED');
    const res = await browser.send('post', `/api/v1/applications/${applicationId}/offer`, {
      ctcPaise: 8 * LPA,
      joiningDate: '2027-07-01',
      acceptBy: inHours(48),
    });
    expect(res.status).toBe(201);
    expect(offerOf(res)).toMatchObject({
      applicationId,
      status: 'ISSUED',
      ctcPaise: 8 * LPA,
      joiningDate: '2027-07-01',
      hasLetter: false,
    });
    const again = await browser.send('post', `/api/v1/applications/${applicationId}/offer`, {
      ctcPaise: 9 * LPA,
      acceptBy: inHours(48),
    });
    expect(errorCode(again)).toBe('CONFLICT');
    expect(
      await unscopedPrisma.auditLog.count({ where: { action: 'offer.issue', actorId: user.id } }),
    ).toBe(1);
    // The failed second attempt left no second event.
    const issued = await unscopedPrisma.outboxEvent.findMany({
      where: { institutionId: collegeA.id, type: 'OFFER_ISSUED' },
    });
    expect(
      issued.filter((e) => (e.payload as { offerId: string }).offerId === offerOf(res).id),
    ).toHaveLength(1);
  });

  it('refuses applicants not selected, a past accept-by and someone else’s letter', async () => {
    const { browser } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const applied = await s.applyTo(await role(collegeA, 8), 'IN_ROUNDS');
    expect(
      errorCode(
        await browser.send('post', `/api/v1/applications/${applied}/offer`, {
          ctcPaise: LPA,
          acceptBy: inHours(5),
        }),
      ),
    ).toBe('INVALID_TRANSITION');

    const selected = await s.applyTo(await role(collegeA, 8), 'SELECTED');
    const past = await browser.send('post', `/api/v1/applications/${selected}/offer`, {
      ctcPaise: LPA,
      acceptBy: inHours(-1),
    });
    expect(past.status).toBe(400);
    const letter = await browser.send('post', `/api/v1/applications/${selected}/offer`, {
      ctcPaise: LPA,
      acceptBy: inHours(5),
      offerLetterKey: `${collegeA.id}/offer-letter/c${randomUUID().replaceAll('-', '').slice(0, 24)}`,
    });
    expect(errorCode(letter)).toBe('FILE_INVALID');
    const neither = await browser.send('post', `/api/v1/applications/${selected}/offer`, {
      acceptBy: inHours(5),
    });
    expect(neither.status).toBe(400);
  });
});

describe('answering offers', () => {
  it('accepts within accept-by: placed, and the policy withdraws other applications', async () => {
    const { browser: officer } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const offered = await s.applyTo(await role(collegeA, 8), 'SELECTED');
    const sameTier = await s.applyTo(await role(collegeA, 6), 'IN_ROUNDS');
    const higherTier = await s.applyTo(await role(collegeA, 15), 'SHORTLISTED');
    const { id } = offerOf(
      await officer.send('post', `/api/v1/applications/${offered}/offer`, {
        ctcPaise: 8 * LPA,
        acceptBy: inHours(24),
      }),
    );

    const before = myOffer(await s.browser.send('get', `/api/v1/me/offers/${id}`));
    expect(before.ifAccepted).toEqual({ blockedBy: null, withdraws: 1 });
    expect(before).toMatchObject({
      drive: { company: { name: 'Offer Co' } },
      jobProfile: { title: 'Engineer' },
    });

    const res = await s.browser.send('post', `/api/v1/me/offers/${id}/accept`);
    expect(res.status).toBe(200);
    expect(myOffer(res)).toMatchObject({ status: 'ACCEPTED' });
    expect(myOffer(res).respondedAt).not.toBeNull();
    const profile = await unscopedPrisma.studentProfile.findUniqueOrThrow({
      where: { id: s.profile.id },
    });
    expect(profile).toMatchObject({ placementStatus: 'PLACED', acceptedOfferCount: 1 });
    expect(Number(profile.bestAcceptedCtcPaise)).toBe(8 * LPA);
    expect(await statusOf(sameTier)).toBe('WITHDRAWN');
    expect(await statusOf(higherTier)).toBe('SHORTLISTED');
    const withdrawal = await unscopedPrisma.applicationEvent.findFirstOrThrow({
      where: { applicationId: sameTier },
    });
    expect(withdrawal).toMatchObject({ event: 'AUTO_WITHDRAW', fromStatus: 'IN_ROUNDS' });
    const told = await unscopedPrisma.outboxEvent.findMany({
      where: { institutionId: collegeA.id, type: 'APPLICATION_STATUS_CHANGED' },
    });
    expect(told.map((e) => e.payload)).toContainEqual({
      applicationId: sameTier,
      status: 'WITHDRAWN',
    });

    expect(errorCode(await s.browser.send('post', `/api/v1/me/offers/${id}/accept`))).toBe(
      'INVALID_TRANSITION',
    );
  });

  it('refuses a second offer the policy does not allow', async () => {
    const { browser: officer } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const issue = async (lpa: number) => {
      const applicationId = await s.applyTo(await role(collegeA, lpa), 'SELECTED');
      return offerOf(
        await officer.send('post', `/api/v1/applications/${applicationId}/offer`, {
          ctcPaise: lpa * LPA,
          acceptBy: inHours(24),
        }),
      ).id;
    };
    const first = await issue(6);
    const sameTier = await issue(7);
    await s.browser.send('post', `/api/v1/me/offers/${first}/accept`);
    expect(
      myOffer(await s.browser.send('get', `/api/v1/me/offers/${sameTier}`)).ifAccepted.blockedBy,
    ).toBe('TIER_NOT_HIGHER');
    const res = await s.browser.send('post', `/api/v1/me/offers/${sameTier}/accept`);
    expect(errorCode(res)).toBe('OFFER_NOT_ACCEPTABLE');
    expect((res.body as { error: { details: unknown } }).error.details).toEqual({
      reason: 'TIER_NOT_HIGHER',
    });
  });

  it('refuses after accept-by, expiring the offer', async () => {
    const s = await student(collegeA);
    const applicationId = await s.applyTo(await role(collegeA, 8), 'SELECTED');
    const offer = await unscopedPrisma.offer.create({
      data: {
        institutionId: collegeA.id,
        applicationId,
        ctcPaise: BigInt(8 * LPA),
        acceptBy: new Date(Date.now() - 60_000),
        issuedById: 'staff',
      },
    });
    expect(errorCode(await s.browser.send('post', `/api/v1/me/offers/${offer.id}/accept`))).toBe(
      'OFFER_EXPIRED',
    );
    expect((await unscopedPrisma.offer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe(
      'EXPIRED',
    );
    expect(
      (await unscopedPrisma.studentProfile.findUniqueOrThrow({ where: { id: s.profile.id } }))
        .placementStatus,
    ).toBe('UNPLACED');
  });

  it('declines, and T&P can revoke an unanswered offer', async () => {
    const { browser: officer } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const issue = async () => {
      const applicationId = await s.applyTo(await role(collegeA, 5), 'SELECTED');
      return offerOf(
        await officer.send('post', `/api/v1/applications/${applicationId}/offer`, {
          stipendPaise: 2_500_000,
          acceptBy: inHours(24),
        }),
      ).id;
    };
    const declined = await issue();
    expect(
      myOffer(await s.browser.send('post', `/api/v1/me/offers/${declined}/decline`)).status,
    ).toBe('DECLINED');
    const revoked = await issue();
    expect(offerOf(await officer.send('post', `/api/v1/offers/${revoked}/revoke`)).status).toBe(
      'REVOKED',
    );
    expect(errorCode(await s.browser.send('post', `/api/v1/me/offers/${revoked}/accept`))).toBe(
      'INVALID_TRANSITION',
    );
    const list = (await s.browser.send('get', '/api/v1/me/offers')).body as { data: MyOfferDto[] };
    expect(list.data.map((o) => o.status).sort()).toEqual(['DECLINED', 'REVOKED']);
    const history = await unscopedPrisma.offerEvent.findMany({
      where: { offerId: revoked },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((e) => e.event)).toEqual(['ISSUE', 'REVOKE']);
  });
});

describe('access', () => {
  it('keeps offers to their student and college', async () => {
    const { browser: officer } = await signedIn(collegeA, 'TNP_OFFICER');
    const s = await student(collegeA);
    const target = await role(collegeA, 8);
    const applicationId = await s.applyTo(target, 'SELECTED');
    const { id } = offerOf(
      await officer.send('post', `/api/v1/applications/${applicationId}/offer`, {
        ctcPaise: 8 * LPA,
        acceptBy: inHours(24),
      }),
    );
    const other = await student(collegeA);
    expect((await other.browser.send('post', `/api/v1/me/offers/${id}/accept`)).status).toBe(404);
    expect(errorCode(await s.browser.send('get', `/api/v1/drives/${target.driveId}/offers`))).toBe(
      'FORBIDDEN',
    );
    const drive = (await officer.send('get', `/api/v1/drives/${target.driveId}/offers`)).body as {
      data: OfferDto[];
    };
    expect(drive.data.map((o) => o.id)).toEqual([id]);

    const { browser: elsewhere } = await signedIn(collegeB, 'TNP_OFFICER');
    expect((await elsewhere.send('post', `/api/v1/offers/${id}/revoke`)).status).toBe(404);
    expect(
      (
        await elsewhere.send('post', `/api/v1/applications/${applicationId}/offer`, {
          ctcPaise: LPA,
          acceptBy: inHours(5),
        })
      ).status,
    ).toBe(404);
  });
});
