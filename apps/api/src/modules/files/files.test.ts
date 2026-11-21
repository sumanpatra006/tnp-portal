import { unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createFilesRepository } from './files.repository.js';

const { app, fileJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

type Role = 'STUDENT' | 'TNP_STAFF' | 'RECRUITER';
async function signedIn(college: { id: string; slug: string }, role: Role = 'STUDENT') {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

const PDF = {
  purpose: 'STUDENT_DOCUMENT',
  fileName: 'marksheet.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
};

const requestUrl = (browser: Browser, body: object = PDF) =>
  browser.send('post', '/api/v1/files/upload-url', body);
const viewUrl = (browser: Browser, key: string) =>
  browser.send('get', `/api/v1/files/${encodeURIComponent(key)}/url`);

/** An upload the worker has checked, owned by `browser`'s user. */
async function readyUpload(browser: Browser) {
  const { storageKey } = (await requestUrl(browser)).body as { storageKey: string };
  await unscopedPrisma.upload.update({ where: { storageKey }, data: { status: 'READY' } });
  return storageKey;
}

describe('POST /files/upload-url', () => {
  it('records the upload and returns a signed PUT URL under the tenant prefix', async () => {
    const { browser, user } = await signedIn(collegeA);
    const res = await requestUrl(browser);

    expect(res.status).toBe(201);
    const body = res.body as { uploadUrl: string; storageKey: string; headers: object };
    expect(body.storageKey).toMatch(new RegExp(`^${collegeA.id}/student-document/c[a-z0-9]{24}$`));
    // The browser writes to a holding key; only the worker writes the key that is served.
    expect(body.uploadUrl).toBe(`https://storage.test/incoming/${body.storageKey}?put`);
    expect(body.headers).toEqual({ 'Content-Type': 'application/pdf' });
    const row = await unscopedPrisma.upload.findUniqueOrThrow({
      where: { storageKey: body.storageKey },
    });
    expect(row).toMatchObject({
      institutionId: collegeA.id,
      createdById: user.id,
      status: 'PENDING',
      sizeBytes: 2048,
    });
  });

  it.each([
    ['a type that is not PDF, JPG or PNG', { mimeType: 'image/gif', fileName: 'a.gif' }],
    ['an extension that does not match the type', { fileName: 'marksheet.jpg' }],
    ['a file over 5 MB', { sizeBytes: 5 * 1024 * 1024 + 1 }],
    ['a PDF as a profile photo', { purpose: 'PROFILE_PHOTO' }],
  ])('refuses %s', async (_label, change) => {
    const { browser } = await signedIn(collegeA);
    const res = await requestUrl(browser, { ...PDF, ...change });
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('refuses roles that cannot upload student files', async () => {
    const { browser } = await signedIn(collegeA, 'RECRUITER');
    expect((await requestUrl(browser)).status).toBe(403);
  });

  it('ignores an institutionId sent by the client', async () => {
    const { browser } = await signedIn(collegeA);
    const res = await requestUrl(browser, { ...PDF, institutionId: collegeB.id });
    expect(res.status).toBe(400);
  });
});

describe('POST /files/confirm', () => {
  it('queues the checks once, however often it is called', async () => {
    const { browser } = await signedIn(collegeA);
    const { storageKey } = (await requestUrl(browser)).body as { storageKey: string };
    const id = storageKey.split('/')[2];

    for (let i = 0; i < 2; i++) {
      const res = await browser.send('post', '/api/v1/files/confirm', { storageKey });
      expect(res.status).toBe(202);
      expect((res.body as { upload: { status: string } }).upload.status).toBe('PENDING');
    }
    expect(fileJobs.filter((j) => j.payload.uploadId === id)).toEqual([
      {
        name: 'verify-upload',
        payload: { uploadId: id, institutionId: collegeA.id },
        jobId: `verify-upload-${id}`,
      },
    ]);
  });

  it("refuses someone else's upload", async () => {
    const { browser } = await signedIn(collegeA);
    const { storageKey } = (await requestUrl(browser)).body as { storageKey: string };
    const other = await signedIn(collegeA);
    const res = await other.browser.send('post', '/api/v1/files/confirm', { storageKey });
    expect(res.status).toBe(404);
  });
});

describe('GET /files/:key/url', () => {
  it('gives the uploader and T&P staff a short-lived view link', async () => {
    const { browser } = await signedIn(collegeA);
    const key = await readyUpload(browser);
    const staff = await signedIn(collegeA, 'TNP_STAFF');

    for (const b of [browser, staff.browser]) {
      const res = await viewUrl(b, key);
      expect(res.status).toBe(200);
      const { url, expiresAt } = res.body as { url: string; expiresAt: string };
      expect(url).toBe(`https://storage.test/${key}?view`);
      const minutes = (Date.parse(expiresAt) - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(9);
      expect(minutes).toBeLessThanOrEqual(10);
    }
  });

  it("hides a file from another student and from another college's staff", async () => {
    const { browser } = await signedIn(collegeA);
    const key = await readyUpload(browser);

    const classmate = await signedIn(collegeA);
    expect((await viewUrl(classmate.browser, key)).status).toBe(404);
    const otherStaff = await signedIn(collegeB, 'TNP_STAFF');
    expect((await viewUrl(otherStaff.browser, key)).status).toBe(404);
  });

  it('holds back files that are not checked yet or failed the checks', async () => {
    const { browser } = await signedIn(collegeA);
    const { storageKey } = (await requestUrl(browser)).body as { storageKey: string };
    expect((await viewUrl(browser, storageKey)).status).toBe(409);

    await unscopedPrisma.upload.update({ where: { storageKey }, data: { status: 'FAILED' } });
    expect((await viewUrl(browser, storageKey)).status).toBe(404);
  });

  it('refuses keys it never issued', async () => {
    const { browser } = await signedIn(collegeA);
    const res = await viewUrl(browser, '../../etc/passwd');
    expect([400, 404]).toContain(res.status);
  });
});

describe('files repository', () => {
  it('is tenant-isolated', () =>
    expectTenantIsolation((db) => ({
      create: async () => {
        const id = `c${Date.now().toString(36)}isolation`;
        return createFilesRepository(db).create({
          id,
          storageKey: `cx/student-document/${id}`,
          purpose: 'STUDENT_DOCUMENT',
          fileName: 'a.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1,
          createdById: 'someone',
        });
      },
      read: (id) => db.upload.findFirst({ where: { id } }),
      update: (id) => db.upload.update({ where: { id }, data: { status: 'READY' } }),
      remove: (id) => db.upload.delete({ where: { id } }),
    })));
});
