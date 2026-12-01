import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { problemOf } from '../../app/problems';
import { DataRegion, type DataState } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { BookingForm } from './BookingForm';
import { BookingList } from './BookingList';
import { MaintenanceSection } from './MaintenanceSection';
import type { Amenity } from './labels';

const ROLES = ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD'];

/** UF-R7, UF-H5, UF-B9 (DEMO-05). Roles only choose what is shown; the API is the authority. */
export function AmenityPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const units = (user?.roles ?? [])
    .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
    .map((r) => r.unit_id as string);
  if (!roles.some((r) => ROLES.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-semibold">Không có quyền xem tiện ích</h1>
        <Link to="/" className="text-teal-800 underline">
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Amenities key={user?.id} roles={roles} units={units} />;
}

function Amenities({ roles, units }: { roles: string[]; units: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const catalogueAllowed = roles.includes('RESIDENT');
  const resident = catalogueAllowed && units.length > 0;
  const clerk = roles.includes('ADMIN_CSKH');
  const head = roles.includes('BQL_HEAD');
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const [catalogue, setCatalogue] = useState(0);
  const changed = () => setRevision((n) => n + 1);
  const names = useMemo(() => new Map(amenities.map((a) => [a.id, a.name])), [amenities]);

  useEffect(() => {
    if (!catalogueAllowed) return;
    const abort = new AbortController();
    api.client
      .GET('/amenities', { signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setAmenities(data?.items ?? []);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có tiện ích nào.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setCatalogue((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [api, catalogue, catalogueAllowed]);

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <header>
        <Link to="/" className="text-teal-800 underline">
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Tiện ích</h1>
        <p className="text-muted">
          Đặt chỗ không thu phí và không bị chặn vì công nợ. Khung giờ được giữ khi máy chủ xác
          nhận.
        </p>
      </header>
      {/* GET /amenities is for residents only (api-contract §8.11): staff lists never wait for it. */}
      {catalogueAllowed && (
        <DataRegion state={state}>
          {resident && (
            <BookingForm
              api={api}
              amenities={amenities}
              units={units}
              revision={revision}
              onBooked={changed}
            />
          )}
        </DataRegion>
      )}
      {head && (
        <MaintenanceSection
          api={api}
          amenities={catalogueAllowed ? amenities : null}
          revision={revision}
          onChanged={() => {
            setCatalogue((n) => n + 1);
            changed();
          }}
        />
      )}
      <BookingList
        api={api}
        title={clerk || head ? 'Lượt đặt trong phạm vi' : 'Lượt đặt của căn'}
        names={names}
        ownUnits={units}
        clerk={clerk}
        revision={revision}
        onChanged={changed}
      />
    </main>
  );
}
