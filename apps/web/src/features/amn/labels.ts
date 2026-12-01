import type { components } from '../../api/schema';
import { formatVietnamDate } from '../../ui';

export type Amenity = components['schemas']['AmenityDto'];
export type Booking = components['schemas']['BookingDto'];
export type Slot = components['schemas']['AvailabilitySlotDto'];

export const STATUS_LABEL: Record<Booking['status'], string> = {
  requested: 'Chờ duyệt',
  confirmed: 'Đã xác nhận',
  cancelled: 'Đã hủy',
  rejected: 'Bị từ chối',
  completed: 'Đã sử dụng',
  no_show: 'Không đến',
};
export const STATUS_TONE: Record<Booking['status'], 'neutral' | 'warning' | 'success' | 'danger'> =
  {
    requested: 'warning',
    confirmed: 'success',
    cancelled: 'neutral',
    rejected: 'danger',
    completed: 'neutral',
    no_show: 'danger',
  };

const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `18:00–19:00` in Vietnam time. */
export const timeRange = (start: string, end: string) =>
  `${time.format(new Date(start))}–${time.format(new Date(end))}`;

/** `20/10/2026, 18:00–19:00`. */
export const bookingTime = (b: { start_at: string; end_at: string }) =>
  `${formatVietnamDate(b.start_at)}, ${timeRange(b.start_at, b.end_at)}`;

/** Today in Vietnam as `YYYY-MM-DD` (UTC+7, no daylight saving). Display default only. */
export const vietnamToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

/** What the rule in force asks of a booking, in one line each. */
export function ruleNotes(rule: Amenity['rule']): string[] {
  if (!rule) return [];
  const notes: string[] = [];
  if (rule.quota_count !== null)
    notes.push(
      `Mỗi căn tối đa ${rule.quota_count} lượt mỗi ${rule.quota_period === 'week' ? 'tuần' : 'tháng'}.`,
    );
  if (rule.requires_approval) notes.push('Lượt đặt cần Hành chính duyệt.');
  if (rule.cancel_before_minutes)
    notes.push(`Hủy chậm nhất ${rule.cancel_before_minutes} phút trước giờ bắt đầu.`);
  if (rule.rules_text) notes.push(rule.rules_text);
  return notes;
}
