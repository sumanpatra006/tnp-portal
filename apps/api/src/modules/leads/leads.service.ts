import type { createLeadSchema } from '@tnp/shared';
import type { z } from 'zod';
import type { Mailer } from '../../config/mailer.js';
import type { Turnstile } from '../../config/turnstile.js';
import { AppError } from '../../utils/AppError.js';
import type { LeadsRepository } from './leads.repository.js';

type LeadInput = z.output<typeof createLeadSchema>;

const ROLE_LABELS = {
  TNP: 'T&P officer or staff',
  MANAGEMENT: 'Principal, director or dean',
  FACULTY: 'Faculty',
  OTHER: 'Other',
} as const;

export function createLeadsService(deps: {
  repo: LeadsRepository;
  turnstile: Turnstile;
  mailer: Mailer;
  salesNotifyEmail: string;
}) {
  return {
    async create(input: LeadInput, ip: string | undefined) {
      // Same answer for both checks, so a bot learns nothing about which one it failed.
      if (input.website) {
        throw new AppError('SUBMISSION_REJECTED', 400, 'This request could not be accepted.');
      }
      if (!(await deps.turnstile.verify(input.turnstileToken, ip))) {
        throw new AppError(
          'BOT_CHECK_FAILED',
          400,
          'The check that you are not a robot did not pass. Try it again.',
        );
      }

      const { turnstileToken: _token, website: _website, ...lead } = input;
      await deps.repo.create(lead);

      // The template keeps visitor text out of the subject's line breaks and out of the markup.
      void deps.mailer.send({
        template: 'demo-request',
        to: deps.salesNotifyEmail,
        data: {
          name: lead.name,
          email: lead.email,
          phone: lead.phone ?? null,
          collegeName: lead.collegeName,
          role: ROLE_LABELS[lead.role],
          source: lead.source,
          message: lead.message ?? null,
        },
      });
    },
  };
}

export type LeadsService = ReturnType<typeof createLeadsService>;
