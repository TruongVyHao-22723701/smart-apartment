<!--
Dàn ý Chương 6 (W3, THESIS-01). Mục tiêu 12–18 trang.
Nguồn: package.json (phiên bản), docs/plan/implementation-plan-v0.1.md §6–§7 (lát), docs/plan/state-history.md (ngày, PR),
.github/workflows/*.yml (CI), ops/deploy/README.md (deploy, rollback, sao lưu), docs/design/evidence/fe-ui-01/ (màn hình),
D-098, D-116, D-117, D-123, D-133, D-137, D-138, D-141.
- Mở đầu: nối từ chương 5, nêu việc của chương.
- Công nghệ và cấu trúc mã nguồn: bộ công nghệ; cấu trúc kho mã (hình fig:cau-truc-ma)
- Hiện thực theo lát: cách chia lát và quy trình; tiến độ S01…S19 (bảng, hình fig:tien-do-lat); màn hình chính
- Tích hợp liên tục: pipeline (hình fig:ci-pipeline); quản lý nhánh, review, đồng bộ main
- Triển khai: topology (hình fig:topology); deploy và rollback (hình fig:deploy-flow); sao lưu
- Tiểu kết dẫn sang chương 7.
-->

# Hiện thực và triển khai

Chương 5 đã trình bày các giải pháp công nghệ cho phần thông minh của hệ thống. Chương này mô tả cách nhóm biến thiết kế thành mã chạy được: bộ công nghệ, cấu trúc kho mã, thứ tự hiện thực các lát chức năng, quy trình tích hợp liên tục và cách đưa hệ thống lên môi trường trực tuyến. Mọi số liệu trong chương lấy từ mã nguồn, cấu hình CI và tài liệu vận hành trong kho mã tại thời điểm đóng băng lúc 18 giờ ngày 05/12/2026.

## Công nghệ và cấu trúc mã nguồn

### Bộ công nghệ

Các lựa chọn công nghệ đã được cố định ở Gate 2 và Gate 3 (D-053, D-084), nên giai đoạn hiện thực không đổi hướng mà chỉ ghim phiên bản. Phía giao diện dùng React 19.3.1 [@ref:react], TypeScript 6.0.3, Vite 8.3.4 và Tailwind 4.3.3, đóng gói thành ứng dụng web cài được (PWA). Phía máy chủ là NestJS 12.1.3 [@ref:nestjs] theo kiến trúc nguyên khối chia module, truy cập cơ sở dữ liệu bằng Kysely 0.29.6 [@ref:kysely] trên một PostgreSQL 17.10 [@ref:pg17].

Các thư viện được khóa phiên bản chính xác trong tệp `package.json`. Từ ngày 13/11/2026, nhóm được thêm gói npm nếu đó là lựa chọn an toàn nhất, với điều kiện gói còn được bảo trì, giấy phép tương thích, ít phụ thuộc, không có lỗ hổng mức Cao hoặc Nghiêm trọng mới và chạy hoàn toàn cục bộ (D-133). Redis, Kafka, Kubernetes và MQTT vẫn bị loại khỏi phạm vi. Hàng đợi công việc, bộ lập lịch, giới hạn tốc độ và service worker đều do nhóm tự viết trên PostgreSQL và trình duyệt, nên hệ thống chỉ cần một tiến trình API, một tiến trình web và một cơ sở dữ liệu.

Chọn kiến trúc nguyên khối có ba lý do gắn với điều kiện của đề tài. Nhóm chỉ có hai người và một VPS 2 vCPU, 4 GB, nên số thành phần cần vận hành phải ít. Các nghiệp vụ tiền, phí và công nợ cần giao dịch cơ sở dữ liệu chung để giữ tính nhất quán. Và ranh giới giữa các module vẫn được kiểm bằng công cụ, như mục sau trình bày.

### Cấu trúc kho mã

Toàn bộ mã nằm trong một kho duy nhất, chia thành ứng dụng web, ứng dụng API, lớp cơ sở dữ liệu và bộ công cụ vận hành, như [@fig:cau-truc-ma] cho thấy. Ứng dụng API có 12 module nghiệp vụ: `ai`, `amn`, `cfg`, `fee`, `mnt`, `mtr`, `ntf`, `ops`, `pay`, `qr`, `res` và `tkt`. Hai thành phần dùng chung là `auth` (phiên đăng nhập, Policy và guard) và `files` (tải tệp lên và xuống có kiểm quyền theo đối tượng), cộng với lớp `platform` chứa phần nền như kiểm toán, đồng hồ, giao dịch, tính lũy đẳng, hàng đợi công việc và giới hạn tốc độ.

![Cấu trúc kho mã nguồn: ứng dụng web, ứng dụng API, cơ sở dữ liệu và công cụ vận hành](../figures/w3/ch6-code-structure.svg){#fig:cau-truc-ma}

Mỗi module gồm controller, service, DTO và các job riêng. Module không đọc bảng của nhau mà gọi nhau qua các cổng (port) khai báo ở lớp nền, và lớp `platform` không được phép nhập `auth` hay module nghiệp vụ. Lệnh `npm run deps:check` kiểm hai quy tắc này cùng quy tắc không truy cập bảng chéo module, và nó nằm trong cổng CI nên một vi phạm sẽ chặn việc hợp nhất.

Lớp cơ sở dữ liệu theo hướng viết SQL trước. Kho có 54 tệp migration, năm vai cơ sở dữ liệu (`sa_owner`, `sa_app`, `sa_backup`, `sa_retention`, `sa_report`) với quyền cấp tối thiểu, và một bộ dữ liệu tổng hợp tất định. Lược đồ DBML mô tả 78 bảng. Kiểu TypeScript của Kysely, tệp OpenAPI và client API của web đều là tệp sinh tự động; lệnh `db:types:check` và `openapi:check` thất bại khi tệp sinh lệch khỏi nguồn, nên không ai chỉnh tay chúng.

Ứng dụng web có 19 thư mục tính năng, mỗi thư mục tương ứng một nhóm màn hình như thu phí, công nợ, chỉ số, phản ánh, QR, hỏi đáp và quản trị. Bộ thành phần dùng chung, chủ đề giao diện và các tham số chuyển động nằm ở thư mục `ui`, còn service worker viết tay nằm ở `pwa`. Client gọi API qua cùng một origin (đường dẫn `/api/v1`) với cookie phiên, nên trình duyệt không cần cấu hình chia sẻ chéo nguồn.

## Hiện thực theo lát chức năng

### Cách chia lát và quy trình thực hiện

Kế hoạch triển khai chia hệ thống thành 22 lát: hai lát nền L0A và L0B, 19 lát nghiệp vụ S01 đến S19, và lát S20 mô phỏng IoT. S20 (FR-SIM-01 đến FR-SIM-04) bị cắt ngày 05/11/2026 để dành thời gian cho việc đưa hệ thống lên mạng trước ngày bảo vệ (D-117), nên nhóm hoàn thành 21 lát. Mỗi lát gom các yêu cầu chức năng có liên quan thành một khối có thể nghiệm thu riêng, và thứ tự các lát theo đồ thị phụ thuộc: lõi sổ cái phải có trước ghi thu, ghi thu có trước điều chỉnh và đóng sổ.

Một lát được làm qua cùng một quy trình, mô tả ở Phụ lục về phương pháp làm việc có AI. Phiên Claude Code viết một bản brief ngắn, hiện thực mã và kiểm thử trong một nhánh riêng, rồi mở pull request có mô tả đủ các mục của mẫu, gồm cả phần «đã thử và bỏ» và «thay đổi ràng buộc». Mã do Codex viết đi cùng đường đó. Chỉ những mục thuộc quyết định của người dùng, như phạm vi, bảo mật, tiền và gói phụ thuộc, mới dừng lại để hỏi.

Phần nền được làm trước và có nhiều nghiệm thu cứng nhất. Lát L0A (đóng ngày 31/10/2026, D-106) dựng khung monorepo, migration, vai cơ sở dữ liệu, xác thực, Policy mặc định từ chối, bộ kiểm quyền độc lập NT-A, hàng đợi công việc, module tệp và CI. Lát L0B (31/10 đến 10/11) bổ sung quản trị tài khoản, bộ lập lịch, giới hạn tốc độ, sao lưu và khôi phục, Kill Switch AI, PWA, rà soát bảo mật và công cụ kiểm thử trình duyệt. Hai lát này cho phép các lát sau chỉ viết nghiệp vụ mà không lặp lại hạ tầng.

### Tiến độ các lát

Nhìn theo thời gian, phần lớn nghiệp vụ lõi được hiện thực trong tuần đầu tháng 11, còn AI, QR và giao diện đến sau. [@fig:tien-do-lat] đặt các lát lên trục ngày, và [@tab:cac-lat] liệt kê nội dung từng lát cùng số yêu cầu chức năng mà kế hoạch gán cho lát đó.

![Dòng thời gian hiện thực từ 30/10/2026 đến 05/12/2026](../figures/w3/ch6-slice-timeline.svg){#fig:tien-do-lat}

Bảng: Các lát hiện thực và số yêu cầu chức năng theo kế hoạch {#tab:cac-lat}
| Lát | Nội dung | Số FR theo kế hoạch |
|---|---|---|
| S01 | Không gian, cư dân, quan hệ cư trú | 10 |
| S02 | Cấu hình có ngày hiệu lực, đề nghị cấu hình | 2 |
| S03 | Xe và thẻ | 5 |
| S04 | Thông báo và cảnh báo nhân viên | 9 |
| S05 | Chỉ số nước | 8 |
| S06 | Phát hành phí, lõi sổ cái thanh toán | 11 |
| S07 | Ghi thu và công nợ | 11 |
| S08 | Điều chỉnh, đảo, đính chính chỉ số, đóng sổ | 9 |
| S09 | Phản ánh và lệnh công việc | 10 |
| S10 | Sự cố khẩn | 5 |
| S11 | Bảo trì theo lịch | 9 |
| S12 | Đặt tiện ích | 9 |
| S13 | Báo cáo, nhật ký, nghiệm thu đợt 1 | 4 |
| S14 | QR ra vào và chốt bảo vệ | 9 |
| S15 | QR thiết bị | 3 |
| S16 | AI Gateway và A1 phân loại phản ánh | 6 |
| S17 | A2 hỏi đáp có trích dẫn | 5 |
| S18 | A3 bất thường chỉ số nước | 4 |
| S19 | OCR số đồng hồ (có điều kiện) | 3 |

Theo nhật ký tiến độ, các lát S01 đến S05 được ghi nhận ngày 05/11, S06, S07, S09, S10 và S12 ngày 06/11, S11 ngày 07/11. S08 (điều chỉnh và đóng sổ) làm ngày 10 đến 13/11, cùng khoảng với phần đầu của S14 và S16, còn S13 và S18 được ghi ngày 13/11. Sau đó kho mã không có commit nào từ 14/11 đến 30/11 (Phụ lục nhật ký), nên S15, S19, giao diện của S13 và các việc còn lại dồn vào đợt từ 01/12.

Ngoài các lát, nhóm làm thêm bốn việc có quyết định riêng. Web Push là kênh ngoài của FR-NTF-05 (D-135), mặc định tắt. Thanh toán QR qua VietQR và đối soát SePay (PAY-01) có thiết kế và mã webhook, nhưng cả hai môi trường chạy `PAYMENT_PROVIDER=mock` vì SePay Live bị hoãn (D-123). Đợt làm lại giao diện FE-UI-01 thay phần giao diện tạm của các lát đầu. Cuối cùng là các đợt sửa lỗi QA ngày 02 đến 05/12.

### Màn hình chính của hệ thống

Giao diện chia theo vai: mỗi vai đăng nhập vào một khung riêng với menu gồm các nhóm chức năng của vai đó, và hệ thống có 11 tài khoản mẫu trong dữ liệu tổng hợp. Cư dân dùng điện thoại, nhân viên và ban quản lý dùng máy tính để bàn, nên khung cư dân thu menu thành nút «Menu» còn khung nhân viên giữ thanh bên cố định. [@fig:man-hinh-bql] cho thấy thanh bên của ban quản lý, với các nhóm như Phí và thanh toán, Ra vào và an ninh, Báo cáo và giám sát.

![Màn hình công nợ của ban quản lý trên máy tính (dữ liệu tổng hợp, chưa có khoản nợ)](../../design/evidence/fe-ui-01/r2-bql-desktop-debts.png){#fig:man-hinh-bql}

Màn hình cư dân tối ưu cho khổ điện thoại 390 px. [@fig:man-hinh-cu-dan] là trang công nợ và biên nhận của một căn, nơi cư dân xem số còn nợ, số quá hạn, số dư có, và tạo mã thanh toán QR khi có kỳ cần trả. Cả hai ảnh chụp từ bản phát triển của đợt FE-UI-01 trên dữ liệu tổng hợp rỗng nợ, nên chỉ minh họa bố cục; ảnh chụp bản đóng băng trên staging là một hạng mục còn thiếu [[TODO: chụp lại màn hình trên staging sau đóng băng nếu cần]].

![Màn hình công nợ và biên nhận của cư dân trên điện thoại (dữ liệu tổng hợp)](../../design/evidence/fe-ui-01/r2-cudan-mobile-debts.png){#fig:man-hinh-cu-dan}

## Tích hợp liên tục và quản lý mã nguồn

### Pipeline CI

Mọi pull request phải qua workflow `ci` của GitHub Actions [@ref:gha], mà job `checks` là kiểm tra bắt buộc để hợp nhất vào `main`. Job chạy với PostgreSQL 17.10 làm dịch vụ và thời hạn 20 phút, qua các bước nêu ở [@fig:ci-pipeline]. Các bước gồm cài phụ thuộc, lint, kiểm kiểu, kiểm định dạng, `deps:check`, build, chạy migration hai lần để so lược đồ, nạp dữ liệu tổng hợp hai lần, kiểm tệp sinh, chạy bộ test, bộ kiểm quyền NT-A, các test module sau khi đặt lại cơ sở dữ liệu, và cuối cùng là `check.ps1` (lint tài liệu, nhật ký quyết định, quét bí mật).

![Pipeline CI/CD: từ pull request đến deploy thủ công](../figures/w3/ch6-ci-pipeline.svg){#fig:ci-pipeline}

Một số kiểm tra nhắm vào lỗi đã từng xảy ra. Chạy migration hai lần và so lược đồ bắt migration không lặp lại được; migration lần hai không được áp thêm gì bắt migration không lũy đẳng; `db:types:check` và `openapi:check` bắt tệp sinh lệch. Bước `deps:check` bắt module đọc bảng của nhau. Workflow `images` chạy riêng khi pull request đụng Dockerfile hoặc thư mục `ops`, dựng bốn image đích và chạy script kiểm khói.

Kiểm thử trình duyệt tách ra khỏi cổng pull request. Workflow `e2e` (Playwright [@ref:playwright], Chromium, 13 tệp spec) chỉ chạy khi có đẩy vào `main` hoặc khi chạy tay, vì nó cần trình duyệt và một cơ sở dữ liệu riêng (D-137). Phiên làm việc của nhóm không chạy bộ test cục bộ; kết quả của job `checks` trên GitHub là bằng chứng chạy test duy nhất, nên kết quả đó cũng là căn cứ để hợp nhất. Mọi action trong workflow được ghim theo SHA của commit và token của workflow chỉ có quyền đọc nội dung.

### Quản lý nhánh, review và đồng bộ với main

Nhánh `main` được bảo vệ: không đẩy thẳng, không force push, chỉ hợp nhất khi `checks` xanh. Mỗi việc nằm trên nhánh `claude/<chủ đề>` hoặc `codex/<chủ đề>` trong một worktree riêng, và một module chỉ có một người sở hữu tại một thời điểm. Đến ngày 05/12/2026, kho có 251 pull request đã hợp nhất, nhiều nhất vào các ngày 30 đến 31/10 (84 PR), tuần đầu tháng 11 và đợt từ 01/12.

Hợp nhất song song sinh ra xung đột ở các tệp sinh và tên migration. Nhóm gặp ba lần va chạm tên migration do dùng mốc thời gian làm tròn, nên từ D-138 tên migration phải là giờ UTC thật lúc tạo, và lệnh `npm run sync:main -- --push` tự hợp nhất `main`, lấy tệp sinh của `main`, đổi tên migration đứng trước migration mới nhất của `main`, sinh lại tệp sinh rồi đẩy nhánh. Các registry dùng chung như router, menu theo vai và danh sách quyền chỉ thêm dòng ở cuối. Điều phối viên hợp nhất từng pull request một và báo các chủ nhánh còn lại chạy `sync:main`.

Review chéo áp dụng theo mức rủi ro. Từ D-137, mô hình Opus chỉ review thay đổi về xác thực, Policy và tiền (PAY, FEE); các pull request khác do phiên khác hoặc Codex review và tác giả trả lời từng phát hiện. Điều kiện hợp nhất là CI xanh trên head và không còn phát hiện mức Cao nào mở (D-110, D-137).

## Triển khai trực tuyến

### Topology và môi trường

Hệ thống chạy trên một VPS Ubuntu 24.04 (2 vCPU, 4 GB) đặt sau Cloudflare, như [@fig:topology] thể hiện. Cloudflare làm DNS qua proxy với chế độ SSL Full (strict) [@ref:cf-strict] và buộc HTTPS. Trên VPS, Caddy [@ref:caddy] ở lớp ngoài (`edge`) là thành phần duy nhất mở cổng 443, dùng Origin Certificate và chỉ nhận các dải IP của Cloudflare, còn tường lửa `ufw` kèm quy tắc `DOCKER-USER` chặn lối vào khác. SSH chỉ dùng khóa, cấm đăng nhập root và dùng người dùng `sadeploy`.

![Topology triển khai: Cloudflare, VPS và hai dự án Compose staging, prod](../figures/w3/ch6-topology.svg){#fig:topology}

Staging và prod là hai dự án Docker Compose [@ref:compose] độc lập (`sa-staging`, `sa-prod`). Mỗi dự án có ba dịch vụ: `web` (Caddy nội bộ phục vụ SPA và chuyển `/api` sang API), `api` (NestJS) và `db` (PostgreSQL với cơ sở dữ liệu và volume tệp riêng). Mỗi môi trường có mạng `edge` riêng nên staging không gọi thẳng được prod. Cả hai môi trường chạy cùng một image theo tag `sha-<12 ký tự đầu của commit>`, nên thứ được kiểm ở staging chính là thứ được đưa lên prod.

Việc phục vụ trên một origin giúp bỏ cấu hình CORS. Kiểm thử online ngày 05/12 xác nhận cả hai môi trường trả các header bảo mật HSTS, CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy và Permissions-Policy, và địa chỉ HTTP thường được chuyển hướng 301 sang HTTPS. Địa chỉ `/api/v1/openapi.json` trả 404 trên môi trường online, nên mô tả API không công khai.

### Quy trình deploy và rollback

Deploy là thao tác thủ công qua workflow `deploy` (`workflow_dispatch`), không có tự động lên prod (D-116, D-141). Do kho riêng không có người duyệt bắt buộc, việc phê duyệt prod được thay bằng thao tác nhập tay chuỗi `prod <tag>` và kiểm tra commit của tag nằm trên `main`. Quy trình trong [@fig:deploy-flow] có hai phần: năm bước chạy lần đầu cho mỗi môi trường (dựng image, `prepare`, `edge`, `seed`, `deploy`) và vòng lặp deploy thường lệ.

![Quy trình deploy, rollback và cổng D-098](../figures/w3/ch6-deploy-flow.svg){#fig:deploy-flow}

Ở vòng thường lệ, workflow tự sao lưu ngay trước khi đổi bản, chạy `migrate` trước khi bật bản mới, rồi `up --wait` cho tới khi `api` và `web` báo khỏe. Nếu một bước lỗi, bản đang chạy được giữ nguyên. Tag mỗi lần deploy ghi vào `/srv/sa/state/<env>.history`, và lệnh `rollback` đưa `api` và `web` về một tag đã từng chạy. Rollback không lùi migration, nên migration phải theo hướng mở rộng trước, thu hẹp sau để bản cũ vẫn chạy được trên lược đồ mới.

Dữ liệu seed trực tuyến chỉ nhập một lần bằng image `seed` riêng, tạo 11 tài khoản mẫu, và cờ xác nhận phải khớp với host. Deploy prod còn qua cổng D-098: timer sao lưu phải đang bật, bản sao lưu mới nhất không quá 26 giờ và đúng `sha256`, và biên bản khôi phục thử gần nhất phải đạt. Ngày 05/12/2026 hai môi trường cùng chạy `sha-170cdd6a04b1`, và thẻ để quay lui là `sha-abb37de78d46`.

### Sao lưu và khôi phục

Mục tiêu khôi phục là RPO 24 giờ và RTO 4 giờ (D-098, NFR-12). Timer `sa-backup@<env>` chạy lúc 02:30 hằng ngày: `pg_dump -Fc` bằng vai `sa_backup`, nén thư mục tệp, ghi `SHA256SUMS` và giữ 7 bản theo ngày. Script `restore-check.sh` khôi phục bản mới nhất vào một cơ sở dữ liệu tạm, đối chiếu `sha256`, số bảng, số dòng, số migration và số tệp, rồi xóa cơ sở dữ liệu tạm.

Biên bản diễn tập ngày 01/12/2026 trên máy phát triển cho thấy bản sao 525,9 KB khôi phục đạt với 76 bảng, 478 dòng, sai 0, và khôi phục vào stack mới mất 82 giây. Lần chạy đầu của khôi phục thật không đạt vì ảnh trả 502, nhóm sửa `restore.sh` rồi chạy lại đạt. Lần cố ý đổi một byte trong `db.dump` bị `restore-check.sh` từ chối ngay ở bước kiểm `sha256`. Trên VPS, trạng thái ghi nhận là khôi phục thử prod đạt hai lần, còn chưa có ghi nhận kéo bản sao lưu ra ngoài VPS [[TODO: số liệu thời gian khôi phục trên VPS, nếu nhóm có biên bản]].

## Tiểu kết

Chương này cho thấy hệ thống được hiện thực theo đúng bộ công nghệ đã duyệt: một kho mã, 12 module nghiệp vụ, một cơ sở dữ liệu, 21 lát qua pull request có CI chặn, và hai môi trường cùng chạy một image trên một VPS. Hai điểm chưa trọn vẹn cần nói rõ, là thanh toán đang ở chế độ mô phỏng và rollback trên VPS chưa có ghi nhận chạy thật. Chương 7 sẽ đối chiếu mức hiện thực này với yêu cầu bằng bảng FR sang test, bộ kiểm thử trình duyệt, kiểm thử online và các phép đo AI.
