# Review — TASK-007: ma trận FR và re-check Gate 3 (Codex, 30/10/2026)

## What and why

**Scope:** [PR #14](https://github.com/TruongVyHao-22723701/smart-apartment/pull/14): script/ma trận FR, closure; đối chiếu năm đầu ra thiết kế, re-check REV1-01…05, SQ-RV-01…08, UI-RV-01…03 và phần sửa tiền/bảo mật đã merge. Không coi merge là bằng chứng đúng thiết kế.

**Branch + commit SHA reviewed:** `claude/fr-design-matrix@e0fbc22cb0870826c51d107cd105348ea3f3e047`, base `main` (PR #14). GitHub xác nhận #9/#10/#11/#12/#13 MERGED, #14 OPEN. Reviewer dùng worktree riêng `codex/review-design` và snapshot đọc/kiểm ngoài repo; không đổi file tác giả hoặc chạm worktree phiên khác.

**Not reviewed:** chưa chạy ứng dụng, Policy thật, HTTP, migration, PostgreSQL đồng thời, pg-boss, build/PWA/camera hoặc thiết bị thật. Chưa tự parse DBML/nhập dbdiagram.io trong lượt này. Không kiểm lại luật/giá thực, mọi phiên bản thư viện hoặc toàn bộ nhận định pháp lý trong audit. Không gọi Advisor theo lệnh người dùng.

**Rule:** chỉ sửa báo cáo/STATE reviewer. Không sửa thiết kế/SRS/ADR, tự duyệt Gate 3/CR-002, commit/push/merge hoặc implement.

## Kết luận hiện hành

- **15/16 finding gốc đã sửa nội dung thiết kế:** rev.1 5/5, sequence 7/8, UI 3/3; SQ-RV-03 còn NO. Bảng re-check trong báo cáo gốc ghi rõ giới hạn. Đây không phải PASS ứng dụng.
- **PR #14:** 146 hàng FR khớp SRS, 200 endpoint duy nhất; hai finding Medium về kiểm đầu ra cũ và truy vết sequence.
- **Bản Gate 3 gộp:** một High mới về FIFO sau đảo; **hai mục cũ SQ-RV-03 và AF-023 vẫn mở (High)**. AF-023 được ưu tiên High vì tiểu luồng hiện cụ thể hóa việc trả nguyên phản hồi mà thiếu binding.
- **Chưa đủ căn cứ đóng Gate 3.** Ngoài các mục dưới còn OPEN/audit cần disposition, ảnh ERD và phê duyệt của người dùng. PoC đã dời lát 0 theo D-080, không dùng NOT RUN PoC để tự chặn Gate 3.

## Findings

Vị trí thuộc snapshot ghim; hai vấn đề tiền/bảo mật có ở bản gộp, không quy là lỗi do PR #14 tạo ra. Không tạo finding trùng mới cho AF-023.

| ID | Severity | Location | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| G3-RV-01 | High | `docs/design/data-model-v0.1.md:171`–174; seq-04:82 | Công thức FIFO vẫn đếm nguồn credit đã bị đảo; có thể cho phép đảo làm Dư có âm. | FACT từ công thức và mô hình số: credit_in +100.000 → reversal −100.000 → giao dịch T credit_in +30.000 → credit_apply −20.000. Số dư thật 10.000; I_T=130.000, C=30.000, S=20.000 nên điều kiện S≤I_T−C cho đảo T, sau đảo còn −20.000. Không cần chạy đua. | Tính FIFO trên các nguồn còn hiệu lực, xử lý reverses_entry_id, dòng tiêu/hoàn/đảo/tái phân loại; không cộng credit_in lịch sử thô. Thêm kiểm số dư sau đảo không âm dưới khóa căn làm lớp bảo vệ bổ sung, không thay kiểm phần nguồn đã tiêu. Giữ hướng chặn của D-081; thêm ca đảo nguồn cũ rồi tạo/tiêu/đảo nguồn mới và ca đảo dòng tiêu. |
| SQ-RV-03 (carry-forward) | High | `docs/design/puml/seq-02-amenity-booking.puml:48`–64 | Break lồng trong alt chưa loại phần audit/commit nằm ngoài alt. | FACT nguồn: rollback/409 ở nhánh EXCLUDE và capacity; break chỉ nằm trong operand alt mode, nhưng INSERT audit, UPDATE key và COMMIT ở sau end của alt. Suy luận từ ngữ nghĩa enclosing-fragment UML: hết phần operand bị break không tự bỏ phần ngoài alt. Parser/render không kiểm lỗi này. | Đặt guard/dừng ở cấp bao toàn bộ phần tương tác cần hủy, hoặc đưa toàn bộ ghi/audit/commit vào nhánh thành công rõ ràng. Rà mọi break lồng, không chỉ thay tên opt bằng break. Giữ ID cũ, chưa đóng finding. |
| AF-023 (carry-forward) | High | `docs/design/puml/seq-01-qr-scan-two-step.puml:38`–47; cùng mẫu seq-02…07; DBML:1520–1528 | Replay chỉ tra key toàn cục và so request_hash; chưa kiểm user/endpoint trước trả response_body. | FACT: INSERT lưu user_id/endpoint nhưng SELECT conflict chỉ lấy hash/response WHERE key. Hai người có quyền gọi action, dùng lại key đã biết và cùng body, có thể nhận phản hồi của nhau; hai đường approve body rỗng cũng có thể nhận nhầm kết quả. Policy action trước đó không chứng minh quyền đọc phản hồi cũ. Audit đã nêu AF-023: ghi key cùng transaction đã sửa, binding chưa sửa. | Quy định cache chỉ replay cho cùng principal, method + route/đối tượng và nội dung chuẩn hóa. Kiểm owner/endpoint trước trả cache, hoặc khóa tổng hợp tương ứng; thống nhất API §5, DBML, UNIQUE dự phòng payment_txn và mọi tiểu luồng. Thêm ca khác user, khác path id/action và retry hợp lệ. Không dựa vào khó đoán key. |
| G3-RV-02 | Medium | `scripts/fr_matrix.py:169`–170 | --check không kiểm tệp đầu ra tồn tại/khớp nguồn, nên bỏ lọt ma trận cũ. | FACT kiểm script thật trong snapshot: thay toàn ma trận bằng tiêu đề cũ vẫn exit 0; đổi GET /me/alerts trong nguồn mà giữ ma trận cũng exit 0. Nhánh check trả trước khi dựng/đọc OUT. | Dựng đầu ra xác định cho cả hai chế độ; --check so nội dung với OUT, lỗi khi thiếu/lệch và không ghi file. Kiểm cả mất tệp, thiếu hàng và thay endpoint nguồn. |
| G3-RV-03 | Medium | `scripts/fr_matrix.py:116`–123; `docs/design/sequence-detailed-v0.1.md:16`–17; ma trận:80/100/102 | Index sequence cũ so với PlantUML, làm mất liên kết FR trong ma trận. | FACT: Trace seq-05 có mã MTR-07/09, seq-06 có FEE-07; index §1 thiếu ba mã. Ma trận in dấu trống cả ba, dù seq-05 mô tả rõ luồng duyệt đính chính của MTR-09. Script chỉ đọc index, không đối chiếu .puml theo closure §4. | Hòa giải index và nguồn sequence có thẩm quyền; chọn nguồn truy vết, kiểm chéo để phát hiện lệch, sinh lại và cập nhật số đếm. Thêm nhãn không chứng minh đạt toàn bộ AC. |

### Phản ví dụ và giới hạn

G3-RV-01 là mô hình tổng hợp số nguyên đồng theo đúng công thức đang viết, **không phải test hệ thống PostgreSQL đã thất bại**. Khóa căn không chữa được vì chuỗi diễn ra tuần tự. Chỉ kiểm tổng số dư có thể ngăn âm nhưng chưa xác định đúng tiền giao dịch nào đã tiêu theo FIFO.

AF-023 chưa được khai thác trên ứng dụng; chưa có ứng dụng để chạy. Guard đổi tài khoản UI đã sửa nhưng không bảo vệ đường gọi trực tiếp/cache server. Việc kiểm quyền endpoint mới không thay kiểm người sở hữu và phạm vi phản hồi cũ.

**Nguồn ngữ nghĩa SQ-RV-03 (kiểm 30/10/2026):** [OMG UML 2.5.1, XMI chính thức](https://www.omg.org/spec/UML/20161101/UML.xmi), ownedLiteral `InteractionOperatorKind-break` và constraint `CombinedFragment-break`, chỉ ra phạm vi bao là enclosingInteraction hoặc enclosingOperand; [Eclipse UML2, BREAK_LITERAL](https://archive.eclipse.org/archived_projects/archive_packing_area/mdt/archives/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/InteractionOperatorKind.html#BREAK_LITERAL) mô tả bỏ phần còn lại của fragment bao. Kết luận về đường seq-02 là suy luận đối chiếu nguồn, không test runtime. OMG PDF quá lớn cho web reader; đã đọc XMI chính thức bằng XML parser chuẩn, không giả nhận đã đọc PDF.

Số 37 FR có sequence đúng **theo index §1**, không phải số đo duy nhất từ nguồn. Probe đếm 39 FR ở comment Trace và hợp hai tập là 40; có nhãn ở index nhưng không có trong comment. Không máy móc dùng 40 thay 37 hoặc khẳng định 40 FR đạt AC; tác giả phải hòa giải nguồn.

## Re-check và những điểm còn mở

| Nhóm | Kết quả hiện hành | Bằng chứng / giới hạn |
|---|---|---|
| REV1-01…05 | 5/5 sửa nội dung | Draft tiers, Note, khóa chung căn, history Policy, đường đọc; xem [rev.1](codex-task-007-rev1.md). Parser lượt này NOT RUN. |
| SQ-RV-01…08 | 7/8 YES thiết kế; SQ-RV-03 NO | Snapshot chứng từ, AI action, nhiều kỳ, nghi trùng trong khóa, delivery retry, CAS hủy, HC publish đã sửa; xem [sequence](codex-task-007-sequence.md). Không đóng lỗi break lồng hoặc các OPEN độc lập. |
| UI-RV-01…03 | 3/3 YES thiết kế | UNKNOWN/đối soát, identity/context guard, RS-23; xem [UI](codex-task-007-ui-flows.md). |
| API-RV-03 gốc | Giữ YES | GET meter-replacements + meter_replacement.read_pending; không mở lại finding đã đóng. |
| SEQ-F1…F6 | Nội dung đồng bộ đã có | Job cha/con, parent_job_id/result, issue_state, reaper index, failed/dead, key theo slot/kỳ, nối ledger_entry.adjustment_id. Không xác nhận runtime/parse schema. |
| AF-003 / AF-015 | Giữ hướng sửa trước | Bản thay thế đi dự thảo/duyệt, khóa tiền chung; HC lập và BQL duyệt quan hệ. Không đổi SRS/quyền để làm review qua. |
| AF-006, AF-010…014, AF-017 | Có đặc tả sửa, chưa PASS runtime | Thu hồi idempotent, refund có duyệt, staff_alert của caller, cửa sổ ca, phạm vi qua cha/NULL global, id tham chiếu, TxContext/DAG. D-082 là hướng PROPOSAL, không tự duyệt Gate 3. |
| AF-009 | Chưa đóng hoàn toàn | Hướng D-081 đã ghi; công thức thực hiện còn G3-RV-01. |

Các vấn đề **đã công khai**, không tạo finding trùng:

- **Đính chính:** seq-05:71–78 chưa chốt receivable đích/thời điểm ghi tiền. Đang mô tả thêm dòng draft và ledger adjustment, còn phát hành sinh charge từ dòng; phải chỉ rõ một khoản chỉ ghi nợ một lần, kể cả hai correction trước phát hành. Tính đủ kỳ chưa giải quyết phần này.
- **Queue:** claim/fencing, chunk đã issued trước thu hồi, hoàn tất lô khi con lỗi/blocked; giữ cổng PoC lát 0 theo D-080. Bất biến thiết kế vẫn phải rõ trước implement; chunk 50 chưa là benchmark.
- **Trùng nghiệp vụ:** seq-03:46 công khai reference_no xuyên căn còn OPEN; YES của SQ-RV-05 chỉ đóng phản ví dụ gốc ở phạm vi cùng căn/chưa định danh đã nêu.
- **Audit còn lại:** closure §2 vẫn ghi AF-018…029/P3 UNKNOWN. AQ-08/AF-018 (người mới trả nợ người cũ), AQ-11/AF-028 (lưu/xóa PII), AQ-12/AF-027 (đơn vị quota) chưa có quyết định đóng/defer được chỉ ra trong closure. AF-025 (đếm QR active nhưng hết hạn/hết lượt) cũng cần disposition. AF-029 đã có liên kết người nộp và nhánh lịch sử, không vì thế tự đóng toàn audit. Chưa xác minh lại pháp lý AF-028.

## Validation

| Kiểm | Kết quả | Phạm vi thực tế |
|---|---|---|
| Git/PR | PASS | Fetch, pin PR #14 khớp; tác giả sạch trước/sau check, không sửa worktree phiên khác. |
| Probe FR/API | PASS kiểm nguồn | 146 hàng duy nhất bằng SRS, 200 endpoint duy nhất; 145 FR có endpoint, 143 có màn hình. Không chứng minh AC. |
| Fault injection --check | FAIL chức năng phát hiện đầu ra cũ | Hai ca bỏ lọt ở G3-RV-02; chỉ đổi snapshot thử và hoàn nguyên, không sửa tác giả. |
| Sinh lại matrix + 6 DBML view | PASS nội dung đồng bộ | So có chuẩn hóa CRLF/LF; không phải parser. Probe đầu so bytes vấp khác xuống dòng, đã sửa phép so và chạy lại. |
| Ma trận quyền | PASS kiểm tĩnh | Generator literal khớp JSON: 49 hàng, 145 action, 216 grant; 441 ô vai trò/hàng khớp SRS; 12 fixture action/route. Không phải 1.305 test Policy thực. |
| Mô hình phản ví dụ | PASS tái hiện | `E:/CodexScratch/review-gate3-probe.py`: FIFO sau đảo, replay thiếu binding; không HTTP/PG. |
| PlantUML 8 nguồn hiện hành | PASS cú pháp/render | Java 17.0.8/MIT jar 1.2026.9 có sẵn; checkonly, 8 SVG/8 PNG ngoài repo. Xem contact sheet bố cục tổng thể, chưa kiểm bản in A4. |
| Doc lint/decision-log snapshot | PASS | 0 ERROR, 2 WARN cũ ở process-catalog; declog 0 lỗi. |
| check.ps1 tác giả | PASS | Lint 0 ERROR/2 WARN, declog 0; quét mẫu secrets 512 file tracked; HEAD/trạng thái không đổi. Không phải audit bảo mật toàn diện. |
| DBML parse/dbdiagram.io | NOT RUN | Đếm 75 Table/sinh view không thay parser. Ảnh ERD vẫn việc người dùng. |
| PoC/HTTP/PG/PWA/thiết bị/CI | NOT RUN | Không cài gói, dựng ứng dụng hoặc suy kết quả runtime từ kiểm tĩnh. |
| Kiểm báo cáo reviewer | PASS sau chỉnh SQ-RV-03 | check.ps1 0 ERROR/2 WARN, declog 0 lỗi, quét 485 file tracked; diff --check sạch. Bốn report chưa tracked được kiểm thêm whitespace và mẫu key/token/private-key, không phát hiện; kiểm mẫu không phải audit bảo mật. |

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| G3-RV-01 | ACCEPT | Tính tay lại phản ví dụ của Codex theo công thức cũ (S ≤ I_T − C cho qua, sau đảo −20.000) và công thức mới trên nguồn còn hiệu lực (P=0, U=20.000 ⇒ chặn); 13 ca số tính tay rồi chạy mô phỏng khớp. | data-model §5.3.1 viết lại (loại cặp gốc/đảo, FIFO trên nguồn còn hiệu lực, lớp bảo vệ B−C ≥ 0 dưới khóa căn), §5.4 ràng buộc dòng đảo, seq-04. Chưa chạy PostgreSQL. Chưa quyết: đảo tái phân loại FR-PAY-17 có dùng cùng kiểm (mặc định: có). |
| SQ-RV-03 | ACCEPT (tiếp tục) | Codex đúng: break nằm trong operand alt của seq-02 nên audit/UPDATE key/COMMIT sau end vẫn chạy. Đã rà mọi break ở seq-01…08. | seq-02: hai break đưa ra cấp bao ngoài alt, nhánh slot/capacity bên trong; mỗi request/job độc lập bọc trong `group` để break không hủy luồng khác; ghi chú 'Mọi nhánh lỗi dừng trước audit/commit' ở mỗi tệp; seq-04 làm riêng khi sửa FIFO. 8/8 -checkonly. Việc dùng `group` là diễn giải UML của tác giả, reviewer xác nhận. |
| AF-023 | ACCEPT | Đọc lại INSERT/SELECT idempotency trong các .puml: SELECT chỉ so key và hash. | seq-01…07 so user_id + endpoint chuẩn hóa + request_hash trước khi trả cache; sai ⇒ 422 IDEMPOTENCY_MISMATCH, không trả response_body. api §5, DBML Note (PK(key) giữ nguyên, kiểm ở service), data-model §5.5, security NT-J1…J6. Chưa chạy trên ứng dụng. |
| G3-RV-02 | ACCEPT | Chạy lại 5 kịch bản trên bản sao bằng --root: khớp (0), mất tệp (1), xóa hàng (1), đổi tiêu đề (1), đổi endpoint nguồn (1). | scripts/fr_matrix.py dựng nội dung xác định cho cả hai chế độ; --check so với tệp, không ghi file. |
| G3-RV-03 | ACCEPT | Đối chiếu dòng Trace trong .puml với index §1; grep SRS cho mã thêm vào. | .puml là nguồn truy vết; index §1 thêm FR-MTR-07, FR-MTR-09, FR-FEE-07, bỏ FR-EMG-01 (chỉ có ở thân seq-08, không ở Trace); --check lỗi khi lệch; ma trận sinh lại: 39 FR có sequence. |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| G3-RV-01 | NO | Chờ FIFO có đảo và ca phản ví dụ |
| SQ-RV-03 | NO | Break lồng alt chưa bao phần audit/commit còn lại |
| AF-023 | NO | Cùng transaction đã có; binding replay chưa đủ |
| G3-RV-02 | NO | Chờ --check phát hiện OUT thiếu/cũ, không ghi |
| G3-RV-03 | NO | Chờ hòa giải index/PlantUML và sinh lại |

## Needs the user / Next

- Tác giả sửa DRAFT và đáp từng mục, reviewer re-check bản mới. Hai Medium thuộc PR #14; tiền/bảo mật có thể sửa PR riêng trước Gate 3.
- Gate 3 cần ảnh ERD D-056, danh sách lựa chọn kỹ thuật có điều kiện, disposition audit/OPEN và phê duyệt rõ của người dùng. Không yêu cầu chạy PoC đã được D-080 dời đi.
- CR-002 cần duyệt riêng trước sửa SRS/SD-08; D-081/D-082 chọn hướng không tự là lệnh áp vào tài liệu đã APPROVED. AQ-08 cần thẩm quyền: mặc định giữ quy tắc SRS, không tự cho chỉ định phân bổ để chữa thiếu quyết định; cần chọn hướng/CR hoặc defer rõ.
- Closure còn thông tin cũ: TC1 vẫn 4/5, build/QR vẫn chờ #5, §4 script chưa tạo, checkpoint còn mục đã xong và AF-017 chờ xác nhận dù D-082 đã ghi. Cần cập nhật; không dùng các câu cũ làm quyền thực thi.

## Tried and dropped

- Không suy Gate 3 đạt từ 146 tên FR/lint/merge, không đếm bảng theo nhóm là phủ AC.
- Không tạo mã mới trùng AF-023 hoặc các OPEN; không cài parser để làm đẹp kết quả.
- Không coi khác CRLF/LF là lỗi ma trận; không gọi Advisor, đổi deny UI-03 hoặc sửa nguồn tác giả.

## Constraint delta

**none** — chỉ review/re-check; không đổi Active constraints/SRS/ADR/quyết định hoặc ghi APPROVED mới.

## Checkpoint

- **Done:** re-check 16 finding gốc (15 YES, SQ-RV-03 NO); kiểm ma trận/nguồn/quyền, render 8 sequence; ba finding mới và hai mục cũ còn mở với bằng chứng/giới hạn.
- **Decisions:** không phê duyệt mới, Advisor, commit/push/merge, TASK-008 hoặc implement.
- **Open:** phản hồi/sửa, audit/OPEN cần disposition, ERD, CR-002, người dùng duyệt Gate 3 riêng.
- **Next:** bàn giao báo cáo cục bộ (chưa commit/push) → tác giả sửa/đáp → reviewer re-check pin mới. PR #14 vẫn OPEN, head pin không đổi khi kiểm cuối; checkout tác giả sạch.


## Author note (Claude, 30/10/2026)
Cả 5 mục ACCEPT và đã sửa ở mức thiết kế (chưa có runtime). Thêm: ràng buộc dòng đảo vào DBML Note; disposition các mục audit còn UNKNOWN (AF-018…029, AQ-08/11/12, AF-025) ở `gate3-closure` §5B. Re-check: để reviewer điền.
