import type { RequestHandler } from 'express';
import { z } from 'zod';

type Schemas = { body?: z.ZodType; query?: z.ZodType; params?: z.ZodType };

// Unknown keys are rejected rather than silently dropped.
const strict = (schema: z.ZodType) => (schema instanceof z.ZodObject ? schema.strict() : schema);

/** Parses each part with its schema and replaces it with the parsed value; Zod errors become 400s. */
export function validate({ body, query, params }: Schemas): RequestHandler {
  return (req, _res, next) => {
    if (body) req.body = strict(body).parse(req.body);
    if (params) req.params = strict(params).parse(req.params) as typeof req.params;
    // Express 5 defines req.query as a getter, so it has to be redefined, not assigned.
    if (query) {
      Object.defineProperty(req, 'query', {
        value: strict(query).parse(req.query),
        configurable: true,
        enumerable: true,
        writable: true,
      });
    }
    next();
  };
}
