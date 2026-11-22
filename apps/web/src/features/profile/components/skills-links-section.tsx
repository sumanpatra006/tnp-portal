'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button, Field, Input, Tag } from '@tnp/ui';
import { PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import type { Autosave } from '../hooks';
import { SECTION } from '../labels';
import { AutoInput } from './auto-field';
import { Section } from './section';

type SkillField = 'skillLanguages' | 'skillFrameworks' | 'skillTools' | 'skillLibraries' | 'skills';

/** The groups a resume's Technical Skills line uses, in that order. */
const GROUPS: { field: SkillField; label: string; hint: string; max: number }[] = [
  { field: 'skillLanguages', label: 'Languages', hint: 'Like Java, Python, SQL.', max: 20 },
  { field: 'skillFrameworks', label: 'Frameworks', hint: 'Like React, Spring Boot.', max: 20 },
  { field: 'skillTools', label: 'Developer tools', hint: 'Like Git, Docker, VS Code.', max: 20 },
  { field: 'skillLibraries', label: 'Libraries', hint: 'Like pandas, NumPy.', max: 20 },
  { field: 'skills', label: 'Other skills', hint: 'Anything that fits no group above.', max: 30 },
];

function SkillGroup({
  field,
  label,
  hint,
  max,
  initial,
  autosave,
}: (typeof GROUPS)[number] & { initial: string[]; autosave: Autosave }) {
  const [skills, setSkills] = useState(initial);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string>();

  const save = (next: string[]) => {
    setSkills(next);
    autosave.queue(field, next);
    void autosave.flush();
  };
  const add = () => {
    const skill = draft.trim();
    if (!skill) return;
    if (skill.length > 40) return setProblem('A skill is at most 40 characters.');
    if (skills.length >= max) return setProblem(`Keep it to ${max} here.`);
    setProblem(undefined);
    setDraft('');
    if (!skills.some((s) => s.toLowerCase() === skill.toLowerCase())) save([...skills, skill]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <Field
          label={label}
          hint={`${hint} Press Enter after each one.`}
          error={problem}
          className="flex-1"
        >
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                add();
              }
            }}
            enterKeyHint="done"
          />
        </Field>
      </div>
      <Button variant="ghost" size="sm" icon={PlusIcon} className="self-start" onClick={add}>
        Add<span className="sr-only"> to {label.toLowerCase()}</span>
      </Button>
      {skills.length > 0 && (
        <ul aria-label={label} className="flex flex-wrap gap-2">
          {skills.map((skill) => (
            <li key={skill}>
              <Tag className="h-8 pr-0.5">
                {skill}
                <button
                  type="button"
                  onClick={() => save(skills.filter((s) => s !== skill))}
                  aria-label={`Remove ${skill}`}
                  className="relative inline-flex size-7 items-center justify-center rounded-tag hover:bg-surface after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <XIcon aria-hidden className="size-3.5" />
                </button>
              </Tag>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SkillsLinksSection({
  profile,
  autosave,
}: {
  profile: StudentProfileDto;
  autosave: Autosave;
}) {
  return (
    <Section id={SECTION.skills} title="Skills and links">
      <p className="type-body-dense text-ink-muted">
        Your resume lists these under Technical Skills, one line per group.
      </p>
      <div className="grid gap-6 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <SkillGroup key={g.field} {...g} initial={profile[g.field]} autosave={autosave} />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ['linkedinUrl', 'LinkedIn'],
            ['githubUrl', 'GitHub'],
            ['portfolioUrl', 'Portfolio or website'],
          ] as const
        ).map(([field, label]) => (
          <AutoInput
            key={field}
            field={field}
            label={`${label} (optional)`}
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="https://"
            initial={profile[field] ?? ''}
            autosave={autosave}
          />
        ))}
      </div>
    </Section>
  );
}
