import type { TenantPrisma, UserStatus } from '@tnp/db';
import {
  STAFF_ROLES,
  type CursorPaginationQuery,
  type InviteRecruiterInput,
  type InviteStaffInput,
  type StaffRole,
  type UpdateUserInput,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { AccountService } from '../auth/account.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { toUserSummary } from './users.dto.js';
import { createUsersRepository } from './users.repository.js';

type Actor = { id: string; institutionId: string | null };
type Deps = {
  audit: Pick<AuditService, 'record'>;
  account: Pick<AccountService, 'sendInvite'>;
  auth: Pick<AuthService, 'revokeAllSessions'>;
};

const isStaffRole = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

export function createUsersService({ audit, account, auth }: Deps) {
  const userAudit = (actor: Actor, entityId: string, action: string, change: object = {}) =>
    audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType: 'User',
      entityId,
      ...change,
    });

  return {
    /** Who a person is and which college they are in, for mail sent in their name. */
    async contact(db: TenantPrisma, id: string) {
      const repo = createUsersRepository(db);
      const user = await repo.findById(id);
      if (!user) throw new AppError('NOT_FOUND', 404, 'User not found.');
      return { name: user.name, email: user.email, institutionName: await repo.institutionName() };
    },

    async invite(db: TenantPrisma, actor: Actor, input: InviteStaffInput) {
      const repo = createUsersRepository(db);
      if (await repo.findByEmail(input.email)) {
        throw new AppError('CONFLICT', 409, 'Someone with this email already has an account here.');
      }
      const user = await repo.createInvited(input, (created) =>
        userAudit(actor, created.id, 'user.invite', {
          after: { email: input.email, role: input.role },
        }),
      );
      await account.sendInvite(user, await repo.institutionName());
      return toUserSummary(user);
    },

    /**
     * A company user of this college, invited the same way staff are. Their drives are granted
     * one by one through DriveRecruiter; the account alone reaches nothing.
     */
    async inviteRecruiter(
      db: TenantPrisma,
      actor: Actor,
      companyId: string,
      input: InviteRecruiterInput,
    ) {
      const repo = createUsersRepository(db);
      if (await repo.findByEmail(input.email)) {
        throw new AppError('CONFLICT', 409, 'Someone with this email already has an account here.');
      }
      const user = await repo.createInvited({ ...input, role: 'RECRUITER', companyId }, (created) =>
        userAudit(actor, created.id, 'recruiter.invite', {
          after: { email: input.email, companyId },
        }),
      );
      await account.sendInvite(user, await repo.institutionName());
      return toUserSummary(user);
    },

    /** A company's recruiter accounts. */
    recruitersOf: async (db: TenantPrisma, companyId: string) =>
      (await createUsersRepository(db).recruitersOf(companyId)).map(toUserSummary),

    /** Of `ids`, the ones that are recruiters of `companyId`. */
    async recruiterIdsOfCompany(db: TenantPrisma, companyId: string, ids: string[]) {
      const users = await createUsersRepository(db).byIds(ids);
      return users
        .filter((u) => u.role === 'RECRUITER' && u.companyId === companyId)
        .map((u) => u.id);
    },

    async list(db: TenantPrisma, { cursor, limit }: CursorPaginationQuery) {
      const rows = await createUsersRepository(db).list({ cursor, limit });
      const page = rows.slice(0, limit);
      return {
        data: page.map(toUserSummary),
        nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    async update(db: TenantPrisma, actor: Actor, id: string, input: UpdateUserInput) {
      if (id === actor.id) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'You cannot change your own role or suspend yourself.',
        );
      }
      const repo = createUsersRepository(db);
      const user = await repo.findById(id);
      if (!user) throw new AppError('NOT_FOUND', 404, 'User not found.');
      if (input.role && !isStaffRole(user.role)) {
        throw new AppError('CONFLICT', 409, 'Only staff roles can be changed here.');
      }

      const data: { role?: StaffRole; status?: UserStatus } = {};
      const audits = [];
      if (input.role && input.role !== user.role) {
        data.role = input.role;
        audits.push({
          action: 'user.role_change',
          before: { role: user.role },
          after: { role: input.role },
        });
      }
      if (input.suspended === true && user.status !== 'SUSPENDED') {
        data.status = 'SUSPENDED';
        audits.push({
          action: 'user.suspend',
          before: { status: user.status },
          after: { status: data.status },
        });
      }
      if (input.suspended === false && user.status === 'SUSPENDED') {
        // Someone suspended before accepting their invite goes back to invited.
        data.status = user.passwordHash ? 'ACTIVE' : 'INVITED';
        audits.push({
          action: 'user.unsuspend',
          before: { status: user.status },
          after: { status: data.status },
        });
      }
      if (audits.length === 0) return toUserSummary(user);

      const rows = audits.map(({ action, ...change }) => userAudit(actor, id, action, change));
      const updated = await repo.update(id, data, rows);
      // A new role or a suspension must not keep working through sessions issued before it.
      if (data.role || data.status === 'SUSPENDED') await auth.revokeAllSessions(id);
      return toUserSummary(updated);
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
