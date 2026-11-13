# Handoff — T08-S16-2 (A1 gợi ý phân loại ticket)

Nhánh `claude/s16-2-ticket-suggest` (cắt từ origin/main 13/11). Brief S16: `docs/handoff/codex/slice-17-s16.md` §2. Plan §7 `T08-S16-2`.

## Đã làm (13/11, chưa PR)
- Migration `db/migrations/20261113170000_ai_suggestion.sql` (bảng `ai_suggestion` + khóa `ai.a1.confidence_threshold`); `db:types` đã sinh.
- Mô hình cục bộ (không gói mới): `apps/api/src/modules/ai/a1/` — `text.ts`, `model.ts` (TF-IDF + logistic, 3 đầu: nhóm/ưu tiên/khẩn), `ds6.ts` (DS-6 tổng hợp 216 học + 90 thử), `eval.ts` (macro-F1, recall khẩn, ngưỡng), `a1-local-ai.ts` (LocalAiProvider), `suggestion.service.ts` (GET + decision), `suggestion.controller.ts`, `a1.dto.ts`, `a1.module.ts`; nối ở `app.module.ts`; `TicketService.triageFacts` (tkt, chỉ đọc).
- Kết quả đánh giá (test: `test/ai/a1-eval.test.ts` ghi báo cáo khi có `A1_EVAL_OUT`): macro-F1 A1 0,839 so baseline 0,407; recall khẩn 80% so 73%. Siêu tham số chọn bằng CV chỉ trên tập học.

## Còn lại
1. Test DB `apps/api/test/ai/a1-suggest.test.ts` (mẫu `test/tkt/incidents.test.ts`; ghi đè `AiRunGate` và `LocalAiProvider` bằng stub để không đổi trạng thái AI toàn cục): gợi ý + lưu + vé không đổi; baseline khi mô hình lỗi/cờ tắt; Kill Switch ⇒ 403 + `refused_kill_switch`; dưới ngưỡng (config tòa B = 0,99) ẩn gợi ý; từ khẩn ⇒ `urgent_hint` + 1 `staff_alert ai_urgent_hint`, ưu tiên giữ nguyên; ca khẩn (priority_selected urgent / incident) ⇒ không gọi mô hình; quyền (RESIDENT 403, HC tòa khác 404); decision (lưu cặp, replay, 409, trigger quyết một lần, CHECK không cho `urgent`).
2. Chuyển `a1-eval.test.ts` thành test hồi quy (macro-F1 > baseline, recall khẩn ≥ baseline, mô hình không bao giờ đề xuất `urgent`, tất định) và ghi `docs/reports/a1-evaluation-v0.1.md` từ `renderReport`.
3. Xử lý RV-12/RV-13 (docs/reviews/opus-s16-1.md) trong `ai/gateway/payload-guard.ts` (chuẩn hóa JSON, ngân sách 32 KB) + test.
4. FE (`apps/web/src/features/tkt/TicketDetail.tsx`): khối gợi ý A1 (nhóm, ưu tiên, độ tin cậy, nút Chấp nhận/Sửa/Bỏ → `PATCH /tickets/{id}` rồi `POST /ai-suggestions/{id}/decision`), banner cảnh báo khẩn, trạng thái baseline/manual/403 AI_STOPPED; test RTL.
5. `npm run openapi`, `api:client`, rồi `typecheck lint format:check deps:check test test:authz build scripts/check.ps1`; chạy lại `test/tkt/incidents.test.ts` với Kill Switch bật/tắt (SC-111) ghi vào PR; opus-architect review (`docs/reviews/opus-s16-2.md`); PR (Constraint delta: không gói mới; ASK: danh sách nhóm ticket/từ khẩn, ca khẩn = urgent report/incident/urgent priority, A1 chạy khi mở ticket chứ không lúc tạo, "đội" không có trong DBML); STATE + state-history; `session-retro`.

## Quyết định mặc định cần ghi ASK trong PR
Nhóm ticket (9 nhóm giữ chỗ trong `ds6.ts`); ngưỡng 0,5 (`ai.a1.confidence_threshold`, key technical); Kill Switch ⇒ 403 (không baseline), cờ tắt/lỗi ⇒ baseline; quyết định chỉ ghi cặp, ticket đổi qua PATCH có sẵn; A1 chạy khi coordinator mở gợi ý (TKT không import ai, nên không có hook lúc tạo).

## Môi trường
DB `docker run --name sa-s162-db -p 127.0.0.1:5562:5432` (đã migrate + seed); `.env` cổng 5562; test API: `set -a; . ../../.env` trong `apps/api`.
