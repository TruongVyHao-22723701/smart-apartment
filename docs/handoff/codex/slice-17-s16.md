# Brief S16 — AI Gateway (T08-S16-1) và chuẩn bị A1 (T08-S16-2)

Theo D-118 (Claude viết brief ngắn, không cần người dùng duyệt). **D-131 (10/11/2026):** S16-1 chạy sớm, song song
S08/S13, theo lựa chọn người dùng (điều kiện "sau đợt 2" của plan §6 S16 được người dùng bỏ qua). Plan: `implementation-plan-v0.1.md`
§6 `### S16`, §7 `T08-S16-1`. Nguồn: security §11.1–11.2, api §8.13, seq-08, ADR-P06/P15, D-050, D-022, D-122.

## 1. T08-S16-1 (PR này)
- **Module/tệp:** `apps/api/src/modules/ai/gateway/**` (mới), nối ở `app.module.ts`, migration `20261110130000_ai_usage_log.sql`,
  test `apps/api/test/ai/**`. Không endpoint mới ⇒ `openapi.json` / `api:client` không đổi. Không gói npm mới. Không đụng `pay|fee|mtr`, QR.
- **Gateway** (`AiGateway.run`), đúng thứ tự security §11.2 / seq-08: (1) Policy của action thật (`ticket.triage`…; `ai.run.*` không
  phải action vai trò) → (2) Kill Switch ⇒ `AI_STOPPED` + `ai_usage_log.status=refused_kill_switch`; cờ tắt ⇒ bỏ qua, không gọi mô hình
  → (3) chỉ sau đó mới dựng ngữ cảnh (Policy theo đối tượng nằm trong `loadContext` của người gọi, FR-AI-09) → (4) ca khẩn ⇒ không qua AI
  (FR-AI-03) → (5) định tuyến: cục bộ mặc định; nhánh ngoài **luôn đóng (L0)**: PayloadGuard chạy trước, ghi `blocked_by_guard`, không egress,
  chạy tiếp nhánh cục bộ → (6) mô hình cục bộ có timeout; lỗi/timeout/đầu ra sai cấu trúc ⇒ `fallback` (người gọi dùng đường thủ công/baseline).
  Lỗi đọc trạng thái (DB, cờ hỏng) ⇒ từ chối chạy AI, không bắt rồi tiếp tục.
- **PayloadGuard** (chỉ chặn, không cấp phép): không có lược đồ đã duyệt ⇒ chặn mọi payload ngoài (Payload Approval Policy chưa duyệt);
  dò SĐT, email, CCCD/CMND, mã/số căn hộ, ảnh/nhị phân, trường ngoài lược đồ, quá lớn; không trả lại giá trị vi phạm. Che (mask) theo D-122 chỉ làm
  khi nhánh ngoài được bật (hiện không bật).
- **`ai_usage_log`** (chỉ-thêm, `sa_app` chỉ INSERT/SELECT): siêu dữ liệu, không nội dung. Ghi lỗi không làm đổi kết quả từ chối/fallback.
- **Baseline từ khóa** (`KeywordBaseline`): thuần, không AI/DB/mạng; nhóm + `urgent_hint` (chỉ cảnh báo, không đổi ưu tiên, BR-753).
  Bảng nhóm/cụm từ là **PROPOSAL giữ chỗ** vì SRS chưa cố định danh sách nhóm ticket (`ticket.category` là text tự do) — thay bằng danh sách
  đã duyệt mà không đụng bộ so khớp.
- **Test bắt buộc:** bất biến seq §2 #08, NT-G1 (4 loại), NT-G3, NT-G4, AI tắt ⇒ luồng thủ công chạy, ca khẩn không qua mô hình, hỏng trạng thái ⇒ từ chối,
  `ai_usage_log` chỉ-thêm. SC-111: chạy lại `test/tkt/incidents.test.ts` với Kill Switch bật và tắt (kết quả trong PR); `deps:check` đảm bảo TKT không import `ai`.
- **ASK / mở:** (a) danh sách nhóm ticket + từ khẩn do BQL duyệt (baseline đang là placeholder); (b) không có gì khác chặn S16-1.

## 2. Chuẩn bị cho S16-2 (không làm ở PR này)
Blocker: **mô hình cục bộ cho A1 chưa chọn** (ASK người dùng). Giao diện đã có: `LocalAiProvider` (port, mặc định `UnconfiguredLocalAi` luôn
"unavailable" nên baseline chạy), `AiRunRequest.loadContext/validate`, `AiUsageLogger.record({status:'below_threshold'})` cho FR-AI-05,
`KeywordBaseline` làm đối chứng §5.1. S16-2 thêm: bảng `ai_suggestion`, `GET /tickets/{id}/ai-suggestions`, `POST /ai-suggestions/{id}/decision`,
ngưỡng tin cậy qua `config_value`, cảnh báo dấu hiệu khẩn, báo cáo đánh giá trên DS-6.

**PROPOSAL — phương án mô hình cục bộ trong Node (không Python worker), chọn một là ASK:**
| Phương án | Gói mới | Ưu | Nhược |
|---|---|---|---|
| P1. TF-IDF + hồi quy logistic/Naive Bayes viết tay trong TS, huấn luyện trên DS-6 | không | 0 phụ thuộc, nhẹ, giải thích được, đúng cam kết "không ML Worker" | Có thể không hơn baseline; cần DS-6 đủ lớn |
| P2. Embedding đa ngữ nhỏ (vd. multilingual-e5-small, ONNX int8, ~120 MB) qua `onnxruntime-node` hoặc `@huggingface/transformers` + đầu k-NN/logistic | có (cần duyệt) | Hiểu tiếng Việt tốt hơn từ khóa | VPS 2 vCPU/4 GB dùng chung staging+prod: RAM/độ trễ; thêm gói native |
| P3. LLM nhỏ qua sidecar (Ollama…) | container mới | Linh hoạt | Vượt RAM 4 GB, phức tạp — **không khuyến nghị** |
Khuyến nghị: **P1 trước** (không gói), P2 chỉ nếu P1 không vượt baseline trên macro-F1 và người dùng đồng ý gói; luôn có baseline + báo cáo trung thực
(success-criteria §5.1). External LLM (Gemini, D-122) vẫn mặc định TẮT, chỉ dữ liệu tổng hợp, qua PayloadGuard.

## 3. Lệnh kiểm
`db:migrate` · `db:types` · `openapi` · `api:client` · `typecheck` · `lint` · `format:check` · `deps:check` · `npm test` (tuần tự nếu tải) · `test:authz` · `build` · `scripts/check.ps1`.

## Checkpoint
Đã làm: brief + S16-1. Quyết định mới: không (D-131 do coordinator ghi). Còn mở: ASK (a) nhóm ticket; mô hình cục bộ (S16-2). Tiếp: S16-2 sau khi chọn mô hình.
