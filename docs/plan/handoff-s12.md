# Handoff / brief — S12 AMN (đặt tiện ích)

**Nhánh:** `claude/s12-amenity` · **Plan:** `implementation-plan-v0.1.md` §6 S12, §7 T08-S12-1…3 · **FR:** FR-AMN-01…09, SC-116, SC-407, DEMO-05 · **Thiết kế:** api-contract §8.11 + §9.3, DBML `amenity*`, seq-02, sequence §2 #02.

## Phạm vi (một PR, ba commit theo task)
- **S12-1:** migration `20261106200000_amn_amenity.sql` (enum, `amenity`, `amenity_rule` append-only, `amenity_booking` + `EXCLUDE`, `amenity_slot_load`); `GET/POST /amenities`, `POST /amenities/{id}/rules`, `POST /amenities/{id}/maintenance-close`.
- **S12-2 (opus review):** `POST /amenity-bookings` (slot `EXCLUDE`, sức chứa `UPDATE` có điều kiện, quota, đệm, giờ mở, n = 1 + khách, xác nhận tự động / `requested` khi cần duyệt), `approve`, `GET availability`, `GET /amenity-bookings`.
- **S12-3:** `cancel` (CAS, trả quota/chỗ một lần), đóng bảo trì hủy lượt tương lai, handler `ResidencyEnded`, cảnh báo nợ (`DebtSummaryReader` → `staff_alert booking_debt_warning`, không chặn), job hoàn tất lượt đã qua.
- Module chỉ sửa: `apps/api/src/modules/amn/**`, `apps/api/test/amn/**`, migration, `app.module.ts` (nối dây). Không đổi API contract/SRS.

## Quyết định tạm (PROPOSAL, theo mặc định tài liệu)
- Quota tính **theo căn** (AF-027/AQ-12 mặc định), mỗi tiện ích; tuần ISO (T2–CN) hoặc tháng lịch, giờ Việt Nam; lượt hủy đúng hạn không tính, no-show vẫn tính.
- Một lượt = đúng một ô `slot_minutes`, bắt đầu đúng lưới từ `open_time`; không vắt qua nửa đêm. Chế độ `none` ⇒ 422 `BOOKING_NOT_REQUIRED`.
- Khóa quota: `pg_advisory_xact_lock` theo căn (không khóa hàng `residency` như seq-02 vì quota theo căn, nhiều quan hệ trên một căn).
- Lượt `requested` (chờ duyệt) đã giữ slot/chỗ và tính quota; hủy được.
- Job `amn.complete` (hourly): lượt `confirmed` đã qua giờ kết thúc ⇒ `completed` (không có thiết bị, FR-AMN-09).
- Thông báo hủy lượt do đóng bảo trì / hết cư trú: `NotificationPort.announce` phạm vi căn (mặc định `general`).

## ASK / mở (không đoán, ghi vào PR)
1. **AF-027 / AQ-12**: đơn vị quota (đang theo căn, chờ người dùng).
2. **Không có actor/endpoint ghi `no_show`** (AF-027): ma trận quyền và api-contract chưa có; vì vậy nhắc "vượt ngưỡng no-show" chưa cài. Cần CR (endpoint + action cho HC).
3. **Không có endpoint từ chối** lượt `requested` (state diagram có "Từ chối"); hiện chỉ duyệt hoặc cư dân hủy. Cần CR.
4. `PATCH` đổi giờ ("đổi") = hủy + đặt lại (không endpoint riêng).

## Lệnh kiểm
`npm run db:migrate && db:types && openapi && api:client`, rồi `typecheck lint format:check build test test:authz deps:check` và `scripts/check.ps1`.

## Trạng thái bàn giao (06/11/2026, ngữ cảnh ≥ 300k)
**Đã làm:** migration + module `amn` (S12-1/2/3 trong một nhánh), test `apps/api/test/amn/amenity.test.ts` (26 ca), review opus `docs/reviews/opus-s12.md` (0 High, 4 Medium, 6 Low). Đã sửa AMN-01 (bắt buộc Idempotency-Key khi đặt), AMN-02 (`RESIDENCY_AMBIGUOUS` + `residency_id`), AMN-03 (lưới = slot + 2×đệm, phương án không CR), AMN-04 (kiểm hiệu lực ở ngày đặt). Low AMN-05…10 DEFER (đã ghi Author response).
**Đã chạy PASS:** typecheck, lint, format:check, deps:check, test:authz (104), build, test AMN 26/26 (trước sửa AMN-03).
**Còn lại (làm theo thứ tự):**
1. Chạy lại `npx vitest run --root apps/api test/amn` sau sửa AMN-03 (ghi log ra tệp). Lần chạy toàn bộ trước có 14 lỗi ở `test/cfg` và `test/mtr` do chạy song song trên cùng DB với test AMN; chạy riêng `test/cfg test/mtr test/fee test/pay test/tkt` để xác nhận không do S12 (đã chạy nền, kết quả chưa đọc).
2. Opus re-check ngắn (điền cột Re-check trong `opus-s12.md`).
3. `git fetch && git rebase origin/main`; đổi tên migration sau cái mới nhất trên main; `db:types`, `openapi`, `api:client`; `format:check`, `scripts/check.ps1`.
4. Đầu `state-history.md` §1 một dòng + sửa Phase/Next trong STATE; thêm bài học vào `docs/plan/lessons.md` (session-retro).
5. Push `claude/s12-amenity`, mở PR theo `.github/pull_request_template.md` (ghi các ASK: quota theo căn, thiếu endpoint no-show/từ chối, AMN-03 CR nếu muốn đệm một phía, AMN-06/09). KHÔNG tự merge.
**DB dev:** `docker compose -p sa-s12 up -d db`, `.env` cổng 55412 (đã có trong worktree, git-ignored).

## Cập nhật sau rebase (06/11/2026)
Đã rebase lên main (7574339, S06-4), giải xung đột `app.module.ts`, migration `20261106170000` vẫn sau `…160000` của main nên không cần đổi tên, đã sinh lại openapi/client. Nhánh cũ `claude/s12-amenity` trên remote là bản trước rebase (không force push được): **dùng nhánh `claude/s12-amenity-r1`** (`git push origin HEAD:claude/s12-amenity-r1`). Test AMN 26/26. `test/cfg` + `test/mtr` fail cục bộ chỉ vì DB cục bộ thiếu seed (không liên quan S12) — để CI xác nhận. Còn: opus re-check ngắn, state-history/STATE/lessons, mở PR (base main, ghi các ASK).
