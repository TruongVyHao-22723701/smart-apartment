# Handoff — T08-S16-2 (A1 gợi ý phân loại ticket)

Nhánh `claude/s16-2-ticket-suggest` (cắt từ origin/main 13/11). Brief S16: `docs/handoff/codex/slice-17-s16.md` §2. Plan §7 `T08-S16-2`.

## Đã làm (13/11, chưa PR)
- Migration `db/migrations/20261201090000_ai_suggestion.sql` (bảng `ai_suggestion` + khóa `ai.a1.confidence_threshold`); `db:types` đã sinh.
- Mô hình cục bộ (không gói mới): `apps/api/src/modules/ai/a1/` — `text.ts`, `model.ts` (TF-IDF + logistic, 3 đầu: nhóm/ưu tiên/khẩn), `ds6.ts` (DS-6 tổng hợp 216 học + 90 thử), `eval.ts` (macro-F1, recall khẩn, ngưỡng), `a1-local-ai.ts` (LocalAiProvider), `suggestion.service.ts` (GET + decision), `suggestion.controller.ts`, `a1.dto.ts`, `a1.module.ts`; nối ở `app.module.ts`; `TicketService.triageFacts` (tkt, chỉ đọc).
- Kết quả đánh giá (test: `test/ai/a1-eval.test.ts` ghi báo cáo khi có `A1_EVAL_OUT`): macro-F1 A1 0,839 so baseline 0,407; recall khẩn 80% so 73%. Siêu tham số chọn bằng CV chỉ trên tập học.

## Cập nhật 13/11 (commit thứ 2): xong thêm
- Test DB `apps/api/test/ai/a1-suggest.test.ts` (10 ca, PASS với DB local), `a1-eval.test.ts` hồi quy (6 ca, PASS), báo cáo `docs/reports/a1-evaluation-v0.1.md` đã sinh.
- RV-12/RV-13 (docs/reviews/opus-s16-1.md) đã sửa trong `ai/gateway/payload-guard.ts` + test trong `guard-baseline.test.ts` (21 ca PASS).
- `openapi.json` và `apps/web/src/api/schema.ts` đã sinh lại (cần sinh lại nếu rebase đổi API).

## Còn lại
1. **FE** (`apps/web/src/features/tkt/TicketDetail.tsx`, `TriagePanel`): thiết kế đã chọn — TriagePanel tự `GET /tickets/{id}/ai-suggestions` (mock test mặc định trả `{data: undefined}` ⇒ ẩn panel), hiện hộp gợi ý theo `state` (suggested: nhóm/ưu tiên/độ tin cậy + nút "Dùng gợi ý" điền form; below_threshold, baseline, manual, emergency, lỗi 403 AI_STOPPED ⇒ thông báo "AI tạm dừng, phân loại tay"), banner `role=alert` khi `urgent_hint` (ưu tiên không tự đổi); khi submit PATCH thành công thì `POST /ai-suggestions/{decision_id}/decision` {human_category, human_priority} bọc try/catch (lỗi AI không chặn luồng thủ công). Nhãn nhóm: bảng `CATEGORY_LABEL` trong `labels.ts` (9 nhóm: electric water elevator security cleaning noise parking facility other). Thêm test RTL vào `TicketPage.test.tsx`.
2. Chuẩn bị PR: `git fetch -q`, rebase/merge `origin/main`, kiểm migration `20261113170000` còn sau mọi migration trên main (đổi tên nếu không), `db:migrate` `db:types` `openapi` `api:client`; `typecheck lint format:check deps:check test test:authz build` + `scripts/check.ps1` + `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` (0 ERROR; docs/reports mới); chạy `test/tkt/incidents.test.ts` với Kill Switch bật rồi tắt (chèn `ai_control_event` kill_switch on/off bằng owner) ghi kết quả SC-111 vào PR.
3. `opus-architect` review (giao danh sách tệp, bảo ghi `docs/reviews/opus-s16-2.md` trước lượt ~20), sửa High/Medium; mở PR (không merge, theo giao việc), Constraint delta: không gói mới, D-133 không dùng; ASK như dưới; STATE + `state-history.md` một dòng; `session-retro`.

## Quyết định mặc định cần ghi ASK trong PR
Nhóm ticket (9 nhóm giữ chỗ trong `ds6.ts`); ngưỡng 0,5 (`ai.a1.confidence_threshold`, key technical); Kill Switch ⇒ 403 (không baseline), cờ tắt/lỗi ⇒ baseline; quyết định chỉ ghi cặp, ticket đổi qua PATCH có sẵn; A1 chạy khi coordinator mở gợi ý (TKT không import ai, nên không có hook lúc tạo).

## Môi trường
DB `docker run --name sa-s162-db -p 127.0.0.1:5562:5432` (đã migrate + seed); `.env` cổng 5562; test API: `set -a; . ../../.env` trong `apps/api`.
