import { useRef, useState } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, Dialog } from '../../ui';
import type { AnalyticsApi } from './api';
import { RULE_TEXT } from './format';

export interface TicketTarget {
  flag_id: string;
  unit_code: string | null;
  rule: string;
  /** The figures that will be in the ticket description, as one line. */
  figures: string;
}

/**
 * “Tạo phiếu kiểm tra” from a flag, after a confirmation (spec §5.1). One Idempotency-Key per flag until the
 * server answered, so a retry or a second click never opens a second ticket (AC-06).
 */
export function CreateTicketDialog({
  api,
  target,
  onClose,
  onCreated,
}: {
  api: AnalyticsApi;
  target: TicketTarget | null;
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const keys = useRef(new Map<string, string>());

  const create = async () => {
    if (!target || busy) return;
    const id = target.flag_id;
    if (!keys.current.has(id)) keys.current.set(id, crypto.randomUUID());
    setBusy(true);
    setProblem(null);
    try {
      const res = await api.createTicket(id, keys.current.get(id)!);
      keys.current.delete(id);
      onCreated(
        res?.ticket_id
          ? `Đã tạo phiếu kiểm tra #${res.ticket_id} cho căn ${target.unit_code ?? ''}.`
          : 'Đã tạo phiếu kiểm tra.',
      );
      onClose();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={target !== null} title="Tạo phiếu kiểm tra" busy={busy} onClose={onClose}>
      {target && (
        <div className="space-y-4">
          <p>
            Tạo một phiếu nội bộ cho kỹ thuật kiểm tra căn{' '}
            <strong>{target.unit_code ?? 'của tòa'}</strong> (
            {RULE_TEXT[target.rule] ?? target.rule}). Mô tả phiếu được điền sẵn số liệu:{' '}
            {target.figures || 'theo cờ đã lưu'}.
          </p>
          <p className="text-muted">Bấm hai lần không tạo hai phiếu.</p>
          <ProblemNotice problem={problem} />
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Quay lại
            </Button>
            <Button disabled={busy} onClick={() => void create()}>
              {busy ? 'Đang tạo…' : 'Xác nhận tạo phiếu'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
