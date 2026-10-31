const money = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});
const date = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatVnd(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError('Số tiền không hợp lệ');
  return money.format(value);
}

/** Instants must carry Z or an explicit offset; never depend on the device timezone. */
export function formatVietnamDate(value: string | number | Date, withTime = false): string {
  if (typeof value === 'string' && !/(Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw new RangeError('Thời điểm cần múi giờ tường minh');
  }
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) throw new RangeError('Thời điểm không hợp lệ');
  return (withTime ? dateTime : date).format(instant);
}
