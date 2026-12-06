# Bàn giao: Trung tâm điều phối sự cố thông minh (flagship, D-176)

Nhánh `claude/flagship-triage` (worktree `E:\SmartApartment\.claude\worktrees\flagship-triage`). Plan: `docs/plan/flagship-ai-0612.md`.
Ràng buộc: không LLM (câu giải thích sinh theo mẫu), không đổi grants, add-only, `Clock`, tệp sinh phải regenerate.

## Đã xong (PR 1, F7 + F2 + lõi F3 backend)
- Migration `20261206070500_ai_incident_cluster.sql` (4 bảng: cluster, member, notice, retrain_run), seed `db/seed/demo-flagship.mjs`
  (`npm run seed:flagship`, 11 phản ánh: 4 mất nước tòa A, 3 thang máy tòa B, 4 lẻ), `TicketBoardReader` (tkt, chỉ đọc),
  `IncidentCenterService` + controller `GET /ai/incident-center/board`, `POST .../clusters/:id/detach|resolve`,
  logic thuần `incident-center.logic.ts` (test `apps/api/test/ai/incident-center-logic.test.ts`, 5 ca đạt).
- Quyết định D-176 đã ghi.

## Còn lại (theo thứ tự)
1. **Kiểm cụm thật trên DB seed**: cần mô hình e5 (`node scripts/ml/fetch-e5.mjs models/e5-small`, cần mạng; không có thì chạy chế độ `rules`).
   Chạy API với `.env` của worktree (DB riêng cổng 5761, container `sa-flagship-db-1`) rồi gọi board bằng `cskh.demo@example.test`.
   Chỉnh `STRONG_SIMILARITY`/`RULES_COSINE` trong `incident-center.service.ts` nếu 4 phản ánh nước không gộp hoặc thang máy dính nước.
2. **F1** gợi ý khi gõ có lý do: mở rộng `ai/ticket-category-preview` (thêm `reasons` = từ/cụm đóng góp TF-IDF, `similar_recent` = số phản ánh
   tương tự trong 2 giờ cùng tòa), cập nhật `apps/web/src/features/tkt/CategoryPredictor.tsx`.
3. **F3 web**: trang bảng điều phối cho CSKH/BQL (`apps/web/src/features/incident-center/`), route + menu thêm cuối registry. "Chấp nhận gợi ý" =
   `PATCH /tickets/{id}` có sẵn (category + priority, If-Match). Nút tách/đóng cụm gọi hai endpoint mới.
4. **F4**: nút "Học lại" cho QTHT (`ai_triage_retrain_run`: leave-one-out LR-only vs LR+kNN trên `ai_category_correction`), audit, hiển thị trước/sau
   trong trang "Đánh giá mô hình" bằng component riêng (chỉ thêm dòng render).
5. **F5**: thông báo trong app cho cư dân trong cụm khi trạng thái đổi (một lần mỗi giai đoạn, bảng `ai_incident_cluster_notice`); cần hook trạng thái
   trong `TicketHooks` (thêm cuối) + `NotificationPort.ticketUpdate`.
6. **F6**: nút "Tạo phiếu kiểm tra rò rỉ" trên `/water-forecast` (tạo ticket on-behalf, nhóm `water`, ưu tiên high) vào hàng đợi.
7. **F8** e2e `DEMO-FLAGSHIP` (`e2e/demo/`), ảnh chụp từng bước; **F9** kịch bản 1 trang (số từ `metrics.json`).
8. Thêm `demo-flagship` vào `ops/deploy/seed-online.sh` + `ops/deploy/README.md` §7 (chạy tay, người dùng đồng ý).

## Lưu ý vận hành
- DB riêng: `docker compose -p sa-flagship` cổng 5761, `.env` trong worktree (git-ignored). Chạy `set -a; . ./.env; set +a; unset APP_ORIGINS` trước `npm run db:*`/`seed:*`.
- Hook `worktree_guard` chặn đổi nhánh khi còn tệp chưa commit: commit trước.
- Mã địa chỉ tầng: seed chỉ có tầng 1–10 (plan ghi "tầng 12–13" là sai).
