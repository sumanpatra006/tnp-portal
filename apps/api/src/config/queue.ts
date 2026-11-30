import {
  QUEUES,
  type BillingJobPayload,
  type DeliveryEvent,
  type EmailJob,
  type DriveJobPayload,
  type ExportJobPayload,
  type FileJobPayload,
  type ImportJobPayload,
  type ResumeJobPayload,
} from '@tnp/shared';
import { Queue } from 'bullmq';

export type JobQueue<P> = {
  /** Adds a job once: a second add with the same `jobId` is ignored while the first is kept. */
  add: (name: string, payload: P, jobId: string) => Promise<void>;
};
export type ImportQueue = JobQueue<ImportJobPayload>;
export type ExportQueue = JobQueue<ExportJobPayload>;
export type BillingQueue = JobQueue<BillingJobPayload>;
export type FileQueue = JobQueue<FileJobPayload>;
export type ResumeQueue = JobQueue<ResumeJobPayload>;
export type EmailQueue = JobQueue<EmailJob | DeliveryEvent>;
export type DriveQueue = {
  /** Runs `delayMs` from now; a second add with the same `jobId` is ignored. */
  add: (name: string, payload: DriveJobPayload, jobId: string, delayMs: number) => Promise<void>;
};

const RETRY = { attempts: 5, backoff: { type: 'exponential', delay: 5_000 } } as const;

/** The producer side of the worker's queues. */
export function createQueues(redisUrl: string) {
  // BullMQ needs its own connection settings (maxRetriesPerRequest: null), so it gets a URL.
  const { hostname, port, password, username, protocol } = new URL(redisUrl);
  const connection = {
    host: hostname,
    port: Number(port || 6379),
    username: username || undefined,
    password: password || undefined,
    tls: protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
  const open = <P>(name: string) => {
    const queue = new Queue(name, { connection });
    const jobs = {
      async add(jobName: string, payload: P, jobId: string, delayMs = 0) {
        await queue.add(jobName, payload, {
          jobId,
          delay: Math.max(0, delayMs),
          ...RETRY,
          removeOnComplete: { age: 86_400 },
          removeOnFail: { age: 7 * 86_400 },
        });
      },
    };
    return { jobs, close: () => queue.close() };
  };
  const imports = open<ImportJobPayload>(QUEUES.import);
  const exports_ = open<ExportJobPayload>(QUEUES.export);
  const billing = open<BillingJobPayload>(QUEUES.billing);
  const files = open<FileJobPayload>(QUEUES.pdf);
  const drives = open<DriveJobPayload>(QUEUES.drive);
  const resumes = open<ResumeJobPayload>(QUEUES.pdf);
  const emails = open<EmailJob | DeliveryEvent>(QUEUES.email);
  return {
    importQueue: imports.jobs,
    exportQueue: exports_.jobs,
    billingQueue: billing.jobs,
    fileQueue: files.jobs,
    driveQueue: drives.jobs,
    resumeQueue: resumes.jobs,
    emailQueue: emails.jobs,
    close: () =>
      Promise.all([
        imports.close(),
        exports_.close(),
        billing.close(),
        files.close(),
        drives.close(),
        resumes.close(),
        emails.close(),
      ]),
  };
}
