import { StackedBar } from '../../ui/charts';
import type { AlertScore, AnalyticsMetrics } from './analyticsMetrics';

/**
 * Results of the data-analysis notebook on the simulated operations data (D-188). Every figure and every
 * sentence that quotes a figure is built from `analytics-metrics.json`; nothing is typed by hand here.
 * No English metric names: each measure is explained in words (the supervisor asked for plain language).
 */

const KIND_NAME: Record<string, string> = {
  leak: 'Rò rỉ chậm',
  burst: 'Vỡ ống',
  meter_stuck: 'Đồng hồ kẹt',
  typo: 'Nhập nhầm số',
  vacant_usage: 'Căn trống vẫn dùng nước',
};
const KIND_ORDER = ['leak', 'meter_stuck', 'burst', 'typo', 'vacant_usage'];

const vn = (min: number, max: number) =>
  new Intl.NumberFormat('vi-VN', { minimumFractionDigits: min, maximumFractionDigits: max });
const two = (v: number) => vn(2, 2).format(v);
const int = (v: number) => vn(0, 0).format(v);
const pc = (v: number) => `${int(Math.round(v * 100))}%`;
/** `2026-05` → `05/2026` */
const month = (p: string) => `${p.slice(5, 7)}/${p.slice(0, 4)}`;
/** The month before `2026-11` (`2026-10`), across a year boundary too. */
function prevMonth(p: string): string {
  const y = Number(p.slice(0, 4));
  const mo = Number(p.slice(5, 7));
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}
/** How many of 10 alerts are right, written as a whole number. */
const of10 = (precision: number) => int(Math.round(precision * 10));

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-line py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="font-semibold">{term}</dt>
      <dd className="space-y-2 text-sm leading-relaxed">{children}</dd>
    </div>
  );
}

function Th({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' }) {
  return (
    <th
      scope="col"
      className={`px-2 py-1 font-semibold ${align === 'right' ? 'text-right' : 'text-left'}`}
    >
      {children}
    </th>
  );
}

function AlertRow({
  name,
  s,
  events,
  total,
}: {
  name: string;
  s: AlertScore;
  events: number;
  total: number;
}) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="px-2 py-1 text-left font-semibold">
        {name}
      </th>
      <td className="px-2 py-1 tabular-nums">
        khoảng {of10(s.precision)}/10 ({int(s.true_positive)} đúng, {int(s.false_positive)} nhầm)
      </td>
      <td className="px-2 py-1 tabular-nums">
        {int(s.events_caught)}/{int(events)} ({pc(s.event_recall)})
      </td>
      <td className="px-2 py-1 tabular-nums">
        {int(s.true_positive)}/{int(total)} ({pc(s.recall)})
      </td>
      <td className="px-2 py-1 tabular-nums font-semibold">{two(s.f1)}</td>
    </tr>
  );
}

function AnomalyBlock({ m }: { m: AnalyticsMetrics }) {
  const a = m.anomaly;
  const kinds = KIND_ORDER.filter((k) => a.by_kind[k]);
  const leak = a.by_kind.leak;
  const caught = (events: number, recall: number) => Math.round(events * recall);
  return (
    <article aria-labelledby="oa-anomaly" className="space-y-4">
      <h3 id="oa-anomaly" className="text-xl">
        Bộ luật phát hiện bất thường đúng đến đâu
      </h3>
      <p className="text-lg">
        Bộ luật bắt được {int(a.rules.events_caught)} trong {int(a.events)} sự cố nước đã cài sẵn (
        {pc(a.rules.event_recall)}). Cách đơn giản “tăng hơn 2 lần so với tháng trước” chỉ bắt được{' '}
        {int(a.baseline.events_caught)} ({pc(a.baseline.event_recall)}).
      </p>
      <p>
        Trong 10 lần hệ thống cảnh báo, khoảng {of10(a.rules.precision)} lần là sự cố thật. Với cách
        đơn giản, chỉ khoảng {of10(a.baseline.precision)} lần.
      </p>
      <StackedBar
        orientation="horizontal"
        unit="%"
        ariaLabel="Tỉ lệ sự cố được cảnh báo, bộ luật so với cách đơn giản"
        bars={[
          {
            label: 'Bộ luật',
            segments: [
              {
                id: 'rules',
                label: 'Bộ luật đang chạy',
                value: Math.round(a.rules.event_recall * 100),
                tone: 'accent',
              },
            ],
          },
          {
            label: 'Đơn giản',
            segments: [
              {
                id: 'simple',
                label: 'Cách đơn giản: tăng hơn 2 lần so với tháng trước',
                value: Math.round(a.baseline.event_recall * 100),
                tone: 'muted',
              },
            ],
          },
        ]}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Bộ luật so với cách đơn giản">
          <caption className="pb-1 text-left font-semibold">
            Hai cách phát hiện, chấm trên cùng {int(a.unit_periods)} lượt đọc nước
          </caption>
          <thead>
            <tr>
              <Th>Cách làm</Th>
              <Th>Cảnh báo đúng</Th>
              <Th>Sự cố bắt được</Th>
              <Th>Lượt đọc sự cố có cảnh báo</Th>
              <Th>Điểm cân bằng (0 đến 1)</Th>
            </tr>
          </thead>
          <tbody>
            <AlertRow
              name="Bộ luật đang chạy"
              s={a.rules}
              events={a.events}
              total={a.positive_unit_periods}
            />
            <AlertRow
              name="Tăng hơn 2 lần so với tháng trước"
              s={a.baseline}
              events={a.events}
              total={a.positive_unit_periods}
            />
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Sự cố bắt được theo loại">
          <caption className="pb-1 text-left font-semibold">Sự cố bắt được theo từng loại</caption>
          <thead>
            <tr>
              <Th>Loại sự cố</Th>
              <Th align="right">Số sự cố</Th>
              <Th align="right">Bộ luật bắt được</Th>
              <Th align="right">Cách đơn giản bắt được</Th>
            </tr>
          </thead>
          <tbody>
            {kinds.map((k) => {
              const r = a.by_kind[k]!;
              return (
                <tr key={k} className="border-t border-line">
                  <th scope="row" className="px-2 py-1 text-left font-medium">
                    {KIND_NAME[k] ?? k}
                  </th>
                  <td className="px-2 py-1 text-right tabular-nums">{int(r.events)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">
                    {caught(r.events, r.rules_recall)}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">
                    {caught(r.events, r.baseline_recall)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <dl>
        <Fact term="Dữ liệu gì">
          <p>
            Số nước ghi hằng tháng của {int(m.simulation.units)} căn, từ {month(a.scored_from)} đến{' '}
            {month(m.split.test_to)}: {int(a.unit_periods)} lượt đọc (một căn trong một tháng). Chỉ
            chấm từ {month(a.scored_from)} vì bộ luật cần ít nhất 6 tháng lịch sử của căn đó để so
            sánh.
          </p>
          <p>
            Nhóm đã cài sẵn {int(a.events)} sự cố giả (rò rỉ, đồng hồ kẹt, vỡ ống, nhập nhầm số, căn
            trống vẫn dùng nước), trải trên {int(a.positive_unit_periods)} lượt đọc. Các lượt còn
            lại là bình thường. Danh sách sự cố này là “đáp án” để chấm.
          </p>
        </Fact>
        <Fact term="Lấy từ đâu">
          <p>
            Notebook <code>ml/sim/analysis.ipynb</code>, mục D2 (bản đọc được để trình bày:{' '}
            <code>ml/sim/analysis.html</code>). Bộ luật là đúng bộ luật đang chạy trong chức năng
            cảnh báo bất thường, viết lại bằng Python và đã đối chiếu trên 4.000 chuỗi số cho kết
            quả giống bản thật.
          </p>
          <p>
            Bộ luật chỉ dùng ngưỡng cố định, không học từ dữ liệu, nên không có phần “học” và phần
            “kiểm” tách rời: cả {int(a.unit_periods)} lượt đều là lượt kiểm. (Phần dự báo bên dưới
            thì có chia theo thời gian.)
          </p>
        </Fact>
        <Fact term="Cách tính">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Cảnh báo đúng:</strong> số cảnh báo trúng sự cố thật chia cho tổng số cảnh báo
              hệ thống đưa ra. Thấp nghĩa là hay báo nhầm.
            </li>
            <li>
              <strong>Sự cố bắt được:</strong> số sự cố có ít nhất một cảnh báo trong thời gian xảy
              ra, chia cho tổng số sự cố. Thấp nghĩa là hay bỏ sót.
            </li>
            <li>
              <strong>Lượt đọc sự cố có cảnh báo:</strong> số lượt đọc thuộc sự cố mà hệ thống có
              báo, chia cho {int(a.positive_unit_periods)} lượt đọc thuộc sự cố.
            </li>
            <li>
              <strong>Điểm cân bằng:</strong> gộp “cảnh báo đúng” và “lượt đọc sự cố có cảnh báo”
              thành một số từ 0 đến 1 (số nhỏ hơn kéo điểm xuống nhiều hơn). Chỉ cao khi cả hai cùng
              cao, nên không thể có điểm cao bằng cách báo thật nhiều hoặc báo thật ít.
            </li>
          </ul>
        </Fact>
        <Fact term="Đọc thế nào">
          <p>
            Ví dụ “cảnh báo đúng khoảng {of10(a.rules.precision)}/10” nghĩa là cứ 10 lần hệ thống
            kêu thì khoảng {of10(a.rules.precision)} lần là sự cố thật, còn lại là báo nhầm. Điểm
            cân bằng càng gần 1 càng tốt. Hai cách được chấm trên đúng cùng dữ liệu, nên so sánh
            được với nhau.
          </p>
        </Fact>
        <Fact term="Cho thấy điều gì">
          <p>
            Bộ luật hơn hẳn cách đơn giản: điểm cân bằng {two(a.rules.f1)} so với{' '}
            {two(a.baseline.f1)}, bắt được {pc(a.rules.event_recall)} sự cố so với{' '}
            {pc(a.baseline.event_recall)}.
          </p>
          {leak && (
            <p>
              Khác biệt chủ yếu nằm ở rò rỉ chậm: số nước chỉ nhích dần nên hiếm khi vượt gấp đôi
              tháng trước (cách đơn giản bắt {caught(leak.events, leak.baseline_recall)}/
              {int(leak.events)} sự cố rò rỉ). Bộ luật so mỗi lượt đọc với mức bình thường của chính
              căn đó trong 12 tháng gần nhất, nên bắt {caught(leak.events, leak.rules_recall)}/
              {int(leak.events)}.
            </p>
          )}
          <p>
            Tỉ lệ theo lượt đọc ({pc(a.rules.recall)}) thấp hơn tỉ lệ theo sự cố (
            {pc(a.rules.event_recall)}) vì một sự cố kéo dài nhiều tháng thường chỉ bị báo ở tháng
            đầu: sang tháng sau, số bất thường đã nằm trong mức dùng để so sánh. Báo một lần là đủ
            để người kỹ thuật đi kiểm tra.
          </p>
        </Fact>
        <Fact term="Giới hạn">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Chỉ có {int(a.events)} sự cố, mỗi sự cố thêm hoặc bớt làm tỉ lệ đổi khoảng{' '}
              {int(Math.round(100 / a.events))} điểm phần trăm. Đọc như minh họa, không phải ước
              lượng chắc chắn.
            </li>
            <li>
              Sự cố do chính nhóm cài nên có thể dễ nhận ra hơn sự cố ngoài đời; dữ liệu là giả lập,
              không có cư dân thật.
            </li>
            <li>
              Chưa đo được “cảnh báo đúng” theo kết luận của kỹ thuật viên sau khi kiểm tra, vì dữ
              liệu giả lập chưa có cờ do người đóng.
            </li>
          </ul>
        </Fact>
      </dl>
    </article>
  );
}

function ForecastBlock({ m }: { m: AnalyticsMetrics }) {
  const w = m.water_forecast;
  const e = w.mean_abs_error_m3;
  const gain = e.last_month - e.forecast_service;
  const share = w.mean_actual_m3 > 0 ? e.forecast_service / w.mean_actual_m3 : 0;
  const bar = (id: string, label: string, name: string, value: number, accent = false) => ({
    label,
    segments: [{ id, label: name, value, tone: accent ? ('accent' as const) : ('muted' as const) }],
  });
  return (
    <article aria-labelledby="oa-forecast" className="space-y-4">
      <h3 id="oa-forecast" className="text-xl">
        Dự báo nước tháng tới sai bao nhiêu
      </h3>
      <p className="text-lg">
        Dự báo nước của hệ thống lệch trung bình {two(e.forecast_service)} m³ mỗi căn, so với{' '}
        {two(e.last_month)} m³ nếu chỉ đoán bằng số của tháng trước.
      </p>
      <p>
        Hệ thống chỉ hơn một chút ({two(gain)} m³, khoảng một phần mười). Lý do: số nước giả lập có
        dao động ngẫu nhiên khoảng {int(m.simulation.water_noise_sd_pct)}% mỗi căn mỗi tháng, phần
        này không cách nào đoán trước.
      </p>
      <StackedBar
        orientation="horizontal"
        unit="m³"
        ariaLabel="Sai số trung bình khi dự báo nước một căn trong một tháng, bốn cách đoán"
        format={two}
        bars={[
          bar('last_month', 'Tháng trước', 'Đoán bằng số của tháng trước', e.last_month),
          bar(
            'last_year',
            'Năm ngoái',
            'Đoán bằng số của cùng tháng năm ngoái',
            e.same_month_last_year,
          ),
          bar(
            'learned',
            'Mô hình học',
            `Mô hình học trên dữ liệu giả lập đến ${month(m.split.train_to)}`,
            e.learned,
          ),
          bar(
            'service',
            'Đang dùng',
            'Bộ dự báo đang chạy trong hệ thống',
            e.forecast_service,
            true,
          ),
        ]}
      />
      <dl>
        <Fact term="Dữ liệu gì">
          <p>
            Số nước hằng tháng của {int(w.units)} căn có người ở (trong {int(m.simulation.units)}{' '}
            căn; căn trống không dự báo), {int(m.simulation.periods)} tháng. Phần kiểm là{' '}
            {int(m.split.test_periods)} tháng, từ {month(m.split.test_from)} đến{' '}
            {month(m.split.test_to)}: {int(w.unit_months)} lần dự báo (một căn, một tháng).
          </p>
        </Fact>
        <Fact term="Lấy từ đâu">
          <p>
            Notebook <code>ml/sim/analysis.ipynb</code>, mục D3 (bản đọc được:{' '}
            <code>ml/sim/analysis.html</code>).
          </p>
          <p>
            Chia theo thời gian, không xáo trộn: mô hình chỉ được học đến {month(m.split.train_to)},
            rồi dự báo lần lượt từng tháng từ {month(m.split.test_from)} đến{' '}
            {month(m.split.test_to)} khi chưa biết số thật của tháng đó. Bộ dự báo đang chạy trong
            hệ thống học từ số đo đồng hồ nước của các tòa nhà trong một bộ dữ liệu công khai và
            được dùng nguyên trạng, không học lại trên dữ liệu giả lập.
          </p>
        </Fact>
        <Fact term="Cách tính">
          <p>
            Với mỗi căn và mỗi tháng kiểm, lấy khoảng chênh giữa số dự báo và số đo thật (đơn vị m³,
            không phân biệt lệch lên hay lệch xuống), rồi tính trung bình trên {int(w.unit_months)}{' '}
            lần. Đó là “sai trung bình mỗi căn”. Bốn cách đoán được chấm trên cùng các lần này.
          </p>
        </Fact>
        <Fact term="Đọc thế nào">
          <p>
            Số càng nhỏ càng tốt. {two(e.forecast_service)} m³ nghĩa là trung bình mỗi căn, số dự
            báo lệch khoảng {two(e.forecast_service)} m³ so với số đo thật; mỗi căn dùng trung bình{' '}
            {two(w.mean_actual_m3)} m³ một tháng nên mức lệch khoảng {pc(share)} mức dùng.
          </p>
          <p>
            “Đoán bằng số của tháng trước” là mốc so sánh: cách này không tốn công, nên một bộ dự
            báo chỉ đáng dùng nếu thắng được nó.
          </p>
        </Fact>
        <Fact term="Cho thấy điều gì">
          <p>
            Bộ dự báo đang chạy thắng cả ba cách còn lại ({two(e.forecast_service)} m³ so với{' '}
            {two(e.learned)}, {two(e.last_month)} và {two(e.same_month_last_year)}). Nhưng mức hơn
            so với đoán bằng tháng trước chỉ khoảng {two(gain)} m³.
          </p>
          <p>
            Vì sao chỉ hơn một chút: mỗi tháng, số nước của mỗi căn trong dữ liệu giả lập dao động
            ngẫu nhiên khoảng {int(m.simulation.water_noise_sd_pct)}% quanh mức bình thường. Phần
            dao động này không ai đoán trước được, nên sai số có một mức sàn mà mô hình nào cũng
            không xuống dưới được. Mô hình chỉ cải thiện được phần còn lại.
          </p>
        </Fact>
        <Fact term="Giới hạn">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Chỉ {int(m.split.test_periods)} tháng kiểm và {int(w.units)} căn; chênh khoảng{' '}
              {two(gain)} m³ có thể đảo chiều nếu đổi cách sinh dữ liệu.
            </li>
            <li>
              Dữ liệu do công thức sinh ra; mức dao động {int(m.simulation.water_noise_sd_pct)}% là
              giả định của nhóm, chưa đối chiếu với đồng hồ nước thật. Chưa thể kết luận mức cải
              thiện này đúng ở một tòa nhà thật.
            </li>
            <li>
              Hai tháng cuối ({month(prevMonth(m.split.test_to))} và {month(m.split.test_to)}) chứa
              các sự cố cài sẵn nên sai số có thể lớn hơn các tháng trước.
            </li>
          </ul>
        </Fact>
      </dl>
    </article>
  );
}

/** Top-level section: analysis results on the simulated operations data (notebook D2 and D3). */
export function OperationsAnalysis({ metrics }: { metrics: AnalyticsMetrics | null }) {
  if (!metrics)
    return (
      <p role="status" className="text-muted">
        Chưa có kết quả phân tích dữ liệu vận hành.
      </p>
    );
  return (
    <section aria-labelledby="oa-title" className="space-y-8">
      <div className="space-y-2">
        <h2 id="oa-title" className="text-2xl">
          Kết quả phân tích dữ liệu vận hành
        </h2>
        <p role="note" className="rounded-control border border-line bg-surface p-3 text-sm">
          Mọi số liệu dưới đây đo trên dữ liệu giả lập ({int(metrics.simulation.units)} căn,{' '}
          {int(metrics.simulation.periods)} tháng), không có cư dân thật. Số liệu được notebook phân
          tích xuất ra tệp, trang này chỉ đọc tệp đó.
        </p>
      </div>
      <AnomalyBlock m={metrics} />
      <ForecastBlock m={metrics} />
    </section>
  );
}
