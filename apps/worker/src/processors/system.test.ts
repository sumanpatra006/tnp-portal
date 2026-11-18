import type { Job } from 'bullmq';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createSystemProcessor } from './system.js';

const process = createSystemProcessor(pino({ level: 'silent' }));
const job = (name: string) => ({ id: '1', name }) as Job;

describe('system processor', () => {
  it('handles heartbeat', async () => {
    await expect(process(job('heartbeat'))).resolves.toBeUndefined();
  });

  it('rejects unknown job names so they surface as failures', async () => {
    await expect(process(job('mystery'))).rejects.toThrow('Unknown system job: mystery');
  });
});
