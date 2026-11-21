'use client';

import type {
  CreateDepartmentInput,
  Department,
  InstitutionSettings,
  InstitutionSignupInput,
  InstitutionSignupResponse,
  InviteStaffInput,
  PlacementPolicy,
  UpdateDepartmentInput,
  UpdateInstitutionInput,
} from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

const institutionKey = ['institution'] as const;
const departmentsKey = ['departments'] as const;
const policyKey = ['policy'] as const;

export const useInstitutionSignup = () =>
  useMutation({
    mutationFn: (body: InstitutionSignupInput) =>
      send<InstitutionSignupResponse>('/public/institutions', 'POST', body),
  });

export const useInstitution = (initialData?: InstitutionSettings) =>
  useQuery({
    queryKey: institutionKey,
    queryFn: async () =>
      (await api<{ institution: InstitutionSettings }>('/institution')).institution,
    initialData,
  });

export const useUpdateInstitution = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateInstitutionInput) =>
      (await send<{ institution: InstitutionSettings }>('/institution', 'PATCH', body)).institution,
    onSuccess: (institution) => client.setQueryData(institutionKey, institution),
  });
};

export const useDepartments = () =>
  useQuery({
    queryKey: departmentsKey,
    queryFn: async () => (await api<{ data: Department[] }>('/departments')).data,
  });

export const useCreateDepartment = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDepartmentInput) =>
      send<{ department: Department }>('/departments', 'POST', body),
    onSuccess: () => client.invalidateQueries({ queryKey: departmentsKey }),
  });
};

export const useUpdateDepartment = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateDepartmentInput & { id: string }) =>
      send<{ department: Department }>(`/departments/${id}`, 'PATCH', body),
    onSuccess: () => client.invalidateQueries({ queryKey: departmentsKey }),
  });
};

export const usePolicy = () =>
  useQuery({
    queryKey: policyKey,
    queryFn: async () => (await api<{ policy: PlacementPolicy }>('/policy')).policy,
  });

export const useUpdatePolicy = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PlacementPolicy) =>
      api<{ policy: PlacementPolicy }>('/policy', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: ({ policy }) => client.setQueryData(policyKey, policy),
  });
};

export const useInviteStaff = () =>
  useMutation({
    mutationFn: (body: InviteStaffInput) => send<unknown>('/users/invites', 'POST', body),
  });
