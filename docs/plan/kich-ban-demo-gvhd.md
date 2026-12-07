# Kịch bản demo chi tiết — trình bày GVHD (bản 07/12/2026, sau đổi hướng phân tích dữ liệu)

> **Cập nhật 07/12:** thêm **Bước 6b — Phân tích dữ liệu vận hành** (4 yêu cầu GVHD, CR-012) với chữ đúng như trên giao
> diện mới (#336, #339). Bản rút gọn 5–7 phút cho buổi gặp GVHD: Bước 0 (30 giây) → **Bước 6b** → 7.1 → 7.3.
> Bản đầy đủ khi bảo vệ: giữ thứ tự cũ, chèn 6b sau Bước 6. Chỉ demo sau khi đã reset + seed staging/prod (dữ liệu giả
> lập 24 kỳ) và đã chạy thử Bước 6b trên staging.

Hệ thống: **https://app.sa-chungcu.site** (môi trường prod, dữ liệu tổng hợp, không có dữ liệu cá nhân thật).
Tổng thời lượng: khoảng 25 phút (phần lõi 18 phút; các bước đánh dấu *(tùy chọn)* có thể bỏ khi thiếu giờ).

Cách đọc: mỗi bước có **Vai** (đăng nhập tài khoản nào), **Thao tác** (bấm gì) và **Lời nói** (câu thuyết trình, nói
trong lúc thao tác). Các bước đi theo một câu chuyện liền mạch: *có cư dân → cư dân dùng dịch vụ → nhân viên xử lý →
thu phí → AI hỗ trợ → giám sát*.

---

## A. Chuẩn bị (21h30 – 21h55, trước khi gọi thầy cô)

### A1. Tài khoản
Mật khẩu: mở `C:\Users\T&T\Documents\sa-seed-prod.env` bằng Notepad (dòng `SEED_PASSWORD_<VAI>=...`).

| Vai trong kịch bản | Tên đăng nhập | Dòng mật khẩu |
|---|---|---|
| Hành chính – CSKH | `cskh.demo@example.test` | `SEED_PASSWORD_CSKH` |
| Trưởng Ban quản lý (BQL) | `bql.demo@example.test` | `SEED_PASSWORD_BQL` |
| Cư dân căn A-0101 | `cudan.demo@example.test` | `SEED_PASSWORD_CUDAN` |
| Kỹ thuật tòa A | `kythuat.toa-a.demo@example.test` | `SEED_PASSWORD_KYTHUAT_TOA_A` |
| Bảo vệ tòa A | `baove.toa-a.demo@example.test` | `SEED_PASSWORD_BAOVE_TOA_A` |
| Kế toán | `ketoan.demo@example.test` | `SEED_PASSWORD_KETOAN` |
| Đại diện Ban quản trị (BQT) | `bqt.demo@example.test` | `SEED_PASSWORD_BQT` |
| Quản trị hệ thống | `sysadmin.demo@example.test` | `SEED_PASSWORD_SYSADMIN` |

### A2. Mở sẵn 4 cửa sổ (mỗi cửa sổ giữ một phiên đăng nhập riêng)
| Cửa sổ | Đăng nhập sẵn | Ghi chú |
|---|---|---|
| ① Chrome thường | **Cư dân** `cudan` | Hoặc dùng điện thoại để cho thấy giao diện di động/PWA |
| ② Chrome ẩn danh | **CSKH** `cskh` | Sau đổi sang Kế toán |
| ③ Edge thường | **BQL** `bql` | |
| ④ Edge InPrivate | **Kỹ thuật** `kythuat.toa-a` | Sau đổi sang Bảo vệ, Quản trị hệ thống |

> ⚠ **Giới hạn đăng nhập: 20 lần / 5 phút / một IP, 10 lần / 5 phút / một tài khoản.** Đăng nhập sẵn, không đăng xuất
> thừa. Nếu hiện "Quá nhiều yêu cầu, hãy thử lại sau": chờ 5 phút hoặc chuyển điện thoại sang 4G.
> Cả buổi chỉ cần khoảng 10 lần đăng nhập.

### A3. Kiểm tra nhanh trước giờ
- ① Cư dân: menu **Phản ánh của tôi** thấy phiếu cũ đã đóng; **Công nợ và biên nhận** thấy biên nhận.
- ③ BQL: **Nhật ký thao tác** có dữ liệu.
- Chuẩn bị 1–2 ảnh bất kỳ trong máy (ảnh vòi nước, ảnh đồng hồ nước) để đính kèm khi demo.

### A4. Dữ liệu đã có sẵn trên prod (nạp 05/12 bằng chính các luồng nghiệp vụ)
| Dữ liệu | Ở đâu |
|---|---|
| Phiếu phản ánh của A-0101 đã đóng, có 1 lần cư dân từ chối và mở lại | Cư dân → Phản ánh của tôi; CSKH → Phản ánh sự cố |
| Hồ sơ sự cố khẩn (ngập hành lang) đã đóng | BQL → Sự cố khẩn |
| QR khách đã dùng / thu hồi, yêu cầu chuyển đồ đã duyệt | Cư dân → QR khách và shipper; BQL → Thu hồi QR trong tòa |
| Lượt đặt tiện ích, lượt hủy | Cư dân → Đặt tiện ích; BQL → Quản lý đặt tiện ích |
| Kỳ **2026-10** tòa A: lô phí đã phát hành, thông báo thay thế, bút toán điều chỉnh | Kế toán → Thông báo phí / Thay thế thông báo phí / Điều chỉnh và hoàn tiền |
| A-0101 đã thanh toán bằng VietQR (giả lập ngân hàng), có biên nhận; 1 giao dịch trùng | Cư dân → Công nợ và biên nhận; Kế toán → Ngoại lệ chuyển khoản QR |
| Cư dân chuyển đi / chuyển đến giữa kỳ | CSKH → Hồ sơ căn và cư trú |
| Tài liệu nội quy đã duyệt cho hỏi đáp AI | Cư dân → Hỏi đáp nội quy |
| *(sau reset + seed 07/12)* Dữ liệu giả lập 120 căn × 24 kỳ điện nước, kỳ **11/2026** có đúng 5 cảnh báo: A-0101 dùng nhiều, A-0902 đồng hồ 0 m³, B-0805 căn trống vẫn dùng nước, B-0703 nhập chỉ số gấp 10, thất thoát tòa A | BQL → **Tổng quan vận hành**; Kỹ thuật → **Cảnh báo bất thường nước**; Cư dân → **Điện nước của tôi** |
| Kỳ 11/2026 của A-0101: 23,9 m³, tiền nước 170.379 đ, tổng phí kỳ 941.129 đ | Cư dân → Thông báo phí của tôi |

**Không mở**: luồng *giao phiếu cho đơn vị ngoài*. Trước 07/12 màn *Cảnh báo bất thường nước* trống vì chưa đủ 6 kỳ;
sau khi seed dữ liệu giả lập thì đã có, dùng ở Bước 6b.

**Nhãn cần biết trên màn phân tích:** "Dữ liệu giả lập" (mọi trang), "Tạm tính" (kỳ chưa khóa sổ, số còn đổi),
"Cảnh báo" (hệ thống phát hiện) khác "Gợi ý" (chỉ để tham khảo), nút "Số liệu này là gì?" dưới mỗi số.

---

## B. Kịch bản trình bày

### Bước 0 — Mở đầu (2 phút) · không cần đăng nhập
**Thao tác:** mở `https://app.sa-chungcu.site` ở trang đăng nhập.

**Lời nói:**
> "Em xin chào thầy/cô. Nhóm em xin trình bày đề tài *Hệ thống thông tin quản lý chung cư thông minh*.
> Bài toán của đề tài là: một ban quản lý vận hành hai tòa nhà với 120 căn hộ nhưng đang làm thủ công bằng giấy,
> Excel và Zalo, nên việc thu phí, xử lý phản ánh, kiểm soát ra vào và báo cáo cho Ban quản trị rất rời rạc.
> Hệ thống của nhóm em số hóa toàn bộ các nghiệp vụ đó trên một nền tảng web dùng được cả trên máy tính và điện thoại."

> "Về kỹ thuật: giao diện là React dạng PWA, máy chủ là NestJS theo kiến trúc modular monolith, một cơ sở dữ liệu
> PostgreSQL, đóng gói Docker và đang chạy thật trên một máy chủ VPS, đi qua Cloudflare với HTTPS.
> Mọi thay đổi mã đều qua CI kiểm thử tự động rồi mới được triển khai thủ công, có bản sao lưu hằng ngày và có thể quay lui phiên bản."

> "Dữ liệu trong hệ thống là dữ liệu tổng hợp, không có thông tin cá nhân thật của cư dân. Hệ thống có 8 nhóm vai trò:
> cư dân, hành chính – chăm sóc khách hàng, ban quản lý, kỹ thuật, bảo vệ, kế toán, ban quản trị và quản trị hệ thống.
> Em sẽ demo theo một câu chuyện liền mạch: từ lúc có một cư dân mới vào ở, cư dân dùng dịch vụ, nhân viên xử lý,
> đến thu phí, AI hỗ trợ và giám sát."

---

### Bước 1 — Khai báo cư dân mới: người lập ≠ người duyệt (3 phút) · ② CSKH → ③ BQL

**1.1 · ② CSKH**
- Menu **Hồ sơ căn và cư trú** → tab **Cá nhân** → **Tạo cá nhân** → Họ tên: `Cư dân Demo Hội đồng` → **Xác nhận**.
- Ô **Tìm họ tên** gõ tên vừa tạo → **Lọc** → ghi nhớ mã `#…` của người đó.
- Tab **Căn hộ** → Tòa: `Tòa A (tổng hợp)`, Tầng: `3` → **Lọc** → bấm căn **A-0306** → **Tạo quan hệ cư trú**
  → Mã cá nhân: (mã vừa ghi nhớ), Loại quan hệ: *Chủ hộ*, Từ ngày: hôm nay → **Xác nhận**. Trạng thái hiện *chờ duyệt*.

**Lời nói:**
> "Bước đầu tiên của vòng đời là khai báo cư trú. Nhân viên hành chính tạo hồ sơ cá nhân rồi gắn người đó vào căn hộ
> với vai trò chủ hộ hoặc người thuê. Thầy/cô để ý trạng thái là *chờ duyệt*: nhân viên tạo hồ sơ không có quyền tự duyệt."

**1.2 · ③ BQL**
- Menu **Hồ sơ căn và cư trú** → bấm **Duyệt #…** của quan hệ vừa tạo → **Xác nhận** → hiện "Máy chủ đã lưu thay đổi".

**Lời nói:**
> "Trưởng ban quản lý là người duyệt. Đây là nguyên tắc *maker–checker*, người lập khác người duyệt, được kiểm
> ở cả giao diện, API và ràng buộc trong cơ sở dữ liệu. Quan hệ cư trú quyết định ai được xem thông báo phí, công nợ,
> được tạo QR khách của căn đó. Khi cư dân chuyển đi, quan hệ được kết thúc nhưng vẫn giữ lại lịch sử."
>
> *(tùy chọn, chỉ vào lịch sử có sẵn)* "Ở đây có một ca chuyển đi giữa kỳ: quyền ứng dụng, QR và thẻ xe của người cũ
> bị thu hồi ngay, còn công nợ vẫn thuộc về căn hộ chứ không mất theo người."

---

### Bước 2 — Cư dân dùng ứng dụng (1 phút) · ① Cư dân

**Thao tác:** trang chủ cư dân → lướt menu.

**Lời nói:**
> "Đây là giao diện của cư dân căn A-0101. Cư dân chỉ thấy dữ liệu của căn mình. Menu gồm: thông báo phí, công nợ và
> biên nhận, phản ánh sự cố, QR cho khách, đặt tiện ích và hỏi đáp nội quy. Giao diện responsive, cài được như ứng dụng
> trên điện thoại (PWA)."

---

### Bước 3 — Phản ánh sự cố từ đầu đến cuối (5 phút) · ① Cư dân → ② CSKH → ④ Kỹ thuật → ③ BQL → ① Cư dân

**3.1 · ① Cư dân gửi phản ánh**
- Menu **Phản ánh của tôi** → **Gửi phản ánh mới** → Mô tả sự cố: `Vòi nước bồn rửa bị rò rỉ, nước chảy ra sàn bếp`,
  Vị trí: `Bếp`, **Ảnh 1**: chọn ảnh → **Gửi phản ánh**. Phiếu mới hiện ở đầu danh sách.

> "Cư dân gặp sự cố trong căn hộ, ví dụ vòi nước bị rò. Cư dân mô tả, chụp ảnh và gửi ngay trên điện thoại,
> không cần gọi điện hay lên văn phòng. Phiếu có mã và trạng thái để cư dân theo dõi."

**3.2 · ② CSKH tiếp nhận và phân loại với gợi ý AI**
- Menu **Phản ánh sự cố** → **Mở phản ánh …** (phiếu vừa gửi) → xem **Ảnh đính kèm 1**.
- Khung **Gợi ý AI** (có độ tin cậy) → bấm **Dùng gợi ý** → chỉnh nếu cần: Phạm vi *Nội bộ*, Ưu tiên *Cao* →
  **Lưu phân loại** → "Đã tiếp nhận".
- **Chọn Kỹ thuật**: chọn kỹ thuật tòa A theo họ tên → **Phân công** → "Đã phân công".

> "Nhân viên chăm sóc khách hàng tiếp nhận phiếu. Hệ thống có mô-đun AI A1 chạy cục bộ trên máy chủ, gợi ý nhóm sự cố,
> mức ưu tiên và đội xử lý kèm độ tin cậy. Em nhấn mạnh: AI chỉ *gợi ý*, điền sẵn vào form; quyết định cuối cùng vẫn là
> của con người, chưa bấm lưu thì chưa có gì thay đổi. Sau đó nhân viên phân công cho kỹ thuật viên phụ trách tòa A."

**3.3 · ④ Kỹ thuật xử lý**
- Menu **Việc được giao** → **Mở phản ánh …** → **Bắt đầu xử lý** → **Ảnh trước khi sửa**, **Ảnh sau khi sửa**:
  chọn ảnh → Kết quả xử lý: `Đã thay gioăng vòi` → **Báo hoàn tất**.

> "Kỹ thuật viên nhận việc trên điện thoại, bấm bắt đầu, sửa xong thì bắt buộc chụp ảnh trước và sau để làm bằng chứng.
> Kỹ thuật viên tòa B không nhìn thấy và không thao tác được việc của tòa A: phân quyền theo vai trò và theo tòa nhà."

**3.4 · ③ BQL kiểm tra**
- Menu **Phản ánh sự cố** → mở phiếu → **Đạt** → "Đã kiểm tra đạt".

> "Ban quản lý kiểm tra kết quả bàn giao trước khi trả về cho cư dân."

**3.5 · ① Cư dân nghiệm thu**
- Menu **Phản ánh của tôi** → mở phiếu → **Xác nhận hoàn tất** → xem **Lịch sử trạng thái**.
- Sau đó mở **phiếu cũ đã có sẵn** để chỉ dòng *Mở lại* trong lịch sử.

> "Cư dân là người xác nhận cuối cùng. Nếu chưa hài lòng, cư dân bấm *Chưa đạt*, ghi lý do và phiếu tự mở lại để phân
> công tiếp. Phiếu cũ này là ví dụ đã bị từ chối một lần rồi mới đóng. Toàn bộ vòng đời phiếu được lưu lịch sử,
> giúp ban quản lý đo thời gian xử lý và chất lượng dịch vụ."

**3.6 · ③ BQL: sự cố khẩn** *(tùy chọn, 1 phút)*
- Menu **Sự cố khẩn** → mở hồ sơ có sẵn (ngập hành lang) → chỉ các mục diễn biến, người xác nhận phục hồi, đóng hồ sơ.

> "Với sự cố khẩn như vỡ ống nước, cư dân bấm *Báo sự cố khẩn*: hệ thống bỏ qua bước phân loại, báo ngay cho nhân viên
> và mở hồ sơ sự cố có ghi diễn biến từng bước, kỹ thuật xác nhận đã phục hồi rồi ban quản lý mới được đóng.
> Luồng này vẫn hoạt động kể cả khi AI bị tắt."

---

### Bước 4 — Kiểm soát ra vào bằng QR (3 phút) · ① Cư dân → ④ Bảo vệ → ② CSKH

> Trước bước này: ở cửa sổ ④ **Đăng xuất** Kỹ thuật, đăng nhập **Bảo vệ** `baove.toa-a`.

**4.1 · ① Cư dân tạo QR khách**
- Menu **QR khách và shipper** → **Tạo QR mới** → Cổng: chọn cổng tòa A, Tên khách: `Khách demo`, Số lượt vào: `1`
  → **Tạo QR** → khung **QR vừa tạo** hiện mã. Để nguyên màn hình (hoặc chép mã chữ bên dưới QR).

> "Khi có khách hoặc shipper, cư dân tự tạo mã QR có giới hạn cổng, thời gian và số lượt vào; không cần gọi xuống
> bảo vệ. Mã được giới hạn số QR đang hiệu lực trên mỗi căn để tránh lạm dụng."

**4.2 · ④ Bảo vệ quét**
- Menu **Quét QR tại chốt** → Chốt (cổng): chọn đúng cổng → quét bằng camera điện thoại, hoặc **Nhập mã tay** →
  **Dùng mã đã nhập** → **Kết quả kiểm tra** hợp lệ → **Cho vào**.
- **Quét tiếp** → quét lại cùng mã → bị từ chối (đã hết lượt).

> "Bảo vệ quét mã ở chốt. Hệ thống kiểm tra mã còn hiệu lực, đúng cổng, còn lượt hay không. Lần thứ nhất cho vào;
> quét lại thì bị chặn vì đã hết lượt. Kiểm tra được thực hiện ở máy chủ, nên dù giao diện bị can thiệp thì máy chủ vẫn từ chối.
> Mọi lượt vào ra được ghi nhật ký. Ban quản lý còn có thể thu hồi mã, có hiệu lực ngay lập tức."

**4.3 · Chuyển đồ cần duyệt** *(tùy chọn)*
- ① Cư dân: **QR khách và shipper** → phần **Chuyển đồ và thi công** → Loại yêu cầu, Ngày dự kiến (ngày mai), Ca →
  **Gửi yêu cầu**.
- ② CSKH: menu **Duyệt chuyển đồ, thi công** → **Duyệt và cấp QR**.

> "Riêng chuyển đồ hay thi công thì phải được ban quản lý duyệt trước, mã QR chỉ được cấp cho cư dân sau khi duyệt.
> Nhân viên không bao giờ nhận được mã, tránh lộ mã."

---

### Bước 5 — Đặt tiện ích (2 phút) · ① Cư dân → ③ BQL

- ① Cư dân: menu **Đặt tiện ích** → Tiện ích: chọn sân/phòng, Ngày: ngày mai → chọn khung giờ → **Xác nhận đặt**.
  Thử chọn lại đúng khung giờ đã đặt → không đặt được.
- ③ BQL: menu **Quản lý đặt tiện ích** → xem danh sách lượt đặt; chỉ nút **Đóng tiện ích** (không bấm, chỉ giải thích).

> "Cư dân đặt các tiện ích chung như sân thể thao, phòng sinh hoạt. Mỗi khung giờ chỉ một người thắng kể cả khi nhiều
> người bấm cùng lúc, và mỗi hộ có hạn mức số lượt. Hủy thì trả lại chỗ và hạn mức. Khi ban quản lý đóng tiện ích để
> bảo trì, các lượt đặt bị hủy và cư dân được thông báo."

---

### Bước 6 — Thu phí: chỉ số nước → thông báo phí → thanh toán → công nợ (5 phút)

> Trước bước này: ở cửa sổ ② **Đăng xuất** CSKH, đăng nhập **Kế toán** `ketoan`. Ở cửa sổ ④ đăng xuất Bảo vệ, đăng nhập
> lại **Kỹ thuật** (hoặc dùng ③ BQL cũng có menu Chỉ số nước).

**6.1 · ④ Kỹ thuật (hoặc ③ BQL) nhập chỉ số nước**
- Menu **Chỉ số nước** → Kỳ thanh toán: **2026-11** → Đồng hồ: `Căn · WM-A-0102` → Số đọc (m³): `12` →
  **Ảnh đồng hồ (bắt buộc)**: chọn ảnh → **Lưu chỉ số** → "Đã lưu chỉ số".

> "Đầu vào của hóa đơn là chỉ số đồng hồ nước. Kỹ thuật viên nhập chỉ số kèm ảnh đồng hồ bắt buộc làm bằng chứng;
> nếu số đọc nhỏ hơn kỳ trước hệ thống sẽ chặn. Hết kỳ, kế toán đề nghị khóa sổ chỉ số và ban quản lý duyệt khóa,
> sau đó không ai sửa được nữa."

**6.2 · ② Kế toán: lô thông báo phí**
- Menu **Thông báo phí** → chọn kỳ **2026-10**, tòa A → mở lô đã **phát hành** → mở một thông báo (dòng phí quản lý).

> "Từ chỉ số đã khóa, kế toán lập lô thông báo phí cho cả tòa. Phí quản lý tính theo diện tích nhân đơn giá,
> tiền nước tính lũy tiến theo bậc. Lô đi qua quy trình: nháp → trình → ban quản lý kiểm và duyệt → phát hành.
> Nếu bật cấu hình thì có thêm bước Ban quản trị duyệt. Thông báo đã phát hành bị *khóa*, không sửa đè được."

**6.3 · ② Kế toán: sửa sai sau phát hành**
- Menu **Thay thế thông báo phí** → chỉ lô thay thế đã có (kỳ 2026-10).
- Menu **Điều chỉnh và hoàn tiền** → chỉ đề nghị điều chỉnh đã có, có chứng cứ và người duyệt.

> "Nếu phát hiện sai sau khi phát hành: khi căn chưa đóng tiền thì lập thông báo thay thế và phát hành lại;
> khi đã thu tiền rồi thì không được thay thế mà phải lập bút toán điều chỉnh có chứng cứ, người khác duyệt.
> Nguyên tắc là không bao giờ sửa đè chứng từ tài chính, mọi thay đổi đều để lại dấu vết."

**6.4 · ① Cư dân: xem phí, thanh toán VietQR**
- Menu **Thông báo phí của tôi** → mở kỳ 2026-10.
- Menu **Công nợ và biên nhận** → chỉ **Biên nhận của căn** (thanh toán bằng QR đã có), nút **Thanh toán bằng QR**.

> "Cư dân xem thông báo phí, công nợ và thanh toán bằng mã VietQR. Nội dung chuyển khoản chứa mã thanh toán, khi ngân hàng
> báo có qua webhook, hệ thống tự đối soát, ghi thu và xuất biên nhận, nhân viên không phải nhập tay.
> Trên bản online hiện em dùng chế độ giả lập ngân hàng; tích hợp SePay thật đã có trong mã nguồn nhưng tạm chưa bật."

**6.5 · ② Kế toán: ngoại lệ, công nợ, báo cáo**
- Menu **Ngoại lệ chuyển khoản QR** → giao dịch trùng mã đang chờ xử lý.
- Menu **Công nợ** → danh sách nợ theo căn. Menu **Ghi thu** → chỉ form ghi thu tiền mặt/chuyển khoản thường.
- Menu **Báo cáo vận hành** → số thu, công nợ theo kỳ, tòa.

> "Những giao dịch không khớp, ví dụ chuyển hai lần cùng một mã hay sai số tiền, không tự ghi thu mà đưa vào hàng chờ
> cho kế toán xử lý. Kế toán vẫn ghi thu thủ công được cho tiền mặt. Báo cáo vận hành tổng hợp số thu và công nợ."

**6.6 · Ban quản trị giám sát** *(tùy chọn)*: đăng nhập `bqt` → menu **Thông báo phí** (chỉ xem).

> "Đại diện Ban quản trị tòa nhà chỉ có quyền xem và giám sát, không chỉnh sửa số liệu."

---

### Bước 6b — Phân tích dữ liệu vận hành (5–6 phút) · ③ BQL → ④ Kỹ thuật → ① Cư dân → ② Kế toán/CSKH

> Nguồn số: `ml/sim/README.md` (kỳ 11/2026). Mở sẵn `ml/sim/analysis.html` trong một tab trình duyệt (tệp trong repo,
> không cần đăng nhập). Không nói "KPI", "z-score", "U5", "2PN": giao diện đã dùng lời thường, nói theo chữ trên màn.

**6b.0 · Notebook, phần Kaggle (40 giây)** — tab `analysis.html`, mục Kaggle.

> "Bọn em xem các notebook Kaggle về căn hộ: phần lớn làm dự đoán giá thuê và đánh giá chưa chặt. Bọn em lấy bộ thuộc
> tính căn hộ và cách so một căn với nhóm căn giống nó, sửa cách đánh giá cho đúng, rồi áp vào vận hành chung cư.
> Dữ liệu điện nước là dữ liệu giả lập do nhóm tự sinh, có ghi rõ trên mọi màn hình."

**6b.1 · ③ BQL: Tổng quan vận hành (50 giây)** — menu **Tổng quan vận hành** → Tòa **Tòa A**, Tháng xem số liệu
**11/2026** (hoặc "Tháng đã chốt mới nhất"). Trang có 3 tab **Tổng quan · Từng căn · Xu hướng** (địa chỉ đổi theo
`?tab=`, D-190 UX-2); mở sẵn tab **Tổng quan**.
- Chỉ nhãn **Dữ liệu giả lập** và dòng **Số liệu mới nhất đã khóa sổ: tháng 11/2026** (nếu đã lâu không có tháng
  mới, trang hiện cảnh báo màu vàng, D-189 DATA-1).
- Khối **Điều đáng chú ý tháng này**: một dòng gộp "… căn cần kiểm tra: A-0101, A-0902, …" chỉ xuống bảng, cộng các
  dòng về thất thoát, tiền thu, phiếu.
- Khối **Số liệu chính – tháng 11/2026**: hàng đầu **4 thẻ** (Cảnh báo đang mở · Nước thất thoát của tòa · Tỷ lệ tiền
  đã thu · Phiếu quá hạn xử lý); bên dưới **Số liệu khác** (tiền còn nợ, căn có người ở, nước, điện mô phỏng).
- Ngay sau đó là bảng **Căn cần kiểm tra** (trước các biểu đồ).
- Bấm **Số liệu này là gì?** dưới thẻ *Nước thất thoát của tòa* để cho thấy phần giải thích.
- Thẻ **Tổng tiền còn nợ** và **Phiếu quá hạn xử lý** bấm được, mở thẳng **Công nợ** / **Phiếu phản ánh** (UX-5);
  chỉ nói, không cần bấm.

> "Một trang cho Trưởng ban quản lý. Tháng 11, đồng hồ tổng tòa A lệch 23,3% so với tổng các căn, vượt mức 20% cần
> kiểm tra; tháng trước chỉ khoảng 10,7%. Mỗi con số đều có phần *Số liệu này là gì*: lấy từ đâu, tính thế nào, đọc ra sao."

**6b.2 · Biểu đồ 24 tháng và thất thoát (40 giây)** — bấm tab **Xu hướng**: **Nước cả tòa dùng trong 24 tháng**, rồi
**Nước thất thoát của tòa theo tháng** (đường %, vạch đứt **Mức cần kiểm tra: 20%**, UX-4).

> "Đường liền là từng tháng, nét đứt là cùng tháng năm ngoái, dải xám là mức dao động bình thường, điểm cuối là dự báo
> tháng sau. Đường thất thoát là phần nước đồng hồ tổng đo được nhưng các căn không ghi nhận: các tháng quanh 7–8%,
> tháng 11 vọt lên 23,3%, vượt vạch 20%."

> Nếu thầy hỏi tòa B: đổi Tòa **B** → thất thoát **−8,27%**. "Âm nghĩa là tổng các căn lớn hơn đồng hồ tổng, dấu hiệu
> nhập sai chỉ số: căn B-0703 bị nhập gấp 10 lần, hệ thống cũng đã cảnh báo."

**6b.3 · Khoanh ra căn (30 giây)** — tab **Từng căn**, bảng **Căn nào dùng nước nhiều hơn bình thường**, So sánh với **Các căn giống
mình**. Chỉ ô đỏ **A-0101 · 1,60** và ô **A-0902 · 0,00**.

> "Mỗi ô là một căn, số trong ô là căn đó dùng gấp bao nhiêu lần mức ở giữa của các căn giống nó, tức cùng loại căn,
> cùng tình trạng ở và cùng số người. A-0101 gấp 1,6 lần; A-0902 không dùng chút nước nào nhiều tháng liền."

**6b.4 · ③ BQL: Chi tiết căn A-0101 (40 giây)** — bấm ô A-0101 (hoặc **Xem căn** ở mục **Căn cần kiểm tra**).
- Thấy thuộc tính căn (tòa A, tầng 1, 2 phòng ngủ, 72,5 m², 3 người ở…), câu tóm tắt và mục **tháng 11/2026: căn này
  so với đâu?**: so với tháng trước **+76,5%**, cùng tháng năm ngoái **+73,4%**, trung bình của chính căn **1,66 lần**,
  các căn giống mình **1,60 lần**, mỗi người dùng **8 m³/người**, lệch so với mức dao động bình thường **9,52 lần**.
- Ngay dưới là **Vì sao căn này được xếp mức cao?** (K1): dải điểm m³/người của các căn giống mình, chấm của A-0101
  và vạch trung vị. Không có mã căn nào khác; nhóm dưới 5 căn thì dải không hiện.

> "Căn này tháng 11 dùng 23,9 m³, gần gấp đôi tháng trước và cùng kỳ năm ngoái. Mức dao động bình thường của căn chỉ
> khoảng 1 m³, tháng này lệch gấp 9,5 lần, vượt ngưỡng 3 lần nên hệ thống bật cảnh báo. Nếu chỉ dùng cách 'tăng hơn 2
> lần tháng trước' thì căn này không bị bắt. Ngưỡng là cấu hình, không viết cứng trong mã."

**6b.5 · Tạo phiếu kiểm tra (30 giây)** — mục **Lịch sử cảnh báo của căn** → **Tạo phiếu kiểm tra** → xác nhận.

> "Từ số liệu sang hành động: phiếu kiểm tra được tạo cho kỹ thuật, mô tả có sẵn số liệu. Bấm lần nữa thì hệ thống không
> tạo phiếu trùng."

**6b.6 · ④ Kỹ thuật: Cảnh báo bất thường nước (40 giây)** — menu **Cảnh báo bất thường nước** → cảnh báo A-0101 đã có
phiếu → **Đóng cảnh báo** → *Kết luận sau kiểm tra*: **Đúng là bất thường** → **Xác nhận đóng**.

> "Kỹ thuật kiểm tra tại chỗ rồi ghi kết quả *đúng* hoặc *cảnh báo sai*. Các kết luận này dùng để đo hệ thống phát hiện
> đúng đến đâu."

**6b.7 · ① Cư dân: Điện nước của tôi (45 giây)** — menu **Điện nước của tôi**.
- Thấy 23,9 m³, tăng 76,5% so với tháng 10, tăng 73,4% so với cùng tháng năm ngoái; mức **Cao** so với các căn giống
  nhà bạn; khung cảnh báo có nút **Báo rò rỉ (tạo phản ánh)**; biểu đồ 13 tháng; **Tiền phí của tháng này**.

> "Cư dân so với chính mình và với các căn giống nhà mình, nhưng không thấy tên hay số liệu của căn khác. Nếu nghi rò rỉ
> thì bấm một nút là thành phản ánh gửi ban quản lý."

**6b.8 · Kế toán / CSKH / Ban quản trị (30 giây, tùy chọn)** — ② Kế toán: **Tổng quan vận hành**, 4 thẻ **Tỷ lệ tiền đã
thu · Tổng tiền còn nợ · Nợ trên 90 ngày · Phiếu quá hạn xử lý** và khối **Thu phí và công nợ** (UX-3). CSKH: **Tổng
quan vận hành** có **Tòa nào đang có nhiều phản ánh quá hạn?** và **Loại phản ánh nào đang tăng?** (UX-6), menu
**Phản ánh theo tháng**. BQT: **Tổng quan vận hành** chỉ đọc. Kỳ chưa khóa sổ có nhãn
**Tạm tính**.

> "Cùng một lớp số liệu, mỗi vai trò thấy phần của mình: kế toán xem thu phí và công nợ, chăm sóc khách hàng xem xu
> hướng phản ánh, Ban quản trị chỉ xem tổng quan. Tháng chưa khóa sổ thì số liệu ghi *Tạm tính*."

**6b.9 · Notebook: kết quả đánh giá (45 giây)** — tab `analysis.html` (hoặc trang **Đánh giá mô hình**, khối **Kết quả
phân tích dữ liệu vận hành**).

> "Bộ luật phát hiện bắt được 20 trên 23 sự cố được chèn sẵn, tức 87%; cách 'tăng hơn 2 lần tháng trước' chỉ bắt được 3.
> Cứ 10 lần cảnh báo thì khoảng 7 lần đúng, nên hệ thống chỉ báo *cần kiểm tra*, người kiểm tra mới kết luận. Dự báo nước
> sai trung bình 1,70 m³ mỗi căn, tốt hơn cách đoán bằng tháng trước là 1,90 m³. Dữ liệu chia theo thời gian, luôn so
> với cách làm đơn giản để biết mô hình có thật sự hơn không."

**6b.10 · Dữ liệu "sống": số đổi theo thao tác thật (1 phút, DEMO-1, D-189)**

> Mục đích: trả lời câu "dữ liệu giả lập có cố định không". Bộ dữ liệu nền là giả lập, nhưng các con số tính trực tiếp
> từ CSDL mỗi lần mở trang (`docs/analysis/ux-dashboard-data-lifecycle-v0.1.md` §4.2).

1. **Trước** khi Kỹ thuật đóng cảnh báo ở 6b.6: ở ③ BQL ghi nhớ thẻ **Cảnh báo đang mở** (kỳ 11/2026, tòa A).
   Sau 6b.6, ở ③ bấm tải lại trang → thẻ giảm 1 và A-0101 rời bảng **Căn cần kiểm tra**.
2. ② **Kế toán** → **Tổng quan vận hành**, ghi nhớ thẻ **Tỷ lệ tiền đã thu** (kỳ 11/2026). Menu **Công nợ** → chọn
   **một căn tòa A còn nợ kỳ 11/2026, không phải A-0101** (để màn cư dân ở 6b.7 không đổi) → **Ghi thu** đủ số tiền
   kỳ đó, ghi chú `Trình diễn` → quay lại **Tổng quan vận hành** → tỷ lệ thu tăng khoảng 1,5–2 điểm, tiền còn nợ giảm.

> "Bộ dữ liệu nền do nhóm giả lập để có 24 tháng lịch sử, nhưng các con số không phải ảnh chụp tĩnh: mỗi lần mở trang,
> hệ thống tính lại từ dữ liệu nghiệp vụ. Kỹ thuật vừa đóng một cảnh báo thì số cảnh báo giảm; kế toán vừa ghi thu thì
> tỷ lệ thu tăng. Khi vận hành thật, mỗi tháng kỹ thuật nhập chỉ số, kế toán khóa sổ và phát hành phí, cư dân thanh toán,
> và trang này tự có tháng mới; nếu lâu không có tháng mới, trang tự báo số liệu đã cũ."

> ⚠ Ghi thu là chứng từ thật trên CSDL: muốn hoàn tác phải lập bút toán điều chỉnh. Diễn tập trên staging; trên prod chỉ
> làm một lần, dùng đúng một căn. Phản ánh mới của cư dân rơi vào tháng hiện tại (12/2026), không hiện ở kỳ 11/2026
> đang xem, nên không dùng phản ánh để minh họa bước này.

**6b.11 · Sang tháng mới (tùy chọn, chỉ staging, DEMO-2, D-190)** — trước buổi diễn, trên VPS chạy
`seed-online.sh staging --confirm-synthetic-data=<host staging> next-month` (sau khi image có PR #348): kỳ **12/2026**
có 122 chỉ số nước ở trạng thái *đã ghi*, chưa khóa.
1. ④ Kỹ thuật (hoặc ② Kế toán) **yêu cầu khóa** kỳ 12/2026; ③ Trưởng BQL **duyệt khóa**.
2. A3 tự chạy sau khi khóa (DATA-2, #344): menu **Cảnh báo bất thường nước** có thêm 2 cảnh báo kỳ 12/2026
   (A-0902 không dùng nước nhiều tháng liền, B-0302 dùng vọt), không ai bấm **Kiểm tra ngay**.
3. ③ **Tổng quan vận hành** → Tháng xem số liệu **12/2026**: dòng độ mới đổi sang tháng 12/2026.

> "Khi vận hành thật, mỗi tháng có số mới: kỹ thuật nhập chỉ số, trưởng ban quản lý duyệt khóa, hệ thống tự kiểm tra
> bất thường và trang tổng quan có tháng mới." Prod không nhận lệnh này (script từ chối).

---

### Bước 7 — AI hỗ trợ và kiểm soát AI (3 phút) · ① Cư dân → ④ Quản trị hệ thống

**7.1 · ① Cư dân: hỏi đáp nội quy (AI A2)**
- Menu **Hỏi đáp nội quy** → hỏi **đúng một trong các câu dưới** (đã có trong tài liệu được duyệt) → câu trả lời kèm
  **nguồn trích dẫn**:

  | Hỏi | Trả lời (nguồn) |
  |---|---|
  | `Giờ đổ rác` | 6–8 giờ và 18–20 giờ (Quy định đổ rác) |
  | `Giờ thi công sửa chữa` | 8–11h30, 14–17h, thứ Hai–Sáu (Quy định thi công) |
  | `Đăng ký thẻ xe` | Tại quầy Hành chính, cấp trong 3 ngày (Nội quy gửi xe) |
  | `Tốc độ trong hầm xe` | Tối đa 5 km/h, bật đèn (Nội quy gửi xe) |
  | `Giờ yên tĩnh của chung cư?` | 22 giờ đến 6 giờ sáng (Nội quy DEMO-08) |
  | `Rác cồng kềnh` / `Đăng ký thi công` / `Vật nuôi` | (các đoạn còn lại) |

- Hỏi tiếp `Nướng than trên ban công` → **bị từ chối**: tài liệu này chỉ là *bản nháp chưa duyệt*.
- Hỏi `quy định về hành lang` → "Chưa có căn cứ trong tài liệu đã duyệt" (không có tài liệu nào nói về hành lang).

> "Mô-đun A2 trả lời câu hỏi nội quy chỉ dựa trên tài liệu đã được ban quản lý duyệt, và luôn ghi nguồn để cư dân kiểm chứng.
> Khi không tìm được đoạn nào làm căn cứ, hệ thống nói thẳng *chưa có căn cứ* và gợi ý gửi phản ánh, chứ không tự bịa
> câu trả lời. Tài liệu còn ở dạng nháp chưa duyệt cũng không được dùng. Đây là thiết kế có chủ đích để tránh AI
> 'ảo giác' trả lời sai nội quy; hỏi dữ liệu của căn khác cũng bị từ chối để bảo vệ dữ liệu cá nhân."

**7.2 · AI A3** — đã trình bày ở **Bước 6b** (6b.4–6b.6). Nếu đi bản rút gọn mà chưa qua 6b, chỉ nói:

> "Mô-đun A3 phát hiện tiêu thụ nước bất thường để cảnh báo rò rỉ, chỉ báo *cần kiểm tra* khi lượng dùng lệch nhiều so
> với chính căn đó và với các căn giống nó, và không kết luận khi lịch sử dưới 6 kỳ. Trên dữ liệu giả lập 24 kỳ, bộ luật
> bắt được 20 trên 23 sự cố chèn sẵn."

**7.3 · ④ Quản trị hệ thống: Kill Switch** — đăng xuất ④, đăng nhập `sysadmin`.
- Menu **Điều khiển AI** → **Kích hoạt Kill Switch** → Lý do: `Trình diễn với GVHD` → **Xác nhận** →
  tiêu đề "Kill Switch: ĐANG KÍCH HOẠT".
- *(tùy chọn)* ① Cư dân hỏi lại nội quy → AI báo tạm ngừng.
- **Hủy kích hoạt Kill Switch** → Lý do: `Kết thúc trình diễn` → **Xác nhận** → "Kill Switch: ĐANG TẮT".

> "Về an toàn AI: AI chạy cục bộ là mặc định, gọi mô hình ngôn ngữ bên ngoài bị tắt, và không bao giờ gửi dữ liệu cư dân
> ra ngoài. Ngoài ra có công tắc khẩn *Kill Switch* tắt toàn bộ AI chỉ bằng một thao tác, bắt buộc ghi lý do và được
> ghi nhật ký. Khi AI tắt, mọi nghiệp vụ vẫn chạy thủ công bình thường, như em đã cho thấy ở luồng sự cố khẩn."
>
> ⚠ **Nhớ hủy kích hoạt Kill Switch** trước khi sang bước sau.

---

### Bước 8 — Nhật ký thao tác (1 phút) · ③ BQL
- Menu **Nhật ký thao tác** → Hành động: chọn một loại (ví dụ duyệt cư trú, kill switch) → **Tra cứu**.

> "Cuối cùng, mọi thao tác quan trọng như duyệt cư trú, phát hành phí, điều chỉnh, bật tắt AI đều được ghi nhật ký:
> ai làm, lúc nào, trên dữ liệu nào. Mỗi vai trò chỉ tra cứu được nhật ký trong phạm vi được cấp."

---

### Bước 9 — Kết luận (2 phút)

> "Tóm lại, hệ thống đã số hóa trọn vòng nghiệp vụ của ban quản lý chung cư: cư trú, phản ánh sự cố, ra vào bằng QR,
> tiện ích, thu phí – công nợ – thanh toán VietQR, cùng AI hỗ trợ có kiểm soát. Hệ thống chạy online thật, phân quyền
> theo vai trò và tòa nhà, có kiểm thử tự động cho 9 kịch bản nghiệp vụ, CI/CD, sao lưu hằng ngày và khôi phục đã thử.
> Hướng phát triển: bật thanh toán SePay thật, xác thực hai lớp, thông báo đẩy trên thiết bị thật và tích hợp IoT.
> Em xin cảm ơn thầy/cô đã lắng nghe, em rất mong nhận được góp ý."

---

## C. Gợi ý trả lời câu hỏi thường gặp
| Câu hỏi | Ý trả lời |
|---|---|
| Vì sao chọn modular monolith, không microservices? | Nhóm 2 người, 1 máy chủ; tách mô-đun rõ ràng trong một ứng dụng giúp triển khai, giao dịch và sao lưu đơn giản; vẫn tách được sau. |
| Bảo mật đăng nhập? | Mật khẩu băm Argon2, cookie HttpOnly/Secure, chống CSRF, giới hạn tần suất đăng nhập, phân quyền theo vai trò + phạm vi tòa/căn. |
| Thanh toán có thật không? | Luồng VietQR + webhook đã làm đủ; online dùng giả lập để không phát sinh tiền thật; SePay thật cấu hình được. |
| AI có gửi dữ liệu ra ngoài? | Không. AI cục bộ mặc định, LLM ngoài tắt, chỉ dữ liệu tổng hợp đã che; có Kill Switch. |
| Mất dữ liệu thì sao? | Sao lưu hằng ngày (RPO 24 giờ), khôi phục trong 4 giờ (RTO), đã diễn tập khôi phục thành công. |
| Dữ liệu điện nước lấy ở đâu? | Dữ liệu giả lập do nhóm sinh (`ml/sim/`): tiêu thụ phụ thuộc số người, diện tích, mùa (mùa khô cao, Tết thấp), có nhiễu; chèn sẵn sự cố có nhãn để chấm luật. Mọi màn hình ghi "Dữ liệu giả lập". |
| Vì sao dùng luật thống kê mà không dùng mô hình học máy để phát hiện? | Luật giải thích được cho ban quản lý (lệch bao nhiêu lần so với mức bình thường), ngưỡng là cấu hình; đã so với cách đơn giản: 20/23 so với 3/23. Mô hình học dùng cho dự báo, có so với cách đoán bằng tháng trước. |
| "Các căn giống mình" là gì? | Cùng loại căn (số phòng ngủ), cùng tình trạng ở, cùng số người trong tòa; ít hơn 5 căn thì chỉ xét cùng loại căn. So với mức ở giữa (trung vị) để một căn dùng rất nhiều không kéo lệch cả nhóm. |
| Thất thoát âm ở tòa B là lỗi? | Không. Tổng các căn lớn hơn đồng hồ tổng là dấu hiệu nhập sai chỉ số (B-0703 nhập gấp 10); hệ thống giải thích riêng trường hợp này. |
| Địa chỉ dự án theo luật nào? | Luật 72/2025/QH15 (chính quyền địa phương 2 cấp), đã kiểm trên vbpl.vn: địa chỉ chỉ còn tỉnh/thành và xã/phường. |

## D. Sự cố khi demo
| Tình huống | Cách xử lý |
|---|---|
| "Quá nhiều yêu cầu" khi đăng nhập | Chờ 5 phút, hoặc đổi sang 4G; trong lúc chờ nói phần kiến trúc/câu hỏi ở mục C. |
| Trang không tải | Thử `https://staging.sa-chungcu.site` hoặc chiếu video quay trước. |
| Không thấy dữ liệu | Kiểm tra bộ lọc kỳ (**2026-10** cho phí cũ, **11/2026** cho phân tích), tòa (**Tòa A**). |
| Màn phân tích báo "kỳ chưa có chỉ số" hoặc trống | Chưa seed dữ liệu giả lập: chọn "Tháng đã chốt mới nhất"; nếu vẫn trống thì mở ảnh `docs/plan/screens-analytics/` hoặc video quay trước. |
| Quét camera không được | Dùng **Nhập mã tay** với mã chữ dưới QR. |

## Checkpoint
- 07/12 (sau D-189): 6b.1 theo bố cục mới (4 thẻ chính, dòng độ mới, bảng cần kiểm tra lên trước); thêm 6b.10
  dữ liệu sống. Chưa chạy thử trên staging.
- 07/12: thêm Bước 6b (phân tích dữ liệu vận hành) theo chữ trên giao diện #336/#339 và số trong `ml/sim/README.md`;
  sửa 7.2, mục C, D. Chưa chạy thử 6b trên staging (cần reset + seed trước); khi diễn tập nếu chữ nút khác thì sửa ở đây.
- Xong: kịch bản chi tiết theo vai, tuần tự, kèm lời thuyết trình; dữ liệu demo đã nạp lên prod.
- Lưu ý: tên menu/nút lấy từ bộ e2e DEMO; nếu một nút trên màn hình có chữ khác đôi chút thì làm theo ý nghĩa.
- Script nạp dữ liệu (`e2e/fill-online-demo*.ps1`, `e2e/demo-online.config.mts`, chỉnh `e2e/demo/helpers.ts`,
  `demo-01.spec.ts`) chưa commit; không chạy lại vì sẽ tạo dữ liệu trùng.
