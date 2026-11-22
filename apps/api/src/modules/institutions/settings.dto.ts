import type {
  Department as DepartmentRow,
  Institution,
  PlacementPolicy as PolicyRow,
} from '@tnp/db';
import {
  placementTierSchema,
  type Department,
  type InstitutionSettings,
  type PlacementPolicy,
} from '@tnp/shared';
import { z } from 'zod';

export const toSettings = (row: Institution): InstitutionSettings => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  timezone: row.timezone,
  cgpaScale: row.cgpaScale.toString(),
  trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
  onboardingStep: row.onboardingStep,
  onboardingCompleted: row.onboardingCompletedAt !== null,
});

export const toDepartment = (row: DepartmentRow): Department => ({
  id: row.id,
  code: row.code,
  name: row.name,
  degreeName: row.degreeName,
  isActive: row.isActive,
});

const tiersSchema = z.array(placementTierSchema);

export const toPolicy = (row: PolicyRow): PlacementPolicy => ({
  maxOffers: row.maxOffers,
  tiers: tiersSchema.catch([]).parse(row.tiers),
  blockAfterAccept: row.blockAfterAccept,
  allowUpgrade: row.allowUpgrade,
});
