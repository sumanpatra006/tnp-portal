import { z } from 'zod';
import { idSchema } from './common.js';
import { DRIVE_TYPES } from './drives.js';

/**
 * Narrows the figures to one cohort of students and one slice of their offers.
 *
 * `graduationYear` and `departmentId` pick the cohort. `driveType` and the CTC range narrow the
 * offers counted, not the cohort, so "placed %" with `driveType=FULL_TIME` reads as "share of the
 * batch placed through a full-time drive".
 */
const filterShape = {
  graduationYear: z.coerce.number().int().min(1950).max(2100).optional(),
  departmentId: idSchema.optional(),
  driveType: z.enum(DRIVE_TYPES).optional(),
  minCtcPaise: z.coerce.number().int().min(0).optional(),
  maxCtcPaise: z.coerce.number().int().min(0).optional(),
};

const ctcRange = {
  check: (v: { minCtcPaise?: number; maxCtcPaise?: number }) =>
    v.minCtcPaise === undefined || v.maxCtcPaise === undefined || v.minCtcPaise <= v.maxCtcPaise,
  error: { path: ['maxCtcPaise'], message: 'Enter a maximum CTC above the minimum.' },
};

export const analyticsFilterQuery = z
  .object(filterShape)
  .strict()
  .refine(ctcRange.check, ctcRange.error);
export type AnalyticsFilter = z.infer<typeof analyticsFilterQuery>;

/** What a breakdown groups by. */
export const BREAKDOWN_DIMENSIONS = ['department', 'company', 'year', 'ctcBand'] as const;
export type BreakdownDimension = (typeof BREAKDOWN_DIMENSIONS)[number];

export const analyticsBreakdownQuery = z
  .object({ ...filterShape, by: z.enum(BREAKDOWN_DIMENSIONS) })
  .strict()
  .refine(ctcRange.check, ctcRange.error);
export type AnalyticsBreakdownQuery = z.infer<typeof analyticsBreakdownQuery>;

/**
 * One set of placement figures. Definitions, so every screen and report agrees:
 * - `eligibleStudents`: students in the cohort, opted-out ones included.
 * - `optedOut`: those who withdrew from placement.
 * - `placedCount`: students with at least one accepted offer.
 * - `placedPercent`: `placedCount / (eligibleStudents - optedOut) × 100`, 0 when nobody is left.
 * - CTC figures are over accepted offers, ignoring offers that carry only a stipend.
 * - `offerCount`: offers made to the cohort, revoked ones excluded.
 * - `offersPerStudent`: `offerCount / students who received at least one`, 0 when none did.
 */
export const placementStatsSchema = z.object({
  eligibleStudents: z.int(),
  optedOut: z.int(),
  placedCount: z.int(),
  placedPercent: z.number(),
  medianCtcPaise: z.int().nullable(),
  averageCtcPaise: z.int().nullable(),
  highestCtcPaise: z.int().nullable(),
  offerCount: z.int(),
  offersPerStudent: z.number(),
});
export type PlacementStats = z.infer<typeof placementStatsSchema>;

export const analyticsSummarySchema = z.object({ summary: placementStatsSchema });
export type AnalyticsSummaryDto = z.infer<typeof analyticsSummarySchema>;

export const breakdownRowSchema = placementStatsSchema.extend({
  /** The department id, graduation year, company id or CTC band the row groups. */
  key: z.string(),
  label: z.string(),
});
export type BreakdownRow = z.infer<typeof breakdownRowSchema>;

/**
 * Grouped figures, by label. A company and a CTC band are groups of offers rather than cohorts of
 * students, so their rows report 0 eligible and opted-out students and a 0 placed percent.
 */
export const analyticsBreakdownSchema = z.object({
  by: z.enum(BREAKDOWN_DIMENSIONS),
  rows: z.array(breakdownRowSchema),
});
export type AnalyticsBreakdownDto = z.infer<typeof analyticsBreakdownSchema>;
