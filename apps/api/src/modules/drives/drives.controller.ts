import type {
  CalendarQuery,
  CreateDriveInput,
  DriveEventName,
  DriveQuery,
  StudentDriveQuery,
  UpdateDriveInput,
} from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { DrivesService } from './drives.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createDrivesController(service: DrivesService) {
  return {
    list: (async (req, res) => {
      res.json(await service.list(context(req).db, req.query as unknown as DriveQuery));
    }) satisfies RequestHandler,

    studentList: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.studentList(db, actor, req.query as unknown as StudentDriveQuery));
    }) satisfies RequestHandler,

    studentGet: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ drive: await service.studentGet(db, actor, String(req.params.id)) });
    }) satisfies RequestHandler,

    calendar: (async (req, res) => {
      const query = req.query as unknown as CalendarQuery;
      res.json({ data: await service.calendar(context(req).db, query) });
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      res.json({ drive: await service.get(context(req).db, String(req.params.id)) });
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const { actor, db } = context(req);
      res
        .status(201)
        .json({ drive: await service.create(db, actor, req.body as CreateDriveInput) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as UpdateDriveInput;
      res.json({ drive: await service.update(db, actor, String(req.params.id), input) });
    }) satisfies RequestHandler,

    remove: (async (req, res) => {
      const { actor, db } = context(req);
      await service.remove(db, actor, String(req.params.id));
      res.status(204).end();
    }) satisfies RequestHandler,

    act: (event: DriveEventName) =>
      (async (req, res) => {
        const { actor, db } = context(req);
        res.json({ drive: await service.act(db, actor, String(req.params.id), event) });
      }) satisfies RequestHandler,

    eligibleCount: (async (req, res) => {
      res.json(await service.eligibleCount(context(req).db, String(req.params.id)));
    }) satisfies RequestHandler,
  };
}

export type DrivesController = ReturnType<typeof createDrivesController>;
