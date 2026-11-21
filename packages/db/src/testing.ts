import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './client.js';
import { forTenant, TENANT_KEY, type TenantPrisma } from './tenant.js';

/** The repository operations under test, bound to one tenant's client. */
export type IsolationRepo = {
  /** Creates one row and returns its id. */
  create: () => Promise<{ id: string }>;
  /** Returns the row, or null (or throws) when it is not visible. */
  read: (id: string) => Promise<unknown>;
  /** Must change something `read` returns, so an update that leaks is detectable. */
  update?: (id: string) => Promise<unknown>;
  remove?: (id: string) => Promise<unknown>;
};

const orNull = (p: Promise<unknown>) => p.then((v) => v ?? null).catch(() => null);

/** Tenant models, each before every model it references, so deletes respect foreign keys. */
const DELETE_ORDER = (() => {
  const { models } = Prisma.dmmf.datamodel;
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const m of models) {
      const references = m.fields.some((f) => f.type === name && f.relationFromFields?.length);
      if (references && m.name !== name) visit(m.name);
    }
    order.push(name);
  };
  Object.keys(TENANT_KEY).forEach(visit);
  return order.filter((name) => name in TENANT_KEY);
})();

type Deletable = { deleteMany: (args: { where: Record<string, unknown> }) => Promise<unknown> };
const delegate = (model: string) =>
  (prisma as unknown as Record<string, Deletable>)[model.charAt(0).toLowerCase() + model.slice(1)];

/** Creates a throwaway institution; remove it with `dropTenants`. */
export async function createTestTenant() {
  const { id } = await prisma.institution.create({
    data: {
      name: 'Isolation test',
      slug: `test-${randomUUID()}`,
      // Every institution has a subscription; without one it is read-only.
      subscription: {
        create: { status: 'ACTIVE', plan: { connect: { code: 'starter' } } },
      },
    },
  });
  return id;
}

/** Deletes the institutions and every tenant-owned row in them. */
export async function dropTenants(ids: string[]) {
  for (const model of DELETE_ORDER) {
    const key = TENANT_KEY[model] ?? 'institutionId';
    await delegate(model)?.deleteMany({ where: { [key]: { in: ids } } });
  }
}

/**
 * Seeds two tenants, creates a row in B, and asserts A can neither read, update nor delete it.
 * `repoFn` builds the repository under test from a tenant-scoped client.
 */
export async function expectTenantIsolation(repoFn: (db: TenantPrisma) => IsolationRepo) {
  const [a, b] = await Promise.all([createTestTenant(), createTestTenant()]);
  try {
    const repoA = repoFn(forTenant(a));
    const repoB = repoFn(forTenant(b));
    const { id } = await repoB.create();
    const original = await orNull(repoB.read(id));
    assert.notEqual(original, null, 'the owning tenant must be able to read its own row');

    assert.equal(await orNull(repoA.read(id)), null, 'another tenant read the row');
    if (repoA.update) {
      await orNull(repoA.update(id));
      assert.deepEqual(await repoB.read(id), original, 'another tenant updated the row');
    }
    if (repoA.remove) {
      await orNull(repoA.remove(id));
      assert.notEqual(await orNull(repoB.read(id)), null, 'another tenant deleted the row');
    }
  } finally {
    await dropTenants([a, b]);
  }
}
