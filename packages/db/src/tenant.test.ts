import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from './client.js';
import { forTenant, scopeArgs, TENANT_KEY, TenantScopeError } from './tenant.js';
import { createTestTenant, dropTenants, expectTenantIsolation } from './testing.js';

const T = 'tenant-a';

describe('scopeArgs', () => {
  it('adds the tenant to every filter', () => {
    for (const op of [
      'findMany',
      'findUnique',
      'count',
      'aggregate',
      'groupBy',
      'updateMany',
      'delete',
    ]) {
      expect(scopeArgs(op, { where: { id: 'x' } }, T, 'institutionId', false).where).toEqual({
        id: 'x',
        institutionId: T,
      });
    }
    expect(scopeArgs('findMany', undefined, T, 'institutionId', false)).toEqual({
      where: { institutionId: T },
    });
  });

  it('stamps the tenant on created rows', () => {
    expect(scopeArgs('create', { data: { name: 'n' } }, T, 'institutionId', false).data).toEqual({
      name: 'n',
      institutionId: T,
    });
    expect(
      scopeArgs('createMany', { data: [{ a: 1 }, { a: 2 }] }, T, 'institutionId', false).data,
    ).toEqual([
      { a: 1, institutionId: T },
      { a: 2, institutionId: T },
    ]);
    const upsert = scopeArgs(
      'upsert',
      { where: { id: 'x' }, create: {}, update: {} },
      T,
      'institutionId',
      false,
    );
    expect(upsert.create).toEqual({ institutionId: T });
    expect(upsert.where).toEqual({ id: 'x', institutionId: T });
  });

  it('accepts the same tenant passed explicitly', () => {
    expect(() =>
      scopeArgs('create', { data: { institutionId: T } }, T, 'institutionId', false),
    ).not.toThrow();
  });

  it.each([
    ['findMany', { where: { institutionId: 'other' } }],
    ['findMany', { where: { institutionId: { in: [T, 'other'] } } }],
    ['create', { data: { institutionId: 'other' } }],
    ['createMany', { data: [{ institutionId: T }, { institutionId: 'other' }] }],
    ['update', { where: { id: 'x' }, data: { institutionId: 'other' } }],
    ['update', { where: { id: 'x' }, data: { institution: { connect: { id: 'other' } } } }],
    ['upsert', { where: { id: 'x' }, create: {}, update: { institutionId: 'other' } }],
  ])('throws when %s names another tenant', (op, args) => {
    expect(() => scopeArgs(op, args, T, 'institutionId', false)).toThrow(TenantScopeError);
  });

  it('hides soft-deleted rows unless the caller filters on deletedAt', () => {
    expect(scopeArgs('findMany', {}, T, 'institutionId', true).where).toEqual({
      institutionId: T,
      deletedAt: null,
    });
    const deleted = { deletedAt: { not: null } };
    expect(scopeArgs('findMany', { where: deleted }, T, 'institutionId', true).where).toEqual({
      ...deleted,
      institutionId: T,
    });
  });

  it('scopes institutions by id and refuses to create them', () => {
    expect(scopeArgs('findMany', {}, T, 'id', false).where).toEqual({ id: T });
    expect(() => scopeArgs('create', { data: {} }, T, 'id', false)).toThrow(TenantScopeError);
  });

  it('fails closed on operations it does not know', () => {
    expect(() => scopeArgs('somethingNew', {}, T, 'institutionId', false)).toThrow(
      TenantScopeError,
    );
  });
});

describe('TENANT_KEY', () => {
  it('covers every model with an institutionId column', () => {
    const tenantModels = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'institutionId'))
      .map((m) => m.name);
    expect(Object.keys(TENANT_KEY).sort()).toEqual(['Institution', ...tenantModels].sort());
  });
});

describe('forTenant (database)', () => {
  it('isolates departments', () =>
    expectTenantIsolation((db) => ({
      create: () =>
        db.department.create({
          data: { code: 'CSE', name: 'Computer Science' } as Prisma.DepartmentUncheckedCreateInput,
        }),
      read: (id) => db.department.findUnique({ where: { id } }),
      update: (id) => db.department.update({ where: { id }, data: { name: 'Changed' } }),
      remove: (id) => db.department.delete({ where: { id } }),
    })));

  it('isolates the student allow-list', () =>
    expectTenantIsolation((db) => ({
      create: async () => {
        const dept = await db.department.create({
          data: { code: 'ECE', name: 'Electronics' } as Prisma.DepartmentUncheckedCreateInput,
        });
        return db.studentAllowlist.create({
          data: {
            regNo: '21EC001',
            email: 'student@example.test',
            name: 'Sample Student',
            departmentId: dept.id,
            graduationYear: 2027,
          } as Prisma.StudentAllowlistUncheckedCreateInput,
        });
      },
      read: (id) => db.studentAllowlist.findFirst({ where: { id } }),
      update: (id) => db.studentAllowlist.update({ where: { id }, data: { name: 'Changed' } }),
      remove: (id) => db.studentAllowlist.delete({ where: { id } }),
    })));

  it('isolates users', () =>
    expectTenantIsolation((db) => ({
      create: () =>
        db.user.create({
          data: { email: 'officer@example.test', name: 'Sample Officer', role: 'TNP_OFFICER' },
        }),
      read: (id) => db.user.findUniqueOrThrow({ where: { id } }),
      update: (id) => db.user.update({ where: { id }, data: { name: 'Changed' } }),
      remove: (id) => db.user.delete({ where: { id } }),
    })));

  it('isolates audit log rows', () =>
    expectTenantIsolation((db) => ({
      create: () =>
        db.auditLog.create({
          data: { action: 'test.create', entityType: 'Test', entityId: 'x' },
        }),
      read: (id) => db.auditLog.findFirst({ where: { id } }),
    })));

  describe('bulk operations', () => {
    let a = '';
    let b = '';
    beforeAll(async () => {
      [a, b] = await Promise.all([createTestTenant(), createTestTenant()]);
      for (const id of [a, b]) {
        await forTenant(id).department.createMany({
          data: [
            { code: 'CSE', name: 'Computer Science' },
            { code: 'ME', name: 'Mechanical' },
          ] as Prisma.DepartmentCreateManyInput[],
        });
      }
    });
    afterAll(() => dropTenants([a, b]));

    it('stamps the tenant on rows created without one', async () => {
      const rows = await prisma.department.findMany({ where: { institutionId: { in: [a, b] } } });
      expect(rows.filter((r) => r.institutionId === a)).toHaveLength(2);
      expect(rows.filter((r) => r.institutionId === b)).toHaveLength(2);
    });

    it('counts, aggregates and groups only its own rows', async () => {
      const db = forTenant(a);
      expect(await db.department.count()).toBe(2);
      expect((await db.department.aggregate({ _count: { _all: true } }))._count._all).toBe(2);
      expect(await db.department.groupBy({ by: ['code'], _count: true })).toHaveLength(2);
      expect(await db.institution.findMany({ select: { id: true } })).toEqual([{ id: a }]);
    });

    it('updates and deletes only its own rows', async () => {
      const db = forTenant(a);
      expect((await db.department.updateMany({ data: { isActive: false } })).count).toBe(2);
      expect((await db.department.deleteMany({ where: { code: 'ME' } })).count).toBe(1);
      expect(await prisma.department.count({ where: { institutionId: b, isActive: true } })).toBe(
        2,
      );
    });

    it('rejects an explicit institutionId of another tenant', async () => {
      await expect(
        forTenant(a).department.findMany({ where: { institutionId: b } }),
      ).rejects.toThrow(TenantScopeError);
      await expect(
        forTenant(a).department.create({
          data: { code: 'IT', name: 'IT', institutionId: b },
        }),
      ).rejects.toThrow(TenantScopeError);
    });
  });
});
