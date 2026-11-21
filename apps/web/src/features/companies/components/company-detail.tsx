'use client';

import type { CompanyContactDto, CompanyDto } from '@tnp/shared';
import { Button, ErrorState, Skeleton, Tag, toast } from '@tnp/ui';
import { ArrowLeftIcon, ExternalLinkIcon, PencilIcon, PlusIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ConfirmRemove } from '@/features/profile/components/confirm-remove';
import { useCompany, useRemoveCompany, useRemoveContact } from '../api';

// Loaded when editing starts.
const CompanyForm = dynamic(() => import('./company-form').then((m) => m.CompanyForm));
const ContactForm = dynamic(() => import('./contact-form').then((m) => m.ContactForm));

const linkClass =
  'inline-flex items-center gap-1 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="type-title text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Contacts({ company }: { company: CompanyDto }) {
  const remove = useRemoveContact();
  // 'new', a contact id being edited, or nothing.
  const [editing, setEditing] = useState<string>();
  const done = () => setEditing(undefined);

  return (
    <Section
      id="contacts"
      title="Contacts"
      action={
        editing !== 'new' && (
          <Button variant="secondary" size="sm" icon={PlusIcon} onClick={() => setEditing('new')}>
            Add contact
          </Button>
        )
      }
    >
      {editing === 'new' && <ContactForm companyId={company.id} onDone={done} />}
      {remove.isError && <FormAlert>{errorMessage(remove.error)}</FormAlert>}
      {company.contacts.length === 0 && editing !== 'new' ? (
        <p className="type-body text-ink-muted">
          No contacts yet. Add the HR or campus-hiring person you deal with.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {company.contacts.map((c: CompanyContactDto) =>
            editing === c.id ? (
              <li key={c.id}>
                <ContactForm companyId={company.id} contact={c} onDone={done} />
              </li>
            ) : (
              <li
                key={c.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-sheet border border-line bg-surface p-3"
              >
                <div className="flex min-w-0 flex-col gap-1 type-body-dense">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="type-label text-ink">{c.name}</span>
                    {c.isPrimary && <Tag>Primary</Tag>}
                  </div>
                  {c.designation && <span className="text-ink-muted">{c.designation}</span>}
                  <a href={`mailto:${c.email}`} className={`${linkClass} break-all`}>
                    {c.email}
                  </a>
                  {c.phone && (
                    <a href={`tel:${c.phone.replace(/[\s-]/g, '')}`} className={linkClass}>
                      {c.phone}
                    </a>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={PencilIcon}
                    onClick={() => setEditing(c.id)}
                  >
                    Edit<span className="sr-only"> {c.name}</span>
                  </Button>
                  <ConfirmRemove
                    name={c.name}
                    description="The contact is deleted from this company."
                    disabled={remove.isPending}
                    onConfirm={() => remove.mutate({ companyId: company.id, id: c.id })}
                  />
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </Section>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const router = useRouter();
  const company = useCompany(id);
  const remove = useRemoveCompany();
  const [editing, setEditing] = useState(false);
  const c = company.data;

  const back = (
    <Link
      href="/tnp/companies"
      className={`${linkClass} min-h-11 self-start no-underline hover:underline`}
    >
      <ArrowLeftIcon aria-hidden className="size-4" /> All companies
    </Link>
  );

  if (company.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        {back}
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (company.isError || !c) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ErrorState
          title="This company could not be loaded"
          description={errorMessage(company.error)}
          action={
            <Button variant="secondary" onClick={() => void company.refetch()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {back}
      {editing ? (
        <CompanyForm
          company={c}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="type-headline text-ink">{c.name}</h1>
              <p className="flex flex-wrap gap-x-4 gap-y-1 type-body text-ink-muted">
                {c.industry && <span>{c.industry}</span>}
                {c.website && (
                  <a
                    href={c.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {c.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    <ExternalLinkIcon aria-hidden className="size-4" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" icon={PencilIcon} onClick={() => setEditing(true)}>
                Edit details
              </Button>
              <ConfirmRemove
                name={c.name}
                showLabel
                description="It leaves the directory. Its past drives and placements are kept."
                disabled={remove.isPending}
                onConfirm={() =>
                  remove.mutate(c.id, {
                    onSuccess: () => {
                      toast.success(`Removed ${c.name}.`);
                      router.push('/tnp/companies');
                    },
                  })
                }
              />
            </div>
          </div>
          {remove.isError && <FormAlert>{errorMessage(remove.error)}</FormAlert>}
          {c.description && <p className="max-w-measure type-body text-ink">{c.description}</p>}
        </header>
      )}

      <Section id="notes" title="Notes">
        {c.notes ? (
          <p className="max-w-measure whitespace-pre-line type-body text-ink">{c.notes}</p>
        ) : (
          <p className="type-body text-ink-muted">No notes. Add them with Edit details.</p>
        )}
        <p className="type-body-dense text-ink-muted">Only T&P staff see notes.</p>
      </Section>

      <Contacts company={c} />

      <Section id="drives" title="Past drives">
        <p className="type-body text-ink-muted">Drives with {c.name} will be listed here.</p>
      </Section>
    </div>
  );
}
