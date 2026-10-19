# Sequence hộp đen mức hệ thống — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** SQ-01…SQ-09 cho DEMO-01…05 và ngoại lệ chính (DEMO-06, DEMO-07, giao dịch chưa định danh). **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

> **Hộp đen:** chỉ có actor ↔ Hệ thống ↔ hệ thống ngoài **mô phỏng**; không có thành phần bên trong, không API, không công nghệ. Ký pháp: mũi tên liền = yêu cầu đồng bộ, mũi tên đứt nét = trả lời, đầu mũi tên mở = thông báo bất đồng bộ, màu đỏ = từ chối/chặn; opt, alt, par là combined fragment; thanh dọc trên Hệ thống là activation. Mỗi thông điệp có truy vết FR (số thứ tự khớp bảng).

---

## SQ-01 — khai báo cư dân và chỉ số nước

Kịch bản: DEMO-01 (phần 1) · P: P-01, P-02 · SC: SC-101, SC-102, SC-103.

![sq-01](../diagrams/svg/sq-01.svg)

<details><summary>Nguồn PlantUML (sq-01.puml)</summary>

```plantuml
@startuml
title SQ-01 DEMO-01 phần 1: khai báo cư dân và chỉ số nước
autonumber
hide footbox
actor "Hành chính (A-05)" as hc
actor "Trưởng/phó BQL (A-04)" as bql
actor "Kỹ thuật (A-08)" as kt
participant "Hệ thống" as sys
== Khai báo cư trú ==
hc -> sys : tạo quan hệ cư trú\n<size:9>FR-RES-02</size>
activate sys
sys --> hc : Chờ duyệt, chưa cấp quyền\n<size:9>FR-RES-02</size>
deactivate sys
bql -> sys : duyệt quan hệ\n<size:9>FR-RES-03</size>
activate sys
sys --> bql : Hiệu lực, cấp quyền app\n<size:9>FR-RES-03, 05</size>
deactivate sys
== Chỉ số nước ==
kt -> sys : nhập chỉ số + ảnh (110 < 120)\n<size:9>FR-MTR-01</size>
activate sys
opt số mới < số kỳ trước, không có lý do (EX-201)
sys -[#red]-> kt : chặn: số giảm không lý do\n<size:9>FR-MTR-02; EX-201</size>
deactivate sys
kt -> sys : nhập lại số đúng + ảnh\n<size:9>FR-MTR-01</size>
activate sys
end
sys --> kt : tiêu thụ đã tính\n<size:9>FR-MTR-02</size>
deactivate sys
kt -> sys : kiểm tra lần hai (đạt)\n<size:9>FR-MTR-04</size>
activate sys
sys --> kt : chỉ số Đã kiểm\n<size:9>FR-MTR-04; ST-02</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | hc → sys | tạo quan hệ cư trú | FR-RES-02 |
| 2 | sys → hc | Chờ duyệt, chưa cấp quyền | FR-RES-02 |
| 3 | bql → sys | duyệt quan hệ | FR-RES-03 |
| 4 | sys → bql | Hiệu lực, cấp quyền app | FR-RES-03, 05 |
| 5 | kt → sys | nhập chỉ số + ảnh (110 < 120) | FR-MTR-01 |
| 6 | sys → kt | chặn: số giảm không lý do | FR-MTR-02; EX-201 |
| 7 | kt → sys | nhập lại số đúng + ảnh | FR-MTR-01 |
| 8 | sys → kt | tiêu thụ đã tính | FR-MTR-02 |
| 9 | kt → sys | kiểm tra lần hai (đạt) | FR-MTR-04 |
| 10 | sys → kt | chỉ số Đã kiểm | FR-MTR-04; ST-02 |

## SQ-02 — thông báo phí, ghi thu thiếu, nhắc nợ, báo cáo

Kịch bản: DEMO-01 (phần 2) · P: P-03, P-04, P-09 · SC: SC-104…108, SC-113, SC-114.

![sq-02](../diagrams/svg/sq-02.svg)

<details><summary>Nguồn PlantUML (sq-02.puml)</summary>

```plantuml
@startuml
title SQ-02 DEMO-01 phần 2: thông báo phí, ghi thu thiếu, nhắc nợ, báo cáo
autonumber
hide footbox
actor "Kế toán (A-06/07)" as kt
actor "BQL (A-04)" as bql
actor "BQT (A-13)" as bqt
actor "Cư dân (A-01)" as cd
participant "Hệ thống" as sys
participant "Kênh ngoài (E-02)" as ext <<hệ thống ngoài, mô phỏng>>
== Lập, duyệt, phát hành ==
kt -> sys : tạo dự thảo hàng loạt theo kỳ\n<size:9>FR-FEE-06</size>
activate sys
sys --> kt : dự thảo từng căn, mỗi khoản một dòng\n<size:9>FR-FEE-02…04, 06</size>
deactivate sys
kt -> sys : gửi duyệt\n<size:9>FR-FEE-07</size>
activate sys
bql -> sys : kiểm tra + duyệt\n<size:9>FR-FEE-07</size>
opt bước BQT bật
sys -[#red]-> bqt : chờ duyệt BQT (nếu bật)\n<size:9>FR-FEE-07</size>
deactivate sys
bqt -> sys : duyệt\n<size:9>FR-FEE-07; D-018</size>
activate sys
end
par thông báo trong ứng dụng và kênh ngoài
sys -> cd : thông báo phí đã phát hành\n<size:9>FR-FEE-08; FR-NTF-01</size>
else
sys ->> ext : gửi qua kênh ngoài\n<size:9>FR-NTF-05</size>
end
ext -> sys : trạng thái gửi / nhận\n<size:9>FR-NTF-03</size>
== Cư dân xem ==
cd -> sys : xem thông báo + công nợ căn mình\n<size:9>FR-AUTH-03</size>
sys --> cd : chi tiết từng khoản; Đã đọc\n<size:9>FR-NTF-03</size>
deactivate sys
== Thu thiếu, nhắc nợ ==
kt -> sys : ghi thu thiếu + chứng từ\n<size:9>FR-PAY-01, 02</size>
activate sys
sys --> kt : biên nhận; còn nợ từng khoản\n<size:9>FR-PAY-02, 08</size>
deactivate sys
opt quá hạn mà còn nợ
sys ->> cd : nhắc nợ quá hạn (không cắt dịch vụ)\n<size:9>FR-PAY-09</size>
end
kt -> sys : báo cáo công nợ\n<size:9>FR-PAY-10</size>
activate sys
sys --> kt : aging theo kỳ, tòa, căn\n<size:9>FR-PAY-10</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | kt → sys | tạo dự thảo hàng loạt theo kỳ | FR-FEE-06 |
| 2 | sys → kt | dự thảo từng căn, mỗi khoản một dòng | FR-FEE-02…04, 06 |
| 3 | kt → sys | gửi duyệt | FR-FEE-07 |
| 4 | bql → sys | kiểm tra + duyệt | FR-FEE-07 |
| 5 | sys → bqt | chờ duyệt BQT (nếu bật) | FR-FEE-07 |
| 6 | bqt → sys | duyệt | FR-FEE-07; D-018 |
| 7 | sys → cd | thông báo phí đã phát hành | FR-FEE-08; FR-NTF-01 |
| 8 | sys → ext | gửi qua kênh ngoài | FR-NTF-05 |
| 9 | ext → sys | trạng thái gửi / nhận | FR-NTF-03 |
| 10 | cd → sys | xem thông báo + công nợ căn mình | FR-AUTH-03 |
| 11 | sys → cd | chi tiết từng khoản; Đã đọc | FR-NTF-03 |
| 12 | kt → sys | ghi thu thiếu + chứng từ | FR-PAY-01, 02 |
| 13 | sys → kt | biên nhận; còn nợ từng khoản | FR-PAY-02, 08 |
| 14 | sys → cd | nhắc nợ quá hạn (không cắt dịch vụ) | FR-PAY-09 |
| 15 | kt → sys | báo cáo công nợ | FR-PAY-10 |
| 16 | sys → kt | aging theo kỳ, tòa, căn | FR-PAY-10 |

## SQ-03 — phản ánh đến đóng, có mở lại và ca khẩn

Kịch bản: DEMO-02 · P: P-06, P-07, P-11 · SC: SC-110, SC-111, SC-301.

![sq-03](../diagrams/svg/sq-03.svg)

<details><summary>Nguồn PlantUML (sq-03.puml)</summary>

```plantuml
@startuml
title SQ-03 DEMO-02: phản ánh đến đóng, có mở lại và ca khẩn
autonumber
hide footbox
actor "Cư dân (A-01)" as cd
actor "CSKH/Điều phối (A-05, A-10)" as hc
actor "Kỹ thuật (A-08)" as kt
participant "Hệ thống" as sys
== Phản ánh thường ==
cd -> sys : gửi phản ánh + ảnh\n<size:9>FR-TKT-01</size>
activate sys
sys --> cd : ticket Mới\n<size:9>FR-TKT-01</size>
deactivate sys
hc -> sys : tiếp nhận, phân loại\n<size:9>FR-TKT-02</size>
activate sys
opt A1 bật
sys ->> hc : gợi ý nhóm + độ tin cậy (nếu A1 bật)\n<size:9>FR-AI-01, 02</size>
end
hc -> sys : xác nhận phân loại, giao kỹ thuật\n<size:9>FR-TKT-03</size>
sys -> kt : work order\n<size:9>FR-TKT-03; ST-08</size>
kt -> sys : xử lý xong + ảnh trước/sau\n<size:9>FR-TKT-06</size>
sys -> cd : chờ xác nhận\n<size:9>FR-TKT-06; ST-07</size>
== Không đạt, mở lại, đóng ==
opt cư dân không đạt, còn trong hạn mở lại
cd -> sys : không đạt + lý do\n<size:9>FR-TKT-04</size>
sys -> kt : Mở lại, giao lại\n<size:9>FR-TKT-04; BR-706</size>
kt -> sys : xử lý lại + ảnh\n<size:9>FR-TKT-06</size>
end
cd -> sys : xác nhận hoàn tất\n<size:9>FR-TKT-06</size>
sys --> cd : ticket Đóng\n<size:9>FR-TKT-04</size>
deactivate sys
== Ca khẩn (ngoại lệ) ==
cd -> sys : báo ca khẩn (mất điện)\n<size:9>FR-EMG-01</size>
activate sys
sys -[#red]-> kt : người phụ trách, không qua AI\n<size:9>FR-EMG-01; BR-711</size>
deactivate sys
kt -> sys : nhật ký diễn biến + xác nhận phục hồi\n<size:9>FR-EMG-02</size>
activate sys
sys ->> cd : thông báo diễn biến\n<size:9>FR-EMG-02; FR-NTF-01</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | cd → sys | gửi phản ánh + ảnh | FR-TKT-01 |
| 2 | sys → cd | ticket Mới | FR-TKT-01 |
| 3 | hc → sys | tiếp nhận, phân loại | FR-TKT-02 |
| 4 | sys → hc | gợi ý nhóm + độ tin cậy (nếu A1 bật) | FR-AI-01, 02 |
| 5 | hc → sys | xác nhận phân loại, giao kỹ thuật | FR-TKT-03 |
| 6 | sys → kt | work order | FR-TKT-03; ST-08 |
| 7 | kt → sys | xử lý xong + ảnh trước/sau | FR-TKT-06 |
| 8 | sys → cd | chờ xác nhận | FR-TKT-06; ST-07 |
| 9 | cd → sys | không đạt + lý do | FR-TKT-04 |
| 10 | sys → kt | Mở lại, giao lại | FR-TKT-04; BR-706 |
| 11 | kt → sys | xử lý lại + ảnh | FR-TKT-06 |
| 12 | cd → sys | xác nhận hoàn tất | FR-TKT-06 |
| 13 | sys → cd | ticket Đóng | FR-TKT-04 |
| 14 | cd → sys | báo ca khẩn (mất điện) | FR-EMG-01 |
| 15 | sys → kt | người phụ trách, không qua AI | FR-EMG-01; BR-711 |
| 16 | kt → sys | nhật ký diễn biến + xác nhận phục hồi | FR-EMG-02 |
| 17 | sys → cd | thông báo diễn biến | FR-EMG-02; FR-NTF-01 |

## SQ-04 — bảo trì theo lịch với QR checkpoint

Kịch bản: DEMO-03 · P: P-08 · SC: SC-112, SC-201.

![sq-04](../diagrams/svg/sq-04.svg)

<details><summary>Nguồn PlantUML (sq-04.puml)</summary>

```plantuml
@startuml
title SQ-04 DEMO-03: bảo trì theo lịch với QR checkpoint
autonumber
hide footbox
actor "Kỹ thuật được giao (A-08)" as kt
actor "Kỹ thuật không được giao" as kt2
actor "Trưởng/phó BQL (A-04)" as bql
actor "BQT (A-13)" as bqt
participant "Hệ thống" as sys
== Kế hoạch được duyệt ==
kt -> sys : lập kế hoạch + chu kỳ\n<size:9>FR-MNT-01, 02</size>
activate sys
bql -> sys : duyệt kế hoạch\n<size:9>FR-MNT-06</size>
opt bước BQT bật
sys -[#red]-> bqt : chờ duyệt BQT (nếu bật)\n<size:9>FR-MNT-06</size>
deactivate sys
bqt -> sys : duyệt\n<size:9>FR-MNT-06; D-018</size>
activate sys
end
== Quét QR ==
sys -> kt : đến hạn: work order theo ca\n<size:9>FR-MNT-03</size>
alt quét bởi người không được giao
kt2 -> sys : quét QR thiết bị\n<size:9>FR-QR-02</size>
sys -[#red]-> kt2 : từ chối + ghi nhật ký\n<size:9>FR-QR-02; EX-721</size>
deactivate sys
else quét bởi người được giao, đúng thiết bị, đúng ca
kt -> sys : quét QR đúng thiết bị, đúng ca\n<size:9>FR-QR-02</size>
activate sys
sys --> kt : mở checklist của thiết bị\n<size:9>FR-QR-02</size>
deactivate sys
end
== Nộp và xác nhận ==
kt -> sys : nộp checklist + ảnh, mục lỗi\n<size:9>FR-MNT-04</size>
activate sys
opt có mục không đạt
sys ->> bql : ticket liên kết (P-06)\n<size:9>FR-MNT-08</size>
end
bql -> sys : xác nhận kết quả\n<size:9>FR-MNT-05</size>
sys --> bql : công việc Hoàn thành\n<size:9>FR-MNT-05; ST-09</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | kt → sys | lập kế hoạch + chu kỳ | FR-MNT-01, 02 |
| 2 | bql → sys | duyệt kế hoạch | FR-MNT-06 |
| 3 | sys → bqt | chờ duyệt BQT (nếu bật) | FR-MNT-06 |
| 4 | bqt → sys | duyệt | FR-MNT-06; D-018 |
| 5 | sys → kt | đến hạn: work order theo ca | FR-MNT-03 |
| 6 | kt2 → sys | quét QR thiết bị | FR-QR-02 |
| 7 | sys → kt2 | từ chối + ghi nhật ký | FR-QR-02; EX-721 |
| 8 | kt → sys | quét QR đúng thiết bị, đúng ca | FR-QR-02 |
| 9 | sys → kt | mở checklist của thiết bị | FR-QR-02 |
| 10 | kt → sys | nộp checklist + ảnh, mục lỗi | FR-MNT-04 |
| 11 | sys → bql | ticket liên kết (P-06) | FR-MNT-08 |
| 12 | bql → sys | xác nhận kết quả | FR-MNT-05 |
| 13 | sys → bql | công việc Hoàn thành | FR-MNT-05; ST-09 |

## SQ-05 — QR khách, quét tại chốt, thu hồi, chuyển đồ, quét đồng thời

Kịch bản: DEMO-04 · P: P-10 · SC: SC-202…207.

![sq-05](../diagrams/svg/sq-05.svg)

<details><summary>Nguồn PlantUML (sq-05.puml)</summary>

```plantuml
@startuml
title SQ-05 DEMO-04: QR khách, quét tại chốt, thu hồi, chuyển đồ, quét đồng thời
autonumber
hide footbox
actor "Cư dân (A-01)" as cd
actor "Khách cầm QR (X-01)" as kh
actor "Bảo vệ 1 (A-09)" as bv
actor "Bảo vệ 2 (A-09)" as bv2
actor "BQL (A-05/A-04)" as bql
participant "Hệ thống" as sys
== QR khách A: hết lượt ==
cd -> sys : tạo QR khách A (hạn, 2 lượt, cổng)\n<size:9>FR-QR-04</size>
activate sys
sys --> cd : mã QR A\n<size:9>FR-QR-04</size>
deactivate sys
cd ->> kh : gửi QR A (ngoài hệ thống)\n<size:9>BR-747</size>
bv -> sys : quét QR A, lượt 1\n<size:9>FR-QR-07</size>
activate sys
sys --> bv : hợp lệ: cho vào, còn 1 lượt\n<size:9>FR-QR-07</size>
deactivate sys
bv -> sys : quét QR A, lượt 2\n<size:9>FR-QR-07</size>
activate sys
sys --> bv : hợp lệ, hết lượt (Đã dùng)\n<size:9>FR-QR-07; ST-10</size>
deactivate sys
opt vượt số lượt
bv -> sys : quét QR A, lượt 3\n<size:9>FR-QR-07</size>
activate sys
sys -[#red]-> bv : từ chối: hết lượt + log\n<size:9>FR-QR-07; EX-741</size>
deactivate sys
end
== QR khách B: thu hồi ==
cd -> sys : tạo QR khách B\n<size:9>FR-QR-04</size>
activate sys
sys --> cd : mã QR B\n<size:9>FR-QR-04</size>
deactivate sys
cd -> sys : thu hồi QR B\n<size:9>FR-QR-06</size>
activate sys
sys --> cd : đã thu hồi, hiệu lực ngay\n<size:9>FR-QR-06</size>
deactivate sys
bv -> sys : quét QR B đã thu hồi\n<size:9>FR-QR-06, 07</size>
activate sys
sys -[#red]-> bv : từ chối: đã thu hồi + log\n<size:9>FR-QR-07; EX-741</size>
deactivate sys
== Chuyển đồ ==
cd -> sys : yêu cầu chuyển đồ\n<size:9>FR-QR-05</size>
activate sys
bql -> sys : duyệt, cấp QR theo ngày\n<size:9>FR-QR-05</size>
sys --> cd : QR chuyển đồ\n<size:9>FR-QR-05</size>
deactivate sys
== Quét đồng thời ==
cd -> sys : tạo QR shipper C (một lượt)\n<size:9>FR-QR-04; BR-744</size>
activate sys
sys --> cd : mã QR C\n<size:9>FR-QR-04</size>
deactivate sys
par hai bảo vệ quét đồng thời
bv -> sys : quét QR C còn 1 lượt\n<size:9>FR-QR-07</size>
activate sys
sys --> bv : thành công (giao dịch nguyên tử)\n<size:9>FR-QR-07; EX-742</size>
deactivate sys
else
bv2 -> sys : quét cùng QR C đồng thời\n<size:9>FR-QR-07</size>
activate sys
sys -[#red]-> bv2 : đã dùng, từ chối\n<size:9>FR-QR-07; EX-742</size>
deactivate sys
end
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | cd → sys | tạo QR khách A (hạn, 2 lượt, cổng) | FR-QR-04 |
| 2 | sys → cd | mã QR A | FR-QR-04 |
| 3 | cd → kh | gửi QR A (ngoài hệ thống) | BR-747 |
| 4 | bv → sys | quét QR A, lượt 1 | FR-QR-07 |
| 5 | sys → bv | hợp lệ: cho vào, còn 1 lượt | FR-QR-07 |
| 6 | bv → sys | quét QR A, lượt 2 | FR-QR-07 |
| 7 | sys → bv | hợp lệ, hết lượt (Đã dùng) | FR-QR-07; ST-10 |
| 8 | bv → sys | quét QR A, lượt 3 | FR-QR-07 |
| 9 | sys → bv | từ chối: hết lượt + log | FR-QR-07; EX-741 |
| 10 | cd → sys | tạo QR khách B | FR-QR-04 |
| 11 | sys → cd | mã QR B | FR-QR-04 |
| 12 | cd → sys | thu hồi QR B | FR-QR-06 |
| 13 | sys → cd | đã thu hồi, hiệu lực ngay | FR-QR-06 |
| 14 | bv → sys | quét QR B đã thu hồi | FR-QR-06, 07 |
| 15 | sys → bv | từ chối: đã thu hồi + log | FR-QR-07; EX-741 |
| 16 | cd → sys | yêu cầu chuyển đồ | FR-QR-05 |
| 17 | bql → sys | duyệt, cấp QR theo ngày | FR-QR-05 |
| 18 | sys → cd | QR chuyển đồ | FR-QR-05 |
| 19 | cd → sys | tạo QR shipper C (một lượt) | FR-QR-04; BR-744 |
| 20 | sys → cd | mã QR C | FR-QR-04 |
| 21 | bv → sys | quét QR C còn 1 lượt | FR-QR-07 |
| 22 | sys → bv | thành công (giao dịch nguyên tử) | FR-QR-07; EX-742 |
| 23 | bv2 → sys | quét cùng QR C đồng thời | FR-QR-07 |
| 24 | sys → bv2 | đã dùng, từ chối | FR-QR-07; EX-742 |

## SQ-06 — đặt tiện ích

Kịch bản: DEMO-05 · P: P-16 · SC: SC-116, SC-407.

![sq-06](../diagrams/svg/sq-06.svg)

<details><summary>Nguồn PlantUML (sq-06.puml)</summary>

```plantuml
@startuml
title SQ-06 DEMO-05: đặt tiện ích
autonumber
hide footbox
actor "Cư dân A (A-01)" as cd
actor "Cư dân B (A-01)" as cd2
actor "CSKH (A-05)" as bql
participant "Hệ thống" as sys
== Đặt và xung đột ==
cd -> sys : đặt sân, slot S1\n<size:9>FR-AMN-02</size>
activate sys
sys --> cd : Đã xác nhận (tự động)\n<size:9>FR-AMN-03</size>
deactivate sys
cd -> sys : đặt sân, slot S2\n<size:9>FR-AMN-02</size>
activate sys
sys --> cd : Đã xác nhận (tự động)\n<size:9>FR-AMN-03</size>
deactivate sys
opt slot đã có người đặt
cd2 -> sys : đặt cùng slot S1\n<size:9>FR-AMN-04</size>
activate sys
sys -[#red]-> cd2 : từ chối: slot đã kín\n<size:9>FR-AMN-04; EX-792</size>
deactivate sys
end
opt vượt quota 2 lượt/tuần
cd -> sys : đặt lượt thứ 3 trong tuần\n<size:9>FR-AMN-02</size>
activate sys
sys -[#red]-> cd : từ chối: hết quota\n<size:9>FR-AMN-02; EX-791</size>
deactivate sys
end
== Hủy, trả quota ==
opt hủy trước giờ bắt đầu (2 giờ)
cd -> sys : hủy S2 trước giờ (2 giờ)\n<size:9>FR-AMN-05</size>
activate sys
sys --> cd : đã hủy, trả quota\n<size:9>FR-AMN-05</size>
deactivate sys
end
== Đóng bảo trì ==
cd2 -> sys : đặt slot S3\n<size:9>FR-AMN-02</size>
activate sys
sys --> cd2 : Đã xác nhận\n<size:9>FR-AMN-03</size>
deactivate sys
bql -> sys : đóng tiện ích để bảo trì\n<size:9>FR-AMN-08</size>
activate sys
sys ->> cd2 : lượt S3 Đã hủy + thông báo\n<size:9>FR-AMN-08; EX-793</size>
sys ->> cd : lượt S1 Đã hủy + thông báo\n<size:9>FR-AMN-08; EX-793</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | cd → sys | đặt sân, slot S1 | FR-AMN-02 |
| 2 | sys → cd | Đã xác nhận (tự động) | FR-AMN-03 |
| 3 | cd → sys | đặt sân, slot S2 | FR-AMN-02 |
| 4 | sys → cd | Đã xác nhận (tự động) | FR-AMN-03 |
| 5 | cd2 → sys | đặt cùng slot S1 | FR-AMN-04 |
| 6 | sys → cd2 | từ chối: slot đã kín | FR-AMN-04; EX-792 |
| 7 | cd → sys | đặt lượt thứ 3 trong tuần | FR-AMN-02 |
| 8 | sys → cd | từ chối: hết quota | FR-AMN-02; EX-791 |
| 9 | cd → sys | hủy S2 trước giờ (2 giờ) | FR-AMN-05 |
| 10 | sys → cd | đã hủy, trả quota | FR-AMN-05 |
| 11 | cd2 → sys | đặt slot S3 | FR-AMN-02 |
| 12 | sys → cd2 | Đã xác nhận | FR-AMN-03 |
| 13 | bql → sys | đóng tiện ích để bảo trì | FR-AMN-08 |
| 14 | sys → cd2 | lượt S3 Đã hủy + thông báo | FR-AMN-08; EX-793 |
| 15 | sys → cd | lượt S1 Đã hủy + thông báo | FR-AMN-08; EX-793 |

## SQ-07 — điều chỉnh sau phát hành

Kịch bản: DEMO-06 (ngoại lệ tài chính) · P: P-05 · SC: SC-107, SC-108, SC-114.

![sq-07](../diagrams/svg/sq-07.svg)

<details><summary>Nguồn PlantUML (sq-07.puml)</summary>

```plantuml
@startuml
title SQ-07 DEMO-06: điều chỉnh sau phát hành
autonumber
hide footbox
actor "Kế toán (A-06)" as kt
actor "Trưởng/phó BQL (A-04)" as bql
actor "BQT (A-13)" as bqt
actor "Cư dân (A-01)" as cd
participant "Hệ thống" as sys
== Chưa thu: hủy + thay thế ==
kt -> sys : đề nghị điều chỉnh (sai đơn giá) + lý do\n<size:9>FR-PAY-11</size>
activate sys
alt thông báo chưa có tiền thu
kt -> sys : chọn hủy + thay thế (chưa thu)\n<size:9>FR-PAY-12</size>
bql -> sys : duyệt\n<size:9>FR-PAY-13</size>
opt bước BQT bật
sys -[#red]-> bqt : chờ duyệt BQT (nếu bật)\n<size:9>FR-PAY-13</size>
deactivate sys
bqt -> sys : duyệt\n<size:9>FR-PAY-13</size>
activate sys
end
sys -> cd : thông báo thay thế, liên kết bản cũ\n<size:9>FR-PAY-16; BR-506</size>
else thông báo đã có tiền thu
kt -> sys : chọn hủy thông báo đã có thu\n<size:9>FR-PAY-12</size>
sys -[#red]-> kt : từ chối, đề nghị bút toán điều chỉnh\n<size:9>FR-PAY-12; BR-502</size>
deactivate sys
kt -> sys : đề nghị bút toán điều chỉnh\n<size:9>FR-PAY-11</size>
activate sys
bql -> sys : duyệt (và BQT nếu bật)\n<size:9>FR-PAY-13</size>
sys ->> cd : thông báo điều chỉnh\n<size:9>FR-PAY-16</size>
end
== Tra nhật ký ==
bql -> sys : tra nhật ký điều chỉnh\n<size:9>FR-AUD-01</size>
sys --> bql : nhật ký bất biến, không sửa/xóa\n<size:9>FR-AUD-01</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | kt → sys | đề nghị điều chỉnh (sai đơn giá) + lý do | FR-PAY-11 |
| 2 | kt → sys | chọn hủy + thay thế (chưa thu) | FR-PAY-12 |
| 3 | bql → sys | duyệt | FR-PAY-13 |
| 4 | sys → bqt | chờ duyệt BQT (nếu bật) | FR-PAY-13 |
| 5 | bqt → sys | duyệt | FR-PAY-13 |
| 6 | sys → cd | thông báo thay thế, liên kết bản cũ | FR-PAY-16; BR-506 |
| 7 | kt → sys | chọn hủy thông báo đã có thu | FR-PAY-12 |
| 8 | sys → kt | từ chối, đề nghị bút toán điều chỉnh | FR-PAY-12; BR-502 |
| 9 | kt → sys | đề nghị bút toán điều chỉnh | FR-PAY-11 |
| 10 | bql → sys | duyệt (và BQT nếu bật) | FR-PAY-13 |
| 11 | sys → cd | thông báo điều chỉnh | FR-PAY-16 |
| 12 | bql → sys | tra nhật ký điều chỉnh | FR-AUD-01 |
| 13 | sys → bql | nhật ký bất biến, không sửa/xóa | FR-AUD-01 |

## SQ-08 — giao dịch chưa định danh và ghi nhầm căn

Kịch bản: Ngoại lệ tài chính (EX-401, EX-405) · P: P-04, P-05 · SC: SC-106, SC-107.

![sq-08](../diagrams/svg/sq-08.svg)

<details><summary>Nguồn PlantUML (sq-08.puml)</summary>

```plantuml
@startuml
title SQ-08 Ngoại lệ: giao dịch chưa định danh và ghi nhầm căn
autonumber
hide footbox
participant "Sao kê (E-01)" as bank <<hệ thống ngoài, mô phỏng>>
actor "Kế toán/Thủ quỹ" as kt
actor "Trưởng/phó BQL (A-04)" as bql
participant "Hệ thống" as sys
== Chưa định danh ==
bank ->> kt : dòng chuyển khoản không nội dung\n<size:9>BR-404</size>
kt -> sys : nhập dòng sao kê\n<size:9>FR-PAY-07</size>
activate sys
opt không xác định được căn/khoản
sys -[#red]-> kt : hàng chờ chưa định danh, chưa gạch nợ\n<size:9>FR-PAY-04; EX-401</size>
deactivate sys
kt -> sys : gán căn + bằng chứng\n<size:9>FR-PAY-04</size>
activate sys
sys --> kt : ghi thu, gạch nợ, biên nhận\n<size:9>FR-PAY-04, 08</size>
deactivate sys
end
== Ghi nhầm căn ==
opt phát hiện ghi nhầm căn
kt -> sys : phát hiện ghi nhầm căn: đề nghị đảo\n<size:9>FR-PAY-15; EX-405</size>
activate sys
bql -> sys : duyệt đảo\n<size:9>FR-PAY-15</size>
sys --> kt : đảo + ghi lại đúng căn, có liên kết\n<size:9>FR-PAY-05, 15</size>
deactivate sys
end
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | bank → kt | dòng chuyển khoản không nội dung | BR-404 |
| 2 | kt → sys | nhập dòng sao kê | FR-PAY-07 |
| 3 | sys → kt | hàng chờ chưa định danh, chưa gạch nợ | FR-PAY-04; EX-401 |
| 4 | kt → sys | gán căn + bằng chứng | FR-PAY-04 |
| 5 | sys → kt | ghi thu, gạch nợ, biên nhận | FR-PAY-04, 08 |
| 6 | kt → sys | phát hiện ghi nhầm căn: đề nghị đảo | FR-PAY-15; EX-405 |
| 7 | bql → sys | duyệt đảo | FR-PAY-15 |
| 8 | sys → kt | đảo + ghi lại đúng căn, có liên kết | FR-PAY-05, 15 |

## SQ-09 — chuyển nhà giữa kỳ

Kịch bản: DEMO-07 (ngoại lệ cư trú) · P: P-01 · SC: SC-102, SC-115.

![sq-09](../diagrams/svg/sq-09.svg)

<details><summary>Nguồn PlantUML (sq-09.puml)</summary>

```plantuml
@startuml
title SQ-09 DEMO-07: chuyển nhà giữa kỳ
autonumber
hide footbox
actor "Hành chính (A-05)" as hc
actor "Trưởng/phó BQL (A-04)" as bql
actor "Người cũ (A-02)" as old
actor "Người mới (A-02)" as new
participant "Hệ thống" as sys
== Kết thúc quan hệ cũ ==
hc -> sys : ghi ngày kết thúc quan hệ cũ\n<size:9>FR-RES-04</size>
activate sys
bql -> sys : duyệt\n<size:9>FR-RES-03</size>
sys -[#red]-> old : thu hồi quyền app, QR, xe/thẻ\n<size:9>FR-RES-05</size>
deactivate sys
opt người cũ đăng nhập sau ngày kết thúc
old -> sys : đăng nhập xem căn\n<size:9>FR-AUTH-03</size>
activate sys
sys -[#red]-> old : từ chối\n<size:9>FR-AUTH-03</size>
deactivate sys
end
== Quan hệ mới ==
hc -> sys : tạo quan hệ mới, liên kết bản cũ\n<size:9>FR-RES-02, 04</size>
activate sys
bql -> sys : duyệt\n<size:9>FR-RES-03</size>
new -> sys : xem công nợ căn\n<size:9>FR-RES-07</size>
sys --> new : nợ vẫn gắn căn, lịch sử giữ nguyên\n<size:9>FR-RES-07; BR-107</size>
deactivate sys
@enduml
```

</details>

| # | Từ → đến | Thông điệp | Truy vết |
|---|---|---|---|
| 1 | hc → sys | ghi ngày kết thúc quan hệ cũ | FR-RES-04 |
| 2 | bql → sys | duyệt | FR-RES-03 |
| 3 | sys → old | thu hồi quyền app, QR, xe/thẻ | FR-RES-05 |
| 4 | old → sys | đăng nhập xem căn | FR-AUTH-03 |
| 5 | sys → old | từ chối | FR-AUTH-03 |
| 6 | hc → sys | tạo quan hệ mới, liên kết bản cũ | FR-RES-02, 04 |
| 7 | bql → sys | duyệt | FR-RES-03 |
| 8 | new → sys | xem công nợ căn | FR-RES-07 |
| 9 | sys → new | nợ vẫn gắn căn, lịch sử giữ nguyên | FR-RES-07; BR-107 |

## 10. Phạm vi và giới hạn

- Chưa vẽ sequence cho DEMO-08 (A2/A3) và DEMO-09 (IoT giả lập): thuộc Đợt 3 và 5, chưa chọn; sẽ thêm khi đưa vào phạm vi.
- Kịch bản dùng đúng chuỗi của [success-criteria §3](../analysis/success-criteria-v0.1.md); bước nào thêm để minh họa ngoại lệ (ví dụ SQ-01 số giảm, SQ-03 ca khẩn) lấy từ FR/EX và ghi truy vết.
- Kênh ngoài E-02 và sao kê E-01 là **mô phỏng** (BA-05, boundary §8); không có giao tiếp thật.

## 11. Checkpoint

- *Đã xong:* 9 sequence hộp đen (PlantUML, có activation và combined fragment), mỗi thông điệp có truy vết FR.
- *Quyết định:* không có USER DECISION mới.
- *Mở:* không có F-xx mới; SR-02 (điều phối viên) ảnh hưởng SQ-03.
- *Bước tiếp:* nếu người dùng đồng ý, thêm sequence cho DEMO-08/09 khi vào Đợt 3/5.
