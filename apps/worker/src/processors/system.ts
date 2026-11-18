import type { Job } from 'bullmq';
import type { Logger } from 'pino';

export const HEARTBEAT_SCHEDULER_ID = 'heartbeat';
export const HEARTBEAT_EVERY_MS = 60_000;

export function createSystemProcessor(logger: Logger) {
  return (job: Job): Promise<void> => {
    switch (job.name) {
      case 'heartbeat':
        logger.info({ jobId: job.id }, 'heartbeat');
        return Promise.resolve();
      default:
        return Promise.reject(new Error(`Unknown system job: ${job.name}`));
    }
  };
}
