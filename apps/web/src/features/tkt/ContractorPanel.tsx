import { useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { MAX_DOC } from '../mnt/labels';
import { uploadFile } from '../mnt/upload';
import type { TicketDetailData } from './labels';

type Api = ReturnType<typeof createSessionApi>;

/**
 * BQL head records the report of a contractor who has no account. The ticket detail does not list
 * the records, so the screen only confirms that the server saved one.
 */
export function ContractorPanel({
  api,
  ticket,
  busy,
  act,
}: {
  api: Api;
  ticket: TicketDetailData;
  busy: boolean;
  act: (label: string, work: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // A retry of the same name and file reuses the uploaded file and the idempotency key.
  const attempt = useRef<{ name: string; file: File; fileId?: string; key: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const contractor = name.trim();
    if (contractor.length < 2) return setError('Vui lòng nhập tên nhà thầu (ít nhất 2 ký tự).');
    if (!file) return setError('Vui lòng chọn tệp biên bản (PDF hoặc ảnh).');
    if (file.size > MAX_DOC) return setError('Tệp vượt quá 10 MB.');
    setError('');
    if (attempt.current?.name !== contractor || attempt.current.file !== file)
      attempt.current = {
        name: contractor,
        file,
        fileId: attempt.current?.file === file ? attempt.current.fileId : undefined,
        key: crypto.randomUUID(),
      };
    const current = attempt.current;
    const saved = await act('Đã ghi biên bản nhà thầu', async () => {
      current.fileId ??= await uploadFile(api, file, 'contractor_report', ticket.building_id);
      await api.client.POST('/tickets/{id}/contractor-records', {
        params: { path: { id: ticket.id } },
        body: { contractor_name: contractor, report_file_id: current.fileId },
        headers: { 'Idempotency-Key': current.key },
      });
    });
    if (!saved) return;
    attempt.current = null;
    setName('');
    setFile(null);
    if (input.current) input.current.value = '';
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Ghi biên bản nhà thầu"
      noValidate
      className="space-y-3 rounded-control border border-slate-300 p-4"
    >
      <h3 className="font-semibold">Biên bản nhà thầu</h3>
      <TextField
        label="Tên nhà thầu"
        maxLength={200}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="space-y-1">
        <label htmlFor="tkt-ctr-file" className="block font-medium">
          Biên bản (PDF hoặc ảnh, tối đa 10 MB)
        </label>
        <input
          ref={input}
          id="tkt-ctr-file"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="min-h-12 w-full"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Ghi biên bản'}
      </Button>
    </form>
  );
}
