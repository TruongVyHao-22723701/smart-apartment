# Use case mức nghiệp vụ — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** UC-01…UC-52 theo nhóm actor (UC-51, UC-52 thêm theo CR-012, 07/12/2026), truy vết UC → FR → P. **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

> Ký pháp UML: actor nằm ngoài ranh giới hệ thống (khung Hệ thống Smart Apartment), use case là mục tiêu của actor (không phải màn hình hay bảng), đường liền là association, `<<extend>>` chỉ dùng khi cần (UC-17 mở rộng UC-16). Actor hệ thống (`<<hệ thống>>`) là PROPOSAL.

---

## 1. Actor

| Mã trong sơ đồ | Actor | Nguồn |
|---|---|---|
| RES | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | boundary §3 |
| A04 | Trưởng/phó BQL (A-04) | boundary §3 |
| A05 | Hành chính/CSKH/lễ tân (A-05) | boundary §3 |
| A06 | Kế toán (A-06) | boundary §3 |
| A07 | Thủ quỹ (A-07) | boundary §3 |
| A08 | Kỹ thuật/bảo trì (A-08) | boundary §3 |
| A09 | Bảo vệ (A-09) | boundary §3 |
| A10 | Điều phối viên phản ánh (A-10) | boundary §3 |
| A12 | Quản trị hệ thống (A-12) | boundary §3 |
| A13 | BQT, giám sát (A-13) | boundary §3; D-018 |
| X01 | Khách/shipper/đội chuyển đồ cầm QR (X-01) | boundary §3 (không đăng nhập) |
| E02 | Kênh thông báo ngoài, mô phỏng (E-02) | boundary §8 |
| SCH | Bộ lập lịch hệ thống (actor thời gian) | PROPOSAL |
| SIM | Simulator IoT/sự kiện (E-05, giả lập) | boundary §8; D-012 |

Ghi chú: A-11 (vệ sinh/cảnh quan) **không có UC** vì chưa xác nhận có tài khoản (F-08). Khách/shipper/đội thi công (X-01) chỉ **cầm QR**, không đăng nhập (boundary §3). `SCH` và `SIM` là actor hệ thống **PROPOSAL** để biểu diễn việc tự chạy theo lịch/sự kiện (nhắc nợ, sinh việc, tự đóng ticket, mô phỏng IoT).

### G0 — Phân cấp actor cư dân

![uc-g0](../diagrams/svg/uc-g0.svg)

<details><summary>Nguồn PlantUML (uc-g0.puml)</summary>

```plantuml
@startuml
title UC-G0 Phân cấp actor cư dân
left to right direction
actor "Cư dân" as RES
actor "Chủ sở hữu (A-01)" as A01
actor "Người thuê (A-02)" as A02
actor "Thành viên, người ở cùng (A-03)" as A03
RES <|-- A01
RES <|-- A02
RES <|-- A03
note right of RES
  Cư dân là actor tổng quát dùng trong các sơ đồ nhóm.
  Quyền của A-03 hẹp hơn chủ/thuê nhưng chưa xác định (F-12).
end note
@enduml
```

</details>

## 2. Sơ đồ use case theo nhóm

### G1 — Cư trú, căn hộ, xe/thẻ, tài khoản

![uc-g1](../diagrams/svg/uc-g1.svg)

<details><summary>Nguồn PlantUML (uc-g1.puml)</summary>

```plantuml
@startuml
title UC-G1 Cư trú, căn hộ, xe/thẻ, tài khoản
left to right direction
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Quản trị hệ thống (A-12)" as a_A12
actor "Bộ lập lịch hệ thống (actor thời gian)" as a_SCH <<hệ thống>>
actor "Bảo vệ (A-09)" as a_A09
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-01\nKhai báo / tạo quan hệ cư trú" as UC01
  usecase "UC-02\nDuyệt hoặc từ chối quan hệ cư trú" as UC02
  usecase "UC-03\nKết thúc quan hệ, thu hồi quyền, đổi chủ/thuê" as UC03
  usecase "UC-04\nQuản lý dự án, tòa, tầng, căn hộ" as UC04
  usecase "UC-05\nRà soát danh sách cư dân định kỳ" as UC05
  usecase "UC-06\nĐăng ký / ngừng xe, thẻ" as UC06
  usecase "UC-07\nDuyệt xe/thẻ, khóa, báo mất, cấp lại" as UC07
  usecase "UC-08\nTra cứu xe/thẻ (chỉ đọc)" as UC08
  usecase "UC-09\nQuản lý tài khoản, vai trò, phạm vi" as UC09
  usecase "UC-10\nĐăng nhập và xem dữ liệu căn của mình" as UC10
}
a_A05 -- UC01
a_RES -- UC01
a_A04 -- UC02
a_A05 -- UC02
a_A05 -- UC03
a_A04 -- UC03
a_A05 -- UC04
a_A12 -- UC04
a_A05 -- UC05
a_SCH -- UC05
a_RES -- UC06
a_A05 -- UC07
a_A04 -- UC07
a_A09 -- UC08
a_A12 -- UC09
a_RES -- UC10
@enduml
```

</details>

### G2 — Chỉ số nước và thông báo phí

![uc-g2](../diagrams/svg/uc-g2.svg)

<details><summary>Nguồn PlantUML (uc-g2.puml)</summary>

```plantuml
@startuml
title UC-G2 Chỉ số nước và thông báo phí
left to right direction
actor "Kế toán (A-06)" as a_A06
actor "Quản trị hệ thống (A-12)" as a_A12
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "BQT, giám sát (A-13)" as a_A13
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
actor "Thủ quỹ (A-07)" as a_A07
actor "Bộ lập lịch hệ thống (actor thời gian)" as a_SCH <<hệ thống>>
actor "Kênh thông báo ngoài, mô phỏng (E-02)" as a_E02 <<hệ thống>>
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-11\nCấu hình tham số có ngày hiệu lực" as UC11
  usecase "UC-12\nNhập chỉ số nước kèm ảnh" as UC12
  usecase "UC-13\nDuyệt ngoại lệ thay/quay vòng đồng hồ" as UC13
  usecase "UC-14\nKiểm tra lần hai và khóa kỳ chỉ số" as UC14
  usecase "UC-15\nLập dự thảo thông báo phí hàng loạt" as UC15
  usecase "UC-16\nKiểm tra và duyệt phát hành thông báo phí" as UC16
  usecase "UC-17\nBQT duyệt nối tiếp (bật/tắt)" as UC17
  usecase "UC-18\nPhát hành thông báo phí" as UC18
  usecase "UC-19\nXem thông báo phí và công nợ của căn mình" as UC19
}
a_A06 -- UC11
a_A12 -- UC11
a_A04 -- UC11
a_A13 -- UC11
a_A08 -- UC12
a_A06 -- UC12
a_A07 -- UC12
a_A04 -- UC13
a_A08 -- UC13
a_A08 -- UC14
a_A04 -- UC14
a_A06 -- UC15
a_A07 -- UC15
a_A04 -- UC16
a_A06 -- UC16
a_A13 -- UC17
a_A04 -- UC18
a_SCH -- UC18
a_E02 -- UC18
a_RES -- UC19
UC17 .> UC16 : <<extend>>
note on link : nếu bước BQT được bật (FR-FEE-07)
@enduml
```

</details>

### G3 — Thu tiền, công nợ, điều chỉnh

![uc-g3](../diagrams/svg/uc-g3.svg)

<details><summary>Nguồn PlantUML (uc-g3.puml)</summary>

```plantuml
@startuml
title UC-G3 Thu tiền, công nợ, điều chỉnh
left to right direction
actor "Thủ quỹ (A-07)" as a_A07
actor "Kế toán (A-06)" as a_A06
actor "Bộ lập lịch hệ thống (actor thời gian)" as a_SCH <<hệ thống>>
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Kênh thông báo ngoài, mô phỏng (E-02)" as a_E02 <<hệ thống>>
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "BQT, giám sát (A-13)" as a_A13
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-20\nGhi nhận thu (tiền mặt, chuyển khoản, QR)" as UC20
  usecase "UC-21\nXử lý giao dịch chưa định danh / nhập sao kê tay" as UC21
  usecase "UC-22\nNhắc nợ theo lịch" as UC22
  usecase "UC-23\nXem báo cáo công nợ" as UC23
  usecase "UC-24\nĐề nghị điều chỉnh / đảo giao dịch" as UC24
  usecase "UC-25\nDuyệt điều chỉnh, thực hiện, thông báo cư dân" as UC25
}
a_A07 -- UC20
a_A06 -- UC20
a_A06 -- UC21
a_A07 -- UC21
a_SCH -- UC22
a_RES -- UC22
a_E02 -- UC22
a_A06 -- UC23
a_A04 -- UC23
a_A13 -- UC23
a_A06 -- UC24
a_A07 -- UC24
a_A04 -- UC25
a_A13 -- UC25
a_RES -- UC25
@enduml
```

</details>

### G4 — Phản ánh, sửa chữa, sự cố khẩn

![uc-g4](../diagrams/svg/uc-g4.svg)

<details><summary>Nguồn PlantUML (uc-g4.puml)</summary>

```plantuml
@startuml
title UC-G4 Phản ánh, sửa chữa, sự cố khẩn
left to right direction
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "Điều phối viên phản ánh (A-10)" as a_A10
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
actor "Bộ lập lịch hệ thống (actor thời gian)" as a_SCH <<hệ thống>>
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Bảo vệ (A-09)" as a_A09
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-26\nGửi phản ánh" as UC26
  usecase "UC-27\nTiếp nhận, phân loại, gộp ticket trùng" as UC27
  usecase "UC-28\nPhân công, xử lý work order, cập nhật hộ nhà thầu" as UC28
  usecase "UC-29\nXác nhận hoàn tất / mở lại / tự đóng" as UC29
  usecase "UC-30\nTheo dõi hạn xử lý và báo cáo ticket" as UC30
  usecase "UC-31\nBáo và xử lý sự cố khẩn" as UC31
}
a_RES -- UC26
a_A05 -- UC26
a_A10 -- UC27
a_A05 -- UC27
a_A10 -- UC28
a_A08 -- UC28
a_A05 -- UC28
a_RES -- UC29
a_SCH -- UC29
a_A10 -- UC30
a_A04 -- UC30
a_SCH -- UC30
a_A09 -- UC31
a_A08 -- UC31
a_A05 -- UC31
a_A04 -- UC31
a_RES -- UC31
@enduml
```

</details>

### G5 — Bảo trì, QR checkpoint, ra vào

![uc-g5](../diagrams/svg/uc-g5.svg)

<details><summary>Nguồn PlantUML (uc-g5.puml)</summary>

```plantuml
@startuml
title UC-G5 Bảo trì, QR checkpoint, ra vào
left to right direction
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "BQT, giám sát (A-13)" as a_A13
actor "Bộ lập lịch hệ thống (actor thời gian)" as a_SCH <<hệ thống>>
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Khách/shipper/đội chuyển đồ cầm QR (X-01)" as a_X01
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "Bảo vệ (A-09)" as a_A09
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-32\nQuản lý thiết bị chung và lập kế hoạch bảo trì" as UC32
  usecase "UC-33\nThực hiện bảo trì: quét QR thiết bị, checklist, ảnh" as UC33
  usecase "UC-34\nXác nhận kết quả và theo dõi quá hạn bảo trì" as UC34
  usecase "UC-35\nTạo / thu hồi QR khách, shipper" as UC35
  usecase "UC-36\nYêu cầu và duyệt chuyển đồ / thi công" as UC36
  usecase "UC-37\nQuét và xác nhận tại chốt, nhập bù" as UC37
}
a_A08 -- UC32
a_A04 -- UC32
a_A13 -- UC32
a_A08 -- UC33
a_SCH -- UC33
a_A04 -- UC34
a_A08 -- UC34
a_RES -- UC35
a_X01 -- UC35
a_RES -- UC36
a_A05 -- UC36
a_A04 -- UC36
a_A09 -- UC37
a_X01 -- UC37
@enduml
```

</details>

### G6 — Thông báo và đặt tiện ích

![uc-g6](../diagrams/svg/uc-g6.svg)

<details><summary>Nguồn PlantUML (uc-g6.puml)</summary>

```plantuml
@startuml
title UC-G6 Thông báo và đặt tiện ích
left to right direction
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Kênh thông báo ngoài, mô phỏng (E-02)" as a_E02 <<hệ thống>>
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Quản trị hệ thống (A-12)" as a_A12
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-38\nSoạn, duyệt, phát thông báo theo phạm vi" as UC38
  usecase "UC-39\nNhận, đọc thông báo; theo dõi chưa đọc" as UC39
  usecase "UC-40\nQuản lý danh mục tiện ích và đóng bảo trì" as UC40
  usecase "UC-41\nĐặt / hủy tiện ích" as UC41
  usecase "UC-42\nDuyệt lượt đặt (tiện ích cấu hình cần duyệt)" as UC42
}
a_A05 -- UC38
a_A04 -- UC38
a_E02 -- UC38
a_RES -- UC39
a_A05 -- UC39
a_A12 -- UC40
a_A05 -- UC40
a_RES -- UC41
a_A05 -- UC42
@enduml
```

</details>

### G7 — AI, OCR, IoT giả lập (Đợt 3–5)

![uc-g7](../diagrams/svg/uc-g7.svg)

<details><summary>Nguồn PlantUML (uc-g7.puml)</summary>

```plantuml
@startuml
title UC-G7 AI, OCR, IoT giả lập (Đợt 3–5)
left to right direction
actor "Điều phối viên phản ánh (A-10)" as a_A10
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
actor "Kế toán (A-06)" as a_A06
actor "Simulator IoT/sự kiện (E-05, giả lập)" as a_SIM <<hệ thống>>
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-43\nNhận gợi ý phân loại phản ánh (A1)" as UC43
  usecase "UC-44\nHỏi đáp nội quy có trích dẫn (A2)" as UC44
  usecase "UC-45\nQuản lý tài liệu nội quy/FAQ" as UC45
  usecase "UC-46\nXem và đóng cờ bất thường chỉ số nước (A3)" as UC46
  usecase "UC-47\nĐọc chỉ số từ ảnh bằng OCR, người xác nhận (A4)" as UC47
  usecase "UC-48\nMô phỏng sự kiện thiết bị IoT" as UC48
}
a_A10 -- UC43
a_RES -- UC44
a_A05 -- UC45
a_A04 -- UC45
a_A08 -- UC46
a_A06 -- UC46
a_A04 -- UC46
a_A08 -- UC47
a_SIM -- UC48
@enduml
```

</details>

### G8 — Nhật ký và báo cáo

![uc-g8](../diagrams/svg/uc-g8.svg)

<details><summary>Nguồn PlantUML (uc-g8.puml)</summary>

```plantuml
@startuml
title UC-G8 Nhật ký và báo cáo
left to right direction
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Quản trị hệ thống (A-12)" as a_A12
actor "BQT, giám sát (A-13)" as a_A13
actor "Kế toán (A-06)" as a_A06
actor "Thủ quỹ (A-07)" as a_A07
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-49\nXem nhật ký thao tác" as UC49
  usecase "UC-50\nXem và xuất báo cáo, quản lý retention" as UC50
}
a_A04 -- UC49
a_A12 -- UC49
a_A13 -- UC49
a_A04 -- UC50
a_A06 -- UC50
a_A07 -- UC50
a_A08 -- UC50
a_A13 -- UC50
@enduml
```

</details>

### G9 — Phân tích vận hành và điện nước (CR-012)

![uc-g9](../diagrams/svg/uc-g9.svg)

Nhóm mới theo [CR-012](../requirements/change-request-cr-012-v0.1.md) (D-186, D-187). Dữ liệu là giả lập (D-022). Hai hình chi tiết: [trình tự tạo phiếu từ cờ](../diagrams/detail/svg/fn-anomaly-ticket-sq.svg) và [hoạt động tính so sánh tiêu thụ](../diagrams/detail/svg/fn-usage-compare-ad.svg); đặc tả từng UC ở [detail/g9](detail/g9.md). Kiểu vẽ dùng `puml/detail/_style.iuml`.

<details><summary>Nguồn PlantUML (uc-g9.puml)</summary>

```plantuml
@startuml
!include detail/_style.iuml
title UC-G9 Phân tích vận hành và điện nước (CR-012)
left to right direction
actor "Trưởng/phó BQL (A-04)" as a_A04
actor "Kế toán (A-06)" as a_A06
actor "Hành chính/CSKH/lễ tân (A-05)" as a_A05
actor "BQT, giám sát (A-13)" as a_A13
actor "Kỹ thuật/bảo trì (A-08)" as a_A08
actor "Cư dân: chủ, thuê, ở cùng (A-01…A-03)" as a_RES
rectangle "Hệ thống Smart Apartment" {
  usecase "UC-51\nXem dashboard vận hành" as UC51
  usecase "UC-52\nXem điện nước của tôi" as UC52
  usecase "Tạo phiếu kiểm tra\ntừ cờ bất thường" as UC51a
  usecase "Báo rò rỉ\n(tạo phản ánh có số liệu)" as UC52a
  usecase "UC-26\nGửi phản ánh" as UC26
  usecase "UC-46\nXem và đóng cờ bất thường (A3)" as UC46
}
a_A04 -- UC51
a_A06 -- UC51
a_A05 -- UC51
a_A13 -- UC51
a_A08 -- UC46
a_RES -- UC52
UC51a .> UC51 : <<extend>>
UC52a .> UC52 : <<extend>>
UC52a ..> UC26 : <<include>>
UC51 ..> UC46 : <<include>>
note right of UC51
  Chỉ đọc; không có tên người.
  Dữ liệu giả lập, có nhãn (D-022).
end note
@enduml
```

</details>

## 3. Bảng truy vết UC → FR → P

FR liệt kê theo cách viết SRS (khoảng `…`). Mỗi UC có actor chính (thực hiện) và actor phụ (tham gia/duyệt/nhận). Nhãn PROPOSAL cho cả việc nhóm FR vào UC (SRS không có UC).

| UC | Tên | Actor chính | Actor phụ | FR | P | Ghi chú |
|---|---|---|---|---|---|---|
| UC-01 | Khai báo / tạo quan hệ cư trú | Hành chính/CSKH/lễ tân (A-05) | A-01 | FR-RES-02, 06, 09 | P-01 | — |
| UC-02 | Duyệt hoặc từ chối quan hệ cư trú | Trưởng/phó BQL (A-04) | A-05 | FR-RES-03 | P-01 | Ai duyệt: xem F-09 |
| UC-03 | Kết thúc quan hệ, thu hồi quyền, đổi chủ/thuê | Hành chính/CSKH/lễ tân (A-05) | A-04 | FR-RES-04, 05, 07, 10 | P-01 | — |
| UC-04 | Quản lý dự án, tòa, tầng, căn hộ | Hành chính/CSKH/lễ tân (A-05) | A-12 | FR-RES-01 | P-01 | — |
| UC-05 | Rà soát danh sách cư dân định kỳ | Hành chính/CSKH/lễ tân (A-05) | Lập lịch | FR-RES-08 | P-01 | — |
| UC-06 | Đăng ký / ngừng xe, thẻ | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-RES-11, 13, 14 | P-15 | — |
| UC-07 | Duyệt xe/thẻ, khóa, báo mất, cấp lại | Hành chính/CSKH/lễ tân (A-05) | A-04 | FR-RES-11, 12 | P-15 | — |
| UC-08 | Tra cứu xe/thẻ (chỉ đọc) | Bảo vệ (A-09) | — | FR-RES-15 | P-15 | — |
| UC-09 | Quản lý tài khoản, vai trò, phạm vi | Quản trị hệ thống (A-12) | — | FR-AUTH-01, 02, 04, 05, 07 | P-01 | SRS §7 gắn AUTH vào P-01 |
| UC-10 | Đăng nhập và xem dữ liệu căn của mình | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-AUTH-01, 02, 03, 06 | P-01 | — |
| UC-11 | Cấu hình tham số có ngày hiệu lực | Kế toán (A-06) | A-12, A-04, A-13 | FR-CFG-01, 02, FR-FEE-10 | P-03 | A04 duyệt, A13 duyệt nếu bật |
| UC-12 | Nhập chỉ số nước kèm ảnh | Kỹ thuật/bảo trì (A-08) | A-06, A-07 | FR-MTR-01, 02, 05, 06, 08 | P-02 | — |
| UC-13 | Duyệt ngoại lệ thay/quay vòng đồng hồ | Trưởng/phó BQL (A-04) | A-08 | FR-MTR-03 | P-02 | — |
| UC-14 | Kiểm tra lần hai và khóa kỳ chỉ số | Kỹ thuật/bảo trì (A-08) | A-04 | FR-MTR-04, 07 | P-02 | — |
| UC-15 | Lập dự thảo thông báo phí hàng loạt | Kế toán (A-06) | A-07 | FR-FEE-01…06, 09 | P-03 | — |
| UC-16 | Kiểm tra và duyệt phát hành thông báo phí | Trưởng/phó BQL (A-04) | A-06 | FR-FEE-07 | P-03 | — |
| UC-17 | BQT duyệt nối tiếp (bật/tắt) | BQT, giám sát (A-13) | — | FR-FEE-07 | P-03, P-05, P-08 | Dùng chung cho UC-16, UC-25, UC-32 |
| UC-18 | Phát hành thông báo phí | Trưởng/phó BQL (A-04) | Lập lịch, E-02 | FR-FEE-08, 11 | P-03 | — |
| UC-19 | Xem thông báo phí và công nợ của căn mình | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-AUTH-03, FR-FEE-08 | P-03, P-04 | — |
| UC-20 | Ghi nhận thu (tiền mặt, chuyển khoản, QR) | Thủ quỹ (A-07) | A-06 | FR-PAY-01, 02, 03, 05, 06, 08 | P-04 | — |
| UC-21 | Xử lý giao dịch chưa định danh / nhập sao kê tay | Kế toán (A-06) | A-07 | FR-PAY-04, 07 | P-04 | — |
| UC-22 | Nhắc nợ theo lịch | Bộ lập lịch hệ thống (actor thời gian) | A-01, E-02 | FR-PAY-09 | P-04 | Không cắt dịch vụ |
| UC-23 | Xem báo cáo công nợ | Kế toán (A-06) | A-04, A-13 | FR-PAY-10 | P-04 | — |
| UC-24 | Đề nghị điều chỉnh / đảo giao dịch | Kế toán (A-06) | A-07 | FR-PAY-11, 12, 15 | P-05 | — |
| UC-25 | Duyệt điều chỉnh, thực hiện, thông báo cư dân | Trưởng/phó BQL (A-04) | A-13, A-01 | FR-PAY-13, 14, 16, 17 | P-05 | — |
| UC-26 | Gửi phản ánh | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | A-05 | FR-TKT-01 | P-06 | A05 nhập hộ khi báo qua điện thoại |
| UC-27 | Tiếp nhận, phân loại, gộp ticket trùng | Điều phối viên phản ánh (A-10) | A-05 | FR-TKT-02, 08 | P-06 | A-10 do A-05 kiêm (SR-02) |
| UC-28 | Phân công, xử lý work order, cập nhật hộ nhà thầu | Điều phối viên phản ánh (A-10) | A-08, A-05 | FR-TKT-03, 07 | P-06 | — |
| UC-29 | Xác nhận hoàn tất / mở lại / tự đóng | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | Lập lịch | FR-TKT-04, 06 | P-06 | — |
| UC-30 | Theo dõi hạn xử lý và báo cáo ticket | Điều phối viên phản ánh (A-10) | A-04, Lập lịch | FR-TKT-05, 09, 10 | P-06 | — |
| UC-31 | Báo và xử lý sự cố khẩn | Bảo vệ (A-09) | A-08, A-05, A-04, A-01 | FR-EMG-01…04 | P-07 | — |
| UC-32 | Quản lý thiết bị chung và lập kế hoạch bảo trì | Kỹ thuật/bảo trì (A-08) | A-04, A-13 | FR-MNT-01, 02, 06 | P-08 | — |
| UC-33 | Thực hiện bảo trì: quét QR thiết bị, checklist, ảnh | Kỹ thuật/bảo trì (A-08) | Lập lịch | FR-MNT-03, 04, 08, FR-QR-01…03 | P-08 | QR thiết bị là Đợt 2 |
| UC-34 | Xác nhận kết quả và theo dõi quá hạn bảo trì | Trưởng/phó BQL (A-04) | A-08 | FR-MNT-05, 07, 09 | P-08 | — |
| UC-35 | Tạo / thu hồi QR khách, shipper | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | X-01 | FR-QR-04, 06 | P-10 | — |
| UC-36 | Yêu cầu và duyệt chuyển đồ / thi công | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | A-05, A-04 | FR-QR-05 | P-10 | — |
| UC-37 | Quét và xác nhận tại chốt, nhập bù | Bảo vệ (A-09) | X-01 | FR-QR-07…12 | P-10 | Giả lập, không điều khiển thiết bị |
| UC-38 | Soạn, duyệt, phát thông báo theo phạm vi | Hành chính/CSKH/lễ tân (A-05) | A-04, E-02 | FR-NTF-01, 02, 04, 05, 08 | P-09 | — |
| UC-39 | Nhận, đọc thông báo; theo dõi chưa đọc | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | A-05 | FR-NTF-03, 06, 07 | P-09 | — |
| UC-40 | Quản lý danh mục tiện ích và đóng bảo trì | Quản trị hệ thống (A-12) | A-05 | FR-AMN-01, 08, 09 | P-16 | Danh mục thật: SR-08 |
| UC-41 | Đặt / hủy tiện ích | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-AMN-02…07 | P-16 | — |
| UC-42 | Duyệt lượt đặt (tiện ích cấu hình cần duyệt) | Hành chính/CSKH/lễ tân (A-05) | — | FR-AMN-03 | P-16 | — |
| UC-43 | Nhận gợi ý phân loại phản ánh (A1) | Điều phối viên phản ánh (A-10) | — | FR-AI-01…06 | P-11 | Đợt 3 |
| UC-44 | Hỏi đáp nội quy có trích dẫn (A2) | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-AI-07, 08, 09, 11 | P-12 | Đợt 3 |
| UC-45 | Quản lý tài liệu nội quy/FAQ | Hành chính/CSKH/lễ tân (A-05) | A-04 | FR-AI-10 | P-12 | Đợt 3 |
| UC-46 | Xem và đóng cờ bất thường chỉ số nước (A3) | Kỹ thuật/bảo trì (A-08) | A-06, A-04 | FR-AI-12…15 | P-13 | Đợt 3; cũng mở được từ dashboard vận hành (UC-51, FR-ANL-05) |
| UC-47 | Đọc chỉ số từ ảnh bằng OCR, người xác nhận (A4) | Kỹ thuật/bảo trì (A-08) | — | FR-OCR-01…03 | P-02 | Đợt 4 |
| UC-48 | Mô phỏng sự kiện thiết bị IoT | Simulator IoT/sự kiện (E-05, giả lập) | — | FR-SIM-01…04 | — | Đợt 5; không có P riêng (SRS §7) |
| UC-49 | Xem nhật ký thao tác | Trưởng/phó BQL (A-04) | A-12, A-13 | FR-AUD-01, 02, 07 | P-14 | — |
| UC-50 | Xem và xuất báo cáo, quản lý retention | Trưởng/phó BQL (A-04) | A-06, A-07, A-08, A-13 | FR-AUD-03…06 | P-14 | — |
| UC-51 | Xem dashboard vận hành | Trưởng/phó BQL (A-04) | A-13 (chỉ đọc); A-06, A-05 (nên có); A-08 (phần bất thường) | FR-ANL-01, 02, 04, 05, 06 | P-13, P-14 | CR-012; chỉ đọc, trừ tạo phiếu từ cờ (FR-ANL-06); dữ liệu giả lập |
| UC-52 | Xem điện nước của tôi | Cư dân: chủ, thuê, ở cùng (A-01…A-03) | — | FR-ANL-03, 04 | P-13 | CR-012; chỉ căn mình; mở rộng bằng "Báo rò rỉ" (đi qua UC-26) |

## 4. Kiểm tra phủ FR

Kiểm bằng script khi sinh tài liệu: **141/141 FR** của SRS (bản rev.1…rev.5) xuất hiện trong ít nhất một UC; sáu FR-ANL-01…06 của rev.6 gắn UC-51, UC-52 (đối chiếu tay, 07/12/2026); FR thiếu: không; FR không tồn tại trong SRS: không. NFR-01…13 là ràng buộc xuyên suốt, không gán UC.

## 5. Nhận xét và mục mở

| ID | Nội dung | Mặc định đang dùng |
|---|---|---|
| F-08 | A-11 (vệ sinh/cảnh quan) chưa có UC vì chưa rõ có tài khoản (Q08). | Không có UC; BQL ghi hộ trong UC-28 nếu cần. |
| F-09 | Ai duyệt quan hệ cư trú: ma trận SRS §3 ghi cả Hành chính (D) và Trưởng/phó BQL (D), FR-RES-03 chỉ nêu Trưởng/phó BQL, FR-AUTH-04 yêu cầu người lập khác người duyệt. | UC-02 actor chính A-04; A-05 chỉ duyệt khi không phải người lập. |
| F-10 | SRS §7 gắn FR-AUTH vào P-01, FR-CFG vào P-03, FR-SIM không có P → UC kế thừa; chưa có P riêng cho "nền tảng" (tài khoản, cấu hình, IoT). | Giữ nguyên; không thêm P mới. |
| F-12 | Quyền của thành viên "ở cùng" (A-03) hẹp hơn chủ/thuê nhưng chưa xác định (boundary §3). | UC-10 dùng chung cho A-01…A-03; ma trận quyền chốt sau. |

## 6. Checkpoint

- *Cập nhật 07/12/2026 (CR-012):* thêm nhóm G9 với UC-51, UC-52 (52 UC, 10 sơ đồ PlantUML).
- *Đã xong:* 50 UC trong 8 nhóm, 9 sơ đồ PlantUML (G0 phân cấp actor và 8 nhóm), bảng UC → FR → P, kiểm phủ FR bằng script.
- *Quyết định:* không có USER DECISION mới; nhóm FR → UC và actor thời gian `SCH`/`SIM` là PROPOSAL.
- *Đã chốt 19/10/2026:* F-08, F-09, F-10, F-12 giữ mặc định (xem [index](index-v0.1.md)); SR-01…SR-09 vẫn dùng mặc định.
- *Bước tiếp:* người dùng rà UC; sau đó Gate 1 (duyệt SRS cùng bộ mô hình).
