import { Tag } from '@tnp/ui/components/tag';
import { PageIntro, Section } from '@/features/marketing/components/section';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({
  title: 'Security & privacy',
  description:
    'How student and college data is protected: hashed passwords, two-factor sign-in, college-level isolation and an audit log.',
  path: '/security',
});

// Only what the product does today; each line is backed by code and tests.
const IN_PLACE = [
  {
    title: 'Colleges are kept apart',
    body: 'Every record belongs to one college, and every query is limited to the signed-in user’s college. Automated tests check that one college can never read another’s records.',
  },
  {
    title: 'Only your students can register',
    body: 'A student can create an account only if their registration number and email are on the allow-list your T&P cell uploads.',
  },
  {
    title: 'Passwords are hashed',
    body: 'Passwords are stored only as Argon2id hashes, never as text. Common passwords are refused, and staff passwords need at least 12 characters.',
  },
  {
    title: 'Two-factor sign-in for admins',
    body: 'College admins and T&P officers must turn on authenticator-app codes before they can use the app.',
  },
  {
    title: 'Short sessions, rotating tokens',
    body: 'Sign-in tokens live in cookies that page scripts cannot read and expire after 15 minutes. Refresh tokens change on every use; if an old one is reused, that session is signed out on every device.',
  },
  {
    title: 'Sign-in is rate limited',
    body: 'Repeated sign-in attempts are slowed down, and sign-in errors never say whether an account exists.',
  },
  {
    title: 'HTTPS only',
    body: 'In production, browsers are told to reach the app over HTTPS only, and sign-in cookies are never sent over plain HTTP.',
  },
  {
    title: 'Every staff action is logged',
    body: 'Changes made by staff, admins and recruiters are written to an audit log: who, what, when, and the values before and after. Entries are never edited or deleted.',
  },
  {
    title: 'Consent is recorded',
    body: 'Students agree to how their data is used when they register, and the time of that consent is stored with their account.',
  },
] as const;

const PLANNED = [
  {
    title: 'Your data rights under the DPDP Act',
    body: 'Requests to export or delete personal data, as India’s Digital Personal Data Protection Act, 2023 provides.',
  },
  {
    title: 'A second wall between colleges',
    body: 'Row-level security in the database, so isolation holds even beneath the application.',
  },
] as const;

function Register({ items }: { items: readonly { title: string; body: string }[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line lg:col-span-12">
      {items.map(({ title, body }) => (
        <div key={title} className="grid gap-2 py-6 lg:grid-cols-12 lg:gap-12">
          <dt className="type-title lg:col-span-4">{title}</dt>
          <dd className="max-w-measure type-body text-ink-muted lg:col-span-8">{body}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function SecurityPage() {
  return (
    <>
      <PageIntro title="Student data, kept to its college">
        <p>
          A placement cell holds marksheets, phone numbers and offer letters for a whole batch. This
          page lists how the product protects them today, and what comes next.
        </p>
      </PageIntro>
      <Section ground="white" labelledBy="in-place">
        <h2 id="in-place" className="type-headline lg:col-span-12">
          In place today
        </h2>
        <Register items={IN_PLACE} />
      </Section>
      <Section ground="cream" labelledBy="planned">
        <div className="flex flex-wrap items-center gap-4 lg:col-span-12">
          <h2 id="planned" className="type-headline">
            Next
          </h2>
          <Tag>Planned</Tag>
        </div>
        <Register items={PLANNED} />
      </Section>
    </>
  );
}
