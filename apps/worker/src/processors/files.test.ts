import { randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFileProcessor } from './files.js';

const files = new Map<string, Buffer>();
const process = createFileProcessor({
  storage: {
    get: (key) => Promise.resolve(files.get(key) ?? Buffer.alloc(0)),
    getIfExists: (key) => Promise.resolve(files.get(key) ?? null),
    put: (key, body) => {
      files.set(key, body);
      return Promise.resolve();
    },
    delete: (key) => {
      files.delete(key);
      return Promise.resolve();
    },
  },
  logger: pino({ level: 'silent' }),
});

let college = '';
beforeAll(async () => {
  college = await createTestTenant();
}, 30_000);
afterAll(() => dropTenants([college]));

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(200)]);

/** Stores `body` and records an upload that declares `mimeType`, as the API would. */
async function uploaded(body: Buffer | null, mimeType: string, fileName: string, size?: number) {
  const id = `c${randomBytes(12).toString('hex')}`;
  const storageKey = `${college}/student-document/${id}`;
  if (body) files.set(`incoming/${storageKey}`, body);
  await unscopedPrisma.upload.create({
    data: {
      id,
      institutionId: college,
      storageKey,
      purpose: 'STUDENT_DOCUMENT',
      fileName,
      mimeType,
      sizeBytes: size ?? body?.length ?? 100,
      createdById: 'student',
    },
  });
  await process({
    name: 'verify-upload',
    data: { uploadId: id, institutionId: college },
  } as Job);
  return {
    key: storageKey,
    row: await unscopedPrisma.upload.findUniqueOrThrow({ where: { id } }),
  };
}

describe('verify-upload', () => {
  it('moves a real PDF, untouched, from the holding key to its key', async () => {
    const { key, row } = await uploaded(PDF, 'application/pdf', 'marksheet.pdf');
    expect(row.status).toBe('READY');
    expect(files.get(key)).toEqual(PDF);
    expect(files.has(`incoming/${key}`)).toBe(false);
  });

  it('rejects and deletes a PDF uploaded with a JPG name and type', async () => {
    const { key, row } = await uploaded(PDF, 'image/jpeg', 'marksheet.jpg');
    expect(row.status).toBe('FAILED');
    expect(row.failureReason).toBe('The file is not really a JPG image.');
    expect(files.has(key)).toBe(false);
    expect(files.has(`incoming/${key}`)).toBe(false);
  });

  it('refuses a small PNG that claims enormous dimensions', async () => {
    const chunk = (type: string, data: Buffer) => {
      const body = Buffer.concat([Buffer.from(type), data]);
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(12_000, 0); // width
    ihdr.writeUInt32BE(12_000, 4); // height: 144 megapixels, over our cap, under sharp's own
    ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
    const bomb = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(Buffer.alloc(1000))),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    const { row } = await uploaded(bomb, 'image/png', 'bomb.png');
    expect(row).toMatchObject({ status: 'FAILED', failureReason: 'The image could not be read.' });
  });

  it('removes EXIF data from photos and keeps them viewable', async () => {
    const photo = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#336699' },
    })
      .jpeg()
      .withExif({ IFD0: { Artist: 'Sample Student', Copyright: 'Somewhere private' } })
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();

    const { key, row } = await uploaded(photo, 'image/jpeg', 'photo.jpg');
    expect(row.status).toBe('READY');
    const stored = files.get(key)!;
    expect(row.sizeBytes).toBe(stored.length);
    const meta = await sharp(stored).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe('jpeg');
  });

  it('fails a file that was never put in storage', async () => {
    const { row } = await uploaded(null, 'application/pdf', 'missing.pdf');
    expect(row).toMatchObject({ status: 'FAILED', failureReason: 'The file was never uploaded.' });
  });

  it('fails a file whose size differs from the one declared', async () => {
    const { key, row } = await uploaded(PDF, 'application/pdf', 'big.pdf', 10);
    expect(row.status).toBe('FAILED');
    expect(files.has(key)).toBe(false);
    expect(files.has(`incoming/${key}`)).toBe(false);
  });

  it('fails a PNG header with an unreadable body', async () => {
    const fake = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      randomBytes(64),
    ]);
    const { row } = await uploaded(fake, 'image/png', 'broken.png');
    expect(row).toMatchObject({ status: 'FAILED', failureReason: 'The image could not be read.' });
  });

  it('never serves bytes put on the holding key after the checks', async () => {
    const { key, row } = await uploaded(PDF, 'application/pdf', 'again.pdf');
    // The pre-signed URL can still be valid: someone PUTs other bytes and the job runs again.
    files.set(`incoming/${key}`, Buffer.from('<html>not a pdf</html>'));
    await process({
      name: 'verify-upload',
      data: { uploadId: row.id, institutionId: college },
    } as Job);
    expect(files.get(key)).toEqual(PDF);
    expect((await unscopedPrisma.upload.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      'READY',
    );
  });
});
