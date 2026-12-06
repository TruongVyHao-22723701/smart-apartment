import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../../app/problems';
import {
  Button,
  DataRegion,
  LoadMore,
  ReasonDialog,
  SelectField,
  type DataState,
} from '../../../ui';
import { useSession } from '../../auth/session';
import { createSessionApi } from '../../auth/session-api';
import {
  STATUS_LABEL,
  RequestSummary,
  StatusPill,
  type HouseholdRequest,
  type HouseholdStatus,
} from './shared';

export function HouseholdQueuePage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  if (!roles.some((r) => r === 'ADMIN_CSKH' || r === 'BQL_HEAD')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem hồ sơ khai báo hộ</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return (
    <Queue key={user?.id} cskh={roles.includes('ADMIN_CSKH')} bql={roles.includes('BQL_HEAD')} />
  );
}

function Queue({ cskh, bql }: { cskh: boolean; bql: boolean }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  // CSKH works the "submitted" queue, BQL the "verified" one; either can look at the rest.
  const [status, setStatus] = useState<HouseholdStatus | ''>(
    bql && !cskh ? 'verified' : 'submitted',
  );
  const [items, setItems] = useState<HouseholdRequest[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refusing, setRefusing] = useState<HouseholdRequest | null>(null);
  const [refuseError, setRefuseError] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/household-requests', {
        params: { query: { limit: 25, ...(status ? { status } : {}) } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Không có hồ sơ nào ở trạng thái này.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setRevision((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [api, status, revision]);

  const loadMore = async (cursor: string) => {
    try {
      const { data } = await api.client.GET('/household-requests', {
        params: { query: { limit: 25, cursor, ...(status ? { status } : {}) } },
      });
      setItems((cur) => [...cur, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
    }
  };

  async function act(label: string, work: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await work();
      setMessage(label);
      setOpenId(null);
      setRevision((n) => n + 1);
      return true;
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const path = (r: HouseholdRequest) => ({ params: { path: { id: r.id } } });

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Hồ sơ khai báo cư trú hộ</h1>
        <p className="text-muted">
          CSKH kiểm hồ sơ (hoặc trả lại kèm lý do); BQL duyệt hoặc từ chối kèm lý do. Người lập hồ
          sơ không tự duyệt.
        </p>
      </header>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <SelectField
        label="Trạng thái"
        value={status}
        onChange={(e) => {
          setStatus(e.target.value as HouseholdStatus | '');
          setOpenId(null);
        }}
      >
        <option value="">Tất cả</option>
        {Object.entries(STATUS_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <DataRegion state={state}>
        <ul className="space-y-4">
          {items.map((r) => {
            const open = openId === r.id;
            return (
              <li
                key={r.id}
                className="space-y-3 rounded-control border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl">
                    Hồ sơ #{r.id} · căn {r.unit_code}
                  </h2>
                  <StatusPill status={r.status} />
                  <span className="text-muted">{r.members.length} thành viên</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : r.id)}
                  >
                    {open ? 'Ẩn chi tiết' : 'Xem chi tiết'}
                  </Button>
                  {cskh && r.status === 'submitted' && (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void act('Đã xác nhận kiểm hồ sơ; chuyển BQL duyệt.', () =>
                            api.client.POST('/household-requests/{id}/verify', path(r)),
                          )
                        }
                      >
                        Đã kiểm, chuyển BQL
                      </Button>
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={() => {
                          setRefuseError('');
                          setRefusing(r);
                        }}
                      >
                        Trả lại
                      </Button>
                    </>
                  )}
                  {bql && r.status === 'verified' && (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void act('Đã duyệt: cư trú hiệu lực cho cả hộ.', () =>
                            api.client.POST('/household-requests/{id}/approve', path(r)),
                          )
                        }
                      >
                        Duyệt
                      </Button>
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={() => {
                          setRefuseError('');
                          setRefusing(r);
                        }}
                      >
                        Từ chối
                      </Button>
                    </>
                  )}
                </div>
                {open && <RequestSummary request={r} imageLinks />}
              </li>
            );
          })}
        </ul>
        <LoadMore nextCursor={next} onLoad={(c) => void loadMore(c)} />
      </DataRegion>
      <ReasonDialog
        open={refusing !== null}
        title={refusing?.status === 'submitted' ? 'Trả lại hồ sơ' : 'Từ chối hồ sơ'}
        pending={busy}
        error={refuseError}
        maxLength={500}
        onClose={() => setRefusing(null)}
        onConfirm={(reason) => {
          const target = refusing;
          if (!target) return;
          setRefuseError('');
          void (async () => {
            setBusy(true);
            setProblem(null);
            try {
              await api.client.POST('/household-requests/{id}/reject', {
                ...path(target),
                body: { reason },
              });
              setRefusing(null);
              setMessage(target.status === 'submitted' ? 'Đã trả lại hồ sơ.' : 'Đã từ chối hồ sơ.');
              setOpenId(null);
              setRevision((n) => n + 1);
            } catch (error) {
              setRefuseError(problemOf(error, 'POST').message);
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
    </main>
  );
}
