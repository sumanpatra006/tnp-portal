import { z } from 'zod';
import type { NotificationType } from './notifications.js';

/** Every email the product sends. The API and the worker agree on these shapes. */
const notice = z.object({
  /** Who it is for, for the greeting. */
  name: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  /** Where the button goes; an absolute link into the web app. */
  url: z.url(),
});

export const emailData = {
  'verify-email': z.object({ url: z.url() }),
  'reset-password': z.object({ url: z.url() }),
  invite: z.object({ name: z.string(), institutionName: z.string(), url: z.url() }),
  'drive-published': notice,
  'application-status': notice,
  'offer-issued': notice,
  'offer-expiring': notice,
  announcement: notice,
  /** A notification type with no template of its own. */
  notification: notice,
  /** T&P to a company contact. `body` is plain text, paragraphs separated by blank lines. */
  'company-email': z.object({
    subject: z.string(),
    body: z.string(),
    institutionName: z.string(),
    senderName: z.string(),
  }),
  /** To a college's admins when a payment fails, and when the grace period runs out. */
  dunning: z.object({ stage: z.enum(['PAST_DUE', 'READ_ONLY']), graceDays: z.int(), url: z.url() }),
  /** To sales: a demo request from the website. */
  'demo-request': z.object({
    name: z.string(),
    email: z.string(),
    phone: z.string().nullable(),
    collegeName: z.string(),
    role: z.string(),
    source: z.string(),
    message: z.string().nullable(),
  }),
} as const satisfies Record<string, z.ZodType>;

export type EmailTemplate = keyof typeof emailData;
export const EMAIL_TEMPLATES = Object.keys(emailData) as EmailTemplate[];
export const isEmailTemplate = (value: string): value is EmailTemplate => value in emailData;
export type EmailData = { [T in EmailTemplate]: z.infer<(typeof emailData)[T]> };

/** What to send: a template, its data and who gets it. */
export type EmailJob = {
  [T in EmailTemplate]: {
    template: T;
    to: string;
    data: EmailData[T];
    /** The college it belongs to, for its delivery log; none for platform mail. */
    institutionId?: string | null;
    sentById?: string | null;
    /** Where replies go; the sender's own address when T&P writes to a company. */
    replyTo?: string | null;
  };
}[EmailTemplate];

export const EMAIL_JOB_NAMES = { send: 'send', delivery: 'delivery' } as const;

/** What the provider's webhook tells us about an email we sent. */
export const deliveryEventSchema = z.object({
  outcome: z.enum(['DELIVERED', 'BOUNCED']),
  /** The provider's id for the email, when it gave one. */
  providerEmailId: z.string().nullable(),
  to: z.array(z.string()),
  subject: z.string().nullable(),
});
export type DeliveryEvent = z.infer<typeof deliveryEventSchema>;

/** The template that carries each notification by email. */
export const EMAIL_FOR_NOTIFICATION: Readonly<Record<NotificationType, EmailTemplate>> = {
  DRIVE_PUBLISHED: 'drive-published',
  APPLICATION_STATUS_CHANGED: 'application-status',
  ROUND_RESULT: 'notification',
  OFFER_ISSUED: 'offer-issued',
  OFFER_EXPIRING: 'offer-expiring',
  PROFILE_VERIFIED: 'notification',
  PROFILE_CHANGES_REQUESTED: 'notification',
  ANNOUNCEMENT: 'announcement',
};
