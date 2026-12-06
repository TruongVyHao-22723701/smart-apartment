import { useEffect, useMemo, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf } from '../../app/problems';
import { DataRegion } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Contacts = components['schemas']['ManagementContactsDto'];

const NOT_SET = 'Chưa cập nhật';

/** G10: the numbers and hours a resident needs to reach the management office, read from configuration. */
export function ContactsPage() {
  const { user } = useSession();
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const buildingId = user?.roles.find(
    (r) => r.role_code === 'RESIDENT' && r.building_id,
  )?.building_id;
  const [info, setInfo] = useState<Contacts>();
  const [error, setError] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/management-contacts', {
        params: { query: buildingId ? { building_id: buildingId } : {} },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (!abort.signal.aborted) setInfo(data);
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setError(problemOf(e, 'GET').message);
      });
    return () => abort.abort();
  }, [api, buildingId]);

  return (
    <main className="space-y-5 p-6">
      <h1 className="text-4xl">Liên hệ Ban quản lý</h1>
      {!info ? (
        <DataRegion state={error ? { kind: 'error', message: error } : { kind: 'loading' }} />
      ) : (
        <>
          <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-3">
            <dt className="text-muted">Số trực 24/24 (việc khẩn)</dt>
            <dd className="text-xl font-semibold">{info.hotline ?? NOT_SET}</dd>
            <dt className="text-muted">Điện thoại văn phòng</dt>
            <dd>{info.office_phone ?? NOT_SET}</dd>
            <dt className="text-muted">Giờ làm việc</dt>
            <dd>{info.office_hours ?? NOT_SET}</dd>
          </dl>
          <p className="max-w-xl rounded-control border border-line p-3 text-sm">{info.notice}</p>
        </>
      )}
    </main>
  );
}
