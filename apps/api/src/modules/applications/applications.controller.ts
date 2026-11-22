import { idempotencyKeySchema, type ApplyInput, type MyApplicationsQuery } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { Idempotency } from '../../utils/idempotency.js';
import type { ApplicationsService } from './applications.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createApplicationsController(service: ApplicationsService, once: Idempotency) {
  return {
    /** Needs an Idempotency-Key: a retried request (or a double tap) applies only once. */
    apply: (async (req, res) => {
      const { actor, db } = context(req);
      const key = idempotencyKeySchema.safeParse(req.get('idempotency-key'));
      if (!key.success) {
        const message = key.error.issues[0]?.message ?? 'Send an Idempotency-Key header.';
        throw new AppError('VALIDATION_FAILED', 400, message, [
          { path: 'Idempotency-Key', message },
        ]);
      }
      const input = req.body as ApplyInput;
      const { status, body } = await once(
        `apply:${actor.id}`,
        key.data,
        input.jobProfileId,
        async () => ({
          status: 201,
          body: { application: await service.apply(db, actor, input) },
        }),
      );
      res.status(status).json(body);
    }) satisfies RequestHandler,

    withdraw: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ application: await service.withdraw(db, actor, String(req.params.id)) });
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.list(db, actor, req.query as unknown as MyApplicationsQuery));
    }) satisfies RequestHandler,
  };
}

export type ApplicationsController = ReturnType<typeof createApplicationsController>;
