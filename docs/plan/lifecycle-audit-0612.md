# Rà soát vòng đời cư dân và dữ liệu xuyên vai trò (06/12/2026)

Bản gốc: rà soát đọc code ở main `d81989d` (phiên coordinator). Phiên `claude/lifecycle-flow` sửa theo
D-177 (quyết định người dùng 06/12). Nhãn trạng thái từng mục ở §0; nội dung rà soát gốc giữ nguyên ở §1–§3.

## 0. Trạng thái sửa

| Mục | Trạng thái | Ở đâu |
|---|---|---|
| LC-01 Cấp tài khoản từ dòng cư trú | ĐÃ SỬA (#304, đã merge; opus: 0 High, M/L đã sửa trừ L5) | `POST /residencies/{id}/account`, quyền `account.provision_resident` (BQL_HEAD theo tòa), nút ở `/res` |
| LC-02 Phiên không cập nhật khi cư trú đổi | ĐÃ SỬA (#301, đã merge) | `session.tsx` đọc lại `/auth/me` khi focus và mỗi 60 s, chỉ đổi state khi khác; `AppShell` cập nhật `hasCurrentResidency` theo vai trò cư dân; `/auth/me` thêm `awaiting_residency`, trang chủ hiện "Hồ sơ đang chờ BQL duyệt" |
| LC-03 BQL làm mà cư dân không biết | ĐÃ SỬA (#301, đã merge) | Cư trú, xe, chuyển đồ, đặt tiện ích đã có trên main (D-171, `794413e`); ghi thu thủ công ở #293. PR 1 thêm thẻ: sự kiện `CardChanged` (cấp, khóa, báo mất) → thông báo `card_change`, không số thẻ |
| LC-04 `unit.occupancy_status` sửa tay | ĐÃ SỬA (#301, đã merge) | `ResidencyService.syncOccupancy` chạy trong giao dịch duyệt và `markEnded`: còn quan hệ `active` thì `occupied`, hết thì `vacant`; `renovating` không bị ghi đè |
| LC-05 Kết thúc cư trú bỏ qua công nợ | ĐÃ SỬA, chờ merge (#307; opus: High DEMO-07 và Medium cửa sổ đã sửa, Medium phân bổ tiền để người dùng quyết) | `end` trả 422 `DEBT_OUTSTANDING` kèm số nợ nếu thiếu `debt_reason`; cư dân chỉ thấy kỳ trùng các quan hệ của mình (`/receivables`, `/units/{id}/credit`, `/receipts`) |
| LC-06 Đổi vai trò, trang cũ vẫn mở | ĐÃ SỬA (#301, đã merge) | Bộ chọn vai trò ở sidebar `navigate('/')` |
| LC-07 Shell không hiện tài khoản | ĐÃ SỬA (#301, đã merge) | Sidebar hiện "Đăng nhập: <login_id>" dưới nhãn vai trò |
| LC-08 Khóa cổng không gắn tài khoản | ĐÃ SỬA (#301, đã merge) | Khóa `sa.gate.chosen.<user id>` |
| LC-09 Thông báo chốt người nhận lúc phát | GIỮ (thiết kế, brief S04 Q1) | Nợ vẫn hiện ở `/my-fees`; không đổi |
| LC-10 Không có luồng cư dân tự đăng ký | GIỮ (D-177 mục 3) | Đăng ký tại quầy; xem §Luồng chuẩn. Ghi chú: sau khi có tài khoản, cư dân tự khai báo thành viên hộ ở `/household` (D-171) |
| LC-11 BQL_HEAD tự tạo thì không ai duyệt | GHI CHÚ DEMO | §Luồng chuẩn bước 2: CSKH (Hành chính) tạo, Trưởng/phó BQL duyệt; tòa chỉ có một BQL thì không để BQL tự lập |

## Luồng chuẩn (đăng ký tại quầy → chuyển đi), dùng cho kịch bản demo

Vai trò: **CSKH** = Hành chính/CSKH (`ADMIN_CSKH`), **BQL** = Trưởng/phó BQL (`BQL_HEAD`), **KT** = Kế toán.
Mỗi bước: ai, màn nào, kết quả, bước tiếp.

1. **Tiếp nhận hồ sơ giấy** — CSKH, *Hồ sơ căn và cư trú* (`/res`) → "Thêm người": họ tên, điện thoại, email
   (không nhập CCCD, D-022). Kết quả: có hồ sơ người. Tiếp: bước 2.
2. **Lập quan hệ cư trú** — CSKH, `/res` → chọn căn → "Thêm quan hệ": chủ hộ / người thuê / người ở cùng,
   ngày bắt đầu (và kết thúc nếu thuê). Kết quả: dòng `Chờ duyệt`; BQL nhận thông báo "Có quan hệ cư trú chờ
   duyệt". Người lập không tự duyệt được (D-072), nên **BQL không tự lập rồi tự duyệt** (LC-11).
3. **Duyệt** — BQL, `/res` mục chờ duyệt → "Duyệt" (hoặc "Từ chối" kèm lý do). Kết quả: quan hệ `Đang hiệu
   lực`, căn chuyển `Đang ở` (LC-04); CSKH nhận thông báo kết quả. Tiếp: bước 4.
4. **Cấp tài khoản** — BQL của tòa, `/res` → dòng cư trú đang hiệu lực → "Cấp tài khoản" (LC-01, PR 2).
   Kết quả: tên đăng nhập + mật khẩu tạm hiện **một lần**; BQL đưa cho cư dân tại quầy. Người đã có tài khoản
   thì nút báo "đã có tài khoản" (chặn cấp trùng).
5. **Đăng nhập lần đầu** — Cư dân, `/login` → bị buộc đổi mật khẩu (CR-004) → trang chủ cư dân. Nếu quan hệ
   còn chờ duyệt hoặc chưa tới ngày bắt đầu: trang chủ báo "Hồ sơ đang chờ BQL duyệt" và tự chuyển khi hiệu
   lực (LC-02), không cần đăng nhập lại.
6. **Dùng hệ thống** — Cư dân: *Thông báo phí của tôi* (`/my-fees`, nợ và thanh toán QR), *Phản ánh*
   (`/tickets`), *Xe và thẻ* (`/vehicles`: đăng ký xe → CSKH/BQL duyệt → thông báo; thẻ cấp/khóa/mất →
   thông báo), *Khai báo cư trú hộ* (`/household`), *Đặt tiện ích*, *Chuyển đồ, thi công*. Mọi quyết định của
   BQL đến chuông thông báo; trang tự cập nhật khi quay lại tab.
7. **Chuyển đi** — BQL, `/res` → dòng cư trú → "Kết thúc": ngày kết thúc (quá khứ cần lý do hồi tố). Màn hình
   hiện số nợ còn lại của căn; còn nợ thì phải nhập lý do mới kết thúc được, nợ vẫn thuộc căn (LC-05, PR 3).
   Kết quả: tới hết ngày kết thúc quyền cư dân dừng (00:00 hôm sau); xe chuyển `Ngừng`, xe chờ duyệt bị từ
   chối, thẻ `Hết hiệu lực`, mã QR và đặt tiện ích bị hủy; căn trở về `Trống` nếu không còn ai (LC-04).
   Tài khoản không bị xóa: đăng nhập lại thấy "Chưa có vai trò" (tài khoản giữ cho lần ở sau).
8. **Người ở sau** — lặp lại bước 1–5 cho người mới; cư dân mới chỉ thấy công nợ các kỳ trùng với thời gian
   mình ở (LC-05, PR 3).

Đổi tài khoản khi demo: đăng xuất rồi đăng nhập tài khoản khác trên cùng tab; sidebar hiện "Đăng nhập: …"
(LC-07), toàn bộ trang remount theo `key={user.id}`, khóa cổng bảo vệ theo từng tài khoản (LC-08).

---


## 1. Các bước chạy thông suốt (đã xác minh trong code)

- Tạo người: ADMIN_CSKH/BQL_HEAD có `person.write` (grants.ts:133) -> POST /persons (people.controller.ts:78). UI ở ResidencyPage.tsx:189-190.
- Tạo quan hệ cư trú (owner/tenant/cohabitant) trạng thái `pending` kèm yêu cầu duyệt (residency.service.ts:145-239). Duyệt hoặc từ chối chỉ BQL_HEAD (grants.ts:140,143). Người lập khác người duyệt, luôn bật (residency.service.ts:336). UI có approve/reject/end (ResidencyPage.tsx:210-223).
- Quyền cư dân lấy từ `residency` đang hiệu lực, tính lại ở mỗi request (actor.loader.ts, auth.service.ts:331-366). Kết thúc cư trú có hiệu lực ngay ở API.
- Kết thúc cư trú (residency-end.service.ts:74-162, markEnded 226-249) phát `ResidencyEnded`. Các handler: xe và thẻ (res/vehicle/residency-ended.handler.ts), pass QR, tiện ích (amn), push. Xe active thành `ended`, xe pending thành `rejected`, thẻ thành `expired`.
- Đăng nhập, đổi mật khẩu bắt buộc lần đầu (CR-004), đăng xuất thu hồi phiên và push. Login lại thu hồi phiên cũ (auth.service.ts:167-168).
- Thanh toán QR cổng: gateway.service.ts:788 gửi thông báo trong cùng giao dịch. Cư dân đọc nợ và biên nhận theo căn (MyDebtPage.tsx).
- Phiếu phản ánh: chuyển trạng thái có push cho người báo (ticket.service.ts:1110) và thông báo (ticket.service.ts:1193).
- Chống dữ liệu cũ khi đổi tài khoản:
  - Mọi route và AppShell đều có `key={user.id}` (App.tsx:51-200), nên đổi tài khoản thì remount toàn bộ cây trang.
  - Service worker bỏ qua `/api` và `/files` (worker.js:84-90), chỉ cache asset build.
  - `/auth/me` có `no-store` (auth.controller.ts:126).
  - Không thấy `localStorage` hay cache cấp module chứa dữ liệu nghiệp vụ. Chỉ có cờ ẩn gợi ý cài PWA (install-hint.ts) và khóa chọn cổng bảo vệ (GateScanPage.tsx:57-66).

## 2. Phát hiện

### LC-01 [Cao] Không có nối tiếp từ "cư trú đã duyệt" sang "tài khoản cư dân"
- Bước: sau khi BQL duyệt cư trú.
- Bằng chứng:
  - Tạo tài khoản chỉ có `account.manage`, vai trò SYSADMIN (grants.ts:26; admin.service.ts:217-260).
  - Form nhập tay "Mã cá nhân" dạng số (AccountAdminPage.tsx:139-148).
  - SYSADMIN không có `person.read` (grants.ts:130-133), nên không tra được tên hay mã người.
  - Tài khoản mới mang mật khẩu ngẫu nhiên không ai biết. Phải bấm "Đặt lại mật khẩu" để lấy mật khẩu tạm (admin.service.ts:222, 278-313; thông báo ở AccountAdminPage.tsx:107).
  - Người duyệt cư trú (BQL_HEAD) và người tạo người (CSKH) đều không tạo được tài khoản.
  - `account.create` không kiểm tra người đó có cư trú nào, và không có luồng "mời cư dân".
- Người dùng gặp: CSKH phải gửi mã cá nhân qua kênh ngoài cho SYSADMIN. SYSADMIN gõ mã, tạo tài khoản, đặt lại mật khẩu, rồi chuyển mật khẩu tạm ngoài hệ thống. Với BQL thật đây là điểm gãy chính của vòng đời.
- Sửa đề xuất: thêm "Cấp tài khoản" ngay trên dòng cư trú `active` trong ResidencyPage.tsx. Cần hành động mới `account.provision_resident` cho BQL_HEAD/CSKH, scope tòa nhà, chỉ cho người có cư trú trong tòa đó. Trả mật khẩu tạm một lần. Đây là thay đổi quyền, nên ASK.
  - Phương án nhẹ: ở AccountAdminPage thêm ô tìm người. Việc này cần `person.read_min` cho SYSADMIN, cũng thuộc ASK.

### LC-02 [Vừa] Phiên đang mở không cập nhật khi cư trú đổi, cần F5 hoặc đăng nhập lại
- Bằng chứng: `user` chỉ nạp `/auth/me` khi mount hoặc khi gặp 403 yêu cầu đổi mật khẩu (session.tsx:45-70). Không có làm mới theo focus hay theo chu kỳ. `ResidentArea` có làm mới 60 giây và theo focus (HistoryPage.tsx:~75-90), nhưng chỉ render khi role = RESIDENT (RoleShell.tsx:39-49).
- Người dùng gặp:
  - Cư dân đăng nhập khi cư trú còn `pending` thấy "Chưa có vai trò được hỗ trợ" (RoleShell.tsx:37,52-55). Màn hình không nói đang chờ duyệt. Sau khi duyệt, màn hình vẫn như cũ cho tới khi tải lại.
  - Cư dân bị kết thúc cư trú giữa phiên vẫn thấy menu và `unit_id` cũ. Các lệnh gọi API trả 403 (AppShell.tsx:222-223 giữ `hasCurrentResidency` ban đầu).
- Sửa đề xuất: trong session.tsx gọi `reload` nhẹ (không bật `loading`) khi sự kiện `focus` và mỗi 60 giây. Với người chưa có vai trò, hiển thị trạng thái cư trú `pending` bằng `/me/history`.

### LC-03 [Vừa] Hành động của BQL không báo cho cư dân
- Bằng chứng: các nơi gọi `announce`, `raiseStaffAlert`, `pushTicketUpdate` chỉ nằm ở amn, fee, pay, tkt, mnt, ai. Không có ở residency.service.ts, vehicle.service.ts, card.service.ts, move-request.service.ts.
- Người dùng gặp: duyệt hay từ chối cư trú, duyệt hay từ chối xe, cấp thẻ, duyệt chuyển đồ đều chỉ hiện khi cư dân tự mở trang. Ghi thu thủ công của kế toán (payment.service.ts) không tạo thông báo, khác với cổng QR có thông báo (gateway.service.ts:788).
- Sửa đề xuất: gọi `NotificationPort.announce` phạm vi căn trong các service trên, nội dung chung chung, không PII (D-022).

### LC-04 [Vừa] `unit.occupancy_status` chỉ sửa tay, không theo cư trú
- Bằng chứng: chỉ `space.service.ts:42` (EDITABLE) và form ResidencyPage.tsx:589 ghi trường này. `unit.reader.ts:10,42` chỉ đọc và không có chỗ nào dùng giá trị. Duyệt cư trú (residency.service.ts:355-361) và kết thúc cư trú (residency-end.service.ts:226-249) không cập nhật.
- Người dùng gặp: căn đang có cư dân vẫn có thể hiện "Trống", và ngược lại. Báo cáo hay lọc theo trạng thái sẽ sai.
- Sửa đề xuất: tính trạng thái từ `residency` (có hiệu lực hay không) khi đọc, hoặc cập nhật trong cùng giao dịch ở `decide` và `markEnded`, trừ `renovating` do tay.

### LC-05 [Vừa] Kết thúc cư trú không kiểm tra hay xử lý công nợ
- Bằng chứng: `ResidencyEndService.end` (residency-end.service.ts:101-143) không đọc công nợ. Không có handler `ResidencyEnded` nào ở pay hay fee (danh sách handler ở mục 1). Nợ gắn theo căn (debt.service.ts:62).
- Người dùng gặp:
  - Người chuyển đi mất quyền xem nợ và biên nhận (đúng với RS-23), nhưng nợ không có người chịu trách nhiệm. Không có bước chốt khi rời đi.
  - Người ở sau có thể thấy nợ cũ của căn, cần kiểm online (debt.service.ts:62, `receivable.read_own` theo căn, chưa đọc bộ lọc theo `valid_from`).
- Sửa đề xuất: cảnh báo hiển thị nợ còn lại khi bấm "Kết thúc" trong ResidencyPage. Cân nhắc lọc nợ cư dân theo `valid_from` của họ. Cần ASK vì là luật nghiệp vụ chưa xác minh.

### LC-06 [Thấp] Vai trò đang chọn chỉ là hiển thị, trang không phản ứng
- Bằng chứng: `onChange` chỉ `setSelected` (AppShell.tsx:287-290). `Screen` (pay-common.tsx:311-313) và nhiều trang kiểm quyền theo mọi vai trò của `user`. Menu mới lấy theo vai trò đang chọn (AppShell.tsx:245).
- Người dùng gặp: tài khoản có nhiều vai trò đổi vai trò khi đang ở `/my-fees` hay `/debts` vẫn thấy nguyên trang cũ, không tự về trang chủ. Máy chủ vẫn xét hợp của các vai trò (U1/D-100), nên có thể lẫn dữ liệu vai trò này với vai trò kia.
- Sửa đề xuất: khi đổi vai trò thì `navigate('/')`, hoặc gắn `key={role.code}` cho `Outlet`.
- Không có bộ chọn tòa nhà toàn cục. Từng trang tự có bộ lọc tòa, đây là thiết kế, không phải lỗi.

### LC-07 [Thấp] Shell không hiện tài khoản đang đăng nhập
- Bằng chứng: AppShell.tsx:258-263 chỉ hiện nhãn vai trò. `login_id` chỉ hiện ở ChangePasswordPage.tsx:78-83 và trang quản trị tài khoản.
- Người dùng gặp: khi chuyển đổi tài khoản khó biết đang là ai, nhất là khi demo nhiều tài khoản.
- Sửa đề xuất: thêm `user.login_id` dưới nhãn vai trò trong AppShell.tsx.

### LC-08 [Thấp] Khóa cổng bảo vệ lưu trong sessionStorage không gắn tài khoản
- Bằng chứng: GateScanPage.tsx:57-66 (`sa.gate.chosen`).
- Người dùng gặp: bảo vệ B đăng nhập cùng tab sau bảo vệ A thấy cổng A đã chọn sẵn. Không có dữ liệu nhạy cảm, nhưng có thể quét nhầm cổng.
- Sửa đề xuất: xóa khóa trong `logout` hoặc gắn user id vào khóa.

### LC-09 [Thấp] Thông báo chốt danh sách người nhận lúc phát
- Bằng chứng: `NotificationPort.announce` ghi chú "snapshots the recipients" (notification.port.ts, chú thích của `announce`).
- Người dùng gặp: cư dân được duyệt sau khi thông báo phí phát hành sẽ không có thông báo đó trong hộp thư. Nợ vẫn hiện ở `/my-debts`. Có thể là thiết kế (brief S04 Q1).

### LC-10 [Thấp, ghi nhận phạm vi] Không có CCCD, không có luồng cư dân tự yêu cầu
- Bằng chứng:
  - `CreatePersonDto` chỉ có tên, điện thoại, email (people.dto.ts:101-121). Không có trường hay tệp CCCD (phù hợp D-022, dữ liệu tổng hợp).
  - `MOVE_KINDS = move | construction` (qr.dto.ts:154) chỉ là phiếu ra vào cổng để chuyển đồ, không phải nhập cư hay rời đi.
  - Cư dân không tự gửi được yêu cầu đăng ký cư trú hay chuyển đi. Chỉ BQL (`residency.create`, grants.ts:141) tạo.
- Người dùng gặp: câu hỏi "ai tạo gì" đã rõ trong code, nhưng quy trình thực tế "hồ sơ giấy BQL nhập" cần nêu rõ trong tài liệu demo.

### LC-11 [Thấp] BQL_HEAD vừa tạo vừa duyệt bị chặn bởi SoD
- Bằng chứng: BQL_HEAD có `residency.create` và `residency.approve` (grants.ts:140-141), nhưng bị chặn tự duyệt (residency.service.ts:336).
- Người dùng gặp: tòa chỉ có một Trưởng/phó BQL thì chỉ CSKH tạo, BQL duyệt. Nếu BQL tạo thì không ai duyệt được. Chỉ cần ghi trong hướng dẫn.

### Không phải lỗi (đã kiểm)
Menu và API của PAY_ROUTES khớp quyền: `/payments` cần `payment.record`, `/payment-exceptions` cần `payment.record`, `/payment-gateway` cần `config.system`, `/debts` cần `receivable.read`. Chưa thấy menu hiện mà API 403 ở các mục đã đối chiếu. Chưa đối chiếu hết các trang khác.

## 3. Chưa kiểm (không tới được trong lượt này)
- Đối chiếu menu và API cho toàn bộ trang ngoài PAY (tickets, mnt, incidents, meters, anomalies, amenities, reports, audit-logs).
- Luồng đo chỉ số nước sang lập thông báo phí (mtr -> fee), job phát hành, và tính phí xe theo cư trú.
- Chi tiết webhook SePay: khớp mã, ghi thu, xóa nợ, biên nhận (chỉ xác nhận có thông báo và API đọc biên nhận).
- Phiếu phản ánh: CSKH -> kỹ thuật -> đóng, và hiển thị cho cư dân.
- `debt.service.ts` có lọc nợ theo thời gian cư trú hay không (LC-05).
- Gate tại `qr/residency-ended.handler.ts` và `amn/residency-ended.handler.ts` (chỉ xác nhận tồn tại).
- Hành vi online: service worker thật trên VPS, cookie phiên khi đổi tài khoản trên cùng trình duyệt.
