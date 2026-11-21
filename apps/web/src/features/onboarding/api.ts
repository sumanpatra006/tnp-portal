'use client';

import type { InstitutionSignupInput, InstitutionSignupResponse } from '@tnp/shared';
import { useMutation } from '@tanstack/react-query';
import { send } from '@/lib/api';

export const useInstitutionSignup = () =>
  useMutation({
    mutationFn: (body: InstitutionSignupInput) =>
      send<InstitutionSignupResponse>('/public/institutions', 'POST', body),
  });
