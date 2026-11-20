import express from 'express';
import { pino } from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from './app.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';

interface ErrorBody {
  error: { code: string; message: string; details?: Array<{ path: string; message: string }> };
}
interface ReadyBody {
  status: string;
  checks: Record<string, string>;
}

const silent = pino({ level: 'silent' });
const ok = () => Promise.resolve();
const down = () => Promise.reject(new Error('down'));

const app = (healthChecks = { postgres: ok, redis: ok }) =>
  createApp({
    logger: silent,
    webOrigin: 'http://localhost:3000',
    isProduction: true,
    healthChecks,
    api: express.Router(),
  });

// The same error middleware createApp uses, around routes that fail on purpose.
function failingApp(isProduction: boolean) {
  const a = express();
  a.use(pinoHttp({ logger: silent }));
  a.use(express.json());
  a.get('/boom', () => {
    throw new Error('secret internals');
  });
  a.post('/validate', (req) => {
    z.object({ name: z.string() }).parse(req.body);
  });
  a.use(notFound);
  a.use(errorHandler(isProduction));
  return a;
}

describe('health', () => {
  it('GET /health is always 200', async () => {
    const res = await request(app({ postgres: down, redis: down })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /ready is 200 when every dependency is up', async () => {
    const res = await request(app()).get('/ready');
    expect(res.status).toBe(200);
    expect((res.body as ReadyBody).checks).toEqual({ postgres: 'ok', redis: 'ok' });
  });

  it('GET /ready is 503 when a dependency is down', async () => {
    const res = await request(app({ postgres: down, redis: ok })).get('/ready');
    expect(res.status).toBe(503);
    expect((res.body as ReadyBody).checks).toEqual({ postgres: 'down', redis: 'ok' });
  });

  it('GET /ready answers 503 within the timeout when a dependency hangs', async () => {
    const hang = () => new Promise<void>(() => {});
    const started = Date.now();
    const res = await request(app({ postgres: ok, redis: hang })).get('/ready');
    expect(res.status).toBe(503);
    expect((res.body as ReadyBody).checks).toEqual({ postgres: 'ok', redis: 'down' });
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('error envelope', () => {
  it('unknown routes return 404 NOT_FOUND', async () => {
    const res = await request(app()).get('/nope');
    expect(res.status).toBe(404);
    expect((res.body as ErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('zod errors return 400 VALIDATION_FAILED with field details', async () => {
    const res = await request(failingApp(true)).post('/validate').send({ name: 42 });
    const body = res.body as ErrorBody;
    expect(res.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details?.[0]?.path).toBe('name');
  });

  it('malformed JSON returns 400, not 500', async () => {
    const res = await request(app())
      .post('/api/v1/anything')
      .set('content-type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
  });

  it('unexpected errors return 500 without internals in production', async () => {
    const res = await request(failingApp(true)).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    });
  });

  it('unexpected errors include details outside production', async () => {
    const res = await request(failingApp(false)).get('/boom');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).toContain('secret internals');
  });

  it('echoes a valid request id and replaces an invalid one', async () => {
    const kept = await request(app()).get('/health').set('x-request-id', 'abc-123');
    expect(kept.headers['x-request-id']).toBe('abc-123');
    const replaced = await request(app()).get('/health').set('x-request-id', 'bad id with spaces');
    expect(replaced.headers['x-request-id']).not.toBe('bad id with spaces');
  });
});
