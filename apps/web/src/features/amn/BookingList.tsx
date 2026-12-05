import { useEffect, useRef, useState } from 'react';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  LoadMore,
  SelectField,
  StatusBadge,
  type DataState,
} from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { STATUS_LABEL, STATUS_TONE, bookingTime, type Booking } from './labels';

type Api = ReturnType<typeof createSessionApi>;
type Action = 'cancel' | 'approve' | 'reject' | 'no-show';

const ACTION: Record<Action, { label: string; ask: string; done: string }> = {
  cancel: {
    label: 'Hủy lượt',
    ask: 'Chỗ và lượt trong kỳ được trả lại.',
    done: 'Đã hủy lượt đặt.',
  },
  approve: {
    label: 'Duyệt',
    ask: 'Cư dân sẽ giữ khung giờ này.',
    done: 'Đã duyệt lượt đặt.',
  },
  reject: {
    label: 'Từ chối',
    ask: 'Chỗ và lượt trong kỳ được trả lại.',
    done: 'Đã từ chối lượt đặt.',
  },
  'no-show': {
    label: 'Ghi không đến',
    ask: 'Lượt vẫn tính vào số lượt đã dùng trong kỳ.',
    done: 'Đã ghi nhận không đến.',
  },
};

/**
 * RS-18, HC-15 and the staff list: one server list (already limited to the caller's scope) with the actions the
 * caller's roles may ask for. The API checks every one of them again. A debt flag is information only (FR-AMN-06).
 */
export function BookingList({
  api,
  title,
  names,
  ownUnits,
  clerk,
  revision,
  onChanged,
}: {
  api: Api;
  title: string;
  /** Amenity id to name. */
  names: Map<string, string>;
  /** Units the caller lives in: their bookings can be cancelled. */
  ownUnits: string[];
  /** Hành chính: approve, reject, no-show. */
  clerk: boolean;
  revision: number;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Booking[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<Booking['status'] | ''>('');
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [asked, setAsked] = useState<{ action: Action; booking: Booking; key: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [more, setMore] = useState(false);
  /** Bumped on every reload: a late "load more" of an older list is dropped. */
  const generation = useRef(0);

  useEffect(() => {
    generation.current++;
    setMore(false);
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/amenity-bookings', {
        params: { query: { limit: 25, status: status || undefined } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có lượt đặt nào.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setRetry((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [api, status, revision, retry]);

  const loadMore = async (cursor: string) => {
    const mine = generation.current;
    setMore(true);
    try {
      const { data } = await api.client.GET('/amenity-bookings', {
        params: { query: { limit: 25, cursor, status: status || undefined } },
      });
      if (mine !== generation.current) return;
      setItems((cur) => [...cur, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      if (mine === generation.current) setProblem(problemOf(error, 'GET'));
    } finally {
      if (mine === generation.current) setMore(false);
    }
  };

  const confirm = async () => {
    if (!asked || busy) return;
    const { action, booking, key } = asked;
    const params = { path: { id: booking.id }, header: { 'Idempotency-Key': key } };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await api.client.POST(`/amenity-bookings/{id}/${action}`, { params });
      setMessage(ACTION[action].done);
      setAsked(null);
      onChanged();
    } catch (error) {
      setProblem(problemOf(error));
      // Unknown result (network, 5xx): keep the dialog so the retry reuses the same key.
      if (error instanceof ApiProblem && error.status < 500) {
        setAsked(null);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const actionsFor = (b: Booking): Action[] => {
    const started = new Date(b.start_at).getTime() <= Date.now();
    const out: Action[] = [];
    if (clerk && b.status === 'requested') out.push('approve', 'reject');
    if (clerk && started && (b.status === 'confirmed' || b.status === 'completed'))
      out.push('no-show');
    if (
      ownUnits.includes(b.unit_id) &&
      !started &&
      (b.status === 'requested' || b.status === 'confirmed')
    )
      out.push('cancel');
    return out;
  };
  const showDebt = items.some((b) => b.debt_warning !== undefined);

  return (
    <section aria-labelledby="bookings-h" className="space-y-4">
      <h2 id="bookings-h" className="text-2xl">
        {title}
      </h2>
      <div className="max-w-xs">
        <SelectField
          label="Lọc theo trạng thái"
          value={status}
          onChange={(e) => setStatus(e.target.value as Booking['status'] | '')}
        >
          <option value="">Tất cả</option>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      {!asked && <ProblemNotice problem={problem} />}
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        <DataTable<Booking>
          caption="Danh sách lượt đặt"
          rows={items}
          rowKey={(b) => b.id}
          columns={[
            {
              key: 'amenity',
              header: 'Tiện ích',
              render: (b) => names.get(b.amenity_id) ?? `Tiện ích ${b.amenity_id}`,
            },
            { key: 'time', header: 'Thời gian', render: (b) => bookingTime(b) },
            { key: 'unit', header: 'Căn', render: (b) => b.unit_code ?? b.unit_id },
            { key: 'guests', header: 'Khách đi cùng', render: (b) => b.guests },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (b) => (
                <StatusBadge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</StatusBadge>
              ),
            },
            ...(showDebt
              ? [
                  {
                    key: 'debt',
                    header: 'Tham khảo công nợ',
                    render: (b: Booking) =>
                      b.debt_warning ? (
                        <StatusBadge tone="warning">Căn đang nợ phí (không chặn đặt)</StatusBadge>
                      ) : (
                        <span className="text-muted">Không</span>
                      ),
                  },
                ]
              : []),
            {
              key: 'act',
              header: 'Thao tác',
              render: (b) => (
                <div className="flex flex-wrap gap-2">
                  {actionsFor(b).map((action) => (
                    <Button
                      key={action}
                      variant={action === 'approve' ? 'primary' : 'secondary'}
                      disabled={busy}
                      onClick={() => {
                        setProblem(null);
                        setAsked({ action, booking: b, key: crypto.randomUUID() });
                      }}
                    >
                      {ACTION[action].label}
                    </Button>
                  ))}
                </div>
              ),
            },
          ]}
        />
        <LoadMore nextCursor={next} loading={more} onLoad={loadMore} />
      </DataRegion>
      <Dialog
        open={asked !== null}
        title={asked ? `${ACTION[asked.action].label}?` : ''}
        busy={busy}
        onClose={() => setAsked(null)}
      >
        {asked && (
          <div className="space-y-4">
            <p>
              {names.get(asked.booking.amenity_id) ?? 'Tiện ích'} · {bookingTime(asked.booking)} ·
              Căn {asked.booking.unit_code ?? asked.booking.unit_id}
            </p>
            <p className="text-muted">{ACTION[asked.action].ask}</p>
            <ProblemNotice problem={problem} />
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" disabled={busy} onClick={() => setAsked(null)}>
                Quay lại
              </Button>
              <Button disabled={busy} onClick={() => void confirm()}>
                {busy ? 'Đang gửi…' : 'Xác nhận'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
