import { forTenant, Prisma, unscopedPrisma } from '@tnp/db';
import {
  DEFAULT_CHANNELS,
  isNotificationType,
  outboxPayloads,
  type NotificationType,
} from '@tnp/shared';
import type { Logger } from 'pino';

export const POLL_EVERY_MS = 2_000;
const BATCH = 50;
export const MAX_ATTEMPTS = 5;

type Row = { id: string; institutionId: string; type: string; payload: unknown };

/** What one event says to one user, before their preferences are applied. */
export type Message = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  /** false: never email this one, whatever the user's preference (T&P chose not to). */
  email?: boolean;
};

/** A message after commit: the stored notification (if the user wants one in the app) and email choice. */
export type Delivery = Message & {
  /** The outbox event it came from: a stable id for anything sent because of it. */
  eventId: string;
  institutionId: string;
  notificationId: string | null;
  /** When the stored notification was created; null when none was stored. */
  createdAt: Date | null;
  email: boolean;
};

const OUTCOME_TEXT: Record<string, string> = {
  QUALIFIED: 'you qualified',
  REJECTED: 'you were not selected',
  ABSENT: 'marked absent',
};

/** The user's email choice, unless the event itself rules email out. */
const emailWanted = (message: Message, channels: { email: boolean }) =>
  message.email === false ? false : channels.email;

const when = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(
    date,
  );

const applicationSelect = {
  student: { select: { userId: true } },
  drive: { select: { id: true, title: true, company: { select: { name: true } } } },
} satisfies Prisma.ApplicationSelect;

/**
 * Reads what the event refers to as it is now and says it in words. Null when there is nothing
 * left to say (the offer was answered, the row was removed): the event is then done.
 */
async function resolve(row: Row): Promise<Message | null> {
  if (!isNotificationType(row.type)) throw new Error(`Unknown outbox event type ${row.type}`);
  const db = forTenant(row.institutionId);
  const zone = async () =>
    (
      await db.institution.findFirst({
        where: { id: row.institutionId },
        select: { timezone: true },
      })
    )?.timezone ?? 'Asia/Kolkata';

  switch (row.type) {
    case 'DRIVE_PUBLISHED': {
      const p = outboxPayloads.DRIVE_PUBLISHED.parse(row.payload);
      const drive = await db.drive.findFirst({
        where: { id: p.driveId },
        select: { title: true, registrationClosesAt: true, company: { select: { name: true } } },
      });
      if (!drive) return null;
      const closes = drive.registrationClosesAt
        ? ` Registration closes ${when(drive.registrationClosesAt, await zone())}.`
        : '';
      return {
        userId: p.userId,
        type: row.type,
        title: `New drive: ${drive.company.name}`,
        body: `${drive.title}.${closes}`,
        link: `/student/drives/${p.driveId}`,
      };
    }
    case 'APPLICATION_STATUS_CHANGED': {
      const p = outboxPayloads.APPLICATION_STATUS_CHANGED.parse(row.payload);
      const app = await db.application.findFirst({
        where: { id: p.applicationId },
        select: applicationSelect,
      });
      if (!app) return null;
      const withdrawn = p.status === 'WITHDRAWN';
      return {
        userId: app.student.userId,
        type: row.type,
        title: withdrawn ? 'Application withdrawn' : 'Application update',
        body: withdrawn
          ? `Your application to ${app.drive.company.name} (${app.drive.title}) was withdrawn by the placement policy after you accepted another offer.`
          : `Your application to ${app.drive.company.name} (${app.drive.title}) is now ${p.status.toLowerCase().replace('_', ' ')}.`,
        link: '/student/applications',
      };
    }
    case 'ROUND_RESULT': {
      const p = outboxPayloads.ROUND_RESULT.parse(row.payload);
      const [app, round] = await Promise.all([
        db.application.findFirst({ where: { id: p.applicationId }, select: applicationSelect }),
        db.round.findFirst({ where: { id: p.roundId }, select: { name: true } }),
      ]);
      if (!app || !round) return null;
      return {
        userId: app.student.userId,
        type: row.type,
        title: `${round.name}: ${OUTCOME_TEXT[p.outcome] ?? p.outcome.toLowerCase()}`,
        body: `${app.drive.company.name} (${app.drive.title})`,
        link: '/student/applications',
      };
    }
    case 'OFFER_ISSUED':
    case 'OFFER_EXPIRING': {
      const { offerId } = outboxPayloads[row.type].parse(row.payload);
      const offer = await db.offer.findFirst({
        where: { id: offerId },
        select: {
          status: true,
          acceptBy: true,
          application: { select: applicationSelect },
        },
      });
      if (!offer) return null;
      // A reminder for an offer already answered would only confuse.
      if (row.type === 'OFFER_EXPIRING' && offer.status !== 'ISSUED') return null;
      const { company, title } = offer.application.drive;
      const by = when(offer.acceptBy, await zone());
      return {
        userId: offer.application.student.userId,
        type: row.type,
        title:
          row.type === 'OFFER_ISSUED'
            ? `Offer from ${company.name}`
            : `Offer from ${company.name} expires soon`,
        body: `${title}. Respond by ${by}.`,
        link: `/student/offers/${offerId}`,
      };
    }
    case 'PROFILE_VERIFIED': {
      const p = outboxPayloads.PROFILE_VERIFIED.parse(row.payload);
      return {
        userId: p.userId,
        type: row.type,
        title: 'Your profile is verified',
        body: 'You can now apply to the drives you are eligible for.',
        link: '/student/profile',
      };
    }
    case 'PROFILE_CHANGES_REQUESTED': {
      const p = outboxPayloads.PROFILE_CHANGES_REQUESTED.parse(row.payload);
      const comment = await db.verificationEvent.findFirst({
        where: { toStatus: 'CHANGES_REQUESTED', student: { userId: p.userId } },
        orderBy: { createdAt: 'desc' },
        select: { note: true },
      });
      return {
        userId: p.userId,
        type: row.type,
        title: 'T&P asked for changes to your profile',
        body: comment?.note?.slice(0, 300) ?? null,
        link: '/student/profile',
      };
    }
    case 'ANNOUNCEMENT': {
      const p = outboxPayloads.ANNOUNCEMENT.parse(row.payload);
      const announcement = await db.announcement.findFirst({
        where: { id: p.announcementId },
        select: { title: true, body: true, expiresAt: true },
      });
      // Deleted or expired since it was posted: nothing left to tell.
      if (!announcement || (announcement.expiresAt && announcement.expiresAt <= new Date())) {
        return null;
      }
      return {
        userId: p.userId,
        type: row.type,
        title: announcement.title,
        body: announcement.body.slice(0, 300),
        link: '/student/announcements',
        email: p.email,
      };
    }
  }
}

/**
 * Delivers outbox events: each becomes a notification for its user, unless the user turned that
 * type off in the app. Events are claimed with FOR UPDATE SKIP LOCKED inside one transaction that
 * also writes their notifications and marks them processed, so with several workers running
 * each event is handled exactly once. An event that cannot be resolved is retried on later
 * polls, up to MAX_ATTEMPTS, and then left for inspection.
 */
export function createOutboxPoller(deps: {
  logger: Logger;
  /** Called after commit with what was stored, for real-time push and email. */
  afterCommit?: (deliveries: Delivery[]) => Promise<void>;
  /** Handle only these colleges' events; tests use it so suites sharing a database stay apart. */
  onlyInstitutions?: readonly string[];
}) {
  const scope = () =>
    deps.onlyInstitutions
      ? Prisma.sql`AND "institutionId" = ANY(${[...deps.onlyInstitutions]})`
      : Prisma.empty;

  async function pollOnce(): Promise<number> {
    const deliveries: Delivery[] = [];
    const claimed = await unscopedPrisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Row[]>`
          SELECT id, "institutionId", type, payload
          FROM outbox_events
          WHERE "processedAt" IS NULL AND attempts < ${MAX_ATTEMPTS} ${scope()}
          ORDER BY "createdAt", id
          LIMIT ${BATCH}
          FOR UPDATE SKIP LOCKED`;
        if (rows.length === 0) return 0;

        // Reads go through the pool, not this transaction, so a failing one cannot abort it.
        const messages = new Map<string, Message | null>();
        const failed: { id: string; error: string }[] = [];
        for (const row of rows) {
          try {
            messages.set(row.id, await resolve(row));
          } catch (err) {
            failed.push({ id: row.id, error: err instanceof Error ? err.message : String(err) });
            deps.logger.error(
              { err, outboxEventId: row.id, type: row.type },
              'outbox event failed',
            );
          }
        }

        // A user removed since the event (or from another college) gets nothing: the event is done.
        const userIds = [...new Set([...messages.values()].flatMap((m) => (m ? [m.userId] : [])))];
        const owners = new Map(
          (
            await tx.user.findMany({
              where: { id: { in: userIds } },
              select: { id: true, institutionId: true },
            })
          ).map((u) => [u.id, u.institutionId]),
        );
        for (const row of rows) {
          const message = messages.get(row.id);
          if (message && owners.get(message.userId) !== row.institutionId) {
            messages.set(row.id, null);
          }
        }
        const saved = await tx.notificationPreference.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true, type: true, email: true, inApp: true },
        });
        const chosen = new Map(saved.map((p) => [`${p.userId}:${p.type}`, p]));

        const toStore: { row: Row; message: Message }[] = [];
        for (const row of rows) {
          const message = messages.get(row.id);
          if (!message) continue;
          const channels =
            chosen.get(`${message.userId}:${message.type}`) ?? DEFAULT_CHANNELS[message.type];
          if (channels.inApp) toStore.push({ row, message });
          else
            deliveries.push({
              ...message,
              eventId: row.id,
              institutionId: row.institutionId,
              notificationId: null,
              createdAt: null,
              email: emailWanted(message, channels),
            });
        }

        const created = await tx.notification.createManyAndReturn({
          data: toStore.map(({ row, message }) => ({
            institutionId: row.institutionId,
            userId: message.userId,
            type: message.type,
            title: message.title,
            body: message.body,
            link: message.link,
          })),
          select: { id: true, createdAt: true },
        });
        toStore.forEach(({ row, message }, i) => {
          const channels =
            chosen.get(`${message.userId}:${message.type}`) ?? DEFAULT_CHANNELS[message.type];
          deliveries.push({
            ...message,
            eventId: row.id,
            institutionId: row.institutionId,
            notificationId: created[i]?.id ?? null,
            createdAt: created[i]?.createdAt ?? null,
            email: emailWanted(message, channels),
          });
        });

        const failedIds = new Set(failed.map((f) => f.id));
        await tx.outboxEvent.updateMany({
          where: { id: { in: rows.filter((r) => !failedIds.has(r.id)).map((r) => r.id) } },
          data: { processedAt: new Date(), attempts: { increment: 1 } },
        });
        for (const f of failed) {
          await tx.outboxEvent.update({
            where: { id: f.id },
            data: { attempts: { increment: 1 }, lastError: f.error.slice(0, 500) },
          });
        }
        return rows.length;
      },
      { timeout: 60_000 },
    );

    if (deliveries.length > 0 && deps.afterCommit) {
      // Real-time push and email are best effort: the notification is already stored.
      await deps.afterCommit(deliveries).catch((err: unknown) => {
        deps.logger.error({ err }, 'notification delivery after commit failed');
      });
    }
    return claimed;
  }

  let timer: NodeJS.Timeout | undefined;
  let running: Promise<unknown> = Promise.resolve();
  let stopped = false;

  const tick = () => {
    running = pollOnce()
      .catch((err: unknown) => deps.logger.error({ err }, 'outbox poll failed'))
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, POLL_EVERY_MS);
      });
  };

  return {
    pollOnce,
    start() {
      stopped = false;
      tick();
    },
    /** Stops polling and waits for a poll in progress to finish. */
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
