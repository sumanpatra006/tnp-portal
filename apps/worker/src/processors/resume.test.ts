import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import { toResumeData, type ResumeInput } from '@tnp/shared';
import { renderResume } from '@tnp/ui/resume';
import type { Job } from 'bullmq';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createResumeProcessor } from './resume.js';
import { diplomaMech, fullCse, sparse } from './resume.fixtures.js';

const stored = new Map<string, Buffer>();
// Creating the processor registers the resume fonts.
const run = createResumeProcessor({
  storage: {
    put: (key, body) => {
      stored.set(key, body);
      return Promise.resolve();
    },
  },
  logger: pino({ level: 'silent' }),
});

/** The PDF's text, one line per text line, as a PDF reader extracts it. */
async function pdfText(pdf: Buffer) {
  const doc = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise;
  let text = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    for (const item of content.items) {
      if (!('str' in item)) continue;
      text += item.str + (item.hasEOL ? '\n' : '');
    }
  }
  return `${text.replace(/[ \t]+\n/g, '\n').trim()}\n`;
}

const fixture = (name: string) => new URL(`./__fixtures__/resume-${name}.txt`, import.meta.url);

describe('resume golden files', () => {
  it.each<[string, ResumeInput]>([
    ['full-cse', fullCse],
    ['diploma-mech', diplomaMech],
    ['sparse', sparse],
  ])('%s renders the expected text in under 2 s', async (name, profile) => {
    const started = performance.now();
    const pdf = await renderResume(toResumeData(profile));
    expect(performance.now() - started).toBeLessThan(2000);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

    const text = await pdfText(pdf);
    // UPDATE_GOLDEN=1 rewrites the fixtures after a deliberate template change.
    if (process.env.UPDATE_GOLDEN) {
      writeFileSync(fixture(name), text);
    }
    expect(text).toBe(readFileSync(fixture(name), 'utf8'));
  });
});

describe('resume processor', () => {
  let institutionId = '';
  let studentId = '';

  beforeAll(async () => {
    institutionId = await createTestTenant();
    const dept = await unscopedPrisma.department.create({
      data: { institutionId, code: 'CSE', name: 'CSE' },
    });
    const user = await unscopedPrisma.user.create({
      data: { institutionId, email: `${randomUUID()}@x.test`, name: 'S', role: 'STUDENT' },
    });
    ({ id: studentId } = await unscopedPrisma.studentProfile.create({
      data: {
        institutionId,
        userId: user.id,
        regNo: 'R1',
        departmentId: dept.id,
        graduationYear: 2027,
      },
    }));
  }, 30_000);

  afterAll(() => dropTenants([institutionId]));

  const job = (resumeFileId: string, attemptsMade = 0) =>
    ({
      id: randomUUID(),
      name: 'resume',
      data: { institutionId, resumeFileId },
      attemptsMade,
      opts: { attempts: 3 },
    }) as unknown as Job;

  const pending = (data: unknown) =>
    unscopedPrisma.resumeFile.create({
      data: { institutionId, studentId, dataHash: randomUUID(), data: data as object },
    });

  it('renders a pending file, stores it and marks it READY, once', async () => {
    const file = await pending(toResumeData(fullCse));
    await run(job(file.id));
    const after = await unscopedPrisma.resumeFile.findUniqueOrThrow({ where: { id: file.id } });
    const key = `${institutionId}/resume/${file.id}`;
    expect(after).toMatchObject({ status: 'READY', storageKey: key });
    expect(after.renderMs).toBeGreaterThanOrEqual(0);
    expect(stored.get(key)?.subarray(0, 5).toString()).toBe('%PDF-');

    stored.delete(key);
    await run(job(file.id));
    expect(stored.has(key)).toBe(false);
  });

  it('marks the file FAILED only when the last try fails', async () => {
    const file = await pending({ name: 'Broken', contacts: [], sections: 'not a list' });
    await expect(run(job(file.id, 0))).rejects.toThrow();
    expect(
      (await unscopedPrisma.resumeFile.findUniqueOrThrow({ where: { id: file.id } })).status,
    ).toBe('PENDING');
    await expect(run(job(file.id, 2))).rejects.toThrow();
    expect(
      (await unscopedPrisma.resumeFile.findUniqueOrThrow({ where: { id: file.id } })).status,
    ).toBe('FAILED');
  });

  it('skips a file that is gone', async () => {
    await expect(run(job('cjld2cjxh0000qzrmn831i7rn'))).resolves.toBeUndefined();
  });
});
