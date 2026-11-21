import { randomBytes } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import type { Request } from 'express';
import type { Logger } from 'pino';
import type { Mailer } from '../../config/mailer.js';
import type { AuditService } from '../audit/index.js';
import { authenticate } from '../../middleware/authenticate.js';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import { createAccountService } from './account.service.js';
import { createAuthController } from './auth.controller.js';
import { createAuthRepository } from './auth.repository.js';
import { authRoutes } from './auth.routes.js';
import { createAuthService } from './auth.service.js';
import { passwordService } from './password.service.js';
import { createTokenService, hashToken, type TokenConfig } from './token.service.js';
import { createTwoFactorService } from './two-factor.service.js';

const TWO_FACTOR_CHALLENGE_SECONDS = 300;
const FIFTEEN_MINUTES = 15 * 60_000;

export function createAuthModule(deps: {
  isProduction: boolean;
  jwt: TokenConfig;
  totpEncryptionKey: Buffer;
  sendCommand: SendCommand;
  mailer: Mailer;
  webOrigin: string;
  logger: Logger;
  audit: AuditService;
}) {
  const repo = createAuthRepository(unscopedPrisma);
  const tokens = createTokenService(deps.jwt, repo);
  const { authLimiter, rateLimit } = createRateLimiters(deps.sendCommand);
  const perUser = (name: string) =>
    rateLimit(name, { windowMs: FIFTEEN_MINUTES, max: 5, key: (req) => req.user?.id ?? '' });
  const challengeLimiter = rateLimit('2fa-challenge', {
    windowMs: FIFTEEN_MINUTES,
    max: 5,
    key: (req) => {
      const id = (req.body as { challengeId?: unknown } | undefined)?.challengeId;
      return typeof id === 'string' ? id : '';
    },
  });

  // Short-lived challenge ids in Redis, stored hashed like every other token.
  const challengeKey = (id: string) => `2fa:challenge:${hashToken(id)}`;
  const twoFactorChallenges = {
    async create(user: { id: string; institutionId: string | null }) {
      const id = randomBytes(32).toString('base64url');
      const value = `${user.institutionId ?? ''}:${user.id}`;
      await deps.sendCommand(
        'SET',
        challengeKey(id),
        value,
        'EX',
        String(TWO_FACTOR_CHALLENGE_SECONDS),
      );
      return id;
    },
    async find(id: string) {
      const value = await deps.sendCommand('GET', challengeKey(id));
      if (typeof value !== 'string') return null;
      const [institutionId = '', userId = ''] = value.split(':');
      return { id: userId, institutionId: institutionId || null };
    },
    consume: async (id: string) => (await deps.sendCommand('DEL', challengeKey(id))) === 1,
  };

  const account = createAccountService({
    repo,
    passwords: passwordService,
    mailer: deps.mailer,
    webOrigin: deps.webOrigin,
    background: (task) => {
      task().catch((err: unknown) => deps.logger.error({ err }, 'background task failed'));
    },
  });
  const service = createAuthService({
    repo,
    sendVerification: account.sendVerification,
    audit: deps.audit,
    tokens,
    passwords: passwordService,
    twoFactorChallenges,
  });
  const twoFactor = createTwoFactorService({
    repo,
    auth: service,
    passwords: passwordService,
    challenges: twoFactorChallenges,
    encryptionKey: deps.totpEncryptionKey,
  });
  // Every request made while a super admin acts as a user is on the audit log.
  const onImpersonated = async (req: Request) => {
    if (!req.user?.imp) return;
    await deps.audit.log({
      action: 'impersonation.request',
      actorId: req.user.imp,
      institutionId: req.user.institutionId,
      entityType: 'User',
      entityId: req.user.id,
      after: { method: req.method, path: req.originalUrl.split('?')[0] },
      ip: req.ip,
    });
  };
  const requireUser = authenticate(tokens, { onImpersonated });

  return {
    router: authRoutes(createAuthController(service, account, twoFactor, deps.isProduction), {
      authenticate: requireUser,
      authenticateOwner: authenticate(tokens, { onImpersonated, allowImpersonation: false }),
      authenticateForSetup: authenticate(tokens, {
        onImpersonated,
        allowTwoFactorSetup: true,
        allowImpersonation: false,
      }),
      authLimiter,
      userLimiter: perUser('email-request'),
      twoFactorLimiter: perUser('2fa'),
      challengeLimiter,
      isProduction: deps.isProduction,
    }),
    /** For other modules' routes. */
    authenticate: requireUser,
    /** For other modules: invites and session control. */
    account,
    tokens,
    auth: service,
  };
}
