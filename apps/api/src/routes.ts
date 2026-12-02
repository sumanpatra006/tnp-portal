import { Router } from 'express';
import type { Logger } from 'pino';
import type { Mailer } from './config/mailer.js';
import type { NotificationHub } from './config/notificationHub.js';
import type {
  BillingQueue,
  DriveQueue,
  ExportQueue,
  EmailQueue,
  FileQueue,
  ImportQueue,
  ResumeQueue,
} from './config/queue.js';
import type { Razorpay } from './config/razorpay.js';
import type { Storage } from './config/storage.js';
import { createFilesModule } from './modules/files/index.js';
import { createImportsModule, upload } from './modules/imports/index.js';
import type { Turnstile } from './config/turnstile.js';
import type { SendCommand } from './middleware/rateLimit.js';
import type { Cache } from './config/cache.js';
import { createAnalyticsModule } from './modules/analytics/index.js';
import { createAuditModule, createAuditService } from './modules/audit/index.js';
import { createAuthModule } from './modules/auth/index.js';
import { createBillingModule } from './modules/billing/index.js';
import { createCompaniesModule } from './modules/companies/index.js';
import { createDrivesModule } from './modules/drives/index.js';
import { createEmailModule } from './modules/email/index.js';
import { createExportsModule } from './modules/exports/index.js';
import { createResumeModule } from './modules/resume/index.js';
import { createAnnouncementsModule } from './modules/announcements/index.js';
import { createApplicationsModule } from './modules/applications/index.js';
import { createNotificationsModule } from './modules/notifications/index.js';
import { createOffersModule } from './modules/offers/index.js';
import { createInstitutionsModule } from './modules/institutions/index.js';
import { createLeadsModule } from './modules/leads/index.js';
import { createPlatformModule } from './modules/platform/index.js';
import { createRecruitersModule } from './modules/recruiters/index.js';
import { createShareLinksModule } from './modules/share-links/index.js';
import { createStudentsModule } from './modules/students/index.js';
import { createVerificationModule } from './modules/verification/index.js';
import { createUsersModule } from './modules/users/index.js';
import type { TokenConfig } from './modules/auth/token.service.js';

export type ApiDeps = {
  isProduction: boolean;
  jwt: TokenConfig;
  totpEncryptionKey: Buffer;
  sendCommand: SendCommand;
  cache: Cache;
  mailer: Mailer;
  turnstile: Turnstile;
  salesNotifyEmail: string;
  storage: Storage;
  importQueue: ImportQueue;
  exportQueue: ExportQueue;
  billingQueue: BillingQueue;
  fileQueue: FileQueue;
  driveQueue: DriveQueue;
  resumeQueue: ResumeQueue;
  emailQueue: EmailQueue;
  notificationHub: NotificationHub;
  streamHeartbeatMs?: number | undefined;
  /** Verifies Resend's delivery reports; unset, they are refused. */
  resendWebhookSecret?: string | undefined;
  razorpay: Razorpay;
  webOrigin: string;
  logger: Logger;
};

// Feature module routers are mounted here under /api/v1 as they are built.
export function apiRoutes(deps: ApiDeps): { api: Router; webhooks: Router } {
  const audit = createAuditService();
  const auth = createAuthModule({ ...deps, audit });
  const billing = createBillingModule({ ...deps, ...auth, audit });
  const router = Router();
  // Before every module: a read-only institution can change nothing.
  router.use(billing.readOnlyGuard);
  router.use('/auth', auth.router);
  const users = createUsersModule({ ...auth, audit });
  router.use('/users', users.router);
  router.use('/audit', createAuditModule(audit, auth.authenticate).router);
  const imports = createImportsModule({ ...deps, ...auth, audit });
  router.use('/imports', imports.router);
  const files = createFilesModule({ ...deps, ...auth });
  router.use('/files', files.router);
  router.use('/public/leads', createLeadsModule(deps).router);
  const institutions = createInstitutionsModule({ ...deps, ...auth, audit });
  const verification = createVerificationModule({
    ...deps,
    ...auth,
    audit,
    settings: institutions.settings,
  });
  // Its paths span /me, /verification, /students and /change-requests, each with its own auth.
  router.use(verification.router);
  const students = createStudentsModule({
    ...auth,
    files: files.service,
    settings: institutions.settings,
    verification: verification.service,
  });
  router.use('/me/profile', students.router);
  router.use('/students', students.staffRouter);
  router.use('/public/institutions', institutions.publicRouter);
  router.use('/institution', institutions.institution);
  router.use('/departments', institutions.departments);
  router.use('/policy', institutions.policy);
  const companies = createCompaniesModule({ ...auth, audit });
  router.use('/companies', companies.router);
  const drives = createDrivesModule({
    ...deps,
    ...auth,
    audit,
    companies: companies.service,
    settings: institutions.settings,
    students: students.service,
  });
  router.use('/drives', drives.router);
  const email = createEmailModule({
    ...deps,
    ...auth,
    drives: drives.service,
    companies: companies.service,
    users: users.service,
    audit,
  });
  router.use(email.router);
  router.use('/me/drives', drives.studentRouter);
  const resume = createResumeModule({
    ...deps,
    ...auth,
    settings: institutions.settings,
    students: students.service,
  });
  router.use('/me/resume', resume.router);
  const applications = createApplicationsModule({
    ...deps,
    ...auth,
    students: students.service,
    drives: drives.service,
    settings: institutions.settings,
    resume: resume.service,
    audit,
    imports: imports.service,
    upload,
  });
  router.use('/me/applications', applications.router);
  router.use(applications.staffRouter);
  const analytics = createAnalyticsModule({ ...deps, ...auth });
  router.use('/analytics', analytics.router);
  const exports_ = createExportsModule({ ...deps, ...auth, audit });
  router.use('/exports', exports_.router);
  const offers = createOffersModule({
    ...deps,
    ...auth,
    audit,
    applications: applications.service,
    students: students.service,
    drives: drives.service,
    settings: institutions.settings,
    files: files.service,
    analytics: analytics.service,
  });
  router.use('/me/offers', offers.router);
  router.use(offers.staffRouter);
  const announcements = createAnnouncementsModule({
    ...auth,
    audit,
    settings: institutions.settings,
    students: students.service,
  });
  router.use('/announcements', announcements.router);
  router.use('/me/announcements', announcements.studentRouter);
  const recruiters = createRecruitersModule({
    ...deps,
    ...auth,
    audit,
    users: users.service,
    companies: companies.service,
    drives: drives.service,
    rounds: applications.rounds,
    applications: applications.service,
    offers: offers.service,
    exports: exports_.service,
    files: files.service,
    settings: institutions.settings,
  });
  // Beside the companies and drives routers; their own paths end in /recruiters.
  router.use('/companies', recruiters.companies);
  router.use('/drives', recruiters.drives);
  router.use('/offer-submissions', recruiters.offerSubmissions);
  router.use('/recruiter', recruiters.recruiter);
  const shareLinks = createShareLinksModule({
    ...deps,
    ...auth,
    audit,
    drives: drives.service,
    rounds: applications.rounds,
    settings: institutions.settings,
  });
  // Beside the drives router: its own paths are /drives/:id/share-links.
  router.use('/drives', shareLinks.router);
  router.use('/public/share', shareLinks.publicRouter);
  router.use('/me', createNotificationsModule({ ...auth, ...deps }).router);
  router.use('/billing', billing.router);
  router.use('/platform', createPlatformModule({ ...deps, ...auth, audit }).router);
  const webhooks = Router();
  webhooks.use(billing.webhooks);
  webhooks.use(email.webhooks);
  return { api: router, webhooks };
}
