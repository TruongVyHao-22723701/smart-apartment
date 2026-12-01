# Bàn giao: follow-up mức Thấp (web + suite admin vào CI), 01/12/2026

Lý do bàn giao: ngữ cảnh ≥ 250k (D-119). Giao bởi coordinator `local_d07d60ed-771c-410a-bda0-9b455001789a`.

## Trạng thái
- PR https://github.com/TruongVyHao-22723701/smart-apartment/pull/212 đã mở, nhánh `claude/followup-web-ci-244999`.
- Cả 5 mục đã làm và commit (mô tả PR là bản đầy đủ: What / Tried and dropped / Validation).
- `format:check`, `lint`, `typecheck`, hook `check.ps1`: PASS. Đã `sync:main --no-db` (gồm #206) trước khi push.
- Test cục bộ: NOT RUN (D-137). e2e: NOT RUN.

## Còn lại
1. `get_status` / `bind_pr` cho PR #212; đọc CI `checks` trên đúng head. Không bật auto-merge, không merge (coordinator merge).
2. Chạy skill `code-review` (mức `medium`) trên PR. Không đụng mã auth/Policy hay tiền (chỉ test, cấu hình vitest, README trong
   `auth/admin`) nên không gọi `opus-architect`. Sửa hết finding High.
3. Nếu `checks` đỏ ở bước "Module test suites on a clean database": suite `auth/admin` chạy trong CI lần đầu từ 31/10. Sửa
   test theo hành vi đã duyệt, không nới khẳng định; nếu là lỗi sản phẩm ở auth thì rút
   `apps/api/package.json` (bỏ admin khỏi `test:modules`) và ghi trong PR.
4. Khi xong: chạy `session-retro` (một dòng lessons đã thêm, ledger chưa chạy), xóa tệp bàn giao này, push một lần, sửa dòng
   Validation trong mô tả PR cho đúng kết quả CI.

## Tệp cần đọc (chỉ khi CI đỏ hoặc review nêu)
- `apps/api/src/auth/admin/admin.test.ts`, `apps/api/src/auth/admin/vitest.config.mts`, `apps/api/package.json` (`test:modules`).
- `apps/web/src/features/{fee/FeeBatchPage,ntf/StaffNoticesPage,res/HistoryPage}.tsx` và test cùng thư mục;
  `apps/web/src/app/RoleShell.tsx`.

## Ràng buộc
- Không đụng: PR #207 (`ai/kb`, `IncidentPage`, `platform/db`), QA-25/26/34 (`amn`, `qr`, trang tiện ích/QR/chuyển đồ,
  `ui/dialog.tsx`), DEP-02/03 (`ops/`, `db/seed/`, `Dockerfile`, workflow, `AGENTS.md`, declog).
- Không sửa `docs/plan/STATE.md`. Việc ASK: dừng mục đó, ghi trong PR.

## Câu hỏi mở (không chặn)
- Nhân viên chưa từng cư trú cũng thấy liên kết "Lịch sử của tôi" (bấm vào sinh một `authz.denied`); ẩn chính xác cần
  `/auth/me` trả thêm cờ (đổi API auth). Đã ghi trong PR.
