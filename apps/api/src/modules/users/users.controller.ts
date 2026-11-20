import type { CursorPaginationQuery, InviteStaffInput, UpdateUserInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { UsersService } from './users.service.js';

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createUsersController(service: UsersService) {
  return {
    invite: (async (req, res) => {
      const { actor, db } = context(req);
      const user = await service.invite(db, actor, req.body as InviteStaffInput);
      res.status(201).json({ user });
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      const { db } = context(req);
      res.json(await service.list(db, req.query as unknown as CursorPaginationQuery));
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { actor, db } = context(req);
      const id = String(req.params.id);
      res.json({ user: await service.update(db, actor, id, req.body as UpdateUserInput) });
    }) satisfies RequestHandler,
  };
}

export type UsersController = ReturnType<typeof createUsersController>;
