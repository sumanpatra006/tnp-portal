'use client';

import {
  createAnnouncementSchema,
  updateAnnouncementSchema,
  type AnnouncementDto,
} from '@tnp/shared';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Textarea,
  toast,
} from '@tnp/ui';
import { format } from 'date-fns';
import { SendIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useDepartments } from '@/features/onboarding/api';
import { useCreateAnnouncement, useUpdateAnnouncement } from '../api';

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

const thisYear = new Date().getFullYear();
/** The batches a college is likely to address: this year's and the next three. */
const YEARS = [thisYear, thisYear + 1, thisYear + 2, thisYear + 3];

const FIELDS = ['title', 'body', 'audience', 'expiresAt'] as const;
type Errors = Partial<Record<(typeof FIELDS)[number], string>>;

/** Post a new announcement, or change the wording, audience or expiry of one already posted. */
export function AnnouncementSheet({
  announcement,
  onClose,
}: {
  announcement?: AnnouncementDto;
  onClose: () => void;
}) {
  const departments = useDepartments();
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement();
  const emailId = useId();
  const [title, setTitle] = useState(announcement?.title ?? '');
  const [body, setBody] = useState(announcement?.body ?? '');
  const [departmentIds, setDepartmentIds] = useState<string[]>(
    announcement?.audience.departmentIds ?? [],
  );
  const [years, setYears] = useState<number[]>(announcement?.audience.graduationYears ?? []);
  const [expires, setExpires] = useState(
    announcement?.expiresAt ? format(new Date(announcement.expiresAt), "yyyy-MM-dd'T'HH:mm") : '',
  );
  const [sendEmail, setSendEmail] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string>();
  const pending = create.isPending || update.isPending;

  const submit = async () => {
    setAlert(undefined);
    const audience = {
      ...(departmentIds.length ? { departmentIds } : {}),
      ...(years.length ? { graduationYears: years } : {}),
    };
    const expiresAt = expires ? new Date(expires).toISOString() : null;
    const parsed = announcement
      ? updateAnnouncementSchema.safeParse({ title, body, audience, expiresAt })
      : createAnnouncementSchema.safeParse({ title, body, audience, expiresAt, sendEmail });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = FIELDS.find((f) => f === issue.path[0]) ?? 'title';
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    try {
      if (announcement) {
        await update.mutateAsync({
          id: announcement.id,
          body: parsed.data,
        });
        toast.success('Announcement changed.');
      } else {
        const result = await create.mutateAsync(
          parsed.data as Parameters<typeof create.mutateAsync>[0],
        );
        toast.success(
          `Posted. ${result.recipients.toLocaleString('en-IN')} ${
            result.recipients === 1 ? 'student was' : 'students were'
          } told${sendEmail ? ' by email too' : ''}.`,
        );
      }
      onClose();
    } catch (error) {
      setAlert(errorMessage(error));
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{announcement ? 'Change announcement' : 'New announcement'}</SheetTitle>
          <SheetDescription>
            {announcement
              ? 'Students already told are not told again.'
              : 'Students see it on their home page and in their notifications.'}
          </SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field label="Title" error={errors.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
          </Field>
          <Field label="Message" error={errors.body}>
            <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="type-label text-ink">Who is it for?</legend>
            <p className="type-body-dense text-ink-muted">
              Leave a list empty to put no limit on it. With nothing chosen, every student is told.
            </p>
            <p className="type-label text-ink">Departments</p>
            <div className="flex flex-wrap gap-x-4">
              {(departments.data ?? []).map((d) => (
                <CheckItem
                  key={d.id}
                  label={d.code}
                  checked={departmentIds.includes(d.id)}
                  onChange={() => setDepartmentIds((list) => toggle(list, d.id))}
                />
              ))}
              {departments.isPending && <span className="text-ink-muted">Loading…</span>}
            </div>
            <p className="type-label text-ink">Graduation years</p>
            <div className="flex flex-wrap gap-x-4">
              {YEARS.map((y) => (
                <CheckItem
                  key={y}
                  label={String(y)}
                  checked={years.includes(y)}
                  onChange={() => setYears((list) => toggle(list, y))}
                />
              ))}
            </div>
            {errors.audience && <p className="type-body-dense text-signal">{errors.audience}</p>}
          </fieldset>

          <Field label="Stop showing it on (optional)" error={errors.expiresAt}>
            <Input
              type="datetime-local"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          </Field>

          {!announcement && (
            <div className="flex min-h-11 items-start gap-3">
              <Checkbox
                id={emailId}
                checked={sendEmail}
                onCheckedChange={(checked) => setSendEmail(checked === true)}
              />
              <Label htmlFor={emailId} className="flex flex-col gap-0.5">
                Also email the students
                <span className="type-body-dense font-normal text-ink-muted">
                  Students who turned email off for announcements are not emailed.
                </span>
              </Label>
            </div>
          )}

          {alert && <FormAlert>{alert}</FormAlert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" icon={SendIcon} loading={pending}>
              {announcement ? 'Save changes' : 'Post announcement'}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function CheckItem(props: { label: string; checked: boolean; onChange: () => void }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-2">
      <Checkbox id={id} checked={props.checked} onCheckedChange={props.onChange} />
      <Label htmlFor={id}>{props.label}</Label>
    </div>
  );
}
