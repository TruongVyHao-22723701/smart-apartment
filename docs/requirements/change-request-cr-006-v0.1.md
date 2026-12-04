# Change request CR-006 — Thanh toán VietQR qua SePay và tự gạch nợ — v0.1

**Trạng thái:** ĐÃ ĐƯỢC NGƯỜI DÙNG DUYỆT 04/12/2026 (ghi nhật ký qua `declog.py add-log`), áp dụng vào SRS trong PR #238 (PAY-01).
Hướng đã chọn: D-123 (phạm vi SePay), D-165 (làm trước buổi GVHD 05/12, đảo hoãn của D-136 Q4), D-166 (Live có kiểm soát),
D-167 (QR tự vẽ, tài khoản hệ thống do seed tạo). Thiết kế gốc: `docs/plan/kickoff-review-v0.1.md` §C.5.
**Nhãn:** USER DECISION = người dùng đã chọn hướng; PROPOSAL = câu chữ FR/AC đề xuất; SOURCE CLAIM = tài liệu bên thứ ba.

## 1. Vấn đề
1. SRS §1 để "thanh toán thật, trung gian thanh toán" ngoài phạm vi; FR-PAY-07 ghi adapter thanh toán là mô phỏng. Sản phẩm
   chạy online (D-116) và D-123/D-165 yêu cầu cư dân chuyển khoản bằng VietQR, hệ thống tự gạch nợ khi ngân hàng báo tiền vào.
2. Ghi thu tay (FR-PAY-01) và hàng chờ chưa định danh (FR-PAY-04) bắt Kế toán đối chiếu từng giao dịch chuyển khoản.

## 2. Thay đổi đề xuất (USER DECISION hướng, câu chữ PROPOSAL)
| Mục | Hiện tại | Đề xuất |
|---|---|---|
| CR6-01 Phạm vi | Ngoài phạm vi: thanh toán thật, trung gian thanh toán, xử lý thẻ | Trong phạm vi: **thu tiền thật qua chuyển khoản VietQR (SePay)**: nhận báo có qua webhook và tự ghi thu khi khớp; chế độ Live (tiền thật) có kiểm soát theo D-166 (Quản trị HT bật, có lý do và audit, trần mỗi yêu cầu, tài khoản cá nhân thành viên nhóm). Vẫn ngoài phạm vi: thanh toán thẻ, ví điện tử, thu hộ, hoàn tiền tự động, hệ thống giữ tiền của cư dân (tiền vào thẳng tài khoản ngân hàng nhận) |
| CR6-02 FR-PAY-07 | "adapter thanh toán là mô phỏng" | Adapter có ba chế độ cấu hình `mock` (mặc định), `sepay_sandbox`, `sepay_live`; mã giống nhau, chỉ khác cấu hình |
| CR6-03 FR mới | — | Năm FR mới của PAY, số 19 đến 23 (§3) |
| CR6-04 Live | — | Live dùng tài khoản cá nhân của thành viên nhóm, chỉ Quản trị HT bật (có lý do, audit, tắt ngay), trần mỗi yêu cầu cấu hình (mặc định 50.000 đ); giao diện ghi "Chế độ thanh toán thật (demo)" (D-166) |

## 3. Yêu cầu chức năng mới (PROPOSAL)
| Yêu cầu | Nội dung | Acceptance Criteria |
|---|---|---|
| Yêu cầu: FR-PAY-19 | Cư dân có quan hệ cư trú hiệu lực tạo mã VietQR cho kỳ còn nợ của căn mình: số tiền = nợ mở đến hạn muộn nhất của kỳ, mã chuyển khoản ngắn duy nhất, hạn dùng (mặc định 72 giờ). Đổi số tiền thì mã cũ bị thay. Nút "Tôi đã chuyển" chỉ đổi hiển thị | **Given** cư dân căn A còn nợ kỳ K **When** chọn "Thanh toán bằng QR" **Then** thấy QR, ngân hàng, số TK, số tiền, mã; **Given** cư dân căn khác **When** lấy yêu cầu của căn A **Then** 404; **When** bấm "Tôi đã chuyển" **Then** trạng thái "đang chờ xác nhận", không có biên nhận. **T** |
| Yêu cầu: FR-PAY-20 | Nhận webhook của nhà cung cấp: xác thực API key hoặc chữ ký HMAC có dấu thời gian (so sánh hằng thời gian); chỉ nhận tiền vào đúng số TK cấu hình; lưu sự kiện thô một lần theo mã giao dịch nhà cung cấp rồi trả 200 ngay; khớp chạy qua job; không lưu số TK đầy đủ, nội dung không có mã bị bỏ (D-022) | **Given** sai xác thực **When** gọi webhook **Then** 401, không ghi gì; **Given** cùng giao dịch gửi lại **When** nhận **Then** không thêm sự kiện, không thêm phiếu thu; **Given** tiền ra hoặc TK khác **Then** bỏ qua. **T** |
| Yêu cầu: FR-PAY-21 | Khớp đúng mã, đúng số tiền, mã còn hạn, nợ hiện tại không nhỏ hơn số tiền ⇒ tự ghi thu bằng tài khoản hệ thống `PAYMENT_GATEWAY` (phương thức QR ngân hàng), phân bổ theo FR-PAY-02, biên nhận, audit, thông báo cho căn | **Given** chuyển đúng 1.250.000 đ với mã đúng **When** job khớp chạy **Then** một phiếu thu, nợ về 0, audit `payment.gateway_record`, cư dân thấy biên nhận; **Given** hai báo có đồng thời cùng mã **Then** một phiếu thu, cái kia vào ngoại lệ "trùng". **T** |
| Yêu cầu: FR-PAY-22 | Giao dịch không tự ghi được (không mã, mã lạ, trùng, hết hạn, bị thay, thiếu, thừa, nợ đã đổi, chưa có kỳ) vào hàng ngoại lệ; Kế toán/Thủ quỹ trong tòa ghi thu vào căn (toàn bộ số tiền, phần thừa thành Dư có theo FR-PAY-17) hoặc bỏ qua, luôn có lý do, một lần | **Given** chuyển thiếu **When** khớp **Then** vào ngoại lệ "chuyển thiếu", không đổi công nợ; **Given** ngoại lệ đã xử lý **When** xử lý lần hai **Then** 409; **Given** Kế toán tòa khác **Then** 404. **T** |
| Yêu cầu: FR-PAY-23 | Cờ nhà cung cấp `PAYMENT_PROVIDER` và công tắc Live: chỉ Quản trị HT bật/tắt (lý do, audit); Live tắt ⇒ cư dân không tạo được mã; vượt trần ⇒ không tạo mã Live; giả lập "ngân hàng báo tiền vào" chỉ cho Quản trị HT và không có khi Live | **Given** provider Live chưa bật **When** cư dân tạo mã **Then** 409; **Given** số tiền 60.000 đ, trần 50.000 đ **Then** 422; **Given** Live **When** giả lập **Then** 409. **T** |

## 4. Phần SRS/mô hình bị ảnh hưởng
SRS §1 (ngoài phạm vi), FR-PAY-07 (câu chữ), §4 PAY thêm năm FR, nhật ký thay đổi SRS. Thiết kế: DBML TableGroup payment thêm
`payment_intent`, `provider_event`, `payment_gateway_setting`. Ma trận quyền: không thêm action (dùng `receivable.read_own`,
`payment.record`, `payment.assign`, `config.system`). Hướng dẫn vận hành: `ops/deploy/README.md` mục SePay.

## 5. Rủi ro, hạn chế và Open Questions (kèm mặc định)
| # | Nội dung | Mặc định / xử lý |
|---|---|---|
| CR6-R1 | Live nhận tiền thật vào tài khoản cá nhân: không phù hợp vận hành thật cho chung cư | Chỉ demo, người chuyển là thành viên nhóm, số nhỏ; vận hành thật cần tài khoản tổ chức của đơn vị quản lý vận hành (hướng triển khai) |
| CR6-R2 | Quy định tài khoản thanh toán (TT 17/2024/TT-NHNN sửa bởi TT 25/2025/TT-NHNN) | SOURCE CLAIM, chưa đối chiếu vbpl.vn; không thu phí của người thật |
| CR6-R3 | Webhook đến trễ hoặc mất | SePay tự gửi lại; Kế toán vẫn ghi thu tay (FR-PAY-01) hoặc nhập sao kê (FR-PAY-07) |
| CR6-Q1 | Chuyển thừa: tự ghi phần thừa vào Dư có? | Không tự ghi; vào ngoại lệ, Kế toán quyết (an toàn hơn) |
| CR6-Q2 | Giao dịch chưa có tòa (không mã) | Kế toán mọi tòa xem được (không có PII); chỉ vai global được bỏ qua |

## 6. Checkpoint
- **Done:** phạm vi, năm FR mới có AC, câu chữ FR-PAY-07, ảnh hưởng; áp dụng vào SRS trong PR #238.
- **Decisions:** D-123, D-165, D-166, D-167.
- **Open:** không; người dùng đã duyệt 04/12/2026 (sửa câu chữ CR6-01); CR6-Q1, CR6-Q2 dùng mặc định.
- **Next:** sau merge cấu hình SePay theo `ops/deploy/README.md` §11 (căn demo Live: seed online).
