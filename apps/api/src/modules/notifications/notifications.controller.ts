import type { MarkReadInput, NotificationsQuery, UpdatePreferencesInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import type { NotificationHub } from '../../config/notificationHub.js';
import { AppError } from '../../utils/AppError.js';
import type { NotificationsService } from './notifications.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

/** A stream ends after this long and the browser reconnects, so a session that has ended cannot keep listening. */
export const STREAM_MAX_MS = 10 * 60_000;

export function createNotificationsController(
  service: NotificationsService,
  stream: { hub: NotificationHub; heartbeatMs: number },
) {
  return {
    list: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.list(db, actor, req.query as unknown as NotificationsQuery));
    }) satisfies RequestHandler,

    markRead: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.markRead(db, actor, req.body as MarkReadInput));
    }) satisfies RequestHandler,

    /** Server-sent events: each new notification of the signed-in user, as it is stored. */
    stream: ((req, res) => {
      const { actor } = context(req);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        // Tells a reverse proxy not to hold the events back.
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 5000\n\n');
      const unsubscribe = stream.hub.subscribe(actor.id, (json) => {
        res.write(`event: notification\ndata: ${json}\n\n`);
      });
      // A comment line keeps idle connections open through proxies and shows a dead peer.
      const heartbeat = setInterval(() => res.write(': ping\n\n'), stream.heartbeatMs);
      const lifetime = setTimeout(() => res.end(), STREAM_MAX_MS);
      req.on('close', () => {
        clearInterval(heartbeat);
        clearTimeout(lifetime);
        unsubscribe();
      });
    }) satisfies RequestHandler,

    preferences: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ data: await service.preferences(db, actor) });
    }) satisfies RequestHandler,

    savePreferences: (async (req, res) => {
      const { actor, db } = context(req);
      const body = req.body as UpdatePreferencesInput;
      res.json({ data: await service.savePreferences(db, actor, body) });
    }) satisfies RequestHandler,
  };
}

export type NotificationsController = ReturnType<typeof createNotificationsController>;
