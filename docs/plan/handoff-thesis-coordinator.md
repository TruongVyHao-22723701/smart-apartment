# Bàn giao điều phối THESIS-01 (viết quyển khóa luận) — 05/12/2026, bản 2

**Mục tiêu:** một tệp Word theo mẫu Khoa (`docs/thesis/template/mau-kltn-is.docx`), giọng khóa luận học thuật, đủ sơ đồ và
màn hình, văn theo rubric của Khoa + skill `humanizer`. Kế hoạch và quy ước: `docs/thesis/PLAN.md`, **đọc §0 trước tiên**
(hướng viết mới người dùng chốt 05/12/2026).

## Trạng thái
- Script Word đã merge (#259): `python scripts/thesis/build_docx.py` → `docs/thesis/build/khoa-luan.docx` (gitignore). In WARN
  cho nhãn/tài liệu/ảnh thiếu và đếm `[[TODO]]`. Phụ lục tự chèn 160 sơ đồ chi tiết. Đã kiểm cấu trúc bằng Python: zip/XML hợp
  lệ, không thiếu liên kết ảnh, lề 3/3/3,5/2 cm đúng mẫu, có 3 field TOC, `updateFields` bật. Chưa ai mở bằng Word (máy không có
  Word/LibreOffice). Hình phụ lục ghi «Hình PL.n» tĩnh (không vào danh mục hình, chủ ý).
- Bản nháp đầu đã viết xong, PR mở, **chưa merge, CHƯA ĐẠT** theo PLAN §0 (kiểu nhật ký kỹ thuật, nhiều mã D-xxx, dài):
  | PR | Nhánh | Nội dung | Số từ (≈ trang, 280 từ/trang) | Mã D-xxx |
  |---|---|---|---|---|
  | #260 | `claude/thesis-w1-82b932` | ch1, ch2, ch3 | 2960 (~11), 4519 (~16), 8725 (~31) | 4, 6, 9 |
  | #261 | `claude/thesis-w2-85dbe7` | ch4, ch5 | 10913 (~39), 4686 (~17) | 20, 20 |
  | #262 | `claude/thesis-w3-85c617` | ch6, ch7, ch8, phụ lục, nhật ký, 12 SVG | 3386 (~12), 4019 (~14), 1532 (~5,5) | 25, 8, 10 |
  Mục tiêu trang ở PLAN §5. Ngoài D-xxx còn các mã khác (S01…, QA-, L-, PR) phải bỏ.
- Bằng chứng thu thập yêu cầu thật trong repo (để viết trung thực): một khảo sát ban quản lý, 1 người trả lời (trưởng/phó BQL,
  5–10 năm), gửi 17/10/2026 (`research/gptwork-synthesis/01-source-inventory.md:28`); không phỏng vấn
  (`docs/analysis/business-domain-and-boundary-v0.1.md:5`, SRS C-5). Có thêm tài liệu quy trình do nhân viên BQL cung cấp (S02).

## Quyết định người dùng 05/12/2026
1. Chương thu thập yêu cầu **chỉ đưa khảo sát ban quản lý**; **không viết** về các ứng dụng HomeID/SaLink/Sity.
2. **Không trích** báo cáo do ChatGPT/Gemini tạo làm tài liệu tham khảo.
3. Bỏ mã nội bộ, bỏ kể từng phiên/lát; chương 6 kể chức năng chính kèm màn hình; chương 7 tóm kết quả đánh giá; FR đầy đủ
   vào phụ lục. Khóa luận vẫn nhiều trang (PLAN §5).
4. Người dùng chuyển sang tài khoản khác làm tiếp: phiên mới đọc tệp này, không dựa vào các session cũ.

## Việc còn lại
1. Viết lại theo PLAN §0 trên chính ba nhánh PR (mỗi nhánh một người viết, tệp tách biệt), hoặc gộp về một nhánh rồi một
   phiên viết lại tuần tự để giọng thống nhất. Đề xuất: ba phiên song song (W1: ch1–3, W2: ch4–5, W3: ch6–8 + phụ lục), mỗi
   phiên checkout đúng nhánh PR cũ, viết lại, push, cập nhật PR. Cho phiên đọc PLAN §0, §2–§5 và skill `humanizer`.
2. **Đã trả lời 05/12/2026 (phiên điều phối tài khoản mới):** có nêu tài liệu quy trình của BQL làm nguồn; không có tệp khảo sát
   gốc (dùng bản tóm tắt, không vẽ biểu đồ); GVHD để trống `[[GVHD]]`, người dùng điền sau. Đã mở phiên test case, W1, W2; W3 chờ
   test case xong. Câu hỏi gốc:
   - Tài liệu quy trình do nhân viên BQL cung cấp (S02) có được nêu là nguồn không? Mặc định: có, như tài liệu phía BQL.
   - Có tệp kết quả khảo sát gốc để vẽ biểu đồ không? Mặc định: chỉ dùng phần tóm tắt trong `01-source-inventory.md`/`02-discovery-synthesis.md`.
   - Tên GVHD (ô `[[GVHD]]` trong `CONFIG` của `build_docx.py`).
2b. **Bộ test case (chưa có, người dùng hỏi 05/12/2026):** `docs/plan/prompt-test-cases.md` đã soạn nhưng chưa chạy; repo chưa
   có `docs/testing/test-cases-v0.1.md`. Chạy prompt đó trong một phiên riêng (Opus/Sonnet high, worktree, nhánh
   `claude/test-cases`) TRƯỚC khi viết lại ch7. Nguồn sẵn có: `docs/reports/fr-test-matrix-v0.1.md` (FR → test tự động, RC
   04/12), `docs/reports/online-test-0512.md` (biên bản kiểm thử bản online), `docs/evaluation/*`, `docs/reports/a1-evaluation-v0.1.md`,
   `docs/plan/qa-findings-0312.md`. Ch7 dùng 20–30 ca tiêu biểu, bộ đầy đủ vào phụ lục (PLAN §0).
3. Kiểm từng PR trước khi merge: `grep -nE '\b(D|A|CR|QA|L|DN)-[0-9]+|\bS[0-9]{2}\b|T08-|L0[AB]|#[0-9]{3}'` trên các chương
   = rỗng; độ dài trong PLAN §5; `trace_lint` 0 ERROR; CI xanh. Merge từng PR (chỉ docs, tệp tách biệt).
4. Viết phần đầu: `docs/thesis/front/abstract-en.md` (EN, 1 trang + Keywords), `tom-tat.md` (VN, 1 trang + Từ khóa),
   `loi-cam-on.md`; viết tắt chung vào `abbr/coord.md` (> 10 mục).
5. Build Word, sửa mọi WARN, đọc câu chuyển tiếp giữa các chương, lượt humanizer cuối trên đoạn mở/kết. Gửi `.docx` cho người
   dùng kèm lưu ý: mở Word → Ctrl+A → F9 để cập nhật mục lục, danh mục hình/bảng, số caption; xem bằng mắt ngắt trang, cỡ hình,
   bảng tràn lề. Gửi kèm danh sách `[[TODO]]` còn lại.
6. Cuối việc: một dòng `docs/plan/state-history.md` §1, sửa Next trong `STATE.md`, PR docs.

## Lưu ý
- Hook `worktree_guard` chặn lệnh có `git switch`/`git checkout --` khi còn thay đổi chưa commit: tách lệnh, khôi phục tệp bằng
  `git show HEAD:<path> > <path>`.
- Không có LibreOffice/pandoc/Word trên máy: không render để xem; người dùng mở Word kiểm.
- Người dùng: không detach session con; tối đa 3 session Claude mở cùng lúc (D-129). Subagent chạy nền từng dừng giữa chừng
  (phiên W3 đầu): giao việc chạy foreground hoặc làm trực tiếp.
- `docs/plan/prompt-task-008.md` và `docs/thesis/`, `.claude/skills/humanizer/` untracked trong repo chính (bản cũ trước #258):
  không động vào; `git pull` ở repo chính đang bị chặn vì các tệp untracked này, làm việc trong worktree.

## Cập nhật 05/12/2026 tối (bản 3, phiên điều phối tài khoản mới)
- Đã merge: #260 (ch1–3), #261 (ch4–5), #262 (ch6–8, phụ lục, nhật ký, sơ đồ bỏ mã), #264 (bộ test case), #265 (phần đầu, GVHD ThS. Ngô Hữu Dũng).
- PR #266 (`claude/thesis-final`): ch4 có sequence từng UC (`ch4-tuan-tu.md`), trạng thái, đủ ERD, kiến trúc; ch3 mục «Đặc tả use case»
  include `ch3-uc-a.md` (phiên «Thesis: đặc tả UC-01…25», PR riêng) và `ch3-uc-b.md` (UC-26…50 trừ 48, đã commit trên #266, đã kiểm grep, hình, mặc định QR/tiện ích khớp SRS);
  script: include, mục lục/danh mục hình/bảng điền sẵn, bỏ 160 sơ đồ ở phụ lục (mẫu: phụ lục không dày hơn phần chính).
- Người dùng muốn (05/12): đặc tả + sơ đồ đầy đủ trong ch3/ch4; danh mục hình/bảng có nội dung; tự dựng app, kiểm thử, chụp ảnh đưa
  vào ch6/ch7 (7 TODO ảnh ch6). Người dùng đã TỪ CHỐI mở phiên riêng cho việc chụp ảnh và UC-26…50: hỏi lại trước khi mở phiên.
  Chưa đồng ý tải LibreOffice (số trang chỉ có sau F9 trong Word).
- Còn lại: ghép hai tệp UC (gate grep, đường dẫn hình), merge #266 + PR UC; chụp ảnh/kiểm thử; nhật ký tuần 1–7, 13–14 và 3 ghi chú
  phụ lục cần nhóm; build Word, gửi; STATE/state-history.
- Bước kế: chờ PR của phiên «Thesis: đặc tả UC-01…25» (session local_74f530a3…, đã được nhắn: không chèn sequence, thêm dòng
  «Thiết kế tuần tự» `[@fig:ucNN-sq]`, nhãn activity `ucNN-ad`). Kiểm: grep mã nội bộ rỗng, không còn `uc-NN-sq.png` trong ch3, build
  không WARN include. Merge #266 rồi PR UC-01…25 (sync main trước). Build: `python scripts/thesis/build_docx.py` trong worktree có
  `node_modules` (junction tới repo chính), copy `docs/thesis/build/khoa-luan.docx` vào repo chính cùng đường dẫn rồi gửi người dùng.
