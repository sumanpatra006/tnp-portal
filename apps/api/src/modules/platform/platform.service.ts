import type { TenantPrisma } from '@tnp/db';
import type {
  CursorPaginationQuery,
  OverridePlanInput,
  Paginated,
  PlatformInstitution,
  PlatformInstitutionDetail,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { AuthService } from '../auth/auth.service.js';
import { createPlatformRepository, type PlatformRepository } from './platform.repository.js';

type Actor = { id: string; institutionId: string | null };
type InstitutionRow = NonNullable<Awaited<ReturnType<PlatformRepository['institution']>>>;

const toInstitution = (row: InstitutionRow): PlatformInstitution => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
  plan: row.subscription
    ? { code: row.subscription.plan.code, name: row.subscription.plan.name }
    : null,
  subscriptionStatus: row.subscription?.status ?? null,
  trialEndsAt: row.subscription?.trialEndsAt?.toISOString() ?? null,
  usage: { users: row._count.users, listedStudents: row._count.studentAllowlist },
});

const notFound = () => new AppError('NOT_FOUND', 404, 'Institution not found.');

export function createPlatformService(deps: {
  audit: Pick<AuditService, 'record'>;
  auth: Pick<AuthService, 'impersonate'>;
}) {
  const record = (actor: Actor, action: string, institutionId: string, change: object = {}) =>
    deps.audit.record({
      institutionId,
      actorId: actor.id,
      action,
      entityType: 'Institution',
      entityId: institutionId,
      ...change,
    });

  return {
    async institutions(
      db: TenantPrisma,
      { cursor, limit }: CursorPaginationQuery,
    ): Promise<Paginated<PlatformInstitution>> {
      const rows = await createPlatformRepository(db).institutions({ cursor, limit });
      const page = rows.slice(0, limit);
      return {
        data: page.map(toInstitution),
        nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    async institution(db: TenantPrisma, id: string): Promise<PlatformInstitutionDetail> {
      const repo = createPlatformRepository(db);
      const row = await repo.institution(id);
      if (!row) throw notFound();
      const [staff, plans] = await Promise.all([repo.staff(id), repo.plans()]);
      return { institution: toInstitution(row), staff, plans };
    },

    async setActive(db: TenantPrisma, actor: Actor, id: string, isActive: boolean) {
      const repo = createPlatformRepository(db);
      const row = await repo.institution(id);
      if (!row) throw notFound();
      if (row.isActive !== isActive) {
        await repo.setActive(
          id,
          isActive,
          record(actor, isActive ? 'institution.reactivate' : 'institution.suspend', id),
        );
      }
      return reload(repo, id);
    },

    async overridePlan(db: TenantPrisma, actor: Actor, id: string, input: OverridePlanInput) {
      const repo = createPlatformRepository(db);
      const plan = await repo.plan(input.planCode);
      if (!plan) throw new AppError('NOT_FOUND', 404, 'Plan not found.');
      const updated = await repo.overridePlan(
        id,
        { planId: plan.id, ...(input.status ? { status: input.status } : {}) },
        (before) => record(actor, 'subscription.override', id, { before, after: input }),
      );
      if (!updated) throw notFound();
      return reload(repo, id);
    },

    impersonate: (actor: Actor, userId: string, ip: string | undefined) =>
      deps.auth.impersonate(actor, userId, ip),
  };
}

/** The institution as it is after a change. */
async function reload(repo: PlatformRepository, id: string) {
  const row = await repo.institution(id);
  if (!row) throw notFound();
  return toInstitution(row);
}

export type PlatformService = ReturnType<typeof createPlatformService>;
