'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button } from '@tnp/ui';
import { PencilIcon, PlusIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState, type ComponentType, type ReactNode } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useRemoveItem, type Collection } from '../api';
import { ACTIVITY_LABEL, EXP_LABEL, formatDay, SECTION } from '../labels';
import { ConfirmRemove } from './confirm-remove';
import { Section } from './section';

type ItemsCollection = Exclude<Collection, 'academics'>;

// The forms (and the form libraries) load when a student first opens one.
const ExperienceForm = dynamic(() => import('./item-forms').then((m) => m.ExperienceForm));
const ProjectForm = dynamic(() => import('./item-forms').then((m) => m.ProjectForm));
const ActivityForm = dynamic(() => import('./item-forms').then((m) => m.ActivityForm));
const CertificationForm = dynamic(() => import('./item-forms').then((m) => m.CertificationForm));

const period = (start: string | null, end: string | null) =>
  start ? `${formatDay(start)} – ${end ? formatDay(end) : 'present'}` : '';

/** A list of items with inline add/edit forms and remove. */
function Items<T extends { id: string }>({
  id,
  title,
  description,
  collection,
  items,
  summary,
  Form,
  addLabel,
}: {
  id: string;
  title: string;
  description: string;
  collection: ItemsCollection;
  items: T[];
  summary: (item: T) => { name: string; meta: ReactNode };
  Form: ComponentType<{ item?: T; onDone: () => void }>;
  addLabel: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const remove = useRemoveItem(collection);

  return (
    <Section id={id} title={title} description={description}>
      {items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-sheet border border-line">
          {items.map((item) => {
            const { name, meta } = summary(item);
            return editing === item.id ? (
              <li key={item.id} className="p-2">
                <Form item={item} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={item.id} className="flex items-start gap-2 px-3 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="type-label text-ink">{name}</span>
                  <span className="type-body-dense text-ink-muted">{meta}</span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={PencilIcon}
                  aria-label={`Edit ${name}`}
                  onClick={() => setEditing(item.id)}
                />
                <ConfirmRemove
                  name={name}
                  disabled={remove.isPending}
                  onConfirm={() => remove.mutate(item.id)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {remove.isError && <FormAlert>{errorMessage(remove.error)}</FormAlert>}
      {editing === 'new' ? (
        <Form onDone={() => setEditing(null)} />
      ) : (
        <Button
          variant="ghost"
          icon={PlusIcon}
          className="self-start"
          onClick={() => setEditing('new')}
        >
          {addLabel}
        </Button>
      )}
    </Section>
  );
}

export function ExperienceSection({ profile }: { profile: StudentProfileDto }) {
  return (
    <Items
      id={SECTION.experience}
      title="Experience"
      description="Internships, apprenticeships and jobs."
      collection="experiences"
      items={profile.experiences}
      summary={(e) => ({
        name: `${e.title}, ${e.organisation}`,
        meta: [EXP_LABEL[e.type], e.location, period(e.startDate, e.endDate)]
          .filter(Boolean)
          .join(' · '),
      })}
      Form={
        ExperienceForm as ComponentType<{
          item?: StudentProfileDto['experiences'][number];
          onDone: () => void;
        }>
      }
      addLabel="Add experience"
    />
  );
}

export function ProjectsSection({ profile }: { profile: StudentProfileDto }) {
  return (
    <Items
      id={SECTION.projects}
      title="Projects"
      description="Course, personal or hackathon projects."
      collection="projects"
      items={profile.projects}
      summary={(p) => ({ name: p.title, meta: p.techStack.join(', ') || 'No technologies listed' })}
      Form={
        ProjectForm as ComponentType<{
          item?: StudentProfileDto['projects'][number];
          onDone: () => void;
        }>
      }
      addLabel="Add a project"
    />
  );
}

export function ActivitiesSection({ profile }: { profile: StudentProfileDto }) {
  return (
    <Items
      id={SECTION.activities}
      title="Activities and achievements"
      description="Positions of responsibility, clubs, sports, competitions and awards."
      collection="activities"
      items={profile.activities}
      summary={(a) => ({
        name: a.organisation ? `${a.title}, ${a.organisation}` : a.title,
        meta: [ACTIVITY_LABEL[a.kind], period(a.startDate, a.endDate)].filter(Boolean).join(' · '),
      })}
      Form={
        ActivityForm as ComponentType<{
          item?: StudentProfileDto['activities'][number];
          onDone: () => void;
        }>
      }
      addLabel="Add an activity"
    />
  );
}

export function CertificationsSection({ profile }: { profile: StudentProfileDto }) {
  return (
    <Items
      id={SECTION.certifications}
      title="Certifications"
      description="Courses and certificates with the issuer."
      collection="certifications"
      items={profile.certifications}
      summary={(c) => ({
        name: c.name,
        meta: [c.issuer, formatDay(c.issuedAt)].filter(Boolean).join(' · '),
      })}
      Form={
        CertificationForm as ComponentType<{
          item?: StudentProfileDto['certifications'][number];
          onDone: () => void;
        }>
      }
      addLabel="Add a certification"
    />
  );
}
