import { BRAND_NAME } from '@/config/brand';
import { PageIntro, Section } from '@/features/marketing/components/section';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({
  title: 'About',
  description: `Why ${BRAND_NAME} exists: one system for the campus placement season, built around how Indian colleges run it.`,
  path: '/about',
});

const PRINCIPLES = [
  {
    title: 'Show the reason',
    body: 'Every automated decision explains itself. A student who cannot apply sees the rule they miss.',
  },
  {
    title: 'Enter once, verify once',
    body: 'A student’s marks are entered once, verified once by the T&P cell, and reused for every drive.',
  },
  {
    title: 'Fast on the busiest day',
    body: 'The day a big drive opens is the day the product is designed for.',
  },
  {
    title: 'Proof, not claims',
    body: 'We show the product working, with sample data labelled as such, and no inflated numbers.',
  },
  {
    title: 'Built for campus reality',
    body: 'Mid-range phones, patchy networks, and the report formats accreditation asks for.',
  },
] as const;

const USERS = [
  {
    who: 'T&P officers and staff',
    job: 'Run drives, eligibility lists, round results and offer tracking.',
  },
  {
    who: 'Principals, directors and deans',
    job: 'Watch placement outcomes and keep data safe.',
  },
  {
    who: 'Students',
    job: 'Keep one profile, apply to the drives they qualify for, and track offers.',
  },
  { who: 'Recruiters', job: 'See the applicants for their drives and post round results.' },
] as const;

export default function AboutPage() {
  return (
    <>
      <PageIntro title="Placement season, without the spreadsheets">
        <p>
          {BRAND_NAME} replaces the PDFs, Google Forms, Excel sheets and email threads that college
          Training &amp; Placement cells run on today, with one system from verified profile to
          accepted offer.
        </p>
      </PageIntro>
      <Section ground="white" labelledBy="problem">
        <h2 id="problem" className="type-headline lg:col-span-5">
          The same data, keyed in again for every drive
        </h2>
        <div className="flex max-w-measure flex-col gap-4 type-body text-ink-muted lg:col-span-7">
          <p>
            Each drive starts with a fresh form. Students type their marks again, staff check them
            against marksheet PDFs again, and an eligibility list is filtered by hand in a
            spreadsheet the night before a deadline.
          </p>
          <p>
            Students who are left out rarely learn why. Round results travel by email. At the end of
            the year, someone rebuilds the season’s numbers for accreditation from whatever sheets
            survived.
          </p>
          <p>
            We are building one place where a profile is verified once and then carries each student
            through eligibility, rounds and offers, so the season’s record builds itself.
          </p>
        </div>
      </Section>
      <Section ground="cream" labelledBy="principles">
        <h2 id="principles" className="type-headline lg:col-span-12">
          What we hold to
        </h2>
        <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:col-span-12 lg:grid-cols-3">
          {PRINCIPLES.map(({ title, body }) => (
            <div key={title} className="flex flex-col gap-2 border-t border-line pt-4">
              <dt className="type-title">{title}</dt>
              <dd className="type-body text-ink-muted">{body}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section ground="white" labelledBy="users">
        <h2 id="users" className="type-headline lg:col-span-5">
          Who it is for
        </h2>
        <dl className="divide-y divide-line border-y border-line lg:col-span-7">
          {USERS.map(({ who, job }) => (
            <div key={who} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
              <dt className="type-label">{who}</dt>
              <dd className="type-body text-ink-muted">{job}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
