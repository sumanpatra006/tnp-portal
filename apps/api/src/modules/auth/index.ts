import { randomBytes } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { authenticate } from '../../middleware/authenticate.js';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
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
}) {
  const repo = createAuthRepository(unscopedPrisma);
  const tokens = createTokenService(deps.jwt, repo);
  const { authLimiter } = createRateLimiters(deps.sendCommand);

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
  const requireUser = authenticate(tokens);
  return {
    router: authRoutes(createAuthController(service, deps.isProduction), {
      authenticate: requireUser,
      authLimiter,
      isProduction: deps.isProduction,
    }),
    /** For other modules' routes. */
    authenticate: requireUser,
  };
}
