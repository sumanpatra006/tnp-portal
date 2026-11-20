import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createAuditRepository } from './audit.repository.js';
import { auditRecord, createAuditService } from './audit.service.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const audit = createAuditService();

type Page = {
  data: Array<{ id: string; action: string; entityType: string }>;
  nextCursor: string | null;
};

async function officerOf(college: { id: string; slug: string }) {
  const officer = await makeUser(college.id, { role: 'TNP_OFFICER', twoFactor: true });
  const browser = new Browser(app);
  await browser.signIn(officer, college.slug);
  return { officer, browser };
}

describe('audit service', () => {
  it('never stores password hashes, TOTP secrets or token hashes, at any depth', async () => {
    const entityId = randomUUID();
    await audit.log({
      institutionId: collegeA.id,
      actorId: null,
      action: 'test.secrets',
      entityType: 'Test',
      entityId,
      before: { passwordHash: '$argon2id$x', name: 'Before', nested: { totpSecret: 'v1.a.b.c' } },
      after: { tokens: [{ tokenHash: 'abc', label: 'kept' }], name: 'After', at: new Date(0) },
    });
    const row = await unscopedPrisma.auditLog.findFirstOrThrow({ where: { entityId } });
    expect(row.institutionId).toBe(collegeA.id);
    expect(row.before).toEqual({ name: 'Before', nested: {} });
    expect(row.after).toEqual({
      tokens: [{ label: 'kept' }],
      name: 'After',
      at: '1970-01-01T00:00:00.000Z',
    });
    expect(JSON.stringify(row)).not.toMatch(/argon2id|v1\.a\.b\.c|"abc"/);
  });

  it('record() applies the same scrubbing for rows written inside a transaction', () => {
    const row = auditRecord({
      institutionId: null,
      actorId: 'u',
      action: 'x.y',
      entityType: 'User',
      entityId: 'u',
      after: { passwordHash: 'h', role: 'TNP_STAFF' },
    });
    expect(row.after).toEqual({ role: 'TNP_STAFF' });
    expect(row.before).toBeUndefined();
  });

  it('keeps each institution’s rows to itself', () =>
    expectTenantIsolation((db) => {
      const repo = createAuditRepository(db);
      return {
        create: () => {
          // The tenant client stamps institutionId itself (and refuses any other value).
          const { institutionId: _, ...row } = auditRecord({
            institutionId: null,
            actorId: null,
            action: 'test.isolation',
            entityType: 'Test',
            entityId: randomUUID(),
          });
          return repo.create(row);
        },
        read: async (id) => (await repo.list({ limit: 100 })).find((row) => row.id === id) ?? null,
      };
    }));
});

describe('GET /audit', () => {
  it('lists only the officer’s own institution, filtered and paged', async () => {
    const { officer, browser } = await officerOf(collegeA);
    const marker = `Marker${randomUUID().slice(0, 8)}`;
    for (const college of [collegeA, collegeA, collegeA, collegeB]) {
      await audit.log({
        institutionId: college.id,
        actorId: officer.id,
        action: 'test.listed',
        entityType: marker,
        entityId: randomUUID(),
      });
    }

    const seen: Page['data'] = [];
    let cursor: string | null = null;
    do {
      const res = await browser.send(
        'get',
        `/api/v1/audit?entityType=${marker}&limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      );
      expect(res.status).toBe(200);
      const page = res.body as Page;
      seen.push(...page.data);
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(3);
    expect(seen.every((row) => row.entityType === marker)).toBe(true);

    const byActor = (await browser.send('get', `/api/v1/audit?actorId=${officer.id}&limit=100`))
      .body as Page;
    expect(byActor.data.map((r) => r.action)).toEqual(
      expect.arrayContaining(['test.listed', 'auth.login_success']),
    );

    const future = new Date(Date.now() + 60_000).toISOString();
    const none = (await browser.send('get', `/api/v1/audit?entityType=${marker}&from=${future}`))
      .body as Page;
    expect(none.data).toHaveLength(0);
    const past = new Date(Date.now() - 60_000).toISOString();
    const until = (await browser.send('get', `/api/v1/audit?entityType=${marker}&to=${past}`))
      .body as Page;
    expect(until.data).toHaveLength(0);
  });

  it('rejects unknown filters', async () => {
    const { browser } = await officerOf(collegeA);
    const res = await browser.send('get', '/api/v1/audit?institutionId=x');
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('needs audit:read', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.login(staff.email, collegeA.slug);
    expect(errorCode(await browser.send('get', '/api/v1/audit'))).toBe('FORBIDDEN');
    expect((await new Browser(app).send('get', '/api/v1/audit')).status).toBe(401);
  });

  it('has no way to change or delete audit rows', async () => {
    const { browser } = await officerOf(collegeA);
    const row = await unscopedPrisma.auditLog.findFirstOrThrow({
      where: { institutionId: collegeA.id },
    });
    for (const method of ['patch', 'delete'] as const) {
      const res = await browser.send(method, `/api/v1/audit/${row.id}`, { action: 'x' });
      expect(res.status).toBe(404);
    }
    expect(await unscopedPrisma.auditLog.findUnique({ where: { id: row.id } })).toEqual(row);
  });
});
