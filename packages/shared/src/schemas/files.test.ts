import { describe, expect, it } from 'vitest';
import { sniffMimeType, storageKeySchema, uploadUrlRequestSchema } from './files.js';

const bytes = (...b: number[]) => Uint8Array.from(b);

describe('sniffMimeType', () => {
  it.each([
    [bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31), 'application/pdf'],
    [bytes(0xff, 0xd8, 0xff, 0xe0), 'image/jpeg'],
    [bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00), 'image/png'],
    [bytes(0x47, 0x49, 0x46, 0x38), null], // GIF
    [bytes(0x3c, 0x73, 0x76, 0x67), null], // <svg
    [bytes(0x25, 0x50), null], // too short
    [bytes(), null],
  ])('%o is %s', (input, expected) => {
    expect(sniffMimeType(input)).toBe(expected);
  });
});

describe('uploadUrlRequestSchema', () => {
  const ok = {
    purpose: 'STUDENT_DOCUMENT',
    fileName: 'Marksheet.PDF',
    mimeType: 'application/pdf',
    sizeBytes: 1000,
  };

  it('accepts a matching name, type and size', () => {
    expect(uploadUrlRequestSchema.safeParse(ok).success).toBe(true);
    expect(
      uploadUrlRequestSchema.safeParse({ ...ok, fileName: 'a.jpeg', mimeType: 'image/jpeg' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['another type', { mimeType: 'image/gif', fileName: 'a.gif' }],
    ['a name that does not match the type', { fileName: 'scan.jpg' }],
    ['more than 5 MB', { sizeBytes: 5 * 1024 * 1024 + 1 }],
    ['an empty file', { sizeBytes: 0 }],
    ['a PDF as a photo', { purpose: 'PROFILE_PHOTO' }],
  ])('refuses %s', (_label, change) => {
    expect(uploadUrlRequestSchema.safeParse({ ...ok, ...change }).success).toBe(false);
  });
});

describe('storageKeySchema', () => {
  it('accepts only keys shaped like the ones the API issues', () => {
    expect(storageKeySchema.safeParse('cabc12345678/student-document/cxyz12345678').success).toBe(
      true,
    );
    for (const bad of ['../etc/passwd', 'cabc12345678/student-document', 'a/b/c', 'C/X/Y']) {
      expect(storageKeySchema.safeParse(bad).success).toBe(false);
    }
  });
});
