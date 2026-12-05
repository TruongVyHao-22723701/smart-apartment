# CR-011 — Ghi nhận hiện trạng lệch so với ADR (P01, P05, P08, P09 và D-122)

**Trạng thái:** ĐỀ XUẤT (PROPOSAL), 05/12/2026, **chờ người dùng duyệt từng mục**. Không ADR, quyết định hay mã nào bị sửa.
**Đánh số:** grep `CR-011` trên `docs/` của các nhánh remote = 0 trước khi tạo; CR-010 là bản trước.
**Gốc:** mục «Lệch so với ADR và tài liệu» §4 của `docs/models/detail/arch.md` (PR #251), kiểm lại trên `main` ngày 05/12/2026.

## 1. Cách áp đề xuất

Nếu duyệt: ghi một D-xxx bằng `declog.py`, rồi **thêm** chú thích «cập nhật 05/12/2026 (CR-011)» vào đúng ô của ADR trong
`docs/architecture/architecture-decision-v0.1.md` (giữ nguyên câu cũ, như cách đã ghi D-098 ở ADR-P09). Không viết lại quyết định
gốc. Nếu không duyệt: ADR giữ nguyên, điểm lệch được nêu miệng khi trình bày và vẫn nằm ở `arch.md`.

## 2. Tổng hợp

| Mục | ADR / quyết định ghi | Hiện trạng | Mặc định đề xuất |
|---|---|---|---|
| Mục 1 (ADR-P01) | worker cùng image, lệnh khởi động khác | worker và scheduler chạy trong tiến trình `api` | Ghi nhận; chưa tách |
| Mục 2 (ADR-P09) | máy của nhóm là baseline, VPS tùy chọn | một VPS sau Cloudflare, hai stack | Ghi nhận theo D-116 |
| Mục 3 (D-122) | Gemini là LLM ngoài tùy chọn, mặc định tắt | không có adapter; cờ chỉ nhận `L0` | Ghi «được phép, chưa cài» |
| Mục 4 (ADR-P05) | cổng IoT ingest và simulator HTTP mặc định | không có module `sim` | Ghi hoãn theo D-117 |
| Mục 5 (ADR-P08) | quét QR bằng thư viện JS giải mã | chỉ `BarcodeDetector`, kèm nhập mã tay | Ghi tạm; quyết sau PoC-6 |

## 3. Từng mục

### 3.1. Mục 1 — worker trong tiến trình API

- **Bằng chứng:** `apps/api/src/main.ts` dòng 28–31 gọi `JobWorker.start()` và `JobScheduler.start()` trong tiến trình HTTP;
  `ops/deploy/compose.app.yaml` chỉ có service `db`, `migrate`, `api`, `web`.
- **Ảnh hưởng:** một tiến trình, ít RAM hơn trên VPS 2 vCPU / 4 GB; việc nền nặng chia CPU với request; khởi động lại `api`
  dừng cả worker (hàng đợi nằm trong PostgreSQL theo ADR-P07 nên việc không mất, job hết lease được nhận lại). Chưa đo tải.
- **Chú thích đề xuất:** «MVP chạy worker và scheduler trong tiến trình `api`; tách thành service riêng (cùng image, lệnh khác) khi
  việc nền làm chậm request hoặc cần chạy nhiều bản API.»
- **Phương án khác:** tách service `worker` (sửa mã khởi động, compose, deploy; không nên làm sau đóng băng mã).

### 3.2. Mục 2 — hosting

- **Bằng chứng:** D-116 chọn một VPS 2 vCPU / 4 GB + Cloudflare, hai Compose project `staging` và `prod`;
  `ops/deploy/compose.app.yaml`, `ops/deploy/edge/`; deploy ngày 05/12 (`docs/plan/STATE.md`, `ops/deploy/README.md` §0).
  D-116 ghi «áp vào SRS/ADR qua CR-005», còn CR-005 (`docs/design/cr-005-online-scope.md`) ghi «Không đổi: ADR đã duyệt», nên
  phần ADR của D-116 chưa được áp.
- **Ảnh hưởng:** câu «hosting baseline 0 đồng» (Q-A5) không còn đúng: có chi phí VPS và domain do người dùng mua. Docker Compose
  một máy, không Kubernetes/HA, image multi-stage và RPO/RTO của D-098 vẫn đúng.
- **Chú thích đề xuất:** «Từ D-116 (05/11/2026) baseline là một VPS 2 vCPU / 4 GB sau Cloudflare, chạy hai stack `sa-staging` và
  `sa-prod` sau một Caddy edge; máy dev dùng cho phát triển và demo dự phòng.»
- **Còn mở:** chi phí sao lưu ngoài VPS (DR-16).

### 3.3. Mục 3 — LLM ngoài (Gemini)

- **Bằng chứng:** D-122 duyệt ở mức tùy chọn, «áp ở S16–S19». `apps/api/src/modules/ai/control/control.service.ts` chỉ nhận
  `external_llm = 'L0'` (giá trị khác trả 422 `NOT_APPROVED`, trạng thái lạ trả 503); không tìm thấy mã gọi Gemini trong
  `apps/api/src` và `db/migrations`. Giá trị `external_llm` trong enum engine của `ai_suggestion` là chỗ chừa.
- **Ảnh hưởng:** hành vi hiện tại chặt hơn mức được duyệt; không dữ liệu nào đi ra ngoài (D-022). Không được trình bày như đã có
  tích hợp LLM ngoài. D-122 viết trần ngân sách chưa chốt, Payload Approval Policy chưa duyệt.
- **Đề xuất:** không đổi D-122; ghi trong tài liệu trình bày «LLM ngoài: được phép theo D-122, chưa cài đặt, luôn tắt (L0)».
- **Phương án khác:** cài adapter (việc mã mới, cần API key của người dùng, che dữ liệu, trần chi phí).

### 3.4. Mục 4 — IoT ingest và simulator

- **Bằng chứng:** `apps/api/src/modules` không có `sim`; migration không có bảng IoT; D-117 cắt S20 (FR-SIM-01…04, SC-501…504).
- **Ảnh hưởng:** phần «adapter HTTP simulator mặc định» của ADR-P05 và «IoT ingest» trong danh sách cổng ở ADR-P01 không được cài.
  Nguyên tắc chỉ giả lập, không điều khiển thiết bị vật lý (D-012) không đổi.
- **Chú thích đề xuất** (ở ADR-P05, kèm một dòng ở ADR-P01): «Hoãn: S20 bị cắt theo D-117; cổng IoT ingest chưa có trong mã; quyết
  định giữ làm hướng mở rộng.»

### 3.5. Mục 5 — giải mã QR

- **Bằng chứng:** `apps/web/src/features/qr-scan/QrScanner.tsx` và `native.ts` chỉ dùng `BarcodeDetector`; máy không hỗ trợ thì
  nhập mã tay (FR-QR-03). `apps/web/package.json` không có `zxing-wasm`; D-101 duyệt `zxing-wasm` 3.1.5 chỉ khi iPhone thử thiếu
  `BarcodeDetector`, và PoC-6 trên thiết bị thật chưa chạy. `ops/deploy/Caddyfile.app` còn mở `'wasm-unsafe-eval'` cho thư viện đó.
- **Ảnh hưởng:** theo ADR-P08 (`BarcodeDetector` không có trên iOS), người dùng iPhone hiện chỉ nhập mã tay. CSP rộng hơn mức đang
  cần.
- **Chú thích đề xuất:** «Hiện chỉ dùng `BarcodeDetector` + nhập mã tay; thư viện giải mã thêm theo D-101 sau PoC-6.»
- **Việc mã kèm theo (không thuộc CR này, cần duyệt riêng):** sau PoC-6 thêm `zxing-wasm`, hoặc bỏ `'wasm-unsafe-eval'` khỏi CSP.

## 4. Câu hỏi cho người dùng

| Câu | Nội dung | Mặc định nếu duyệt cả gói |
|---|---|---|
| Câu 1 | Duyệt thêm chú thích hiện trạng vào ADR cho mục 1, 2, 4, 5? | Có, sau phản biện nếu quyển đã chốt |
| Câu 2 | Mục 3: giữ D-122 và ghi «chưa cài»? | Có |
| Câu 3 | Mục 5: chạy PoC-6 trên iPhone thật trước phản biện? | Có, nếu có máy |

## 5. Checkpoint

- Xong: bằng chứng và văn bản đề xuất cho 5 mục. Mục 6 của `arch.md` §4 (README deploy §0) đã sửa trong cùng PR, không cần duyệt.
- Chưa làm: ghi D-xxx, sửa ADR, mọi thay đổi mã; chưa đo tải worker; PoC-6 chưa chạy.
- Tiếp: người dùng trả lời §4.
