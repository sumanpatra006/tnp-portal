'use client';

import type {
  AcademicRecordInput,
  AttachDocumentInput,
  CertificationInput,
  CreateChangeRequestInput,
  ExperienceInput,
  ProjectInput,
  StudentProfileDto,
  UpdateProfileInput,
  UploadPurpose,
  ActivityInput,
} from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

export const profileKey = ['me', 'profile'] as const;
const BASE = '/me/profile';
type ProfileBody = { profile: StudentProfileDto };

export const useProfile = () =>
  useQuery({
    queryKey: profileKey,
    queryFn: async () => (await api<ProfileBody>(BASE)).profile,
  });

/** Every profile write answers with the whole profile, which replaces the cached one. */
function useProfileWrite<V>(write: (vars: V) => Promise<ProfileBody>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (vars: V) => (await write(vars)).profile,
    onSuccess: (profile) => client.setQueryData(profileKey, profile),
  });
}

export const useUpdateProfile = () =>
  useProfileWrite((body: UpdateProfileInput) => send<ProfileBody>(BASE, 'PATCH', body));

export type Collection = 'academics' | 'experiences' | 'projects' | 'activities' | 'certifications';
type CollectionInput = {
  academics: AcademicRecordInput;
  experiences: ExperienceInput;
  projects: ProjectInput;
  activities: ActivityInput;
  certifications: CertificationInput;
};

/** Add (no id) or replace (with id) one row of a collection. */
export const useSaveItem = <C extends Collection>(collection: C) =>
  useProfileWrite(({ id, body }: { id?: string; body: CollectionInput[C] }) =>
    id
      ? api<ProfileBody>(`${BASE}/${collection}/${id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
      : send<ProfileBody>(`${BASE}/${collection}`, 'POST', body),
  );

export const useRemoveItem = (collection: Collection | 'documents') =>
  useProfileWrite((id: string) => send<ProfileBody>(`${BASE}/${collection}/${id}`, 'DELETE'));

export const useAttachDocument = () =>
  useProfileWrite((body: AttachDocumentInput) =>
    send<ProfileBody>(`${BASE}/documents`, 'POST', body),
  );

export const useSubmitProfile = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => send<unknown>(`${BASE}/submit`, 'POST'),
    onSuccess: () => client.invalidateQueries({ queryKey: profileKey }),
  });
};

export const useRequestChange = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateChangeRequestInput) =>
      send<unknown>('/me/change-requests', 'POST', body),
    onSuccess: () => client.invalidateQueries({ queryKey: profileKey }),
  });
};

const viewUrl = (key: string) =>
  api<{ url: string }>(`/files/${encodeURIComponent(key)}/url`).then((r) => r.url);

/** A short-lived link to view a checked file; refreshed before it expires. */
export const useFileUrl = (key: string | null | undefined) =>
  useQuery({
    queryKey: ['file-url', key],
    queryFn: () => viewUrl(key ?? ''),
    enabled: Boolean(key),
    staleTime: 8 * 60_000,
  });

export { viewUrl };

const CHECK_TRIES = 40;

/**
 * Uploads a file straight to storage, then waits for the server's checks. Resolves with the
 * storage key once the file is ready to attach; rejects with the reason it failed.
 */
export async function uploadFile(file: File, purpose: UploadPurpose) {
  const { uploadUrl, headers, storageKey } = await send<{
    uploadUrl: string;
    headers: Record<string, string>;
    storageKey: string;
  }>('/files/upload-url', 'POST', {
    purpose,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  const put = await fetch(uploadUrl, { method: 'PUT', headers, body: file });
  if (!put.ok) throw new Error('The upload did not go through. Try again.');
  await send('/files/confirm', 'POST', { storageKey });

  for (let i = 0; i < CHECK_TRIES; i++) {
    try {
      await viewUrl(storageKey);
      return storageKey;
    } catch (error) {
      // 409: still being checked. Anything else means it failed the checks.
      if (!(error instanceof Error && 'status' in error && error.status === 409)) {
        throw new Error('The file did not pass our checks. Upload a real PDF, JPG or PNG.');
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300 + i * 50));
  }
  throw new Error('Checking the file is taking long. Try again in a minute.');
}
