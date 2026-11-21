'use client';

import type { BillingOverview, CheckoutResponse } from '@tnp/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

export const useBilling = () =>
  useQuery({ queryKey: ['billing'], queryFn: () => api<BillingOverview>('/billing') });

export const useCheckout = () =>
  useMutation({
    mutationFn: (planCode: string) =>
      send<CheckoutResponse>('/billing/checkout', 'POST', { planCode }),
  });
