import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, SelectField, TextField, type DataState } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { useUnitCodes } from '../res/shared';
import { ruleNotes, timeRange, vietnamToday, type Amenity, type Slot } from './labels';

type Api = ReturnType<typeof createSessionApi>;
type Availability = components['schemas']['AvailabilityDto'];

/**
 * UF-R7 (RS-15…RS-17): pick an amenity, a day and a slot, then confirm. The server decides slot, capacity and quota
 * (U4): a result is shown only after it answers, and a retry of the same content reuses the Idempotency-Key.
 */
export function BookingForm({
  api,
  amenities,
  units,
  revision,
  onBooked,
}: {
  api: Api;
  amenities: Amenity[];
  units: string[];
  /** Bumped by the page after any booking change, so free slots are read again. */
  revision: number;
  onBooked: () => void;
}) {
  const [amenityId, setAmenityId] = useState(amenities[0]?.id ?? '');
  const [unit, setUnit] = useState(units[0] ?? '');
  // Printed flat codes for the picker, read only when there is a choice to make.
  const codes = useUnitCodes(api.client, units.length > 1 ? units : []);
  const [date, setDate] = useState(vietnamToday);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [slot, setSlot] = useState<Slot | null>(null);
  const [guests, setGuests] = useState('0');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const amenity = amenities.find((a) => a.id === amenityId);
  // The rule shown must be the one in force on the chosen day.
  const rule =
    amenity?.next_rule && date >= amenity.next_rule.effective_from
      ? amenity.next_rule
      : (amenity?.rule ?? null);

  // After any booking change (a cancel, say) the next confirm is a new request, never a replay.
  useEffect(() => {
    attempt.current = null;
  }, [revision]);

  useEffect(() => {
    setSlot(null);
    setAvailability(null);
    if (!amenityId || !date) {
      setState({ kind: 'empty', message: 'Chọn tiện ích và ngày để xem khung giờ.' });
      return;
    }
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/amenities/{id}/availability', {
        params: { path: { id: amenityId }, query: { date } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setAvailability(data);
        const message =
          data.open_state !== 'open'
            ? 'Tiện ích đang đóng để bảo trì.'
            : data.mode === 'none'
              ? 'Tiện ích này không cần đặt chỗ.'
              : data.slots.length === 0
                ? 'Không có khung giờ cho ngày này.'
                : null;
        setState(message ? { kind: 'empty', message } : { kind: 'ready' });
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
  }, [api, amenityId, date, revision, retry]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !slot || !unit) return;
    const count = Number(guests || '0');
    if (!Number.isInteger(count) || count < 0) {
      setProblem({ message: 'Số khách đi cùng phải là số nguyên từ 0.' });
      return;
    }
    const body = {
      amenity_id: amenityId,
      unit_id: unit,
      start_at: slot.start_at,
      end_at: slot.end_at,
      guests: count,
    };
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/amenity-bookings', {
        body,
        params: { header: { 'Idempotency-Key': attempt.current.key } },
      });
      if (data) {
        attempt.current = null;
        setMessage(
          data.status === 'requested'
            ? 'Đã gửi yêu cầu đặt, đang chờ duyệt.'
            : 'Đã đặt chỗ thành công.',
        );
        onBooked();
      }
    } catch (error) {
      setProblem(
        error instanceof ApiProblem && error.status === 404 && units.length > 1
          ? { message: 'Tiện ích này không thuộc tòa của căn đã chọn. Hãy chọn căn khác.' }
          : problemOf(error),
      );
      // A refusal means the picture is out of date (slot taken, closed, quota): read it again.
      if (error instanceof ApiProblem && error.status < 500) {
        attempt.current = null;
        onBooked();
      }
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setProblem(null);
    setMessage('');
  };

  return (
    <section aria-labelledby="book-h" className="space-y-4">
      <h2 id="book-h" className="text-2xl">
        Đặt tiện ích
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Tiện ích"
          value={amenityId}
          onChange={(e) => {
            setAmenityId(e.target.value);
            reset();
          }}
        >
          {amenities.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.open_state === 'maintenance' ? ' (đang bảo trì)' : ''}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Ngày"
          type="date"
          min={vietnamToday()}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            reset();
          }}
        />
        {units.length > 1 && (
          <SelectField label="Căn" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {units.map((u) => (
              <option key={u} value={u}>
                Căn {codes.get(u) ?? u}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      {ruleNotes(rule).map((note) => (
        <p key={note} className="text-muted">
          {note}
        </p>
      ))}
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
          <fieldset>
            <legend className="mb-2 font-medium">Khung giờ</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {availability?.slots.map((s) => (
                <label
                  key={s.start_at}
                  className={`flex min-h-12 items-center gap-3 rounded-control border px-3 py-2 ${s.available ? 'border-line-strong bg-surface has-checked:border-accent-strong has-checked:bg-accent-soft' : 'border-line bg-wash text-muted'}`}
                >
                  <input
                    type="radio"
                    name="slot"
                    disabled={!s.available || busy}
                    checked={slot?.start_at === s.start_at}
                    onChange={() => {
                      setSlot(s);
                      reset();
                    }}
                  />
                  <span>
                    {timeRange(s.start_at, s.end_at)}
                    {' · '}
                    {!s.available
                      ? 'Đã kín'
                      : s.remaining === null
                        ? 'Còn trống'
                        : `Còn ${s.remaining} chỗ`}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <TextField
              label="Số khách đi cùng"
              type="number"
              min={0}
              inputMode="numeric"
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
            />
            <Button type="submit" disabled={busy || !slot || !unit}>
              {busy ? 'Đang gửi…' : 'Xác nhận đặt'}
            </Button>
          </div>
        </form>
      </DataRegion>
    </section>
  );
}
