import type { ExportFormat, ExportType, TenantPrisma } from '@tnp/db';
import {
  EXPORT_JOB_NAMES,
  type CreateExportBody,
  type CursorPaginationQuery,
  type ExportJobDto,
  type Paginated,
} from '@tnp/shared';
import type { ExportQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import { toExportJob } from './exports.dto.js';
import { createExportsRepository } from './exports.repository.js';

type Actor = { id: string; institutionId: string | null };

const notFound = () => new AppError('NOT_FOUND', 404, 'Export not found.');

/** Lists T&P asks for. The file is built by the worker; this only records and hands out links. */
export function createExportsService(deps: {
  audit: Pick<AuditService, 'record'>;
  exportQueue: ExportQueue;
  storage: Pick<Storage, 'downloadUrl'>;
}) {
  const repo = createExportsRepository;

  return {
    /**
     * Records the request and queues it. The column list and whether personal data was asked for
     * are audited, because that is the part anyone reviewing a data release needs to see.
     */
    async create(db: TenantPrisma, actor: Actor, input: CreateExportBody): Promise<ExportJobDto> {
      if (input.driveId && !(await repo(db).driveExists(input.driveId))) {
        throw new AppError('NOT_FOUND', 404, 'Drive not found.');
      }
      // A ZIP is the resumes themselves, so it carries no columns.
      const columns = input.format === 'zip' ? [] : (input.columns ?? []);
      const row = await db.$transaction(async (tx) => {
        const created = await repo(tx).create({
          type: input.type.toUpperCase() as ExportType,
          format: input.format.toUpperCase() as ExportFormat,
          columns,
          includePii: input.includePii,
          createdById: actor.id,
          ...(input.driveId ? { driveId: input.driveId } : {}),
          ...(input.departmentId ? { departmentId: input.departmentId } : {}),
          ...(input.graduationYear ? { graduationYear: input.graduationYear } : {}),
        });
        await repo(tx).audit(
          deps.audit.record({
            institutionId: actor.institutionId,
            actorId: actor.id,
            action: 'export.create',
            entityType: 'ExportJob',
            entityId: created.id,
            after: {
              type: input.type,
              format: input.format,
              columns,
              includePii: input.includePii,
              driveId: input.driveId ?? null,
            },
          }),
        );
        return created;
      });
      // BullMQ refuses a job id containing ":", which is its own key separator.
      await deps.exportQueue.add(
        EXPORT_JOB_NAMES.build,
        { exportJobId: row.id, institutionId: row.institutionId },
        `export-build-${row.id}`,
      );
      return toExportJob(row);
    },

    async list(db: TenantPrisma, query: CursorPaginationQuery): Promise<Paginated<ExportJobDto>> {
      const rows = await repo(db).list(query);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toExportJob),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    /** `ownerId` narrows it to that user's own exports, for roles that may see only those. */
    async get(db: TenantPrisma, id: string, ownerId?: string): Promise<ExportJobDto> {
      const row = await repo(db).find(id);
      if (!row || (ownerId && row.createdById !== ownerId)) throw notFound();
      return toExportJob(row);
    },

    /** A 10-minute link to the finished file. */
    async downloadUrl(db: TenantPrisma, id: string, ownerId?: string): Promise<string> {
      const row = await repo(db).find(id);
      if (!row || (ownerId && row.createdById !== ownerId)) throw notFound();
      if (row.status !== 'READY' || !row.fileKey) {
        throw new AppError('CONFLICT', 409, 'This export is not ready yet.');
      }
      return deps.storage.downloadUrl(row.fileKey, row.fileName ?? 'export');
    },
  };
}

export type ExportsService = ReturnType<typeof createExportsService>;
