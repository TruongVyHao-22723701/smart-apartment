# Review — đầu ra TASK-006 (Codex, 19/10/2026)

**Phạm vi:** `docs/architecture/architecture-decision-v0.1.md` rev.3; `architecture-options-v0.1.md` rev.5; HTML và SVG AR-01…AR-08; `docs/plan/handoff-task-006.md` và `checkpoint-task-006-rev4.md`.
**Nhánh + commit SHA được review:** `main@82e631344516e065186c5460eb797a69e8d68f8c` (cũng là `origin/main` khi chốt báo cáo). Nhánh báo cáo: `codex/review-architecture`; worktree riêng ngoài thư mục chính.
**Căn cứ đối chiếu:** `CLAUDE.md`, `AGENTS.md`, mẫu review; SRS Gate 1, success-criteria, process-catalog ở các yêu cầu liên quan; decision-log D-040…D-053; workflow TASK-006. Tài liệu TASK-006 không thay đổi giữa bản bắt đầu đọc và commit chốt; commit mới nhất chỉ sửa quy tắc đặt tên trong `AGENTS.md`.
**Không review:** triển khai mã, ERD/API, tính đúng của thư viện khi chạy, kiểm tải, restore thực tế, thiết bị thật, giá/điều khoản từng LLM; nội dung `research/orginal/`. Các phần này chưa có đầu ra hoặc nằm ngoài nhiệm vụ. Không coi thiếu chi tiết TASK-007 là lỗi TASK-006.
**Quy tắc:** báo cáo chỉ nêu findings; không sửa tài liệu được review, SRS hoặc quyết định APPROVED. Tác giả phản hồi trong cùng file, người review re-check sau khi sửa, người dùng quyết định cuối.

## Kết quả tổng quát

Kiến trúc B được ghi nhận theo D-053: modular monolith, một PostgreSQL, AI cục bộ bật và External LLM tắt mặc định, không đưa hạ tầng hoãn vào MVP. Review phát hiện **1 High, 5 Medium, 1 Low**. Ưu tiên xử lý lệch hành vi tài chính và đồng bộ trạng thái AI trước khi dùng tài liệu làm đầu vào thiết kế; không đề xuất mở lại lựa chọn stack hoặc tự thay đổi Gate 2.

## Findings

| ID | Mức độ (High/Medium/Low) | Vị trí (file:dòng hoặc §) | Finding | Bằng chứng (FACT / SOURCE CLAIM / ASSUMPTION) | Đề xuất sửa |
|---|---|---|---|---|---|
| RV-01 | High | `docs/architecture/architecture-options-v0.1.md:510` (§5.7) | Ràng buộc duy nhất trên tham chiếu ghi thu làm mạnh hơn nghiệp vụ đã duyệt: giao dịch trùng phải cảnh báo và cần người xác nhận, không mặc định bị DB chặn. Nếu hiện thực nguyên văn, lần ghi thứ hai không thể đi tiếp sau xác nhận; luồng đảo rồi ghi lại đúng căn cũng cần phân biệt tham chiếu chứng từ gốc. | **FACT:** §5.7 ghi “ghi thu theo tham chiếu có ràng buộc duy nhất (SC-422)”. SRS `srs-v0.1.md:164` (FR-PAY-06) yêu cầu cảnh báo trùng, cần xác nhận; `process-catalog-v0.1.md:242` (EX-404) cùng nghĩa. SC-422 chỉ yêu cầu cảnh báo. FR-PAY-15 (`srs-v0.1.md:173`) có luồng đảo và ghi lại. | Phân biệt khóa chống phát lại cùng yêu cầu kỹ thuật với tham chiếu nghiệp vụ dùng để phát hiện trùng. Giữ cảnh báo/xác nhận theo SRS. Nếu muốn cấm tuyệt đối tham chiếu trùng, đưa thành change request để người dùng quyết định; không suy ra từ SC-422. |
| RV-02 | Medium | `docs/architecture/architecture-options-v0.1.md:470` (§5.5) | “Khóa tạm mã khi sai nhiều lần” thêm một trạng thái từ chối QR vào danh sách MVP REQUIRED nhưng chưa có căn cứ yêu cầu hoặc quyết định duyệt. Nếu các lần quét sai cổng/sai điều kiện cũng tính theo mã, có thể khóa một QR còn hợp lệ cho người dùng đúng. | **FACT:** FR-QR-07 (`srs-v0.1.md:220`) kiểm hạn, lượt, cổng, thu hồi; FR-QR-06 quy định thu hồi; FR-QR-08 yêu cầu chiều ra chỉ ghi nhận, không khóa. Các FR được dẫn ở dòng 470 không định nghĩa khóa mã theo số lần sai. **ASSUMPTION:** tình huống gây từ chối phụ thuộc cách đếm lỗi ở thiết kế sau này. | Đánh dấu khóa mã là PROPOSAL chờ duyệt, tách khỏi giới hạn theo tài khoản/IP. Nếu giữ đề xuất, làm rõ lỗi nào được tính, phạm vi chiều vào/ra, thời hạn và quyền mở khóa trước khi thành yêu cầu. Không tự đặt các giá trị này. |
| RV-03 | Medium | `docs/architecture/architecture-options-v0.1.md:946` (§11.4); thêm dấu vết ở `:612`, `:719`, `:881` và AR-07 | Mô tả AI chưa đồng bộ sau D-049: §11.4 lấy vượt hạn mức làm ví dụ tắt toàn bộ AI, trong khi quyết định yêu cầu hết quota ngoài chỉ ảnh hưởng nhánh ngoài. Một số đoạn còn ghi AI/Gateway/cờ tính năng mặc định disabled, dễ khiến thiết kế tắt cả A1/A2/A3 cục bộ. | **FACT:** ADR §1.2 quyết định 1–4, §1.4 và §2.1 mục 8 (`architecture-decision-v0.1.md:31`, `:33`, `:70`, `:142`) tách hai nhánh và kill switch; options §6.4 dòng 610 cũng đúng. Nhưng dòng 946 ghi kill switch dùng “ví dụ khi vượt hạn mức”; dòng 719 ghi AI sau Gateway mặc định disabled; dòng 612 không giới hạn rõ cờ mặc định tắt cho nhánh ngoài; AR-07 (`diagrams/ar-07.html:62`) còn thể hiện Gateway tùy chọn/mặc định tắt. | Đồng bộ theo ADR: quota ngoài chỉ chặn/fallback nhánh ngoài; kill switch là thao tác riêng theo quyền D-050; AI Gateway và nhánh cục bộ vẫn hoạt động mặc định. Gắn chữ “External LLM” vào mọi nhãn disabled có ý nói nhánh ngoài, đồng bộ HTML/SVG nếu thay sơ đồ. |
| RV-04 | Medium | `docs/architecture/architecture-decision-v0.1.md:4`, `:205`, `:307`, `:373`; `docs/plan/handoff-task-006.md:3`, `:23`; `checkpoint-task-006-rev4.md:5` | Bản bàn giao chưa được hợp nhất trạng thái sau Gate 2. Ngay trong ADR hiện hành vừa ghi APPROVED, vừa khẳng định chưa ADR nào APPROVED. Handoff vẫn hướng session mới xin gỡ D-002 và nói chưa có đầu ra TASK-006; checkpoint cũ vẫn chờ chọn backend. Đây là chỉ dẫn tiếp tục công việc sai nếu đọc như hiện hành. | **FACT:** ADR dòng 3, 8 và §6 xác nhận D-053 nhưng dòng 4/205 phủ định trạng thái này. Handoff vẫn bảo D-002 chặn kiến trúc, chưa được gỡ; D-040 đã gỡ riêng TASK-006. Dòng 307 nói chưa commit/remote dù commit chốt có remote; checkpoint rev.4 mang các chỉ dẫn cũ. Những đoạn được đánh dấu lịch sử rõ ràng trong options không bị coi là sai chỉ vì đã cũ. | Xin phép người dùng sửa phần metadata/chỉ dẫn trong tài liệu APPROVED để thống nhất D-053, không đổi quyết định. Đánh dấu handoff/checkpoint cũ là snapshot lịch sử đã được thay thế, dẫn tới ADR §6 và một checkpoint hiện hành; phân biệt trạng thái Git lúc soạn với trạng thái hiện tại. |
| RV-05 | Medium | `docs/architecture/diagrams/ar-05.html:119`…`:149`; `docs/diagrams/svg/ar-05.svg` (AR-05) | Sơ đồ triển khai chỉ vẽ volume `pgdata`, thiếu volume lưu ảnh/tệp và quan hệ sao lưu của nó. AR-02 có kho tệp cục bộ nhưng AR-05 không cho biết phần đó tồn tại ở đâu khi triển khai và khôi phục. Người dùng sơ đồ làm đầu vào Compose có thể bỏ sót dữ liệu tệp. | **FACT:** ADR-P03 (`architecture-decision-v0.1.md:235`) quy định tệp ở volume; ADR-P09 dòng 289 yêu cầu sao lưu cả volume tệp. AR-05 chỉ ghi `pgdata`/volume ở dòng 135–136 và backup/restore ở dòng 149, không có kho tệp; ảnh bắt buộc ở FR-MTR-01 (`srs-v0.1.md:146`). **ASSUMPTION:** mất tệp khi thay container là rủi ro nếu thiết kế sau này thực sự bỏ mount bền vững, không phải lỗi đã xảy ra. | Bổ sung kho tệp/volume và phạm vi backup vào hình triển khai, nhất quán AR-02 và ADR. Chỉ sửa hình mô tả; không tạo Dockerfile/Compose hoặc thiết kế đường dẫn vật lý ở review này. |
| RV-06 | Medium | `docs/architecture/architecture-options-v0.1.md:432`, `:532`; `architecture-decision-v0.1.md:306`; AR-06 | Cổng required checks/review trên kho Private được xếp MVP REQUIRED nhưng điều kiện gói GitHub cho cơ chế cưỡng chế chưa được kiểm. Không thể suy từ số phút Actions miễn phí sang khả năng bảo vệ nhánh của kho riêng tư, hoặc mặc định chi phí vẫn bằng 0. | **FACT:** metadata GitHub của repo xác nhận `visibility=private`, chủ sở hữu là tài khoản cá nhân; không xác nhận được gói thuê bao. **SOURCE CLAIM:** [GitHub Docs về protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) nêu kho Private cần gói phù hợp như Pro/Team/Enterprise để có protected branches; đó là nơi cấu hình bắt buộc status checks/review. **UNKNOWN:** tài khoản hiện có quyền lợi Pro hoặc tương đương hay không. | Thêm điều kiện cần kiểm: gói/quyền lợi tài khoản và khả năng thực sự bật cổng cho repo này. Mặc định giữ Private, PR và review chéo; chưa mua gói, chưa đổi public. Nếu thiếu quyền lợi, trình người dùng phương án kiểm tra thủ công có ghi nhận hạn chế hoặc gói phù hợp, không gọi kiểm tay là cổng GitHub cưỡng chế. |
| RV-07 | Low | `docs/architecture/architecture-decision-v0.1.md:48` (§1.3); `:195` (§4) | Định nghĩa ML bị thu hẹp thành mọi mô hình đều huấn luyện từ dữ liệu có nhãn. Tài liệu còn dùng §1.3 làm thuật ngữ chuẩn cho báo cáo, nên nhận định này dễ đi vào luận văn. Nó cũng chưa tách huấn luyện của nhà cung cấp khỏi việc dùng mô hình có sẵn để suy luận. | **FACT:** dòng 48 định nghĩa ML bằng dữ liệu có nhãn, gồm cả embedding/OCR. **SOURCE CLAIM:** [tài liệu scikit-learn về học không giám sát](https://scikit-learn.org/stable/unsupervised_learning.html) mô tả một nhóm ML không yêu cầu nhãn đích; vì vậy định nghĩa tổng quát hiện tại không đúng. | Dùng định nghĩa bao quát hơn; dữ liệu có nhãn là nhu cầu của bộ phân loại giám sát/đánh giá đang đề xuất, không là điều kiện định nghĩa mọi ML. Phân biệt huấn luyện, tinh chỉnh và suy luận mô hình có sẵn. Không vì sửa thuật ngữ mà tự bật embedding, OCR hoặc Python Worker. |

## Phản hồi tác giả (tác giả điền, mỗi finding một dòng)

Phản hồi của Claude (19/10/2026) trên nhánh `claude/review-fixes` (từ `codex/review-architecture`, đã gộp `main`). Người dùng đã chấp nhận xử lý RV-01…RV-07 (19/10/2026). Các sửa nằm trong cùng PR; chờ Codex re-check.

| ID | Quyết định (ACCEPT / REJECT / DEFER) | Lý do (đã kiểm chứng thế nào) | Hành động / theo dõi |
|---|---|---|---|
| RV-01 | ACCEPT | Đã đối chiếu: FR-PAY-06 và SC-422 chỉ yêu cầu cảnh báo trùng + xác nhận; FR-PAY-15 có luồng đảo và ghi lại; options §5.7 ghi ràng buộc duy nhất là mạnh hơn nghiệp vụ. | Sửa options §5.7 (dòng Idempotency): tách khóa chống phát lại kỹ thuật khỏi phát hiện trùng nghiệp vụ; không đặt ràng buộc duy nhất cứng trên tham chiếu nghiệp vụ; cấm tuyệt đối cần change request. |
| RV-02 | ACCEPT | Đã đối chiếu: không có FR nào định nghĩa khóa mã QR theo số lần sai; FR-QR-08 nói chiều ra không khóa. | Sửa options §5.5: đánh dấu PROPOSAL, nêu các điểm phải làm rõ (lỗi nào được tính, chiều vào/ra, thời hạn, quyền mở khóa); không tự đặt giá trị. |
| RV-03 | ACCEPT | Đã đối chiếu D-049 quyết định 3 và 4: hết quota/lỗi External LLM chỉ làm nhánh ngoài fallback; Kill Switch là thao tác riêng theo quyền D-050. | Sửa options §11.4, §7, §6.4 (DataClassifier), ADR-P15; vẽ lại AR-07 (nhánh External LLM tắt mặc định, AI cục bộ vẫn chạy). Dòng V1 ở §6.7 chỉ nói về nhánh ngoài nên giữ. |
| RV-04 | ACCEPT | Đã kiểm: ADR doc đầu trang và §5 còn ghi chưa ADR nào APPROVED, trạng thái git cũ; handoff và checkpoint rev.4 còn chỉ dẫn cũ. Lỗi của tác giả. Người dùng đã đồng ý sửa (19/10/2026). | Chỉ sửa metadata/chỉ dẫn: ADR doc (đầu trang, §5, ADR-P11 trạng thái repo, checkpoint); thêm banner SNAPSHOT LỊCH SỬ ở handoff-task-006 và checkpoint-task-006-rev4, trỏ tới STATE.md và ADR §6. Không đổi quyết định nào. |
| RV-05 | ACCEPT | Đã xem AR-05: chỉ có volume pgdata; ADR-P03 và P09 yêu cầu tệp ở volume và sao lưu cả volume tệp. | Vẽ lại AR-05 bằng diagram-design: thêm volume uploads (ảnh/tệp) vào Ứng dụng, chip backup/restore ghi db + files; kiểm hình học và self_check đạt. AR-06: bỏ cụm 'branch protection' (không khẳng định cơ chế chưa kiểm). Không tạo Dockerfile/Compose. |
| RV-06 | ACCEPT một phần | Chưa kiểm chứng được điều kiện gói: trang docs tôi mở không nêu rõ gói nào có protected branches cho repo Private. Không có bằng chứng ngược lại với Codex nên coi là UNKNOWN. | Thêm điều kiện cần kiểm vào options (cổng triển khai) và ADR-P11; AR-06 đổi nhãn. Giữ Private, chưa mua gói; nếu thiếu thì kiểm tra thủ công có ghi nhận hạn chế. Cập nhật 19/10/2026: đã bật protected branch cho `main` (chặn force push và xóa nhánh) qua API và xác nhận lại; repo Private của tài khoản này hỗ trợ protected branches. Required status checks/reviews chưa thử vì chưa có workflow Actions; người dùng chọn không yêu cầu PR. |
| RV-07 | ACCEPT | Đúng: ML không giám sát không cần nhãn. Người dùng đã đồng ý sửa ADR (19/10/2026). | Sửa ADR §1.3: ML = mô hình học từ dữ liệu (có/không nhãn); phân biệt huấn luyện/tinh chỉnh bởi nhóm với suy luận bằng mô hình có sẵn. Không bật embedding, OCR hay Python Worker. |

## Re-check (người review, sau khi sửa)

Ô YES/NO chưa điền vì chưa có bản sửa. Mỗi kết quả re-check phải dẫn tới commit bản sửa và bằng chứng tương ứng.

| ID | Đã xác minh sửa? (YES / NO) | Ghi chú |
|---|---|---|
| RV-01 | | Chờ phản hồi; đối chiếu lại hành vi trùng/xác nhận/đảo thu với FR-PAY-06/15. |
| RV-02 | | Chờ phân loại PROPOSAL hoặc change request được duyệt; kiểm chiều ra FR-QR-08. |
| RV-03 | | Chờ đồng bộ các mô tả cờ/quota/kill switch và sơ đồ liên quan. |
| RV-04 | | Chờ đồng bộ metadata và chỉ dẫn handoff, giữ lịch sử có nhãn. |
| RV-05 | | Chờ hình triển khai có volume tệp và phạm vi sao lưu. |
| RV-06 | | Chờ bằng chứng gói/quyền lợi GitHub hoặc quyết định xử lý hạn chế. |
| RV-07 | | Chờ sửa định nghĩa, không thay trạng thái triển khai ML. |

## Needs the user

Các mặc định dưới đây là **PROPOSAL**, chưa phải quyết định. Việc review không mở TASK-007 hoặc thay đổi phê duyệt Gate 1/Gate 2.

| Finding | Vì sao cần người dùng | Mặc định đề xuất |
|---|---|---|
| RV-01 | Hành vi tài chính và SRS Gate 1 đã duyệt. | Giữ cảnh báo + xác nhận theo FR-PAY-06; sửa phân tích kiến trúc cho khớp. Muốn cấm tuyệt đối cần change request riêng. |
| RV-02 | Quy tắc mới ảnh hưởng quyền ra/vào và bảo mật. | Chưa coi khóa QR theo số lần sai là yêu cầu; giữ PROPOSAL. |
| RV-03 | Đối chiếu trạng thái AI đã duyệt D-049/D-053. | Đồng bộ tài liệu theo nguyên tắc hết quota ngoài không tắt AI cục bộ; không đổi quyền kill switch. |
| RV-04 | Chạm tài liệu mang nhãn APPROVED. | Cho phép tác giả sửa metadata/chỉ dẫn cũ, giữ nguyên nội dung quyết định và các ngoại lệ chưa duyệt; ghi log theo quy tắc dự án. |
| RV-05 | Hình mô tả triển khai của kiến trúc đã duyệt. | Cho phép đồng bộ hình với ADR hiện hành về lưu trữ tệp; không bổ sung công nghệ hoặc bắt đầu thiết kế/implement. |
| RV-06 | Cơ chế cổng CI đã duyệt và khả năng phát sinh chi phí. | Giữ Private, kiểm quyền lợi hiện có trước; không tự mua gói hoặc đổi visibility. Nếu cần nới cơ chế cưỡng chế phải trình duyệt riêng. |
| RV-07 | Sửa thuật ngữ trong ADR APPROVED. | Cho phép sửa giải thích học thuật, không thay lựa chọn ML/nhánh AI. |

## Kiểm chứng và giới hạn

- Đọc và đối chiếu nguồn nội bộ theo các vị trí trong findings; không tự sửa các tài liệu nguồn để làm findings biến mất.
- Đã kết xuất và xem trực quan cả tám SVG AR-01…AR-08 bằng Chrome headless; nhãn trong mỗi SVG khớp nhãn HTML tương ứng. Ảnh xem thử để ngoài repo. Đây không thay thế kiểm chứng ngữ nghĩa kiến trúc.
- Đã kiểm tra tự động cả tám HTML bằng `diagram-design/scripts/self_check.py`: đều OK. Không tạo lại sơ đồ.
- Đã mở [NestJS Authentication](https://docs.nestjs.com/security/authentication) và [Authorization](https://docs.nestjs.com/security/authorization): xác nhận tài liệu có các gói chính thức nêu ở options §4.6; không báo chúng là không tồn tại. Chưa xác minh lại version/ngày phát hành từ npm registry vì công cụ đọc registry báo lỗi; không coi phần này đã được kiểm chứng đầy đủ.
- `doc-trace-lint`: **0 ERROR, 2 WARN** có sẵn ở `process-catalog-v0.1.md:467` về số đếm BR/EX của một phần tài liệu; INFO còn EX-305 chưa được tham chiếu trực tiếp. Không sửa các mục ngoài phạm vi review.
- `decision-log-keeper check`: **0 lỗi**. Chỉ thêm nhật ký công việc bằng script; không thêm hoặc sửa quyết định D-xxx/giả định Axx.
- Bằng chứng bên ngoài được truy cập ngày 19/10/2026. Chưa thử khả năng bật protected branches trong settings và chưa biết gói tài khoản; RV-06 là điều kiện khả thi cần xác minh, không khẳng định tài khoản đang dùng Free.

## Checkpoint

- **Đã xong:** review TASK-006, 7 findings có bằng chứng, bảng phản hồi và re-check, kiểm tra truy vết và sơ đồ; báo cáo nằm trên nhánh review riêng.
- **Quyết định:** không có quyết định kiến trúc/yêu cầu/ngân sách mới; các phương án xử lý trong báo cáo đều là PROPOSAL.
- **Còn mở:** Claude phản hồi từng finding; người dùng quyết định các mục Needs the user; điều kiện gói GitHub chưa xác minh.
- **Bước tiếp:** tác giả điền ACCEPT/REJECT/DEFER trong cùng file; chỉ sửa nội dung APPROVED sau đồng ý của người dùng; Codex re-check bản sửa trước khi người dùng duyệt và merge. **TASK-007 chưa bắt đầu.**
