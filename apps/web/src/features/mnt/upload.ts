import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;

/** Upload first (api-contract: files before the business call); returns the file id. */
export async function uploadFile(
  api: Api,
  file: File,
  purpose: 'checklist_photo' | 'contractor_report',
  buildingId: string,
): Promise<string> {
  const form = new FormData();
  form.set('file', file);
  form.set('purpose', purpose);
  form.set('building_id', buildingId);
  const { data } = await api.client.POST('/files', {
    body: form as unknown as { file: string; purpose: string },
    bodySerializer: (b) => b as unknown as FormData,
  });
  if (!data) throw new Error('upload failed');
  return data.id;
}
