import type { components } from '../../api/schema';

export type Batch = components['schemas']['BatchDto'];
export type Notice = components['schemas']['NoticeDto'];
export type NoticeSummary = components['schemas']['NoticeSummaryDto'];

export const BATCH_STATUS: Record<Batch['status'], string> = {
  draft: 'Dự thảo',
  pending_review: 'Chờ kiểm và duyệt',
  pending_bqt: 'Chờ Ban quản trị duyệt',
  approved: 'Đã duyệt, chờ phát hành',
  issued: 'Đã phát hành',
  cancelled: 'Đã hủy',
};
export const NOTICE_STATUS: Record<NoticeSummary['status'], string> = {
  draft: 'Dự thảo',
  pending_review: 'Chờ duyệt',
  pending_bqt: 'Chờ Ban quản trị',
  approved: 'Đã duyệt, chờ phát hành',
  issued: 'Đã phát hành',
  replaced: 'Đã được thay thế',
  cancelled: 'Đã hủy',
};
/** FR-FEE-11: shown on every notice screen even if the server label were missing. */
export const NOTICE_LABEL = 'không phải hóa đơn thuế';
