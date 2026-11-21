'use client';

import { CHANGE_REQUEST_STATUSES } from '@tnp/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  ErrorState,
  Field,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
  type DataTableColumn,
} from '@tnp/ui';
import { format } from 'date-fns';
import { XIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { GENDER_LABEL } from '@/features/profile/labels';
import { useTableState } from '@/lib/use-table-state';
import { useChangeRequests, useReviewChangeRequest, type ChangeRequestRow } from '../api';

const FIELD_LABEL: Record<string, string> = {
  gender: 'Gender',
  dateOfBirth: 'Date of birth',
  cgpa: 'CGPA',
  activeBacklogs: 'Active backlogs',
  totalBacklogs: 'Total backlogs',
  gapYears: 'Gap years',
};
const STATUS_TEXT = { PENDING: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected' } as const;

const show = (field: string, value: unknown) => {
  if (value === null || value === undefined) return 'not given';
  if (field === 'gender' && typeof value === 'string') {
    return GENDER_LABEL[value as keyof typeof GENDER_LABEL] ?? value;
  }
  if (field === 'cgpa' && typeof value === 'number') return value.toFixed(2);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : 'changed';
};

function Decide({ row }: { row: ChangeRequestRow }) {
  const review = useReviewChangeRequest();
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const done = (approve: boolean) => ({
    onSuccess: () => {
      setOpen(false);
      toast.success(
        approve ? 'Approved. The profile is waiting for verification again.' : 'Turned down.',
      );
    },
    onError: (error: unknown) => toast.error(errorMessage(error)),
  });
  const who = `${row.student.name}'s request`;

  return (
    <div className="flex justify-end gap-1">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button size="sm" variant="secondary" disabled={review.isPending}>
            Approve<span className="sr-only"> {who}</span>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve {who}?</AlertDialogTitle>
            <AlertDialogDescription>
              The new values replace the verified ones, and the profile goes back to the queue to be
              verified again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => review.mutate({ id: row.id, approve: true }, done(true))}
            >
              Approve
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="ghost" disabled={review.isPending}>
            Turn down<span className="sr-only"> {who}</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Turn down {who}?</DialogTitle>
            <DialogDescription>The verified values stay as they are.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              review.mutate(
                { id: row.id, approve: false, note: note.trim() || undefined },
                done(false),
              );
            }}
          >
            <Field label="Note for the student (optional)">
              <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="submit" variant="secondary" loading={review.isPending} icon={XIcon}>
                Turn down
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ChangeRequestsTab() {
  const statusId = useId();
  const { view, query, filters, setFilter } = useTableState({
    sortable: [] as const,
    filters: ['status'] as const,
  });
  const status = (filters.status ?? 'PENDING') as (typeof CHANGE_REQUEST_STATUSES)[number];
  const requests = useChangeRequests({ status, cursor: query.cursor, limit: query.limit });

  const columns: DataTableColumn<ChangeRequestRow>[] = [
    {
      id: 'student',
      header: 'Student',
      enableSorting: false,
      meta: { label: 'Student' },
      cell: ({ row: { original: r } }) => (
        <div className="flex flex-col">
          <span className="font-semibold text-ink">{r.student.name}</span>
          <span className="text-ink-muted tabular-nums">
            {r.student.regNo} · {r.student.departmentCode}
          </span>
        </div>
      ),
    },
    {
      id: 'changes',
      header: 'Change',
      enableSorting: false,
      meta: { label: 'Change' },
      cell: ({ row: { original: r } }) => (
        <ul className="flex flex-col gap-0.5">
          {Object.entries(r.changes).map(([field, { from, to }]) => (
            <li key={field} className="tabular-nums">
              {FIELD_LABEL[field] ?? field}: {show(field, from)} →{' '}
              <strong>{show(field, to)}</strong>
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: 'reason',
      header: 'Reason',
      enableSorting: false,
      meta: { label: 'Reason' },
      cell: ({ row }) => <span className="line-clamp-3 max-w-xs">{row.original.reason}</span>,
    },
    {
      id: 'requested',
      header: 'Asked on',
      enableSorting: false,
      meta: { label: 'Asked on' },
      cell: ({ row }) => format(new Date(row.original.createdAt), 'd MMM yyyy'),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Decision</span>,
      enableSorting: false,
      enableHiding: false,
      meta: { label: 'Decision' },
      cell: ({ row }) =>
        row.original.status === 'PENDING' ? (
          <Decide row={row.original} />
        ) : (
          STATUS_TEXT[row.original.status]
        ),
    },
  ];

  return (
    <DataTable
      caption="Change requests"
      columns={columns}
      data={requests.data?.data ?? []}
      getRowId={(r) => r.id}
      nextCursor={requests.data?.nextCursor ?? null}
      view={view}
      isLoading={requests.isPending}
      isError={requests.isError}
      toolbar={
        <div className="flex flex-col gap-1">
          <Label htmlFor={statusId}>Status</Label>
          <Select
            value={status}
            onValueChange={(v) => setFilter('status', v === 'PENDING' ? undefined : v)}
          >
            <SelectTrigger id={statusId} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHANGE_REQUEST_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_TEXT[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
      empty={
        <EmptyState
          title="No change requests"
          description={
            status === 'PENDING'
              ? 'When a verified student asks to correct a locked detail, it appears here.'
              : 'None match this status.'
          }
        />
      }
      error={
        <ErrorState
          title="Change requests could not be loaded"
          description={errorMessage(requests.error)}
          action={
            <Button variant="secondary" onClick={() => void requests.refetch()}>
              Try again
            </Button>
          }
        />
      }
    />
  );
}
