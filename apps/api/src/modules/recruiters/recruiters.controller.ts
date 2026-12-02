import type {
  ApproveOfferSubmissionInput,
  DriveApplicationsQuery,
  InviteRecruiterInput,
  OfferSubmissionsQuery,
  RejectOfferSubmissionInput,
  RoundResultsInput,
  SetDriveRecruitersInput,
  SubmitOfferInput,
} from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { RecruitersService } from './recruiters.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const id = (req: Request) => String(req.params.id);

export function createRecruitersController(service: RecruitersService) {
  return {
    // T&P
    invite: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as InviteRecruiterInput;
      res.status(201).json({ user: await service.invite(db, actor, id(req), input) });
    }) satisfies RequestHandler,

    listForCompany: (async (req, res) => {
      res.json({ data: await service.listForCompany(context(req).db, id(req)) });
    }) satisfies RequestHandler,

    forDrive: (async (req, res) => {
      res.json({ data: await service.forDrive(context(req).db, id(req)) });
    }) satisfies RequestHandler,

    setForDrive: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as SetDriveRecruitersInput;
      res.json({ data: await service.setForDrive(db, actor, id(req), input) });
    }) satisfies RequestHandler,

    submissions: (async (req, res) => {
      const query = req.query as unknown as OfferSubmissionsQuery;
      res.json({ data: await service.submissions(context(req).db, query) });
    }) satisfies RequestHandler,

    approve: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as ApproveOfferSubmissionInput;
      res.json({ submission: await service.approve(db, actor, id(req), input) });
    }) satisfies RequestHandler,

    reject: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as RejectOfferSubmissionInput;
      res.json({ submission: await service.reject(db, actor, id(req), input) });
    }) satisfies RequestHandler,

    // The company portal
    myDrives: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ data: await service.myDrives(db, actor) });
    }) satisfies RequestHandler,

    myDrive: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ drive: await service.myDrive(db, actor, id(req)) });
    }) satisfies RequestHandler,

    applicants: (async (req, res) => {
      const { actor, db } = context(req);
      const query = req.query as unknown as DriveApplicationsQuery;
      res.json(await service.applicants(db, actor, id(req), query));
    }) satisfies RequestHandler,

    resume: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ url: await service.resumeUrl(db, actor, id(req)) });
    }) satisfies RequestHandler,

    recordResults: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as RoundResultsInput;
      res.json(await service.recordResults(db, actor, id(req), input));
    }) satisfies RequestHandler,

    requestResumeZip: (async (req, res) => {
      const { actor, db } = context(req);
      res.status(202).json({ export: await service.requestResumeZip(db, actor, id(req)) });
    }) satisfies RequestHandler,

    myExport: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ export: await service.myExport(db, actor, id(req)) });
    }) satisfies RequestHandler,

    myExportDownload: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ url: await service.myExportUrl(db, actor, id(req)) });
    }) satisfies RequestHandler,

    submitOffer: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as SubmitOfferInput;
      res.status(201).json({ submission: await service.submitOffer(db, actor, id(req), input) });
    }) satisfies RequestHandler,

    mySubmissions: (async (req, res) => {
      const { actor, db } = context(req);
      const query = req.query as unknown as OfferSubmissionsQuery;
      res.json({ data: await service.mySubmissions(db, actor, query) });
    }) satisfies RequestHandler,
  };
}

export type RecruitersController = ReturnType<typeof createRecruitersController>;
