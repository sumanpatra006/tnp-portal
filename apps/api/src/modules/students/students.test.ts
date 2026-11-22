import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { StudentProfileDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createStudentsRepository } from './students.repository.js';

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
const P = '/api/v1/me/profile';

/** A signed-in student with an empty profile. */
async function student(college: College) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: departments.get(college.id) ?? '',
      graduationYear: 2027,
    },
  });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user, profile };
}

/** A checked upload owned by `userId`, as the files module leaves it. */
async function upload(
  college: College,
  userId: string,
  purpose: 'STUDENT_DOCUMENT' | 'PROFILE_PHOTO' = 'STUDENT_DOCUMENT',
  status: 'READY' | 'PENDING' = 'READY',
) {
  const id = `c${randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const segment = purpose === 'PROFILE_PHOTO' ? 'profile-photo' : 'student-document';
  const row = await unscopedPrisma.upload.create({
    data: {
      id,
      institutionId: college.id,
      storageKey: `${college.id}/${segment}/${id}`,
      purpose,
      fileName: purpose === 'PROFILE_PHOTO' ? 'me.jpg' : 'marksheet.pdf',
      mimeType: purpose === 'PROFILE_PHOTO' ? 'image/jpeg' : 'application/pdf',
      sizeBytes: 1000,
      status,
      createdById: userId,
    },
  });
  return row.storageKey;
}

const profileOf = (res: { body: unknown }) => (res.body as { profile: StudentProfileDto }).profile;

const TENTH = { level: 'TENTH', scoreType: 'PERCENTAGE', score: 91.4, passingYear: 2021 };
const TWELFTH = { level: 'TWELFTH', scoreType: 'PERCENTAGE', score: 88, passingYear: 2023 };
const SEM1 = {
  level: 'UG_SEMESTER',
  semester: 1,
  scoreType: 'SGPA',
  score: 8.4,
  passingYear: 2024,
};
const EXPERIENCE = {
  type: 'INTERNSHIP',
  title: 'Intern',
  organisation: 'Example Labs',
  location: 'Pune',
  startDate: '2026-05-01',
  endDate: '2026-07-01',
};

describe('GET /me/profile', () => {
  it('returns the profile with everything it still lacks', async () => {
    const { browser, profile } = await student(collegeA);
    const res = await browser.send('get', P);
    expect(res.status).toBe(200);
    const body = profileOf(res);
    expect(body).toMatchObject({ id: profile.id, regNo: profile.regNo, profileCompleted: false });
    expect(body.department.code).toBe('CSE');
    expect(body.missing).toHaveLength(7);
  });

  it('is only for students', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    expect((await browser.send('get', P)).status).toBe(403);
  });
});

describe('completeness', () => {
  it('turns complete once every requirement is met, and back when one goes', async () => {
    const { browser, user, profile } = await student(collegeA);
    for (const result of [TENTH, TWELFTH, SEM1]) {
      expect((await browser.send('post', `${P}/academics`, result)).status).toBe(201);
    }
    await browser.send('patch', P, {
      cgpa: 8.4,
      photoKey: await upload(collegeA, user.id, 'PROFILE_PHOTO'),
    });
    await browser.send('post', `${P}/documents`, {
      storageKey: await upload(collegeA, user.id),
      type: 'TENTH_MARKSHEET',
    });
    let res = await browser.send('post', `${P}/documents`, {
      storageKey: await upload(collegeA, user.id),
      type: 'TWELFTH_MARKSHEET',
    });
    expect(res.status).toBe(201);
    expect(profileOf(res)).toMatchObject({ missing: [], profileCompleted: true });
    expect(
      (await unscopedPrisma.studentProfile.findUniqueOrThrow({ where: { id: profile.id } }))
        .profileCompleted,
    ).toBe(true);

    const twelfth = profileOf(res).documents.find((d) => d.type === 'TWELFTH_MARKSHEET');
    res = await browser.send('delete', `${P}/documents/${twelfth?.id}`);
    expect(profileOf(res)).toMatchObject({
      missing: ['TWELFTH_OR_DIPLOMA_MARKSHEET'],
      profileCompleted: false,
    });
  });
});

describe('profile fields', () => {
  it('stores personal details, links and skills', async () => {
    const { browser } = await student(collegeA);
    const res = await browser.send('patch', P, {
      gender: 'FEMALE',
      dateOfBirth: '2004-02-29',
      skills: ['TypeScript', 'SQL'],
      githubUrl: 'https://github.com/sample',
      activeBacklogs: 1,
      totalBacklogs: 2,
    });
    expect(res.status).toBe(200);
    expect(profileOf(res)).toMatchObject({
      gender: 'FEMALE',
      dateOfBirth: '2004-02-29',
      skills: ['TypeScript', 'SQL'],
      githubUrl: 'https://github.com/sample',
      activeBacklogs: 1,
    });
  });

  it('stores a phone number on the student, and grouped skills', async () => {
    const { browser, user } = await student(collegeA);
    const res = await browser.send('patch', P, {
      phone: '098765 43210',
      skillLanguages: ['Java', 'Python'],
      skillFrameworks: ['Spring Boot'],
      skillTools: ['Git'],
      skillLibraries: ['pandas'],
      skills: ['Public speaking'],
    });
    expect(res.status).toBe(200);
    expect(profileOf(res)).toMatchObject({
      phone: '+919876543210',
      skillLanguages: ['Java', 'Python'],
      skillFrameworks: ['Spring Boot'],
      skillTools: ['Git'],
      skillLibraries: ['pandas'],
      skills: ['Public speaking'],
    });
    const row = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.phone).toBe('+919876543210');

    expect((await browser.send('patch', P, { phone: '12345' })).status).toBe(400);
    expect(profileOf(await browser.send('patch', P, { phone: null })).phone).toBeNull();
  });

  it('refuses more active than total backlogs', async () => {
    const { browser } = await student(collegeA);
    const res = await browser.send('patch', P, { activeBacklogs: 3 });
    expect(res.status).toBe(400);
  });

  it('accepts only a checked photo of the student’s own', async () => {
    const { browser, user } = await student(collegeA);
    const other = await student(collegeA);
    for (const key of [
      await upload(collegeA, other.user.id, 'PROFILE_PHOTO'),
      await upload(collegeA, user.id, 'PROFILE_PHOTO', 'PENDING'),
      await upload(collegeA, user.id, 'STUDENT_DOCUMENT'),
    ]) {
      const res = await browser.send('patch', P, { photoKey: key });
      expect(res.status).toBe(400);
      expect(errorCode(res)).toBe('FILE_INVALID');
    }
  });

  it("holds grade points to the college's CGPA scale", async () => {
    await unscopedPrisma.institution.update({ where: { id: collegeB.id }, data: { cgpaScale: 4 } });
    try {
      const { browser } = await student(collegeB);
      expect((await browser.send('patch', P, { cgpa: 8.1 })).status).toBe(400);
      expect((await browser.send('patch', P, { cgpa: 3.6 })).status).toBe(200);
      expect((await browser.send('post', `${P}/academics`, SEM1)).status).toBe(400);
    } finally {
      await unscopedPrisma.institution.update({
        where: { id: collegeB.id },
        data: { cgpaScale: 10 },
      });
    }
  });
});

describe('once verified', () => {
  async function verified() {
    const s = await student(collegeA);
    const academic = profileOf(await s.browser.send('post', `${P}/academics`, TENTH)).academics[0];
    let res = await s.browser.send('post', `${P}/documents`, {
      storageKey: await upload(collegeA, s.user.id),
      type: 'TENTH_MARKSHEET',
    });
    const doc = profileOf(res).documents[0];
    res = await s.browser.send('post', `${P}/documents`, {
      storageKey: await upload(collegeA, s.user.id),
      type: 'IDENTITY_CARD',
    });
    const pendingDoc = profileOf(res).documents[1];
    await unscopedPrisma.document.update({ where: { id: doc?.id }, data: { status: 'VERIFIED' } });
    await unscopedPrisma.studentProfile.update({
      where: { id: s.profile.id },
      data: { verificationStatus: 'VERIFIED' },
    });
    return {
      ...s,
      academicId: academic?.id ?? '',
      docId: doc?.id ?? '',
      pendingDocId: pendingDoc?.id,
    };
  }

  it('locks academic profile fields and names them', async () => {
    const { browser } = await verified();
    const res = await browser.send('patch', P, { cgpa: 9.9, gapYears: 0 });
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('FIELD_LOCKED');
    expect((res.body as { error: { details: unknown } }).error.details).toEqual({
      fields: ['cgpa', 'gapYears'],
    });
  });

  it('still lets the student change skills and links', async () => {
    const { browser } = await verified();
    expect((await browser.send('patch', P, { skills: ['Go'] })).status).toBe(200);
  });

  it('locks academic results', async () => {
    const { browser, academicId } = await verified();
    for (const res of [
      await browser.send('post', `${P}/academics`, TWELFTH),
      await browser.send('put', `${P}/academics/${academicId}`, { ...TENTH, score: 99 }),
      await browser.send('delete', `${P}/academics/${academicId}`),
    ]) {
      expect(res.status).toBe(409);
      expect(errorCode(res)).toBe('FIELD_LOCKED');
    }
  });

  it('locks verified documents but not ones still pending', async () => {
    const { browser, docId, pendingDocId } = await verified();
    const res = await browser.send('delete', `${P}/documents/${docId}`);
    expect(errorCode(res)).toBe('FIELD_LOCKED');
    expect((await browser.send('delete', `${P}/documents/${pendingDocId}`)).status).toBe(200);
  });
});

describe('ownership', () => {
  it("cannot change or remove another student's rows, in the same college or another", async () => {
    const owner = await student(collegeA);
    let res = await owner.browser.send('post', `${P}/experiences`, EXPERIENCE);
    const experienceId = profileOf(res).experiences[0]?.id ?? '';
    const ACTIVITY = { kind: 'ACHIEVEMENT', title: 'Hackathon winner' };
    res = await owner.browser.send('post', `${P}/activities`, ACTIVITY);
    const activityId = profileOf(res).activities[0]?.id ?? '';
    res = await owner.browser.send('post', `${P}/academics`, TENTH);
    const academicId = profileOf(res).academics[0]?.id ?? '';

    for (const intruder of [await student(collegeA), await student(collegeB)]) {
      for (const attempt of [
        intruder.browser.send('put', `${P}/experiences/${experienceId}`, EXPERIENCE),
        intruder.browser.send('delete', `${P}/experiences/${experienceId}`),
        intruder.browser.send('put', `${P}/activities/${activityId}`, ACTIVITY),
        intruder.browser.send('delete', `${P}/activities/${activityId}`),
        intruder.browser.send('put', `${P}/academics/${academicId}`, TENTH),
        intruder.browser.send('delete', `${P}/academics/${academicId}`),
      ]) {
        expect((await attempt).status).toBe(404);
      }
    }
    const after = profileOf(await owner.browser.send('get', P));
    expect(after.experiences).toHaveLength(1);
    expect(after.activities).toHaveLength(1);
    expect(after.academics).toHaveLength(1);
  });

  it("cannot attach or link another student's document", async () => {
    const owner = await student(collegeA);
    const ownerKey = await upload(collegeA, owner.user.id);
    const res = await owner.browser.send('post', `${P}/documents`, {
      storageKey: ownerKey,
      type: 'TENTH_MARKSHEET',
    });
    const docId = profileOf(res).documents[0]?.id;

    const intruder = await student(collegeA);
    const attach = await intruder.browser.send('post', `${P}/documents`, {
      storageKey: await upload(collegeA, owner.user.id),
      type: 'TENTH_MARKSHEET',
    });
    expect(errorCode(attach)).toBe('FILE_INVALID');
    const link = await intruder.browser.send('post', `${P}/academics`, {
      ...TENTH,
      documentId: docId,
    });
    expect(link.status).toBe(400);
  });

  it('refuses the same upload twice', async () => {
    const { browser, user } = await student(collegeA);
    const storageKey = await upload(collegeA, user.id);
    const body = { storageKey, type: 'TENTH_MARKSHEET' };
    expect((await browser.send('post', `${P}/documents`, body)).status).toBe(201);
    expect((await browser.send('post', `${P}/documents`, body)).status).toBe(409);
  });

  it('refuses a second result for the same level', async () => {
    const { browser } = await student(collegeA);
    await browser.send('post', `${P}/academics`, TENTH);
    const res = await browser.send('post', `${P}/academics`, { ...TENTH, score: 70 });
    expect(res.status).toBe(409);
  });
});

describe('experiences, projects and certifications', () => {
  it('adds, replaces and removes each', async () => {
    const { browser } = await student(collegeA);
    const cases = [
      ['experiences', EXPERIENCE, { title: 'Senior intern' }],
      ['projects', { title: 'Bus planner', techStack: ['Go'] }, { title: 'Route planner' }],
      ['certifications', { name: 'Cloud basics', issuer: 'Example' }, { name: 'Cloud advanced' }],
      [
        'activities',
        {
          kind: 'POSITION_OF_RESPONSIBILITY',
          title: 'Club secretary',
          organisation: 'Coding club',
        },
        { title: 'Club president', description: 'Ran weekly contests.\nGrew the club to 200.' },
      ],
    ] as const;
    for (const [path, body, change] of cases) {
      let res = await browser.send('post', `${P}/${path}`, body);
      expect(res.status).toBe(201);
      const id = profileOf(res)[path][0]?.id;
      res = await browser.send('put', `${P}/${path}/${id}`, { ...body, ...change });
      expect(res.status).toBe(200);
      expect(profileOf(res)[path][0]).toMatchObject(change);
      res = await browser.send('delete', `${P}/${path}/${id}`);
      expect(profileOf(res)[path]).toHaveLength(0);
    }
  });

  it('refuses an end date before the start', async () => {
    const { browser } = await student(collegeA);
    const res = await browser.send('post', `${P}/experiences`, {
      ...EXPERIENCE,
      endDate: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });
});

describe('students repository', () => {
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
        return createStudentsRepository(db).experiences.create({
          studentId: profile.id,
          type: 'JOB',
          title: 't',
          organisation: 'o',
          startDate: new Date('2026-01-01'),
        });
      },
      read: (id) => db.experience.findFirst({ where: { id } }),
      update: (id) => db.experience.update({ where: { id }, data: { title: 'changed' } }),
      remove: (id) => db.experience.delete({ where: { id } }),
    })));
});
