# State diagram — vòng đời đối tượng — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** SD-01…SD-14 tương ứng ST-01…ST-14: chuẩn hóa vòng đời và thêm điều kiện chuyển. **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

> Trạng thái và chuyển đổi lấy từ process-catalog §7, §21. Cột **Điều kiện/Actor** và truy vết FR/BR là phần **thêm** (PROPOSAL, dẫn từ FR/BR đã có). Mọi chuyển trạng thái **không có trong catalog** đều ghi riêng ở "Thay đổi so với catalog".

---

## SD-01 — Vòng đời ST-01 Quan hệ cư trú

Quy trình: P-01 · Nguồn: process-catalog §7 (ST-01) · FR: FR-RES-02…06, FR-RES-10, FR-AUTH-01 · BR/EX: BR-101…106, EX-101…107.

![sd-01](../diagrams/svg/sd-01.svg)

<details><summary>Nguồn PlantUML (sd-01.puml)</summary>

```plantuml
@startuml
title SD-01 Vòng đời ST-01 Quan hệ cư trú
hide empty description
state "Chờ duyệt" as choduyet
state "Hiệu lực" as hieuluc
state "Kết thúc" as ketthuc
state "Bị từ chối" as bituchoi
[*] --> choduyet
choduyet --> hieuluc : duyệt
choduyet --> bituchoi : từ chối [có lý do]
hieuluc --> ketthuc : ghi ngày kết thúc
ketthuc --> [*]
bituchoi --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Chờ duyệt | Hiệu lực | duyệt | A-04 (hoặc A-05 theo ma trận §3) xác nhận đã kiểm hồ sơ; cấp quyền theo quan hệ | FR-RES-03; BR-104, 105 |
| Chờ duyệt | Bị từ chối | từ chối | Bắt buộc ghi lý do; không cấp quyền | FR-RES-03; EX-101 |
| Hiệu lực | Kết thúc | ghi ngày kết thúc | Đổi chủ/thuê, rời đi, hết hạn; thu hồi quyền app, QR, xe/thẻ từ ngày kết thúc; ngày hồi tố cần lý do và không tự sửa thông báo phí đã phát hành | FR-RES-04, 05, 10; BR-102, 106; EX-104, 105 |

- Quan hệ mới khi đổi chủ/thuê là **bản ghi mới** liên kết bản cũ (FR-RES-04), không phải chuyển trạng thái ngược lại.

**Thay đổi so với catalog:** không.

## SD-02 — Vòng đời ST-02 Chỉ số nước kỳ

*rev.1 (19/10/2026, CR-001, D-061…D-077):* cập nhật theo SRS rev.1 — xem nguồn PlantUML.

Quy trình: P-02 · Nguồn: process-catalog §7 (ST-02) · FR: FR-MTR-01…07 · BR/EX: BR-201…207, EX-201…206.

![sd-02](../diagrams/svg/sd-02.svg)

<details><summary>Nguồn PlantUML (sd-02.puml)</summary>

```plantuml
@startuml
title SD-02 Vòng đời ST-02 Chỉ số nước kỳ (rev.1 CR-001)
hide empty description
state "Đã nhập" as danhap
state "Cần kiểm tra" as cankiemtra
state "Đã kiểm" as dakiem
state "Đã khóa" as dakhoa
state "Thiếu chỉ số" as thieu
[*] --> danhap : [nhập số + ảnh]
[*] --> thieu : [chốt kỳ, không có số đọc]
danhap --> cankiemtra : gắn cờ [bất thường theo ngưỡng]
danhap --> dakiem : kiểm đạt [không bất thường]
cankiemtra --> dakiem : xác nhận
cankiemtra --> danhap : nhập lại
thieu --> danhap : bổ sung số [trước khóa]
dakiem --> dakhoa : khóa chỉ số [người phụ trách đề nghị, BQL duyệt]
thieu --> dakhoa : khóa chỉ số [vẫn thiếu; không tính tiền nước]
dakhoa --> dakhoa : đính chính [bản chỉ-thêm, BQL duyệt; bản gốc giữ nguyên]
dakhoa --> [*]
note left of dakhoa
  Sau khóa: không sửa bản gốc.
  Đính chính / số bổ sung sinh chênh lệch
  theo by_days (CR-001 §5, D-076, D-077).
end note
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Đã nhập | Cần kiểm tra | gắn cờ | Bằng 0 hoặc tăng vọt theo ngưỡng cấu hình; chưa phải kết luận rò rỉ (A3) | BR-205; EX-203 |
| Đã nhập | Đã kiểm | kiểm đạt | A-08 kiểm lần hai; người kiểm ≠ người ghi khi tách quyền bật | FR-MTR-04; BR-203 |
| Cần kiểm tra | Đã kiểm | xác nhận | A-08 xác nhận sau khi xem xét | FR-MTR-04; EX-203 |
| Cần kiểm tra | Đã nhập | nhập lại | Số/ảnh sai hoặc mờ; số giảm không lý do bị chặn ngay khi nhập (không tạo bản ghi) | FR-MTR-01, 02; EX-201, 206 |
| Đã kiểm | Đã khóa | khóa kỳ | Sau khi Trưởng/phó BQL xác nhận báo cáo kỳ (mặc định O-01); sau khóa chỉ sửa qua điều chỉnh (P-05) | FR-MTR-07; BR-207, 505; O-01 |
| Thiếu chỉ số | Đã nhập | bổ sung số | Có số đọc sau khi chốt kỳ (điều chỉnh kỳ sau) | FR-MTR-06; BR-206; EX-204 |

- Số giảm không lý do bị **chặn khi nhập**, không tạo bản ghi nên không có trạng thái riêng (FR-MTR-02, EX-201).
- Thay/quay vòng đồng hồ (EX-202) vẫn đi qua Đã nhập → Đã kiểm, kèm duyệt Trưởng/phó BQL (FR-MTR-03).

**Thay đổi so với catalog:** Trạng thái **Thiếu chỉ số** (FR-MTR-06, BR-206) chưa có trong ST-02 của process-catalog → thêm làm PROPOSAL; xem F-01.

## SD-03 — Vòng đời ST-03 Thông báo phí

*rev.1 (19/10/2026, CR-001, D-061…D-077):* cập nhật theo SRS rev.1 — xem nguồn PlantUML.

Quy trình: P-03 · Nguồn: process-catalog §7 (ST-03) · FR: FR-FEE-06…09, FR-PAY-12 · BR/EX: BR-305…309, BR-502, EX-301…306.

![sd-03](../diagrams/svg/sd-03.svg)

<details><summary>Nguồn PlantUML (sd-03.puml)</summary>

```plantuml
@startuml
title SD-03 Vòng đời ST-03 Thông báo phí (rev.1 CR-001: duyệt theo lô kỳ × tòa)
hide empty description
state "Dự thảo" as duthao
state "Chờ duyệt BQL" as choduyetbql
state "Chờ duyệt BQT" as choduyetbqt
state "Đã phát hành" as daphathanh
state "Đã thanh toán đủ" as dathanhtoandu
state "Đã thay thế" as dathaythe
[*] --> duthao
duthao --> choduyetbql : trình theo lô [danh sách, phiên bản cố định]
choduyetbql --> duthao : không đạt / sửa lô [phải trình lại]
choduyetbql --> choduyetbqt : BQL đồng ý lô [BQT bật]
choduyetbql --> daphathanh : BQL đồng ý lô [BQT tắt]
choduyetbqt --> duthao : BQT từ chối
choduyetbqt --> daphathanh : BQT đồng ý
daphathanh --> dathaythe : thay thế [chưa có tiền thu; bản mới duyệt riêng]
daphathanh --> dathanhtoandu : thu đủ [thu đủ]
dathanhtoandu --> [*]
dathaythe --> [*]
note right of daphathanh
  Không sửa chứng từ gốc, kể cả khi chưa đóng sổ;
  sai thì thay thế hoặc điều chỉnh (FR-FEE-08).
end note
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Dự thảo | Chờ duyệt BQL | gửi duyệt | A-06/A-07 lập; người lập ≠ người duyệt khi tách quyền bật; căn thiếu diện tích bị chặn | FR-FEE-06, 07; BR-307, 308; EX-302 |
| Chờ duyệt BQL | Dự thảo | không đạt | A-04 trả về kèm lý do | FR-FEE-07 |
| Chờ duyệt BQL | Chờ duyệt BQT | BQL đồng ý | Chỉ khi bước BQT được bật | FR-FEE-07; D-018 |
| Chờ duyệt BQL | Đã phát hành | BQL đồng ý | Khi bước BQT tắt; tạo khoản phải thu, gửi thông báo (L8) | FR-FEE-08; BR-309 |
| Chờ duyệt BQT | Dự thảo | BQT từ chối | Trả về dự thảo kèm lý do, ghi nhật ký | FR-FEE-07; EX-304 |
| Chờ duyệt BQT | Đã phát hành | BQT đồng ý | Phát hành, khóa nội dung | FR-FEE-08; BR-309 |
| Đã phát hành | Đã thay thế | hủy + thay thế | CHỈ khi chưa có tiền thu; có thu thì dùng bút toán điều chỉnh (ST-05) | FR-PAY-12; BR-502 |
| Đã phát hành | Đã thanh toán đủ | thu đủ | Tổng đã gạch nợ ≥ tổng phải thu của thông báo | FR-PAY-02; BR-401 |

- Thu một phần, quá hạn, Dư có là thuộc tính **khoản phải thu/công nợ** (tính từ giao dịch), không phải trạng thái thông báo (xem F-02).
- Đã phát hành không sửa trực tiếp; chỉ thay thế hoặc điều chỉnh (FR-FEE-08, BR-309).

**Thay đổi so với catalog:** Không đổi trạng thái so với process-catalog.

## SD-04 — Vòng đời ST-04 Giao dịch thu

Quy trình: P-04 · Nguồn: process-catalog §7 (ST-04) · FR: FR-PAY-01…06, FR-PAY-15 · BR/EX: BR-401…407, EX-401…407.

![sd-04](../diagrams/svg/sd-04.svg)

<details><summary>Nguồn PlantUML (sd-04.puml)</summary>

```plantuml
@startuml
title SD-04 Vòng đời ST-04 Giao dịch thu
hide empty description
state "Chưa định danh" as chuadinhdanh
state "Đã ghi" as daghi
state "Đã đảo" as dadao
[*] --> chuadinhdanh : [không xác định căn/khoản]
[*] --> daghi : [xác định được]
chuadinhdanh --> daghi : gán căn/khoản
daghi --> dadao : đảo [có lý do và duyệt]
dadao --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Chưa định danh | Đã ghi | gán căn/khoản | Có bằng chứng đối chiếu số tiền/thời điểm; người xác nhận gán rồi mới gạch nợ | FR-PAY-04; BR-405; EX-401 |
| Đã ghi | Đã đảo | đảo | Kèm lý do và duyệt (ghi nhầm căn: đảo + ghi lại đúng căn); trước/sau khóa kỳ duyệt khác nhau | FR-PAY-05, 15; BR-406; EX-405 |

- Điểm vào thứ hai: giao dịch xác định được căn/khoản ngay → **Đã ghi** (không qua Chưa định danh).
- Giao dịch đã ghi không có chuyển đổi sửa/xóa (FR-PAY-05).

**Thay đổi so với catalog:** Điểm vào trực tiếp vào **Đã ghi** chỉ thể hiện ở mô tả (archify lifecycle chỉ có một trạng thái start); xem state-diagrams Mermaid.

## SD-05 — Vòng đời ST-05 Điều chỉnh

Quy trình: P-05 · Nguồn: process-catalog §7 (ST-05) · FR: FR-PAY-11…17 · BR/EX: BR-501…506, EX-501…504.

![sd-05](../diagrams/svg/sd-05.svg)

<details><summary>Nguồn PlantUML (sd-05.puml)</summary>

```plantuml
@startuml
title SD-05 Vòng đời ST-05 Điều chỉnh
hide empty description
state "Đề nghị" as denghi
state "Chờ duyệt BQL" as choduyetbql
state "Chờ duyệt BQT" as choduyetbqt
state "Đã duyệt" as daduyet
state "Đã thực hiện" as dathuchien
state "Từ chối" as tuchoi
[*] --> denghi
denghi --> choduyetbql : gửi duyệt
choduyetbql --> daduyet : BQL đồng ý [BQT tắt]
choduyetbql --> choduyetbqt : BQL đồng ý [BQT bật]
choduyetbql --> tuchoi : từ chối
choduyetbqt --> daduyet : BQT đồng ý
choduyetbqt --> tuchoi : BQT từ chối
daduyet --> dathuchien : thực hiện
dathuchien --> [*]
tuchoi --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Đề nghị | Chờ duyệt BQL | gửi duyệt | A-06/A-07 đề nghị; thiếu lý do hoặc chứng cứ bị chặn; người đề nghị không tự duyệt | FR-PAY-11, 13; BR-503, 504 |
| Chờ duyệt BQL | Đã duyệt | BQL đồng ý | Khi bước BQT tắt | FR-PAY-13; BR-504 |
| Chờ duyệt BQL | Chờ duyệt BQT | BQL đồng ý | Khi bước BQT bật | FR-PAY-13; D-018 |
| Chờ duyệt BQL | Từ chối | từ chối | Ghi lý do | FR-PAY-13 |
| Chờ duyệt BQT | Đã duyệt | BQT đồng ý | — | FR-PAY-13 |
| Chờ duyệt BQT | Từ chối | BQT từ chối | Ghi lý do; BQT không phản hồi quá hạn chỉ cảnh báo, không tự duyệt | FR-PAY-13; EX-504 |
| Đã duyệt | Đã thực hiện | thực hiện | Kỳ chưa khóa: điều chỉnh vào kỳ gốc hoặc thay thế; kỳ đã khóa: ghi vào kỳ hiện tại, ghi rõ kỳ gốc; cập nhật công nợ, thông báo cư dân | FR-PAY-12, 14, 16, 17; BR-505, 506 |

- Hủy thông báo (ST-03) và điều chỉnh/đảo giao dịch (ST-04, ST-05) là hai thao tác khác nhau (BR-501).

**Thay đổi so với catalog:** Tách **Chờ duyệt** của process-catalog thành *Chờ duyệt BQL* và *Chờ duyệt BQT* cho nhất quán với ST-03 (FR-PAY-13 mô tả hai bước nối tiếp).

## SD-06 — Vòng đời ST-06 Xe/thẻ

Quy trình: P-15 · Nguồn: process-catalog §7 (ST-06) · FR: FR-RES-05, FR-RES-11…15 · BR/EX: BR-601…609, EX-601…604.

![sd-06](../diagrams/svg/sd-06.svg)

<details><summary>Nguồn PlantUML (sd-06.puml)</summary>

```plantuml
@startuml
title SD-06 Vòng đời ST-06 Xe/thẻ
hide empty description
state "Chờ duyệt" as choduyet
state "Hiệu lực" as hieuluc
state "Khóa" as khoa
state "Mất" as mat
state "Hết hiệu lực" as hethieuluc
state "Bị từ chối" as bituchoi
[*] --> choduyet
choduyet --> hieuluc : duyệt [quan hệ cư trú hiệu lực]
choduyet --> bituchoi : từ chối [không hợp lệ]
hieuluc --> khoa : khóa
khoa --> hieuluc : mở khóa
hieuluc --> mat : báo mất
hieuluc --> hethieuluc : ngừng
khoa --> hethieuluc : ngừng
mat --> [*]
hethieuluc --> [*]
bituchoi --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Chờ duyệt | Hiệu lực | duyệt | A-05 hoặc A-04; quan hệ cư trú của chủ xe phải đang hiệu lực | FR-RES-11; BR-601, 603 |
| Chờ duyệt | Bị từ chối | từ chối | Không còn quan hệ hiệu lực (EX-601), sai loại xe/biển số; ghi lý do | FR-RES-11; EX-601 |
| Hiệu lực | Khóa | khóa | Yêu cầu BQL/cư dân; chỉ cập nhật bản ghi | FR-RES-12; BR-604 |
| Khóa | Hiệu lực | mở khóa | BQL xác nhận | FR-RES-12; BR-604 |
| Hiệu lực | Mất | báo mất | Thẻ mất → khóa ngay; tạo bản ghi cấp lại liên kết thẻ cũ | FR-RES-12; BR-609 |
| Hiệu lực | Hết hiệu lực | ngừng | Cư dân ngừng xe hoặc quan hệ cư trú kết thúc (tự động) | FR-RES-05; BR-607 |
| Khóa | Hết hiệu lực | ngừng | Như trên khi đang khóa | FR-RES-05; BR-607 |

- Biển số là PII (BR-602); Bảo vệ chỉ tra cứu, không sửa (FR-RES-15).

**Thay đổi so với catalog:** không.

## SD-07 — Vòng đời ST-07 Ticket

Quy trình: P-06 · Nguồn: process-catalog §21 (ST-07) · FR: FR-TKT-01…08, FR-EMG-01 · BR/EX: BR-701…710, BR-709b, EX-701…707.

![sd-07](../diagrams/svg/sd-07.svg)

<details><summary>Nguồn PlantUML (sd-07.puml)</summary>

```plantuml
@startuml
title SD-07 Vòng đời ST-07 Ticket
hide empty description
state "Mới" as moi
state "Đã tiếp nhận" as datiepnhan
state "Đã phân công" as daphancong
state "Đang xử lý" as dangxuly
state "Chờ vật tư" as chovattu
state "Chờ xác nhận" as choxacnhan
state "Đóng" as dong
state "Mở lại" as molai
[*] --> moi
moi --> datiepnhan : nhận
datiepnhan --> daphancong : giao
datiepnhan --> dong : không thuộc BQL
daphancong --> dangxuly : làm
dangxuly --> chovattu : chờ vật tư
chovattu --> dangxuly : có vật tư
dangxuly --> choxacnhan : xong
choxacnhan --> dong : đóng [cư dân xác nhận]
choxacnhan --> dong : hết hạn, không phản hồi
choxacnhan --> molai : không đạt [trong hạn mở lại]
molai --> daphancong : giao lại
dong --> molai : mở lại [trong hạn mở lại]
dong --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Mới | Đã tiếp nhận | nhận | A-05 tiếp nhận; ca khẩn rẽ sang P-07, không chờ phân loại | FR-TKT-01; FR-EMG-01; BR-711 |
| Đã tiếp nhận | Đã phân công | giao | A-10 xác nhận/sửa phân loại (A1 chỉ gợi ý); tạo work order (ST-08) hoặc chuyển đội CĐT/nhà thầu do BQL cập nhật hộ | FR-TKT-02, 03; BR-702, 710 |
| Đã tiếp nhận | Đóng | không thuộc BQL | Sửa riêng: trả lời hướng dẫn, đóng với lý do; spam đóng với lý do | FR-TKT-02; BR-702; EX-705 |
| Đã phân công | Đang xử lý | làm | A-08 nhận work order | FR-TKT-03 |
| Đang xử lý | Chờ vật tư | chờ vật tư | Nhập ngày dự kiến; lý do được duyệt thì không tính quá hạn | FR-TKT-05; EX-702 |
| Chờ vật tư | Đang xử lý | có vật tư | — | FR-TKT-05 |
| Đang xử lý | Chờ xác nhận | xong | Cần ảnh trước/sau và bản ghi BQL kiểm sơ bộ | FR-TKT-06, 07; BR-704, 705 |
| Chờ xác nhận | Đóng | đóng | Cư dân xác nhận hoàn tất | FR-TKT-06 |
| Chờ xác nhận | Đóng | hết hạn, không phản hồi | Sau hạn cấu hình (3 ngày) tự đóng, ghi "chưa có phản hồi" | FR-TKT-06; EX-703 |
| Chờ xác nhận | Mở lại | không đạt | Cư dân không đạt, ghi lý do; trong hạn mở lại (7 ngày) | FR-TKT-04; BR-706 |
| Mở lại | Đã phân công | giao lại | Quay về phân công | FR-TKT-04; BR-706 |
| Đóng | Mở lại | mở lại | Chỉ trong hạn mở lại; áp dụng cả ca tự đóng "chưa có phản hồi" | FR-TKT-04, 06; EX-703 |

- Ticket gắn vào ticket gốc: đóng gốc thì đóng các ticket con kèm thông báo (FR-TKT-08, BR-709b) — không thêm trạng thái.
- Hạn xử lý, hạn mở lại, hạn tự đóng là giá trị giữ chỗ (O-11).

**Thay đổi so với catalog:** Thêm chuyển **Đóng → Mở lại** (trong hạn) để khớp FR-TKT-06 ("có thể Mở lại"); process-catalog ST-07 chưa có. Xem F-03.

## SD-08 — Vòng đời ST-08 Work order

Quy trình: P-06, P-08 · Nguồn: process-catalog §21 (ST-08) · FR: FR-TKT-03, FR-MNT-03…05, FR-QR-02 · BR/EX: BR-704, 705, 724, 725, EX-721, EX-724.

![sd-08](../diagrams/svg/sd-08.svg)

<details><summary>Nguồn PlantUML (sd-08.puml)</summary>

```plantuml
@startuml
title SD-08 Vòng đời ST-08 Work order
hide empty description
state "Đã tạo" as datao
state "Đã giao" as dagiao
state "Đang làm" as dang
state "Đã nộp" as danop
state "Đã xác nhận" as daxacnhan
state "Tạm hoãn" as tamhoan
[*] --> datao
datao --> dagiao : giao việc
dagiao --> dang : quét QR đúng [đúng người, thiết bị, ca]
dang --> danop : nộp kết quả
danop --> daxacnhan : BQL xác nhận
danop --> dang : không đạt
dagiao --> tamhoan : tạm hoãn
tamhoan --> dagiao : tiếp tục
daxacnhan --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Đã tạo | Đã giao | giao việc | Giao Kỹ thuật theo ca | FR-TKT-03; FR-MNT-03 |
| Đã giao | Đang làm | quét QR đúng | Máy chủ kiểm: đúng người được giao, đúng thiết bị, đúng ca; sai thì từ chối + log (việc sửa ticket không cần QR) | FR-QR-02; BR-724; EX-721 |
| Đang làm | Đã nộp | nộp kết quả | Thiếu ảnh ở mục bắt buộc thì không nộp | FR-MNT-04; BR-725 |
| Đã nộp | Đã xác nhận | BQL xác nhận | A-04 xác nhận; chưa xác nhận còn Đã nộp | FR-MNT-05; BR-721, 705 |
| Đã nộp | Đang làm | không đạt | BQL trả lại làm lại | BR-705 |
| Đã giao | Tạm hoãn | tạm hoãn | Thiết bị đang sửa/ngừng; ghi lý do và ngày dự kiến | EX-724 |
| Tạm hoãn | Đã giao | tiếp tục | — | EX-724 |

- Lỗi phát hiện khi làm checklist tạo ticket liên kết (FR-MNT-08).

**Thay đổi so với catalog:** Quan hệ ST-08 ↔ ST-09 xem F-04.

## SD-09 — Vòng đời ST-09 Công việc bảo trì theo lịch

Quy trình: P-08 · Nguồn: process-catalog §21 (ST-09) · FR: FR-MNT-02, 03, 05, 07 · BR/EX: BR-722, 723, 726, 727.

![sd-09](../diagrams/svg/sd-09.svg)

<details><summary>Nguồn PlantUML (sd-09.puml)</summary>

```plantuml
@startuml
title SD-09 Vòng đời ST-09 Công việc bảo trì theo lịch
hide empty description
state "Đến hạn" as denhan
state "Đã giao" as dagiao
state "Quá hạn" as quahan
state "Hoàn thành" as hoanthanh
[*] --> denhan
denhan --> dagiao : giao
dagiao --> hoanthanh : hoàn thành
dagiao --> quahan : quá hạn
quahan --> hoanthanh : hoàn thành
hoanthanh --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Đến hạn | Đã giao | giao | Theo chu kỳ cấu hình (không gắn cứng từ S02) | FR-MNT-02, 03; BR-723 |
| Đã giao | Hoàn thành | hoàn thành | Work order (ST-08) Đã xác nhận; ghi nhật ký và cập nhật lịch kế tiếp | FR-MNT-05 |
| Đã giao | Quá hạn | quá hạn | Quá hạn cấu hình; cảnh báo A-04, tính vào báo cáo tỷ lệ quá hạn | FR-MNT-07; BR-727 |
| Quá hạn | Hoàn thành | hoàn thành | Hoàn thành muộn vẫn ghi nhận | FR-MNT-07 |

- Kế hoạch bảo trì cần BQT duyệt (bật/tắt) trước khi có hiệu lực (FR-MNT-06, BR-726) — đây là trạng thái của **kế hoạch**, chưa có ST riêng (F-05).

**Thay đổi so với catalog:** không.

## SD-10 — Vòng đời ST-10 QR cho phép vào

Quy trình: P-10 · Nguồn: process-catalog §21 (ST-10) · FR: FR-QR-04…09 · BR/EX: BR-741…749, EX-741…746.

![sd-10](../diagrams/svg/sd-10.svg)

<details><summary>Nguồn PlantUML (sd-10.puml)</summary>

```plantuml
@startuml
title SD-10 Vòng đời ST-10 QR cho phép vào
hide empty description
state "Chờ duyệt" as choduyet
state "Hiệu lực" as hieuluc
state "Đã dùng" as dadung
state "Hết hạn" as hethan
state "Thu hồi" as thuhoi
state "Từ chối" as tuchoi
[*] --> choduyet : [chuyển đồ / thi công]
[*] --> hieuluc : [khách / shipper]
choduyet --> hieuluc : duyệt
choduyet --> tuchoi : từ chối
hieuluc --> dadung : lượt cuối [hết lượt]
hieuluc --> hethan : hết hạn [quá hạn]
hieuluc --> thuhoi : thu hồi
dadung --> [*]
hethan --> [*]
thuhoi --> [*]
tuchoi --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Chờ duyệt | Hiệu lực | duyệt | A-05/A-04 duyệt chuyển đồ/thi công; cấp QR theo ngày/ca/cổng | FR-QR-05; BR-744 |
| Chờ duyệt | Từ chối | từ chối | Kèm lý do; chưa duyệt thì không có QR | FR-QR-05 |
| Hiệu lực | Đã dùng | lượt cuối | Quét hợp lệ tại chốt; giảm lượt bằng giao dịch nguyên tử (hai bảo vệ quét đồng thời: một thành công) | FR-QR-07; BR-741; EX-742 |
| Hiệu lực | Hết hạn | hết hạn | Quá hạn cấu hình | FR-QR-04; EX-741 |
| Hiệu lực | Thu hồi | thu hồi | Người tạo hoặc BQL; có hiệu lực ngay; cũng tự động khi quan hệ cư trú kết thúc | FR-QR-06; FR-RES-05; BR-748 |

- Khách/shipper: QR tạo ra ở thẳng **Hiệu lực** (không qua Chờ duyệt) — điểm vào thứ hai, mô tả trong Mermaid.
- Chiều ra chỉ ghi nhận, không đổi trạng thái QR (FR-QR-08, BA-12).

**Thay đổi so với catalog:** không.

## SD-11 — Vòng đời ST-11 Lượt đặt tiện ích

Quy trình: P-16 · Nguồn: process-catalog §21 (ST-11) · FR: FR-AMN-02…08 · BR/EX: BR-791…799b, EX-791…796.

![sd-11](../diagrams/svg/sd-11.svg)

<details><summary>Nguồn PlantUML (sd-11.puml)</summary>

```plantuml
@startuml
title SD-11 Vòng đời ST-11 Lượt đặt tiện ích
hide empty description
state "Chờ duyệt" as choduyet
state "Đã xác nhận" as daxacnhan
state "Hoàn thành" as hoanthanh
state "Không đến" as khongden
state "Đã hủy" as dahuy
state "Từ chối" as tuchoi
[*] --> choduyet : [tiện ích cần duyệt]
[*] --> daxacnhan : [tự động]
choduyet --> daxacnhan : duyệt
choduyet --> tuchoi : từ chối
daxacnhan --> dahuy : hủy [trước giờ bắt đầu hoặc tiện ích đóng]
daxacnhan --> hoanthanh : đã dùng
daxacnhan --> khongden : no-show
hoanthanh --> [*]
khongden --> [*]
dahuy --> [*]
tuchoi --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Chờ duyệt | Đã xác nhận | duyệt | A-05 duyệt; tiện ích không cần duyệt thì xác nhận tự động ngay | FR-AMN-03; BR-793 |
| Chờ duyệt | Từ chối | từ chối | Kèm lý do | FR-AMN-03; EX-791 |
| Đã xác nhận | Đã hủy | hủy | Hủy trước giờ bắt đầu (2 giờ) thì trả quota; tiện ích đóng bảo trì hoặc quan hệ cư trú kết thúc thì hủy kèm thông báo | FR-AMN-05, 08; BR-798; EX-793, 794 |
| Đã xác nhận | Hoàn thành | đã dùng | Ghi nhận sử dụng; không cấp quyền mở cửa/thiết bị | FR-AMN-09; BR-799 |
| Đã xác nhận | Không đến | no-show | Không đến; vượt ngưỡng (3 lần/quý) chỉ nhắc, không khóa | FR-AMN-05; BR-798 |

- Lượt trùng slot bị từ chối ngay khi đặt (giao dịch nguyên tử), không tạo bản ghi (FR-AMN-04, EX-792).
- Điểm vào thứ hai: tiện ích không cần duyệt → vào thẳng **Đã xác nhận**.

**Thay đổi so với catalog:** không.

## SD-12 — Vòng đời ST-12 Thông báo / bản gửi theo người nhận

Quy trình: P-09 · Nguồn: process-catalog §21 (ST-12) · FR: FR-NTF-02…05, FR-NTF-08 · BR/EX: BR-731…738, EX-731…734.

![sd-12](../diagrams/svg/sd-12.svg)

<details><summary>Nguồn PlantUML (sd-12.puml)</summary>

```plantuml
@startuml
title SD-12 Vòng đời ST-12 Thông báo / bản gửi theo người nhận
hide empty description
state "Đã tạo" as datao
state "Chờ duyệt" as choduyet
state "Đã phát hành" as daphathanh
state "Đã gửi" as dagui
state "Gửi lỗi" as guiloi
state "Đã nhận" as danhan
state "Đã đọc" as dadoc
[*] --> datao
datao --> choduyet : cần duyệt
choduyet --> daphathanh : duyệt
datao --> daphathanh : không cần duyệt
daphathanh --> dagui : gửi từng người
dagui --> guiloi : kênh lỗi
guiloi --> dagui : thử lại
dagui --> danhan : nhận
danhan --> dadoc : đọc
dadoc --> [*]
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Đã tạo | Chờ duyệt | cần duyệt | Thông báo chung/quy định: A-05 soạn, A-04 duyệt | FR-NTF-02; BR-735 |
| Chờ duyệt | Đã phát hành | duyệt | A-04 duyệt | FR-NTF-02 |
| Đã tạo | Đã phát hành | không cần duyệt | Thông báo phí (đã qua P-03), nhắc nợ, khẩn phát ngay | FR-NTF-02; BR-738 |
| Đã phát hành | Đã gửi | gửi từng người | Trong ứng dụng + một kênh ngoài mô phỏng; nợ/PII chỉ gửi người có quan hệ hiệu lực | FR-NTF-03, 04, 05; BR-732, 733 |
| Đã gửi | Gửi lỗi | kênh lỗi | Kênh ngoài lỗi | FR-NTF-05; EX-733 |
| Gửi lỗi | Đã gửi | thử lại | — | FR-NTF-05; EX-733 |
| Đã gửi | Đã nhận | nhận | Có xác nhận nhận | FR-NTF-03; BR-732 |
| Đã nhận | Đã đọc | đọc | Người nhận mở | FR-NTF-03; BR-732 |

- "Đã gửi" ≠ "Đã đọc" (BR-732). Nhắc lại cho người chưa đọc sau hạn (FR-NTF-06) không đổi trạng thái.
- Thu hồi/đính chính gửi nhầm (EX-732, FR-NTF-08) tạo thông báo đính chính mới; không có chuyển ngược.

**Thay đổi so với catalog:** ST-12 trộn hai cấp: **Thông báo** (Đã tạo, Chờ duyệt, Đã phát hành) và **bản gửi theo người nhận** (Đã gửi, Gửi lỗi, Đã nhận, Đã đọc); mô hình miền tách thành Notice và NoticeDelivery. Xem F-06.

## SD-13 — Vòng đời ST-13 Kỳ thanh toán

*rev.1 (19/10/2026, CR-001, D-061…D-077):* cập nhật theo SRS rev.1 — xem nguồn PlantUML.

Quy trình: P-02, P-05 · Nguồn: process-catalog §21 (ST-13, bổ sung 19/10/2026) · FR: FR-MTR-07, FR-PAY-14 · BR/EX: BR-207, 505; O-01.

![sd-13](../diagrams/svg/sd-13.svg)

<details><summary>Nguồn PlantUML (sd-13.puml)</summary>

```plantuml
@startuml
title SD-13 Vòng đời ST-13 Kỳ thanh toán (rev.1 CR-001: ba mốc)
hide empty description
state "Mở" as mo
state "Đã khóa chỉ số" as khoachiso
state "Đã phát hành" as phathanh
state "Đã đóng sổ" as dongso
[*] --> mo : mở kỳ [theo lịch chốt hằng tháng]
mo --> khoachiso : khóa chỉ số [đề nghị, BQL duyệt]
khoachiso --> phathanh : phát hành lô [đã duyệt]
phathanh --> dongso : đóng sổ [Trưởng/phó BQL; checklist 4 điều kiện]
dongso --> [*]
note right of dongso
  Nợ chưa thu không chặn đóng sổ; vẫn thu trong kỳ đang mở.
  Điều chỉnh sau đóng sổ ghi vào kỳ chưa đóng sổ sớm nhất.
end note
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Mở | Khóa | khóa kỳ | Trưởng/phó BQL xác nhận báo cáo kỳ (mặc định O-01); sau khóa chỉ sửa qua điều chỉnh ghi vào kỳ hiện tại, ghi rõ kỳ gốc | FR-MTR-07; FR-PAY-14; BR-505; O-01 |

- Thời điểm khóa và người khóa là mặc định O-01, chưa xác nhận với BQL (ASSUMPTION).

**Thay đổi so với catalog:** Thêm ST-13 (F-05).

## SD-14 — Vòng đời ST-14 Sự cố khẩn

*rev.1 (19/10/2026, CR-001, D-061…D-077):* cập nhật theo SRS rev.1 — xem nguồn PlantUML.

Quy trình: P-07 · Nguồn: process-catalog §21 (ST-14, bổ sung 19/10/2026) · FR: FR-EMG-01…03 · BR/EX: BR-711…716, EX-711, EX-712.

![sd-14](../diagrams/svg/sd-14.svg)

<details><summary>Nguồn PlantUML (sd-14.puml)</summary>

```plantuml
@startuml
title SD-14 Vòng đời ST-14 Sự cố khẩn (rev.1 CR-001)
hide empty description
state "Ghi nhận" as ghinhan
state "Đang xử lý" as dangxuly
state "Chờ quyết định hạ mức" as choquyetdinh
state "Đã phục hồi" as daphuchoi
state "Đóng" as dong
state "Hạ mức" as hamuc
[*] --> ghinhan : mở hồ sơ [BV/KY/HC/BQL; chọn người phụ trách]
ghinhan --> dangxuly : bắt đầu xử lý
ghinhan --> choquyetdinh : đề nghị hạ mức [HC/BQL]
dangxuly --> choquyetdinh : đề nghị hạ mức [HC/BQL]
choquyetdinh --> hamuc : BQL quyết định [không cần xác nhận ngoài hoặc đã có bằng chứng]
choquyetdinh --> dangxuly : BQL từ chối
dangxuly --> daphuchoi : xác nhận phục hồi [người được BQL chỉ định]
daphuchoi --> dong : đóng [Trưởng/phó BQL; có bằng chứng nếu cần xác nhận ngoài]
dong --> [*]
hamuc --> [*]
note bottom of hamuc
  Giữ hồ sơ gốc, liên kết ticket và lịch sử (EX-712).
end note
@enduml
```

</details>

| Từ | Đến | Sự kiện | Điều kiện / actor | Truy vết |
|---|---|---|---|---|
| Ghi nhận | Đang xử lý | giao người | Mọi ca khẩn có người phụ trách ngay khi tạo; không phụ thuộc AI | FR-EMG-01; BR-711 |
| Đang xử lý | Đã phục hồi | xác nhận | Cần người xác nhận phục hồi; "không còn cảnh báo" chưa đủ | FR-EMG-02; BR-716 |
| Đã phục hồi | Đóng | đóng | Đã ghi đủ diễn biến (bù nếu mất mạng, đánh dấu nhập bù) và báo cáo BQL; có thể mở ticket sửa chữa P-06 | FR-EMG-02, 03; EX-711 |
| Ghi nhận | Hạ mức | hạ mức | Báo khẩn nhưng không phải khẩn; ghi nhận rồi tiếp P-06 | EX-712 |
| Đang xử lý | Hạ mức | hạ mức | Như trên khi đã giao người | EX-712 |

- Đóng sự cố khi chưa xác nhận phục hồi bị chặn (FR-EMG-02). Kênh khẩn chính là điện thoại trực ngoài hệ thống (BR-715).

**Thay đổi so với catalog:** Thêm ST-14 (F-05).

## 15. Ứng viên ST còn lại (F-05)

Đã chốt 19/10/2026: thêm ST-13 (Kỳ thanh toán) và ST-14 (Sự cố khẩn). Ba đối tượng sau **chưa vẽ**, để đến Đợt 2–3; trạng thái chỉ **trích từ FR/AC**, không bổ sung.

| Đối tượng (ứng viên) | Trạng thái suy ra từ SRS | Nguồn |
|---|---|---|
| Cờ bất thường A3 | Mở → Đã đóng kèm kết luận đúng/sai/không rõ; không đóng nếu thiếu kết luận | FR-AI-13; BR-773 |
| Tài liệu nội quy/FAQ | Nháp → Đã duyệt (có ngày hiệu lực) → Hết hiệu lực | FR-AI-10; BR-764 |
| Kế hoạch bảo trì | Dự thảo → Chờ duyệt BQL → Chờ duyệt BQT (nếu bật) → Có hiệu lực | FR-MNT-06; BR-726 |

## 16. Tổng hợp thay đổi so với catalog (USER DECISION 19/10/2026)

Người dùng chốt: chấp nhận F-01, F-02, F-03, F-04, F-06, F-07; thêm ST-13, ST-14 cho F-05. Các thay đổi đã được áp vào [process-catalog](../analysis/process-catalog-v0.1.md) §7, §21.

| ID | Thay đổi | Lý do |
|---|---|---|
| F-01 | ST-02 thêm trạng thái **Thiếu chỉ số** (và chuyển Thiếu chỉ số → Đã nhập khi bổ sung). | FR-MTR-06, BR-206 yêu cầu trạng thái này nhưng ST-02 không có. |
| F-02 | Thanh toán một phần/quá hạn/Dư có **không** là trạng thái ST-03. | Là thuộc tính khoản phải thu (xem domain-model DM-B2). |
| F-03 | ST-07 thêm chuyển **Đóng → Mở lại** trong hạn. | FR-TKT-06 nói ticket tự đóng "có thể Mở lại"; ST-07 gốc không có. |
| F-04 | Giữ hai vòng đời ST-08 và ST-09; ST-09.Hoàn thành tương đương ST-08.Đã xác nhận. | FR-MNT-03 sinh work order; FR-MNT-05 "Hoàn thành". |
| F-05 | Thêm ST-13 Kỳ thanh toán và ST-14 Sự cố khẩn. | FR-MTR-07, FR-PAY-14, FR-EMG-02. |
| F-06 | ST-12 giữ một sơ đồ, gồm hai cấp (thông báo / bản gửi theo người nhận); tách khi thiết kế. | BR-732. |
| F-07 | ST-05 tách "Chờ duyệt" thành Chờ duyệt BQL / BQT. | Nhất quán ST-03 và FR-PAY-13. |

## 17. Checkpoint

- *Đã xong:* 14 vòng đời (ST-01…ST-14) bằng PlantUML, bảng chuyển trạng thái có điều kiện và truy vết.
- *Quyết định:* USER DECISION 19/10/2026 chấp nhận F-01…F-07 như trên và đã cập nhật process-catalog §7, §21.
- *Mở:* ba ứng viên ở mục 15 (cờ A3, tài liệu FAQ, kế hoạch bảo trì).
- *Bước tiếp:* Gate 1 (duyệt SRS cùng bộ mô hình).

- *rev.1 (19/10/2026):* áp dụng CR-001 cho SD-02 (khóa chỉ số có duyệt, đính chính chỉ-thêm), SD-03 (duyệt theo lô kỳ × tòa), SD-13 (ba mốc: khóa chỉ số, phát hành, đóng sổ), SD-14 (đề nghị/quyết định hạ mức, người xác nhận được chỉ định). Không phải Gate 3.
