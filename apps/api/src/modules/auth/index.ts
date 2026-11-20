import { randomBytes } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import type { Logger } from 'pino';
import type { Mailer } from '../../config/mailer.js';
import { authenticate } from '../../middleware/authenticate.js';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import { createAccountService } from './account.service.js';
import { createAuthController } from './auth.controller.js';
import { createAuthRepository } from './auth.repository.js';
import { authRoutes } from './auth.routes.js';
import { createAuthService } from './auth.service.js';
import { passwordService } from './password.service.js';
import { createTokenService, hashToken, type TokenConfig } from './token.service.js';

const TWO_FACTOR_CHALLENGE_SECONDS = 300;

export function createAuthModule(deps: {
  isProduction: boolean;
  jwt: TokenConfig;
  sendCommand: SendCommand;
  mailer: Mailer;
  webOrigin: string;
  logger: Logger;
}) {
  const repo = createAuthRepository(unscopedPrisma);
  const tokens = createTokenService(deps.jwt, repo);
  const { authLimiter, rateLimit } = createRateLimiters(deps.sendCommand);
  const userLimiter = rateLimit('email-request', {
    windowMs: 15 * 60_000,
    max: 5,
    key: (req) => req.user?.id ?? '',
  });

  // Short-lived, single-user challenge ids in Redis, stored hashed like every other token.
  const twoFactorChallenges = {
    async create(userId: string) {
      const id = randomBytes(32).toString('base64url');
      await deps.sendCommand(
        'SET',
        `2fa:challenge:${hashToken(id)}`,
        userId,
        'EX',
        String(TWO_FACTOR_CHALLENGE_SECONDS),
      );
      return id;
    },
  };

  const service = createAuthService({
    repo,
    tokens,
    passwords: passwordService,
    twoFactorChallenges,
  });
  const account = createAccountService({
    repo,
    passwords: passwordService,
    mailer: deps.mailer,
    webOrigin: deps.webOrigin,
    background: (task) => {
      task().catch((err: unknown) => deps.logger.error({ err }, 'background task failed'));
    },
  });
  const requireUser = authenticate(tokens);
  return {
    router: authRoutes(createAuthController(service, account, deps.isProduction), {
      authenticate: requireUser,
      authLimiter,
      userLimiter,
      isProduction: deps.isProduction,
    }),
    /** For other modules' routes. */
    authenticate: requireUser,
    /** For other modules: invites and session control. */
    account,
    auth: service,
  };
}
