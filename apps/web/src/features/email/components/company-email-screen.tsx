'use client';

import type { CompanyContactDto } from '@tnp/shared';
import { COMPANY_EMAIL_TEMPLATES, mergeFields } from '@tnp/shared/company-email';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  toast,
} from '@tnp/ui';
import { ArrowLeftIcon, SendIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useCompany } from '@/features/companies/api';
import { useDrive } from '@/features/drives/api';
import { useSendCompanyEmail } from '../api';

type Errors = Partial<Record<'contactIds' | 'subject' | 'body', string>>;
const FIELDS = ['contactIds', 'subject', 'body'] as const;

function ContactChoice(props: {
  contact: CompanyContactDto;
  checked: boolean;
  onChange: () => void;
}) {
  const id = useId();
  const { contact } = props;
  return (
    <div className="flex min-h-11 items-start gap-3">
      <Checkbox id={id} checked={props.checked} onCheckedChange={props.onChange} />
      <Label htmlFor={id} className="flex flex-col gap-0.5">
        <span>
          {contact.name}
          {contact.designation ? `, ${contact.designation}` : ''}
          {contact.isPrimary && ' (primary)'}
        </span>
        <span className="type-body-dense font-normal text-ink-muted">{contact.email}</span>
      </Label>
    </div>
  );
}

/** T&P writes to some of a drive's company contacts; replies come back to the sender. */
export function CompanyEmailScreen({ driveId }: { driveId: string }) {
  const router = useRouter();
  const drive = useDrive(driveId);
  const company = useCompany(drive.data?.company.id ?? '');
  const sendEmail = useSendCompanyEmail(driveId);
  const [chosen, setChosen] = useState<string[]>();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string>();

  const back = `/tnp/drives/${driveId}`;
  const loading = drive.isPending || (drive.isSuccess && company.isPending);
  const failed = drive.error ?? company.error;
  const contacts = company.data?.contacts ?? [];
  // Until T&P chooses, the primary contact is ticked.
  const selected = chosen ?? contacts.filter((c) => c.isPrimary).map((c) => c.id);
  const values = {
    companyName: drive.data?.company.name ?? '',
    driveTitle: drive.data?.title ?? '',
  };

  const submit = async () => {
    setAlert(undefined);
    // The schema (and zod with it) loads when it is first needed, not with the page.
    const { sendCompanyEmailSchema } = await import('@tnp/shared');
    const parsed = sendCompanyEmailSchema.safeParse({ contactIds: selected, subject, body });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = FIELDS.find((f) => f === issue.path[0]) ?? 'body';
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    try {
      const { queued } = await sendEmail.mutateAsync(parsed.data);
      toast.success(`Sending to ${queued} ${queued === 1 ? 'contact' : 'contacts'}.`);
      router.push(back);
    } catch (error) {
      setAlert(errorMessage(error));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Button variant="ghost" asChild className="self-start">
        <Link href={back}>
          <ArrowLeftIcon aria-hidden />
          Back to the drive
        </Link>
      </Button>
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">
          Email {drive.data?.company.name ?? 'the company'}
        </h1>
        <p className="max-w-measure type-body text-ink-muted">
          About {drive.data?.title ?? 'this drive'}. Replies come to your own email address.
        </p>
      </header>

      {loading ? (
        <Skeleton className="h-96 w-full" />
      ) : failed ? (
        <ErrorState
          title="The drive could not be loaded"
          description={errorMessage(failed)}
          action={
            <Button variant="secondary" onClick={() => void drive.refetch()}>
              Try again
            </Button>
          }
        />
      ) : contacts.length === 0 ? (
        <EmptyState
          title="This company has no contacts yet"
          description="Add an HR contact to the company first."
          action={
            <Button asChild>
              <Link href={`/tnp/companies/${drive.data?.company.id ?? ''}`}>Open the company</Link>
            </Button>
          }
        />
      ) : (
        <form
          noValidate
          className="flex max-w-2xl flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 type-label text-ink">To</legend>
            {contacts.map((c) => (
              <ContactChoice
                key={c.id}
                contact={c}
                checked={selected.includes(c.id)}
                onChange={() =>
                  setChosen(
                    selected.includes(c.id)
                      ? selected.filter((x) => x !== c.id)
                      : [...selected, c.id],
                  )
                }
              />
            ))}
            {errors.contactIds && (
              <p className="type-body-dense text-signal">{errors.contactIds}</p>
            )}
          </fieldset>

          <div className="flex flex-col gap-1">
            <Label htmlFor="template">Start from a template</Label>
            <Select
              onValueChange={(id) => {
                const t = COMPANY_EMAIL_TEMPLATES.find((x) => x.id === id);
                if (t) {
                  setSubject(t.subject);
                  setBody(t.body);
                }
              }}
            >
              <SelectTrigger id="template" className="w-72">
                <SelectValue placeholder="Choose a template (optional)" />
              </SelectTrigger>
              <SelectContent>
                {COMPANY_EMAIL_TEMPLATES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Field
            label="Subject"
            hint="{companyName} and {driveTitle} are filled in when it is sent."
            error={errors.subject}
          >
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Message" error={errors.body}>
            <Textarea rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>

          {(subject || body) && (
            <section aria-label="Preview" className="rounded-sheet border border-line bg-muted p-4">
              <p className="type-label text-ink-muted">Preview</p>
              <p className="type-label text-ink">{mergeFields(subject, values)}</p>
              <p className="whitespace-pre-line type-body-dense text-ink">
                {mergeFields(body, values)}
              </p>
            </section>
          )}

          {alert && <FormAlert>{alert}</FormAlert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" icon={SendIcon} loading={sendEmail.isPending}>
              Send email
            </Button>
            <Button type="button" variant="ghost" asChild>
              <Link href={back}>Cancel</Link>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
