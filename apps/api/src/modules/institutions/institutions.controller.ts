import type { InstitutionSignupInput, InstitutionSignupResponse } from '@tnp/shared';
import type { RequestHandler } from 'express';
import type { InstitutionsService } from './institutions.service.js';

export function createInstitutionsController(service: InstitutionsService) {
  return {
    signup: (async (req, res) => {
      const { slug, trialEndsAt } = await service.signup(
        req.body as InstitutionSignupInput,
        req.ip,
      );
      const body: InstitutionSignupResponse = {
        institution: { slug, trialEndsAt: trialEndsAt.toISOString() },
      };
      res.status(201).json(body);
    }) satisfies RequestHandler,
  };
}

export type InstitutionsController = ReturnType<typeof createInstitutionsController>;
