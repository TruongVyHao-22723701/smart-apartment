# PROMPT AI-01 — Adapter Gemini: RAG hỏi đáp nội quy (A2) + AI soạn nháp thông báo

Cách dùng: mở session Claude Code mới, **model Opus 5.5, effort high**, worktree riêng, nhánh `claude/ai-rag-notice`
tách từ `main`. Gõ: "Đọc E:\SmartApartment\docs\plan\prompt-ai-rag-notice.md và thực hiện." (đường dẫn tuyệt đối vì tệp prompt chưa lên `main`).
**Hạn cứng:** PR xanh CI, review không còn High **trước 15h 05/12/2026**; quá hạn thì dừng, giữ nguyên A2 cũ (cờ tắt) và
báo lại. Code freeze 18h; trình bày GVHD 22h.
Quyết định: **D-141** (làm ngay), **D-122** (Gemini, điều kiện), D-022, D-050 (kill switch), D-137, D-138.

---

## 0. Mục tiêu và giới hạn

1. **Adapter LLM ngoài** trong AI Gateway (nhánh `external` hiện đóng ở L0, `apps/api/src/modules/ai/gateway/`):
   Gemini qua REST bằng `fetch` (không thêm gói nếu không cần), model **Gemini 3.8 Flash** (kiểm model id, endpoint, giá,
   hạn mức tầng miễn phí và điều khoản dùng dữ liệu trên `ai.google.dev`, ghi URL + ngày vào brief).
2. **RAG cho A2** (`ai/kb`): giữ truy xuất PostgreSQL FTS hiện có; thêm bước sinh câu trả lời từ các đoạn đã truy xuất.
3. **AI soạn nháp thông báo** cho Hành chính/BQL ở màn hình soạn thông báo (FR-NTF-01).

Giới hạn bắt buộc (D-122, D-022):

- Cờ riêng cho từng chức năng, **mặc định tắt**; chỉ Quản trị HT bật; kill switch chặn mọi đường gọi; mọi lần gọi ghi
  usage log (token, độ trễ, kết quả) + audit; trần ngân sách cấu hình (mặc định 5 USD/tháng, vượt thì tự tắt nhánh external).
- **Không gửi PII:** chỉ gửi câu hỏi đã qua `payload-guard` (che tên, SĐT, số căn, email…) và đoạn nội quy đã duyệt; câu
  hỏi về căn hộ/cá nhân/pháp lý vẫn bị từ chối **trước** khi gọi LLM (giữ hành vi hiện có). Soạn thông báo: chỉ gửi ý
  chính người dùng gõ sau khi che PII; **không cho dùng** với thông báo nợ/có PII (FR-NTF-04).
- **Chống bịa:** prompt buộc chỉ dùng các đoạn được cấp và trích mã đoạn; server kiểm câu trả lời: không có trích dẫn,
  trích mã không thuộc danh sách, hoặc lỗi/timeout/tắt cờ → **trả kết quả nguyên văn như hiện nay**. Đánh dấu "Trả lời
  có hỗ trợ AI" và hiện nguồn trích dẫn.
- AI chỉ viết nháp thông báo: không chọn người nhận, không phát hành, không bỏ bước duyệt FR-NTF-02; đánh dấu "nội dung có
  hỗ trợ AI" trong audit.
- API key Gemini chỉ qua biến môi trường (`.env.example` ghi tên, giá trị rỗng), GitHub Environments/VPS do người dùng nhập.
  Không secret trong repo/chat.
- Chỉ sửa `ai/gateway`, `ai/kb`, `ai/control` (thêm cờ), màn hình FAQ + soạn thông báo + trang điều khiển AI ở web, và
  endpoint soạn nháp (đặt trong `ai`, gọi từ web; không sửa logic phát hành của `ntf`). Đăng ký module/route: thêm dòng
  cuối (D-138). Session khác đang làm SePay (`pay`, `features/debt`) và audit/test case (chỉ đọc).

## 1. Việc 0 — CR AI (ngắn)

Tạo `docs/requirements/change-request-cr-007-v0.1.md` (theo mẫu CR-001): thêm FR mới cho sinh câu trả lời có trích dẫn
(nhóm FR-AI) và soạn nháp thông báo, AC Given/When/Then, điều kiện D-122, rủi ro, ảnh hưởng. Cập nhật SRS trong cùng PR.
Người dùng xem nhanh trước merge. (Nếu số CR-007 đã bị dùng, lấy số kế tiếp.)

## 2. Đánh giá (bắt buộc, ngắn)

Mở rộng `ai/kb/evaluation.md`: chạy bộ DS-7 ở hai chế độ (nguyên văn / RAG) trên dữ liệu tổng hợp: tỷ lệ trả lời có
trích dẫn hợp lệ, tỷ lệ rơi về nguyên văn, tỷ lệ từ chối đúng, không rò căn khác; vài ví dụ trước/sau. Ghi rõ cỡ mẫu,
giới hạn, model id, ngày chạy. Bản đánh giá cần gọi Gemini thật: chạy khi người dùng đã đặt key; chưa có key thì ghi
"chưa chạy" và chỉ nộp test với mock LLM.

## 3. Kiểm chứng

Test với mock LLM: cờ tắt/kill switch → không gọi; PII bị che trong payload gửi đi; câu trả lời trích mã lạ → rơi về
nguyên văn; timeout → rơi về nguyên văn; vượt ngân sách → nhánh external tự tắt; vai trò không phải Quản trị HT không bật
được cờ (thêm vào `tests/authz`); thông báo nợ không gọi AI. Không chạy bộ test cục bộ (D-137): CI `checks` là cổng.
Regenerate `db:types` (nếu có migration), `openapi`, `api:client`; `npm run sync:main -- --push` trước khi báo sẵn sàng.
Review: `code-review` của chính session (không phải auth/tiền theo D-137), riêng phần cờ/kill switch nếu chạm Policy thì
gọi `opus-architect`. Merge theo D-110.

## 4. Sau merge (cùng người dùng)

Thêm mục Gemini vào `ops/deploy/README.md`: tạo key ở Google AI Studio, nhập vào GitHub Environment, đặt ngân sách thấp
nếu bật thanh toán, bật cờ trên staging, thử 5 câu hỏi + 2 thông báo, chụp ảnh làm bằng chứng. Cập nhật `STATE.md`, một
dòng `state-history.md`, chạy `session-retro`.

## 5. Checkpoint trong chat

PR, CI, kết quả đánh giá (hoặc "chưa chạy" + lý do), việc người dùng phải làm (key, ngân sách, bật cờ), cái chưa kiểm được.
