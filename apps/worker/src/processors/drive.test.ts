import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type DriveStatus } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDriveProcessor } from './drive.js';

const run = createDriveProcessor({ logger: pino({ level: 'silent' }) });
const OPENS = new Date('2026-12-02T04:30:00Z');
const CLOSES = new Date('2026-12-05T12:30:00Z');

let institutionId = '';
let companyId = '';

beforeAll(async () => {
  institutionId = await createTestTenant();
  ({ id: companyId } = await unscopedPrisma.company.create({
    data: { institutionId, name: 'Schedule Co', createdById: 'tester' },
  }));
}, 30_000);

afterAll(() => dropTenants([institutionId]));

async function drive(status: DriveStatus) {
  const row = await unscopedPrisma.drive.create({
    data: {
      institutionId,
      companyId,
      title: `Drive ${randomUUID()}`,
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status,
      registrationOpensAt: OPENS,
      registrationClosesAt: CLOSES,
      createdById: 'tester',
    },
  });
  return row.id;
}

const job = (name: string, driveId: string, at: Date) =>
  ({ id: randomUUID(), name, data: { institutionId, driveId, at: at.getTime() } }) as Job;

const state = async (id: string) => ({
  status: (await unscopedPrisma.drive.findUniqueOrThrow({ where: { id } })).status,
  events: await unscopedPrisma.driveEvent.findMany({ where: { driveId: id } }),
});

describe('drive schedule', () => {
  it('opens registration at the scheduled time, once', async () => {
    const id = await drive('PUBLISHED');
    await run(job('drive-open', id, OPENS));
    await run(job('drive-open', id, OPENS));
    const { status, events } = await state(id);
    expect(status).toBe('REGISTRATION_OPEN');
    expect(events).toMatchObject([
      { event: 'OPEN', fromStatus: 'PUBLISHED', toStatus: 'REGISTRATION_OPEN', actorId: null },
    ]);
  });

  it('closes registration at the scheduled time', async () => {
    const id = await drive('REGISTRATION_OPEN');
    await run(job('drive-close', id, CLOSES));
    const { status, events } = await state(id);
    expect(status).toBe('REGISTRATION_CLOSED');
    expect(events).toMatchObject([{ event: 'CLOSE', toStatus: 'REGISTRATION_CLOSED' }]);
  });

  it('ignores a job left behind by a changed date', async () => {
    const id = await drive('REGISTRATION_OPEN');
    await run(job('drive-close', id, new Date(CLOSES.getTime() - 86_400_000)));
    expect(await state(id)).toEqual({ status: 'REGISTRATION_OPEN', events: [] });
  });

  it.each<[string, DriveStatus, string, Date]>([
    ['opening a cancelled drive', 'CANCELLED', 'drive-open', OPENS],
    ['opening a drive opened by hand', 'REGISTRATION_OPEN', 'drive-open', OPENS],
    ['closing a drive closed by hand', 'REGISTRATION_CLOSED', 'drive-close', CLOSES],
    ['closing a drive that never opened', 'PUBLISHED', 'drive-close', CLOSES],
  ])('does nothing when %s', async (_label, status, name, at) => {
    const id = await drive(status);
    await run(job(name, id, at));
    expect(await state(id)).toEqual({ status, events: [] });
  });

  it('does nothing for a drive of another college or one that is gone', async () => {
    const id = await drive('PUBLISHED');
    const other = await createTestTenant();
    try {
      await run({
        id: 'x',
        name: 'drive-open',
        data: { institutionId: other, driveId: id, at: OPENS.getTime() },
      } as Job);
      expect((await state(id)).status).toBe('PUBLISHED');
    } finally {
      await dropTenants([other]);
    }
  });

  it('skips unknown job names', async () => {
    await expect(run({ id: 'x', name: 'mystery', data: {} } as Job)).resolves.toBeUndefined();
  });
});
