# Slice 07 — `S06`: phát hành phí và lõi sổ cái PAY (PAY ledger + FEE)

**Trạng thái:** DRAFT 05/11/2026, Claude tự viết theo D-118. D-002 đã gỡ cho `T08-S06-1…4`. Mục chạm ASK (quy tắc tiền SRS chưa chắc,
PII, gói, chi phí) dừng chờ người dùng. Mẫu: `slice-06-s03.md`. opus duyệt thiết kế `S06-1` trước khi code và PR `S06-1`, `S06-4`.
**Căn cứ:** plan §6 `S06`, §7 `T08-S06-1…4`; FR-FEE-01…11, FR-PAY-03 (phần tự bù); data-model §5, §6 (khóa tiền, phát hành kỳ), §6A;
api §8.5; sequence §2 #06; PoC-2 (job cha/con `SKIP LOCKED`), PoC-7 (service nhận `TxContext`, không sự kiện cho tiền).

## 1. Chia PR (4 PR; `S06-1` merge trước `S07` và trước `S06-2…4`)
| PR | Task | Nội dung |
|---|---|---|
| 1 | S06-1 | PAY lõi: `receivable`, `ledger_entry` (chỉ-thêm, trigger đảo), view số dư, `LedgerService`, `DebtSummaryReader`, đối soát |
| 2 | S06-2 | FEE: `fee_type`, công thức (quản lý, xe, nước bậc, thủ công, làm tròn/VAT cấu hình), nhãn FR-FEE-11, fixture tính tay |
| 3 | S06-3 | `fee_batch`, `fee_notice`, `fee_notice_line`, dự thảo hàng loạt (job), trình/duyệt lô (D-075), màn hình |
| 4 | S06-4 | Phát hành lô qua job cha/con → `receivable` + `applyCredit` + thông báo; căn thiếu chỉ số; benchmark chunk; test song song ghi thu |

## 2. Thiết kế S06-1 (opus đã duyệt 05/11/2026: sửa H1–H3, M1–M7; bản đầy đủ trong ghi chú session)
Module `apps/api/src/modules/pay` (L3, qua `index.ts`; không endpoint ở S06-1). Cổng `DebtSummaryReader` đặt ở `platform/ports` (L0) để AMN không
phụ thuộc PAY; PAY cài.
- Migration `*_pay_ledger.sql`: enum, `receivable` (FK `fee_type`, `billing_period`), `ledger_entry` (FK tổ hợp tới `receivable(id, unit_id)`; `txn_id`,
  `adjustment_id`, `receivable.notice_line_id` chưa FK vì bảng của S07/S06-3 chưa có), CHECK dấu/tài khoản theo `entry_type`, một `charge` mỗi khoản,
  `UNIQUE(reverses_entry_id)`, trigger đảo (§5.4), trigger Dư có không âm (tự lấy khóa căn), `sa_make_append_only`, view `v_receivable_balance`,
  `v_unit_balance`, hàm `pay_lock_unit` (khóa advisory có namespace `pay.unit:`), `GRANT SELECT, INSERT`.
- `LedgerService`: `lockUnits` (id tăng dần), `postReceivable` (idempotent theo `notice_line_id`, khác nội dung ⇒ 409), `outstandingOrdered`
  (hạn thanh toán → `fee_type.alloc_priority` qua `ConfigReader` → id; dùng chung với S07), `applyCredit` (hai chân `credit_apply`, hội tụ).
- `LedgerReconciler.check`: Dư có ≥ 0, khoản không âm, hai chân `credit_apply` cân, mỗi khoản đúng một `charge`.

## 3. Test bắt buộc (S06-1)
Sổ cái chỉ-thêm (`sa_app` không UPDATE/DELETE, trigger chặn cả owner); số nguyên VND; tự bù Dư có (đủ, thiếu, nhiều khoản, data-model §5.3.1 ca 6:
song song với đảo ⇒ `unit_credit` không âm); `postReceivable` idempotent; hai giao dịch song song cùng căn tuần tự (không âm, không nhân đôi);
lỗi cuối luồng ⇒ không còn dòng (PoC-7); `reversal` sai số/căn bị trigger từ chối; `reconcile` bắt fixture sai; `deps:check` xanh.

## 4. Lệnh kiểm
`npm run db:migrate && npm run db:types && npm run openapi && npm run api:client`, rồi `typecheck lint format:check build test test:authz deps:check`
và `scripts/check.ps1`. Trước merge: rebase `origin/main`, đổi timestamp migration sau migration mới nhất.

## 5. Câu hỏi mở
- Q1 (đã chốt): nợ cũ nhất theo `due_date` rồi `alloc_priority`; không thêm cột chụp `cutoff_date` (không lệch DBML).
- Q2: S06-1 không có endpoint (`GET /receivables` thuộc api §8.6, giao S07-2/S07-3). Nếu cần sớm cho UI S06-3 ⇒ thêm ở S07, không ở đây.
- Q3 (cho S07): kỳ ghi sổ (`period_id`) của ghi thu cần nguồn "kỳ hiện tại"; cần cổng L0 `BillingPeriodReader` do MTR cài (sửa MTR, ngoài S06). Đề xuất chủ S07 xin phối hợp.
- Ghi chú opus (code review S06-1): S06-3/4 khi thay thông báo phải đảo hai chân `credit_apply` trước `charge` (M7, "chưa có thu" tính cả `credit_apply`); S07 `move_payment` đảo `credit_apply` trước `credit_in` (trigger Dư có chạy ngay); S06-4 `lockUnits` cả chunk trước vòng lặp và kiểm `buildingId` khớp căn; S07 cân nhắc CHECK `txn_id` cho `allocation`/`credit_in`/`refund`.
