# Mô hình miền khái niệm — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** Class diagram khái niệm (thực thể, quan hệ, bội số) và glossary dữ liệu. **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

> **Đây không phải ERD.** Chỉ có khái niệm nghiệp vụ và bội số; không có khóa, kiểu dữ liệu, bảng hay chuẩn hóa. Thuộc tính là **tên nghiệp vụ**, không phải cột. ERD chỉ làm khi người dùng bỏ ràng buộc D-002 cho phần đó.

---

## 1. Cách đọc

- 4 góc nhìn (5 sơ đồ): DM-A không gian/cư trú/tài khoản; DM-B1 chỉ số và phí; DM-B2 thu tiền và điều chỉnh; DM-C vận hành/bảo trì/AI; DM-D ra vào/thông báo/tiện ích/nhật ký. Thực thể có nhãn "tham chiếu" lặp lại để nối các góc nhìn.
- Bội số: `1`, `0..1`, `0..*`, `1..*`. Hình thoi đặc = thành phần (composition). Nét đứt = phụ thuộc.
- `[PII]` đánh dấu dữ liệu cá nhân (NFR-04). Mỗi thực thể có vòng đời (nếu có) ghi trong tiêu đề, xem [state-diagrams](state-diagrams-v0.1.md).

## A. DM-A Không gian, cư trú, tài khoản, xe/thẻ

Truy vết: P-01, P-15 · FR-RES-01…15, FR-AUTH-01…07 · vòng đời ST-01, ST-06.

![dm-a](../diagrams/svg/dm-a.svg)

<details><summary>Nguồn PlantUML (dm-a.puml)</summary>

```plantuml
@startuml
title DM-A Không gian, cư trú, tài khoản, xe/thẻ
hide methods
hide circle
skinparam classAttributeIconSize 0
class "Dự án" as Project {
  tên dự án
}
class "Tòa" as Building {
  mã tòa
  tên tòa
}
class "Căn hộ" as Unit {
  mã căn
  tầng
  diện tích
  loại diện tích
  tình trạng sử dụng
}
class "Cá nhân" as Person {
  họ tên [PII]
  liên hệ [PII]
}
class "Quan hệ cư trú" as Residency {
  loại: chủ / thuê / ở cùng
  ngày bắt đầu
  ngày kết thúc
  trạng thái
  ghi chú đồng sở hữu
  quan hệ cũ được thay
  ghi nhận đã kiểm hồ sơ
}
class "Tài khoản ứng dụng" as Account {
  định danh đăng nhập
  trạng thái khóa
}
class "Xe" as Vehicle {
  loại xe
  biển số [PII]
  ngày hiệu lực
  ngày kết thúc
}
class "Thẻ xe / thẻ cư dân" as Card {
  loại thẻ
  trạng thái
  thẻ cũ được thay
}
class "Gán vai trò" as RoleAssign {
  vai trò
  phạm vi: tòa / căn
  người gán
}
Project "1" *-- "1..*" Building : gồm
Building "1" *-- "1..*" Unit : gồm
Person "1" -- "0..*" Residency : có
Unit "1" -- "0..*" Residency : có
Person "1" -- "0..1" Account : dùng
Account "1" -- "1..*" RoleAssign : được gán
Residency "1" -- "0..*" Vehicle : chủ xe
Vehicle "0..1" -- "0..*" Card : thẻ xe
Residency "1" -- "0..*" Card : thẻ cư dân
@enduml
```

</details>

- Cá nhân, quan hệ cư trú và tài khoản là ba đối tượng tách biệt (BR-103, FR-AUTH-01).
- Quyền của cư dân đi theo Quan hệ cư trú **đang hiệu lực** (FR-AUTH-03), không theo Cá nhân.
- Xe/thẻ gắn căn hộ và chủ xe thuộc quan hệ cư trú hiệu lực (BR-601); Card chỉ là bản ghi, không điều khiển thiết bị (BR-604).

## B1. DM-B1 Chỉ số nước, biểu phí, thông báo phí

Truy vết: P-02, P-03 · FR-CFG-01…02, FR-FEE-01…11, FR-MTR-01…08 · vòng đời ST-02, ST-03.

![dm-b1](../diagrams/svg/dm-b1.svg)

<details><summary>Nguồn PlantUML (dm-b1.puml)</summary>

```plantuml
@startuml
title DM-B1 Chỉ số nước, biểu phí, thông báo phí
hide methods
hide circle
skinparam classAttributeIconSize 0
class "Đồng hồ nước" as Meter {
  loại: tổng / căn hộ
  số chữ số
}
class "Chỉ số nước kỳ" as Reading {
  số đọc
  ảnh bắt buộc
  nguồn dữ liệu
  tiêu thụ
  cờ bất thường
  trạng thái
  lý do thay đồng hồ
}
class "Kỳ thanh toán" as Period {
  mã kỳ
  ngày chốt chỉ số
  trạng thái khóa kỳ
}
class "Căn hộ" as Unit <<tham chiếu>> {
  mã căn
  diện tích
  loại diện tích
}
class "Thông báo phí" as Notice {
  kỳ
  trạng thái
  phiên bản
  bản cũ được thay
  hạn thanh toán
}
class "Khoản phải thu" as Recv {
  căn
  kỳ
  loại phí
  số phải thu
  số còn nợ
}
class "Dòng phí" as Line {
  loại phí
  căn cứ tính
  số tiền
  khoản thủ công: lý do
}
class "Tham số cấu hình" as Config {
  khóa: đơn giá, bậc nước, hạn, ngưỡng
  giá trị
  hiệu lực từ ngày
}
class "Loại phí" as FeeType {
  tên loại
  bật / tắt (điện căn hộ mặc định tắt)
}
Meter "1" -- "0..*" Reading : ghi nhận
Period "1" -- "0..*" Reading : thuộc kỳ
Unit "1" -- "0..*" Meter : có
Period "1" -- "0..*" Notice : phát hành theo
Unit "1" -- "0..*" Notice : nhận
Notice "1" *-- "1..*" Line : gồm
FeeType "1" -- "0..*" Line : phân loại
Line "1" -- "1" Recv : sinh ra
Unit "1" -- "0..*" Recv : nợ gắn căn
Line ..> Config : tính theo
@enduml
```

</details>

- Nợ gắn với **căn hộ**, không gắn cá nhân (BR-107, FR-RES-07): Khoản phải thu liên kết Căn hộ.
- Giá trị cấu hình có ngày hiệu lực; không gắn cứng đơn giá/ngưỡng (FR-CFG-01).
- Chỉ số nước tính theo kỳ; số giảm bị chặn (FR-MTR-02). Căn trống vẫn có Khoản phải thu cố định (FR-FEE-04).

## B2. DM-B2 Thu tiền, công nợ, điều chỉnh

Truy vết: P-04, P-05 · FR-PAY-01…17 · vòng đời ST-04, ST-05.

![dm-b2](../diagrams/svg/dm-b2.svg)

<details><summary>Nguồn PlantUML (dm-b2.puml)</summary>

```plantuml
@startuml
title DM-B2 Thu tiền, công nợ, điều chỉnh
hide methods
hide circle
skinparam classAttributeIconSize 0
class "Thông báo phí" as Notice <<tham chiếu>> {
  kỳ
  trạng thái
  phiên bản
}
class "Khoản phải thu" as Recv <<tham chiếu>> {
  căn
  kỳ
  số phải thu
  số còn nợ
}
class "Căn hộ" as Unit <<tham chiếu>> {
  mã căn
}
class "Điều chỉnh" as Adj {
  lý do
  chứng cứ
  kỳ gốc
  trạng thái
  người đề nghị
  người duyệt
}
class "Phân bổ" as Alloc {
  số được gạch
}
class "Dư có của căn" as Credit {
  số dư
}
class "Giao dịch thu" as Pay {
  số tiền thực thu
  hình thức
  chứng từ / tham chiếu
  ngày
  người nộp
  trạng thái
}
Notice "1" -- "1..*" Recv : phát sinh
Recv "0..*" -- "1" Unit : nợ của
Alloc "0..*" -- "1" Recv : gạch vào
Pay "1" *-- "1..*" Alloc : chia thành
Unit "1" -- "0..1" Credit : có
Pay ..> Credit : phần dư
Adj ..> Notice : điều chỉnh / thay thế
Adj ..> Pay : đảo
@enduml
```

</details>

- Giao dịch đã ghi không sửa/xóa; sai thì đảo hoặc điều chỉnh (BR-406, FR-PAY-05).
- Thu một phần, quá hạn là thuộc tính tính từ Khoản phải thu và Phân bổ, không là trạng thái thông báo (F-02).
- Hủy thông báo (chưa có thu) khác điều chỉnh/đảo (đã có thu) — BR-501, FR-PAY-12.

## C. DM-C Phản ánh, sự cố, bảo trì, gợi ý AI

Truy vết: P-06, P-07, P-08, P-11, P-13 · FR-TKT-01…10, FR-EMG-01…04, FR-MNT-01…09, FR-QR-01…03, FR-AI-01…06, FR-AI-12…15 · vòng đời ST-07, ST-08, ST-09.

![dm-c](../diagrams/svg/dm-c.svg)

<details><summary>Nguồn PlantUML (dm-c.puml)</summary>

```plantuml
@startuml
title DM-C Phản ánh, sự cố, bảo trì, gợi ý AI
hide methods
hide circle
skinparam classAttributeIconSize 0
class "Căn hộ" as Unit <<tham chiếu>> {
  mã căn
}
class "Ticket phản ánh" as Ticket {
  mô tả
  ảnh
  nhóm
  mức ưu tiên
  phạm vi xử lý
  hạn xử lý
  trạng thái
  ticket gốc
}
class "Gợi ý phân loại" as AiSug {
  nhóm gợi ý
  ưu tiên gợi ý
  độ tin cậy
  mô hình / phiên bản
  quyết định của người
}
class "Sự cố khẩn" as Incident {
  loại
  vị trí
  người phụ trách
  nhật ký diễn biến
  xác nhận phục hồi
  nhập bù
}
class "Work order" as WO {
  người được giao
  ca
  ảnh trước / sau
  kết quả
  trạng thái
}
class "Kết quả checklist" as Check {
  mục
  đạt / không đạt
  ảnh bắt buộc
}
class "Thiết bị chung" as Asset {
  mã thiết bị
  tòa / khu vực
  QR thiết bị
}
class "Công việc bảo trì" as Task {
  hạn
  ca
  trạng thái
}
class "Kế hoạch bảo trì" as Plan {
  chu kỳ
  checklist
  trạng thái duyệt BQL / BQT
}
class "Chỉ số nước kỳ" as Reading <<tham chiếu>> {
  số đọc
  nguồn dữ liệu
}
class "Cờ bất thường" as Flag {
  lý do cờ
  nguồn: thật / giả lập
  kết luận: đúng / sai / không rõ
}
Unit "1" -- "0..*" Ticket : gửi
Ticket "1" -- "0..*" AiSug : được gợi ý
Ticket "1" -- "0..*" WO : sinh work order
Incident ..> Ticket : có thể mở ticket
WO "1" *-- "0..*" Check : gồm
Check ..> Ticket : lỗi sinh ticket
Asset "1" -- "0..*" Task : có việc
Plan "1" -- "0..*" Task : sinh việc
Task "0..1" -- "1" WO : thực thi bằng
Reading "1" -- "0..*" Flag : bị gắn cờ
@enduml
```

</details>

- A1 chỉ gợi ý; quyết định cuối của người, lưu cả gợi ý lẫn quyết định (BR-751, FR-AI-06).
- Sự cố khẩn là luồng riêng, không phụ thuộc AI (BR-711, FR-EMG-01).
- Cờ A3 là "cần kiểm tra", không phải kết luận rò rỉ (BR-773, FR-AI-13).

## D. DM-D QR ra vào, thông báo, tiện ích, tri thức, nhật ký

Truy vết: P-09, P-10, P-12, P-14, P-16 · FR-QR-04…12, FR-NTF-01…08, FR-AMN-01…09, FR-AI-07…11, FR-AUD-01…07 · vòng đời ST-10, ST-11, ST-12.

![dm-d](../diagrams/svg/dm-d.svg)

<details><summary>Nguồn PlantUML (dm-d.puml)</summary>

```plantuml
@startuml
title DM-D QR ra vào, thông báo, tiện ích, tri thức, nhật ký
hide methods
hide circle
skinparam classAttributeIconSize 0
class "Quan hệ cư trú" as Residency <<tham chiếu>> {
  loại
  trạng thái
}
class "QR cho phép vào" as Pass {
  loại: khách / shipper / chuyển đồ / thi công
  hạn
  số lượt còn
  cổng
  trạng thái
  người tạo
}
class "Lượt quét tại chốt" as Scan {
  thời điểm
  cổng
  bảo vệ
  chiều vào / ra
  kết quả
  nhập bù
}
class "Tiện ích" as Amenity {
  tên
  chế độ đặt: slot / sức chứa / không đặt
  giờ mở
  sức chứa
  quota
  thời gian đệm
  cần duyệt
}
class "Lượt đặt tiện ích" as Booking {
  khung giờ
  số khách đi cùng
  trạng thái
}
class "Thông báo" as Notice {
  loại
  nội dung
  phạm vi: dự án / tòa / tầng / căn
  hiệu lực / hết hạn
  trạng thái
}
class "Tài liệu nội quy / FAQ" as Doc {
  chủ nội dung
  ngày hiệu lực
  trạng thái duyệt
}
class "Nhật ký thao tác" as Audit {
  người
  thời điểm
  hành động
  đối tượng
  giá trị trước / sau
  lý do
}
class "Bản gửi theo người nhận" as Deliv {
  kênh
  trạng thái gửi / nhận / đọc
}
Residency "1" -- "0..*" Pass : người tạo
Pass "1" -- "0..*" Scan : bị quét
Residency "1" -- "0..*" Booking : đặt
Amenity "1" -- "0..*" Booking : có lượt
Notice "1" *-- "0..*" Deliv : gửi đến
Residency "1" -- "0..*" Deliv : người nhận (quan hệ hiệu lực)
@enduml
```

</details>

- Nhật ký thao tác (AuditLog) ghi mọi thay đổi của các đối tượng ở DM-A…DM-D; không vẽ từng đường để giữ sơ đồ đọc được (FR-AUD-02).
- Thông báo và bản gửi tách thành hai thực thể vì "đã gửi" khác "đã đọc" theo từng người nhận (BR-732).

## 7. Glossary dữ liệu

Tên tiếng Anh là định danh khái niệm trong mô hình, **không phải** tên bảng hay lớp mã.

| Thuật ngữ | Định danh | Định nghĩa nghiệp vụ | Nguồn |
|---|---|---|---|
| Dự án | Project | Tập các tòa dùng chung một BQL (2 tòa trong demo). | FR-RES-01; boundary §2 |
| Tòa | Building | Đơn vị không gian cấp tòa; thuộc một dự án. | FR-RES-01; D-023 |
| Căn hộ | Unit | Đơn vị ở gắn diện tích, loại diện tích, tình trạng sử dụng; là chủ thể của công nợ. | FR-RES-01, 07; BR-107, 302 |
| Cá nhân | Person | Người có thể liên quan nhiều căn; thông tin liên hệ là PII. | BR-103; NFR-04 |
| Quan hệ cư trú | ResidencyRelation | Gắn cá nhân với căn theo loại (chủ/thuê/ở cùng), có ngày bắt đầu/kết thúc; không xóa, chỉ kết thúc. | BR-101, 102; FR-RES-02…06 |
| Tài khoản ứng dụng | UserAccount | Danh tính đăng nhập, tách khỏi cá nhân và quan hệ cư trú. | BR-103; FR-AUTH-01 |
| Gán vai trò | RoleAssignment | Vai trò × phạm vi (tòa/căn) của một tài khoản; mọi thay đổi ghi nhật ký. | FR-AUTH-02, 07 |
| Xe | Vehicle | Xe đăng ký của một quan hệ cư trú hiệu lực; biển số là PII. | BR-601, 602; FR-RES-11 |
| Thẻ | Card | Thẻ xe hoặc thẻ cư dân ở mức bản ghi (Cấp/Khóa/Mất/Hết hiệu lực); không điều khiển thiết bị. | BR-604, 609; FR-RES-12 |
| Kỳ thanh toán | BillingPeriod | Kỳ tính phí có ngày chốt chỉ số và trạng thái khóa kỳ. | BR-205, 505; FR-MTR-07 |
| Loại phí | FeeType | Danh mục phí (quản lý, gửi xe, nước, khoản thủ công, khác); "điện căn hộ" có sẵn nhưng tắt. | BR-301; FR-FEE-01 |
| Tham số cấu hình | ConfigValue | Giá trị nghiệp vụ có ngày hiệu lực (đơn giá, bậc nước, hạn, ngưỡng, quota…). | FR-CFG-01, 02 |
| Đồng hồ nước | Meter | Đồng hồ tổng hoặc đồng hồ căn hộ. | BR-204; FR-MTR-05 |
| Chỉ số nước kỳ | MeterReading | Số đọc kèm ảnh bắt buộc và nguồn dữ liệu; tiêu thụ = kỳ này − kỳ trước. | BR-201, 202; FR-MTR-01, 02 |
| Thông báo phí | FeeNotice | Chứng từ yêu cầu thanh toán theo căn và kỳ; khóa sau phát hành; không phải hóa đơn thuế. | BR-309, 311; FR-FEE-06…08 |
| Dòng phí | FeeNoticeLine | Một khoản trên thông báo; không gộp nước vào phí quản lý. | BR-305; FR-FEE-06 |
| Khoản phải thu | Receivable | Công nợ theo căn, kỳ, khoản; nợ gắn căn hộ chứ không gắn cá nhân. | BR-107, 409; FR-RES-07 |
| Giao dịch thu | PaymentTransaction | Bản ghi tiền đã nhận kèm chứng từ/tham chiếu; không sửa, không xóa. | BR-404, 406; FR-PAY-01, 05 |
| Phân bổ | PaymentAllocation | Phần của một giao dịch được gạch vào một khoản phải thu (nợ cũ nhất trước). | BR-401, 402; FR-PAY-02 |
| Dư có | CreditBalance | Phần tiền thu dư của căn; mặc định tự bù kỳ sau. | BR-403; FR-PAY-03 |
| Điều chỉnh | Adjustment | Bút toán điều chỉnh/đảo có lý do, chứng cứ, người đề nghị và duyệt. | BR-501…503; FR-PAY-11…17 |
| Ticket | Ticket | Phản ánh của cư dân gắn căn hộ/vị trí, có phạm vi xử lý và hạn. | BR-701, 702, 707; FR-TKT-01…08 |
| Gợi ý phân loại | AiSuggestion | Gợi ý nhóm/ưu tiên của A1 kèm độ tin cậy, mô hình/phiên bản; quyết định cuối của người. | BR-751; FR-AI-01, 06 |
| Work order | WorkOrder | Việc giao Kỹ thuật, từ ticket hoặc lịch bảo trì. | FR-TKT-03; FR-MNT-03; ST-08 |
| Sự cố khẩn | Incident | Ca khẩn đi luồng riêng, có người phụ trách, nhật ký diễn biến, xác nhận phục hồi. | BR-711…716; FR-EMG-01…04 |
| Thiết bị chung | Asset | Tài sản/thiết bị theo tòa/khu vực, có QR. | FR-MNT-01; BR-724 |
| Kế hoạch bảo trì | MaintenancePlan | Chu kỳ và checklist theo thiết bị; BQT duyệt nối tiếp nếu bật. | BR-723, 726; FR-MNT-02, 06 |
| Công việc bảo trì | MaintenanceTask | Việc đến hạn sinh theo lịch, giao theo ca. | FR-MNT-03; ST-09 |
| Kết quả checklist | ChecklistResult | Kết quả từng mục kèm ảnh bắt buộc; mục lỗi sinh ticket liên kết. | BR-725; FR-MNT-04, 08 |
| Cờ bất thường | AnomalyFlag | Cờ "cần kiểm tra" của A3 trên chỉ số nước; Kỹ thuật đóng cờ có kết luận. | BR-773; FR-AI-12, 13 |
| QR cho phép vào | AccessPass | Mã ngẫu nhiên tra cứu phía máy chủ, có hạn, lượt, cổng, thu hồi được. | BR-741; FR-QR-04…08 |
| Lượt quét tại chốt | GateScanLog | Nhật ký quét: thời điểm, cổng, bảo vệ, chiều vào/ra, kết quả; có thể là nhập bù. | FR-QR-11; BR-749 |
| Tiện ích | Amenity | Tiện ích chung do chung cư quản lý; chế độ đặt, giờ mở, sức chứa, quota, đệm cấu hình. | BR-791, 792, 799a; FR-AMN-01 |
| Lượt đặt tiện ích | AmenityBooking | Lượt đặt của một quan hệ cư trú; xác nhận tự động, không phí. | BR-793…796; FR-AMN-02…07 |
| Thông báo | Notice | Nội dung và phạm vi nhắm (dự án/tòa/tầng/căn), có hiệu lực/hết hạn. | BR-731, 735, 736; FR-NTF-01, 02 |
| Bản gửi theo người nhận | NoticeDelivery | Trạng thái gửi/nhận/đọc cho từng người nhận theo quan hệ hiệu lực. | BR-732; FR-NTF-03 |
| Tài liệu nội quy/FAQ | KbDocument | Tài liệu có chủ nội dung, ngày hiệu lực, trạng thái duyệt; nguồn duy nhất cho A2. | BR-761, 764; FR-AI-07, 10 |
| Nhật ký thao tác | AuditLog | Bản ghi bất biến: người, thời điểm, hành động, đối tượng, trước/sau, lý do. | BR-781, 782; FR-AUD-01, 02 |

## 8. Bất biến nghiệp vụ (invariant) rút từ quy tắc

Các ràng buộc mô hình phải giữ, độc lập công nghệ; kiểm chứng ở TASK-009+.

| Mã | Bất biến | Truy vết |
|---|---|---|
| INV-1 | Một căn có nhiều quan hệ cư trú cùng lúc; một cá nhân có nhiều căn; chủ sở hữu chồng thời gian chỉ được khi ghi chú đồng sở hữu. | BR-101; EX-102, 103; FR-RES-06 |
| INV-2 | Quan hệ cư trú không xóa; đổi chủ/thuê tạo quan hệ mới liên kết quan hệ cũ. | BR-102; FR-RES-04 |
| INV-3 | Quyền của cư dân theo quan hệ đang hiệu lực; khi kết thúc, quyền app, QR, xe/thẻ tự thu hồi. | BR-106; FR-RES-05; FR-AUTH-03 |
| INV-4 | Công nợ thuộc Căn hộ; lịch sử công nợ không đổi khi đổi quan hệ cư trú. | BR-107, 409; FR-RES-07 |
| INV-5 | Tiêu thụ nước = kỳ này − kỳ trước; số giảm bị chặn trừ thay/quay vòng đồng hồ có duyệt. | BR-201; FR-MTR-02, 03 |
| INV-6 | Thông báo phí đã phát hành bị khóa; chỉ thay thế (chưa có thu) hoặc điều chỉnh (đã có thu). | BR-309, 502; FR-FEE-08; FR-PAY-12 |
| INV-7 | Giao dịch thu và nhật ký đã ghi không sửa/xóa; sai thì đảo/điều chỉnh có lý do. | BR-406, 781; FR-PAY-05; FR-AUD-01 |
| INV-8 | Giao dịch không định danh ở hàng chờ, không gạch nợ cho đến khi gán. | BR-405; FR-PAY-04 |
| INV-9 | Người lập và người duyệt trên cùng đối tượng khác nhau khi tách quyền bật. | BR-308; FR-AUTH-04 |
| INV-10 | Số lượt QR giảm bằng giao dịch nguyên tử; chiều vào có lượt, chiều ra chỉ ghi nhận. | BR-741, 742; FR-QR-07, 08 |
| INV-11 | Đặt tiện ích chống chồng lịch phía máy chủ; không phí, không chặn vì nợ. | BR-795, 796, 798; FR-AMN-04, 06 |
| INV-12 | Mọi giá trị nghiệp vụ là cấu hình có ngày hiệu lực. | FR-CFG-01; NFR-09 |

## 9. Nhận xét và mục mở

| ID | Nội dung | Mặc định đang dùng |
|---|---|---|
| F-02 | Thu một phần, quá hạn, Dư có không phải trạng thái thông báo phí (ST-03); chúng tính từ Khoản phải thu và Phân bổ. | Đã chốt: thuộc tính tính toán của Khoản phải thu; chưa tạo vòng đời riêng. |
| F-06 | ST-12 trộn hai cấp (thông báo / bản gửi). | Tách Notice và NoticeDelivery trong mô hình miền. |
| F-12 | Quyền của thành viên "ở cùng" hẹp hơn chủ/thuê nhưng chưa xác định. | Quan hệ cư trú có `loại`; quyền chốt sau. |
| F-13 | Thẻ cư dân (không phải thẻ xe) chưa nói rõ gắn đối tượng nào ngoài quan hệ cư trú (D-017 chỉ nêu ở mức bản ghi). | Card gắn Quan hệ cư trú, Xe là tùy chọn. |

## 10. Checkpoint

- *Đã xong:* 5 class diagram khái niệm (PlantUML, bội số hai đầu), glossary 38 thuật ngữ, 12 bất biến có truy vết.
- *Quyết định:* không có USER DECISION mới; tách Notice/NoticeDelivery và Khoản phải thu là PROPOSAL.
- *Đã chốt 19/10/2026:* F-02, F-06 chấp nhận; F-12, F-13 giữ mặc định.
- *Bước tiếp:* người dùng rà thuật ngữ; chưa ERD/API/kiến trúc.
