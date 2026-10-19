# Review — TASK-007 #1 dữ liệu và #2 bảo mật (Codex, 19/10/2026)

**Scope:** PR [#5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5): `docs/design/data-model-v0.1.md`, `docs/design/dbml/smart-apartment.dbml`, `docs/design/security-design-v0.1.md`; đối chiếu các AC liên quan trong SRS, success criteria và ADR đã duyệt. `STATE.md` và D-058 được đọc để xác định phạm vi, không phải quyền bắt đầu đầu ra tiếp theo.

**Branch + commit SHA reviewed:** `claude/design-data-model@4aeaf56a1c99643f0e6375b93943d827d5fd0a95` (PR #5); base `main@5a508b4e0bec9076294ecdc11d2d06b9c2fdd195`. Báo cáo ở nhánh `codex/review-design`, worktree riêng ngoài checkout chính. Trong lúc review, tác giả tách indexes/TableGroup sang từng dòng; đã cập nhật snapshot và xác nhận nội dung DBML sau khi bỏ khoảng trắng không đổi, các ràng buộc được nhận xét giữ nguyên.

**Đối chiếu delta bổ sung:** `claude/design-data-model@86e6a99d8c4ff8bbcaa1091aac2d73c9f87cd550` thêm sáu view ERD và script tách. Đã xác nhận nguồn DBML chuẩn và security-design không đổi; data-model chỉ thêm 11 dòng trình bày ở §1.1; cả 66 định nghĩa bảng đầy đủ trong sáu view trùng nguồn. Bảy findings vẫn áp dụng; vị trí dòng trong bảng dưới đây thuộc snapshot review chính (các dòng data-model sau §1.1 tăng thêm 11 ở bản bổ sung). Không đánh giá chất lượng bố cục/cardinality đã render hoặc bảo đảm mọi quan hệ đều xuất hiện trong view rút gọn.

**Not reviewed trong báo cáo này:** chưa nhập/xuất trên chính dbdiagram.io (D-056 giao người dùng thao tác); không đánh giá SVG ERD/bố cục/cardinality bằng hình; không chạy lại parser `@dbml/core`; không có migration, ứng dụng hay test tích hợp ứng dụng để chạy. Không đánh giá hiệu năng, thư viện ORM/xác thực bằng PoC, hoặc ASVS đầy đủ. Review #3 nằm riêng trong [codex-task-007-api.md](codex-task-007-api.md); không làm #4–#5.

**Rule:** không sửa tài liệu được review hoặc quyết định APPROVED. Các mô phỏng dưới đây kiểm cách diễn giải thiết kế, **không** khẳng định ứng dụng đang có lỗ hổng. Tác giả phản hồi; người dùng quyết định.

## Kết luận

**Re-check mới nhất: 7/7 findings đã sửa ở mức thiết kế.** RV-02 và RV-06 được đóng trong lượt bổ sung ở cuối mục Re-check; năm YES trước đó không có thay đổi liên quan. Bảng findings và lượt 5/7 được giữ làm lịch sử, không phải lỗi còn mở. Kết quả này chỉ đóng bảy findings của #1/#2, **không** đồng nghĩa toàn PR #5 sẵn sàng merge: review API #3 riêng còn findings. Các đầu ra vẫn DRAFT; không duyệt Gate 3 hoặc cho phép làm #4–#5/implement.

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

Nguồn: [phản hồi tác giả trên PR #5](https://github.com/TruongVyHao-22723701/smart-apartment/pull/5#issuecomment-6263292440). Codex chép tóm tắt vào cùng file theo protocol; đây là lời tác giả, không phải kết quả kiểm chứng của reviewer. Tác giả cho biết chưa chạy PoC SQL và yêu cầu re-check.

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Tác giả đọc lại §5, xác nhận danh sách action dùng chung cả hàng | Thêm bảng 5.1/5.2, permission-matrix.json, script đối chiếu ô SRS, NT-A1…A3 và SEC-08 |
| RV-02 | ACCEPT | Tác giả xác nhận rule ai.* chặn cả release | Tách ai.run.* khỏi ai.control.*, thêm NT-G7/G8 |
| RV-03 | ACCEPT | Tác giả xác nhận ví dụ cũ làm receivable âm 40.000 | Đặc tả điều chỉnh nguồn và tái phân loại dương, thêm ví dụ |
| RV-04 | ACCEPT | Tác giả xác nhận EXCLUDE thiếu điều kiện chế độ | Thêm slot_exclusive chốt lúc đặt vào predicate, thêm ca capacity |
| RV-05 | ACCEPT | Tác giả xác nhận unique cũ chặn FR-MTR-08 | Thêm reading_kind, measured_on, unique một phần cho period_close; giữ DM-03 về công thức phí |
| RV-06 | ACCEPT | Tác giả xác nhận allocation âm nên công thức cũ sai | Viết công thức có dấu và tách ca chưa định danh, bù Dư có, refund, reversal |
| RV-07 | ACCEPT | Tác giả xác nhận trigger cũ chặn sa_retention | Thêm ngoại lệ đúng vai trò, DELETE gate_scan_log quá cutoff cấu hình, giữ bất biến audit/sổ cái |

## Re-check (reviewer, after fixes)

**Lịch sử lượt re-check trước — 5/7:** `claude/design-data-model@1cd51d664efa77cb53afa4f5f8e1dcaa7708582c` (PR #5, 19/10/2026). Không sửa nguồn thiết kế hoặc checkout chính. Kết quả YES chỉ xác nhận lỗi được nêu đã được xử lý trong đặc tả và probe hẹp; không chứng minh migration/ứng dụng/CI đã đạt.

**Head bổ sung trong lúc re-check:** `claude/design-data-model@c443a8885d11a6aac3f6d3f50ec00df0c41812e3` thêm api-contract, cập nhật STATE và work log. Đã đối chiếu delta: data-model, DBML chuẩn và security/permission matrix không đổi, nên kết quả 5/7 và hai điểm còn lại vẫn áp dụng cho #1/#2. **Chưa review api-contract (#3)** trong lượt đóng vòng bảy findings này; không suy rộng kết quả thành kết luận toàn bộ nội dung mới của PR #5 đã được review.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Bước 4 yêu cầu action tường minh. JSON khớp 27×9 ô SRS ở mức có/không quyền; 98 action, 135/882 cặp được cấp. 14 kỳ vọng độc lập về đọc/ghi/duyệt/control khớp; NT-A2 yêu cầu fixture độc lập, NT-A3 phân biệt thu hồi. SEC-08 vẫn mở cho diễn giải nghiệp vụ chưa duyệt |
| RV-02 | NO | Đã cho control release đi qua và thêm ca dương tính. Tuy nhiên rule chặn ai.run.* chưa khớp action A2 thực tế ai.faq.ask trong JSON; chưa có ánh xạ máy đọc/thuật toán phân loại rõ. Xem R1 |
| RV-03 | YES | §5.2 có tái phân loại +20.000 đưa receivable −20.000 về 0, credit +20.000; probe số và đảo hai chân khớp. Không duyệt lựa chọn mô hình sổ cái hay toàn bộ các nghiệp vụ tài chính |
| RV-04 | YES | Cột slot_exclusive và predicate cùng có ở nguồn/định nghĩa view. Probe PG17 cho hai capacity booking trùng khoảng thành công, slot booking thứ hai bị exclusion violation |
| RV-05 | YES | Có measured_on/reading_kind và unique một phần được mô tả. Probe PG17 lưu mid_period + period_close cùng kỳ, chặn điểm chốt thứ hai. Không kết luận công thức chia phí hoặc mọi trường hợp đo cùng ngày đã hoàn tất |
| RV-06 | NO | Đã sửa ca receipt không bù Dư có, nhưng công thức mới trừ SUM(credit_apply) trong khi credit_apply mang dấu âm. Ca kết hợp bù 30.000 + thu 70.000 cho nợ 100.000 cho kết quả 130.000. Xem R2 |
| RV-07 | YES | Đã đặc tả ngoại lệ hẹp và cutoff cấu hình. Probe PG17 cho sa_retention xóa log cũ, chặn log mới, app DELETE, UPDATE và xóa audit. Chưa thử migration/quyền đọc config thực tế; probe dùng cutoff mô phỏng |

### R1. RV-02 — Thống nhất action thực tế với họ bị Kill Switch chặn

Vị trí hiện tại: `docs/design/security-design-v0.1.md:40`, §5.2 và dòng 154; `docs/design/permission-matrix.json:357`.

- §3 bước 2 chỉ chặn action họ `ai.run.*`; §5.2/JSON vẫn cấp cư dân action `ai.faq.ask`, không có `ai.run.faq.ask`.
- §5 ghi “tức ai.faq.ask” theo ngữ nghĩa, nhưng không chỉ rõ đây là alias cần chuẩn hóa hay danh mục loại action. JSON chỉ có grant, không có run/control classification. Nếu thực thi bằng kiểm tiền tố theo tên hiện có, `ai.faq.ask` không khớp và không bị Kill Switch chặn.
- Probe xác nhận `ai.faq.ask` có trong grant RES, không bắt đầu bằng `ai.run.`. Đây là mâu thuẫn tên/đặc tả, **không** phải quan sát app đang bỏ qua Kill Switch.

**Cần sửa:** hoặc dùng tên canonical ai.run.* xuyên suốt bảng/JSON/ca kiểm thử, hoặc khai báo danh mục/ánh xạ tường minh cho mọi action gọi suy luận (kể cả A2 và job A1/A3/OCR), nêu thuật toán chuẩn hóa trước bước 2. Giữ ai.control.* ngoài nhánh bị chặn, nhưng vẫn kiểm quyền D-050. Ca re-check phải dùng **đúng action string trong permission-matrix.json**: Kill Switch ON + RES gọi A2 ⇒ từ chối; QT release kèm lý do ⇒ thành công; BQL release ⇒ từ chối. Không chỉ test một tên ai.run.* giả định chưa tồn tại.

### R2. RV-06 — Sai dấu còn lại ở phần credit_apply

Vị trí hiện tại: `docs/design/data-model-v0.1.md:106` và dòng 127.

§5.2 quy ước credit_apply **âm** trên unit_credit, kèm allocation âm giảm nợ. §5.4 mới dùng:

`−SUM(allocation receivable) + SUM(credit_in unit_credit) − SUM(credit_apply nếu có) = amount_vnd`

Ca mà cụm “nếu có” cho phép: nợ 100.000, dùng Dư có 30.000 và thu tiền mới 70.000, tổng allocation = −100.000, credit_apply = −30.000, credit_in = 0. Vế trái hiện tại = 100.000 − (−30.000) = **130.000**, không phải 70.000.

**Cần sửa:** nếu gom cả bù Dư có vào tập bút toán đối chiếu của receipt, dùng **+ SUM(credit_apply, account=unit_credit)** theo quy ước có dấu (ca trên: 100.000 − 30.000 = 70.000). Nếu thiết kế luôn tách bù Dư có khỏi txn receipt, bỏ hạng đó và đặc tả rõ các dòng/tập txn được tính; không để một công thức hứa hỗ trợ cả hai mà không định nghĩa tập dòng. Thêm ca độc lập chỉ bù Dư có, kết hợp bù + tiền mới, thu dư và đảo; đừng chỉ kiểm lại ví dụ 100.000/80.000/20.000 vốn không có credit_apply. Đây là sửa nhất quán PROPOSAL, không thay FR-PAY-03.

### Validation cho lượt re-check

- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`: CHECK PASSED, lint 0 ERROR/2 WARN có sẵn, decision-log 0 lỗi, secret scan 469 tệp không phát hiện mẫu secret; `git diff --check` không có lỗi khoảng trắng. Đây là kiểm local, không phải trạng thái CI.
- `E:/CodexScratch/review-design/recheck_logic.py`: 14 cặp vai trò/action kỳ vọng độc lập khớp, đối chiếu 27×9 ô SRS/JSON; kiểm lại reclass và ba ca receipt không dùng credit_apply; tái hiện hai điểm R1/R2 còn lại. Sáu view chứa đủ 66 định nghĩa bảng đầy đủ trùng nguồn mới. Không chạy script sinh để ghi đè đầu ra của tác giả.
- `E:/CodexScratch/review-design/recheck.sql`: ba nhóm probe sửa trên PostgreSQL 17.0 riêng; capacity/slot, mid-period/close và retention có cả ca cho phép/từ chối như bảng trên. Đã ROLLBACK và dừng server loopback, không đụng DB hiện có. Cutoff retention dùng thiết lập phiên mô phỏng giá trị cấu hình; chưa kiểm hàm đọc config hoặc GRANT của migration thật. Không chạy các test cũ đã đạt nếu không liên quan thay đổi.
- Các probe là kiểm thiết kế thu hẹp, không phải toàn bộ ma trận 882 ca thực thi ứng dụng, kiểm đồng thời nhiều luồng, hay test CI. Hai điểm còn lại chưa có sửa nên không được ghi PASS.
- Hình khái niệm er-overview mới và thử nhập/xuất chính dbdiagram.io không thuộc lượt xác minh 7 findings; chưa xác nhận bố cục/render. Không chạy lại @dbml/core hoặc cài thêm thư viện.

### Re-check bổ sung — đóng RV-02/RV-06

**Branch + commit SHA re-checked:** `claude/design-data-model@adf60e51387f810de952605557211f04114785d8` (PR #5, 19/10/2026). Bản sửa hai điểm là `claude/design-data-model@c0f7a3476e9e5a28af7508b6fed79113edde89b6`; đối chiếu delta cho thấy lần cập nhật viewer sau đó không thay nguồn thiết kế liên quan. Hai mục R1/R2 phía trên là phản ví dụ **trước bản sửa**, nay đã đóng. Phản hồi bổ sung: người dùng chuyển lời tác giả xác nhận cả hai đúng và đã sửa; không tự gán lời ACCEPT mới cho các vấn đề khác.

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | Giữ kết quả lượt trước; không đổi permission-matrix hoặc luật action liên quan |
| RV-02 | YES | security §5 dòng 154 định nghĩa bốn thao tác Gateway và ánh xạ action người dùng; kiểm Kill Switch ở cổng chung sau Policy, không dựa tiền tố action vai trò. Probe dùng đúng ai.faq.ask của RES cùng ba đường A1/A3/OCR; ON chặn chạy, OFF cho qua lớp switch; QT release được, BQL không được. Nghiệp vụ thủ công không bị đồng nhất với gọi Gateway |
| RV-03 | YES | Giữ kết quả lượt trước; không đổi quy tắc tái phân loại công nợ âm |
| RV-04 | YES | Giữ kết quả lượt trước; không đổi slot_exclusive/predicate và ràng buộc capacity |
| RV-05 | YES | Giữ kết quả lượt trước; không đổi measured_on/reading_kind/unique một phần |
| RV-06 | YES | data-model §5.2/5.4 dòng 106/127 tách hai chân credit_apply không txn_id, bất biến receipt chỉ tính allocation/credit_in cùng txn_id. Ca nợ 100.000, bù 30.000, thu 70.000 đối chiếu ra 70.000, nợ còn 0. Có ca thu đủ/thiếu/dư, chỉ bù và đảo theo tài khoản; đây là kiểm số của thiết kế, không chạy service |
| RV-07 | YES | Giữ kết quả lượt trước; không đổi ngoại lệ retention và bất biến audit/sổ cái |

**Validation lượt bổ sung:** probe Python chuẩn `E:/CodexScratch/review-design/close_two_api_probe.py` đạt cho hai sửa đổi. Không chạy lại probe SQL/ma trận cho năm điểm đã đạt vì không đổi nguồn liên quan. `scripts/check.ps1` và kiểm khoảng trắng của hai báo cáo được ghi ở [validation API](codex-task-007-api.md#validation-thực-tế) cho cùng lượt cập nhật. Không có test HTTP/Gateway/migration thực hoặc xác nhận CI. Không thay ma trận quyền hay quyết định APPROVED.

## Needs the user

- **Bảo mật (RV-01, RV-02, RV-07):** mặc định sửa DRAFT theo quyền và retention đã có, không mở rộng quyền hay đổi D-050/SRS. Nếu tác giả muốn đổi ma trận quyền hoặc nới bất biến thì trình người dùng, không coi review là phê duyệt.
- **Tài chính (RV-03, RV-06):** mặc định giữ yêu cầu số dư đúng, chỉ-thêm và đảo theo SRS. Cách gộp Phân bổ/Dư có vào ledger_entry vẫn PROPOSAL; cần người dùng duyệt ở Gate 3 sau khi có các ca số kiểm chứng, không mặc nhiên APPROVED vì reviewer đề nghị sửa dấu.
- **Công cụ và phạm vi:** nhập thử/xuất SVG bằng chính dbdiagram.io còn do người dùng thực hiện theo D-056, chỉ lược đồ. Bảy findings đã đóng không thay việc duyệt thiết kế; API #3 có báo cáo riêng, #4/#5 và implement vẫn chỉ bắt đầu khi người dùng cho phép.

## Checkpoint

- **Done:** re-check bổ sung trên phiên bản đã chốt; 7/7 YES ở mức đặc tả, RV-02/RV-06 đóng bằng probe mới, giữ lịch sử 5/7 và phản ví dụ cũ. Chỉ sửa báo cáo, không sửa nguồn thiết kế/DBML hoặc quyết định APPROVED.
- **Decisions:** không có quyết định mới; các khuyến nghị là PROPOSAL để tác giả xác minh.
- **Open questions:** các câu hỏi DM/SEC (gồm SEC-08) và lựa chọn kỹ thuật chưa duyệt vẫn mở; ERD thực tế trên dbdiagram.io chưa kiểm; findings API xem báo cáo riêng.
- **Next:** tác giả phản hồi review API, reviewer re-check sau sửa; người dùng quyết định duyệt/merge. Chưa merge PR #5/#6, chưa Gate 3, chưa làm #4/#5 hoặc implement.
