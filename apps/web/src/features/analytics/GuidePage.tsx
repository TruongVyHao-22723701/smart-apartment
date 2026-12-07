import { Link } from 'react-router';
import { GLOSSARY, RULE_GUIDE, type GlossaryEntry } from './help';
import { DataNotice } from './shared';

const SYMBOLS: readonly GlossaryEntry[] = [
  { term: '▲', meaning: 'Cao hoặc tăng. Luôn đi kèm chữ “cao”, “tăng”.' },
  { term: '▼', meaning: 'Thấp hoặc giảm. Luôn đi kèm chữ “thấp”, “giảm”.' },
  { term: '→', meaning: 'Gần như không đổi, hoặc chưa có số liệu để so sánh.' },
  { term: '⚑', meaning: 'Hệ thống đã bật cảnh báo cho chỗ này.' },
  { term: '⚠', meaning: 'Cần kiểm tra hoặc cần đọc kỹ giải thích.' },
  { term: 'ℹ', meaning: 'Thông tin để biết, chưa cần hành động.' },
  { term: '✕', meaning: 'Thiếu số liệu nên không tính được.' },
];

const WHO: readonly GlossaryEntry[] = [
  {
    term: 'Trưởng Ban quản lý',
    meaning:
      'Xem toàn bộ: số liệu chính, biểu đồ, bản đồ các căn, bảng căn cần kiểm tra và tạo phiếu kiểm tra.',
  },
  {
    term: 'Kế toán',
    meaning:
      'Xem như Trưởng Ban quản lý nhưng chỉ đọc, và khối “Thu phí và công nợ” được đưa lên đầu.',
  },
  {
    term: 'Đại diện Ban quản trị',
    meaning: 'Chỉ xem các số liệu tổng hợp của tòa, không xem từng căn.',
  },
  { term: 'Kỹ thuật', meaning: 'Xem chi tiết từng căn và đóng cảnh báo sau khi kiểm tra.' },
  {
    term: 'Cư dân',
    meaning:
      'Chỉ xem điện nước của căn mình, so với chính mình và các căn giống mình, không thấy tên hay số liệu của căn khác.',
  },
];

function Table({ caption, rows }: { caption: string; rows: readonly GlossaryEntry[] }) {
  return (
    <table className="w-full border-collapse text-left">
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.term} className="border-t border-line align-top">
            <th scope="row" className="w-2/5 py-2 pr-4 font-semibold">
              {r.term}
            </th>
            <td className="py-2 text-muted">{r.meaning}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** “Cách đọc các số liệu”: the legend of the whole analytics area, readable by anyone signed in. */
export function GuidePage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4 lg:p-8">
      <header className="space-y-3">
        <Link
          to="/analytics"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về tổng quan vận hành
        </Link>
        <h1 className="text-4xl">Cách đọc các số liệu</h1>
        <p className="text-muted">
          Mỗi con số trên các trang phân tích đều có phần “Số liệu này là gì?” trả lời năm câu: là
          gì, lấy từ đâu, cách tính, cách đọc và cho thấy điều gì. Trang này gom các khái niệm dùng
          chung.
        </p>
        <DataNotice provisional />
      </header>

      <section aria-labelledby="g-data" className="space-y-3">
        <h2 id="g-data" className="text-2xl">
          Dữ liệu từ đâu và vì sao là dữ liệu giả lập
        </h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Hệ thống chưa chạy với cư dân thật, nên không có dữ liệu thật để phân tích và không được
            dùng thông tin cá nhân của người thật. Toàn bộ số liệu do nhóm tự tạo theo một mô hình:
            2 tòa, 120 căn, mỗi căn có loại căn, số người ở, tình trạng ở hoặc trống.
          </li>
          <li>
            Số liệu chạy từ tháng 12/2024 đến tháng 11/2026 (24 tháng). Mỗi tháng là một “kỳ”; kỳ đã
            chốt chỉ số nước gọi là “đã khóa”, các số của kỳ đó không đổi nữa.
          </li>
          <li>
            Mức dùng nước và điện có mùa (mùa khô nhiều, dịp Tết ít), có nhiễu ngẫu nhiên, và được
            cài sẵn vài sự cố để kiểm tra xem các luật có phát hiện đúng không: một căn rò rỉ, một
            căn đồng hồ kẹt, một căn ghi thừa số 0, một căn trống mà vẫn dùng nước, và đường ống
            chung của một tòa thất thoát.
          </li>
          <li>
            Tạo lại số liệu từ cùng mã nguồn luôn cho kết quả giống hệt, nên số trình bày có thể
            kiểm chứng lại. Điện chỉ là số mô phỏng để xem xu hướng, không dùng để tính tiền.
          </li>
        </ul>
      </section>

      <section aria-labelledby="g-glossary" className="space-y-3">
        <h2 id="g-glossary" className="text-2xl">
          Các khái niệm
        </h2>
        <Table caption="Bảng khái niệm" rows={GLOSSARY} />
      </section>

      <section aria-labelledby="g-rules" className="space-y-3">
        <h2 id="g-rules" className="text-2xl">
          Hệ thống phát hiện bất thường thế nào
        </h2>
        <p className="text-muted">
          Hệ thống chỉ nói “cần kiểm tra”, không kết luận rò rỉ hay gian lận. Các ngưỡng dưới đây là
          mặc định và có thể chỉnh trong cấu hình.
        </p>
        <Table caption="Các dấu hiệu bất thường" rows={RULE_GUIDE} />
      </section>

      <section aria-labelledby="g-negative" className="space-y-3">
        <h2 id="g-negative" className="text-2xl">
          Khi thất thoát là số âm
        </h2>
        <p>
          Thất thoát = (đồng hồ tổng − tổng các căn) chia đồng hồ tổng. Nếu ra số âm, ví dụ −8,3%,
          nghĩa là cộng đồng hồ các căn lại cao hơn đồng hồ tổng. Nước không thể thừa ra, nên chắc
          chắn có sai sót, thường là một căn bị ghi thừa chỉ số. Việc cần làm là rà lại chỉ số các
          căn tăng vọt trong tháng đó.
        </p>
      </section>

      <section aria-labelledby="g-symbols" className="space-y-3">
        <h2 id="g-symbols" className="text-2xl">
          Màu và biểu tượng
        </h2>
        <p className="text-muted">
          Màu không bao giờ đứng một mình: mọi chỗ có màu đều kèm chữ hoặc biểu tượng, để người khó
          phân biệt màu vẫn đọc được.
        </p>
        <Table caption="Bảng biểu tượng" rows={SYMBOLS} />
      </section>

      <section aria-labelledby="g-who" className="space-y-3">
        <h2 id="g-who" className="text-2xl">
          Ai xem được gì
        </h2>
        <Table caption="Quyền xem theo vai trò" rows={WHO} />
      </section>
    </main>
  );
}
