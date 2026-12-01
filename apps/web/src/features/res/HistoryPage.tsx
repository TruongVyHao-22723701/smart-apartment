import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem } from '../../app/problems';
import { Button, DataTable, SelectField, StatusBadge } from '../../ui';
import { PageData, day, usePage, useResApi } from './shared';

type History = components['schemas']['HistoryDto'];
type Item = components['schemas']['HistoryItemDto'];

/** RS-02/23: server supplies the current units; never infer rights from a browser date or stored roles. */
export function ResidentArea({
  historyOnly = false,
  embedded = false,
  onCurrentRights,
}: {
  historyOnly?: boolean;
  embedded?: boolean;
  onCurrentRights?: (active: boolean) => void;
}) {
  const api = useResApi();
  const [context, setContext] = useState<History>();
  const [unit, setUnit] = useState('');
  const [view, setView] = useState(historyOnly);
  const [selected, setSelected] = useState('');
  const [knownUnits, setKnownUnits] = useState<Record<string, string>>({});
  const [noRelation, setNoRelation] = useState(false);
  const requestGeneration = useRef(0);
  // Set with the refusal itself: a focus can arrive before the listener below is removed.
  const refused = useRef(false);
  const load = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      const requestId = ++requestGeneration.current;
      let data: History | undefined;
      try {
        ({ data } = await api.GET('/me/history', {
          params: { query: { unit_id: unit || undefined, cursor } },
          signal,
        }));
      } catch (error) {
        // On the history page a refusal means there is no residency to show: not a failure.
        if (!(historyOnly && error instanceof ApiProblem && error.code === 'FORBIDDEN'))
          throw error;
        if (!signal?.aborted && requestId === requestGeneration.current) {
          refused.current = true;
          setNoRelation(true);
        }
        return { items: [], next_cursor: null };
      }
      if (!data || !Array.isArray(data.items) || !Array.isArray(data.active_unit_ids))
        throw new Error('Missing history');
      if (!signal?.aborted && requestId === requestGeneration.current) {
        setContext(data);
        setKnownUnits((old) => ({
          ...old,
          ...Object.fromEntries(data.items.map((item) => [item.unit_id, item.unit_code])),
        }));
        onCurrentRights?.(data.active_unit_ids.length > 0);
      }
      return data;
    },
    [api, unit, historyOnly, onCurrentRights],
  );
  const page = usePage<Item>(load);
  const current = context?.active_unit_ids ?? [];
  const onlyHistory = context !== undefined && current.length === 0;
  const showHistory = view || onlyHistory;
  const Heading = embedded ? 'h2' : 'h1';
  // Re-check current rights when returning to the page or at the Vietnam day boundary.
  // The API remains authoritative for every request, even before a sweep job runs.
  useEffect(() => {
    // Asking again after a refusal would only record another denial.
    if (noRelation) return;
    const refresh = () => {
      if (!refused.current) page.reload();
    };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [page.reload, noRelation]);
  if (noRelation)
    return (
      <section className="space-y-6" aria-label="Khu vực cư trú">
        <Heading className="text-2xl font-semibold">Lịch sử của tôi</Heading>
        <p role="status">Tài khoản của bạn không có lịch sử cư trú để xem.</p>
        <Link className="inline-block min-h-12 py-3 text-brand-900 underline" to="/">
          Trang chủ
        </Link>
      </section>
    );
  return (
    <section className="space-y-6" aria-label="Khu vực cư trú">
      <Heading className="text-2xl font-semibold">
        {showHistory ? 'Lịch sử của tôi' : 'Căn hộ của tôi'}
      </Heading>
      {onlyHistory && (
        <p role="status">
          Bạn không còn quan hệ cư trú hiệu lực. Bạn có thể xem lịch sử của chính mình ở chế độ chỉ
          đọc.
        </p>
      )}
      {context && !onlyHistory && (
        <>
          <SelectField
            label="Chọn căn"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Chọn căn để làm việc</option>
            {current.map((id) => (
              <option value={id} key={id}>
                {knownUnits[id] ?? `Căn #${id}`}
              </option>
            ))}
          </SelectField>
          {selected && current.includes(selected) && (
            <p>Căn đang chọn: {knownUnits[selected] ?? `#${selected}`}</p>
          )}
          <nav aria-label="Thêm">
            <Button
              variant="secondary"
              onClick={() => {
                setView(!showHistory);
                setUnit('');
              }}
            >
              {showHistory ? 'Về căn đang ở' : 'Lịch sử'}
            </Button>
          </nav>
        </>
      )}
      {showHistory && (
        <>
          <p>
            Chỉ đọc quan hệ của chính bạn. Các nguồn lịch sử khác và số dư kỳ cư trú sẽ được bổ sung
            khi có dữ liệu.
          </p>
          <SelectField
            label="Lọc căn đã cư trú"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="">Tất cả căn của tôi</option>
            {Object.entries(knownUnits).map(([id, code]) => (
              <option key={id} value={id}>
                {code}
              </option>
            ))}
          </SelectField>
        </>
      )}
      <PageData page={page}>
        {showHistory ? (
          <DataTable
            caption="Quan hệ cư trú của tôi — chỉ đọc"
            rows={page.rows}
            rowKey={(r) => r.id}
            columns={[
              { key: 'unit', header: 'Căn', render: (r) => r.unit_code },
              { key: 'type', header: 'Quan hệ', render: (r) => r.title },
              { key: 'from', header: 'Từ ngày', render: (r) => day(r.valid_from) },
              { key: 'to', header: 'Đến hết ngày', render: (r) => day(r.valid_to) },
              {
                key: 'state',
                header: 'Quyền hiện hành',
                render: (r) => (
                  <StatusBadge tone={r.effective ? 'success' : 'neutral'}>
                    {r.effective ? 'Còn hiệu lực' : 'Không hiệu lực'}
                  </StatusBadge>
                ),
              },
            ]}
          />
        ) : (
          <p>
            Chọn căn ở trên để xác định ngữ cảnh. Các chức năng nghiệp vụ sẽ xuất hiện khi được
            triển khai.
          </p>
        )}
      </PageData>
      <Link className="inline-block min-h-12 py-3 text-brand-900 underline" to="/">
        Trang chủ
      </Link>
    </section>
  );
}

export function HistoryPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <ResidentArea historyOnly />
    </main>
  );
}
