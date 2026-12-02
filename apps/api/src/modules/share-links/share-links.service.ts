import { createHash, randomBytes } from 'node:crypto';
import { forTenant, type TenantPrisma } from '@tnp/db';
import type {
  CreateShareLinkInput,
  CreatedShareLinkDto,
  PublicShareDto,
  ShareLinkDto,
  ShareMaskableField,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { RoundsService } from '../applications/rounds.service.js';
import type { DrivesService } from '../drives/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import { maskedFieldsOf, toShareApplicant, toShareLink } from './share-links.dto.js';
import { createShareLinksRepository, type ShareTokenRepository } from './share-links.repository.js';

type Actor = { id: string; institutionId: string | null };

/** How many applicant rows one view sends; `total` says how many there are in all. */
const ROW_LIMIT = 500;

const notFound = () => new AppError('NOT_FOUND', 404, 'Share link not found.');

/** Only the hash is stored, so a link cannot be read back out of the database. */
const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

/**
 * Read-only public links to a drive's live progress: T&P makes, lists and revokes them, and a
 * viewer with the token sees the drive's round counts and its applicants with the masked fields
 * left out. Masking happens here, not in the browser: a hidden field never leaves the API.
 */
export function createShareLinksService(deps: {
  audit: Pick<AuditService, 'record'>;
  drives: Pick<DrivesService, 'get'>;
  rounds: Pick<RoundsService, 'applicants'>;
  settings: Pick<SettingsService, 'institution'>;
  tokens: ShareTokenRepository;
  /** Where the share page lives, for the link T&P copies. */
  webOrigin: string;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createShareLinksRepository;
  const record = (actor: Actor, action: string, entityId: string, after?: unknown) =>
    deps.audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType: 'ShareLink',
      entityId,
      after,
    });

  return {
    /** The token is returned once here and never again; only its hash is kept. */
    async create(
      db: TenantPrisma,
      actor: Actor,
      driveId: string,
      input: CreateShareLinkInput,
    ): Promise<CreatedShareLinkDto> {
      // Throws NOT_FOUND unless the drive is this college's.
      await deps.drives.get(db, driveId);
      const token = randomBytes(32).toString('base64url');
      const row = await db.$transaction(async (tx) => {
        const created = await repo(tx).create({
          driveId,
          tokenHash: hashToken(token),
          maskedFields: input.maskedFields,
          expiresAt: new Date(input.expiresAt),
          createdById: actor.id,
        });
        await repo(tx).audit(
          record(actor, 'sharelink.create', created.id, {
            driveId,
            maskedFields: input.maskedFields,
            expiresAt: input.expiresAt,
          }),
        );
        return created;
      });
      return {
        shareLink: toShareLink(row),
        token,
        url: `${deps.webOrigin}/share/${token}`,
      };
    },

    async list(db: TenantPrisma, driveId: string): Promise<ShareLinkDto[]> {
      await deps.drives.get(db, driveId);
      return (await repo(db).listForDrive(driveId)).map(toShareLink);
    },

    /** Revoking is final: the token stops working at once and cannot be brought back. */
    async revoke(
      db: TenantPrisma,
      actor: Actor,
      driveId: string,
      id: string,
    ): Promise<ShareLinkDto> {
      const row = await repo(db).find(driveId, id);
      if (!row) throw notFound();
      if (row.revokedAt) return toShareLink(row);
      const at = now();
      await db.$transaction(async (tx) => {
        // 0 rows means another request revoked it in between; that needs no second audit entry.
        if ((await repo(tx).revoke(driveId, id, at)) === 0) return;
        await repo(tx).audit(record(actor, 'sharelink.revoke', id, { driveId, revokedAt: at }));
      });
      return toShareLink({ ...row, revokedAt: at });
    },

    /**
     * What a viewer with the token sees. An unknown, revoked or expired token is a 404, so the
     * link reveals nothing about which of the three it was.
     */
    async view(token: string): Promise<PublicShareDto> {
      const link = await deps.tokens.findByTokenHash(hashToken(token));
      const at = now();
      if (!link || link.revokedAt !== null || link.expiresAt <= at) throw notFound();

      const db = forTenant(link.institutionId);
      const masked: ReadonlySet<ShareMaskableField> = new Set(maskedFieldsOf(link.maskedFields));
      const [institution, drive, applicants] = await Promise.all([
        deps.settings.institution(db),
        deps.drives.get(db, link.driveId),
        deps.rounds.applicants(db, link.driveId, { limit: ROW_LIMIT }),
      ]);
      const roundNameById = new Map(drive.rounds.map((r) => [r.id, r.name]));
      await repo(db).touch(link.id, at);

      return {
        institutionName: institution.name,
        drive: {
          title: drive.title,
          companyName: drive.company.name,
          status: drive.status,
          location: drive.location,
        },
        // Round ids stay inside: a viewer needs the sequence and the counts, nothing more.
        rounds: applicants.rounds.map(({ sequence, name, waiting, qualified, out }) => ({
          sequence,
          name,
          waiting,
          qualified,
          out,
        })),
        applicants: applicants.data.map((a) => toShareApplicant(a, masked, roundNameById)),
        total: applicants.total,
        maskedFields: [...masked],
        generatedAt: at.toISOString(),
      };
    },
  };
}

export type ShareLinksService = ReturnType<typeof createShareLinksService>;
