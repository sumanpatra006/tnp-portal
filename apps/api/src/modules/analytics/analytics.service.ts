import type { TenantPrisma } from '@tnp/db';
import type {
  AnalyticsBreakdownDto,
  AnalyticsBreakdownQuery,
  AnalyticsFilter,
  AnalyticsSummaryDto,
} from '@tnp/shared';
import type { Cache } from '../../config/cache.js';
import { toBreakdownRow, toStats } from './analytics.dto.js';
import { createAnalyticsRepository } from './analytics.repository.js';

/** Figures are recomputed at most this often; a drive or offer change shows up by then. */
const TTL_SECONDS = 300;

const scopeOf = (institutionId: string) => `analytics:${institutionId}`;

/** The filter as a cache key. Its fields are fixed, so listing them keeps the key stable. */
const keyOf = (f: AnalyticsFilter) =>
  [f.graduationYear, f.departmentId, f.driveType, f.minCtcPaise, f.maxCtcPaise]
    .map((v) => v ?? '')
    .join('|');

/** Placement statistics, computed from live data and cached per college and filter. */
export function createAnalyticsService(deps: { cache: Cache }) {
  const cached = <T>(institutionId: string, key: string, compute: () => Promise<T>) =>
    deps.cache.through(scopeOf(institutionId), key, TTL_SECONDS, compute);

  return {
    summary(
      db: TenantPrisma,
      institutionId: string,
      filter: AnalyticsFilter,
    ): Promise<AnalyticsSummaryDto> {
      return cached(institutionId, `summary:${keyOf(filter)}`, async () => ({
        summary: toStats(await createAnalyticsRepository(db).summary(institutionId, filter)),
      }));
    },

    breakdown(
      db: TenantPrisma,
      institutionId: string,
      { by, ...filter }: AnalyticsBreakdownQuery,
    ): Promise<AnalyticsBreakdownDto> {
      return cached(institutionId, `breakdown:${by}:${keyOf(filter)}`, async () => {
        const repo = createAnalyticsRepository(db);
        // A company and a CTC band group offers; a department and a year group the cohort itself.
        const query = () => {
          switch (by) {
            case 'company':
              return repo.companyBreakdown(institutionId, filter);
            case 'ctcBand':
              return repo.ctcBandBreakdown(institutionId, filter);
            default:
              return repo.cohortBreakdown(institutionId, filter, by);
          }
        };
        return { by, rows: (await query()).map(toBreakdownRow) };
      });
    },

    /**
     * Drops this college's cached figures. Accepting an offer changes the placed count, which is
     * the figure people act on, so it is not left to wait for the entry to expire.
     */
    invalidate(institutionId: string) {
      return deps.cache.drop(scopeOf(institutionId));
    },
  };
}

export type AnalyticsService = ReturnType<typeof createAnalyticsService>;
