'use client';

import { Button, EmptyState, ErrorState, Skeleton } from '@tnp/ui';
// Not from '@tnp/ui/charts': that index pulls in the plots, and with them Recharts.
import { ChartCard } from '@tnp/ui/charts/chart-card';
import { errorMessage } from '@/features/auth/errors';
import { useDepartments } from '@/features/onboarding/api';
import { useAnalyticsBreakdown, useAnalyticsSummary } from '../api';
import { batchOptions, placedCount, placedShare } from '../points';
import { useFilters } from '../use-filters';
import { CompanyTable } from './company-table';
import { FilterBar } from './filter-bar';
import { HeadlineFigures } from './headline-figures';
import { CategoryBars, TrendLine } from './lazy-plots';

const NOTHING_YET = 'No figures yet for this cohort.';

/** A chart's placeholder while its figures load. */
const Loading = () => <Skeleton className="h-[280px]" />;

export function AnalyticsScreen() {
  const { chosen, filter, setFilter, clear, any } = useFilters();
  const summary = useAnalyticsSummary(filter);
  const departments = useDepartments();
  const byDepartment = useAnalyticsBreakdown('department', filter);
  const byBand = useAnalyticsBreakdown('ctcBand', filter);
  const byCompany = useAnalyticsBreakdown('company', filter);
  // The year breakdown both draws the trend and supplies the batch filter's options, so it is
  // asked for without the batch filter that would narrow it to one year.
  const { graduationYear: _batch, ...acrossBatches } = filter;
  const byYear = useAnalyticsBreakdown('year', acrossBatches);

  if (summary.isError) {
    return (
      <ErrorState
        title="The figures could not be loaded"
        description={errorMessage(summary.error)}
        action={
          <Button variant="secondary" onClick={() => void summary.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const yearRows = byYear.data?.rows ?? [];
  const companies = byCompany.data?.rows ?? [];
  // The chart and its table view are drawn from one set of points.
  const departmentPoints = placedShare(byDepartment.data?.rows ?? []);
  const bandPoints = placedCount(byBand.data?.rows ?? []);
  const yearPoints = placedShare(yearRows);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Analytics</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Placement figures for your college, computed from live data. Placed share counts students
          who accepted an offer, out of the cohort less those who opted out.
        </p>
      </header>

      <FilterBar
        chosen={chosen}
        batches={batchOptions(yearRows)}
        departments={(departments.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
        any={any}
        setFilter={setFilter}
        clear={clear}
      />

      <HeadlineFigures stats={summary.data?.summary} />

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Placed share by department"
          description="Of each department's cohort, the share that accepted an offer."
          points={departmentPoints}
          categoryHeader="Department"
          valueHeader="Placed share"
          empty={
            byDepartment.isPending ? (
              <Loading />
            ) : (
              <EmptyState headingLevel={3} title="No departments yet" description={NOTHING_YET} />
            )
          }
        >
          <CategoryBars
            points={departmentPoints}
            unit="%"
            valueLabel="Placed share by department, in percent"
          />
        </ChartCard>

        <ChartCard
          title="CTC distribution"
          description="How many students were placed in each CTC band. Offers that carry only a stipend have no CTC."
          points={bandPoints}
          categoryHeader="CTC band"
          valueHeader="Students placed"
          empty={
            byBand.isPending ? (
              <Loading />
            ) : (
              <EmptyState headingLevel={3} title="Nobody placed yet" description={NOTHING_YET} />
            )
          }
        >
          <CategoryBars points={bandPoints} valueLabel="Students placed in each CTC band" />
        </ChartCard>
      </div>

      <ChartCard
        title="Placed share by batch"
        description="Every graduation year on record, so this season reads against the ones before it."
        points={yearPoints}
        categoryHeader="Batch"
        valueHeader="Placed share"
        empty={
          byYear.isPending ? (
            <Loading />
          ) : (
            <EmptyState headingLevel={3} title="No batches yet" description={NOTHING_YET} />
          )
        }
      >
        <TrendLine
          points={yearPoints}
          unit="%"
          valueLabel="Placed share by graduation year, in percent"
        />
      </ChartCard>

      <section className="flex flex-col gap-4 rounded-sheet border border-line bg-surface p-4">
        <div className="flex flex-col gap-1">
          <h2 className="type-title text-ink">By company</h2>
          <p className="max-w-measure type-body-dense text-ink-muted">
            What each company offered this cohort. CTC figures cover accepted offers only.
          </p>
        </div>
        {byCompany.isPending ? <Loading /> : <CompanyTable rows={companies} />}
      </section>
    </div>
  );
}
