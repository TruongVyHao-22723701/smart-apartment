# AUDIT sau nhận xét GVHD (06/12/2026) — Giai đoạn 0, 1 và khảo sát Giai đoạn 3

Trạng thái: **CHỜ NGƯỜI DÙNG DUYỆT** (kế hoạch §8, ma trận §6, hướng AI §7.4, các câu hỏi §9). Chưa sửa mã.
Người lập: Claude (phiên coordinator), `main` tại `d81989d`.

## 0. Kết luận ngắn

1. **Hệ thống không trống**: backend NestJS có **222 API**, 12 module nghiệp vụ, **9 vai trò** có phân quyền theo hành động
   (`apps/api/src/auth/policy/grants.ts`), CI chạy e2e DEMO-01…09. Gọi API trái quyền trả **403** (đã thử 6 ca, §3.3).
2. Bốn lỗi người dùng thấy là **thật**, nhưng nguyên nhân khác nhau:
   - **QR và chi tiết phản ánh có tạo ra, nhưng hiện ngoài màn hình**: khối "QR vừa tạo" render ở **đầu trang** trong khi người
     dùng đang ở form phía dưới (đo được: khối QR ở `top = -776px`), không cuộn tới, không có nút tải. Chi tiết phản ánh render
     **dưới danh sách** (`top = 648px` > chiều cao màn hình 639px), và chỉ ô "#2" nhỏ là link, cả dòng không bấm được.
   - **Hồ sơ cư trú**: cư dân **không có quyền khai báo** (thiết kế cũ: CSKH lập, BQL duyệt). Bảng `person` chỉ có họ tên, SĐT, email
     (cố ý tối thiểu PII theo D-022). Không có màn hình cư dân tự khai, không có CCCD/ngày sinh/quê quán/thành viên hộ.
   - **Thanh toán**: cư dân bấm "Tôi đã chuyển khoản" → trạng thái `awaiting_confirmation`, nhưng **không có màn hình nào của
     Kế toán liệt kê để xác nhận**; chỉ webhook ngân hàng (SePay, đang tắt, `PAYMENT_PROVIDER=mock`) hoặc **Quản trị hệ thống
     bấm "mô phỏng ngân hàng"** mới hoàn tất (DEMO-09 làm đúng như vậy). Luồng cư dân → kế toán bị đứt.
   - **Thông báo**: duyệt cư trú, đổi trạng thái phản ánh, xác nhận thanh toán **không tạo thông báo trong app** cho cư dân
     (phản ánh chỉ đẩy Web Push, mặc định tắt). Thử thật: sau khi BQL duyệt và kỹ thuật bắt đầu xử lý, `/me/notifications` của cư dân rỗng.
3. **Thiếu dashboard theo vai trò**: trang chủ của cả 8 vai trò nhân viên chỉ có câu "Chọn một chức năng trong menu". Trang chủ
   cư dân còn câu kiểu "đang phát triển": *"Các chức năng nghiệp vụ sẽ xuất hiện khi được triển khai."*
4. **Phần "thông minh" đúng là mỏng** (đồng ý với GVHD):
   - A2 Hỏi đáp = **so khớp từ khóa** (`ai/kb/retrieval.ts`: câu ≤ 4 từ phải chứa **đủ mọi từ** trong cùng một đoạn). Thử 5 câu
     diễn đạt tự nhiên: **4/5 bị từ chối** ("hồ bơi mở cửa lúc mấy giờ", "nuôi chó có được không"…). Chính tài liệu
     `ai/kb/evaluation.md` ghi "không có mô hình học máy hay LLM".
   - A1 Phân loại phản ánh = TF-IDF + hồi quy logistic viết tay, **có học**, macro-F1 0,839 so với baseline 0,407, nhưng bộ dữ liệu
     **tự soạn ~90 câu thử**, không có dataset mở, không EDA, chỉ CSKH thấy gợi ý, không có trang đánh giá trong hệ thống.
   - A3 Bất thường nước = **luật** (z-score, nhảy bậc, 0 kéo dài), không học, đánh giá trên dữ liệu sinh.
   - S19 OCR đồng hồ: mặc định tắt.

## 1. Stack và cấu trúc

| Lớp | Thực tế trong repo |
|---|---|
| Frontend | React + TypeScript + Tailwind, Vite, PWA (`apps/web`), route trong `apps/web/src/App.tsx`, menu theo vai trò ở `app/AppShell.tsx` |
| Backend | NestJS modular monolith (`apps/api`), 12 module: `res` (căn, cá nhân, cư trú, xe), `fee`, `pay`, `mtr` (đồng hồ nước), `tkt` (phản ánh, sự cố khẩn), `mnt` (bảo trì), `amn` (tiện ích), `qr` (QR, chốt), `ntf` (thông báo), `ops` (báo cáo, nhật ký), `cfg`, `ai` (a1, kb, anomaly, gateway, control) |
| DB | PostgreSQL 17, 54 migration (`db/migrations`), Kysely, 3 vai DB (`sa_owner`, `sa_app`, `sa_retention`) |
| Phân quyền | `@RequireAction('…')` trên từng route + kiểm phạm vi tòa/căn trong service; bảng quyền `grants.ts` (~150 hành động) |
| Hạ tầng | Docker Compose; online: VPS + Cloudflare + Caddy, staging và prod |
| AI | AI Gateway nội bộ, Kill Switch, LLM ngoài tắt (D-122 Gemini mặc định OFF) |

Vai trò hiện có (9): `RESIDENT`, `ADMIN_CSKH` (Hành chính/CSKH), `BQL_HEAD` (Trưởng/phó BQL), `BQT_REP` (Ban quản trị),
`ACCOUNTANT`, `TREASURER` (Thủ quỹ), `TECH`, `GUARD`, `SYSADMIN`.

## 2. Chạy thử: lệnh và lỗi gặp

| Bước | Lệnh | Kết quả |
|---|---|---|
| Docker | khởi động Docker Desktop, `docker compose up -d` | Docker chưa chạy lúc đầu (lỗi pipe `dockerDesktopLinuxEngine`); sau khi mở thì DB healthy |
| Sao lưu DB cũ | `pg_dump` vào scratchpad | 561 KB, DB `smart_apartment` của bạn **không bị đụng** |
| DB kiểm thử riêng | `db:reset` trỏ sang database mới `sa_audit` | migrate + seed OK: 2 tòa, 120 căn, 14 cá nhân, 5 cư trú, 11 tài khoản |
| Build API | `npx nest build` | OK, không lỗi |
| Chạy API | `node dist/main.js` | OK, `/api/v1/ready` = 200 |
| Chạy web | `npx vite` | OK (Vite 8.3.4) |
| Console | trang đăng nhập | 1 lỗi 401 `/auth/me` khi chưa đăng nhập (bình thường) |
| Dò menu tự động | 8 vai trò, mọi mục menu | **không trang nào lỗi/trắng**; trang "Sự cố khẩn" và trang chủ cư dân hiện "chưa cấu hình" số điện thoại trực |

Ghi chú: seed cơ sở **rất ít dữ liệu** (không có kỳ phí, hóa đơn, lịch sử nước), nên nhiều bảng hiển thị trống khi demo cục bộ;
seed online (`db/seed/online.mjs`) có nhiều hơn.

## 3. Bảng AUDIT theo chức năng

Mức: **Hỏng** = luồng không đi hết được trên giao diện; **Sơ sài** = chạy nhưng thiếu phần bắt buộc theo yêu cầu mới; **OK**.

| # | Chức năng | Vai trò | FE | API | DB | E2E | Lỗi cụ thể (file:dòng) | Mức |
|---|---|---|---|---|---|---|---|---|
| 1 | Cư dân tự khai báo cư trú | Cư dân → BQL | Không | Không (cư dân `POST /residencies` = 403) | Không có bảng yêu cầu | Không | `grants.ts`: `residency.create` chỉ cấp cho ADMIN_CSKH, BQL_HEAD; cư dân vào `/res` thấy "Không có quyền quản lý cư trú" | **Hỏng** |
| 2 | Hồ sơ cá nhân đầy đủ (ngày sinh, giới tính, CCCD, quê quán, ảnh CCCD, thành viên hộ) | Cư dân, CSKH, BQL | Chỉ 3 trường | `CreatePersonDto` chỉ `full_name, phone, email` | `person` 3 cột | — | `apps/api/src/modules/res/people/people.dto.ts:100-125`, DBML `Table person` | **Sơ sài** |
| 3 | CSKH lập cư trú → BQL duyệt/từ chối có lý do | CSKH, BQL | Có (tab "Chờ duyệt") | Có | Có | **Chạy** (API: tạo 201 → BQL thấy 1 chờ duyệt → duyệt 200; CSKH tự duyệt = 403) | — | OK |
| 4 | Cư dân nhận thông báo khi cư trú được duyệt/từ chối | Cư dân | — | Không phát | — | Không | `residency.service.ts` không gọi `NotificationPort` | **Hỏng** |
| 5 | Gửi phản ánh có ảnh (≤ 3 ảnh) | Cư dân | Có | Có | Có | Chạy | — | OK |
| 6 | Mở chi tiết phản ánh từ danh sách | Cư dân, CSKH, BQL, KT | Có nhưng khó thấy | Có | Có | Chạy kém | Chỉ ô mã `#id` là link (`features/tkt/TicketPage.tsx:209-217`); chi tiết render dưới danh sách, không cuộn tới (`TicketPage.tsx:241-243`) | **Hỏng (UX)** |
| 7 | Vòng đời phản ánh: Mới → Tiếp nhận → Phân công → (BQL duyệt nếu cần) → Đang xử lý → Chờ xác nhận → Đóng / Mở lại | 5 vai trò | Có | Có | Có | Chạy (API, DEMO-02) | "Hoàn thành" bắt buộc ảnh trước/sau (đúng nghiệp vụ) | OK |
| 8 | Trao đổi bình luận cư dân ↔ BQL/KT trên phản ánh | Cư dân, CSKH, KT | Không | Không | Không | Không | Không có route `/tickets/{id}/comments` | **Hỏng (thiếu)** |
| 9 | Cư dân đánh giá khi đóng phản ánh | Cư dân | Không | Không | Không | — | `confirm` không nhận điểm | **Sơ sài** |
| 10 | Thông báo trong app khi phản ánh đổi trạng thái | Cư dân | — | Chỉ Web Push | — | Không | `ticket.service.ts:1108-1113` → `pushTicketUpdate` (push mặc định tắt) | **Hỏng** |
| 11 | AI gợi ý loại/ưu tiên/đội phản ánh | CSKH | Có (trong chi tiết) | Có | Có | Chạy (gợi ý "water", conf ≈ 0,9) | Dữ liệu tự soạn, không trang đánh giá | **Sơ sài** |
| 12 | Tạo QR khách | Cư dân | Có | Có (trả `token`) | Có | Chạy nhưng **không thấy QR** | Khối `ShownPass` ở đầu trang (`features/qr/AccessPassPage.tsx:181`), không `scrollIntoView`, không nút tải PNG; danh sách QR cũ không xem lại được (token chỉ trả một lần) | **Hỏng (UX)** |
| 13 | Bảo vệ quét/nhập mã QR, ghi log | Bảo vệ | Có (camera + nhập tay) | Có | Có | Chạy (check → `would_allow: true`) | — | OK |
| 14 | Cư dân thấy "khách đã đến" | Cư dân | Một phần (lượt còn giảm) | `/gate/scan-logs` = 403 cho cư dân | — | — | Không có thông báo khi khách vào | **Sơ sài** |
| 15 | QR chuyển đồ/thi công (BQL duyệt mới cấp) | Cư dân, CSKH/BQL, Bảo vệ | Có | Có | Có | Chạy (DEMO-04) | — | OK |
| 16 | Kế toán lập kỳ phí, nhập chỉ số nước, lập & phát thông báo phí (duyệt nhiều cấp) | KT, BQL, BQT | Có | Có | Có | Chạy (DEMO-01) | Seed cơ sở không có kỳ phí nên demo cục bộ trống | OK |
| 17 | Cư dân xem hóa đơn/công nợ, tạo QR VietQR | Cư dân | Có | Có | Có | Chạy (DEMO-09) | — | OK |
| 18 | Kế toán xác nhận khoản cư dân báo đã chuyển | KT ← Cư dân | **Không** | Không có danh sách `awaiting_confirmation` | Có trạng thái | **Đứt** | `pay/gateway.service.ts:348` đặt `awaiting_confirmation`; không màn hình nào đọc; hoàn tất chỉ qua webhook/`payment-gateway/simulate` của SYSADMIN | **Hỏng** |
| 19 | Upload minh chứng chuyển khoản | Cư dân | Không | Không | Không | — | — | **Hỏng (thiếu)** |
| 20 | Ghi thu thủ công, phân bổ, biên nhận, công nợ, nhắc nợ, đóng sổ | KT, Thủ quỹ, BQL | Có | Có | Có | Chạy (DEMO-01/06) | — | OK |
| 21 | Thông báo chung (soạn → BQL duyệt → phát) | CSKH, BQL, Cư dân | Có | Có | Có | Chạy | — | OK |
| 22 | Xe và thẻ (đăng ký → duyệt, bảo vệ tra cứu) | Cư dân, CSKH/BQL, Bảo vệ | Có | Có | Có | Chạy | — | OK |
| 23 | Tiện ích (đặt, duyệt, hạn mức, đóng bảo trì) | Cư dân, CSKH, BQL | Có | Có | Có | Chạy (DEMO-05) | — | OK |
| 24 | Bảo trì định kỳ (kế hoạch → duyệt → phiếu → checklist, QR thiết bị) | KT, BQL, BQT | Có | Có | Có | Chạy (DEMO-03) | — | OK |
| 25 | Sự cố khẩn | mọi vai trò nhân viên + cư dân | Có | Có | Có | Chạy | Số điện thoại trực "chưa cấu hình" trong seed | **Sơ sài (cấu hình)** |
| 26 | Bất thường nước (A3) | BQL, KT, Kỹ thuật | Có | Có | Có | Chạy | Luật, không học | **Sơ sài** |
| 27 | Hỏi đáp nội quy (A2) | Cư dân | Có | Có | Có | Chạy nhưng **4/5 câu diễn đạt tự nhiên bị từ chối** | `ai/kb/retrieval.ts:17-18` (`requiredMatches`) | **Hỏng (theo GVHD: phải bỏ)** |
| 28 | Dashboard khi đăng nhập theo vai trò | tất cả | Không | Có dữ liệu rải rác (báo cáo) | — | — | `app/RoleShell.tsx:51-56` chỉ in "Chọn một chức năng trong menu" | **Hỏng (thiếu)** |
| 29 | Chủ hộ khác thành viên (thành viên không sửa hồ sơ hộ) | Cư dân | — | Không phân biệt | `residency.type` có `owner/tenant/cohabitant` | — | Quyền gắn vai trò `RESIDENT`, không xét loại cư trú | **Sơ sài** |
| 30 | Văn bản kiểu "đang phát triển" | Cư dân | — | — | — | — | `features/res/HistoryPage.tsx`: "Các chức năng nghiệp vụ sẽ xuất hiện khi được triển khai."; menu "Lịch sử của tôi" hiện cả cho vai trò nhân viên (trang gần như trống) | **Sơ sài** |
| 31 | Quản trị tài khoản, vai trò, nhật ký thao tác, điều khiển AI | SYSADMIN, BQL | Có | Có | Có | Chạy | — | OK |
| 32 | Báo cáo vận hành, xuất báo cáo | BQL, KT, BQT | Có | Có | Có | Chạy | Chưa có biểu đồ | OK |

### 3.1 Luồng hai chiều cư dân ↔ BQL (yêu cầu kiểm riêng)

| Luồng | Lưu DB | Phía xử lý có màn hình | Trạng thái về lại cư dân | Thông báo |
|---|---|---|---|---|
| Cư trú | Có (khi CSKH lập); cư dân **không gửi được** | Có (BQL tab Chờ duyệt) | Cư dân không có trang xem cư trú/lý do từ chối | Không |
| Thanh toán | Có (`payment_intent`) | **Không** (kế toán không thấy "chờ xác nhận") | Chỉ khi webhook/mô phỏng | Không |
| Phản ánh | Có | Có (CSKH/BQL/KT) | Có (trạng thái, tiến trình) | Chỉ Web Push (tắt) |
| QR khách | Có | Có (bảo vệ) | Lượt còn giảm | Không |
| Chuyển đồ | Có | Có (CSKH/BQL duyệt, bảo vệ xem) | Có | Không rõ |

### 3.2 Đã thử bằng API (local, DB `sa_audit`)
Đăng nhập 8 vai trò = 200. Cư trú: CSKH tạo 201 → BQL danh sách chờ = 1 → BQL duyệt 200. Phản ánh: cư dân tạo 201 → AI gợi ý
`water` (ml_local, conf ≈ 0,9) → CSKH phân loại 200 → phân công 200 → KT bắt đầu 200 → KT hoàn thành 422 (thiếu ảnh, đúng luật).
QR: tạo 201 có `token` → bảo vệ kiểm 200 `would_allow`. Hỏi đáp: 1/5 câu được trả lời.

### 3.3 Kiểm chéo quyền (đã thử)
Cư dân `GET /accounts` 403 · cư dân `GET /audit-logs` 403 · bảo vệ `GET /receivables` 403 · kỹ thuật `GET /persons` 403 ·
kế toán duyệt cư trú 403 · cư dân tạo cư trú 403. Frontend chặn route: cư dân vào `/res` thấy trang "Không có quyền".

## 4. Dò menu theo vai trò (tự động, mọi mục)

| Vai trò | Số mục | Ghi chú |
|---|---|---|
| Cư dân | 11 | QR, phản ánh lỗi UX như §3; trang chủ còn câu "sẽ triển khai" |
| BQL | 22 | Tải đủ; trang chủ trống; có mục "Lịch sử của tôi" không dùng được với nhân viên |
| CSKH | 12 | Tải đủ |
| Kế toán | 13 | Có "Ghi thu", "Ngoại lệ chuyển khoản QR" nhưng không có "Chờ xác nhận" |
| Kỹ thuật | 9 | "Việc được giao", bảo trì, quét QR thiết bị |
| Bảo vệ | 6 | Quét QR (camera + nhập tay), nhật ký, tra xe |
| Quản trị HT | 13 | Có "Cổng thanh toán QR" (nút mô phỏng ngân hàng); **trang dev "Trang thử QR (PoC-6)" còn trong menu sản phẩm** → ẩn |
| Thủ quỹ | 9 | Tải đủ; trang "Công nợ" gần như trống (57 ký tự) với seed cơ sở |
| Ban quản trị | 10 | Chỉ xem/duyệt tổng hợp; "Sự cố khẩn" hiện "chưa cấu hình" |

## 5. Vai trò: đối chiếu danh sách chuẩn của bạn

| Danh sách bạn đưa | Hệ thống hiện có | Đề xuất |
|---|---|---|
| Admin hệ thống | `SYSADMIN` | Giữ. Thêm: cấu hình tòa/tầng/căn đang nằm ở CSKH/BQL (`unit.write`) — giữ như cũ, không chuyển (đỡ rủi ro) |
| Ban quản lý | **Tách 2**: `ADMIN_CSKH` (tiếp nhận, lập) + `BQL_HEAD` (duyệt) | **Giữ tách** vì "người lập ≠ người duyệt" (D-072) là điểm cộng khi phản biện; trong tài liệu gọi chung "Ban quản lý" gồm 2 vai trò con |
| Kế toán | `ACCOUNTANT` + `TREASURER` (thủ quỹ) | Giữ cả hai; thủ quỹ = ghi thu tiền mặt. Kế toán thêm màn "Chờ xác nhận chuyển khoản" |
| Kỹ thuật / Bảo trì | `TECH` | Giữ; thêm bình luận trên phản ánh |
| Bảo vệ | `GUARD` | Giữ; thêm "báo sự cố an ninh" = đã có qua Sự cố khẩn |
| Cư dân – Chủ hộ / Thành viên | `RESIDENT` (một vai trò) | **Không thêm vai trò mới**; phân biệt bằng `residency.type` (`owner` = chủ hộ). Thành viên/người thuê: không khai báo hồ sơ hộ, không sửa thành viên |
| (không có trong danh sách) | `BQT_REP` Ban quản trị | Giữ: Luật Nhà ở yêu cầu hội nghị nhà chung cư bầu BQT, duyệt kinh phí bảo trì/biểu phí — GVHD có thể hỏi |

## 6. Ma trận Vai trò × Chức năng (BẢN NHÁP — hợp đồng nghiệm thu, cần bạn duyệt)

Ký hiệu: X=Xem, T=Tạo, S=Sửa, D=Duyệt/xác nhận, Xo=Xóa/hủy/thu hồi, —=Không. "Mới" = sẽ làm trong kế hoạch.
Cột "Hiện trạng": Chạy / Lỗi / Chưa có.

| Chức năng | Chủ hộ | Thành viên | CSKH | BQL | Kế toán | Thủ quỹ | Kỹ thuật | Bảo vệ | BQT | QTHT | Hiện trạng |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Khai báo cư trú cả hộ (mới) | T, X | X (của mình) | X, S | D (duyệt/từ chối) | — | — | — | — | — | — | Chưa có |
| Hồ sơ cá nhân mở rộng + ảnh CCCD (mới) | T, X | X | X, T, S | X, S | — (chỉ tên) | — | — | — | — | — | Chưa có |
| Quan hệ cư trú (lập, kết thúc) | X | X | T, Xo | D, Xo | — | — | — | — | — | — | Chạy |
| Căn hộ, tòa, tầng | X (căn mình) | X | T, S | T, S | X | — | — | — | — | — | Chạy |
| Phản ánh: gửi kèm ảnh | T, X | T, X | T (thay cư dân) | X | — | — | — | — | X (tổng hợp) | — | Chạy |
| Phản ánh: xem chi tiết | X | X | X | X | — | — | X (được giao) | — | — | — | Lỗi UX |
| Phản ánh: phân loại, phân công | — | — | T, S | D (duyệt phân công) | — | — | — | — | — | — | Chạy |
| Phản ánh: cập nhật tiến độ + ảnh | — | — | — | — | — | — | S | — | — | — | Chạy |
| Phản ánh: bình luận (mới) | T, X | T, X | T, X | T, X | — | — | T, X | — | — | — | Chưa có |
| Phản ánh: xác nhận đóng + đánh giá (mới đánh giá) | D | D | — | — | — | — | — | — | — | — | Một phần |
| AI phân loại/ưu tiên/trùng (mới) | X (gợi ý loại) | X | X, D | X | — | — | — | — | — | X (đánh giá) | Sơ sài |
| QR khách: tạo, hiện, tải, thu hồi | T, X, Xo | T, X, Xo | X, Xo | X, Xo | — | — | — | — | — | — | Lỗi UX |
| Quét/kiểm QR, log ra vào | X (khách của mình, mới) | X | X | X | — | — | — | T, X | — | — | Chạy |
| Chuyển đồ/thi công | T, X | T, X | D | D | — | — | — | X | — | — | Chạy |
| Xe và thẻ | T, X | T, X | D | D | X | — | — | X (tra cứu) | — | — | Chạy |
| Tiện ích | T, X, Xo | T, X, Xo | D | X, S | — | — | — | — | — | S (cấu hình) | Chạy |
| Biểu phí | — | — | — | D | T, S | — | — | — | D | T, S | Chạy |
| Chỉ số nước | X (tiêu thụ, mới) | X | — | D (sửa sai) | T | T | T, D | — | — | — | Chạy |
| Thông báo phí (lập → duyệt → phát) | X | X | X | D | T | T | — | — | D | — | Chạy |
| Thanh toán VietQR + báo đã chuyển + minh chứng (mới) | T, X | X | — | — | — | — | — | — | — | — | Một phần |
| Xác nhận chuyển khoản (mới) | X (trạng thái) | X | — | X | D | D | — | — | — | — | Chưa có |
| Ghi thu, công nợ, nhắc nợ, biên nhận | X (của căn) | X | X | X | T, X | T, X | — | — | X (tổng hợp) | — | Chạy |
| Điều chỉnh/hoàn tiền | — | — | — | D | T | T | — | — | D | — | Chạy |
| Thông báo chung | X | X | T | D | — | — | — | — | — | — | Chạy |
| Thông báo cá nhân khi đổi trạng thái (mới) | X | X | X | X | X | X | X | X | — | — | Chưa có |
| Sự cố khẩn | T | T | T, S | D, Xo | — | — | T, S | T, S | X | — | Chạy |
| Bảo trì định kỳ, QR thiết bị | — | — | — | D | — | — | T, S | — | D | — | Chạy |
| Bất thường tiêu thụ (AI) | X (căn mình, mới) | X | — | X | X | — | X, D (kết luận) | — | X (tổng hợp) | — | Sơ sài |
| Trợ lý hỏi đáp (thay chatbot) | T (hỏi) | T | — | — | — | — | — | — | — | S (cấu hình) | Lỗi |
| Dashboard theo vai trò (mới) | X | X | X | X | X | X | X | X | X | X | Chưa có |
| Trang Đánh giá mô hình (mới) | — | — | — | X | — | — | — | — | X | X | Chưa có |
| Tài khoản, vai trò, nhật ký thao tác | — | — | — | X (nhật ký) | — | — | — | — | X (tổng hợp) | T, S, Xo | Chạy |

## 7. Giai đoạn 3 — Khảo sát dataset mở và đề xuất module thông minh

### 7.1 Dataset mở liên quan (kiểm 06/12/2026)

License ghi "SOURCE CLAIM" khi chỉ thấy qua trang danh mục/bài báo, chưa đọc tệp license gốc.

| # | Tên | Nguồn | Kích thước | Nội dung | Bài toán người ta giải | License | Áp dụng vào hệ thống |
|---|---|---|---|---|---|---|---|
| D1 | NYC HPD Housing Maintenance Code Complaints and Problems | [data.cityofnewyork.us/d/ygpa-z7cr](https://catalog.data.gov/dataset/housing-maintenance-code-complaints-and-problems) | hàng triệu khiếu nại (cập nhật liên tục) | Khiếu nại **của cư dân chung cư** về hư hỏng căn: loại sự cố (nước, điện, sưởi, thang máy, cửa, sơn, côn trùng…), trạng thái, ngày mở/đóng | Phân loại sự cố, thời gian xử lý, dự báo khối lượng | NYC.gov Terms of Use (công khai, ghi nguồn; không phải CC — SOURCE CLAIM) | **Rất sát**: lấy **bảng phân loại sự cố**, phân phối loại, thời gian xử lý để làm EDA, đặt nhãn tiếng Việt, dự báo SLA |
| D2 | NYC 311 Service Requests (2020–nay `erm2-nwe9`; 2010–2019 `76ig-c548`) | [catalog.data.gov](https://catalog.data.gov/dataset/311-service-requests-from-2010-to-present) | hàng chục triệu bản ghi | Loại khiếu nại, mô tả ngắn, cơ quan xử lý, loại địa điểm (có "Residential Building"), thời điểm tạo/đóng | Phân loại & định tuyến khiếu nại, dự báo thời gian đóng, dự báo nhu cầu | NYC.gov Terms of Use (catalog ghi "license not specified") | Định tuyến đội xử lý; **thí nghiệm chuyển ngôn ngữ**: huấn luyện trên mô tả tiếng Anh, thử trên câu tiếng Việt qua embedding đa ngữ |
| D3 | UCI Individual Household Electric Power Consumption | [archive.ics.uci.edu/dataset/235](https://archive-beta.ics.uci.edu/dataset/235/individual+household+electric+power+consumption) | 2.075.259 dòng, 1 phút, ~4 năm, 1 hộ | Công suất, điện áp, 3 nhóm đồng hồ con | Dự báo tải, phát hiện bất thường | CC BY 4.0 | Minh họa dự báo tiêu thụ hộ gia đình (chỉ 1 hộ) |
| D4 | ASHRAE Great Energy Predictor III | Kaggle (cuộc thi 2019) | ~1.448 tòa, theo giờ 2016–2017, 4 loại đồng hồ | Điện, nước lạnh, hơi, nước nóng + thời tiết + siêu dữ liệu tòa | Dự báo tiêu thụ năng lượng tòa nhà | Luật cuộc thi Kaggle (cần đọc lại) | Dự báo tiêu thụ cấp tòa |
| D5 | Building Data Genome Project 2 | [github buds-lab](https://zenodo.org/record/3887306) | 3.053 đồng hồ, 1.636 tòa, theo giờ 2016–2017, ~595 MB | Điện, nước, gas, hơi… tòa không phải nhà ở | Benchmark dự báo, phân cụm, bất thường | GitHub ghi "other", một bài báo ghi MIT (SOURCE CLAIM, phải kiểm) | Có **đồng hồ nước** theo giờ → thử phát hiện bất thường nước |
| D6 | LEAD1.0 (Large-scale Energy Anomaly Detection) | [arXiv 2203.17256](https://arxiv.org/pdf/2203.17256), bản Kaggle 406 tòa | 1.413 chuỗi điện 1 năm theo giờ (Kaggle: 200 train/206 test) | **Có nhãn điểm bất thường** do chuyên gia gán | Benchmark 8 phương pháp phát hiện bất thường | Kaggle (cần đọc) | **Đánh giá định lượng** bộ phát hiện bất thường (precision/recall/F1 trên nhãn thật) thay cho dữ liệu tự sinh |
| D7 | Smart Meter Water Consumption Measurements | [zenodo 7506076](https://zenodo.org/records/7506076) | 17 hộ Đức, 9/2021–9/2022, tần số cao | Chỉ số nước cộng dồn từng hộ | Mẫu tiêu thụ, rò rỉ | Chưa xác nhận (xem trang Zenodo) | Hồ sơ tiêu thụ nước theo hộ, sinh chuỗi tháng cho căn hộ demo |
| D8 | AMPds2 | [PMC4896126](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4896126/) (Harvard Dataverse) | 1 nhà, 2 năm, theo phút | Điện, **nước**, gas | Phân rã tải, dự báo, bất thường | CC BY 4.0 (SOURCE CLAIM) | Nước + điện của một hộ |
| D9 | UCI Appliances Energy Prediction | [archive.ics.uci.edu/dataset/374](https://archive.ics.uci.edu/dataset/374) | ~19.7k dòng, 10 phút, 4,5 tháng | Điện thiết bị + nhiệt độ/độ ẩm từng phòng | Hồi quy tiêu thụ | CC BY 4.0 | Ít liên quan nghiệp vụ BQL |
| D10 | UCI Default of Credit Card Clients | archive.ics.uci.edu (id 350) | 30.000 khách, 24 thuộc tính | Lịch sử trả nợ 6 tháng | Dự đoán vỡ nợ | CC BY 4.0 | Đại diện cho bài toán **trễ hạn phí**; khác miền (thẻ tín dụng) |
| D11 | UCI AI4I 2020 Predictive Maintenance | archive.ics.uci.edu (id 601) | 10.000 dòng | Cảm biến máy, 5 kiểu hỏng | Dự đoán hỏng thiết bị | CC BY 4.0 | Hệ thống không có cảm biến thang máy/bơm → khó gắn thật |
| M1 | Mô hình `intfloat/multilingual-e5-small` | [huggingface](https://huggingface.co/intfloat/multilingual-e5-small/blob/main/README.md) | ~118M tham số, có bản ONNX | Embedding câu đa ngữ (có tiếng Việt) | Tìm kiếm ngữ nghĩa, phân loại | MIT | Lõi chung cho phân loại, phát hiện trùng, hỏi đáp ngữ nghĩa; chạy **cục bộ** (D-022) |

Không tìm thấy dataset mở **tiếng Việt** về phản ánh chung cư. Dữ liệu tiếng Việt phải **tự tạo và gán nhãn**, ghi rõ cách sinh (§7.3).

### 7.2 Đề xuất 6 tính năng thông minh

Điểm 1–5: (a) thông minh thật, (b) gắn nghiệp vụ, (c) khả thi trong ~36 giờ (cùng P0), (d) ấn tượng demo.

| # | Tính năng | Vấn đề & người hưởng lợi | Dữ liệu | Phương pháp (baseline → nâng cao) | Chỉ số | Gắn vào luồng | Giờ | Rủi ro | a | b | c | d | Tổng |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| I1 | **Phân loại, ưu tiên, định tuyến và phát hiện trùng phản ánh** | CSKH mất thời gian đọc & chuyển; trùng phản ánh cùng sự cố (thang máy tầng 5 do 10 hộ báo). Lợi: CSKH, BQL, cư dân | D1/D2 (taxonomy, EDA, thí nghiệm chuyển ngữ) + bộ tiếng Việt ~1.500 câu có nhãn | TF-IDF + LR (đã có) → **e5 embedding + LR**; trùng: cosine embedding + ngưỡng chọn trên tập cặp | Accuracy, macro-F1, confusion matrix, recall ca khẩn; trùng: precision/recall/F1 cặp, ROC | Khi cư dân gửi: hiện loại dự đoán cho cư dân xác nhận; CSKH thấy gợi ý + "có thể trùng #12" và gộp | 8 | Dữ liệu tiếng Việt tự sinh dễ "dễ quá" → cần tập thử do người viết, tách riêng | 5 | 5 | 4 | 5 | **19** |
| I2 | **Trợ lý hỏi đáp ngữ nghĩa (RAG truy xuất) + tra dữ liệu cá nhân** (thay chatbot) | Cư dân hỏi nội quy/biểu phí/công nợ/tiến độ phản ánh bằng câu tự nhiên. Lợi: cư dân, CSKH | Tài liệu nội quy, biểu phí, quy trình (tự soạn có phiên bản) + bộ thử ≥ 150 câu diễn đạt lại | Từ khóa (cũ, làm baseline) → **hybrid BM25 + e5**, trích đoạn có nguồn; ý định cá nhân bằng bộ phân loại học (e5 + LR) gọi API sẵn có theo quyền người hỏi | Recall@k, MRR, tỷ lệ trả lời đúng nguồn, từ chối đúng, accuracy ý định | Trang Hỏi đáp; câu "tháng này tôi còn nợ bao nhiêu" trả số thật từ `receivables` của căn mình | 7 | Phải giữ chặn rò dữ liệu căn khác; LLM sinh câu trả lời để OFF (D-122) | 4 | 5 | 4 | 5 | **18** |
| I3 | **Phát hiện bất thường + dự báo tiêu thụ nước** (nâng A3) | Rò rỉ, đồng hồ hỏng, hóa đơn bất ngờ. Lợi: BQL, kỹ thuật, cư dân | D6 (nhãn thật) để đánh giá, D5/D7 để học mẫu; lịch sử nước seed | z-score/luật (đã có) → **Isolation Forest / dự báo LightGBM + phần dư**; dự báo tháng tới: seasonal naive → hồi quy | Precision/recall/F1 trên LEAD; MAPE dự báo | Cờ "cần kiểm tra" cho BQL/kỹ thuật; cư dân thấy "dự báo tháng tới" | 7 | Dữ liệu điện thương mại ≠ nước căn hộ; chạy Isolation Forest trong Node phải tự viết | 5 | 4 | 3 | 4 | 16 |
| I4 | Dự đoán nguy cơ trễ hạn phí | Nhắc nợ sớm. Lợi: kế toán | D10 (khác miền) + lịch sử thanh toán sinh | LR → GBM | AUC, precision@k | Danh sách "nên nhắc sớm" | 5 | Dữ liệu sinh = mô hình học lại luật sinh; vấn đề đạo đức gắn nhãn cư dân | 3 | 4 | 4 | 3 | 14 |
| I5 | Dự báo thời gian xử lý / nguy cơ trễ hạn phiếu | BQL biết phiếu nào sắp trễ. Lợi: BQL | D1/D2 (có ngày mở/đóng thật) | Trung vị theo loại → GBM hồi quy/phân loại | MAE, AUC trễ hạn | Badge "nguy cơ trễ" trên danh sách | 5 | Khác thành phố/quy trình | 4 | 4 | 4 | 3 | 15 |
| I6 | Bảo trì dự đoán thiết bị | Giảm hỏng thang máy/bơm. Lợi: kỹ thuật | D11 | RF | F1 | Gợi ý lịch | 5 | Không có cảm biến thật → gắn nghiệp vụ yếu | 3 | 2 | 3 | 3 | 11 |

### 7.3 Dữ liệu tiếng Việt tự tạo (cho I1, I2)
- Bảng nhãn lấy từ D1/D2 (loại sự cố HPD/311) ánh xạ sang 9 nhóm đang dùng (`electric, water, elevator, security, cleaning,
  noise, parking, facility, other`) + mức ưu tiên + đội xử lý.
- Tập huấn luyện ~1.500 câu: sinh theo mẫu + diễn đạt lại (có/không dấu, viết tắt, lỗi chính tả), có sinh hỗ trợ bằng mô hình
  ngôn ngữ nhưng **chỉ dữ liệu tổng hợp, không PII** (D-022); ghi script và seed để tái lập.
- Tập thử **tách riêng, do nhóm viết tay** (~200 câu) + gộp DS-6 cũ, không trùng gần với tập học (khử trùng bằng cosine > 0,9).
- Cặp trùng/không trùng cho phát hiện trùng: ~400 cặp.

### 7.4 Khuyến nghị
- **Hướng chính: I1** — gắn vào luồng trung tâm (cư dân gửi → AI → BQL phân công → kỹ thuật), có dataset mở thật về chung cư (D1)
  để EDA, có so sánh baseline/nâng cao và confusion matrix, demo trực quan ("hệ thống đoán đúng loại và báo trùng").
- **Hướng phụ: I2** — bắt buộc vì GVHD yêu cầu bỏ chatbot cũ; dùng chung mô hình embedding với I1 nên tốn ít thêm; có số liệu
  trước/sau trên cùng bộ câu diễn đạt lại (cũ trả lời ~1/5).
- I3 làm nếu còn thời gian (dùng LEAD1.0 để có precision/recall trên nhãn thật).
- **Kỹ thuật triển khai (đề xuất)**: thư mục `ml/` Python (EDA → huấn luyện → đánh giá → xuất `metrics.json`, trọng số LR dạng JSON,
  embedding ONNX); **phục vụ trong backend Node** qua AI Gateway hiện có (không thêm container Python lên VPS 4 GB, không đổi ADR).
  Gói npm cần: một thư viện chạy ONNX/embedding cục bộ (theo D-133, nêu trong PR). Phương án thay thế: dịch vụ FastAPI riêng trong
  Compose — **đổi kiến trúc (ASK)**, không khuyến nghị vì tốn thời gian deploy.

## 8. Kế hoạch (CHỜ DUYỆT)

Thời gian còn ~36 giờ. Tổng việc ≈ 40 giờ công nếu làm tuần tự → **bắt buộc chạy song song tối đa 3 phiên** (D-129), mỗi phiên
một nhóm tệp riêng. Ước lượng là giờ công của agent, chưa gồm thời gian bạn duyệt và deploy.

| Ưu tiên | Mục | Nội dung | Giờ | Phiên |
|---|---|---|---|---|
| P0-1 | QR hiện ngay & tải được | Cuộn + focus tới QR vừa tạo, nút "Tải PNG", "Chia sẻ"; ghi rõ mã chỉ xem một lần; cư dân thấy lượt vào của khách | 1,5 | A |
| P0-2 | Phản ánh: chi tiết, bình luận, đánh giá | Cả dòng bấm được, chi tiết mở ở trang riêng/cuộn tới; bảng `ticket_comment` (thêm mới, không phá dữ liệu) + API + UI hai phía; điểm đánh giá 1–5 khi xác nhận đóng | 4 | A |
| P0-3 | Thông báo cá nhân trong app | Bảng `user_notification` (thêm mới) + chuông có số chưa đọc; phát khi: cư trú duyệt/từ chối, phản ánh đổi trạng thái/bình luận, thanh toán xác nhận/từ chối, khách quét QR | 3 | B |
| P0-4 | Cư dân khai báo cư trú cả hộ | Form mở rộng (họ tên, ngày sinh, giới tính, CCCD, quê quán, căn, quan hệ chủ hộ, thường/tạm trú, từ–đến, ảnh CCCD, thành viên) + validate; bảng `residency_request` (thêm mới); hàng chờ cho CSKH/BQL (lọc, chi tiết, duyệt/từ chối có lý do); duyệt → tạo cá nhân + cư trú; cư dân thấy trạng thái + lý do | 5 | B |
| P0-5 | Thanh toán: báo đã chuyển + minh chứng + kế toán xác nhận | Upload ảnh minh chứng; màn "Chờ xác nhận" cho kế toán/thủ quỹ; xác nhận → ghi thu qua luồng `payments` sẵn có (sổ cái không đổi); từ chối có lý do; lịch sử hai phía; trạng thái Quá hạn hiển thị theo hạn của thông báo phí | 4 (+1 review opus, D-137) | C |
| P0-6 | Dashboard theo vai trò | Trang chủ mỗi vai trò: BQL (hồ sơ chờ duyệt, phản ánh mới/quá hạn, cảnh báo), CSKH, Kế toán (công nợ, chờ xác nhận), Kỹ thuật (phiếu được giao), Bảo vệ (lượt vào hôm nay), Cư dân (nợ, phản ánh, QR) | 3 | A |
| P0-7 | Dọn nút chết/câu "sẽ triển khai" | Bỏ câu placeholder, ẩn "Lịch sử của tôi" với nhân viên, ẩn trang dev PoC-6 khỏi menu, seed số điện thoại trực | 0,5 | A |
| P0-8 | Chủ hộ vs thành viên | Chỉ chủ hộ khai báo/sửa hồ sơ hộ (kiểm `residency.type = owner` ở backend + ẩn ở FE) | 1,5 | B |
| P1-1 | `ml/` + dữ liệu | EDA D1/D2, sinh + gán nhãn bộ tiếng Việt, tập thử viết tay, script huấn luyện/đánh giá, `metrics.json` | 4 | C (sau P0-5) |
| P1-2 | I1 phân loại + trùng | e5 + LR so với TF-IDF + LR; phát hiện trùng; tích hợp form gửi phản ánh (cư dân) + chi tiết (CSKH, nút gộp) | 4 | C |
| P1-3 | I2 trợ lý ngữ nghĩa | Xóa so khớp cũ, hybrid BM25 + e5, trích nguồn, ý định cá nhân (nợ, phản ánh, phí) theo quyền; bộ thử ≥ 150 câu | 4 | B (sau P0-4) |
| P1-4 | Trang "Đánh giá mô hình" | Accuracy, macro-F1, confusion matrix, Recall@k/MRR, so baseline; đọc từ `metrics.json` | 1,5 | A |
| P2-1 | Seed demo | Vài chục căn có cư dân, hóa đơn 3 tháng, phản ánh, lịch sử nước 12 tháng | 2 | A |
| P2-2 | Dashboard BQL có biểu đồ | Phản ánh theo loại/trạng thái, công nợ, cảnh báo | (gộp P0-6) | |
| P2-3 | `DEMO.md`, `ROLE_TEST.md` | Kịch bản theo vai trò, tài khoản test (không ghi mật khẩu thật), kết quả kiểm từng ô ma trận + kiểm chéo quyền | 2 | coordinator |
| — | Kiểm thử | Mỗi mục: chạy E2E hai vai trò trên DB `sa_audit`, test API cho luồng chính; CI `checks` là cổng | trong từng mục | |
| — | Deploy | Staging → prod theo `ops/deploy/README.md` (bạn chạy `deploy` và gõ `prod <tag>`, D-141) | 1 | bạn |

Thứ tự đề xuất: P0-1, P0-7, P0-2 (phiên A) ∥ P0-3, P0-4, P0-8 (phiên B) ∥ P0-5 rồi P1-1, P1-2 (phiên C) → P1-3, P1-4, P0-6, P2.
Nếu phải cắt: giữ P0-1/2/3/5/7 + P1-1/2/3 + P1-4; P0-4 làm bản rút gọn (không thành viên hộ), P0-8 và I3 để sau.

## 9. Câu hỏi cần bạn quyết (mỗi câu có mặc định)

| # | Câu hỏi | Vì sao phải hỏi | Mặc định đề xuất |
|---|---|---|---|
| Q1 | Lưu **số CCCD, ngày sinh, quê quán và ảnh CCCD**? | PII (D-022, bảo vệ dữ liệu cá nhân); đổi thiết kế "PII tối thiểu" | Có, **chỉ dữ liệu tổng hợp**; ảnh lưu kho tệp riêng tư, chỉ CSKH/BQL xem; CCCD hiển thị che `0xx…xx12`; không gửi AI ngoài |
| Q2 | Chấp nhận thêm bảng mới (`residency_request`, `ticket_comment`, `user_notification`, cột đánh giá, minh chứng) — **chỉ thêm, không sửa/xóa dữ liệu cũ**? | Đổi schema | Có |
| Q3 | Cư dân tự khai cư trú: ai duyệt? | Quy tắc nghiệp vụ mới | CSKH kiểm tra hồ sơ → **BQL duyệt** (giữ người lập ≠ người duyệt) |
| Q4 | Kế toán xác nhận chuyển khoản thủ công khi chưa có SePay Live? | Tiền (money) — đổi luồng thu | Có; ghi thu qua `payments` sẵn có, bắt buộc minh chứng, audit; opus review theo D-137 |
| Q5 | Mô hình chạy trong backend Node (thêm 1 gói npm ONNX/embedding + tệp mô hình ~120 MB vào image) thay vì FastAPI riêng? | Kiến trúc + gói (D-133) | Có, trong Node |
| Q6 | Hướng AI: chính I1, phụ I2 (I3 nếu kịp)? | Bạn yêu cầu chọn | I1 + I2 |
| Q7 | Được dùng mô hình ngôn ngữ để **sinh** câu phản ánh tiếng Việt tổng hợp (có ghi rõ trong báo cáo), tập thử do nhóm viết tay? | Tính trung thực dữ liệu khi phản biện | Có |
| Q8 | Chạy song song 3 phiên Claude (mỗi phiên một worktree), coordinator merge? | Thời gian | Có |
| Q9 | Sau khi xong: deploy staging rồi prod trước giờ GVHD kiểm? | Bạn giữ quyền deploy prod | Bạn chạy `deploy` khi tôi báo staging đạt |
| Q10 | Ma trận §6 có đúng ý bạn? (đặc biệt: CSKH được sửa hồ sơ, Kế toán chỉ thấy họ tên) | Hợp đồng nghiệm thu | Như bảng |

## 10. Checkpoint
- Xong: khảo sát repo, chạy thử, kiểm API + giao diện 8 vai trò, bảng AUDIT, ma trận nháp, khảo sát dataset, 6 ý tưởng.
- Chưa sửa mã. DB của bạn còn nguyên (đã sao lưu); DB kiểm thử riêng `sa_audit` có thể xóa sau.
- Bước tiếp: chờ bạn trả lời §9 và duyệt §6, §8.
