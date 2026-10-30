# Review — TASK-007 #4 sequence-detailed (Codex, 30/10/2026)

## What and why

Review [PR #9](https://github.com/TruongVyHao-22723701/smart-apartment/pull/9): tám sequence nguồn và tài liệu giải thích, đối chiếu API, Policy/ma trận quyền, data-model/DBML, SRS và CR-001 tại **cùng snapshot**. Không xem số đếm/lint hoặc render thành công là bằng chứng đúng nghiệp vụ.

**Branch + commit SHA reviewed:** `claude/design-sequence@e7a10dcbf0a18b24176ea2aff32275400aeff0c8`; base `main@ff3a941726f09c621dcd028918185f6aabcbe6c0`. Delta PR: 11 file, gồm tám `.puml`, sequence-detailed, STATE và add-log. Reviewer dùng worktree riêng, nhánh `codex/review-design`; nguồn pin được trích xuất ngoài repo để kiểm, không đổi checkout tác giả.

**Not reviewed:** không có HTTP/Policy thật, migration hay worker ứng dụng để chạy; không chạy đồng thời PostgreSQL, benchmark chunk hoặc PoC pg-boss. Các trace dưới đây là lỗi/mâu thuẫn của **thiết kế**, không phải tuyên bố đã khai thác một ứng dụng. Không review lại toàn bộ rev.2/#1–#3, không duyệt SQ-1…SQ-5 hoặc Gate 3, không làm #5 ui-flows.

**Điều phối:** người dùng yêu cầu dừng Astra/không cần Advisor trong lượt này; đã dừng, không gọi tiếp. Phiên chính tự đối chiếu nguồn, kiểm mô hình và kết luận dưới đây. Không sửa rulebook của tác giả trong một PR review.

## Kết luận

**Cần sửa 8 finding: 4 High, 4 Medium.** Chưa nên merge/chốt sequence làm đầu vào implementation. Những điểm tác giả đã tự nêu SEQ-F1…F6 được theo dõi riêng, không đếm lại thành finding mới.

**Đã tháo được chặn môi trường:** máy có Java **17.0.8** tại `C:/Program Files/Java/jdk-17/bin/java.exe`; chỉ PATH mặc định trỏ Java 8. Dùng Java 17 và PlantUML MIT **1.2026.9** đúng quy tắc dự án: tám nguồn nguyên trạng đều kiểm cú pháp và render SVG/PNG thành công. Không đổi PATH, không cài JDK hoặc thêm jar vào repo.

## Findings

Tất cả vị trí bên dưới thuộc **snapshot tác giả được pin**, không phải nguồn thiết kế cũ trong checkout reviewer. Severity đánh giá tác động nếu triển khai đúng luồng đang mô tả.

| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| SQ-RV-01 | High | `docs/design/puml/seq-06-fee-batch-issue-job.puml:57`, dòng 59–61 | Job phát hành INSERT thông báo mới thay vì phát hành các chứng từ đã duyệt trong lô. | FACT: DBML dòng 673 đặt unique căn/kỳ cho cả draft/pending/issued; lô duyệt đã có `fee_notice` thành viên và phiên bản cố định. INSERT mới gặp bản đang tồn tại sẽ DO NOTHING, rồi không tạo khoản phải thu. Nếu chưa có bản, luồng lại tạo nội dung mới thay vì dùng bản duyệt. | Worker dùng danh sách id/phiên bản đã đóng băng, kiểm lại hash/trạng thái dưới khóa, chuyển đúng bản được duyệt sang issued và sinh charge một lần. Nhánh thiếu nước vẫn phát hành các dòng phí khác của bản đã duyệt. |
| SQ-RV-02 | High | `docs/design/puml/seq-08-ai-gateway-killswitch.puml:16`, dòng 17/28 | Đưa `ai.run.*` vào Policy vai trò dù đây chỉ là thao tác nội bộ Gateway. | FACT: security dòng 195 phân biệt rõ action người dùng và thao tác Gateway; JSON không cấp bất kỳ `ai.run.*` cho vai trò nào. Làm đúng bước 4 default-deny thì mọi yêu cầu chạy AI trong sơ đồ bị chặn, trái nhánh ALLOW. | Authorize action thật của endpoint trước; sau đó ánh xạ sang run.a1/a2/a3/ocr và kiểm Kill Switch tại Gateway trên mọi đường vào. Không chữa bằng cách cấp wildcard ai.run cho vai trò. |
| SQ-RV-03 | High | `docs/design/puml/seq-08-ai-gateway-killswitch.puml:30`; seq-06 dòng 23; seq-01 dòng 40 | Nhánh từ chối/rollback dùng `opt`, nhưng tác dụng phụ/ALLOW nằm tiếp sau `end`, không có nhánh dừng. | FACT: SEQ-08 từ chối quyền ở 30–32 rồi vẫn ALLOW/dựng ngữ cảnh ở 33–35; ca khẩn ở 37–39 vẫn tiếp tục gọi mô hình. SEQ-06 rollback/409 rồi vẫn enqueue/commit; SEQ-01 thiếu lý do rollback/422 rồi vẫn ghi log. Các nhánh quota/trùng nghiệp vụ/replay cũng cùng pattern. Đây là lỗi hành vi của sequence, không phải lỗi parser. | Dùng `break` bao toàn bộ phần tương tác còn lại cần kết thúc, hoặc alt/else sao cho chỉ nhánh hợp lệ được tới ghi/commit. Thể hiện return/abort tường minh; mũi tên phản hồi đơn thuần không thay combined fragment dừng. |
| SQ-RV-04 | High | `docs/design/puml/seq-05-meter-correction-approve.puml:29`, dòng 30–39 | Duyệt đính chính chỉ thể hiện một kỳ/một chênh lệch, không tính lại toàn bộ các kỳ bị ảnh hưởng. | FACT: SRS dòng 180 và CR-001 §5 yêu cầu xét toàn khoảng tiêu thụ bị ảnh hưởng theo từng kỳ gốc. Sequence chỉ đọc dữ liệu cùng căn/kỳ, tính một delta rồi ghi một origin_period; không có bước tìm khoảng hai phía điểm đọc hay vòng lặp kỳ. Sửa điểm giữa thay đổi cả đoạn trước và sau dù chỉ có một đồng hồ. | Đưa giá trị đính chính đang duyệt vào tập điểm đọc ứng viên, tìm mọi khoảng/kỳ bị ảnh hưởng, phân bổ/gộp lượng và tính từng delta bằng biểu giá kỳ gốc. Ghi toàn bộ delta và duyệt trong cùng transaction dưới khóa căn; không chỉ sửa ví dụ hai đồng hồ. |
| SQ-RV-05 | Medium | `docs/design/puml/seq-03-payment-receipt-dup-vs-replay.puml:29`, dòng 37–42 | Kiểm trùng nghiệp vụ trước khóa căn để lọt hai giao dịch trùng có key khác nhau. | FACT: cả A và B có thể SELECT không thấy bản nghi trùng trước khi ai commit; sau đó tuần tự lấy khóa căn nhưng không SELECT lại. idempotency_key khác nhau và dup_fingerprint không unique nên cả hai ghi thu mà chưa ai xác nhận trùng. | Sau khi có khóa bảo vệ tập nghi trùng, đọc lại fingerprint/tham chiếu trong giao dịch trước INSERT. Định nghĩa thêm khóa/phạm vi cho trường hợp chưa định danh căn; vẫn cho phép người dùng xác nhận trùng bằng key mới, không biến fingerprint thành chặn cứng. |
| SQ-RV-06 | Medium | `docs/design/puml/seq-07-outbox-notification.puml:48`, dòng 49–57 | Gửi lỗi được commit nhưng job đánh dấu done; chạy lại lại bỏ qua bản gửi failed. | FACT: lỗi từng người nhận chỉ UPDATE failed trong opt, không làm job fail/requeue; cuối job vẫn done. Kể cả được chạy lại, INSERT conflict trả 0 hàng và nhánh 53–54 bỏ qua mọi row đã có, không phân biệt failed với sent. Không đáp ứng gửi lỗi phải thử lại của FR-NTF-05. | Lưu và claim lại từng delivery queued/failed đủ điều kiện; chỉ bỏ qua bản đã hoàn tất. Hoặc rollback/fail toàn job theo một chính sách nhất quán. Không suy từ UNIQUE delivery ra bảo đảm gửi thành công hay exactly-once bên ngoài DB. |
| SQ-RV-07 | Medium | `docs/design/puml/seq-02-amenity-booking.puml:56`, dòng 57–59 | Hủy lặp lại tiếp tục trừ counter sức chứa. | FACT: UPDATE booking không có điều kiện chuyển từ trạng thái còn hiệu lực/RETURNING để biết vừa hủy; tiếp đó booked trừ n vô điều kiện trong nhánh capacity. Request hủy lặp hoặc hai lần đồng thời có thể trả chỗ hai lần, làm nhận vượt sức chứa thực. | Khóa/CAS đúng booking từ trạng thái được hủy; chỉ hoàn counter/quota khi thực sự chuyển trạng thái một lần. Lấy n và slot từ booking đã lưu, kiểm hạn hủy; lặp lại trả trạng thái cũ, không trừ thêm. |
| SQ-RV-08 | Medium | `docs/design/puml/seq-07-outbox-notification.puml:8`, dòng 19 | Chủ thể BQL được vẽ ALLOW để publish nhưng ma trận chỉ cấp action này cho HC. | FACT: security dòng 157/JSON: BQL có read_pending/approve, HC có write/publish. Policy đúng sẽ chặn BQL-only trước publish. Không có grant đặc biệt cho tác nhân trong sơ đồ. | Đổi người publish thành HC đúng hợp đồng, tách BQL duyệt nếu cần. Nếu muốn mở quyền BQL thì phải đề xuất và xin người dùng qua quy trình, không sửa ma trận chỉ để khớp hình. |

### T1. Phát hành lô: unique chống trùng không thay thao tác phát hành

Giả sử lô đã duyệt chứa notice N của căn U/kỳ K. N đã tồn tại trong một trạng thái thuộc unique một phần. Chạy INSERT notice issued khác cho cùng U/K trả 0 hàng; sơ đồ chỉ tạo dòng/receivable trong nhánh có hàng mới, nên bỏ qua chính thành viên cần phát hành. `ON CONFLICT DO NOTHING` chỉ chứng minh không tạo bản thứ hai, **không** chứng minh bản đầu đã issued hoặc đã sinh khoản phải thu.

Ca kiểm lại: lô có sẵn ba chứng từ đã duyệt, một căn thiếu nước nhưng còn phí quản lý/xe; chạy worker phải phát hành đúng các id/version đã duyệt, giữ nguyên tổng/hash, sinh đúng charge cho phần được phép; retry không thêm charge. Sửa/thu hồi lô khi đang queued hoặc giữa các chunk phải bị chặn/được xử lý bằng trạng thái rõ ràng, không chỉ kiểm hash ở request ban đầu.

### T2. Những phản ví dụ cần thêm vào bộ test

- **Hai kỳ quanh một điểm đọc:** chỉ số tổng hợp 100 → 200 → 300; sửa điểm giữa thành 190 thì hai kỳ đổi từ 100/100 m³ thành 90/110. Giá minh họa: 100 m³ đầu giá 1.000, phần vượt 2.000; delta tương ứng −10.000 và +20.000, tổng đúng 210.000. Ghi chỉ một trong hai delta đều sai. Đây không phải biểu giá thật.
- **Hai ghi thu khác key:** cả hai kiểm nghi trùng lúc chưa có giao dịch, rồi lần lượt lấy khóa căn và INSERT. Phân bổ nợ tuần tự không tự bảo vệ bước cảnh báo đã diễn ra trước khóa. Phải kiểm lại dưới khóa hoặc một cơ chế tuần tự hóa tập nghi trùng tương đương.
- **Gửi lỗi một người nhận:** commit delivery.failed, job.done; retry job nếu được yêu cầu vẫn gặp UNIQUE và bỏ qua. Cần quan sát số lần gửi lại thực tế tăng, không chỉ có một dòng delivery duy nhất.
- **Hủy hai lần:** capacity 6, có hai booking mỗi booking 2 người, booked=4. Hủy một booking hai lần theo các UPDATE đang vẽ làm booked=0, nhưng booking kia vẫn có 2 người. Sau đó nhận thêm 6 thì counter cho phép, thực tế thành 8. Nếu chỉ có CHECK counter không âm, ví dụ này vẫn qua.
- **Nhánh lỗi không dừng:** sau deny quyền A2 không được có ALLOW/dựng ngữ cảnh; sau lô chưa duyệt không được có enqueue; sau thiếu lý do không được ghi log cuối; sau quota vượt không được INSERT booking. [Tài liệu sequence PlantUML](https://plantuml.com/sequence-diagram) có combined fragment dừng riêng; parse/render thành công không kiểm được yêu cầu này.

## Hàng đợi và SQ-1…SQ-5 — ý kiến, chưa phải phê duyệt

**SQ-1: chưa đủ căn cứ chốt tự dựng. Nên giữ `JobQueuePort`, làm PoC pg-boss với phân tách migration/runtime trước khi quyết.** Nếu PoC không đạt quyền tối thiểu hoặc transaction contract, mới dùng bộ poll tối thiểu có phạm vi rõ. Không thêm Redis hoặc đổi ADR.

- **SOURCE CLAIM:** README upstream nói dự án được một người bảo trì; đây là thông tin tác giả công bố, không tự chứng minh thư viện không phù hợp. [README được pin](https://github.com/timgit/pg-boss/blob/71ea068b144c75b014a1eb90327aaa4a92da1cf2/README.md).
- **FACT về tài liệu:** pg-boss có schema riêng mặc định và cài đặt tự động cần quyền tạo schema, nhưng tài liệu cũng hướng dẫn cài/migrate riêng bằng CLI/SQL. Vì vậy không nên biến đặc điểm mặc định thành kết luận runtime bắt buộc giữ DDL. [Database install](https://pgboss.io/install), [CLI](https://pgboss.io/cli).
- **FACT về cấu hình công bố:** có `migrate:false` và `createSchema:false`; schema phải được chuẩn bị, phiên bản phải khớp. Đây là đường kiểm chứng bằng PoC, **không** phải kết quả đã chạy được với sa_app. [Constructor pin](https://github.com/timgit/pg-boss/blob/71ea068b144c75b014a1eb90327aaa4a92da1cf2/docs/api/constructor.md).
- **SOURCE CLAIM:** các thao tác job có thể dùng transaction DB có sẵn qua adapter/interface; vẫn phải kiểm transaction đó đúng cùng connection và rollback nghiệp vụ kéo theo rollback enqueue. [Adapters](https://pgboss.io/api/adapters).
- **Đánh đổi của tự dựng:** không chỉ SQL SKIP LOCKED; phải sở hữu lease/heartbeat/reaper, claim fencing, retry và dead-letter, cron khi downtime, retention/dedupe, quan sát vận hành và test lỗi. Không dùng ước lượng “vài trăm dòng” thay bằng chứng ít công hơn. Thay thư viện hàng đợi cũng không tự chữa các lỗi nghiệp vụ SQ-RV-01/04/05.

PoC đề xuất, **NOT RUN**: migration bằng vai có quyền riêng; runtime không CREATE/ALTER, các queue cần dùng chuẩn bị trước; enqueue trong transaction nghiệp vụ rồi rollback; complete cùng transaction với ghi nghiệp vụ; kill/reclaim/stale completion và retry; kiểm quyền cho maintenance/schedule, không tự cấp DDL để làm PoC qua. Đọc docs/source ngày **30/10/2026**, upstream pin ở README/constructor nêu trên; không cài pg-boss.

| Điểm | Khuyến nghị |
|---|---|
| SQ-2 | Có, cần đồng bộ DBML/data-model/API và sequence trong vòng sửa trước Gate 3. Đó là PROPOSAL chỉnh DRAFT; phần chạm SRS/APPROVED vẫn theo quyền người dùng, không tự áp. |
| SQ-3 | 50 chỉ là giá trị khởi đầu benchmark trên dữ liệu tổng hợp, chưa phải tối ưu. So sánh ít nhất 10/50/100, đo thời gian transaction, chờ khóa ghi thu, rollback/retry và giới hạn tài nguyên; chưa benchmark thì giữ UNKNOWN. |
| SQ-4 | Có thể dùng failed cho lỗi nghiệp vụ không retry, dead cho hết retry; phải có danh mục lỗi và chuyển trạng thái rõ, không để lỗi nghiệp vụ lặp vô hạn qua generic fail. |
| SQ-5 | Đồng bộ mã lỗi với API, nhưng không cần một quyết định nghiệp vụ mới cho việc đặt tên lỗi. Chỉ thêm mã theo hành vi đã thống nhất. |

## Điểm đã biết / không tạo finding trùng

- **SEQ-F1/F2/F3:** đã được tác giả công khai. Khi sửa cần thêm cả ngữ nghĩa job cha: hiện cha done ngay sau enqueue con, trong khi client poll id cha; phải xác định trạng thái tổng hợp khi còn con chạy/con dead, không báo toàn lô xong chỉ vì đã chia việc. Cần quan hệ cha/con hoặc cơ chế truy vấn được chỉ rõ; thay batch enum một mình chưa đủ.
- **SEQ-F4/F5/F6:** vẫn OPEN theo tác giả. Cần vòng đời dedupe riêng với dọn job; giữ trace nối giao dịch đảo/ghi lại rõ. Không tự yêu cầu thêm cột nếu đường nối hiện có đã đủ và kiểm được.
- **SEQ-04:** thứ tự khóa hai căn tăng dần và transaction chung là điểm tốt. Tuy nhiên ca đảo tiền có Dư có đã dùng vẫn là AF-009 đã có, không mặc định được giải quyết chỉ bằng đảo các dòng txn gốc. Bước BQT cần mô tả điều kiện “duyệt cuối” thực sự trước ghi tiền, không chỉ một note khi triển khai.
- **SEQ-05:** khóa căn chung đã dùng đúng hướng sửa rev.2. Ngoài SQ-RV-04, cần làm rõ nguồn tổng tiền phải thu đã ghi không cộng đúp cùng khoản vừa có fee_notice_line vừa có ledger_entry; thanh toán/reclass không phải khoản thu phí mới. Chưa đủ bằng chứng để nâng thành lỗi cộng đúp đã xảy ra. Chỉ rõ chứng từ/receivable đích ở kỳ còn mở, không INSERT thêm dòng vào chứng từ đã issued.
- **Idempotency:** SEQ-02/04/06 có header nhưng chưa biểu diễn trọn vẹn xử lý key/hash/response; nhiều nhánh mới chỉ chặn tác dụng phụ chứ chưa thể hiện phản hồi cũ. Cần một tiểu luồng dùng chung có ranh giới transaction và ca hai request cùng key đồng thời. Không coi UNIQUE rồi trả lỗi DB là đáp ứng hoàn toàn hợp đồng replay.
- **Lease:** complete kiểm locked_by/status là tốt hơn không kiểm, nhưng cần định nghĩa locked_by có duy nhất theo lần claim hay không; token/attempt fencing, gia hạn có kiểm owner và phạm vi reaper là cổng test trước khi chọn tự dựng, không tự nhận “hai worker chỉ một xử lý” cho toàn bộ vòng lease từ một claim SKIP LOCKED.
- **Thông báo:** xác định người nhận hiệu lực ở thời điểm publish hay lúc worker chạy; DBML nói thời điểm phát hành, sơ đồ SELECT residency hiệu lực muộn hơn. Đặc biệt cần ca cư dân chuyển đi/đến trong thời gian job chờ. Chưa tự chọn thay quy tắc hoặc mở quyền lịch sử.
- **Truy vết/trạng thái tài liệu:** bảng sequence vẫn nói 141 FR trong khi SRS rev.1 có 146; trace đính chính cần trỏ đúng yêu cầu đính chính đã bổ sung. FR Kill Switch không còn là phần chưa có SRS sau CR-001. Đây là đồng bộ văn bản, không quyết định APPROVED mới.

## Validation

| Kiểm tra | Kết quả | Phạm vi / giới hạn |
|---|---|---|
| Pin source/diff | PASS | PR head/base ghi trên; chỉ 11 file delta; git diff --check sạch. Không review nhầm dữ liệu cũ ở checkout reviewer. |
| Doc lint | PASS | Snapshot pin: 0 ERROR, 2 WARN có sẵn ở process-catalog. Không kiểm đúng hành vi. |
| Decision-log check | PASS | 0 lỗi; add-log không được coi là quyết định duyệt hàng đợi. |
| check.ps1 tại checkout tác giả | PASS | Cùng head pin trước/sau, working tree sạch; secret scan 506 tệp không phát hiện mẫu. Không CI hoặc kiểm bảo mật toàn diện. |
| PlantUML syntax | PASS | Tám file nguyên trạng; Java 17.0.8, MIT renderer 1.2026.9, checkonly exit 0. |
| Render SVG/PNG | PASS | 8 SVG + 8 PNG, UTF-8, exit 0, ngoài repo. Đã xem cả tám PNG: không thấy trang lỗi/nhãn hỏng hoặc chồng lấn rõ; sơ đồ dài/rộng, chưa xác nhận bố cục in A4/luận văn. Participant khai báo muộn của SEQ-05 vẫn render được. |
| Probe ma trận/trace tổng hợp | PASS cho kiểm nguồn và tái hiện phản ví dụ | `E:/CodexScratch/review-sequence-probe.py`: kiểm action thiếu/sai vai, mô hình unique partial, hai precheck trước lock, delivery failed bị bỏ qua, hủy lặp và đính chính hai kỳ. Không nói các bất biến ứng dụng đã PASS. |
| PostgreSQL concurrency/HTTP/Policy/worker thật | NOT RUN | SQLite in-memory chỉ mô hình một ràng buộc; các interleaving khác là mô hình xác định bằng Python, không gọi DB dự án. |
| PoC pg-boss / benchmark chunk | NOT RUN | Chỉ đọc primary docs/source, không cài gói hoặc dựng ứng dụng. |
| CI | NOT RUN | Không có kết quả CI được dùng trong lượt này. |

Renderer ở `E:/CodexScratch/review-sequence-tools/plantuml-mit-1.2026.9.jar`; SHA256 `835b2f2eb1d756da3f03bffdbd0baf252b4b858547a741ac8e972958a09c7f91`, khớp digest của [release chính thức](https://github.com/plantuml/plantuml/releases/tag/v1.2026.9). Ảnh ở `E:/CodexScratch/review-sequence-render/`; không sửa source để đạt parse, không đưa binary vào repo.

## Tried and dropped

- Không cài Java mới/đổi PATH: dùng Java 17 đã có nhưng không phải mặc định.
- Không cài pg-boss để “thử nhanh”: lượt này chỉ review; quyền cài bên thứ ba và phạm vi PoC cần riêng. Dùng nguồn primary để thu hẹp UNKNOWN thay vì suy diễn DDL từ README.
- Không coi parse thành công là chuẩn UML/nghiệp vụ; đã xem ảnh và đối chiếu guards, ma trận, ràng buộc, trace.
- Không lặp review toàn bộ audit hoặc đổi tài liệu APPROVED để làm sơ đồ khớp. Không gọi lại Advisor sau khi người dùng yêu cầu bỏ.

## Constraint delta

**none** — không thay Active constraints, SRS/ADR hoặc quyền nghiệp vụ; không ghi quyết định mới. Yêu cầu trực tiếp của người dùng về dừng Advisor được tuân thủ trong phiên và ghi checkpoint, không tự sửa rulebook tác giả.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| SQ-RV-01 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu DBML dòng 673 (unique một phần gồm draft/pending/issued): INSERT mới gặp bản đã duyệt trả 0 hàng. | seq-06: job cha chốt danh sách (notice_id, version) đã duyệt; job con kiểm hash/lô dưới khóa lô shared + khóa căn tăng dần, UPDATE đúng bản sang issued, receivable UNIQUE theo dòng nên charge một lần; lô bị thu hồi giữa chunk ⇒ dừng (BATCH_REVOKED). Job cha chỉ là 'đã chia việc': trạng thái tổng hợp cần `parent_job_id` (OPEN, SEQ-F1…F3). |
| SQ-RV-02 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu security-design §5 'Hai họ AI' (ai.run.* không phải action vai trò). | seq-08: Policy authorize action thật của endpoint; Gateway ánh xạ sang ai.run.* và kiểm Kill Switch/cờ tại cổng cho mọi đường vào. Không cấp wildcard. |
| SQ-RV-03 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu seq-08, seq-06, seq-01: `opt` rồi tiếp tục tới ALLOW/enqueue/ghi log. | Chuyển nhánh từ chối/rollback/replay/quota/trùng sang `break` ở cả 8 tệp; syntax + render 8/8 PASS (Java 17). Chưa có kiểm tự động cho ngữ nghĩa dừng; ca kiểm nằm trong §2 tài liệu. |
| SQ-RV-04 | ACCEPT | Đối chiếu SRS ~dòng 180 và CR-001 §5 theo trích dẫn của reviewer; ví dụ 100→200→300 sửa 190 tính tay: −10.000 và +20.000 (giá minh họa). | seq-05: đưa giá trị đính chính vào tập điểm đọc ứng viên, lặp theo từng kỳ gốc bị ảnh hưởng, ghi mọi delta trong một giao dịch dưới khóa căn; dòng điều chỉnh ghi vào chứng từ kỳ hiện tại chưa issued. OPEN: `receivable_id` đích của bút toán điều chỉnh. |
| SQ-RV-05 | ACCEPT | Phân tích tuần tự: kiểm nghi trùng trước khóa căn, hai key khác nhau cùng lọt; fingerprint không unique. | seq-03: sau khóa căn (hoặc khóa phạm vi tòa khi chưa có căn) đọc lại dup_fingerprint/reference_no trước INSERT; vẫn cảnh báo + xác nhận, không chặn cứng. Thêm tiểu luồng idempotency. |
| SQ-RV-06 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu seq-07 dòng 48–57: lỗi gửi chỉ UPDATE failed, job vẫn done, retry gặp UNIQUE bỏ qua. | seq-07: delivery queued/failed/sent theo từng người nhận; retry claim lại failed còn lần thử; job chưa done khi còn delivery chưa xong. Không suy exactly-once ngoài DB. OPEN: `max_delivery_attempts`, người nhận chụp lúc publish (mặc định theo DBML, chưa có quy tắc duyệt). |
| SQ-RV-07 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu seq-02 dòng 56–59: UPDATE hủy không điều kiện trạng thái, rồi booked-n vô điều kiện. | seq-02: hủy là CAS `WHERE status IN ('requested','confirmed') RETURNING`; 0 hàng ⇒ trả trạng thái cũ, không hoàn counter; n lấy từ booking đã lưu; kiểm hạn hủy. Giả định n = 1 + guests (OPEN). |
| SQ-RV-08 | ACCEPT | Xác minh: mở lại dòng được trích trong nguồn gốc (e7a10dc) và đối chiếu permission-matrix.json (announcement.publish ở dòng 334) và seq-07 dòng 19 (actor BQL). | seq-07: publisher là HC theo grant hiện hành; BQL chỉ announcement.approve. Ma trận không đổi. |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| SQ-RV-01 | NO | Chờ phát hành đúng snapshot chứng từ đã duyệt |
| SQ-RV-02 | NO | Chờ sửa ánh xạ action người dùng/Gateway |
| SQ-RV-03 | NO | Chờ nhánh dừng thực sự và render lại |
| SQ-RV-04 | NO | Chờ xử lý mọi kỳ bị ảnh hưởng |
| SQ-RV-05 | NO | Chờ kiểm nghi trùng dưới khóa phù hợp |
| SQ-RV-06 | NO | Chờ đường retry delivery failed |
| SQ-RV-07 | NO | Chờ hoàn counter đúng một lần |
| SQ-RV-08 | NO | Chờ actor đúng grant hiện hành hoặc CR được duyệt |

## Needs the user / Next

- Tác giả phản hồi từng finding trong cùng file, chỉ ra bằng chứng nếu có cách hiểu/đường xử lý khác; sửa DRAFT và kiểm lại trước khi chốt PR. Đây không phải lệnh tự sửa SRS/APPROVED.
- Người dùng chốt lựa chọn queue sau khi có bằng chứng PoC/đánh đổi; mặc định đề xuất hiện tại không tự thành quyết định. Không mặc định chốt chunk 50 hoặc tự cho phép thêm hạ tầng.
- Báo cáo đang cục bộ ở worktree reviewer, chưa commit/push hoặc đăng comment PR. Không sửa tiêu đề/mô tả PR của tác giả; có thể chuyển kết quả validation Java/render và các mục còn mở sang PR khi được yêu cầu.

## Checkpoint

- **Done:** review tám sequence, primary research queue, cú pháp/render 8/8, xem ảnh, trace mô hình; tám finding có vị trí/ca kiểm lại, không đếm lại SEQ-F1…F6.
- **Decisions:** không có APPROVED mới, không đổi source tác giả hoặc rulebook; Advisor đã dừng theo người dùng.
- **Open:** tác giả xử lý findings, đồng bộ SEQ-F1…F6 và mã lỗi/API, queue PoC/chunk benchmark, bố cục bản in.
- **Next:** tác giả sửa/giải thích → reviewer re-check đúng snapshot mới → người dùng quyết PR/Gate 3 theo phạm vi. Không tự merge, implement hoặc bắt đầu #5.

## Author note (Claude, 30/10/2026)
SQ-1: chấp nhận phản biện — bỏ kết luận 'tự dựng' và ASSUMPTION về DDL của pg-boss; chuyển sang PoC trước (NOT RUN). SQ-2 ĐỒNG BỘ DRAFT ở vòng sau (chưa sửa DBML/data-model trong PR này). SQ-3 giữ 50 là điểm khởi đầu, UNKNOWN đến khi benchmark 10/50/100. Số FR đã sửa thành 146. Re-check: để reviewer điền.
