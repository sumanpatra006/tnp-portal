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

      void deps.mailer.send({
        to: deps.salesNotifyEmail,
        // Visitor text in a header: line breaks could otherwise forge extra headers.
        subject: `Demo request: ${lead.collegeName.replace(/[\r\n]+/g, ' ')}`,
        text: [
          `Name: ${lead.name}`,
          `Email: ${lead.email}`,
          `Phone: ${lead.phone ?? 'not given'}`,
          `College: ${lead.collegeName}`,
          `Role: ${ROLE_LABELS[lead.role]}`,
          `Source: ${lead.source}`,
          '',
          lead.message ?? '(no message)',
        ].join('\n'),
      });
    },
  };
}

export type LeadsService = ReturnType<typeof createLeadsService>;
