import type { RequestHandler } from 'express';

export type HealthChecks = Record<string, () => Promise<void>>;

// A dependency that does not answer in time counts as down; readiness must never hang.
const withTimeout = (check: () => Promise<void>, ms: number) =>
  Promise.race([
    check(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms).unref()),
  ]);

export function createHealthController(checks: HealthChecks, timeoutMs = 2000) {
  const live: RequestHandler = (_req, res) => {
    res.json({ status: 'ok' });
  };

  const ready: RequestHandler = async (req, res) => {
    const names = Object.keys(checks);
    const results = await Promise.allSettled(
      names.map((name) => withTimeout(checks[name]!, timeoutMs)),
    );
    const report = Object.fromEntries(
      names.map((name, i) => [name, results[i]!.status === 'fulfilled' ? 'ok' : 'down']),
    );
    const healthy = results.every((r) => r.status === 'fulfilled');
    if (!healthy) req.log.warn({ report }, 'readiness check failed');
    res
      .status(healthy ? 200 : 503)
      .json({ status: healthy ? 'ok' : 'unavailable', checks: report });
  };

  return { live, ready };
}
