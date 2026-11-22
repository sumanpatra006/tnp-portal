'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button, ErrorState, Skeleton, StatusTag } from '@tnp/ui';
import { MessageSquareWarningIcon } from 'lucide-react';
import { errorMessage } from '@/features/auth/errors';
import { useProfile } from '../api';
import { useAutosave } from '../hooks';
import { STATUS_LABEL } from '../labels';
import { AcademicsSection } from './academics-section';
import { CompletenessRail } from './completeness-rail';
import { DocumentsSection } from './documents-section';
import {
  ActivitiesSection,
  CertificationsSection,
  ExperienceSection,
  ProjectsSection,
} from './item-sections';
import { PersonalSection } from './personal-section';
import { SaveIndicator } from './save-indicator';
import { SkillsLinksSection } from './skills-links-section';

function StatusLine({ profile }: { profile: StudentProfileDto }) {
  const status = profile.verificationStatus;
  return (
    <div className="flex flex-col gap-3">
      <StatusTag stage={status === 'VERIFIED' ? 'verified' : 'draft'} className="self-start">
        {STATUS_LABEL[status]}
      </StatusTag>
      {status === 'SUBMITTED' && (
        <p className="max-w-measure type-body-dense text-ink-muted">
          T&P is checking your profile. You can still update skills, links, projects and experience.
        </p>
      )}
      {status === 'CHANGES_REQUESTED' && profile.reviewComment && (
        <div
          role="note"
          className="flex gap-2 rounded-control border border-stroke bg-surface px-3 py-2.5 type-body-dense"
        >
          <MessageSquareWarningIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
          <div>
            <p className="type-label text-ink">T&P asked for changes</p>
            <p className="text-ink">{profile.reviewComment}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Builder({ profile }: { profile: StudentProfileDto }) {
  const autosave = useAutosave();
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[auto_1fr] lg:gap-x-8">
      <header className="flex flex-col gap-3 lg:col-start-1">
        <h1 className="type-headline text-ink">Your profile</h1>
        <StatusLine profile={profile} />
      </header>
      {/* After the header on phones; the side rail on wide screens. */}
      <div className="lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <CompletenessRail profile={profile} />
      </div>
      <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">
        <div className="sticky top-14 z-10 -mx-4 border-b border-line bg-surface/95 px-4 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
          <SaveIndicator autosave={autosave} />
        </div>
        <PersonalSection profile={profile} autosave={autosave} />
        <AcademicsSection profile={profile} />
        <DocumentsSection profile={profile} />
        <ExperienceSection profile={profile} />
        <ProjectsSection profile={profile} />
        <ActivitiesSection profile={profile} />
        <CertificationsSection profile={profile} />
        <SkillsLinksSection profile={profile} autosave={autosave} />
      </div>
    </div>
  );
}

export function ProfileBuilder() {
  const query = useProfile();
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Your profile could not be loaded"
        description={errorMessage(query.error)}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return <Builder profile={query.data} />;
}
