import { z } from 'zod';
import { cursorPaginationQuery, idSchema } from './common.js';

/** Who an announcement is for; leaving a list out (or empty) puts no limit on it. */
export const audienceSchema = z
  .object({
    departmentIds: z.array(idSchema).max(50).optional(),
    graduationYears: z.array(z.int().min(2000).max(2100)).max(10).optional(),
  })
  .strict();

const title = z.string().trim().min(1, 'Give the announcement a title.').max(150);
const body = z.string().trim().min(1, 'Write the announcement.').max(5000);
const expiresAt = z.iso.datetime({ offset: true }).nullable();

export const createAnnouncementSchema = z
  .object({
    title,
    body,
    audience: audienceSchema.default({}),
    /** When it stops being shown; none means it stays until deleted. */
    expiresAt: expiresAt.default(null),
    /** Also email it to the audience, besides showing it. */
    sendEmail: z.boolean().default(false),
  })
  .strict();
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;

/** Wording, audience and expiry can change later; who it was emailed to cannot. */
export const updateAnnouncementSchema = z
  .object({
    title: title.optional(),
    body: body.optional(),
    audience: audienceSchema.optional(),
    expiresAt: expiresAt.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Change at least one thing.' });
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;

export const announcementSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  audience: audienceSchema,
  emailed: z.boolean(),
  publishedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});
export type AnnouncementDto = z.infer<typeof announcementSchema>;

export const announcementsQuerySchema = cursorPaginationQuery;
export type AnnouncementsQuery = z.infer<typeof announcementsQuerySchema>;

/** What a student sees: the current announcements meant for them. */
export const myAnnouncementSchema = announcementSchema.pick({
  id: true,
  title: true,
  body: true,
  publishedAt: true,
  expiresAt: true,
});
export type MyAnnouncementDto = z.infer<typeof myAnnouncementSchema>;
