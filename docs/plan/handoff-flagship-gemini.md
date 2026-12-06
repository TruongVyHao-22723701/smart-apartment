# Bàn giao: giải thích flagship bằng Gemini (PR #310) + F8, F9 — 06/12/2026

## Trạng thái
- PR #310, nhánh `claude/flagship-gemini` (worktree `flagship-gemini-1bab85`), quyết định **D-182** (D-181 = F6 #306 trên main).
  Đã merge `origin/main` (e6bd869) bằng tay, sinh lại `openapi.json` và `api/schema.ts`. Worktree không có DB nên `sync:main` không chạy hết.
- Endpoint theo nhu cầu: `GET /ai/incident-center/clusters/:id/summary`, `POST /ai/water-forecast/explain`; nút UI
  `apps/web/src/features/ai-explain/AiExplain.tsx`. Lõi `ai/assistant/llm/llm-explainer.ts`; `LlmModule` toàn cục (một trần 200/ngày chung với trợ lý).
- **Opus review (bắt buộc, LLM/PII):** xong một vòng, không có High. Đã sửa: M1 (nhóm ngoài danh sách cố định thành "Khác",
  `clusterExplainFacts` trong `incident-center.logic.ts`), M2 (`apps/api/test/ai/flagship-explain.test.ts`), L3 (bỏ phản ánh đã đóng), L4 (cụm có báo khẩn
  chỉ dùng câu cục bộ, `local_reason=emergency`), L5 (kiểm cờ A1 qua `mode()`), L6 (cache 10 phút theo dữ liệu gửi đi), L8 (key UI).
  L7 (giải thích nước ghi 2 dòng usage: một local, một external): chấp nhận. **Chưa re-check bởi opus** các sửa này.
- Sau merge main: `WaterLeakCheckModule` (F6) tạo `WaterForecastService`, nên đã thêm `LlmExplainer` vào providers của nó.
- Test cục bộ: `test/ai/llm-explainer.test.ts` + `test/ai/flagship-explain.test.ts` 15/15 PASS (trước merge main). CI `checks` là cổng.
- D-176 có câu "KHÔNG gọi LLM nào (kể cả tóm tắt)": D-182 + một dòng nhật ký ghi rõ việc thay câu đó; `flagship-ai-0612.md` §6 đã gạch.

## Việc còn lại
1. #310: chờ CI xanh trên head; nếu đỏ đọc log (`gh run view --log-failed`), sửa. Cho opus re-check nhanh các sửa M1/M2/L3–L8.
   Sửa mô tả PR: D-182 (không phải D-181), liệt kê findings đã sửa. Báo coordinator số PR + head SHA.
2. **F8** e2e `e2e/demo/demo-flagship.spec.ts` (mẫu `demo-09.spec.ts`, helpers `cast/openMenu/api`): seed `db/seed/demo-flagship.mjs`
   (SCENARIO: 4 phản ánh mất nước tòa A tầng 2–3, 3 thang máy B tầng 2); bước: cư dân gõ → gợi ý; CSKH bảng điều phối thấy cụm,
   chấp nhận gợi ý; dự báo nước → tạo phiếu rò rỉ (F6); đóng cụm → cư dân nhận thông báo (F5); ảnh chụp từng bước. Nút giải thích AI: kiểm
   `explanation_source` = local trên CI (không có khóa). Cần thêm `demo-flagship` vào `ops/deploy/seed-online.sh` (chạy tay, người dùng đồng ý).
3. **F9** `docs/plan/flagship-demo-script.md` 1 trang. Số chốt (đọc lại `ml/out/metrics.json`, test n=273, dữ liệu tổng hợp):
   phân loại macro-F1 0,825 (trộn) / 0,819 TF-IDF / 0,784 e5; trùng lặp pair_lr P 0,979 R 0,945 F1 0,962 (e5 cosine R 0,46);
   kNN: sau 10 lần sửa, 80% câu đã sửa được đoán đúng khi gõ lại. Nước (`ml/water_forecast/out/monthly_metrics.json`, BDG2 120 đồng hồ):
   MASE 0,80 so với naive; PR-AUC lai A3+ML 0,49 so với A3 0,44. LEAD1.0: forecast_residual PR-AUC 0,27 so với A3 0,06 (chuyển giao, chưa kiểm trên chung cư thật).
