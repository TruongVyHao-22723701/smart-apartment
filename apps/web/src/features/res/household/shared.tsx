import type { components } from '../../../api/schema';
import { DataTable, StatusBadge, formatVietnamDate } from '../../../ui';

export type HouseholdRequest = components['schemas']['HouseholdRequestDto'];
export type HouseholdMember = components['schemas']['HouseholdMemberDto'];
export type HouseholdStatus = HouseholdRequest['status'];

export const STATUS_LABEL: Record<HouseholdStatus, string> = {
  submitted: 'Chờ CSKH kiểm',
  verified: 'Chờ BQL duyệt',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối / trả lại',
};
export const STATUS_TONE: Record<HouseholdStatus, 'neutral' | 'warning' | 'success' | 'danger'> = {
  submitted: 'warning',
  verified: 'warning',
  approved: 'success',
  rejected: 'danger',
};
export const RELATION_LABEL: Record<string, string> = {
  self: 'Chủ hộ',
  spouse: 'Vợ/chồng',
  child: 'Con',
  parent: 'Cha/mẹ',
  sibling: 'Anh/chị/em',
  relative: 'Người thân',
  tenant: 'Người thuê',
  other: 'Khác',
};
export const GENDER_LABEL: Record<string, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };
export const REGISTRATION_LABEL: Record<string, string> = {
  permanent: 'Thường trú',
  temporary: 'Tạm trú',
};

/** Pure business dates (`yyyy-mm-dd`) are shown as dd/mm/yyyy without a time zone shift. */
export const showDate = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');

export function StatusPill({ status }: { status: HouseholdStatus }) {
  return <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusBadge>;
}

/** One request: heading facts, the reason when refused, and the member table. */
export function RequestSummary({
  request,
  imageLinks = false,
}: {
  request: HouseholdRequest;
  /** Staff only: the API sends file ids to CSKH/BQL, never to residents. */
  imageLinks?: boolean;
}) {
  return (
    <div className="space-y-3">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted">Căn</dt>
          <dd>{request.unit_code}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Gửi lúc</dt>
          <dd>{formatVietnamDate(request.created_at, true)}</dd>
        </div>
        {request.verified_at && (
          <div>
            <dt className="text-sm text-muted">CSKH kiểm lúc</dt>
            <dd>{formatVietnamDate(request.verified_at, true)}</dd>
          </div>
        )}
        {request.decided_at && (
          <div>
            <dt className="text-sm text-muted">Quyết định lúc</dt>
            <dd>{formatVietnamDate(request.decided_at, true)}</dd>
          </div>
        )}
      </dl>
      {request.reject_reason && (
        <p role="note" className="rounded-control bg-danger-soft p-3 text-danger-text">
          Lý do: {request.reject_reason}
        </p>
      )}
      <DataTable<HouseholdMember>
        caption={`Thành viên hồ sơ #${request.id}`}
        rows={request.members}
        rowKey={(m) => m.id}
        columns={[
          { key: 'name', header: 'Họ tên', render: (m) => m.full_name },
          {
            key: 'rel',
            header: 'Quan hệ',
            render: (m) => RELATION_LABEL[m.relation] ?? m.relation,
          },
          {
            key: 'dob',
            header: 'Ngày sinh / giới tính',
            render: (m) => `${showDate(m.birth_date)} · ${GENDER_LABEL[m.gender] ?? m.gender}`,
          },
          { key: 'nid', header: 'Số định danh', render: (m) => m.national_id_masked },
          { key: 'home', header: 'Quê quán', render: (m) => m.hometown },
          {
            key: 'reg',
            header: 'Cư trú',
            render: (m) =>
              `${REGISTRATION_LABEL[m.registration_type] ?? m.registration_type}: ${showDate(m.valid_from)} – ${showDate(m.valid_to)}`,
          },
          {
            key: 'img',
            header: 'Ảnh CCCD',
            render: (m) =>
              imageLinks && m.id_front_file_id && m.id_back_file_id ? (
                <span className="flex gap-3">
                  <a
                    className="underline"
                    href={`/api/v1/files/${m.id_front_file_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Mặt trước
                  </a>
                  <a
                    className="underline"
                    href={`/api/v1/files/${m.id_back_file_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Mặt sau
                  </a>
                </span>
              ) : m.id_images_deleted_at ? (
                'Ảnh đã xóa theo thời hạn lưu'
              ) : m.has_id_images ? (
                'Đã đính kèm'
              ) : (
                'Không có'
              ),
          },
        ]}
      />
    </div>
  );
}
