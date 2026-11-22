import {
  calendarItemSchema,
  calendarQuery,
  createDriveSchema,
  driveListItemSchema,
  driveParams,
  driveQuery,
  driveSchema,
  eligibleCountSchema,
  studentDriveListItemSchema,
  studentDriveQuery,
  studentDriveSchema,
  updateDriveSchema,
  type DriveEventName,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize, authorizeAny } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { DrivesController } from './drives.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const driveBody = json(z.object({ drive: driveSchema }));

/** Lifecycle actions: path segment → transition event. */
const ACTIONS: [string, DriveEventName, string][] = [
  [
    'publish',
    'PUBLISH',
    'Publish a complete draft; registration then opens and closes on schedule',
  ],
  ['open', 'OPEN', 'Open registration now, ahead of schedule'],
  ['close', 'CLOSE', 'Close registration now, ahead of schedule'],
  ['start', 'START', 'Start the rounds after registration has closed'],
  ['declare-results', 'DECLARE_RESULTS', 'Declare the final results'],
  ['close-drive', 'CLOSE_DRIVE', 'Close the drive for good'],
  ['cancel', 'CANCEL', 'Cancel the drive before its rounds start'],
];

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/drives',
    summary: 'Drives, newest first; filter by status or company',
    request: { query: driveQuery },
    responses: {
      200: {
        description: 'Page',
        ...json(
          z.object({ data: z.array(driveListItemSchema), nextCursor: z.string().nullable() }),
        ),
      },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/drives/calendar',
    summary: 'Registration dates and rounds in a range of up to 62 days',
    request: { query: calendarQuery },
    responses: {
      200: { description: 'Items', ...json(z.object({ data: z.array(calendarItemSchema) })) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'post',
    path: '/drives',
    summary: 'Create a draft drive with its roles and rounds',
    request: { body: json(createDriveSchema) },
    responses: { 201: { description: 'Created', ...driveBody }, ...errors(400, 401, 403) },
  },
  {
    method: 'get',
    path: '/drives/{id}',
    summary: 'A drive with its roles, rounds and status history',
    request: { params: driveParams },
    responses: { 200: { description: 'Drive', ...driveBody }, ...errors(401, 403, 404) },
  },
  {
    method: 'patch',
    path: '/drives/{id}',
    summary:
      'Change a draft (roles and rounds are replaced when sent); once published only the registration dates',
    request: { params: driveParams, body: json(updateDriveSchema) },
    responses: {
      200: { description: 'Updated', ...driveBody },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'delete',
    path: '/drives/{id}',
    summary: 'Delete a draft',
    request: { params: driveParams },
    responses: { 204: { description: 'Deleted' }, ...errors(401, 403, 404, 409) },
  },
  {
    method: 'get',
    path: '/drives/{id}/eligible-count',
    summary: 'How many verified students meet the drive’s rules, and why the others do not',
    request: { params: driveParams },
    responses: {
      200: { description: 'Count', ...json(eligibleCountSchema) },
      ...errors(401, 403, 404),
    },
  },
  ...ACTIONS.map(([segment, , summary]): Parameters<typeof registry.registerPath>[0] => ({
    method: 'post',
    path: `/drives/{id}/${segment}`,
    summary,
    request: { params: driveParams },
    responses: { 200: { description: 'Moved', ...driveBody }, ...errors(401, 403, 404, 409) },
  })),
];
for (const p of paths) registry.registerPath({ ...p, tags: ['drives'], security });

registry.registerPath({
  method: 'get',
  path: '/me/drives',
  tags: ['drives'],
  security,
  summary: 'Drives open or announced, each with whether the student may apply and why not',
  request: { query: studentDriveQuery },
  responses: {
    200: {
      description: 'Page',
      ...json(
        z.object({ data: z.array(studentDriveListItemSchema), nextCursor: z.string().nullable() }),
      ),
    },
    ...errors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'get',
  path: '/me/drives/{id}',
  tags: ['drives'],
  security,
  summary: 'One open or announced drive, with the student’s eligibility',
  request: { params: driveParams },
  responses: {
    200: { description: 'Drive', ...json(z.object({ drive: studentDriveSchema })) },
    ...errors(401, 403, 404),
  },
});

export function studentDrivesRoutes(c: DrivesController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('profile:self'));
  router.get('/', validate({ query: studentDriveQuery }), c.studentList);
  router.get('/:id', validate({ params: driveParams }), c.studentGet);
  return router;
}

export function drivesRoutes(c: DrivesController, authenticate: RequestHandler) {
  const router = Router();
  const read = authorizeAny('drive:create', 'drive:manage');
  const id = validate({ params: driveParams });
  router.use(authenticate, tenantContext);
  router.get('/', read, validate({ query: driveQuery }), c.list);
  router.get('/calendar', read, validate({ query: calendarQuery }), c.calendar);
  router.post('/', authorize('drive:create'), validate({ body: createDriveSchema }), c.create);
  router.get('/:id', read, id, c.get);
  router.patch(
    '/:id',
    authorize('drive:create'),
    validate({ params: driveParams, body: updateDriveSchema }),
    c.update,
  );
  router.delete('/:id', authorize('drive:create'), id, c.remove);
  router.get('/:id/eligible-count', read, id, c.eligibleCount);
  for (const [segment, event] of ACTIONS) {
    router.post(`/:id/${segment}`, authorize('drive:manage'), id, c.act(event));
  }
  return router;
}
