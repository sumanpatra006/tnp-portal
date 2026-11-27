import { Prisma } from '@tnp/db';
import { CTC_BANDS, type AnalyticsFilter } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

/**
 * Every figure the analytics screens show, aggregated in Postgres. There are no stored counters:
 * each read is a query over student_profiles, applications, drives and offers.
 *
 * Raw SQL is not tenant-scoped by the Prisma extension, so every statement here filters
 * `institutionId` itself, as a parameter. Nothing is ever interpolated into the SQL text.
 */

/** Counts come back as int, money as bigint, so the service only has to widen the money. */
export type StatsRow = {
  eligible: number;
  opted_out: number;
  placed_count: number;
  offer_count: number;
  offered_students: number;
  median_ctc: bigint | null;
  avg_ctc: bigint | null;
  max_ctc: bigint | null;
};

export type GroupedRow = StatsRow & { key: string; label: string };

const when = (keep: boolean, clause: Prisma.Sql) => (keep ? clause : Prisma.empty);

/** The students the figures are about: this college's, not deleted, narrowed to the cohort. */
const cohort = (institutionId: string, f: AnalyticsFilter) => Prisma.sql`
  SELECT s.id, s."placementStatus", s."departmentId", s."graduationYear"
  FROM student_profiles s
  WHERE s."institutionId" = ${institutionId}
    AND s."deletedAt" IS NULL
    ${when(f.graduationYear !== undefined, Prisma.sql`AND s."graduationYear" = ${f.graduationYear}`)}
    ${when(f.departmentId !== undefined, Prisma.sql`AND s."departmentId" = ${f.departmentId}`)}
`;

/**
 * Offers made to those students. A revoked offer never counts. The drive filters narrow these
 * offers only, which leaves the cohort counts alone. A CTC range also drops stipend-only offers,
 * since a null CTC is in no range.
 */
const offers = (institutionId: string, f: AnalyticsFilter) => Prisma.sql`
  SELECT o.status, o."ctcPaise", a."studentId", d."companyId"
  FROM offers o
  JOIN applications a ON a.id = o."applicationId"
  JOIN drives d ON d.id = a."driveId"
  JOIN cohort c ON c.id = a."studentId"
  WHERE o."institutionId" = ${institutionId}
    AND o.status <> 'REVOKED'
    ${when(f.driveType !== undefined, Prisma.sql`AND d.type = ${f.driveType}::"DriveType"`)}
    ${when(f.minCtcPaise !== undefined, Prisma.sql`AND o."ctcPaise" >= ${f.minCtcPaise}`)}
    ${when(f.maxCtcPaise !== undefined, Prisma.sql`AND o."ctcPaise" <= ${f.maxCtcPaise}`)}
`;

/** Placed, offer and CTC figures over the offer rows aliased `f`. */
const accepted = Prisma.sql`f.status = 'ACCEPTED'`;
const withCtc = Prisma.sql`${accepted} AND f."ctcPaise" IS NOT NULL`;
const OFFER_STATS = Prisma.sql`
  COUNT(DISTINCT f."studentId") FILTER (WHERE ${accepted})::int AS placed_count,
  COUNT(f."studentId")::int AS offer_count,
  COUNT(DISTINCT f."studentId")::int AS offered_students,
  ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY f."ctcPaise"::double precision)
    FILTER (WHERE ${withCtc}))::bigint AS median_ctc,
  ROUND(AVG(f."ctcPaise") FILTER (WHERE ${withCtc}))::bigint AS avg_ctc,
  MAX(f."ctcPaise") FILTER (WHERE ${withCtc}) AS max_ctc
`;

/** How a cohort breakdown groups its students. A dimension is chosen here, never interpolated. */
const COHORT_GROUPS = {
  department: {
    key: Prisma.sql`c."departmentId"`,
    label: Prisma.sql`d.code`,
    join: Prisma.sql`JOIN departments d ON d.id = c."departmentId"`,
    groupBy: Prisma.sql`c."departmentId", d.code`,
  },
  year: {
    key: Prisma.sql`c."graduationYear"::text`,
    label: Prisma.sql`c."graduationYear"::text`,
    join: Prisma.empty,
    groupBy: Prisma.sql`c."graduationYear"`,
  },
} satisfies Record<string, Record<string, Prisma.Sql>>;

/** The bands as rows the query can join against, so a band with nobody in it still comes back. */
const BAND_ROWS = Prisma.join(
  CTC_BANDS.map(
    (b, order) =>
      Prisma.sql`(${b.key}::text, ${b.label}::text, ${order}::int, ${b.fromPaise}::bigint, ${b.toPaise}::bigint)`,
  ),
  ', ',
);

export function createAnalyticsRepository(db: TenantTx) {
  return {
    /** One row of figures for the whole cohort. */
    async summary(institutionId: string, f: AnalyticsFilter): Promise<StatsRow> {
      const [row] = await db.$queryRaw<StatsRow[]>`
        WITH cohort AS (${cohort(institutionId, f)}),
             offer AS (${offers(institutionId, f)})
        SELECT
          (SELECT COUNT(*) FROM cohort)::int AS eligible,
          (SELECT COUNT(*) FROM cohort WHERE "placementStatus" = 'OPTED_OUT')::int AS opted_out,
          ${OFFER_STATS}
        FROM offer f
      `;
      // An institution with no students still aggregates to one row of zeros.
      if (!row) throw new Error('analytics summary returned no row');
      return row;
    },

    /** Figures per department or per graduation year, including groups nobody was placed from. */
    cohortBreakdown(
      institutionId: string,
      f: AnalyticsFilter,
      by: keyof typeof COHORT_GROUPS,
    ): Promise<GroupedRow[]> {
      const g = COHORT_GROUPS[by];
      return db.$queryRaw<GroupedRow[]>`
        WITH cohort AS (${cohort(institutionId, f)}),
             offer AS (${offers(institutionId, f)})
        SELECT ${g.key} AS key, ${g.label} AS label,
          COUNT(DISTINCT c.id)::int AS eligible,
          COUNT(DISTINCT c.id) FILTER (WHERE c."placementStatus" = 'OPTED_OUT')::int AS opted_out,
          ${OFFER_STATS}
        FROM cohort c
        LEFT JOIN offer f ON f."studentId" = c.id
        ${g.join}
        GROUP BY ${g.groupBy}
        ORDER BY label
      `;
    },

    /**
     * Figures per company. A company is a group of offers rather than a cohort of students, so it
     * reports no eligible or opted-out count.
     */
    companyBreakdown(institutionId: string, f: AnalyticsFilter): Promise<GroupedRow[]> {
      return db.$queryRaw<GroupedRow[]>`
        WITH cohort AS (${cohort(institutionId, f)}),
             offer AS (${offers(institutionId, f)})
        SELECT f."companyId" AS key, co.name AS label,
          0 AS eligible, 0 AS opted_out,
          ${OFFER_STATS}
        FROM offer f
        JOIN companies co ON co.id = f."companyId"
        GROUP BY f."companyId", co.name
        ORDER BY label
      `;
    },

    /**
     * How the accepted CTCs are spread across the bands: one row per band, in band order, empty
     * bands included so the distribution keeps its shape. Like a company, a band is a group of
     * offers and reports no cohort counts.
     */
    ctcBandBreakdown(institutionId: string, f: AnalyticsFilter): Promise<GroupedRow[]> {
      return db.$queryRaw<GroupedRow[]>`
        WITH cohort AS (${cohort(institutionId, f)}),
             offer AS (${offers(institutionId, f)}),
             band (key, label, sort, from_paise, to_paise) AS (VALUES ${BAND_ROWS})
        SELECT b.key AS key, b.label AS label,
          0 AS eligible, 0 AS opted_out,
          ${OFFER_STATS}
        FROM band b
        LEFT JOIN offer f
          ON f.status = 'ACCEPTED'
          AND f."ctcPaise" >= b.from_paise
          AND (b.to_paise IS NULL OR f."ctcPaise" < b.to_paise)
        GROUP BY b.key, b.label, b.sort
        ORDER BY b.sort
      `;
    },
  };
}

export type AnalyticsRepository = ReturnType<typeof createAnalyticsRepository>;
