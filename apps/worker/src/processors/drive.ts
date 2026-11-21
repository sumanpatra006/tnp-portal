import { forTenant, type Prisma } from '@tnp/db';
import { DRIVE_JOB_NAMES, driveJobPayloadSchema, driveTransition } from '@tnp/shared';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';

/**
 * Opens and closes drive registration on schedule. A job only acts if the drive still has the
 * time it was queued for and the move is allowed; a job left behind by a changed date, a drive
 * opened or closed by hand, or a cancelled drive does nothing. Running a job twice is harmless.
 */
export function createDriveProcessor(deps: { logger: Logger }) {
  return async (job: Job) => {
    const isOpen = job.name === DRIVE_JOB_NAMES.open;
    if (!isOpen && job.name !== DRIVE_JOB_NAMES.close) {
      deps.logger.warn({ jobName: job.name }, 'unknown drive-queue job');
      return;
    }
    const { institutionId, driveId, at } = driveJobPayloadSchema.parse(job.data);
    const field = isOpen ? 'registrationOpensAt' : 'registrationClosesAt';
    const event = isOpen ? 'OPEN' : 'CLOSE';
    const db = forTenant(institutionId);

    const drive = await db.drive.findFirst({
      where: { id: driveId },
      select: { status: true, registrationOpensAt: true, registrationClosesAt: true },
    });
    const to = drive && driveTransition(drive.status, event);
    if (!drive || !to || drive[field]?.getTime() !== at) {
      deps.logger.info({ driveId, jobName: job.name }, 'drive schedule job no longer applies');
      return;
    }

    await db.$transaction(async (tx) => {
      // Guarded on status and time, so a change made meanwhile wins.
      const { count } = await tx.drive.updateMany({
        where: { id: driveId, status: drive.status, [field]: new Date(at) },
        data: { status: to },
      });
      if (count === 0) return;
      await tx.driveEvent.create({
        data: {
          driveId,
          event,
          fromStatus: drive.status,
          toStatus: to,
          actorId: null,
        } as Prisma.DriveEventUncheckedCreateInput,
      });
    });
    deps.logger.info({ driveId, status: to }, 'drive registration moved on schedule');
  };
}
