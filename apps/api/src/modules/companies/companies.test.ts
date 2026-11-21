import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { CompanyDto, CompanyListItem } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createCompaniesRepository } from './companies.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const C = '/api/v1/companies';

async function staff(
  college: { id: string; slug: string },
  role: 'TNP_STAFF' | 'STUDENT' = 'TNP_STAFF',
) {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

const audits = (institutionId: string, action: string, entityId: string) =>
  unscopedPrisma.auditLog.findMany({ where: { institutionId, action, entityId } });

const company = (res: { body: unknown }) => (res.body as { company: CompanyDto }).company;

describe('companies', () => {
  it('adds, reads, changes and removes a company, with an audit row each time', async () => {
    const { browser, user } = await staff(collegeA);
    const created = await browser.send('post', C, {
      name: 'Acme Analytics',
      industry: 'Software',
      website: 'https://acme.example',
      notes: 'Visits in August.',
    });
    expect(created.status).toBe(201);
    const { id } = company(created);
    expect(company(created)).toMatchObject({ name: 'Acme Analytics', contacts: [] });

    const read = await browser.send('get', `${C}/${id}`);
    expect(company(read)).toMatchObject({ id, notes: 'Visits in August.' });

    const changed = await browser.send('patch', `${C}/${id}`, {
      industry: null,
      notes: 'Moved to July.',
    });
    expect(changed.status).toBe(200);
    expect(company(changed)).toMatchObject({ industry: null, notes: 'Moved to July.' });

    expect((await browser.send('delete', `${C}/${id}`)).status).toBe(204);
    expect((await browser.send('get', `${C}/${id}`)).status).toBe(404);
    // Soft delete: the row stays for placement history.
    const row = await unscopedPrisma.company.findUniqueOrThrow({ where: { id } });
    expect(row.deletedAt).not.toBeNull();

    for (const action of ['company.create', 'company.update', 'company.delete']) {
      const rows = await audits(collegeA.id, action, id);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.actorId).toBe(user.id);
    }
  });

  it('keeps names unique in the college, ignoring case, with a friendly conflict', async () => {
    const { browser } = await staff(collegeA);
    expect((await browser.send('post', C, { name: 'Globex' })).status).toBe(201);
    const twin = await browser.send('post', C, { name: 'GLOBEX' });
    expect(twin.status).toBe(409);
    expect(errorCode(twin)).toBe('CONFLICT');
    expect((twin.body as { error: { message: string } }).error.message).toBe(
      'There is already a company called GLOBEX.',
    );

    const other = company(await browser.send('post', C, { name: 'Initech' }));
    const rename = await browser.send('patch', `${C}/${other.id}`, { name: 'globex' });
    expect(rename.status).toBe(409);
    // Renaming to its own name in another case is fine.
    expect((await browser.send('patch', `${C}/${other.id}`, { name: 'INITECH' })).status).toBe(200);

    // Another college may use the same name.
    const { browser: b } = await staff(collegeB);
    expect((await b.send('post', C, { name: 'Globex' })).status).toBe(201);
  });

  it('refuses the name of a removed company', async () => {
    const { browser } = await staff(collegeA);
    const { id } = company(await browser.send('post', C, { name: 'Hooli' }));
    await browser.send('delete', `${C}/${id}`);
    const again = await browser.send('post', C, { name: 'hooli' });
    expect(again.status).toBe(409);
    expect((again.body as { error: { message: string } }).error.message).toMatch(/removed company/);
  });

  it('searches by name and pages through the list', async () => {
    const { browser } = await staff(collegeB);
    for (const name of ['Search Alpha', 'Search Beta', 'Search Gamma', 'Unrelated']) {
      await browser.send('post', C, { name });
    }
    const first = await browser.send('get', `${C}?q=search&limit=2`);
    const page1 = first.body as { data: CompanyListItem[]; nextCursor: string | null };
    expect(page1.data.map((c) => c.name)).toEqual(['Search Alpha', 'Search Beta']);
    expect(page1.nextCursor).not.toBeNull();
    const second = await browser.send('get', `${C}?q=search&limit=2&cursor=${page1.nextCursor}`);
    const page2 = second.body as { data: CompanyListItem[]; nextCursor: string | null };
    expect(page2.data.map((c) => c.name)).toEqual(['Search Gamma']);
    expect(page2.nextCursor).toBeNull();
  });

  it('manages contacts, keeping one primary contact', async () => {
    const { browser, user } = await staff(collegeA);
    const { id } = company(await browser.send('post', C, { name: 'Contacts Co' }));
    const first = await browser.send('post', `${C}/${id}/contacts`, {
      name: 'Priya Rao',
      email: 'PRIYA@contacts.example',
      isPrimary: true,
    });
    expect(first.status).toBe(201);
    const priya = (first.body as { contact: { id: string; email: string } }).contact;
    expect(priya.email).toBe('priya@contacts.example');

    const second = await browser.send('post', `${C}/${id}/contacts`, {
      name: 'Arjun Mehta',
      designation: 'Campus lead',
      email: 'arjun@contacts.example',
      phone: '+91 98765 43210',
      isPrimary: true,
    });
    const arjun = (second.body as { contact: { id: string } }).contact;

    const list = (await browser.send('get', `${C}?q=contacts co`)).body as {
      data: CompanyListItem[];
    };
    expect(list.data[0]).toMatchObject({ contactCount: 2, primaryContact: { id: arjun.id } });

    const update = await browser.send('put', `${C}/${id}/contacts/${priya.id}`, {
      name: 'Priya Rao',
      email: 'priya@contacts.example',
      isPrimary: true,
    });
    expect(update.status).toBe(200);
    const detail = company(await browser.send('get', `${C}/${id}`));
    expect(detail.contacts.map((c) => [c.name, c.isPrimary])).toEqual([
      ['Priya Rao', true],
      ['Arjun Mehta', false],
    ]);

    expect((await browser.send('delete', `${C}/${id}/contacts/${arjun.id}`)).status).toBe(204);
    expect(company(await browser.send('get', `${C}/${id}`)).contacts).toHaveLength(1);
    expect(await audits(collegeA.id, 'company_contact.delete', arjun.id)).toMatchObject([
      { actorId: user.id },
    ]);
  });

  it('does not touch a contact through another company', async () => {
    const { browser } = await staff(collegeA);
    const a = company(await browser.send('post', C, { name: 'Owner One' }));
    const b = company(await browser.send('post', C, { name: 'Owner Two' }));
    const contact = (
      (
        await browser.send('post', `${C}/${a.id}/contacts`, {
          name: 'Kim',
          email: 'kim@one.example',
        })
      ).body as { contact: { id: string } }
    ).contact;
    expect((await browser.send('delete', `${C}/${b.id}/contacts/${contact.id}`)).status).toBe(404);
    expect(
      (
        await browser.send('put', `${C}/${b.id}/contacts/${contact.id}`, {
          name: 'X',
          email: 'x@y.example',
        })
      ).status,
    ).toBe(404);
  });

  it('validates input and refuses unknown fields', async () => {
    const { browser } = await staff(collegeA);
    for (const body of [
      {},
      { name: '' },
      { name: 'Bad Site', website: 'ftp://files.example' },
      { name: 'Smuggler', institutionId: collegeB.id },
    ]) {
      const res = await browser.send('post', C, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const { id } = company(await browser.send('post', C, { name: 'Valid Ltd' }));
    for (const body of [
      { name: 'No Email' },
      { name: 'Bad', email: 'nope' },
      { name: 'P', email: 'p@x.example', phone: 'call me' },
    ]) {
      expect((await browser.send('post', `${C}/${id}/contacts`, body)).status).toBe(400);
    }
  });

  it('needs drive:manage and a session', async () => {
    const { browser } = await staff(collegeA, 'STUDENT');
    expect(errorCode(await browser.send('get', C))).toBe('FORBIDDEN');
    expect((await new Browser(app).send('get', C)).status).toBe(401);
  });

  it('hides another college’s companies', async () => {
    const { browser } = await staff(collegeA);
    const { id } = company(await browser.send('post', C, { name: 'Private To A' }));
    const { browser: b } = await staff(collegeB);
    expect((await b.send('get', `${C}/${id}`)).status).toBe(404);
    expect((await b.send('patch', `${C}/${id}`, { notes: 'mine now' })).status).toBe(404);
    expect((await b.send('delete', `${C}/${id}`)).status).toBe(404);
    expect(
      (await b.send('post', `${C}/${id}/contacts`, { name: 'Spy', email: 's@b.example' })).status,
    ).toBe(404);
  });
});

describe('companies repository', () => {
  it('isolates tenants', async () => {
    await expectTenantIsolation((db) => {
      const repo = createCompaniesRepository(db);
      return {
        create: async () => {
          const row = await db.company.create({
            data: {
              name: `Iso ${Date.now()}`,
              createdById: 'tester',
            } as Prisma.CompanyUncheckedCreateInput,
          });
          return { id: row.id };
        },
        read: (id) => repo.find(id),
        update: (id) => db.company.update({ where: { id }, data: { notes: 'changed' } }),
        remove: (id) => db.company.delete({ where: { id } }),
      };
    });
  });
});
