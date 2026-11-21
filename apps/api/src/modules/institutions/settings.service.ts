import type { TenantPrisma } from '@tnp/db';
import type {
  CreateDepartmentInput,
  PlacementPolicy,
  UpdateDepartmentInput,
  UpdateInstitutionInput,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import { toDepartment, toPolicy, toSettings } from './settings.dto.js';
import { createSettingsRepository } from './settings.repository.js';

type Actor = { id: string; institutionId: string | null };

/** A college's own settings: name, academics, departments and placement policy. */
export function createSettingsService({ audit }: { audit: Pick<AuditService, 'record'> }) {
  const record =
    (actor: Actor, action: string, entityType: string, entityId: string) =>
    (before: unknown, after?: unknown) =>
      audit.record({
        institutionId: actor.institutionId,
        actorId: actor.id,
        action,
        entityType,
        entityId,
        before,
        after,
      });

  const tenantOf = (actor: Actor) => {
    if (!actor.institutionId)
      throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
    return actor.institutionId;
  };

  return {
    async institution(db: TenantPrisma) {
      const row = await createSettingsRepository(db).institution();
      if (!row) throw new AppError('NOT_FOUND', 404, 'Institution not found.');
      return toSettings(row);
    },

    async updateInstitution(db: TenantPrisma, actor: Actor, input: UpdateInstitutionInput) {
      const id = tenantOf(actor);
      const { onboardingCompleted, ...fields } = input;
      const row = await createSettingsRepository(db).updateInstitution(
        id,
        { ...fields, ...(onboardingCompleted ? { onboardingCompletedAt: new Date() } : {}) },
        (before) => record(actor, 'institution.update', 'Institution', id)(before, input),
      );
      return toSettings(row);
    },

    departments: async (db: TenantPrisma) =>
      (await createSettingsRepository(db).departments()).map(toDepartment),

    async createDepartment(db: TenantPrisma, actor: Actor, input: CreateDepartmentInput) {
      const row = await createSettingsRepository(db).createDepartment(input, (id) =>
        record(actor, 'department.create', 'Department', id)(undefined, input),
      );
      if (!row) {
        throw new AppError(
          'CONFLICT',
          409,
          `There is already a department with code ${input.code}.`,
        );
      }
      return toDepartment(row);
    },

    async updateDepartment(
      db: TenantPrisma,
      actor: Actor,
      id: string,
      input: UpdateDepartmentInput,
    ) {
      const row = await createSettingsRepository(db).updateDepartment(id, input, (before) =>
        record(actor, 'department.update', 'Department', id)(before, input),
      );
      if (!row) throw new AppError('NOT_FOUND', 404, 'Department not found.');
      return toDepartment(row);
    },

    async policy(db: TenantPrisma) {
      const row = await createSettingsRepository(db).policy();
      if (!row) throw new AppError('NOT_FOUND', 404, 'Placement policy not found.');
      return toPolicy(row);
    },

    async updatePolicy(db: TenantPrisma, actor: Actor, input: PlacementPolicy) {
      const row = await createSettingsRepository(db).updatePolicy(input, (before) =>
        record(actor, 'policy.update', 'PlacementPolicy', tenantOf(actor))(before, input),
      );
      return toPolicy(row);
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
