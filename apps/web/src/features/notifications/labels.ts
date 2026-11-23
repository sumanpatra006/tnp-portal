import type { NotificationType } from '@tnp/shared';

// Plain constants (labels.test.ts keeps them equal to @tnp/shared), so pages do not load zod.

export const NOTIFICATION_TYPE_LABEL: Record<NotificationType, string> = {
  DRIVE_PUBLISHED: 'New drives',
  APPLICATION_STATUS_CHANGED: 'Application updates',
  ROUND_RESULT: 'Round results',
  OFFER_ISSUED: 'New offers',
  OFFER_EXPIRING: 'Offer reminders',
  PROFILE_VERIFIED: 'Profile verified',
  PROFILE_CHANGES_REQUESTED: 'Profile changes requested',
  ANNOUNCEMENT: 'Announcements',
};
