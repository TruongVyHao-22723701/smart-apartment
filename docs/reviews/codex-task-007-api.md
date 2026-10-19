# Review — TASK-007 #3 hợp đồng API (Codex, 19/10/2026)

**Scope:** `docs/design/api-contract-v0.1.md`; đối chiếu với `permission-matrix.json`, security-design, data-model/DBML, AC SRS và tiêu chí Gate 3 liên quan. Đây là review hợp đồng thiết kế, không phải kiểm ứng dụng.

**Branch + commit SHA reviewed:** `claude/design-data-model@adf60e51387f810de952605557211f04114785d8` (PR [#5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5)); base `main@5a508b4e0bec9076294ecdc11d2d06b9c2fdd195`. API được thêm ở `claude/design-data-model@c443a8885d11a6aac3f6d3f50ec00df0c41812e3`, cập nhật ánh xạ Gateway ở bản sửa tiếp theo. Reviewer dùng worktree riêng, nhánh `codex/review-design`.

**Not reviewed:** không có OpenAPI/schema đầy đủ để chạy kiểm hợp đồng; không chạy HTTP, migration, Policy thật, tải/đồng thời hoặc PoC thư viện. Không xác minh độc lập SOURCE CLAIM về thư viện/tiêu chuẩn ở §3/§10; không cài gói, không upload schema/dữ liệu, không đánh giá viewer HTML hoặc ERD render. Không làm #4/#5 hay mã ứng dụng.

**Rule:** chỉ ghi review, không sửa nguồn thiết kế hoặc quyết định APPROVED. Tác giả xác minh và phản hồi; người dùng quyết định. Các trace dưới đây diễn giải đặc tả, không khẳng định đã khai thác lỗi ở một ứng dụng đang chạy.

## Kết luận

**Re-check mới nhất: 3/4 đã sửa ở mức thiết kế; API-RV-03 còn một đường đọc→duyệt chưa hoàn tất.** Các ví dụ đọc bị chặn ban đầu đều đã sửa; phần còn lại là BQL được duyệt thay đồng hồ nhưng chưa có đường đọc hồ sơ thay đồng hồ chờ duyệt. Không tạo finding trùng mới cho cùng vấn đề. Chưa nên coi toàn PR #5 sẵn sàng duyệt/merge; API-08 vẫn cần người dùng. Bảy findings cũ của #1/#2 đã đóng ở mức thiết kế, xem [re-check riêng](codex-task-007-data-security.md). Review này không duyệt quyền mới, Gate 3 hoặc implement.

**Lịch sử vòng đầu:** 4 findings (2 High, 2 Medium) ở snapshot đầu báo cáo; giữ nguyên bằng chứng dưới đây. Đếm đúng 164 endpoint; cột FR có 139/141 mã, hai mã còn lại là quy tắc Policy được giải thích; mọi action trừ profile.approve có tên. Đủ tên action/FR chưa chứng minh đi hết luồng nghiệp vụ.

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

## Validation thực tế — vòng đầu

- Python chuẩn `E:/CodexScratch/review-design/close_two_api_probe.py`: 164 method+path duy nhất; 139/141 FR ID ở bảng endpoint, thiếu đúng FR-AUTH-04/05 (Policy); thiếu đúng action profile.approve như API-02. Không thấy mã FR ngoài SRS trong danh mục. Đây là đếm tên, không xác nhận đầy đủ mọi AC.
- 16 fixture vai trò/route đối chiếu action OR từ JSON cho kết quả như trace A; kiểm số riêng cho hai sửa RV-02/RV-06. Mô hình QR minh họa tác dụng phụ theo hai bước đã ghi, không gọi HTTP hoặc giả lập đầy đủ state machine/DB/concurrency.
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`: CHECK PASSED, doc lint 0 ERROR/2 WARN có sẵn, decision-log 0 lỗi, secret scan 484 tệp không phát hiện mẫu secret. `git diff --check` không lỗi khoảng trắng; chưa có kết quả CI.
- Không chạy lại ba probe SQL đã đạt của #1/#2 vì không có thay đổi ràng buộc liên quan; không khẳng định CI hoặc ứng dụng PASS.

## Author response (filled by the other agent, one row per finding)

Nguồn: [phản hồi tác giả trên PR #5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5#issuecomment-6263946418). Codex chép tóm tắt vào cùng file; đây là lời tác giả, không phải kết quả kiểm chứng của reviewer hoặc sự chấp thuận của người dùng.

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| API-RV-01 | ACCEPT | Tác giả đối chiếu FR-MTR-03/FR-TKT-03/FR-MNT-09 với JSON: vai trò bị cấp/chặn sai | Hai action riêng chỉ BQL, giữ residency.approve của HC; API-08/chỉnh ma trận SRS vẫn chờ người dùng |
| API-RV-02 | ACCEPT | Tác giả xác nhận giảm lượt trước deny trái ý nghĩa log chỉ-thêm | Tách check không tác dụng phụ và quyết định cuối admit/deny, đồng bộ data-model; bỏ deny riêng |
| API-RV-03 | ACCEPT | Tác giả xác nhận thiếu grant đọc ở các GET đã nêu và đọc bản chờ cho BQT | Thêm quyền đọc giới hạn, không mặc định write/approve suy ra read; báo 108 action × 9 vai trò |
| API-RV-04 | ACCEPT | Tác giả xác nhận thân đặt chỗ không chọn được căn | unit_id tường minh, server suy quan hệ hiệu lực; 404 khi không có, 422 khi cần phân giải |

## Re-check (reviewer, after fixes)

**Branch + commit SHA re-checked:** `claude/design-data-model@5be9b22857afcb994ab4dcb0a1440e08af2453e7` (PR #5, 19/10/2026). Đọc git object đã chốt, không dùng nguồn cũ trong checkout reviewer để kết luận bản sửa. Không đổi checkout Claude, không sửa tài liệu thiết kế hoặc SRS APPROVED. YES chỉ đóng lỗi thiết kế được nêu, không chứng minh ứng dụng đã thực thi hoặc quyền đã được người dùng duyệt.

**Head bổ sung:** `claude/design-data-model@fdf706a5e6bb763fc2ee8c2f1038a3b1bda86f2b` chỉ thêm định tuyến agent trong CLAUDE.md và D-059; nguồn docs/design và generator quyền không đổi so với bản sửa đã chốt. Kết luận bốn finding vẫn áp dụng, không tự mở rộng thành review toàn bộ quyết định điều phối mới.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| API-RV-01 | YES | API dòng 170/227/250 dùng meter_replacement.approve/contractor_record.write; extra JSON chỉ BQL. Fixture ba endpoint cho BQL qua, HC bị chặn, residency.approve của HC còn nguyên. API-08 và security dòng 153–154 vẫn ghi PROPOSAL, chưa duyệt |
| API-RV-02 | YES | API dòng 263–264 và §9.2; data-model dòng 140 đồng bộ: check không giảm/ghi log; final admit kiểm lại nguyên tử, deny bắt buộc lý do và không tiêu thụ lượt; retry không thêm log. Mô hình tham chiếu đạt các ca nêu dưới đây, không chạy HTTP/DB thật |
| API-RV-03 | NO | Các GET bị nêu ban đầu đã mở đúng grant; 15 fixture đọc thêm đều khớp. Tuy nhiên BQL mới được duyệt thay đồng hồ nhưng không có GET hồ sơ thay đồng hồ; GET meters/readings vẫn chặn BQL. Xem R3, không suy rộng thành mọi grant đọc mới đều sai |
| API-RV-04 | YES | API §2 dòng 34 và §9.3 dòng 403/406 có unit_id bắt buộc, server chọn quan hệ hiệu lực đúng người/căn; không lấy căn đầu tiên. Nếu client đưa residency_id để phân giải, vẫn phải kiểm đủ người gọi, căn, hiệu lực theo Policy chứ không chỉ tin ID |

### R3. API-RV-03 — BQL thiếu đường đọc hồ sơ thay đồng hồ

Vị trí ở snapshot re-check: `docs/design/api-contract-v0.1.md:164`, dòng 166/169/170; `docs/design/security-design-v0.1.md` §5.2 và §5 quyền ngoài ma trận.

- Tài khoản **chỉ BQL**, phiên và tòa hợp lệ: `POST /meter-replacements/{id}/approve` qua lớp action nhờ meter_replacement.approve; `GET /meters` bị chặn vì chỉ nhận meter_reading.record; `GET /meter-readings` bị chặn vì chỉ nhận record/verify. JSON không cấp hai action này cho BQL.
- Danh mục chỉ có POST tạo và POST duyệt thay đồng hồ, không có GET danh sách/chi tiết hồ sơ này. GET billing-periods mà BQL đọc được chỉ mô tả kỳ/trạng thái khóa, không phải số cuối cũ/số đầu mới/lý do/chứng cứ để xét FR-MTR-03. Hợp đồng report/audit chung không được nêu là đường đọc hồ sơ chờ duyệt thay thế.
- Sửa tối thiểu đề xuất: một đường đọc hồ sơ chờ/chi tiết thay đồng hồ giới hạn theo tòa, trạng thái và trường cần duyệt; có thể thêm action đọc đúng mục đích hoặc chỉ ra đường đọc hiện có đáp ứng đủ. **Không** cấp meter_reading.record/verify cho BQL chỉ để chữa thiếu read; **không** bắt buộc mỗi FR có endpoint riêng.
- Ca kiểm lại: KY/KT/TQ tạo hồ sơ → BQL cùng tòa thấy và đọc số cuối/số đầu/lý do/chứng cứ → BQL khác tòa không đọc được → BQL đọc không được tự ghi chỉ số → duyệt theo maker-checker khi cấu hình bật. Chỉ đánh dấu YES sau khi mô tả được cả hành trình này.

### Validation và Advisor — lượt re-check

- `E:/CodexScratch/review-design/recheck_api_fixes.py` dùng git show snapshot chốt, không chạy generator ghi đè nguồn. JSON và literal A/extra trong generator khớp; 108 action, 149 grant duy nhất, 972 cặp và 823 cặp không được cấp; 164 endpoint duy nhất, chỉ thiếu profile.approve trong danh mục như câu hỏi đã biết.
- Sáu ca vai trò/endpoint của API-RV-01 đúng (BQL cho phép, HC từ chối); 15 fixture đọc cho HC/BQL/BQT đều qua lớp action. Probe xác nhận BQL bị chặn hai GET chỉ số/đồng hồ và không có GET hồ sơ thay đồng hồ. Đếm tên/quyền không chứng minh mọi scope/trường dữ liệu đã thực thi.
- Mô hình QR tham chiếu: check lặp không ghi/giảm; deny thiếu lý do không ghi, deny hợp lệ không giảm; retry không nhân log, đổi thân cùng key bị chặn; chiều ra không giảm; preview xong bị thu hồi thì final từ chối; hai lệnh tranh lượt cuối được tuần tự hóa trong mô hình chỉ một allowed. Khóa Python chỉ mô phỏng transaction, **không phải** kiểm đồng thời trên DB/ứng dụng.
- Mô hình context tham chiếu: cùng người chọn hai căn ra hai quan hệ khác nhau; không có/hết hiệu lực/quan hệ người khác hoặc sai căn bị từ chối; nhiều quan hệ đòi phân giải và ID gợi ý vẫn kiểm theo tập quan hệ hiệu lực đúng người/căn. Chưa kiểm chính sách khác tòa trên ứng dụng; Policy hiện yêu cầu phạm vi ở bước 5–6.
- **Advisor:** đã tham vấn một subagent GPT-6 Astra chỉ đọc theo yêu cầu người dùng, cùng snapshot. Advisor độc lập xác nhận API-RV-01/02/04 đã xử lý lỗi gốc và chỉ ra residual read→approve ở API-RV-03. Codex chính đối chiếu nguồn và probe trước khi giữ NO; không dùng sự đồng ý của hai agent làm phê duyệt.
- Ghi chú tài liệu mức thấp: security §14.1 NT-A1 còn số cũ 882 cặp trong ngoặc dù §5 đã là 972; cần đồng bộ số đếm khi cập nhật, vẫn sinh ca theo toàn bộ tập action/vai trò. Không coi sửa số đếm là bằng chứng đã chạy 972 test ứng dụng.
- `scripts/check.ps1` tại reviewer checkout với báo cáo/quy tắc mới: PASS, lint 0 ERROR/2 WARN có sẵn, decision-log 0 lỗi, secret scan 485 tệp sạch; git diff --check sạch. Đây là kiểm báo cáo trên checkout reviewer, không phải tự nhận nguồn của checkout đã bằng snapshot mới.
- Chạy check.ps1 chỉ-đọc riêng trên checkout tác giả ở head bổ sung nêu trên: PASS, lint 0 ERROR/2 WARN, decision-log 0 lỗi, secret scan 483 tệp sạch; HEAD giữ nguyên và working tree sạch sau kiểm. Không sửa/switch checkout tác giả. Nguồn thiết kế giống snapshot re-check theo delta. Không chạy lại probe cũ không liên quan; không có test HTTP, migration hoặc CI để xác nhận.

## Needs the user

- **Quyền (API-RV-01/03, API-01/02 và SEC-08):** mặc định giữ vai trò SRS/AC đã nêu, chỉ cho xem dữ liệu tối thiểu đủ làm nhiệm vụ; quyền chưa xác định thì default-deny. Bổ sung action trong DRAFT không tự thay SRS hoặc duyệt phân quyền mới. Nếu tác giả đề nghị khác vai trò/phạm vi đã duyệt, cần người dùng và decision-log theo quy tắc dự án.
- **Quyết định QR (API-RV-02):** đề xuất chỉ tiêu thụ lượt khi quyết định cuối cho vào. Nếu chủ ý khác thì người dùng cần xác nhận và tác giả làm rõ lượt/nhật ký; không tự đổi nghiệp vụ hoặc quyết định APPROVED.
- **API-08:** re-check action đúng BQL theo chữ AC hiện có không tự duyệt thêm hai hàng SRS. Mặc định đề xuất chỉ BQL nhập biên bản/duyệt thay đồng hồ, chưa mở HC; nếu muốn HC nhập thì cần người dùng chốt và tác giả xử lý change request. Không sửa SRS trong lượt review.
- **Giới hạn DRAFT đã công khai:** OpenAPI máy đọc, PoC validation, row_version/If-Match và API-01…07 vẫn mở; không tính việc chưa có OpenAPI lúc thiết kế thành một lỗi mới khi workflow chỉ yêu cầu cách sinh/mô tả. Không coi thư viện đề xuất là đã chọn/duyệt, không trì hoãn mọi đồng bộ thiết kế đến implement rồi gọi Gate 3 hoàn tất.
- **Độ phủ hành vi cần làm rõ thêm:** FR-QR-03 chờ BQL xác nhận ngoại lệ, FR-AMN-05 ghi no-show/đổi lịch; danh mục chưa chỉ rõ lệnh hoặc xử lý nền nào hoàn tất các nhánh này. Hỏi tác giả chỉ ra đường thực thi và quyền, không tự chọn vai trò hay khẳng định mỗi FR phải có một endpoint riêng.

## Checkpoint

- **Done:** re-check 3/4 YES, API-RV-03 NO do residual đọc hồ sơ thay đồng hồ; 15 fixture đọc gốc/bổ sung đã sửa; đã chép ACCEPT có nguồn và tham vấn Astra. #1/#2 giữ 7/7. Không sửa nguồn thiết kế/STATE của tác giả; thay đổi AGENTS riêng theo lệnh người dùng chỉ áp dụng Codex.
- **Decisions:** không có APPROVED về thiết kế/quyền mới; các sửa đề nghị là PROPOSAL. Quy tắc gọi Advisor là chỉ dẫn vận hành của người dùng, không cấp quyền kiến trúc hay merge.
- **Open questions:** R3 và API-08/chỉnh ma trận SRS vẫn mở; các câu hỏi API/SEC khác chưa tự đóng.
- **Next:** tác giả chỉ ra/bổ sung đường đọc R3 rồi re-check delta; người dùng chốt API-08 và quyết định duyệt/merge. Không merge PR #5/#6, không Gate 3, không làm #4/#5/implement; commit/push báo cáo và quy tắc chỉ theo lệnh người dùng, không đồng nghĩa duyệt API-08.
