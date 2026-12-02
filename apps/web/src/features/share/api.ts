'use client';

import type { PublicShareDto } from '@tnp/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** How often the page asks for the drive's figures again. */
export const SHARE_REFRESH_MS = 30_000;

/**
 * A drive's live progress, for a viewer holding a share link. Polled rather than streamed: the
 * figures change a few times an hour at most, and polling needs no session on a public page.
 */
export const usePublicShare = (token: string) =>
  useQuery({
    queryKey: ['public-share', token],
    queryFn: () => api<PublicShareDto>(`/public/share/${encodeURIComponent(token)}`),
    refetchInterval: SHARE_REFRESH_MS,
    // A revoked or expired link will not start working again, and retrying costs the viewer
    // their share of the rate limit.
    retry: false,
  });
