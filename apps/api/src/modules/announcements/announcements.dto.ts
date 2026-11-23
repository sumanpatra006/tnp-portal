import type { Announcement } from '@tnp/db';
import type { AnnouncementDto, MyAnnouncementDto } from '@tnp/shared';

type Audience = AnnouncementDto['audience'];

export const toAnnouncement = (a: Announcement): AnnouncementDto => ({
  id: a.id,
  title: a.title,
  body: a.body,
  audience: a.audience as Audience,
  emailed: a.emailed,
  publishedAt: a.publishedAt.toISOString(),
  expiresAt: a.expiresAt?.toISOString() ?? null,
});

export const toMyAnnouncement = (a: Announcement): MyAnnouncementDto => ({
  id: a.id,
  title: a.title,
  body: a.body,
  publishedAt: a.publishedAt.toISOString(),
  expiresAt: a.expiresAt?.toISOString() ?? null,
});
