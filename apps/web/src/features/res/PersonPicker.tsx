import { useEffect, useRef, useState } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField, TextField } from '../../ui';
import type { Person, useResApi } from './shared';

type Client = ReturnType<typeof useResApi>;

/**
 * Finds a person by name for a new relation (QA-08), through `GET /persons?q=`: the same search and
 * the same scope as the "Cá nhân" tab. The code stays editable and is what the form sends.
 */
export function PersonPicker({
  api,
  disabled,
  onChange,
}: {
  api: Client;
  disabled?: boolean;
  /** Told the code now in the field (picked or typed), so the form can warn about existing relations. */
  onChange?: (personId: string) => void;
}) {
  const [q, setQ] = useState('');
  const [id, setId] = useState('');
  // True while the code came from a search result, not from the keyboard.
  const [picked, setPicked] = useState(false);
  const typed = useRef('');
  const [found, setFound] = useState<{ rows: Person[]; more: boolean }>();
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => onChange?.(id), [id, onChange]);

  async function search() {
    const text = q.trim();
    if (!text || searching) return;
    setSearching(true);
    setProblem(null);
    setFound(undefined);
    // A code picked from an earlier search must not be sent for the person now being looked for.
    setId('');
    setPicked(false);
    const asked = typed.current;
    try {
      const { data } = await api.GET('/persons', { params: { query: { q: text } } });
      if (!data) throw new Error('Missing people');
      // The text changed while waiting: these results answer another name.
      if (typed.current === asked) setFound({ rows: data.items, more: data.next_cursor !== null });
    } catch (error) {
      if (typed.current === asked) setProblem(problemOf(error, 'GET'));
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="Tìm cá nhân theo họ tên"
          value={q}
          maxLength={100}
          disabled={disabled}
          onChange={(e) => {
            typed.current = e.target.value;
            setQ(e.target.value);
            // Another name: drop the old results and the code picked from them. A typed code stays.
            setFound(undefined);
            setProblem(null);
            if (picked) {
              setId('');
              setPicked(false);
            }
          }}
          onKeyDown={(e) => {
            // Enter searches; it must not submit the relation form around it.
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void search();
          }}
        />
        <Button
          variant="secondary"
          disabled={disabled || searching || !q.trim()}
          onClick={() => void search()}
        >
          {searching ? 'Đang tìm…' : 'Tìm cá nhân'}
        </Button>
      </div>
      <ProblemNotice problem={problem} />
      {found && found.rows.length === 0 && <p role="status">Không tìm thấy cá nhân phù hợp.</p>}
      {found && found.rows.length > 0 && (
        <SelectField
          label="Chọn cá nhân"
          value={found.rows.some((p) => p.id === id) ? id : ''}
          hint={found.more ? 'Còn kết quả khác: gõ họ tên cụ thể hơn.' : undefined}
          disabled={disabled}
          onChange={(e) => {
            setId(e.target.value);
            setPicked(e.target.value !== '');
          }}
        >
          <option value="">Chọn trong kết quả</option>
          {found.rows.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name} · #{p.id}
            </option>
          ))}
        </SelectField>
      )}
      <TextField
        label="Mã cá nhân"
        name="person_id"
        required
        pattern="[0-9]{1,18}"
        value={id}
        onChange={(e) => {
          setId(e.target.value);
          setPicked(false);
        }}
        disabled={disabled}
      />
    </div>
  );
}
