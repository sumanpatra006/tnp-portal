import type {
  AcademicRecordInput,
  AttachDocumentInput,
  CertificationInput,
  ExperienceInput,
  ProjectInput,
  ActivityInput,
  UpdateProfileInput,
} from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { StudentsService } from './students.service.js';

type Context = {
  db: NonNullable<Request['db']>;
  actor: NonNullable<Request['user']>;
  id: string;
  body: unknown;
};

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request): Context => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db, id: String(req.params.id), body: req.body };
};

/** Every handler answers with the whole refreshed profile, so the page never re-fetches. */
const handle =
  (status: number, run: (c: Context) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    res.status(status).json({ profile: await run(context(req)) });
  };

export function createStudentsController(s: StudentsService) {
  return {
    get: handle(200, (c) => s.get(c.db, c.actor)),
    getById: handle(200, (c) => s.getById(c.db, c.id)),
    update: handle(200, (c) => s.update(c.db, c.actor, c.body as UpdateProfileInput)),

    addAcademic: handle(201, (c) => s.addAcademic(c.db, c.actor, c.body as AcademicRecordInput)),
    replaceAcademic: handle(200, (c) =>
      s.replaceAcademic(c.db, c.actor, c.id, c.body as AcademicRecordInput),
    ),
    removeAcademic: handle(200, (c) => s.removeAcademic(c.db, c.actor, c.id)),

    attachDocument: handle(201, (c) =>
      s.attachDocument(c.db, c.actor, c.body as AttachDocumentInput),
    ),
    removeDocument: handle(200, (c) => s.removeDocument(c.db, c.actor, c.id)),

    addExperience: handle(201, (c) => s.addExperience(c.db, c.actor, c.body as ExperienceInput)),
    replaceExperience: handle(200, (c) =>
      s.replaceExperience(c.db, c.actor, c.id, c.body as ExperienceInput),
    ),
    removeExperience: handle(200, (c) => s.removeExperience(c.db, c.actor, c.id)),

    addProject: handle(201, (c) => s.addProject(c.db, c.actor, c.body as ProjectInput)),
    replaceProject: handle(200, (c) =>
      s.replaceProject(c.db, c.actor, c.id, c.body as ProjectInput),
    ),
    removeProject: handle(200, (c) => s.removeProject(c.db, c.actor, c.id)),

    addActivity: handle(201, (c) => s.addActivity(c.db, c.actor, c.body as ActivityInput)),
    replaceActivity: handle(200, (c) =>
      s.replaceActivity(c.db, c.actor, c.id, c.body as ActivityInput),
    ),
    removeActivity: handle(200, (c) => s.removeActivity(c.db, c.actor, c.id)),

    addCertification: handle(201, (c) =>
      s.addCertification(c.db, c.actor, c.body as CertificationInput),
    ),
    replaceCertification: handle(200, (c) =>
      s.replaceCertification(c.db, c.actor, c.id, c.body as CertificationInput),
    ),
    removeCertification: handle(200, (c) => s.removeCertification(c.db, c.actor, c.id)),
  };
}

export type StudentsController = ReturnType<typeof createStudentsController>;
