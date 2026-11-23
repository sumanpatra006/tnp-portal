import { z } from 'zod';
import { idSchema } from '../schemas/common.js';

/** The events that notify a user. Each is added to the outbox in the transaction that causes it. */
export const NOTIFICATION_TYPES = [
  'DRIVE_PUBLISHED',
  'APPLICATION_STATUS_CHANGED',
  'ROUND_RESULT',
  'OFFER_ISSUED',
  /** 24 hours before an offer's accept-by time. */
  'OFFER_EXPIRING',
  'PROFILE_VERIFIED',
  'PROFILE_CHANGES_REQUESTED',
  'ANNOUNCEMENT',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const isNotificationType = (value: string): value is NotificationType =>
  (NOTIFICATION_TYPES as readonly string[]).includes(value);

export type Channels = { email: boolean; inApp: boolean };

/**
 * Where each type goes until the user chooses otherwise: every type in the app, and by email the
 * ones a student should not miss while away from the portal.
 */
export const DEFAULT_CHANNELS: Readonly<Record<NotificationType, Channels>> = {
  DRIVE_PUBLISHED: { inApp: true, email: true },
  APPLICATION_STATUS_CHANGED: { inApp: true, email: true },
  ROUND_RESULT: { inApp: true, email: false },
  OFFER_ISSUED: { inApp: true, email: true },
  OFFER_EXPIRING: { inApp: true, email: true },
  PROFILE_VERIFIED: { inApp: true, email: false },
  PROFILE_CHANGES_REQUESTED: { inApp: true, email: false },
  // Emailed only when T&P chose to email that announcement (its event says so).
  ANNOUNCEMENT: { inApp: true, email: true },
};

/** What each type is called where a user chooses channels. */
export const NOTIFICATION_LABELS: Readonly<
  Record<NotificationType, { label: string; description: string }>
> = {
  DRIVE_PUBLISHED: {
    label: 'New drives',
    description: 'A drive you are eligible for is published.',
  },
  APPLICATION_STATUS_CHANGED: {
    label: 'Application updates',
    description: 'An application of yours is withdrawn by the placement policy.',
  },
  ROUND_RESULT: {
    label: 'Round results',
    description: 'The result of a round you took part in.',
  },
  OFFER_ISSUED: { label: 'New offers', description: 'A company makes you an offer.' },
  OFFER_EXPIRING: {
    label: 'Offer reminders',
    description: 'An offer you have not answered expires within a day.',
  },
  PROFILE_VERIFIED: { label: 'Profile verified', description: 'T&P verifies your profile.' },
  PROFILE_CHANGES_REQUESTED: {
    label: 'Profile changes requested',
    description: 'T&P asks you to change something in your profile.',
  },
  ANNOUNCEMENT: {
    label: 'Announcements',
    description: 'T&P posts an announcement for you.',
  },
};

/** What each outbox event carries: ids only, so a handler reads current data when it runs. */
export const outboxPayloads = {
  DRIVE_PUBLISHED: z.object({ driveId: idSchema, userId: idSchema }),
  APPLICATION_STATUS_CHANGED: z.object({ applicationId: idSchema, status: z.string() }),
  ROUND_RESULT: z.object({ applicationId: idSchema, roundId: idSchema, outcome: z.string() }),
  OFFER_ISSUED: z.object({ offerId: idSchema }),
  OFFER_EXPIRING: z.object({ offerId: idSchema }),
  PROFILE_VERIFIED: z.object({ userId: idSchema }),
  PROFILE_CHANGES_REQUESTED: z.object({ userId: idSchema }),
  /** `email`: T&P chose to email this announcement as well as show it. */
  ANNOUNCEMENT: z.object({ announcementId: idSchema, userId: idSchema, email: z.boolean() }),
} as const satisfies Record<NotificationType, z.ZodType>;

export type OutboxPayloads = { [K in NotificationType]: z.infer<(typeof outboxPayloads)[K]> };

/** An event to add to the outbox; `dedupeKey` keeps a repeated add from making a second event. */
export type OutboxEventInput = {
  [K in NotificationType]: { type: K; payload: OutboxPayloads[K]; dedupeKey?: string };
}[NotificationType];

/** The outbox table row for an event; the API and the worker both write events through it. */
export const toOutboxRow = (e: OutboxEventInput) => ({
  type: e.type,
  payload: e.payload,
  dedupeKey: e.dedupeKey ?? null,
});
