import { forTenant, unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createSettingsRepository } from './settings.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

beforeAll(async () => {
  // Sign-up and the migration give every real college one; test colleges start bare.
  for (const id of [collegeA.id, collegeB.id]) {
    await unscopedPrisma.placementPolicy.create({ data: { institutionId: id } });
  }
});

async function admin(college: { id: string; slug: string }) {
  const user = await makeUser(college.id, { role: 'COLLEGE_ADMIN', twoFactor: true });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

const audits = (institutionId: string, action: string) =>
  unscopedPrisma.auditLog.findMany({ where: { institutionId, action } });

describe('institution settings', () => {
  it('reads and changes the college’s settings and wizard progress', async () => {
    const { browser, user } = await admin(collegeA);
    const read = await browser.send('get', '/api/v1/institution');
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      institution: { id: collegeA.id, slug: collegeA.slug, cgpaScale: '10', onboardingStep: 1 },
    });

    const res = await browser.send('patch', '/api/v1/institution', {
      name: 'Renamed College',
      timezone: 'Asia/Dubai',
      cgpaScale: '4',
      onboardingStep: 3,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      institution: {
        name: 'Renamed College',
        timezone: 'Asia/Dubai',
        cgpaScale: '4',
        onboardingStep: 3,
        onboardingCompleted: false,
      },
    });

    const done = await browser.send('patch', '/api/v1/institution', { onboardingCompleted: true });
    expect(done.body).toMatchObject({ institution: { onboardingCompleted: true } });
    const rows = await audits(collegeA.id, 'institution.update');
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.every((r) => r.actorId === user.id)).toBe(true);
  });

  it('refuses unknown time zones, odd scales and fields it does not own', async () => {
    const { browser } = await admin(collegeA);
    for (const body of [
      { timezone: 'Mars/Olympus' },
      { cgpaScale: '11' },
      { cgpaScale: 'ten' },
      { onboardingStep: 7 },
      { slug: 'taken-over' },
      { institutionId: collegeB.id },
      {},
    ]) {
      const res = await browser.send('patch', '/api/v1/institution', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('is for college admins only; staff may only read the departments', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    for (const path of ['/api/v1/institution', '/api/v1/policy']) {
      expect((await browser.send('get', path)).status, path).toBe(403);
    }
    expect((await browser.send('get', '/api/v1/departments')).status).toBe(200);
    const add = await browser.send('post', '/api/v1/departments', { code: 'X', name: 'X' });
    expect(add.status).toBe(403);

    const student = await makeUser(collegeA.id, { role: 'STUDENT' });
    const studentBrowser = new Browser(app);
    await studentBrowser.signIn(student, collegeA.slug);
    expect((await studentBrowser.send('get', '/api/v1/departments')).status).toBe(403);
  });
});

describe('departments', () => {
  it('adds, lists, renames and turns off departments, audited', async () => {
    const { browser } = await admin(collegeA);
    const created = await browser.send('post', '/api/v1/departments', {
      code: 'cse_aiml',
      name: 'CSE (AI and ML)',
    });
    expect(created.status).toBe(201);
    const { id, code } = (created.body as { department: { id: string; code: string } }).department;
    expect(code).toBe('CSE_AIML');

    const duplicate = await browser.send('post', '/api/v1/departments', {
      code: 'CSE_AIML',
      name: 'Again',
    });
    expect(duplicate.status).toBe(409);
    expect(errorCode(duplicate)).toBe('CONFLICT');

    const off = await browser.send('patch', `/api/v1/departments/${id}`, {
      name: 'AI and ML',
      isActive: false,
    });
    expect(off.body).toMatchObject({ department: { name: 'AI and ML', isActive: false } });

    const list = await browser.send('get', '/api/v1/departments');
    expect((list.body as { data: { id: string }[] }).data.map((d) => d.id)).toContain(id);
    expect(await audits(collegeA.id, 'department.create')).toHaveLength(1);
    expect(await audits(collegeA.id, 'department.update')).toHaveLength(1);
  });

  it('records the degree each department awards, for resumes', async () => {
    const { browser } = await admin(collegeA);
    const created = await browser.send('post', '/api/v1/departments', {
      code: 'MECH',
      name: 'Mechanical Engineering',
      degreeName: 'B.Tech in Mechanical Engineering',
    });
    expect(created.body).toMatchObject({
      department: { degreeName: 'B.Tech in Mechanical Engineering' },
    });
    const { id } = (created.body as { department: { id: string } }).department;
    const cleared = await browser.send('patch', `/api/v1/departments/${id}`, { degreeName: '' });
    expect(cleared.body).toMatchObject({ department: { degreeName: null } });
  });

  it('keeps each college to its own departments', async () => {
    const a = await admin(collegeA);
    const b = await admin(collegeB);
    const { department } = (
      await a.browser.send('post', '/api/v1/departments', { code: 'ECE', name: 'Electronics' })
    ).body as { department: { id: string } };

    const list = await b.browser.send('get', '/api/v1/departments');
    expect((list.body as { data: { id: string }[] }).data.map((d) => d.id)).not.toContain(
      department.id,
    );
    const edit = await b.browser.send('patch', `/api/v1/departments/${department.id}`, {
      name: 'Taken',
    });
    expect(edit.status).toBe(404);
    // The same code is free in another college.
    const same = await b.browser.send('post', '/api/v1/departments', { code: 'ECE', name: 'ECE' });
    expect(same.status).toBe(201);
  });

  it('keeps the repository tenant-scoped', async () => {
    await expectTenantIsolation((db) => {
      const repo = createSettingsRepository(db);
      return {
        create: async () =>
          (await repo.createDepartment({ code: 'ISO', name: 'Isolation' }, (entityId) => ({
            actorId: null,
            action: 'test',
            entityType: 'Department',
            entityId,
          }))) ?? { id: '' },
        read: async (id) => (await repo.departments()).find((d) => d.id === id) ?? null,
        update: (id) =>
          repo.updateDepartment(id, { name: 'Changed' }, () => ({
            actorId: null,
            action: 'test',
            entityType: 'Department',
            entityId: id,
          })),
      };
    });
    await unscopedPrisma.auditLog.deleteMany({ where: { action: 'test' } });
  });
});

describe('placement policy', () => {
  it('reads the default and replaces it, audited', async () => {
    const { browser } = await admin(collegeA);
    const read = await browser.send('get', '/api/v1/policy');
    expect(read.body).toEqual({
      policy: { maxOffers: 1, tiers: [], blockAfterAccept: true, allowUpgrade: true },
    });

    const policy = {
      maxOffers: 2,
      tiers: [
        { name: 'Regular', minCtcPaise: 0 },
        { name: 'Dream', minCtcPaise: 100_000_000 },
      ],
      blockAfterAccept: false,
      allowUpgrade: true,
    };
    const res = await browser.send('put', '/api/v1/policy', policy);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ policy });
    expect(await forTenant(collegeB.id).placementPolicy.findFirst()).toMatchObject({
      maxOffers: 1,
    });
    expect(await audits(collegeA.id, 'policy.update')).toHaveLength(1);
  });

  it('refuses tiers out of order', async () => {
    const { browser } = await admin(collegeA);
    const res = await browser.send('put', '/api/v1/policy', {
      maxOffers: 1,
      tiers: [
        { name: 'Dream', minCtcPaise: 100 },
        { name: 'Regular', minCtcPaise: 50 },
      ],
      blockAfterAccept: true,
      allowUpgrade: true,
    });
    expect(res.status).toBe(400);
  });
});
