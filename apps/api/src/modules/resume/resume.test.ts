import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { ResumeDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createResumeRepository } from './resume.repository.js';

const { app, resumeJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const R = '/api/v1/me/resume';
const departments = new Map<string, string>();

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const d = await unscopedPrisma.department.create({
      data: {
        institutionId: college.id,
        code: 'CSE',
        name: 'Computer Science',
        degreeName: 'B.Tech in Computer Science',
      },
    });
    departments.set(college.id, d.id);
  }
});

async function student(college: { id: string; slug: string }) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: departments.get(college.id) ?? '',
      graduationYear: 2027,
      cgpa: '8.10',
      skillLanguages: ['Java'],
    },
  });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, profile };
}

const body = (res: { body: unknown }) => res.body as ResumeDto;
const jobsFor = (fileId: string) => resumeJobs.filter((j) => j.payload.resumeFileId === fileId);

describe('GET /me/resume', () => {
  it('renders once per version of the profile and then links the file', async () => {
    const { browser, profile } = await student(collegeA);
    const first = await browser.send('get', R);
    expect(first.status).toBe(202);
    expect(body(first)).toEqual({
      status: 'RENDERING',
      url: null,
      sections: ['Education', 'Technical Skills'],
    });
    const file = await unscopedPrisma.resumeFile.findFirstOrThrow({
      where: { studentId: profile.id },
    });
    expect(file).toMatchObject({ status: 'PENDING', institutionId: collegeA.id });
    expect(jobsFor(file.id)).toMatchObject([
      { name: 'resume', payload: { institutionId: collegeA.id, resumeFileId: file.id } },
    ]);

    // Asking again while it renders queues nothing new.
    expect((await browser.send('get', R)).status).toBe(202);
    expect(jobsFor(file.id)).toHaveLength(1);

    // The worker's part: the file is stored and READY.
    await unscopedPrisma.resumeFile.update({
      where: { id: file.id },
      data: { status: 'READY', storageKey: `${collegeA.id}/resume/${file.id}` },
    });
    const ready = await browser.send('get', R);
    expect(ready.status).toBe(200);
    expect(body(ready).url).toBe(`https://storage.test/${collegeA.id}/resume/${file.id}?view`);
    const download = await browser.send('get', `${R}?download=true`);
    expect(body(download).url).toBe(`https://storage.test/${collegeA.id}/resume/${file.id}?signed`);

    // A profile change is a new version: rendered again, the old file kept.
    await browser.send('patch', '/api/v1/me/profile', { skillTools: ['Git'] });
    expect((await browser.send('get', R)).status).toBe(202);
    expect(await unscopedPrisma.resumeFile.count({ where: { studentId: profile.id } })).toBe(2);
  });

  it('reports a failed render, and tries again when asked', async () => {
    const { browser, profile } = await student(collegeA);
    await browser.send('get', R);
    const pending = await unscopedPrisma.resumeFile.findFirstOrThrow({
      where: { studentId: profile.id },
    });
    const file = await unscopedPrisma.resumeFile.update({
      where: { id: pending.id },
      data: { status: 'FAILED' },
    });
    const failed = await browser.send('get', R);
    expect(failed.status).toBe(200);
    expect(body(failed).status).toBe('FAILED');
    expect(jobsFor(file.id)).toHaveLength(1);

    const retry = await browser.send('get', `${R}?retry=true`);
    expect(retry.status).toBe(202);
    expect(jobsFor(file.id)).toHaveLength(2);
    expect(
      (await unscopedPrisma.resumeFile.findUniqueOrThrow({ where: { id: file.id } })).status,
    ).toBe('PENDING');
  });

  it('is for students only', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    expect(errorCode(await browser.send('get', R))).toBe('FORBIDDEN');
    expect((await new Browser(app).send('get', R)).status).toBe(401);
  });

  it('isolates resume files by tenant', () =>
    expectTenantIsolation((db) => ({
      create: async () => {
        const dept = await db.department.create({
          data: { code: 'IT', name: 'IT' } as Prisma.DepartmentUncheckedCreateInput,
        });
        const user = await db.user.create({
          data: {
            email: `${randomUUID()}@x.test`,
            name: 'S',
            role: 'STUDENT',
          },
        });
        const p = await db.studentProfile.create({
          data: {
            userId: user.id,
            regNo: randomUUID().slice(0, 8),
            departmentId: dept.id,
            graduationYear: 2027,
          } as Prisma.StudentProfileUncheckedCreateInput,
        });
        return createResumeRepository(db).findOrCreate(p.id, 'hash', { name: 'S' });
      },
      read: (id) => createResumeRepository(db).find(id),
      update: (id) => db.resumeFile.update({ where: { id }, data: { status: 'READY' } }),
      remove: (id) => db.resumeFile.delete({ where: { id } }),
    })));
});

describe('a student in another college', () => {
  it('gets their own resume only', async () => {
    const { browser, profile } = await student(collegeB);
    await browser.send('get', R);
    const files = await unscopedPrisma.resumeFile.findMany({ where: { studentId: profile.id } });
    expect(files.map((f) => f.institutionId)).toEqual([collegeB.id]);
  });
});
