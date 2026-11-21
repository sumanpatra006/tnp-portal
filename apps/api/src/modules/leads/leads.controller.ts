import type { createLeadSchema } from '@tnp/shared';
import type { RequestHandler } from 'express';
import type { z } from 'zod';
import type { LeadsService } from './leads.service.js';

export function createLeadsController(service: LeadsService) {
  return {
    create: (async (req, res) => {
      await service.create(req.body as z.output<typeof createLeadSchema>, req.ip);
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

export type LeadsController = ReturnType<typeof createLeadsController>;
