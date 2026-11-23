import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../domain/notifications.js';
import { cursorPaginationQuery, idSchema } from './common.js';

export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);

export const notificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  /** An app path to open, such as /student/offers/abc. */
  link: z.string().nullable(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type NotificationDto = z.infer<typeof notificationSchema>;

export const notificationsQuerySchema = cursorPaginationQuery.extend({
  type: notificationTypeSchema.optional(),
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;

export const notificationListSchema = z.object({
  data: z.array(notificationSchema),
  nextCursor: z.string().nullable(),
  unreadCount: z.int(),
});
export type NotificationListDto = z.infer<typeof notificationListSchema>;

/** Which notifications to mark read; none given means all of them. */
export const markReadSchema = z
  .object({ ids: z.array(idSchema).min(1).max(100).optional() })
  .strict();
export type MarkReadInput = z.infer<typeof markReadSchema>;

export const notificationPreferenceSchema = z.object({
  type: notificationTypeSchema,
  email: z.boolean(),
  inApp: z.boolean(),
});
export type NotificationPreferenceDto = z.infer<typeof notificationPreferenceSchema>;

export const updatePreferencesSchema = z
  .object({
    preferences: z.array(notificationPreferenceSchema).min(1).max(NOTIFICATION_TYPES.length),
  })
  .strict()
  .refine((v) => new Set(v.preferences.map((p) => p.type)).size === v.preferences.length, {
    path: ['preferences'],
    message: 'Each type can be given once.',
  });
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
