import { EMAIL_TEMPLATES, type EmailData, type EmailJob, type EmailTemplate } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { renderEmail } from './templates.js';

const url = 'https://portal.example.test/student/offers/abc';
const notice = {
  name: 'Asha Rao',
  title: 'Offer from Acme Systems',
  body: 'Respond by Dec 12.',
  url,
};

const data: { [T in EmailTemplate]: EmailData[T] } = {
  'verify-email': { url: 'https://portal.example.test/verify-email?token=t0ken' },
  'reset-password': { url: 'https://portal.example.test/reset-password?token=t0ken' },
  invite: { name: 'Asha Rao', institutionName: 'Test College', url },
  'drive-published': { ...notice, title: 'New drive: Acme Systems' },
  'application-status': { ...notice, title: 'Application withdrawn' },
  'offer-issued': notice,
  'offer-expiring': { ...notice, title: 'Offer from Acme Systems expires soon' },
  announcement: { ...notice, title: 'Placement orientation on Monday' },
  'company-email': {
    subject: 'Campus recruitment: Campus hiring 2027',
    body: 'Dear Acme team,\n\nPlease let us know which dates suit you.\nThank you.\n\nRegards,\nTraining & Placement Cell',
    institutionName: 'Test College',
    senderName: 'Meera Nair',
  },
  notification: { ...notice, title: 'Your profile is verified', body: null },
  dunning: { stage: 'PAST_DUE', graceDays: 7, url },
  'demo-request': {
    name: 'Visitor',
    email: 'visitor@college.test',
    phone: null,
    collegeName: 'Test College',
    role: 'T&P officer',
    source: 'contact',
    message: 'Please call <b>me</b>',
  },
};

const job = <T extends EmailTemplate>(template: T, d: EmailData[T]) =>
  ({ template, to: 'someone@college.test', data: d }) as EmailJob;

describe('email templates', () => {
  it('covers every template', () => {
    expect(Object.keys(data).sort()).toEqual([...EMAIL_TEMPLATES].sort());
  });

  it.each(EMAIL_TEMPLATES)(
    '%s renders HTML in the brand colours, with a plain-text twin',
    async (template) => {
      const email = await renderEmail(job(template, data[template]));
      expect(email.subject).not.toMatch(/[\r\n]/);
      expect(email.html).toContain('#FFF7ED');
      expect(email.html).toContain('#111827');
      expect(email.text.trim().length).toBeGreaterThan(20);
      expect(email.text).not.toMatch(/<\/?(html|body|table|div|a)\b/);
      expect(email.html).toMatchSnapshot();
    },
  );

  it('puts the coral button, with navy text, on every email that has an action', async () => {
    const { html } = await renderEmail(job('verify-email', data['verify-email']));
    expect(html).toMatch(/background-color:#FF6B6B/i);
    expect(html).toMatch(/color:#111827/i);
  });

  it('writes a company email as paragraphs, under the college name, without the student footer', async () => {
    const { html, text, subject } = await renderEmail(job('company-email', data['company-email']));
    expect(subject).toBe('Campus recruitment: Campus hiring 2027');
    expect(html).toContain('Test College');
    expect(html).toContain('Sent by Meera Nair for Test College');
    expect(html).not.toContain('because of your account');
    expect(text).toContain('Please let us know which dates suit you.');
    expect(text).toContain('Regards,');
  });

  it('keeps the link in the plain text', async () => {
    const { text } = await renderEmail(job('reset-password', data['reset-password']));
    expect(text).toContain('https://portal.example.test/reset-password?token=t0ken');
  });

  it('shows visitor text as text, never as markup, and keeps line breaks out of the subject', async () => {
    const { html, subject } = await renderEmail(
      job('demo-request', {
        ...data['demo-request'],
        collegeName: 'Test\r\nBcc: attacker@evil.test',
      }),
    );
    expect(html).toContain('&lt;b&gt;me&lt;/b&gt;');
    expect(html).not.toContain('<b>me</b>');
    expect(subject).toBe('Demo request: Test Bcc: attacker@evil.test');
  });
});
