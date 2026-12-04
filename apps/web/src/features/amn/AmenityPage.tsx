import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { problemOf } from '../../app/problems';
import { DataRegion, type DataState } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { BookingForm } from './BookingForm';
import { BookingList } from './BookingList';
import { ConfigSection } from './ConfigSection';
import { MaintenanceSection } from './MaintenanceSection';
import type { Amenity } from './labels';

const ROLES = ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'SYSADMIN'];

/** UF-R7, UF-H5, UF-B9 (DEMO-05), FR-AMN-01 configuration. Roles only choose what is shown; the API is the authority. */
export function AmenityPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const units = (user?.roles ?? [])
    .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
    .map((r) => r.unit_id as string);
  if (!roles.some((r) => ROLES.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem tiện ích</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  const headRoles = (user?.roles ?? []).filter((r) => r.role_code === 'BQL_HEAD');
  const headBuildings = headRoles.some((r) => r.scope === 'global')
    ? ('all' as const)
    : headRoles.flatMap((r) => (r.building_id === null ? [] : [r.building_id]));
  return <Amenities key={user?.id} roles={roles} units={units} headBuildings={headBuildings} />;
}

function Amenities({
  roles,
  units,
  headBuildings,
}: {
  roles: string[];
  units: string[];
  headBuildings: 'all' | string[];
}) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const clerk = roles.includes('ADMIN_CSKH');
  const head = roles.includes('BQL_HEAD');
  const resident = roles.includes('RESIDENT') && units.length > 0;
  const configurer = roles.includes('SYSADMIN');
  const catalogueAllowed = roles.includes('RESIDENT') || head || configurer;
  // Quản trị hệ thống alone holds no booking read: asking would only record a refusal.
  const bookings = roles.includes('RESIDENT') || clerk || head;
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
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Tiện ích</h1>
        <p className="text-muted">
          Đặt chỗ không thu phí và không bị chặn vì công nợ. Khung giờ được giữ khi máy chủ xác
          nhận.
        </p>
      </header>
      {/* GET /amenities: residents, BQL head, configurer (api-contract §8.11). Lists never wait. */}
      {catalogueAllowed && (
        <DataRegion state={configurer && state.kind === 'empty' ? { kind: 'ready' } : state}>
          {resident && amenities.length > 0 && (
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
          amenities={amenities}
          buildings={headBuildings}
          onChanged={() => {
            setCatalogue((n) => n + 1);
            changed();
          }}
        />
      )}
      {configurer && (state.kind === 'ready' || state.kind === 'empty') && (
        <ConfigSection
          api={api}
          amenities={amenities}
          onChanged={() => {
            setCatalogue((n) => n + 1);
            changed();
          }}
        />
      )}
      {bookings && (
        <BookingList
          api={api}
          title={clerk || head ? 'Lượt đặt trong phạm vi' : 'Lượt đặt của căn'}
          names={names}
          ownUnits={units}
          clerk={clerk}
          revision={revision}
          onChanged={changed}
        />
      )}
    </main>
  );
}
