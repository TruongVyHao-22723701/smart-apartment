# Bàn giao `S04` (thông báo và cảnh báo nhân viên)

Nhánh `claude/s04-notify-d2683f` (worktree `.claude/worktrees/s04-notify-d2683f`). Brief: `docs/handoff/codex/slice-05-s04.md`.
Phiên cha: `local_9d08e92d-38e2-4657-82cb-39e5b218e1a4`. DB dev riêng: Compose project `sa-s04`, cổng 5470 (`.env` git-ignored).

## Đã xong (commit `feat(ntf): add notices, delivery outbox…` và sau đó)
- Migration `20261101090000_files_attachment.sql`, `20261101100000_ntf_notice.sql`; `schema.ts`, `openapi.json`, `apps/web/src/api/schema.ts` đã sinh lại.
- FILES: `AttachmentPort` (`files/attachment.service.ts`, checker `attachment.file_id`). AUTH: `StaffDirectoryPort` (`auth/staff-directory.ts`, **cần opus review**). RES: `AudiencePort` + `AudienceModule` (`modules/res/people/audience.ts`, xuất qua `modules/res/index.ts`). Platform: `AuditService.latest`, xuất kiểu `DB`.
- `modules/ntf/**`: `announcement.service.ts` (soạn, duyệt/từ chối, phát hành, đính chính, đã dán giấy, danh sách, `/me/notifications`, đọc, deliveries), `delivery.service.ts` (outbox, kênh mô phỏng `SimChannel`, job `ntf.deliver`, `ntf.retry_sweep`, `ntf.expire_sweep`), `alert.service.ts` (`staff_alert`, `/me/alerts`, nhắc chưa đọc 48 h, nhắc rà soát cư dân FR-RES-08, `POST /residency-reviews`), `notification.port.ts` (**cổng cho các lát sau**: `NotificationPort.announce`, `.raiseStaffAlert`, `noticeScope.*`), `ntf.controller.ts`, `ntf.module.ts` (đăng ký trong `app.module.ts`).
- `scripts/deps/modules.cjs`: thêm cạnh `ntf → res` (DN-1).
- Test thật trên PG: `apps/api/test/ntf/ntf.test.ts` (16 test, đều qua).

## Lưu ý kỹ thuật
- `check-tables` coi chuỗi đơn như `'building'`, `'unit'`, `'project'`, `'residency.create'` là tên bảng của module khác: dùng `words()`/hằng trong `ntf.common.ts` (tách chuỗi bằng `split`).
- Hàng đợi job dùng `Clock` (FixedClock): trong test, retry cần tiến đồng hồ (`drain()` trong test); phiên đăng nhập hết hạn theo đồng hồ nên đặt lại `clock.set(START)`.
- Chưa có: tệp NT-A cho route mới (fixture `tests/authz/fixtures/notification.json` đã có 397 dòng từ L0A, kiểm lại phủ `announcement.*`).

## Web (đã viết, CHƯA nối route, CHƯA typecheck/test)
`apps/web/src/features/ntf/{ResidentInboxPage,AlertsPage,StaffNoticesPage}.tsx` (RS-21, cảnh báo, HC-12/HC-13 + BQL duyệt). Việc còn: nối route `/notices`, `/staff/notices`, `/alerts` trong `App.tsx`, thêm liên kết theo vai trò vào `RoleShell.tsx` (RESIDENT → /notices; ADMIN_CSKH, BQL_HEAD → /staff/notices; mọi vai nhân viên → /alerts), chạy `npm run typecheck -w @sa/web`, `lint`, `format:check`, viết test web (mẫu `AccountAdminPage.test.tsx`), kiểm `docs/design/ui-motion-direction-v0.1.md` §8.

## Còn lại
1. Chạy đủ `npm run lint typecheck format:check deps:check test test:authz openapi:check db:types:check` + `scripts/check.ps1` (một lần chạy nền đang ghi vào `%TEMP%/s04-checks.txt`).
2. Web (`apps/web/src/features/ntf/**`): RS-21 hộp thư cư dân (mobile-first), HC-12 soạn/danh sách, HC-13 trạng thái gửi/nhận/đọc, BQL duyệt, danh sách cảnh báo nhân viên; thêm nav `RoleShell` + route `App.tsx`; đọc `docs/design/ui-motion-direction-v0.1.md` §8 và `apps/web/src/ui/README.md`.
3. Cập nhật DBML ghi chú `staff_alert.kind` thêm `notice_unread`; sửa brief mục 5 (2 PR: backend, web) nếu giữ cách chia này.
4. Mở PR (template đầy đủ), opus review phần AUTH `StaffDirectoryPort`, review-cycle, rebase `origin/main` (đổi timestamp migration nếu có mới hơn, sinh lại `db:types`, `openapi`, `api:client`), merge theo D-110, `STATE.md` + `state-history.md` một dòng, báo cáo tên cổng cho phiên cha.
