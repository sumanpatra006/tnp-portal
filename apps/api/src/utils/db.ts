import type { TenantPrisma } from '@tnp/db';

/** The tenant client, or its client inside an interactive transaction. */
export type TenantTx = Omit<
  TenantPrisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;
