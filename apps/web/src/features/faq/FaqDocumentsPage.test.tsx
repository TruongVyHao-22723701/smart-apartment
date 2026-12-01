import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapProblem } from '../../app/problems';
import { FaqDocumentsPage } from './FaqDocumentsPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string, building_id: string | null = '1', id = '9') => {
  mocked.user = {
    id,
    roles: [{ role_code, scope: building_id ? 'building' : 'global', building_id, unit_id: null }],
  };
};
const version = (over: Record<string, unknown> = {}) => ({
  document_id: '4',
  version_id: '12',
  code: 'NQ-01',
  title: 'Nội quy chung',
  owner_user_id: '5',
  scope_building_id: '1',
  version_no: 1,
  body: '## Giờ yên tĩnh\nTừ 22 giờ đến 6 giờ. <img src=x onerror=alert(1)>',
  status: 'draft',
  effective_from: '2026-12-01',
  effective_to: null,
  approved_by: null,
  ...over,
});
const buildings = [
  { id: '1', name: 'Tòa A' },
  { id: '2', name: 'Tòa B' },
];
const serve = (items: unknown[], next_cursor: string | null = null) =>
  mocked.get.mockImplementation(async (path: string) => ({
    data: path === '/buildings' ? { items: buildings } : { items, next_cursor },
  }));
const show = () =>
  render(
    <MemoryRouter>
      <FaqDocumentsPage />
    </MemoryRouter>,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const refused = (status: number, code: string, detail: string) =>
  mapProblem(status, { code, detail, request_id: 'req_synthetic' });
const sentKey = (call: number) =>
  (mocked.post.mock.calls[call]![1] as { params: { header: Record<string, string> } }).params
    .header['idempotency-key'];

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(cleanup);

describe('HC-16 FAQ documents (QA-30)', () => {
  it('lists versions with owner, validity and status; HC has no approve action', async () => {
    as('ADMIN_CSKH');
    serve([
      version(),
      version({
        version_id: '13',
        code: 'NQ-02',
        owner_user_id: '9',
        status: 'expired',
        effective_to: '2026-12-31',
      }),
    ]);
    show();
    expect(await screen.findByText('NQ-01 · Phiên bản 1 · Tòa A')).toBeTruthy();
    expect(screen.getByText('Chờ BQL duyệt')).toBeTruthy();
    expect(screen.getByText('Hết hiệu lực')).toBeTruthy();
    expect(screen.getByText('Tài khoản #5')).toBeTruthy();
    expect(screen.getByText('Bạn')).toBeTruthy();
    expect(screen.getByText('Từ 01/12/2026')).toBeTruthy();
    expect(screen.getByText('01/12/2026 – 31/12/2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Xem và duyệt/ })).toBeNull();
    press('Xem NQ-01 phiên bản 1');
    expect(screen.getByRole('region', { name: 'Nội dung tài liệu' }).textContent).toContain(
      '<img src=x onerror=alert(1)>',
    );
    expect(document.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Duyệt phiên bản này' })).toBeNull();
  });

  it('building-scoped HC writes a new document for their building only', async () => {
    as('ADMIN_CSKH');
    serve([]);
    mocked.post.mockResolvedValue({ data: version({ owner_user_id: '9' }) });
    show();
    await screen.findByText('Chưa có tài liệu nào trong phạm vi của bạn.');
    press('Soạn tài liệu');
    await screen.findByRole('option', { name: 'Tòa A' });
    expect(screen.queryByRole('option', { name: 'Toàn dự án' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Tòa B' })).toBeNull();
    type('Mã tài liệu', 'NQ-01');
    type('Tiêu đề', 'Nội quy chung');
    type('Nội dung', '## Giờ yên tĩnh\nTừ 22 giờ đến 6 giờ.');
    type('Hiệu lực từ', '2026-12-01');
    press('Lưu và gửi duyệt');
    expect(
      await screen.findByText('Đã lưu NQ-01 phiên bản 1, đang chờ Trưởng/phó BQL duyệt.'),
    ).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/kb/documents', {
      body: {
        code: 'NQ-01',
        title: 'Nội quy chung',
        scope_building_id: '1',
        body: '## Giờ yên tĩnh\nTừ 22 giờ đến 6 giờ.',
        effective_from: '2026-12-01',
      },
      params: { header: { 'idempotency-key': expect.any(String) } },
    });
    expect(screen.getByText('NQ-01 · Phiên bản 1 · Tòa A')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('project-wide HC must choose a scope; the project choice sends no building', async () => {
    as('ADMIN_CSKH', null);
    serve([]);
    mocked.post.mockResolvedValue({ data: version({ scope_building_id: null }) });
    show();
    await screen.findByText('Chưa có tài liệu nào trong phạm vi của bạn.');
    press('Soạn tài liệu');
    await screen.findByRole('option', { name: 'Tòa B' });
    type('Mã tài liệu', 'FAQ_1');
    type('Tiêu đề', 'Câu hỏi chung');
    type('Nội dung', 'Nội dung');
    type('Hiệu lực từ', '2026-12-01');
    press('Lưu và gửi duyệt');
    expect(mocked.post).not.toHaveBeenCalled();
    type('Phạm vi', 'project');
    type('Hiệu lực đến (không bắt buộc)', '2027-01-01');
    press('Lưu và gửi duyệt');
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const { body } = mocked.post.mock.calls[0]![1] as { body: Record<string, unknown> };
    expect(body).not.toHaveProperty('scope_building_id');
    expect(body.effective_to).toBe('2027-01-01');
  });

  it('a new version keeps code, title and scope; a retry reuses the idempotency key', async () => {
    as('ADMIN_CSKH', null);
    serve([version({ status: 'approved' })]);
    mocked.post
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue({ data: version({ version_id: '14', version_no: 2 }) });
    show();
    await screen.findByText('Đã duyệt');
    press('Soạn phiên bản mới từ NQ-01 phiên bản 1');
    expect(screen.queryByLabelText('Mã tài liệu')).toBeNull();
    expect((screen.getByLabelText('Nội dung') as HTMLTextAreaElement).value).toContain('22 giờ');
    type('Nội dung', 'Từ 23 giờ.');
    type('Hiệu lực từ', '2026-12-02');
    press('Lưu và gửi duyệt');
    const dialog = screen.getByRole('dialog');
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Chưa biết kết quả thao tác',
    );
    press('Lưu và gửi duyệt');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocked.post.mock.calls[1]![1]).toMatchObject({
      body: {
        document_id: '4',
        code: 'NQ-01',
        title: 'Nội quy chung',
        scope_building_id: '1',
        body: 'Từ 23 giờ.',
        effective_from: '2026-12-02',
      },
    });
    expect(sentKey(1)).toBe(sentKey(0));
    expect(screen.getByText('NQ-01 · Phiên bản 2 · Tòa A')).toBeTruthy();
  });

  it('BQL reads a draft, then approves exactly that version', async () => {
    as('BQL_HEAD');
    serve([version()]);
    mocked.post.mockResolvedValue({ data: version({ status: 'approved', approved_by: '9' }) });
    show();
    await screen.findByText('Chờ BQL duyệt');
    expect(screen.queryByRole('button', { name: 'Soạn tài liệu' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Soạn phiên bản mới/ })).toBeNull();
    press('Xem và duyệt NQ-01 phiên bản 1');
    press('Duyệt phiên bản này');
    expect(await screen.findByText('Đã duyệt NQ-01 phiên bản 1.')).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/kb/documents/{id}/approve', {
      params: { path: { id: '4' }, header: { 'idempotency-key': expect.any(String) } },
      body: { version_id: '12' },
    });
    expect(screen.getByText('Đã duyệt')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('building-scoped BQL cannot approve a project-wide document', async () => {
    as('BQL_HEAD');
    serve([version({ scope_building_id: null })]);
    show();
    expect(await screen.findByRole('button', { name: 'Xem NQ-01 phiên bản 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Xem và duyệt/ })).toBeNull();
  });

  it('leaves maker-checker to the server and locks the button once it refuses', async () => {
    // Even the owner may try: separation of duties is a server setting.
    as('BQL_HEAD', '1', '5');
    serve([version()]);
    mocked.post.mockRejectedValue(
      refused(403, 'SEPARATION_OF_DUTIES', 'Người duyệt phải khác người đề nghị'),
    );
    show();
    await screen.findByText('NQ-01 · Phiên bản 1 · Tòa A');
    const approve = () =>
      screen.getByRole('button', { name: 'Duyệt phiên bản này' }) as HTMLButtonElement;
    press('Xem và duyệt NQ-01 phiên bản 1');
    expect(approve().disabled).toBe(false);
    fireEvent.click(approve());
    expect(await screen.findByText('Người duyệt phải khác người đề nghị')).toBeTruthy();
    expect(approve().disabled).toBe(true);
    expect(screen.getByText('Bạn là người lập, cần người khác duyệt.')).toBeTruthy();
  });

  it('reloads the list when the version changed under the approver', async () => {
    as('BQL_HEAD');
    serve([version()]);
    mocked.post.mockImplementation(async () => {
      serve([version({ status: 'approved' })]);
      throw refused(409, 'CONFLICT', 'Tài liệu hoặc phiên bản không phù hợp');
    });
    show();
    await screen.findByText('Chờ BQL duyệt');
    press('Xem và duyệt NQ-01 phiên bản 1');
    press('Duyệt phiên bản này');
    expect(await screen.findByText('Đã duyệt')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain(
      'Tài liệu hoặc phiên bản không phù hợp',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers a reload when refreshing a complete list fails', async () => {
    as('BQL_HEAD');
    serve([version()]);
    mocked.post.mockImplementation(async () => {
      mocked.get.mockRejectedValue(new TypeError('offline'));
      throw refused(409, 'APPROVAL_NOT_PENDING', 'Yêu cầu duyệt đã được xử lý');
    });
    show();
    await screen.findByText('Chờ BQL duyệt');
    press('Xem và duyệt NQ-01 phiên bản 1');
    press('Duyệt phiên bản này');
    const retry = await screen.findByRole('button', { name: 'Tải lại danh sách' });
    serve([version({ status: 'approved' })]);
    fireEvent.click(retry);
    expect(await screen.findByText('Đã duyệt')).toBeTruthy();
  });

  it('shows a load error with retry, then loads further pages by cursor', async () => {
    as('ADMIN_CSKH');
    mocked.get.mockRejectedValue(new TypeError('offline'));
    show();
    await screen.findByText('Không kết nối được máy chủ. Vui lòng kiểm tra kết nối.');
    serve([version()], '12');
    press('Thử lại');
    // The building list failed too, so the building is shown by its number.
    await screen.findByText('NQ-01 · Phiên bản 1 · Tòa #1');
    serve([version({ version_id: '13', code: 'NQ-02' })]);
    press('Tải thêm');
    await screen.findByText('Đã hiển thị hết danh sách.');
    expect(mocked.get).toHaveBeenLastCalledWith(
      '/kb/documents',
      expect.objectContaining({ params: { query: { after: '12' } } }),
    );
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });
});
