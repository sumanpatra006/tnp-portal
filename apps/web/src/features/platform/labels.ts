import type { Role, SubscriptionStatus } from '@tnp/shared';

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  TRIALING: 'Trial',
  ACTIVE: 'Active',
  PAST_DUE: 'Payment overdue',
  READ_ONLY: 'Read-only',
  CANCELLED: 'Cancelled',
};

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  COLLEGE_ADMIN: 'College admin',
  TNP_OFFICER: 'T&P officer',
  TNP_STAFF: 'T&P staff',
  STUDENT: 'Student',
  RECRUITER: 'Recruiter',
};
