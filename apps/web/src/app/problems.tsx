import { useEffect, useRef } from 'react';

export interface UiProblem {
  message: string;
  requestId?: string;
  fields?: { field: string; code: string }[];
  retryConnection?: boolean;
}

export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly problem: UiProblem,
  ) {
    super(problem.message);
  }
}

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này',
  NOT_FOUND: 'Không tìm thấy',
  PASSWORD_CHANGE_REQUIRED: 'Bạn phải đổi mật khẩu trước khi tiếp tục.',
  CSRF_INVALID: 'Phiên bảo vệ chưa hợp lệ. Vui lòng đăng nhập lại.',
  SEPARATION_OF_DUTIES: 'Bạn là người lập, cần người khác duyệt',
  AI_STOPPED: 'Trợ lý AI đang tạm dừng',
  STATE_CONFLICT: 'Trạng thái đã thay đổi. Vui lòng tải lại.',
  PERIOD_LOCKED: 'Kỳ đã khóa chỉ số — dùng đề nghị đính chính',
  VERSION_MISMATCH: 'Người khác vừa sửa. Vui lòng tải lại.',
  PHOTO_REQUIRED: 'Vui lòng bổ sung ảnh trước khi gửi.',
  QUOTA_EXCEEDED: 'Đã hết lượt đặt trong kỳ',
  REASON_REQUIRED: 'Vui lòng nhập lý do.',
  REFERENCE_REQUIRED: 'Vui lòng nhập số tham chiếu.',
  NOT_APPROVED: 'Chưa được phê duyệt',
  IDEMPOTENCY_MISMATCH: 'Vui lòng xem lại nội dung trước khi gửi lại.',
  RATE_LIMITED: 'Thao tác quá nhanh. Vui lòng chờ rồi thử lại.',
  SLOT_TAKEN: 'Khung giờ vừa được đặt, chọn khung khác',
  CAPACITY_FULL: 'Khung giờ vừa được đặt, chọn khung khác',
  PAYMENT_DUPLICATE_WARNING: 'Có giao dịch nghi trùng. Vui lòng kiểm tra trước khi xác nhận.',
  PASS_NO_USES: 'QR đã hết lượt sử dụng.',
  AREA_MISSING: 'Có căn thiếu diện tích hoặc loại diện tích. Vui lòng bổ sung hồ sơ.',
  RESIDENCY_AMBIGUOUS: 'Bạn đang có hai quan hệ cư trú với căn này, chọn một',
  EVIDENCE_REQUIRED: 'Vui lòng bổ sung chứng từ hoặc chứng cứ.',
  BATCH_NOT_APPROVED: 'Lô chưa được duyệt hoặc nội dung đã thay đổi.',
};

/** Only business 4xx may display server text; never echo internal 5xx details. */
export function mapProblem(status: number, raw: unknown, method = 'POST'): ApiProblem {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const code = typeof data.code === 'string' ? data.code : '';
  const read = method === 'GET' || method === 'HEAD';
  const serverText =
    typeof data.detail === 'string' && data.detail.trim()
      ? data.detail
      : typeof data.title === 'string' && data.title.trim()
        ? data.title
        : undefined;
  let message = MESSAGES[code];
  if (status >= 500)
    message = read
      ? 'Hệ thống gặp sự cố. Vui lòng thử lại.'
      : 'Hệ thống gặp sự cố, chưa rõ thao tác đã được ghi hay chưa';
  else if (status === 401) message = 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.';
  else if (status === 404) message = MESSAGES.NOT_FOUND;
  else if (status >= 400 && status < 500) {
    message = serverText ?? message;
    if (!message && status === 405)
      message = 'Thao tác này không được hỗ trợ. Vui lòng liên hệ ban quản lý.';
    if (!message && status === 403) message = MESSAGES.FORBIDDEN;
    if (!message && (status === 400 || status === 422))
      message = 'Vui lòng kiểm tra thông tin đã nhập.';
  }
  return new ApiProblem(status, code, {
    message: message ?? 'Không thể hoàn tất thao tác. Vui lòng thử lại.',
    requestId: typeof data.request_id === 'string' ? data.request_id : undefined,
    retryConnection: read && status >= 500,
    fields: Array.isArray(data.errors)
      ? data.errors.filter((e): e is { field: string; code: string } =>
          Boolean(e && typeof e.field === 'string' && typeof e.code === 'string'),
        )
      : undefined,
  });
}

export function problemOf(error: unknown, method = 'POST'): UiProblem {
  return error instanceof ApiProblem
    ? error.problem
    : {
        message:
          method === 'GET' || method === 'HEAD'
            ? 'Không kết nối được máy chủ. Vui lòng kiểm tra kết nối.'
            : 'Không kết nối được máy chủ. Chưa biết kết quả thao tác; vui lòng kiểm tra kết nối.',
        retryConnection: method === 'GET' || method === 'HEAD',
      };
}

export function ProblemNotice({ problem }: { problem: UiProblem | null }) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problem) notice.current?.focus();
  }, [problem]);
  if (!problem) return null;
  return (
    <div
      ref={notice}
      tabIndex={-1}
      role="alert"
      className="rounded-control border border-danger/40 bg-danger-soft p-4 text-danger-text"
    >
      <p>{problem.message}</p>
      {problem.requestId && <p className="mt-2 text-sm">Mã hỗ trợ: {problem.requestId}</p>}
    </div>
  );
}
