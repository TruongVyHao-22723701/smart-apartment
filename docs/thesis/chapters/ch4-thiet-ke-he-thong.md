<!--
Dàn ý chương 4 (W2). Nguồn: ADR §6, docs/models/detail/{arch,data,g1-g2,g3-g5,g6-g8}.md, docs/design/{security-design,api-contract,ui-flows,ui-motion-direction}-v0.1.md,
mã apps/api/src, db/migrations, apps/web/src (đối chiếu 05/12/2026).
4.1 Cơ sở và quyết định kiến trúc: yếu tố chi phối, ADR-P01…P15, ngữ cảnh và ranh giới tin cậy
4.2 Kiến trúc tổng thể: component, module và quy tắc phụ thuộc, triển khai, điểm lệch so với ADR
4.3 Thiết kế cơ sở dữ liệu: quy ước, ERD theo nhóm, bảng chính, bất biến và audit, DBML
4.4 Thiết kế API: nguyên tắc, danh mục, lỗi/idempotency/đồng thời, OpenAPI và client sinh
4.5 Phân quyền và bảo mật: vai trò và Policy, phiên và giới hạn tốc độ, tách lập/duyệt, audit và dữ liệu cá nhân, đe dọa và kiểm thử
4.6 Thiết kế luồng tiêu biểu theo nhóm G1…G8
4.7 Thiết kế giao diện: nguyên tắc và vai trò, quy ước màn hình, PWA, hướng thị giác
4.8 Tiểu kết
-->

# Thiết kế hệ thống

Chương 3 đã xác định tác nhân, quy trình nghiệp vụ, yêu cầu chức năng (FR), yêu cầu phi chức năng (NFR) và các quy tắc nghiệp vụ của hệ thống. Chương này chuyển các yêu cầu đó thành thiết kế: kiến trúc và các quyết định kiến trúc, cơ sở dữ liệu, giao diện lập trình ứng dụng (API), phân quyền và bảo mật, các luồng xử lý tiêu biểu và giao diện người dùng. Các giải pháp công nghệ riêng cho AI, quét QR, thanh toán VietQR, việc nền, Web Push và sao lưu được trình bày ở Chương 5. Chương 4 chỉ chọn các hình tiêu biểu cho từng nhóm chức năng G1 đến G8; bộ sơ đồ chi tiết đầy đủ nằm ở phụ lục.

## Cơ sở và quyết định kiến trúc

Mục này nêu các yếu tố đã chi phối thiết kế, bảng quyết định kiến trúc (ADR) đã được phê duyệt và ranh giới tin cậy của hệ thống. Các mục sau trong chương lần lượt triển khai từng quyết định thành thiết kế cụ thể.

### Các yếu tố chi phối thiết kế

Năm điều kiện của đề tài quyết định hình dạng kiến trúc. Thứ nhất, dữ liệu tài chính và nhật ký phải bất biến: bút toán sai được đảo bằng bút toán đối ứng, không sửa bản cũ. Thứ hai, quyền truy cập của cư dân phụ thuộc vào quan hệ cư trú còn hiệu lực theo ngày, nên quyền không thể chỉ gắn với vai trò.

Thứ ba, nhóm chỉ có hai sinh viên và một máy chủ ảo cấu hình 2 vCPU, 4 GB, vì vậy kiến trúc phải đủ đơn giản để vận hành bởi hai người. Thứ tư, dữ liệu cư dân và ảnh không được gửi ra dịch vụ AI bên ngoài (quyết định D-022), nên các chức năng AI phải chạy cục bộ theo mặc định. Thứ năm, hệ thống được triển khai trực tuyến với dữ liệu tổng hợp theo quyết định D-116, do đó cần quy trình phát hành có phiên bản, có sao lưu và có đường lui.

Từ các điều kiện này nhóm chọn kiến trúc nguyên khối theo module (modular monolith) với một cơ sở dữ liệu PostgreSQL. Các hướng khác như vi dịch vụ, Redis, Kafka, Kubernetes hay MQTT được ghi là hoãn hoặc có điều kiện kích hoạt trong tài liệu phương án kiến trúc và không đưa vào sản phẩm.

### Các quyết định kiến trúc đã phê duyệt

Mười lăm quyết định ADR-P01 đến ADR-P15 được chủ đề tài phê duyệt ở cổng Gate 2 (quyết định D-053). [@tab:adr] tóm tắt nội dung từng quyết định. Cột cuối nêu nơi quyết định được thể hiện trong chương này.

Bảng: Các quyết định kiến trúc ADR-P01 đến ADR-P15 {#tab:adr}

| ADR | Quyết định | Thể hiện ở |
|---|---|---|
| ADR-P01 | Modular monolith: một ứng dụng NestJS, mỗi nghiệp vụ là một module chỉ lộ dịch vụ công khai | Mục 4.2 |
| ADR-P02 | React, TypeScript và Tailwind CSS (Responsive Web/PWA) ở giao diện; Node.js và NestJS ở máy chủ | Mục 4.2, 4.7 |
| ADR-P03 | Một PostgreSQL, tiền là số nguyên đồng, vai trò CSDL phân quyền rõ, ứng dụng chỉ INSERT trên nhật ký và sổ cái | Mục 4.3 |
| ADR-P04 | Phiên phía máy chủ qua cookie kèm CSRF; Policy trung tâm theo vai trò, phạm vi và quan hệ cư trú; từ chối mặc định | Mục 4.5 |
| ADR-P05 | Cổng tích hợp IoT và bộ mô phỏng; phần này đã cắt cùng S20 (D-117) | Mục 4.2.4 |
| ADR-P06 | AI Gateway kiểu hybrid: AI cục bộ mặc định, LLM ngoài tắt, mọi lời gọi AI đi qua cổng | Chương 5 |
| ADR-P07 | Hàng đợi việc trong PostgreSQL, ghi cùng giao dịch, consumer idempotent, không Redis | Chương 5 |
| ADR-P08 | Responsive Web và PWA dùng chung mã; quét QR bằng camera; Web Push là ứng viên | Mục 4.7, Chương 5 |
| ADR-P09 | Docker Compose trên một máy, image nhiều giai đoạn, reverse proxy TLS, RPO 24 giờ và RTO 4 giờ (D-098) | Mục 4.2.3 |
| ADR-P10 | Nhật ký append-only bằng quyền CSDL; sai thì đảo; log ứng dụng tách khỏi nhật ký nghiệp vụ | Mục 4.3.4 |
| ADR-P11 | GitHub Actions: kiểm tra mỗi PR, build image có tag, triển khai thủ công có phê duyệt | Mục 4.2.3 |
| ADR-P12 | Rollback bằng triển khai lại tag trước, migration kiểu mở rộng/co lại, sao lưu trước khi migrate | Mục 4.2.3 |
| ADR-P13 | Một instance API, giới hạn tốc độ trong tiến trình, khóa tài khoản lưu trong CSDL | Mục 4.5.2 |
| ADR-P14 | Log JSON có mã tương quan và không PII; `/health` và `/ready` | Mục 4.2.3 |
| ADR-P15 | Kiểm soát AI Gateway: Kill Switch, điều kiện bật LLM ngoài, nhật ký sử dụng AI | Chương 5 |

Một số nội dung nằm ngoài phạm vi phê duyệt của Gate 2 và được giữ ở trạng thái chưa duyệt: xác thực hai lớp (MFA/TOTP), hạn mức chi phí LLM và chính sách duyệt dữ liệu gửi ra ngoài. Thiết kế trong chương này không coi các nội dung đó là yêu cầu.

### Ngữ cảnh hệ thống và ranh giới tin cậy

Hệ thống phục vụ một dự án gồm hai tòa, với chín vai trò người dùng chia thành cư dân, nhân viên vận hành, ban quản trị và quản trị hệ thống. [@fig:ar01] cho thấy hệ thống trao đổi dữ liệu với những đối tượng nào. Hình này vẽ ở giai đoạn chọn kiến trúc nên còn có bộ mô phỏng IoT; bộ mô phỏng này đã bị cắt khỏi phạm vi (D-117) và không có trong hệ thống hiện hành.

![Ngữ cảnh hệ thống: người dùng, một dự án hai tòa, các hệ ngoài đều là mô phỏng hoặc tùy chọn](../../architecture/diagrams/ar-01.html){#fig:ar01}

[@fig:ar07] mô tả luồng dữ liệu và ranh giới tin cậy. Mọi lời gọi AI từ API và từ việc nền đều đi qua AI Gateway, và đường duy nhất ra Internet là nhánh LLM ngoài của cổng này. Nhánh đó tắt mặc định, nên trong thực tế dữ liệu của cư dân ở lại hoàn toàn trong vùng tin cậy.

![Luồng dữ liệu, ranh giới tin cậy và đường ra Internet của AI Gateway](../../architecture/diagrams/ar-07.html){#fig:ar07}

## Kiến trúc tổng thể

Mục này mô tả kiến trúc theo ba góc nhìn: thành phần chạy, tổ chức module trong mã nguồn và mô hình triển khai. Các hình ở đây được vẽ lại theo mã đang chạy ngày 05/12/2026, không theo bản thiết kế ban đầu.

### Các thành phần và luồng gọi

Trình duyệt chạy một ứng dụng React theo từng vai trò và gọi một API REST cùng origin. API là một tiến trình NestJS duy nhất, bên trong có cả bộ thực thi việc nền (job worker) và bộ lập lịch (scheduler). Dữ liệu nằm trong một PostgreSQL 17 và một volume tệp cho ảnh và tài liệu đính kèm, như [@fig:archcomp] minh họa.

![Sơ đồ component tổng thể: giao diện React, API NestJS, job worker, PostgreSQL và volume tệp](../../diagrams/detail/png/arch-component.png){#fig:archcomp}

Chọn một tiến trình giúp hệ thống chạy được trên máy chủ nhỏ và giữ giao dịch cơ sở dữ liệu đơn giản. Hàng đợi việc nằm trong PostgreSQL nên khi tiến trình khởi động lại, việc chưa chạy không mất và việc hết hạn khóa được nhận lại. Điểm yếu là việc nền nặng chia CPU với yêu cầu HTTP; nhóm chưa đo tải ở mức này.

### Phân rã module và quy tắc phụ thuộc

Mã máy chủ gồm ba phần dùng chung (`platform`, `auth`, `files`) và mười hai module nghiệp vụ (`res`, `cfg`, `ntf`, `mtr`, `pay`, `tkt`, `mnt`, `qr`, `amn`, `fee`, `ai`, `ops`). Mỗi module nằm trong một lớp từ L0 đến L5 và chỉ được import xuống lớp thấp hơn qua tệp `index.ts` của module đó. [@tab:layers] liệt kê các lớp, trách nhiệm và nhóm bảng dữ liệu của từng module.

Bảng: Các lớp module, trách nhiệm và nhóm bảng dữ liệu {#tab:layers}

| Module (lớp) | Phụ trách | Nhóm bảng |
|---|---|---|
| `platform` (L0) | giao dịch, audit, phê duyệt, idempotency, hàng đợi việc, event bus, retention | platform |
| `auth`, `files` (L1) | tài khoản, phiên, Policy; tệp và đính kèm | iam, files |
| `res`, `cfg`, `ntf` (L2) | cư trú, xe; cấu hình; thông báo và Web Push | space, people, vehicle; config; notify |
| `mtr`, `pay`, `tkt`, `mnt`, `qr`, `amn` (L3) | chỉ số nước; thu tiền; phản ánh; bảo trì; ra vào; tiện ích | metering, payment, ticket, maintenance, access, amenity |
| `fee` (L4) | đợt phí và thông báo phí | fee |
| `ai`, `ops` (L5) | AI cục bộ; báo cáo và nhật ký | ai; các view báo cáo |

Hai cạnh ngang được phép là `mnt` gọi `tkt` và `ntf` gọi `res`. Quy tắc này được kiểm bằng lệnh `npm run deps:check` trong CI; lần chạy ngày 05/12/2026 quét 352 module với 1666 phụ thuộc và không phát hiện truy cập bảng chéo module. [@fig:archmod] là sơ đồ phụ thuộc thực tế rút từ các lệnh import.

![Phụ thuộc giữa các module theo lớp, chiều gọi luôn đi xuống](../../diagrams/detail/png/arch-component-modules.png){#fig:archmod}

Một số lớp thấp cần dùng khả năng của lớp cao hơn, chẳng hạn module `files` cần kiểm quyền do `auth` cung cấp. Thiết kế giải quyết bằng cách để lớp thấp khai báo một cổng (port) và để lớp cao hiện thực, còn việc nối hai bên diễn ra ở gốc ghép (composition root) trong `app.module.ts`. Ví dụ: `FileScopePort` của `files` do `auth` hiện thực; `OcrGate` của `mtr` do cổng điều khiển AI hiện thực; `ResidencyReader` của `auth` do bộ đọc quan hệ cư trú của `res` hiện thực.

Các module cũng giao tiếp không qua import. Khi một quan hệ cư trú kết thúc, `res` phát sự kiện `ResidencyEnded` qua event bus ngay trong giao dịch, và các module quan tâm (mã QR, yêu cầu chuyển đồ, đặt tiện ích) tự xử lý phần của mình. Cách này giữ cho `res` không phải biết các module phía trên.

### Mô hình triển khai

Hệ thống chạy trực tuyến trên một máy chủ ảo phía sau Cloudflare. Docker Compose chạy ba project: một edge dùng Caddy là điểm vào duy nhất ở cổng 443 và hai stack `sa-prod`, `sa-staging` dùng chung một tệp compose nhưng có cơ sở dữ liệu, volume và mạng riêng ([@fig:archdeploy]). Caddy phục vụ ứng dụng React và chuyển `/api` tới API trên cùng một origin, nên cookie phiên và CSRF không cần cấu hình chéo origin.

![Mô hình triển khai: một máy chủ ảo, edge Caddy và hai stack độc lập](../../diagrams/detail/png/arch-deploy.png){#fig:archdeploy}

Quy trình phát hành được thiết kế theo ADR-P11 và ADR-P12. Image được build trên GitHub Actions, đẩy lên GHCR với tag dạng `sha-<12 ký tự>`, và việc triển khai chạy tay từ nhánh `main` qua SSH. Bước migration chạy trước khi khởi động bản mới; nếu lỗi, rollback là triển khai lại tag trước ([@fig:archcd]). Máy chủ không tự build và không có triển khai tự động lên production.

![Quy trình phát hành: kiểm tra, build image, backup, migrate, deploy, kiểm tra sức khỏe và rollback](../../diagrams/detail/png/arch-deploy-cd.png){#fig:archcd}

Sao lưu theo quyết định D-098 với RPO 24 giờ và RTO 4 giờ. Bản sao `pg_dump` cùng thư mục tệp được tạo hằng ngày bằng timer của systemd và ngay trước mỗi lần triển khai production; bản lưu ngoài máy chủ được sao chép thủ công ([@fig:archbackup]). Chương 5 mô tả cách sao lưu và khôi phục, Chương 7 trình bày kết quả diễn tập khôi phục.

![Sao lưu hằng ngày, sao lưu trước deploy và đường khôi phục](../../diagrams/detail/png/arch-deploy-backup.png){#fig:archbackup}

### Điểm khác giữa quyết định ban đầu và hiện trạng

Khi vẽ lại sơ đồ theo mã, nhóm ghi nhận sáu điểm hiện trạng khác với câu chữ của ADR. Không ADR nào bị sửa; các điểm này được tập hợp trong đề xuất thay đổi CR-011, hiện chờ chủ đề tài duyệt. [@tab:adrdiff] liệt kê từng điểm.

Bảng: Điểm khác giữa ADR và hiện trạng {#tab:adrdiff}

| ADR | Câu chữ ban đầu | Hiện trạng |
|---|---|---|
| ADR-P01 | Worker cùng image, lệnh khởi động khác | Worker và scheduler chạy trong tiến trình `api`; compose không có service worker |
| ADR-P09 | Máy của nhóm là baseline, VPS tùy chọn | Một VPS sau Cloudflare, hai stack staging và prod (D-116) |
| D-122 | Gemini là LLM ngoài tùy chọn, mặc định tắt | Chưa có adapter; cờ `external_llm` chỉ nhận giá trị L0 |
| ADR-P05 | Cổng IoT ingest và bộ mô phỏng HTTP | Không có module mô phỏng, S20 đã cắt (D-117) |
| ADR-P08 | Quét QR bằng thư viện JS | Chỉ dùng `BarcodeDetector` của trình duyệt, kèm nhập mã tay |
| Tài liệu triển khai | Ghi chưa chạy thử trên VPS thật | Staging và prod đã chạy ngày 05/12/2026 |

Các hình AR-02 đến AR-06 vẽ ở giai đoạn so sánh phương án (container, ranh giới module, triển khai demo, CI/CD) đã được thay bằng các hình hiện trạng ở mục này. [[TODO: coordinator xác nhận phụ lục có đưa AR-02 đến AR-06 như hình lịch sử]]

## Thiết kế cơ sở dữ liệu

Cơ sở dữ liệu là nơi các ràng buộc nghiệp vụ quan trọng nhất được cưỡng chế, vì vậy phần lớn bất biến của hệ thống được đặt ở đây chứ không chỉ ở tầng ứng dụng. Mục này trình bày quy ước, các sơ đồ quan hệ thực thể theo nhóm, bảng chính, các cơ chế bất biến và việc đồng bộ tài liệu DBML.

### Quy ước và quy mô

Nguồn chuẩn của lược đồ là các tệp migration trong `db/migrations`: 54 tệp tính đến ngày 05/12/2026, tạo ra 78 bảng, 9 view và 252 khóa ngoại trên PostgreSQL 17. Phần mở rộng duy nhất được dùng là `btree_gist`, cần cho ràng buộc loại trừ chống chồng lấn. Kiểu dữ liệu TypeScript cho Kysely được sinh tự động từ lược đồ và CI báo lỗi khi tệp sinh bị lệch.

Các quy ước chung gồm: khóa chính là số nguyên 64 bit tự tăng; tiền lưu bằng số nguyên đồng (`amount_vnd`) kèm ràng buộc CHECK; thời điểm dùng `timestamptz`, còn ngày nghiệp vụ như kỳ và hạn nộp dùng kiểu ngày theo giờ Việt Nam; dữ liệu có phạm vi theo tòa mang cột `building_id`. Khi bảng con đã nối qua căn hộ, khóa ngoại ghép `(unit_id, building_id)` buộc hai giá trị cùng thuộc một tòa, nên một bản ghi không thể gắn nhầm tòa.

Thời gian trong logic nghiệp vụ lấy từ một thành phần `Clock` theo ngày làm việc Việt Nam, không gọi `new Date()` hay hàm `now()` của cơ sở dữ liệu. Nhờ vậy các quy tắc như hạn nộp, kết thúc cư trú theo ngày hay nhắc nợ theo mốc kiểm thử được một cách ổn định.

### Sơ đồ quan hệ thực thể theo nhóm

Lược đồ được vẽ thành 15 sơ đồ theo nhóm module bằng ký pháp Crow's Foot; mỗi bảng xuất hiện đúng một lần với đầy đủ cột. [@tab:erdgroups] liệt kê các nhóm, số bảng và nội dung. Chương này đưa bảy sơ đồ đại diện cho các nhóm chức năng chính; tám sơ đồ còn lại nằm ở phụ lục.

Bảng: Các nhóm sơ đồ quan hệ thực thể {#tab:erdgroups}

| Nhóm (module) | Số bảng | Nội dung chính |
|---|---|---|
| Tài khoản và phân quyền (`auth`) | 5 | tài khoản, vai trò, gán vai trò theo phạm vi, phiên, lần đăng nhập |
| Căn hộ, cư dân, xe, thẻ (`res`) | 7 | dự án, tòa, căn, người, quan hệ cư trú, xe, thẻ |
| Chỉ số nước (`mtr`) | 5 | kỳ, đồng hồ, chỉ số kèm ảnh, đính chính, thay đồng hồ |
| Cấu hình có ngày hiệu lực (`cfg`) | 6 | tham số, đề nghị thay đổi, giá trị theo ngày, loại phí, bậc giá nước |
| Thông báo phí (`fee`) | 3 | lô duyệt theo tòa, thông báo phí có phiên bản, dòng phí |
| Sổ công nợ và kênh thu (`pay`) | 12 | khoản phải thu, bút toán, giao dịch, điều chỉnh, nhắc nợ, sao kê, cổng QR |
| Phản ánh, phiếu việc, sự cố khẩn (`tkt`) | 7 | ticket, lịch sử, work order, nhà thầu, sự cố, người ứng cứu, nhật ký |
| Bảo trì thiết bị (`mnt`) | 7 | thiết bị, QR thiết bị, checklist, kế hoạch, công việc, kết quả |
| QR khách và chốt bảo vệ (`qr`) | 4 | chốt, yêu cầu chuyển đồ, mã ra vào, nhật ký quét |
| Thông báo và Web Push (`ntf`) | 5 | thông báo theo phạm vi, trạng thái giao, đăng ký và tin đẩy, cảnh báo |
| Tiện ích (`amn`) | 4 | danh mục, luật có phiên bản, lượt đặt, tải theo khung giờ |
| AI (`ai`) | 6 | tài liệu nội quy có phiên bản, gợi ý phân loại, cờ bất thường, điều khiển, nhật ký AI |
| Nền tảng (`platform`, `files`) | 7 | phê duyệt, nhật ký thao tác, đổi danh mục, hàng đợi, idempotency, tệp, đính kèm |

Nhóm tài khoản ([@fig:erdauth]) tách người dùng (`user_account`) khỏi vai trò (`role`) bằng bảng gán `role_assignment` có phạm vi toàn dự án hoặc theo tòa, và lưu phiên phía máy chủ trong `auth_session`. Cư dân không có bản gán vai trò theo tòa; quyền của họ suy ra từ quan hệ cư trú.

![ERD nhóm tài khoản và phân quyền](../../diagrams/detail/png/erd-auth.png){#fig:erdauth}

Nhóm cư trú ([@fig:erdres]) là trung tâm phụ thuộc của nhiều module. Quan hệ cư trú (`residency`) có hiệu lực theo ngày và liên kết người với căn hộ; xe và thẻ gắn vào quan hệ này nên khi quan hệ kết thúc, quyền đi kèm cũng kết thúc.

![ERD nhóm căn hộ, cư dân, xe và thẻ](../../diagrams/detail/png/erd-res.png){#fig:erdres}

Nhóm thông báo phí ([@fig:erdfee]) lưu lô duyệt theo tòa, thông báo phí có số phiên bản và các dòng phí. Thông báo đã phát hành không bị sửa; khi cần đổi, hệ thống tạo phiên bản thay thế trỏ về bản cũ.

![ERD nhóm thông báo phí](../../diagrams/detail/png/erd-fee.png){#fig:erdfee}

Nhóm sổ công nợ ([@fig:erdpay]) gồm khoản phải thu (`receivable`), bút toán (`ledger_entry`), giao dịch thu (`payment_txn`), gán giao dịch vào khoản phải thu và đề nghị điều chỉnh. Số dư không lưu thành cột mà được tính từ bút toán qua các view `v_receivable_balance` và `v_unit_balance`.

![ERD nhóm sổ công nợ và giao dịch](../../diagrams/detail/png/erd-pay-a.png){#fig:erdpay}

Nhóm phản ánh ([@fig:erdtkt]) dùng chung bảng phiếu việc `work_order` với bảo trì, còn lịch sử trạng thái của ticket nằm ở một bảng riêng. Nhóm QR ([@fig:erdqr]) tách mã ra vào (`access_pass`) khỏi nhật ký quét (`gate_scan_log`), vì nhật ký quét chỉ được thêm, không được sửa.

![ERD nhóm phản ánh và phiếu việc](../../diagrams/detail/png/erd-tkt-a.png){#fig:erdtkt}

![ERD nhóm QR khách và chốt bảo vệ](../../diagrams/detail/png/erd-qr.png){#fig:erdqr}

Nhóm nền tảng ([@fig:erdplat]) chứa các bảng mà mọi module dùng chung: yêu cầu phê duyệt, nhật ký thao tác `audit_log`, hàng đợi việc, khóa idempotency, tệp và đính kèm. Một số tham chiếu cố ý không có khóa ngoại vì trỏ tới nhiều loại đối tượng, ví dụ `approval_request.subject_id` hay `attachment.owner_id`.

![ERD nhóm nền tảng: phê duyệt, nhật ký, hàng đợi, idempotency, tệp](../../diagrams/detail/png/erd-platform.png){#fig:erdplat}

### Các bảng chính

[@tab:maintables] tóm tắt các bảng chính, cột quan trọng và ràng buộc đáng chú ý. Danh sách đầy đủ 78 bảng nằm trong tệp DBML và các sơ đồ ở phụ lục.

Bảng: Các bảng chính và ràng buộc tiêu biểu {#tab:maintables}

| Bảng | Mục đích | Cột và ràng buộc tiêu biểu |
|---|---|---|
| `user_account` | tài khoản đăng nhập | `person_id` duy nhất, `failed_count`, `locked_until` |
| `auth_session` | phiên phía máy chủ | hạn nhàn rỗi và hạn tuyệt đối, `revoked_at`, chỉ lưu băm mã phiên |
| `residency` | quan hệ cư trú theo ngày | trạng thái, `replaces_residency_id`, EXCLUDE chống hai chủ sở hữu chồng thời gian |
| `unit` | căn hộ | duy nhất theo (`building_id`, mã căn) |
| `meter_reading` | chỉ số nước | gắn kỳ, đồng hồ, ảnh; trigger chặn sửa sau khóa kỳ |
| `fee_notice` | thông báo phí | số phiên bản, `replaces_notice_id`, trigger bảo vệ bản đã phát hành |
| `receivable` | khoản phải thu | `amount_vnd` lớn hơn 0, mỗi dòng phí một khoản |
| `ledger_entry` | sổ bút toán | chỉ thêm; các loại `charge`, `allocation`, `credit_in`, `credit_apply`, `reversal`, `adjustment`, `refund` |
| `payment_txn` | giao dịch thu | khóa idempotency duy nhất, `reverses_txn_id` cho giao dịch đảo |
| `payment_intent`, `provider_event` | thanh toán VietQR | chế độ `mock`, `sepay_sandbox`, `sepay_live`; sự kiện nhà cung cấp duy nhất theo mã giao dịch |
| `ticket` | phản ánh | `row_version` cho cập nhật lạc quan, `unit_id`, người phản ánh |
| `incident` | sự cố khẩn | trigger chặn sửa sau trạng thái cuối |
| `access_pass` | mã QR ra vào | chỉ lưu băm SHA-256 của mã, số lượt tối đa lớn hơn 0 |
| `gate_scan_log` | nhật ký quét | chỉ thêm |
| `amenity_booking` | lượt đặt tiện ích | EXCLUDE chống chồng khung giờ theo tiện ích |
| `push_subscription` | thiết bị nhận Web Push | endpoint phải bắt đầu bằng `https://` và duy nhất |
| `kb_document_version` | phiên bản tài liệu nội quy | số phiên bản lớn hơn 0, trigger chống sửa sau duyệt |
| `audit_log` | nhật ký thao tác | chỉ thêm; người, thời điểm, đối tượng, trước/sau, lý do, mã tương quan |
| `job_queue` | hàng đợi việc | `dedupe_key` duy nhất, trạng thái, số lần thử, thời hạn khóa |
| `idempotency_key` | khóa chống ghi lặp | người gọi, endpoint, băm yêu cầu, phản hồi, hạn lưu |

### Bất biến, nhật ký và các ràng buộc toàn vẹn

Bất biến của sổ cái và nhật ký được bảo đảm bằng hai lớp độc lập (ADR-P03, ADR-P10). Lớp thứ nhất là quyền: ứng dụng kết nối bằng vai trò `sa_app`, vai trò này chỉ có quyền SELECT và INSERT trên các bảng chỉ thêm. Lớp thứ hai là trigger `sa_forbid_mutation` chặn UPDATE, DELETE và TRUNCATE, nên ngay cả chủ sở hữu bảng (`sa_owner`) cũng không sửa được bản ghi. Các bảng áp dụng gồm `audit_log`, `ledger_entry`, `gate_scan_log` và nhật ký diễn biến sự cố.

Cơ sở dữ liệu dùng năm vai trò: `sa_owner` chạy migration, `sa_app` phục vụ ứng dụng, `sa_retention` chỉ được đánh dấu xóa tệp quá hạn, `sa_report` chỉ đọc các view báo cáo và `sa_backup` dành cho sao lưu. Tách vai trò như vậy khiến một lỗi trong mã ứng dụng không đủ để làm hỏng sổ cái.

Khi một khoản thu hay phí sai, hệ thống ghi bút toán đối ứng thay vì sửa. Sổ `ledger_entry` có các loại bút toán gồm ghi nhận phí, phân bổ giao dịch, nạp và dùng số dư có, đảo, điều chỉnh và hoàn tiền; bút toán đảo trỏ về bản gốc qua `reverses_entry_id`. Các trigger kiểm tra bút toán đảo, khoản có, kỳ chưa đóng sổ và giao dịch đã định danh. Các thao tác tiền trên cùng một căn được tuần tự hóa bằng khóa tư vấn (`pg_advisory_xact_lock`) theo căn.

Các ràng buộc toàn vẹn nghiệp vụ còn lại cũng đặt ở cơ sở dữ liệu. Hai ràng buộc loại trừ dùng `btree_gist`: `residency_owner_overlap_excl` ngăn hai chủ sở hữu có thời gian chồng nhau trên một căn, còn `amenity_booking_no_overlap` ngăn hai lượt đặt trùng khung giờ của cùng một tiện ích. Ràng buộc UNIQUE từng phần, CHECK và enum giữ các trạng thái hợp lệ. Việc đặt các bất biến này ở cơ sở dữ liệu bảo đảm chúng đúng kể cả khi hai yêu cầu đồng thời vượt qua bước kiểm tra ở tầng ứng dụng.

Nhật ký thao tác `audit_log` được ghi trong cùng giao dịch với nghiệp vụ, nên không có thao tác nào thành công mà thiếu dấu vết, và ngược lại. Mỗi dòng ghi người thực hiện (rỗng nếu là việc nền), thời điểm, hành động, đối tượng, giá trị trước và sau (không chứa dữ liệu cá nhân), lý do và mã tương quan. Sửa nhật ký cũng đi qua bản ghi đính chính (`corrects_audit_id`); một trigger không cho đính chính một bản đính chính.

### Tài liệu DBML và đồng bộ

Ngoài migration, nhóm duy trì tệp DBML `docs/design/dbml/smart-apartment.dbml` làm nguồn cho sơ đồ trên dbdiagram.io (D-056). Khi hai nguồn lệch nhau thì migration là bản đúng. Ngày 05/12/2026 DBML được đồng bộ lại với 78 trên 78 bảng và 252 trên 252 khóa ngoại; so sánh tự động tên bảng, tên cột, khả năng NULL, kiểu, giá trị mặc định, enum, ràng buộc duy nhất và khóa ngoại đều khớp.

Việc đối chiếu đã phát hiện và sửa các chỗ DBML còn ghi bảng của hạng mục IoT đã cắt, thiếu bảng nhắc nợ và thiếu nhiều cột bổ sung trong quá trình hiện thực. Phần chưa so là nội dung của từng ràng buộc CHECK. Đây là một hạn chế được ghi nhận.

## Thiết kế API

API là cổng duy nhất vào nghiệp vụ. Mọi quyết định quyền được đưa ra ở máy chủ theo từng hành động (action); giao diện chỉ ẩn nút cho tiện sử dụng và không thay thế việc kiểm quyền.

### Nguyên tắc và quy ước chung

API theo kiểu REST, dùng JSON UTF-8 trên HTTPS, đường dẫn dạng `/api/v1/<tài-nguyên-số-nhiều>` và hành động nghiệp vụ không phải CRUD dạng `POST /<tài-nguyên>/{id}/<hành-động>` như `approve` hay `revoke`. Tên trường viết `snake_case` khớp tên cột, định danh trả về dạng chuỗi để tránh mất chính xác ở JavaScript, tiền là số nguyên đồng với hậu tố `_vnd`. Ngày nghiệp vụ có dạng `YYYY-MM-DD` theo giờ Việt Nam, thời điểm theo ISO 8601 kèm độ lệch múi giờ.

Hợp đồng thiết kế đặt ra ba nguyên tắc. Không có điểm cuối sửa hoặc xóa giao dịch, sổ cái, nhật ký hay thông báo phí đã phát hành; sai thì dùng điểm cuối đảo hoặc điều chỉnh. Ghi nghiệp vụ, ghi audit và đưa việc vào hàng đợi cùng nằm trong một giao dịch cơ sở dữ liệu, và phản hồi chỉ trả sau khi commit. Điểm cuối AI không ghi dữ liệu nghiệp vụ; quyết định cuối cùng luôn đi qua điểm cuối của người dùng.

### Danh mục điểm cuối

Tài liệu OpenAPI sinh từ mã mô tả 194 đường dẫn và 222 thao tác. [@tab:endpoints] nhóm các thao tác theo chức năng, với số lượng đếm trực tiếp từ tệp `openapi.json` ngày 05/12/2026. Nhóm giả lập IoT của bản hợp đồng thiết kế không còn vì S20 đã cắt.

Bảng: Số thao tác API theo nhóm chức năng {#tab:endpoints}

| Nhóm | Số thao tác | Nội dung |
|---|---|---|
| Thu tiền, công nợ, điều chỉnh, cổng QR (`pay`) | 33 | ghi thu, gán, đảo, hoàn, điều chỉnh, nhắc nợ, payment intent, webhook |
| Biểu phí và thông báo phí (`fee`) | 23 | lô phí, kiểm, duyệt, phát hành, thay thế thông báo |
| Không gian và cư dân (`res`) | 22 | căn, người, quan hệ cư trú, xe, thẻ |
| Chỉ số nước (`mtr`) | 19 | kỳ, đồng hồ, ghi và kiểm chỉ số, khóa kỳ, đính chính, thay đồng hồ |
| Thông báo và Web Push (`ntf`) | 17 | soạn, duyệt, phát, đọc, đăng ký thiết bị, cảnh báo |
| Bảo trì thiết bị (`mnt`) | 16 | thiết bị, kế hoạch, công việc, checklist, QR thiết bị |
| Sự cố khẩn (`emg`) | 15 | báo, mở hồ sơ, diễn biến, xác nhận phục hồi, đóng, hạ mức |
| Phản ánh (`tkt`) | 14 | gửi, phân loại, gộp, giao việc, xác nhận, mở lại |
| QR ra vào (`qr`) | 12 | mã khách, chuyển đồ, chốt, kiểm tra và quyết định, nhật ký |
| Tiện ích (`amn`) | 11 | danh mục, luật, đặt, hủy, duyệt, đóng bảo trì |
| Cấu hình (`cfg`) | 7 | tham số, bậc giá nước, đề nghị thay đổi |
| Nhật ký và báo cáo (`ops`) | 6 | tra cứu nhật ký, báo cáo, xuất CSV |
| Tài khoản và vai trò (`account-admin`) | 6 | tạo, khóa, gán vai trò, đặt lại mật khẩu |
| Xác thực (`auth`) | 4 | đăng nhập, đăng xuất, đổi mật khẩu, thông tin phiên |
| AI (`ai`, `ai-control`, `kb`, `ai-a3`) | 13 | hỏi đáp, gợi ý phân loại, tài liệu nội quy, quét bất thường, điều khiển AI |
| Tệp, việc nền, retention | 4 | tải và xem tệp, trạng thái việc, dọn dữ liệu |

### Lỗi, idempotency và đồng thời

Lỗi trả về theo định dạng `application/problem+json` (RFC 9457 [@ref:w2-rfc9457]) với các trường `type`, `title`, `status`, `code`, `detail`, `request_id` và danh sách lỗi theo trường. Mã `code` ổn định để giao diện xử lý, còn thông điệp bằng tiếng Việt. Máy chủ không lộ chi tiết nội bộ, và đối tượng ngoài phạm vi của người gọi trả 404 thay vì 403 để không tiết lộ sự tồn tại của đối tượng.

[@tab:errors] nêu các mã lỗi tiêu biểu theo trạng thái HTTP.

Bảng: Mã lỗi tiêu biểu của API {#tab:errors}

| HTTP | Khi nào | Ví dụ `code` |
|---|---|---|
| 401 | chưa đăng nhập, phiên hết hạn hoặc tài khoản đang khóa tạm | `UNAUTHENTICATED` |
| 403 | thiếu quyền trong phạm vi, sai CSRF, vi phạm tách lập/duyệt, AI đang dừng, phải đổi mật khẩu | `FORBIDDEN`, `CSRF_INVALID`, `SEPARATION_OF_DUTIES`, `AI_STOPPED`, `PASSWORD_CHANGE_REQUIRED` |
| 404 | không tồn tại hoặc ngoài phạm vi | `NOT_FOUND` |
| 409 | xung đột trạng thái hoặc đồng thời, cảnh báo trùng | `SLOT_TAKEN`, `PAYMENT_DUPLICATE_WARNING`, `PERIOD_LOCKED`, `CONTRACTOR_REPORT_REQUIRED` |
| 412 | `If-Match` không khớp phiên bản | `VERSION_MISMATCH` |
| 422 | đúng cú pháp nhưng sai quy tắc nghiệp vụ | `READING_DECREASE`, `REASON_REQUIRED`, `FILE_TOO_LARGE`, `IDEMPOTENCY_MISMATCH` |
| 429 | vượt giới hạn tốc độ | `RATE_LIMITED` |

Các thao tác ghi dễ bị gửi lặp do mất mạng đều dùng tiêu đề `Idempotency-Key`: ghi thu, điều chỉnh và hoàn tiền, quét tại chốt, đặt tiện ích, tạo mã ra vào, phát hành lô phí và duyệt đính chính chỉ số. Máy chủ lưu khóa trong bảng `idempotency_key` cùng người gọi, điểm cuối, băm nội dung và phản hồi trong 24 giờ. Gửi lại đúng khóa, cùng người và cùng nội dung trả lại phản hồi đã lưu mà không ghi lần hai; cùng khóa nhưng nội dung khác trả 422 `IDEMPOTENCY_MISMATCH`.

Idempotency xử lý việc gửi lại về mặt kỹ thuật, còn trùng lặp về nghiệp vụ được xử lý riêng. Ví dụ, hai lần ghi thu khác khóa nhưng cùng căn, số tiền, tham chiếu và ngày sẽ nhận 409 `PAYMENT_DUPLICATE_WARNING`; người dùng chỉ ghi được nếu xác nhận trùng kèm lý do, và việc xác nhận được lưu lại. Với tài nguyên nhiều người cùng sửa như phản ánh (ticket), cập nhật dùng `If-Match` theo cột `row_version`, sai phiên bản trả 412. Các bất biến quan trọng như chống chồng khung giờ hay giảm lượt QR dựa vào ràng buộc cơ sở dữ liệu chứ không dựa vào phiên bản.

### OpenAPI và client sinh tự động

Tài liệu OpenAPI 3.0 [@ref:w2-openapi] sinh từ chú thích trong mã NestJS bằng `@nestjs/swagger`, và đầu vào được kiểm bằng `class-validator` ở biên. Từ tệp OpenAPI, công cụ `openapi-typescript` sinh kiểu TypeScript cho giao diện và `openapi-fetch` làm client có kiểu. Nhờ vậy giao diện và máy chủ dùng chung một hợp đồng, và thay đổi API làm hỏng giao diện sẽ hiện ra ở bước biên dịch.

Hai lệnh `npm run openapi:check` và `npm run api:client:check` nằm trong CI và báo lỗi nếu tệp sinh lệch so với mã. Các tệp sinh (`openapi.json`, `apps/web/src/api/schema.ts`, `platform/db/schema.ts`) không bao giờ sửa tay.

## Phân quyền và bảo mật

Thiết kế bảo mật dựa trên một nguyên tắc: quyền được quyết định tại một Policy trung tâm ở tầng dịch vụ, theo kiểu từ chối mặc định; cookie và giao diện chỉ mang danh tính, không mang quyền. Mục này trình bày vai trò và Policy, quản lý phiên, cơ chế tách người lập và người duyệt, nhật ký và dữ liệu cá nhân, cuối cùng là mô hình đe dọa và kiểm thử.

### Vai trò và quyết định của Policy

Hệ thống có chín vai trò: cư dân (`RESIDENT`), Hành chính/CSKH (`ADMIN_CSKH`), Trưởng/phó Ban quản lý (`BQL_HEAD`), Kế toán (`ACCOUNTANT`), Thủ quỹ (`TREASURER`), Kỹ thuật (`TECH`), Bảo vệ (`GUARD`), Quản trị hệ thống (`SYSADMIN`) và đại diện Ban quản trị (`BQT_REP`). Nhân viên được gán vai trò qua `role_assignment` cho toàn dự án hoặc theo tòa; quyền của cư dân suy ra từ quan hệ cư trú hiệu lực. Quản trị hệ thống không tự động có quyền tài chính hay vận hành, và nhà thầu không có tài khoản mà Ban quản lý nhập hộ.

Với mỗi yêu cầu, Policy trả về cho phép hoặc từ chối theo thứ tự dưới đây và dừng ở bước từ chối đầu tiên.

1. Phiên hợp lệ, tài khoản đang hoạt động và không bị khóa tạm.
2. Cổng AI: với các hành động chạy AI, nếu Kill Switch đang kích hoạt thì từ chối.
3. Tập vai trò hiệu lực tại ngày hôm nay.
4. Hành động phải nằm trong danh sách hành động tường minh của vai trò; không có thì từ chối.
5. Phạm vi: vai trò gắn tòa chỉ truy cập đối tượng thuộc tòa được gán, sai thì trả 404.
6. Quan hệ cư trú: với cư dân, phải có quan hệ đang hiệu lực với đúng căn của đối tượng.
7. Tách lập và duyệt: người duyệt phải khác người lập khi cấu hình tách quyền bật.
8. Điều kiện trạng thái của đối tượng, ví dụ chỉ duyệt khi đang chờ duyệt.
9. Ghi nhật ký mọi từ chối 403 và 404 thành sự kiện `authz.denied`, có gộp theo cửa sổ thời gian để tránh tràn nhật ký.

Truy vấn danh sách luôn thêm điều kiện phạm vi ở tầng truy cập dữ liệu, không chỉ kiểm sau khi đọc, nhằm không lộ thông tin qua số lượng hay phân trang. Ma trận quyền theo nhóm chức năng của SRS được tách thành quyền theo từng hành động; mỗi cặp vai trò và hành động là một ca kiểm thử tự động (mục 4.5.5).

### Phiên, mật khẩu và giới hạn tốc độ

Phiên được lưu phía máy chủ trong bảng `auth_session`. Mã phiên là chuỗi ngẫu nhiên chỉ nằm trong cookie `__Host-sa_sid` với các thuộc tính `HttpOnly`, `Secure`, `SameSite=Lax` và không có thuộc tính `Domain`; cơ sở dữ liệu chỉ lưu giá trị băm SHA-256. Phiên hết hạn sau 30 phút không hoạt động hoặc 12 giờ tuyệt đối, và bị thu hồi khi đăng xuất, đổi mật khẩu hay khi quản trị viên khóa tài khoản. Các giá trị này là mặc định, đọc từ biến môi trường và điều chỉnh được không cần sửa mã.

Mật khẩu được băm bằng argon2id với tham số tối thiểu theo khuyến nghị của OWASP (bộ nhớ 19 MiB, hai vòng lặp, một luồng) [@ref:w2-owasp-password]. Mật khẩu mới dài ít nhất 12 ký tự sau chuẩn hóa NFC, không nằm trong danh sách mật khẩu phổ biến. Đăng nhập sai quá 5 lần liên tiếp khóa tài khoản 15 phút; bộ đếm lưu trong cơ sở dữ liệu nên sống sót qua khởi động lại. Thông báo lỗi giống nhau cho tên không tồn tại, mật khẩu sai và tài khoản bị khóa, còn thời gian xử lý được cân bằng bằng cách so với một giá trị băm giả khi không tìm thấy tên.

Khi quản trị viên đặt lại mật khẩu, máy chủ sinh mật khẩu tạm, chỉ trả một lần và không ghi vào nhật ký hay bảng idempotency, đồng thời bật cờ buộc đổi mật khẩu (CR-004). Khi cờ này bật, chỉ ba điểm cuối đổi mật khẩu, đăng xuất và xem thông tin phiên được dùng; các điểm khác trả 403 `PASSWORD_CHANGE_REQUIRED`. Mọi yêu cầu ghi (`POST`, `PUT`, `PATCH`, `DELETE`) phải kèm mã CSRF theo phiên trong tiêu đề `X-CSRF-Token`, và máy chủ kiểm thêm danh sách `Origin` được phép.

Giới hạn tốc độ nằm trong tiến trình API và chỉ đúng khi chạy một bản sao (ADR-P13). [@tab:ratelimit] nêu các ngưỡng mặc định đã được duyệt.

Bảng: Giới hạn tốc độ mặc định {#tab:ratelimit}

| Lớp | Ngưỡng mặc định | Khóa đếm |
|---|---|---|
| Đăng nhập | 20 lần mỗi 5 phút | địa chỉ IP |
| Đăng nhập | 10 lần mỗi 5 phút | tên đăng nhập đã chuẩn hóa |
| Quét QR | 30 lần mỗi phút | người quét |
| Hỏi đáp nội quy (A2) | 10 lần mỗi phút | người dùng |
| Ghi nói chung | 120 lần mỗi phút | người dùng |
| Đọc nói chung | 600 lần mỗi phút | người dùng |
| Mọi yêu cầu có cookie phiên | 1200 lần mỗi phút | địa chỉ IP |

Việc giới hạn trong bộ nhớ tiến trình có hai hệ quả cần nêu. Bộ đếm mất khi khởi động lại, nên nhóm đặt thêm khóa tài khoản trong cơ sở dữ liệu cho phần quan trọng nhất là đăng nhập. Và hệ thống bị cấm chạy nhiều bản sao API cho tới khi có kho đếm dùng chung.

### Tách người lập và người duyệt

Các thao tác có hệ quả tài chính hoặc ảnh hưởng quyền truy cập đều qua cổng phê duyệt `ApprovalPort` của `platform`, nơi bản ghi `approval_request` lưu người đề nghị, người duyệt và bước duyệt. Quy tắc cốt lõi là người duyệt phải khác người lập, và tắt quy tắc này là một cấu hình được ghi nhật ký (`separation_disabled`). Mã lỗi `SEPARATION_OF_DUTIES` báo vi phạm.

Cổng này được dùng ở nhiều luồng: duyệt quan hệ cư trú, kiểm và duyệt lô thông báo phí, đề nghị điều chỉnh và hoàn tiền, thay đổi cấu hình và danh mục, duyệt tài liệu nội quy cho hỏi đáp. Bước duyệt thứ hai của Ban quản trị là tùy chọn, bật hoặc tắt bằng cấu hình. Riêng sự cố khẩn, hệ thống đặt thêm một quy tắc ngoài SRS: người đóng hồ sơ phải khác người xác nhận phục hồi.

### Nhật ký thao tác và dữ liệu cá nhân

Nhật ký thao tác ghi các nhóm sự kiện sau: cư trú và quyền, xe và thẻ, cấu hình, chỉ số, phí, thu và đảo, ticket, sự cố, bảo trì, QR, thông báo, tiện ích, AI, bảo mật và đính chính. Không có điểm cuối ghi, sửa hay xóa nhật ký; người dùng có quyền chỉ đọc theo phạm vi. Nhật ký ứng dụng (JSON) tách riêng khỏi nhật ký nghiệp vụ, có mã tương quan và không chứa dữ liệu cá nhân, mật khẩu, mã thông báo hay mã QR.

Dữ liệu cá nhân được phân loại theo cột và che theo vai trò. Số điện thoại và email cư dân hiển thị đầy đủ cho chính chủ, Hành chính/CSKH và Trưởng/phó Ban quản lý; Kế toán và Thủ quỹ chỉ thấy tên và căn; đại diện Ban quản trị, Bảo vệ và Kỹ thuật không thấy. Báo cáo xuất ra chỉ chứa cột cần thiết, và vai trò CSDL `sa_report` không đọc bảng có dữ liệu cá nhân. Tệp tải lên bị giới hạn theo mục đích (ảnh tối đa 5 MB, tài liệu tối đa 10 MB), kiểm byte đầu của tệp, đổi tên về khóa nội bộ và chỉ phục vụ qua điểm cuối có kiểm quyền.

Quyết định D-022 cấm gửi dữ liệu cá nhân hoặc ảnh cư dân tới dịch vụ AI bên ngoài. Thiết kế cụ thể hóa bằng ba lớp: LLM ngoài tắt mặc định ở mức L0, dữ liệu mức C2 (thông tin cá nhân, ảnh cư dân, văn bản tự do của cư dân) không bao giờ ra ngoài, và Policy kiểm quyền trước khi dựng ngữ cảnh cho AI để hỏi đáp không truy xuất dữ liệu của căn khác. Khung pháp lý về dữ liệu cá nhân được nhóm dùng làm tham chiếu thiết kế (Luật số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, theo quyết định D-136); nhóm không tuyên bố hệ thống đã tuân thủ đầy đủ các văn bản này.

### Mô hình đe dọa và kiểm thử phân quyền

Nhóm phân tích mối đe dọa theo khung STRIDE ở mức rút gọn. [@tab:stride] liệt kê các đe dọa chính, biện pháp và nhóm ca kiểm thử phủ định tương ứng.

Bảng: Mô hình đe dọa rút gọn và biện pháp {#tab:stride}

| Đe dọa | Điểm vào | Biện pháp | Ca kiểm thử |
|---|---|---|---|
| Giả mạo danh tính | đăng nhập | băm chậm, khóa tài khoản, giới hạn tốc độ, lỗi chung | NT-F |
| Sửa dữ liệu, sổ cái | API, SQL | không có điểm cuối sửa, quyền CSDL, trigger, bút toán đảo | NT-E |
| Chối bỏ thao tác | duyệt, tiền | audit cùng giao dịch, tách lập và duyệt | NT-D |
| Lộ thông tin | đoán id, căn hoặc tòa khác | phạm vi 404, Policy, che dữ liệu cá nhân | NT-B, NT-C |
| Từ chối dịch vụ | quét QR, đăng nhập | giới hạn tốc độ, một instance | NT-H |
| Leo thang đặc quyền | gán vai trò | chỉ quản trị gán vai trò, ghi nhật ký, giữ quyền cuối | NT-A, NT-I |
| Đánh cắp phiên, CSRF | cookie | cờ cookie, mã CSRF, kiểm Origin | NT-F |
| Rò dữ liệu qua AI | gọi ngoài | L0 mặc định, kiểm payload, Kill Switch | NT-G |
| Dùng lại mã QR | cổng | hạn, lượt, thu hồi, giảm lượt nguyên tử | NT-H |

Bộ kiểm thử phân quyền (`npm run test:authz`) sinh ca từ ma trận hành động theo vai trò, với kỳ vọng được viết độc lập với mã, và là cổng bắt buộc của CI. Theo quyết định D-137, nhóm không chạy bộ kiểm thử đầy đủ trên máy cục bộ mà dùng job `checks` của CI làm cổng; kết quả các lần chạy trình bày ở Chương 7.

## Thiết kế các luồng nghiệp vụ tiêu biểu

Các chức năng được chia thành tám nhóm G1 đến G8. Với mỗi nhóm, nhóm tác giả vẽ sơ đồ hoạt động (activity) và tuần tự (sequence) mức hệ thống theo mã đang chạy, cộng sơ đồ trạng thái cho các đối tượng có vòng đời. [@tab:groups] tóm tắt phạm vi từng nhóm và các hình được chọn đưa vào chương này.

Bảng: Các nhóm chức năng G1 đến G8 và hình tiêu biểu {#tab:groups}

| Nhóm | Phạm vi | Module | Hình trong chương |
|---|---|---|---|
| G1 | cư trú, căn hộ, xe và thẻ, tài khoản | `res`, `auth` | hoạt động duyệt quan hệ cư trú |
| G2 | cấu hình, chỉ số nước, thông báo phí | `cfg`, `mtr`, `fee` | hoạt động phát hành thông báo phí |
| G3 | thu tiền, công nợ, điều chỉnh, VietQR | `pay` | tuần tự và trạng thái thanh toán QR, tuần tự duyệt điều chỉnh |
| G4 | phản ánh, sửa chữa, sự cố khẩn | `tkt` | hoạt động giao và xử lý phiếu việc |
| G5 | bảo trì, QR ra vào | `mnt`, `qr` | tuần tự quét tại chốt, trạng thái yêu cầu chuyển đồ |
| G6 | thông báo, tiện ích, Web Push | `ntf`, `amn` | tuần tự đặt tiện ích, trạng thái lượt đặt, tuần tự Web Push |
| G7 | AI: phân loại, hỏi đáp, bất thường, OCR | `ai`, `mtr` | tuần tự gợi ý phân loại, trạng thái cờ bất thường |
| G8 | nhật ký, báo cáo, lưu giữ dữ liệu | `ops`, `platform` | tuần tự báo cáo |

### G1: cư trú, xe và thẻ, tài khoản

Quan hệ cư trú là trung tâm phụ thuộc của hệ thống, nên luồng lập và duyệt quan hệ được thiết kế chặt. Hành chính/CSKH lập quan hệ ở trạng thái chờ duyệt và hệ thống kiểm tra chồng thời gian chủ sở hữu; Trưởng hoặc phó Ban quản lý duyệt hoặc từ chối, và người duyệt phải khác người lập ([@fig:uc02ad]). Quan hệ chỉ có hiệu lực, và quyền truy cập của cư dân chỉ phát sinh, sau khi được duyệt.

![Duyệt hoặc từ chối quan hệ cư trú, tách người lập và người duyệt](../../diagrams/detail/png/uc-02-ad.png){#fig:uc02ad}

Khi một quan hệ kết thúc, một việc nền áp dụng thay đổi theo ngày hiệu lực và phát sự kiện `ResidencyEnded`. Các module khác phản ứng riêng: mã QR của căn bị thu hồi, yêu cầu chuyển đồ đang chờ chuyển sang hủy và lượt đặt tiện ích bị hủy kèm trả hạn mức. Việc đăng ký xe và cấp thẻ cũng đi qua bước duyệt tương tự, còn Bảo vệ chỉ được tra cứu xe ở mức tối thiểu và không thấy công nợ.

### G2: cấu hình, chỉ số nước, thông báo phí

Luồng thu phí có ba giai đoạn. Kỹ thuật ghi chỉ số nước kèm ảnh đồng hồ, hệ thống chặn bản ghi trùng và chỉ số nhỏ hơn kỳ trước (mã `READING_DECREASE`), và kỳ được khóa sau khi kiểm. Kế toán lập dự thảo thông báo phí theo nhóm căn bằng một việc nền, người kiểm phải khác người trình, và lô qua bước duyệt của Ban quản lý với bước Ban quản trị tùy chọn.

Phát hành là bước chuyển lô đã duyệt thành khoản phải thu ([@fig:uc18ad]). Một việc nền ghi khoản phải thu và công bố thông báo phí cho cư dân trong ứng dụng; nội dung lô được gắn dấu vân tay nên thay đổi sau khi duyệt sẽ chặn phát hành (`BATCH_NOT_APPROVED`). Khi thiếu chỉ số của một căn, chính sách "giữ" để lại thông báo của căn đó ở trạng thái chờ, và Trưởng hoặc phó Ban quản lý phát hành lẻ sau khi bổ sung (D-170).

![Phát hành lô thông báo phí bằng việc nền: ghi phải thu và công bố thông báo](../../diagrams/detail/png/uc-18-ad.png){#fig:uc18ad}

### G3: thu tiền, công nợ và thanh toán VietQR

Ghi thu thủ công là thao tác tiền chính của Kế toán và Thủ quỹ: hệ thống kiểm tra, cảnh báo trùng, phân bổ vào khoản phải thu và tạo biên nhận, trong một giao dịch có khóa theo kỳ và theo căn. Ngoài kênh thủ công còn có luồng thanh toán VietQR do cư dân tự khởi tạo, được thiết kế để tự gạch nợ khi tiền về ([@fig:pay01sq]). Cư dân tạo mã trên màn hình công nợ; hệ thống thay mã cũ cùng căn và kỳ, rồi trả số tiền, tài khoản và chuỗi VietQR.

Khi ngân hàng báo có, nhà cung cấp gọi điểm cuối webhook. Máy chủ xác thực bằng khóa API hoặc chữ ký HMAC, lưu sự kiện vào `provider_event` với ràng buộc duy nhất theo mã giao dịch của nhà cung cấp, rồi đưa một việc `pay.gateway_match` vào hàng đợi. Việc này khớp sự kiện với `payment_intent`; khớp đúng căn và số tiền thì ghi thu, không khớp thì sự kiện vào hàng ngoại lệ để Kế toán xử lý. Chi tiết xác thực, đối soát và phạm vi mô phỏng nằm ở Chương 5.

![Tuần tự thanh toán VietQR: tạo mã, webhook, đối soát bằng việc nền](../../diagrams/detail/png/pay01-sq.png){#fig:pay01sq}

Lệnh thanh toán có vòng đời riêng ([@fig:pay01sd]). Cột trạng thái chỉ lưu `pending`, `paid` và `superseded`; hai trạng thái "đang chờ ngân hàng xác nhận" và "hết hạn 72 giờ" được suy ra từ thời điểm cư dân bấm "Tôi đã chuyển" và hạn của mã. Mã hết hạn vẫn có thể được ghi nhận nếu Kế toán ghi thu đúng căn và đúng số tiền.

![Vòng đời của payment_intent trong thanh toán VietQR](../../diagrams/detail/png/pay01-sd.png){#fig:pay01sd}

Sai sót sau khi phát hành đi theo đường đề nghị điều chỉnh, đảo hoặc hoàn tiền thay vì sửa ([@fig:uc25sq]). Người duyệt thực hiện đề nghị; hệ thống ghi bút toán đối ứng và cập nhật trạng thái đề nghị trong cùng một giao dịch, rồi mới thông báo cho cư dân.

![Duyệt và thực hiện đề nghị điều chỉnh: ghi bút toán trong cùng giao dịch](../../diagrams/detail/png/uc-25-sq.png){#fig:uc25sq}

### G4: phản ánh, sửa chữa, sự cố khẩn

Cư dân gửi phản ánh kèm ảnh; Hành chính/CSKH tiếp nhận, phân loại, gộp ticket trùng hoặc đóng ticket ngoài phạm vi. Ticket sau đó được giao cho người phụ trách và tạo phiếu việc (work order) cho Kỹ thuật, hoặc giao cho đơn vị ngoài; Ban quản lý kiểm tra bàn giao và cư dân xác nhận hoàn tất ([@fig:uc28ad]). Với đơn vị ngoài, hệ thống không tạo phiếu việc mà yêu cầu nhập biên bản nhà thầu của lần giao trước khi kiểm bàn giao, nếu thiếu trả 409 `CONTRACTOR_REPORT_REQUIRED` (D-169).

![Phân công, xử lý phiếu việc và kiểm bàn giao, gồm nhánh đơn vị ngoài](../../diagrams/detail/png/uc-28-ad.png){#fig:uc28ad}

Ticket tự đóng nếu cư dân không xác nhận sau thời hạn; việc nền theo dõi hạn xử lý và cảnh báo quá hạn. Sự cố khẩn đi đường riêng: không qua AI, có người ứng cứu, nhật ký diễn biến chỉ thêm và quy tắc người đóng khác người xác nhận phục hồi.

### G5: bảo trì, QR ra vào

Bảo trì định kỳ sinh việc từ kế hoạch được duyệt; Kỹ thuật quét QR của thiết bị để mở phiếu, chỉ khi được giao đúng thiết bị trong đúng ca. Phần ra vào có hai đối tượng: mã QR cho khách và shipper do cư dân tạo, và yêu cầu chuyển đồ hoặc thi công phải được duyệt mới cấp mã ([@fig:stmove]). Khi quan hệ cư trú kết thúc, yêu cầu đang chờ chuyển sang hủy.

![Vòng đời yêu cầu chuyển đồ và thi công](../../diagrams/detail/png/st-move-request.png){#fig:stmove}

Tại chốt, bảo vệ quét mã theo hai bước: bước kiểm tra chỉ đọc kết quả hợp lệ hay không và lý do, bước quyết định mới ghi nhận cho vào hoặc từ chối cùng khóa idempotency ([@fig:uc37sq]). Tách hai bước cho phép bảo vệ xem thông tin tối thiểu trước khi quyết định, và gửi lại cùng khóa khi mạng chập chờn không làm trừ lượt hai lần. Nhập bù sau mất mạng được đánh dấu riêng trong nhật ký quét. Cơ chế mã và quét được trình bày ở Chương 5.

![Tuần tự quét QR tại chốt: kiểm tra, quyết định và nhập bù](../../diagrams/detail/png/uc-37-sq.png){#fig:uc37sq}

### G6: thông báo, tiện ích, Web Push

Thông báo được soạn, duyệt (loại chung) và phát theo phạm vi tòa hoặc căn; thông báo khẩn không cần duyệt. Việc gửi qua kênh ngoài chạy bằng việc nền `ntf.deliver` có thử lại và hết hiệu lực, trong đó kênh ngoài thật sự là Web Push cho tin khẩn, phí và nhắc nợ (D-135). Nội dung đẩy luôn là văn bản chung, không chứa dữ liệu cá nhân ([@fig:webpush]).

![Tuần tự Web Push: đăng ký thiết bị, thu hồi và gửi nội dung chung](../../diagrams/detail/png/fn-webpush-sq.png){#fig:webpush}

Đặt tiện ích là thao tác đồng bộ ([@fig:uc41sq]): máy chủ kiểm quy tắc của tiện ích, hạn mức theo căn và chống chồng khung giờ ngay tại cơ sở dữ liệu (`SLOT_TAKEN`, `CAPACITY_FULL`). Lượt đặt có vòng đời gồm chờ duyệt, xác nhận, hoàn tất, vắng mặt, từ chối và hủy ([@fig:stamen]); lượt chờ duyệt tới giờ mà chưa được duyệt tự hủy.

![Tuần tự đặt tiện ích, chống chồng lịch phía máy chủ](../../diagrams/detail/png/uc-41-sq.png){#fig:uc41sq}

![Vòng đời lượt đặt tiện ích](../../diagrams/detail/png/st-amenity-booking.png){#fig:stamen}

### G7: AI phân loại, hỏi đáp, bất thường, OCR

Bốn chức năng AI đều tuân theo ba quy tắc: chạy cục bộ, chỉ tư vấn, và luôn có đường thủ công khi AI tắt. Gợi ý phân loại ticket (A1) được lấy qua AI Gateway và quyết định cuối do điều phối viên lưu lại ([@fig:uc43sq]); ca khẩn không đi qua AI. Hỏi đáp nội quy (A2) truy hồi trên tài liệu đã duyệt và còn hiệu lực. Phát hiện bất thường chỉ số nước (A3) tạo cờ cần kiểm tra, mà cờ không phải kết luận rò rỉ ([@fig:stanom]). Đọc chỉ số bằng OCR chạy trên thiết bị và người dùng phải xác nhận. Thiết kế từng chức năng nằm ở Chương 5.

![Tuần tự lấy gợi ý phân loại A1 qua AI Gateway và lưu quyết định của điều phối viên](../../diagrams/detail/png/uc-43-sq.png){#fig:uc43sq}

![Vòng đời cờ bất thường chỉ số nước](../../diagrams/detail/png/st-anomaly-flag.png){#fig:stanom}

### G8: nhật ký, báo cáo, lưu giữ dữ liệu

Báo cáo đọc từ các view chuyên dụng (tuổi nợ, phản ánh còn mở, bảo trì còn mở, thất thoát nước, bất thường chỉ số, lượt quét QR) bằng vai trò `sa_report`; xuất CSV cũng được ghi nhật ký ([@fig:uc50sq]). Dữ liệu quá hạn lưu giữ được dọn bằng việc nền `retention.sweep` chạy dưới vai trò `sa_retention`, vai trò chỉ có quyền đánh dấu xóa tệp quá hạn. Nhật ký quét QR và ảnh đồng hồ giữ 12 tháng, giá trị cố định trong mã và được chấp nhận là hạn chế (D-164).

![Tuần tự đọc báo cáo từ view và xuất CSV có ghi nhật ký](../../diagrams/detail/png/uc-50-sq-baocao.png){#fig:uc50sq}

## Thiết kế giao diện

Giao diện là ứng dụng web đáp ứng (responsive) và có thể cài như PWA, dùng chung một mã nguồn React cho mọi vai trò. Mục này trình bày nguyên tắc thiết kế, bản đồ vai trò, quy ước màn hình, cơ chế PWA và ngoại tuyến, cuối cùng là hướng thị giác.

### Nguyên tắc và bản đồ vai trò

Giao diện chỉ là tiện lợi; quyền quyết định ở máy chủ. Menu và nút ẩn theo vai trò để giảm nhầm lẫn, nhưng mọi trả lời 403 và 404 vẫn phải hiển thị đúng. Mọi màn hình ghi nhận hành động đều đi qua một điểm cuối đã khai trong hợp đồng API, và không có nút sửa hay xóa giao dịch, nhật ký, thông báo phí đã phát hành. Các chức năng AI phải dùng được khi AI tắt.

Thiết bị chủ đạo được chọn theo công việc. Cư dân, Bảo vệ và Kỹ thuật dùng điện thoại nên thiết kế ưu tiên di động (từ 360 px, chữ tối thiểu 16 px, vùng chạm tối thiểu 48 px, Bảo vệ và Kỹ thuật chữ 18 px). Ban quản lý, Kế toán, Thủ quỹ, Hành chính, Quản trị hệ thống và đại diện Ban quản trị dùng máy tính nên thiết kế ưu tiên màn hình rộng (từ 1280 px). [@tab:roles] ghi khu vực màn hình của từng vai trò.

Bảng: Khu vực màn hình theo vai trò {#tab:roles}

| Vai trò | Thiết bị chủ đạo | Khu vực chính |
|---|---|---|
| Cư dân | di động | trang chủ, phí và nợ, phản ánh, QR và tiện ích, thêm |
| Hành chính/CSKH | máy tính | hồ sơ căn và cư dân, xe và thẻ, ticket, thông báo, duyệt chuyển đồ và tiện ích, tài liệu hỏi đáp |
| Trưởng/phó Ban quản lý | máy tính | hộp việc chờ duyệt, duyệt tài chính và cấu hình, sự cố, báo cáo, nhật ký |
| Đại diện Ban quản trị | máy tính, máy tính bảng | bảng tổng hợp, bước duyệt của Ban quản trị khi bật; không xem dữ liệu cá nhân chi tiết |
| Kế toán, Thủ quỹ | máy tính | kỳ phí, thông báo phí dự thảo, ghi thu, công nợ, điều chỉnh |
| Kỹ thuật | di động | việc của tôi, quét QR thiết bị, chỉ số nước, cờ bất thường |
| Bảo vệ | di động | chốt, quét QR, nhập bù, tra cứu xe, nhật ký chốt |
| Quản trị hệ thống | máy tính | tài khoản và vai trò, cấu hình, loại phí, tiện ích, trạng thái AI |

Sau đăng nhập, máy chủ trả vai trò và các căn có quan hệ hiệu lực để giao diện chọn khung (shell) tương ứng. Người có nhiều vai trò, ví dụ nhân viên cũng là cư dân, chọn vào với tư cách nào từ một bộ chọn.

### Quy ước màn hình dùng chung

Các màn hình chia sẻ một số quy ước. Mọi danh sách có bốn trạng thái: đang tải, rỗng kèm gợi ý hành động, lỗi theo mã lỗi của API và có dữ liệu. Trạng thái nghiệp vụ dùng cùng bộ nhãn (dự thảo, chờ duyệt, đã duyệt, đã phát hành, đã thay thế, từ chối, đã đảo), luôn kèm chữ chứ không chỉ dùng màu. Hành động cần lý do, như từ chối, đảo hay hạ mức sự cố, dùng chung một hộp thoại có ô lý do bắt buộc.

Thao tác ghi tiền, quét QR và đặt tiện ích là đồng bộ: nút bị khóa khi đang gửi và kết quả chỉ hiện sau khi máy chủ trả lời. Mỗi lần mở biểu mẫu sinh một `Idempotency-Key`, và gửi lại do lỗi mạng dùng đúng khóa đó. Một lệnh ghi được xem là chưa rõ kết quả khi hết thời gian chờ, mất kết nối hoặc nhận lỗi 5xx; giao diện không gọi trạng thái này là "chưa ghi" mà cho thử lại cùng khóa hoặc đối soát bằng cách đọc nhật ký.

Khi phiên hết hạn, hộp thoại đăng nhập mở ngay trên màn hình đang dùng. Dữ liệu biểu mẫu chưa gửi chỉ nằm trong bộ nhớ trang và gắn với người ban đầu: nếu một người khác đăng nhập, dữ liệu của người trước bị xóa và không bao giờ được gửi. Giao diện không đưa dữ liệu cá nhân vào URL và không lưu dữ liệu cá nhân ở `localStorage` hay bộ nhớ đệm của service worker.

### PWA và hoạt động khi mất mạng

Ứng dụng có manifest và service worker viết tay, chỉ đăng ký ở bản production tại `/sw.js`. Service worker dùng danh sách cho phép sinh lúc build gồm HTML, JavaScript, CSS, phông chữ, manifest và biểu tượng; các yêu cầu API, tệp, lệnh ghi và URL có tham số truy vấn không đi qua bộ nhớ đệm. API trả `Cache-Control: no-store`, và HTML luôn ghim theo phiên bản để không trộn HTML mới với tệp chạy cũ.

Hệ thống không có hàng đợi ngoại tuyến tự gửi lại lệnh ghi (NFR-13). Khi mất mạng, một băng báo ngoại tuyến hiện lên và khóa các điều khiển ghi, kiểm tra kết nối lại bằng thăm dò `/api/v1/health`; chỉ khi thăm dò thành công nút ghi mới mở lại. Thao tác ở chốt bảo vệ khi mất mạng được xử lý bằng nhập bù thủ công có đánh dấu, không đồng bộ tự động, vì tự gửi lại một lệnh có thể làm mất ranh giới giữa các lần quét thực tế.

### Hướng thị giác và chuyển động

Hướng thị giác hiện hành là kiểu biên tập ấm (quyết định D-168, thay hướng "vận hành tĩnh" của D-114). Bảng màu gồm nền giấy kem `#f4f1ea`, mực nâu `#2b2118` và điểm nhấn đất nung `#b5532e`, được định nghĩa thành các token trong `apps/web/src/ui/tokens.css`. Tiêu đề dùng Cormorant Garamond, thân văn bản, biểu mẫu và bảng dùng Be Vietnam Pro; cả hai phông được tự lưu trữ qua gói `@fontsource` và không gọi dịch vụ ngoài. Góc bo nhỏ (2 px), nền phẳng với viền mảnh, thanh bên màu mực tối trên mọi trang sau đăng nhập.

Độ tương phản được đo theo WCAG 2.1 mức AA [@ref:w2-wcag]: chữ mực trên nền giấy đạt 13,96, chữ phụ trên nền giấy 5,63, chữ nhấn đậm trên nền giấy 6,01 và chữ trắng trên nền nhấn 4,95, đều trên ngưỡng 4,5. Trạng thái nghiệp vụ dùng màu kèm chữ. Chuyển động theo bộ token thời lượng từ 80 ms cho phản hồi nhấn đến 350 ms cho tấm trượt, chỉ dùng `transform` và `opacity`, không làm động số tiền hay biểu đồ, và có chế độ giảm chuyển động theo cài đặt của hệ điều hành. Phần chuyển động hiện được hiện thực bằng CSS; nhóm chưa đo tốc độ khung hình trên thiết bị thật nên không nêu số liệu hiệu năng.

## Tiểu kết

Chương này đã chuyển các yêu cầu của Chương 3 thành thiết kế. Kiến trúc nguyên khối theo module với một PostgreSQL, triển khai bằng Docker Compose trên một máy chủ ảo, phù hợp với nguồn lực hai người và vẫn giữ được ranh giới module bằng kiểm tra phụ thuộc trong CI. Cơ sở dữ liệu 78 bảng đặt các bất biến quan trọng nhất ở tầng dữ liệu: sổ cái và nhật ký chỉ thêm, chống chồng khung giờ, phạm vi theo tòa. Hợp đồng API với 222 thao tác, Policy từ chối mặc định, tách người lập và người duyệt cùng nhật ký ghi trong giao dịch tạo thành lớp bảo vệ ở tầng ứng dụng.

Tám nhóm chức năng G1 đến G8 đều có luồng tiêu biểu, và giao diện được thiết kế theo vai trò, theo thiết bị và theo nguyên tắc kết quả ghi chỉ hiện sau khi máy chủ trả lời. Các giải pháp công nghệ nằm ngoài khung CRUD, gồm AI Gateway và các chức năng AI, quét QR, thanh toán VietQR với đối soát, hàng đợi việc, Web Push và sao lưu, được trình bày ở Chương 5.
