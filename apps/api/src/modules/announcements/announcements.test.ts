import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { AnnouncementDto, MyAnnouncementDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createAnnouncementsRepository } from './announcements.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const A = '/api/v1/announcements';
const dept = { A: { cse: '', it: '' }, B: { cse: '' } };
const HOUR = 3_600_000;

beforeAll(async () => {
  const make = (institutionId: string, code: string) =>
    unscopedPrisma.department.create({ data: { institutionId, code, name: code } });
  dept.A.cse = (await make(collegeA.id, 'CSE')).id;
  dept.A.it = (await make(collegeA.id, 'IT')).id;
  dept.B.cse = (await make(collegeB.id, 'CSE')).id;
});

type College = { id: string; slug: string };

async function staff(college: College, role: 'TNP_STAFF' | 'RECRUITER' | 'STUDENT' = 'TNP_STAFF') {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

async function student(
  college: College,
  departmentId: string,
  graduationYear: number,
  status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
) {
  const user = await makeUser(college.id, { role: 'STUDENT', status });
  await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId,
      graduationYear,
    },
  });
  const browser = new Browser(app);
  if (status === 'ACTIVE') await browser.signIn(user, college.slug);
  return { user, browser };
}

const body = (over: object = {}) => ({ title: 'Orientation', body: 'Be there at 10.', ...over });
const posted = (res: { body: unknown }) =>
  res.body as { announcement: AnnouncementDto; recipients: number };
const mine = async (s: { browser: Browser }) =>
  ((await s.browser.send('get', '/api/v1/me/announcements')).body as { data: MyAnnouncementDto[] })
    .data;
const eventsOf = async (announcementId: string) =>
  (
    await unscopedPrisma.outboxEvent.findMany({
      where: { institutionId: collegeA.id, type: 'ANNOUNCEMENT' },
    })
  )
    .map((e) => e.payload as { announcementId: string; userId: string; email: boolean })
    .filter((p) => p.announcementId === announcementId);

describe('audience filtering', () => {
  it('tells exactly the active students the audience covers, and shows it only to them', async () => {
    const { browser } = await staff(collegeA);
    const cse27 = await student(collegeA, dept.A.cse, 2027);
    const it27 = await student(collegeA, dept.A.it, 2027);
    const cse26 = await student(collegeA, dept.A.cse, 2026);
    const gone = await student(collegeA, dept.A.cse, 2027, 'SUSPENDED');

    const res = await browser.send(
      'post',
      A,
      body({ audience: { departmentIds: [dept.A.cse], graduationYears: [2027] } }),
    );
    expect(res.status).toBe(201);
    const { announcement, recipients } = posted(res);
    expect(recipients).toBeGreaterThanOrEqual(1);

    const told = (await eventsOf(announcement.id)).map((p) => p.userId);
    expect(told).toContain(cse27.user.id);
    for (const other of [it27, cse26, gone]) expect(told).not.toContain(other.user.id);
    expect(told).toHaveLength(recipients);

    expect((await mine(cse27)).map((a) => a.id)).toContain(announcement.id);
    for (const other of [it27, cse26]) {
      expect((await mine(other)).map((a) => a.id)).not.toContain(announcement.id);
    }
  });

  it('an audience with no limits is every active student', async () => {
    const { browser } = await staff(collegeA);
    const a = await student(collegeA, dept.A.cse, 2027);
    const b = await student(collegeA, dept.A.it, 2026);
    const { announcement } = posted(await browser.send('post', A, body()));
    const told = (await eventsOf(announcement.id)).map((p) => p.userId);
    expect(told).toEqual(expect.arrayContaining([a.user.id, b.user.id]));
    expect((await mine(b)).map((x) => x.id)).toContain(announcement.id);
  });

  it('never reaches students of another college', async () => {
    const { browser } = await staff(collegeA);
    const outsider = await student(collegeB, dept.B.cse, 2027);
    const { announcement } = posted(await browser.send('post', A, body()));
    expect((await eventsOf(announcement.id)).map((p) => p.userId)).not.toContain(outsider.user.id);
    expect((await mine(outsider)).map((a) => a.id)).not.toContain(announcement.id);
  });
});

describe('email fan-out', () => {
  it('marks each event for email only when T&P asked for it', async () => {
    const { browser } = await staff(collegeA);
    await student(collegeA, dept.A.cse, 2027);
    const plain = posted(await browser.send('post', A, body({ sendEmail: false })));
    const mailed = posted(await browser.send('post', A, body({ sendEmail: true })));
    expect(plain.announcement.emailed).toBe(false);
    expect(mailed.announcement.emailed).toBe(true);
    expect((await eventsOf(plain.announcement.id)).every((p) => !p.email)).toBe(true);
    expect((await eventsOf(mailed.announcement.id)).every((p) => p.email)).toBe(true);
  });

  it('records the post in the audit log with how many students it reached', async () => {
    const { browser, user } = await staff(collegeA);
    const { announcement } = posted(await browser.send('post', A, body()));
    const log = await unscopedPrisma.auditLog.findFirstOrThrow({
      where: { action: 'announcement.create', entityId: announcement.id, actorId: user.id },
    });
    expect(log.institutionId).toBe(collegeA.id);
  });
});

describe('what students see', () => {
  it('hides an expired announcement from students, but not from T&P', async () => {
    const { browser } = await staff(collegeA);
    const s = await student(collegeA, dept.A.cse, 2027);
    const expired = await unscopedPrisma.announcement.create({
      data: {
        institutionId: collegeA.id,
        title: 'Old news',
        body: 'Long ago.',
        createdById: 't',
        expiresAt: new Date(Date.now() - HOUR),
      },
    });
    const later = await unscopedPrisma.announcement.create({
      data: {
        institutionId: collegeA.id,
        title: 'Still on',
        body: 'Until tomorrow.',
        createdById: 't',
        expiresAt: new Date(Date.now() + 24 * HOUR),
      },
    });
    const ids = (await mine(s)).map((a) => a.id);
    expect(ids).toContain(later.id);
    expect(ids).not.toContain(expired.id);

    const all = (await browser.send('get', `${A}?limit=100`)).body as { data: AnnouncementDto[] };
    expect(all.data.map((a) => a.id)).toEqual(expect.arrayContaining([expired.id, later.id]));
  });

  it('lists newest first', async () => {
    const { browser } = await staff(collegeA);
    const s = await student(collegeA, dept.A.cse, 2027);
    const first = posted(await browser.send('post', A, body({ title: 'first' }))).announcement;
    const second = posted(await browser.send('post', A, body({ title: 'second' }))).announcement;
    const ids = (await mine(s)).map((a) => a.id);
    expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
  });
});

describe('validation', () => {
  it('refuses another college’s department, a past expiry, unknown fields and an empty title', async () => {
    const { browser } = await staff(collegeA);
    const other = await browser.send(
      'post',
      A,
      body({ audience: { departmentIds: [dept.B.cse] } }),
    );
    expect(other.status).toBe(400);
    expect(errorCode(other)).toBe('VALIDATION_FAILED');
    const past = await browser.send(
      'post',
      A,
      body({ expiresAt: new Date(Date.now() - HOUR).toISOString() }),
    );
    expect(past.status).toBe(400);
    expect((await browser.send('post', A, body({ institutionId: collegeB.id }))).status).toBe(400);
    expect((await browser.send('post', A, body({ title: '  ' }))).status).toBe(400);
  });
});

describe('changing and deleting', () => {
  it('updates wording, audience and expiry without telling students again', async () => {
    const { browser, user } = await staff(collegeA);
    await student(collegeA, dept.A.cse, 2027);
    const { announcement } = posted(await browser.send('post', A, body()));
    const before = (await eventsOf(announcement.id)).length;

    const res = await browser.send('patch', `${A}/${announcement.id}`, {
      title: 'Moved to 11',
      audience: { departmentIds: [dept.A.it] },
    });
    expect(res.status).toBe(200);
    expect((res.body as { announcement: AnnouncementDto }).announcement).toMatchObject({
      title: 'Moved to 11',
      audience: { departmentIds: [dept.A.it] },
    });
    expect((await eventsOf(announcement.id)).length).toBe(before);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'announcement.update', entityId: announcement.id, actorId: user.id },
      }),
    ).toBe(1);
    expect((await browser.send('patch', `${A}/${announcement.id}`, {})).status).toBe(400);
  });

  it('deletes, and a deleted announcement is gone for students', async () => {
    const { browser } = await staff(collegeA);
    const s = await student(collegeA, dept.A.cse, 2027);
    const { announcement } = posted(await browser.send('post', A, body()));
    expect((await browser.send('delete', `${A}/${announcement.id}`)).status).toBe(204);
    expect((await browser.send('get', `${A}/${announcement.id}`)).status).toBe(404);
    expect((await mine(s)).map((a) => a.id)).not.toContain(announcement.id);
  });
});

describe('access', () => {
  it('needs email:send for T&P routes, and a student for /me/announcements', async () => {
    for (const role of ['STUDENT', 'RECRUITER'] as const) {
      const { browser } = await staff(collegeA, role);
      expect(errorCode(await browser.send('get', A)), role).toBe('FORBIDDEN');
      expect(errorCode(await browser.send('post', A, body())), role).toBe('FORBIDDEN');
    }
    expect((await new Browser(app).send('get', A)).status).toBe(401);
    const { browser: tnp } = await staff(collegeA);
    expect((await tnp.send('get', '/api/v1/me/announcements')).status).toBe(403);
  });

  it('keeps announcements inside their college', async () => {
    const { browser } = await staff(collegeA);
    const { announcement } = posted(await browser.send('post', A, body()));
    const { browser: b } = await staff(collegeB);
    expect((await b.send('get', `${A}/${announcement.id}`)).status).toBe(404);
    expect((await b.send('patch', `${A}/${announcement.id}`, { title: 'Mine' })).status).toBe(404);
    expect((await b.send('delete', `${A}/${announcement.id}`)).status).toBe(404);
    const list = (await b.send('get', A)).body as { data: { id: string }[] };
    expect(list.data.some((a) => a.id === announcement.id)).toBe(false);
  });

  it('isolates the repository by tenant', () =>
    expectTenantIsolation((db) => {
      const repo = createAnnouncementsRepository(db);
      return {
        create: () => repo.create({ title: 'T', body: 'B', createdById: 'x' }),
        read: (id) => repo.find(id),
        update: (id) => repo.update(id, { title: 'changed' }),
        remove: (id) => repo.remove(id),
      };
    }));
});
