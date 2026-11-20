import type { RequestHandler } from 'express';
import type { AccountService } from '../auth/account.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { createUsersController } from './users.controller.js';
import { usersRoutes } from './users.routes.js';
import { createUsersService } from './users.service.js';

export function createUsersModule(deps: {
  authenticate: RequestHandler;
  account: AccountService;
  auth: AuthService;
}) {
  const service = createUsersService(deps);
  return { router: usersRoutes(createUsersController(service), deps.authenticate) };
}
