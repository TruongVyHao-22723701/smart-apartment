# Handoff S14-3 (chốt bảo vệ quét hai bước) — 13/11/2026

Nhánh `claude/s14-3-gate-scan` (từ `origin/main` e3d9ad7). Brief gốc: `docs/handoff/codex/slice-15-s14.md` §4; hợp đồng api §9.2; ui-flows §7.

## Đã làm (WIP, chưa PR)

- **Không cần migration**: `sa_app` đã có SELECT/INSERT `gate_scan_log`, UPDATE `access_pass(remaining_uses…)` (migration S14-1).
- BE `apps/api/src/modules/qr`: `gate-scan.service.ts` (check không tác dụng phụ; decide: `admit` kiểm lại + UPDATE nguyên tử + log cùng giao dịch, `deny` cần lý do, chiều ra chỉ ghi `recorded_out`, deny chiều ra → 422; mã tòa khác → `denied_gate`, log không trỏ pass, chỉ `presented_hash`; người tạo hết hiệu lực cư trú → `denied_revoked`; `Idempotency-Key` bắt buộc, body gắn `hashToken` nên không lưu mã thô; cờ `qr.enabled=false` → 409 `QR_DISABLED`), `gate.controller.ts` (`POST /gate/scans/check`, `POST /gate/scans`, `@RateLimit('qr_scan')` theo bảo vệ+cổng; `GET /gates` nay `unit_id` tùy chọn: bảo vệ xem cổng các tòa của mình), `qr.dto.ts` (DTO quét), `gate.service.ts`, `qr.module.ts`.
- Test `apps/api/test/qr/gate-scan.test.ts` (20 ca: check, decide, deny, chiều ra, song song 2 và 8 luồng, revoke đua quét, idempotency, mã thô không lưu, append-only, phân quyền, cờ tắt, GET /gates, rate limit). Lần chạy 2: 18/20 pass; 2 ca lỗi do test (`newResident(buildingB)` cần `hcB`) đã sửa, **chạy lại 2 ca đó** (`-t "names the reason|wrong gate, another"`) rồi cả tệp.
- FE: `features/qr-scan/QrScanner.tsx` (thành phần quét dùng chung, `BarcodeDetector` + nhập tay, không gói mới; `native.ts`/`native.test.ts` dời từ `qr-poc`), `features/qr/GateScanPage.tsx` (UF-G1/G2, route `/gate`, link cho GUARD ở `RoleShell`), test `QrScanner.test.tsx`, `GateScanPage.test.tsx` (CHƯA chạy).

## Còn phải làm

1. `npm run openapi` + `npm run api:client` (tệp sinh `apps/api/openapi.json`, `apps/web/src/api/schema.ts`), `npx prettier --write` rồi `typecheck`, `lint`, `format:check`, `deps:check`, `npm test -w apps/web` (chạy `GateScanPage.test.tsx`, `QrScanner.test.tsx`, `qr-poc`), test API cả `test/qr` + `test:authz` + `scripts/check.ps1`.
2. Xem lại `lastCheck`/`decision` ref trong `GateScanPage` nếu test FE lỗi; kiểm hiển thị mobile (`ui-motion §8`: không animation, reduced-motion không cần).
3. `opus-architect` review (bắt buộc: auth/Policy + song song), ghi tệp review `docs/reviews/`, sửa High/Medium. Điểm cần soi: UPDATE nguyên tử và đọc trạng thái mới sau khi thua đua (READ COMMITTED), `forUnit` đọc cư trú ngoài khóa, rate limit chỉ bước `check`, 404 cho bảo vệ ngoài tòa, nhật ký không có mã thô, deny chiều ra 422 (diễn giải FR-QR-08).
4. PR theo `.github/pull_request_template.md` (Constraint delta: none; Tried and dropped: scan-logs/backfill để S14-4, retention `gate_scan_log`), KHÔNG merge. Dòng đầu `state-history.md` §1, sửa Next trong STATE; `session-retro`; dọn `node_modules`, `docker rm -f sa-s14-3-db`.

## Ngoài phạm vi / để S14-4 (ghi trong PR)

- `POST /gate/backfill`, `GET /gate/scan-logs`, `scanned_at` (client time) — chưa nhận ở `POST /gate/scans`; báo cáo lượt QR; FR-QR-12.
- Retention `gate_scan_log` 12 tháng (handler + GRANT DELETE cho `sa_retention` + trigger): cần migration riêng và opus review; README retention ghi S14 sở hữu.
- `GET /access-passes` cho bảo vệ (`access_pass.read_at_gate`) vẫn 403 (Q3).
- PoC-6 chưa nghiệm thu trên thiết bị thật: nhánh `zxing-wasm` chưa thêm; nếu iPhone thiếu `BarcodeDetector` cần PR riêng (D-101).
- Hợp đồng `ScanOutcomeDto` (decision/result/reason/log_id/remaining_uses/labels) là bổ sung chưa có trong api §9.2: nêu trong PR.

## Môi trường

DB `docker run --name sa-s14-3-db -p 127.0.0.1:55437:5432` (đã `db:reset`), `.env` cổng 55437; test API: `set -a; . ../../.env` trong `apps/api`; máy chậm, chạy test nền (`run_in_background`), tệp QR ~3 phút.
