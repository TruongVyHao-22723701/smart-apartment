# Review — TASK-007 #1 dữ liệu và #2 bảo mật (Codex, 19/10/2026)

**Scope:** PR [#5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5): `docs/design/data-model-v0.1.md`, `docs/design/dbml/smart-apartment.dbml`, `docs/design/security-design-v0.1.md`; đối chiếu các AC liên quan trong SRS, success criteria và ADR đã duyệt. `STATE.md` và D-058 được đọc để xác định phạm vi, không phải quyền bắt đầu đầu ra tiếp theo.

**Branch + commit SHA reviewed:** `claude/design-data-model@4aeaf56a1c99643f0e6375b93943d827d5fd0a95` (PR #5); base `main@5a508b4e0bec9076294ecdc11d2d06b9c2fdd195`. Báo cáo ở nhánh `codex/review-design`, worktree riêng ngoài checkout chính. Trong lúc review, tác giả tách indexes/TableGroup sang từng dòng; đã cập nhật snapshot và xác nhận nội dung DBML sau khi bỏ khoảng trắng không đổi, các ràng buộc được nhận xét giữ nguyên.

**Đối chiếu delta bổ sung:** `claude/design-data-model@86e6a99d8c4ff8bbcaa1091aac2d73c9f87cd550` thêm sáu view ERD và script tách. Đã xác nhận nguồn DBML chuẩn và security-design không đổi; data-model chỉ thêm 11 dòng trình bày ở §1.1; cả 66 định nghĩa bảng đầy đủ trong sáu view trùng nguồn. Bảy findings vẫn áp dụng; vị trí dòng trong bảng dưới đây thuộc snapshot review chính (các dòng data-model sau §1.1 tăng thêm 11 ở bản bổ sung). Không đánh giá chất lượng bố cục/cardinality đã render hoặc bảo đảm mọi quan hệ đều xuất hiện trong view rút gọn.

**Not reviewed:** chưa nhập/xuất trên chính dbdiagram.io (D-056 giao người dùng thao tác); chưa có SVG ERD để đánh giá bố cục/cardinality bằng hình; không chạy lại parser `@dbml/core`; không có migration, ứng dụng hay test tích hợp ứng dụng để chạy. Không đánh giá hiệu năng, thư viện ORM/xác thực bằng PoC, hoặc ASVS đầy đủ. Không làm #3–#5.

**Rule:** không sửa tài liệu được review hoặc quyết định APPROVED. Các mô phỏng dưới đây kiểm cách diễn giải thiết kế, **không** khẳng định ứng dụng đang có lỗ hổng. Tác giả phản hồi; người dùng quyết định.

## Kết luận

**Chưa nên duyệt/merge PR #5 ở bản này:** 7 findings (4 High, 3 Medium) cần tác giả xử lý và Codex re-check. Đủ tên 141 FR và DBML parse được không chứng minh thỏa từng AC. Hai đầu ra vẫn DRAFT; review này không duyệt Gate 3 hoặc cho phép làm #3–#5.

## Findings

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | High | `docs/design/security-design-v0.1.md:42`, §5, §14.1 | Chưa chuyển ma trận nhóm chức năng thành quyền theo từng action: ô V/D/X cùng trỏ danh sách action của cả hàng. Test chỉ ô “–” bỏ sót ghi/duyệt trái quyền trong ô có giá trị. | FACT: hàng ticket cho BQT V tổng hợp nhưng liệt kê cả `ticket.close`; hàng xe cho Bảo vệ V nhưng có `vehicle.approve`; bước 4 chỉ yêu cầu tồn tại hàng X/D/V. Trái mục tiêu FR-AUTH-02/05, SC-109 nếu dịch nguyên thành luật. | Chuẩn hóa action × vai trò × điều kiện; phân biệt read/write/approve và trường tổng hợp. Sinh cả test âm trong các ô không rỗng; xem chi tiết A. |
| RV-02 | High | `docs/design/security-design-v0.1.md:40`, §5 quyền ngoài ma trận | Kill Switch chặn toàn bộ `ai.*`, bao gồm chính `ai.killswitch.release`; SYSADMIN không thể bật lại theo thuật toán đã nêu. | FACT: `.release` có tiền tố `ai.`; bước 2 DENY trước khi xét vai trò; D-050/ADR-P15 §2.2 cho SYSADMIN hủy kích hoạt kèm lý do. | Tách action điều khiển khỏi action suy luận AI; chỉ chặn gọi/chạy AI. Bổ sung ca release thành công khi switch đang kích hoạt và ca từ chối vai trò khác. |
| RV-03 | High | `docs/design/data-model-v0.1.md:99` (§5.2) | Chuyển công nợ âm sang Dư có đang dùng bút toán giảm nợ thêm, không đưa khoản âm về 0. | FACT: receivable dương = nợ; âm = giảm. Khi đã âm 20.000, cặp “adjustment (−nợ) + credit_in” làm receivable âm 40.000 và vẫn cộng credit 20.000. Trái FR-PAY-17. | Mô tả rõ hai bước điều chỉnh nguồn và tái phân loại: khoản âm phải được bù bằng bút toán dương về 0, đối ứng Dư có; chốt ví dụ số và quy tắc đảo. |
| RV-04 | High | `docs/design/dbml/smart-apartment.dbml:1097`; data-model §6 | EXCLUDE trên booking không có điều kiện chế độ, nên cũng cấm hai booking hợp lệ theo sức chứa. | FACT: predicate chỉ lọc requested/confirmed; không có mode trong bảng/predicate. PostgreSQL 17 tái hiện lượt thứ hai bị exclusion violation dù tổng khách còn trong sức chứa; FR-AMN-01/07 yêu cầu chế độ capacity. | Đặc tả cách phân biệt slot/capacity ở ràng buộc vật lý, gắn với rule được chốt lúc đặt; không dùng CHECK/EXCLUDE tham chiếu trực tiếp bảng khác. Test capacity cho phép nhiều lượt còn chỗ và vẫn chống vượt sức chứa. |
| RV-05 | Medium | `docs/design/dbml/smart-apartment.dbml:529`; data-model §11, DM-03 | UNIQUE(meter_id, period_id) không lưu được chỉ số bổ sung giữa kỳ mà chính tài liệu đề xuất. | FACT: FR-MTR-08 yêu cầu nhập tại ngày chuyển và chia hai đoạn; DM-03 nói hai meter_reading cùng kỳ. PostgreSQL 17 từ chối bản thứ hai cùng meter/period. | Phân biệt lần đọc/đoạn kỳ và thời điểm đo thực tế; chỉ unique điểm chốt cần duy nhất. Không cần tự quyết công thức chia phí để sửa mâu thuẫn lưu trữ này. |
| RV-06 | Medium | `docs/design/data-model-v0.1.md:116` (§5.4) | Bất biến tổng allocation + credit_in = tiền giao dịch sai dấu so với §5.2. | FACT: allocation là âm. Thu 100.000, gạch 80.000, dư 20.000 cho tổng −60.000, không phải 100.000; ca thu đủ cũng sai. Job/test dựa quy tắc này sẽ báo sai ca hợp lệ. | Viết bất biến có dấu theo kind/account/entry_type; ít nhất receipt đã định danh là −SUM(allocation receivable) + SUM(credit_in) = amount. Tách receipt chưa định danh, bù Dư có, refund và reversal; không áp một công thức cho tất cả. |
| RV-07 | Medium | `docs/design/data-model-v0.1.md:113` (§5.4), §7 | Trigger cấm mọi UPDATE/DELETE trên bảng chỉ-thêm chặn luôn retention được cấp riêng cho gate_scan_log. | FACT: gate_scan_log mang APPEND-ONLY; §5.4 yêu cầu RAISE EXCEPTION vô điều kiện; §7 lại cho sa_retention DELETE. Probe PG17 xác nhận GRANT DELETE không bỏ qua trigger. FR-AUD-06 cần dọn log QR quá hạn nhưng giữ audit/tài chính. | Đặc tả ngoại lệ hẹp ở trigger/cơ chế retention: đúng vai trò, loại dữ liệu, cutoff cấu hình; không cấp quyền tắt trigger cho app hoặc bỏ bất biến audit/sổ cái. Test cả xóa quá hạn được phép và chặn xóa trước hạn/audit/tài chính. |

## Bằng chứng và ca kiểm tra lại

### A. RV-01 — Ma trận chức năng chưa phải ma trận action

SRS §3 phân biệt X thực hiện, D duyệt, V xem. Tài liệu bảo mật chép đúng các ô gốc nhưng thêm một danh sách action dùng chung cho cả hàng, chưa ánh xạ action nào thuộc X/D/V. Vì vậy không thể lấy điều kiện “ô không rỗng” làm luật cho mọi action trong hàng. Quy tắc BQT chỉ xem tổng hợp ở §3 là đúng, nhưng chưa được biểu diễn trong dữ liệu dùng sinh Policy và test (§14.1).

Các ca cần có ngoài 160 ô “–”:

- BQT xem tổng hợp ticket được, `ticket.close` bị chặn.
- Bảo vệ `vehicle.read` ở trường tối thiểu được, `vehicle.approve` bị chặn.
- Kế toán `fee_notice.review` được theo chú thích “kiểm”, `fee_notice.approve` không được cấp chỉ vì cùng hàng.
- HC/CSKH có action duyệt tiện ích khi cần; danh sách hiện tại ở hàng tiện ích chỉ có create/configure, chưa có action duyệt để ánh xạ ô D.
- Tương tự, phân biệt người được đọc QR, người tạo, người thu hồi theo FR-QR-06 (người tạo hoặc BQL); V không tự trở thành quyền revoke.

Đây là yêu cầu hoàn thiện thiết kế luật và ca kiểm thử, không phải kết luận đã quan sát API cho phép các thao tác sai. Cổng SC-109 phải lấy expected permissions từ yêu cầu độc lập; không chỉ dùng cùng dữ liệu Policy để tự xác nhận Policy.

### B. RV-02 — Tách đường điều khiển khỏi đường chạy AI

Với switch đang kích hoạt, SYSADMIN có phiên hợp lệ gọi `ai.killswitch.release`: bước 1 qua, bước 2 chặn vì tiền tố ai, nên không tới kiểm vai trò và lý do. NT-G2 hiện kiểm sai vai trò nhưng thiếu ca dương tính bắt buộc này. Mặc định sửa DRAFT để thực thi đúng D-050, không thay quyền đã duyệt; bật External LLM vẫn cần các điều kiện riêng chưa duyệt.

### C. RV-03 và RV-06 — Hai lỗi độc lập trong quy ước có dấu

Ví dụ tổng hợp, đơn vị đồng:

| Ca | Giá trị theo quy ước tài liệu | Kết quả cần đạt |
|---|---|---|
| Thu 100.000 cho nợ 80.000 | allocation = −80.000, credit_in = +20.000; tổng trực tiếp = −60.000 | Gạch nợ 80.000, Dư có 20.000, phân phối đủ tiền 100.000 |
| Nợ đã trả đủ, giảm phí 20.000 | Sau điều chỉnh nguồn, receivable = −20.000; giảm thêm 20.000 làm thành −40.000 | Tái phân loại +20.000 vào receivable về 0, +20.000 vào unit_credit |

RV-03 là chiều bút toán tái phân loại sai; RV-06 là công thức kiểm tra sai, không gộp hai việc thành một sửa câu chữ. Tác giả cần ca thu đủ/thiếu/dư, receipt chưa định danh rồi gán, bù kỳ sau, giảm phí đã thu, refund, đảo thu và đảo các bút toán liên quan. Review không tự duyệt lựa chọn gộp Dư có/Phân bổ vào ledger_entry.

### D. RV-04 — EXCLUDE không biết chế độ ở bảng rule

`amenity_booking` không lưu mode và EXCLUDE chỉ nhìn amenity_id, blocked_range, status. Hai người đặt cùng khoảng tại tiện ích capacity 10, mỗi người một chỗ: điều kiện chống chồng vẫn đúng cả hai cột, nên lượt thứ hai bị từ chối dù `amenity_slot_load` chưa đầy. Ghi chú “Chế độ slot” không làm ràng buộc SQL tự có điều kiện đó.

Probe dùng đúng biểu thức EXCLUDE được đề xuất, không phải migration của dự án. [PostgreSQL 17 — CREATE TABLE](https://www.postgresql.org/docs/17/sql-createtable.html) giải thích predicate giới hạn tập hàng của exclusion; [Constraints](https://www.postgresql.org/docs/17/ddl-constraints.html) nêu giới hạn CHECK tham chiếu dữ liệu hàng/bảng khác. Cần đặc tả giải pháp và tính nhất quán với rule đã áp dụng, không tự đổi yêu cầu chế độ tiện ích.

### E. RV-05 — FR-MTR-08 chưa thể thực hiện ở schema hiện tại

Một đồng hồ có bản chốt cuối kỳ, cộng thêm bản đo tại ngày chuyển trong cùng kỳ, cần ít nhất hai bản ghi có cùng meter_id/period_id. UNIQUE hiện tại chặn điều này. Giữ câu hỏi về cách phân chia phí là hợp lý; tuy nhiên không thể tuyên bố đã phủ hành vi nhập bổ sung chỉ bằng liệt kê FR-MTR-08 trong ma trận. Khi sửa, kiểm cả prev_reading và chuỗi tính tiêu thụ, không cộng lặp hai đoạn vào cả tổng kỳ.

### F. RV-07 — Hai lớp quyền DB và trigger phải cùng cho phép ngoại lệ

Probe trên cluster PostgreSQL 17 riêng: bảng có trigger BEFORE UPDATE OR DELETE → RAISE EXCEPTION; vai trò retention được GRANT SELECT/DELETE. DELETE bản ghi cũ vẫn lỗi trigger. Đây là quy tắc thiết kế mâu thuẫn, không phải thiếu GRANT. [PostgreSQL 17 — Trigger behavior](https://www.postgresql.org/docs/17/trigger-definition.html) mô tả trigger chạy theo sự kiện của thao tác; cấp DELETE không vô hiệu hóa nó.

Mặc định giữ tuyệt đối bất biến audit/sổ cái, chỉ đặc tả ngoại lệ dọn dữ liệu đã được FR-AUD-06 cho phép. Cutoff lấy từ cấu hình, không chốt cứng 12 tháng vì đây là giá trị giữ chỗ của SRS.

## Validation thực tế

| Kiểm tra | Kết quả và giới hạn |
|---|---|
| `scripts/check.ps1` trên snapshot PR #5 trước khi viết review | CHECK PASSED; lint 0 ERROR, 2 WARN có sẵn; decision-log 0 lỗi; secret scan 457 tệp không phát hiện mẫu secret |
| Đếm cấu trúc và đối chiếu mã FR bằng Python chuẩn | 66 Table, 17 TableGroup, 116 Ref; mở rộng các dải FR của data-model khớp đúng 141 mã định nghĩa trong SRS. Không kiểm thay cho từng AC hay parser DBML |
| Delta sáu view ERD sau snapshot chính | Kiểm bằng git show và Python, không chạy script sinh: 66 định nghĩa bảng đầy đủ khớp nguồn, mỗi bảng xuất hiện đầy đủ một lần; DBML chuẩn/security-design không đổi, data-model chỉ thêm mục trình bày. Chưa kiểm parser/render của view và chưa chạy lại toàn bộ check.ps1 trên delta này |
| Bốn probe logic Python | Tái hiện lỗi diễn giải ma trận, tiền tố Kill Switch, dấu bất biến receipt và chuyển công nợ âm. Đây là mô phỏng quy tắc viết trong tài liệu, không chạy Policy hay ledger của ứng dụng |
| Ba probe SQL trên PostgreSQL 17.0 riêng | Tái hiện exclusion chặn capacity; unique chặn chỉ số bổ sung; retention bị trigger chặn. Chỉ tạo bảng nhỏ mô phỏng các ràng buộc đang đề xuất, không phải chạy migration dự án; dữ liệu hoàn toàn tổng hợp |
| Cách ly probe SQL | Cluster ngoài repo, chỉ loopback và cổng riêng; transaction đã ROLLBACK, server đã dừng; không kết nối hoặc đổi DB hiện có |
| dbdiagram.io / SVG ERD / parser `@dbml/core` | Chưa kiểm độc lập. Không upload schema hoặc dữ liệu; không cài thêm gói. Parse OK do tác giả báo không phải kết quả chạy lại của Codex |
| CI / test ứng dụng / Gate 3 | Không có kết quả chạy thực để xác nhận; các probe không chứng minh CI xanh hoặc thiết kế được duyệt |

Các probe cục bộ ở `E:/CodexScratch/review-design/logic_probe.py` và `E:/CodexScratch/review-design/probe.sql`, ngoài repo. Các ví dụ số và điều kiện tái hiện đã ghi trong báo cáo để tác giả kiểm lại mà không phụ thuộc tệp scratch.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | | | |
| RV-02 | | | |
| RV-03 | | | |
| RV-04 | | | |
| RV-05 | | | |
| RV-06 | | | |
| RV-07 | | | |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-02 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-03 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-04 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-05 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-06 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |
| RV-07 | NO | Chờ tác giả phản hồi và bản sửa; chưa kiểm lại |

## Needs the user

- **Bảo mật (RV-01, RV-02, RV-07):** mặc định sửa DRAFT theo quyền và retention đã có, không mở rộng quyền hay đổi D-050/SRS. Nếu tác giả muốn đổi ma trận quyền hoặc nới bất biến thì trình người dùng, không coi review là phê duyệt.
- **Tài chính (RV-03, RV-06):** mặc định giữ yêu cầu số dư đúng, chỉ-thêm và đảo theo SRS. Cách gộp Phân bổ/Dư có vào ledger_entry vẫn PROPOSAL; cần người dùng duyệt ở Gate 3 sau khi có các ca số kiểm chứng, không mặc nhiên APPROVED vì reviewer đề nghị sửa dấu.
- **Công cụ và phạm vi:** nhập thử/xuất SVG bằng chính dbdiagram.io còn do người dùng thực hiện theo D-056, chỉ lược đồ. Đề xuất xử lý 7 findings rồi re-check trước khi giao API/sequence/UI; không coi báo cáo này là lệnh bắt đầu #3–#5 hoặc implement.

## Checkpoint

- **Done:** review #1/#2 tại phiên bản đã chốt; 7 findings, 4 High/3 Medium; đối chiếu SRS/SC/ADR và các probe nêu trên. Chỉ thêm báo cáo review, không sửa nguồn thiết kế/DBML hoặc quyết định APPROVED.
- **Decisions:** không có quyết định mới; các khuyến nghị là PROPOSAL để tác giả xác minh.
- **Open questions:** tác giả trả lời mỗi finding; các câu hỏi DM/SEC và lựa chọn kỹ thuật chưa duyệt vẫn mở; ERD thực tế trên dbdiagram.io chưa kiểm.
- **Next:** tác giả điền Author response trong cùng file, sửa đầu ra DRAFT trên nhánh của PR #5; Codex re-check từng ID trên commit mới; người dùng duyệt/merge. Không tự merge PR #5.
