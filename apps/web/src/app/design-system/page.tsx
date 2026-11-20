import { STAGES, type Stage } from '@tnp/shared';
import {
  ArchAvatar,
  Button,
  Checkbox,
  cn,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Spinner,
  StatusTag,
  StoleStatusColumn,
  Switch,
  Tag,
  Textarea,
  ThemeToggle,
} from '@tnp/ui';
import { CheckIcon, SendIcon, Trash2Icon } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ContrastPairs } from '@/features/design-system/components/contrast-pairs';
import { OverlaysDemo } from '@/features/design-system/components/overlays-demo';
import { TableDemo } from '@/features/design-system/components/table-demo';
import { env } from '@/lib/env';

export const metadata: Metadata = { title: 'Design system', robots: { index: false } };

const PALETTE = [
  'creator-navy',
  'navy-raised',
  'navy-line',
  'navy-stroke',
  'navy-mist',
  'coral',
  'coral-pressed',
  'coral-ink',
  'warm-highlight',
  'soft-cream',
  'clean-white',
  'slate-ink',
  'cream-stroke',
  'cream-line',
  'signal-red',
  'signal-red-on-navy',
  'placed-green',
  'placed-green-on-navy',
  'amber-ink',
] as const;

const TYPE_ROLES = [
  ['type-display', 'Display', 'Placement season'],
  ['type-headline', 'Headline', 'Roll call'],
  ['type-title', 'Title', 'Drive details'],
  ['type-body', 'Body', 'Students apply once their profile is verified by the T&P cell.'],
  ['type-body-dense', 'Body dense', 'Tables, forms and side panels use the dense size.'],
  ['type-label', 'Label', 'Form label'],
  ['type-figure', 'Figure', '₹ 12,40,000 · 8.42 CGPA · 76%'],
] as const;

const SPACING = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32] as const;
const SPACE_CLASS: Record<(typeof SPACING)[number], string> = {
  1: 'w-1',
  2: 'w-2',
  3: 'w-3',
  4: 'w-4',
  6: 'w-6',
  8: 'w-8',
  12: 'w-12',
  16: 'w-16',
  24: 'w-24',
  32: 'w-32',
};

const STAGE_LABEL: Record<Stage, string> = {
  draft: 'Draft',
  verified: 'Verified',
  applied: 'Applied',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  placed: 'Placed',
  not_selected: 'Not selected',
  withdrawn: 'Withdrawn',
};

// Pinned states: the classes a real hover/focus would apply, so every state is visible at once.
const FOCUS = 'outline-2 outline-focus outline-offset-2';
const BUTTONS = [
  ['primary', 'Apply to drive', 'bg-coral-pressed'],
  ['secondary', 'Save draft', 'bg-secondary/90'],
  ['ghost', 'Cancel', 'bg-accent'],
  ['destructive', 'Withdraw', 'bg-accent'],
] as const;

const SECTIONS = [
  ['colour', 'Colour'],
  ['type', 'Type'],
  ['spacing', 'Spacing, radius and elevation'],
  ['buttons', 'Buttons'],
  ['forms', 'Form controls'],
  ['status', 'Status: stole column, tags and avatars'],
  ['overlays', 'Overlays'],
  ['states', 'Loading, empty and error'],
  ['table', 'Data table'],
] as const;

type SectionId = (typeof SECTIONS)[number][0];

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const title = SECTIONS.find(([key]) => key === id)?.[1];
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 border-t border-line pt-8"
    >
      <h2 id={`${id}-title`} className="type-title text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Renders the same content on a light and a dark ground, side by side. */
function ThemePair({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(['light', 'dark'] as const).map((theme) => (
        <div
          key={theme}
          className={cn(
            theme,
            'flex flex-col gap-4 rounded-sheet border border-line bg-surface p-4 text-ink',
          )}
        >
          <p className="type-label text-ink-muted">{theme === 'light' ? 'Light' : 'Dark'}</p>
          {children}
        </div>
      ))}
    </div>
  );
}

function StateCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <span className="type-label text-ink-muted">{label}</span>
      {children}
    </div>
  );
}

export default function DesignSystemPage() {
  if (process.env.NODE_ENV === 'production' && env.NEXT_PUBLIC_SHOWCASE !== 'true') notFound();

  return (
    <main className="mx-auto flex max-w-app flex-col gap-10 p-4 lg:p-8">
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <h1 className="type-headline text-ink">Design system</h1>
          <ThemeToggle />
        </div>
        <p className="max-w-measure type-body text-ink-muted">
          Every token and component in every state, for review. Hover and focus are pinned with the
          classes a real interaction applies. Not served in production.
        </p>
      </header>

      <nav
        aria-label="Sections"
        className="sticky top-0 z-30 -mx-4 flex gap-1 overflow-x-auto border-b border-line bg-surface px-4 py-1 lg:-mx-8 lg:px-8"
      >
        {SECTIONS.map(([id, title]) => (
          <a
            key={id}
            href={`#${id}`}
            className="inline-flex min-h-11 shrink-0 items-center rounded-control px-3 type-label text-ink hover:bg-accent"
          >
            {title.split(/[,:]/)[0]}
          </a>
        ))}
      </nav>

      <Section id="colour">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {PALETTE.map((name) => (
            <li key={name} className="flex flex-col gap-2">
              <span
                className="h-12 rounded-control border border-line"
                style={{ background: `var(--color-${name})` }}
              />
              <span className="type-label text-ink">{name}</span>
            </li>
          ))}
        </ul>
        <ThemePair>
          <ContrastPairs />
        </ThemePair>
      </Section>

      <Section id="type">
        <dl className="flex flex-col gap-4">
          {TYPE_ROLES.map(([cls, role, sample]) => (
            <div key={cls} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-baseline">
              <dt className="type-label text-ink-muted">{role}</dt>
              <dd className={cn(cls, 'text-ink')}>{sample}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="spacing">
        <div className="flex flex-col gap-2">
          {SPACING.map((n) => (
            <div key={n} className="flex items-center gap-3">
              <span className="w-16 type-figure text-ink-muted">{n * 4}px</span>
              <span className={cn('h-3 bg-ink', SPACE_CLASS[n])} />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-6">
          {(
            [
              ['rounded-tag', 'tag 2px'],
              ['rounded-control', 'control 6px'],
              ['rounded-sheet', 'sheet 10px'],
              ['rounded-arch', 'arch'],
            ] as const
          ).map(([cls, label]) => (
            <StateCell key={cls} label={label}>
              <span className={cn('size-16 border border-ink bg-muted', cls)} />
            </StateCell>
          ))}
          <StateCell label="flat (at rest)">
            <span className="size-16 rounded-sheet border border-line bg-surface" />
          </StateCell>
          <StateCell label="float (overlays only)">
            <span className="size-16 rounded-sheet border border-line bg-popover shadow-float" />
          </StateCell>
        </div>
      </Section>

      <Section id="buttons">
        <ThemePair>
          <div className="flex flex-col gap-4">
            {BUTTONS.map(([variant, label, hover]) => (
              <div key={variant} className="flex flex-wrap items-end gap-3">
                <StateCell label={variant}>
                  <Button variant={variant}>{label}</Button>
                </StateCell>
                <StateCell label="hover">
                  <Button variant={variant} className={hover}>
                    {label}
                  </Button>
                </StateCell>
                <StateCell label="focus">
                  <Button variant={variant} className={FOCUS}>
                    {label}
                  </Button>
                </StateCell>
                <StateCell label="disabled">
                  <Button variant={variant} disabled>
                    {label}
                  </Button>
                </StateCell>
              </div>
            ))}
            <div className="flex flex-wrap items-end gap-3">
              <StateCell label="with icon">
                <Button variant="secondary" icon={SendIcon}>
                  Send offer
                </Button>
              </StateCell>
              <StateCell label="loading (same width)">
                <Button variant="secondary" icon={SendIcon} loading>
                  Send offer
                </Button>
              </StateCell>
              <StateCell label="primary, loading">
                <Button icon={CheckIcon} loading>
                  Submit profile
                </Button>
              </StateCell>
              <StateCell label="small">
                <Button size="sm" variant="ghost" icon={Trash2Icon}>
                  Remove
                </Button>
              </StateCell>
            </div>
          </div>
        </ThemePair>
      </Section>

      <Section id="forms">
        <ThemePair>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="College email" hint="Use the address the T&P cell has on file.">
              <Input
                type="email"
                name="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="name@college.edu"
              />
            </Field>
            <Field label="Focus (pinned)">
              <Input defaultValue="21CS045" className={cn('border-ink', FOCUS)} />
            </Field>
            <Field label="Roll number" error="Enter your roll number, for example 21CS045.">
              <Input name="rollNumber" defaultValue="21-cs" spellCheck={false} />
            </Field>
            <Field label="Batch">
              <Input defaultValue="2026" disabled />
            </Field>
            <Field label="CGPA" hint="Changes go through a request.">
              <Input defaultValue="8.42" locked />
            </Field>
            <Field label="Branch">
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="Select a branch" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cse">Computer Science</SelectItem>
                  <SelectItem value="ece">Electronics</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Cover note" className="sm:col-span-2">
              <Textarea placeholder="Optional" />
            </Field>
          </div>
          <div className="flex flex-wrap gap-6">
            {(
              [
                ['unchecked', false, false, false],
                ['checked', true, false, false],
                ['indeterminate', 'indeterminate', false, false],
                ['disabled', false, true, false],
                ['disabled, checked', true, true, false],
                ['error', false, false, true],
              ] as const
            ).map(([label, checked, disabled, invalid]) => (
              <StateCell key={label} label={label}>
                <Checkbox
                  aria-label={`Checkbox ${label}`}
                  defaultChecked={checked}
                  disabled={disabled}
                  aria-invalid={invalid || undefined}
                />
              </StateCell>
            ))}
          </div>
          <div className="flex flex-wrap gap-6">
            <StateCell label="switch off">
              <Switch aria-label="Switch off" />
            </StateCell>
            <StateCell label="switch on">
              <Switch aria-label="Switch on" defaultChecked />
            </StateCell>
            <StateCell label="switch disabled">
              <Switch aria-label="Switch disabled" disabled defaultChecked />
            </StateCell>
          </div>
          <RadioGroup defaultValue="placement" aria-label="Placement preference">
            <Label className="flex items-center gap-3 type-body-dense">
              <RadioGroupItem value="placement" /> Placement
            </Label>
            <Label className="flex items-center gap-3 type-body-dense">
              <RadioGroupItem value="higher-studies" /> Higher studies
            </Label>
            <Label className="flex items-center gap-3 type-body-dense">
              <RadioGroupItem value="opted-out" disabled /> Opted out (disabled)
            </Label>
          </RadioGroup>
        </ThemePair>
      </Section>

      <Section id="status">
        <ThemePair>
          <div className="flex flex-wrap items-end gap-4">
            {STAGES.map((stage) => (
              <StateCell key={stage} label={STAGE_LABEL[stage]}>
                <StoleStatusColumn stage={stage} size="lg" label={STAGE_LABEL[stage]} />
              </StateCell>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {STAGES.map((stage) => (
              <StatusTag key={stage} stage={stage}>
                {STAGE_LABEL[stage]}
              </StatusTag>
            ))}
            <Tag>Plain tag</Tag>
          </div>
          <div className="flex items-end gap-4">
            {([24, 32, 48, 96] as const).map((size) => (
              <ArchAvatar key={size} size={size} name="Sample Student" />
            ))}
          </div>
        </ThemePair>
      </Section>

      <Section id="overlays">
        <p className="type-body-dense text-ink-muted">
          Overlays open over the whole page, so they follow the page theme.
        </p>
        <OverlaysDemo />
      </Section>

      <Section id="states">
        <ThemePair>
          <div className="flex items-center gap-3">
            <Spinner />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-11 w-24" />
          </div>
          <EmptyState
            headingLevel={3}
            title="No drives yet"
            description="Sample copy: drives you publish appear here."
            action={<Button>Create drive</Button>}
          />
          <ErrorState
            headingLevel={3}
            title="Could not load applicants"
            description="Sample copy: the server did not respond."
            action={<Button variant="secondary">Try again</Button>}
          />
        </ThemePair>
      </Section>

      <Section id="table">
        <TableDemo />
        <TableDemo density="compact" />
        <div className="grid gap-6 lg:grid-cols-2">
          <TableDemo state="loading" />
          <TableDemo state="empty" />
          <TableDemo state="error" />
        </div>
      </Section>
    </main>
  );
}
