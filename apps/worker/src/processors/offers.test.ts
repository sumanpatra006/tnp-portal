import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type OfferStatus } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOffersProcessor } from './offers.js';

const NOW = new Date('2026-12-10T10:00:00Z');
const run = createOffersProcessor({ logger: pino({ level: 'silent' }), now: () => NOW });
const job = { id: 'x', name: 'expire-offers', data: {} } as Job;

let institutionId = '';
let driveId = '';
let jobProfileId = '';
let departmentId = '';

beforeAll(async () => {
  institutionId = await createTestTenant();
  ({ id: departmentId } = await unscopedPrisma.department.create({
    data: { institutionId, code: 'CSE', name: 'CSE' },
  }));
  const company = await unscopedPrisma.company.create({
    data: { institutionId, name: 'Expiry Co', createdById: 't' },
  });
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId,
      companyId: company.id,
      title: 'Expiry',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      createdById: 't',
      jobProfiles: { create: [{ institutionId, title: 'Engineer' }] },
    },
    include: { jobProfiles: true },
  });
  driveId = drive.id;
  jobProfileId = drive.jobProfiles[0]?.id ?? '';
}, 30_000);

afterAll(() => dropTenants([institutionId]));

async function offer(acceptBy: Date, status: OfferStatus = 'ISSUED') {
  const user = await unscopedPrisma.user.create({
    data: { institutionId, email: `${randomUUID()}@x.test`, name: 'S', role: 'STUDENT' },
  });
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId,
      userId: user.id,
      regNo: randomUUID().slice(0, 8),
      departmentId,
      graduationYear: 2027,
    },
  });
  const application = await unscopedPrisma.application.create({
    data: { institutionId, studentId: profile.id, driveId, jobProfileId, status: 'SELECTED' },
  });
  return unscopedPrisma.offer.create({
    data: { institutionId, applicationId: application.id, acceptBy, status, issuedById: 't' },
  });
}

const state = async (id: string) => ({
  status: (await unscopedPrisma.offer.findUniqueOrThrow({ where: { id } })).status,
  events: (await unscopedPrisma.offerEvent.findMany({ where: { offerId: id } })).map((e) => [
    e.event,
    e.toStatus,
    e.actorId,
  ]),
});

describe('offer expiry', () => {
  it('expires issued offers past accept-by, once, and leaves the rest', async () => {
    const due = await offer(new Date(NOW.getTime() - 60_000));
    const later = await offer(new Date(NOW.getTime() + 60_000));
    const answered = await offer(new Date(NOW.getTime() - 60_000), 'ACCEPTED');

    await run(job);
    await run(job);

    expect(await state(due.id)).toEqual({
      status: 'EXPIRED',
      events: [['EXPIRE', 'EXPIRED', null]],
    });
    expect(await state(later.id)).toEqual({ status: 'ISSUED', events: [] });
    expect(await state(answered.id)).toEqual({ status: 'ACCEPTED', events: [] });
  });

  it('queues one reminder for an offer that expires within a day', async () => {
    const soon = await offer(new Date(NOW.getTime() + 10 * 3_600_000));
    const far = await offer(new Date(NOW.getTime() + 3 * 24 * 3_600_000));
    const gone = await offer(new Date(NOW.getTime() - 60_000));

    await run(job);
    await run(job);

    const reminders = (
      await unscopedPrisma.outboxEvent.findMany({
        where: { institutionId, type: 'OFFER_EXPIRING' },
      })
    ).filter((e) =>
      [soon.id, far.id, gone.id].includes((e.payload as { offerId: string }).offerId),
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({
      payload: { offerId: soon.id },
      dedupeKey: `offer-expiring:${soon.id}`,
    });
  });

  it('skips unknown job names', async () => {
    await expect(run({ ...job, name: 'mystery' } as Job)).resolves.toBeUndefined();
  });
});
