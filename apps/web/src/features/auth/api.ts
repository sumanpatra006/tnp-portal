'use client';

import type { AuthUser, InviteDetails, LoginResponse, Session } from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

type UserBody = { user: AuthUser };
const meKey = ['auth', 'me'] as const;
const sessionsKey = ['auth', 'sessions'] as const;

export const useMe = () =>
  useQuery({
    queryKey: meKey,
    queryFn: async () => (await api<UserBody>('/auth/me')).user,
    retry: false,
  });

/** After a sign-in the cached user is stale. */
const useSignedIn = () => {
  const client = useQueryClient();
  return (body: UserBody) => {
    client.setQueryData(meKey, body.user);
    return body.user;
  };
};

export const useLogin = () =>
  useMutation({
    mutationFn: (body: { email: string; password: string; institution?: string }) =>
      send<LoginResponse>('/auth/login', 'POST', body),
  });

export const useTwoFactorChallenge = () => {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: async (body: { challengeId: string; code: string }) =>
      signedIn(await send<UserBody>('/auth/2fa/challenge', 'POST', body)),
  });
};

export const useRegisterStudent = () => {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: async (body: {
      institution: string;
      regNo: string;
      email: string;
      password: string;
      consent: true;
    }) => signedIn(await send<UserBody>('/auth/register/student', 'POST', body)),
  });
};

export const useForgotPassword = () =>
  useMutation({
    mutationFn: (body: { email: string; institution?: string }) =>
      send<undefined>('/auth/password/forgot', 'POST', body),
  });

export const useResetPassword = () =>
  useMutation({
    mutationFn: (body: { token: string; password: string }) =>
      send<undefined>('/auth/password/reset', 'POST', body),
  });

export const useConfirmEmail = () =>
  useMutation({
    mutationFn: (token: string) => send<undefined>('/auth/verify-email/confirm', 'POST', { token }),
  });

export const useInviteDetails = (token: string) =>
  useQuery({
    queryKey: ['auth', 'invite', token],
    queryFn: () => api<InviteDetails>(`/auth/invites/${encodeURIComponent(token)}`),
    retry: false,
  });

export const useAcceptInvite = (token: string) => {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: async (password: string) =>
      signedIn(
        await send<UserBody>(`/auth/invites/${encodeURIComponent(token)}/accept`, 'POST', {
          password,
        }),
      ),
  });
};

export const useTwoFactorSetup = () =>
  useMutation({
    mutationFn: () => send<{ otpauthUrl: string; qrCode: string }>('/auth/2fa/setup', 'POST'),
  });

export const useEnableTwoFactor = () => {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: async (code: string) => {
      const body = await send<UserBody & { recoveryCodes: string[] }>('/auth/2fa/enable', 'POST', {
        code,
      });
      return { user: signedIn(body), recoveryCodes: body.recoveryCodes };
    },
  });
};

export const useDisableTwoFactor = () => {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: async (body: { password: string; code: string }) =>
      signedIn(await send<UserBody>('/auth/2fa/disable', 'POST', body)),
  });
};

export const useSessions = (enabled: boolean) =>
  useQuery({
    queryKey: sessionsKey,
    queryFn: async () => (await api<{ data: Session[] }>('/auth/sessions')).data,
    enabled,
  });

export const useRevokeSession = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send<undefined>(`/auth/sessions/${id}`, 'DELETE'),
    onSuccess: () => client.invalidateQueries({ queryKey: sessionsKey }),
  });
};
