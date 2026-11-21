'use client';

import type {
  CompanyContactDto,
  CompanyDto,
  CompanyInput,
  CompanyListItem,
  ContactInput,
  Paginated,
  UpdateCompanyInput,
} from '@tnp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

export type CompanyListQuery = { q?: string; cursor?: string; limit: number };

const listKey = ['companies', 'list'] as const;
const companyKey = (id: string) => ['companies', id] as const;

const qs = (query: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

export const useCompanies = (query: CompanyListQuery) =>
  useQuery({
    queryKey: [...listKey, query],
    queryFn: () => api<Paginated<CompanyListItem>>(`/companies?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

export const useCompany = (id: string) =>
  useQuery({
    queryKey: companyKey(id),
    queryFn: async () => (await api<{ company: CompanyDto }>(`/companies/${id}`)).company,
  });

/** A change to one company: its page and the list are refreshed after. */
function useCompanyMutation<V, R>(
  run: (vars: V) => Promise<R>,
  idOf: (vars: V, result: R) => string,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result, vars) =>
      Promise.all([
        client.invalidateQueries({ queryKey: listKey }),
        client.invalidateQueries({ queryKey: companyKey(idOf(vars, result)) }),
      ]),
  });
}

export const useSaveCompany = () =>
  useCompanyMutation(
    async ({ id, body }: { id?: string; body: CompanyInput | UpdateCompanyInput }) =>
      (
        await send<{ company: CompanyDto }>(
          id ? `/companies/${id}` : '/companies',
          id ? 'PATCH' : 'POST',
          body,
        )
      ).company,
    (_vars, company) => company.id,
  );

export const useRemoveCompany = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send(`/companies/${id}`, 'DELETE'),
    // Dropped, not refetched: the page is leaving and the company is gone.
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: companyKey(id) });
      return client.invalidateQueries({ queryKey: listKey });
    },
  });
};

export const useSaveContact = () =>
  useCompanyMutation(
    async ({ companyId, id, body }: { companyId: string; id?: string; body: ContactInput }) =>
      (
        await send<{ contact: CompanyContactDto }>(
          `/companies/${companyId}/contacts${id ? `/${id}` : ''}`,
          id ? 'PUT' : 'POST',
          body,
        )
      ).contact,
    (vars) => vars.companyId,
  );

export const useRemoveContact = () =>
  useCompanyMutation(
    ({ companyId, id }: { companyId: string; id: string }) =>
      send(`/companies/${companyId}/contacts/${id}`, 'DELETE'),
    (vars) => vars.companyId,
  );
