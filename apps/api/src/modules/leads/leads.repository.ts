import type { PrismaClient } from '@tnp/db';
import type { LeadRole } from '@tnp/shared';

export type NewLead = {
  name: string;
  email: string;
  phone?: string;
  collegeName: string;
  role: LeadRole;
  message?: string;
  source: string;
};

/** Leads belong to no institution, so this takes the platform (unscoped) client. */
export function createLeadsRepository(db: PrismaClient) {
  return {
    create: (lead: NewLead) => db.lead.create({ data: lead, select: { id: true } }),
  };
}

export type LeadsRepository = ReturnType<typeof createLeadsRepository>;
