import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;

/** Upload one image first (api-contract: files before the business call); returns the file id. */
export async function uploadPhoto(
  api: Api,
  file: File,
  purpose: 'ticket_photo' | 'wo_photo' | 'incident_evidence' | 'identity_document',
  buildingId?: string,
): Promise<string> {
  const form = new FormData();
  form.set('file', file);
  form.set('purpose', purpose);
  if (buildingId) form.set('building_id', buildingId);
  const { data } = await api.client.POST('/files', {
    body: form as unknown as { file: string; purpose: string },
    bodySerializer: (b) => b as unknown as FormData,
  });
  if (!data) throw new Error('upload failed');
  return data.id;
}
