'use client';

import {
  APPLICATION_COLUMNS,
  EXPORT_COLUMN_LABELS,
  STUDENT_COLUMNS,
  isPiiColumn,
  type ExportColumn,
  type ExportFormat,
  type ExportType,
} from '@tnp/shared';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from '@tnp/ui';
import Link from 'next/link';
import { useId, useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { useCreateExport } from '../api';

const DRIVE_TYPES: { value: ExportType; label: string; hint: string }[] = [
  { value: 'applicants', label: 'All applicants', hint: 'Everyone still in the running.' },
  { value: 'interested', label: 'Interested', hint: 'Applied, not screened yet.' },
  { value: 'shortlisted', label: 'Shortlisted', hint: 'Through the shortlist, in the rounds.' },
  { value: 'selected', label: 'Selected', hint: 'Picked by the company.' },
];

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'csv', label: 'CSV' },
  { value: 'xlsx', label: 'Excel (XLSX)' },
  { value: 'zip', label: 'Resumes (ZIP)' },
];

const DEFAULT_COLUMNS: ExportColumn[] = ['regNo', 'name', 'department', 'cgpa'];

type ExportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set when the export is about one drive; without it this exports the student list. */
  driveId?: string;
};

export function ExportDialog({ open, onOpenChange, driveId }: ExportDialogProps) {
  const headingId = useId();
  const forDrive = driveId !== undefined;
  const [type, setType] = useState<ExportType>(forDrive ? 'applicants' : 'students');
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [columns, setColumns] = useState<ExportColumn[]>(DEFAULT_COLUMNS);
  const [includePii, setIncludePii] = useState(false);
  const create = useCreateExport();

  const available: readonly ExportColumn[] = forDrive
    ? [...STUDENT_COLUMNS, ...APPLICATION_COLUMNS]
    : STUDENT_COLUMNS;
  const isZip = format === 'zip';

  const toggle = (column: ExportColumn, on: boolean) =>
    setColumns((chosen) => (on ? [...chosen, column] : chosen.filter((c) => c !== column)));

  const submit = () => {
    create.mutate(
      {
        type,
        format,
        includePii,
        ...(driveId ? { driveId } : {}),
        ...(isZip ? {} : { columns }),
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          toast.success('Export started.', {
            description: 'It appears on the exports page when the file is ready.',
          });
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        aria-labelledby={headingId}
      >
        <DialogHeader>
          <DialogTitle id={headingId}>Export</DialogTitle>
          <DialogDescription>
            The file is built in the background and waits for you on the{' '}
            <Link href="/tnp/exports" className="underline underline-offset-[3px]">
              exports page
            </Link>
            .
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {forDrive && (
              <div className="flex flex-col gap-1">
                <Label htmlFor="export-type">Who to include</Label>
                <Select value={type} onValueChange={(v) => setType(v as ExportType)}>
                  <SelectTrigger id="export-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DRIVE_TYPES.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="type-body-dense text-ink-muted">
                  {DRIVE_TYPES.find((o) => o.value === type)?.hint}
                </p>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label htmlFor="export-format">Format</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as ExportFormat)}>
                <SelectTrigger id="export-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMATS.filter((f) => f.value !== 'zip' || forDrive).map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isZip ? (
            <p className="type-body-dense text-ink-muted">
              A ZIP of each applicant’s resume as it was when they applied. It has no columns.
            </p>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="type-label text-ink">Columns</legend>
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {available.map((column) => (
                  <label key={column} className="flex items-center gap-2 type-body-dense text-ink">
                    <Checkbox
                      checked={columns.includes(column)}
                      onCheckedChange={(v) => toggle(column, v === true)}
                    />
                    {EXPORT_COLUMN_LABELS[column]}
                    {isPiiColumn(column) && <span className="text-ink-muted">(personal)</span>}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {!isZip && (
            <div className="flex items-start justify-between gap-4 rounded-sheet border border-line p-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="export-pii">Include personal details</Label>
                <p className="max-w-measure type-body-dense text-ink-muted">
                  Email and phone are hidden unless you turn this on. Turning it on is recorded in
                  the audit log.
                </p>
              </div>
              <Switch id="export-pii" checked={includePii} onCheckedChange={setIncludePii} />
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={submit}
              disabled={create.isPending || (!isZip && columns.length === 0)}
            >
              {create.isPending ? 'Starting…' : 'Start export'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
