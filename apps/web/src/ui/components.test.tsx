import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { Button, SelectField, TextField } from './controls';
import { DataRegion, DataTable, LoadMore } from './data';
import { ReasonDialog } from './dialog';
import { ImagePicker } from './ImagePicker';
import { ChipGroup, QuantityField, SuggestField, joinChoices, recent } from './suggest';
import { TabPanel, Tabs } from './Tabs';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => {
  // jsdom does not implement native dialog focus/inert behaviour; browser QA covers it.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
    this.querySelector('textarea')?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

describe('shared controls', () => {
  it('links labels, errors and hints, preserves native keyboard/focus controls', () => {
    render(
      <>
        <TextField label="Tiêu đề" hint="Mô tả ngắn" error="Bắt buộc" />
        <SelectField label="Tòa">
          <option>A</option>
        </SelectField>
      </>,
    );
    const input = screen.getByLabelText('Tiêu đề');
    input.focus();
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    for (const id of input.getAttribute('aria-describedby')!.split(' '))
      expect(document.getElementById(id)).not.toBeNull();
    expect(screen.getByLabelText('Tòa').tagName).toBe('SELECT');
  });
  it('blocks blank reasons, trims accepted text, closes by Escape and restores focus', () => {
    const confirm = vi.fn();
    function Example() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Mở</Button>
          <ReasonDialog
            open={open}
            title="Xác nhận"
            onClose={() => setOpen(false)}
            onConfirm={confirm}
          />
        </>
      );
    }
    render(<Example />);
    const trigger = screen.getByText('Mở');
    trigger.focus();
    fireEvent.click(trigger);
    const input = screen.getByLabelText('Lý do (bắt buộc)');
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('Xác nhận', { selector: 'button' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(input);
    fireEvent.click(screen.getByText('Xác nhận', { selector: 'button' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(input, { target: { value: '  Sai dữ liệu mẫu  ' } });
    fireEvent.click(screen.getByText('Xác nhận', { selector: 'button' }));
    expect(confirm).toHaveBeenCalledWith('Sai dữ liệu mẫu');
    fireEvent.click(screen.getByText('Xác nhận', { selector: 'button' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true, bubbles: true }));
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect((screen.getByLabelText('Lý do (bắt buộc)') as HTMLTextAreaElement).value).toBe('');
  });
  it('locks confirmation and cancellation during a pending write', () => {
    const close = vi.fn();
    const confirm = vi.fn();
    render(<ReasonDialog open title="Đang gửi" pending onClose={close} onConfirm={confirm} />);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    expect((screen.getByText('Đang gửi…') as HTMLButtonElement).disabled).toBe(true);
  });
  it('renders loading, empty, error and ready states and forwards exact cursors', () => {
    const retry = vi.fn();
    const load = vi.fn();
    const { rerender } = render(<DataRegion state={{ kind: 'loading' }} />);
    expect(screen.getByRole('status').textContent).toContain('Đang tải');
    rerender(<DataRegion state={{ kind: 'empty', message: 'Chưa có dữ liệu' }} />);
    expect(screen.getByText('Chưa có dữ liệu')).toBeTruthy();
    rerender(<DataRegion state={{ kind: 'error', message: 'Lỗi kết nối', onRetry: retry }} />);
    fireEvent.click(screen.getByText('Thử lại'));
    expect(retry).toHaveBeenCalledOnce();
    rerender(
      <DataRegion state={{ kind: 'ready' }}>
        <DataTable
          caption="Bảng mẫu"
          rows={[{ id: 'a' }]}
          rowKey={(r) => r.id}
          columns={[{ key: 'id', header: 'Mã', render: (r) => r.id }]}
        />
        <LoadMore nextCursor="opaque-cursor" onLoad={load} />
      </DataRegion>,
    );
    expect(screen.getByRole('columnheader').getAttribute('scope')).toBe('col');
    fireEvent.click(screen.getByText('Tải thêm'));
    expect(load).toHaveBeenCalledWith('opaque-cursor');
    rerender(<LoadMore nextCursor="opaque-cursor" onLoad={load} loading />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    rerender(<LoadMore nextCursor={null} onLoad={load} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('rejects unsupported, oversized and empty images, releases preview URLs', () => {
    const change = vi.fn();
    const create = vi.fn(() => 'blob:synthetic-preview');
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = revoke;
      },
    );
    const { unmount } = render(<ImagePicker label="Ảnh" maxBytes={4} onChange={change} />);
    const input = screen.getByLabelText('Ảnh');
    for (const file of [
      new File(['x'], 'bad.svg', { type: 'image/svg+xml' }),
      new File(['12345'], 'large.png', { type: 'image/png' }),
      new File([], 'empty.png', { type: 'image/png' }),
    ]) {
      fireEvent.change(input, { target: { files: [file] } });
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(change).toHaveBeenLastCalledWith(null);
    }
    const file = new File(['123'], 'ok.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(change).toHaveBeenLastCalledWith(file);
    expect(screen.getByAltText('Ảnh đã chọn, chưa tải lên')).toBeTruthy();
    fireEvent.click(screen.getByText('Bỏ ảnh'));
    expect(revoke).toHaveBeenCalledWith('blob:synthetic-preview');
    fireEvent.change(screen.getByLabelText('Ảnh'), { target: { files: [file] } });
    unmount();
    expect(revoke).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});

describe('less typing helpers', () => {
  it('recent keeps distinct non-empty values in order, at most the limit', () => {
    expect(recent([' A ', null, 'B', 'A', undefined, 'C', 'D'], 3)).toEqual(['A', 'B', 'C']);
  });

  it('joins chosen chips with the free text', () => {
    expect(joinChoices(['Đồ nội thất', 'Thùng carton'], ' tủ lạnh ')).toBe(
      'Đồ nội thất, Thùng carton; tủ lạnh',
    );
    expect(joinChoices([], 'chỉ ghi chú')).toBe('chỉ ghi chú');
    expect(joinChoices(['Thùng carton'], '')).toBe('Thùng carton');
  });

  it('SuggestField fills from a chip, clears on a second tap and stays free text', () => {
    function Example() {
      const [v, setV] = useState('');
      return (
        <SuggestField
          label="Biển số"
          value={v}
          onValueChange={setV}
          suggestions={['59A-123.45', '51F-678.90']}
        />
      );
    }
    render(<Example />);
    const input = screen.getByLabelText('Biển số') as HTMLInputElement;
    expect(input.getAttribute('list')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '51F-678.90' }));
    expect(input.value).toBe('51F-678.90');
    expect(screen.getByRole('button', { name: '51F-678.90' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: '51F-678.90' }));
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '30H-111.22' } });
    expect(input.value).toBe('30H-111.22');
  });

  it('SuggestField shows no chips and no list without suggestions', () => {
    render(<SuggestField label="Hãng" value="" onValueChange={() => undefined} suggestions={[]} />);
    expect(screen.getByLabelText('Hãng').getAttribute('list')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('ChipGroup toggles several choices', () => {
    function Example() {
      const [v, setV] = useState<string[]>([]);
      return (
        <>
          <ChipGroup legend="Đồ" options={['A', 'B', 'C']} value={v} onChange={setV} />
          <output>{v.join('|')}</output>
        </>
      );
    }
    render(<Example />);
    const group = screen.getByRole('group', { name: 'Đồ' });
    fireEvent.click(within(group).getByRole('button', { name: 'B' }));
    fireEvent.click(within(group).getByRole('button', { name: 'A' }));
    expect(screen.getByRole('status').textContent).toBe('B|A');
    fireEvent.click(within(group).getByRole('button', { name: 'B' }));
    expect(screen.getByRole('status').textContent).toBe('A');
  });

  it('QuantityField steps from empty to min, clears below min, caps at max, takes a preset', () => {
    function Example() {
      const [v, setV] = useState('');
      return (
        <QuantityField
          label="Số người"
          min={1}
          max={3}
          presets={[2]}
          value={v}
          onValueChange={setV}
        />
      );
    }
    render(<Example />);
    const input = screen.getByLabelText('Số người') as HTMLInputElement;
    const minus = screen.getByRole('button', { name: 'Giảm: Số người' }) as HTMLButtonElement;
    const plus = screen.getByRole('button', { name: 'Tăng: Số người' }) as HTMLButtonElement;
    expect(minus.disabled).toBe(true);
    fireEvent.click(plus);
    expect(input.value).toBe('1');
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(input.value).toBe('3');
    expect(plus.disabled).toBe(true);
    fireEvent.click(minus);
    expect(input.value).toBe('2');
    fireEvent.click(minus);
    fireEvent.click(minus);
    expect(input.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(input.value).toBe('2');
  });
});

describe('Tabs', () => {
  function Demo() {
    const [tab, setTab] = useState('a');
    const tabs = [
      { id: 'a', label: 'Tổng quan' },
      { id: 'b', label: 'Từng căn' },
      { id: 'c', label: 'Xu hướng' },
    ];
    return (
      <>
        <Tabs prefix="t" label="Các phần" tabs={tabs} value={tab} onChange={setTab} />
        <TabPanel prefix="t" id={tab}>
          Nội dung {tab}
        </TabPanel>
      </>
    );
  }

  it('marks the chosen tab, links it to its panel and moves with the arrow keys', () => {
    render(<Demo />);
    const list = screen.getByRole('tablist', { name: 'Các phần' });
    const [a, b, c] = screen.getAllByRole('tab');
    expect(a?.getAttribute('aria-selected')).toBe('true');
    expect(a?.tabIndex).toBe(0);
    expect(b?.tabIndex).toBe(-1);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(a?.id);
    expect(a?.getAttribute('aria-controls')).toBe(screen.getByRole('tabpanel').id);
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(b?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(b);
    expect(screen.getByRole('tabpanel').textContent).toBe('Nội dung b');
    fireEvent.keyDown(list, { key: 'End' });
    expect(c?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(a?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(c?.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(b!);
    expect(screen.getByRole('tabpanel').textContent).toBe('Nội dung b');
  });
});
