# Bàn giao P1-2 (phiên C, nhánh `claude/gvhd-c-ai`, 06/12/2026)

## Đã có
- `ml/` (PR #280 đã merge): `ml/out/e5_lr_weights.json` (LR 9 nhóm, đầu khẩn/cao, điểm trùng lai), `ml/train.py › blend()` (kNN: k=3, LO .88, HI .96, T .02).
- Lõi embedding `modules/ai/embedding` (#278): `EmbeddingPort.embed(texts,'query')` (đúng như `ml/embed.py`, tiền tố `query: `).
- Migration `db/migrations/20261206032433_ai_ticket_semantic.sql` (đã chạy trên DB riêng `sa-gvhd-c-db`, cổng 5620; `.env` cục bộ trỏ tới nó): `ai_ticket_embedding`, `ai_category_correction`; `schema.ts` đã sinh lại.
- UI sẵn: `TicketDetail.tsx` đã có hộp A1 (TF-IDF) `A1Box`, `TriagePanel` (chọn nhóm), `MergePanel` (POST /tickets/{id}/merge), `TicketPage.tsx` tạo phản ánh (dòng ~274-349).

## Thiết kế đã chốt (làm tiếp theo đúng thế này)
1. `modules/tkt`: thêm `ticket-hooks.ts` (`TicketHooks`: `onCategorySet(fn)`, `categorySet(e)` nuốt lỗi), export trong `tkt.module.ts`/`index.ts`; `TicketService`: tiêm `TicketHooks` (cuối constructor), gọi sau tx của `patch` khi `input.category` khác category cũ; thêm `openForDuplicates(buildingId, excludeId)` (vé mở, `parent_ticket_id` null, 45 ngày, tối đa 40, trả id/description/status/created_at); `CreateTicketDto.category?` (≤40, chỉ lưu vào `ticket.category`). Ghi thay đổi tkt thật nhỏ (phiên A sửa `pushUpdate`/`addComment`).
2. `modules/ai/triage/`: `semantic.ts` thuần (softmax LR, kNN blend, `normText`/`gramCos` giống `ml/train.py`, `maskPii`, điểm trùng `w_e5*cos + w_gram*gram + bias >= threshold`), `e5-lr-weights.ts` sinh từ JSON bằng script (tsconfig không có resolveJsonModule), `triage.service.ts`, `triage.controller.ts`, `triage.module.ts` (đăng ký trong `app.module.ts` cuối danh sách imports).
   - `POST /ai/ticket-category-preview {text}` (cư dân/nhân viên có `ticket.create` hoặc `ticket.create_on_behalf`) → `{available, category, confidence, alternatives[3]}`; `available:false` khi thiếu mô hình, AI tắt (`AiRunGate`), không lỗi. Kill Switch → 403 AI_STOPPED (web ẩn).
   - `GET /tickets/{id}/ai-triage` (`ticket.triage` object-level) → `{state, category{code,confidence,source}, duplicates[{ticket_id,similarity,status,created_at,excerpt}]}`; ca khẩn → `state:'emergency'`, không qua AI (BR-753). Cache vector vào `ai_ticket_embedding`.
   - Học từ sửa nhãn: handler đăng ký vào `TicketHooks` khi khởi động; nếu nhóm CSKH chọn ≠ dự đoán → upsert `ai_category_correction` (văn bản đã che PII, nhãn, vector) + nạp bộ nhớ kNN trong tiến trình. Ghi audit chỉ id.
3. Web: component mới `features/tkt/CategoryPredictor.tsx` (cư dân: debounce 600 ms sau ≥10 ký tự, hiện "Hệ thống đoán: Nước (82%)", cho chọn lại, gửi `category`), `features/tkt/SemanticTriageBox.tsx` (CSKH: gợi ý loại + nút Dùng; "Có thể trùng #x (độ giống %)" + nút Gộp gọi merge). Chèn vào `TicketPage.tsx`/`TicketDetail.tsx` bằng vài dòng.
4. `metrics.json`: đã có `feedback_knn` (thí nghiệm trước/sau).
5. Kiểm: test API (`apps/api/test/ai/triage.test.ts`: LR/kNN thuần, API preview/ai-triage theo vai trò cư dân/CSKH/BQL/kỹ thuật, hook học, thiếu mô hình → available:false) + E2E vai trò; bảng `ROLE_TEST` trong mô tả PR; chạy `npm run sync:main -- --push`; `openapi` + `api:client` regenerate.

## Lưu ý
- Không chạy cả bộ test; test từng tệp (`npx vitest run apps/api/test/ai/triage.test.ts`, có `E5_MODEL_DIR=models/e5-small`).
- Máy tên người dùng có `&` làm hỏng `npx`: dùng `node_modules/.bin` hoặc `npm run`.
- PR #280 đã nói rõ nhãn tập thử do agent soạn; không đổi.

## Tiến độ (cập nhật khi bàn giao, cùng ngày)
Xong và typecheck api PASS: bước 1 (tkt: `ticket-hooks.ts`, hook trong `patch`, `openForDuplicates`, `CreateTicketDto.category`) và bước 2 (`modules/ai/triage/*`: `semantic.ts`, `e5-lr-weights.ts` sinh bằng `node scripts/ml/weights-to-ts.mjs`, `triage.{dto,service,controller,module}.ts`, đăng ký trong `app.module.ts`).
CHƯA làm: `npm run openapi && npm run api:client` (sinh lại `openapi.json`, `apps/web/src/api/schema.ts`); test `apps/api/test/ai/triage.test.ts` (mẫu: `a1-suggest.test.ts`: stub `AiRunGate`, `newSession('ADMIN_CSKH'|'RESIDENT'…)`; chỉ ADMIN_CSKH có `ticket.triage`, RESIDENT có `ticket.create`; cần `E5_MODEL_DIR=models/e5-small`, `.env` cục bộ đã trỏ DB 5620); web (`CategoryPredictor.tsx`, `SemanticTriageBox.tsx` + chèn vào TicketPage/TicketDetail); E2E vai trò; PR. Chưa chạy thử service với DB thật.
