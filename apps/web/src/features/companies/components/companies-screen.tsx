'use client';

import type { CompanyListItem } from '@tnp/shared';
import {
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  ErrorState,
  Input,
  Label,
  type DataTableColumn,
} from '@tnp/ui';
import { PlusIcon, SearchIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { useTableState } from '@/lib/use-table-state';
import { useCompanies } from '../api';

// Loaded when the dialog opens: the form and its validation.
const CompanyForm = dynamic(() => import('./company-form').then((m) => m.CompanyForm));

const columns: DataTableColumn<CompanyListItem>[] = [
  {
    id: 'name',
    header: 'Company',
    enableSorting: false,
    meta: { label: 'Company' },
    cell: ({ row: { original: c } }) => (
      <Link
        href={`/tnp/companies/${c.id}`}
        className="font-semibold text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {c.name}
      </Link>
    ),
  },
  {
    id: 'industry',
    header: 'Industry',
    enableSorting: false,
    meta: { label: 'Industry' },
    cell: ({ row }) => row.original.industry ?? '—',
  },
  {
    id: 'primary',
    header: 'Primary contact',
    enableSorting: false,
    meta: { label: 'Primary contact' },
    cell: ({ row: { original: c } }) =>
      c.primaryContact ? (
        <div className="flex min-w-0 flex-col">
          <span className="text-ink">{c.primaryContact.name}</span>
          <span className="truncate text-ink-muted">{c.primaryContact.email}</span>
        </div>
      ) : (
        '—'
      ),
  },
  {
    id: 'contacts',
    header: 'Contacts',
    enableSorting: false,
    meta: { label: 'Contacts', numeric: true },
    cell: ({ row }) => row.original.contactCount,
  },
];

/** The name search: typed freely, written to the URL once typing pauses. */
function Search({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onChange(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>Search by name</Label>
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
        />
        <Input
          id={id}
          type="search"
          className="w-64 pl-9"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
    </div>
  );
}

export function CompaniesScreen() {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const { view, query, filters, setFilter } = useTableState({
    sortable: [] as const,
    filters: ['q'] as const,
    hideable: ['industry', 'primary', 'contacts'],
  });
  const q = filters.q ?? '';
  const companies = useCompanies({ q, cursor: query.cursor, limit: query.limit });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Companies</h1>
          <p className="max-w-measure type-body text-ink-muted">
            The companies your college works with, and who to contact at each.
          </p>
        </div>
        <Dialog open={adding} onOpenChange={setAdding}>
          <DialogTrigger asChild>
            <Button icon={PlusIcon}>Add company</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Add a company</DialogTitle>
              <DialogDescription>You can add contacts on the next page.</DialogDescription>
            </DialogHeader>
            {adding && (
              <CompanyForm
                onSaved={(company) => router.push(`/tnp/companies/${company.id}`)}
                onCancel={() => setAdding(false)}
              />
            )}
          </DialogContent>
        </Dialog>
      </header>
      <DataTable
        caption="Companies"
        columns={columns}
        data={companies.data?.data ?? []}
        getRowId={(c) => c.id}
        nextCursor={companies.data?.nextCursor ?? null}
        view={view}
        isLoading={companies.isPending}
        isError={companies.isError}
        toolbar={<Search value={q} onChange={(v) => setFilter('q', v || undefined)} />}
        onRowClick={(c) => router.push(`/tnp/companies/${c.id}`)}
        empty={
          <EmptyState
            title={q ? 'No company matches' : 'No companies yet'}
            description={
              q
                ? `Nothing is called “${q}”. Check the spelling, or add the company.`
                : 'Add the companies that recruit from your college to keep their contacts in one place.'
            }
          />
        }
        error={
          <ErrorState
            title="The companies could not be loaded"
            description={errorMessage(companies.error)}
            action={
              <Button variant="secondary" onClick={() => void companies.refetch()}>
                Try again
              </Button>
            }
          />
        }
      />
    </div>
  );
}
