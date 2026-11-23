import type { Notification } from '@tnp/db';
import type { NotificationDto } from '@tnp/shared';

export const toNotification = (n: Notification): NotificationDto => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  link: n.link,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});
