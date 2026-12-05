# QA e2e DEMO 03/12: phát hiện

Truy vết: success-criteria §3 (DEMO-01…08), spec `e2e/demo/demo-0N.spec.ts`. Mức "Chặn" = bước demo không làm được qua
giao diện. Dữ liệu tổng hợp (D-022). Cập nhật 01/12/2026, trên `main` chưa có PR #195 (QR S14-4/S15-1).

## Lỗi chặn demo

- **Đã sửa ở #199:** QA-11 (cư dân mới không có menu), QA-02 (bước tùy chọn "BQT duyệt").
- **Đã xử lý ở #195:** QA-16 (quét QR thiết bị; `demo-03.spec.ts` đã thêm bước quét, mã do BQL cấp), QA-28
  (nhập bù tại chốt).
- **Chuẩn bị trước buổi demo:** QA-19 (đã sửa seed; trước đó tài khoản `doimatkhau` có thể nhận
  việc bảo trì), QA-30 (nạp tài liệu FAQ), QA-31 (tạo tiện ích), QA-12 (tra mã tài khoản Kỹ thuật).

## Bảng phát hiện

| ID | DEMO | Mức độ | Tái hiện | Tệp liên quan | Trạng thái |
|---|---|---|---|---|---|
| QA-01 | 01 | Thấp | `sysadmin` mở "Chỉ số nước": `GET /billing-periods` trả 403, ô kỳ trống và báo lỗi, dù vai này là người "Mở kỳ" (QT-03). Chưa đổi quyền. | `apps/api/src/modules/mtr/period.service.ts`, `apps/web/src/features/meter/MeterPage.tsx` | Đã sửa (02/12, không cấp quyền): web chỉ gọi API mà vai có grant; `sysadmin` thấy thông báo không có quyền xem kỳ/chỉ số, vẫn mở được kỳ (test web; e2e chưa chạy) |
| QA-02 | 01 | Chặn (bước tùy chọn "BQT duyệt") | `bqt` mở "Thông báo phí": báo không có quyền, ô kỳ và tòa trống, không mở được lô nào dù `GET /fee-batches/{id}` đọc được. Khi bật duyệt BQT, không bấm được "Ban quản trị duyệt". | `apps/web/src/features/fee/FeeBatchPage.tsx`; quyền đọc kỳ/tòa của `BQT_REP` | Đã sửa ở #199 (FE, không đổi quyền; BQT thấy mã kỳ/tòa dạng số) |
| QA-03 | 01 | Cao | Vai toàn dự án (`ketoan`) mở "Chỉ số nước": chỉ tải 100/122 đồng hồ và 100 chỉ số mỗi kỳ; không chọn được cuối tòa B, nhãn hiện `#id`. | `apps/web/src/features/meter/MeterPage.tsx` | Đã sửa (đi hết `next_cursor`) |
| QA-04 | 01 | Vừa | Lưu một chỉ số xong, ảnh cũ vẫn hiện như đã chọn; lần lưu tiếp báo "Vui lòng bổ sung ảnh". | `apps/web/src/features/meter/MeterPage.tsx` | Đã sửa (đặt lại ô ảnh) |
| QA-05 | 01 | Vừa | Màn lô phí hiện "Căn {mã số}" (ví dụ "Căn 1") thay cho mã căn. | `apps/web/src/features/fee/FeeBatchPage.tsx` | Đã sửa (mã căn, giữ mã số nếu vai không đọc được) |
| QA-06 | 01 | Thấp | "Thông báo phí của tôi" hiện "Kỳ {mã số}" thay cho tháng. | `apps/web/src/features/fee/ResidentFeePage.tsx` | Đã sửa: DTO thông báo phí thêm `period_month`, hiện MM/yyyy; không đổi quyền |
| QA-07 | 01 | Thấp | `bql` (không có quyền ghi chỉ số) thấy đồng hồ dạng `#id` ở danh sách chỉ số và hồ sơ thay đồng hồ cần duyệt. | `MeterPage.tsx`, `GET /meters` | Đã sửa phần hồ sơ thay đồng hồ (02/12, không cấp quyền): `GET /meter-replacements` trả thêm số seri và loại đồng hồ trong phạm vi sẵn có. Không sửa danh sách chỉ số: `bql` không có quyền đọc chỉ số, web hiện thông báo thay vì gọi API (e2e chưa chạy) |
| QA-08 | 01, 07 | Thấp | Hồ sơ cư trú: tạo quan hệ phải gõ "Mã cá nhân"; danh sách và hộp duyệt chỉ hiện `#người / #căn`. | `apps/web/src/features/res/ResidencyPage.tsx` | Đã sửa: tên và mã căn qua `GET /persons/{id}`, `GET /units`; tìm cá nhân theo họ tên bằng `GET /persons?q=` (quyền sẵn có của HC và BQL, không đổi quyền). "Người lập/duyệt" vẫn là mã tài khoản |
| QA-09 | mọi | Vừa | API thoát hẳn (`Unhandled 'error' event: Connection terminated unexpectedly`) khi kết nối PostgreSQL bị cắt (gặp lúc reset DB khi API đang chạy). Sản xuất: khởi động lại DB làm sập tiến trình API. | `apps/api` (pg client của job/scheduler) | Đã sửa: mọi kết nối của pool có bộ bắt lỗi suốt vòng đời (`platform/db/guard-pool.ts`; `pg-pool` gỡ bộ bắt lỗi khi cho mượn), log chỉ mã lỗi, pool tự mở kết nối mới; test `test/db/connection-loss.test.ts` |
| QA-10 | 01 | Thấp | "Chạy nhắc nợ" có lần chạy quá 10 giây (lần khác khoảng 2 giây); chưa rõ nguyên nhân. | `apps/api/src/modules/pay` (debt reminders) | Chưa sửa (theo dõi) |
| QA-11 | 07 (và mọi DEMO dùng cư dân mới) | Chặn | HC tạo cá nhân + quan hệ, BQL duyệt, QT tạo tài khoản và đặt lại mật khẩu; cư dân đăng nhập thấy "Chưa có vai trò được hỗ trợ": không có menu/màn cư dân (phí, xe, QR). API vẫn cho phép (quyền suy từ cư trú) nhưng `/auth/me` chỉ đọc `role_assignment`; QT không cấp được vai `RESIDENT` (422). Chỉ `cudan` của seed dùng được. Chiều ngược lại cần kiểm: `cudan` hết cư trú vẫn còn dòng vai nên vẫn thấy menu. | `apps/api/src/auth/auth.service.ts` (`me`), `apps/web/src/app/RoleShell.tsx` | Đã sửa ở #199 (`/auth/me` và tạo phản ánh theo cư trú) |
| QA-12 | 02 | Cao | CSKH phân công phải gõ "Mã tài khoản Kỹ thuật" dạng số và không có màn tra; mã chỉ thấy ở "Tài khoản và vai trò" của QT. | `features/tkt/TicketDetail.tsx`; cần API danh sách kỹ thuật | Đã sửa (D-140): chọn theo họ tên, `GET /tickets/{id}/assignees`; `demo-02` đổi bước chọn (e2e chưa chạy) |
| QA-13 | 02 | Vừa | Mở hồ sơ sự cố phải gõ mã số tòa; chỉ định người xác nhận phục hồi phải gõ mã số tài khoản. | `features/tkt/IncidentPage.tsx` | Đã sửa phần được duyệt (PR #207): tòa chọn theo tên (`GET /buildings`, grant `unit.read` sẵn có; Kỹ thuật/Bảo vệ thấy tòa được phân công dạng số); người xác nhận phục hồi chọn theo tên (`GET /incidents/{id}/confirmers`, người dùng duyệt 01/12, D-143). Còn lại: người phụ trách khác chính mình khi mở hồ sơ vẫn gõ mã (ngoài phạm vi được duyệt) |
| QA-14 | 02 | Thấp | Web không có thao tác liên kết ticket khẩn với hồ sơ sự cố hay thêm người ứng cứu, dù API có `/incidents/{id}/links` và `/responders`. | `features/tkt/IncidentPage.tsx` | Đã sửa: hồ sơ hiện người ứng cứu và ticket liên kết; thêm người ứng cứu (BQL; người mở hồ sơ kèm lý do) và liên kết ticket cùng tòa (BQL; người ứng cứu được phân công) bằng mã số. Còn lại: chưa chọn theo tên/danh sách (cần API mới, chưa được duyệt) |
| QA-15 | 02 | Thấp | CSKH mặc định lọc "Mới" nên ticket "Mở lại" không hiện; ô căn của cư dân hiện "Căn #id" (thấy khi đọc mã). | `features/tkt/TicketPage.tsx` | Đã sửa: CSKH mặc định "Chờ tiếp nhận" (Mới + Mở lại, `GET /tickets?intake=true`); ô căn của cư dân hiện mã căn |
| QA-16 | 03 | Chặn (chờ #195) | Không có bước quét QR thiết bị (không màn, không API) nên SC-201 chưa kiểm được. | `features/mnt`, `modules/mnt` | Đã xử lý ở #195 (demo-03 thêm bước quét; e2e đạt ở run 46588521564) |
| QA-17 | 03 | Cao (phải chuẩn bị trước) | Duyệt kế hoạch hiệu lực hôm nay sau lần chạy 00:05 thì cả ngày không sinh việc; không nút/API chạy lại. Theo mã (chưa chạy thử): hôm sau việc sinh với hạn hôm qua rồi bị gắn quá hạn lúc 00:15. Cách né: lập và duyệt trước một ngày, hiệu lực ngày mai. | `modules/mnt/mnt-jobs.service.ts` | Đã sửa (người dùng chọn "Sửa mã" 01/12, D-147): lượt duyệt cuối của bản hiệu lực hôm nay sinh việc và giao Kỹ thuật ngay, không bù ngày cũ, job chạy sau không tạo trùng |
| QA-18 | 03 | Cao | Không từ chối "sai ca": `shift` chỉ là nhãn, nộp checklist không kiểm ca. #195 đề xuất "đúng ca" = giờ ca. | `modules/mnt/task.service.ts` | Đã xử lý ở #195 (quét kiểm giờ ca; mã ca giới hạn sáng/chiều/đêm) |
| QA-19 | 03 | Cao | Việc bảo trì tự giao cho Kỹ thuật tòa A ít việc nhất, có thể là seed `doimatkhau` (bắt đổi mật khẩu): `kythuat.toa-a` không thấy việc, không có màn/API giao lại. Dễ gặp nếu diễn DEMO-02 trước. | `db/seed/data.mjs`, `modules/mnt/mnt-jobs.service.ts` | Đã sửa (người dùng đồng ý 01/12): seed `doimatkhau` thành Bảo vệ tòa B; bỏ bước giao lại việc trong `demo-03` (e2e chưa chạy) |
| QA-20 | 03 | Thấp | Kỹ thuật bấm "Phản ánh liên kết #id" sau checklist: "Không tìm thấy" (404). | `features/mnt/WorkOrderDetail.tsx` | Đã sửa (không đổi quyền): chỉ BQL trưởng và CSKH có liên kết, Kỹ thuật thấy số phản ánh dạng chữ; phản ánh đã giao mở từ danh sách phản ánh |
| QA-21 | 03 | Vừa | Gửi kế hoạch hoặc đề nghị thiết bị: form đóng, không báo gì. Kỹ thuật cũng không có danh sách trạng thái đề nghị của mình. | `features/mnt/MaintenancePage.tsx` | Đã sửa phần thông báo |
| QA-22 | 03 | Thấp | Gửi checklist không có xác nhận; báo cáo quá hạn hiện khóa thô "done". | `features/mnt/WorkOrderDetail.tsx`, `Approvals.tsx` | Đã sửa |
| QA-23 | 03 | Thấp | `authz.denied` chỉ ghi một dòng cho mỗi (tài khoản, thao tác, loại) trong 5 phút: diễn lại có thể không thấy dòng mới (theo thiết kế). | `apps/api/src/auth/policy` | Không sửa |
| QA-24 | 04 | Cao | Bảng duyệt chuyển đồ/thi công không hiện căn, cổng, nội dung (API trả `unit_id`, `gate_id`, `note`): người duyệt không biết duyệt cho ai. | `features/qr/MoveRequests.tsx` | Đã sửa (cột Căn, Cổng, Nội dung; API thêm `gate_name`) |
| QA-25 | 04 | Vừa | CSKH thấy nút "Thu hồi" nhưng chỉ `BQL_HEAD` có `access_pass.revoke` (kết luận từ mã, chưa bấm); tiêu đề trang vẫn là "QR khách và shipper". | `features/qr/AccessPassPage.tsx`, `auth/policy/grants.ts` | Đã sửa (nút theo quyền hiện có: căn của mình hoặc Trưởng BQL; tiêu đề nhân sự "QR ra vào trong tòa"; không đổi quyền; e2e chưa chạy) |
| QA-26 | 04 | Vừa | Yêu cầu chuyển đồ chỉ duyệt được, không có nút hay endpoint từ chối. | `features/qr/MoveRequests.tsx`, `modules/qr` | Đã sửa (người dùng chốt 01/12): `POST /move-requests/{id}/reject`, cùng vai và phạm vi tòa với duyệt, bắt buộc lý do, audit; e2e chưa phủ |
| QA-27 | 04 | Thấp | "Ghi nhận không cho vào" để ô lý do trống, ui-flows UI-03 nói điền sẵn lý do hệ thống. | `features/qr/GateScanPage.tsx` | Đã sửa: bước kiểm tra từ chối thì ô lý do điền sẵn nhãn lý do hệ thống, bảo vệ sửa được |
| QA-28 | 04 | Chặn (chờ #195) | Không có màn hay endpoint nhập bù tại chốt (`POST /gate/backfill`, FR-QR-10). | `modules/qr` | Đã xử lý ở #195 (`/gate/logs`; spec chưa phủ) |
| QA-29 | 04 | Thấp (lưu ý demo) | QR chuyển đồ "Cả ngày" chỉ quét được 07:00–18:00; quét giới hạn 30 lần/phút theo bảo vệ + cổng (D-109), tập nhiều lần liên tiếp sẽ gặp 429. | `modules/qr` | Theo thiết kế |
| QA-30 | 08 | Cao | Không có màn soạn/duyệt tài liệu FAQ và seed không có tài liệu: môi trường mới trợ lý không có gì để trích. Spec tạo và duyệt qua API. | `apps/web/src/features`, `db/seed`, `ai/kb/kb.controller.ts` | Đã nạp dữ liệu seed dev/CI (3 tài liệu đã duyệt, tòa A; câu hỏi mẫu ở `db/seed/demo-data.mjs`); đã có màn `/staff/faq-documents` (HC soạn tài liệu/phiên bản, gửi duyệt ngay khi lưu; BQL đọc rồi duyệt), staging/prod không cần gọi API (test web; chưa chạy với API thật). Còn lại do API: không có từ chối/ngừng hiệu lực, chủ nội dung hiện mã số tài khoản; `demo-08` vẫn tạo qua API |
| QA-31 | 05 | Cao | Không có màn tạo tiện ích/quy định và seed không có: môi trường mới không đặt được gì. Spec tạo qua API bằng `sysadmin`. | `features/amn`, `db/seed` | Đã sửa: màn "Cấu hình tiện ích" cho Quản trị hệ thống (thêm tiện ích, thêm quy định; quyền `amenity.configure` sẵn có). Quản trị không đọc `/buildings` nên nhập mã số tòa; seed dev/CI giữ nguyên |
| QA-32 | 08 | Vừa | Cờ A3 hiện mã số tòa/căn; Kỹ thuật không biết phải kiểm căn nào. | `features/anomaly/AnomalyPage.tsx` | Đã sửa (tên tòa, "Đồng hồ WM-…") |
| QA-33 | 08 | Vừa | (Đọc mã, chưa chạy) FAQ đòi mọi từ của câu hỏi nằm trong cùng một đoạn: hỏi khác chữ tài liệu sẽ bị từ chối. Khi demo hỏi sát chữ. | `ai/kb/retrieval.ts` | Đã sửa (ngưỡng PROPOSAL: tới 4 từ khóa cần đủ, dài hơn cần ≥ 3/4 trong một đoạn; bỏ thêm từ hỏi/đệm và hai cụm chung "cư dân", "ban quản lý"; chọn đoạn khớp nhiều nhất; câu trả lời vẫn là trích nguyên văn có nguồn; không đổi bộ chặn riêng tư RV-03). Hỏi không dấu hoặc đồng nghĩa vẫn bị từ chối |
| QA-34 | 05 | Vừa | BQL thấy "Tiện ích {id}", "Căn {id}"; đóng/mở chỉ liệt kê tiện ích đã có lượt đặt và không có trạng thái. `GET /amenities` chỉ cho cư dân. | `features/amn/MaintenanceSection.tsx`, `BookingList.tsx` | Đã sửa (người dùng chốt 01/12): quyền chỉ đọc `amenity.read` cho Trưởng BQL theo tòa; hiện tên, trạng thái, mã căn; CSKH vẫn thấy "Tiện ích {id}"; e2e chưa chạy |
| QA-35 | 05 | Thấp | Đặt trùng slot chỉ báo "Chọn khung giờ khác", không nói đã có người đặt; lượt đặt của cư dân hiện "Căn {id}". | `app/problems.tsx`, `modules/amn/booking.service.ts`, `BookingList.tsx` | Đã sửa: trùng/hết chỗ hiện câu theo ui-flows §6; ô chọn căn của cư dân hiện mã căn (danh sách lượt đặt đã có mã căn từ #211) |
| QA-36 | 04 | Vừa | (Đọc mã) Lệnh "Từ chối" ở chốt rơi vào "CHƯA RÕ" thì hộp lý do vẫn mở; sửa lý do rồi xác nhận sẽ gửi khóa Idempotency mới, trong khi lượt đầu có thể đã được ghi. | `features/qr/GateScanPage.tsx` (`send`) | Đã sửa (người dùng yêu cầu 01/12): hộp lý do đóng khi "CHƯA RÕ", chỉ còn "Thử lại" với đúng lý do và khóa cũ; có test web |
| QA-37 | 03 | Thấp | (Nit #195) `GET /work-orders/{id}` trả checklist trước khi quét QR thiết bị. | `modules/mnt` | Không sửa: người dùng quyết 01/12 giữ nguyên hiển thị checklist trước khi quét, không đổi mã |
| QA-38 | review #211 | Vừa | Cư dân đến sau của căn đọc được `note`, `reject_reason` của yêu cầu chuyển đồ và `guest_label` của QR khách thuộc hộ trước (QA2526-01). | `modules/qr` | Đã sửa (người dùng chọn A, 01/12): nhánh cư dân chỉ trả bản ghi tạo trong thời gian quan hệ của người gọi trên căn đó |
| QA-39 | 01 | Cao | «Công nợ» → «Báo cáo tuổi nợ», nhóm Căn, tòa A (60 căn nợ): «Tổng còn nợ» 36.641.750 ₫ khi mở, 7.547.750 ₫ sau «Tải thêm»; API (limit 100) và «Báo cáo vận hành» cho 44.189.500 ₫. API chỉ cộng trang đang trả, web lấy tổng của trang mới nhất. Sổ nợ không sai. | `modules/pay/debt.service.ts` (aging), `features/debt/DebtPage.tsx` | Chưa sửa (bấm thử 04/12) |
| QA-40 | 03 | Vừa | «QR thiết bị» → «Tạo hoặc thay QR» chỉ hiện hình, không hiện chuỗi mã, trong khi màn quét cho «Nhập chuỗi mã QR»: không có camera thì không lấy được chuỗi từ giao diện. | `features/mnt/AssetQrPanel.tsx` | Chưa sửa (bấm thử 04/12) |
| QA-41 | 01 | Thấp | Ghi thu trùng số tham chiếu: cảnh báo hiện chữ kỹ thuật «Gửi lại với khóa mới, confirm_duplicate và lý do…» (nút «Vẫn ghi» vẫn có). | `modules/pay` (thông điệp trùng) | Chưa sửa (bấm thử 04/12) |
| QA-42 | 04 | Thấp | QR chuyển đồ đã duyệt cho ngày mai, quét hôm nay: «Mã đã hết hạn» (thực ra chưa tới ngày hiệu lực). | `modules/qr` (kết quả quét) | Chưa sửa (bấm thử 04/12) |
| QA-43 | 02 | Thấp | Trang chủ cư dân trên DB seed hiện «gọi điện thoại trực (chưa cấu hình)». | `db` seed hoặc màn cấu hình (chưa xác định) | Chưa sửa (bấm thử 04/12) |
| QA-44 | 01, 03, 06, 07 | Thấp | Còn mã số/khóa thô: cột «Tòa / tầng» hiện `1 / 3` (tòa A), `2 / 1` (tòa B); «Ca morning» ở công việc bảo trì; «Căn mã 3» ở điều chỉnh; BQT thấy «mã kỳ 10 · mã tòa 1»; ngày ISO `2026-11-09` trong thông báo phí và nhắc nợ. | `features/res/ResidencyPage.tsx`, `features/mnt/WorkOrderDetail.tsx` (suy đoán phần còn lại) | Chưa sửa (bấm thử 04/12) |

## Phạm vi chưa phủ

- Cách chạy: mỗi spec chạy riêng hoặc theo cặp trên runner tạm (DB riêng). Chạy cả bộ đúng thứ tự trên một DB chỉ do
  workflow `e2e` kiểm (D-137).
- DEMO-01: BQT duyệt lô (cấu hình đang tắt, xem QA-02); cư dân mới khai báo không đăng nhập (QA-11); ghi chỉ số bằng OCR
  (S19) không nằm trong spec.
- DEMO-02: cảnh báo quá hạn (SC-110), "Duyệt phân công", chờ vật tư, tự đóng và mở lại sau khi đóng, tắt AI cục bộ,
  cảnh báo khẩn từ AI.
- DEMO-03: quét bằng camera, sai ca, sai thiết bị, người khác cùng tòa, bước BQT, cảnh báo quá hạn, biên bản nhà thầu, xem log từ
  chối trên UI.
- DEMO-04: QR hết hạn (SC-202), loại shipper và thi công, camera, hai tài khoản bảo vệ (dùng hai tab), duyệt chuyển đồ
  bằng trưởng BQL qua UI, SC-207.
- DEMO-05: Hành chính duyệt/từ chối, no-show, chế độ sức chứa, buffer, hạn hủy, quota tuần.
- DEMO-06: theo kịch bản đã viết; không kiểm thêm.
- DEMO-07: xe, thẻ, QR của người chuyển đi tạo qua API (QA-11); người mới chưa đăng nhập; phí xe vào thông báo (SC-115).
- DEMO-08: tạo/duyệt tài liệu, ghi chỉ số, khóa kỳ làm qua API; quy tắc `zero_streak`, `zscore`, `master_loss`, Kill
  Switch, màn tổng hợp BQT. Số đo SC-303/304 thuộc báo cáo đánh giá.
- Thiết bị thật (camera, PWA) không thuộc e2e.
