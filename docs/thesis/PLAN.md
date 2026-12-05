# Kế hoạch viết quyển khóa luận (THESIS-01)

**Ngày:** 05/12/2026 · **Điều phối:** session coordinator · **Mẫu:** `docs/thesis/template/mau-kltn-is.docx` (Khoa CNTT,
IUH, ngành Hệ thống thông tin) · **Đầu ra:** một tệp Word theo mẫu, nguồn Markdown trong `docs/thesis/`.

- Đề tài: **Hệ thống thông tin quản lý chung cư thông minh** (Smart Apartment Management Information System).
- Sinh viên: Trương Vỹ Hào (22723701), Nguyễn Nhật Minh Quang (22644411). GVHD: chưa có tên (ô `[[GVHD]]`).
- Phân công trình bày: Hào (A) backend, dữ liệu, bảo mật; Quang (B) giao diện, QR, đánh giá AI, kiểm thử.

## 0. Giọng khóa luận (bắt buộc, người dùng chốt 05/12/2026; thắng mọi mục bên dưới nếu mâu thuẫn)

Bản nháp đầu (PR #260, #261, #262) đọc như nhật ký kỹ thuật của dự án: kể từng phiên, từng lát, mã quyết định, cổng
kiểm thử, quá nhiều số. Người đọc là hội đồng chấm, không biết repo. Viết lại theo mạch học thuật: vấn đề → thu thập yêu
cầu → kết quả phân tích → thiết kế → hiện thực → đánh giá → kết luận.

- **Không dùng mã nội bộ trong thân bài:** D-xxx, A-xx, CR-xxx, QA-xx, L-xx, DN-x, Q1…, S01…S19, T08-…, L0A/L0B, ADR-Pxx,
  AR-0x, số PR, tên nhánh, SHA, tên session/agent (W1, Codex, Claude, haiku…), «gate», «slice», «PoC-3». Thay bằng câu nói rõ
  nội dung («phần mô phỏng IoT được loại khỏi phạm vi»). Giữ mã FR/NFR/UC/BR chỉ trong bảng và khi cần truy vết, không rải trong câu.
- **Không kể quá trình theo phiên hay theo lát.** Quá trình làm việc chỉ chứng minh qua: mục «Phương pháp thực hiện» ở
  chương 1 (vài đoạn), nhật ký tuần ở phụ lục, và kết quả cụ thể (sơ đồ, màn hình, số liệu đánh giá).
- **Số liệu chỉ khi người đọc cần để hiểu kết quả** (số người dùng thử, tỉ lệ đúng của mô hình, thời gian phản hồi). Bỏ đếm
  test, đếm PR, đếm migration, số dòng mã.
- **Thu thập yêu cầu (chương 1 phương pháp, chương 3 đầu chương):** chỉ trình bày khảo sát ban quản lý: một bảng hỏi gửi
  17/10/2026, một người trả lời (trưởng/phó ban quản lý, 5–10 năm kinh nghiệm); nêu nội dung hỏi, kết quả chính và yêu cầu
  rút ra; ghi trung thực đây là hạn chế (một người trả lời, không phỏng vấn thêm). **Không viết về khảo sát các ứng dụng
  HomeID, SaLink, Sity** (bỏ mục «các hệ thống tương tự»). Không bịa phỏng vấn, khảo sát cư dân hay số người tham gia.
- **Không trích báo cáo do ChatGPT/Gemini tạo làm tài liệu tham khảo** (nguồn S03–S07, S13 trong
  `research/gptwork-synthesis/01-source-inventory.md`). Chỉ trích nguồn gốc: văn bản pháp luật, tài liệu kỹ thuật chính
  thức, sách/bài báo. Việc dùng công cụ AI hỗ trợ được nêu ngắn ở phương pháp thực hiện hoặc phụ lục.
- **Test case (bắt buộc, người dùng hỏi 05/12/2026):** chương 7 có mục «Kịch bản kiểm thử» với bảng test case mẫu của
  khóa luận (Mã TC, chức năng, điều kiện trước, các bước, dữ liệu, kết quả mong đợi, kết quả thực tế, trạng thái), khoảng
  20–30 ca tiêu biểu theo vai trò và luồng chính; bộ đầy đủ ở phụ lục. Nguồn: `docs/testing/test-cases-v0.1.md` (tạo theo
  `docs/plan/prompt-test-cases.md`). Kết quả thực tế chỉ điền khi có bằng chứng (CI, `docs/reports/online-test-0512.md`,
  ảnh màn hình), không có thì «Chưa chạy». Mã TC-xx là mã của khóa luận, được dùng.
- **Danh sách FR đầy đủ đưa vào phụ lục**; chương 3 trình bày yêu cầu theo nhóm chức năng (bảng tóm tắt, mô tả ngắn).
- Vẫn giữ độ dài mục tiêu ở §5 (khóa luận nhiều trang); độ dài đến từ giải thích, sơ đồ, màn hình, không từ liệt kê nội bộ.

## 1. Bố cục theo mẫu và người viết

| Tệp | Nội dung | Session |
|---|---|---|
| `chapters/ch1-gioi-thieu.md` | Chương 1. Giới thiệu: đặt vấn đề, mục tiêu, phạm vi (dữ liệu tổng hợp, 2 tòa), phương pháp, kết quả tóm tắt, bố cục | W1 |
| `chapters/ch2-co-so-ly-thuyet.md` | Chương 2. Cơ sở lý thuyết: nghiệp vụ quản lý chung cư VN và khung pháp lý, HTTT, UML/BPMN/ERD, kiến trúc modular monolith, RBAC/policy, AI (phân loại, RAG, OCR), QR/VietQR | W1 |
| `chapters/ch3-phan-tich-yeu-cau.md` | Chương 3. Phân tích yêu cầu: thu thập yêu cầu (khảo sát ban quản lý, kết quả, yêu cầu rút ra), tác nhân, quy trình nghiệp vụ P-xx (sơ đồ `bp-*`), use case tổng quát và theo nhóm, yêu cầu chức năng theo nhóm (FR đầy đủ ở phụ lục), NFR, quy tắc nghiệp vụ chính | W1 |
| `chapters/ch4-thiet-ke-he-thong.md` | Chương 4. Thiết kế hệ thống: kiến trúc (lựa chọn kiến trúc và lý do, component, deployment), module, CSDL (ERD, DBML), API, phân quyền và bảo mật, sequence/activity/state chính, thiết kế giao diện | W2 |
| `chapters/ch5-giai-phap-cong-nghe.md` | Chương 5. Giải pháp công nghệ: AI Gateway + kill switch, A1 phân loại ticket, A2 hỏi đáp RAG, A3 bất thường, OCR chỉ số, QR ra vào, VietQR + đối soát SePay, job queue, Web Push, sao lưu/khôi phục | W2 |
| `chapters/ch6-hien-thuc-trien-khai.md` | Chương 6. Hiện thực và triển khai: công nghệ sử dụng, cấu trúc mã, các chức năng chính theo vai trò kèm ảnh màn hình, triển khai lên máy chủ (Docker, VPS, Cloudflare, CI/CD) ở mức tổng quan | W3 |
| `chapters/ch7-danh-gia-thao-luan.md` | Chương 7. Đánh giá và thảo luận: phương pháp kiểm thử và kết quả tóm tắt, mức đáp ứng yêu cầu, đánh giá AI/OCR, yêu cầu phi chức năng, so với mục tiêu, điểm mạnh/yếu | W3 |
| `chapters/ch8-ket-luan.md` | Chương 8. Kết luận: làm được, chưa làm được, hạn chế, hướng phát triển | W3 |
| `back/phu-luc.md` | Phụ lục (phần văn bản: danh sách FR đầy đủ, bảng hỏi khảo sát ban quản lý, cách nhóm dùng công cụ AI hỗ trợ, hướng dẫn cài đặt). Bộ sơ đồ chi tiết đầy đủ do script tự sinh từ `docs/models/detail/*.md` | W3 |
| `back/nhat-ky.md` | Nhật ký làm việc theo tuần (bảng của mẫu), từ `docs/plan/state-history.md` và `git log` | W3 |
| `front/*.md`, `refs/`, script build | Bìa, tóm tắt VN/EN, lời cảm ơn, viết tắt, tài liệu tham khảo gộp, `scripts/thesis/build_docx.py` | Coordinator |

Mỗi session chỉ sửa tệp của mình (cộng `refs/<session>.md`, `abbr/<session>.md`). Không sửa tệp của session khác.

## 2. Quy ước Markdown (script build dựa vào đây)

- `# Tên chương` một lần ở đầu tệp, không ghi số (script thêm «CHƯƠNG n»). `##`, `###`, `####` là 1.1, 1.1.1, 1.1.1.1;
  **không tự đánh số đề mục**. Mỗi mục có tiểu mục thì có ít nhất 2 tiểu mục (yêu cầu của mẫu). Mục lục chỉ tới `###`.
- Hình: một dòng riêng `![Chú thích hình](đường/dẫn/tương/đối){#fig:khoa}`, đường dẫn tính từ tệp `.md`. Nhận PNG, JPG,
  SVG và HTML (script tự render SVG/HTML sang PNG). Ưu tiên `docs/diagrams/detail/png/*.png` có sẵn.
  Chú thích ghi nội dung, không ghi «Hình x.y» (script tự đánh số theo chương, đặt dưới hình, canh giữa).
- Bảng: dòng `Bảng: Chú thích bảng {#tab:khoa}` ngay trước bảng pipe Markdown (chú thích đặt trên bảng). Bảng rộng thì
  ít cột, chữ ngắn; script dùng cỡ 11 cho bảng.
- Tham chiếu chéo trong câu: `[@fig:khoa]`, `[@tab:khoa]` (script thay bằng «Hình 4.3», «Bảng 3.2»). Không viết số hình tay.
- Trích dẫn tài liệu: `[@ref:khoa]` (script thay bằng `[n]`). Mỗi khóa khai trong `refs/<session>.md`:
  `- ref:khoa | vi|en | Mục tài liệu đã định dạng theo mẫu (tác giả (năm), tên, nơi xuất bản / URL (tháng-năm))`.
  Chỉ trích nguồn có thật, đã kiểm (văn bản pháp luật ghi số hiệu, ngày; tài liệu kỹ thuật ghi URL chính thức).
- Viết tắt: thêm dòng `| Viết tắt | Từ đầy đủ | Nghĩa |` vào `abbr/<session>.md`; trong bài, lần đầu viết đầy đủ rồi
  để viết tắt trong ngoặc.
- Danh sách: `- ` hoặc `1. `. Khối mã ngắn trong ``` (hạn chế, chỉ khi cần minh họa). In đậm rất ít.
- Chỗ còn thiếu dữ liệu/ảnh: `[[TODO: mô tả]]` (script tô vàng để nhóm thấy). Không bịa số liệu.

## 3. Quy tắc viết (rubric của Khoa + skill `humanizer`)

Rubric (mức Tốt): đoạn 3–4 câu, câu thứ nhất hoặc thứ hai là câu chủ đề; câu tối đa khoảng 2 dòng (≈ 35 từ), đúng ngữ
pháp; thuật ngữ dùng đúng và thống nhất; có câu chuyển tiếp giữa các đoạn và giữa các chương (đầu chương nêu chương
làm gì, cuối chương có đoạn tiểu kết dẫn sang chương sau); các đoạn trong một mục cùng chủ đề; gần như không lỗi chính
tả. Mô hình hóa nội dung chính bằng sơ đồ.

Áp dụng skill `.claude/skills/humanizer` (viết cho tiếng Việt): bỏ kiểu «không chỉ… mà còn…» chỉ để nhấn mạnh, câu chốt
một dòng, liệt kê ba ý theo thói quen, gạch ngang khắp nơi, từ thổi phồng («vượt trội», «toàn diện», «đột phá»,
«then chốt»), in đậm trang trí, câu nói về tài liệu thay vì về hệ thống. Viết giọng học thuật, cụ thể, có số liệu và
nguồn. Ngôi «nhóm» / «hệ thống», không dùng «chúng ta». Sau khi viết xong mỗi chương, chạy lại skill humanizer trên chương
đó như một lượt sửa riêng.

## 4. Độ chính xác và nguồn

- Mọi mô tả phải khớp hệ thống đã code và tài liệu đã duyệt. Nguồn: SRS `docs/requirements/srs-v0.1.md`, tiêu chí
  `docs/analysis/success-criteria-v0.1.md`, ADR `docs/architecture/architecture-decision-v0.1.md` §6, thiết kế
  `docs/design/`, sơ đồ `docs/models/detail/*.md`, `docs/diagrams/`, báo cáo `docs/reports/`, `docs/evaluation/`,
  `docs/poc/`, `ops/deploy/README.md`, `docs/plan/state-history.md`, kiểm kê `docs/reports/rc-docs-inventory-v0.1.md` §4.
  Tra quyết định bằng `declog.py show|find` để hiểu, nhưng không ghi mã vào bài (§0). Tệp > 20 KB: đọc theo mục hoặc nhờ `haiku-scout`.
- Giữ nhãn trung thực: dữ liệu tổng hợp, chưa pilot với cư dân thật; đối soát ngân hàng chạy ở chế độ giả lập; mô phỏng IoT
  bị loại khỏi phạm vi; các mục chưa đo (SUS, baseline) ghi là hạn chế. Không gọi PROPOSAL là đã duyệt.
- Không đưa PII, bí mật, tên miền tài khoản riêng ngoài những gì đã có trong repo.
- Bảng có ô đầu là mã FR/NFR/SC/BR/EX phải thêm chữ phía trước (ví dụ «Yêu cầu FR-FEE-01») để `trace_lint` không coi là định nghĩa.

## 5. Quy trình cho mỗi session viết

1. Đọc tệp này, `docs/thesis/template/README.md` (tóm tắt mẫu), skill humanizer. Làm trong worktree riêng, nhánh
   `claude/thesis-<phần>`.
2. Lập dàn ý chi tiết ở đầu tệp chương (comment HTML `<!-- … -->`), rồi viết. Mục tiêu độ dài: ch1 6–8 trang, ch2 12–15,
   ch3 18–25, ch4 22–30, ch5 12–18, ch6 12–18, ch7 12–18, ch8 3–4 (khổ A4, TNR 13, dãn 1,5 ≈ 280 từ/trang).
3. Lượt humanizer cho từng chương; tự kiểm rubric (độ dài đoạn, câu, chuyển tiếp).
4. `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` = 0 ERROR; `scripts/check.ps1` qua.
5. Commit, push, mở PR (template đủ mục). Không chạy test suite. Báo coordinator trong mô tả PR các `[[TODO]]` còn lại.

## Checkpoint
Đã có: mẫu, quy ước, bố cục, phân công. Chờ: W1–W3 viết; coordinator làm script build + phần đầu/cuối, ghép và xuất Word.
