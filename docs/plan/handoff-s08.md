# Handoff S08 (PAY điều chỉnh/đảo/đính chính/đóng sổ) — 06/11/2026

**Nhánh:** `claude/s08-1-adjustment` (worktree `epic-antonelli-1e39b2`, cắt từ `main` db8dbfa). Commit WIP, **chưa build/test**.
DB riêng: `docker compose -p sa-s08 up -d db`, cổng 5458 (`.env` đã sửa, git-ignored; worktree mới thì chép `.env` và `npm ci`).
Đặc tả trích nguyên văn (SRS FR-PAY-11…18, FR-MTR-09, api §8.4–8.6/§9.4/§9.4a, DBML, seq-04/05, NT-E4/E6/E7/D2, UF, D-076/077/081/083/124/125):
`C:\Users\T&T\AppData\Local\Temp\claude\18482e2d6d111edf\82486480-2598-461f-b288-40ae9f67c72f\scratchpad\s08-spec.md` (78 KB, đọc theo mục; nếu mất thì grep lại nguồn).
Đọc thêm: `docs/reviews/opus-g3-rv-01-recheck.md` (RC-01…07), data-model §5.2–§5.4, §6.

## Thứ tự và mặc định (từ coordinator)
S08-1 → S08-2 → S08-4 → S08-3 → S08-5, mỗi task một PR, review opus (`docs/reviews/`), sửa hết High/Medium, không tự merge.
Mặc định tạm: RC-06 Dư có fungible; RC-02 lớp bảo vệ chặn cả khi C=0 + log; D-124 hold → S07/S13, issue_rest; AF-018 FIFO.
RC-01 bắt buộc ở S08-3: `u = COALESCE(payment_txn.unit_id, payment_assignment.unit_id)`, kiểm mọi dòng sổ cái của T thuộc u, ca 14.

## S08-1 đã viết (chưa chạy typecheck)
- `db/migrations/20261106180000_pay_adjustment.sql`: enum `adjustment_kind`, bảng `adjustment` (theo DBML + **`target_receivable_id`** PROPOSAL),
  trigger chỉ đổi `status`/`booking_period_id` từ `pending`, cấm DELETE, FK `ledger_entry.adjustment_id`. Đã migrate + `db:types`.
- `pay/notice-facts.ts`: `NoticeFactsRegistry` (FEE đăng ký lúc khởi động, như `FileReferenceRegistry`; tránh vòng FEE↔PAY).
- `pay/booking-period.source.ts` + `apps/api/src/pay-period.ts` + `mtr/period.reader.ts`: thêm `get`, `earliestOpenFrom` (FR-PAY-14: kỳ chưa đóng sổ sớm nhất từ kỳ gốc).
- `pay/ledger.service.ts`: `lockPeriodShared/Exclusive` (khóa tư vấn `pay.period:{id}`; đóng sổ S08-5 lấy exclusive), `netCharge`
  (= receivable.amount + Σ adjust_notice đã duyệt), `receivableBalance`, `postNoticeAdjustment` (dòng `adjustment` có dấu; âm ⇒ tái phân loại
  `adjustment` +N receivable và `credit_in` +N unit_credit, cùng `adjustment_id`, FR-PAY-17).
- `pay/adjustment.dto.ts`, `pay/adjustment.service.ts` (request/approve/reject/list; chỉ `adjust_notice`, kind khác ⇒ 422 `KIND_NOT_SUPPORTED`;
  duyệt cuối: khóa kỳ shared → khóa căn → đọc lại notice `issued`, `netCharge + amount ≥ 0`, ghi sổ, `announce` KIND_ADJUSTMENT kèm `feeNoticeId`).

## S08-1 còn lại
1. `pay/adjustment.controller.ts`: `POST /adjustments` (201, Idempotency-Key bắt buộc), `POST /adjustments/{id}/approve`, `/reject` {reason}, `GET /adjustments`
   (mẫu `payment.controller.ts`; `@RequireAction` theo action; approve dùng action động ⇒ xem cách batch controller khai nhiều action).
2. `pay.module.ts`: thêm controller, `AdjustmentService`, `NoticeFactsRegistry` (export), `ApprovalPort` có sẵn qua platform? (kiểm `batch.service` lấy từ đâu).
   `pay/index.ts` export `NoticeFactsRegistry`, `type NoticeFacts`. `pay.files.ts` đăng ký `adjustment.evidence_file_id`.
3. FEE: provider `PayNoticeFacts implements OnModuleInit` gọi `registry.register({ get })` đọc `fee_notice` + `fee_notice_line` (id, unit, building, period, status, lineIds);
   thêm vào `fee.module.ts` providers.
4. Test `apps/api/test/pay/adjustment.test.ts` (mẫu `test/pay/debt.test.ts`/`ledger.test.ts`, khoản phải thu qua cổng S06-1 không chèn thẳng):
   thiếu lý do/chứng cứ 422; tự duyệt 403 SEPARATION_OF_DUTIES (NT-D2); BQT bật ⇒ chờ BQT; từ chối cần lý do; giảm sau khi đã thu đủ ⇒ Dư có (ví dụ 80.000 thu đủ, −20.000 ⇒ nợ 0, Dư có 20.000);
   kỳ gốc đã đóng ⇒ ghi vào kỳ chưa đóng sớm nhất (FR-PAY-14); notice `replaced` khi duyệt ⇒ 409; replay idempotency; **afterEach `LedgerReconciler.check()` rỗng**; thông báo cư dân có `fee_notice_id`.
5. `openapi`, `api:client`, typecheck/lint/format/deps:check/test/test:authz; review opus → `docs/reviews/opus-s08-1.md`; PR (template); không merge.

## Câu hỏi/PROPOSAL ghi vào PR S08-1
- `target_receivable_id` (cột + trường request tùy chọn) chưa có trong DBML/api §9.4 ⇒ cần CR nhỏ.
- `negative_to_credit` không nhận qua API (tái phân loại tự động khi duyệt). Dư có sinh ra không tự bù nợ khác ngay (bù ở lần phát hành sau, như S06-4).
- Thông báo cư dân không chứa lý do (có thể chứa tên người). Điều chỉnh được cả thông báo chưa có thu (BR-502 "được" thay thế, không bắt buộc).
- Ghi thu S07 (`payment.service`, `queue.service`) chưa lấy khóa kỳ shared ⇒ S08-5 phải thêm để đóng sổ không đua với ghi thu.
