'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button, Field, Input, Tag } from '@tnp/ui';
import { PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import type { Autosave } from '../hooks';
import { SECTION } from '../labels';
import { AutoInput } from './auto-field';
import { Section } from './section';

const MAX_SKILLS = 30;

export function SkillsLinksSection({
  profile,
  autosave,
}: {
  profile: StudentProfileDto;
  autosave: Autosave;
}) {
  const [skills, setSkills] = useState(profile.skills);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string>();

  const save = (next: string[]) => {
    setSkills(next);
    autosave.queue('skills', next);
    void autosave.flush();
  };
  const add = () => {
    const skill = draft.trim();
    if (!skill) return;
    if (skill.length > 40) return setProblem('A skill is at most 40 characters.');
    if (skills.length >= MAX_SKILLS) return setProblem(`Keep it to ${MAX_SKILLS} skills.`);
    setProblem(undefined);
    setDraft('');
    if (!skills.some((s) => s.toLowerCase() === skill.toLowerCase())) save([...skills, skill]);
  };

  return (
    <Section id={SECTION.skills} title="Skills and links">
      <div className="flex flex-col gap-3">
        <Field label="Skills" hint="Press Enter after each one." error={problem}>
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
        <Button variant="ghost" size="sm" icon={PlusIcon} className="self-start" onClick={add}>
          Add skill
        </Button>
        {skills.length > 0 && (
          <ul aria-label="Your skills" className="flex flex-wrap gap-2">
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
