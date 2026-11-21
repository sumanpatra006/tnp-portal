import type { CreateChangeRequestInput, VerificationQueueQuery } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { VerificationService } from './verification.service.js';

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db, id: String(req.params.id) };
};
const body = <T>(req: Request) => req.body as T;

export function createVerificationController(s: VerificationService) {
  return {
    submit: (async (req, res) => {
      const { db, actor } = context(req);
      res.json(await s.submit(db, actor));
    }) satisfies RequestHandler,

    requestChange: (async (req, res) => {
      const { db, actor } = context(req);
      res.status(201).json({
        changeRequest: await s.requestChange(db, actor, body<CreateChangeRequestInput>(req)),
      });
    }) satisfies RequestHandler,

    queue: (async (req, res) => {
      const { db } = context(req);
      res.json(await s.queue(db, req.query as unknown as VerificationQueueQuery));
    }) satisfies RequestHandler,

    changeRequests: (async (req, res) => {
      const { db } = context(req);
      res.json(
        await s.changeRequests(
          db,
          req.query as unknown as Parameters<VerificationService['changeRequests']>[1],
        ),
      );
    }) satisfies RequestHandler,

    verify: (async (req, res) => {
      const { db, actor, id } = context(req);
      res.json(await s.verify(db, actor, id));
    }) satisfies RequestHandler,

    bulkVerify: (async (req, res) => {
      const { db, actor } = context(req);
      res.json(await s.bulkVerify(db, actor, body<{ studentIds: string[] }>(req).studentIds));
    }) satisfies RequestHandler,

    requestChanges: (async (req, res) => {
      const { db, actor, id } = context(req);
      res.json(await s.requestChanges(db, actor, id, body<{ comment: string }>(req).comment));
    }) satisfies RequestHandler,

    verifyDocument: (async (req, res) => {
      const { db, actor, id } = context(req);
      res.json(await s.verifyDocument(db, actor, id, String(req.params.docId)));
    }) satisfies RequestHandler,

    rejectDocument: (async (req, res) => {
      const { db, actor, id } = context(req);
      const { reason } = body<{ reason: string }>(req);
      res.json(await s.rejectDocument(db, actor, id, String(req.params.docId), reason));
    }) satisfies RequestHandler,

    approveChangeRequest: (async (req, res) => {
      const { db, actor, id } = context(req);
      res.json(await s.approveChangeRequest(db, actor, id, body<{ note?: string }>(req).note));
    }) satisfies RequestHandler,

    rejectChangeRequest: (async (req, res) => {
      const { db, actor, id } = context(req);
      res.json(await s.rejectChangeRequest(db, actor, id, body<{ note?: string }>(req).note));
    }) satisfies RequestHandler,
  };
}

export type VerificationController = ReturnType<typeof createVerificationController>;
