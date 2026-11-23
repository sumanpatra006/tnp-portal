import { toOutboxRow, type OutboxEventInput } from '@tnp/shared';
import type { TenantTx } from './db.js';

/**
 * Records side effects (notifications, emails) in the caller's transaction. They exist only if
 * the transaction commits, and the worker delivers them afterwards.
 */
export async function addOutbox(tx: TenantTx, events: OutboxEventInput | OutboxEventInput[]) {
  const list = Array.isArray(events) ? events : [events];
  if (list.length === 0) return;
  await tx.outboxEvent.createMany({
    // institutionId is stamped by the tenant client.
    data: list.map(toOutboxRow) as (ReturnType<typeof toOutboxRow> & { institutionId: string })[],
    skipDuplicates: true,
  });
}

export type Outbox = { add: typeof addOutbox };
export const outbox: Outbox = { add: addOutbox };
