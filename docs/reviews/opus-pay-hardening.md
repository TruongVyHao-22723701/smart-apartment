# Review — claude/pay-hardening (opus)

Reviewed at: nhánh `claude/pay-hardening` @ 3e82b91 (base `origin/main` @ e3d9ad7) + thay đổi chưa commit
`objectType: 'evidence_file'` trong `apps/api/src/modules/pay/pay.files.ts`. Phạm vi: D-134 (1)(4), backlog #164.

## Kết luận
Không có High. 1 Medium, vài Low. Thứ tự khóa, rollback 409 và luật đọc chứng từ đúng; có thể merge sau khi xử lý
(hoặc ghi nhận) Medium.

## Đã kiểm (FACT, đọc mã)
- `payment-correction.ts:323-341` postRefund: `bookingPeriod` lấy khóa kỳ shared (`:142`) rồi `lockUnits` → đúng thứ
  tự data-model §6 (kỳ → căn). Đường approve chỉ khóa hàng `adjustment` (FOR UPDATE) trước đó, không khóa căn
  (`adjustment.service.ts:746-785`), như trước.
- `applyCredit` (`ledger.service.ts:281-311`) ghi cặp `credit_apply` không `txn_id`, `period_id` = kỳ ghi sổ đang mở;
  bất biến reconciler (hai chân bằng nhau, Dư có ≥ 0, phải thu ≥ 0) giữ nguyên. Bù vào phải thu của kỳ cũ bằng bút
  toán ở kỳ mở là cùng mẫu với `allocation` của thu tiền.
- Sau `applyCredit`, nợ còn > 0 ⇒ Dư có đã về 0; kiểm `REFUND_UNIT_HAS_DEBT` chỉ là mã rõ hơn cho trường hợp mà
  `ledger.postRefund` (`:772-775`) cũng sẽ từ chối. Số hoàn so với Dư có sau bù được kiểm lại dưới khóa căn.
- 409 ném trong cùng `tx.run` của approve ⇒ bù nợ, quyết định duyệt, idempotency đều rollback; test
  `reversal.test.ts` (căn `w`) xác nhận số dư không đổi.
- Đua hoàn/thu: cả hai đi kỳ shared → căn; hai đề nghị hoàn được tuần tự hóa bởi khóa căn ở `requestRefund`
  (`unitBalance` khóa căn trước khi đọc `pending`).
- `adjustment.service.ts:415-438`: `credit − min(credit, debt) − held`; `REFUND_UNIT_HAS_DEBT` khi số tiền vừa trong Dư
  có thô nhưng vượt phần còn lại sau bù, ngược lại `REFUND_EXCEEDS_CREDIT`. Đúng D-134 (4).
- `pay.files.ts` resolver: tra theo `evidence_file_id = file.id` nên không rò tệp của module khác cùng purpose
  `evidence`; phạm vi tòa qua `res.buildingId`; BQT chỉ đọc khi đã có bước 2 (khớp `visible()` của list); `decide`
  thuần, không ném, `*_bqt` trả deny khi cờ BQT tắt (`policy.service.ts:64`) ⇒ không DoS. Không bypass uploader-only:
  nhánh uploader chỉ áp dụng khi tệp chưa được tham chiếu (`file.service.ts:251-253`). Audit chỉ có id nguồn, không PII.
  `audit_log.object_type` không có CHECK ⇒ đổi tên `evidence_file` an toàn.

## Findings
| Mức | Vị trí | Vấn đề | Đề xuất |
|---|---|---|---|
| Medium | `payment-correction.ts:390-396` | Phần Dư có bị bù vào nợ (`offset.appliedVnd`) không được báo cho cư dân. Ví dụ Dư có 50k, nợ 30k, hoàn 20k: thông báo "đã hoàn 20k, Dư có còn 0" — 30k biến mất không lời giải thích (FR-PAY-16 minh bạch số dư). | Khi `appliedVnd > 0` thêm câu "đã bù X vào khoản nợ của căn" vào body (không tên nhân sự, D-022). |
| Low | `ledger.service.ts:291-305` (gọi từ `payment-correction.ts:330`) | Dòng `credit_apply` của lần bù không mang `adjustment_id` ⇒ màn chi tiết điều chỉnh (`view`) không hiện phần bù; chỉ audit có tổng `credit_offset_vnd`. | Chấp nhận (cùng mẫu issue job) hoặc ghi thêm id bút toán vào audit. |
| Low | `pay.files.ts:69,82` | Ghi audit cho mọi lần đọc được phép, kể cả tệp do chính người đó tải (comment nói "someone else's"); mỗi GET một dòng; audit vẫn commit khi nội dung tệp thiếu (500). | Sửa comment hoặc bỏ qua khi `file.uploadedBy === actor.userId`. |
| Low | `pay.files.ts:62-66` vs `adjustment.service.ts:894-905` | Kế toán khác cùng tòa thấy đề nghị trong list nhưng 404 khi mở chứng từ (chặt hơn list). An toàn, nhưng nên ghi là quyết định có chủ ý. | Ghi PROPOSAL trong handoff/PR. |

## Giả định (ASSUMPTION, chưa kiểm)
- `v_unit_balance.receivable_vnd` dùng cùng tập phải thu `balance > 0` với `outstandingOrdered`; nếu lệch, kiểm nợ
  sau bù có thể chặn hoàn sai.
- `evidence_file_id` bắt buộc ở DTO đề nghị hoàn (D-134 (4)) — có từ trước, không nằm trong diff.

## Author response
- Medium (thông báo hoàn): sửa, thêm câu "đã được bù vào nợ" khi `offset.appliedVnd > 0`; test ở `reversal.test.ts` (D-134 (4)).
- Low (`credit_apply` không mang `adjustment_id`): giữ, bù đã nằm trong audit `credit_offset_vnd`; ghi vào backlog (màn chi tiết).
- Low (audit mọi lần đọc): giữ có chủ ý (kể cả người yêu cầu); sửa comment.
- Low (kế toán khác 404): quyết định có chủ ý, ghi PROPOSAL trong PR (chặt hơn danh sách).
