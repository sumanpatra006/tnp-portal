'use client';

import { Button, EmptyState, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { format } from 'date-fns';
import Link from 'next/link';
import { errorMessage } from '@/features/auth/errors';
import { useInstitutions } from '../api';
import { STATUS_LABEL } from '../labels';

const count = (n: number) => n.toLocaleString('en-IN');

export function InstitutionsTable() {
  const query = useInstitutions();

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Institutions could not be loaded"
        description={errorMessage(query.error)}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const rows = query.data.pages.flatMap((p) => p.data);
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No institutions yet"
        description="Colleges appear here when they sign up."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-sheet border border-line">
        <table className="w-full type-body-dense">
          <caption className="sr-only">Institutions</caption>
          <thead className="bg-muted text-left">
            <tr>
              <th scope="col" className="h-10 px-3 type-label">
                College
              </th>
              <th scope="col" className="h-10 px-3 type-label">
                Plan
              </th>
              <th scope="col" className="h-10 px-3 type-label">
                Status
              </th>
              <th scope="col" className="h-10 px-3 text-right type-label">
                Accounts
              </th>
              <th scope="col" className="h-10 px-3 text-right type-label">
                Listed students
              </th>
              <th scope="col" className="h-10 px-3 type-label">
                Joined
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-line hover:bg-muted">
                <td className="h-12 px-3">
                  <Link
                    href={`/platform/institutions/${row.id}`}
                    className="font-semibold text-ink underline-offset-[3px] hover:underline"
                  >
                    {row.name}
                  </Link>
                  <span className="block text-ink-muted">{row.slug}</span>
                </td>
                <td className="h-12 px-3">{row.plan?.name ?? 'None'}</td>
                <td className="h-12 px-3">
                  <span className="flex flex-wrap gap-1.5">
                    {row.subscriptionStatus ? STATUS_LABEL[row.subscriptionStatus] : 'None'}
                    {!row.isActive && <Tag>Suspended</Tag>}
                  </span>
                </td>
                <td className="h-12 px-3 text-right tabular-nums">{count(row.usage.users)}</td>
                <td className="h-12 px-3 text-right tabular-nums">
                  {count(row.usage.listedStudents)}
                </td>
                <td className="h-12 px-3 whitespace-nowrap">
                  {format(new Date(row.createdAt), 'd MMM yyyy')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.hasNextPage && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        >
          Show more
        </Button>
      )}
    </div>
  );
}
