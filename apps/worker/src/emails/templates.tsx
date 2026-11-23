import { render } from '@react-email/components';
import type { EmailData, EmailJob, EmailTemplate } from '@tnp/shared';
import type { ReactElement } from 'react';
import { EmailLayout, P } from './layout.js';

/** Line breaks in visitor text could forge extra headers if they reached a subject. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

function Notice(props: { data: EmailData['notification']; button: string }) {
  const { name, title, body, url } = props.data;
  return (
    <EmailLayout
      preview={body ?? title}
      heading={title}
      button={{ label: props.button, href: url }}
    >
      <P>Hello {name},</P>
      {body ? <P>{body}</P> : null}
    </EmailLayout>
  );
}

type View = { subject: string; element: ReactElement };

const views: { [T in EmailTemplate]: (data: EmailData[T]) => View } = {
  'verify-email': ({ url }) => ({
    subject: 'Verify your email address',
    element: (
      <EmailLayout
        preview="Confirm that this is your email address."
        heading="Verify your email address"
        button={{ label: 'Verify email address', href: url }}
      >
        <P>Open this link to verify your email address. It expires in 24 hours.</P>
        <P>If you did not ask for it, ignore this email.</P>
      </EmailLayout>
    ),
  }),
  'reset-password': ({ url }) => ({
    subject: 'Reset your password',
    element: (
      <EmailLayout
        preview="Choose a new password."
        heading="Reset your password"
        button={{ label: 'Choose a new password', href: url }}
      >
        <P>
          Open this link to choose a new password. It expires in 30 minutes and signs you out
          everywhere.
        </P>
        <P>If you did not ask for it, ignore this email.</P>
      </EmailLayout>
    ),
  }),
  invite: ({ name, institutionName, url }) => ({
    subject: `You are invited to ${oneLine(institutionName)} on the T&P Portal`,
    element: (
      <EmailLayout
        preview={`Set your password for ${institutionName}.`}
        heading={`Join ${institutionName}`}
        button={{ label: 'Set your password', href: url }}
      >
        <P>Hello {name},</P>
        <P>
          You have been invited to the {institutionName} placement portal. Open this link to set
          your password. It expires in 7 days.
        </P>
      </EmailLayout>
    ),
  }),
  'drive-published': (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="View the drive" />,
  }),
  'application-status': (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="View your applications" />,
  }),
  'offer-issued': (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="View the offer" />,
  }),
  'offer-expiring': (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="Respond to the offer" />,
  }),
  announcement: (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="Read the announcement" />,
  }),
  'company-email': (d) => ({
    subject: oneLine(d.subject),
    element: (
      <EmailLayout
        preview={d.body.split('\n')[0] ?? d.subject}
        heading={d.subject}
        brand={d.institutionName}
        footer={`Sent by ${d.senderName} for ${d.institutionName} through the T&P Portal. Reply to this email to reach them.`}
      >
        {d.body.split(/\n{2,}/).map((paragraph, i) => (
          <P key={i}>
            {paragraph
              .split('\n')
              .flatMap((line, j) => (j === 0 ? [line] : [<br key={j} />, line]))}
          </P>
        ))}
      </EmailLayout>
    ),
  }),
  notification: (data) => ({
    subject: oneLine(data.title),
    element: <Notice data={data} button="Open the portal" />,
  }),
  dunning: ({ stage, graceDays, url }) =>
    stage === 'PAST_DUE'
      ? {
          subject: 'Your T&P Portal payment did not go through',
          element: (
            <EmailLayout
              preview="Check your payment details."
              heading="Your payment did not go through"
              button={{ label: 'Check payment details', href: url }}
            >
              <P>
                The latest payment for your college&rsquo;s T&amp;P Portal plan failed. Everything
                keeps working for {graceDays} days; after that the portal becomes read-only until
                the payment goes through.
              </P>
            </EmailLayout>
          ),
        }
      : {
          subject: 'Your T&P Portal is now read-only',
          element: (
            <EmailLayout
              preview="Renew the plan to switch everything back on."
              heading="Your portal is now read-only"
              button={{ label: 'Renew the plan', href: url }}
            >
              <P>
                The payment for your college&rsquo;s T&amp;P Portal plan is still outstanding after{' '}
                {graceDays} days, so the portal is now read-only: everyone can still see the data,
                but nothing can be changed.
              </P>
            </EmailLayout>
          ),
        },
  'demo-request': (d) => ({
    subject: `Demo request: ${oneLine(d.collegeName)}`,
    element: (
      <EmailLayout preview={`${d.name} asked for a demo.`} heading="New demo request">
        <P>Name: {d.name}</P>
        <P>Email: {d.email}</P>
        <P>Phone: {d.phone ?? 'not given'}</P>
        <P>College: {d.collegeName}</P>
        <P>Role: {d.role}</P>
        <P>Source: {d.source}</P>
        <P>{d.message ?? '(no message)'}</P>
      </EmailLayout>
    ),
  }),
};

/** The subject, HTML and plain-text alternative of an email. */
export async function renderEmail(job: EmailJob) {
  const view = (views[job.template] as (data: EmailJob['data']) => View)(job.data);
  const [html, text] = await Promise.all([
    render(view.element),
    render(view.element, { plainText: true }),
  ]);
  return { subject: view.subject, html, text };
}
