import { z } from 'zod';

/** Database ids are Prisma cuid() strings. */
export const idSchema = z.cuid();

export const cursorPaginationQuery = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CursorPaginationQuery = z.infer<typeof cursorPaginationQuery>;

/** Shape of every paginated list response. */
export interface Paginated<T> {
  data: T[];
  nextCursor: string | null;
}

/** Trimmed and lowercased before validation, so stored emails compare reliably. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter an email address, like name@college.edu.'));
