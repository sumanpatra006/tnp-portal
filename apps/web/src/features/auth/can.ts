'use client';

import type { Permission } from '@tnp/shared';
// The zod-free entry point: a permission check must not pull the schema barrel into a route.
import { hasPermission } from '@tnp/shared/permissions';
import { useMe } from './api';

/**
 * Whether the signed-in user holds a permission. Hiding a control is never the security
 * boundary — the API refuses it either way — but offering an action that answers 403 is not an
 * answer either. False until the session is known, so nothing flashes into view.
 */
export function useCan(permission: Permission): boolean {
  const me = useMe();
  return me.data ? hasPermission(me.data.role, permission) : false;
}
