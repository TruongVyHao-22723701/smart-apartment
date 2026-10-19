# Review — TASK-007 #3 hợp đồng API (Codex, 19/10/2026)

**Scope:** `docs/design/api-contract-v0.1.md`; đối chiếu với `permission-matrix.json`, security-design, data-model/DBML, AC SRS và tiêu chí Gate 3 liên quan. Đây là review hợp đồng thiết kế, không phải kiểm ứng dụng.

**Branch + commit SHA reviewed:** `claude/design-data-model@adf60e51387f810de952605557211f04114785d8` (PR [#5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5)); base `main@5a508b4e0bec9076294ecdc11d2d06b9c2fdd195`. API được thêm ở `claude/design-data-model@c443a8885d11a6aac3f6d3f50ec00df0c41812e3`, cập nhật ánh xạ Gateway ở bản sửa tiếp theo. Reviewer dùng worktree riêng, nhánh `codex/review-design`.

**Not reviewed:** không có OpenAPI/schema đầy đủ để chạy kiểm hợp đồng; không chạy HTTP, migration, Policy thật, tải/đồng thời hoặc PoC thư viện. Không xác minh độc lập SOURCE CLAIM về thư viện/tiêu chuẩn ở §3/§10; không cài gói, không upload schema/dữ liệu, không đánh giá viewer HTML hoặc ERD render. Không làm #4/#5 hay mã ứng dụng.

**Rule:** chỉ ghi review, không sửa nguồn thiết kế hoặc quyết định APPROVED. Tác giả xác minh và phản hồi; người dùng quyết định. Các trace dưới đây diễn giải đặc tả, không khẳng định đã khai thác lỗi ở một ứng dụng đang chạy.

## Kết luận

**4 findings: 2 High, 2 Medium; chưa nên duyệt/merge toàn PR #5.** Bảy findings cũ của #1/#2 đã đóng ở mức thiết kế, xem [re-check riêng](codex-task-007-data-security.md#re-check-bổ-sung--đóng-rv-02rv-06). Đếm đúng 164 endpoint duy nhất; cột FR có 139/141 mã, hai mã còn lại là quy tắc Policy được giải thích. Mọi action trừ `profile.approve` có xuất hiện. Tuy nhiên đủ tên action/FR chưa chứng minh đúng vai trò hoặc đi hết luồng nghiệp vụ.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| API-RV-01 | High | `docs/design/api-contract-v0.1.md:169`, dòng 226/249; §7 | Mượn action miền khác làm sai người được thao tác: HC được duyệt thay đồng hồ; hai API nhập biên bản nhà thầu lại chặn BQL và cấp HC. | FACT: residency.approve có HC+BQL, trong khi FR-MTR-03 nêu Trưởng/phó BQL duyệt. ticket.update chỉ cấp HC; FR-TKT-03/FR-MNT-09 và mô tả endpoint yêu cầu BQL nhập hộ nhà thầu. Quyền tòa/trạng thái không sửa được việc thiếu hoặc thừa action. API-01 đã nhận diện thiếu hàng quyền nhưng mặc định “gần nhất” vẫn mâu thuẫn vai trò đã nêu trong AC. | Đề xuất action đúng mục đích, đối chiếu vai trò từ AC và trình người dùng phần thiếu ma trận; chưa chốt thì default-deny, không dùng quyền gần nghĩa làm quyền thực thi. Không bỏ residency.approve của HC để chữa riêng đồng hồ. |
| API-RV-02 | High | `docs/design/api-contract-v0.1.md:262`, dòng 263 và §9.2 | Quét QR đã chốt allowed/giảm lượt trước khi bảo vệ được từ chối; bước deny sau đó không định nghĩa cách giữ đúng lượt và nhật ký chỉ-thêm. | FACT: POST /gate/scans giảm lượt, ghi allowed và commit theo A4; POST /gate/scans/{id}/deny là thao tác thứ hai. FR-QR-09 cho từ chối ngay cả QR hợp lệ; DBML gate_scan_log chỉ-thêm. Không có trạng thái preview/pending, hoàn lượt hay liên kết đảo quyết định trong hợp đồng. Xem trace B. | Tách kiểm tra không tác dụng phụ khỏi quyết định cuối hoặc nhận quyết định của bảo vệ trong lệnh cuối cùng; xác nhận mới kiểm lại và giảm lượt nguyên tử, từ chối chỉ ghi lý do. Đặc tả retry/đồng thời và audit không bị ghi lại thành hai kết quả mâu thuẫn. |
| API-RV-03 | Medium | `docs/design/api-contract-v0.1.md:121`, dòng 128/275/293/312 | Có quyền lập/duyệt nhưng không có API đọc dữ liệu để làm việc: các GET chỉ nhận action của vai trò khác. | FACT: HC/BQL có unit.write nhưng không unit.read/read_own, nên GET /units và /residencies đều bị chặn. BQL được duyệt KB/thông báo nhưng không GET /kb/documents hoặc /announcements; HC được duyệt booking nhưng không GET /amenity-bookings. Không có API đọc bản chờ thay thế. §7 là OR action tường minh, không có luật write⇒read. | Bổ sung đường đọc đúng phạm vi/trường cho người lập và người duyệt; dùng action đọc/đọc bản chờ phù hợp. Không chữa bằng session-only hoặc suy rộng mọi write/approve thành toàn quyền đọc PII. Kiểm các hành trình read→write/approve, không chỉ action xuất hiện. |
| API-RV-04 | Medium | `docs/design/api-contract-v0.1.md:401`, §2/§9.3 | Hợp đồng đặt tiện ích không xác định căn/quan hệ cư trú được dùng khi một tài khoản có nhiều căn. | FACT: thân mẫu chỉ có amenity_id, start_at, end_at, guests; không có quy ước context căn trong header/đường dẫn/phiên. FR-AUTH-01 cho một cá nhân truy cập hai căn; DBML amenity_booking bắt buộc residency_id và unit_id; Policy §3 bước 6 kiểm quan hệ theo resource.unit_id. Không thể suy ra duy nhất từ user và amenity. | Chỉ rõ unit_id hoặc residency_id/context căn tường minh và cách server suy ra trường còn lại; kiểm quyền quan hệ hiệu lực phía server, không tin ID client. Test người có hai căn, căn khác tòa, quan hệ hết hạn và client giả ID căn khác. |

## Bằng chứng và ca kiểm tra lại

### A. Action có endpoint không đồng nghĩa quyền đúng

Trace đọc trực tiếp JSON grant và cột Quyền, với một tài khoản chỉ mang vai trò được nêu, phiên/phạm vi/trạng thái hợp lệ:

| Vai trò | API | Kết quả lớp action theo bản DRAFT | Kỳ vọng/căn cứ |
|---|---|---|---|
| HC | POST /meter-replacements/{id}/approve | ALLOW | DENY; FR-MTR-03 chỉ định BQL |
| BQL | POST /tickets/{id}/contractor-records và POST /work-orders/{id}/contractor-records | DENY | Có đường nhập biên bản; FR-TKT-03/FR-MNT-09 |
| HC | Hai API contractor-records trên | ALLOW | Không dùng ticket.update để mặc nhiên thay người nhập được SRS chỉ định; nếu muốn HC nhập thay thì trình thay đổi |
| HC/BQL | GET /units, GET /residencies | DENY | Cần đọc đúng phạm vi để quản lý căn/quan hệ; các POST/PATCH tương ứng lại được cấp |
| BQL | GET /kb/documents; GET /announcements | DENY | Có action approve tương ứng nhưng không đọc được bản chờ để xem xét |
| HC | GET /amenity-bookings | DENY | Có amenity_booking.approve nhưng không lấy danh sách chờ |

Đây không phải yêu cầu tự động cấp toàn quyền đọc cho người có quyền duyệt. Có thể thêm endpoint chi tiết/bản chờ giới hạn trường và vai trò. Cần thử cả vai trò đơn, không chỉ tài khoản demo gộp nhiều vai trò để che lỗi.

### B. QR hợp lệ nhưng bảo vệ từ chối

1. Pass còn 1 lượt. Bảo vệ quét QR hợp lệ bằng POST /gate/scans.
2. Theo §8.9/§9.2, transaction commit: lượt còn 0, gate_scan_log.result=allowed, trả 200.
3. Bảo vệ chọn từ chối, gửi POST /gate/scans/{id}/deny kèm lý do. Hợp đồng chưa nói khôi phục lượt hoặc biểu diễn quyết định cuối bằng sự kiện liên kết; không thể UPDATE dòng allowed vì chỉ-thêm.
4. Nếu chỉ thêm dòng denied, vẫn còn allowed và đã mất lượt dù không cho vào. Nếu phục hồi bằng một quy trình chưa nêu, cần đặc tả chống retry/đồng thời và không vượt số lượt ban đầu. Không nên suy đoán triển khai sẽ tự xử lý.

Ca nghiệm thu đề xuất: QR hợp lệ + bảo vệ từ chối ⇒ không tiêu thụ lượt vào, có một quyết định cuối tra cứu được kèm lý do; retry cùng key không đổi kết quả; hai xác nhận tranh lượt cuối ⇒ đúng một allowed; chiều ra không giảm lượt. Không điều khiển thiết bị. Đây là PROPOSAL để tác giả/người dùng xác nhận ngữ nghĩa, không bổ sung yêu cầu khóa QR.

### C. Context căn cho đặt tiện ích

Fixture: tài khoản U có hai quan hệ hiệu lực R1/căn A và R2/căn B trong cùng tòa, cùng thấy tiện ích X. Hai ý định “đặt cho A” và “đặt cho B” hiện tạo cùng một request §9.3. Cần biểu diễn được sự khác nhau để kiểm quan hệ và ghi booking đúng căn; không mặc định lấy quan hệ đầu tiên. Thiết kế không bắt buộc một tên trường cụ thể, nhưng phải định nghĩa context và kiểm quyền trước khi ghi.

## Validation thực tế

- Python chuẩn `E:/CodexScratch/review-design/close_two_api_probe.py`: 164 method+path duy nhất; 139/141 FR ID ở bảng endpoint, thiếu đúng FR-AUTH-04/05 (Policy); thiếu đúng action profile.approve như API-02. Không thấy mã FR ngoài SRS trong danh mục. Đây là đếm tên, không xác nhận đầy đủ mọi AC.
- 16 fixture vai trò/route đối chiếu action OR từ JSON cho kết quả như trace A; kiểm số riêng cho hai sửa RV-02/RV-06. Mô hình QR minh họa tác dụng phụ theo hai bước đã ghi, không gọi HTTP hoặc giả lập đầy đủ state machine/DB/concurrency.
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`: CHECK PASSED, doc lint 0 ERROR/2 WARN có sẵn, decision-log 0 lỗi, secret scan 484 tệp không phát hiện mẫu secret. `git diff --check` không lỗi khoảng trắng; chưa có kết quả CI.
- Không chạy lại ba probe SQL đã đạt của #1/#2 vì không có thay đổi ràng buộc liên quan; không khẳng định CI hoặc ứng dụng PASS.

## Author response (filled by the other agent, one row per finding)

Chờ tác giả xác minh từng claim và ghi ACCEPT / REJECT / DEFER kèm bằng chứng; không coi kết luận reviewer là lệnh sửa hoặc sự chấp thuận của người dùng.

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| API-RV-01 | | | |
| API-RV-02 | | | |
| API-RV-03 | | | |
| API-RV-04 | | | |

## Re-check (reviewer, after fixes)

Chưa có bản sửa cho bốn findings mới, nên để trống; không dùng NO để ngụ ý đã kiểm một bản sửa chưa tồn tại.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| API-RV-01 | | Chờ phản hồi và bản sửa |
| API-RV-02 | | Chờ phản hồi và bản sửa |
| API-RV-03 | | Chờ phản hồi và bản sửa |
| API-RV-04 | | Chờ phản hồi và bản sửa |

## Needs the user

- **Quyền (API-RV-01/03, API-01/02 và SEC-08):** mặc định giữ vai trò SRS/AC đã nêu, chỉ cho xem dữ liệu tối thiểu đủ làm nhiệm vụ; quyền chưa xác định thì default-deny. Bổ sung action trong DRAFT không tự thay SRS hoặc duyệt phân quyền mới. Nếu tác giả đề nghị khác vai trò/phạm vi đã duyệt, cần người dùng và decision-log theo quy tắc dự án.
- **Quyết định QR (API-RV-02):** đề xuất chỉ tiêu thụ lượt khi quyết định cuối cho vào. Nếu chủ ý khác thì người dùng cần xác nhận và tác giả làm rõ lượt/nhật ký; không tự đổi nghiệp vụ hoặc quyết định APPROVED.
- **Giới hạn DRAFT đã công khai:** OpenAPI máy đọc, PoC validation, row_version/If-Match và API-01…07 vẫn mở; không tính việc chưa có OpenAPI lúc thiết kế thành một lỗi mới khi workflow chỉ yêu cầu cách sinh/mô tả. Không coi thư viện đề xuất là đã chọn/duyệt, không trì hoãn mọi đồng bộ thiết kế đến implement rồi gọi Gate 3 hoàn tất.
- **Độ phủ hành vi cần làm rõ thêm:** FR-QR-03 chờ BQL xác nhận ngoại lệ, FR-AMN-05 ghi no-show/đổi lịch; danh mục chưa chỉ rõ lệnh hoặc xử lý nền nào hoàn tất các nhánh này. Hỏi tác giả chỉ ra đường thực thi và quyền, không tự chọn vai trò hay khẳng định mỗi FR phải có một endpoint riêng.

## Checkpoint

- **Done:** review #3 độc lập trên snapshot chốt; 4 findings có vị trí/trace/ca kiểm lại; #1/#2 đóng riêng 7/7. Chỉ sửa hai báo cáo, không sửa nguồn thiết kế/STATE của tác giả.
- **Decisions:** không có quyết định mới hoặc APPROVED; các sửa đề nghị là PROPOSAL.
- **Open questions:** tác giả phản hồi bốn findings và các câu hỏi API đã nêu; người dùng chốt quyền/ngữ nghĩa chưa xác định.
- **Next:** tác giả phản hồi trong cùng file, sửa DRAFT sau xác minh; Codex re-check delta. Chờ người dùng duyệt/merge; không merge PR #5/#6, không Gate 3, không làm #4/#5/implement.
