# Bàn giao THESIS-01 phần W3 (viết lại, 05/12/2026)

Worktree: `E:\SmartApartment\.claude\worktrees\vibrant-goldstine-4df253`, nhánh cục bộ `claude/thesis-w3-rewrite`
(theo dõi `origin/claude/thesis-w3-85c617`, PR #262, đã merge `origin/main`). Push bằng
`git push origin HEAD:claude/thesis-w3-85c617`. Không merge PR.

## Luật chung (mọi người viết)

- Đọc `docs/thesis/PLAN.md` (§0 thắng mọi mục khác; §2 quy ước Markdown; §3 văn phong; §4 trung thực; §5 độ dài).
- Bản cũ của tệp mình viết đọc như nhật ký kỹ thuật: viết lại theo mạch học thuật, tiếng Việt, ngôi «nhóm»/«hệ thống».
- Cấm trong tệp (kể cả comment HTML đầu tệp): mã nội bộ, số PR, SHA, tên nhánh, session/agent, «Claude», «Codex»,
  «gate», «slice», «lát», «PoC», nhãn A1/A2/A3 (gọi bằng tên chức năng). Phải rỗng:
  `grep -nE '\b(D|A|CR|QA|L|DN)-[0-9]+|\bS[0-9]{2}\b|T08-|L0[AB]|#[0-9]{3}' <tệp>`
  Lưu ý mã căn «A-0104» cũng dính regex: viết «căn 0104 tòa A». Mã TC-xx được dùng; FR/NFR/UC/BR chỉ trong bảng.
- Không đếm test, PR, migration, dòng mã. Số chỉ giữ khi người đọc cần để hiểu kết quả.
- Lượt humanizer riêng: đọc `.claude/skills/humanizer/SKILL.md`, áp cho văn bản tiếng Việt (chế độ embedded: sửa thẳng
  tệp): không tương phản «không phải X mà là Y»/«không chỉ… mà còn», không câu chốt một dòng, không bộ ba ép, không
  gạch ngang dài (—, –) trong câu, không từ thổi phồng, in đậm rất ít. Đoạn 3–4 câu, câu ≤ khoảng 35 từ.
- Mỗi chương: mở đầu nối chương trước, «## Tiểu kết» dẫn sang chương sau; mục có tiểu mục thì ≥ 2 tiểu mục.
- Hình: `![Chú thích](đường/dẫn){#fig:x}`; bảng: dòng `Bảng: … {#tab:x}` sát ngay trên bảng; không viết số hình tay.
  Ô đầu bảng không được là mã FR/NFR (đặt cột khác trước, hoặc «Yêu cầu FR-…»).
- Độ dài (≈ 280 từ/trang A4): ch6 12–18 trang, ch7 12–18, ch8 3–4. Dài nhờ giải thích, sơ đồ, màn hình.
- Không bịa. Thiếu dữ liệu/ảnh: `[[TODO: …]]`. Không commit, không chạy test suite, chỉ sửa tệp được giao.
- Hình SVG trong `docs/thesis/figures/w3/`: bỏ hình không còn dùng; hình còn dùng không được chứa mã/nhật ký nội bộ.

## Phân công (tệp tách rời)

| Phần | Tệp sở hữu |
|---|---|
| P1 | `chapters/ch6-hien-thuc-trien-khai.md`, `back/nhat-ky.md`, `refs/w3.md`, `abbr/w3.md`, `figures/w3/ch6-*` |
| P2 | `chapters/ch7-danh-gia-thao-luan.md`, `chapters/ch8-ket-luan.md`, `figures/w3/ch7-*` |
| P3 | `back/phu-luc.md`, `figures/w3/pl-*`, sơ đồ `docs/models/puml/detail/**` + SVG/PNG tương ứng |

## P1: chương 6 và nhật ký

- Ch6 (PLAN §1): công nghệ sử dụng; cấu trúc mã (tổng quan); **chức năng chính theo vai trò kèm ảnh màn hình** (cư dân,
  trưởng/phó BQL, hành chính/CSKH, kế toán, thủ quỹ, kỹ thuật, bảo vệ, quản trị hệ thống, ban quản trị); triển khai
  tổng quan (Docker Compose, VPS, Cloudflare, Caddy, CI/CD, deploy tay, quay lui, sao lưu). Không kể lát/PR/review.
- Ảnh có sẵn: `docs/design/evidence/fe-ui-01/r2-*.png`, `pr2-*.png`, `pr1-login-*.png` (xem ảnh trước khi dùng, ghi chú
  thích đúng nội dung, nói rõ ảnh chụp bản phát triển trên dữ liệu tổng hợp). Màn hình chưa có ảnh: `[[TODO: ảnh …]]`.
  Chức năng phải khớp mã: `apps/web/src/features/**`, menu theo vai.
- Không lặp ch4 (kiến trúc, mô hình triển khai `fig:archdeploy`) và ch5 (AI, QR, VietQR, hàng đợi, sao lưu `fig:backup`).
- Nguồn triển khai: `ops/deploy/README.md`, `.github/workflows/`, `package.json`.
- Nhật ký: bảng 15 tuần (Tuần | Thời gian | Công việc | Kết quả), tuần 15 kết thúc 06/12/2026. Kho mã bắt đầu 19/10
  (tuần 9). Tuần 8: gửi bảng hỏi ban quản lý 17/10, nhận phản hồi, tổng hợp tài liệu. Tuần 1–7 `[[TODO]]`, tuần 13–14
  không có commit: `[[TODO]]`. Nguồn `docs/plan/state-history.md`, `git log`. Không số PR, không mã.
- `refs/w3.md`: xóa khóa `asvs`, `luat91`, `nd356` (đã khai ở `refs/w1.md`, khai trùng gây WARN); giữ `playwright`,
  `sus` (ch7 dùng) và các khóa ch6 dùng. `abbr/w3.md`: bỏ A1/A2/A3, CR, NT-A; thêm viết tắt mới nếu dùng.

## P2: chương 7 và 8

- Ch7 (PLAN §1): phương pháp kiểm thử và kết quả tóm tắt; **mục «Kịch bản kiểm thử»** lấy đúng 30 ca ở
  `docs/testing/test-cases-v0.1.md` §2.1, bảng cột: Mã TC, chức năng, điều kiện trước, các bước, dữ liệu, kết quả mong
  đợi, kết quả thực tế, trạng thái (chia vài bảng theo nhóm nghiệp vụ; rút gọn chữ trong ô; sinh bằng script rồi sửa
  tay; bỏ cột bằng chứng, tên tệp, CI run, BUG/QA, §). Mức đáp ứng yêu cầu (§4: 147 FR trong phạm vi, 84 đã kiểm đủ
  mọi vế, 145 có ít nhất một phần đạt, 2 chưa; 4 FR mô phỏng IoT ngoài phạm vi; 30 ca: 29 đạt, 1 chưa chạy là SePay
  thật). Đánh giá AI/OCR: `docs/reports/a1-evaluation-v0.1.md`, `apps/api/src/modules/ai/kb/evaluation.md`,
  `docs/analysis/a3-evaluation-v0.1.md`, `docs/evaluation/ocr-synthetic-v0.1.md`. Phi chức năng:
  `docs/reports/online-test-0512.md`, `docs/reports/restore-drill-0112.md`, test-cases §1.3, §6.2. So với mục tiêu ở
  ch1 §Mục tiêu; điểm mạnh, điểm yếu.
- Lời hứa của chương trước phải có: rủi ro còn lại của QR bị chụp lại (ch3); kịch bản hai bảo vệ xác nhận cùng mã (ch5);
  diễn tập khôi phục và thời gian đo (ch5); số đo AI (ch5); kết quả kiểm thử phân quyền (ch4); SUS và thời gian so với
  cách cũ chưa đo, thanh toán chạy giả lập (ch1); quyền yêu cầu xóa dữ liệu so với nhật ký chỉ thêm (ch2 → ch8).
- Hạn chế ứng viên (kiểm mã trước khi viết): chưa có API tạo dự án/tòa/tầng (chỉ seed); duyệt danh sách cư dân chưa có
  nút trên web; phát hiện bất thường chỉ chạy tay bởi quản trị trên kỳ đã khóa; ngoại lệ căn trống chưa cài; gợi ý/độ
  tin cậy OCR không lưu ở máy chủ, xác nhận chỉ ép ở giao diện; đường dùng AI ngoài đang bị chặn.
- Ch8 3–4 trang: làm được (theo mục tiêu ch1), chưa làm được, hạn chế (nguồn khảo sát một người, pháp lý chưa đối chiếu
  toàn văn, dữ liệu tổng hợp, chưa thử thiết bị thật, một máy chủ), hướng phát triển theo ưu tiên.
- Khóa trích dẫn dùng được: `ref:playwright`, `ref:sus` (refs/w3), và mọi khóa trong `refs/w1.md`, `refs/w2.md`.

## P3: phụ lục và sơ đồ

- `back/phu-luc.md` (mỗi `##` là một phụ lục, script gắn A, B…; không dùng `[@tab:]`/`[@fig:]` trong phụ lục):
  1. Danh sách yêu cầu chức năng đầy đủ: sinh bằng script từ `docs/requirements/srs-v0.1.md` §4 (151 FR; 4 FR mô phỏng
     ghi «ngoài phạm vi»), một bảng mỗi module, cột STT, Mã, Yêu cầu, Ưu tiên; bỏ mã D/CR, bỏ cột truy vết/AC.
     (ch3 chỉ trình bày theo nhóm và trỏ sang đây.)
  2. Bộ test case đầy đủ: sinh từ test-cases §2.2, theo module; cột gọn: Mã TC, FR, Tên, Kết quả mong đợi,
     Hình thức, Trạng thái;, bỏ bằng chứng/tệp. Phụ lục không được dày hơn phần chính nên giữ ô ngắn. Kèm bảng tổng hợp §4.1.
  3. Bảng hỏi khảo sát ban quản lý (gửi 17/10/2026, một người trả lời, trưởng/phó BQL, 5–10 năm): câu hỏi lấy từ
     `E:/SmartApartment/research/orginal/Phản hồi khảo sát*.md` (đọc được, KHÔNG commit, KHÔNG ghi tên người trả lời,
     không link Google Sheets). Đánh số câu 1, 2…; có thể kèm cột trả lời tóm tắt. Phần không có câu trả lời ghi rõ.
  4. Cách nhóm dùng công cụ AI hỗ trợ (ngắn, 3–4 đoạn, không nêu tên công cụ/mô hình; khớp ch1 §Công cụ AI hỗ trợ).
  5. Hướng dẫn cài đặt và chạy (cục bộ + triển khai tổng quan): kiểm tên script trong `package.json`, `ops/deploy/README.md`.
  Bỏ phụ lục văn bản pháp luật cũ. Bộ sơ đồ chi tiết do `build_docx.py` tự thêm sau cùng.
- Sơ đồ: `grep -rlE '\b(D|QA|CR)-[0-9]+' docs/models/puml/detail`; thay mã bằng nội dung tương ứng (giữ FR/BR; tra nghĩa
  bằng `python .claude/skills/decision-log-keeper/scripts/declog.py show D-xxx`, `PYTHONIOENCODING=utf-8`); sửa cả nhãn
  «DRAFT» nếu có trên hình. Render lại SVG + PNG đúng các tệp đó: PlantUML v1.2026.9 (jar MIT từ
  github.com/plantuml/plantuml/releases, tải vào thư mục scratch riêng ngoài repo; Java 17, `-Xmx768m`, chạy ngoài repo,
  mẻ ≤ 12 tệp). Xem cách đặt tên/đầu ra ở `docs/diagrams/detail/` và script có sẵn nếu có. Không render được thì liệt kê.

## Kiểm cuối (phiên chính)

grep cấm rỗng; `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` 0 ERROR; `scripts/check.ps1`;
`python scripts/thesis/build_docx.py` không WARN cho chương/phụ lục; commit, push, cập nhật mô tả PR #262 (liệt kê
`[[TODO]]`), xem CI. Xóa tệp bàn giao này khi xong.
