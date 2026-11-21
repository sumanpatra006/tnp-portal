import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { ERROR_CODES } from '@tnp/shared';
import { z } from 'zod';

/** Every route registers itself here; the document is served at /api/docs outside production. */
export const registry = new OpenAPIRegistry();

export const cookieAuth = registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'access_token',
});

const errorBody = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'Invalid request (VALIDATION_FAILED)',
  401: 'Not signed in, or bad credentials',
  403: 'Forbidden, or missing CSRF token',
  404: 'Not found',
  409: 'Conflicts with existing data',
  429: 'Too many attempts (RATE_LIMITED)',
};

/** The shared error envelope for each listed status. */
export const errors = (...statuses: number[]) =>
  Object.fromEntries(
    statuses.map((s) => [s, { description: ERROR_DESCRIPTIONS[s] ?? 'Error', ...json(errorBody) }]),
  );

export const openApiDocument = () =>
  new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'T&P Placement Portal API',
      version: '1',
      description:
        'Cookie-authenticated. Mutations need the X-CSRF-Token header to match the csrf_token cookie from GET /auth/csrf.',
    },
    servers: [{ url: '/api/v1' }],
  });
