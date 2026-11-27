import type { BreakdownRow } from '@tnp/shared';
import { EmptyState } from '@tnp/ui';
import { companyRows } from '../points';

const COLUMNS = [
  { key: 'offers', header: 'Offers' },
  { key: 'placed', header: 'Placed' },
  { key: 'median', header: 'Median CTC' },
  { key: 'highest', header: 'Highest CTC' },
] as const;

/**
 * Companies and what they offered. A plain table rather than the paged DataTable: a breakdown
 * comes back whole, so there is no cursor to page and no server-side sort to drive. Below 768px
 * each company becomes a stacked block, as tables do throughout the app.
 */
export function CompanyTable({ rows }: { rows: readonly BreakdownRow[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="No offers yet"
        description="Once companies make offers to this cohort, they are listed here with their CTCs."
      />
    );
  }
  const companies = companyRows(rows);

  return (
    <>
      <table className="hidden w-full type-body-dense md:table">
        <caption className="sr-only">Offers and CTC by company</caption>
        <thead>
          <tr className="border-b border-line bg-surface-raised">
            <th scope="col" className="px-3 py-2 text-left type-label text-ink">
              Company
            </th>
            {COLUMNS.map((column) => (
              <th key={column.key} scope="col" className="px-3 py-2 text-right type-label text-ink">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {companies.map((company) => (
            <tr
              key={company.key}
              className="border-b border-line last:border-0 hover:bg-surface-raised"
            >
              <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                {company.label}
              </th>
              {COLUMNS.map((column) => (
                <td key={column.key} className="px-3 py-2 text-right type-figure text-ink">
                  {company[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-col gap-3 md:hidden">
        {companies.map((company) => (
          <li key={company.key} className="rounded-sheet border border-line p-3">
            <p className="type-label text-ink">{company.label}</p>
            <dl className="mt-1">
              {COLUMNS.map((column) => (
                <div key={column.key} className="flex items-baseline justify-between gap-4 py-1">
                  <dt className="type-body-dense text-ink-muted">{column.header}</dt>
                  <dd className="type-figure text-ink">{company[column.key]}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
