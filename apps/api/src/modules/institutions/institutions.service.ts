import { TRIAL_DAYS, type InstitutionSignupInput } from '@tnp/shared';
import type { Turnstile } from '../../config/turnstile.js';
import { AppError } from '../../utils/AppError.js';
import type { AccountService } from '../auth/account.service.js';
import type { passwordService } from '../auth/password.service.js';
import { auditRecord } from '../audit/index.js';
import type { InstitutionsRepository } from './institutions.repository.js';

const DAY_MS = 86_400_000;

const slugTaken = () =>
  new AppError('SLUG_TAKEN', 409, 'Another college already uses this code. Choose another one.');

export function createInstitutionsService(deps: {
  repo: InstitutionsRepository;
  turnstile: Turnstile;
  account: Pick<AccountService, 'checkPolicy' | 'sendVerification'>;
  passwords: Pick<typeof passwordService, 'hash'>;
}) {
  return {
    /**
     * Creates a college on a free trial with an active, unverified COLLEGE_ADMIN, and emails the
     * admin a verification link. Sign-in waits for that link and then for 2FA setup.
     */
    async signup(input: InstitutionSignupInput, ip: string | undefined) {
      if (!(await deps.turnstile.verify(input.turnstileToken, ip))) {
        throw new AppError(
          'BOT_CHECK_FAILED',
          400,
          'The check that you are not a robot did not pass. Try it again.',
        );
      }
      deps.account.checkPolicy({ role: 'COLLEGE_ADMIN', email: input.email }, input.password);
      // Checked before the slow password hash; the unique index still decides a race.
      if (await deps.repo.slugTaken(input.slug)) throw slugTaken();

      const now = new Date();
      const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS);
      const created = await deps.repo.createWithAdmin(
        { name: input.collegeName, slug: input.slug, trialEndsAt },
        {
          name: input.adminName,
          email: input.email,
          passwordHash: await deps.passwords.hash(input.password),
          consentAt: now,
        },
        ({ institutionId, userId }) =>
          auditRecord({
            institutionId,
            actorId: userId,
            action: 'institution.signup',
            entityType: 'Institution',
            entityId: institutionId,
            after: { name: input.collegeName, slug: input.slug },
            ip,
          }),
      );
      if (!created) throw slugTaken();

      await deps.account.sendVerification(created.user);
      return { slug: created.institution.slug, trialEndsAt };
    },
  };
}

export type InstitutionsService = ReturnType<typeof createInstitutionsService>;
