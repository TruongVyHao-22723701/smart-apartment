import { CATEGORY_LABEL } from '../tkt/labels';
import { fmt0, monthText, previousPeriod } from './format';
import type { Explain } from './help';
import { Panel } from './shared';
import type { OverviewDto } from './types';

type Data = Pick<OverviewDto, 'period_code' | 'ticket_by_building' | 'ticket_by_category'>;

const label = (category: string) => CATEGORY_LABEL[category] ?? category;
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

const BUILDING_HELP: Explain = {
  what: 'Số phiếu phản ánh của cư dân theo từng tòa: phiếu mới, phiếu đã đóng trong tháng và phiếu đang xử lý đã quá hạn.',
  source:
    'Sổ phiếu phản ánh của hệ thống (dữ liệu giả lập), chỉ lấy số đếm, không lấy nội dung phiếu hay tên người gửi.',
  calc: 'Phiếu mới và đã đóng đếm theo tháng đang xem. Phiếu quá hạn đếm các phiếu còn đang xử lý mà hạn xử lý đã qua, tính đến hôm nay.',
  read: 'Thanh dài là tòa có nhiều phiếu quá hạn hơn. Tòa xếp trên cùng là tòa cần xem trước. Dấu ⚑ đánh dấu tòa quá hạn nhiều nhất.',
  shows: 'Tòa nào đang xử lý chậm, để bộ phận chăm sóc cư dân biết nên dồn người vào đâu.',
};

const CATEGORY_HELP: Explain = {
  what: 'Số phiếu mới theo từng loại phản ánh (nước, điện, thang máy…), tháng này so với tháng trước.',
  source: 'Loại do nhân viên chăm sóc cư dân chọn trên phiếu (dữ liệu giả lập), chỉ lấy số đếm.',
  calc: 'Đếm phiếu mới của từng loại trong tháng đang xem và trong tháng liền trước, rồi lấy hiệu hai số.',
  read: 'Mũi tên ▲ là loại tăng so với tháng trước, ▼ là giảm, → là không đổi. Loại tăng nhiều nhất nằm trên cùng.',
  shows: 'Loại phản ánh nào đang nhiều lên, để chuẩn bị người và vật tư trước.',
};

/**
 * UX-6: what the customer-care desk asks first. "Which building has the late tickets?" and "which kind of report is
 * growing?". Counts only; a bar is always repeated as a number, and the arrow of a trend always comes with words.
 */
export function TicketByBuilding({ data }: { data: Data }) {
  const rows = data.ticket_by_building;
  const cats = data.ticket_by_category;
  if (rows.length === 0 && cats.length === 0) return null;
  const month = monthText(data.period_code);
  const before = monthText(previousPeriod(data.period_code));
  const worst = rows.reduce((m, r) => Math.max(m, r.overdue), 0);
  const first = rows.find((r) => r.overdue === worst);
  const changes = cats
    .map((c) => ({ ...c, delta: c.created - c.created_prev }))
    .sort((a, b) => b.delta - a.delta || b.created - a.created);
  const rising = changes.find((c) => c.delta > 0);

  return (
    <>
      {rows.length > 0 && (
        <Panel
          id="phan-anh-theo-toa"
          title="Tòa nào đang có nhiều phản ánh quá hạn?"
          lead={`Phiếu mới và đã đóng tính trong ${month}; phiếu quá hạn là phiếu đang xử lý đã quá hạn tính đến hôm nay.`}
          reading={
            worst === 0
              ? 'Hiện không tòa nào có phiếu quá hạn.'
              : rows.length === 1
                ? `Tòa ${first!.building_code} đang có ${fmt0(worst)} phiếu quá hạn.`
                : `Tòa ${first!.building_code} đang có nhiều phiếu quá hạn nhất: ${fmt0(worst)} phiếu.`
          }
          explain={BUILDING_HELP}
        >
          <table className="w-full text-left">
            <caption className="sr-only">{`Phiếu phản ánh theo tòa, ${month}`}</caption>
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Tòa
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Phiếu mới
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Đã đóng
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Quá hạn
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.building_id} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 font-semibold">
                    Tòa {r.building_code}
                  </th>
                  <td className="py-2 pr-3 text-right tabular-nums">{fmt0(r.created)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{fmt0(r.closed)}</td>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="inline-block h-3 rounded-sm bg-danger"
                        style={{
                          width: `${worst === 0 ? 0 : Math.round((r.overdue / worst) * 120)}px`,
                        }}
                      />
                      <span className="tabular-nums">{fmt0(r.overdue)}</span>
                      {worst > 0 && r.overdue === worst && (
                        <span title="Nhiều phiếu quá hạn nhất">
                          <span aria-hidden="true">⚑</span>
                          <span className="sr-only"> nhiều phiếu quá hạn nhất</span>
                        </span>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {cats.length > 0 && (
        <Panel
          id="phan-anh-theo-loai"
          title="Loại phản ánh nào đang tăng?"
          lead={`Số phiếu mới của ${month} so với ${before}.`}
          reading={
            rising
              ? `${cap(label(rising.category))} tăng nhiều nhất: ${fmt0(rising.created)} phiếu, hơn ${fmt0(rising.delta)} phiếu so với ${before}.`
              : `Không loại phản ánh nào tăng so với ${before}.`
          }
          explain={CATEGORY_HELP}
        >
          <ul className="divide-y divide-line">
            {changes.map((c) => (
              <li key={c.category} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                <span className="min-w-32 font-semibold">{label(c.category)}</span>
                <span className="tabular-nums">
                  {fmt0(c.created_prev)} → {fmt0(c.created)} phiếu
                </span>
                <span className="text-muted">
                  <span aria-hidden="true">{c.delta > 0 ? '▲' : c.delta < 0 ? '▼' : '→'}</span>{' '}
                  {c.delta > 0
                    ? `tăng ${fmt0(c.delta)}`
                    : c.delta < 0
                      ? `giảm ${fmt0(-c.delta)}`
                      : 'không đổi'}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
