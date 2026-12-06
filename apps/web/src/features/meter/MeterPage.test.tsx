import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MeterPage } from './MeterPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'TECH', scope: 'building' }] },
  get: vi.fn(),
  post: vi.fn(),
  ocr: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('./ocr/engine', () => ({ readMeterPhoto: mocked.ocr }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const period = {
  id: '7',
  code: '2026-11',
  cutoff_date: '2026-11-25',
  period_start: '2026-10-26',
  kind: 'regular',
  readings_state: 'open',
};
const meter = { id: '3', building_id: '1', unit_id: '5', kind: 'unit', serial_no: 'WM-A-0101' };
const reading = {
  id: '9',
  meter_id: '3',
  period_id: '7',
  value_m3_x1000: 120500,
  consumption_m3_x1000: 20500,
  reading_kind: 'period_close',
  measured_on: '2026-11-25',
  status: 'recorded',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.user = { id: '1', roles: [{ role_code: 'TECH', scope: 'building' }] };
  mocked.get.mockImplementation(async (path: string) => ({
    data: {
      items:
        path === '/billing-periods'
          ? [period]
          : path === '/meters'
            ? [meter]
            : path === '/meter-readings'
              ? [reading]
              : [],
      next_cursor: null,
    },
  }));
  mocked.post.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter>
      <MeterPage />
    </MemoryRouter>,
  );

describe('KY-05 meter readings', () => {
  it('does not fetch anything for a resident', () => {
    mocked.user = { id: '2', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
    show();
    expect(screen.getByText('Không có quyền xem chỉ số nước')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('lists readings with consumption and offers the second check to a technician', async () => {
    show();
    expect(await screen.findByText(/tiêu thụ 20[.,]5/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Kiểm lần hai' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/meter-readings/{id}/verify', {
        params: { path: { id: '9' } },
      }),
    );
  });

  it('blocks submit without a photo (FR-MTR-01)', async () => {
    show();
    await screen.findByText('Nhập chỉ số');
    fireEvent.change(await screen.findByLabelText('Đồng hồ'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Số đọc (m³)'), { target: { value: '120.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu chỉ số' }));
    expect(await screen.findByText('Vui lòng bổ sung ảnh trước khi gửi.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('shows a BQL head the meter code of a replacement without ungranted lists (QA-07)', async () => {
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    const replacement = {
      id: '4',
      meter_id: '3',
      meter_serial_no: 'WM-A-0101',
      meter_kind: 'unit',
      old_final_value_x1000: 1000,
      new_initial_value_x1000: 0,
      reason: 'Hỏng đồng hồ',
      status: 'pending',
    };
    mocked.get.mockImplementation(async (path: string) => ({
      data: {
        items:
          path === '/billing-periods'
            ? [period]
            : path === '/meter-replacements'
              ? [replacement]
              : [],
        next_cursor: null,
      },
    }));
    show();
    expect(await screen.findByText('Căn · WM-A-0101')).toBeTruthy();
    expect(screen.getByText('Vai trò của bạn không có quyền xem danh sách chỉ số.')).toBeTruthy();
    const paths = mocked.get.mock.calls.map((c) => c[0]);
    expect(paths).not.toContain('/meters');
    expect(paths).not.toContain('/meter-readings');
  });

  it('calls no list for a system admin and still offers to open a period (QA-01)', () => {
    mocked.user = { id: '4', roles: [{ role_code: 'SYSADMIN', scope: 'global' }] };
    show();
    expect(screen.getByText(/không có quyền xem danh sách kỳ/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở kỳ' })).toBeTruthy();
    expect(screen.queryByLabelText('Kỳ thanh toán')).toBeNull();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('shows the lock approval only to a BQL head', async () => {
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    mocked.get.mockImplementation(async (path: string) => ({
      data: {
        items: path === '/billing-periods' ? [{ ...period, readings_state: 'lock_requested' }] : [],
        next_cursor: null,
      },
    }));
    show();
    expect(await screen.findByRole('button', { name: 'Duyệt khóa chỉ số' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Đề nghị khóa chỉ số' })).toBeNull();
  });
});

describe('S19 OCR suggestion (FR-OCR-01/02)', () => {
  const enable = (enabled: boolean) => {
    const base = mocked.get.getMockImplementation() as (path: string) => Promise<unknown>;
    mocked.get.mockImplementation(async (path: string) =>
      path === '/meter-readings/ocr-status' ? { data: { enabled } } : base(path),
    );
    mocked.post.mockImplementation(async (path: string) => ({
      data: path === '/files' ? { id: '55' } : {},
    }));
    mocked.ocr.mockResolvedValue({ digits: '00123', confidence: 90 });
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
  };
  const attach = async (label: string) => {
    show();
    fireEvent.change(await screen.findByLabelText('Đồng hồ'), { target: { value: '3' } });
    const file = new File(['x'], 'm.jpg', { type: 'image/jpeg' });
    fireEvent.change(await screen.findByLabelText(label), { target: { files: [file] } });
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu chỉ số' }));
  const value = () => screen.getByLabelText('Số đọc (m³)') as HTMLInputElement;
  const saved = () => mocked.post.mock.calls.filter(([path]) => path === '/meter-readings');

  it('stays manual while the flag is off', async () => {
    enable(false);
    await attach('Ảnh đồng hồ (bắt buộc)');
    fireEvent.change(value(), { target: { value: '124' } });
    save();
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]![1].body.source).toBe('manual');
    expect(mocked.ocr).not.toHaveBeenCalled();
  });

  it('fills the number but saves nothing until the person confirms it', async () => {
    enable(true);
    await attach('Chụp/Tải ảnh đồng hồ (bắt buộc)');
    await waitFor(() => expect(value().value).toBe('123'));
    save();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Tôi đã đối chiếu số này với ảnh'));
    save();
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]![1].body).toMatchObject({ source: 'ocr', value_m3_x1000: 123000 });
  });

  it('saves an edited suggestion as a manual entry', async () => {
    enable(true);
    await attach('Chụp/Tải ảnh đồng hồ (bắt buộc)');
    await waitFor(() => expect(value().value).toBe('123'));
    fireEvent.change(value(), { target: { value: '128' } });
    save();
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]![1].body).toMatchObject({ source: 'manual', value_m3_x1000: 128000 });
  });

  it('keeps the confirmed number when a save fails and the OCR status cannot be read', async () => {
    enable(true);
    await attach('Chụp/Tải ảnh đồng hồ (bắt buộc)');
    await waitFor(() => expect(value().value).toBe('123'));
    mocked.get.mockRejectedValue(new Error('offline'));
    mocked.post.mockImplementation(async (path: string) => {
      if (path === '/files') return { data: { id: '55' } };
      throw new Error('offline');
    });
    fireEvent.click(screen.getByLabelText('Tôi đã đối chiếu số này với ảnh'));
    save();
    expect(await screen.findByText(/Chưa biết kết quả thao tác/)).toBeTruthy();
    expect(value().value).toBe('123');
    expect(screen.getByLabelText('Tôi đã đối chiếu số này với ảnh')).toBeTruthy();
  });

  it('falls back to typing when the engine fails', async () => {
    enable(true);
    mocked.ocr.mockRejectedValue(new Error('wasm'));
    await attach('Chụp/Tải ảnh đồng hồ (bắt buộc)');
    expect(await screen.findByText(/Không đọc được số từ ảnh/)).toBeTruthy();
    expect(value().value).toBe('');
  });
});
