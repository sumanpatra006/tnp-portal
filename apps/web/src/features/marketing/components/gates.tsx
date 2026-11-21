import type { Stage } from '@tnp/shared';
import { ArchAvatar } from '@tnp/ui/components/arch-avatar';
import { Button } from '@tnp/ui/components/button';
import { StatusTag, StoleStatusColumn } from '@tnp/ui/components/stole';
import { Tag } from '@tnp/ui/components/tag';
import { cn } from '@tnp/ui/lib/utils';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  FileSpreadsheetIcon,
  LockIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

const SAMPLE = 'Sample data: Batch of 2026, Demo College';

const GROUNDS = {
  navy: 'dark bg-surface',
  cream: 'bg-surface-raised',
  white: 'bg-surface',
} as const;

function Gate({
  ground,
  labelledBy,
  className,
  children,
}: {
  ground: keyof typeof GROUNDS;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // The rule separates neighbours that share a ground in dark mode.
    <section
      aria-labelledby={labelledBy}
      className={cn(GROUNDS[ground], 'border-t border-line text-ink')}
    >
      <div
        className={cn(
          'mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-32',
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** The gate's stole beside the heading: the stage the procession has reached here. */
function GateCopy({
  id,
  stage,
  title,
  className,
  children,
}: {
  id: string;
  stage?: { stage: Stage; label: string };
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <div className="flex items-end gap-4">
        {stage && <StoleStatusColumn size="lg" {...stage} />}
        <h2 id={id} className="type-headline">
          {title}
        </h2>
      </div>
      <div className="flex max-w-measure flex-col gap-4 type-body text-ink-muted">{children}</div>
    </div>
  );
}

function Sample({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <figure className={cn('flex min-w-0 flex-col gap-3', className)}>
      {children}
      <figcaption className="type-body-dense text-ink-muted">{SAMPLE}</figcaption>
    </figure>
  );
}

function Sheet({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-sheet border border-line bg-surface', className)}>{children}</div>
  );
}

/** A button as the product draws it; on the page it is a picture, so it is not focusable. */
function ShownButton({
  variant = 'secondary',
  children,
}: {
  variant?: 'secondary' | 'ghost';
  children: ReactNode;
}) {
  return (
    <Button asChild variant={variant} size="sm">
      <span>{children}</span>
    </Button>
  );
}

const TONES = {
  success: 'text-success',
  danger: 'text-danger',
  warning: 'text-warning',
  muted: 'text-ink-muted',
} as const;

function Status({
  icon: Icon,
  tone,
  children,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 type-label', TONES[tone])}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </span>
  );
}

const DOCUMENTS = [
  { name: 'Class 10 marksheet', state: 'approved' },
  { name: 'Class 12 marksheet', state: 'approved' },
  {
    name: 'Semester 5 grade card',
    state: 'rejected',
    comment: 'Page 2 is missing. Upload both pages as one PDF.',
  },
  { name: 'Semester 6 grade card', state: 'pending' },
] as const;

function VerifiedGate() {
  return (
    <Gate ground="cream" labelledBy="gate-verified">
      <GateCopy
        id="gate-verified"
        stage={{ stage: 'verified', label: 'Verified' }}
        title="Verify each document once"
        className="lg:col-span-5"
      >
        <p>
          Students fill in one profile. T&amp;P staff approve or reject each marksheet on its own,
          with a comment the student can act on.
        </p>
        <p>
          Once verified, academic fields lock. A correction goes through a change request, not a
          fresh Google Form.
        </p>
      </GateCopy>
      <Sample className="lg:col-span-7">
        <Sheet>
          <div className="flex flex-wrap items-center gap-4 border-b border-line p-4 sm:p-6">
            <ArchAvatar name="Ananya Rao" size={48} />
            <div className="flex min-w-48 flex-1 flex-col gap-1">
              <p className="type-title">Ananya Rao</p>
              <p className="type-body-dense text-ink-muted">
                <span className="tabular-nums">22CSE047</span> · Computer Science &amp; Engineering
              </p>
            </div>
            <StatusTag stage="draft">Submitted for verification</StatusTag>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3 sm:px-6">
            <span className="type-body-dense text-ink-muted">CGPA</span>
            <span className="type-figure">8.42</span>
            <Tag>
              <LockIcon aria-hidden className="size-3.5" />
              Verified
            </Tag>
          </div>
          <ul className="divide-y divide-line">
            {DOCUMENTS.map((doc) => (
              <li
                key={doc.name}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
              >
                <span className="flex-1 type-body-dense">{doc.name}</span>
                {doc.state === 'approved' && (
                  <Status icon={CircleCheckIcon} tone="success">
                    Approved
                  </Status>
                )}
                {doc.state === 'rejected' && (
                  <>
                    <Status icon={CircleXIcon} tone="danger">
                      Rejected
                    </Status>
                    <p className="basis-full type-body-dense text-ink-muted">{doc.comment}</p>
                  </>
                )}
                {doc.state === 'pending' && (
                  <span className="flex gap-2">
                    <ShownButton>Approve</ShownButton>
                    <ShownButton variant="ghost">Reject</ShownButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Sheet>
      </Sample>
    </Gate>
  );
}

const DRIVES = [
  {
    company: 'Company A',
    role: 'Graduate Engineer Trainee',
    ctc: '₹ 6.5 LPA',
    closes: 'Closes 28 Nov',
    reasons: [],
  },
  {
    company: 'Company B',
    role: 'Software Engineer',
    ctc: '₹ 12 LPA',
    closes: 'Closes 2 Dec',
    reasons: [
      'Your CGPA 7.12 is below the minimum of 7.50.',
      'You have 1 active backlog; this drive allows none.',
    ],
  },
] as const;

function EligibleGate() {
  return (
    <Gate ground="white" labelledBy="gate-eligible">
      <GateCopy
        id="gate-eligible"
        stage={{ stage: 'applied', label: 'Applied' }}
        title="Show every student the reason"
        className="lg:order-2 lg:col-span-6 lg:col-start-7 lg:self-center"
      >
        <p>
          Each drive carries its rules: CGPA, 10th and 12th marks, backlogs, branches and batch.
          Students see which drives they can apply to, and for the rest, the exact rule they miss.
        </p>
        <p>The same rules run again on the server when a student applies.</p>
      </GateCopy>
      <Sample className="lg:col-span-5">
        <Sheet className="mx-auto w-full max-w-sm">
          <p className="border-b border-line px-4 py-3 type-title">Drives</p>
          <ul className="divide-y divide-line">
            {DRIVES.map((drive) => (
              <li key={drive.company} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="type-label">{drive.role}</p>
                    <p className="type-body-dense text-ink-muted">
                      {drive.company} · <span className="tabular-nums">{drive.ctc}</span>
                    </p>
                  </div>
                  {drive.reasons.length === 0 ? (
                    <Status icon={CircleCheckIcon} tone="success">
                      Eligible
                    </Status>
                  ) : (
                    <Status icon={CircleAlertIcon} tone="danger">
                      Not eligible
                    </Status>
                  )}
                </div>
                {drive.reasons.length > 0 && (
                  <ul className="flex list-disc flex-col gap-1 pl-5 type-body-dense">
                    {drive.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="type-body-dense text-ink-muted">{drive.closes}</span>
                  {drive.reasons.length === 0 && <ShownButton>Apply</ShownButton>}
                </div>
              </li>
            ))}
          </ul>
        </Sheet>
      </Sample>
    </Gate>
  );
}

type Round = 'cleared' | 'pending' | 'not_cleared' | 'none';

const APPLICANTS: {
  name: string;
  regNo: string;
  branch: string;
  cgpa: string;
  rounds: [Round, Round];
  stage: Stage;
  status: string;
}[] = [
  {
    name: 'Ananya Rao',
    regNo: '22CSE047',
    branch: 'CSE',
    cgpa: '8.42',
    rounds: ['cleared', 'cleared'],
    stage: 'selected',
    status: 'Selected',
  },
  {
    name: 'Rohan Mehta',
    regNo: '22ECE015',
    branch: 'ECE',
    cgpa: '7.86',
    rounds: ['cleared', 'pending'],
    stage: 'shortlisted',
    status: 'Round 2 of 3',
  },
  {
    name: 'Fatima Shaikh',
    regNo: '22IT031',
    branch: 'IT',
    cgpa: '8.10',
    rounds: ['cleared', 'pending'],
    stage: 'shortlisted',
    status: 'Round 2 of 3',
  },
  {
    name: 'Karthik Iyer',
    regNo: '22CSE102',
    branch: 'CSE',
    cgpa: '7.54',
    rounds: ['not_cleared', 'none'],
    stage: 'not_selected',
    status: 'Not selected',
  },
  {
    name: 'Simran Kaur',
    regNo: '22ME009',
    branch: 'ME',
    cgpa: '7.91',
    rounds: ['cleared', 'none'],
    stage: 'withdrawn',
    status: 'Withdrawn',
  },
];

const ROUND_CELL: Record<Round, ReactNode> = {
  cleared: (
    <Status icon={CircleCheckIcon} tone="success">
      Cleared
    </Status>
  ),
  pending: (
    <Status icon={ClockIcon} tone="muted">
      Pending
    </Status>
  ),
  not_cleared: (
    <Status icon={CircleXIcon} tone="danger">
      Not cleared
    </Status>
  ),
  none: <span className="text-ink-muted">–</span>,
};

const th = 'px-4 py-3 text-left type-label text-ink-muted';
const td = 'px-4 py-3';

function ShortlistedGate() {
  return (
    <Gate ground="navy" labelledBy="gate-shortlisted">
      <GateCopy
        id="gate-shortlisted"
        stage={{ stage: 'shortlisted', label: 'Shortlisted' }}
        title="Run every round in one list"
        className="lg:col-span-8"
      >
        <p>
          Set up aptitude, technical and HR rounds for each drive. Upload a shortlist CSV or mark
          results in the list. Recruiters invited to the drive post results for their own rounds.
        </p>
      </GateCopy>
      <Sample className="lg:col-span-12">
        <Sheet className="bg-surface-raised">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line p-4 sm:px-6">
            <div className="flex flex-col gap-1">
              <p className="type-title">Company A · Graduate Engineer Trainee</p>
              <p className="type-body-dense text-ink-muted">Round 2 of 3: Technical interview</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-body-dense">
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheetIcon aria-hidden className="size-4" />
                round-2-shortlist.csv
              </span>
              <span className="tabular-nums text-ink-muted">46 matched</span>
              <Status icon={CircleAlertIcon} tone="warning">
                2 reg. numbers not found
              </Status>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full type-body-dense">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={th}>
                    Student
                  </th>
                  <th scope="col" className={cn(th, 'max-md:hidden')}>
                    Reg. no.
                  </th>
                  <th scope="col" className={cn(th, 'max-md:hidden')}>
                    Branch
                  </th>
                  <th scope="col" className={cn(th, 'text-right max-md:hidden')}>
                    CGPA
                  </th>
                  <th scope="col" className={cn(th, 'max-sm:hidden')}>
                    Aptitude
                  </th>
                  <th scope="col" className={cn(th, 'max-sm:hidden')}>
                    Technical
                  </th>
                  <th scope="col" className={th}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {APPLICANTS.map((a) => (
                  <tr key={a.regNo}>
                    <th scope="row" className={cn(td, 'text-left font-normal')}>
                      <span className="flex items-center gap-3">
                        <StoleStatusColumn stage={a.stage} label={a.status} />
                        <ArchAvatar name={a.name} size={32} className="bg-surface max-sm:hidden" />
                        <span className="whitespace-nowrap">{a.name}</span>
                      </span>
                    </th>
                    <td className={cn(td, 'tabular-nums max-md:hidden')}>{a.regNo}</td>
                    <td className={cn(td, 'max-md:hidden')}>{a.branch}</td>
                    <td className={cn(td, 'text-right tabular-nums max-md:hidden')}>{a.cgpa}</td>
                    <td className={cn(td, 'whitespace-nowrap max-sm:hidden')}>
                      {ROUND_CELL[a.rounds[0]]}
                    </td>
                    <td className={cn(td, 'whitespace-nowrap max-sm:hidden')}>
                      {ROUND_CELL[a.rounds[1]]}
                    </td>
                    <td className={cn(td, 'whitespace-nowrap')}>
                      <StatusTag stage={a.stage}>{a.status}</StatusTag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      </Sample>
    </Gate>
  );
}

const POLICY = [
  ['Offers per student', '2 at most'],
  ['Dream tier', '₹ 10 LPA and above'],
  ['Super-Dream tier', '₹ 20 LPA and above'],
  ['After accepting an offer', 'Apply only to drives in a higher tier'],
] as const;

function PlacedGate() {
  return (
    <Gate ground="cream" labelledBy="gate-placed">
      <GateCopy
        id="gate-placed"
        stage={{ stage: 'placed', label: 'Placed' }}
        title="Close offers by your policy"
        className="lg:col-span-4"
      >
        <p>
          Record each offer with its accept-by date. When a student accepts, your placement policy
          applies on its own: offer limits, Dream and Super-Dream tiers by CTC, and which other
          applications close.
        </p>
        <p>An offer left unanswered expires on its date.</p>
      </GateCopy>
      <Sample className="lg:col-span-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <Sheet className="flex flex-col gap-4 p-4 sm:p-6">
            <StatusTag stage="selected" className="self-start">
              Offer received
            </StatusTag>
            <div className="flex flex-col gap-1">
              <p className="type-title">Graduate Engineer Trainee</p>
              <p className="type-body-dense text-ink-muted">Company A</p>
            </div>
            <dl className="grid gap-3 type-body-dense">
              <div className="flex flex-col gap-0.5">
                <dt className="text-ink-muted">CTC</dt>
                <dd className="type-figure">₹ 6,50,000 a year (₹ 6.5 LPA)</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-ink-muted">Accept by</dt>
                <dd className="type-figure">12 Dec 2026, 5:00 pm</dd>
              </div>
            </dl>
            <div className="mt-auto flex gap-2">
              <ShownButton>Accept offer</ShownButton>
              <ShownButton variant="ghost">Decline</ShownButton>
            </div>
          </Sheet>
          <Sheet className="flex flex-col gap-4 p-4 sm:p-6">
            <p className="type-title">Placement policy</p>
            <dl className="divide-y divide-line type-body-dense">
              {POLICY.map(([term, value]) => (
                <div key={term} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
                  <dt className="text-ink-muted">{term}</dt>
                  <dd className="type-label tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </Sheet>
        </div>
      </Sample>
    </Gate>
  );
}

const BRANCHES = [
  { branch: 'Computer Science & Engineering', eligible: 120, placed: 96 },
  { branch: 'Information Technology', eligible: 60, placed: 45 },
  { branch: 'Electronics & Communication', eligible: 90, placed: 58 },
  { branch: 'Electrical & Electronics', eligible: 60, placed: 31 },
  { branch: 'Mechanical Engineering', eligible: 72, placed: 29 },
] as const;

function ReportedGate() {
  return (
    <Gate ground="white" labelledBy="gate-reported">
      <GateCopy id="gate-reported" title="Report the season as it runs" className="lg:col-span-5">
        <p>
          Placement by branch, drive, company and CTC range, filtered by batch. Every chart has a
          table beside it, and every table exports to CSV or Excel.
        </p>
        <p className="flex flex-wrap items-center gap-2">
          <Tag>Coming soon</Tag>
          <span>Reports in NAAC, NBA and NIRF formats.</span>
        </p>
      </GateCopy>
      <Sample className="lg:col-span-7">
        <Sheet>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:px-6">
            <p className="type-title">Placed by branch</p>
            <span className="flex gap-2">
              <Tag>Batch 2026</Tag>
              <Tag>All companies</Tag>
            </span>
          </div>
          <table className="w-full type-body-dense">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={th}>
                  Branch
                </th>
                <th scope="col" className={cn(th, 'text-right max-sm:hidden')}>
                  Eligible
                </th>
                <th scope="col" className={cn(th, 'text-right max-sm:hidden')}>
                  Placed
                </th>
                <th scope="col" className={cn(th, 'w-2/5')}>
                  Placed share
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {BRANCHES.map(({ branch, eligible, placed }) => {
                const share = Math.round((placed / eligible) * 100);
                return (
                  <tr key={branch}>
                    <th scope="row" className={cn(td, 'text-left font-normal')}>
                      {branch}
                    </th>
                    <td className={cn(td, 'text-right tabular-nums max-sm:hidden')}>{eligible}</td>
                    <td className={cn(td, 'text-right tabular-nums max-sm:hidden')}>{placed}</td>
                    <td className={td}>
                      <span className="flex items-center gap-3">
                        <span aria-hidden className="h-3 flex-1">
                          <span
                            className="block h-full rounded-r-tag bg-ink"
                            style={{ width: `${share}%` }}
                          />
                        </span>
                        <span className="w-10 text-right tabular-nums">{share}%</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Sheet>
      </Sample>
    </Gate>
  );
}

/** Each section is a gate the hero's procession reaches, in the order a student walks them. */
export function Gates() {
  return (
    <>
      <VerifiedGate />
      <EligibleGate />
      <ShortlistedGate />
      <PlacedGate />
      <ReportedGate />
    </>
  );
}
