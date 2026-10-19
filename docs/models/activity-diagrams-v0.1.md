# Activity diagram có làn bơi — v0.1 (TASK-005b)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 19/10/2026
**Phạm vi:** AD-01…AD-09 cho P-01…P-05, P-06, P-08, P-10, P-16 (lấy từ flowchart trong process-catalog). **Không phải** kiến trúc, ERD vật lý, API hay mã. Cơ sở: D-031 (gỡ D-002 chỉ cho SRS/AC và mô hình mức nghiệp vụ).
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) · [SRS](../requirements/srs-v0.1.md) · [success-criteria](../analysis/success-criteria-v0.1.md) · [boundary](../analysis/business-domain-and-boundary-v0.1.md). Mục mở chung của bộ mô hình: [index-v0.1](index-v0.1.md).
**Nhãn:** SOURCE CLAIM · ASSUMPTION · PROPOSAL (suy luận ngoài nguồn) · USER DECISION. Mọi sơ đồ dưới đây là **PROPOSAL** thể hiện lại nguồn đã có; chỗ thêm/đổi so với nguồn được ghi riêng. **Nguồn chính của mọi sơ đồ là PlantUML** (`docs/models/puml/*.puml`, ký pháp OMG UML 2.5.1; USER DECISION 19/10/2026, D-037, D-038). Ảnh SVG kết xuất ở `docs/diagrams/svg/`. Mermaid và bản archify dựng trước đó **được thay thế**, không còn là nguồn.

> Ký pháp UML activity: nút đầu (chấm đặc), nút cuối, action, decision/merge có guard, vòng lặp có cấu trúc (repeat/while), làn bơi theo vị trí/actor và Hệ thống. Ghi chú trong sơ đồ cho FR/BR tương ứng. Không có fork/join vì process-catalog không mô tả bước song song. Sơ đồ là bản **PROPOSAL** viết lại có cấu trúc từ flowchart gốc.

---

## AD-01 — Khai báo và biến động cư trú (P-01)

Nguồn: process-catalog §1 (flowchart P-01) · FR: FR-RES-01…10, FR-AUTH-01 · BR/EX: BR-101…111, EX-101…107.

![ad-01](../diagrams/svg/ad-01.svg)

<details><summary>Nguồn PlantUML (ad-01.puml)</summary>

```plantuml
@startuml
title AD-01 Khai báo và biến động cư trú (P-01)
|Cư dân / CĐT (A-01…A-03, X-02)|
start
:Khai báo / bàn giao / thay đổi cư trú;
|Hành chính / CSKH (A-05)|
repeat
  :Tiếp nhận hồ sơ;
  note right: FR-RES-02
backward :Trả lại yêu cầu bổ sung (EX-101);
repeat while (Hồ sơ đủ và khớp căn hộ?) is ([thiếu]) not ([đủ])
|Hệ thống|
:Ghi quan hệ cư trú trạng thái Chờ duyệt
(mới / thêm người / đổi chủ, thuê / kết thúc);
note right
  FR-RES-02, 04, 06
  Đổi chủ, thuê: kết thúc quan hệ cũ,
  tạo quan hệ mới liên kết bản cũ
end note
|Trưởng / phó BQL (A-04)|
if (Duyệt quan hệ?) then ([đồng ý])
  |Hệ thống|
  :Quan hệ Hiệu lực, cấp hoặc thu hồi
  quyền ứng dụng, QR, xe/thẻ;
  note right: FR-RES-03, 05
  :Gửi thông báo (L8) cho người liên quan;
else ([từ chối])
  :Ghi lý do, quan hệ Bị từ chối;
  note right: FR-RES-03
endif
stop
@enduml
```

</details>

- Đổi chủ/thuê: kết thúc quan hệ cũ (ngày kết thúc) và tạo quan hệ mới liên kết bản cũ (FR-RES-04) — nằm trong nút "Ghi quan hệ".
- Khi duyệt/kết thúc, hệ thống tự cấp hoặc thu hồi quyền app, QR, xe/thẻ (FR-RES-05, BR-106).

## AD-02 — Ghi chỉ số nước và tính tiêu thụ (P-02)

Nguồn: process-catalog §2 (flowchart P-02) · FR: FR-MTR-01…08 · BR/EX: BR-201…207, EX-201…206.

![ad-02](../diagrams/svg/ad-02.svg)

<details><summary>Nguồn PlantUML (ad-02.puml)</summary>

```plantuml
@startuml
title AD-02 Ghi chỉ số nước và tính tiêu thụ (P-02)
|Kỹ thuật (A-08)|
start
:Đến ngày chốt chỉ số;
repeat
  repeat
    |Kỹ thuật (A-08)|
    :Nhập số đọc kèm ảnh (nguồn = nhập tay);
    note right: FR-MTR-01
    |Hệ thống|
    if (Số mới >= số kỳ trước?) then ([có])
    else ([không])
      |Trưởng / phó BQL (A-04)|
      if (Thay hoặc quay vòng đồng hồ, lý do hợp lệ?) then ([có])
        :Duyệt ngoại lệ, ghi số cuối cũ và số đầu mới;
        note right: FR-MTR-03, EX-202
      else ([không])
        |Hệ thống|
        :Chặn lưu, yêu cầu nhập lại (EX-201);
        note right: FR-MTR-02
      endif
    endif
  repeat while (Số đọc bị chặn?) is ([bị chặn]) not ([được chấp nhận])
  |Hệ thống|
  :Tính tiêu thụ = số mới - số kỳ trước;
  if (Bất thường theo ngưỡng cấu hình?) then ([có])
    :Gắn cờ Cần kiểm tra (EX-203);
  else ([không])
  endif
  |Kỹ thuật (A-08)|
  :Kiểm tra lần hai (người kiểm khác người ghi);
  note right: FR-MTR-04
repeat while (Kiểm tra đạt?) is ([không đạt]) not ([đạt])
|Hệ thống|
:Chốt chỉ số trạng thái Đã kiểm;
note right: FR-MTR-07, chuyển sang P-03
stop
@enduml
```

</details>

- Số giảm không lý do bị chặn khi lưu (EX-201), không tạo bản ghi.
- Căn không tiếp cận được: đánh dấu Thiếu chỉ số, không tính 0 (FR-MTR-06, BR-206) — xem ST-02 và F-01.

## AD-03 — Lập và phát hành thông báo phí (P-03)

Nguồn: process-catalog §3 (flowchart P-03) · FR: FR-FEE-01…11, FR-CFG-01 · BR/EX: BR-301…312, EX-301…306.

![ad-03](../diagrams/svg/ad-03.svg)

<details><summary>Nguồn PlantUML (ad-03.puml)</summary>

```plantuml
@startuml
title AD-03 Lập và phát hành thông báo phí (P-03)
|Kế toán / Thủ quỹ (A-06, A-07)|
start
:Tạo dự thảo hàng loạt cho kỳ;
note right: FR-FEE-06
|Hệ thống|
:Tính theo biểu phí hiệu lực
(phí quản lý, gửi xe, nước, khoản thủ công);
note right: FR-FEE-02, 03, 04, FR-CFG-01
|Kế toán / Thủ quỹ (A-06, A-07)|
repeat
  :Rà soát, sửa dự thảo;
  note right: FR-FEE-05, 09
  |Trưởng / phó BQL (A-04)|
  :Kiểm tra, đối chiếu cùng Kế toán;
  if (Đạt?) then ([đạt])
    :Phê duyệt phát hành;
    note right: FR-FEE-07
    if (Bước BQT bật?) then ([có])
      |BQT (A-13)|
      if (BQT đồng ý?) then ([đồng ý])
      else ([từ chối])
        :Trả về dự thảo kèm lý do (EX-304);
      endif
    else ([không])
    endif
  else ([không đạt])
  endif
  |Kế toán / Thủ quỹ (A-06, A-07)|
repeat while (Dự thảo bị trả về?) is ([có]) not ([không])
|Hệ thống|
:Phát hành, khóa nội dung;
note right: FR-FEE-08, BR-309
:Tạo khoản phải thu từng căn, hạn thanh toán;
:Gửi thông báo qua L8, ghi trạng thái gửi / đọc;
stop
@enduml
```

</details>

- Người lập ≠ người duyệt khi tách quyền bật (FR-AUTH-04, BR-308).
- Sau phát hành chỉ thay đổi qua P-05 (BR-309, FR-FEE-08).

## AD-04 — Thu tiền, đối soát thủ công và công nợ (P-04)

Nguồn: process-catalog §4 (flowchart P-04) · FR: FR-PAY-01…10 · BR/EX: BR-401…411, EX-401…407.

![ad-04](../diagrams/svg/ad-04.svg)

<details><summary>Nguồn PlantUML (ad-04.puml)</summary>

```plantuml
@startuml
title AD-04 Thu tiền, đối soát thủ công và công nợ (P-04)
|Cư dân / người nộp (A-01…A-03)|
start
:Nộp tiền (tiền mặt, chuyển khoản, QR ngân hàng);
|Thủ quỹ / Kế toán (A-07, A-06)|
if (Hình thức?) then ([tiền mặt])
  :Nhận tiền, lập phiếu thu;
else ([chuyển khoản / QR])
  :Đối chiếu sao kê thủ công hoặc dòng sao kê nhập file;
  note right: FR-PAY-07
endif
note right: FR-PAY-01
while (Xác định được căn và khoản?) is ([không])
  |Hệ thống|
  :Ghi giao dịch chưa định danh vào hàng chờ,
  không gạch nợ (EX-401);
  note right: FR-PAY-04
  |Thủ quỹ / Kế toán (A-07, A-06)|
  :Liên hệ, yêu cầu bằng chứng;
endwhile ([xác định được])
|Hệ thống|
if (Số tiền so với khoản phải thu?) then ([đủ])
  :Ghi thu, gạch nợ đủ;
elseif (Thu thiếu?) then ([thiếu])
  :Ghi số thực thu, gạch nợ từng phần, giữ số còn nợ;
else ([dư])
  :Ghi thu, phần dư thành Dư có (EX-402);
endif
note right: FR-PAY-02, 03
:Phát biên nhận;
note right: FR-PAY-08
:Cập nhật công nợ và báo cáo;
note right: FR-PAY-10
if (Quá hạn mà còn nợ?) then ([có])
  :Nhắc nợ theo lịch, không cắt dịch vụ;
  note right: FR-PAY-09
else ([không])
endif
stop
@enduml
```

</details>

- Thu thiếu: gạch nợ từng phần; thu dư: thành Dư có (FR-PAY-03, EX-402). Không có chức năng cắt dịch vụ (FR-PAY-09).
- Thanh toán thật ngoài phạm vi; ngân hàng chỉ là sao kê nhập tay/mô phỏng (BR-411, FR-PAY-07).

## AD-05 — Điều chỉnh sau phát hành (P-05)

Nguồn: process-catalog §5 (flowchart P-05) · FR: FR-PAY-11…17 · BR/EX: BR-501…506, EX-501…504.

![ad-05](../diagrams/svg/ad-05.svg)

<details><summary>Nguồn PlantUML (ad-05.puml)</summary>

```plantuml
@startuml
title AD-05 Điều chỉnh sau phát hành (P-05)
|Kế toán / Thủ quỹ (A-06, A-07)|
start
:Lập đề nghị điều chỉnh kèm lý do và chứng cứ;
note right: FR-PAY-11
|Hệ thống|
if (Đã có tiền thu cho thông báo?) then ([chưa])
  :Phương án hủy thông báo cũ và phát hành thay thế;
else ([rồi])
  :Phương án giữ giao dịch, lập bút toán điều chỉnh (EX-501);
endif
note right: FR-PAY-12, BR-502
|Trưởng / phó BQL (A-04)|
if (BQL duyệt?) then ([đồng ý])
else ([từ chối])
  :Từ chối, ghi lý do;
  stop
endif
note right: FR-PAY-13
if (Bước BQT bật?) then ([có])
  |BQT (A-13)|
  if (BQT đồng ý?) then ([đồng ý])
  else ([từ chối])
    :Từ chối, ghi lý do;
    stop
  endif
else ([không])
endif
|Hệ thống|
:Thực hiện, liên kết chứng từ cũ và mới;
note right: FR-PAY-14, 15
:Cập nhật công nợ, thông báo cư dân (L8);
note right: FR-PAY-16
stop
@enduml
```

</details>

- Hủy thông báo (đối tượng thông báo) khác điều chỉnh/đảo (giao dịch/công nợ) — BR-501.
- Sau khóa kỳ, dòng điều chỉnh ghi vào kỳ hiện tại kèm kỳ gốc (FR-PAY-14, BR-505).
- Ghi nhầm căn: đảo + ghi lại đúng căn (FR-PAY-15, EX-405).

## AD-06 — Phản ánh và sửa chữa (P-06)

Nguồn: process-catalog §11 (flowchart P-06) · FR: FR-TKT-01…10, FR-EMG-01, FR-AI-01 · BR/EX: BR-701…710, BR-709b, EX-701…707.

![ad-06](../diagrams/svg/ad-06.svg)

<details><summary>Nguồn PlantUML (ad-06.puml)</summary>

```plantuml
@startuml
title AD-06 Phản ánh và sửa chữa (P-06)
|Cư dân (A-01…A-03)|
start
:Gửi phản ánh (mô tả, vị trí, ảnh, mức khẩn);
note right: FR-TKT-01
|Hệ thống|
if (Khẩn cấp?) then ([có])
  :Chuyển sang P-07, không chờ phân loại AI;
  note right: FR-EMG-01
  stop
else ([không])
endif
|CSKH / Điều phối (A-05, A-10)|
:Tiếp nhận, kiểm tra thiếu thông tin;
:Xem gợi ý A1 (nếu bật), xác nhận hoặc sửa phân loại;
note right: FR-TKT-02, FR-AI-01
if (Phạm vi xử lý?) then ([không thuộc BQL])
  :Trả lời hướng dẫn, đóng ticket với lý do;
  stop
else ([điện nước cơ bản nội bộ / bảo hành CĐT])
endif
repeat
  |Hệ thống|
  :Tạo work order, giao Kỹ thuật
  (hoặc BQL chuyển đội CĐT, nhà thầu và cập nhật hộ);
  note right: FR-TKT-03
  |Kỹ thuật (A-08) / nhà thầu|
  :Xử lý, cập nhật trạng thái, ảnh trước và sau;
  |CSKH / Điều phối (A-05, A-10)|
  :BQL kiểm tra sơ bộ;
  note right: FR-TKT-07
  |Cư dân (A-01…A-03)|
repeat while (Cư dân không đạt, còn trong hạn mở lại?) is ([không đạt]) not ([xác nhận, hoặc hết hạn không phản hồi])
|Hệ thống|
:Đóng ticket;
note right: FR-TKT-04, 06, EX-703
stop
@enduml
```

</details>

- Mở lại trong hạn (7 ngày) và tự đóng sau 3 ngày không phản hồi là giá trị giữ chỗ (O-11).
- Nhà thầu/đội CĐT không có tài khoản: BQL cập nhật hộ (FR-TKT-03, BA-13).

## AD-07 — Bảo trì định kỳ và checklist QR (P-08)

Nguồn: process-catalog §13 (flowchart P-08) · FR: FR-MNT-01…09, FR-QR-01…03 · BR/EX: BR-721…729, EX-721…725.

![ad-07](../diagrams/svg/ad-07.svg)

<details><summary>Nguồn PlantUML (ad-07.puml)</summary>

```plantuml
@startuml
title AD-07 Bảo trì định kỳ và checklist QR (P-08)
|Kỹ thuật (A-08)|
start
repeat
  :Lập danh mục thiết bị và lịch bảo trì;
  note right: FR-MNT-01, 02
  |BQT (A-13)|
  if (Bước BQT bật?) then ([có])
    :BQT duyệt hoặc từ chối kế hoạch;
    note right: FR-MNT-06
  else ([không])
  endif
  |Kỹ thuật (A-08)|
repeat while (Kế hoạch bị trả về?) is ([có]) not ([không])
|Hệ thống|
:Kế hoạch có hiệu lực;
:Đến hạn, sinh work order, giao Kỹ thuật theo ca;
note right: FR-MNT-03
|Kỹ thuật (A-08)|
:Quét QR tại thiết bị;
|Hệ thống|
if (Đúng người được giao, đúng thiết bị, đúng ca?) then ([không])
  :Từ chối, ghi nhật ký (EX-721);
  note right: FR-QR-02
  stop
else ([có])
  :Mở checklist của thiết bị;
endif
|Kỹ thuật (A-08)|
:Điền kết quả, chụp ảnh bắt buộc;
note right: FR-MNT-04
if (Phát hiện lỗi?) then ([có])
  |Hệ thống|
  :Tạo ticket P-06 liên kết;
  note right: FR-MNT-08
else ([không])
endif
|Kỹ thuật (A-08)|
:Nộp kết quả;
|Trưởng / phó BQL (A-04)|
:Xác nhận kết quả;
note right: FR-MNT-05
|Hệ thống|
:Đóng công việc, cập nhật lịch kế tiếp;
stop
@enduml
```

</details>

- QR chỉ mở điều kiện checklist, không chứng minh có mặt thật; rủi ro còn lại được nêu (EX-725).
- Nhà thầu bảo trì không có tài khoản: BQL nhập kết quả kèm biên bản (FR-MNT-09).

## AD-08 — Khách, shipper, chuyển đồ, thi công vào ra (P-10)

Nguồn: process-catalog §15 (flowchart P-10) · FR: FR-QR-04…12 · BR/EX: BR-741…749a, EX-741…746.

![ad-08](../diagrams/svg/ad-08.svg)

<details><summary>Nguồn PlantUML (ad-08.puml)</summary>

```plantuml
@startuml
title AD-08 Khách, shipper, chuyển đồ, thi công vào ra (P-10)
|Cư dân (A-01…A-03)|
start
:Cần cho người vào;
if (Loại?) then ([khách / shipper])
  :Tạo QR hạn ngắn, số lượt, cổng;
  note right: FR-QR-04
else ([chuyển đồ / thi công])
  :Gửi yêu cầu;
  |BQL (A-05, A-04)|
  if (Duyệt?) then ([có])
    |Hệ thống|
    :Cấp QR theo ngày hoặc ca, phạm vi cổng;
    note right: FR-QR-05
  else ([không])
    :Từ chối kèm lý do;
    stop
  endif
endif
|Khách / người mang QR (X-01)|
:Xuất trình QR tại chốt;
|Bảo vệ (A-09)|
:Quét QR;
note right: QR hết hạn, hết lượt hoặc bị thu hồi (FR-QR-06) thì bị từ chối ở lần quét
|Hệ thống|
if (Còn hạn, còn lượt, đúng cổng, chưa thu hồi?) then ([không])
  :Từ chối, ghi nhật ký (EX-741);
  note right: FR-QR-07
  stop
else ([có])
  :Giảm số lượt nguyên tử, ghi nhật ký;
  note right: FR-QR-07
endif
|Bảo vệ (A-09)|
if (Đối chiếu thông tin tại chốt khớp?) then ([khớp])
  :Cho vào;
else ([không khớp])
  :Từ chối kèm lý do bắt buộc;
  note right: FR-QR-09
  stop
endif
|Hệ thống|
:Chiều ra chỉ ghi nhận, không khóa;
note right: FR-QR-08
stop
@enduml
```

</details>

- Hai bảo vệ quét cùng QR cùng lượt cuối: giao dịch nguyên tử, chỉ một thành công (FR-QR-07, EX-742).
- Hệ thống không điều khiển barrier/thang máy (D-010, BR-743). Bảo vệ có thể từ chối dù QR hợp lệ, bắt buộc lý do (FR-QR-09).

## AD-09 — Đặt tiện ích chung (P-16)

Nguồn: process-catalog §20 (flowchart P-16) · FR: FR-AMN-01…09 · BR/EX: BR-791…799b, EX-791…796.

![ad-09](../diagrams/svg/ad-09.svg)

<details><summary>Nguồn PlantUML (ad-09.puml)</summary>

```plantuml
@startuml
title AD-09 Đặt tiện ích chung (P-16)
|Cư dân (A-01…A-03)|
start
:Chọn tiện ích và khung giờ;
|Hệ thống|
if (Quan hệ cư trú hiệu lực?) then ([không])
  :Từ chối;
  stop
else ([có])
endif
if (Chế độ đặt của tiện ích?) then ([không cần đặt])
  :Hiển thị giờ mở, không đặt;
  stop
else ([theo slot / sức chứa])
endif
:Kiểm tra slot trống, sức chứa, quota, thời gian đệm, giờ mở;
note right: FR-AMN-02
if (Hợp lệ?) then ([không])
  :Từ chối kèm lý do (EX-791);
  stop
else ([có])
endif
if (Tiện ích cần BQL duyệt?) then ([có])
  |CSKH (A-05)|
  if (Đồng ý?) then ([đồng ý])
  else ([không])
    :Từ chối;
    stop
  endif
else ([không])
endif
|Hệ thống|
:Xác nhận, giữ chỗ (giao dịch nguyên tử);
note right: FR-AMN-03, 04
:Gửi thông báo xác nhận (L8);
|Cư dân (A-01…A-03)|
:Đến giờ sử dụng, hoặc hủy trước giờ, hoặc không đến;
note right: FR-AMN-05
stop
@enduml
```

</details>

- Không tính phí/cọc/phạt hủy; không chặn đặt vì nợ phí, chỉ cảnh báo BQL (FR-AMN-06, D-025).
- Không cấp quyền mở cửa/thiết bị (FR-AMN-09).

## 10. Khác biệt với flowchart gốc (PROPOSAL)

| ID | Khác biệt | Lý do |
|---|---|---|
| D-AD1 | Vòng quay lại trong flowchart gốc được viết thành vòng lặp có cấu trúc (repeat while, while); nhánh từ chối cuối thì stop. | Activity UML cần cấu trúc rõ, ngữ nghĩa giữ nguyên. |
| D-AD2 | AD-03: BQL không đạt và BQT từ chối cùng quay về bước rà soát qua điều kiện Dự thảo bị trả về. | Flowchart gốc có hai mũi tên quay về cùng đích. |
| D-AD3 | AD-08: thêm bước bảo vệ đối chiếu thông tin và có thể từ chối có lý do (FR-QR-09, BR-746); thu hồi QR chỉ ghi chú vì xảy ra bất đồng bộ. | Flowchart gốc không có nút này; SRS có FR-QR-09. |
| D-AD4 | AD-02, AD-07: duyệt BQL/BQT gộp vào vòng lặp bị trả về. | Giữ điều kiện nhưng không vẽ hai vòng lồng nhau. |
| D-AD5 | P-07 chỉ xuất hiện như bước Chuyển sang P-07 trong AD-06; chưa vẽ activity riêng cho P-07, P-09, P-11…P-14. | Handoff chỉ yêu cầu P-01…P-06, P-08, P-10, P-16. |

## 11. Checkpoint

- *Đã xong:* 9 activity diagram PlantUML có làn bơi, nút đầu/cuối, guard; ghi chú FR/BR ngay trong sơ đồ.
- *Quyết định:* không có USER DECISION mới; bản gộp 6 cột là PROPOSAL.
- *Mở:* không có F-xx mới riêng; xem F-01 (Thiếu chỉ số) ảnh hưởng AD-02.
- *Bước tiếp:* rà cùng use case và state; vẽ thêm activity P-07/P-09 nếu người dùng muốn.
