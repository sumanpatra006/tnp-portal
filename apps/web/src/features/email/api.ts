'use client';

import { useMutation } from '@tanstack/react-query';
import type { SendCompanyEmailInput, SendCompanyEmailResult } from '@tnp/shared';
import { send } from '@/lib/api';

/** Queues the email to the chosen contacts of the drive's company. */
export const useSendCompanyEmail = (driveId: string) =>
  useMutation({
    mutationFn: (body: SendCompanyEmailInput) =>
      send<SendCompanyEmailResult>(`/drives/${driveId}/email`, 'POST', body),
  });
