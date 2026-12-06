import type { components } from '../../api/schema';

export type Ticket = components['schemas']['TicketDto'];
export type TicketDetailData = components['schemas']['TicketDetailDto'];
export type TicketStatus = Ticket['status'];

export const STATUS_LABEL: Record<TicketStatus, string> = {
  new: 'Mới',
  triaged: 'Đã tiếp nhận',
  assigned: 'Đã phân công',
  in_progress: 'Đang xử lý',
  waiting_material: 'Chờ vật tư',
  pending_confirm: 'Chờ xác nhận',
  closed: 'Đóng',
  reopened: 'Mở lại',
};

export const STATUS_TONE: Record<TicketStatus, 'neutral' | 'warning' | 'success' | 'danger'> = {
  new: 'warning',
  triaged: 'neutral',
  assigned: 'neutral',
  in_progress: 'neutral',
  waiting_material: 'warning',
  pending_confirm: 'warning',
  closed: 'success',
  reopened: 'danger',
};

export const SCOPE_LABEL: Record<string, string> = {
  internal: 'Thuộc BQL (nội bộ)',
  warranty: 'Bảo hành chủ đầu tư',
  common: 'Khu vực chung',
  outside: 'Ngoài phạm vi BQL',
};

export const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Khẩn cấp',
  high: 'Cao',
  normal: 'Bình thường',
};

export const WO_LABEL: Record<string, string> = {
  assigned: 'Đã giao',
  in_progress: 'Đang làm',
  submitted: 'Đã báo hoàn tất',
  confirmed: 'Đã xác nhận',
};

export const MAX_PHOTO = 5 * 1024 * 1024;

export type TicketAiSuggestions = components['schemas']['TicketAiSuggestionsDto'];
export type CategoryPreview = components['schemas']['CategoryPreviewDto'];
export type TicketSemanticTriage = components['schemas']['TicketTriageDto'];

/** A1 category placeholders (DS-6 list, PROPOSAL until BQL fixes the real one); an unknown code shows as is. */
export const CATEGORY_LABEL: Record<string, string> = {
  electric: 'Điện',
  water: 'Nước',
  elevator: 'Thang máy',
  security: 'An ninh',
  cleaning: 'Vệ sinh',
  noise: 'Tiếng ồn',
  parking: 'Bãi xe',
  facility: 'Tiện ích chung',
  other: 'Khác',
};

export const TEAM_LABEL: Record<string, string> = {
  TECH: 'Đội kỹ thuật',
  GUARD: 'Đội bảo vệ',
  ADMIN_CSKH: 'Hành chính - CSKH',
};
