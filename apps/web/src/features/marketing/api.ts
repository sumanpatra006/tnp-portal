'use client';

import type { CreateLeadInput } from '@tnp/shared';
import { useMutation } from '@tanstack/react-query';
import { send } from '@/lib/api';

export const useCreateLead = () =>
  useMutation({
    mutationFn: (body: CreateLeadInput) => send<undefined>('/public/leads', 'POST', body),
  });
