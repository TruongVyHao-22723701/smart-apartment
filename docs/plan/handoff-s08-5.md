# Handoff S08-5 (đóng sổ kỳ + điều chỉnh sau đóng sổ; DEMO-06) — 10/11/2026

Brief ngắn cho session làm T08-S08-5 (plan §7 dòng `T08-S08-5`: PAY, cỡ S, rủi ro TB, opus review). Phụ thuộc: S08-3 và S08-4
merge (số PR ở `docs/plan/handoff-s08.md`). Là task cuối của đường găng S08; xong thì S13 (nghiệm thu đợt 1) mở.
Không đụng QR (S14), MTR ngoài phần đọc kỳ, hay ASVS/header (L0B-12).

## Mục tiêu
- `POST /billing-periods/{id}/close` (api-contract dòng ~180, action `billing_period.close`, Idempotency-Key): đóng sổ tài chính
  kỳ khi đủ checklist 4 điều kiện FR-PAY-18 (SRS dòng ~203, BR-505, O-01, SC-107):
  1. mọi thông báo của kỳ đã phát hành hoặc hoãn có lý do;
  2. không còn `adjustment` `pending` gắn với kỳ (`origin_period_id` hoặc kỳ ghi sổ dự kiến) ⇒ 409;
  3. hàng chờ chưa định danh (FR-PAY-04) đã rà soát (cách đo: xem data-model; không rõ ⇒ ASK);
  4. có báo cáo đối soát đính kèm (`file_object` purpose phù hợp).
  Nợ chưa thu **không** chặn đóng sổ, vẫn thu được (ghi vào kỳ chưa đóng sớm nhất, FR-PAY-14).
- Người đóng: Trưởng/phó BQL. Ghi `billing_period.financial_closed_at`/người đóng, audit, (có thể) thông báo nội bộ.
- Điều chỉnh sau đóng sổ (FR-PAY-14/15): đã có ở S08-1/S08-3 (ghi kỳ mở sớm nhất); S08-5 chỉ thêm test DEMO-06 xuyên suốt.

## Mã có sẵn để dùng lại
- `LedgerService.lockPeriodExclusive` (đóng sổ khóa kỳ exclusive; mọi bút toán khóa shared) — thứ tự khóa data-model §6:
  kỳ → căn. Đọc checklist **sau** khóa exclusive.
- `BookingPeriodSource` (`earliestOpenFrom`, `get`, `currentFor`), `mtr/period.service.ts` (đọc kỳ, cột `financial_closed_at`).
- `LedgerReconciler.check` (chạy trong test sau mỗi ca); báo cáo đối soát có thể là kết quả `check` + tổng kỳ.
- Mẫu test: `apps/api/test/pay/adjustment.test.ts` (setup 1–325), `apps/api/test/pay/reversal.test.ts` (kỳ đóng ⇒ kỳ mở sớm nhất,
  một kỳ 2026-12 sẵn để ghi sau đóng).

## Test bắt buộc
Checklist từng điều kiện thiếu ⇒ 409 (mã riêng mỗi điều kiện); đủ checklist + còn nợ ⇒ đóng được, nợ vẫn mở và vẫn thu (ghi kỳ sau);
đóng hai lần ⇒ 409; đóng ∥ duyệt điều chỉnh/ghi thu cùng kỳ (`Promise.all`) ⇒ không bút toán nào lọt vào kỳ đã đóng;
quyền: KẾ TOÁN không đóng được (403), tòa khác 404; reconciler = [] sau mỗi test; DEMO-06 (kịch bản đầu-cuối).

## Câu hỏi mở (ASK nếu chạm)
- "Hàng chờ chưa định danh đã rà soát" đo bằng gì (không còn giao dịch `unidentified` của kỳ, hay một dấu "đã rà soát")?
- Đóng sổ một kỳ có cần các kỳ trước đã đóng không (thứ tự đóng)?
- Mở lại kỳ đã đóng: ngoài phạm vi (không có FR) — mặc định không làm.

## Lưu ý môi trường
DB riêng mỗi worktree (`docs/plan/lessons.md`); test tuần tự `vitest --no-file-parallelism`; pool `query_timeout` 2 s làm test song
song chập chờn khi cả bộ chạy cùng lúc.

## Tiến độ (13/11/2026, session S08-5)
- Nhánh `claude/s08-5-period-close` (rebase trên `291793b`), commit `feat(pay): close a billing period financially (S08-5)`.
- Đã làm: migration `20261113100000_pay_period_close` (grant cột đóng sổ, trigger chặn ghi `ledger_entry`/`receivable` vào kỳ
  đã đóng, khóa cột sau đóng); cổng MTR `BillingPeriodCloser` → PAY `PeriodCloseStore` (`pay-period.ts`); `PeriodCloseService`
  (`/reconciliation` KẾ TOÁN, `/close` BQL toàn dự án); `BookingLock` cho ghi thu/gán hàng chờ (kỳ shared trước căn), FEE issue chunk
  lấy kỳ shared; `ProjectReader.buildingsOf`; test `apps/api/test/pay/period-close.test.ts` (12 ca, đạt).
- Mặc định PROPOSAL (ghi PR): "hoãn có lý do" chưa có trạng thái ⇒ thông báo chưa phát hành chặn; đóng theo thứ tự; chỉ sau ngày
  chốt; dòng sao kê chưa ghép tính là hàng chờ; báo cáo = tệp tải lên + reconciler sạch; không mở lại kỳ.
- DB test: container `sa-s085-db` cổng 5485 (`.env` riêng); bộ test đầy đủ cần `db:reset` (có seed) trước.
- Còn: kết quả `npm test` toàn bộ, review opus (`docs/reviews/opus-s08-5.md`), PR, merge, STATE/history, session-retro.
